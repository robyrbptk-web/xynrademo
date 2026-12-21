// XYNRA SYSTEM - Inventory Module
export class Inventory {
    constructor(state, api, ui, notification, modal) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
        this.products = [];
        this.categories = [];
        this.units = [];
        this.currentPage = 1;
        this.pageSize = 20;
        this.sortBy = 'name';
        this.sortOrder = 'asc';
        this.filters = { search: '', category: '', stock: '' };
        this.editingProduct = null;
        this.customers = [];
        this.suppliers = [];
        this._loaded = false;
    }

    async init(app) {
        this.app = app;
        this.bindEvents();

        const page = this._currentPage || 'inventory';
        if (page === 'customers') this.renderCustomersTable();
        else if (page === 'suppliers') this.renderSuppliersTable();
        else if ((this._currentParams?.tab || 'products') === 'products') this.renderTable();

        if (this._currentParams?.tab === 'add') {
            this.openProductModal();
        }
    }

    normalizeProduct(p) {
        const sellPrice = Number(p.sellPrice ?? p.price ?? 0);
        const purchasePrice = Number(p.purchasePrice ?? p.cost ?? 0);
        return {
            ...p,
            sellPrice,
            purchasePrice,
            price: Number(p.price ?? sellPrice),
            cost: Number(p.cost ?? purchasePrice),
            stock: Number(p.stock ?? 0),
            minStock: Number(p.minStock ?? 0)
        };
    }

    async loadData() {
        try {
            const [products, categories, units, customers, suppliers] = await Promise.all([
                this.api.getProducts(),
                this.api.getCategories(),
                this.api.getUnits(),
                this.api.getCustomers().catch(() => []),
                this.api.getSuppliers().catch(() => [])
            ]);
            this.products = Array.isArray(products) && products.length
                ? products.map(p => this.normalizeProduct(p))
                : this.getMockProducts();
            this.categories = Array.isArray(categories) && categories.length
                ? categories.filter(c => c && c.id !== 'all')
                : this.getMockCategories();
            this.units = Array.isArray(units) && units.length ? units : this.getMockUnits();
            this.customers = Array.isArray(customers) ? customers : [];
            this.suppliers = Array.isArray(suppliers) ? suppliers : [];
            this._loaded = true;
        } catch (error) {
            console.error('Error loading inventory data:', error);
            this.products = this.getMockProducts();
            this.categories = this.getMockCategories();
            this.units = this.getMockUnits();
            this.customers = [];
            this.suppliers = [];
            this._loaded = true;
        }
    }

    getMockProducts() {
        return [
            { id: '1', name: 'Nasi Goreng', barcode: '899123456001', category: 'makanan', unit: 'porsi', purchasePrice: 15000, sellPrice: 25000, stock: 50, minStock: 10, description: 'Nasi goreng spesial' },
            { id: '2', name: 'Ayam Goreng', barcode: '899123456002', category: 'makanan', unit: 'porsi', purchasePrice: 18000, sellPrice: 30000, stock: 30, minStock: 5, description: 'Ayam goreng crispy' },
            { id: '3', name: 'Es Teh Manis', barcode: '899123456003', category: 'minuman', unit: 'gelas', purchasePrice: 2000, sellPrice: 5000, stock: 100, minStock: 20, description: 'Es teh manis segar' },
            { id: '4', name: 'Es Jeruk', barcode: '899123456004', category: 'minuman', unit: 'gelas', purchasePrice: 4000, sellPrice: 8000, stock: 80, minStock: 15, description: 'Es jeruk peras' },
            { id: '5', name: 'Nasi Putih', barcode: '899123456005', category: 'makanan', unit: 'porsi', purchasePrice: 2500, sellPrice: 5000, stock: 100, minStock: 20, description: 'Nasi putih hangat' },
            { id: '6', name: 'Soto Ayam', barcode: '899123456006', category: 'makanan', unit: 'porsi', purchasePrice: 16000, sellPrice: 28000, stock: 25, minStock: 8, description: 'Soto ayam kampung' },
            { id: '7', name: 'Mie Goreng', barcode: '899123456007', category: 'makanan', unit: 'porsi', purchasePrice: 12000, sellPrice: 22000, stock: 40, minStock: 10, description: 'Mie goreng spesial' },
            { id: '8', name: 'Jus Alpukat', barcode: '899123456008', category: 'minuman', unit: 'gelas', purchasePrice: 8000, sellPrice: 15000, stock: 35, minStock: 10, description: 'Jus alpukat segar' },
            { id: '9', name: 'Kerupuk', barcode: '899123456009', category: 'snack', unit: 'pcs', purchasePrice: 1500, sellPrice: 3000, stock: 200, minStock: 50, description: 'Kerupuk udang' },
            { id: '10', name: 'Sambal', barcode: '899123456010', category: 'snack', unit: 'pcs', purchasePrice: 1000, sellPrice: 2000, stock: 150, minStock: 30, description: 'Sambal terasi' },
        ];
    }

    getMockCategories() {
        return [
            { id: 'makanan', name: 'Makanan' },
            { id: 'minuman', name: 'Minuman' },
            { id: 'snack', name: 'Snack' },
            { id: 'lainnya', name: 'Lainnya' },
        ];
    }

    getMockUnits() {
        return [
            { id: 'pcs', name: 'Pcs' },
            { id: 'porsi', name: 'Porsi' },
            { id: 'gelas', name: 'Gelas' },
            { id: 'botol', name: 'Botol' },
            { id: 'kg', name: 'Kg' },
            { id: 'liter', name: 'Liter' },
        ];
    }

    bindEvents() {
        // Search
        const searchInput = document.getElementById('product-search');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => {
                this.filters.search = e.target.value;
                this.currentPage = 1;
                this.renderTable();
            });
        }

        // Category filter
        const categoryFilter = document.getElementById('category-filter');
        if (categoryFilter) {
            categoryFilter.addEventListener('change', (e) => {
                this.filters.category = e.target.value;
                this.currentPage = 1;
                this.renderTable();
            });
        }

        // Stock filter
        const stockFilter = document.getElementById('stock-filter');
        if (stockFilter) {
            stockFilter.addEventListener('change', (e) => {
                this.filters.stock = e.target.value;
                this.currentPage = 1;
                this.renderTable();
            });
        }

        // Add product button
        document.getElementById('add-product-btn')?.addEventListener('click', () => this.openProductModal());

        // Import/Export
        document.getElementById('import-products')?.addEventListener('click', () => this.importProducts());
        document.getElementById('export-products')?.addEventListener('click', () => this.exportProducts());
        document.getElementById('print-barcode')?.addEventListener('click', () => this.printBarcodes());

        // Table sorting
        document.querySelectorAll('#product-table th[data-sort]').forEach(th => {
            th.addEventListener('click', () => this.handleSort(th.dataset.sort));
        });

        // Pagination
        document.getElementById('prev-page')?.addEventListener('click', () => this.changePage(-1));
        document.getElementById('next-page')?.addEventListener('click', () => this.changePage(1));

        // Category management
        document.getElementById('add-category-btn')?.addEventListener('click', () => this.openCategoryModal());
        document.getElementById('add-unit-btn')?.addEventListener('click', () => this.openUnitModal());

        // Category table actions
        document.getElementById('category-table-body')?.addEventListener('click', (e) => {
            const editBtn = e.target.closest('.btn-edit-category');
            const deleteBtn = e.target.closest('.btn-delete-category');
            if (editBtn) this.openCategoryModal(editBtn.dataset.id);
            if (deleteBtn) this.deleteCategory(deleteBtn.dataset.id);
        });

        // Units table actions
        document.getElementById('units-table-body')?.addEventListener('click', (e) => {
            const editBtn = e.target.closest('.btn-edit-unit');
            const deleteBtn = e.target.closest('.btn-delete-unit');
            if (editBtn) this.openUnitModal(editBtn.dataset.id);
            if (deleteBtn) this.deleteUnit(deleteBtn.dataset.id);
        });

        // Modal forms
        document.getElementById('product-form')?.addEventListener('submit', (e) => this.saveProduct(e));
        document.getElementById('category-form')?.addEventListener('submit', (e) => this.saveCategory(e));
        document.getElementById('unit-form')?.addEventListener('submit', (e) => this.saveUnit(e));

        // Tabs (products / categories / units)
        document.querySelectorAll('.inventory-page .tabs .tab-btn').forEach(btn => {
            btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
        });

        // Customers
        document.getElementById('add-customer-btn')?.addEventListener('click', () => this.openCustomerModal());
        document.getElementById('customer-form')?.addEventListener('submit', (e) => this.saveCustomer(e));
        document.getElementById('cancel-customer-btn')?.addEventListener('click', () => this.modal.close('customer-modal'));

        // Suppliers
        document.getElementById('add-supplier-btn')?.addEventListener('click', () => this.openSupplierModal());
        document.getElementById('supplier-form')?.addEventListener('submit', (e) => this.saveSupplier(e));
        document.getElementById('cancel-supplier-btn')?.addEventListener('click', () => this.modal.close('supplier-modal'));
    }

    switchTab(tab) {
        document.querySelectorAll('.inventory-page .tabs .tab-btn').forEach(btn => {
            btn.classList.toggle('active', btn.dataset.tab === tab);
        });
        document.querySelectorAll('.inventory-page .tab-panel').forEach(panel => {
            panel.classList.toggle('active', panel.id === `tab-${tab}`);
        });
    }

    renderCustomersView() {
        return `
            <div class="inventory-page">
                <div class="page-header">
                    <h1>Pelanggan</h1>
                    <div class="header-actions">
                        <button class="btn btn-primary" id="add-customer-btn"><i class="icon-plus"></i> Tambah Pelanggan</button>
                    </div>
                </div>
                <div class="table-responsive">
                    <table class="table">
                        <thead>
                            <tr><th>Nama</th><th>Telepon</th><th>Email</th><th>Alamat</th><th>Aksi</th></tr>
                        </thead>
                        <tbody id="customers-table-body"></tbody>
                    </table>
                </div>
                <div class="modal" id="customer-modal">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h3 id="customer-modal-title">Tambah Pelanggan</h3>
                            <button type="button" class="modal-close" data-modal="customer-modal">&times;</button>
                        </div>
                        <form id="customer-form" class="modal-body">
                            <input type="hidden" id="customer-id" name="id">
                            <div class="form-group">
                                <label>Nama *</label>
                                <input type="text" id="customer-name" name="name" class="form-input" required>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Telepon</label>
                                    <input type="text" id="customer-phone" name="phone" class="form-input">
                                </div>
                                <div class="form-group">
                                    <label>Email</label>
                                    <input type="email" id="customer-email" name="email" class="form-input">
                                </div>
                            </div>
                            <div class="form-group">
                                <label>Alamat</label>
                                <textarea id="customer-address" name="address" class="form-input" rows="2"></textarea>
                            </div>
                            <div class="form-actions">
                                <button type="button" class="btn btn-secondary" id="cancel-customer-btn">Batal</button>
                                <button type="submit" class="btn btn-primary">Simpan</button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        `;
    }

    renderCustomersTable() {
        const tbody = document.getElementById('customers-table-body');
        if (!tbody) return;
        if (!this.customers.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">Belum ada pelanggan</td></tr>';
            return;
        }
        tbody.innerHTML = this.customers.map(c => `
            <tr>
                <td>${this.escapeHtml(c.name || '-')}</td>
                <td>${this.escapeHtml(c.phone || '-')}</td>
                <td>${this.escapeHtml(c.email || '-')}</td>
                <td>${this.escapeHtml(c.address || '-')}</td>
                <td>
                    <div class="btn-group">
                        <button class="btn-icon btn-edit-customer" data-id="${c.id}" title="Edit"><i class="icon-edit"></i></button>
                        <button class="btn-icon btn-delete-customer" data-id="${c.id}" title="Hapus"><i class="icon-trash"></i></button>
                    </div>
                </td>
            </tr>
        `).join('');
        tbody.querySelectorAll('.btn-edit-customer').forEach(btn => btn.addEventListener('click', () => this.openCustomerModal(btn.dataset.id)));
        tbody.querySelectorAll('.btn-delete-customer').forEach(btn => btn.addEventListener('click', () => this.deleteCustomer(btn.dataset.id)));
    }

    openCustomerModal(id = null) {
        const customer = id ? this.customers.find(c => String(c.id) === String(id)) : null;
        const setValue = (elId, value) => { const el = document.getElementById(elId); if (el) el.value = value || ''; };
        document.getElementById('customer-modal-title').textContent = customer ? 'Edit Pelanggan' : 'Tambah Pelanggan';
        setValue('customer-id', customer?.id);
        setValue('customer-name', customer?.name);
        setValue('customer-phone', customer?.phone);
        setValue('customer-email', customer?.email);
        setValue('customer-address', customer?.address);
        this.modal.open('customer-modal');
    }

    async saveCustomer(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const id = formData.get('id');
        const customer = {
            id: id || `CUST${Date.now()}`,
            name: String(formData.get('name') || '').trim(),
            phone: String(formData.get('phone') || '').trim(),
            email: String(formData.get('email') || '').trim(),
            address: String(formData.get('address') || '').trim(),
            active: true
        };
        if (!customer.name) {
            this.notification.error('Nama pelanggan wajib diisi');
            return;
        }
        try {
            if (id) {
                await this.api.updateCustomer(id, customer);
                const idx = this.customers.findIndex(c => String(c.id) === String(id));
                if (idx >= 0) this.customers[idx] = customer;
                this.notification.success('Pelanggan diperbarui');
            } else {
                const saved = await this.api.createCustomer(customer);
                this.customers.push({ ...customer, ...(saved && typeof saved === 'object' ? saved : {}) });
                this.notification.success('Pelanggan ditambahkan');
            }
            this.modal.close('customer-modal');
            this.renderCustomersTable();
        } catch (error) {
            this.notification.error('Gagal menyimpan pelanggan');
        }
    }

    deleteCustomer(id) {
        this.modal.confirm('Hapus Pelanggan', 'Yakin ingin menghapus pelanggan ini?', async () => {
            try {
                await this.api.deleteCustomer(id);
                this.customers = this.customers.filter(c => String(c.id) !== String(id));
                this.renderCustomersTable();
                this.notification.success('Pelanggan dihapus');
            } catch (error) {
                this.notification.error('Gagal menghapus pelanggan');
            }
        });
    }

    renderSuppliersView() {
        return `
            <div class="inventory-page">
                <div class="page-header">
                    <h1>Supplier</h1>
                    <div class="header-actions">
                        <button class="btn btn-primary" id="add-supplier-btn"><i class="icon-plus"></i> Tambah Supplier</button>
                    </div>
                </div>
                <div class="table-responsive">
                    <table class="table">
                        <thead>
                            <tr><th>Nama</th><th>Telepon</th><th>Email</th><th>Alamat</th><th>Aksi</th></tr>
                        </thead>
                        <tbody id="suppliers-table-body"></tbody>
                    </table>
                </div>
                <div class="modal" id="supplier-modal">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h3 id="supplier-modal-title">Tambah Supplier</h3>
                            <button type="button" class="modal-close" data-modal="supplier-modal">&times;</button>
                        </div>
                        <form id="supplier-form" class="modal-body">
                            <input type="hidden" id="supplier-id" name="id">
                            <div class="form-group">
                                <label>Nama *</label>
                                <input type="text" id="supplier-name" name="name" class="form-input" required>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Telepon</label>
                                    <input type="text" id="supplier-phone" name="phone" class="form-input">
                                </div>
                                <div class="form-group">
                                    <label>Email</label>
                                    <input type="email" id="supplier-email" name="email" class="form-input">
                                </div>
                            </div>
                            <div class="form-group">
                                <label>Alamat</label>
                                <textarea id="supplier-address" name="address" class="form-input" rows="2"></textarea>
                            </div>
                            <div class="form-actions">
                                <button type="button" class="btn btn-secondary" id="cancel-supplier-btn">Batal</button>
                                <button type="submit" class="btn btn-primary">Simpan</button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        `;
    }

    renderSuppliersTable() {
        const tbody = document.getElementById('suppliers-table-body');
        if (!tbody) return;
        if (!this.suppliers.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">Belum ada supplier</td></tr>';
            return;
        }
        tbody.innerHTML = this.suppliers.map(s => `
            <tr>
                <td>${this.escapeHtml(s.name || '-')}</td>
                <td>${this.escapeHtml(s.phone || '-')}</td>
                <td>${this.escapeHtml(s.email || '-')}</td>
                <td>${this.escapeHtml(s.address || '-')}</td>
                <td>
                    <div class="btn-group">
                        <button class="btn-icon btn-edit-supplier" data-id="${s.id}" title="Edit"><i class="icon-edit"></i></button>
                        <button class="btn-icon btn-delete-supplier" data-id="${s.id}" title="Hapus"><i class="icon-trash"></i></button>
                    </div>
                </td>
            </tr>
        `).join('');
        tbody.querySelectorAll('.btn-edit-supplier').forEach(btn => btn.addEventListener('click', () => this.openSupplierModal(btn.dataset.id)));
        tbody.querySelectorAll('.btn-delete-supplier').forEach(btn => btn.addEventListener('click', () => this.deleteSupplier(btn.dataset.id)));
    }

    openSupplierModal(id = null) {
        const supplier = id ? this.suppliers.find(s => String(s.id) === String(id)) : null;
        const setValue = (elId, value) => { const el = document.getElementById(elId); if (el) el.value = value || ''; };
        document.getElementById('supplier-modal-title').textContent = supplier ? 'Edit Supplier' : 'Tambah Supplier';
        setValue('supplier-id', supplier?.id);
        setValue('supplier-name', supplier?.name);
        setValue('supplier-phone', supplier?.phone);
        setValue('supplier-email', supplier?.email);
        setValue('supplier-address', supplier?.address);
        this.modal.open('supplier-modal');
    }

    async saveSupplier(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const id = formData.get('id');
        const supplier = {
            id: id || `SUP${Date.now()}`,
            name: String(formData.get('name') || '').trim(),
            phone: String(formData.get('phone') || '').trim(),
            email: String(formData.get('email') || '').trim(),
            address: String(formData.get('address') || '').trim(),
            active: true
        };
        if (!supplier.name) {
            this.notification.error('Nama supplier wajib diisi');
            return;
        }
        try {
            if (id) {
                await this.api.updateSupplier(id, supplier);
                const idx = this.suppliers.findIndex(s => String(s.id) === String(id));
                if (idx >= 0) this.suppliers[idx] = supplier;
                this.notification.success('Supplier diperbarui');
            } else {
                const saved = await this.api.createSupplier(supplier);
                this.suppliers.push({ ...supplier, ...(saved && typeof saved === 'object' ? saved : {}) });
                this.notification.success('Supplier ditambahkan');
            }
            this.modal.close('supplier-modal');
            this.renderSuppliersTable();
        } catch (error) {
            this.notification.error('Gagal menyimpan supplier');
        }
    }

    deleteSupplier(id) {
        this.modal.confirm('Hapus Supplier', 'Yakin ingin menghapus supplier ini?', async () => {
            try {
                await this.api.deleteSupplier(id);
                this.suppliers = this.suppliers.filter(s => String(s.id) !== String(id));
                this.renderSuppliersTable();
                this.notification.success('Supplier dihapus');
            } catch (error) {
                this.notification.error('Gagal menghapus supplier');
            }
        });
    }

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    escapeAttr(value) {
        return this.escapeHtml(value);
    }

    getFilteredProducts() {
        let filtered = [...this.products];

        if (this.filters.search) {
            const q = this.filters.search.toLowerCase();
            filtered = filtered.filter(p => 
                p.name.toLowerCase().includes(q) ||
                p.barcode?.includes(q) ||
                p.description?.toLowerCase().includes(q)
            );
        }

        if (this.filters.category) {
            filtered = filtered.filter(p => p.category === this.filters.category);
        }

        if (this.filters.stock) {
            switch (this.filters.stock) {
                case 'low':
                    filtered = filtered.filter(p => p.stock <= p.minStock && p.stock > 0);
                    break;
                case 'out':
                    filtered = filtered.filter(p => p.stock === 0);
                    break;
                case 'ok':
                    filtered = filtered.filter(p => p.stock > p.minStock);
                    break;
            }
        }

        // Sort
        const sortBy = this.sortBy;
        const sortOrder = this.sortOrder;
        filtered.sort(function(a, b) {
            let aVal = a[sortBy];
            let bVal = b[sortBy];
            if (typeof aVal === 'string') {
                aVal = aVal.toLowerCase();
                bVal = bVal.toLowerCase();
            }
            if (aVal < bVal) return sortOrder === 'asc' ? -1 : 1;
            if (aVal > bVal) return sortOrder === 'asc' ? 1 : -1;
            return 0;
        });

        return filtered;
    }

    getPaginatedProducts() {
        const filtered = this.getFilteredProducts();
        const start = (this.currentPage - 1) * this.pageSize;
        return filtered.slice(start, start + this.pageSize);
    }

    getTotalPages() {
        return Math.ceil(this.getFilteredProducts().length / this.pageSize);
    }

    handleSort(column) {
        if (this.sortBy === column) {
            this.sortOrder = this.sortOrder === 'asc' ? 'desc' : 'asc';
        } else {
            this.sortBy = column;
            this.sortOrder = 'asc';
        }
        this.renderTable();
    }

    changePage(delta) {
        const totalPages = this.getTotalPages();
        const newPage = this.currentPage + delta;
        if (newPage >= 1 && newPage <= totalPages) {
            this.currentPage = newPage;
            this.renderTable();
        }
    }

    renderTable() {
        const tbody = document.getElementById('product-table-body');
        if (!tbody) return;

        const products = this.getPaginatedProducts();
        
        if (products.length === 0) {
            tbody.innerHTML = '<tr><td colspan="9" class="text-center">Tidak ada produk</td></tr>';
            this.updatePagination();
            return;
        }

        tbody.innerHTML = products.map(product => {
            const category = this.categories.find(c => c.id === product.category);
            const unit = this.units.find(u => u.id === product.unit);
            const stockClass = product.stock === 0 ? 'text-danger' : (product.stock <= product.minStock ? 'text-warning' : '');
            const profit = product.sellPrice - product.purchasePrice;
            const margin = product.purchasePrice > 0 ? ((profit / product.purchasePrice) * 100).toFixed(1) : 0;

            return `
                <tr data-id="${this.escapeAttr(product.id)}">
                    <td>${this.escapeHtml(product.barcode || '-')}</td>
                    <td>${this.escapeHtml(product.name)}</td>
                    <td>${this.escapeHtml(category?.name || product.category || '')}</td>
                    <td>${this.escapeHtml(unit?.name || product.unit || '')}</td>
                    <td class="text-end">${this.formatCurrency(product.purchasePrice)}</td>
                    <td class="text-end">${this.formatCurrency(product.sellPrice)}</td>
                    <td class="text-center ${stockClass}">${product.stock}</td>
                    <td class="text-end">${this.formatCurrency(profit)} (${margin}%)</td>
                    <td>
                        <div class="btn-group">
                            <button class="btn-icon btn-edit" data-id="${this.escapeAttr(product.id)}" title="Edit"><i class="icon-edit"></i></button>
                            <button class="btn-icon btn-delete" data-id="${this.escapeAttr(product.id)}" title="Hapus"><i class="icon-trash"></i></button>
                            <button class="btn-icon btn-stock" data-id="${this.escapeAttr(product.id)}" title="Stok"><i class="icon-box"></i></button>
                        </div>
                    </td>
                </tr>
            `;
        }).join('');

        // Bind row actions
        tbody.querySelectorAll('.btn-edit').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.openProductModal(btn.dataset.id);
            });
        });
        tbody.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.deleteProduct(btn.dataset.id);
            });
        });
        tbody.querySelectorAll('.btn-stock').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.adjustStock(btn.dataset.id);
            });
        });

        this.updatePagination();
        this.updateSortIcons();
    }

    updatePagination() {
        const totalPages = this.getTotalPages();
        const totalItems = this.getFilteredProducts().length;
        
        const pageInfoEl = document.getElementById('page-info');
        const prevPageEl = document.getElementById('prev-page');
        const nextPageEl = document.getElementById('next-page');
        if (pageInfoEl) pageInfoEl.textContent = `Halaman ${this.currentPage} dari ${totalPages} (${totalItems} item)`;
        if (prevPageEl) prevPageEl.disabled = this.currentPage <= 1;
        if (nextPageEl) nextPageEl.disabled = this.currentPage >= totalPages;
    }

    updateSortIcons() {
        document.querySelectorAll('#product-table th[data-sort]').forEach(th => {
            const icon = th.querySelector('.sort-icon');
            if (icon) {
                if (th.dataset.sort === this.sortBy) {
                    icon.textContent = this.sortOrder === 'asc' ? '↑' : '↓';
                    icon.style.display = 'inline';
                } else {
                    icon.style.display = 'none';
                }
            }
        });
    }

    openProductModal(productId = null) {
        this.editingProduct = productId;
        const product = productId ? this.products.find(p => p.id === productId) : null;
        const isEdit = !!product;

        const form = document.getElementById('product-form');
        if (form) form.reset();

        document.getElementById('product-modal-title').textContent = isEdit ? 'Edit Produk' : 'Tambah Produk';
        
        if (product) {
            document.getElementById('product-id').value = product.id;
            document.getElementById('product-name').value = product.name;
            document.getElementById('product-barcode').value = product.barcode || '';
            document.getElementById('product-category').value = product.category;
            document.getElementById('product-unit').value = product.unit;
            document.getElementById('product-purchase-price').value = product.purchasePrice;
            document.getElementById('product-sell-price').value = product.sellPrice;
            document.getElementById('product-stock').value = product.stock;
            document.getElementById('product-min-stock').value = product.minStock;
            document.getElementById('product-description').value = product.description || '';
        } else {
            document.getElementById('product-id').value = '';
            document.getElementById('product-stock').value = 0;
            const threshold = Number(this.state.get('settings.lowStockThreshold'));
            document.getElementById('product-min-stock').value = Number.isFinite(threshold) ? threshold : 5;
        }

        this.renderCategoryOptions();
        this.renderUnitOptions();
        this.modal.open('product-modal');
    }

    renderCategoryOptions() {
        const select = document.getElementById('product-category');
        if (!select) return;
        select.innerHTML = this.categories.map(c => `<option value="${this.escapeAttr(c.id)}">${this.escapeHtml(c.name)}</option>`).join('');
    }

    renderUnitOptions() {
        const select = document.getElementById('product-unit');
        if (!select) return;
        select.innerHTML = this.units.map(u => `<option value="${this.escapeAttr(u.id)}">${this.escapeHtml(u.name)}</option>`).join('');
    }

    async saveProduct(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        
        const product = {
            id: formData.get('id') || this.generateId(),
            name: formData.get('name'),
            barcode: formData.get('barcode') || null,
            category: formData.get('category'),
            unit: formData.get('unit'),
            purchasePrice: parseFloat(formData.get('purchasePrice')),
            sellPrice: parseFloat(formData.get('sellPrice')),
            price: parseFloat(formData.get('sellPrice')),
            cost: parseFloat(formData.get('purchasePrice')),
            stock: parseInt(formData.get('stock')),
            minStock: parseInt(formData.get('minStock')),
            description: formData.get('description'),
            createdAt: formData.get('id') ? undefined : new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        // Validation
        if (!product.name || product.sellPrice < 0 || product.purchasePrice < 0) {
            this.notification.error('Data tidak valid');
            return;
        }

        try {
            if (this.editingProduct) {
                await this.api.updateProduct(product.id, product);
                const idx = this.products.findIndex(p => p.id === product.id);
                if (idx >= 0) this.products[idx] = product;
                this.notification.success('Produk diperbarui');
            } else {
                await this.api.createProduct(product);
                this.products.push(product);
                this.notification.success('Produk ditambahkan');
            }
            
            this.modal.close('product-modal');
            this.renderTable();
        } catch (error) {
            console.error('Save product error:', error);
            this.notification.error('Gagal menyimpan produk');
        }
    }

    async deleteProduct(id) {
        this.modal.confirm('Hapus Produk', 'Yakin ingin menghapus produk ini?', async () => {
            try {
                await this.api.deleteProduct(id);
                this.products = this.products.filter(p => p.id !== id);
                this.renderTable();
                this.notification.success('Produk dihapus');
            } catch (error) {
                this.notification.error('Gagal menghapus produk');
            }
        });
    }

    adjustStock(productId) {
        const product = this.products.find(p => p.id === productId);
        if (!product) return;

        this.modal.prompt('Penyesuaian Stok', `${product.name} (Stok: ${product.stock})`, product.stock.toString(), async (value) => {
            const newStock = parseInt(value);
            if (isNaN(newStock) || newStock < 0) {
                this.notification.error('Stok tidak valid');
                return;
            }

            const adjustment = newStock - product.stock;
            product.stock = newStock;
            product.updatedAt = new Date().toISOString();

            try {
                await this.api.adjustStock(productId, adjustment);
                this.renderTable();
                this.notification.success(`Stok diperbarui: ${adjustment > 0 ? '+' : ''}${adjustment}`, undefined, { category: 'inventory_adjustment' });
            } catch (error) {
                this.notification.error('Gagal menyesuaikan stok');
            }
        });
    }

    openCategoryModal(categoryId = null) {
        const category = categoryId ? this.categories.find(c => c.id === categoryId) : null;
        const isEdit = !!category;
        const title = isEdit ? 'Edit Kategori' : 'Tambah Kategori';
        const name = category?.name || '';
        
        this.modal.show({
            title,
            content: `
                <form id="category-form" class="modal-body">
                    <input type="hidden" id="category-id" name="id" value="${this.escapeAttr(categoryId || '')}">
                    <div class="form-group">
                        <label>Nama Kategori *</label>
                        <input type="text" id="category-name" name="name" class="form-input" value="${this.escapeAttr(name)}" required>
                    </div>
                    <div class="form-actions">
                        <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
                        <button type="submit" class="btn btn-primary">${isEdit ? 'Perbarui' : 'Tambah'}</button>
                    </div>
                </form>
            `,
            size: 'sm',
            onClose: () => {}
        });

        // Wait for modal to be in DOM then attach submit handler
        setTimeout(() => {
            const form = document.getElementById('category-form');
            if (form) {
                form.addEventListener('submit', (e) => this.saveCategory(e));
            }
        }, 0);
    }

    async saveCategory(e) {
        e.preventDefault();
        const form = e.target;
        const formData = new FormData(form);
        const id = formData.get('id') || this.generateId().replace('PRD', 'CAT');
        const name = String(formData.get('name') || '').trim();

        if (!name) {
            this.notification.error('Nama kategori wajib diisi');
            return;
        }

        try {
            if (formData.get('id')) {
                await this.api.updateCategory(id, { name });
                const idx = this.categories.findIndex(c => c.id === id);
                if (idx >= 0) this.categories[idx] = { ...this.categories[idx], name };
                this.notification.success('Kategori diperbarui');
            } else {
                const saved = await this.api.createCategory({ name });
                this.categories.push({ id, name, ...(saved && typeof saved === 'object' ? saved : {}) });
                this.notification.success('Kategori ditambahkan');
            }
            this.modal.close();
            this.refreshCategoriesTable();
            this.renderCategoryOptions();
        } catch (error) {
            this.notification.error('Gagal menyimpan kategori');
        }
    }

    deleteCategory(id) {
        if (this.products.some(p => p.category === id)) {
            this.notification.error('Kategori tidak bisa dihapus karena masih memiliki produk');
            return;
        }
        this.modal.confirm('Hapus Kategori', 'Yakin ingin menghapus kategori ini?', async () => {
            try {
                await this.api.deleteCategory(id);
                this.categories = this.categories.filter(c => c.id !== id);
                this.refreshCategoriesTable();
                this.renderCategoryOptions();
                this.notification.success('Kategori dihapus');
            } catch (error) {
                this.notification.error('Gagal menghapus kategori');
            }
        });
    }

    openUnitModal(unitId = null) {
        const unit = unitId ? this.units.find(u => u.id === unitId) : null;
        const isEdit = !!unit;
        const title = isEdit ? 'Edit Satuan' : 'Tambah Satuan';
        const name = unit?.name || '';
        const idVal = unit?.id || '';

        this.modal.show({
            title,
            content: `
                <form id="unit-form" class="modal-body">
                    <input type="hidden" id="unit-original-id" name="originalId" value="${this.escapeAttr(isEdit ? idVal : '')}">
                    <div class="form-group">
                        <label>Kode Satuan *</label>
                        <input type="text" id="unit-code" name="code" class="form-input" value="${this.escapeAttr(idVal)}" ${isEdit ? 'readonly' : ''} required placeholder="Contoh: pcs, kg, liter">
                    </div>
                    <div class="form-group">
                        <label>Nama Satuan *</label>
                        <input type="text" id="unit-name" name="name" class="form-input" value="${this.escapeAttr(name)}" required placeholder="Contoh: Pieces, Kilogram, Liter">
                    </div>
                    <div class="form-actions">
                        <button type="button" class="btn btn-secondary" data-modal-close>Batal</button>
                        <button type="submit" class="btn btn-primary">${isEdit ? 'Perbarui' : 'Tambah'}</button>
                    </div>
                </form>
            `,
            size: 'sm',
            onClose: () => {}
        });

        setTimeout(() => {
            const form = document.getElementById('unit-form');
            if (form) form.addEventListener('submit', (e) => this.saveUnit(e));
        }, 0);
    }

    async saveUnit(e) {
        e.preventDefault();
        const form = e.target;
        const formData = new FormData(form);
        const originalId = String(formData.get('originalId') || '').trim();
        const code = String(formData.get('code') || '').trim();
        const name = String(formData.get('name') || '').trim();

        if (!code || !name) {
            this.notification.error('Kode dan nama satuan wajib diisi');
            return;
        }

        try {
            if (originalId) {
                await this.api.updateUnit(originalId, { name });
                const idx = this.units.findIndex(u => u.id === originalId);
                if (idx >= 0) this.units[idx] = { id: originalId, name };
                this.notification.success('Satuan diperbarui');
            } else {
                if (this.units.some(u => u.id === code)) {
                    this.notification.error('Kode satuan sudah digunakan');
                    return;
                }
                const saved = await this.api.createUnit({ id: code, name });
                // Keep the unit code as the local id so product.unit values match options
                this.units.push({ ...(saved && typeof saved === 'object' ? saved : {}), id: code, name });
                this.notification.success('Satuan ditambahkan');
            }
            this.modal.close();
            this.refreshUnitsTable();
            this.renderUnitOptions();
        } catch (error) {
            this.notification.error('Gagal menyimpan satuan');
        }
    }

    deleteUnit(id) {
        if (this.products.some(p => p.unit === id)) {
            this.notification.error('Satuan tidak bisa dihapus karena masih digunakan produk');
            return;
        }
        this.modal.confirm('Hapus Satuan', 'Yakin ingin menghapus satuan ini?', async () => {
            try {
                await this.api.deleteUnit(id);
                this.units = this.units.filter(u => u.id !== id);
                this.refreshUnitsTable();
                this.renderUnitOptions();
                this.notification.success('Satuan dihapus');
            } catch (error) {
                this.notification.error('Gagal menghapus satuan');
            }
        });
    }

    importProducts() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.csv,.xlsx,.xls';
        input.onchange = (e) => this.handleImport(e.target.files[0]);
        input.click();
    }

    handleImport(file) {
        if (!file) return;
        this.notification.info('Fitur import akan segera hadir');
    }

    exportProducts() {
        const data = this.products.map(p => ({
            'Nama': p.name,
            'Barcode': p.barcode || '',
            'Kategori': this.categories.find(c => c.id === p.category)?.name || p.category,
            'Satuan': this.units.find(u => u.id === p.unit)?.name || p.unit,
            'Harga Beli': p.purchasePrice,
            'Harga Jual': p.sellPrice,
            'Stok': p.stock,
            'Min Stok': p.minStock,
            'Deskripsi': p.description || ''
        }));
        
        try {
            const exporter = this.app?.modules?.export;
            if (!exporter) throw new Error('Modul export tidak tersedia');
            exporter.toCSV(data, 'produk');
            this.notification.success('Produk diekspor ke CSV');
        } catch (error) {
            console.error('Export products failed:', error);
            this.notification.error('Gagal mengekspor produk');
        }
    }

    printBarcodes() {
        const selected = this.products.filter(p => p.barcode);
        if (selected.length === 0) {
            this.notification.warning('Tidak ada produk dengan barcode');
            return;
        }
        
        const printWindow = window.open('', '_blank');
        printWindow.document.write(`
            <html>
            <head>
                <title>Print Barcode</title>
                <style>
                    body { font-family: monospace; padding: 20px; }
                    .barcode-sheet { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
                    .barcode-item { border: 1px solid #000; padding: 10px; text-align: center; page-break-inside: avoid; }
                    .barcode-img { width: 100%; height: 50px; margin: 5px 0; }
                    .barcode-text { font-size: 10px; }
                    .product-name { font-size: 11px; font-weight: bold; margin: 3px 0; }
                    .product-price { font-size: 10px; color: #666; }
                    @media print { .no-print { display: none; } }
                </style>
                <script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.5/dist/JsBarcode.all.min.js"></script>
            </head>
            <body>
                <button class="no-print" onclick="window.print()">Cetak</button>
                <div class="barcode-sheet">
                    ${selected.map(p => `
                        <div class="barcode-item">
                            <svg class="barcode-img" id="barcode-${p.id}"></svg>
                            <div class="product-name">${p.name}</div>
                            <div class="barcode-text">${p.barcode}</div>
                            <div class="product-price">${this.formatCurrency(p.sellPrice)}</div>
                        </div>
                    `).join('')}
                </div>
                <script>
                    ${selected.map(p => `JsBarcode("#barcode-${p.id}", "${p.barcode}", {format: "CODE128", width: 2, height: 50, displayValue: false});`).join('')}
                </script>
            </body>
            </html>
        `);
        printWindow.document.close();
    }

    generateId() {
        return 'PRD' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 4).toUpperCase();
    }

    formatCurrency(amount) {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount);
    }

    async render(params, state) {
        this._currentParams = params || {};
        this._currentPage = this._currentParams.page || 'inventory';
        if (!this._loaded) await this.loadData();

        if (this._currentPage === 'customers') {
            return this.renderCustomersView();
        }
        if (this._currentPage === 'suppliers') {
            return this.renderSuppliersView();
        }

        const tab = this._currentParams.tab || 'products';
        
        if (tab === 'categories') {
            return this.renderCategoriesTab();
        }
        if (tab === 'units') {
            return this.renderUnitsTab();
        }

        return `
            <div class="inventory-page">
                <div class="page-header">
                    <h1>Inventaris</h1>
                    <div class="header-actions">
                        <button class="btn btn-primary" id="add-product-btn">
                            <i class="icon-plus"></i> Tambah Produk
                        </button>
                        <button class="btn btn-secondary" id="import-products">
                            <i class="icon-upload"></i> Import
                        </button>
                        <button class="btn btn-secondary" id="export-products">
                            <i class="icon-download"></i> Export CSV
                        </button>
                        <button class="btn btn-secondary" id="print-barcode">
                            <i class="icon-barcode"></i> Cetak Barcode
                        </button>
                    </div>
                </div>

                <div class="tabs">
                    <button class="tab-btn active" data-tab="products">Produk</button>
                    <button class="tab-btn" data-tab="categories">Kategori</button>
                    <button class="tab-btn" data-tab="units">Satuan</button>
                </div>

                <div class="tab-content">
                    <div class="tab-panel active" id="tab-products">
                        <div class="filters-bar">
                            <div class="filter-group">
                                <input type="text" id="product-search" class="form-input" placeholder="Cari produk..." style="width: 250px;">
                            </div>
                            <div class="filter-group">
                                <select id="category-filter" class="form-select" style="width: 150px;">
                                    <option value="">Semua Kategori</option>
                                    ${this.categories.map(c => `<option value="${c.id}">${c.name}</option>`).join('')}
                                </select>
                            </div>
                            <div class="filter-group">
                                <select id="stock-filter" class="form-select" style="width: 150px;">
                                    <option value="">Semua Stok</option>
                                    <option value="ok">Normal</option>
                                    <option value="low">Rendah</option>
                                    <option value="out">Habis</option>
                                </select>
                            </div>
                        </div>

                        <div class="table-responsive">
                            <table class="table" id="product-table">
                                <thead>
                                    <tr>
                                        <th data-sort="barcode">Barcode <span class="sort-icon"></span></th>
                                        <th data-sort="name">Nama Produk <span class="sort-icon"></span></th>
                                        <th data-sort="category">Kategori <span class="sort-icon"></span></th>
                                        <th data-sort="unit">Satuan <span class="sort-icon"></span></th>
                                        <th data-sort="purchasePrice" class="text-end">Harga Beli <span class="sort-icon"></span></th>
                                        <th data-sort="sellPrice" class="text-end">Harga Jual <span class="sort-icon"></span></th>
                                        <th data-sort="stock" class="text-center">Stok <span class="sort-icon"></span></th>
                                        <th class="text-end">Margin <span class="sort-icon"></span></th>
                                        <th>Aksi</th>
                                    </tr>
                                </thead>
                                <tbody id="product-table-body"></tbody>
                            </table>
                        </div>

                        <div class="pagination">
                            <span id="page-info"></span>
                            <button class="btn btn-sm" id="prev-page"><i class="icon-chevron-left"></i></button>
                            <button class="btn btn-sm" id="next-page"><i class="icon-chevron-right"></i></button>
                        </div>
                    </div>

                    <div class="tab-panel" id="tab-categories">
                        ${this.renderCategoriesTab()}
                    </div>

                    <div class="tab-panel" id="tab-units">
                        ${this.renderUnitsTab()}
                    </div>
                </div>

                <!-- Product Modal -->
                <div class="modal" id="product-modal">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h3 id="product-modal-title">Tambah Produk</h3>
                            <button class="modal-close" data-modal="product-modal">&times;</button>
                        </div>
                        <form id="product-form" class="modal-body">
                            <input type="hidden" id="product-id" name="id">
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Nama Produk *</label>
                                    <input type="text" id="product-name" name="name" class="form-input" required>
                                </div>
                                <div class="form-group">
                                    <label>Barcode</label>
                                    <input type="text" id="product-barcode" name="barcode" class="form-input">
                                </div>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Kategori *</label>
                                    <select id="product-category" name="category" class="form-select" required></select>
                                </div>
                                <div class="form-group">
                                    <label>Satuan *</label>
                                    <select id="product-unit" name="unit" class="form-select" required></select>
                                </div>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Harga Beli *</label>
                                    <input type="number" id="product-purchase-price" name="purchasePrice" class="form-input" step="1" min="0" required>
                                </div>
                                <div class="form-group">
                                    <label>Harga Jual *</label>
                                    <input type="number" id="product-sell-price" name="sellPrice" class="form-input" step="1" min="0" required>
                                </div>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Stok Awal</label>
                                    <input type="number" id="product-stock" name="stock" class="form-input" min="0" value="0">
                                </div>
                                <div class="form-group">
                                    <label>Min Stok</label>
                                    <input type="number" id="product-min-stock" name="minStock" class="form-input" min="0" value="5">
                                </div>
                            </div>
                            <div class="form-group">
                                <label>Deskripsi</label>
                                <textarea id="product-description" name="description" class="form-input" rows="3"></textarea>
                            </div>
                            <div class="modal-footer">
                                <button type="button" class="btn btn-secondary" data-modal-close="product-modal">Batal</button>
                                <button type="submit" class="btn btn-primary">Simpan</button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        `;
    }

    renderCategoriesTab() {
        return `
            <div class="categories-management">
                <div class="page-header">
                    <h2>Kategori Produk</h2>
                    <button class="btn btn-primary" id="add-category-btn">
                        <i class="icon-plus"></i> Tambah Kategori
                    </button>
                </div>
                <div class="table-responsive">
                    <table class="table">
                        <thead>
                            <tr><th>Nama</th><th>Jumlah Produk</th><th>Aksi</th></tr>
                        </thead>
                        <tbody id="category-table-body">
                            ${this.getCategoryRowsHtml()}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    getCategoryRowsHtml() {
        if (!this.categories.length) {
            return '<tr><td colspan="3" class="text-center text-muted">Belum ada kategori</td></tr>';
        }
        return this.categories.map(c => {
            const count = this.products.filter(p => p.category === c.id).length;
            return `
                <tr>
                    <td>${this.escapeHtml(c.name)}</td>
                    <td class="text-center">${count}</td>
                    <td>
                        <button class="btn-icon btn-edit-category" data-id="${this.escapeHtml(c.id)}" title="Edit"><i class="icon-edit"></i></button>
                        <button class="btn-icon btn-delete-category" data-id="${this.escapeHtml(c.id)}" title="Hapus"><i class="icon-trash"></i></button>
                    </td>
                </tr>
            `;
        }).join('');
    }

    refreshCategoriesTable() {
        const tbody = document.getElementById('category-table-body');
        if (tbody) tbody.innerHTML = this.getCategoryRowsHtml();
    }

    renderUnitsTab() {
        return `
            <div class="units-management">
                <div class="page-header">
                    <h2>Satuan Produk</h2>
                    <button class="btn btn-primary" id="add-unit-btn">
                        <i class="icon-plus"></i> Tambah Satuan
                    </button>
                </div>
                <div class="table-responsive">
                    <table class="table">
                        <thead>
                            <tr><th>Kode</th><th>Nama</th><th>Aksi</th></tr>
                        </thead>
                        <tbody id="units-table-body">
                            ${this.getUnitRowsHtml()}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    }

    getUnitRowsHtml() {
        if (!this.units.length) {
            return '<tr><td colspan="3" class="text-center text-muted">Belum ada satuan</td></tr>';
        }
        return this.units.map(u => `
            <tr>
                <td>${this.escapeHtml(u.id)}</td>
                <td>${this.escapeHtml(u.name)}</td>
                <td>
                    <button class="btn-icon btn-edit-unit" data-id="${this.escapeHtml(u.id)}" title="Edit"><i class="icon-edit"></i></button>
                    <button class="btn-icon btn-delete-unit" data-id="${this.escapeHtml(u.id)}" title="Hapus"><i class="icon-trash"></i></button>
                </td>
            </tr>
        `).join('');
    }

    refreshUnitsTable() {
        const tbody = document.getElementById('units-table-body');
        if (tbody) tbody.innerHTML = this.getUnitRowsHtml();
    }
}