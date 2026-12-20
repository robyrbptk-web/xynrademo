// XYNRA SYSTEM - Auth Module
const VALID_ROLES = ['owner', 'admin', 'manager', 'cashier', 'staff'];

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

    async checkAuth() {
        const token = localStorage.getItem('xynra_token');
        const userData = localStorage.getItem('xynra_user');

        if (token && userData) {
            try {
                const parsed = JSON.parse(userData);
                if (!parsed || typeof parsed !== 'object' || !VALID_ROLES.includes(parsed.role)) {
                    throw new Error('Invalid user session');
                }

                this.currentUser = parsed;
                this.state.set('user', this.currentUser);
                this.state.set('auth.token', token);
                this.api.setToken(token);
                this.updateUI();
                this.applyAuthState(true);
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
        // Check if admin user exists in localStorage (for demo)
        let users = [];
        try {
            users = JSON.parse(localStorage.getItem('xynra_users') || '[]');
            if (!Array.isArray(users)) users = [];
        } catch (e) {
            users = [];
        }

        const adminExists = users.some(u => u && u.username === 'admin');
        if (!adminExists) {
            const adminUser = {
                id: '1',
                username: 'admin',
                name: 'Administrator',
                email: 'admin@xynra.com',
                role: 'admin',
                password: 'tauhid12',
                active: true,
                createdAt: new Date().toISOString()
            };
            users.push(adminUser);
            localStorage.setItem('xynra_users', JSON.stringify(users));
            console.log('Admin user created: admin / tauhid12');
        }
    }

    async login(e) {
        e.preventDefault();
        const form = e.target;
        const formData = new FormData(form);
        const username = String(formData.get('username') || '').trim();
        const password = String(formData.get('password') || '');
        const remember = formData.get('remember');

        let users = [];
        try {
            users = JSON.parse(localStorage.getItem('xynra_users') || '[]');
            if (!Array.isArray(users)) users = [];
        } catch (err) {
            users = [];
        }

        const user = users.find(u => u && u.username === username && u.password === password && u.active);

        if (!user) {
            this.notification.error('Login gagal', 'Username atau password salah');
            return false;
        }

        if (!VALID_ROLES.includes(user.role)) {
            this.notification.error('Login gagal', 'Akun tidak memiliki role yang valid');
            return false;
        }

        const token = 'token_' + Date.now().toString(36) + Math.random().toString(36).slice(2);
        const { password: _password, ...userWithoutPassword } = user;
        userWithoutPassword.lastLogin = new Date().toISOString();
        this.currentUser = userWithoutPassword;

        // Update stored user's lastLogin without losing password
        const idx = users.findIndex(u => u && u.id === user.id);
        if (idx >= 0) {
            users[idx] = { ...users[idx], lastLogin: userWithoutPassword.lastLogin };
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
        localStorage.removeItem('xynra_token');
        localStorage.removeItem('xynra_user');
        localStorage.removeItem('xynra_auth_token');
        this.state.set('user', null);
        this.state.set('auth.token', null);
        this.api.setToken(null);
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
                                <img src="assets/logo-xynra.png" alt="XYNRA Logo" style="height: 40px; width: 40px; object-fit: contain;">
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
