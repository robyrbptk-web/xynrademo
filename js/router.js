/**
 * XYNRA SYSTEM - Router
 * Client-side routing with hash-based navigation
 */

export class Router {
    constructor() {
        this.routes = new Map();
        this.currentRoute = null;
        this.beforeHooks = [];
        this.afterHooks = [];
    }

    async init(app) {
        this.app = app;
        this.setupRoutes();
    }

    setupRoutes() {
        // Define routes with metadata
        this.routes.set('login', {
            path: 'login',
            title: 'Masuk',
            roles: ['owner', 'admin', 'manager', 'cashier', 'staff', 'public'],
            layout: 'auth',
            public: true
        });

        this.routes.set('pos', {
            path: 'pos',
            title: 'Kasir (POS)',
            roles: ['owner', 'admin', 'manager', 'cashier'],
            layout: 'pos'
        });

        this.routes.set('dashboard', {
            path: 'dashboard',
            title: 'Dashboard',
            roles: ['owner', 'admin', 'manager'],
            layout: 'default'
        });

        this.routes.set('inventory', {
            path: 'inventory',
            title: 'Inventaris',
            roles: ['owner', 'admin', 'manager'],
            layout: 'default'
        });

        this.routes.set('stock-opname', {
            path: 'stock-opname',
            title: 'Stock Opname',
            roles: ['owner', 'admin', 'manager'],
            layout: 'default'
        });

        this.routes.set('products', {
            path: 'products',
            title: 'Produk & Kategori',
            roles: ['owner', 'admin', 'manager'],
            layout: 'default'
        });

        this.routes.set('customers', {
            path: 'customers',
            title: 'Pelanggan',
            roles: ['owner', 'admin', 'manager', 'cashier'],
            layout: 'default'
        });

        this.routes.set('suppliers', {
            path: 'suppliers',
            title: 'Supplier',
            roles: ['owner', 'admin', 'manager'],
            layout: 'default'
        });

        this.routes.set('transactions', {
            path: 'transactions',
            title: 'Riwayat Transaksi',
            roles: ['owner', 'admin', 'manager'],
            layout: 'default'
        });

        this.routes.set('reports', {
            path: 'reports',
            title: 'Laporan Penjualan',
            roles: ['owner', 'admin', 'manager'],
            layout: 'default'
        });

        this.routes.set('analytics', {
            path: 'analytics',
            title: 'Analitik Bisnis',
            roles: ['owner', 'admin'],
            layout: 'default'
        });

        this.routes.set('settings', {
            path: 'settings',
            title: 'Pengaturan',
            roles: ['owner', 'admin'],
            layout: 'settings'
        });

        this.routes.set('users', {
            path: 'users',
            title: 'Manajemen User',
            roles: ['owner', 'admin'],
            layout: 'settings'
        });

        this.routes.set('backup', {
            path: 'backup',
            title: 'Backup & Restore',
            roles: ['owner'],
            layout: 'settings'
        });

        this.routes.set('profile', {
            path: 'profile',
            title: 'Profil',
            roles: ['owner', 'admin', 'manager', 'cashier'],
            layout: 'settings'
        });
    }

    navigate(path, replace = false) {
        const hash = `#/${String(path).replace(/^#?\/?/, '')}`;
        if (replace) {
            history.replaceState(null, '', hash);
        } else {
            history.pushState(null, '', hash);
        }
        // Dispatch hashchange so the route listener handles navigation.
        window.dispatchEvent(new Event('hashchange'));
    }

    parseHash(hashString = window.location.hash) {
        const raw = String(hashString || '').replace(/^#\/?/, '');
        const [pathPart, queryPart = ''] = raw.split('?');
        const segments = pathPart.split('/').filter(Boolean);
        const query = {};
        try {
            new URLSearchParams(queryPart).forEach((value, key) => {
                query[key] = value;
            });
        } catch (_) { /* ignore malformed query */ }
        return {
            routeName: segments[0] || 'pos',
            params: { ...query, segments: segments.slice(1) }
        };
    }

    handleRouteChange() {
        const { routeName, params } = this.parseHash(window.location.hash);
        return this.resolveRoute(routeName, params);
    }

    defaultRouteForRole(role) {
        // Pick the first route the role is actually allowed to open.
        const preferred = ['dashboard', 'pos'];
        for (const name of preferred) {
            const route = this.routes.get(name);
            if (route && route.roles?.includes(role)) return name;
        }
        return 'login';
    }

    async _redirect(path) {
        const clean = String(path).replace(/^#?\/?/, '');
        const targetHash = `#/${clean}`;

        // Loop guard: never redirect to the hash we're already on.
        if (window.location.hash === targetHash) {
            console.warn(`[Router] Redirect loop prevented for ${targetHash}`);
            return false;
        }

        this._redirectDepth = (this._redirectDepth || 0) + 1;
        if (this._redirectDepth > 5) {
            this._redirectDepth = 0;
            console.error('[Router] Too many redirects, aborting');
            return false;
        }

        try {
            history.replaceState(null, '', targetHash);
            const { routeName, params } = this.parseHash(targetHash);
            await this.resolveRoute(routeName, params);
            return true;
        } finally {
            this._redirectDepth = Math.max(0, (this._redirectDepth || 1) - 1);
        }
    }

    async resolveRoute(routeName, params = {}) {
        const route = this.routes.get(routeName);
        const auth = this.app.modules.auth;

        if (!route) {
            if (!auth.isAuthenticated()) {
                await this._redirect('login');
                return;
            }
            this.currentRoute = { name: '404', params, route: null };
            if (typeof this.app.showNotFound === 'function') {
                this.app.showNotFound(routeName);
            }
            return;
        }

        // Public routes (login): never apply auth/role checks.
        if (route.public) {
            if (routeName === 'login' && auth.isAuthenticated()) {
                const user = this.app.modules.state.getUser();
                await this._redirect(this.defaultRouteForRole(user?.role));
                return;
            }
            this.currentRoute = { name: routeName, params, route };
            await this.app.navigateTo(routeName, params);
            return;
        }

        // Protected routes require an authenticated session.
        if (!auth.isAuthenticated()) {
            await this._redirect('login');
            return;
        }

        // Authorization: validate user/role before checking access.
        const user = this.app.modules.state.getUser();
        if (!user || !user.role) {
            auth.clearAuth();
            this.app.modules.notification.error('Sesi tidak valid', 'Silakan login kembali');
            await this._redirect('login');
            return;
        }

        if (route.roles && !route.roles.includes(user.role)) {
            this.app.modules.notification.error('Anda tidak memiliki akses ke halaman ini');
            await this._redirect(this.defaultRouteForRole(user.role));
            return;
        }

        // Run before hooks
        for (const hook of this.beforeHooks) {
            const result = await hook(route, params);
            if (result === false) return;
        }

        this.currentRoute = { name: routeName, params, route };
        await this.app.navigateTo(routeName, params);

        // Run after hooks
        for (const hook of this.afterHooks) {
            await hook(route, params);
        }
    }

    beforeEach(hook) {
        this.beforeHooks.push(hook);
    }

    afterEach(hook) {
        this.afterHooks.push(hook);
    }

    getCurrentRoute() {
        return this.currentRoute;
    }

    getRoute(routeName) {
        return this.routes.get(routeName);
    }

    getAllRoutes() {
        return Array.from(this.routes.values());
    }

    // Generate navigation menu based on user role
    getNavigationForRole(role) {
        const navSections = [
            {
                title: 'UTAMA',
                items: ['pos', 'dashboard']
            },
            {
                title: 'MANAJEMEN',
                items: ['inventory', 'stock-opname', 'products', 'customers', 'suppliers']
            },
            {
                title: 'LAPORAN & ANALITIK',
                items: ['reports', 'analytics']
            },
            {
                title: 'SISTEM',
                items: ['settings', 'users', 'backup']
            }
        ];

        return navSections.map(section => ({
            ...section,
            items: section.items
                .map(name => this.routes.get(name))
                .filter(route => route && route.roles.includes(role))
        })).filter(section => section.items.length > 0);
    }

    // Build breadcrumb
    getBreadcrumb(routeName, params) {
        const route = this.routes.get(routeName);
        if (!route) return [];

        const breadcrumb = [
            { label: 'Beranda', path: 'dashboard' },
            { label: route.title, path: routeName }
        ];

        // Add param breadcrumbs if needed
        if (params.length > 0) {
            params.forEach((param, index) => {
                breadcrumb.push({
                    label: param,
                    path: `${routeName}/${params.slice(0, index + 1).join('/')}`
                });
            });
        }

        return breadcrumb;
    }
}