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
        this.loaded = false;
    }

    async init(app) {
        this.app = app;
        await this.loadData();
        this.bindEvents();
        this.loaded = true;
    }

    async loadData() {
        try {
            // Load products and categories
            const [products, categories] = await Promise.all([
                this.api.getProducts(),
                this.api.getCategories()
            ]);
            
            this.products = products || this.getMockProducts();
            this.categories = categories || this.getMockCategories();
            this.filteredProducts = [...this.products];
            
            // Load cart from state
            this.cart = this.state.get('pos.cart') || [];
            this.customer = this.state.get('pos.customer') || null;
            this.discount = this.state.get('pos.discount') || { type: 'none', value: 0 };
            
            this.renderProducts();
            this.renderCategories();
            this.renderCart();
            this.updateTotals();
        } catch (error) {
            console.error('Error loading POS data:', error);
            this.products = this.getMockProducts();
            this.categories = this.getMockCategories();
            this.filteredProducts = [...this.products];
            this.renderProducts();
            this.renderCategories();
        }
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
        document.addEventListener('click', (e) => {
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
        });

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
        document.addEventListener('keydown', (e) => this.handleKeyboard(e));
    }

    handleSearch(query) {
        this.searchQuery = query.toLowerCase();
        this.filterProducts();
    }

    handleBarcodeScan(barcode) {
        const product = this.products.find(p => p.barcode === barcode);
        if (product) {
            this.addToCart(product);
            document.getElementById('barcode-input').value = '';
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
            <div class="product-card" data-id="${product.id}" data-barcode="${product.barcode || ''}">
                <div class="product-name">${product.name}</div>
                <div class="product-price">${this.formatCurrency(product.price)}</div>
                <div class="product-stock ${product.stock <= 10 ? 'low' : ''}">Stok: ${product.stock} ${product.unit}</div>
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
                    <div class="cart-item-name">${item.name}</div>
                    <div class="cart-item-unit">${this.formatCurrency(item.price)} x ${item.qty} ${item.unit}</div>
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
        
        const taxRate = this.state.get('settings.taxRate') || 0;
        const taxableAmount = subtotal - discountAmount;
        const tax = taxableAmount * (taxRate / 100);
        const total = taxableAmount + tax;

        this.updateEl('subtotal', this.formatCurrency(subtotal));
        this.updateEl('discount-amount', `-${this.formatCurrency(discountAmount)}`);
        this.updateEl('tax-amount', this.formatCurrency(tax));
        this.updateEl('grand-total', this.formatCurrency(total));
        
        // Update payment amount
        this.updateEl('payment-amount', this.formatCurrency(total));
        this.updateChange(0);
    }

    updateChange(paid) {
        const totalText = document.getElementById('grand-total')?.textContent || '0';
        const total = parseFloat(totalText.replace(/[^\d.-]/g, '')) || 0;
        const change = paid - total;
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
        
        const taxRate = this.state.get('settings.taxRate') || 0;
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
                <div class="row"><span>Kasir:</span><span>${t.user.name}</span></div>
                ${t.customer ? `<div class="row"><span>Pelanggan:</span><span>${t.customer.name}</span></div>` : ''}
                <div class="line"></div>
                ${t.items.map(item => `
                    <div class="item"><span>${item.name} x${item.qty}</span><span>${this.formatCurrency(item.price * item.qty)}</span></div>
                `).join('')}
                <div class="line"></div>
                <div class="row"><span>Subtotal</span><span>${this.formatCurrency(t.subtotal)}</span></div>
                ${t.discountAmount > 0 ? `<div class="row"><span>Diskon (${t.discount.type === 'percent' ? t.discount.value + '%' : this.formatCurrency(t.discount.value)})</span><span>-${this.formatCurrency(t.discountAmount)}</span></div>` : ''}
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
        const transactions = this.state.get('transactions') || [];
        return transactions[transactions.length - 1] || null;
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
        document.getElementById('customer-select').value = '';
        document.getElementById('discount-type').value = 'none';
        document.getElementById('discount-value').value = '';
        document.querySelector('input[name="payment-method"][value="cash"]').checked = true;
        this.updatePaymentUI();
        this.renderCart();
        this.updateTotals();
        this.renderDiscountUI();
    }

    saveCart() {
        this.state.set('pos.cart', this.cart);
    }

    renderDiscountUI() {
        document.getElementById('discount-type').value = this.discount.type;
        document.getElementById('discount-value').value = this.discount.value || '';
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

    async render(params, state) {
        const business = state.business || {};
        const type = state.business?.type || 'general';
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