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
        const hash = `#/${path}`;
        if (replace) {
            history.replaceState(null, '', hash);
        } else {
            history.pushState(null, '', hash);
        }
        this.handleRouteChange();
    }

    handleRouteChange() {
        const hash = window.location.hash.slice(1) || '/pos';
        const [routeName, ...params] = hash.split('/').filter(Boolean);
        return this.resolveRoute(routeName, params);
    }

    async resolveRoute(routeName, params) {
        const route = this.routes.get(routeName);

        if (!route) {
            // Route not found, redirect to POS
            this.navigate('pos', true);
            return;
        }

        // Check authentication (skip for public routes like login)
        if (!route.public && !this.app.modules.auth.isAuthenticated()) {
            this.navigate('login', true);
            return;
        }

        // Check authorization
        const user = this.app.modules.state.getUser();
        if (route.roles && !route.roles.includes(user.role)) {
            this.app.modules.notification.error('Anda tidak memiliki akses ke halaman ini');
            this.navigate('dashboard', true);
            return;
        }

        // Run before hooks
        for (const hook of this.beforeHooks) {
            const result = await hook(route, params);
            if (result === false) return;
        }

        this.currentRoute = { name: routeName, params, route };
        this.app.navigateTo(routeName, params);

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