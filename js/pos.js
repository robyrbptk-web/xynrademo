// XYNRA SYSTEM - POS Module
export class POS {
    constructor(state, api, ui, notification, modal) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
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
        this._docClickHandler = null;
        this._docKeyHandler = null;
    }

    async init(app) {
        this.app = app;
        this.bindEvents();
        await this.loadData();
        this.loaded = true;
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
        if (!select) return;
        const current = this.customer?.id || '';
        select.innerHTML = '<option value="">-- Pilih Pelanggan --</option>' +
            this.customers.map(c => `<option value="${this.escapeHtml(c.id)}" ${String(c.id) === String(current) ? 'selected' : ''}>${this.escapeHtml(c.name)}</option>`).join('');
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

        // Customer select
        const customerSelect = document.getElementById('customer-select');
        if (customerSelect) {
            customerSelect.addEventListener('change', (e) => this.selectCustomer(e.target.value));
        }

        // Cash received -> change preview
        const cashReceived = document.getElementById('cash-received');
        if (cashReceived) {
            cashReceived.addEventListener('input', (e) => {
                this.updateChange(parseFloat(e.target.value) || 0);
            });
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
            this.notification.success(`Ditambahkan: ${product.name}`);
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
            btn.classList.toggle('active', btn.dataset.category === categoryId);
        });
        this.filterProducts();
    }

    renderCategories() {
        const container = document.getElementById('category-tabs');
        if (!container) return;

        container.innerHTML = this.categories.map(cat => `
            <button class="category-btn ${cat.id === this.currentCategory ? 'active' : ''}" 
                    data-category="${cat.id}">
                ${cat.name}
            </button>
        `).join('');

        container.querySelectorAll('.category-btn').forEach(btn => {
            btn.addEventListener('click', () => this.setCategory(btn.dataset.category));
        });
    }

    renderProducts() {
        const container = document.getElementById('product-grid');
        if (!container) return;

        if (this.filteredProducts.length === 0) {
            container.innerHTML = '<div class="no-products">Tidak ada produk ditemukan</div>';
            return;
        }

        container.innerHTML = this.filteredProducts.map(product => `
            <div class="product-card" data-id="${this.escapeHtml(product.id)}" data-barcode="${this.escapeHtml(product.barcode || '')}">
                <div class="product-name">${this.escapeHtml(product.name)}</div>
                <div class="product-price">${this.formatCurrency(product.price)}</div>
                <div class="product-stock ${product.stock <= 10 ? 'low' : ''}">Stok: ${Number(product.stock) || 0} ${this.escapeHtml(product.unit || '')}</div>
            </div>
        `).join('');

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
        this.notification.success(`Ditambahkan: ${product.name}`);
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
        if (!container) return;

        if (this.cart.length === 0) {
            container.innerHTML = '<div class="cart-empty">Keranjang kosong</div>';
            if (countEl) countEl.textContent = '0';
            return;
        }

        if (countEl) countEl.textContent = this.cart.reduce((sum, item) => sum + item.qty, 0);

        container.innerHTML = this.cart.map(item => `
            <div class="cart-item">
                <div class="cart-item-info">
                    <div class="cart-item-name">${this.escapeHtml(item.name)}</div>
                    <div class="cart-item-unit">${this.formatCurrency(item.price)} x ${item.qty} ${this.escapeHtml(item.unit || '')}</div>
                </div>
                <div class="cart-item-actions">
                    <button class="btn-icon cart-item-qty-minus" data-id="${item.id}">−</button>
                    <span class="cart-item-qty">${item.qty}</span>
                    <button class="btn-icon cart-item-qty-plus" data-id="${item.id}">+</button>
                    <span class="cart-item-price" data-id="${item.id}">${this.formatCurrency(item.price * item.qty)}</span>
                    <button class="btn-icon cart-item-remove" data-id="${item.id}" title="Hapus">×</button>
                </div>
            </div>
        `).join('');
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
        this.updateTotals();
    }

    async selectCustomer(customerId) {
        if (!customerId) {
            this.customer = null;
            this.state.set('pos.customer', null);
            return;
        }
        
        try {
            this.customer = await this.api.getCustomer(customerId);
            this.state.set('pos.customer', this.customer);
            this.notification.success(`Pelanggan: ${this.customer.name}`);
        } catch (error) {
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

        // Create transaction
        const transaction = {
            id: this.generateId(),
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
            status: 'completed'
        };

        try {
            await this.api.createTransaction(transaction);
            this.state.set('pos.lastTransaction', transaction);
            this.notification.success('Transaksi berhasil!');
            this.printReceipt(transaction);
            this.clearCart();
        } catch (error) {
            console.error('Payment error:', error);
            this.notification.error('Gagal memproses pembayaran');
        }
    }

    printReceipt(transaction = null) {
        const t = transaction || this.getLastTransaction();
        if (!t) return;

        const receiptWindow = window.open('', '_blank');
        if (!receiptWindow || !receiptWindow.document) {
            this.notification.warning('Popup struk diblokir browser');
            return;
        }
        const business = this.state.get('business') || { name: 'XYNRA SYSTEM', address: '', phone: '' };
        
        receiptWindow.document.write(`
            <html>
            <head>
                <title>Struk - ${t.id}</title>
                <style>
                    body { font-family: monospace; width: 300px; margin: 0; padding: 20px; font-size: 12px; }
                    .center { text-align: center; }
                    .line { border-bottom: 1px dashed #000; margin: 5px 0; }
                    .row { display: flex; justify-content: space-between; }
                    .bold { font-weight: bold; }
                    .item { display: flex; justify-content: space-between; margin: 2px 0; }
                </style>
            </head>
            <body onload="window.print(); window.close();">
                <div class="center">
                    <h3>${business.name}</h3>
                    <div>${business.address || ''}</div>
                    <div>${business.phone || ''}</div>
                </div>
                <div class="line"></div>
                <div class="row"><span>No:</span><span>${t.id}</span></div>
                <div class="row"><span>Tanggal:</span><span>${new Date(t.date).toLocaleString('id-ID')}</span></div>
                <div class="row"><span>Kasir:</span><span>${t.user?.name || t.user?.username || 'Kasir'}</span></div>
                ${t.customer ? `<div class="row"><span>Pelanggan:</span><span>${t.customer.name}</span></div>` : ''}
                <div class="line"></div>
                ${(t.items || []).map(item => `
                    <div class="item"><span>${item.name} x${item.qty}</span><span>${this.formatCurrency(item.price * item.qty)}</span></div>
                `).join('')}
                <div class="line"></div>
                <div class="row"><span>Subtotal</span><span>${this.formatCurrency(t.subtotal)}</span></div>
                ${t.discountAmount > 0 ? `<div class="row"><span>Diskon (${t.discount?.type === 'percent' ? (t.discount?.value || 0) + '%' : this.formatCurrency(t.discount?.value || 0)})</span><span>-${this.formatCurrency(t.discountAmount)}</span></div>` : ''}
                <div class="row"><span>Pajak (${t.taxRate}%)</span><span>${this.formatCurrency(t.tax)}</span></div>
                <div class="row bold"><span>TOTAL</span><span>${this.formatCurrency(t.total)}</span></div>
                <div class="line"></div>
                <div class="row"><span>Bayar (${t.paymentMethod})</span><span>${this.formatCurrency(t.paid)}</span></div>
                <div class="row"><span>Kembalian</span><span>${this.formatCurrency(t.change)}</span></div>
                <div class="line"></div>
                <div class="center">Terima kasih atas kunjungan Anda!</div>
            </body>
            </html>
        `);
        receiptWindow.document.close();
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
                <div class="pos-header">
                    <div class="pos-title">Kasir (POS) - ${typeConfig}</div>
                    <div class="pos-search">
                        <input type="text" id="pos-search-input" class="form-input" placeholder="Cari produk (F1)..." autocomplete="off">
                        <input type="text" id="barcode-input" class="form-input" placeholder="Scan barcode..." style="width: 180px;" autocomplete="off">
                    </div>
                </div>
                
                <div class="pos-body">
                    <!-- Left: Products -->
                    <div class="pos-products">
                        <div class="category-tabs" id="category-tabs"></div>
                        <div class="product-grid" id="product-grid"></div>
                    </div>
                    
                    <!-- Right: Cart & Payment -->
                    <div class="pos-sidebar">
                        <div class="cart-section">
                            <div class="cart-header">
                                <h3>Keranjang <span class="badge" id="cart-count">0</span></h3>
                                <button class="btn btn-sm btn-secondary" id="clear-cart">Clear</button>
                            </div>
                            <div class="cart-items" id="cart-items"></div>
                        </div>
                        
                        <div class="customer-section">
                            <label>Pelanggan</label>
                            <select id="customer-select" class="form-select">
                                <option value="">-- Pilih Pelanggan --</option>
                            </select>
                        </div>
                        
                        <div class="discount-section">
                            <label>Diskon</label>
                            <div class="discount-inputs">
                                <select id="discount-type" class="form-select" style="width: 120px;">
                                    <option value="none">Tanpa</option>
                                    <option value="percent">Persen (%)</option>
                                    <option value="amount">Nominal</option>
                                </select>
                                <input type="number" id="discount-value" class="form-input" placeholder="Nilai" step="0.01" min="0">
                            </div>
                        </div>
                        
                        <div class="totals-section">
                            <div class="total-row"><span>Subtotal</span><span id="subtotal">Rp0</span></div>
                            <div class="total-row"><span>Diskon</span><span id="discount-amount" class="text-danger">Rp0</span></div>
                            <div class="total-row"><span>Pajak</span><span id="tax-amount">Rp0</span></div>
                            <div class="total-row grand"><span>TOTAL</span><span id="grand-total">Rp0</span></div>
                        </div>
                        
                        <div class="payment-section">
                            <label>Metode Bayar</label>
                            <div class="payment-methods">
                                <label><input type="radio" name="payment-method" value="cash" checked> Tunai</label>
                                <label><input type="radio" name="payment-method" value="card"> Kartu</label>
                                <label><input type="radio" name="payment-method" value="qris"> QRIS</label>
                                <label><input type="radio" name="payment-method" value="transfer"> Transfer</label>
                            </div>
                            
                            <div id="cash-fields" class="payment-fields">
                                <input type="number" id="cash-received" class="form-input" placeholder="Uang diterima" step="1000" min="0">
                                <div class="change-row">Kembalian: <span id="change-amount">Rp0</span></div>
                            </div>
                            <div id="card-fields" class="payment-fields" style="display:none;">
                                <input type="text" id="card-number" class="form-input" placeholder="Nomor kartu">
                            </div>
                            <div id="qris-fields" class="payment-fields" style="display:none;">
                                <div class="qris-placeholder">Tampilkan QRIS ke pelanggan</div>
                            </div>
                            <div id="transfer-fields" class="payment-fields" style="display:none;">
                                <input type="text" id="transfer-ref" class="form-input" placeholder="No. referensi transfer">
                            </div>
                        </div>
                        
                        <div class="action-buttons">
                            <button class="btn btn-secondary" id="hold-transaction">F2 Tahan</button>
                            <button class="btn btn-secondary" id="recall-transaction">F3 Ambil</button>
                            <button class="btn btn-secondary" id="split-bill">F4 Split</button>
                            <button class="btn btn-primary btn-lg" id="process-payment">F5 Bayar</button>
                            <button class="btn btn-secondary" id="print-receipt">F7 Cetak</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }
}