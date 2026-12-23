// XYNRA SYSTEM - POS Module
import * as OfflineDB from './offline-db.js';

export class POS {
    constructor(state, api, ui, notification, modal, receiptService = null) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
        this.receiptService = receiptService;
        this.currentProduct = null;
        this.products = [];
        this.categories = [];
        this.filteredProducts = [];
        this.currentCategory = 'all';
        this.searchQuery = '';
        this.cart = [];
        this.customer = null;
        this.discount = { type: 'none', value: 0 };
        this.paymentMethod = 'cash';
        this.splitBill = { enabled: false, parts: 1 };
        this.holdTransactions = [];
        this.customers = [];
        this.loaded = false;
        this.processing = false;
        this.customerSearchQuery = '';
        this._docClickHandler = null;
        this._docKeyHandler = null;
        this._scrollHandler = null;
    }

    get receipt() {
        return this.receiptService || this.app?.modules?.receipt || null;
    }

    async init(app) {
        this.app = app;
        this.bindEvents();
        await this.loadData();
        this.updatePrintButtonState();
        this.loaded = true;
    }

    updatePrintButtonState() {
        const printBtn = document.getElementById('print-receipt');
        if (!printBtn) return;
        const disabled = !!this.receipt?.isDisabled?.();
        printBtn.disabled = disabled;
        printBtn.setAttribute('aria-disabled', String(disabled));
        printBtn.title = disabled
            ? 'Pencetakan struk dinonaktifkan di Pengaturan Struk'
            : 'Cetak struk (F7)';
    }

    destroy() {
        if (this._docClickHandler) {
            document.removeEventListener('click', this._docClickHandler);
            this._docClickHandler = null;
        }
        if (this._docKeyHandler) {
            document.removeEventListener('keydown', this._docKeyHandler);
            this._docKeyHandler = null;
        }
        if (this._scrollHandler) {
            document.removeEventListener('scroll', this._scrollHandler, true);
            window.removeEventListener('resize', this._scrollHandler);
            this._scrollHandler = null;
        }
    }

    normalizeProduct(p) {
        const price = Number(p.price ?? p.sellPrice ?? 0);
        return {
            ...p,
            price,
            sellPrice: Number(p.sellPrice ?? price),
            cost: Number(p.cost ?? p.purchasePrice ?? 0),
            stock: Number(p.stock ?? 0)
        };
    }

    getTaxRate() {
        const explicit = this.state.get('settings.taxRate');
        if (typeof explicit === 'number') return explicit;
        const rates = this.state.get('business.taxRates');
        if (Array.isArray(rates) && rates.length) {
            const def = rates.find(r => r.isDefault) || rates[0];
            return Number(def.rate) || 0;
        }
        return 0;
    }

    async loadData() {
        try {
            // Load products, categories and customers
            const [products, categories, customers] = await Promise.all([
                this.api.getProducts(),
                this.api.getCategories(),
                this.api.getCustomers().catch(() => [])
            ]);
            
            this.products = Array.isArray(products) && products.length
                ? products.map(p => this.normalizeProduct(p))
                : this.getMockProducts().map(p => this.normalizeProduct(p));
            this.categories = Array.isArray(categories) && categories.length
                ? categories.filter(c => c && (c.id === 'all' || c.name !== 'Semua'))
                : this.getMockCategories();
            if (!this.categories.some(c => c.id === 'all')) {
                this.categories.unshift({ id: 'all', name: 'Semua' });
            }
            this.customers = Array.isArray(customers) ? customers : [];
            this.filteredProducts = [...this.products];
            
            // Load cart from state
            this.cart = this.state.get('pos.cart') || [];
            this.customer = this.state.get('pos.customer') || null;
            this.discount = this.state.get('pos.discount') || { type: 'none', value: 0 };
            
            this.renderProducts();
            this.renderCategories();
            this.renderCustomerOptions();
            this.renderDiscountUI();
            this.renderCart();
            this.updateTotals();
        } catch (error) {
            console.error('Error loading POS data:', error);
            this.products = this.getMockProducts().map(p => this.normalizeProduct(p));
            this.categories = this.getMockCategories();
            this.filteredProducts = [...this.products];
            this.renderProducts();
            this.renderCategories();
            this.renderCustomerOptions();
        }
    }

    renderCustomerOptions() {
        const select = document.getElementById('customer-select');
        const current = this.customer?.id != null ? String(this.customer.id) : '';
        if (select) {
            select.innerHTML = '<option value="">-- Pilih Pelanggan --</option>' +
                this.customers.map(c => `<option value="${this.escapeHtml(c.id)}" ${String(c.id) === current ? 'selected' : ''}>${this.escapeHtml(c.name)}</option>`).join('');
            select.value = current;
        }
        this.updateCustomerTrigger();
        this.renderCustomerMenu();
    }

    updateCustomerTrigger() {
        const labelEl = document.getElementById('customer-trigger-label');
        const trigger = document.getElementById('customer-trigger');
        if (labelEl) labelEl.textContent = this.customer?.name || 'Pelanggan Umum';
        if (trigger) trigger.classList.toggle('has-customer', !!this.customer);
    }

    renderCustomerMenu() {
        const list = document.getElementById('customer-options');
        if (!list) return;
        const query = String(this.customerSearchQuery || '').trim().toLowerCase();
        const selectedId = this.customer?.id != null ? String(this.customer.id) : '';
        const filtered = this.customers.filter(c => {
            if (!query) return true;
            const name = String(c.name || '').toLowerCase();
            const phone = String(c.phone || '').toLowerCase();
            return name.includes(query) || phone.includes(query);
        });

        const guestSelected = selectedId === '';
        const guestOption = `
            <button type="button" class="customer-option ${guestSelected ? 'selected' : ''}" data-customer-id="" role="option" aria-selected="${guestSelected}">
                <span class="customer-option-avatar guest" aria-hidden="true">
                    <svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7" r="4" fill="none" stroke="currentColor" stroke-width="2"/></svg>
                </span>
                <span class="customer-option-info">
                    <span class="customer-option-name">Pelanggan Umum</span>
                    <span class="customer-option-meta">Tanpa data pelanggan</span>
                </span>
            </button>`;

        const customerOptions = filtered.map(c => {
            const selected = String(c.id) === selectedId;
            const initial = String(c.name || '?').trim().charAt(0).toUpperCase() || '?';
            return `
                <button type="button" class="customer-option ${selected ? 'selected' : ''}" data-customer-id="${this.escapeHtml(c.id)}" role="option" aria-selected="${selected}">
                    <span class="customer-option-avatar" aria-hidden="true">${this.escapeHtml(initial)}</span>
                    <span class="customer-option-info">
                        <span class="customer-option-name">${this.escapeHtml(c.name || 'Tanpa nama')}</span>
                        <span class="customer-option-meta">${this.escapeHtml(c.phone || c.email || 'Pelanggan')}</span>
                    </span>
                </button>`;
        }).join('');

        list.innerHTML = guestOption + customerOptions +
            (filtered.length === 0 ? '<div class="customer-option-empty">Pelanggan tidak ditemukan</div>' : '');

        list.querySelectorAll('.customer-option').forEach(btn => {
            btn.addEventListener('click', () => this.chooseCustomer(btn.dataset.customerId || ''));
        });
        const menu = document.getElementById('customer-menu');
        if (menu && !menu.hidden) this.positionCustomerMenu();
    }

    toggleCustomerDropdown() {
        const menu = document.getElementById('customer-menu');
        const trigger = document.getElementById('customer-trigger');
        if (!menu || !trigger) return;
        if (menu.hidden) {
            this.customerSearchQuery = '';
            const search = document.getElementById('customer-search');
            if (search) search.value = '';
            this.renderCustomerMenu();
            menu.hidden = false;
            trigger.setAttribute('aria-expanded', 'true');
            this.positionCustomerMenu();
            try {
                search?.focus({ preventScroll: true });
            } catch (_) {
                search?.focus();
            }
        } else {
            this.closeCustomerDropdown();
        }
    }

    positionCustomerMenu() {
        const menu = document.getElementById('customer-menu');
        const trigger = document.getElementById('customer-trigger');
        if (!menu || !trigger || menu.hidden) return;

        const rect = trigger.getBoundingClientRect();
        // jsdom has no layout engine; keep the menu open without fixed coordinates.
        if (!rect.width && !rect.height) return;
        const viewportW = window.innerWidth || document.documentElement.clientWidth || 1024;
        const viewportH = window.innerHeight || document.documentElement.clientHeight || 768;
        const bodyRect = trigger.closest('.txn-body')?.getBoundingClientRect();
        // Close if the trigger scrolled out of the visible transaction body.
        if (rect.bottom <= 0 || rect.top >= viewportH || (bodyRect && (rect.bottom <= bodyRect.top || rect.top >= bodyRect.bottom))) {
            this.closeCustomerDropdown();
            return;
        }

        const margin = 8;
        const gap = 6;
        const naturalHeight = Math.min(menu.scrollHeight || 260, 320);
        const spaceBelow = viewportH - rect.bottom - margin - gap;
        const spaceAbove = rect.top - margin - gap;
        const openBelow = spaceBelow >= Math.min(naturalHeight, 240) || spaceBelow >= spaceAbove;
        const available = Math.max(120, openBelow ? spaceBelow : spaceAbove);
        const width = Math.max(200, Math.min(rect.width, viewportW - margin * 2));
        const left = Math.max(margin, Math.min(rect.left, viewportW - width - margin));

        menu.style.position = 'fixed';
        menu.style.left = `${left}px`;
        menu.style.width = `${width}px`;
        menu.style.right = 'auto';
        menu.style.zIndex = '40';
        menu.style.maxHeight = `${Math.min(available, 320)}px`;
        if (openBelow) {
            menu.style.top = `${rect.bottom + gap}px`;
            menu.style.bottom = 'auto';
        } else {
            menu.style.top = 'auto';
            menu.style.bottom = `${viewportH - rect.top + gap}px`;
        }
    }

    closeCustomerDropdown() {
        const menu = document.getElementById('customer-menu');
        const trigger = document.getElementById('customer-trigger');
        if (menu) {
            menu.hidden = true;
            ['position', 'left', 'right', 'top', 'bottom', 'width', 'maxHeight', 'zIndex'].forEach(prop => {
                menu.style[prop] = '';
            });
        }
        if (trigger) trigger.setAttribute('aria-expanded', 'false');
        this.customerSearchQuery = '';
        const search = document.getElementById('customer-search');
        if (search) search.value = '';
    }

    chooseCustomer(customerId) {
        const select = document.getElementById('customer-select');
        if (select) select.value = customerId || '';
        this.closeCustomerDropdown();
        this.selectCustomer(customerId || '');
    }

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    getMockProducts() {
        return [
            { id: '1', name: 'Nasi Goreng', price: 25000, category: 'makanan', stock: 50, barcode: '899123456001', unit: 'porsi' },
            { id: '2', name: 'Ayam Goreng', price: 30000, category: 'makanan', stock: 30, barcode: '899123456002', unit: 'porsi' },
            { id: '3', name: 'Es Teh Manis', price: 5000, category: 'minuman', stock: 100, barcode: '899123456003', unit: 'gelas' },
            { id: '4', name: 'Es Jeruk', price: 8000, category: 'minuman', stock: 80, barcode: '899123456004', unit: 'gelas' },
            { id: '5', name: 'Nasi Putih', price: 5000, category: 'makanan', stock: 100, barcode: '899123456005', unit: 'porsi' },
            { id: '6', name: 'Soto Ayam', price: 28000, category: 'makanan', stock: 25, barcode: '899123456006', unit: 'porsi' },
            { id: '7', name: 'Mie Goreng', price: 22000, category: 'makanan', stock: 40, barcode: '899123456007', unit: 'porsi' },
            { id: '8', name: 'Jus Alpukat', price: 15000, category: 'minuman', stock: 35, barcode: '899123456008', unit: 'gelas' },
            { id: '9', name: 'Kerupuk', price: 3000, category: 'snack', stock: 200, barcode: '899123456009', unit: 'pcs' },
            { id: '10', name: 'Sambal', price: 2000, category: 'snack', stock: 150, barcode: '899123456010', unit: 'pcs' },
        ];
    }

    getMockCategories() {
        return [
            { id: 'all', name: 'Semua' },
            { id: 'makanan', name: 'Makanan' },
            { id: 'minuman', name: 'Minuman' },
            { id: 'snack', name: 'Snack' },
        ];
    }

    bindEvents() {
        // Search - use POS-specific search input
        const searchInput = document.getElementById('pos-search-input');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => this.handleSearch(e.target.value));
        }

        // Barcode scanner input
        const barcodeInput = document.getElementById('barcode-input');
        if (barcodeInput) {
            barcodeInput.addEventListener('keypress', (e) => {
                if (e.key === 'Enter') this.handleBarcodeScan(e.target.value);
            });
        }

        // Cart actions
        if (!this._docClickHandler) {
            this._docClickHandler = (e) => {
                if (e.target.closest('.cart-item-remove')) {
                    const id = e.target.closest('.cart-item-remove').dataset.id;
                    this.removeFromCart(id);
                }
                if (e.target.closest('.cart-item-qty-minus')) {
                    const id = e.target.closest('.cart-item-qty-minus').dataset.id;
                    this.updateCartQty(id, -1);
                }
                if (e.target.closest('.cart-item-qty-plus')) {
                    const id = e.target.closest('.cart-item-qty-plus').dataset.id;
                    this.updateCartQty(id, 1);
                }
                if (e.target.closest('.cart-item-price')) {
                    const id = e.target.closest('.cart-item-price').dataset.id;
                    this.editItemPrice(id);
                }
                // Close the customer searchable dropdown on outside clicks
                if (e.target.closest && !e.target.closest('#customer-picker')) {
                    this.closeCustomerDropdown();
                }
            };
            document.addEventListener('click', this._docClickHandler);
        }

        // Payment method
        document.querySelectorAll('input[name="payment-method"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                this.paymentMethod = e.target.value;
                this.updatePaymentUI();
            });
        });

        // Discount
        const discountType = document.getElementById('discount-type');
        const discountValue = document.getElementById('discount-value');
        if (discountType) discountType.addEventListener('change', (e) => this.handleDiscountChange(e));
        if (discountValue) discountValue.addEventListener('input', (e) => this.handleDiscountChange(e));

        // Customer select (native select kept for compatibility) + searchable picker
        const customerSelect = document.getElementById('customer-select');
        if (customerSelect) {
            customerSelect.addEventListener('change', (e) => this.selectCustomer(e.target.value));
        }
        const customerTrigger = document.getElementById('customer-trigger');
        if (customerTrigger) {
            customerTrigger.addEventListener('click', () => this.toggleCustomerDropdown());
        }
        const customerSearch = document.getElementById('customer-search');
        if (customerSearch) {
            customerSearch.addEventListener('input', (e) => {
                this.customerSearchQuery = e.target.value || '';
                this.renderCustomerMenu();
            });
            customerSearch.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    const first = document.querySelector('#customer-options .customer-option');
                    if (first) first.click();
                } else if (e.key === 'Escape') {
                    e.preventDefault();
                    e.stopPropagation();
                    this.closeCustomerDropdown();
                    customerTrigger?.focus();
                }
            });
        }

        if (!this._scrollHandler) {
            this._scrollHandler = () => {
                const menu = document.getElementById('customer-menu');
                if (menu && !menu.hidden) this.positionCustomerMenu();
            };
            document.addEventListener('scroll', this._scrollHandler, true);
            window.addEventListener('resize', this._scrollHandler);
        }

        // Cash received -> change preview + quick exact amount
        const cashReceived = document.getElementById('cash-received');
        if (cashReceived) {
            cashReceived.addEventListener('input', (e) => {
                this.updateChange(parseFloat(e.target.value) || 0);
            });
        }
        const cashExactBtn = document.getElementById('cash-exact-btn');
        if (cashExactBtn) {
            cashExactBtn.addEventListener('click', () => this.fillExactCash());
        }

        // Action buttons
        const holdBtn = document.getElementById('hold-transaction');
        const recallBtn = document.getElementById('recall-transaction');
        const splitBtn = document.getElementById('split-bill');
        const payBtn = document.getElementById('process-payment');
        const clearBtn = document.getElementById('clear-cart');
        const printBtn = document.getElementById('print-receipt');

        if (holdBtn) holdBtn.addEventListener('click', () => this.holdTransaction());
        if (recallBtn) recallBtn.addEventListener('click', () => this.recallTransaction());
        if (splitBtn) splitBtn.addEventListener('click', () => this.openSplitBill());
        if (payBtn) payBtn.addEventListener('click', () => this.processPayment());
        if (clearBtn) clearBtn.addEventListener('click', () => this.clearCart());
        if (printBtn) printBtn.addEventListener('click', () => this.printReceipt());

        // Keyboard shortcuts
        if (!this._docKeyHandler) {
            this._docKeyHandler = (e) => this.handleKeyboard(e);
            document.addEventListener('keydown', this._docKeyHandler);
        }
    }

    handleSearch(query) {
        this.searchQuery = query.toLowerCase();
        this.filterProducts();
    }

    handleBarcodeScan(barcode) {
        const product = this.products.find(p => p.barcode === barcode);
        if (product) {
            this.addToCart(product);
            const barcodeEl = document.getElementById('barcode-input');
            if (barcodeEl) barcodeEl.value = '';
            this.notification.success(`Ditambahkan: ${product.name}`, undefined, {
                tag: `pos-add-${product.id}`,
                duration: 1500,
                category: 'transaction_success',
                skipCenter: true
            });
        } else {
            this.notification.error('Produk tidak ditemukan');
        }
    }

    filterProducts() {
        this.filteredProducts = this.products.filter(p => {
            const matchesSearch = p.name.toLowerCase().includes(this.searchQuery) ||
                                 p.barcode?.includes(this.searchQuery);
            const matchesCategory = this.currentCategory === 'all' || p.category === this.currentCategory;
            return matchesSearch && matchesCategory;
        });
        this.renderProducts();
    }

    setCategory(categoryId) {
        this.currentCategory = categoryId;
        document.querySelectorAll('.category-btn').forEach(btn => {
            const active = btn.dataset.category === categoryId;
            btn.classList.toggle('active', active);
            btn.setAttribute('aria-pressed', String(active));
        });
        this.filterProducts();
    }

    renderCategories() {
        const container = document.getElementById('category-tabs');
        if (!container) return;

        container.innerHTML = this.categories.map(cat => {
            const active = cat.id === this.currentCategory;
            const count = cat.id === 'all'
                ? this.products.length
                : this.products.filter(p => p.category === cat.id).length;
            return `
                <button type="button" class="pos-category-btn category-btn ${active ? 'active' : ''}"
                        data-category="${this.escapeHtml(cat.id)}" aria-pressed="${active}">
                    <span>${this.escapeHtml(cat.name)}</span>
                    <span class="category-count">${count}</span>
                </button>
            `;
        }).join('');

        container.querySelectorAll('.category-btn').forEach(btn => {
            btn.addEventListener('click', () => this.setCategory(btn.dataset.category));
        });
    }

    getProductIcon(category) {
        if (category === 'minuman') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M5 8h14l-1.4 12H6.4L5 8Z"/><path d="M8 8V6a4 4 0 0 1 8 0v2"/></svg>';
        }
        if (category === 'snack') {
            return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12l2 18H4L6 3Z"/><path d="M9 8h6"/></svg>';
        }
        return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M7 3v8a3 3 0 0 0 6 0V3"/><path d="M10 11v10"/><path d="M17 3v18"/></svg>';
    }

    renderProducts() {
        const container = document.getElementById('product-grid');
        if (!container) return;

        if (this.filteredProducts.length === 0) {
            container.innerHTML = `
                <div class="no-products">
                    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M21 21l-4.35-4.35" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
                    <div class="no-products-title">Tidak ada produk ditemukan</div>
                    <div class="no-products-text">Coba kata kunci lain atau pilih kategori berbeda.</div>
                </div>`;
            return;
        }

        container.innerHTML = this.filteredProducts.map(product => {
            const stock = Number(product.stock) || 0;
            const stockClass = stock <= 0 ? 'empty' : stock <= 10 ? 'low' : '';
            const category = this.escapeHtml(product.category || '');
            const name = this.escapeHtml(product.name);
            return `
                <button type="button" class="product-card" data-id="${this.escapeHtml(product.id)}" data-barcode="${this.escapeHtml(product.barcode || '')}" aria-label="Tambah ${name} ke keranjang">
                    <span class="product-card-head">
                        <span class="product-thumb ${category}" aria-hidden="true">${this.getProductIcon(product.category)}</span>
                        <span class="product-stock ${stockClass}">Stok ${stock}</span>
                    </span>
                    <span class="product-name">${name}</span>
                    <span class="product-card-foot">
                        <span class="product-price">${this.formatCurrency(product.price)}</span>
                        <span class="product-unit">${this.escapeHtml(product.unit || '')}</span>
                    </span>
                </button>
            `;
        }).join('');

        container.querySelectorAll('.product-card').forEach(card => {
            card.addEventListener('click', () => this.addToCartById(card.dataset.id));
        });
    }

    addToCartById(id) {
        const product = this.products.find(p => p.id === id);
        if (product) this.addToCart(product);
    }

    addToCart(product) {
        const existing = this.cart.find(item => item.id === product.id);
        if (existing) {
            if (existing.qty >= product.stock) {
                this.notification.warning('Stok tidak mencukupi');
                return;
            }
            existing.qty++;
        } else {
            this.cart.push({
                id: product.id,
                name: product.name,
                price: product.price,
                qty: 1,
                stock: product.stock,
                unit: product.unit,
                barcode: product.barcode
            });
        }
        this.saveCart();
        this.renderCart();
        this.updateTotals();
        this.notification.success(`Ditambahkan: ${product.name}`, undefined, {
            tag: `pos-add-${product.id}`,
            duration: 1500,
            category: 'transaction_success',
            skipCenter: true
        });
    }

    removeFromCart(id) {
        this.cart = this.cart.filter(item => item.id !== id);
        this.saveCart();
        this.renderCart();
        this.updateTotals();
    }

    updateCartQty(id, delta) {
        const item = this.cart.find(i => i.id === id);
        if (!item) return;
        
        const newQty = item.qty + delta;
        if (newQty <= 0) {
            this.removeFromCart(id);
        } else if (newQty > item.stock) {
            this.notification.warning('Stok tidak mencukupi');
        } else {
            item.qty = newQty;
            this.saveCart();
            this.renderCart();
            this.updateTotals();
        }
    }

    editItemPrice(id) {
        const item = this.cart.find(i => i.id === id);
        if (!item) return;

        this.modal.prompt('Ubah Harga', `Harga untuk ${item.name}`, item.price.toString(), (value) => {
            const price = parseFloat(value);
            if (!isNaN(price) && price >= 0) {
                item.price = price;
                this.saveCart();
                this.renderCart();
                this.updateTotals();
            }
        });
    }

    renderCart() {
        const container = document.getElementById('cart-items');
        const countEl = document.getElementById('cart-count');
        const totalQty = this.cart.reduce((sum, item) => sum + item.qty, 0);
        if (countEl) countEl.textContent = String(totalQty);

        if (!container) {
            this.updateCheckoutState();
            return;
        }

        if (this.cart.length === 0) {
            container.innerHTML = `
                <div class="cart-empty">
                    <span class="cart-empty-icon" aria-hidden="true">
                        <svg viewBox="0 0 24 24"><circle cx="9" cy="21" r="1.5" fill="currentColor"/><circle cx="19" cy="21" r="1.5" fill="currentColor"/><path d="M2 3h3l2.2 12.2a2 2 0 0 0 2 1.8h8.8a2 2 0 0 0 2-1.6L21.5 8H6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
                    </span>
                    <div class="cart-empty-title">Keranjang masih kosong</div>
                    <div class="cart-empty-message">Pilih produk di katalog untuk mulai transaksi</div>
                </div>`;
            this.updateCheckoutState();
            return;
        }

        container.innerHTML = this.cart.map(item => {
            const name = this.escapeHtml(item.name);
            const id = this.escapeHtml(item.id);
            const unit = item.unit ? ` / ${this.escapeHtml(item.unit)}` : '';
            return `
                <div class="cart-item" data-id="${id}">
                    <div class="cart-item-head">
                        <div class="cart-item-title">
                            <div class="cart-item-name">${name}</div>
                            <div class="cart-item-unit">${this.formatCurrency(item.price)}${unit}</div>
                        </div>
                        <button type="button" class="btn-icon cart-item-remove" data-id="${id}" title="Hapus item" aria-label="Hapus ${name}">
                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0-1 14a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 6m4 5v6m4-6v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
                        </button>
                    </div>
                    <div class="cart-item-foot">
                        <div class="qty-stepper">
                            <button type="button" class="btn-icon qty-btn cart-item-qty-minus" data-id="${id}" aria-label="Kurangi jumlah ${name}">−</button>
                            <span class="cart-item-qty" aria-label="Jumlah">${item.qty}</span>
                            <button type="button" class="btn-icon qty-btn cart-item-qty-plus" data-id="${id}" aria-label="Tambah jumlah ${name}">+</button>
                        </div>
                        <button type="button" class="cart-item-price" data-id="${id}" title="Klik untuk ubah harga">${this.formatCurrency(item.price * item.qty)}</button>
                    </div>
                </div>
            `;
        }).join('');

        this.updateCheckoutState();
    }

    updateCheckoutState() {
        const payBtn = document.getElementById('process-payment');
        const hasItems = this.cart.length > 0;
        if (payBtn) {
            const busy = !!this.processing;
            payBtn.disabled = busy || !hasItems;
            payBtn.classList.toggle('is-loading', busy);
            payBtn.setAttribute('aria-busy', String(busy));
            const label = payBtn.querySelector('.pay-label');
            if (label) label.textContent = busy ? 'Memproses...' : 'Bayar Sekarang';
        }
        const hint = document.getElementById('checkout-hint');
        if (hint) {
            hint.textContent = hasItems ? '' : 'Tambahkan produk ke keranjang untuk memulai pembayaran';
        }
    }

    updateTotals() {
        const subtotal = this.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
        let discountAmount = 0;
        
        if (this.discount.type === 'percent') {
            discountAmount = subtotal * (this.discount.value / 100);
        } else if (this.discount.type === 'amount') {
            discountAmount = this.discount.value;
        }
        
        const taxRate = this.getTaxRate();
        const taxableAmount = subtotal - discountAmount;
        const tax = taxableAmount * (taxRate / 100);
        const total = taxableAmount + tax;

        this.updateEl('subtotal', this.formatCurrency(subtotal));
        this.updateEl('discount-amount', `-${this.formatCurrency(discountAmount)}`);
        this.updateEl('tax-amount', this.formatCurrency(tax));
        this.updateEl('grand-total', this.formatCurrency(total));
        
        // Update payment amount
        this.updateEl('payment-amount', this.formatCurrency(total));
        this.updateChange(0, total);
    }

    updateChange(paid, totalValue = null) {
        let total = totalValue;
        if (total === null) {
            const totalText = document.getElementById('grand-total')?.textContent || '0';
            const normalized = totalText.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
            total = parseFloat(normalized) || 0;
        }
        const change = (Number(paid) || 0) - (Number(total) || 0);
        this.updateEl('change-amount', this.formatCurrency(Math.max(0, change)));
    }

    handleDiscountChange(e) {
        const type = document.getElementById('discount-type')?.value || 'none';
        const value = parseFloat(document.getElementById('discount-value')?.value) || 0;
        
        this.discount = { type, value };
        this.state.set('pos.discount', this.discount);
        this.updateDiscountAffix();
        this.updateTotals();
    }

    updateDiscountAffix() {
        const type = document.getElementById('discount-type')?.value || 'none';
        const affix = document.getElementById('discount-affix');
        const input = document.getElementById('discount-value');
        if (affix) affix.textContent = type === 'percent' ? '%' : type === 'amount' ? 'Rp' : '';
        if (input) input.placeholder = type === 'percent' ? 'Diskon %' : type === 'amount' ? 'Nominal' : 'Pilih jenis';
    }

    fillExactCash() {
        const input = document.getElementById('cash-received');
        if (!input) return;
        const totalText = document.getElementById('grand-total')?.textContent || '0';
        const normalized = totalText.replace(/[^\d,.-]/g, '').replace(/\./g, '').replace(',', '.');
        const total = parseFloat(normalized) || 0;
        input.value = String(Math.round(total));
        this.updateChange(total, total);
    }

    async selectCustomer(customerId) {
        if (!customerId) {
            this.customer = null;
            this.state.set('pos.customer', null);
            this.updateCustomerTrigger();
            return;
        }
        
        try {
            this.customer = await this.api.getCustomer(customerId);
            this.state.set('pos.customer', this.customer);
            this.updateCustomerTrigger();
            this.notification.success(`Pelanggan: ${this.customer.name}`);
        } catch (error) {
            this.updateCustomerTrigger();
            this.notification.error('Gagal memuat pelanggan');
        }
    }

    updatePaymentUI() {
        const cashFields = document.getElementById('cash-fields');
        const cardFields = document.getElementById('card-fields');
        const qrisFields = document.getElementById('qris-fields');
        const transferFields = document.getElementById('transfer-fields');
        
        [cashFields, cardFields, qrisFields, transferFields].forEach(el => {
            if (el) el.style.display = 'none';
        });
        
        const activeFields = document.getElementById(`${this.paymentMethod}-fields`);
        if (activeFields) activeFields.style.display = 'block';
    }

    async processPayment() {
        if (this.processing) return;
        if (this.cart.length === 0) {
            this.notification.error('Keranjang kosong');
            return;
        }

        const subtotal = this.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
        let discountAmount = 0;
        if (this.discount.type === 'percent') discountAmount = subtotal * (this.discount.value / 100);
        else if (this.discount.type === 'amount') discountAmount = this.discount.value;
        
        const taxRate = this.getTaxRate();
        const taxableAmount = subtotal - discountAmount;
        const tax = taxableAmount * (taxRate / 100);
        const total = taxableAmount + tax;

        // Validate payment
        let paid = 0;
        if (this.paymentMethod === 'cash') {
            paid = parseFloat(document.getElementById('cash-received')?.value) || 0;
            if (paid < total) {
                this.notification.error('Uang tidak cukup');
                return;
            }
        } else if (this.paymentMethod === 'card') {
            const cardNumber = document.getElementById('card-number')?.value;
            if (!cardNumber) {
                this.notification.error('Nomor kartu diperlukan');
                return;
            }
            paid = total;
        } else if (this.paymentMethod === 'qris') {
            paid = total;
        } else if (this.paymentMethod === 'transfer') {
            const ref = document.getElementById('transfer-ref')?.value;
            if (!ref) {
                this.notification.error('Nomor referensi diperlukan');
                return;
            }
            paid = total;
        }

        // Create transaction with a durable UUID used as the idempotency key.
        const transactionId = crypto.randomUUID ? crypto.randomUUID() : ('TRX' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 4).toUpperCase());
        const transaction = {
            id: transactionId,
            clientTxId: transactionId, // idempotency key for sync dedup
            date: new Date().toISOString(),
            items: [...this.cart],
            subtotal,
            discount: this.discount,
            discountAmount,
            taxRate,
            tax,
            total,
            paymentMethod: this.paymentMethod,
            paid,
            change: paid - total,
            customer: this.customer,
            user: this.state.get('user') || { id: '1', name: 'Admin' },
            status: 'completed',
            syncStatus: 'pending', // 'pending' | 'synced' | 'failed'
            syncedAt: null,
            lastError: null,
            serverId: null
        };

        this.processing = true;
        this.updateCheckoutState();

        // Persist the sale locally first (IndexedDB + state) so it survives
        // browser close/restart. Then attempt to send to the server.
        const finalizeSale = async (offline) => {
            const existing = this.state.get('transactions');
            const history = Array.isArray(existing) ? [...existing] : [];
            if (!history.some(t => t && t.id === transaction.id)) history.push(transaction);
            this.state.set('transactions', history.slice(-200));
            this.state.set('pos.lastTransaction', transaction);

            // Durable local record with sync status.
            try {
                await OfflineDB.cacheTransaction({ ...transaction, syncStatus: offline ? 'pending' : 'synced' });
            } catch (dbError) {
                console.warn('[POS] IndexedDB cacheTransaction failed:', dbError);
            }

            if (offline) {
                this.notification.success(
                    'Transaksi tersimpan (offline)',
                    `Transaksi #${transaction.id.slice(-6).toUpperCase()} akan disinkronkan saat online`,
                    { tag: `sale-${transaction.id}`, category: 'transaction_success' }
                );
            } else {
                this.notification.saleCompleted(transaction);
            }

            try {
                const receipt = this.receipt;
                if (receipt) receipt.handleAfterSale(transaction);
            } catch (receiptError) {
                console.warn('Receipt handling failed:', receiptError);
                this.notification.warning('Struk belum tercetak', 'Transaksi tersimpan dan dapat dicetak ulang dari Riwayat Transaksi.');
            }
            this.clearCart();
            // The sale is now persisted and the cart cleared: allow the next
            // checkout immediately, without waiting for background sync marking.
            this.processing = false;
            this.updateCheckoutState();
        };

        try {
            await this.api.createTransaction(transaction, { idempotencyKey: transaction.clientTxId });
            // Cache locally first (upsert + clear cart), then mark synced.
            await finalizeSale(false);
            try { await OfflineDB.updateTransactionSync(transaction.id, 'synced', transaction.id); } catch (_) {}
        } catch (error) {
            // Offline-first: API.request queues mutations made while offline and
            // rejects with a queued marker. Treat that as a completed local sale
            // instead of a failure so the cashier can keep serving customers.
            const queuedOffline = error && (
                error.data?.queued === true ||
                error.status === 0 ||
                (!navigator.onLine && /offline/i.test(error.message || ''))
            );
            if (queuedOffline) {
                // Only enqueue here if API.request did not already persist an
                // outbox item (queueId present), avoiding duplicate sync entries.
                if (!error?.data?.queueId) {
                    try {
                        const syncManager = window.SyncManager || this.app?.modules?.syncManager;
                        if (syncManager) {
                            await syncManager.enqueue('create', '/transactions', transaction, transaction.clientTxId);
                        }
                    } catch (enqueueError) {
                        console.warn('[POS] Failed to enqueue sync:', enqueueError);
                    }
                }
                // Cache locally first (upsert + clear cart), then mark pending.
                await finalizeSale(true);
                try { await OfflineDB.updateTransactionSync(transaction.id, 'pending', null, 'Menunggu koneksi'); } catch (_) {}
            } else {
                console.error('Payment error:', error);
                try {
                    await OfflineDB.cacheTransaction({ ...transaction, syncStatus: 'failed' });
                    await OfflineDB.updateTransactionSync(transaction.id, 'failed', null, error.message || 'Gagal memproses pembayaran');
                } catch (_) { /* local persistence unavailable */ }
                this.notification.error('Gagal memproses pembayaran');
            }
        } finally {
            this.processing = false;
            this.updateCheckoutState();
        }
    }

    printReceipt(transaction = null) {
        const receipt = this.receipt;
        if (receipt) {
            return receipt.manualPrint(transaction || this.getLastTransaction());
        }
        return null;
    }

    getLastTransaction() {
        const last = this.state.get('pos.lastTransaction');
        if (last) return last;
        const transactions = this.state.get('transactions') || [];
        return Array.isArray(transactions) && transactions.length ? transactions[transactions.length - 1] : null;
    }

    holdTransaction() {
        if (this.cart.length === 0) {
            this.notification.error('Keranjang kosong');
            return;
        }
        
        const held = {
            id: this.generateId(),
            date: new Date().toISOString(),
            cart: [...this.cart],
            customer: this.customer,
            discount: { ...this.discount }
        };
        
        this.holdTransactions.push(held);
        this.state.set('pos.holdTransactions', this.holdTransactions);
        this.clearCart();
        this.notification.success('Transaksi ditahan');
    }

    recallTransaction() {
        if (this.holdTransactions.length === 0) {
            this.notification.info('Tidak ada transaksi ditahan');
            return;
        }
        
        const options = this.holdTransactions.map((t, i) => ({
            value: i,
            label: `${t.id} - ${new Date(t.date).toLocaleString('id-ID')} - ${t.cart.length} item`
        }));
        
        this.modal.select('Pilih Transaksi', options, (index) => {
            const t = this.holdTransactions[index];
            this.cart = t.cart;
            this.customer = t.customer;
            this.discount = t.discount;
            this.holdTransactions.splice(index, 1);
            this.state.set('pos.holdTransactions', this.holdTransactions);
            this.saveCart();
            this.renderCart();
            this.updateTotals();
            this.renderDiscountUI();
            this.notification.success('Transaksi dipulihkan');
        });
    }

    openSplitBill() {
        this.modal.prompt('Split Bill', 'Jumlah pembagian', '2', (value) => {
            const parts = parseInt(value);
            if (parts > 1 && parts <= 10) {
                this.splitBill = { enabled: true, parts };
                this.notification.info(`Bill dibagi ${parts} bagian`);
                this.updateSplitBillUI();
            }
        });
    }

    updateSplitBillUI() {
        // UI update for split bill
    }

    clearCart() {
        this.cart = [];
        this.customer = null;
        this.discount = { type: 'none', value: 0 };
        this.paymentMethod = 'cash';
        this.splitBill = { enabled: false, parts: 1 };
        
        this.saveCart();
        this.state.set('pos.customer', null);
        this.state.set('pos.discount', this.discount);
        const customerSelect = document.getElementById('customer-select');
        if (customerSelect) customerSelect.value = '';
        this.closeCustomerDropdown();
        this.updateCustomerTrigger();
        const discountType = document.getElementById('discount-type');
        const discountValue = document.getElementById('discount-value');
        if (discountType) discountType.value = 'none';
        if (discountValue) discountValue.value = '';
        const cashRadio = document.querySelector('input[name="payment-method"][value="cash"]');
        if (cashRadio) cashRadio.checked = true;
        this.updatePaymentUI();
        this.renderCart();
        this.updateTotals();
        this.renderDiscountUI();
    }

    saveCart() {
        this.state.set('pos.cart', this.cart);
    }

    renderDiscountUI() {
        const discountType = document.getElementById('discount-type');
        const discountValue = document.getElementById('discount-value');
        if (discountType) discountType.value = this.discount.type;
        if (discountValue) discountValue.value = this.discount.value || '';
        this.updateDiscountAffix();
    }

    handleKeyboard(e) {
        if (e.target.tagName === 'INPUT') return;
        
        switch(e.key) {
            case 'F1': e.preventDefault(); document.getElementById('global-search')?.focus(); break;
            case 'F2': e.preventDefault(); this.holdTransaction(); break;
            case 'F3': e.preventDefault(); this.recallTransaction(); break;
            case 'F4': e.preventDefault(); this.openSplitBill(); break;
            case 'F5': e.preventDefault(); this.processPayment(); break;
            case 'F6': e.preventDefault(); this.clearCart(); break;
            case 'F7': e.preventDefault(); this.printReceipt(); break;
            case 'Escape': this.modal.closeAll(); break;
        }
    }

    updateEl(id, value) {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    }

    formatCurrency(amount) {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount);
    }

    generateId() {
        return 'TRX' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 4).toUpperCase();
    }

    // Compatibility aliases used by keyboard shortcut registry
    checkout() { return this.processPayment(); }
    quickCashPayment() { return this.processPayment(); }
    removeSelectedItem() { /* selection not tracked in grid POS */ }
    removeLastItem() {
        if (this.cart.length) this.removeFromCart(this.cart[this.cart.length - 1].id);
    }
    holdCart() { return this.holdTransaction(); }
    showHeldCarts() { return this.recallTransaction(); }
    printLastReceipt() { return this.printReceipt(); }
    showRefundModal() { this.notification.info('Refund', 'Gunakan riwayat transaksi untuk refund'); }
    showSplitBill() { return this.openSplitBill(); }
    showAddCustomer() { this.app?.goTo?.('customers'); }
    showCustomerSelector() { document.getElementById('customer-select')?.focus(); }
    showDiscountModal() { document.getElementById('discount-value')?.focus(); }
    showNotesModal() { this.notification.info('Catatan Pesanan', 'Fitur catatan pesanan belum tersedia'); }
    selectPreviousItem() { /* no-op */ }
    selectNextItem() { /* no-op */ }
    adjustQuantity(delta) {
        const last = this.cart[this.cart.length - 1];
        if (last) this.updateCartQty(last.id, delta);
    }
    showQuantityInput() {
        const last = this.cart[this.cart.length - 1];
        if (!last) return;
        this.modal.prompt('Ubah Jumlah', `Jumlah untuk ${last.name}`, String(last.qty), (value) => {
            const qty = parseInt(value, 10);
            if (!Number.isFinite(qty) || qty <= 0) return;
            if (qty > last.stock) {
                this.notification.warning('Stok tidak mencukupi');
                return;
            }
            last.qty = qty;
            this.saveCart();
            this.renderCart();
            this.updateTotals();
        });
    }
    focusProductSearch() { document.getElementById('pos-search-input')?.focus(); }

    async render(params, state) {
        const business = (typeof state?.get === 'function' ? state.get('business') : state?.business) || {};
        const type = business.type || 'general';
        const typeConfig = {
            restaurant: 'Restoran',
            pharmacy: 'Apotek', 
            retail: 'Toko Retail',
            cafe: 'Kafe',
            bakery: 'Bakery',
            minimart: 'Minimart',
            general: 'Umum'
        }[type] || 'Umum';

        return `
            <div class="pos-page">
                <section class="pos-catalog" aria-label="Katalog produk">
                    <div class="pos-header">
                        <div class="pos-heading">
                            <h1 class="pos-title">Kasir (POS)</h1>
                            <span class="pos-type-badge">${this.escapeHtml(typeConfig)}</span>
                        </div>
                        <div class="pos-search-tools">
                            <div class="pos-search">
                                <svg class="pos-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M21 21l-4.35-4.35" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
                                <input type="text" id="pos-search-input" class="form-input pos-search-input" placeholder="Cari produk (F1)..." autocomplete="off" aria-label="Cari produk">
                            </div>
                            <div class="pos-barcode">
                                <svg class="pos-barcode-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5v14M7 5v14M11 5v14M14 5v14M17 5v14M21 5v14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
                                <input type="text" id="barcode-input" class="form-input pos-barcode-input" placeholder="Scan barcode..." autocomplete="off" aria-label="Scan barcode">
                            </div>
                        </div>
                    </div>

                    <div class="pos-categories" id="category-tabs" role="group" aria-label="Kategori produk"></div>

                    <div class="pos-products">
                        <div class="product-grid" id="product-grid"></div>
                    </div>
                </section>

                <aside class="pos-checkout" aria-label="Transaksi">
                    <div class="txn-panel">
                        <div class="txn-header">
                            <div class="txn-header-title">
                                <h2 class="txn-title">Transaksi</h2>
                                <span class="txn-count"><span class="badge" id="cart-count">0</span> item</span>
                            </div>
                            <button type="button" class="btn btn-ghost txn-clear-btn" id="clear-cart" title="Kosongkan keranjang (F6)" aria-label="Kosongkan keranjang">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2m3 0-1 14a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1L6 6m4 5v6m4-6v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
                                <span>Kosongkan</span>
                            </button>
                        </div>

                        <div class="txn-body">
                            <section class="txn-cart" aria-label="Item keranjang">
                                <div class="cart-items" id="cart-items"></div>
                            </section>

                            <section class="txn-section txn-customer">
                                <span class="txn-label" id="customer-label">Pelanggan</span>
                                <div class="customer-picker" id="customer-picker">
                                    <button type="button" class="customer-trigger" id="customer-trigger" aria-haspopup="listbox" aria-expanded="false" aria-controls="customer-menu" aria-labelledby="customer-label customer-trigger-label">
                                        <span class="customer-trigger-icon" aria-hidden="true">
                                            <svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><circle cx="12" cy="7" r="4" fill="none" stroke="currentColor" stroke-width="2"/></svg>
                                        </span>
                                        <span class="customer-trigger-label" id="customer-trigger-label">Pelanggan Umum</span>
                                        <svg class="customer-trigger-chevron" viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>
                                    </button>
                                    <div class="customer-menu" id="customer-menu" hidden>
                                        <div class="customer-search-wrap">
                                            <svg class="customer-search-icon" viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M21 21l-4.35-4.35" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
                                            <input type="search" id="customer-search" class="customer-search" placeholder="Cari nama atau no. telepon..." autocomplete="off" aria-label="Cari pelanggan">
                                        </div>
                                        <div class="customer-options" id="customer-options" role="listbox" aria-label="Daftar pelanggan"></div>
                                    </div>
                                </div>
                                <select id="customer-select" class="sr-only" tabindex="-1" aria-hidden="true">
                                    <option value="">-- Pilih Pelanggan --</option>
                                </select>
                            </section>

                            <section class="txn-section txn-discount">
                                <label class="txn-label" for="discount-type">Diskon</label>
                                <div class="discount-inputs">
                                    <select id="discount-type" class="form-select discount-select" aria-label="Jenis diskon">
                                        <option value="none">Tanpa Diskon</option>
                                        <option value="percent">Persen (%)</option>
                                        <option value="amount">Nominal (Rp)</option>
                                    </select>
                                    <div class="discount-value-wrap">
                                        <input type="number" id="discount-value" class="form-input discount-input" placeholder="Nilai diskon" step="0.01" min="0" aria-label="Nilai diskon">
                                        <span class="discount-affix" id="discount-affix" aria-hidden="true"></span>
                                    </div>
                                </div>
                            </section>

                            <section class="txn-section txn-payment">
                                <span class="txn-label" id="payment-method-label">Metode Pembayaran</span>
                                <div class="payment-methods" role="radiogroup" aria-labelledby="payment-method-label">
                                    <label class="payment-option">
                                        <input type="radio" name="payment-method" value="cash" checked>
                                        <span class="payment-option-content">
                                            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
                                            <span>Tunai</span>
                                        </span>
                                    </label>
                                    <label class="payment-option">
                                        <input type="radio" name="payment-method" value="card">
                                        <span class="payment-option-content">
                                            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><line x1="2" y1="10" x2="22" y2="10" stroke="currentColor" stroke-width="1.8"/></svg>
                                            <span>Kartu</span>
                                        </span>
                                    </label>
                                    <label class="payment-option">
                                        <input type="radio" name="payment-method" value="qris">
                                        <span class="payment-option-content">
                                            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="14" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M14 14h3v3h-3zM20 14v.01M14 20v.01M20 20v-3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>
                                            <span>QRIS</span>
                                        </span>
                                    </label>
                                    <label class="payment-option">
                                        <input type="radio" name="payment-method" value="transfer">
                                        <span class="payment-option-content">
                                            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 10 12 4l9 6M5 10v9m4-9v9m6-9v9m4-9v9M3 20h18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
                                            <span>Transfer</span>
                                        </span>
                                    </label>
                                </div>

                                <div id="cash-fields" class="payment-fields">
                                    <div class="cash-field-row">
                                        <div class="cash-input-wrap">
                                            <span class="cash-prefix" aria-hidden="true">Rp</span>
                                            <input type="number" id="cash-received" class="form-input cash-received-input" placeholder="Uang diterima" step="1000" min="0" aria-label="Uang diterima">
                                        </div>
                                        <button type="button" class="cash-quick-btn" id="cash-exact-btn" title="Isi sesuai total">Uang Pas</button>
                                    </div>
                                    <div class="change-row"><span>Kembalian</span><span id="change-amount">Rp0</span></div>
                                </div>
                                <div id="card-fields" class="payment-fields" style="display:none;">
                                    <input type="text" id="card-number" class="form-input payment-field-input" placeholder="Nomor kartu" autocomplete="off" aria-label="Nomor kartu">
                                </div>
                                <div id="qris-fields" class="payment-fields" style="display:none;">
                                    <div class="qris-placeholder">
                                        <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="3" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="14" width="7" height="7" rx="1" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M14 14h3v3h-3z" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>
                                        <span>Tampilkan QRIS ke pelanggan untuk pembayaran</span>
                                    </div>
                                </div>
                                <div id="transfer-fields" class="payment-fields" style="display:none;">
                                    <input type="text" id="transfer-ref" class="form-input payment-field-input" placeholder="No. referensi transfer" autocomplete="off" aria-label="Nomor referensi transfer">
                                </div>
                            </section>
                        </div>

                        <div class="txn-footer">
                            <div class="totals-section">
                                <div class="total-row"><span>Subtotal</span><span id="subtotal">Rp0</span></div>
                                <div class="total-row"><span>Diskon</span><span id="discount-amount" class="text-danger">Rp0</span></div>
                                <div class="total-row"><span>Pajak</span><span id="tax-amount">Rp0</span></div>
                            </div>
                            <div class="grand-total-row">
                                <span class="grand-total-label">Total</span>
                                <span id="grand-total">Rp0</span>
                            </div>
                            <p class="checkout-hint" id="checkout-hint" role="status"></p>
                            <button type="button" class="btn btn-primary btn-pay" id="process-payment" aria-label="Bayar sekarang">
                                <span class="pay-spinner" aria-hidden="true"></span>
                                <svg class="pay-icon" viewBox="0 0 24 24" aria-hidden="true"><rect x="2" y="5" width="20" height="14" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><line x1="2" y1="10" x2="22" y2="10" stroke="currentColor" stroke-width="2"/></svg>
                                <span class="pay-label">Bayar Sekarang</span>
                                <kbd class="pay-shortcut">F5</kbd>
                            </button>
                            <div class="txn-actions">
                                <button type="button" class="btn btn-secondary" id="hold-transaction" title="Tahan transaksi (F2)">Tahan</button>
                                <button type="button" class="btn btn-secondary" id="recall-transaction" title="Ambil transaksi ditahan (F3)">Ambil</button>
                                <button type="button" class="btn btn-secondary" id="split-bill" title="Split bill (F4)">Split</button>
                                <button type="button" class="btn btn-secondary" id="print-receipt" title="Cetak struk (F7)">Cetak</button>
                            </div>
                        </div>
                    </div>
                </aside>
            </div>
        `;
    }
}