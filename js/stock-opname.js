// XYNRA SYSTEM - Stock Opname Module
export class StockOpname {
    constructor(state, api, ui, notification, modal) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
        this.sessions = [];
        this.currentSession = null;
        this.products = [];
        this.opnameItems = [];
    }

    async init(app) {
        this.app = app;
        await this.loadData();
        this.bindEvents();
    }

    async loadData() {
        try {
            const [products, sessions] = await Promise.all([
                this.api.getProducts(),
                this.api.getStockOpnameSessions()
            ]);
            this.products = products || this.app.inventory?.products || this.getMockProducts();
            this.sessions = sessions || this.getMockSessions();
        } catch (error) {
            console.error('Error loading stock opname data:', error);
            this.products = this.app.inventory?.products || this.getMockProducts();
            this.sessions = this.getMockSessions();
        }
    }

    getMockProducts() {
        return [
            { id: '1', name: 'Nasi Goreng', barcode: '899123456001', category: 'makanan', unit: 'porsi', stock: 50 },
            { id: '2', name: 'Ayam Goreng', barcode: '899123456002', category: 'makanan', unit: 'porsi', stock: 30 },
            { id: '3', name: 'Es Teh Manis', barcode: '899123456003', category: 'minuman', unit: 'gelas', stock: 100 },
            { id: '4', name: 'Es Jeruk', barcode: '899123456004', category: 'minuman', unit: 'gelas', stock: 80 },
            { id: '5', name: 'Nasi Putih', barcode: '899123456005', category: 'makanan', unit: 'porsi', stock: 100 },
            { id: '6', name: 'Soto Ayam', barcode: '899123456006', category: 'makanan', unit: 'porsi', stock: 25 },
            { id: '7', name: 'Mie Goreng', barcode: '899123456007', category: 'makanan', unit: 'porsi', stock: 40 },
            { id: '8', name: 'Jus Alpukat', barcode: '899123456008', category: 'minuman', unit: 'gelas', stock: 35 },
            { id: '9', name: 'Kerupuk', barcode: '899123456009', category: 'snack', unit: 'pcs', stock: 200 },
            { id: '10', name: 'Sambal', barcode: '899123456010', category: 'snack', unit: 'pcs', stock: 150 },
        ];
    }

    getMockSessions() {
        return [
            { id: 'OPN001', date: '2024-01-15', user: 'Budi Santoso', status: 'completed', items: 150, variances: 3, totalVariance: -2 },
            { id: 'OPN002', date: '2024-01-10', user: 'Siti Rahayu', status: 'completed', items: 148, variances: 1, totalVariance: 5 },
            { id: 'OPN003', date: '2024-01-05', user: 'Ahmad Wijaya', status: 'draft', items: 0, variances: 0, totalVariance: 0 },
        ];
    }

    bindEvents() {
        // New session
        document.getElementById('new-opname-btn')?.addEventListener('click', () => this.startNewSession());

        // Session list actions
        document.querySelectorAll('.opname-action-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const action = e.currentTarget.dataset.action;
                const sessionId = e.currentTarget.dataset.session;
                if (action === 'continue') this.continueSession(sessionId);
                if (action === 'view') this.viewSession(sessionId);
                if (action === 'delete') this.deleteSession(sessionId);
            });
        });

        // Search in session
        document.getElementById('opname-search')?.addEventListener('input', (e) => this.filterItems(e.target.value));

        // Barcode scan
        document.getElementById('opname-barcode')?.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.scanBarcode(e.target.value);
        });

        // Save draft
        document.getElementById('save-draft-btn')?.addEventListener('click', () => this.saveDraft());

        // Complete session
        document.getElementById('complete-opname-btn')?.addEventListener('click', () => this.completeSession());

        // Export variance report
        document.getElementById('export-variance-btn')?.addEventListener('click', () => this.exportVarianceReport());
    }

    startNewSession() {
        if (this.currentSession && this.currentSession.status === 'draft') {
            this.modal.confirm('Sesi Berjalan', 'Anda memiliki sesi draft yang belum selesai. Lanjutkan sesi tersebut?', () => {
                this.loadSession(this.currentSession.id);
            }, () => {
                this.createNewSession();
            });
        } else {
            this.createNewSession();
        }
    }

    createNewSession() {
        this.currentSession = {
            id: this.generateSessionId(),
            date: new Date().toISOString().split('T')[0],
            user: this.state.get('user')?.name || 'Admin',
            status: 'draft',
            items: [],
            createdAt: new Date().toISOString()
        };
        this.opnameItems = this.products.map(p => ({
            productId: p.id,
            name: p.name,
            barcode: p.barcode,
            category: p.category,
            unit: p.unit,
            systemStock: p.stock,
            countedStock: null,
            variance: null,
            noted: false
        }));
        this.renderSession();
        this.notification.success('Sesi stock opname baru dimulai');
    }

    loadSession(sessionId) {
        const session = this.sessions.find(s => s.id === sessionId);
        if (!session) return;
        
        this.currentSession = { ...session };
        this.opnameItems = session.items.map(item => ({
            ...item,
            variance: item.countedStock !== null ? item.countedStock - item.systemStock : null
        }));
        this.renderSession();
    }

    continueSession(sessionId) {
        this.loadSession(sessionId);
    }

    viewSession(sessionId) {
        this.loadSession(sessionId);
        // Make read-only
        document.querySelectorAll('#opname-items input').forEach(input => input.readOnly = true);
        document.getElementById('complete-opname-btn').style.display = 'none';
        document.getElementById('save-draft-btn').style.display = 'none';
    }

    deleteSession(sessionId) {
        this.modal.confirm('Hapus Sesi', 'Yakin ingin menghapus sesi ini?', async () => {
            try {
                await this.api.deleteStockOpnameSession(sessionId);
                this.sessions = this.sessions.filter(s => s.id !== sessionId);
                this.renderSessionList();
                this.notification.success('Sesi dihapus');
            } catch (error) {
                this.notification.error('Gagal menghapus sesi');
            }
        });
    }

    renderSession() {
        if (!this.currentSession) {
            this.renderEmptyState();
            return;
        }

        document.getElementById('opname-session-info').innerHTML = `
            <div class="session-info">
                <span><strong>ID:</strong> ${this.currentSession.id}</span>
                <span><strong>Tanggal:</strong> ${new Date(this.currentSession.date).toLocaleDateString('id-ID')}</span>
                <span><strong>Petugas:</strong> ${this.currentSession.user}</span>
                <span><strong>Status:</strong> <span class="badge bg-${this.getStatusColor(this.currentSession.status)}">${this.getStatusLabel(this.currentSession.status)}</span></span>
            </div>
        `;

        this.renderItemsTable();
        this.renderSessionSummary();
        this.renderSessionList();
    }

    renderEmptyState() {
        document.getElementById('opname-session-info').innerHTML = '';
        document.getElementById('opname-items-table').innerHTML = `
            <div class="empty-state">
                <i class="icon-clipboard"></i>
                <h3>Belum Ada Sesi Stock Opname</h3>
                <p>Klik "Mulai Stock Opname" untuk memulai sesi baru</p>
            </div>
        `;
        document.getElementById('opname-summary').innerHTML = '';
    }

    renderItemsTable() {
        const tbody = document.getElementById('opname-items-body');
        if (!tbody) return;

        const filter = document.getElementById('opname-search')?.value.toLowerCase() || '';
        const filteredItems = this.opnameItems.filter(item => 
            item.name.toLowerCase().includes(filter) ||
            item.barcode?.includes(filter) ||
            item.category.toLowerCase().includes(filter)
        );

        tbody.innerHTML = filteredItems.map(item => {
            const variance = item.variance;
            const varianceClass = variance === null ? '' : (variance > 0 ? 'text-success' : variance < 0 ? 'text-danger' : 'text-muted');
            const varianceText = variance === null ? '-' : (variance > 0 ? `+${variance}` : variance);
            const rowClass = variance !== null && variance !== 0 ? (variance > 0 ? 'table-success' : 'table-danger') : '';

            return `
                <tr class="${rowClass}" data-id="${item.productId}">
                    <td>${item.barcode || '-'}</td>
                    <td>${item.name}</td>
                    <td>${item.category}</td>
                    <td class="text-center">${item.systemStock} ${item.unit}</td>
                    <td class="text-center">
                        <input type="number" class="form-input form-input-sm counted-input" 
                               data-id="${item.productId}" 
                               value="${item.countedStock !== null ? item.countedStock : ''}" 
                               min="0" step="1"
                               ${this.currentSession.status !== 'draft' ? 'readonly' : ''}>
                    </td>
                    <td class="text-center ${varianceClass}">${varianceText} ${item.unit}</td>
                    <td>
                        <input type="checkbox" class="noted-checkbox" data-id="${item.productId}" ${item.noted ? 'checked' : ''} ${this.currentSession.status !== 'draft' ? 'disabled' : ''}>
                    </td>
                </tr>
            `;
        }).join('');

        // Bind input events
        tbody.querySelectorAll('.counted-input').forEach(input => {
            input.addEventListener('change', (e) => this.updateCountedStock(e.target.dataset.id, parseInt(e.target.value) || 0));
            input.addEventListener('blur', (e) => this.updateCountedStock(e.target.dataset.id, parseInt(e.target.value) || 0));
        });

        tbody.querySelectorAll('.noted-checkbox').forEach(cb => {
            cb.addEventListener('change', (e) => this.toggleNoted(e.target.dataset.id, e.target.checked));
        });
    }

    updateCountedStock(productId, counted) {
        const item = this.opnameItems.find(i => i.productId === productId);
        if (!item) return;
        
        item.countedStock = counted;
        item.variance = counted - item.systemStock;
        this.renderSessionSummary();
    }

    toggleNoted(productId, noted) {
        const item = this.opnameItems.find(i => i.productId === productId);
        if (item) item.noted = noted;
    }

    filterItems(query) {
        this.renderItemsTable();
    }

    scanBarcode(barcode) {
        const item = this.opnameItems.find(i => i.barcode === barcode);
        const input = document.getElementById('opname-barcode');
        
        if (item) {
            // Focus on the counted input for this item
            const countedInput = document.querySelector(`.counted-input[data-id="${item.productId}"]`);
            if (countedInput) {
                countedInput.focus();
                countedInput.select();
                this.notification.success(`Ditemukan: ${item.name} (Stok sistem: ${item.systemStock})`);
            }
        } else {
            this.notification.error('Barcode tidak ditemukan');
        }
        input.value = '';
    }

    renderSessionSummary() {
        const container = document.getElementById('opname-summary');
        if (!container) return;

        const totalItems = this.opnameItems.length;
        const countedItems = this.opnameItems.filter(i => i.countedStock !== null).length;
        const varianceItems = this.opnameItems.filter(i => i.variance !== null && i.variance !== 0).length;
        const totalVariance = this.opnameItems.reduce((sum, i) => sum + (i.variance || 0), 0);
        const notedItems = this.opnameItems.filter(i => i.noted).length;

        container.innerHTML = `
            <div class="summary-grid">
                <div class="summary-card">
                    <div class="summary-label">Total Produk</div>
                    <div class="summary-value">${totalItems}</div>
                </div>
                <div class="summary-card">
                    <div class="summary-label">Sudah Dihitung</div>
                    <div class="summary-value">${countedItems}</div>
                </div>
                <div class="summary-card">
                    <div class="summary-label">Ada Variansi</div>
                    <div class="summary-value text-warning">${varianceItems}</div>
                </div>
                <div class="summary-card">
                    <div class="summary-label">Total Variansi</div>
                    <div class="summary-value ${totalVariance > 0 ? 'text-success' : totalVariance < 0 ? 'text-danger' : ''}">${totalVariance > 0 ? '+' : ''}${totalVariance}</div>
                </div>
                <div class="summary-card">
                    <div class="summary-label">Dicatat</div>
                    <div class="summary-value">${notedItems}</div>
                </div>
                <div class="summary-card">
                    <div class="summary-label">Progress</div>
                    <div class="summary-value">${totalItems > 0 ? Math.round((countedItems / totalItems) * 100) : 0}%</div>
                </div>
            </div>
        `;
    }

    renderSessionList() {
        const container = document.getElementById('session-list');
        if (!container) return;

        container.innerHTML = this.sessions.map(session => `
            <tr>
                <td>${session.id}</td>
                <td>${new Date(session.date).toLocaleDateString('id-ID')}</td>
                <td>${session.user}</td>
                <td><span class="badge bg-${this.getStatusColor(session.status)}">${this.getStatusLabel(session.status)}</span></td>
                <td class="text-center">${session.items}</td>
                <td class="text-center">${session.variances}</td>
                <td class="text-center ${session.totalVariance > 0 ? 'text-success' : session.totalVariance < 0 ? 'text-danger' : ''}">${session.totalVariance > 0 ? '+' : ''}${session.totalVariance}</td>
                <td>
                    <div class="btn-group">
                        ${session.status === 'draft' ? `
                            <button class="btn-icon opname-action-btn" data-action="continue" data-session="${session.id}" title="Lanjutkan"><i class="icon-play"></i></button>
                        ` : `
                            <button class="btn-icon opname-action-btn" data-action="view" data-session="${session.id}" title="Lihat"><i class="icon-eye"></i></button>
                        `}
                        <button class="btn-icon opname-action-btn" data-action="delete" data-session="${session.id}" title="Hapus"><i class="icon-trash"></i></button>
                    </div>
                </td>
            </tr>
        `).join('');

        // Re-bind events
        container.querySelectorAll('.opname-action-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const action = e.currentTarget.dataset.action;
                const sessionId = e.currentTarget.dataset.session;
                if (action === 'continue') this.continueSession(sessionId);
                if (action === 'view') this.viewSession(sessionId);
                if (action === 'delete') this.deleteSession(sessionId);
            });
        });
    }

    async saveDraft() {
        if (!this.currentSession) return;

        this.currentSession.items = this.opnameItems;
        this.currentSession.updatedAt = new Date().toISOString();

        try {
            await this.api.saveStockOpnameSession(this.currentSession);
            
            // Update local sessions list
            const idx = this.sessions.findIndex(s => s.id === this.currentSession.id);
            const summary = this.getSessionSummary();
            if (idx >= 0) {
                this.sessions[idx] = { ...this.currentSession, ...summary };
            } else {
                this.sessions.unshift({ ...this.currentSession, ...summary });
            }
            
            this.renderSessionList();
            this.notification.success('Draft disimpan');
        } catch (error) {
            this.notification.error('Gagal menyimpan draft');
        }
    }

    async completeSession() {
        if (!this.currentSession) return;

        const uncounted = this.opnameItems.filter(i => i.countedStock === null).length;
        if (uncounted > 0) {
            this.modal.confirm('Selesai Opname', `${uncounted} produk belum dihitung. Tetap selesai?`, async () => {
                await this.finalizeSession();
            });
        } else {
            await this.finalizeSession();
        }
    }

    async finalizeSession() {
        this.currentSession.status = 'completed';
        this.currentSession.completedAt = new Date().toISOString();
        this.currentSession.items = this.opnameItems;
        const summary = this.getSessionSummary();
        Object.assign(this.currentSession, summary);

        try {
            await this.api.completeStockOpnameSession(this.currentSession);
            
            // Apply stock adjustments
            for (const item of this.opnameItems) {
                if (item.variance !== null && item.variance !== 0) {
                    await this.api.adjustStock(item.productId, item.variance);
                    // Update local product stock
                    const product = this.products.find(p => p.id === item.productId);
                    if (product) product.stock = item.countedStock;
                }
            }

            // Update sessions list
            const idx = this.sessions.findIndex(s => s.id === this.currentSession.id);
            if (idx >= 0) {
                this.sessions[idx] = { ...this.currentSession };
            } else {
                this.sessions.unshift({ ...this.currentSession });
            }

            this.renderSessionList();
            this.renderSessionSummary();
            this.notification.success('Stock opname selesai. Stok diperbarui.');
            
            // Refresh inventory if available
            if (this.app.inventory) {
                this.app.inventory.products = this.products;
                this.app.inventory.renderTable();
            }
        } catch (error) {
            this.notification.error('Gagal menyelesaikan stock opname');
        }
    }

    getSessionSummary() {
        const items = this.opnameItems.length;
        const variances = this.opnameItems.filter(i => i.variance !== null && i.variance !== 0).length;
        const totalVariance = this.opnameItems.reduce((sum, i) => sum + (i.variance || 0), 0);
        return { items, variances, totalVariance };
    }

    exportVarianceReport() {
        if (!this.currentSession || this.currentSession.status !== 'completed') {
            this.notification.warning('Tidak ada sesi selesai untuk diekspor');
            return;
        }

        const varianceItems = this.opnameItems.filter(i => i.variance !== null && i.variance !== 0);
        if (varianceItems.length === 0) {
            this.notification.info('Tidak ada variansi untuk diekspor');
            return;
        }

        const data = varianceItems.map(item => ({
            'Produk': item.name,
            'Barcode': item.barcode || '',
            'Kategori': item.category,
            'Stok Sistem': item.systemStock,
            'Stok Fisik': item.countedStock,
            'Variansi': item.variance,
            'Satuan': item.unit,
            'Dicatat': item.noted ? 'Ya' : 'Tidak'
        }));

        this.app.export.toCSV(data, `variansi-${this.currentSession.id}`);
        this.notification.success('Laporan variansi diekspor');
    }

    getStatusColor(status) {
        const colors = { draft: 'secondary', in_progress: 'info', completed: 'success', cancelled: 'danger' };
        return colors[status] || 'secondary';
    }

    getStatusLabel(status) {
        const labels = { draft: 'Draft', in_progress: 'Berlangsung', completed: 'Selesai', cancelled: 'Dibatalkan' };
        return labels[status] || status;
    }

    generateSessionId() {
        return 'OPN' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 4).toUpperCase();
    }

    formatCurrency(amount) {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount);
    }

    async render(params, state) {
        return `
            <div class="stock-opname-page">
                <div class="page-header">
                    <h1>Stock Opname</h1>
                    <div class="header-actions">
                        <button class="btn btn-primary" id="new-opname-btn">
                            <i class="icon-plus"></i> Mulai Stock Opname
                        </button>
                    </div>
                </div>

                <div class="opname-layout">
                    <!-- Left: Current Session -->
                    <div class="opname-session">
                        <div class="card">
                            <div class="card-header">
                                <h3>Sesi Saat Ini</h3>
                            </div>
                            <div class="card-body" id="opname-session-info"></div>
                            
                            <div class="card-body">
                                <div class="search-bar">
                                    <input type="text" id="opname-search" class="form-input" placeholder="Cari produk...">
                                    <input type="text" id="opname-barcode" class="form-input" placeholder="Scan barcode..." style="width: 200px;">
                                </div>
                                
                                <div class="table-responsive" id="opname-items-table">
                                    <table class="table">
                                        <thead>
                                            <tr>
                                                <th>Barcode</th>
                                                <th>Produk</th>
                                                <th>Kategori</th>
                                                <th class="text-center">Stok Sistem</th>
                                                <th class="text-center">Stok Fisik</th>
                                                <th class="text-center">Variansi</th>
                                                <th class="text-center">Catat</th>
                                            </tr>
                                        </thead>
                                        <tbody id="opname-items-body"></tbody>
                                    </table>
                                </div>
                            </div>
                            
                            <div class="card-body" id="opname-summary"></div>
                            
                            <div class="card-footer">
                                <button class="btn btn-secondary" id="save-draft-btn"><i class="icon-save"></i> Simpan Draft</button>
                                <button class="btn btn-primary" id="complete-opname-btn"><i class="icon-check"></i> Selesai Opname</button>
                                <button class="btn btn-secondary" id="export-variance-btn"><i class="icon-download"></i> Ekspor Variansi</button>
                            </div>
                        </div>
                    </div>

                    <!-- Right: Session History -->
                    <div class="opname-history">
                        <div class="card">
                            <div class="card-header">
                                <h3>Riwayat Sesi</h3>
                            </div>
                            <div class="card-body p-0">
                                <div class="table-responsive">
                                    <table class="table table-hover">
                                        <thead>
                                            <tr>
                                                <th>ID Sesi</th>
                                                <th>Tanggal</th>
                                                <th>Petugas</th>
                                                <th>Status</th>
                                                <th class="text-center">Item</th>
                                                <th class="text-center">Variansi</th>
                                                <th class="text-center">Total Variansi</th>
                                                <th>Aksi</th>
                                            </tr>
                                        </thead>
                                        <tbody id="session-list"></tbody>
                                    </table>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;
    }
}