// XYNRA SYSTEM - Auth Module
export class Auth {
    constructor(state, api, ui, notification, modal) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
        this.currentUser = null;
    }

    async init(app) {
        this.app = app;
        this.bindEvents();
        await this.checkAuth();
        await this.ensureAdminUser();
    }

    bindEvents() {
        // Login form
        document.getElementById('login-form')?.addEventListener('submit', (e) => this.login(e));
        
        // Logout
        document.getElementById('logout-btn')?.addEventListener('click', () => this.logout());
        
        // Forgot password
        document.getElementById('forgot-password')?.addEventListener('click', (e) => {
            e.preventDefault();
            this.showForgotPassword();
        });
    }

    async checkAuth() {
        const token = localStorage.getItem('xynra_token');
        const userData = localStorage.getItem('xynra_user');
        
        if (token && userData) {
            try {
                this.currentUser = JSON.parse(userData);
                this.state.set('user', this.currentUser);
                this.state.set('auth.token', token);
                this.api.setToken(token);
                this.updateUI();
                return true;
            } catch (error) {
                this.clearAuth();
            }
        }
        return false;
    }

    async ensureAdminUser() {
        // Check if admin user exists in localStorage (for demo)
        const users = JSON.parse(localStorage.getItem('xynra_users') || '[]');
        const adminExists = users.some(u => u.username === 'admin');
        
        if (!adminExists) {
            // Create default admin user
            const adminUser = {
                id: '1',
                username: 'admin',
                name: 'Administrator',
                email: 'admin@xynra.com',
                role: 'admin',
                password: 'tauhid12', // In production, this should be hashed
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
        const formData = new FormData(e.target);
        const username = formData.get('username');
        const password = formData.get('password');
        const remember = formData.get('remember');

        const users = JSON.parse(localStorage.getItem('xynra_users') || '[]');
        const user = users.find(u => u.username === username && u.password === password && u.active);

        if (user) {
            // Generate mock token
            const token = 'token_' + Date.now().toString(36) + Math.random().toString(36).substr(2);
            
            // Remove password from user object
            const { password: _, ...userWithoutPassword } = user;
            this.currentUser = userWithoutPassword;
            
            // Save to localStorage
            localStorage.setItem('xynra_token', token);
            localStorage.setItem('xynra_user', JSON.stringify(this.currentUser));
            if (remember) {
                localStorage.setItem('xynra_remember', username);
            }
            
            this.state.set('user', this.currentUser);
            this.state.set('auth.token', token);
            this.api.setToken(token);
            
            // Emit event for layout toggle
            this.app.emit('app:authenticated', true);
            
            this.updateUI();
            this.notification.success(`Selamat datang, ${this.currentUser.name}!`);
            
            // Close login modal and redirect
            this.modal.close('login-modal');
            window.location.hash = '#/pos';
        } else {
            this.notification.error('Username atau password salah');
        }
    }

    logout() {
        this.clearAuth();
        this.notification.info('Anda telah keluar');
        window.location.hash = '#/login';
    }

    clearAuth() {
        this.currentUser = null;
        localStorage.removeItem('xynra_token');
        localStorage.removeItem('xynra_user');
        this.state.set('user', null);
        this.state.set('auth.token', null);
        this.api.setToken(null);
        this.updateUI();
    }

    updateUI() {
        const userMenu = document.getElementById('user-menu');
        const loginBtn = document.getElementById('login-btn');
        const userName = document.getElementById('user-name');
        const userRole = document.getElementById('user-role');

        if (this.currentUser) {
            if (userMenu) userMenu.style.display = 'block';
            if (loginBtn) loginBtn.style.display = 'none';
            if (userName) userName.textContent = this.currentUser.name;
            if (userRole) userRole.textContent = this.getRoleLabel(this.currentUser.role);
        } else {
            if (userMenu) userMenu.style.display = 'none';
            if (loginBtn) loginBtn.style.display = 'block';
        }
    }

    showForgotPassword() {
        this.modal.prompt('Lupa Password', 'Masukkan email Anda untuk reset password', '', async (email) => {
            if (!email) return;
            
            const users = JSON.parse(localStorage.getItem('xynra_users') || '[]');
            const user = users.find(u => u.email === email);
            
            if (user) {
                // In production, send email with reset link
                this.notification.info(`Link reset password dikirim ke ${email}`);
                this.notification.warning('Demo: Password Anda adalah ' + user.password);
            } else {
                this.notification.error('Email tidak terdaftar');
            }
        });
    }

    getRoleLabel(role) {
        const labels = { admin: 'Administrator', manager: 'Manager', cashier: 'Kasir', staff: 'Staff' };
        return labels[role] || role;
    }

    hasPermission(permission) {
        if (!this.currentUser) return false;
        
        const permissions = {
            admin: ['*'],
            manager: ['pos', 'dashboard', 'inventory', 'reports', 'stock-opname', 'settings:business', 'settings:tax', 'settings:payments', 'settings:printers', 'settings:backup'],
            cashier: ['pos', 'dashboard'],
            staff: ['pos']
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

    async render(params, state) {
        const action = params.action || 'login';
        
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
                                <img src="assets/logo-xynra.png" alt="XYNRA Logo" style="height: 32px; width: 32px; object-fit: contain;">
                            </div>
                            <h1>XYNRA SYSTEM</h1>
                            <p class="text-muted">Sistem Kasir Profesional</p>
                        </div>
                        
                        <form id="login-form" class="login-form">
                            <div class="form-group">
                                <label for="username">Username</label>
                                <input type="text" id="username" name="username" class="form-input" 
                                       value="${rememberUser}" required autocomplete="username" 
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
                        
                        <div class="login-version">
                            v1.0.0
                        </div>
                    </div>
                </div>
            </div>
        `;
    }
}