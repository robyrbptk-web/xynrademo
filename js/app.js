/**
 * XYNRA SYSTEM - Core Application Class
 */

/** localStorage key used to persist the desktop sidebar collapsed preference. */
const SIDEBAR_COLLAPSED_KEY = 'xynra_sidebar_collapsed';

export class App {
    constructor(modules) {
        this.modules = modules;
        this.initialized = false;
        this.currentPage = null;
        this.pageInstances = new Map();
    }

    async init() {
        if (this.initialized) return;

        // Initialize all modules
        await this.initializeModules();

        // Set up global event listeners
        this.setupGlobalListeners();

        // Hide navigation items the current role is not allowed to open
        this.applyRoleNavigation();

        // Handle initial route through router for auth checks
        // FIX: Await this to ensure routing completes before app becomes ready
        await this.modules.router.handleRouteChange();

        this.initialized = true;
        this.modules.state.set('app.initialized', true);

        // Emit ready event
        this.emit('app:ready', this);
    }

    async initializeModules() {
        // Only core/shell modules are initialized once here. Page modules
        // (pos, dashboard, inventory, reports, settings, stockOpname) are
        // initialized by loadPage AFTER their markup exists in the DOM, which
        // prevents duplicate timers/listeners and missing-element crashes.
        const initOrder = [
            'theme',
            'state',
            'api',
            'auth',
            'notification',
            'modal',
            'ui',
            'router',
            'keyboard',
            'businessTypes',
            'receipt',
            'export'
        ];

        for (const moduleName of initOrder) {
            const module = this.modules[moduleName];
            if (module && typeof module.init === 'function') {
                try {
                    await module.init(this);
                    console.log(`✓ ${moduleName} initialized`);
                } catch (error) {
                    console.error(`✗ Failed to initialize ${moduleName}:`, error);
                }
            }
        }
    }

    setupGlobalListeners() {
        // Hash change routing
        window.addEventListener('hashchange', () => {
            this.modules.router.handleRouteChange();
        });

        // Sidebar toggle
        const menuToggle = document.getElementById('menu-toggle');
        const sidebar = document.getElementById('sidebar');
        const sidebarOverlay = document.getElementById('sidebar-overlay');
        const appShell = document.getElementById('app-shell');

        // Restore persisted desktop collapsed preference on boot.
        const persistedCollapsed = localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
        if (persistedCollapsed !== null && appShell) {
            const isCollapsed = persistedCollapsed === 'true';
            appShell.classList.toggle('sidebar-collapsed', isCollapsed);
            if (menuToggle) menuToggle.setAttribute('aria-expanded', String(!isCollapsed));
        }

        if (menuToggle && sidebar) {
            menuToggle.addEventListener('click', () => {
                this.toggleSidebar();
            });
        }

        if (sidebarOverlay) {
            sidebarOverlay.addEventListener('click', () => {
                this.closeSidebar();
            });
        }

        // Close mobile drawer on Escape.
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && appShell && appShell.classList.contains('sidebar-open')) {
                this.closeSidebar();
            }
        });

        // Sidebar navigation - route through hash so auth/role guards run
        document.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const page = link.dataset.page;
                if (page) {
                    this.closeSidebar();
                    this.goTo(page);
                }
            });
        });

        // Quick sale button
        const quickSaleBtn = document.getElementById('quick-sale-btn');
        if (quickSaleBtn) {
            quickSaleBtn.addEventListener('click', () => {
                this.goTo('pos');
            });
        }

        // Brand link
        const brandLink = document.getElementById('brand-link');
        if (brandLink) {
            brandLink.addEventListener('click', (e) => {
                e.preventDefault();
                const role = this.modules.state.getUser()?.role;
                this.goTo(this.modules.router.defaultRouteForRole(role));
            });
        }

        // Theme toggle
        const themeToggle = document.getElementById('theme-toggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => {
                this.modules.theme.toggle();
            });
        }

        // User menu
        const userMenuTrigger = document.getElementById('user-menu-trigger');
        const userDropdown = document.getElementById('user-dropdown');
        if (userMenuTrigger && userDropdown) {
            userMenuTrigger.addEventListener('click', () => {
                const expanded = userMenuTrigger.getAttribute('aria-expanded') === 'true';
                userMenuTrigger.setAttribute('aria-expanded', !expanded);
                userDropdown.classList.toggle('open');
            });

            document.addEventListener('click', (e) => {
                if (!userMenuTrigger.contains(e.target) && !userDropdown.contains(e.target)) {
                    userMenuTrigger.setAttribute('aria-expanded', 'false');
                    userDropdown.classList.remove('open');
                }
            });
        }

        // Notification Center
        this.notifications = [];
        this.notificationBadge = document.getElementById('notification-badge');
        const notificationsBtn = document.getElementById('notifications-btn');
        const notificationPanel = document.getElementById('notification-panel');

        if (notificationsBtn) {
            notificationsBtn.addEventListener('click', () => this.toggleNotificationPanel());
        }

        // Close notification panel on Escape
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                this.closeNotificationPanel();
            }
        });

        // Close notification panel when clicking outside
        document.addEventListener('click', (e) => {
            if (notificationPanel && notificationPanel.classList.contains('open')) {
                if (!notificationsBtn?.contains(e.target) && !notificationPanel.contains(e.target)) {
                    this.closeNotificationPanel();
                }
            }
        });

        // Notification panel buttons
        const markAllReadBtn = document.getElementById('mark-all-read-btn');
        if (markAllReadBtn) {
            markAllReadBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.markAllNotificationsRead();
            });
        }
        const clearAllBtn = document.getElementById('clear-all-notifs-btn');
        if (clearAllBtn) {
            clearAllBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.clearAllNotifications();
            });
        }
        // Hide the badge until a real notification exists (never show dummy counts).
        this.updateNotificationBadge();

        // Logout is handled by Auth via delegated document click listener

        // Global search
        const globalSearch = document.getElementById('global-search');
        const searchResults = document.getElementById('search-results');
        if (globalSearch && searchResults) {
            let searchDebounce;
            globalSearch.addEventListener('input', (e) => {
                clearTimeout(searchDebounce);
                searchDebounce = setTimeout(() => {
                    this.handleGlobalSearch(e.target.value);
                }, 200);
            });

            globalSearch.addEventListener('focus', () => {
                if (globalSearch.value.trim()) {
                    this.handleGlobalSearch(globalSearch.value);
                }
            });

            document.addEventListener('click', (e) => {
                if (!globalSearch.contains(e.target) && !searchResults.contains(e.target)) {
                    searchResults.classList.remove('open');
                }
            });
        }

        // FAB (Floating Action Button)
        const fab = document.getElementById('fab');
        if (fab) {
            fab.addEventListener('click', () => {
                this.showQuickActions();
            });
        }

        // Keyboard shortcuts
        document.addEventListener('keydown', (e) => {
            // Don't trigger shortcuts when typing in inputs
            if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.isContentEditable) {
                return;
            }
            this.modules.keyboard.handleKeydown(e);
        });
    }

    handleRoute(hash) {
        const route = hash.replace('#', '') || '/pos';
        const [page, ...params] = route.split('/').filter(Boolean);
        this.navigateTo(page, params);
    }

    /**
     * Navigate through the router (updates hash, runs guards, persists history).
     */
    goTo(path) {
        const targetHash = `#/${String(path).replace(/^#?\/?/, '')}`;
        if (window.location.hash === targetHash) {
            this.modules.router.handleRouteChange();
        } else {
            window.location.hash = targetHash;
        }
    }

    canAccessRoute(page, role = this.modules.state.getUser?.()?.role) {
        const route = this.modules.router?.getRoute?.(String(page || '').split('?')[0]);
        if (!route) return true;
        if (!role) return !!route.public;
        return Array.isArray(route.roles) ? route.roles.includes(role) : true;
    }

    applyRoleNavigation(role = this.modules.state.getUser?.()?.role) {
        document.querySelectorAll('.nav-link').forEach(link => {
            const allowed = !!role && this.canAccessRoute(link.dataset.page, role);
            link.hidden = !allowed;
            link.style.display = allowed ? '' : 'none';
            link.setAttribute('aria-hidden', allowed ? 'false' : 'true');
            if (!allowed) link.classList.remove('active');
        });
        // Section headers are sibling <li> elements, so hide a header when every
        // nav item up to the next header is hidden for this role.
        document.querySelectorAll('.sidebar .nav-list').forEach(list => {
            let currentSection = null;
            let sectionHasVisibleItem = false;
            const flushSection = () => {
                if (!currentSection) return;
                const show = sectionHasVisibleItem;
                currentSection.hidden = !show;
                currentSection.style.display = show ? '' : 'none';
            };
            Array.from(list.children).forEach(child => {
                if (child.classList.contains('nav-section')) {
                    flushSection();
                    currentSection = child;
                    sectionHasVisibleItem = false;
                    return;
                }
                const link = child.classList.contains('nav-link') ? child : child.querySelector('.nav-link');
                if (link && !link.hidden) sectionHasVisibleItem = true;
            });
            flushSection();
        });
    }

    async navigateTo(page, params = {}) {
        // Defensive guard: never render protected pages for logged-out users
        if (page !== 'login' && !this.modules.auth.isAuthenticated()) {
            await this.modules.router._redirect('login');
            return;
        }

        // Filter sidebar menu to routes allowed for the active role
        this.applyRoleNavigation();

        // Update active nav link
        document.querySelectorAll('.nav-link').forEach(link => {
            link.classList.toggle('active', link.dataset.page === page);
        });

        // Update page title
        const titles = {
            pos: 'Kasir (POS)',
            dashboard: 'Dashboard',
            inventory: 'Inventaris',
            'stock-opname': 'Stock Opname',
            products: 'Produk & Kategori',
            customers: 'Pelanggan',
            suppliers: 'Supplier',
            reports: 'Laporan Penjualan',
            transactions: 'Riwayat Transaksi',
            analytics: 'Analitik Bisnis',
            settings: 'Pengaturan',
            users: 'Manajemen User',
            backup: 'Backup & Restore',
            profile: 'Profil',
            login: 'Masuk'
        };

        document.title = `XYNRA SYSTEM - ${titles[page] || 'Dashboard'}`;

        // Load page content
        await this.loadPage(page, params);
    }

    async showNotFound(routeName) {
        const mainContent = document.getElementById('main-content');
        if (!mainContent) return;
        this.applyRoleNavigation();
        if (this.currentPage) {
            const prevModule = this.getPageModule(this.currentPage);
            if (prevModule && typeof prevModule.destroy === 'function') {
                try { prevModule.destroy(); } catch (e) { console.warn('Page destroy failed:', e); }
            }
            this.currentPage = null;
        }
        document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
        document.getElementById('app-shell')?.classList.remove('pos-active');
        document.title = 'XYNRA SYSTEM - Halaman Tidak Ditemukan';
        mainContent.innerHTML = `
            <div class="empty-state" style="padding: var(--space-12) var(--space-4); text-align:center;">
                <div style="font-size: 64px; font-weight: 800; color: var(--color-primary-500); line-height:1;">404</div>
                <h3 class="empty-state-title">Halaman Tidak Ditemukan</h3>
                <p class="empty-state-message">Route <code>#/${this.escapeHtml(String(routeName || ''))}</code> tidak tersedia.</p>
                <button class="btn btn-primary empty-state-action" id="go-home-btn">Kembali ke POS</button>
            </div>
        `;
        document.getElementById('go-home-btn')?.addEventListener('click', () => {
            const role = this.modules.state.getUser()?.role;
            this.goTo(this.modules.router.defaultRouteForRole(role));
        });
        this.emit('page:change', { page: '404', params: { routeName } });
    }

    renderErrorState(container, page, error) {
        if (!container) return;
        container.innerHTML = `
            <div class="empty-state" style="padding: var(--space-12) var(--space-4); text-align:center;">
                <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" width="48" height="48" style="margin:0 auto var(--space-4);">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="12" y1="8" x2="12" y2="12"/>
                    <line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <h3 class="empty-state-title">Gagal Memuat Halaman</h3>
                <p class="empty-state-message">Terjadi kesalahan saat memuat halaman ${this.escapeHtml(String(page))}. Silakan coba lagi.</p>
                <p class="text-muted small" style="margin-bottom: var(--space-4);">${this.escapeHtml(error?.message || String(error || ''))}</p>
                <button class="btn btn-primary" id="retry-page-btn">Muat Ulang</button>
            </div>
        `;
        document.getElementById('retry-page-btn')?.addEventListener('click', () => {
            this.modules.router.handleRouteChange();
        });
    }

    async loadPage(page, params = {}) {
        const isAuthPage = page === 'login';
        const container = document.getElementById(isAuthPage ? 'auth-content' : 'main-content');
        if (!container) return;

        if (isAuthPage) {
            // Tear down the previous protected page and wipe its DOM so
            // sensitive content never lingers in the hidden app shell after logout.
            if (this.currentPage) {
                const prevModule = this.getPageModule(this.currentPage);
                if (prevModule && typeof prevModule.destroy === 'function') {
                    try { prevModule.destroy(); } catch (e) { console.warn('Page destroy failed:', e); }
                }
            }
            this.currentPage = null;
            try { this.modules.modal?.closeAll?.(); } catch (e) { console.warn('Modal cleanup failed:', e); }
            const staleMain = document.getElementById('main-content');
            if (staleMain) staleMain.innerHTML = '';
            document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
        }

        const authLayout = document.getElementById('auth-layout');
        const appShell = document.getElementById('app-shell');
        // Full-viewport, independent-scroll layout for the POS workstation.
        if (appShell) appShell.classList.toggle('pos-active', page === 'pos');
        if (isAuthPage) {
            if (authLayout) { authLayout.style.display = 'flex'; authLayout.setAttribute('aria-hidden', 'false'); }
            if (appShell) appShell.style.display = 'none';
        } else {
            if (authLayout) { authLayout.style.display = 'none'; authLayout.setAttribute('aria-hidden', 'true'); }
            if (appShell) appShell.style.display = 'grid';
        }

        // Show loading state
        container.innerHTML = `
            <div class="page-loading" style="display:flex;align-items:center;justify-content:center;padding:var(--space-12);">
                <div class="loading-spinner" style="width:40px;height:40px;border:3px solid var(--color-border-light);border-top-color:var(--color-primary-500);border-radius:50%;animation:spin 1s linear infinite;"></div>
            </div>
        `;

        try {
            const pageModule = this.getPageModule(page);
            if (!pageModule) {
                throw new Error(`Page module not found: ${page}`);
            }

            // Map route names to tab context for shared modules
            const tabMap = { users: 'users', backup: 'backup', profile: 'profile' };
            if (pageModule === this.modules.settings && tabMap[page]) {
                params = { ...(params || {}), tab: tabMap[page] };
            } else if (pageModule === this.modules.inventory) {
                params = { ...(params || {}), page };
            }

            // Close any open modals from the previous page so inline modals
            // do not linger in #modal-container after navigation.
            try { this.modules.modal?.closeAll?.(); } catch (e) { console.warn('Modal cleanup failed:', e); }

            // Destroy the previous page module before re-rendering/navigating.
            // A shared module (e.g. settings for users/backup) still gets a
            // fresh init so timers/listeners never accumulate.
            if (this.currentPage) {
                const prevModule = this.getPageModule(this.currentPage);
                if (prevModule && typeof prevModule.destroy === 'function') {
                    try { prevModule.destroy(); } catch (e) { console.warn('Page destroy failed:', e); }
                }
            }

            // Expose app reference before render (some render methods prepare data)
            pageModule.app = this;

            // Render page
            const stateWithMethods = this.modules.state;
            const html = await pageModule.render(params, stateWithMethods);
            container.innerHTML = html;

            // Activate page module (page-specific DOM is now in place)
            if (!isAuthPage && typeof pageModule.init === 'function') {
                await pageModule.init(this, params);
            }

            this.currentPage = isAuthPage ? null : page;

            // Scroll to top
            container.scrollTop = 0;

            // Re-initialize UI components
            this.modules.ui.initComponents(container);

            // Emit page change event
            this.emit('page:change', { page, params });

        } catch (error) {
            console.error(`Failed to load page ${page}:`, error);
            this.renderErrorState(container, page, error);
        }
    }

    getPageModule(page) {
        const pageMap = {
            pos: this.modules.pos,
            dashboard: this.modules.dashboard,
            inventory: this.modules.inventory,
            'stock-opname': this.modules.stockOpname,
            products: this.modules.inventory,
            customers: this.modules.inventory,
            suppliers: this.modules.inventory,
            reports: this.modules.reports,
            transactions: this.modules.transactions,
            analytics: this.modules.reports,
            settings: this.modules.settings,
            users: this.modules.settings,
            backup: this.modules.settings,
            profile: this.modules.settings,
            login: this.modules.auth
        };
        return pageMap[page];
    }

    toggleSidebar() {
        const app = document.getElementById('app-shell');
        const sidebarOverlay = document.getElementById('sidebar-overlay');
        const menuToggle = document.getElementById('menu-toggle');
        if (!app) return;

        if (window.innerWidth < 1024) {
            // Mobile/tablet: slide in/out drawer
            const isOpen = app.classList.toggle('sidebar-open');
            if (sidebarOverlay) {
                sidebarOverlay.classList.toggle('visible', isOpen);
                sidebarOverlay.setAttribute('aria-hidden', String(!isOpen));
            }
            if (menuToggle) menuToggle.setAttribute('aria-expanded', String(isOpen));
        } else {
            // Desktop: collapse/expand sidebar + persist preference.
            const collapsed = app.classList.toggle('sidebar-collapsed');
            try { localStorage.setItem(SIDEBAR_COLLAPSED_KEY, String(collapsed)); } catch (_) {}
            if (menuToggle) menuToggle.setAttribute('aria-expanded', String(collapsed));
        }
    }

    closeSidebar() {
        const app = document.getElementById('app-shell');
        const sidebarOverlay = document.getElementById('sidebar-overlay');
        const menuToggle = document.getElementById('menu-toggle');
        if (app) app.classList.remove('sidebar-open');
        if (sidebarOverlay) {
            sidebarOverlay.classList.remove('visible');
            sidebarOverlay.setAttribute('aria-hidden', 'true');
        }
        if (menuToggle) menuToggle.setAttribute('aria-expanded', 'false');
    }

    handleGlobalSearch(query) {
        const searchResults = document.getElementById('search-results');
        if (!searchResults) return;

        if (!query.trim()) {
            searchResults.classList.remove('open');
            searchResults.innerHTML = '';
            return;
        }

        // Debounced search across products, customers, transactions
        this.modules.api.search(query).then(results => {
            this.renderSearchResults(results, searchResults);
        }).catch(() => {
            searchResults.innerHTML = `
                <div class="search-result-empty">Gagal mencari</div>
            `;
            searchResults.classList.add('open');
        });
    }

    renderSearchResults(results, container) {
        if (!results || results.length === 0) {
            container.innerHTML = `
                <div class="search-result-empty">Tidak ada hasil untuk pencarian ini</div>
            `;
            container.classList.add('open');
            return;
        }

        container.innerHTML = results.map(item => `
            <div class="search-result-item" data-type="${item.type}" data-id="${item.id}">
                <div class="search-result-icon" style="background-color: ${this.getSearchIconBg(item.type)}; color: ${this.getSearchIconColor(item.type)};">
                    ${this.getSearchIcon(item.type)}
                </div>
                <div class="search-result-content">
                    <div class="search-result-title">${this.escapeHtml(item.title)}</div>
                    <div class="search-result-subtitle">${this.escapeHtml(item.subtitle || '')}</div>
                </div>
            </div>
        `).join('');

        // Add click handlers
        container.querySelectorAll('.search-result-item').forEach(item => {
            item.addEventListener('click', () => {
                const type = item.dataset.type;
                const id = item.dataset.id;
                this.handleSearchResultClick(type, id);
                container.classList.remove('open');
                document.getElementById('global-search').value = '';
            });
        });

        container.classList.add('open');
    }

    getSearchIcon(type) {
        const icons = {
            product: `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
            customer: `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>`,
            transaction: `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
            category: `<svg viewBox="0 0 24 24" width="18" height="18"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/></svg>`
        };
        return icons[type] || icons.product;
    }

    getSearchIconBg(type) {
        const colors = {
            product: 'var(--color-primary-100)',
            customer: 'var(--color-info-100)',
            transaction: 'var(--color-success-100)',
            category: 'var(--color-warning-100)'
        };
        return colors[type] || colors.product;
    }

    getSearchIconColor(type) {
        const colors = {
            product: 'var(--color-primary-600)',
            customer: 'var(--color-info-600)',
            transaction: 'var(--color-success-600)',
            category: 'var(--color-warning-600)'
        };
        return colors[type] || colors.product;
    }

    handleSearchResultClick(type, id) {
        switch (type) {
            case 'product':
                this.goTo('pos');
                setTimeout(() => {
                    this.modules.pos?.addToCartById?.(id);
                }, 300);
                break;
            case 'customer':
                this.goTo('customers');
                break;
            case 'transaction':
                this.goTo('transactions');
                break;
            case 'category':
                this.goTo('inventory');
                break;
        }
    }

    showQuickActions() {
        const actions = [
            { label: 'Penjualan Baru', icon: 'plus', page: 'pos', action: () => this.goTo('pos'), shortcut: 'F1' },
            { label: 'Tambah Produk', icon: 'package', page: 'inventory', action: () => this.goTo('inventory?tab=add'), shortcut: 'F3' },
            { label: 'Stock Opname', icon: 'clipboard-check', page: 'stock-opname', action: () => this.goTo('stock-opname'), shortcut: '' },
            { label: 'Laporan Hari Ini', icon: 'file-text', page: 'reports', action: () => this.goTo('reports'), shortcut: 'F4' },
            { label: 'Tambah Pelanggan', icon: 'user-plus', page: 'customers', action: () => this.goTo('customers'), shortcut: '' },
            { label: 'Pengaturan', icon: 'settings', page: 'settings', action: () => this.goTo('settings'), shortcut: '' }
        ].filter(action => this.canAccessRoute(action.page));
        if (!actions.length) return;

        this.modules.modal.show({
            title: 'Aksi Cepat',
            content: `
                <div class="quick-actions-grid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:var(--space-3);">
                    ${actions.map(a => `
                        <button class="quick-action-btn" data-action="${a.label}" style="display:flex;flex-direction:column;align-items:center;gap:var(--space-2);padding:var(--space-4);background:var(--color-bg-secondary);border:1px solid var(--color-border-light);border-radius:var(--radius-lg);cursor:pointer;transition:all var(--transition-fast);">
                            <div style="width:44px;height:44px;display:flex;align-items:center;justify-content:center;border-radius:var(--radius-md);background:var(--color-primary-100);color:var(--color-primary-600);">
                                <svg viewBox="0 0 24 24" width="22" height="22">${this.getQuickActionIcon(a.icon)}</svg>
                            </div>
                            <span style="font-size:var(--font-size-sm);font-weight:var(--font-weight-medium);text-align:center;">${a.label}</span>
                            ${a.shortcut ? `<kbd style="font-size:var(--font-size-xs);padding:1px 6px;background:var(--color-bg-tertiary);border-radius:var(--radius-sm);font-family:var(--font-family-mono);">${a.shortcut}</kbd>` : ''}
                        </button>
                    `).join('')}
                </div>
            `,
            size: 'md'
        });

        // Add click handlers
        setTimeout(() => {
            document.querySelectorAll('.quick-action-btn').forEach((btn, i) => {
                btn.addEventListener('click', () => {
                    actions[i].action();
                    this.modules.modal.close();
                });
                btn.addEventListener('mouseenter', () => {
                    btn.style.borderColor = 'var(--color-primary-300)';
                    btn.style.boxShadow = 'var(--color-shadow-md)';
                });
                btn.addEventListener('mouseleave', () => {
                    btn.style.borderColor = 'var(--color-border-light)';
                    btn.style.boxShadow = 'none';
                });
            });
        }, 0);
    }

    getQuickActionIcon(name) {
        const icons = {
            plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
            package: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
            'clipboard-check': '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 14l2 2 4-4"/>',
            'file-text': '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/>',
            'user-plus': '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><line x1="20" y1="8" x2="20" y2="14"/><line x1="23" y1="11" x2="17" y2="11"/>',
            settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
        };
        return icons[name] || icons.plus;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // ===== Notification Center Methods =====

    toggleNotificationPanel() {
        const panel = document.getElementById('notification-panel');
        const btn = document.getElementById('notifications-btn');
        if (!panel) return;

        const isOpen = panel.classList.contains('open');
        if (isOpen) {
            this.closeNotificationPanel();
        } else {
            panel.classList.add('open');
            panel.setAttribute('aria-hidden', 'false');
            btn?.setAttribute('aria-expanded', 'true');
            this.renderNotificationPanel();
        }
    }

    closeNotificationPanel() {
        const panel = document.getElementById('notification-panel');
        const btn = document.getElementById('notifications-btn');
        if (!panel) return;
        panel.classList.remove('open');
        panel.setAttribute('aria-hidden', 'true');
        btn?.setAttribute('aria-expanded', 'false');
    }

    addNotification(notification) {
        const notif = {
            id: notification.id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            title: notification.title || 'Notifikasi',
            message: notification.message || '',
            category: notification.category || 'system',
            time: notification.time || new Date().toISOString(),
            read: notification.read || false,
            action: notification.action || null
        };

        // Same id/tag replaces the previous entry so deduped events (e.g. repeated
        // add-to-cart toasts or stock alerts) never create duplicate rows.
        this.notifications = this.notifications.filter(n => n.id !== notif.id);
        this.notifications.unshift(notif);

        if (this.notifications.length > 100) {
            this.notifications = this.notifications.slice(0, 100);
        }

        this.updateNotificationBadge();
        if (document.getElementById('notification-panel')?.classList.contains('open')) {
            this.renderNotificationPanel();
        }
    }

    removeNotification(id) {
        this.notifications = this.notifications.filter(n => n.id !== id);
        this.updateNotificationBadge();
        if (document.getElementById('notification-panel')?.classList.contains('open')) {
            this.renderNotificationPanel();
        }
    }

    markNotificationRead(id) {
        const notif = this.notifications.find(n => n.id === id);
        if (notif && !notif.read) {
            notif.read = true;
            this.updateNotificationBadge();
            if (document.getElementById('notification-panel')?.classList.contains('open')) {
                this.renderNotificationPanel();
            }
        }
    }

    markAllNotificationsRead() {
        this.notifications.forEach(n => { n.read = true; });
        this.updateNotificationBadge();
        if (document.getElementById('notification-panel')?.classList.contains('open')) {
            this.renderNotificationPanel();
        }
    }

    clearAllNotifications() {
        this.notifications = [];
        this.updateNotificationBadge();
        if (document.getElementById('notification-panel')?.classList.contains('open')) {
            this.renderNotificationPanel();
        }
    }

    updateNotificationBadge() {
        const badge = document.getElementById('notification-badge');
        const btn = document.getElementById('notifications-btn');
        if (!badge) return;

        const unreadCount = this.notifications.filter(n => !n.read).length;
        if (unreadCount > 0) {
            badge.textContent = unreadCount > 9 ? '9+' : String(unreadCount);
            badge.style.display = 'flex';
            btn?.setAttribute('aria-label', `Notifikasi (${unreadCount} belum dibaca)`);
        } else {
            badge.textContent = '';
            badge.style.display = 'none';
            btn?.setAttribute('aria-label', 'Notifikasi');
        }
    }

    renderNotificationPanel() {
        const list = document.getElementById('notification-panel-list');
        if (!list) return;

        const svgAttrs = 'viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"';
        const categoryIcons = {
            transaction_success: `<svg ${svgAttrs}><polyline points="20 6 9 17 4 12"/></svg>`,
            transaction_cancelled: `<svg ${svgAttrs}><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>`,
            low_stock: `<svg ${svgAttrs}><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
            out_of_stock: `<svg ${svgAttrs}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><line x1="9" y1="9" x2="15" y2="15"/><line x1="15" y1="9" x2="9" y2="15"/></svg>`,
            stock_opname_completed: `<svg ${svgAttrs}><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="M9 14l2 2 4-4"/></svg>`,
            inventory_adjustment: `<svg ${svgAttrs}><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>`,
            user_activity: `<svg ${svgAttrs}><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>`,
            data_sync: `<svg ${svgAttrs}><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`,
            system_info: `<svg ${svgAttrs}><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>`
        };

        const categoryLabels = {
            transaction_success: 'Transaksi Berhasil',
            transaction_cancelled: 'Transaksi Dibatalkan',
            low_stock: 'Stok Rendah',
            out_of_stock: 'Stok Habis',
            stock_opname_completed: 'Stock Opname Selesai',
            inventory_adjustment: 'Penyesuaian Inventaris',
            user_activity: 'Aktivitas Pengguna',
            data_sync: 'Sinkronisasi Data',
            system_info: 'Informasi Sistem'
        };

        if (this.notifications.length === 0) {
            list.innerHTML = '<div class="notification-empty"><p>Belum ada notifikasi</p></div>';
            return;
        }

        list.innerHTML = this.notifications.map(n => {
            const icon = categoryIcons[n.category] || categoryIcons.system_info;
            const label = categoryLabels[n.category] || n.category;
            const time = new Date(n.time).toLocaleString('id-ID', {
                day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit'
            });
            const unreadClass = n.read ? '' : 'unread';
            const safeId = this.escapeHtml(String(n.id));
            return `<div class="notification-item ${unreadClass}" data-id="${safeId}" role="menuitem">
                <div class="notification-item-icon ${unreadClass ? 'notification-item-unread' : ''}" aria-hidden="true">${icon}</div>
                <div class="notification-item-content">
                    <div class="notification-item-title">${this.escapeHtml(n.title)}</div>
                    <div class="notification-item-message">${this.escapeHtml(n.message)}</div>
                    <div class="notification-item-time">${time} &middot; ${this.escapeHtml(String(label))}</div>
                </div>
                <div class="notification-item-actions">
                    ${!n.read ? '<button type="button" class="mark-read-btn" aria-label="Tandai dibaca">Tandai</button>' : ''}
                    <button type="button" class="delete-notif-btn" aria-label="Hapus notifikasi"><svg viewBox="0 0 24 24" width="14" height="14"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button>
                </div>
            </div>`;
        }).join('');

        list.querySelectorAll('.notification-item').forEach(item => {
            item.addEventListener('click', (e) => {
                if (e.target.closest('.mark-read-btn') || e.target.closest('.delete-notif-btn')) return;
                const id = item.dataset.id;
                this.markNotificationRead(id);
            });
        });
        list.querySelectorAll('.mark-read-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.closest('.notification-item')?.dataset.id;
                if (id) this.markNotificationRead(id);
            });
        });
        list.querySelectorAll('.delete-notif-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                const id = btn.closest('.notification-item')?.dataset.id;
                if (id) this.removeNotification(id);
            });
        });
    }

    // Event emitter methods
    emit(event, data) {
        window.dispatchEvent(new CustomEvent(`xynra:${event}`, { detail: data }));
    }

    on(event, callback) {
        window.addEventListener(`xynra:${event}`, (e) => callback(e.detail));
    }

    off(event, callback) {
        window.removeEventListener(`xynra:${event}`, callback);
    }

    // Utility methods
    getModule(name) {
        return this.modules[name];
    }

    getState() {
        return this.modules.state;
    }

    async refreshCurrentPage() {
        if (this.currentPage) {
            await this.loadPage(this.currentPage, []);
        }
    }
}