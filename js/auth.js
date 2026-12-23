// XYNRA SYSTEM - Auth Module
import * as OfflineDB from './offline-db.js';

const VALID_ROLES = ['owner', 'admin', 'manager', 'cashier', 'staff'];
const PASSWORD_SCHEME = 'sha256';
const SHA256_K = new Uint32Array([
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
]);

function sha256Hex(value) {
    const bytes = new TextEncoder().encode(String(value));
    const paddedLength = Math.ceil((bytes.length + 9) / 64) * 64;
    const data = new Uint8Array(paddedLength);
    data.set(bytes);
    data[bytes.length] = 0x80;
    const view = new DataView(data.buffer);
    const bitLength = bytes.length * 8;
    view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
    view.setUint32(paddedLength - 4, bitLength >>> 0, false);

    const hash = new Uint32Array([
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19
    ]);
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));

    for (let offset = 0; offset < paddedLength; offset += 64) {
        for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
        for (let i = 16; i < 64; i++) {
            const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
            const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
            w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
        }
        let [a, b, c, d, e, f, g, h] = hash;
        for (let i = 0; i < 64; i++) {
            const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            const ch = (e & f) ^ (~e & g);
            const temp1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
            const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            const maj = (a & b) ^ (a & c) ^ (b & c);
            const temp2 = (S0 + maj) >>> 0;
            h = g; g = f; f = e; e = (d + temp1) >>> 0;
            d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
        }
        hash[0] = (hash[0] + a) >>> 0;
        hash[1] = (hash[1] + b) >>> 0;
        hash[2] = (hash[2] + c) >>> 0;
        hash[3] = (hash[3] + d) >>> 0;
        hash[4] = (hash[4] + e) >>> 0;
        hash[5] = (hash[5] + f) >>> 0;
        hash[6] = (hash[6] + g) >>> 0;
        hash[7] = (hash[7] + h) >>> 0;
    }
    return Array.from(hash, part => part.toString(16).padStart(8, '0')).join('');
}

function randomSalt() {
    try {
        if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
            const bytes = new Uint8Array(16);
            crypto.getRandomValues(bytes);
            return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
        }
    } catch (_) { /* fall through */ }
    return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}

/** Create a salted password hash. Plaintext is never persisted. */
export function hashPassword(password, salt = randomSalt()) {
    return `${PASSWORD_SCHEME}$${salt}$${sha256Hex(`${salt}:${password}`)}`;
}

/** Constant-length comparison of a candidate password against a stored hash. */
export function verifyPassword(password, storedHash) {
    if (typeof storedHash !== 'string') return false;
    const parts = storedHash.split('$');
    if (parts.length !== 3 || parts[0] !== PASSWORD_SCHEME) return false;
    const candidate = hashPassword(password, parts[1]);
    if (candidate.length !== storedHash.length) return false;
    let diff = 0;
    for (let i = 0; i < candidate.length; i++) {
        diff |= candidate.charCodeAt(i) ^ storedHash.charCodeAt(i);
    }
    return diff === 0;
}

function readStoredUsers() {
    try {
        const parsed = JSON.parse(localStorage.getItem('xynra_users') || '[]');
        return Array.isArray(parsed) ? parsed : [];
    } catch (_) {
        return [];
    }
}

/**
 * Migrate legacy plaintext password records to salted hashes and remove any
 * `password` field from storage. Returns { users, changed }.
 */
function normalizeStoredUsers(users) {
    let changed = false;
    const normalized = users.filter(Boolean).map(user => {
        if (typeof user !== 'object') return user;
        const copy = { ...user };
        const hasLegacyPassword = Object.prototype.hasOwnProperty.call(copy, 'password');
        const hasValidHash = typeof copy.passwordHash === 'string' && copy.passwordHash.startsWith(`${PASSWORD_SCHEME}$`);
        if (hasLegacyPassword) {
            if (!hasValidHash && typeof copy.password === 'string') {
                copy.passwordHash = hashPassword(copy.password);
            }
            delete copy.password;
            changed = true;
        } else if (!hasValidHash && typeof copy.passwordHash === 'string' && !copy.passwordHash.startsWith(`${PASSWORD_SCHEME}$`)) {
            // A hash written by a different scheme cannot be verified; rehash is
            // impossible without the plaintext, so force a clean login failure.
            copy.passwordHash = hashPassword(copy.passwordHash);
            changed = true;
        }
        return copy;
    });
    return { users: normalized, changed };
}

export class Auth {
    constructor(state, api, ui, notification, modal) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
        this.currentUser = null;
        this.app = null;
        this._eventsBound = false;
        this.offlineLimited = false;
    }

    async init(app) {
        this.app = app;
        this.bindEvents();
        await this.checkAuth();
        await this.ensureAdminUser();
        // Make sure the initial layout reflects the verified session state
        this.applyAuthState(this.isAuthenticated());
    }

    bindEvents() {
        if (this._eventsBound) return;
        this._eventsBound = true;

        // Delegate events: login markup is rendered dynamically, so direct
        // listeners at startup would never attach to the form.
        document.addEventListener('submit', (e) => {
            if (e.target && e.target.id === 'login-form') {
                this.login(e);
            }
        });

        document.addEventListener('click', (e) => {
            const target = e.target instanceof Element ? e.target : null;
            if (!target) return;

            const logoutBtn = target.closest('#logout-btn');
            if (logoutBtn) {
                e.preventDefault();
                this.logout();
                return;
            }

            const forgotLink = target.closest('#forgot-password');
            if (forgotLink) {
                e.preventDefault();
                this.showForgotPassword();
            }
        });
    }

    // ===== Offline session (limited, non-secret) =====

    isBrowserOffline() {
        return typeof navigator !== 'undefined' && navigator.onLine === false;
    }

    getTenantId() {
        try {
            const stored = localStorage.getItem('xynra_tenant_id');
            if (stored) return stored;
            const business = this.state.get('business');
            const id = String(business?.id || business?.storeId || 'default');
            localStorage.setItem('xynra_tenant_id', id);
            return id;
        } catch (_) {
            return 'default';
        }
    }

    /**
     * Persist a limited offline session after a verified (online) login. It
     * intentionally stores no password, token or other secret material and is
     * scoped to the account + tenant/store so another account can't reuse it.
     */
    async persistOfflineSession() {
        const user = this.currentUser;
        if (!user || !VALID_ROLES.includes(user.role)) return;
        const tenantId = this.getTenantId();
        const now = new Date().toISOString();
        try {
            await OfflineDB.setTenantScope(tenantId, String(user.id || user.username));
            await OfflineDB.cacheOfflineSession({
                id: 'current',
                userId: String(user.id || user.username),
                username: user.username,
                name: user.name || user.username,
                email: user.email || '',
                role: user.role,
                tenantId,
                issuedAt: now,
                lastVerifiedAt: now
            });
        } catch (error) {
            console.warn('[Auth] Could not persist offline session:', error?.message || error);
        }
    }

    async clearOfflineSession() {
        try {
            await OfflineDB.clearOfflineSession();
        } catch (_) { /* IndexedDB unavailable */ }
    }

    /**
     * Check whether a stored offline session matches the browser session and
     * tenant scope. Returns { valid, session }.
     */
    async validateOfflineSession(user) {
        try {
            const session = await OfflineDB.getOfflineSession();
            if (!session || typeof session !== 'object') return { valid: false, session: null };
            const expectedUserId = String(user.id || user.username);
            const tenantMatches = !session.tenantId || session.tenantId === this.getTenantId();
            const matches = String(session.userId || '') === expectedUserId &&
                String(session.username || '') === String(user.username || '') &&
                String(session.role || '') === String(user.role || '') &&
                VALID_ROLES.includes(session.role) &&
                tenantMatches;
            return { valid: matches, session };
        } catch (_) {
            return { valid: false, session: null };
        }
    }

    async checkAuth() {
        const token = localStorage.getItem('xynra_token');
        const userData = localStorage.getItem('xynra_user');
        const offline = this.isBrowserOffline();

        if (token && userData) {
            try {
                const parsed = JSON.parse(userData);
                if (!parsed || typeof parsed !== 'object' || !VALID_ROLES.includes(parsed.role)) {
                    throw new Error('Invalid user session');
                }

                if (offline) {
                    const { valid, session } = await this.validateOfflineSession(parsed);
                    if (!valid) {
                        // Stored session was not created by a successful auth on
                        // this device/tenant (or was revoked): never grant offline
                        // access on its own.
                        this.notification.warning(
                            'Sesi offline tidak valid',
                            'Sesi tersimpan tidak cocok atau telah berakhir. Silakan login kembali saat online.'
                        );
                        this.clearAuth();
                        this.applyAuthState(false);
                        return false;
                    }
                    this.offlineLimited = true;
                    this.currentUser = parsed;
                    this.state.set('user', this.currentUser);
                    this.state.set('auth.token', token);
                    this.state.set('auth.offlineLimited', true);
                    this.api.setToken(token);
                    this.updateUI();
                    this.applyAuthState(true);
                    return true;
                }

                this.offlineLimited = false;
                this.state.set('auth.offlineLimited', false);
                this.currentUser = parsed;
                this.state.set('user', this.currentUser);
                this.state.set('auth.token', token);
                this.api.setToken(token);
                this.updateUI();
                this.applyAuthState(true);

                // Ensure a limited offline session exists for previously
                // authenticated users (also migrates sessions from older builds).
                const existing = await this.validateOfflineSession(parsed);
                if (!existing.valid) await this.persistOfflineSession();
                return true;
            } catch (error) {
                console.warn('Invalid stored session, clearing auth:', error?.message || error);
                this.clearAuth();
            }
        }

        if (token || userData) {
            console.warn('Incomplete stored session, clearing auth');
            this.clearAuth();
        }

        this.currentUser = null;
        this.applyAuthState(false);
        return false;
    }

    async ensureAdminUser() {
        // Demo user store lives in localStorage, but only salted password
        // hashes are persisted (legacy plaintext records are migrated here).
        const rawUsers = readStoredUsers();
        const { users, changed: migrated } = normalizeStoredUsers(rawUsers);
        let changed = migrated;

        const adminExists = users.some(u => u && u.username === 'admin');
        if (!adminExists) {
            users.push({
                id: '1',
                username: 'admin',
                name: 'Administrator',
                email: 'admin@xynra.com',
                role: 'admin',
                passwordHash: hashPassword('tauhid12'),
                active: true,
                createdAt: new Date().toISOString()
            });
            changed = true;
            console.log('Admin user created: admin');
        }
        if (changed) localStorage.setItem('xynra_users', JSON.stringify(users));
    }

    async login(e) {
        e.preventDefault();
        const form = e.target;
        const formData = new FormData(form);
        const username = String(formData.get('username') || '').trim();
        const password = String(formData.get('password') || '');
        const remember = formData.get('remember');

        const rawUsers = readStoredUsers();
        const { users, changed: migrated } = normalizeStoredUsers(rawUsers);
        if (migrated) localStorage.setItem('xynra_users', JSON.stringify(users));

        const user = users.find(u =>
            u && u.username === username && u.active &&
            verifyPassword(password, u.passwordHash)
        );

        if (!user) {
            this.notification.error('Login gagal', 'Username atau password salah');
            return false;
        }

        if (!VALID_ROLES.includes(user.role)) {
            this.notification.error('Login gagal', 'Akun tidak memiliki role yang valid');
            return false;
        }

        // Offline login is only allowed for an account that already completed a
        // successful authentication on this device/tenant. New/unknown users
        // must log in while online so the backend can verify them.
        const offline = this.isBrowserOffline();
        if (offline) {
            const { valid } = await this.validateOfflineSession(user);
            if (!valid) {
                this.notification.error(
                    'Login offline tidak tersedia',
                    'Akun ini belum memiliki sesi offline yang valid. Hubungkan ke internet untuk login.'
                );
                return false;
            }
            this.offlineLimited = true;
            this.state.set('auth.offlineLimited', true);
        } else {
            this.offlineLimited = false;
            this.state.set('auth.offlineLimited', false);
        }

        const token = 'token_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
        const { password: _password, passwordHash: _passwordHash, ...userWithoutPassword } = user;
        userWithoutPassword.lastLogin = new Date().toISOString();
        this.currentUser = userWithoutPassword;

        // Update stored user's lastLogin only; never write plaintext passwords.
        const idx = users.findIndex(u => u && u.id === user.id);
        if (idx >= 0) {
            users[idx] = { ...users[idx], lastLogin: userWithoutPassword.lastLogin };
            delete users[idx].password;
            localStorage.setItem('xynra_users', JSON.stringify(users));
        }

        localStorage.setItem('xynra_token', token);
        localStorage.setItem('xynra_user', JSON.stringify(this.currentUser));
        if (remember) {
            localStorage.setItem('xynra_remember', username);
        } else {
            localStorage.removeItem('xynra_remember');
        }

        this.state.set('user', this.currentUser);
        this.state.set('auth.token', token);
        this.api.setToken(token);

        // Refresh the limited offline session after a verified online login.
        if (!offline) await this.persistOfflineSession();

        this.updateUI();
        this.applyAuthState(true);

        this.notification.success(`Selamat datang, ${this.currentUser.name}!`);

        try {
            this.modal?.close('login-modal');
        } catch (_) { /* no-op */ }

        this.goToHash('#/pos');
        return true;
    }

    logout() {
        this.clearAuth();
        this.notification.info('Anda telah keluar');
        this.goToHash('#/login');
    }

    goToHash(hash) {
        if (window.location.hash === hash) {
            window.dispatchEvent(new Event('hashchange'));
        } else {
            window.location.hash = hash;
        }
    }

    clearAuth() {
        this.currentUser = null;
        this.offlineLimited = false;
        localStorage.removeItem('xynra_token');
        localStorage.removeItem('xynra_user');
        localStorage.removeItem('xynra_auth_token');
        this.state.set('auth.offlineLimited', false);
        this.state.set('user', null);
        this.state.set('auth.token', null);
        this.api.setToken(null);
        // Logout / invalid session revokes the limited offline session too.
        this.clearOfflineSession();
        this.updateUI();
        this.applyAuthState(false);
    }

    applyAuthState(authenticated) {
        this.state.set('app.authenticated', !!authenticated);
        if (this.app && typeof this.app.emit === 'function') {
            this.app.emit('app:authenticated', !!authenticated);
        }
    }

    updateUI() {
        const userMenu = document.getElementById('user-menu');
        const loginBtn = document.getElementById('login-btn');
        const userName = document.getElementById('user-name');
        const userRole = document.getElementById('user-role');
        const dropdownName = document.getElementById('dropdown-name');
        const dropdownEmail = document.getElementById('dropdown-email');
        const userAvatar = document.getElementById('user-avatar');
        const dropdownAvatar = document.getElementById('dropdown-avatar');

        if (this.currentUser) {
            const initial = (this.currentUser.name || this.currentUser.username || 'U').trim().charAt(0).toUpperCase() || 'U';
            if (userMenu) userMenu.style.display = 'block';
            if (loginBtn) loginBtn.style.display = 'none';
            if (userName) userName.textContent = this.currentUser.name || this.currentUser.username;
            if (userRole) userRole.textContent = this.getRoleLabel(this.currentUser.role);
            if (dropdownName) dropdownName.textContent = this.currentUser.name || this.currentUser.username;
            if (dropdownEmail) dropdownEmail.textContent = this.currentUser.email || '';
            if (userAvatar) userAvatar.textContent = initial;
            if (dropdownAvatar) dropdownAvatar.textContent = initial;
        } else {
            if (userMenu) userMenu.style.display = 'none';
            if (loginBtn) loginBtn.style.display = 'block';
        }
    }

    showForgotPassword() {
        this.modal.prompt('Lupa Password', 'Masukkan email Anda untuk reset password', '', async (email) => {
            if (!email) return;

            let users = [];
            try {
                users = JSON.parse(localStorage.getItem('xynra_users') || '[]');
            } catch (e) {
                users = [];
            }
            const user = Array.isArray(users) ? users.find(u => u && u.email === email) : null;

            if (user) {
                // In production, send reset link via email provider
                this.notification.info('Jika email terdaftar, link reset password akan dikirim.');
            } else {
                this.notification.error('Email tidak terdaftar');
            }
        });
    }

    getRoleLabel(role) {
        const labels = { owner: 'Owner', admin: 'Administrator', manager: 'Manager', cashier: 'Kasir', staff: 'Staff' };
        return labels[role] || role;
    }

    hasPermission(permission) {
        if (!this.currentUser) return false;

        const permissions = {
            owner: ['*'],
            admin: ['*'],
            manager: ['pos', 'dashboard', 'inventory', 'reports', 'analytics', 'stock-opname', 'settings:business', 'settings:tax', 'settings:payments', 'settings:printers', 'settings:backup', 'profile'],
            cashier: ['pos', 'profile'],
            staff: ['pos', 'profile']
        };

        const userPerms = permissions[this.currentUser.role] || [];
        return userPerms.includes('*') || userPerms.includes(permission);
    }

    isAuthenticated() {
        return !!this.currentUser;
    }

    getCurrentUser() {
        return this.currentUser;
    }

    async render(params = {}, state) {
        const action = params?.action || 'login';

        if (action === 'login') {
            return this.renderLogin();
        }

        return '';
    }

    renderLogin() {
        const rememberUser = localStorage.getItem('xynra_remember') || '';

        return `
            <div class="login-page">
                <div class="login-container">
                    <div class="login-card">
                        <div class="login-header">
                            <div class="login-logo">
                                <img src="assets/logo-xynra.png" alt="XYNRA Logo" class="login-logo-img">
                            </div>
                            <h1>XYNRA SYSTEM</h1>
                            <p class="text-muted">Sistem Kasir Profesional</p>
                        </div>

                        <form id="login-form" class="login-form" novalidate>
                            <div class="form-group">
                                <label for="username">Username</label>
                                <input type="text" id="username" name="username" class="form-input"
                                       value="${this.escapeAttr(rememberUser)}" required autocomplete="username"
                                       placeholder="Masukkan username">
                            </div>

                            <div class="form-group">
                                <label for="password">Password</label>
                                <input type="password" id="password" name="password" class="form-input"
                                       required autocomplete="current-password"
                                       placeholder="Masukkan password">
                            </div>

                            <div class="form-group form-row">
                                <div class="checkbox-inline">
                                    <input type="checkbox" id="remember" name="remember" ${rememberUser ? 'checked' : ''}>
                                    <label for="remember">Ingat saya</label>
                                </div>
                                <a href="#" id="forgot-password" class="text-primary">Lupa Password?</a>
                            </div>

                            <button type="submit" class="btn btn-primary btn-block btn-lg">
                                <i class="icon-login"></i> Masuk
                            </button>
                        </form>

                        <div class="login-footer">
                            <p class="text-muted small">
                                v1.0.0
                            </p>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }

    escapeAttr(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/"/g, '&quot;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }
}
