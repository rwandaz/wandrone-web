/**
 * ============================================================================
 * WANDRONE PORTAL TERPADU — FORUM TANYA JAWAB, MODERASI ADMIN, ANALYTICS & LOG
 * ============================================================================
 */
(function (global) {
    'use strict';

    const P = () => global.WanPortal;
    const sb = () => P().supabase;
    const esc = (t) => P().escapeHtml(t);

    const MOCK_COMMUNITY_KEY = 'wandrone_forum_questions_cache';
    const DELETED_QUESTIONS_KEY = 'wandrone_deleted_questions';
    const FORUM_VOTES_STORAGE_KEY = 'wandrone_forum_voted_map';
    const QUESTIONS_PER_PAGE = 8;

    const DEFAULT_COMMUNITY_QA = [
        {
            id: 'cm-1',
            created_at: new Date(Date.now() - 86400000 * 2).toISOString(),
            author_name: 'Budi Santoso',
            device_model: 'Air 3 (RC 2)',
            question_title: 'Apakah hasil foto geotagging TW-Mapper langsung kompatibel dengan Agisoft dan Pix4D?',
            question_body: 'Halo tim, mau tanya saat drone selesai terbang otomatis dan foto tersimpan di MicroSD, apakah posisi latitude, longitude, dan ketinggiannya sudah langsung ter-geotag ke EXIF foto untuk olah di Agisoft Metashape atau Pix4D?',
            admin_answer: 'Halo Pak Budi. Ya, 100% langsung kompatibel. TW-Mapper memerintahkan kamera drone untuk mengambil foto dengan metadata geotagging EXIF asli kamera (koordinat GPS & RTK serta ketinggian elipsoid). Anda bisa langsung memasukkan berkas foto ke Agisoft Metashape, Pix4D, DroneDeploy, maupun WebODM tanpa konversi.',
            answered_at: new Date(Date.now() - 86400000).toISOString(),
            answered_by: 'Admin',
            likes_count: 8,
            dislikes_count: 0
        },
        {
            id: 'cm-2',
            created_at: new Date(Date.now() - 86400000 * 4).toISOString(),
            author_name: 'Fauzan Pilot Drone',
            device_model: 'Mini 4 Pro',
            question_title: 'Bagaimana cara melanjutkan rute jika baterai habis di tengah blok yang luas?',
            question_body: 'Kemarin terbang survei 60 Hektar di kebun sawit, baterai tinggal 20% pas waypoint ke-45 dari total 90. Cara lanjutkannya bagaimana biar tidak mengulang dari waypoint 1?',
            admin_answer: 'Halo Mas Fauzan. Di aplikasi penerbangan sudah memiliki fitur Resume Waypoint otomatis. Saat baterai menipis, tekan tombol RTH (Return to Home) di remote. Ganti baterai baru, nyalakan kembali drone, lalu buka kembali misi tersebut dan pilih opsi "Lanjutkan dari Titik Terakhir". Drone akan langsung terbang menuju waypoint ke-45 dan melanjutkan pemetaan.',
            answered_at: new Date(Date.now() - 86400000 * 3).toISOString(),
            answered_by: 'Admin',
            likes_count: 14,
            dislikes_count: 0
        },
        {
            id: '3',
            created_at: new Date(Date.now() - 86400000).toISOString(),
            author_name: 'Fauzan',
            device_model: 'Air 3 (RC 2)',
            question_title: 'Cara Mengatur Overlap di Perbukitan',
            question_body: 'Bagaimana rekomendasi persentase sidelap dan frontlap untuk area berkontur curam?',
            admin_answer: 'Untuk area berkontur curam, rekomendasi overlap pemetaan drone:\n- Sidelap: 80–85%\n- Frontlap: 85–90%\nPengaturan ideal TW Mapper:\n- Sidelap: 80%\n- Frontlap: 85%\n- Pola terbang: Double Grid (opsional)\nUntuk kontur sangat curam, gunakan 85% sidelap dan 90% frontlap agar kesinambungan foto dan kualitas rekonstruksi 3D lebih terjaga.',
            answered_at: new Date(Date.now() - 86400000).toISOString(),
            answered_by: 'Admin',
            likes_count: 12,
            dislikes_count: 0
        }
    ];

    const WAN_ANALYTICS_LABELS = {
        page_home: 'Halaman Beranda (index.html)',
        page_lisensi: 'Halaman Lisensi (lisensi.html)',
        page_forum: 'Halaman Forum Tanya Jawab',
        dl_tw_mapper: 'Aplikasi TW-Mapper (Unduh Coba Gratis)',
        watch_tutorial: 'Video Tutorial Instalasi & Terbang',
        dl_tw_tweaks: 'TW Tweaks Modul (Unduh Modul)',
        dl_wandrone_tweaks: 'WD Tweaks (Unduh Modul)',
        open_docs: 'Buku Panduan Teknis (Docs)',
        click_nav_lisensi: 'Klik Menu / Tautan ke Halaman Lisensi',
        click_license_portal: 'Lisensi TW (fly.arkana.co.id)',
        wa_paket_hobby: 'Konsultasi Paket Hobby (WA Ian)',
        wa_paket_pro: 'Konsultasi Paket Pro (WA Ian)',
        wa_jejen_lisensi: 'Hubungi Jejen (Informasi Lisensi)',
        wa_ian_teknis: 'Hubungi Ian (Konsultasi Teknis)',
        wa_upay_teknis: 'Hubungi Upay (Konsultasi Teknis)',
        wa_wan_teknis: 'Hubungi Wan (Teknis / Respon Cepat)',
        social_instagram: 'Instagram WanDrone / TW',
        social_tiktok: 'TikTok WanDrone',
        social_youtube: 'YouTube WanDrone'
    };

    const DRONE_REQUIRED_APPS = new Set(['TW Mapper', 'WanDrone Mapper', 'WanDrone Streamer']);

    let allCommunityQuestions = [];
    let allForumCommentsMap = {};
    let currentForumFilter = 'all';
    let currentForumAppFilter = 'all';
    let forumSearchQuery = '';
    let forumCurrentPage = 1;
    let forumExpandedQuestions = {};

    let latestAdminQuestions = [];
    let adminForumSubTab = 'pending'; // 'pending' | 'approved' | 'all'
    let adminForumAppFilter = 'all';
    let adminForumSearchQuery = '';

    let adminStatistikSubTab = 'analytics'; // 'analytics' | 'logs'
    let latestAdminAnalytics = null;
    let analyticsFilterDays = 30;
    let latestAdminSystemLogs = [];
    let systemLogFilterType = 'all';
    let systemLogSearchQuery = '';

    function getDeletedQuestionIds() {
        try {
            return new Set(JSON.parse(localStorage.getItem(DELETED_QUESTIONS_KEY) || '[]'));
        } catch (_) {
            return new Set();
        }
    }

    function addDeletedQuestionId(qId) {
        try {
            const set = getDeletedQuestionIds();
            set.add(String(qId));
            localStorage.setItem(DELETED_QUESTIONS_KEY, JSON.stringify(Array.from(set)));
        } catch (_) {}
    }

    function getStoredQuestions() {
        const deleted = getDeletedQuestionIds();
        try {
            const stored = localStorage.getItem(MOCK_COMMUNITY_KEY);
            if (stored) {
                const parsed = JSON.parse(stored);
                if (Array.isArray(parsed) && parsed.length > 0) {
                    return parsed.filter(p => !deleted.has(String(p.id)));
                }
            }
        } catch (_) {}
        return DEFAULT_COMMUNITY_QA.filter(d => !deleted.has(String(d.id)));
    }

    function saveStoredQuestions(list) {
        try {
            localStorage.setItem(MOCK_COMMUNITY_KEY, JSON.stringify(list));
        } catch (_) {}
    }

    allCommunityQuestions = getStoredQuestions();

    function getForumVoteMap() {
        try {
            return JSON.parse(localStorage.getItem(FORUM_VOTES_STORAGE_KEY) || '{}');
        } catch (_) {
            return {};
        }
    }

    function saveForumVoteMap(map) {
        try {
            localStorage.setItem(FORUM_VOTES_STORAGE_KEY, JSON.stringify(map));
        } catch (_) {}
    }

    function levenshtein(s1, s2) {
        const m = s1.length, n = s2.length;
        const dp = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0));
        for (let i = 0; i <= m; i++) dp[i][0] = i;
        for (let j = 0; j <= n; j++) dp[0][j] = j;
        for (let i = 1; i <= m; i++) {
            for (let j = 1; j <= n; j++) {
                const cost = s1[i - 1] === s2[j - 1] ? 0 : 1;
                dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
            }
        }
        return dp[m][n];
    }

    function tokenMatchScore(token, words) {
        let bestSim = 0;
        for (const w of words) {
            if (token === w) return 1.0;
            if (token.includes(w) || w.includes(token)) {
                const ratio = Math.min(token.length, w.length) / Math.max(token.length, w.length);
                const sim = Math.max(0.85, ratio);
                if (sim > bestSim) bestSim = sim;
                continue;
            }
            const maxL = Math.max(token.length, w.length);
            if (maxL >= 3) {
                const d = levenshtein(token, w);
                const sim = 1.0 - (d / maxL);
                if (sim > bestSim) bestSim = sim;
            }
        }
        return bestSim >= 0.55 ? bestSim : 0;
    }

    function resolveQuestionApp(q) {
        const dev = String((q && q.device_model) || '');
        const head = dev.split('•')[0].trim().toLowerCase();
        if (head === 'tw mapper' || /^tw[\s-]*mapper/i.test(dev)) return 'TW Mapper';
        if (head === 'wandrone mapper' || /wandrone[\s-]*mapper/i.test(dev)) return 'WanDrone Mapper';
        if (head === 'wandrone streamer' || /wandrone[\s-]*streamer/i.test(dev)) return 'WanDrone Streamer';
        if (head.includes('ortho') || /ortho|ocb|wd[\s-]*ortho/i.test(dev)) return 'WanDrone Ortho Color Balance';
        if (head === 'wd tweak' || /wd[\s-]*tweak|tw[\s-]*tweak/i.test(dev)) return 'WD Tweak';

        const blob = `${q?.question_title || ''} ${q?.question_body || ''} ${dev}`.toLowerCase();
        if (/tw[\s-]*mapper/i.test(blob)) return 'TW Mapper';
        if (/wandrone[\s-]*mapper/i.test(blob)) return 'WanDrone Mapper';
        if (/wandrone[\s-]*streamer/i.test(blob)) return 'WanDrone Streamer';
        if (/ortho/i.test(blob)) return 'WanDrone Ortho Color Balance';
        if (/wd[\s-]*tweak|tw[\s-]*tweak/i.test(blob)) return 'WD Tweak';
        return 'Lainnya';
    }

    function getFilteredForumQuestions() {
        let base = allCommunityQuestions || [];
        if (currentForumAppFilter !== 'all') {
            base = base.filter(q => resolveQuestionApp(q) === currentForumAppFilter);
        }
        if (currentForumFilter === 'answered') {
            base = base.filter(q => !!(q.admin_answer && q.admin_answer.trim()));
        } else if (currentForumFilter === 'unanswered') {
            base = base.filter(q => !(q.admin_answer && q.admin_answer.trim()));
        }

        const raw = (forumSearchQuery || '').trim().toLowerCase();
        if (!raw) return base;

        const tokens = raw.split(/\s+/).filter(t => t.length >= 2);
        if (tokens.length === 0) {
            return base.filter(q => {
                const blob = (q.question_title + ' ' + q.question_body + ' ' + (q.admin_answer || '') + ' ' + q.author_name + ' ' + (q.device_model || '')).toLowerCase();
                return blob.includes(raw);
            });
        }

        return base.filter(q => {
            const textToSearch = (q.question_title + ' ' + q.question_body + ' ' + (q.admin_answer || '') + ' ' + q.author_name + ' ' + (q.device_model || '')).toLowerCase();
            const words = textToSearch.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
            const score = tokens.reduce((sum, t) => sum + tokenMatchScore(t, words), 0);
            const hasMatch = tokens.some(t => tokenMatchScore(t, words) > 0);
            return hasMatch && score >= 0.5;
        });
    }

    function updateForumFilterCounts() {
        const scoped = currentForumAppFilter === 'all'
            ? (allCommunityQuestions || [])
            : (allCommunityQuestions || []).filter(q => resolveQuestionApp(q) === currentForumAppFilter);
        const ans = scoped.filter(q => !!(q.admin_answer && q.admin_answer.trim())).length;
        const unans = scoped.length - ans;
        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setTxt('forum-opt-all', `Semua Status (${scoped.length})`);
        setTxt('forum-opt-answered', `Terjawab (${ans})`);
        setTxt('forum-opt-unanswered', `Menunggu (${unans})`);
    }

    function switchForumFilter(filter) {
        currentForumFilter = ['all', 'answered', 'unanswered'].includes(filter) ? filter : 'all';
        forumCurrentPage = 1;
        const sel = document.getElementById('forum-status-filter');
        if (sel) sel.value = currentForumFilter;
        renderCommunityQuestions();
    }

    function setForumAppFilter(appVal) {
        currentForumAppFilter = appVal || 'all';
        forumCurrentPage = 1;
        const sel = document.getElementById('forum-app-filter');
        if (sel) sel.value = currentForumAppFilter;
        renderCommunityQuestions();
    }

    function handleForumSearch(val) {
        forumSearchQuery = val || '';
        forumCurrentPage = 1;
        const clearBtn = document.getElementById('forum-search-clear');
        if (clearBtn) clearBtn.style.display = forumSearchQuery.trim() ? 'inline-flex' : 'none';
        renderCommunityQuestions();
    }

    function clearForumSearch() {
        const input = document.getElementById('forum-search-input');
        if (input) {
            input.value = '';
            handleForumSearch('');
            input.focus();
        }
    }

    function changeForumPage(page) {
        forumCurrentPage = Number(page) || 1;
        renderCommunityQuestions();
        const el = document.getElementById('view-user-forum');
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    function toggleQuestionDetails(qId) {
        const sQId = String(qId);
        const willOpen = !forumExpandedQuestions[sQId];
        if (willOpen) {
            Object.keys(forumExpandedQuestions).forEach(k => {
                if (k !== sQId) forumExpandedQuestions[k] = false;
            });
            forumExpandedQuestions[sQId] = true;
        } else {
            forumExpandedQuestions[sQId] = false;
        }
        renderCommunityQuestions();
    }

    function navigateToQuestion(qId) {
        const sQId = String(qId);
        if (P().state.mode !== 'user' || P().state.userTab !== 'forum') {
            global.switchMainTab('forum');
        }
        currentForumFilter = 'all';
        currentForumAppFilter = 'all';
        forumSearchQuery = '';
        const input = document.getElementById('forum-search-input');
        if (input) input.value = '';
        const appSel = document.getElementById('forum-app-filter');
        if (appSel) appSel.value = 'all';
        const stSel = document.getElementById('forum-status-filter');
        if (stSel) stSel.value = 'all';
        const idx = allCommunityQuestions.findIndex(q => String(q.id) === sQId);
        if (idx >= 0) {
            forumCurrentPage = Math.floor(idx / QUESTIONS_PER_PAGE) + 1;
        }
        forumExpandedQuestions = { [sQId]: true };
        renderCommunityQuestions();
        setTimeout(() => {
            const card = document.getElementById('qa-card-' + sQId);
            if (card) card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }, 80);
    }

    function renderCommentsListHtml(qId, comments) {
        const activeUser = P().getActivePilotUser();
        const isAdm = P().isAdminActive();
        const sQId = String(qId);
        let html = '';

        if (!comments || comments.length === 0) {
            html += `<div class="portal-empty-inline">Belum ada tanggapan pilot. Jadilah yang pertama ikut berdiskusi.</div>`;
        } else {
            html += '<div class="forum-comments-thread">';
            comments.forEach(c => {
                const relDate = P().formatRelativeTime(c.created_at) || P().formatDateShort(c.created_at);
                const starsHtml = P().renderStarSvg(c.star_level || 1, 5);
                const avatarHtml = P().renderUserAvatar(c.avatar_url, c.full_name, c.username, 32);
                const isStaff = c.role === 'superadmin' || c.role === 'admin' || P().isOwnerUsername(c.username);

                html += `
                    <div class="forum-comment-item">
                        <div style="display:flex;gap:0.65rem;align-items:flex-start;">
                            ${avatarHtml}
                            <div style="flex:1;min-width:0;">
                                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.25rem;">
                                    <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                                        <strong style="font-size:0.86rem;color:var(--ink);">${esc(c.full_name || c.username)}</strong>
                                        <span style="font-size:0.75rem;color:var(--slate-muted);">@${esc(c.username)}</span>
                                        ${isStaff ? '<span class="role-mark">Tim Teknis</span>' : ''}
                                        <span style="display:inline-flex;align-items:center;gap:0.25rem;font-size:0.72rem;color:#92400E;font-weight:700;">
                                            ${starsHtml}
                                            <span>${c.total_points || 0}</span>
                                        </span>
                                    </div>
                                    <span style="font-size:0.72rem;color:var(--slate-muted);">${esc(relDate)}</span>
                                </div>
                                <div style="font-size:0.875rem;color:#1E293B;line-height:1.52;white-space:pre-wrap;word-break:break-word;">${esc(c.comment_text)}</div>
                                <div style="margin-top:0.45rem;display:flex;align-items:center;justify-content:space-between;gap:0.5rem;flex-wrap:wrap;">
                                    <div style="display:inline-flex;gap:0.35rem;">
                                        ${isAdm ? `
                                            <button type="button" class="btn-subtle btn-xs" onclick="openAdminEditCommentModal('${c.id}', '${sQId}')">Edit</button>
                                            <button type="button" class="btn-subtle btn-xs is-danger" onclick="handleAdminDeleteComment('${c.id}', '${sQId}')">Hapus</button>
                                        ` : ''}
                                    </div>
                                    <button type="button" class="vote-btn" onclick="handleVoteComment(${c.id}, '${sQId}')">
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path></svg>
                                        <span>Membantu</span>
                                        <span class="mono" id="comment-vote-num-${c.id}">${c.helpful_votes || 0}</span>
                                    </button>
                                </div>
                            </div>
                        </div>
                    </div>
                `;
            });
            html += '</div>';
        }

        if (activeUser) {
            const meAvatar = P().renderUserAvatar(activeUser.avatar_url, activeUser.full_name, activeUser.username, 32);
            html += `
                <form onsubmit="handleUserAddComment(event, '${sQId}')" class="forum-reply-form">
                    ${meAvatar}
                    <div style="flex:1;min-width:0;">
                        <textarea id="comment-input-${sQId}" class="portal-input" rows="2" placeholder="Tulis tanggapan Anda..." required></textarea>
                        <div id="comment-alert-${sQId}" class="inline-alert" style="display:none;margin-top:0.4rem;"></div>
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-top:0.45rem;flex-wrap:wrap;">
                            <span style="font-size:0.75rem;color:var(--slate-muted);">Balas sebagai <strong>@${esc(activeUser.username)}</strong></span>
                            <button type="submit" id="comment-btn-${sQId}" class="btn-teal btn-sm">Kirim Tanggapan</button>
                        </div>
                    </div>
                </form>
            `;
        } else {
            html += `
                <div class="portal-login-nudge">
                    <span>Masuk dengan Akun WanDrone untuk ikut memberi tanggapan di diskusi ini.</span>
                    <button type="button" class="btn-teal btn-xs" onclick="openUserAuthModal('login', 'forum')">Masuk Akun</button>
                </div>
            `;
        }
        return html;
    }

    function renderCommunityQuestions() {
        const container = document.getElementById('community-qa-list');
        const paginationEl = document.getElementById('forum-pagination-bar');
        const resultLabel = document.getElementById('forum-search-result-info');
        if (!container) return;

        updateForumFilterCounts();
        const filtered = getFilteredForumQuestions();
        const qStr = (forumSearchQuery || '').trim();
        if (resultLabel) {
            resultLabel.textContent = qStr
                ? `${filtered.length} topik ditemukan`
                : `${filtered.length} topik`;
        }

        if (filtered.length === 0) {
            container.innerHTML = `
                <div class="portal-empty-card">
                    <div style="font-weight:700;color:var(--ink);margin-bottom:0.25rem;">Topik tidak ditemukan</div>
                    <div style="font-size:0.86rem;color:var(--slate-muted);margin-bottom:0.9rem;">Coba ubah kata kunci pencarian atau pilih filter status lainnya.</div>
                    ${qStr ? `<button type="button" class="btn-subtle btn-sm" onclick="clearForumSearch()">Reset Pencarian</button>` : ''}
                </div>
            `;
            if (paginationEl) paginationEl.innerHTML = '';
            return;
        }

        const totalPages = Math.max(1, Math.ceil(filtered.length / QUESTIONS_PER_PAGE));
        if (forumCurrentPage > totalPages) forumCurrentPage = totalPages;
        const start = (forumCurrentPage - 1) * QUESTIONS_PER_PAGE;
        const pageItems = filtered.slice(start, start + QUESTIONS_PER_PAGE);
        const voteMap = getForumVoteMap();

        container.innerHTML = pageItems.map(q => {
            const sQId = String(q.id);
            const hasAnswer = !!(q.admin_answer && q.admin_answer.trim());
            const comments = allForumCommentsMap[sQId] || [];
            const isExp = !!forumExpandedQuestions[sQId];
            const voted = voteMap[sQId] || null;
            const relDate = P().formatRelativeTime(q.created_at) || P().formatDateShort(q.created_at);

            return `
                <article id="qa-card-${sQId}" class="portal-card forum-post-card ${isExp ? 'is-expanded' : ''}">
                    <div class="forum-post-head">
                        <div style="flex:1;min-width:0;">
                            <div class="forum-post-meta">
                                <strong>${esc(q.author_name || 'Pilot')}</strong>
                                <span>&bull;</span>
                                <span>${esc(q.device_model || 'Umum')}</span>
                                <span>&bull;</span>
                                <span>${esc(relDate)}</span>
                            </div>
                            <h3 class="forum-post-title" onclick="toggleQuestionDetails('${sQId}')">${esc(q.question_title)}</h3>
                        </div>
                        <span class="status-text ${hasAnswer ? 'is-ok' : 'is-wait'}">${hasAnswer ? 'Terjawab' : 'Menunggu'}</span>
                    </div>

                    <p class="forum-post-body">${esc(q.question_body)}</p>

                    ${hasAnswer && !isExp ? `
                        <div class="forum-answer-preview" onclick="toggleQuestionDetails('${sQId}')">
                            <strong>Tim Teknis WanDrone:</strong> ${esc(q.admin_answer)}
                        </div>
                    ` : ''}

                    ${isExp ? `
                        <div class="forum-details-pane" id="qa-details-${sQId}">
                            ${hasAnswer ? `
                                <div class="forum-official-answer">
                                    <div style="font-size:0.78rem;font-weight:700;color:var(--teal-deep);margin-bottom:0.35rem;">Jawaban Resmi (${esc(q.answered_by || 'Tim Teknis')})</div>
                                    <div style="font-size:0.9rem;color:#1E293B;line-height:1.58;white-space:pre-wrap;">${esc(q.admin_answer)}</div>
                                </div>
                            ` : `
                                <div class="portal-empty-inline" style="margin-bottom:0.85rem;">Pertanyaan ini sedang menunggu jawaban resmi dari tim teknis.</div>
                            `}
                            <div style="font-size:0.8rem;font-weight:700;color:var(--ink);margin:0.85rem 0 0.5rem;">Diskusi Pilot (${comments.length})</div>
                            <div id="comments-box-${sQId}">${renderCommentsListHtml(sQId, comments)}</div>
                        </div>
                    ` : ''}

                    <div class="forum-post-actions">
                        <div style="display:flex;align-items:center;gap:0.4rem;flex-wrap:wrap;">
                            <button type="button" class="vote-btn btn-like ${voted === 'like' ? 'is-active' : ''}" data-qid="${sQId}" onclick="handleVoteAnswer(event, '${sQId}', 'like')">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3zM7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"></path></svg>
                                <span id="vote-count-like-${sQId}" class="mono">${q.likes_count || 0}</span>
                            </button>
                            <button type="button" class="vote-btn btn-dislike ${voted === 'dislike' ? 'is-active' : ''}" data-qid="${sQId}" onclick="handleVoteAnswer(event, '${sQId}', 'dislike')">
                                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 15v4a3 3 0 0 0 3 3l4-9V2H5.72a2 2 0 0 0-2 1.7l-1.38 9a2 2 0 0 0 2 2.3zm7-13h2.67A2.31 2.31 0 0 1 22 4v7a2.31 2.31 0 0 1-2.33 2H17"></path></svg>
                                <span id="vote-count-dislike-${sQId}" class="mono">${q.dislikes_count || 0}</span>
                            </button>
                        </div>
                        <button type="button" class="btn-subtle btn-sm" onclick="toggleQuestionDetails('${sQId}')">
                            <span>${isExp ? 'Tutup Diskusi' : `Diskusi (${comments.length})`}</span>
                        </button>
                    </div>
                </article>
            `;
        }).join('');

        if (paginationEl) {
            if (totalPages <= 1) {
                paginationEl.innerHTML = '';
            } else {
                let btns = `<button type="button" class="page-nav-btn" onclick="changeForumPage(${forumCurrentPage - 1})" ${forumCurrentPage <= 1 ? 'disabled' : ''}>&lt;</button>`;
                for (let i = 1; i <= totalPages; i++) {
                    btns += `<button type="button" class="page-nav-btn ${i === forumCurrentPage ? 'is-active' : ''}" onclick="changeForumPage(${i})">${i}</button>`;
                }
                btns += `<button type="button" class="page-nav-btn" onclick="changeForumPage(${forumCurrentPage + 1})" ${forumCurrentPage >= totalPages ? 'disabled' : ''}>&gt;</button>`;
                paginationEl.innerHTML = `<div class="forum-pagination">${btns}</div>`;
            }
        }
    }

    async function loadCommunityQuestionsFromSupabase() {
        if (!sb()) return;
        try {
            const { data, error } = await sb()
                .from('forum_questions')
                .select('id, created_at, author_name, device_model, question_title, question_body, admin_answer, answered_by, status, likes_count, dislikes_count')
                .order('created_at', { ascending: false });

            if (!error && Array.isArray(data)) {
                allCommunityQuestions = data;
                saveStoredQuestions(allCommunityQuestions);
                renderCommunityQuestions();
                if (P().state.pendingPostDeepLink) {
                    const targetId = P().state.pendingPostDeepLink;
                    if (allCommunityQuestions.some(item => String(item.id) === String(targetId))) {
                        P().state.pendingPostDeepLink = null;
                        navigateToQuestion(targetId);
                    }
                }
            }
        } catch (err) {
            console.warn('Supabase forum fetch notice:', err);
        }
    }

    async function loadAllForumComments() {
        if (!sb()) return;
        try {
            const { data, error } = await sb().rpc('get_all_forum_comments');
            if (!error && Array.isArray(data)) {
                const map = {};
                data.forEach(c => {
                    const k = String(c.question_id);
                    if (!map[k]) map[k] = [];
                    map[k].push(c);
                });
                allForumCommentsMap = map;
                renderCommunityQuestions();
            }
        } catch (err) {
            console.warn('Comments fetch notice:', err);
        }
    }

    async function handleVoteAnswer(event, qId, voteType) {
        if (event) event.stopPropagation();
        const user = P().getActivePilotUser();
        if (!user && !P().isAdminActive()) {
            P().openUserAuthModal('login', 'forum', 'Masuk akun pilot untuk memberi suara pada jawaban ini.');
            return;
        }
        const sQId = String(qId);
        const voteMap = getForumVoteMap();
        const prevVote = voteMap[sQId] || null;
        const newVote = prevVote === voteType ? null : voteType;
        if (newVote) voteMap[sQId] = newVote;
        else delete voteMap[sQId];
        saveForumVoteMap(voteMap);

        const item = allCommunityQuestions.find(q => String(q.id) === sQId);
        if (item) {
            if (prevVote === 'like') item.likes_count = Math.max(0, (item.likes_count || 0) - 1);
            if (prevVote === 'dislike') item.dislikes_count = Math.max(0, (item.dislikes_count || 0) - 1);
            if (newVote === 'like') item.likes_count = (item.likes_count || 0) + 1;
            if (newVote === 'dislike') item.dislikes_count = (item.dislikes_count || 0) + 1;
        }
        renderCommunityQuestions();

        const numId = Number(qId);
        if (!isNaN(numId) && Number.isInteger(numId) && numId > 0 && sb()) {
            try {
                const { data, error } = await sb().rpc('vote_forum_answer', {
                    q_id: numId,
                    vote_type: voteType,
                    prev_vote: prevVote
                });
                if (!error && data && item) {
                    if (data.likes !== undefined) item.likes_count = data.likes;
                    if (data.dislikes !== undefined) item.dislikes_count = data.dislikes;
                    renderCommunityQuestions();
                }
            } catch (_) {}
        } else {
            saveStoredQuestions(allCommunityQuestions);
        }
    }

    async function handleVoteComment(commentId, questionId) {
        const user = P().getActivePilotUser();
        if (!user) {
            P().openUserAuthModal('login', 'forum', 'Masuk akun pilot untuk menandai tanggapan yang membantu.');
            return;
        }
        if (!sb()) return;
        try {
            const { data, error } = await sb().rpc('user_vote_comment', {
                p_user_id: user.id,
                p_password_check: user.password_plain,
                p_comment_id: commentId
            });
            if (error) {
                P().showToast(error.message || 'Gagal memberi tanda membantu.', 'err');
                return;
            }
            await loadAllForumComments();
            forumExpandedQuestions = { [String(questionId)]: true };
            renderCommunityQuestions();
        } catch (err) {
            P().showToast(err.message || 'Terjadi kesalahan.', 'err');
        }
    }

    async function handleUserAddComment(event, questionId) {
        event.preventDefault();
        const user = P().getActivePilotUser();
        if (!user) {
            P().openUserAuthModal('login', 'forum', 'Masuk akun untuk mengirim tanggapan.');
            return;
        }
        const sQId = String(questionId);
        const input = document.getElementById('comment-input-' + sQId);
        const btn = document.getElementById('comment-btn-' + sQId);
        const alertBox = document.getElementById('comment-alert-' + sQId);
        const text = (input?.value || '').trim();
        if (text.length < 5) {
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.textContent = 'Komentar minimal 5 karakter.';
            }
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Mengirim...'; }
        if (alertBox) alertBox.style.display = 'none';

        try {
            const { data, error } = await sb().rpc('user_add_comment', {
                p_user_id: user.id,
                p_password_check: user.password_plain,
                p_question_id: Number(questionId),
                p_comment_text: text
            });
            if (error) {
                if (alertBox) {
                    alertBox.style.display = 'block';
                    alertBox.textContent = error.message || 'Gagal mengirim tanggapan.';
                }
                return;
            }
            if (data && data.total_points !== undefined) user.total_points = data.total_points;
            if (data && data.star_level !== undefined) user.star_level = data.star_level;
            user.comments_count = (user.comments_count || 0) + 1;
            P().saveActivePilotUser(user);
            P().refreshTopNav();

            if (input) input.value = '';
            forumExpandedQuestions = { [sQId]: true };
            await loadAllForumComments();
            P().showToast('Tanggapan berhasil dikirim.');
        } catch (err) {
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.textContent = err.message || 'Gangguan jaringan.';
            }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Kirim Tanggapan'; }
        }
    }

    function onQuestionAppChange() {
        const app = document.getElementById('q-app')?.value || '';
        const needsDevice = DRONE_REQUIRED_APPS.has(app);
        const wrap = document.getElementById('q-device-fields');
        const droneSel = document.getElementById('q-drone');
        const remoteSel = document.getElementById('q-remote');
        if (wrap) wrap.style.display = needsDevice ? 'grid' : 'none';
        if (droneSel) droneSel.required = needsDevice;
        if (remoteSel) remoteSel.required = needsDevice;
    }

    // AJUKAN PERTANYAAN BARU
    function openQuestionModal() {
        const user = P().getActivePilotUser();
        if (!user) {
            P().openUserAuthModal('login', 'forum', 'Masuk dengan Akun WanDrone untuk mengajukan pertanyaan.');
            return;
        }
        const m = document.getElementById('question-modal');
        if (!m) return;

        const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
        setVal('q-author', user.full_name || user.username);
        setVal('q-contact', user.contact_info || '');
        setVal('q-title', '');
        setVal('q-body', '');

        const appSel = document.getElementById('q-app');
        if (appSel) {
            appSel.value = 'TW Mapper';
            const myLics = typeof global.getCurrentUserLicenses === 'function' ? global.getCurrentUserLicenses() : [];
            const owned = myLics.find(l => !l.is_locked) || myLics[0];
            if (owned) {
                const slug = String(owned.app_slug || '').toLowerCase();
                if (slug === 'wdortho') appSel.value = 'WanDrone Ortho Color Balance';
                else if (slug === 'wdtweak') appSel.value = 'WD Tweak';
            }
        }
        onQuestionAppChange();

        const droneSel = document.getElementById('q-drone');
        if (droneSel && Array.isArray(user.drones) && user.drones.length) {
            const matched = user.drones.find(d => Array.from(droneSel.options).some(o => o.value === d));
            if (matched) droneSel.value = matched;
        }
        const remoteSel = document.getElementById('q-remote');
        if (remoteSel && Array.isArray(user.remotes) && user.remotes.length) {
            const matched = user.remotes.find(r => Array.from(remoteSel.options).some(o => o.value === r));
            if (matched) remoteSel.value = matched;
        }
        const alertBox = document.getElementById('q-alert');
        if (alertBox) alertBox.style.display = 'none';
        m.classList.add('is-open');
    }

    function closeQuestionModal() {
        const m = document.getElementById('question-modal');
        if (m) m.classList.remove('is-open');
    }

    async function submitQuestion(e) {
        e.preventDefault();
        const user = P().getActivePilotUser();
        if (!user) {
            closeQuestionModal();
            P().openUserAuthModal('login', 'forum');
            return;
        }
        const app = document.getElementById('q-app')?.value || '';
        const needsDevice = DRONE_REQUIRED_APPS.has(app);
        const drone = document.getElementById('q-drone')?.value || '';
        const remote = document.getElementById('q-remote')?.value || '';
        const title = (document.getElementById('q-title')?.value || '').trim();
        const body = (document.getElementById('q-body')?.value || '').trim();
        const btn = document.getElementById('q-submit-btn');
        const alertBox = document.getElementById('q-alert');
        if (!app || (needsDevice && (!drone || !remote)) || !title || !body || !sb()) return;

        const deviceModel = needsDevice ? `${app} • ${drone} (${remote})` : app;

        if (btn) { btn.disabled = true; btn.textContent = 'Mengirim...'; }
        if (alertBox) alertBox.style.display = 'none';

        try {
            const { data, error } = await sb().rpc('user_submit_question', {
                p_user_id: user.id,
                p_password_check: user.password_plain,
                p_author_name: user.full_name || user.username,
                p_contact_info: user.contact_info || '-',
                p_device_model: deviceModel,
                p_question_title: title,
                p_question_body: body
            });
            if (error) {
                if (alertBox) {
                    alertBox.style.display = 'block';
                    alertBox.textContent = error.message || 'Gagal mengirim pertanyaan.';
                }
                return;
            }
            closeQuestionModal();
            await loadCommunityQuestionsFromSupabase();
            P().showToast('Pertanyaan Anda terkirim dan menunggu jawaban teknis.');
        } catch (err) {
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.textContent = err.message || 'Gangguan jaringan.';
            }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Kirim Pertanyaan'; }
        }
    }

    // =========================================================================
    // ADMIN: MODERASI FORUM
    // =========================================================================
    async function fetchAdminQuestions() {
        const st = P().state;
        if (!st.activeAdminUser || !st.activeAdminPass || !sb()) return;
        try {
            const { data, error } = await sb().rpc('admin_get_questions', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass
            });
            if (!error && Array.isArray(data)) {
                latestAdminQuestions = data;
                updateAdminForumCounters();
                if (st.mode === 'admin' && st.adminTab === 'forum') {
                    renderAdminForumModeration();
                }
            }
        } catch (err) {
            console.warn('fetchAdminQuestions notice:', err);
        }
    }

    function updateAdminForumCounters() {
        const scoped = adminForumAppFilter === 'all'
            ? latestAdminQuestions
            : latestAdminQuestions.filter(q => resolveQuestionApp(q) === adminForumAppFilter);
        const pendingCount = scoped.filter(q => q.status === 'pending').length;
        const approvedCount = scoped.filter(q => q.status === 'approved').length;
        const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
        setTxt('admin-forum-opt-pending', `Menunggu (${pendingCount})`);
        setTxt('admin-forum-opt-approved', `Diterbitkan (${approvedCount})`);
        setTxt('admin-forum-opt-all', `Semua Status (${scoped.length})`);

        const navBadge = document.getElementById('nav-admin-count-forum');
        if (navBadge) {
            const allPending = latestAdminQuestions.filter(q => q.status === 'pending').length;
            navBadge.textContent = allPending;
            navBadge.style.display = allPending > 0 ? 'inline-flex' : 'none';
        }
    }

    function switchAdminForumSubTab(subTab) {
        adminForumSubTab = ['pending', 'approved', 'all'].includes(subTab) ? subTab : 'pending';
        const sel = document.getElementById('admin-forum-status-filter');
        if (sel) sel.value = adminForumSubTab;
        renderAdminForumModeration();
    }

    function setAdminForumAppFilter(appVal) {
        adminForumAppFilter = appVal || 'all';
        const sel = document.getElementById('admin-forum-app-filter');
        if (sel) sel.value = adminForumAppFilter;
        renderAdminForumModeration();
    }

    function handleAdminForumSearch(val) {
        adminForumSearchQuery = (val || '').trim().toLowerCase();
        renderAdminForumModeration();
    }

    function renderAdminForumModeration() {
        const container = document.getElementById('admin-forum-list');
        if (!container) return;
        updateAdminForumCounters();

        let list = latestAdminQuestions || [];
        if (adminForumAppFilter !== 'all') {
            list = list.filter(q => resolveQuestionApp(q) === adminForumAppFilter);
        }
        if (adminForumSubTab === 'pending') list = list.filter(q => q.status === 'pending');
        else if (adminForumSubTab === 'approved') list = list.filter(q => q.status === 'approved');

        if (adminForumSearchQuery) {
            list = list.filter(q => {
                const hay = [
                    q.question_title, q.question_body, q.admin_answer,
                    q.author_name, q.contact_info, q.device_model
                ].join(' ').toLowerCase();
                return hay.includes(adminForumSearchQuery);
            });
        }

        if (list.length === 0) {
            container.innerHTML = `<div class="portal-empty-card"><div style="font-weight:700;color:var(--ink);">Tidak ada topik pada filter ini</div><div style="font-size:0.85rem;color:var(--slate-muted);margin-top:0.25rem;">Pertanyaan masuk dari pilot akan tampil di daftar ini.</div></div>`;
            return;
        }

        container.innerHTML = list.map(q => {
            const isPending = q.status === 'pending';
            const waHref = P().buildWhatsappHref(q.contact_info);
            return `
                <div class="portal-card ${isPending ? 'is-pending-accent' : ''}" style="margin-bottom:0.85rem;">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.65rem;">
                        <div style="min-width:0;flex:1;">
                            <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-bottom:0.25rem;">
                                <strong style="color:var(--ink);font-size:0.95rem;">${esc(q.author_name)}</strong>
                                <span style="font-size:0.78rem;color:var(--slate-muted);">${esc(q.device_model || 'Umum')}</span>
                                <span class="status-text ${isPending ? 'is-wait' : 'is-ok'}">${isPending ? 'Menunggu' : 'Diterbitkan'}</span>
                            </div>
                            <div style="font-size:0.76rem;color:var(--slate-muted);">Masuk: ${esc(P().formatDateTime(q.created_at))}</div>
                        </div>
                        ${q.contact_info ? (waHref
                            ? `<a href="${waHref}" target="_blank" rel="noopener" class="btn-subtle btn-xs">WA: ${esc(q.contact_info)}</a>`
                            : `<span style="font-size:0.78rem;color:var(--slate-muted);">Kontak: ${esc(q.contact_info)}</span>`) : ''}
                    </div>

                    <h4 style="font-family:var(--display);font-size:1.08rem;font-weight:700;color:var(--ink);margin:0 0 0.4rem;">${esc(q.question_title)}</h4>
                    <div style="font-size:0.89rem;color:#1E293B;background:#F8FAFC;border:1px solid #CBD5E1;border-radius:8px;padding:0.75rem 0.9rem;line-height:1.55;white-space:pre-wrap;margin-bottom:0.85rem;">${esc(q.question_body)}</div>

                    ${isPending ? `
                        <form onsubmit="handleAdminSubmitReply(event, '${q.id}')" style="display:flex;flex-direction:column;gap:0.55rem;">
                            <label style="font-size:0.82rem;font-weight:700;color:var(--ink);">Jawaban Resmi Tim Teknis</label>
                            <textarea id="reply-text-${q.id}" class="portal-input" rows="3" placeholder="Ketik jawaban resmi di sini... Jawaban akan langsung tayang di forum." required></textarea>
                            <div style="display:flex;justify-content:flex-end;gap:0.45rem;flex-wrap:wrap;">
                                <button type="button" class="btn-subtle btn-sm" onclick="openAdminEditQuestionModal('${q.id}')">Edit Pertanyaan</button>
                                <button type="button" class="btn-subtle btn-sm is-danger" onclick="handleAdminDeleteQuestion('${q.id}')">Hapus</button>
                                <button type="submit" id="btn-submit-${q.id}" class="btn-teal btn-sm">Publikasikan Jawaban</button>
                            </div>
                        </form>
                    ` : `
                        <div style="background:#F0FDF9;border:1px solid rgba(15,118,110,0.28);border-left:3px solid var(--teal-deep);border-radius:8px;padding:0.75rem 0.9rem;margin-bottom:0.75rem;">
                            <div style="font-size:0.76rem;font-weight:700;color:var(--teal-deep);margin-bottom:0.25rem;">Jawaban Tim Teknis</div>
                            <div style="font-size:0.875rem;color:#1E293B;line-height:1.55;white-space:pre-wrap;">${esc(q.admin_answer || '')}</div>
                        </div>
                        <div style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                            <span class="mono" style="font-size:0.76rem;color:var(--slate-muted);">👍 ${q.likes_count || 0} / 👎 ${q.dislikes_count || 0}</span>
                            <div style="display:flex;gap:0.4rem;align-items:center;">
                                <button type="button" class="btn-teal btn-xs" onclick="openAdminEditAnswerModal('${q.id}')">Edit Jawaban</button>
                                <div class="portal-dropdown">
                                    <button type="button" class="btn-subtle btn-xs" onclick="togglePortalDropdown(this, event)">Aksi &#9662;</button>
                                    <div class="portal-dropdown-menu">
                                        <button type="button" class="portal-dd-item" onclick="openAdminEditQuestionModal('${q.id}'); closeAllPortalDropdowns();">Edit Pertanyaan</button>
                                        <button type="button" class="portal-dd-item" onclick="handleAdminDeleteAnswer('${q.id}'); closeAllPortalDropdowns();">Hapus Jawaban</button>
                                        <div class="portal-dd-sep"></div>
                                        <button type="button" class="portal-dd-item is-danger" onclick="handleAdminDeleteQuestion('${q.id}'); closeAllPortalDropdowns();">Hapus Topik</button>
                                    </div>
                                </div>
                            </div>
                        </div>
                    `}
                </div>
            `;
        }).join('');
    }

    async function handleAdminSubmitReply(e, qId) {
        e.preventDefault();
        const st = P().state;
        const replyText = (document.getElementById('reply-text-' + qId)?.value || '').trim();
        const btn = document.getElementById('btn-submit-' + qId);
        if (!replyText || !st.activeAdminUser || !st.activeAdminPass || !sb()) return;

        if (btn) { btn.disabled = true; btn.textContent = 'Mempublikasikan...'; }
        try {
            const { error } = await sb().rpc('admin_submit_reply', {
                q_id: qId,
                reply_text: replyText,
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass
            });
            if (error) {
                P().showToast('Gagal: ' + error.message, 'err');
                return;
            }
            await fetchAdminQuestions();
            await loadCommunityQuestionsFromSupabase();
            P().showToast('Jawaban resmi dipublikasikan ke forum.');
        } catch (err) {
            P().showToast(err.message, 'err');
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Publikasikan Jawaban'; }
        }
    }

    async function handleAdminDeleteQuestion(qId) {
        if (!confirm('Hapus pertanyaan ini beserta seluruh tanggapannya?')) return;
        const st = P().state;
        if (!st.activeAdminUser || !st.activeAdminPass || !sb()) return;
        try {
            const numId = Number(qId);
            if (!Number.isNaN(numId) && numId > 0) {
                const { error } = await sb().rpc('admin_delete_question', {
                    q_id: numId,
                    admin_user: st.activeAdminUser,
                    admin_pass: st.activeAdminPass
                });
                if (error) {
                    P().showToast('Gagal menghapus: ' + error.message, 'err');
                    return;
                }
            }
            addDeletedQuestionId(qId);
            latestAdminQuestions = latestAdminQuestions.filter(x => String(x.id) !== String(qId));
            allCommunityQuestions = allCommunityQuestions.filter(x => String(x.id) !== String(qId));
            saveStoredQuestions(allCommunityQuestions);
            renderAdminForumModeration();
            renderCommunityQuestions();
            P().showToast('Pertanyaan berhasil dihapus.');
        } catch (err) {
            P().showToast(err.message, 'err');
        }
    }

    async function handleAdminDeleteAnswer(qId) {
        if (!confirm('Hapus jawaban resmi? Status topik akan kembali menjadi Menunggu.')) return;
        const st = P().state;
        if (!st.activeAdminUser || !st.activeAdminPass || !sb()) return;
        try {
            const numId = Number(qId);
            if (!Number.isNaN(numId) && numId > 0) {
                const { error } = await sb().rpc('admin_delete_answer', {
                    admin_user: st.activeAdminUser,
                    admin_pass: st.activeAdminPass,
                    q_id: numId
                });
                if (error) {
                    P().showToast('Gagal: ' + error.message, 'err');
                    return;
                }
            }
            await fetchAdminQuestions();
            await loadCommunityQuestionsFromSupabase();
            P().showToast('Jawaban dihapus. Topik kembali menunggu jawaban.');
        } catch (err) {
            P().showToast(err.message, 'err');
        }
    }

    function openAdminEditQuestionModal(qId) {
        const q = latestAdminQuestions.find(x => String(x.id) === String(qId))
            || allCommunityQuestions.find(x => String(x.id) === String(qId));
        if (!q) return;
        document.getElementById('edit-question-qid').value = q.id;
        document.getElementById('edit-question-author').value = q.author_name || '';
        document.getElementById('edit-question-device').value = q.device_model || '';
        document.getElementById('edit-question-title').value = q.question_title || '';
        document.getElementById('edit-question-body').value = q.question_body || '';
        const alertBox = document.getElementById('edit-question-alert');
        if (alertBox) alertBox.style.display = 'none';
        document.getElementById('admin-edit-question-modal')?.classList.add('is-open');
    }

    function closeAdminEditQuestionModal() {
        document.getElementById('admin-edit-question-modal')?.classList.remove('is-open');
    }

    async function submitAdminEditQuestion(e) {
        e.preventDefault();
        const st = P().state;
        const rawQId = document.getElementById('edit-question-qid').value;
        const qId = Number(rawQId);
        const author = document.getElementById('edit-question-author').value.trim();
        const device = document.getElementById('edit-question-device').value.trim();
        const title = document.getElementById('edit-question-title').value.trim();
        const body = document.getElementById('edit-question-body').value.trim();
        const alertBox = document.getElementById('edit-question-alert');
        const btn = document.getElementById('btn-submit-edit-question');
        if (!rawQId || title.length < 5 || body.length < 10) {
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.textContent = 'Judul minimal 5 karakter dan isi minimal 10 karakter.';
            }
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
        try {
            if (!Number.isNaN(qId) && qId > 0) {
                const { error } = await sb().rpc('admin_update_question', {
                    admin_user: st.activeAdminUser,
                    admin_pass: st.activeAdminPass,
                    q_id: qId,
                    p_title: title,
                    p_body: body,
                    p_device: device,
                    p_author: author
                });
                if (error) {
                    if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = error.message; }
                    return;
                }
            }
            closeAdminEditQuestionModal();
            await fetchAdminQuestions();
            await loadCommunityQuestionsFromSupabase();
            P().showToast('Pertanyaan diperbarui.');
        } catch (err) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = err.message; }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Simpan Perubahan'; }
        }
    }

    function openAdminEditAnswerModal(qId) {
        const q = latestAdminQuestions.find(x => String(x.id) === String(qId))
            || allCommunityQuestions.find(x => String(x.id) === String(qId));
        if (!q) return;
        document.getElementById('edit-answer-qid').value = q.id;
        document.getElementById('edit-answer-author-label').textContent = `Penanya: ${q.author_name} (${q.device_model || 'Umum'})`;
        document.getElementById('edit-answer-question-title').textContent = q.question_title || '';
        document.getElementById('edit-answer-text').value = q.admin_answer || '';
        const alertBox = document.getElementById('edit-answer-alert');
        if (alertBox) alertBox.style.display = 'none';
        document.getElementById('admin-edit-answer-modal')?.classList.add('is-open');
    }

    function closeAdminEditAnswerModal() {
        document.getElementById('admin-edit-answer-modal')?.classList.remove('is-open');
    }

    async function submitAdminEditAnswer(e) {
        e.preventDefault();
        const st = P().state;
        const rawQId = document.getElementById('edit-answer-qid').value;
        const qId = Number(rawQId);
        const newAns = document.getElementById('edit-answer-text').value.trim();
        const alertBox = document.getElementById('edit-answer-alert');
        const btn = document.getElementById('btn-submit-edit-answer');
        if (newAns.length < 5) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = 'Jawaban minimal 5 karakter.'; }
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
        try {
            if (!Number.isNaN(qId) && qId > 0) {
                let res = await sb().rpc('admin_update_answer', {
                    q_id: qId,
                    reply_text: newAns,
                    admin_user: st.activeAdminUser,
                    admin_pass: st.activeAdminPass
                });
                if (res.error) {
                    res = await sb().rpc('admin_submit_reply', {
                        q_id: qId,
                        reply_text: newAns,
                        admin_user: st.activeAdminUser,
                        admin_pass: st.activeAdminPass
                    });
                }
                if (res.error) {
                    if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = res.error.message; }
                    return;
                }
            }
            closeAdminEditAnswerModal();
            await fetchAdminQuestions();
            await loadCommunityQuestionsFromSupabase();
            P().showToast('Jawaban resmi diperbarui.');
        } catch (err) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = err.message; }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Simpan Jawaban'; }
        }
    }

    function openAdminEditCommentModal(commentId, qId) {
        const sQId = String(qId);
        const comments = allForumCommentsMap[sQId] || [];
        const target = comments.find(c => String(c.id) === String(commentId));
        if (!target) return;
        document.getElementById('edit-comment-id').value = target.id;
        document.getElementById('edit-comment-qid').value = sQId;
        document.getElementById('edit-comment-author-label').textContent = `Pengirim: ${target.full_name || target.username} (@${target.username})`;
        document.getElementById('edit-comment-text').value = target.comment_text || '';
        const alertBox = document.getElementById('edit-comment-alert');
        if (alertBox) alertBox.style.display = 'none';
        document.getElementById('admin-edit-comment-modal')?.classList.add('is-open');
    }

    function closeAdminEditCommentModal() {
        document.getElementById('admin-edit-comment-modal')?.classList.remove('is-open');
    }

    async function submitAdminEditComment(e) {
        e.preventDefault();
        const st = P().state;
        const commentId = Number(document.getElementById('edit-comment-id').value);
        const newText = document.getElementById('edit-comment-text').value.trim();
        const alertBox = document.getElementById('edit-comment-alert');
        const btn = document.getElementById('btn-submit-edit-comment');
        if (!commentId || newText.length < 2) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = 'Tanggapan tidak boleh kosong.'; }
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
        try {
            const { error } = await sb().rpc('admin_update_comment', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                p_comment_id: commentId,
                p_comment_text: newText
            });
            if (error) {
                if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = error.message; }
                return;
            }
            closeAdminEditCommentModal();
            await loadAllForumComments();
            P().showToast('Tanggapan berhasil diperbarui.');
        } catch (err) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = err.message; }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Simpan Tanggapan'; }
        }
    }

    async function handleAdminDeleteComment(commentId, qId) {
        if (!confirm('Yakin menghapus tanggapan pilot ini?')) return;
        const st = P().state;
        try {
            const { error } = await sb().rpc('admin_delete_comment', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                p_comment_id: Number(commentId)
            });
            if (error) {
                P().showToast('Gagal menghapus: ' + error.message, 'err');
                return;
            }
            const sQId = String(qId);
            if (allForumCommentsMap[sQId]) {
                allForumCommentsMap[sQId] = allForumCommentsMap[sQId].filter(c => Number(c.id) !== Number(commentId));
            }
            renderCommunityQuestions();
            P().showToast('Tanggapan dihapus.');
        } catch (err) {
            P().showToast(err.message, 'err');
        }
    }

    // =========================================================================
    // ADMIN: STATISTIK WEB & LOG SISTEM (SUPER ADMIN)
    // =========================================================================
    function switchAdminStatistikSubTab(subTab) {
        adminStatistikSubTab = (subTab === 'logs') ? 'logs' : 'analytics';
        document.querySelectorAll('#admin-statistik-subtabs .sub-tab').forEach(btn => {
            btn.classList.toggle('is-active', btn.dataset.sub === adminStatistikSubTab);
        });
        renderAdminStatistikWorkspace();
    }

    function renderAdminStatistikWorkspace() {
        const box = document.getElementById('admin-statistik-body');
        if (!box) return;
        if (!P().isSuperAdminActive()) {
            box.innerHTML = `<div class="portal-empty-card"><div style="font-weight:700;color:var(--ink);">Akses Dibatasi</div><div style="font-size:0.85rem;color:var(--slate-muted);margin-top:0.25rem;">Menu Statistik &amp; Log Sistem hanya tersedia untuk Akun Utama &amp; Super Admin.</div></div>`;
            return;
        }
        if (adminStatistikSubTab === 'logs') renderAdminSystemLogsView(box);
        else renderAdminWebAnalyticsView(box);
    }

    async function fetchAdminWebAnalytics(days = analyticsFilterDays) {
        const st = P().state;
        if (!st.activeAdminUser || !st.activeAdminPass || !sb() || !P().isSuperAdminActive()) return;
        analyticsFilterDays = Number.isFinite(Number(days)) ? Number(days) : 30;
        try {
            const { data, error } = await sb().rpc('admin_get_web_analytics', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                p_days: analyticsFilterDays
            });
            if (!error && data && data.success) {
                const localData = typeof global.wanBuildLocalAnalyticsData === 'function'
                    ? global.wanBuildLocalAnalyticsData(analyticsFilterDays)
                    : null;
                const supaTotal = Number(data.summary?.total_page_views || 0) + Number(data.summary?.total_trial_clicks || 0) + Number(data.summary?.total_contact_clicks || 0);
                const localTotal = localData ? (Number(localData.summary?.total_page_views || 0) + Number(localData.summary?.total_trial_clicks || 0) + Number(localData.summary?.total_contact_clicks || 0)) : 0;
                latestAdminAnalytics = (supaTotal === 0 && localTotal > 0) ? localData : data;
            } else if (typeof global.wanBuildLocalAnalyticsData === 'function') {
                latestAdminAnalytics = global.wanBuildLocalAnalyticsData(analyticsFilterDays);
            }
        } catch (_) {
            if (typeof global.wanBuildLocalAnalyticsData === 'function') {
                latestAdminAnalytics = global.wanBuildLocalAnalyticsData(analyticsFilterDays);
            }
        }
        if (P().state.mode === 'admin' && P().state.adminTab === 'statistik' && adminStatistikSubTab === 'analytics') {
            renderAdminStatistikWorkspace();
        }
    }

    async function handleAdminClearWebAnalytics() {
        if (!P().isSuperAdminActive()) return;
        if (!confirm('Bersihkan catatan statistik pengunjung yang lebih lama dari 90 hari?')) return;
        const st = P().state;
        try {
            if (typeof global.wanClearLocalAnalyticsData === 'function') global.wanClearLocalAnalyticsData(90);
            await sb().rpc('admin_clear_web_analytics', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                p_keep_days: 90
            });
            P().showToast('Statistik lebih lama dari 90 hari dibersihkan.');
            fetchAdminWebAnalytics(analyticsFilterDays);
        } catch (_) {
            fetchAdminWebAnalytics(analyticsFilterDays);
        }
    }

    function renderAdminWebAnalyticsView(container) {
        if (!latestAdminAnalytics) {
            container.innerHTML = `<div class="portal-empty-card">Memuat statistik web...</div>`;
            fetchAdminWebAnalytics(analyticsFilterDays);
            return;
        }
        const data = latestAdminAnalytics || {};
        const s = data.summary || {};
        const ev = data.events || {};
        const daily = Array.isArray(data.daily_trend) ? data.daily_trend : [];
        const referrers = Array.isArray(data.referrers) ? data.referrers : [];
        const recent = Array.isArray(data.recent) ? data.recent : [];

        const fmt = n => Number(n || 0).toLocaleString('id-ID');
        const getEv = k => ({ total: Number(ev[k]?.total || 0), unique: Number(ev[k]?.unique || 0) });
        const homeUnique = Math.max(Number(s.home_unique || 0), Number(s.unique_visitors || 0));
        const pctOf = (num, base) => (!base || base <= 0) ? '0%' : ((num / base) * 100).toFixed(1).replace(/\.0$/, '') + '%';
        const barW = (num, base) => (!base || base <= 0) ? 0 : Math.min(100, Math.max(num > 0 ? 4 : 0, Math.round((num / base) * 100)));

        const periods = [
            { days: 1, label: 'Hari Ini' },
            { days: 7, label: '7 Hari' },
            { days: 30, label: '30 Hari' },
            { days: 90, label: '90 Hari' },
            { days: 0, label: 'Semua' }
        ];

        const trialItems = [
            { key: 'dl_tw_mapper', title: 'Aplikasi TW-Mapper', sub: 'Unduh Coba Gratis' },
            { key: 'watch_tutorial', title: 'Video Tutorial', sub: 'Tonton Tutorial' },
            { key: 'dl_tw_tweaks', title: 'TW Tweaks Modul', sub: 'Unduh Modul Flash Inject' },
            { key: 'dl_wandrone_tweaks', title: 'WD Tweaks', sub: 'Unduh Modul Pendukung' },
            { key: 'open_docs', title: 'Buku Panduan Teknis', sub: 'Dokumentasi Resmi' }
        ];

        const contactItems = [
            { key: 'page_lisensi', title: 'Halaman Lisensi', sub: 'lisensi.html', group: 'Lisensi' },
            { key: 'click_license_portal', title: 'Lisensi TW', sub: 'fly.arkana.co.id', group: 'Lisensi' },
            { key: 'wa_paket_hobby', title: 'WA Paket Hobby', sub: 'Konsultasi Paket Hobby', group: 'Lisensi' },
            { key: 'wa_paket_pro', title: 'WA Paket Pro', sub: 'Konsultasi Paket Pro', group: 'Lisensi' },
            { key: 'wa_jejen_lisensi', title: 'Kontak Jejen', sub: 'Aktivasi & Lisensi', group: 'Kontak' },
            { key: 'wa_ian_teknis', title: 'Kontak Ian', sub: 'Konsultasi Teknis', group: 'Kontak' },
            { key: 'wa_upay_teknis', title: 'Kontak Upay', sub: 'Konsultasi Teknis', group: 'Kontak' },
            { key: 'wa_wan_teknis', title: 'Kontak Wan', sub: 'Teknis & Respon Cepat', group: 'Kontak' }
        ];

        const maxTrend = daily.reduce((mx, d) => Math.max(mx, Number(d.visitors || 0), Number(d.trial_clicks || 0) + Number(d.contact_clicks || 0)), 1);
        const totalDev = Number(s.mobile_visitors || 0) + Number(s.desktop_visitors || 0);

        container.innerHTML = `
            <div class="portal-card">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:1rem;">
                    <div class="seg-group">
                        ${periods.map(b => `<button type="button" class="seg-btn ${analyticsFilterDays === b.days ? 'is-active' : ''}" onclick="fetchAdminWebAnalytics(${b.days})">${b.label}</button>`).join('')}
                    </div>
                    <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
                        <button type="button" class="btn-subtle btn-sm" onclick="fetchAdminWebAnalytics(${analyticsFilterDays})">Segarkan</button>
                        <button type="button" class="btn-subtle btn-sm is-danger" onclick="handleAdminClearWebAnalytics()">Bersihkan &gt; 90 Hari</button>
                    </div>
                </div>

                <div class="wan-stat-kpi-grid">
                    <div class="wan-stat-kpi-card is-accent">
                        <div class="wan-stat-kpi-label">Pengunjung Unik</div>
                        <div class="wan-stat-kpi-value">${fmt(s.unique_visitors)}</div>
                        <div class="wan-stat-kpi-sub">HP ${pctOf(s.mobile_visitors, totalDev)} &bull; Desktop ${pctOf(s.desktop_visitors, totalDev)}</div>
                    </div>
                    <div class="wan-stat-kpi-card">
                        <div class="wan-stat-kpi-label">Total Kunjungan</div>
                        <div class="wan-stat-kpi-value">${fmt(s.total_page_views)}</div>
                        <div class="wan-stat-kpi-sub">Beranda ${fmt(s.home_views)} &bull; Lisensi ${fmt(s.lisensi_views)}</div>
                    </div>
                    <div class="wan-stat-kpi-card">
                        <div class="wan-stat-kpi-label">Klik Unduh &amp; Panduan</div>
                        <div class="wan-stat-kpi-value">${fmt(s.total_trial_clicks)}</div>
                        <div class="wan-stat-kpi-sub">${fmt(s.trial_unique)} unik (${pctOf(s.trial_unique, homeUnique)})</div>
                    </div>
                    <div class="wan-stat-kpi-card">
                        <div class="wan-stat-kpi-label">Klik Kontak WA</div>
                        <div class="wan-stat-kpi-value">${fmt(s.total_contact_clicks)}</div>
                        <div class="wan-stat-kpi-sub">${fmt(s.contact_unique)} calon pilot</div>
                    </div>
                </div>

                <h4 class="wan-stat-section-title">Tren Harian</h4>
                ${daily.length === 0 ? `<div class="portal-empty-inline" style="margin-bottom:1.2rem;">Belum ada data tren harian pada rentang ini.</div>` : `
                    <div class="wan-trend-scroll" style="margin-bottom:1.2rem;">
                        <div class="wan-trend-grid">
                            ${daily.map(d => {
                                const vis = Number(d.visitors || 0);
                                const cta = Number(d.trial_clicks || 0) + Number(d.contact_clicks || 0);
                                const hVis = Math.max(3, Math.round((vis / maxTrend) * 86));
                                const hCta = Math.max(cta > 0 ? 3 : 0, Math.round((cta / maxTrend) * 86));
                                return `<div class="wan-trend-col" title="${esc(d.day)}: ${vis} unik">
                                    <div class="wan-trend-num">${vis}</div>
                                    <div class="wan-trend-bars"><div class="wan-trend-bar is-vis" style="height:${hVis}px;"></div><div class="wan-trend-bar is-cta" style="height:${hCta}px;"></div></div>
                                    <div class="wan-trend-date">${esc(String(d.day || '').slice(5))}</div>
                                </div>`;
                            }).join('')}
                        </div>
                    </div>
                `}

                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:1rem;margin-bottom:1rem;">
                    <div class="wan-stat-table-wrap">
                        <table class="wan-stat-table">
                            <thead><tr><th>Unduhan &amp; Panduan</th><th class="is-num">Klik</th><th class="is-num">Unik</th><th class="is-num">Rasio</th></tr></thead>
                            <tbody>
                                ${trialItems.map(item => {
                                    const st = getEv(item.key);
                                    return `<tr>
                                        <th><div>${esc(item.title)}</div><div style="font-size:0.72rem;color:var(--slate-muted);font-weight:400;">${esc(item.sub)}</div></th>
                                        <td class="is-num">${fmt(st.total)}</td>
                                        <td class="is-num">${fmt(st.unique)}</td>
                                        <td class="is-num">${pctOf(st.unique, homeUnique)}<div class="wan-stat-bar-track"><div class="wan-stat-bar-fill" style="width:${barW(st.unique, homeUnique)}%;"></div></div></td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>

                    <div class="wan-stat-table-wrap">
                        <table class="wan-stat-table">
                            <thead><tr><th>Lisensi &amp; Kontak WA</th><th class="is-num">Klik</th><th class="is-num">Unik</th></tr></thead>
                            <tbody>
                                ${contactItems.map(item => {
                                    const st = getEv(item.key);
                                    return `<tr>
                                        <th><div>${esc(item.title)}</div><div style="font-size:0.72rem;color:var(--slate-muted);font-weight:400;">${esc(item.sub)}</div></th>
                                        <td class="is-num">${fmt(st.total)}</td>
                                        <td class="is-num">${fmt(st.unique)}</td>
                                    </tr>`;
                                }).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:1rem;">
                    <div class="portal-subpanel">
                        <h4 class="wan-stat-section-title">Sumber Trafik</h4>
                        ${referrers.length === 0 ? `<div style="font-size:0.82rem;color:var(--slate-muted);">Belum ada data referrer.</div>` : referrers.map(r => `
                            <div style="margin-top:0.55rem;">
                                <div style="display:flex;justify-content:space-between;font-size:0.82rem;"><strong>${esc(r.source || 'direct')}</strong><span class="mono">${fmt(r.visitors)} unik</span></div>
                                <div class="wan-stat-bar-track"><div class="wan-stat-bar-fill" style="width:${barW(r.visitors, referrers[0].visitors)}%;"></div></div>
                            </div>
                        `).join('')}
                    </div>
                    <div class="portal-subpanel">
                        <h4 class="wan-stat-section-title">Aktivitas Terbaru</h4>
                        ${recent.length === 0 ? `<div style="font-size:0.82rem;color:var(--slate-muted);">Belum ada aktivitas.</div>` : `
                            <div style="display:flex;flex-direction:column;gap:0.4rem;max-height:220px;overflow:auto;margin-top:0.5rem;">
                                ${recent.slice(0, 12).map(r => `
                                    <div style="display:flex;justify-content:space-between;gap:0.5rem;font-size:0.78rem;padding:0.35rem 0.55rem;background:#FFF;border:1px solid #E2E8F0;border-radius:6px;">
                                        <span style="font-weight:600;color:var(--ink);">${esc(WAN_ANALYTICS_LABELS[r.event_key] || r.event_key)}</span>
                                        <span class="mono" style="color:var(--slate-muted);white-space:nowrap;">${esc(P().formatDateTime(r.created_at))}</span>
                                    </div>
                                `).join('')}
                            </div>
                        `}
                    </div>
                </div>
            </div>
        `;
    }

    async function fetchAdminSystemLogs(typeFilter = systemLogFilterType) {
        const st = P().state;
        if (!st.activeAdminUser || !st.activeAdminPass || !sb() || !P().isSuperAdminActive()) return;
        systemLogFilterType = typeFilter || 'all';
        try {
            const { data, error } = await sb().rpc('admin_get_system_logs', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                p_limit: 150,
                p_offset: 0,
                p_type_filter: systemLogFilterType
            });
            if (!error && data && data.success && Array.isArray(data.logs)) {
                latestAdminSystemLogs = data.logs;
            }
        } catch (_) {}
        if (P().state.mode === 'admin' && P().state.adminTab === 'statistik' && adminStatistikSubTab === 'logs') {
            renderAdminStatistikWorkspace();
        }
    }

    async function handleAdminClearSystemLogs() {
        if (!confirm('Hapus riwayat log sistem yang lebih lama dari 30 hari?')) return;
        const st = P().state;
        try {
            const { data, error } = await sb().rpc('admin_clear_system_logs', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                p_keep_days: 30
            });
            if (error) {
                P().showToast('Gagal: ' + error.message, 'err');
                return;
            }
            P().showToast(data?.message || 'Log lama dibersihkan.');
            fetchAdminSystemLogs(systemLogFilterType);
        } catch (err) {
            P().showToast(err.message, 'err');
        }
    }

    function handleSystemLogSearch(val) {
        systemLogSearchQuery = (val || '').trim().toLowerCase();
        if (P().state.mode === 'admin' && P().state.adminTab === 'statistik' && adminStatistikSubTab === 'logs') {
            renderAdminStatistikWorkspace();
        }
    }

    function renderAdminSystemLogsView(container) {
        const filtered = (latestAdminSystemLogs || []).filter(log => {
            if (!systemLogSearchQuery) return true;
            const hay = [log.description, log.actor_username, log.target_identifier, log.action_name, log.action_type].join(' ').toLowerCase();
            return hay.includes(systemLogSearchQuery);
        });

        container.innerHTML = `
            <div class="portal-card">
                <div class="toolbar-row" style="margin-bottom:0.9rem;">
                    <div class="search-box" style="flex:1;min-width:220px;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        <input type="text" id="search-log-input" class="search-input" value="${esc(systemLogSearchQuery)}" oninput="handleSystemLogSearch(this.value)" placeholder="Cari aktor, target, atau aksi log...">
                    </div>
                    <select class="portal-select" style="width:auto;" onchange="fetchAdminSystemLogs(this.value)">
                        <option value="all" ${systemLogFilterType === 'all' ? 'selected' : ''}>Semua Kategori</option>
                        <option value="MODERASI_PERTANYAAN" ${systemLogFilterType === 'MODERASI_PERTANYAAN' ? 'selected' : ''}>Moderasi Pertanyaan</option>
                        <option value="MODERASI_JAWABAN" ${systemLogFilterType === 'MODERASI_JAWABAN' ? 'selected' : ''}>Moderasi Jawaban</option>
                        <option value="MODERASI_KOMENTAR" ${systemLogFilterType === 'MODERASI_KOMENTAR' ? 'selected' : ''}>Moderasi Tanggapan</option>
                        <option value="KELOLA_POIN" ${systemLogFilterType === 'KELOLA_POIN' ? 'selected' : ''}>Penyesuaian Poin</option>
                        <option value="KELOLA_PENGGUNA" ${systemLogFilterType === 'KELOLA_PENGGUNA' ? 'selected' : ''}>Kelola Pengguna</option>
                        <option value="KEAMANAN_AKUN" ${systemLogFilterType === 'KEAMANAN_AKUN' ? 'selected' : ''}>Keamanan Akun</option>
                    </select>
                    <button type="button" class="btn-subtle btn-sm" onclick="fetchAdminSystemLogs(systemLogFilterType)">Segarkan</button>
                    <button type="button" class="btn-subtle btn-sm is-danger" onclick="handleAdminClearSystemLogs()">Bersihkan &gt; 30 Hari</button>
                </div>

                ${filtered.length === 0 ? `<div class="portal-empty-inline">Belum ada catatan log yang sesuai.</div>` : `
                    <div class="wan-stat-table-wrap">
                        <table class="wan-stat-table">
                            <thead><tr><th>Waktu</th><th>Aktor</th><th>Aksi</th><th>Detail</th></tr></thead>
                            <tbody>
                                ${filtered.map(l => `
                                    <tr>
                                        <td class="mono" style="white-space:nowrap;">${esc(P().formatDateTime(l.created_at))}</td>
                                        <td><strong>@${esc(l.actor_username || 'system')}</strong></td>
                                        <td><span style="font-size:0.78rem;font-weight:700;color:var(--teal-deep);">${esc(l.action_name || l.action_type)}</span></td>
                                        <td>${esc(l.description || '-')}</td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                `}
            </div>
        `;
    }

    // Export globals
    global.loadCommunityQuestionsFromSupabase = loadCommunityQuestionsFromSupabase;
    global.loadAllForumComments = loadAllForumComments;
    global.renderCommunityQuestions = renderCommunityQuestions;
    global.switchForumFilter = switchForumFilter;
    global.setForumAppFilter = setForumAppFilter;
    global.onQuestionAppChange = onQuestionAppChange;
    global.setAdminForumAppFilter = setAdminForumAppFilter;
    global.handleForumSearch = handleForumSearch;
    global.clearForumSearch = clearForumSearch;
    global.changeForumPage = changeForumPage;
    global.toggleQuestionDetails = toggleQuestionDetails;
    global.navigateToQuestion = navigateToQuestion;
    global.handleVoteAnswer = handleVoteAnswer;
    global.handleVoteComment = handleVoteComment;
    global.handleUserAddComment = handleUserAddComment;
    global.openQuestionModal = openQuestionModal;
    global.closeQuestionModal = closeQuestionModal;
    global.submitQuestion = submitQuestion;

    global.fetchAdminQuestions = fetchAdminQuestions;
    global.renderAdminForumModeration = renderAdminForumModeration;
    global.switchAdminForumSubTab = switchAdminForumSubTab;
    global.handleAdminForumSearch = handleAdminForumSearch;
    global.handleAdminSubmitReply = handleAdminSubmitReply;
    global.handleAdminDeleteQuestion = handleAdminDeleteQuestion;
    global.handleAdminDeleteAnswer = handleAdminDeleteAnswer;
    global.openAdminEditQuestionModal = openAdminEditQuestionModal;
    global.closeAdminEditQuestionModal = closeAdminEditQuestionModal;
    global.submitAdminEditQuestion = submitAdminEditQuestion;
    global.openAdminEditAnswerModal = openAdminEditAnswerModal;
    global.closeAdminEditAnswerModal = closeAdminEditAnswerModal;
    global.submitAdminEditAnswer = submitAdminEditAnswer;
    global.openAdminEditCommentModal = openAdminEditCommentModal;
    global.closeAdminEditCommentModal = closeAdminEditCommentModal;
    global.submitAdminEditComment = submitAdminEditComment;
    global.handleAdminDeleteComment = handleAdminDeleteComment;

    global.switchAdminStatistikSubTab = switchAdminStatistikSubTab;
    global.renderAdminStatistikWorkspace = renderAdminStatistikWorkspace;
    global.fetchAdminWebAnalytics = fetchAdminWebAnalytics;
    global.handleAdminClearWebAnalytics = handleAdminClearWebAnalytics;
    global.fetchAdminSystemLogs = fetchAdminSystemLogs;
    global.handleAdminClearSystemLogs = handleAdminClearSystemLogs;
    global.handleSystemLogSearch = handleSystemLogSearch;
})(window);
