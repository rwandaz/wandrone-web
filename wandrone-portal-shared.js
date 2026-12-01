/**
 * ============================================================================
 * WANDRONE PORTAL TERPADU — SHARED CORE, AUTH, ROUTING & SESSION SYNC
 * ============================================================================
 */
(function (global) {
    'use strict';

    const SUPABASE_URL = global.WAN_SUPABASE_URL || 'https://vzrlpyzbqiunkmpmjmqn.supabase.co';
    const SUPABASE_ANON_KEY = global.WAN_SUPABASE_ANON_KEY || 'sb_publishable_AxPOTAiZZYuMyiq3_8vieA_FgKUcH1P';

    const PILOT_STORAGE_KEY = 'wan_pilot_user_session';
    const APPOINTED_SUPERADMINS_KEY = 'wan_appointed_superadmins_v1';
    const ADMIN_SESSION_USER_KEY = 'wandrone_admin_user';
    const ADMIN_SESSION_PASS_KEY = 'wandrone_admin_pass';
    const ADMIN_SESSION_ROLE_KEY = 'wandrone_admin_role';

    const AVAILABLE_REMOTES = [
        'DJI RC 2', 'DJI RC', 'DJI RC Pro', 'DJI RC Pro 2',
        'DJI RC-N1', 'DJI RC-N2', 'DJI RC-N3', 'DJI RC Plus', 'Lainnya'
    ];
    const AVAILABLE_DRONES = [
        'DJI Mini 3', 'DJI Mini 3 Pro', 'DJI Mini 4 Pro', 'DJI Mini 5 Pro',
        'DJI Air 3', 'DJI Air 3S', 'DJI Mavic 3', 'DJI Mavic 3 Classic',
        'DJI Mavic 3 Pro', 'DJI Mavic 3 Enterprise', 'DJI Mavic 4 Pro', 'DJI Matrice 4E', 'Lainnya'
    ];
    const PRESET_AVATARS = [
        {
            id: 'preset_pilot_teal',
            label: 'Pilot Teal',
            url: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#0F766E"/><circle cx="64" cy="48" r="22" fill="#2DD4BF"/><path d="M24 114c4-24 22-36 40-36s36 12 40 36" fill="#CCFBF1"/><path d="M40 44h48l-4 10H44z" fill="#0A0E16" opacity="0.85"/></svg>')
        },
        {
            id: 'preset_quadcopter',
            label: 'Drone Quad',
            url: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#0A0E16"/><g stroke="#2DD4BF" stroke-width="5" stroke-linecap="round" fill="none"><line x1="34" y1="34" x2="94" y2="94"/><line x1="94" y1="34" x2="34" y2="94"/><circle cx="32" cy="32" r="14" stroke="#99F6E4" stroke-width="3"/><circle cx="96" cy="32" r="14" stroke="#99F6E4" stroke-width="3"/><circle cx="32" cy="96" r="14" stroke="#99F6E4" stroke-width="3"/><circle cx="96" cy="96" r="14" stroke="#99F6E4" stroke-width="3"/></g><rect x="52" y="48" width="24" height="32" rx="8" fill="#2DD4BF"/></svg>')
        },
        {
            id: 'preset_rc_pro',
            label: 'Remote RC',
            url: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#1E293B"/><rect x="22" y="34" width="84" height="60" rx="14" fill="#0F172A" stroke="#2DD4BF" stroke-width="4"/><rect x="36" y="46" width="56" height="32" rx="4" fill="#0F766E"/><circle cx="34" cy="84" r="6" fill="#2DD4BF"/><circle cx="94" cy="84" r="6" fill="#2DD4BF"/><line x1="44" y1="22" x2="44" y2="34" stroke="#94A3B8" stroke-width="4" stroke-linecap="round"/><line x1="84" y1="22" x2="84" y2="34" stroke="#94A3B8" stroke-width="4" stroke-linecap="round"/></svg>')
        },
        {
            id: 'preset_mapping_amber',
            label: 'Surveyor',
            url: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#1E3A5F"/><path d="M16 94 L46 56 L72 78 L92 46 L112 94 Z" fill="#0F766E" stroke="#2DD4BF" stroke-width="3" stroke-linejoin="round"/><circle cx="88" cy="34" r="10" fill="#FBBF24"/></svg>')
        },
        {
            id: 'preset_shield_gold',
            label: 'Komandan',
            url: 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><rect width="128" height="128" fill="#0A0E16"/><path d="M64 20 L102 36 V66 C102 90 64 108 64 108 C64 108 26 90 26 66 V36 Z" fill="#0F766E" stroke="#FBBF24" stroke-width="4"/><polygon points="64,42 70,56 85,56 73,65 78,80 64,71 50,80 55,65 43,56 58,56" fill="#FBBF24"/></svg>')
        }
    ];

    const supabaseClient = (typeof global.supabase !== 'undefined' && global.supabase.createClient)
        ? global.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
        : null;

    const state = {
        mode: 'user',           // 'user' | 'admin'
        userTab: 'forum',       // 'forum' | 'lisensi' | 'akun'
        adminTab: 'lisensi',    // 'lisensi' | 'forum' | 'akun' | 'statistik'
        activeAdminUser: '',
        activeAdminPass: '',
        activeAdminRole: '',
        pendingAdminRedirect: false,
        pendingTabAfterLogin: null,
        pendingPostDeepLink: null
    };

    function escapeHtml(text) {
        if (text === null || text === undefined) return '';
        return String(text)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    }

    function showToast(msg, variant = 'ok') {
        const toast = document.getElementById('portalToast');
        if (!toast) return;
        toast.textContent = msg;
        toast.className = 'portal-toast show ' + (variant === 'err' ? 'is-err' : 'is-ok');
        clearTimeout(showToast._t);
        showToast._t = setTimeout(() => {
            toast.classList.remove('show');
        }, 3800);
    }

    function normalizePhoneDigits(str) {
        const digits = String(str || '').replace(/[^0-9]/g, '');
        if (!digits) return '';
        return digits.startsWith('0') ? ('62' + digits.slice(1)) : digits;
    }

    function buildWhatsappHref(contact) {
        const digits = normalizePhoneDigits(contact);
        if (digits.length < 8) return '';
        return 'https://wa.me/' + digits;
    }

    function formatRelativeTime(isoStr) {
        if (!isoStr) return '';
        const diffSec = Math.floor((Date.now() - new Date(isoStr).getTime()) / 1000);
        if (isNaN(diffSec) || diffSec < 0) return '';
        if (diffSec < 60) return 'Baru saja';
        const mins = Math.floor(diffSec / 60);
        if (mins < 60) return mins + 'm lalu';
        const hrs = Math.floor(mins / 60);
        if (hrs < 24) return hrs + 'j lalu';
        const days = Math.floor(hrs / 24);
        if (days < 7) return days + 'h lalu';
        return new Date(isoStr).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' });
    }

    function formatDateShort(isoStr) {
        if (!isoStr) return '—';
        try {
            return new Date(isoStr).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' });
        } catch (_) {
            return '—';
        }
    }

    function formatDateTime(isoStr) {
        if (!isoStr) return '—';
        try {
            return new Date(isoStr).toLocaleString('id-ID', {
                day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
            });
        } catch (_) {
            return '—';
        }
    }

    function getLevelInfo(points) {
        const pts = Number(points || 0);
        if (pts >= 100) return { stars: 5, label: 'Master Pilot', nextPts: null };
        if (pts >= 50) return { stars: 4, label: 'Senior Pilot', nextPts: 100 };
        if (pts >= 25) return { stars: 3, label: 'Explorer Pilot', nextPts: 50 };
        if (pts >= 10) return { stars: 2, label: 'Active Pilot', nextPts: 25 };
        return { stars: 1, label: 'Rookie Pilot', nextPts: 10 };
    }

    function renderStarSvg(starCount, maxStars = 5) {
        const s = Math.max(1, Math.min(maxStars, Number(starCount || 1)));
        let html = '<span style="display:inline-flex;align-items:center;gap:1px;" title="Reputasi ' + s + ' Bintang">';
        for (let i = 1; i <= maxStars; i++) {
            const filled = i <= s;
            html += `<svg width="12" height="12" viewBox="0 0 24 24" fill="${filled ? '#F59E0B' : 'none'}" stroke="${filled ? '#D97706' : '#CBD5E1'}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"></polygon></svg>`;
        }
        html += '</span>';
        return html;
    }

    function renderUserAvatar(avatarUrl, fullName, username, sizePx = 36) {
        const sz = Number(sizePx) || 36;
        const nameSource = (fullName || username || 'P').trim();
        const parts = nameSource.split(/\s+/).filter(Boolean);
        const initials = (parts.length >= 2
            ? (parts[0][0] + parts[parts.length - 1][0])
            : nameSource.slice(0, 2)).toUpperCase();

        const palette = ['#0F766E', '#1E40AF', '#0369A1', '#4338CA', '#047857', '#B45309'];
        let hash = 0;
        for (let i = 0; i < nameSource.length; i++) hash = ((hash << 5) - hash) + nameSource.charCodeAt(i);
        const bg = palette[Math.abs(hash) % palette.length];
        const fontSize = Math.max(10, Math.round(sz * 0.37));

        if (avatarUrl && typeof avatarUrl === 'string' && (avatarUrl.startsWith('data:image/') || avatarUrl.startsWith('http'))) {
            return `<span style="width:${sz}px;height:${sz}px;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;border:1.5px solid #CBD5E1;background:#0F172A;"><img src="${escapeHtml(avatarUrl)}" alt="${escapeHtml(nameSource)}" style="width:100%;height:100%;object-fit:cover;display:block;"></span>`;
        }
        return `<span style="width:${sz}px;height:${sz}px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;background:${bg};color:#FFFFFF;font-family:var(--display);font-weight:700;font-size:${fontSize}px;letter-spacing:0.03em;border:1.5px solid rgba(255,255,255,0.22);line-height:1;user-select:none;">${escapeHtml(initials)}</span>`;
    }

    function populateChecklistGrid(containerId, items, selectedArray = []) {
        const container = document.getElementById(containerId);
        if (!container) return;
        const selSet = new Set((selectedArray || []).map(x => String(x)));
        container.innerHTML = items.map(item => {
            const isChecked = selSet.has(item);
            return `<label class="checklist-pill">
                <input type="checkbox" value="${escapeHtml(item)}" ${isChecked ? 'checked' : ''}>
                <span>${escapeHtml(item)}</span>
            </label>`;
        }).join('');
    }

    function getSelectedChecklistValues(containerId) {
        const container = document.getElementById(containerId);
        if (!container) return [];
        return Array.from(container.querySelectorAll('input[type="checkbox"]:checked')).map(cb => cb.value);
    }

    function getActivePilotUser() {
        try {
            const raw = localStorage.getItem(PILOT_STORAGE_KEY);
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    function saveActivePilotUser(userData) {
        if (!userData) return;
        try {
            localStorage.setItem(PILOT_STORAGE_KEY, JSON.stringify(userData));
        } catch (err) {
            if (userData.avatar_url) {
                const lite = Object.assign({}, userData, { avatar_url: '' });
                try {
                    localStorage.setItem(PILOT_STORAGE_KEY, JSON.stringify(lite));
                } catch (_) {}
            }
        }
    }

    function clearActivePilotUser() {
        localStorage.removeItem(PILOT_STORAGE_KEY);
    }

    function getAppointedSuperAdmins() {
        try {
            const raw = localStorage.getItem(APPOINTED_SUPERADMINS_KEY);
            const arr = raw ? JSON.parse(raw) : [];
            return Array.isArray(arr) ? arr.map(u => String(u).toLowerCase()) : [];
        } catch (_) {
            return [];
        }
    }

    function saveAppointedSuperAdmins(arr) {
        try {
            localStorage.setItem(APPOINTED_SUPERADMINS_KEY, JSON.stringify(Array.from(new Set(arr.map(u => String(u).toLowerCase())))));
        } catch (_) {}
    }

    function isOwnerUsername(username) {
        return String(username || '').toLowerCase() === 'rwandaz';
    }

    function isOwnerAccountActive() {
        const user = getActivePilotUser();
        const cur = state.activeAdminUser || (user ? user.username : '');
        return isOwnerUsername(cur);
    }

    function isSuperAdminUsername(username, roleHint) {
        const u = String(username || '').toLowerCase();
        if (!u) return false;
        if (isOwnerUsername(u)) return true;
        if (String(roleHint || '').toLowerCase() === 'superadmin') return true;
        return getAppointedSuperAdmins().includes(u);
    }

    function isSuperAdminActive() {
        if (isOwnerAccountActive()) return true;
        const user = getActivePilotUser();
        const cur = state.activeAdminUser || (user ? user.username : '');
        if (!cur) return false;
        const role = state.activeAdminRole || (user ? user.role : '');
        return isSuperAdminUsername(cur, role);
    }

    function isAdminActive() {
        if (state.activeAdminUser && state.activeAdminPass) return true;
        const user = getActivePilotUser();
        return !!(user && (user.role === 'admin' || user.role === 'superadmin' || isOwnerUsername(user.username)));
    }

    function syncAdminSessionFromPilot() {
        const user = getActivePilotUser();
        if (user && (user.role === 'admin' || user.role === 'superadmin' || isOwnerUsername(user.username)) && user.password_plain) {
            state.activeAdminUser = user.username;
            state.activeAdminPass = user.password_plain;
            state.activeAdminRole = isOwnerUsername(user.username) ? 'superadmin' : user.role;
            sessionStorage.setItem(ADMIN_SESSION_USER_KEY, state.activeAdminUser);
            sessionStorage.setItem(ADMIN_SESSION_PASS_KEY, state.activeAdminPass);
            sessionStorage.setItem(ADMIN_SESSION_ROLE_KEY, state.activeAdminRole);
            return true;
        }
        const savedUser = sessionStorage.getItem(ADMIN_SESSION_USER_KEY);
        const savedPass = sessionStorage.getItem(ADMIN_SESSION_PASS_KEY);
        const savedRole = sessionStorage.getItem(ADMIN_SESSION_ROLE_KEY) || '';
        if (savedUser && savedPass) {
            state.activeAdminUser = savedUser;
            state.activeAdminPass = savedPass;
            state.activeAdminRole = savedRole;
            return true;
        }
        return false;
    }

    async function syncPilotUserStats() {
        const user = getActivePilotUser();
        if (!user || !user.username || !user.password_plain || !supabaseClient) return;
        try {
            const { data, error } = await supabaseClient.rpc('user_login', {
                p_username: user.username,
                p_password: user.password_plain
            });
            if (!error && data && data.id) {
                data.password_plain = user.password_plain;
                saveActivePilotUser(data);
                syncAdminSessionFromPilot();
                refreshTopNav();
                if (typeof global.refreshCurrentPortalView === 'function') {
                    global.refreshCurrentPortalView(false);
                }
            }
        } catch (_) {}
    }

    function syncUrlState() {
        try {
            const url = new URL(global.location.href);
            url.searchParams.delete('mode');
            url.searchParams.delete('atab');
            url.searchParams.delete('admin');
            if (state.mode === 'admin') {
                url.searchParams.set('admin', '1');
                url.searchParams.set('tab', state.adminTab);
            } else {
                url.searchParams.set('tab', state.userTab);
            }
            if (!state.pendingPostDeepLink) {
                url.searchParams.delete('post');
            }
            global.history.replaceState({}, '', url.pathname + url.search);
        } catch (_) {}
    }

    function refreshTopNav() {
        const user = getActivePilotUser();
        const isAdm = isAdminActive();
        const isSup = isSuperAdminActive();

        const modeSubEl = document.getElementById('brand-mode-sub');
        if (modeSubEl) {
            modeSubEl.textContent = state.mode === 'admin' ? 'Console Admin' : 'Portal Terpadu';
        }

        const tabsSlot = document.getElementById('top-tabs-slot');
        if (tabsSlot) {
            if (state.mode === 'admin') {
                const adminTabs = [
                    { id: 'lisensi', label: 'Lisensi' },
                    { id: 'forum', label: 'Forum' },
                    { id: 'akun', label: 'Akun' }
                ];
                if (isSup) adminTabs.push({ id: 'statistik', label: 'Statistik' });

                tabsSlot.innerHTML = adminTabs.map(t => `
                    <button type="button" class="top-tab ${state.adminTab === t.id ? 'is-active' : ''}" onclick="switchAdminTab('${t.id}')">
                        <span>${t.label}</span>
                        <span class="top-tab-count" id="nav-admin-count-${t.id}" style="display:none;">0</span>
                    </button>
                `).join('');
            } else {
                const userTabs = [
                    { id: 'forum', label: 'Forum' },
                    { id: 'lisensi', label: 'Lisensi' },
                    { id: 'akun', label: 'Akun' }
                ];
                tabsSlot.innerHTML = userTabs.map(t => `
                    <button type="button" class="top-tab ${state.userTab === t.id ? 'is-active' : ''}" onclick="switchMainTab('${t.id}')">
                        <span>${t.label}</span>
                    </button>
                `).join('');
            }
        }

        const actionsSlot = document.getElementById('top-actions-slot');
        if (actionsSlot) {
            const adminBtn = isAdm
                ? `<button type="button" class="hdr-btn ${state.mode === 'admin' ? 'is-admin-active' : ''}" onclick="toggleAdminMode()" title="${state.mode === 'admin' ? 'Kembali ke mode pengguna' : 'Masuk ke mode Admin'}">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
                        <span>${state.mode === 'admin' ? 'Keluar Admin' : 'Admin'}</span>
                   </button>`
                : '';

            if (user) {
                const dispName = escapeHtml(user.full_name || user.username);
                const avHtml = renderUserAvatar(user.avatar_url, user.full_name, user.username, 22);
                actionsSlot.innerHTML = `
                    ${adminBtn}
                    <button type="button" class="hdr-btn is-profile" onclick="openProfileTab()" title="Buka Profil & Pengaturan Akun (@${escapeHtml(user.username)})">
                        ${avHtml}
                        <span class="hdr-profile-name">${dispName}</span>
                    </button>
                    <button type="button" class="hdr-btn is-logout" onclick="handleUserLogout()" title="Keluar dari akun">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>
                        <span>Keluar</span>
                    </button>
                `;
            } else {
                actionsSlot.innerHTML = `
                    ${adminBtn}
                    <button type="button" class="hdr-btn is-primary" onclick="openUserAuthModal('login')">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"></path><polyline points="10 17 15 12 10 7"></polyline><line x1="15" y1="12" x2="3" y2="12"></line></svg>
                        <span>Masuk</span>
                    </button>
                `;
            }
        }

        const mobileSlot = document.getElementById('mobile-nav-drawer');
        if (mobileSlot) {
            const tabButtons = state.mode === 'admin'
                ? [
                    `<button type="button" class="mobile-nav-item ${state.adminTab === 'lisensi' ? 'is-active' : ''}" onclick="switchAdminTab('lisensi'); toggleMobileNav(false)">Kelola Lisensi</button>`,
                    `<button type="button" class="mobile-nav-item ${state.adminTab === 'forum' ? 'is-active' : ''}" onclick="switchAdminTab('forum'); toggleMobileNav(false)">Moderasi Forum</button>`,
                    `<button type="button" class="mobile-nav-item ${state.adminTab === 'akun' ? 'is-active' : ''}" onclick="switchAdminTab('akun'); toggleMobileNav(false)">Kelola Akun</button>`,
                    isSup ? `<button type="button" class="mobile-nav-item ${state.adminTab === 'statistik' ? 'is-active' : ''}" onclick="switchAdminTab('statistik'); toggleMobileNav(false)">Statistik &amp; Log</button>` : ''
                ].join('')
                : [
                    `<button type="button" class="mobile-nav-item ${state.userTab === 'forum' ? 'is-active' : ''}" onclick="switchMainTab('forum'); toggleMobileNav(false)">Forum Tanya Jawab</button>`,
                    `<button type="button" class="mobile-nav-item ${state.userTab === 'lisensi' ? 'is-active' : ''}" onclick="switchMainTab('lisensi'); toggleMobileNav(false)">Lisensi Saya</button>`,
                    `<button type="button" class="mobile-nav-item ${state.userTab === 'akun' ? 'is-active' : ''}" onclick="switchMainTab('akun'); toggleMobileNav(false)">Profil &amp; Akun</button>`
                ].join('');

            const mobileActions = `
                <div style="border-top:1px solid rgba(232,238,244,0.12); margin-top:0.45rem; padding-top:0.45rem; display:flex; flex-direction:column; gap:0.35rem;">
                    ${isAdm ? `<button type="button" class="mobile-nav-item ${state.mode === 'admin' ? 'is-active' : ''}" onclick="toggleAdminMode(); toggleMobileNav(false)">${state.mode === 'admin' ? 'Kembali ke Mode Pilot' : 'Masuk Console Admin'}</button>` : ''}
                    ${user
                        ? `<button type="button" class="mobile-nav-item" onclick="openProfileTab(); toggleMobileNav(false)">Profil (@${escapeHtml(user.username)})</button>
                           <button type="button" class="mobile-nav-item is-danger" onclick="handleUserLogout(); toggleMobileNav(false)">Keluar Akun</button>`
                        : `<button type="button" class="mobile-nav-item is-accent" onclick="openUserAuthModal('login'); toggleMobileNav(false)">Masuk / Daftar Akun</button>`}
                    <a href="index.html" class="mobile-nav-item">Kembali ke Beranda</a>
                </div>
            `;
            mobileSlot.innerHTML = tabButtons + mobileActions;
        }

        if (typeof global.updateAdminNavCounters === 'function') {
            global.updateAdminNavCounters();
        }
    }

    function toggleMobileNav(forceState) {
        const dd = document.getElementById('mobile-nav-drawer');
        if (!dd) return;
        const shouldOpen = forceState !== undefined ? forceState : !dd.classList.contains('is-open');
        dd.classList.toggle('is-open', shouldOpen);
    }

    function openProfileTab() {
        const user = getActivePilotUser();
        if (!user) {
            openUserAuthModal('login', 'akun');
            return;
        }
        state.mode = 'user';
        state.userTab = 'akun';
        syncUrlState();
        refreshTopNav();
        renderActiveWorkspace();
    }

    function switchMainTab(tab) {
        const valid = ['forum', 'lisensi', 'akun'];
        state.mode = 'user';
        state.userTab = valid.includes(tab) ? tab : 'forum';
        syncUrlState();
        refreshTopNav();
        renderActiveWorkspace();
    }

    function switchAdminTab(tab) {
        if (!isAdminActive()) {
            toggleAdminMode();
            return;
        }
        const valid = isSuperAdminActive() ? ['lisensi', 'forum', 'akun', 'statistik'] : ['lisensi', 'forum', 'akun'];
        state.mode = 'admin';
        state.adminTab = valid.includes(tab) ? tab : 'lisensi';
        syncUrlState();
        refreshTopNav();
        renderActiveWorkspace();

        if (state.adminTab === 'lisensi' && typeof global.syncAdminDatabaseFromSupabase === 'function') {
            global.syncAdminDatabaseFromSupabase(false);
        } else if (state.adminTab === 'forum' && typeof global.fetchAdminQuestions === 'function') {
            global.fetchAdminQuestions();
        } else if (state.adminTab === 'akun') {
            if (typeof global.fetchAdminUsers === 'function') global.fetchAdminUsers();
            if (typeof global.syncAdminDatabaseFromSupabase === 'function') global.syncAdminDatabaseFromSupabase(false);
        } else if (state.adminTab === 'statistik' && isSuperAdminActive()) {
            if (typeof global.fetchAdminWebAnalytics === 'function') global.fetchAdminWebAnalytics();
            if (typeof global.fetchAdminSystemLogs === 'function') global.fetchAdminSystemLogs();
        }
    }

    function toggleAdminMode() {
        if (state.mode === 'admin') {
            state.mode = 'user';
            syncUrlState();
            refreshTopNav();
            renderActiveWorkspace();
            return;
        }

        const user = getActivePilotUser();
        syncAdminSessionFromPilot();
        if (!user && !state.activeAdminUser) {
            state.pendingAdminRedirect = true;
            openUserAuthModal('login');
            return;
        }
        if (!isAdminActive()) {
            showToast('Akses ditolak: akun Anda belum memiliki peran Admin.', 'err');
            return;
        }

        state.mode = 'admin';
        if (!['lisensi', 'forum', 'akun', 'statistik'].includes(state.adminTab)) {
            state.adminTab = 'lisensi';
        }
        if (state.adminTab === 'statistik' && !isSuperAdminActive()) {
            state.adminTab = 'lisensi';
        }
        syncUrlState();
        refreshTopNav();
        renderActiveWorkspace();

        if (typeof global.syncAdminDatabaseFromSupabase === 'function') global.syncAdminDatabaseFromSupabase(false);
        if (typeof global.fetchAdminQuestions === 'function') global.fetchAdminQuestions();
        if (typeof global.fetchAdminUsers === 'function') global.fetchAdminUsers();
        if (isSuperAdminActive()) {
            if (typeof global.fetchAdminWebAnalytics === 'function') global.fetchAdminWebAnalytics();
            if (typeof global.fetchAdminSystemLogs === 'function') global.fetchAdminSystemLogs();
        }
    }

    function renderActiveWorkspace() {
        const views = [
            'view-user-forum', 'view-user-lisensi', 'view-user-akun',
            'view-admin-lisensi', 'view-admin-forum', 'view-admin-akun', 'view-admin-statistik'
        ];
        const targetId = state.mode === 'admin'
            ? ('view-admin-' + state.adminTab)
            : ('view-user-' + state.userTab);

        views.forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.display = (id === targetId) ? 'block' : 'none';
        });

        if (typeof global.refreshCurrentPortalView === 'function') {
            global.refreshCurrentPortalView(true);
        }
    }

    function refreshCurrentPortalView(triggerFetch = true) {
        if (state.mode === 'admin') {
            if (state.adminTab === 'lisensi' && typeof global.renderAdminLicensesWorkspace === 'function') {
                global.renderAdminLicensesWorkspace();
            } else if (state.adminTab === 'forum' && typeof global.renderAdminForumModeration === 'function') {
                global.renderAdminForumModeration();
            } else if (state.adminTab === 'akun' && typeof global.renderAdminAccountsWorkspace === 'function') {
                global.renderAdminAccountsWorkspace();
            } else if (state.adminTab === 'statistik' && typeof global.renderAdminStatistikWorkspace === 'function') {
                global.renderAdminStatistikWorkspace();
            }
        } else {
            if (state.userTab === 'forum' && typeof global.renderCommunityQuestions === 'function') {
                global.renderCommunityQuestions();
            } else if (state.userTab === 'lisensi' && typeof global.renderUserLicensesWorkspace === 'function') {
                global.renderUserLicensesWorkspace(triggerFetch);
            } else if (state.userTab === 'akun' && typeof global.renderUserAccountWorkspace === 'function') {
                global.renderUserAccountWorkspace(triggerFetch);
            }
        }
    }

    // AUTH MODAL
    function openUserAuthModal(tab = 'login', afterLoginTab = null, infoMessage = '') {
        state.pendingTabAfterLogin = afterLoginTab;
        const modal = document.getElementById('user-auth-modal');
        if (!modal) return;
        modal.classList.add('is-open');
        modal.scrollTop = 0;
        switchAuthTab(tab);
        populateChecklistGrid('reg-remotes-grid', AVAILABLE_REMOTES);
        populateChecklistGrid('reg-drones-grid', AVAILABLE_DRONES);

        const alertBox = document.getElementById('login-alert');
        if (alertBox) {
            if (infoMessage) {
                alertBox.style.display = 'block';
                alertBox.style.background = '#EFF6FF';
                alertBox.style.border = '1px solid #BFDBFE';
                alertBox.style.color = '#1E40AF';
                alertBox.textContent = infoMessage;
            } else {
                alertBox.style.display = 'none';
            }
        }
        const regAlert = document.getElementById('register-alert');
        if (regAlert) regAlert.style.display = 'none';
    }

    function closeUserAuthModal() {
        state.pendingAdminRedirect = false;
        state.pendingTabAfterLogin = null;
        const modal = document.getElementById('user-auth-modal');
        if (modal) modal.classList.remove('is-open');
    }

    function switchAuthTab(tab) {
        const btnLogin = document.getElementById('tab-btn-login');
        const btnReg = document.getElementById('tab-btn-register');
        const formLogin = document.getElementById('form-user-login');
        const formReg = document.getElementById('form-user-register');
        const isLogin = tab !== 'register';
        if (btnLogin) btnLogin.classList.toggle('is-active', isLogin);
        if (btnReg) btnReg.classList.toggle('is-active', !isLogin);
        if (formLogin) formLogin.style.display = isLogin ? 'flex' : 'none';
        if (formReg) formReg.style.display = isLogin ? 'none' : 'flex';
    }

    function applyAuthenticatedUser(data, passwordPlain) {
        data.password_plain = passwordPlain;
        saveActivePilotUser(data);

        if (data.role === 'admin' || data.role === 'superadmin' || isOwnerUsername(data.username)) {
            state.activeAdminUser = data.username;
            state.activeAdminPass = passwordPlain;
            state.activeAdminRole = isOwnerUsername(data.username) ? 'superadmin' : data.role;
            sessionStorage.setItem(ADMIN_SESSION_USER_KEY, state.activeAdminUser);
            sessionStorage.setItem(ADMIN_SESSION_PASS_KEY, state.activeAdminPass);
            sessionStorage.setItem(ADMIN_SESSION_ROLE_KEY, state.activeAdminRole);
        } else {
            state.activeAdminUser = '';
            state.activeAdminPass = '';
            state.activeAdminRole = '';
            sessionStorage.removeItem(ADMIN_SESSION_USER_KEY);
            sessionStorage.removeItem(ADMIN_SESSION_PASS_KEY);
            sessionStorage.removeItem(ADMIN_SESSION_ROLE_KEY);
        }
    }

    async function handleUserLogin(e) {
        e.preventDefault();
        const username = (document.getElementById('login-username')?.value || '').trim();
        const password = document.getElementById('login-password')?.value || '';
        const alertBox = document.getElementById('login-alert');
        const btn = document.getElementById('btn-login-submit');
        if (!username || !password || !supabaseClient) return;

        if (btn) { btn.disabled = true; btn.textContent = 'Memverifikasi...'; }
        if (alertBox) alertBox.style.display = 'none';

        try {
            const { data, error } = await supabaseClient.rpc('user_login', {
                p_username: username,
                p_password: password
            });
            if (error || !data) {
                if (alertBox) {
                    alertBox.style.display = 'block';
                    alertBox.style.background = '#FEF2F2';
                    alertBox.style.border = '1px solid #FECACA';
                    alertBox.style.color = '#991B1B';
                    alertBox.textContent = (error && error.message) || 'Username atau kata sandi tidak cocok.';
                }
                return;
            }

            applyAuthenticatedUser(data, password);
            const wasPendingAdmin = state.pendingAdminRedirect;
            const nextTab = state.pendingTabAfterLogin;
            state.pendingAdminRedirect = false;
            state.pendingTabAfterLogin = null;
            closeUserAuthModal();

            if (typeof global.resetUserLicenseCache === 'function') global.resetUserLicenseCache();

            if (wasPendingAdmin) {
                if (isAdminActive()) {
                    state.mode = 'admin';
                    refreshTopNav();
                    renderActiveWorkspace();
                    if (typeof global.syncAdminDatabaseFromSupabase === 'function') global.syncAdminDatabaseFromSupabase(false);
                    if (typeof global.fetchAdminQuestions === 'function') global.fetchAdminQuestions();
                    if (typeof global.fetchAdminUsers === 'function') global.fetchAdminUsers();
                    if (isSuperAdminActive()) {
                        if (typeof global.fetchAdminWebAnalytics === 'function') global.fetchAdminWebAnalytics();
                        if (typeof global.fetchAdminSystemLogs === 'function') global.fetchAdminSystemLogs();
                    }
                    showToast('Berhasil masuk sebagai ' + data.username);
                    return;
                }
                showToast('Akun terdaftar sebagai Pilot (bukan Admin).', 'err');
            }

            if (nextTab && ['forum', 'lisensi', 'akun'].includes(nextTab)) {
                state.mode = 'user';
                state.userTab = nextTab;
            }
            syncUrlState();
            refreshTopNav();
            renderActiveWorkspace();
            showToast('Selamat datang, ' + (data.full_name || data.username));
        } catch (err) {
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.style.background = '#FEF2F2';
                alertBox.style.color = '#991B1B';
                alertBox.textContent = err.message || 'Terjadi gangguan jaringan.';
            }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Masuk Akun WanDrone'; }
        }
    }

    async function handleUserRegister(e) {
        e.preventDefault();
        const username = (document.getElementById('reg-username')?.value || '').trim();
        const password = document.getElementById('reg-password')?.value || '';
        const fullName = (document.getElementById('reg-fullname')?.value || '').trim();
        const contact = (document.getElementById('reg-contact')?.value || '').trim();
        const remotes = getSelectedChecklistValues('reg-remotes-grid');
        const drones = getSelectedChecklistValues('reg-drones-grid');
        const alertBox = document.getElementById('register-alert');
        const btn = document.getElementById('btn-register-submit');
        if (!username || !password || !fullName || !contact || !supabaseClient) return;

        if (btn) { btn.disabled = true; btn.textContent = 'Mendaftarkan...'; }
        if (alertBox) alertBox.style.display = 'none';

        try {
            const { data, error } = await supabaseClient.rpc('user_register', {
                p_username: username,
                p_password: password,
                p_name: fullName,
                p_contact: contact,
                p_remotes: remotes,
                p_drones: drones
            });
            if (error || !data) {
                if (alertBox) {
                    alertBox.style.display = 'block';
                    alertBox.style.background = '#FEF2F2';
                    alertBox.style.border = '1px solid #FECACA';
                    alertBox.style.color = '#991B1B';
                    alertBox.textContent = (error && error.message) || 'Pendaftaran gagal.';
                }
                return;
            }

            applyAuthenticatedUser(data, password);
            const nextTab = state.pendingTabAfterLogin;
            state.pendingAdminRedirect = false;
            state.pendingTabAfterLogin = null;
            closeUserAuthModal();

            if (typeof global.resetUserLicenseCache === 'function') global.resetUserLicenseCache();
            if (nextTab && ['forum', 'lisensi', 'akun'].includes(nextTab)) {
                state.mode = 'user';
                state.userTab = nextTab;
            }
            syncUrlState();
            refreshTopNav();
            renderActiveWorkspace();
            showToast('Akun baru berhasil dibuat. Selamat datang!');
        } catch (err) {
            if (alertBox) {
                alertBox.style.display = 'block';
                alertBox.style.background = '#FEF2F2';
                alertBox.style.color = '#991B1B';
                alertBox.textContent = err.message || 'Terjadi kesalahan sistem.';
            }
        } finally {
            if (btn) { btn.disabled = false; btn.textContent = 'Daftar Akun WanDrone'; }
        }
    }

    function handleUserLogout() {
        clearActivePilotUser();
        state.activeAdminUser = '';
        state.activeAdminPass = '';
        state.activeAdminRole = '';
        sessionStorage.removeItem(ADMIN_SESSION_USER_KEY);
        sessionStorage.removeItem(ADMIN_SESSION_PASS_KEY);
        sessionStorage.removeItem(ADMIN_SESSION_ROLE_KEY);
        if (typeof global.resetUserLicenseCache === 'function') global.resetUserLicenseCache();
        state.mode = 'user';
        state.userTab = 'forum';
        syncUrlState();
        refreshTopNav();
        renderActiveWorkspace();
        showToast('Anda telah keluar dari akun.');
    }

    function initCrossTabSessionSync() {
        global.addEventListener('storage', (e) => {
            if (e.key === PILOT_STORAGE_KEY || e.key === null) {
                const user = getActivePilotUser();
                if (!user) {
                    state.activeAdminUser = '';
                    state.activeAdminPass = '';
                    state.activeAdminRole = '';
                    sessionStorage.removeItem(ADMIN_SESSION_USER_KEY);
                    sessionStorage.removeItem(ADMIN_SESSION_PASS_KEY);
                    sessionStorage.removeItem(ADMIN_SESSION_ROLE_KEY);
                    if (state.mode === 'admin') state.mode = 'user';
                } else {
                    syncAdminSessionFromPilot();
                }
                if (typeof global.resetUserLicenseCache === 'function') global.resetUserLicenseCache();
                refreshTopNav();
                renderActiveWorkspace();
            }
        });
    }

    function bootUnifiedPortal() {
        initCrossTabSessionSync();
        syncAdminSessionFromPilot();

        const params = new URLSearchParams(global.location.search);
        const hash = String(global.location.hash || '').toLowerCase();
        const qTab = (params.get('tab') || '').toLowerCase();
        const qAtab = (params.get('atab') || '').toLowerCase();
        const qAdmin = params.get('admin') === '1';
        const qPost = params.get('post');
        const qMode = (params.get('mode') || '').toLowerCase();

        if (qPost) {
            state.pendingPostDeepLink = qPost;
            state.mode = 'user';
            state.userTab = 'forum';
        } else if (qAdmin || ['statistik', 'logs', 'analytics'].includes(qTab) || qAtab) {
            if (isAdminActive()) {
                state.mode = 'admin';
                const targetAtab = qAtab || qTab;
                if (['lisensi', 'forum', 'akun', 'statistik'].includes(targetAtab)) {
                    state.adminTab = targetAtab;
                } else if (targetAtab === 'logs' || targetAtab === 'analytics') {
                    state.adminTab = 'statistik';
                } else {
                    state.adminTab = 'lisensi';
                }
            } else {
                state.mode = 'user';
                state.userTab = 'forum';
                state.pendingAdminRedirect = true;
            }
        } else if (['lisensi', 'akun', 'forum'].includes(qTab)) {
            state.mode = 'user';
            state.userTab = qTab;
        } else if (hash === '#lisensi') {
            state.userTab = 'lisensi';
        } else if (hash === '#akun' || hash === '#profil') {
            state.userTab = 'akun';
        }

        refreshTopNav();
        renderActiveWorkspace();

        if (typeof global.loadCommunityQuestionsFromSupabase === 'function') {
            global.loadCommunityQuestionsFromSupabase();
        }
        if (typeof global.loadAllForumComments === 'function') {
            global.loadAllForumComments();
        }
        syncPilotUserStats();

        if (state.mode === 'admin') {
            if (typeof global.syncAdminDatabaseFromSupabase === 'function') global.syncAdminDatabaseFromSupabase(false);
            if (typeof global.fetchAdminQuestions === 'function') global.fetchAdminQuestions();
            if (typeof global.fetchAdminUsers === 'function') global.fetchAdminUsers();
            if (isSuperAdminActive()) {
                if (typeof global.fetchAdminWebAnalytics === 'function') global.fetchAdminWebAnalytics();
                if (typeof global.fetchAdminSystemLogs === 'function') global.fetchAdminSystemLogs();
            }
        }

        if (qMode === 'register' || hash === '#register') {
            openUserAuthModal('register');
        } else if (qMode === 'login' || (state.pendingAdminRedirect && !getActivePilotUser())) {
            openUserAuthModal('login');
        }
    }

    global.WanPortal = {
        SUPABASE_URL,
        SUPABASE_ANON_KEY,
        PILOT_STORAGE_KEY,
        APPOINTED_SUPERADMINS_KEY,
        AVAILABLE_REMOTES,
        AVAILABLE_DRONES,
        PRESET_AVATARS,
        supabase: supabaseClient,
        state,
        escapeHtml,
        showToast,
        normalizePhoneDigits,
        buildWhatsappHref,
        formatRelativeTime,
        formatDateShort,
        formatDateTime,
        getLevelInfo,
        renderStarSvg,
        renderUserAvatar,
        populateChecklistGrid,
        getSelectedChecklistValues,
        getActivePilotUser,
        saveActivePilotUser,
        clearActivePilotUser,
        getAppointedSuperAdmins,
        saveAppointedSuperAdmins,
        isOwnerUsername,
        isOwnerAccountActive,
        isSuperAdminUsername,
        isSuperAdminActive,
        isAdminActive,
        syncAdminSessionFromPilot,
        syncPilotUserStats,
        refreshTopNav,
        syncUrlState,
        openUserAuthModal,
        closeUserAuthModal
    };

    // Global function exports for inline HTML handlers
    global.escapeHtml = escapeHtml;
    global.switchMainTab = switchMainTab;
    global.switchAdminTab = switchAdminTab;
    global.toggleAdminMode = toggleAdminMode;
    global.openProfileTab = openProfileTab;
    global.toggleMobileNav = toggleMobileNav;
    global.openUserAuthModal = openUserAuthModal;
    global.closeUserAuthModal = closeUserAuthModal;
    global.switchAuthTab = switchAuthTab;
    global.handleUserLogin = handleUserLogin;
    global.handleUserRegister = handleUserRegister;
    global.handleUserLogout = handleUserLogout;
    global.refreshCurrentPortalView = refreshCurrentPortalView;
    global.bootUnifiedPortal = bootUnifiedPortal;
})(window);
