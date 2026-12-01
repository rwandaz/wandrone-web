/**
 * ============================================================================
 * WANDRONE PORTAL TERPADU — PROFIL PENGGUNA & KELOLA AKUN ADMIN
 * ============================================================================
 */
(function (global) {
    'use strict';

    const P = () => global.WanPortal;
    const sb = () => P().supabase;
    const esc = (t) => P().escapeHtml(t);

    let userAccountSubTab = 'profile'; // 'profile' | 'activity'
    let pendingAvatarDataUrl = undefined;
    let userActivityLoaded = false;

    let latestAdminUsers = [];
    let latestAdminForumUsers = [];
    let adminAccountSearch = '';
    let adminAccountFilter = 'all'; // 'all' | 'licensed' | 'active' | 'locked' | 'unlicensed' | 'admins' | 'unlinked'
    let expandedAdminAccountKey = '';

    // =========================================================================
    // USER WORKSPACE: PROFIL, PENGATURAN AKUN & RIWAYAT DISKUSI
    // =========================================================================
    function switchUserAccountSubTab(subTab) {
        userAccountSubTab = subTab === 'activity' ? 'activity' : 'profile';
        if (userAccountSubTab === 'activity') userActivityLoaded = false;
        renderUserAccountWorkspace(false);
    }

    function selectPresetAvatar(presetUrl) {
        pendingAvatarDataUrl = presetUrl;
        updateProfileAvatarPreview();
    }

    function resetAvatarToInitial() {
        pendingAvatarDataUrl = '';
        updateProfileAvatarPreview();
    }

    function handleAvatarFileSelect(event) {
        const file = event?.target?.files?.[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function (ev) {
            const img = new Image();
            img.onload = function () {
                const canvas = document.createElement('canvas');
                const size = 128;
                canvas.width = size;
                canvas.height = size;
                const ctx = canvas.getContext('2d');
                const minSide = Math.min(img.width, img.height);
                const sx = Math.floor((img.width - minSide) / 2);
                const sy = Math.floor((img.height - minSide) / 2);
                ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
                pendingAvatarDataUrl = canvas.toDataURL('image/jpeg', 0.85);
                updateProfileAvatarPreview();
            };
            img.src = ev.target.result;
        };
        reader.readAsDataURL(file);
    }

    function updateProfileAvatarPreview() {
        const user = P().getActivePilotUser();
        const box = document.getElementById('akun-avatar-preview');
        if (!box || !user) return;
        const previewUrl = pendingAvatarDataUrl === undefined ? user.avatar_url : pendingAvatarDataUrl;
        box.innerHTML = P().renderUserAvatar(previewUrl, user.full_name, user.username, 68);
    }

    function renderUserAccountWorkspace() {
        const container = document.getElementById('user-akun-body');
        if (!container) return;

        const user = P().getActivePilotUser();
        if (!user) {
            container.innerHTML = `
                <div class="portal-card" style="text-align:center;padding:2.5rem 1.25rem;">
                    <h2 style="font-family:var(--display);font-size:1.35rem;font-weight:700;color:var(--ink);margin:0 0 0.4rem;">Masuk ke Akun WanDrone Anda</h2>
                    <p style="font-size:0.9rem;color:var(--slate-muted);max-width:460px;margin:0 auto 1.25rem;">
                        Satu akun berlaku untuk Forum Tanya Jawab, Lisensi WD Tweak &amp; WanDrone Ortho, serta pengelolaan profil pribadi.
                    </p>
                    <div style="display:flex;justify-content:center;gap:0.6rem;flex-wrap:wrap;">
                        <button type="button" class="btn-teal" onclick="openUserAuthModal('login', 'akun')">Masuk Akun WanDrone</button>
                        <button type="button" class="btn-subtle" onclick="openUserAuthModal('register', 'akun')">Daftar Akun Baru</button>
                    </div>
                </div>
            `;
            return;
        }

        const lvl = P().getLevelInfo(user.total_points || 0);
        const starsHtml = P().renderStarSvg(user.star_level || lvl.stars, 5);
        const isOwner = P().isOwnerUsername(user.username);
        const isSup = P().isSuperAdminUsername(user.username, user.role);
        const isAdm = user.role === 'admin' || isSup;
        const roleLabel = isOwner ? 'Akun Utama' : (isSup ? 'Super Admin' : (isAdm ? 'Admin' : 'Pilot Komunitas'));

        const snap = typeof global.getLicensesSnapshot === 'function' ? global.getLicensesSnapshot() : { licenses: [], doesLicenseMatchUser: () => false };
        const myLics = (snap.licenses || []).filter(l => snap.doesLicenseMatchUser(l, user, false));
        const activeLics = myLics.filter(l => !l.is_locked).length;

        container.innerHTML = `
            <div class="section-head">
                <div>
                    <h1 class="section-title">Profil &amp; Pengaturan Akun</h1>
                    <p class="section-sub">Kelola identitas akun WanDrone yang terhubung ke Forum dan Lisensi Anda.</p>
                </div>
                <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
                    <button type="button" class="btn-subtle btn-sm" onclick="switchMainTab('lisensi')">Lisensi Saya (${myLics.length})</button>
                    <button type="button" class="btn-subtle btn-sm is-danger" onclick="handleUserLogout()">Keluar</button>
                </div>
            </div>

            <div class="portal-card" style="display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;margin-bottom:1rem;">
                <div style="display:flex;align-items:center;gap:0.9rem;min-width:0;">
                    <div id="akun-avatar-preview">${P().renderUserAvatar(pendingAvatarDataUrl === undefined ? user.avatar_url : pendingAvatarDataUrl, user.full_name, user.username, 68)}</div>
                    <div style="min-width:0;">
                        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                            <h2 style="font-family:var(--display);font-size:1.25rem;font-weight:700;color:var(--ink);margin:0;">${esc(user.full_name || user.username)}</h2>
                            <span class="role-mark">${esc(roleLabel)}</span>
                        </div>
                        <div class="mono" style="font-size:0.82rem;color:var(--slate-muted);margin-top:0.15rem;">@${esc(user.username)} &bull; ${esc(user.contact_info || '-')}</div>
                        <div style="display:flex;align-items:center;gap:0.5rem;margin-top:0.3rem;font-size:0.8rem;color:#92400E;font-weight:700;">
                            ${starsHtml}
                            <span>${user.total_points || 0} Poin (${esc(lvl.label)})</span>
                        </div>
                    </div>
                </div>
                <div style="text-align:right;">
                    <div style="font-size:0.75rem;color:var(--slate-muted);">Lisensi Terhubung</div>
                    <div class="mono" style="font-size:1.1rem;font-weight:700;color:var(--teal-deep);">${activeLics} Aktif / ${myLics.length} Total</div>
                </div>
            </div>

            <div class="subtabs-bar">
                <button type="button" class="sub-tab ${userAccountSubTab === 'profile' ? 'is-active' : ''}" onclick="switchUserAccountSubTab('profile')">Edit Profil &amp; Sandi</button>
                <button type="button" class="sub-tab ${userAccountSubTab === 'activity' ? 'is-active' : ''}" onclick="switchUserAccountSubTab('activity')">Riwayat Diskusi (${user.comments_count || 0})</button>
            </div>

            <div id="user-akun-subpane"></div>
        `;

        const subpane = document.getElementById('user-akun-subpane');
        if (!subpane) return;

        if (userAccountSubTab === 'activity') {
            subpane.innerHTML = `<div class="portal-card" id="user-activity-list"><div class="portal-empty-inline">Memuat riwayat kontribusi forum...</div></div>`;
            loadUserActivityList();
            return;
        }

        subpane.innerHTML = `
            <div class="portal-card">
                <form onsubmit="handleUpdateUserProfile(event)" style="display:flex;flex-direction:column;gap:1rem;">
                    <div class="portal-subpanel">
                        <div style="font-size:0.82rem;font-weight:700;color:var(--ink);margin-bottom:0.55rem;">Foto Profil</div>
                        <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                            <label class="btn-subtle btn-xs" style="cursor:pointer;">
                                Unggah Foto
                                <input type="file" accept="image/*" style="display:none;" onchange="handleAvatarFileSelect(event)">
                            </label>
                            ${P().PRESET_AVATARS.map(p => `
                                <button type="button" class="avatar-preset-btn" onclick="selectPresetAvatar('${p.url}')" title="${esc(p.label)}">
                                    <img src="${p.url}" alt="${esc(p.label)}">
                                </button>
                            `).join('')}
                            <button type="button" class="btn-subtle btn-xs" onclick="resetAvatarToInitial()">Gunakan Inisial</button>
                        </div>
                    </div>

                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(240px,100%),1fr));gap:0.85rem;">
                        <div>
                            <label class="field-lbl">Nama Lengkap</label>
                            <input type="text" id="edit-fullname" class="portal-input" value="${esc(user.full_name || '')}" required>
                        </div>
                        <div>
                            <label class="field-lbl">Nomor WhatsApp / Kontak</label>
                            <input type="text" id="edit-contact" class="portal-input" value="${esc(user.contact_info || '')}" required>
                        </div>
                    </div>

                    <div>
                        <label class="field-lbl">Remote Controller yang Digunakan</label>
                        <div id="edit-remotes-grid" class="checklist-grid"></div>
                    </div>

                    <div>
                        <label class="field-lbl">Drone yang Digunakan</label>
                        <div id="edit-drones-grid" class="checklist-grid"></div>
                    </div>

                    <div style="border-top:1px solid var(--line);padding-top:0.85rem;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:0.85rem;">
                        <div>
                            <label class="field-lbl">Username Baru (Opsional)</label>
                            <input type="text" id="edit-username" class="portal-input" placeholder="Kosongkan jika tetap @${esc(user.username)}">
                        </div>
                        <div>
                            <label class="field-lbl">Kata Sandi Baru (Opsional)</label>
                            <input type="password" id="edit-newpass" class="portal-input" placeholder="Kosongkan jika tidak ganti sandi">
                        </div>
                        <div>
                            <label class="field-lbl">Kata Sandi Saat Ini (Wajib untuk Simpan)</label>
                            <input type="password" id="edit-curpass" class="portal-input" placeholder="Masukkan sandi saat ini" required>
                        </div>
                    </div>

                    <div id="edit-profile-alert" class="inline-alert" style="display:none;"></div>

                    <div style="display:flex;justify-content:flex-end;">
                        <button type="submit" id="btn-save-profile" class="btn-teal">Simpan Perubahan Profil</button>
                    </div>
                </form>
            </div>
        `;

        P().populateChecklistGrid('edit-remotes-grid', P().AVAILABLE_REMOTES, user.remotes || []);
        P().populateChecklistGrid('edit-drones-grid', P().AVAILABLE_DRONES, user.drones || []);
    }

    async function handleUpdateUserProfile(e) {
        e.preventDefault();
        const user = P().getActivePilotUser();
        if (!user || !sb()) return;

        const fullName = document.getElementById('edit-fullname').value.trim();
        const contact = document.getElementById('edit-contact').value.trim();
        const newU = document.getElementById('edit-username').value.trim() || null;
        const newP = document.getElementById('edit-newpass').value.trim() || null;
        const curP = document.getElementById('edit-curpass').value;
        const remotes = P().getSelectedChecklistValues('edit-remotes-grid');
        const drones = P().getSelectedChecklistValues('edit-drones-grid');
        const alertBox = document.getElementById('edit-profile-alert');
        const btn = document.getElementById('btn-save-profile');

        if (!curP) {
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.textContent = 'Kata sandi saat ini wajib diisi.';
            }
            return;
        }

        if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
        if (alertBox) alertBox.style.display = 'none';

        const avatarToSend = pendingAvatarDataUrl === undefined ? (user.avatar_url || null) : (pendingAvatarDataUrl || null);

        try {
            const { data, error } = await sb().rpc('user_update_profile', {
                p_user_id: user.id,
                p_password_check: curP,
                p_new_username: newU,
                p_new_password: newP,
                p_name: fullName,
                p_contact: contact,
                p_remotes: remotes,
                p_drones: drones,
                p_avatar_url: avatarToSend
            });

            if (error || !data) {
                if (alertBox) {
                    alertBox.style.display = 'block';
                    alertBox.textContent = (error && error.message) || 'Gagal menyimpan perubahan.';
                }
                return;
            }

            const newPlainPass = newP || curP;
            data.password_plain = newPlainPass;
            pendingAvatarDataUrl = undefined;
            P().saveActivePilotUser(data);
            P().syncAdminSessionFromPilot();
            P().refreshTopNav();
            if (typeof global.loadUserOwnLicensesFromServer === 'function') {
                await global.loadUserOwnLicensesFromServer(false);
            }
            renderUserAccountWorkspace();
            P().showToast('Profil & akun berhasil diperbarui.');
        } catch (err) {
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.textContent = err.message || 'Gangguan jaringan.';
            }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Simpan Perubahan Profil'; }
        }
    }

    async function loadUserActivityList() {
        const user = P().getActivePilotUser();
        const container = document.getElementById('user-activity-list');
        if (!container || !user || !sb()) return;
        if (userActivityLoaded) return;

        try {
            const { data, error } = await sb().rpc('get_user_contributions', { p_user_id: user.id });
            userActivityLoaded = true;
            if (error || !data) {
                container.innerHTML = `<div class="portal-empty-inline">Gagal memuat riwayat aktivitas.</div>`;
                return;
            }
            const qs = Array.isArray(data.questions) ? data.questions : [];
            const cs = Array.isArray(data.comments) ? data.comments : [];

            if (qs.length === 0 && cs.length === 0) {
                container.innerHTML = `<div class="portal-empty-inline">Belum ada pertanyaan maupun tanggapan forum.</div>`;
                return;
            }

            let html = '';
            if (qs.length > 0) {
                html += `<div style="font-weight:700;color:var(--ink);font-size:0.9rem;margin-bottom:0.5rem;">Pertanyaan yang Diajukan (${qs.length})</div>`;
                html += qs.map(q => `
                    <div class="portal-subpanel" style="display:flex;justify-content:space-between;align-items:center;gap:0.5rem;margin-bottom:0.45rem;cursor:pointer;" onclick="navigateToQuestion('${q.id}')">
                        <div>
                            <div style="font-weight:600;color:var(--ink);font-size:0.88rem;">${esc(q.question_title)}</div>
                            <div style="font-size:0.75rem;color:var(--slate-muted);">${esc(P().formatDateShort(q.created_at))}</div>
                        </div>
                        <span class="status-text ${q.status === 'approved' ? 'is-ok' : 'is-wait'}">${q.status === 'approved' ? 'Terjawab' : 'Menunggu'}</span>
                    </div>
                `).join('');
            }
            if (cs.length > 0) {
                html += `<div style="font-weight:700;color:var(--ink);font-size:0.9rem;margin:0.9rem 0 0.5rem;">Tanggapan Pilot (${cs.length})</div>`;
                html += cs.map(c => `
                    <div class="portal-subpanel" style="margin-bottom:0.45rem;cursor:pointer;" onclick="navigateToQuestion('${c.question_id}')">
                        <div style="font-size:0.76rem;color:var(--teal-deep);font-weight:700;">Pada topik: ${esc(c.question_title || '#' + c.question_id)}</div>
                        <div style="font-size:0.85rem;color:#1E293B;margin-top:0.2rem;">${esc(c.comment_text)}</div>
                    </div>
                `).join('');
            }
            container.innerHTML = html;
        } catch (err) {
            container.innerHTML = `<div class="portal-empty-inline">${esc(err.message)}</div>`;
        }
    }

    // =========================================================================
    // ADMIN WORKSPACE: KELOLA AKUN TERPADU (FORUM + LISENSI + PERAN)
    // =========================================================================
    async function fetchAdminUsers() {
        const st = P().state;
        if (!st.activeAdminUser || !st.activeAdminPass || !sb()) return;
        const creds = { admin_user: st.activeAdminUser, admin_pass: st.activeAdminPass };
        const [fRes, aRes] = await Promise.allSettled([
            sb().rpc('admin_list_forum_users', creds),
            sb().rpc('admin_list_users', creds)
        ]);
        if (fRes.status === 'fulfilled' && !fRes.value.error && Array.isArray(fRes.value.data)) {
            latestAdminForumUsers = fRes.value.data;
        }
        if (aRes.status === 'fulfilled' && !aRes.value.error && Array.isArray(aRes.value.data)) {
            latestAdminUsers = aRes.value.data;
        }
        const navBadge = document.getElementById('nav-admin-count-akun');
        if (navBadge) {
            const cnt = getCombinedAccountsList().length;
            navBadge.textContent = cnt;
            navBadge.style.display = cnt > 0 ? 'inline-flex' : 'none';
        }
        if (st.mode === 'admin' && st.adminTab === 'akun') {
            renderAdminAccountsWorkspace();
        }
    }

    function getCombinedAccountsList() {
        const map = new Map();
        const appointed = P().getAppointedSuperAdmins();

        (latestAdminForumUsers || []).forEach(u => {
            const key = String(u.username || '').trim().toLowerCase();
            if (!key) return;
            const roleRaw = String(u.role || 'user').toLowerCase();
            const isOwn = P().isOwnerUsername(key);
            const isSup = isOwn || roleRaw === 'superadmin' || appointed.includes(key);
            const isAdm = isSup || roleRaw === 'admin';
            map.set(key, Object.assign({}, u, {
                username: u.username,
                isOwner: isOwn,
                isSuperAdmin: isSup,
                isAdmin: isAdm,
                role: isOwn || isSup ? 'superadmin' : (isAdm ? 'admin' : 'user'),
                adminRecordId: null
            }));
        });

        (latestAdminUsers || []).forEach(a => {
            const key = String(a.username || '').trim().toLowerCase();
            if (!key) return;
            const isOwn = P().isOwnerUsername(key);
            const isSup = isOwn || String(a.role || '').toLowerCase() === 'superadmin' || appointed.includes(key);
            if (map.has(key)) {
                const ex = map.get(key);
                ex.isAdmin = true;
                ex.isOwner = isOwn;
                ex.isSuperAdmin = ex.isSuperAdmin || isSup;
                ex.role = (ex.isOwner || ex.isSuperAdmin) ? 'superadmin' : 'admin';
                ex.adminRecordId = a.id;
            } else {
                map.set(key, {
                    id: null,
                    adminRecordId: a.id,
                    username: a.username,
                    full_name: a.display_name || a.username,
                    contact_info: '',
                    total_points: 0,
                    star_level: 1,
                    isOwner: isOwn,
                    isSuperAdmin: isSup,
                    isAdmin: true,
                    role: isOwn || isSup ? 'superadmin' : 'admin',
                    created_at: a.created_at
                });
            }
        });

        return Array.from(map.values()).sort((a, b) => {
            const score = x => x.isOwner ? 4 : (x.isSuperAdmin ? 3 : (x.isAdmin ? 2 : 1));
            const diff = score(b) - score(a);
            if (diff !== 0) return diff;
            return String(a.full_name || a.username).localeCompare(String(b.full_name || b.username));
        });
    }

    function handleAdminAccountSearch(val) {
        adminAccountSearch = val || '';
        renderAdminAccountsListOnly();
    }

    function setAdminAccountFilter(val) {
        adminAccountFilter = val || 'all';
        renderAdminAccountsListOnly();
    }

    function toggleExpandAdminAccount(encodedKey) {
        const target = decodeURIComponent(String(encodedKey || ''));
        expandedAdminAccountKey = (expandedAdminAccountKey === target) ? '' : target;
        renderAdminAccountsListOnly();
    }

    function renderAdminAccountsWorkspace() {
        const container = document.getElementById('admin-akun-body');
        if (!container) return;

        const accounts = getCombinedAccountsList();
        const snap = typeof global.getLicensesSnapshot === 'function' ? global.getLicensesSnapshot() : { licenses: [], doesLicenseMatchUser: () => false };
        const adminCount = accounts.filter(a => a.isAdmin).length;
        const licensedCount = accounts.filter(a => snap.licenses.some(l => snap.doesLicenseMatchUser(l, a, false))).length;

        container.innerHTML = `
            <div class="section-head">
                <div>
                    <h1 class="section-title">Kelola Akun &amp; Peran</h1>
                    <p class="section-sub">Kelola seluruh akun pilot, keterhubungan lisensi, poin reputasi, kata sandi, dan hak akses admin.</p>
                </div>
                <div style="display:flex;gap:0.45rem;flex-wrap:wrap;">
                    <button type="button" class="btn-subtle btn-sm" onclick="fetchAdminUsers()">Segarkan</button>
                    <button type="button" class="btn-teal btn-sm" onclick="openCreateUserDialog()">+ Tambah Akun</button>
                </div>
            </div>

            <div class="kpi-strip">
                <div class="kpi-box"><div class="kpi-lbl">Total Akun</div><div class="kpi-val">${accounts.length}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Akun Berlisensi</div><div class="kpi-val is-teal">${licensedCount}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Tim Admin</div><div class="kpi-val">${adminCount}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Total Lisensi</div><div class="kpi-val">${snap.licenses.length}</div></div>
            </div>

            <div class="toolbar-row">
                <div class="search-box" style="flex:1;min-width:220px;">
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                    <input type="text" class="search-input" value="${esc(adminAccountSearch)}" oninput="handleAdminAccountSearch(this.value)" placeholder="Cari nama, @username, kontak, atau kunci lisensi...">
                </div>
                <select class="portal-select" style="width:auto;" onchange="setAdminAccountFilter(this.value)">
                    <option value="all" ${adminAccountFilter === 'all' ? 'selected' : ''}>Semua Akun</option>
                    <option value="licensed" ${adminAccountFilter === 'licensed' ? 'selected' : ''}>Sudah Berlisensi</option>
                    <option value="active" ${adminAccountFilter === 'active' ? 'selected' : ''}>Lisensi Aktif</option>
                    <option value="locked" ${adminAccountFilter === 'locked' ? 'selected' : ''}>Lisensi Terkunci</option>
                    <option value="unlicensed" ${adminAccountFilter === 'unlicensed' ? 'selected' : ''}>Belum Berlisensi</option>
                    <option value="admins" ${adminAccountFilter === 'admins' ? 'selected' : ''}>Tim Admin</option>
                    <option value="unlinked" ${adminAccountFilter === 'unlinked' ? 'selected' : ''}>Lisensi Non-Akun</option>
                </select>
            </div>

            <div id="admin-accounts-list-slot"></div>
        `;
        renderAdminAccountsListOnly();
    }

    function renderAdminAccountsListOnly() {
        const slot = document.getElementById('admin-accounts-list-slot');
        if (!slot) return;

        const accounts = getCombinedAccountsList();
        const snap = typeof global.getLicensesSnapshot === 'function' ? global.getLicensesSnapshot() : { licenses: [], doesLicenseMatchUser: () => false };
        const q = adminAccountSearch.trim().toLowerCase();

        if (adminAccountFilter === 'unlinked') {
            const unlinked = snap.licenses.filter(l => {
                const linked = accounts.some(a => snap.doesLicenseMatchUser(l, a, false));
                if (linked) return false;
                if (!q) return true;
                return [l.customer_name, l.customer_contact, l.license_key].join(' ').toLowerCase().includes(q);
            });
            if (unlinked.length === 0) {
                slot.innerHTML = `<div class="portal-empty-card">Semua lisensi sudah terhubung dengan akun.</div>`;
                return;
            }
            slot.innerHTML = unlinked.map(l => `
                <div class="portal-card" style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.7rem;">
                    <div>
                        <strong style="color:var(--ink);">${esc(l.customer_name || 'Tanpa Nama')}</strong>
                        <div class="mono" style="font-size:0.78rem;color:var(--teal-deep);">${esc(l.license_key)}</div>
                        <div style="font-size:0.76rem;color:var(--slate-muted);">${esc(l.customer_contact || '-')} &bull; ${esc(snap.resolveAppName(l))}</div>
                    </div>
                    <div style="display:flex;gap:0.4rem;align-items:center;">
                        ${snap.renderTierBadge(l.tier_slug, l.app_slug)}
                        ${snap.renderStatusText(l)}
                        <button type="button" class="btn-subtle btn-xs" onclick="openSubscriptionDialog('${esc(l.id)}')">Hubungkan ke Akun</button>
                    </div>
                </div>
            `).join('');
            return;
        }

        const enriched = accounts.map(acc => {
            const lics = snap.licenses.filter(l => snap.doesLicenseMatchUser(l, acc, false));
            const activeCount = lics.filter(l => !l.is_locked).length;
            const lockedCount = lics.filter(l => l.is_locked).length;
            return { acc, lics, activeCount, lockedCount };
        });

        const filtered = enriched.filter(({ acc, lics, activeCount, lockedCount }) => {
            if (adminAccountFilter === 'licensed' && lics.length === 0) return false;
            if (adminAccountFilter === 'active' && activeCount === 0) return false;
            if (adminAccountFilter === 'locked' && lockedCount === 0) return false;
            if (adminAccountFilter === 'unlicensed' && lics.length > 0) return false;
            if (adminAccountFilter === 'admins' && !acc.isAdmin) return false;
            if (!q) return true;
            const accHit = [acc.full_name, acc.username, acc.contact_info, acc.role].join(' ').toLowerCase().includes(q);
            const licHit = lics.some(l => [l.license_key, l.tier_slug, l.app_slug].join(' ').toLowerCase().includes(q));
            return accHit || licHit;
        });

        if (filtered.length === 0) {
            slot.innerHTML = `<div class="portal-empty-card"><div style="font-weight:700;color:var(--ink);">Akun tidak ditemukan</div><div style="font-size:0.85rem;color:var(--slate-muted);margin-top:0.25rem;">Ubah filter atau kata kunci pencarian.</div></div>`;
            return;
        }

        const isOwner = P().isOwnerAccountActive();
        const isSup = P().isSuperAdminActive();

        slot.innerHTML = filtered.map(({ acc, lics, activeCount }) => {
            const accKey = String(acc.username || '').toLowerCase();
            const isExp = expandedAdminAccountKey === accKey;
            const avatar = P().renderUserAvatar(acc.avatar_url, acc.full_name, acc.username, 38);
            const roleText = acc.isOwner ? 'Owner' : (acc.isSuperAdmin ? 'Super Admin' : (acc.isAdmin ? 'Admin' : 'Pilot'));
            const canEditPass = !acc.isOwner || isOwner;
            const canDeleteThis = !acc.isOwner && (isOwner || (!acc.isSuperAdmin && (!acc.isAdmin || isSup)));

            let roleActions = '';
            if (!acc.isOwner && isOwner) {
                if (acc.isSuperAdmin) {
                    roleActions += `<button type="button" class="btn-subtle btn-xs" onclick="handleDemoteSuperAdmin('${esc(acc.username)}', 'admin')">Cabut Super Admin</button>`;
                } else if (acc.id) {
                    roleActions += `<button type="button" class="btn-subtle btn-xs" onclick="openAdminPromoteSuperModal(${acc.id}, '${esc(acc.username)}', '${esc(acc.full_name || acc.username)}')">Jadikan Super Admin</button>`;
                }
            }
            if (!acc.isOwner && isSup && !acc.isSuperAdmin) {
                if (acc.isAdmin) {
                    roleActions += `<button type="button" class="btn-subtle btn-xs" onclick="handleDemoteUserFromAdmin('${esc(acc.username)}')">Cabut Admin</button>`;
                } else if (acc.id) {
                    roleActions += `<button type="button" class="btn-subtle btn-xs" onclick="openAdminPromoteModal(${acc.id}, '${esc(acc.username)}', '${esc(acc.full_name || acc.username)}')">Jadikan Admin</button>`;
                }
            }

            return `
                <div class="lic-row-card ${isExp ? 'is-expanded' : ''}">
                    <div class="acc-row-top">
                        <div style="display:flex;align-items:center;gap:0.7rem;min-width:0;flex:1;cursor:pointer;" onclick="toggleExpandAdminAccount('${encodeURIComponent(accKey)}')">
                            ${avatar}
                            <div style="min-width:0;">
                                <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                                    <strong style="color:var(--ink);font-size:0.95rem;">${esc(acc.full_name || acc.username)}</strong>
                                    <span class="role-mark">${esc(roleText)}</span>
                                </div>
                                <div class="mono" style="font-size:0.76rem;color:var(--slate-muted);margin-top:0.12rem;">@${esc(acc.username)}${acc.contact_info ? ' • ' + esc(acc.contact_info) : ''}</div>
                            </div>
                        </div>

                        <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                            <span style="font-size:0.78rem;font-weight:700;color:${activeCount > 0 ? 'var(--teal-deep)' : 'var(--slate-muted)'};">${lics.length === 0 ? 'Belum Berlisensi' : `${activeCount}/${lics.length} Lisensi Aktif`}</span>
                            <button type="button" class="btn-teal btn-xs" onclick="openSubscriptionDialogForUser('${encodeURIComponent(acc.username)}')">+ Lisensi</button>
                            ${(acc.id && isSup && (!acc.isOwner || isOwner)) ? `<button type="button" class="btn-subtle btn-xs" onclick="openAdminAdjustPointsModal(${acc.id}, '${esc(acc.username)}', ${acc.total_points || 0})">Poin (${acc.total_points || 0})</button>` : ''}
                            ${canEditPass ? `<button type="button" class="btn-subtle btn-xs" onclick="openAdminResetPassModal('${acc.id ? 'forum' : 'admin'}', ${acc.id || acc.adminRecordId || 0}, '${esc(acc.username)}')">Sandi</button>` : ''}
                            ${roleActions}
                            ${canDeleteThis ? `<button type="button" class="btn-subtle btn-xs is-danger" onclick="handleAdminDeleteAccount('${esc(acc.username)}', '${esc(acc.full_name || acc.username)}', ${acc.isAdmin})">Hapus</button>` : ''}
                            <button type="button" class="btn-subtle btn-xs" onclick="toggleExpandAdminAccount('${encodeURIComponent(accKey)}')">${isExp ? 'Tutup' : 'Detail'}</button>
                        </div>
                    </div>

                    ${isExp ? `
                        <div class="lic-detail-pane">
                            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.6rem;">
                                <strong style="font-size:0.84rem;color:var(--ink);">Lisensi Terhubung ke @${esc(acc.username)} (${lics.length})</strong>
                                <button type="button" class="btn-teal btn-xs" onclick="openSubscriptionDialogForUser('${encodeURIComponent(acc.username)}')">+ Tambah Lisensi</button>
                            </div>
                            ${lics.length === 0 ? `<div class="portal-empty-inline">Akun ini belum memiliki lisensi.</div>` : lics.map(l => `
                                <div class="portal-subpanel" style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem;flex-wrap:wrap;margin-bottom:0.45rem;">
                                    <div>
                                        <span class="mono" style="font-size:0.8rem;font-weight:700;color:var(--teal-deep);">${esc(l.license_key)}</span>
                                        <span style="font-size:0.78rem;color:var(--slate-muted);margin-left:0.4rem;">${esc(snap.resolveAppName(l))} &bull; ${esc(snap.getLicenseRemainingLabel(l))}</span>
                                    </div>
                                    <div style="display:flex;gap:0.35rem;align-items:center;flex-wrap:wrap;">
                                        ${snap.renderTierBadge(l.tier_slug, l.app_slug)}
                                        ${snap.renderStatusText(l)}
                                        <button type="button" class="btn-subtle btn-xs" onclick="openCustomerDevicesDialog('${esc(l.id)}')">Perangkat</button>
                                        <button type="button" class="btn-subtle btn-xs" onclick="openSubscriptionDialog('${esc(l.id)}')">Edit</button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    ` : ''}
                </div>
            `;
        }).join('');
    }

    // =========================================================================
    // ADMIN DIALOGS: TAMBAH AKUN, RESET SANDI, POIN, PROMOTE/DEMOTE, HAPUS AKUN
    // =========================================================================
    function openCreateUserDialog() {
        const form = document.getElementById('create-user-form');
        if (form) form.reset();
        const alertBox = document.getElementById('cu-alert');
        if (alertBox) alertBox.style.display = 'none';
        document.getElementById('create-user-dialog')?.showModal();
    }

    async function handleCreateAccountFromConsole(e) {
        e.preventDefault();
        if (!P().isAdminActive() || !sb()) return;
        const fullName = document.getElementById('cu-fullname').value.trim();
        const contact = document.getElementById('cu-contact').value.trim();
        const username = document.getElementById('cu-username').value.trim();
        const password = document.getElementById('cu-password').value;
        const alertBox = document.getElementById('cu-alert');
        const btn = document.getElementById('cu-submit');

        if (fullName.length < 2 || contact.length < 5 || username.length < 3 || password.length < 6) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = 'Lengkapi nama, kontak, username (min. 3), dan sandi (min. 6).'; }
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
        if (alertBox) alertBox.style.display = 'none';

        try {
            const { data, error } = await sb().rpc('user_register', {
                p_username: username,
                p_password: password,
                p_name: fullName,
                p_contact: contact,
                p_remotes: [],
                p_drones: []
            });
            if (error || !data) {
                if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = error?.message || 'Gagal membuat akun.'; }
                return;
            }
            document.getElementById('create-user-dialog')?.close();
            await fetchAdminUsers();
            P().showToast(`Akun @${username} dibuat & tersinkron.`);
        } catch (err) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = err.message; }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Simpan Akun'; }
        }
    }

    function openAdminResetPassModal(type, id, username) {
        document.getElementById('reset-pass-type').value = type;
        document.getElementById('reset-pass-id').value = id;
        document.getElementById('reset-pass-username').value = username;
        document.getElementById('reset-pass-target-label').textContent = '@' + username;
        document.getElementById('reset-pass-new').value = '';
        const alertBox = document.getElementById('reset-pass-alert');
        if (alertBox) alertBox.style.display = 'none';
        document.getElementById('admin-reset-pass-modal')?.classList.add('is-open');
    }

    function closeAdminResetPassModal() {
        document.getElementById('admin-reset-pass-modal')?.classList.remove('is-open');
    }

    async function submitAdminResetPassword(e) {
        e.preventDefault();
        const st = P().state;
        const type = document.getElementById('reset-pass-type').value;
        const targetId = Number(document.getElementById('reset-pass-id').value);
        const username = document.getElementById('reset-pass-username').value;
        const newPass = document.getElementById('reset-pass-new').value.trim();
        const alertBox = document.getElementById('reset-pass-alert');
        const btn = document.getElementById('btn-submit-reset-pass');
        if (newPass.length < 6) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = 'Kata sandi baru minimal 6 karakter.'; }
            return;
        }
        if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
        try {
            let res;
            if (type === 'admin') {
                res = await sb().rpc('admin_reset_admin_password', {
                    admin_user: st.activeAdminUser, admin_pass: st.activeAdminPass,
                    target_admin_id: targetId, new_password: newPass
                });
            } else {
                res = await sb().rpc('admin_reset_user_password', {
                    admin_user: st.activeAdminUser, admin_pass: st.activeAdminPass,
                    target_user_id: targetId, new_password: newPass
                });
                const matchedAdm = latestAdminUsers.find(a => String(a.username || '').toLowerCase() === username.toLowerCase());
                if (!res.error && matchedAdm && matchedAdm.id) {
                    try {
                        await sb().rpc('admin_reset_admin_password', {
                            admin_user: st.activeAdminUser, admin_pass: st.activeAdminPass,
                            target_admin_id: matchedAdm.id, new_password: newPass
                        });
                    } catch (_) {}
                }
            }
            if (res.error) {
                if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = res.error.message; }
                return;
            }
            const cur = P().getActivePilotUser();
            if (cur && String(cur.username || '').toLowerCase() === username.toLowerCase()) {
                cur.password_plain = newPass;
                P().saveActivePilotUser(cur);
                P().syncAdminSessionFromPilot();
            }
            closeAdminResetPassModal();
            fetchAdminUsers();
            P().showToast(`Kata sandi @${username} direset.`);
        } catch (err) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = err.message; }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Simpan Kata Sandi'; }
        }
    }

    function openAdminAdjustPointsModal(userId, username, currentPoints) {
        if (!P().isSuperAdminActive()) return;
        document.getElementById('adjust-points-user-id').value = userId;
        document.getElementById('adjust-points-username-label').textContent = '@' + username;
        document.getElementById('adjust-points-input').value = currentPoints || 0;
        const alertBox = document.getElementById('adjust-points-alert');
        if (alertBox) alertBox.style.display = 'none';
        document.getElementById('admin-adjust-points-modal')?.classList.add('is-open');
    }

    function closeAdminAdjustPointsModal() {
        document.getElementById('admin-adjust-points-modal')?.classList.remove('is-open');
    }

    async function submitAdminAdjustPoints(e) {
        e.preventDefault();
        if (!P().isSuperAdminActive()) return;
        const st = P().state;
        const userId = Number(document.getElementById('adjust-points-user-id').value);
        const newPoints = Number(document.getElementById('adjust-points-input').value);
        const alertBox = document.getElementById('adjust-points-alert');
        const btn = document.getElementById('btn-submit-adjust-points');
        if (!userId || isNaN(newPoints)) return;

        if (btn) { btn.disabled = true; btn.textContent = 'Menyimpan...'; }
        try {
            const { error } = await sb().rpc('admin_adjust_user_points', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                target_user_id: userId,
                new_points: newPoints
            });
            if (error) {
                if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = error.message; }
                return;
            }
            closeAdminAdjustPointsModal();
            await fetchAdminUsers();
            P().showToast('Poin berhasil diperbarui.');
        } catch (err) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = err.message; }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Simpan Poin'; }
        }
    }

    function openAdminPromoteModal(userId, username, fullName) {
        if (!P().isSuperAdminActive()) return;
        document.getElementById('promote-target-user-id').value = userId;
        document.getElementById('promote-pilot-name').textContent = fullName || username;
        document.getElementById('promote-pilot-username').textContent = '@' + username;
        const alertBox = document.getElementById('promote-modal-alert');
        if (alertBox) alertBox.style.display = 'none';
        document.getElementById('admin-promote-modal')?.classList.add('is-open');
    }

    function closeAdminPromoteModal() {
        document.getElementById('admin-promote-modal')?.classList.remove('is-open');
    }

    async function submitAdminPromoteUser(e) {
        e.preventDefault();
        if (!P().isSuperAdminActive()) return;
        const st = P().state;
        const userId = Number(document.getElementById('promote-target-user-id').value);
        const alertBox = document.getElementById('promote-modal-alert');
        const btn = document.getElementById('btn-submit-promote');
        if (!userId) return;

        if (btn) { btn.disabled = true; btn.textContent = 'Memproses...'; }
        try {
            const { error } = await sb().rpc('admin_promote_user_to_admin', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                target_user_id: userId,
                custom_password: null
            });
            if (error) {
                if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = error.message; }
                return;
            }
            closeAdminPromoteModal();
            await fetchAdminUsers();
            P().showToast('Pengguna diangkat sebagai Admin.');
        } catch (err) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = err.message; }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Konfirmasi Angkat Admin'; }
        }
    }

    async function handleDemoteUserFromAdmin(targetUsername) {
        if (!P().isSuperAdminActive() || P().isOwnerUsername(targetUsername)) return;
        if (!confirm(`Cabut hak akses Admin untuk @${targetUsername}?`)) return;
        const st = P().state;
        try {
            const { error } = await sb().rpc('admin_demote_user_from_admin', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                target_username: targetUsername
            });
            if (error) {
                P().showToast('Gagal: ' + error.message, 'err');
                return;
            }
            await fetchAdminUsers();
            P().showToast(`Akses Admin @${targetUsername} dicabut.`);
        } catch (err) {
            P().showToast(err.message, 'err');
        }
    }

    function openAdminPromoteSuperModal(userId, username, fullName) {
        if (!P().isOwnerAccountActive()) return;
        document.getElementById('promote-super-target-user-id').value = userId;
        document.getElementById('promote-super-pilot-name').textContent = fullName || username;
        document.getElementById('promote-super-pilot-username').textContent = '@' + username;
        const alertBox = document.getElementById('promote-super-modal-alert');
        if (alertBox) alertBox.style.display = 'none';
        document.getElementById('admin-promote-superadmin-modal')?.classList.add('is-open');
    }

    function closeAdminPromoteSuperModal() {
        document.getElementById('admin-promote-superadmin-modal')?.classList.remove('is-open');
    }

    async function submitAdminPromoteSuperAdmin(e) {
        e.preventDefault();
        if (!P().isOwnerAccountActive()) return;
        const st = P().state;
        const userId = Number(document.getElementById('promote-super-target-user-id').value);
        const rawUsername = (document.getElementById('promote-super-pilot-username').textContent || '').replace(/^@/, '').trim();
        const alertBox = document.getElementById('promote-super-modal-alert');
        const btn = document.getElementById('btn-submit-promote-super');
        if (!userId) return;

        if (btn) { btn.disabled = true; btn.textContent = 'Memproses...'; }
        try {
            const { data, error } = await sb().rpc('admin_promote_user_to_superadmin', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                target_user_id: userId
            });
            if (error || (data && data.success === false)) {
                const msg = data?.message || error?.message || '';
                if (/admin_promote_user_to_superadmin|404|PGRST202|does not exist/i.test(msg)) {
                    await sb().rpc('admin_promote_user_to_admin', {
                        admin_user: st.activeAdminUser,
                        admin_pass: st.activeAdminPass,
                        target_user_id: userId,
                        custom_password: null
                    });
                } else {
                    if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = msg; }
                    return;
                }
            }
            const list = P().getAppointedSuperAdmins();
            if (rawUsername) {
                list.push(rawUsername.toLowerCase());
                P().saveAppointedSuperAdmins(list);
            }
            closeAdminPromoteSuperModal();
            await fetchAdminUsers();
            P().showToast(`@${rawUsername} diangkat sebagai Super Admin.`);
        } catch (err) {
            if (alertBox) { alertBox.style.display = 'block'; alertBox.textContent = err.message; }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Konfirmasi Super Admin'; }
        }
    }

    async function handleDemoteSuperAdmin(targetUsername, defaultRole = 'admin') {
        if (!P().isOwnerAccountActive() || P().isOwnerUsername(targetUsername)) return;
        if (!confirm(`Cabut status Super Admin untuk @${targetUsername}?`)) return;
        const st = P().state;
        try {
            const nextList = P().getAppointedSuperAdmins().filter(u => u !== targetUsername.toLowerCase());
            P().saveAppointedSuperAdmins(nextList);
            await sb().rpc('admin_demote_superadmin', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                target_username: targetUsername,
                downgrade_to_role: defaultRole || 'admin'
            });
            await fetchAdminUsers();
            P().showToast(`Status Super Admin @${targetUsername} dicabut.`);
        } catch (err) {
            P().showToast(err.message, 'err');
        }
    }

    async function handleAdminDeleteAccount(targetUsername, targetFullName, isAdminTarget) {
        if (P().isOwnerUsername(targetUsername)) {
            P().showToast('Akun Utama dilindungi penuh.', 'err');
            return;
        }
        const st = P().state;
        if (isAdminTarget && !P().isSuperAdminActive()) {
            P().showToast('Hanya Super Admin yang berhak menghapus akun Admin.', 'err');
            return;
        }
        if (!confirm(`Hapus permanen akun ${targetFullName} (@${targetUsername}) beserta komentarnya?`)) return;
        try {
            const { data, error } = await sb().rpc('admin_delete_account', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                target_username: targetUsername
            });
            if (error) {
                P().showToast('Gagal menghapus: ' + error.message, 'err');
                return;
            }
            await fetchAdminUsers();
            if (typeof global.loadAllForumComments === 'function') global.loadAllForumComments();
            P().showToast(data?.message || `Akun @${targetUsername} dihapus.`);
        } catch (err) {
            P().showToast(err.message, 'err');
        }
    }

    // Export globals
    global.renderUserAccountWorkspace = renderUserAccountWorkspace;
    global.switchUserAccountSubTab = switchUserAccountSubTab;
    global.selectPresetAvatar = selectPresetAvatar;
    global.resetAvatarToInitial = resetAvatarToInitial;
    global.handleAvatarFileSelect = handleAvatarFileSelect;
    global.handleUpdateUserProfile = handleUpdateUserProfile;

    global.fetchAdminUsers = fetchAdminUsers;
    global.getCombinedAccountsList = getCombinedAccountsList;
    global.renderAdminAccountsWorkspace = renderAdminAccountsWorkspace;
    global.handleAdminAccountSearch = handleAdminAccountSearch;
    global.setAdminAccountFilter = setAdminAccountFilter;
    global.toggleExpandAdminAccount = toggleExpandAdminAccount;
    global.openCreateUserDialog = openCreateUserDialog;
    global.handleCreateAccountFromConsole = handleCreateAccountFromConsole;
    global.openAdminResetPassModal = openAdminResetPassModal;
    global.closeAdminResetPassModal = closeAdminResetPassModal;
    global.submitAdminResetPassword = submitAdminResetPassword;
    global.openAdminAdjustPointsModal = openAdminAdjustPointsModal;
    global.closeAdminAdjustPointsModal = closeAdminAdjustPointsModal;
    global.submitAdminAdjustPoints = submitAdminAdjustPoints;
    global.openAdminPromoteModal = openAdminPromoteModal;
    global.closeAdminPromoteModal = closeAdminPromoteModal;
    global.submitAdminPromoteUser = submitAdminPromoteUser;
    global.handleDemoteUserFromAdmin = handleDemoteUserFromAdmin;
    global.openAdminPromoteSuperModal = openAdminPromoteSuperModal;
    global.closeAdminPromoteSuperModal = closeAdminPromoteSuperModal;
    global.submitAdminPromoteSuperAdmin = submitAdminPromoteSuperAdmin;
    global.handleDemoteSuperAdmin = handleDemoteSuperAdmin;
    global.handleAdminDeleteAccount = handleAdminDeleteAccount;
})(window);
