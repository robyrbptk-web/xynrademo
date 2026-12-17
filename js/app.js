/**
 * XYNRA SYSTEM - Core Application Class
 */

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

        // Handle initial route through router for auth checks
        // FIX: Await this to ensure routing completes before app becomes ready
        await this.modules.router.handleRouteChange();

        this.initialized = true;
        this.modules.state.set('app.initialized', true);

        // Emit ready event
        this.emit('app:ready', this);
    }

    async initializeModules() {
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
            'pos',
            'dashboard',
            'inventory',
            'reports',
            'settings',
            'stockOpname',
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

        // Sidebar navigation
        document.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const page = link.dataset.page;
                if (page) {
                    this.navigateTo(page);
                    this.closeSidebar();
                }
            });
        });

        // Quick sale button
        const quickSaleBtn = document.getElementById('quick-sale-btn');
        if (quickSaleBtn) {
            quickSaleBtn.addEventListener('click', () => {
                this.navigateTo('pos');
            });
        }

        // Brand link
        const brandLink = document.getElementById('brand-link');
        if (brandLink) {
            brandLink.addEventListener('click', (e) => {
                e.preventDefault();
                this.navigateTo('dashboard');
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

        // Logout button
        const logoutBtn = document.getElementById('logout-btn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                this.modules.auth.logout();
            });
        }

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

    navigateTo(page, params = []) {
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
            analytics: 'Analitik Bisnis',
            settings: 'Pengaturan',
            users: 'Manajemen User',
            backup: 'Backup & Restore',
            profile: 'Profil'
        };

        document.title = `XYNRA SYSTEM - ${titles[page] || 'Dashboard'}`;

        // Load page content
        this.loadPage(page, params);
    }

    async loadPage(page, params) {
        const mainContent = document.getElementById('main-content');
        if (!mainContent) return;

        // Show loading state
        mainContent.innerHTML = `
            <div class="page-loading" style="display:flex;align-items:center;justify-content:center;padding:var(--space-12);">
                <div class="loading-spinner" style="width:40px;height:40px;border:3px solid var(--color-border-light);border-top-color:var(--color-primary-500);border-radius:50%;animation:spin 1s linear infinite;"></div>
            </div>
        `;

        try {
            // Destroy previous page instance
            if (this.currentPage && this.pageInstances.has(this.currentPage)) {
                const prevInstance = this.pageInstances.get(this.currentPage);
                if (prevInstance && typeof prevInstance.destroy === 'function') {
                    prevInstance.destroy();
                }
            }

            // Get page module
            const pageModule = this.getPageModule(page);
            if (!pageModule) {
                throw new Error(`Page module not found: ${page}`);
            }

            // Render page - pass state with methods
            const stateWithMethods = this.modules.state;
            const html = await pageModule.render(params, stateWithMethods);
            mainContent.innerHTML = html;

            // Initialize page
            if (typeof pageModule.init === 'function') {
                const instance = await pageModule.init(params, this);
                this.pageInstances.set(page, instance);
            }

            this.currentPage = page;

            // Scroll to top
            mainContent.scrollTop = 0;

            // Re-initialize UI components
            this.modules.ui.initComponents(mainContent);

            // Emit page change event
            this.emit('page:change', { page, params });

        } catch (error) {
            console.error(`Failed to load page ${page}:`, error);
            mainContent.innerHTML = `
                <div class="empty-state">
                    <svg class="empty-state-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
                        <circle cx="12" cy="12" r="10"/>
                        <line x1="12" y1="8" x2="12" y2="12"/>
                        <line x1="12" y1="16" x2="12.01" y2="16"/>
                    </svg>
                    <h3 class="empty-state-title">Gagal Memuat Halaman</h3>
                    <p class="empty-state-message">Terjadi kesalahan saat memuat halaman ${page}. Silakan coba lagi.</p>
                    <button class="btn btn-primary empty-state-action" onclick="window.location.reload()">Muat Ulang</button>
                </div>
            `;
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
        const app = document.getElementById('app');
        const sidebarOverlay = document.getElementById('sidebar-overlay');
        const menuToggle = document.getElementById('menu-toggle');

        if (window.innerWidth < 1024) {
            // Mobile: slide in/out
            app.classList.toggle('sidebar-open');
            sidebarOverlay.classList.toggle('visible');
            menuToggle.setAttribute('aria-expanded', app.classList.contains('sidebar-open'));
        } else {
            // Desktop: collapse/expand
            app.classList.toggle('sidebar-collapsed');
            menuToggle.setAttribute('aria-expanded', app.classList.contains('sidebar-collapsed'));
        }
    }

    closeSidebar() {
        const app = document.getElementById('app');
        const sidebarOverlay = document.getElementById('sidebar-overlay');
        const menuToggle = document.getElementById('menu-toggle');

        app.classList.remove('sidebar-open');
        sidebarOverlay.classList.remove('visible');
        menuToggle.setAttribute('aria-expanded', 'false');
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
                this.navigateTo('pos');
                setTimeout(() => {
                    this.modules.pos.selectProduct(id);
                }, 100);
                break;
            case 'customer':
                this.navigateTo('customers');
                setTimeout(() => {
                    this.modules.inventory.selectCustomer(id);
                }, 100);
                break;
            case 'transaction':
                this.navigateTo('reports');
                setTimeout(() => {
                    this.modules.reports.viewTransaction(id);
                }, 100);
                break;
            case 'category':
                this.navigateTo('inventory');
                setTimeout(() => {
                    this.modules.inventory.filterByCategory(id);
                }, 100);
                break;
        }
    }

    showQuickActions() {
        const actions = [
            { label: 'Penjualan Baru', icon: 'plus', action: () => this.navigateTo('pos'), shortcut: 'F1' },
            { label: 'Tambah Produk', icon: 'package', action: () => this.modules.inventory.showAddProductModal(), shortcut: 'F3' },
            { label: 'Stock Opname', icon: 'clipboard-check', action: () => this.navigateTo('stock-opname'), shortcut: '' },
            { label: 'Laporan Hari Ini', icon: 'file-text', action: () => this.modules.reports.showDailyReport(), shortcut: 'F4' },
            { label: 'Tambah Pelanggan', icon: 'user-plus', action: () => this.modules.inventory.showAddCustomerModal(), shortcut: '' },
            { label: 'Pengaturan', icon: 'settings', action: () => this.navigateTo('settings'), shortcut: '' }
        ];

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