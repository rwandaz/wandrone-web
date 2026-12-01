/**
 * ============================================================================
 * WANDRONE PORTAL TERPADU — LISENSI & PERANGKAT (USER + ADMIN CONSOLE)
 * ============================================================================
 */
(function (global) {
    'use strict';

    const P = () => global.WanPortal;
    const sb = () => P().supabase;
    const esc = (t) => P().escapeHtml(t);

    const licenseDb = (typeof global.WanLicenseEngine !== 'undefined')
        ? global.WanLicenseEngine.loadLocalDb()
        : { applications: [], tiers: [], licenses: [], devices: [], audit_logs: [] };

    let userAccountLicenses = [];
    let userCheckedLicenses = [];
    let userLicenseLoaded = false;
    let licenseServerSyncError = '';

    let userLicSubTab = 'list'; // 'list' | 'devices'
    let userLicSearch = '';
    let userLicStatus = 'all'; // 'all' | 'active' | 'locked'

    let adminLicSubTab = 'list'; // 'list' | 'catalog'
    let adminLicSearch = '';
    let adminLicAppFilter = 'all'; // 'all' | 'wdtweak' | 'wdortho'
    let adminLicStatusFilter = 'all'; // 'all' | 'active' | 'locked' | 'trial' | 'lifetime'

    let selectedLicenseUiKey = '';
    let subTargetUsername = '';
    let subLegacyFallbackOwner = { name: '', contact: '', username: '' };

    function isUuid(str) {
        return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(str || '').trim());
    }

    function resetUserLicenseCache() {
        userAccountLicenses = [];
        userCheckedLicenses = [];
        userLicenseLoaded = false;
        licenseServerSyncError = '';
    }

    function getRegisteredApplications() {
        if (typeof global.WanLicenseEngine !== 'undefined' && typeof global.WanLicenseEngine.normalizeApplicationsList === 'function') {
            return global.WanLicenseEngine.normalizeApplicationsList(licenseDb.applications || []);
        }
        return licenseDb.applications || [];
    }

    function resolveAppName(lic) {
        const slug = String((lic && lic.app_slug) || 'wdtweak').toLowerCase();
        const app = getRegisteredApplications().find(a => String(a.app_slug || '').toLowerCase() === slug);
        if (app && app.app_name) return app.app_name;
        return slug === 'wdortho' ? 'WanDrone Ortho Color Balance' : 'WD Tweak';
    }

    function getTrialDaysForApp(appSlug) {
        const slug = String(appSlug || 'wdtweak').toLowerCase();
        const tier = (licenseDb.tiers || []).find(t => String(t.app_slug || '').toLowerCase() === slug && t.tier_slug === 'trial');
        if (tier && Number(tier.default_duration_days) > 0) return Number(tier.default_duration_days);
        return slug === 'wdortho' ? 3 : 7;
    }

    function getLicenseDevices(lic) {
        if (lic && Array.isArray(lic.devices)) return lic.devices;
        return (licenseDb.devices || []).filter(d => d.license_id === lic.id);
    }

    function getEvaluatedAdminLicenses() {
        return (licenseDb.licenses || []).map(l => {
            const devCount = (licenseDb.devices || []).filter(d => d.license_id === l.id).length;
            return (typeof global.WanLicenseEngine !== 'undefined')
                ? global.WanLicenseEngine.evaluateLicenseLockState(l, devCount)
                : l;
        });
    }

    function doesLicenseMatchUser(lic, user, includeCreatedBy = true) {
        if (!lic || !user) return false;
        const uLower = String(user.username || '').trim().toLowerCase();
        const auLower = String(lic.account_username || '').trim().toLowerCase();
        const cLower = String(user.contact_info || '').trim().toLowerCase();
        const nLower = String(user.full_name || '').trim().toLowerCase();
        const lc = String(lic.customer_contact || '').trim().toLowerCase();
        const ln = String(lic.customer_name || '').trim().toLowerCase();
        const lo = String(lic.organization || '').trim().toLowerCase();
        const cb = String(lic.created_by || '').trim().toLowerCase();

        if (uLower && auLower && auLower === uLower) return true;
        if (cLower && lc && lc === cLower) return true;
        if (uLower && (lc === uLower || lc === ('@' + uLower) || ln === uLower || lo === ('@' + uLower) || lo === uLower || (includeCreatedBy && cb === uLower))) return true;
        if (nLower && ln && ln === nLower) return true;
        return false;
    }

    function getCurrentUserLicenses() {
        const user = P().getActivePilotUser();
        if (!user) return [];
        const byKey = new Map();
        userAccountLicenses.forEach(l => {
            const k = String(l.license_key || l.id || '').toUpperCase();
            if (k) byKey.set(k, l);
        });
        userCheckedLicenses.forEach(l => {
            const k = String(l.license_key || l.id || '').toUpperCase();
            if (k && !byKey.has(k)) byKey.set(k, l);
        });
        getEvaluatedAdminLicenses().forEach(l => {
            if (doesLicenseMatchUser(l, user, false)) {
                const k = String(l.license_key || l.id || '').toUpperCase();
                if (k && !byKey.has(k)) byKey.set(k, l);
            }
        });
        return Array.from(byKey.values());
    }

    function getLicenseRemainingLabel(lic) {
        if (!lic) return '—';
        if (lic.is_locked) return 'Terkunci / Habis';
        if (lic.duration_plan === 'lifetime') return 'Permanen';
        const rem = Number(lic.remaining_days);
        return (!isNaN(rem) && rem >= 0) ? (rem + ' hari lagi') : ((lic.duration_days || 7) + ' hari');
    }

    function renderTierBadge(tierSlug, appSlug) {
        const t = String(tierSlug || 'pro').toLowerCase();
        const labels = {
            trial: `Trial (${getTrialDaysForApp(appSlug)}h)`,
            hobby: 'Hobby',
            pro: 'Pro',
            enterprise: 'Enterprise'
        };
        return `<span class="tier-text is-${esc(t)}">${esc(labels[t] || t.toUpperCase())}</span>`;
    }

    function renderStatusText(lic) {
        if (lic.is_locked) return '<span class="status-text is-lock">Terkunci</span>';
        return '<span class="status-text is-ok">Aktif</span>';
    }

    async function syncAdminDatabaseFromSupabase(showFeedback = false) {
        const st = P().state;
        if (!st.activeAdminUser || !st.activeAdminPass || !sb()) return;
        try {
            const { data, error } = await sb().rpc('admin_get_license_console_data', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass
            });
            if (!error && data && data.success) {
                licenseServerSyncError = '';
                if (Array.isArray(data.applications) && data.applications.length) {
                    licenseDb.applications = (typeof global.WanLicenseEngine !== 'undefined')
                        ? global.WanLicenseEngine.normalizeApplicationsList(data.applications)
                        : data.applications;
                }
                if (Array.isArray(data.tiers) && data.tiers.length) licenseDb.tiers = data.tiers;
                if (Array.isArray(data.licenses)) licenseDb.licenses = data.licenses;
                if (Array.isArray(data.devices)) licenseDb.devices = data.devices;
                if (Array.isArray(data.audit_logs)) licenseDb.audit_logs = data.audit_logs;
                if (typeof global.WanLicenseEngine !== 'undefined') global.WanLicenseEngine.saveLocalDb(licenseDb);
                if (showFeedback) P().showToast('Data lisensi server disegarkan.');
            } else if (error) {
                licenseServerSyncError = error.message || 'Gagal sinkronisasi server.';
            }
        } catch (err) {
            licenseServerSyncError = err.message || 'Gangguan jaringan.';
        }

        const navBadge = document.getElementById('nav-admin-count-lisensi');
        if (navBadge) {
            const n = (licenseDb.licenses || []).length;
            navBadge.textContent = n;
            navBadge.style.display = n > 0 ? 'inline-flex' : 'none';
        }

        if (P().state.mode === 'admin') {
            if (P().state.adminTab === 'lisensi') renderAdminLicensesWorkspace();
            else if (P().state.adminTab === 'akun' && typeof global.renderAdminAccountsWorkspace === 'function') {
                global.renderAdminAccountsWorkspace();
            }
        }
    }

    async function loadUserOwnLicensesFromServer(showFeedback = false) {
        const user = P().getActivePilotUser();
        if (!user || !user.username || !user.password_plain || !sb()) return;
        try {
            const { data, error } = await sb().rpc('user_list_my_licenses', {
                p_username: user.username,
                p_password: user.password_plain
            });
            userLicenseLoaded = true;
            if (!error && data && data.success) {
                licenseServerSyncError = '';
                if (Array.isArray(data.applications) && data.applications.length) {
                    licenseDb.applications = (typeof global.WanLicenseEngine !== 'undefined')
                        ? global.WanLicenseEngine.normalizeApplicationsList(data.applications)
                        : data.applications;
                }
                if (Array.isArray(data.tiers) && data.tiers.length) licenseDb.tiers = data.tiers;
                userAccountLicenses = Array.isArray(data.licenses) ? data.licenses : [];
                if (showFeedback) P().showToast('Data lisensi & perangkat disegarkan.');
            } else if (error) {
                licenseServerSyncError = error.message;
            }
        } catch (err) {
            licenseServerSyncError = err.message;
        }
        if (P().state.mode === 'user' && P().state.userTab === 'lisensi') {
            renderUserLicensesWorkspace(false);
        } else if (P().state.mode === 'user' && P().state.userTab === 'akun' && typeof global.renderUserAccountWorkspace === 'function') {
            global.renderUserAccountWorkspace(false);
        }
    }

    // =========================================================================
    // RENDER DETAIL CARD LISENSI (SHARING USER & ADMIN)
    // =========================================================================
    function renderLicenseDetailHtml(lic, isAdminMode) {
        const appSlug = String(lic.app_slug || 'wdtweak').toLowerCase();
        const appDef = getRegisteredApplications().find(a => String(a.app_slug || '').toLowerCase() === appSlug);
        const allFeatures = (appDef && Array.isArray(appDef.available_features) && appDef.available_features.length)
            ? appDef.available_features
            : [];
        const devs = getLicenseDevices(lic);
        const unlockedList = Array.isArray(lic.effective_features) ? lic.effective_features : [];
        const canEdit = isAdminMode && !String(lic.id || '').startsWith('remote-');
        const canDelete = P().isSuperAdminActive();

        const isTrial = String(lic.tier_slug || '').toLowerCase() === 'trial';
        const graceH = Number(lic.offline_grace_hours) || (isTrial ? 24 : 168);
        const graceLabel = graceH >= 48 ? Math.round(graceH / 24) + ' Hari' : graceH + ' Jam';
        const unbindRem = typeof lic.unbinds_remaining_30d === 'number' ? lic.unbinds_remaining_30d : (isTrial ? 0 : 3);
        const validUntil = lic.duration_plan === 'lifetime'
            ? 'Permanen'
            : (lic.expires_at ? P().formatDateShort(lic.expires_at) : ((lic.duration_days || getTrialDaysForApp(appSlug)) + ' Hari'));

        return `
            <div class="lic-detail-pane">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem;flex-wrap:wrap;margin-bottom:0.85rem;">
                    <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;">
                        <button type="button" class="copy-key-btn mono" onclick="copyPortalText('${esc(lic.license_key)}')" title="Salin kunci lisensi">${esc(lic.license_key)} &#x29C9;</button>
                        <span style="font-size:0.78rem;color:var(--slate-muted);">Slot perangkat: <strong>${devs.length}/${lic.max_devices || 1}</strong></span>
                    </div>
                    <div style="display:flex;gap:0.4rem;align-items:center;">
                        <button type="button" class="btn-teal btn-sm" onclick="openCustomerDevicesDialog('${esc(lic.id)}')">Perangkat (${devs.length}/${lic.max_devices || 1})</button>
                        ${canEdit ? `
                            <div class="portal-dropdown">
                                <button type="button" class="btn-subtle btn-sm" onclick="togglePortalDropdown(this, event)">Kelola &#9662;</button>
                                <div class="portal-dropdown-menu">
                                    <button type="button" class="portal-dd-item" onclick="openSubscriptionDialog('${esc(lic.id)}'); closeAllPortalDropdowns();">Edit Lisensi</button>
                                    ${lic.is_locked
                                        ? `<button type="button" class="portal-dd-item" onclick="quickToggleLock('${esc(lic.id)}', 'activate'); closeAllPortalDropdowns();">Aktifkan Lisensi</button>`
                                        : `<button type="button" class="portal-dd-item is-danger" onclick="quickToggleLock('${esc(lic.id)}', 'expire'); closeAllPortalDropdowns();">Kunci Lisensi</button>`}
                                    ${canDelete ? `<div class="portal-dd-sep"></div><button type="button" class="portal-dd-item is-danger" onclick="deleteLicenseRecord('${esc(lic.id)}'); closeAllPortalDropdowns();">Hapus Lisensi</button>` : ''}
                                </div>
                            </div>
                        ` : ''}
                    </div>
                </div>

                <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:0.85rem;">
                    <div class="portal-subpanel">
                        <div style="font-size:0.8rem;font-weight:700;color:var(--ink);margin-bottom:0.55rem;">Ringkasan Lisensi</div>
                        <div class="kv-row"><span>Aplikasi</span><strong>${esc(resolveAppName(lic))}</strong></div>
                        <div class="kv-row"><span>Pemilik</span><strong>${esc(lic.customer_name || '-')}</strong></div>
                        <div class="kv-row"><span>Akun Terhubung</span><strong class="mono">${lic.account_username ? '@' + esc(lic.account_username) : esc(lic.organization || '-')}</strong></div>
                        <div class="kv-row"><span>Pindah Perangkat</span><strong>${isTrial ? '0x (Terkunci)' : `Maks. 3x/30h (Sisa ${unbindRem}x)`}</strong></div>
                        <div class="kv-row"><span>Mode Offline</span><strong>Maks. ${esc(graceLabel)}</strong></div>
                        <div class="kv-row"><span>Berlaku Hingga</span><strong>${esc(validUntil)}</strong></div>
                        <div class="kv-row"><span>Sisa Masa Aktif</span><strong>${esc(getLicenseRemainingLabel(lic))}</strong></div>
                    </div>

                    <div class="portal-subpanel">
                        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.55rem;">
                            <span style="font-size:0.8rem;font-weight:700;color:var(--ink);">Fitur Terbuka</span>
                            <span class="mono" style="font-size:0.76rem;color:var(--teal-deep);font-weight:700;">${lic.is_locked ? 0 : unlockedList.length}/${allFeatures.length}</span>
                        </div>
                        ${allFeatures.map(f => {
                            const ok = !lic.is_locked && unlockedList.includes(f.key);
                            return `<div class="kv-row">
                                <span style="color:${ok ? 'var(--ink)' : 'var(--slate-muted)'};">${esc(f.label)}</span>
                                <span class="status-text ${ok ? 'is-ok' : 'is-lock'}">${ok ? 'Aktif' : 'Terkunci'}</span>
                            </div>`;
                        }).join('')}
                    </div>
                </div>
            </div>
        `;
    }

    // =========================================================================
    // USER WORKSPACE: LISENSI & PERANGKAT SAYA
    // =========================================================================
    function switchUserLicenseSubTab(subTab) {
        userLicSubTab = subTab === 'devices' ? 'devices' : 'list';
        renderUserLicensesWorkspace(false);
    }

    function handleUserLicenseSearch(val) {
        userLicSearch = val || '';
        renderUserLicensesListOnly();
    }

    function setUserLicenseStatusFilter(status) {
        userLicStatus = ['all', 'active', 'locked'].includes(status) ? status : 'all';
        renderUserLicensesWorkspace(false);
    }

    function renderUserLicensesWorkspace(triggerFetch = true) {
        const container = document.getElementById('user-lisensi-body');
        if (!container) return;

        const user = P().getActivePilotUser();
        if (!user) {
            container.innerHTML = `
                <div class="portal-card" style="text-align:center;padding:2.5rem 1.25rem;">
                    <h2 style="font-family:var(--display);font-size:1.35rem;font-weight:700;color:var(--ink);margin:0 0 0.4rem;">Masuk untuk Mengelola Lisensi Anda</h2>
                    <p style="font-size:0.9rem;color:var(--slate-muted);max-width:480px;margin:0 auto 1.25rem;">
                        Lihat lisensi WD Tweak maupun WanDrone Ortho Color Balance yang terhubung ke akun Anda, pantau masa aktif, dan lepas perangkat terdaftar.
                    </p>
                    <div style="display:flex;justify-content:center;gap:0.6rem;flex-wrap:wrap;">
                        <button type="button" class="btn-teal" onclick="openUserAuthModal('login', 'lisensi')">Masuk Akun WanDrone</button>
                        <button type="button" class="btn-subtle" onclick="openUserAuthModal('register', 'lisensi')">Daftar Akun Baru</button>
                    </div>
                </div>
            `;
            return;
        }

        if (triggerFetch && !userLicenseLoaded) {
            loadUserOwnLicensesFromServer(false);
        }

        const allLics = getCurrentUserLicenses();
        const activeCount = allLics.filter(l => !l.is_locked).length;
        const lockedCount = allLics.filter(l => l.is_locked).length;
        const devCount = allLics.reduce((acc, l) => acc + getLicenseDevices(l).length, 0);

        container.innerHTML = `
            <div class="section-head">
                <div>
                    <h1 class="section-title">Lisensi &amp; Perangkat Saya</h1>
                    <p class="section-sub">Lisensi aktif dan perangkat terdaftar untuk akun <strong>@${esc(user.username)}</strong>.</p>
                </div>
            </div>

            ${licenseServerSyncError ? `<div class="inline-alert" style="margin-bottom:0.9rem;">Peringatan sinkron server: ${esc(licenseServerSyncError)}</div>` : ''}

            <div class="kpi-strip">
                <div class="kpi-box"><div class="kpi-lbl">Total Lisensi</div><div class="kpi-val">${allLics.length}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Aktif</div><div class="kpi-val is-teal">${activeCount}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Terkunci</div><div class="kpi-val is-red">${lockedCount}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Perangkat Terikat</div><div class="kpi-val">${devCount}</div></div>
            </div>

            <div class="subtabs-bar">
                <button type="button" class="sub-tab ${userLicSubTab === 'list' ? 'is-active' : ''}" onclick="switchUserLicenseSubTab('list')">Daftar Lisensi (${allLics.length})</button>
                <button type="button" class="sub-tab ${userLicSubTab === 'devices' ? 'is-active' : ''}" onclick="switchUserLicenseSubTab('devices')">Perangkat Saya (${devCount})</button>
            </div>

            ${userLicSubTab === 'devices' ? renderUserDevicesHtml(allLics) : `
                <div class="toolbar-row">
                    <div class="search-box" style="flex:1;min-width:220px;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        <input type="text" class="search-input" value="${esc(userLicSearch)}" oninput="handleUserLicenseSearch(this.value)" placeholder="Cari kunci lisensi, aplikasi, atau ID perangkat...">
                    </div>
                    <div class="seg-group">
                        <button type="button" class="seg-btn ${userLicStatus === 'all' ? 'is-active' : ''}" onclick="setUserLicenseStatusFilter('all')">Semua</button>
                        <button type="button" class="seg-btn ${userLicStatus === 'active' ? 'is-active' : ''}" onclick="setUserLicenseStatusFilter('active')">Aktif</button>
                        <button type="button" class="seg-btn ${userLicStatus === 'locked' ? 'is-active' : ''}" onclick="setUserLicenseStatusFilter('locked')">Terkunci</button>
                    </div>
                </div>
                <div id="user-licenses-list-slot">${renderLicensesRowsHtml(allLics, false)}</div>
            `}
        `;
    }

    function renderUserDevicesHtml(allLics) {
        const rows = [];
        allLics.forEach(lic => {
            getLicenseDevices(lic).forEach(d => {
                rows.push({ lic, dev: d });
            });
        });

        if (rows.length === 0) {
            return `<div class="portal-empty-card"><div style="font-weight:700;color:var(--ink);">Belum ada perangkat terdaftar</div><div style="font-size:0.85rem;color:var(--slate-muted);margin-top:0.25rem;">Login di aplikasi WD Tweak atau WanDrone Ortho Color Balance menggunakan akun Anda untuk mendaftarkan perangkat otomatis.</div></div>`;
        }

        return rows.map(({ lic, dev }) => {
            const isTrial = String(lic.tier_slug || '').toLowerCase() === 'trial';
            const unbindRem = typeof lic.unbinds_remaining_30d === 'number' ? lic.unbinds_remaining_30d : (isTrial ? 0 : 3);
            const canUnbind = !isTrial && lic.can_unbind !== false && unbindRem > 0;
            return `
                <div class="portal-card" style="display:flex;justify-content:space-between;align-items:center;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.75rem;">
                    <div>
                        <div style="font-weight:700;color:var(--ink);font-size:0.95rem;">${esc(dev.device_name || 'Perangkat')}</div>
                        <div class="mono" style="font-size:0.78rem;color:var(--teal-deep);margin-top:0.15rem;">ID: ${esc(dev.device_id)}</div>
                        <div style="font-size:0.78rem;color:var(--slate-muted);margin-top:0.15rem;">${esc(resolveAppName(lic))} &bull; ${esc(lic.license_key)}</div>
                    </div>
                    <div>
                        ${isTrial
                            ? `<span class="status-text is-lock">Terkunci Permanen (Trial)</span>`
                            : (canUnbind
                                ? `<button type="button" class="btn-subtle btn-sm is-danger" onclick="removeDeviceSlot('${esc(lic.id)}', '${esc(dev.device_id)}')">Lepas Perangkat (Sisa ${unbindRem}/3)</button>`
                                : `<span class="status-text is-lock">Batas Pindah 3x/30h Habis</span>`)}
                    </div>
                </div>
            `;
        }).join('');
    }

    function renderUserLicensesListOnly() {
        const slot = document.getElementById('user-licenses-list-slot');
        if (!slot) return;
        slot.innerHTML = renderLicensesRowsHtml(getCurrentUserLicenses(), false);
    }

    function renderLicensesRowsHtml(allLics, isAdminMode) {
        if (allLics.length === 0) {
            return `<div class="portal-empty-card">
                <div style="font-weight:700;color:var(--ink);margin-bottom:0.25rem;">Belum Ada Lisensi</div>
                <div style="font-size:0.86rem;color:var(--slate-muted);">${isAdminMode ? 'Klik + Buat Lisensi untuk menambahkan lisensi baru.' : 'Lisensi yang terhubung ke akun Anda akan tampil otomatis di sini.'}</div>
            </div>`;
        }

        const q = (isAdminMode ? adminLicSearch : userLicSearch).trim().toLowerCase();
        const appF = isAdminMode ? adminLicAppFilter : 'all';
        const stF = isAdminMode ? adminLicStatusFilter : userLicStatus;

        const filtered = allLics.filter(lic => {
            if (appF !== 'all' && String(lic.app_slug || 'wdtweak').toLowerCase() !== appF) return false;
            if (stF === 'active' && lic.is_locked) return false;
            if (stF === 'locked' && !lic.is_locked) return false;
            if (stF === 'trial' && String(lic.tier_slug || '').toLowerCase() !== 'trial') return false;
            if (stF === 'lifetime' && lic.duration_plan !== 'lifetime') return false;
            if (!q) return true;
            const devHit = getLicenseDevices(lic).some(d => [d.device_id, d.device_name].join(' ').toLowerCase().includes(q));
            const txtHit = [lic.customer_name, lic.customer_contact, lic.account_username, lic.license_key, lic.tier_slug, lic.organization, lic.notes].join(' ').toLowerCase().includes(q);
            return devHit || txtHit;
        });

        if (filtered.length === 0) {
            return `<div class="portal-empty-card"><div style="font-weight:700;color:var(--ink);">Tidak ada lisensi yang cocok</div><div style="font-size:0.85rem;color:var(--slate-muted);margin-top:0.25rem;">Ubah kata kunci pencarian atau pilih filter lainnya.</div></div>`;
        }

        return filtered.map(lic => {
            const uiKey = String(lic.id || lic.license_key || '');
            const isExpanded = selectedLicenseUiKey === uiKey;
            const devs = getLicenseDevices(lic);
            return `
                <div class="lic-row-card ${isExpanded ? 'is-expanded' : ''}">
                    <button type="button" class="lic-row-head" onclick="toggleSelectedLicense('${encodeURIComponent(uiKey)}')">
                        <div style="min-width:0;text-align:left;">
                            <div style="display:flex;align-items:center;gap:0.45rem;flex-wrap:wrap;">
                                <strong style="color:var(--ink);font-size:0.95rem;">${esc(lic.customer_name || 'Pengguna')}</strong>
                                ${lic.account_username ? `<span class="mono" style="font-size:0.76rem;color:var(--slate-muted);">@${esc(lic.account_username)}</span>` : ''}
                                ${lic.customer_contact ? `<span style="font-size:0.78rem;color:var(--slate-muted);">&bull; ${esc(lic.customer_contact)}</span>` : ''}
                            </div>
                            <div style="display:flex;align-items:center;gap:0.5rem;flex-wrap:wrap;margin-top:0.2rem;">
                                <span class="mono" style="font-size:0.78rem;color:var(--teal-deep);font-weight:600;">${esc(lic.license_key)}</span>
                                <span style="font-size:0.76rem;color:var(--slate-muted);">${devs.length}/${lic.max_devices || 1} unit</span>
                            </div>
                        </div>
                        <div style="display:flex;align-items:center;gap:0.6rem;flex-wrap:wrap;">
                            <span style="font-size:0.78rem;font-weight:600;color:var(--slate);">${esc(resolveAppName(lic))}</span>
                            ${renderTierBadge(lic.tier_slug, lic.app_slug)}
                            ${renderStatusText(lic)}
                            <span class="mono" style="font-size:0.75rem;color:var(--slate-muted);">${esc(getLicenseRemainingLabel(lic))}</span>
                            <span style="font-size:0.78rem;font-weight:700;color:var(--teal-deep);">${isExpanded ? 'Tutup' : 'Detail'}</span>
                        </div>
                    </button>
                    ${isExpanded ? renderLicenseDetailHtml(lic, isAdminMode) : ''}
                </div>
            `;
        }).join('');
    }

    function toggleSelectedLicense(encodedKey) {
        const target = decodeURIComponent(String(encodedKey || ''));
        selectedLicenseUiKey = (selectedLicenseUiKey === target) ? '' : target;
        if (P().state.mode === 'admin') {
            const slot = document.getElementById('admin-licenses-list-slot');
            if (slot) slot.innerHTML = renderLicensesRowsHtml(getEvaluatedAdminLicenses(), true);
        } else {
            renderUserLicensesListOnly();
        }
    }

    // =========================================================================
    // ADMIN WORKSPACE: KELOLA LISENSI & KATALOG PAKET
    // =========================================================================
    function switchAdminLicenseSubTab(subTab) {
        adminLicSubTab = subTab === 'catalog' ? 'catalog' : 'list';
        renderAdminLicensesWorkspace();
    }

    function handleAdminLicenseSearch(val) {
        adminLicSearch = val || '';
        const slot = document.getElementById('admin-licenses-list-slot');
        if (slot) slot.innerHTML = renderLicensesRowsHtml(getEvaluatedAdminLicenses(), true);
    }

    function setAdminLicenseAppFilter(val) {
        adminLicAppFilter = val || 'all';
        renderAdminLicensesWorkspace();
    }

    function setAdminLicenseStatusFilter(val) {
        adminLicStatusFilter = val || 'all';
        renderAdminLicensesWorkspace();
    }

    function renderAdminLicensesWorkspace() {
        const container = document.getElementById('admin-lisensi-body');
        if (!container) return;

        const allLics = getEvaluatedAdminLicenses();
        const activeCount = allLics.filter(l => !l.is_locked).length;
        const lockedCount = allLics.filter(l => l.is_locked).length;
        const totalDevs = allLics.reduce((acc, l) => acc + getLicenseDevices(l).length, 0);

        container.innerHTML = `
            <div class="section-head">
                <div style="min-width:0;flex:1 1 240px;">
                    <h1 class="section-title">Kelola Lisensi &amp; Aplikasi</h1>
                    <p class="section-sub">Terbitkan, edit, kunci, lepas perangkat, dan pantau kelas paket aplikasi.</p>
                </div>
                <div style="display:flex;gap:0.45rem;align-items:center;margin-left:auto;">
                    <div class="portal-dropdown">
                        <button type="button" class="btn-subtle btn-sm" onclick="togglePortalDropdown(this, event)">Opsi &#9662;</button>
                        <div class="portal-dropdown-menu">
                            <button type="button" class="portal-dd-item" onclick="openSubscriptionDialog(); closeAllPortalDropdowns();">+ Buat Lisensi</button>
                            <div class="portal-dd-sep"></div>
                            <button type="button" class="portal-dd-item" onclick="syncAdminDatabaseFromSupabase(true); closeAllPortalDropdowns();">Segarkan Data</button>
                            <button type="button" class="portal-dd-item" onclick="exportDatabaseJson(); closeAllPortalDropdowns();">Backup JSON</button>
                            <button type="button" class="portal-dd-item" onclick="openImportLegacyDialog(); closeAllPortalDropdowns();">Impor JSON</button>
                        </div>
                    </div>
                </div>
            </div>

            ${licenseServerSyncError ? `<div class="inline-alert" style="margin-bottom:0.9rem;">Peringatan server: ${esc(licenseServerSyncError)}</div>` : ''}

            <div class="kpi-strip">
                <div class="kpi-box"><div class="kpi-lbl">Total Lisensi</div><div class="kpi-val">${allLics.length}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Aktif</div><div class="kpi-val is-teal">${activeCount}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Terkunci</div><div class="kpi-val is-red">${lockedCount}</div></div>
                <div class="kpi-box"><div class="kpi-lbl">Perangkat Terikat</div><div class="kpi-val">${totalDevs}</div></div>
            </div>

            <div class="subtabs-bar">
                <button type="button" class="sub-tab ${adminLicSubTab === 'list' ? 'is-active' : ''}" onclick="switchAdminLicenseSubTab('list')">Daftar Lisensi (${allLics.length})</button>
                <button type="button" class="sub-tab ${adminLicSubTab === 'catalog' ? 'is-active' : ''}" onclick="switchAdminLicenseSubTab('catalog')">Kelas Paket Aplikasi</button>
            </div>

            ${adminLicSubTab === 'catalog' ? renderAdminCatalogHtml() : `
                <div class="toolbar-row">
                    <div class="search-box" style="flex:1;min-width:220px;">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                        <input type="text" class="search-input" value="${esc(adminLicSearch)}" oninput="handleAdminLicenseSearch(this.value)" placeholder="Cari pemilik, @username, nomor WA, kunci lisensi, atau Device ID...">
                    </div>
                    <div class="toolbar-filters-pair">
                        <select class="portal-select" onchange="setAdminLicenseAppFilter(this.value)">
                            <option value="all" ${adminLicAppFilter === 'all' ? 'selected' : ''}>Semua Aplikasi</option>
                            ${getRegisteredApplications().map(a => `<option value="${esc(a.app_slug)}" ${adminLicAppFilter === a.app_slug ? 'selected' : ''}>${esc(a.app_name)}</option>`).join('')}
                        </select>
                        <select class="portal-select" onchange="setAdminLicenseStatusFilter(this.value)">
                            <option value="all" ${adminLicStatusFilter === 'all' ? 'selected' : ''}>Semua Status</option>
                            <option value="active" ${adminLicStatusFilter === 'active' ? 'selected' : ''}>Aktif</option>
                            <option value="locked" ${adminLicStatusFilter === 'locked' ? 'selected' : ''}>Terkunci</option>
                            <option value="trial" ${adminLicStatusFilter === 'trial' ? 'selected' : ''}>Trial</option>
                            <option value="lifetime" ${adminLicStatusFilter === 'lifetime' ? 'selected' : ''}>Permanen</option>
                        </select>
                    </div>
                </div>
                <div id="admin-licenses-list-slot">${renderLicensesRowsHtml(allLics, true)}</div>
            `}
        `;
    }

    function renderAdminCatalogHtml() {
        const apps = getRegisteredApplications();
        return apps.map(app => {
            const tiers = (licenseDb.tiers || []).filter(t => String(t.app_slug || '').toLowerCase() === String(app.app_slug || '').toLowerCase());
            return `
                <div class="portal-card" style="margin-bottom:0.9rem;">
                    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:0.75rem;flex-wrap:wrap;margin-bottom:0.8rem;">
                        <div>
                            <h3 style="font-family:var(--display);font-size:1.15rem;font-weight:700;color:var(--ink);margin:0;">${esc(app.app_name)}</h3>
                            <p style="font-size:0.84rem;color:var(--slate-muted);margin:0.2rem 0 0;">${esc(app.description || '')}</p>
                        </div>
                        <span class="mono" style="font-size:0.76rem;color:var(--teal-deep);font-weight:700;">Prefix: ${esc(app.key_prefix)}</span>
                    </div>
                    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(220px,100%),1fr));gap:0.75rem;">
                        ${tiers.map(t => `
                            <div class="portal-subpanel">
                                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:0.3rem;">
                                    ${renderTierBadge(t.tier_slug, app.app_slug)}
                                    <span class="mono" style="font-size:0.74rem;color:var(--slate-muted);">${t.default_max_devices || 1} unit</span>
                                </div>
                                <div style="font-weight:700;color:var(--ink);font-size:0.92rem;margin-bottom:0.25rem;">${esc(t.tier_name)}</div>
                                <div style="font-size:0.8rem;color:var(--slate-muted);line-height:1.45;">${esc(t.description || '')}</div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
        }).join('');
    }

    // =========================================================================
    // DIALOG BUAT / EDIT LISENSI
    // =========================================================================
    function formatIsoDateLocal(ms) {
        const d = new Date(ms);
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function populateProductSelect() {
        const sel = document.getElementById('sub-product');
        if (!sel) return;
        sel.innerHTML = getRegisteredApplications().map(a => `<option value="${esc(a.app_slug)}">${esc(a.app_name)}</option>`).join('');
    }

    function syncTierOptionsForSelectedApp(preferredTier) {
        const appSlug = String(document.getElementById('sub-product')?.value || 'wdtweak').toLowerCase();
        const tierSel = document.getElementById('sub-tier');
        const planSel = document.getElementById('sub-plan');
        if (!tierSel) return;
        const trialDays = getTrialDaysForApp(appSlug);
        const orthoMode = appSlug === 'wdortho';
        tierSel.innerHTML = orthoMode
            ? `<option value="trial">Trial (${trialDays} Hari — Semua Fitur)</option><option value="pro">Pro (Semua Fitur Penuh)</option>`
            : `<option value="trial">Trial (${trialDays} Hari — Semua Fitur)</option><option value="hobby">Hobby (Fitur Dasar)</option><option value="pro">Pro (Fitur Lengkap)</option><option value="enterprise">Enterprise (VIP Owner)</option>`;
        const valid = orthoMode ? ['trial', 'pro'] : ['trial', 'hobby', 'pro', 'enterprise'];
        tierSel.value = valid.includes(preferredTier) ? preferredTier : 'pro';
        const trialOpt = planSel?.querySelector('option[value="trial"]');
        if (trialOpt) trialOpt.textContent = `Trial — ${trialDays} Hari`;
    }

    function onSubProductChange() {
        syncTierOptionsForSelectedApp();
        onSubTierChange();
    }

    function onSubTierChange() {
        const appSlug = String(document.getElementById('sub-product')?.value || 'wdtweak').toLowerCase();
        const tier = document.getElementById('sub-tier')?.value;
        const planSel = document.getElementById('sub-plan');
        const devInput = document.getElementById('sub-device-limit');
        if (tier === 'trial') {
            if (planSel && planSel.value !== 'custom') planSel.value = 'trial';
            if (!document.getElementById('sub-id')?.value && devInput) devInput.value = 1;
        } else {
            if (planSel && planSel.value === 'trial') planSel.value = 'yearly';
            if (!document.getElementById('sub-id')?.value && devInput) devInput.value = appSlug === 'wdortho' ? 1 : 2;
        }
        onSubTierOrPlanChange();
    }

    function computeDurationFromForm() {
        const appSlug = String(document.getElementById('sub-product')?.value || 'wdtweak').toLowerCase();
        const plan = document.getElementById('sub-plan')?.value || 'yearly';
        const terms = Math.max(1, Number(document.getElementById('sub-terms')?.value) || 1);
        let durationDays = null;
        let expiresAt = null;
        if (plan === 'trial') {
            durationDays = getTrialDaysForApp(appSlug);
            expiresAt = new Date(Date.now() + durationDays * 86400000).toISOString();
        } else if (plan === 'monthly') {
            durationDays = 30 * terms;
            expiresAt = new Date(Date.now() + durationDays * 86400000).toISOString();
        } else if (plan === 'yearly') {
            durationDays = 365 * terms;
            expiresAt = new Date(Date.now() + durationDays * 86400000).toISOString();
        } else if (plan === 'custom') {
            const daysVal = Math.max(1, Math.min(36500, Number(document.getElementById('sub-custom-days')?.value) || 30));
            const dateVal = (document.getElementById('sub-custom-date')?.value || '').trim();
            if (dateVal) {
                const parts = dateVal.split('-').map(Number);
                if (parts.length === 3) {
                    const targetEnd = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999);
                    if (!isNaN(targetEnd.getTime())) {
                        expiresAt = targetEnd.toISOString();
                        durationDays = Math.max(1, Math.ceil((targetEnd.getTime() - Date.now()) / 86400000));
                    }
                }
            }
            if (!expiresAt) {
                durationDays = daysVal;
                expiresAt = new Date(Date.now() + durationDays * 86400000).toISOString();
            }
        }
        return { plan, durationDays, expiresAt };
    }

    function onSubCustomInput(source) {
        const daysEl = document.getElementById('sub-custom-days');
        const dateEl = document.getElementById('sub-custom-date');
        if (!daysEl || !dateEl) return;
        if (source === 'days') {
            const days = Math.max(1, Math.min(36500, Number(daysEl.value) || 1));
            dateEl.value = formatIsoDateLocal(Date.now() + days * 86400000);
        } else if (source === 'date' && dateEl.value) {
            const parts = dateEl.value.split('-').map(Number);
            if (parts.length === 3) {
                const targetEnd = new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999).getTime();
                daysEl.value = Math.max(1, Math.ceil((targetEnd - Date.now()) / 86400000));
            }
        }
        onSubTierOrPlanChange();
    }

    function onSubTierOrPlanChange() {
        const appSlug = String(document.getElementById('sub-product')?.value || 'wdtweak').toLowerCase();
        const tier = document.getElementById('sub-tier')?.value || 'pro';
        const plan = document.getElementById('sub-plan')?.value || 'yearly';
        const termsWrap = document.getElementById('sub-terms-wrap');
        const customDaysWrap = document.getElementById('sub-custom-days-wrap');
        const customDateWrap = document.getElementById('sub-custom-date-wrap');
        const ruleBox = document.getElementById('sub-tier-rule-box');

        if (termsWrap) termsWrap.style.display = (plan === 'monthly' || plan === 'yearly') ? 'block' : 'none';
        if (customDaysWrap) customDaysWrap.style.display = plan === 'custom' ? 'block' : 'none';
        if (customDateWrap) customDateWrap.style.display = plan === 'custom' ? 'block' : 'none';

        const calc = computeDurationFromForm();
        const durInfo = plan === 'lifetime'
            ? 'Berlaku permanen.'
            : `Aktif ${calc.durationDays} hari (hingga ${P().formatDateShort(calc.expiresAt)}).`;
        if (ruleBox) {
            ruleBox.textContent = `${tier.toUpperCase()} (${appSlug === 'wdortho' ? 'WanDrone Ortho' : 'WD Tweak'}) — ${durInfo}`;
        }
    }

    function populateSubAccountsDropdown(selectedUsername = '', legacyName = '', legacyContact = '') {
        const sel = document.getElementById('sub-account-select');
        if (!sel) return;
        const accounts = (typeof global.getCombinedAccountsList === 'function') ? global.getCombinedAccountsList() : [];
        let html = `<option value="">— Pilih Akun WanDrone —</option>`;
        accounts.forEach(a => {
            const label = `${a.full_name || a.username} (@${a.username})${a.contact_info ? ' • ' + a.contact_info : ''}`;
            const isSel = selectedUsername && String(a.username || '').toLowerCase() === String(selectedUsername).toLowerCase();
            html += `<option value="${esc(a.username)}" ${isSel ? 'selected' : ''}>${esc(label)}</option>`;
        });
        if (!selectedUsername && legacyName) {
            html += `<option value="__legacy__" selected>${esc(legacyName)} (${esc(legacyContact || 'Non-Akun')})</option>`;
        }
        sel.innerHTML = html;
    }

    function onSubAccountSelect(selectedUsername) {
        const val = String(selectedUsername || '').trim().toLowerCase();
        const nameEl = document.getElementById('sub-customer-name');
        const contactEl = document.getElementById('sub-customer-contact');
        if (val === '__legacy__') {
            subTargetUsername = subLegacyFallbackOwner.username || '';
            if (nameEl) nameEl.value = subLegacyFallbackOwner.name || '';
            if (contactEl) contactEl.value = subLegacyFallbackOwner.contact || '';
            return;
        }
        const accounts = (typeof global.getCombinedAccountsList === 'function') ? global.getCombinedAccountsList() : [];
        const user = accounts.find(u => String(u.username || '').toLowerCase() === val);
        if (user) {
            subTargetUsername = String(user.username || '').toLowerCase();
            if (nameEl) nameEl.value = user.full_name || user.username || '';
            if (contactEl) contactEl.value = user.contact_info || ('@' + user.username);
        } else {
            subTargetUsername = '';
            if (nameEl) nameEl.value = '';
            if (contactEl) contactEl.value = '';
        }
    }

    function openSubscriptionDialog(licId, preferredUsername = '') {
        if (!P().isAdminActive()) return;
        subTargetUsername = '';
        subLegacyFallbackOwner = { name: '', contact: '', username: '' };
        const dlg = document.getElementById('subscription-dialog');
        if (!dlg) return;
        populateProductSelect();

        if (licId) {
            const lic = (licenseDb.licenses || []).find(l => l.id === licId);
            if (!lic) return;
            document.getElementById('subscription-title').textContent = 'Edit Lisensi • ' + lic.customer_name;
            document.getElementById('sub-id').value = lic.id;
            subLegacyFallbackOwner = { name: lic.customer_name || '', contact: lic.customer_contact || '', username: lic.account_username || '' };
            populateSubAccountsDropdown(lic.account_username, lic.customer_name, lic.customer_contact);
            onSubAccountSelect(document.getElementById('sub-account-select').value);

            document.getElementById('sub-product').value = lic.app_slug || 'wdtweak';
            syncTierOptionsForSelectedApp(lic.tier_slug || 'pro');
            const remDays = lic.expires_at ? Math.max(1, Math.ceil((Date.parse(lic.expires_at) - Date.now()) / 86400000)) : (lic.duration_days || 30);
            let planVal = lic.duration_plan || 'yearly';
            if (!['trial', 'monthly', 'yearly', 'custom', 'lifetime'].includes(planVal)) planVal = 'custom';
            document.getElementById('sub-plan').value = planVal;
            document.getElementById('sub-terms').value = planVal === 'monthly'
                ? Math.max(1, Math.round((lic.duration_days || 30) / 30))
                : (planVal === 'yearly' ? Math.max(1, Math.round((lic.duration_days || 365) / 365)) : 1);
            document.getElementById('sub-custom-days').value = remDays;
            document.getElementById('sub-custom-date').value = lic.expires_at
                ? formatIsoDateLocal(Date.parse(lic.expires_at))
                : formatIsoDateLocal(Date.now() + remDays * 86400000);
            document.getElementById('sub-device-limit').value = lic.max_devices || 2;
            document.getElementById('sub-notes').value = lic.notes || '';
        } else {
            document.getElementById('subscription-title').textContent = 'Buat Lisensi Baru';
            document.getElementById('sub-id').value = '';
            populateSubAccountsDropdown(preferredUsername);
            onSubAccountSelect(document.getElementById('sub-account-select').value);

            document.getElementById('sub-product').value = 'wdtweak';
            syncTierOptionsForSelectedApp('pro');
            document.getElementById('sub-plan').value = 'yearly';
            document.getElementById('sub-terms').value = 1;
            document.getElementById('sub-custom-days').value = 30;
            document.getElementById('sub-custom-date').value = formatIsoDateLocal(Date.now() + 30 * 86400000);
            document.getElementById('sub-device-limit').value = 2;
            document.getElementById('sub-notes').value = '';
        }

        const delBtn = document.getElementById('sub-delete-btn');
        if (delBtn) delBtn.style.display = (licId && P().isSuperAdminActive()) ? 'inline-flex' : 'none';

        onSubTierOrPlanChange();
        dlg.showModal();
    }

    function openSubscriptionDialogForUser(encodedUsername) {
        const target = decodeURIComponent(String(encodedUsername || '')).trim().toLowerCase();
        openSubscriptionDialog(undefined, target);
    }

    async function handleSaveSubscription(e) {
        e.preventDefault();
        if (!P().isAdminActive()) return;
        const st = P().state;
        const id = document.getElementById('sub-id').value.trim();
        const name = document.getElementById('sub-customer-name').value.trim();
        const contact = document.getElementById('sub-customer-contact').value.trim();
        if (!name || !contact) {
            P().showToast('Pilih Akun WanDrone pemilik lisensi.', 'err');
            return;
        }
        const appSlug = document.getElementById('sub-product').value || 'wdtweak';
        const tier = document.getElementById('sub-tier').value;
        const calcDur = computeDurationFromForm();
        const deviceLimit = Math.max(1, Number(document.getElementById('sub-device-limit').value) || 1);
        const notes = document.getElementById('sub-notes').value.trim();

        const matchedApp = getRegisteredApplications().find(a => String(a.app_slug || '').toLowerCase() === appSlug.toLowerCase());
        const keyPrefix = matchedApp?.key_prefix || (appSlug === 'wdortho' ? 'WDO' : 'WDT');
        const matchedTier = (licenseDb.tiers || []).find(t => String(t.app_slug || '').toLowerCase() === appSlug.toLowerCase() && t.tier_slug === tier);
        const allAppFeatures = matchedApp?.available_features?.map(f => f.key) || [];
        const features = (matchedTier?.features?.length) ? matchedTier.features.slice() : allAppFeatures;

        const existingLic = id ? (licenseDb.licenses || []).find(l => l.id === id) : null;
        const tierCode = tier === 'enterprise' ? 'ENT' : (tier === 'trial' ? 'TRI' : (tier === 'hobby' ? 'HOB' : 'PRO'));
        const randHex = () => Math.floor(0x1000 + Math.random() * 0xEFFF).toString(16).toUpperCase();
        const provisionalKey = existingLic ? existingLic.license_key : `${keyPrefix}-${tierCode}-26-${randHex()}-${randHex()}`;

        const resolvedUsername = (subTargetUsername || existingLic?.account_username || '').trim().toLowerCase();
        const resolvedOrg = resolvedUsername ? ('@' + resolvedUsername) : (existingLic?.organization || '-');

        if (sb() && st.activeAdminPass && (!id || isUuid(id))) {
            try {
                const payload = {
                    app_slug: appSlug,
                    tier_slug: tier,
                    account_username: resolvedUsername,
                    customer_name: name,
                    customer_contact: contact,
                    organization: resolvedOrg,
                    duration_plan: calcDur.plan,
                    duration_days: calcDur.durationDays,
                    activation_trigger: 'on_issue',
                    max_devices: deviceLimit,
                    features: features,
                    status: 'active',
                    notes: notes
                };
                if (isUuid(id)) payload.id = id;
                else payload.license_key = provisionalKey;
                if (calcDur.expiresAt) payload.custom_expires_at = calcDur.expiresAt;

                const { data, error } = await sb().rpc('admin_upsert_license', {
                    admin_user: st.activeAdminUser,
                    admin_pass: st.activeAdminPass,
                    p_payload: payload
                });
                if (!error && data && data.success) {
                    document.getElementById('subscription-dialog')?.close();
                    await syncAdminDatabaseFromSupabase(false);
                    P().showToast(`Lisensi ${tier.toUpperCase()} tersimpan & tersinkron.`);
                    return;
                } else if (error) {
                    P().showToast('Server: ' + error.message, 'err');
                    return;
                }
            } catch (err) {
                P().showToast(err.message, 'err');
                return;
            }
        }
        document.getElementById('subscription-dialog')?.close();
    }

    async function quickToggleLock(licId, mode) {
        if (!P().isAdminActive()) return;
        const st = P().state;
        const lic = (licenseDb.licenses || []).find(l => l.id === licId);
        if (!lic) return;
        const days = lic.tier_slug === 'trial' ? getTrialDaysForApp(lic.app_slug) : (lic.duration_days || 365);
        if (isUuid(licId) && sb() && st.activeAdminPass) {
            const actionName = mode === 'expire' ? 'set_status' : (lic.duration_plan === 'lifetime' ? 'set_lifetime' : 'extend_days');
            const meta = mode === 'expire' ? { status: 'expired' } : (lic.duration_plan === 'lifetime' ? {} : { days });
            const { error } = await sb().rpc('admin_manage_license_action', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                p_action: actionName,
                p_license_id: licId,
                p_meta: meta
            });
            if (error) {
                P().showToast(error.message, 'err');
                return;
            }
            await syncAdminDatabaseFromSupabase(false);
            P().showToast(mode === 'expire' ? 'Lisensi dikunci.' : 'Lisensi diaktifkan.');
        }
    }

    async function deleteLicenseRecord(licId) {
        if (!P().isSuperAdminActive()) {
            P().showToast('Hanya Akun Utama / Super Admin yang dapat menghapus lisensi.', 'err');
            return;
        }
        const st = P().state;
        const lic = (licenseDb.licenses || []).find(l => l.id === licId);
        if (!lic) return;
        if (!confirm(`Hapus permanen lisensi ${lic.license_key} (${lic.customer_name})?`)) return;

        if (isUuid(licId) && sb() && st.activeAdminPass) {
            const { data, error } = await sb().rpc('admin_manage_license_action', {
                admin_user: st.activeAdminUser,
                admin_pass: st.activeAdminPass,
                p_action: 'delete_license',
                p_license_id: licId,
                p_meta: {}
            });
            if (error || (data && data.success === false)) {
                P().showToast(error?.message || data?.message || 'Gagal menghapus lisensi.', 'err');
                return;
            }
            document.getElementById('subscription-dialog')?.close();
            await syncAdminDatabaseFromSupabase(false);
            P().showToast('Lisensi dihapus.');
        }
    }

    function resolveAccessibleLicense(licId) {
        const target = String(licId || '').trim();
        const isAdm = P().isAdminActive() && P().state.mode === 'admin';
        if (!isAdm) {
            const found = getCurrentUserLicenses().find(l => l.id === target || l.license_key === target);
            if (!found) return null;
            return { lic: found, devs: getLicenseDevices(found), isAdmin: false };
        }
        const lic = getEvaluatedAdminLicenses().find(l => l.id === target || l.license_key === target);
        if (!lic) return null;
        return { lic, devs: getLicenseDevices(lic), isAdmin: true };
    }

    function openCustomerDevicesDialog(licId) {
        const resolved = resolveAccessibleLicense(licId);
        if (!resolved) {
            P().showToast('Lisensi tidak ditemukan.', 'err');
            return;
        }
        const { lic, devs, isAdmin } = resolved;
        const isTrial = String(lic.tier_slug || '').toLowerCase() === 'trial';
        const unbindRem = typeof lic.unbinds_remaining_30d === 'number' ? lic.unbinds_remaining_30d : (isTrial ? 0 : 3);
        const canUnbind = isAdmin || (!isTrial && lic.can_unbind !== false && unbindRem > 0);

        document.getElementById('customer-devices-title').textContent = `Perangkat Terikat • ${lic.customer_name} (${devs.length}/${lic.max_devices || 1})`;
        let listHtml = '';
        if (devs.length === 0) {
            listHtml = `<div class="portal-empty-inline">Belum ada perangkat terdaftar. Masuk di aplikasi dengan Akun WanDrone untuk aktivasi otomatis.</div>`;
        } else {
            listHtml = devs.map(d => {
                const actionBtn = isAdmin
                    ? `<button type="button" class="btn-subtle btn-xs is-danger" onclick="removeDeviceSlot('${esc(lic.id)}', '${esc(d.device_id)}')">Lepas Perangkat</button>`
                    : (isTrial
                        ? `<span class="status-text is-lock">Terkunci Permanen</span>`
                        : (canUnbind
                            ? `<button type="button" class="btn-subtle btn-xs is-danger" onclick="removeDeviceSlot('${esc(lic.id)}', '${esc(d.device_id)}')">Lepas (Sisa ${unbindRem}/3)</button>`
                            : `<span class="status-text is-lock">Batas 3x/30h Habis</span>`));
                return `<div class="portal-subpanel" style="display:flex;justify-content:space-between;align-items:center;gap:0.6rem;flex-wrap:wrap;margin-bottom:0.55rem;">
                    <div>
                        <div style="font-weight:700;color:var(--ink);font-size:0.9rem;">${esc(d.device_name || 'Perangkat')}</div>
                        <div class="mono" style="font-size:0.76rem;color:var(--teal-deep);">${esc(d.device_id)}</div>
                    </div>
                    ${actionBtn}
                </div>`;
            }).join('');
        }
        document.getElementById('customer-devices-content').innerHTML = listHtml;
        document.getElementById('customer-devices-dialog')?.showModal();
    }

    async function removeDeviceSlot(licId, deviceId) {
        const user = P().getActivePilotUser();
        const st = P().state;
        const isAdmMode = P().isAdminActive() && st.mode === 'admin';
        if (!sb()) return;

        if (!isAdmMode) {
            if (!user) return;
            const { data, error } = await sb().rpc('user_unbind_my_device', {
                p_username: user.username,
                p_password: user.password_plain,
                p_license_id: licId,
                p_device_id: deviceId
            });
            if (error) {
                P().showToast(error.message || 'Gagal melepas perangkat.', 'err');
                return;
            }
            if (data && data.success) userAccountLicenses = Array.isArray(data.licenses) ? data.licenses : [];
            renderUserLicensesWorkspace(false);
            if (document.getElementById('customer-devices-dialog')?.open) openCustomerDevicesDialog(licId);
            P().showToast('Perangkat ' + deviceId + ' dilepas.');
            return;
        }

        const { error } = await sb().rpc('admin_manage_license_action', {
            admin_user: st.activeAdminUser,
            admin_pass: st.activeAdminPass,
            p_action: 'unbind_device',
            p_license_id: licId,
            p_meta: { device_id: deviceId }
        });
        if (error) {
            P().showToast(error.message, 'err');
            return;
        }
        await syncAdminDatabaseFromSupabase(false);
        if (document.getElementById('customer-devices-dialog')?.open) openCustomerDevicesDialog(licId);
        P().showToast('Perangkat dilepas.');
    }

    function openImportLegacyDialog() {
        const ta = document.getElementById('import-json-text');
        if (ta) ta.value = '';
        document.getElementById('legacy-dialog')?.showModal();
    }

    function exportDatabaseJson() {
        if (!P().isAdminActive()) return;
        const blob = new Blob([JSON.stringify(licenseDb, null, 2)], { type: 'application/json' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'wandrone-lisensi-' + new Date().toISOString().slice(0, 10) + '.json';
        a.click();
    }

    function handleImportJson(e) {
        e.preventDefault();
        if (!P().isAdminActive()) return;
        try {
            const parsed = JSON.parse(document.getElementById('import-json-text').value);
            if (!parsed || !Array.isArray(parsed.licenses)) throw new Error('Format JSON harus memiliki array "licenses".');
            licenseDb.licenses = parsed.licenses;
            if (Array.isArray(parsed.devices)) licenseDb.devices = parsed.devices;
            if (typeof global.WanLicenseEngine !== 'undefined') global.WanLicenseEngine.saveLocalDb(licenseDb);
            document.getElementById('legacy-dialog')?.close();
            renderAdminLicensesWorkspace();
            P().showToast('Backup JSON dimuat ke tampilan lokal.');
        } catch (err) {
            P().showToast('JSON tidak valid: ' + err.message, 'err');
        }
    }

    function copyPortalText(str) {
        navigator.clipboard?.writeText(String(str || ''));
        P().showToast('Disalin ke clipboard.');
    }

    // Snapshot for Admin Accounts module
    function getLicensesSnapshot() {
        return {
            licenses: getEvaluatedAdminLicenses(),
            devices: licenseDb.devices || [],
            doesLicenseMatchUser,
            resolveAppName,
            getLicenseRemainingLabel,
            renderTierBadge,
            renderStatusText
        };
    }

    // Export globals
    global.resetUserLicenseCache = resetUserLicenseCache;
    global.syncAdminDatabaseFromSupabase = syncAdminDatabaseFromSupabase;
    global.loadUserOwnLicensesFromServer = loadUserOwnLicensesFromServer;
    global.renderUserLicensesWorkspace = renderUserLicensesWorkspace;
    global.switchUserLicenseSubTab = switchUserLicenseSubTab;
    global.handleUserLicenseSearch = handleUserLicenseSearch;
    global.setUserLicenseStatusFilter = setUserLicenseStatusFilter;
    global.renderAdminLicensesWorkspace = renderAdminLicensesWorkspace;
    global.switchAdminLicenseSubTab = switchAdminLicenseSubTab;
    global.handleAdminLicenseSearch = handleAdminLicenseSearch;
    global.setAdminLicenseAppFilter = setAdminLicenseAppFilter;
    global.setAdminLicenseStatusFilter = setAdminLicenseStatusFilter;
    global.toggleSelectedLicense = toggleSelectedLicense;
    global.openSubscriptionDialog = openSubscriptionDialog;
    global.openSubscriptionDialogForUser = openSubscriptionDialogForUser;
    global.onSubProductChange = onSubProductChange;
    global.onSubTierChange = onSubTierChange;
    global.onSubTierOrPlanChange = onSubTierOrPlanChange;
    global.onSubCustomInput = onSubCustomInput;
    global.onSubAccountSelect = onSubAccountSelect;
    global.handleSaveSubscription = handleSaveSubscription;
    global.quickToggleLock = quickToggleLock;
    global.deleteLicenseRecord = deleteLicenseRecord;
    global.openCustomerDevicesDialog = openCustomerDevicesDialog;
    global.removeDeviceSlot = removeDeviceSlot;
    global.openImportLegacyDialog = openImportLegacyDialog;
    global.exportDatabaseJson = exportDatabaseJson;
    global.handleImportJson = handleImportJson;
    global.copyPortalText = copyPortalText;
    global.getCurrentUserLicenses = getCurrentUserLicenses;
    global.getLicensesSnapshot = getLicensesSnapshot;
})(window);
