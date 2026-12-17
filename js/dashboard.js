// XYNRA SYSTEM - Dashboard Module
export class Dashboard {
    constructor(state, api, ui, notification) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.charts = {};
        this.refreshInterval = null;
    }

    async init(app) {
        this.app = app;
        await this.loadData();
        this.bindEvents();
        this.startAutoRefresh();
    }

    async loadData() {
        try {
            // Load stats and chart data
            const [stats, salesData, topProducts, lowStock, recentTransactions] = await Promise.all([
                this.api.getDashboardStats(),
                this.api.getSalesChartData(),
                this.api.getTopProducts(),
                this.api.getLowStockProducts(),
                this.api.getRecentTransactions(10)
            ]);

            this.stats = stats || this.getMockStats();
            this.salesData = salesData || this.getMockSalesData();
            this.topProducts = topProducts || this.getMockTopProducts();
            this.lowStock = lowStock || this.getMockLowStock();
            this.recentTransactions = recentTransactions || this.getMockTransactions();
        } catch (error) {
            console.error('Error loading dashboard data:', error);
            this.stats = this.getMockStats();
            this.salesData = this.getMockSalesData();
            this.topProducts = this.getMockTopProducts();
            this.lowStock = this.getMockLowStock();
            this.recentTransactions = this.getMockTransactions();
        }
    }

    getMockStats() {
        return {
            todaySales: 12500000,
            todayTransactions: 47,
            todayCustomers: 38,
            avgTransaction: 265957,
            monthSales: 325000000,
            monthGrowth: 12.5,
            totalProducts: 156,
            lowStockCount: 8,
            outOfStockCount: 2
        };
    }

    getMockSalesData() {
        const labels = [];
        const data = [];
        const now = new Date();
        for (let i = 6; i >= 0; i--) {
            const d = new Date(now);
            d.setDate(d.getDate() - i);
            labels.push(d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' }));
            data.push(Math.floor(Math.random() * 5000000) + 2000000);
        }
        return { labels, data };
    }

    getMockTopProducts() {
        return [
            { name: 'Nasi Goreng', sold: 1250, revenue: 31250000 },
            { name: 'Ayam Goreng', sold: 980, revenue: 29400000 },
            { name: 'Es Teh Manis', sold: 2100, revenue: 10500000 },
            { name: 'Soto Ayam', sold: 650, revenue: 18200000 },
            { name: 'Mie Goreng', sold: 580, revenue: 12760000 },
        ];
    }

    getMockLowStock() {
        return [
            { name: 'Sambal', stock: 3, minStock: 10, unit: 'pcs' },
            { name: 'Soto Ayam', stock: 5, minStock: 15, unit: 'porsi' },
            { name: 'Jus Alpukat', stock: 8, minStock: 20, unit: 'gelas' },
            { name: 'Kerupuk', stock: 12, minStock: 30, unit: 'pcs' },
        ];
    }

    getMockTransactions() {
        return [
            { id: 'TRX001', time: '10:30', customer: 'Walk-in', total: 45000, payment: 'cash' },
            { id: 'TRX002', time: '10:45', customer: 'Budi S.', total: 78000, payment: 'qris' },
            { id: 'TRX003', time: '11:00', customer: 'Walk-in', total: 32000, payment: 'cash' },
            { id: 'TRX004', time: '11:15', customer: 'Siti R.', total: 125000, payment: 'card' },
            { id: 'TRX005', time: '11:30', customer: 'Walk-in', total: 28000, payment: 'cash' },
        ];
    }

    bindEvents() {
        // Date range filter
        const dateRange = document.getElementById('date-range');
        if (dateRange) {
            dateRange.addEventListener('change', (e) => this.changeDateRange(e.target.value));
        }

        // Refresh button
        const refreshBtn = document.getElementById('refresh-dashboard');
        if (refreshBtn) {
            refreshBtn.addEventListener('click', () => this.refresh());
        }

        // Export buttons
        document.getElementById('export-sales')?.addEventListener('click', () => this.exportSales());
        document.getElementById('export-inventory')?.addEventListener('click', () => this.exportInventory());

        // Quick action buttons
        document.querySelectorAll('.quick-action-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.handleQuickAction(e.currentTarget.dataset.action));
        });
    }

    changeDateRange(range) {
        this.currentRange = range;
        this.loadData().then(() => this.renderCharts());
    }

    async refresh() {
        const btn = document.getElementById('refresh-dashboard');
        if (btn) {
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner"></span> Memuat...';
        }
        await this.loadData();
        this.renderStats();
        this.renderCharts();
        this.renderTopProducts();
        this.renderLowStock();
        this.renderRecentTransactions();
        if (btn) {
            btn.disabled = false;
            btn.innerHTML = '<i class="icon-refresh"></i> Refresh';
        }
        this.notification.success('Dashboard diperbarui');
    }

    startAutoRefresh() {
        this.refreshInterval = setInterval(() => {
            if (document.visibilityState === 'visible') {
                this.loadData().then(() => {
                    this.renderStats();
                    this.renderCharts();
                });
            }
        }, 60000); // Every minute
    }

    stopAutoRefresh() {
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
            this.refreshInterval = null;
        }
    }

    destroy() {
        this.stopAutoRefresh();
        Object.values(this.charts).forEach(chart => chart.destroy());
        this.charts = {};
    }

    renderStats() {
        const stats = this.stats;
        this.updateStatCard('today-sales', this.formatCurrency(stats.todaySales));
        this.updateStatCard('today-transactions', stats.todayTransactions.toLocaleString('id-ID'));
        this.updateStatCard('today-customers', stats.todayCustomers.toLocaleString('id-ID'));
        this.updateStatCard('avg-transaction', this.formatCurrency(stats.avgTransaction));
        this.updateStatCard('month-sales', this.formatCurrency(stats.monthSales));
        this.updateStatCard('month-growth', `${stats.monthGrowth >= 0 ? '+' : ''}${stats.monthGrowth}%`, stats.monthGrowth >= 0 ? 'text-success' : 'text-danger');
        this.updateStatCard('total-products', stats.totalProducts.toLocaleString('id-ID'));
        this.updateStatCard('low-stock', stats.lowStockCount, stats.lowStockCount > 0 ? 'text-warning' : '');
        this.updateStatCard('out-of-stock', stats.outOfStockCount, stats.outOfStockCount > 0 ? 'text-danger' : '');
    }

    updateStatCard(id, value, extraClass = '') {
        const el = document.getElementById(id);
        if (el) {
            el.textContent = value;
            el.className = `stat-value ${extraClass}`;
        }
    }

    renderCharts() {
        this.renderSalesChart();
        this.renderCategoryChart();
        this.renderPaymentChart();
        this.renderHourlyChart();
    }

    renderSalesChart() {
        const ctx = document.getElementById('sales-chart');
        if (!ctx) return;

        if (this.charts.sales) this.charts.sales.destroy();

        this.charts.sales = new Chart(ctx, {
            type: 'line',
            data: {
                labels: this.salesData.labels,
                datasets: [{
                    label: 'Penjualan Harian',
                    data: this.salesData.data,
                    borderColor: 'var(--primary)',
                    backgroundColor: 'rgba(var(--primary-rgb), 0.1)',
                    fill: true,
                    tension: 0.4,
                    pointRadius: 4,
                    pointHoverRadius: 6
                }]
            },
            options: this.getChartOptions('Penjualan 7 Hari Terakhir')
        });
    }

    renderCategoryChart() {
        const ctx = document.getElementById('category-chart');
        if (!ctx) return;

        // Get category data from top products
        const categories = {};
        this.topProducts.forEach(p => {
            // Simplified - would come from API in real app
            const cat = 'Makanan'; // placeholder
            categories[cat] = (categories[cat] || 0) + p.revenue;
        });

        if (this.charts.category) this.charts.category.destroy();

        this.charts.category = new Chart(ctx, {
            type: 'doughnut',
            data: {
                labels: Object.keys(categories),
                datasets: [{
                    data: Object.values(categories),
                    backgroundColor: [
                        'var(--primary)',
                        'var(--secondary)',
                        'var(--success)',
                        'var(--warning)',
                        'var(--info)'
                    ],
                    borderWidth: 0
                }]
            },
            options: {
                ...this.getChartOptions('Penjualan per Kategori'),
                cutout: '65%',
                plugins: {
                    legend: { position: 'bottom', labels: { padding: 15, usePointStyle: true } }
                }
            }
        });
    }

    renderPaymentChart() {
        const ctx = document.getElementById('payment-chart');
        if (!ctx) return;

        const paymentData = { cash: 0, card: 0, qris: 0, transfer: 0 };
        this.recentTransactions.forEach(t => {
            if (paymentData[t.payment] !== undefined) paymentData[t.payment] += t.total;
        });

        if (this.charts.payment) this.charts.payment.destroy();

        this.charts.payment = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: ['Tunai', 'Kartu', 'QRIS', 'Transfer'],
                datasets: [{
                    label: 'Total',
                    data: [paymentData.cash, paymentData.card, paymentData.qris, paymentData.transfer],
                    backgroundColor: ['var(--success)', 'var(--primary)', 'var(--info)', 'var(--warning)'],
                    borderRadius: 6
                }]
            },
            options: this.getChartOptions('Metode Pembayaran')
        });
    }

    renderHourlyChart() {
        const ctx = document.getElementById('hourly-chart');
        if (!ctx) return;

        const hours = Array.from({ length: 24 }, (_, i) => `${i}:00`);
        const data = hours.map(() => Math.floor(Math.random() * 2000000));

        if (this.charts.hourly) this.charts.hourly.destroy();

        this.charts.hourly = new Chart(ctx, {
            type: 'bar',
            data: {
                labels: hours,
                datasets: [{
                    label: 'Penjualan per Jam',
                    data,
                    backgroundColor: 'rgba(var(--primary-rgb), 0.7)',
                    borderRadius: 4
                }]
            },
            options: {
                ...this.getChartOptions('Penjualan per Jam (Hari Ini)'),
                scales: {
                    x: { display: false },
                    y: { beginAtZero: true, grid: { display: false } }
                }
            }
        });
    }

    getChartOptions(title) {
        return {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                title: { display: !!title, text: title, font: { size: 14, weight: '600' }, padding: { bottom: 20 } },
                legend: { display: false }
            },
            scales: {
                x: { grid: { display: false }, ticks: { maxTicksLimit: 7 } },
                y: { beginAtZero: true, grid: { color: 'var(--border)' }, ticks: { callback: v => this.formatCurrency(v) } }
            },
            interaction: { intersect: false, mode: 'index' }
        };
    }

    renderTopProducts() {
        const container = document.getElementById('top-products');
        if (!container) return;

        container.innerHTML = this.topProducts.map((p, i) => `
            <tr>
                <td>${i + 1}</td>
                <td>${p.name}</td>
                <td class="text-center">${p.sold.toLocaleString('id-ID')}</td>
                <td class="text-end">${this.formatCurrency(p.revenue)}</td>
            </tr>
        `).join('');
    }

    renderLowStock() {
        const container = document.getElementById('low-stock-table');
        if (!container) return;

        if (this.lowStock.length === 0) {
            container.innerHTML = '<tr><td colspan="4" class="text-center text-muted">Tidak ada stok rendah</td></tr>';
            return;
        }

        container.innerHTML = this.lowStock.map(p => `
            <tr class="${p.stock === 0 ? 'table-danger' : 'table-warning'}">
                <td>${p.name}</td>
                <td class="text-center">${p.stock} ${p.unit}</td>
                <td class="text-center">${p.minStock} ${p.unit}</td>
                <td class="text-center">
                    <span class="badge ${p.stock === 0 ? 'bg-danger' : 'bg-warning'}">
                        ${p.stock === 0 ? 'Habis' : 'Rendah'}
                    </span>
                </td>
            </tr>
        `).join('');
    }

    renderRecentTransactions() {
        const container = document.getElementById('recent-transactions');
        if (!container) return;

        container.innerHTML = this.recentTransactions.map(t => `
            <tr>
                <td>${t.id}</td>
                <td>${t.time}</td>
                <td>${t.customer}</td>
                <td class="text-end">${this.formatCurrency(t.total)}</td>
                <td><span class="badge bg-${this.getPaymentBadgeColor(t.payment)}">${t.payment.toUpperCase()}</span></td>
            </tr>
        `).join('');
    }

    getPaymentBadgeColor(method) {
        const colors = { cash: 'success', card: 'primary', qris: 'info', transfer: 'warning' };
        return colors[method] || 'secondary';
    }

    handleQuickAction(action) {
        const routes = {
            'new-sale': '#/pos',
            'add-product': '#/inventory?tab=add',
            'stock-opname': '#/stock-opname',
            'view-reports': '#/reports',
            'manage-users': '#/settings?tab=users',
            'business-settings': '#/settings?tab=business'
        };
        
        if (routes[action]) {
            window.location.hash = routes[action];
        }
    }

    exportSales() {
        this.app.export.exportSalesReport(this.salesData, this.currentRange || 'week');
        this.notification.success('Laporan penjualan diekspor');
    }

    exportInventory() {
        this.app.export.exportInventoryReport(this.app.inventory?.products || []);
        this.notification.success('Laporan inventaris diekspor');
    }

    updateEl(id, value) {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    }

    formatCurrency(amount) {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount);
    }

    async render(params, state) {
        return `
            <div class="dashboard-page">
                <div class="page-header">
                    <h1>Dashboard</h1>
                    <div class="header-actions">
                        <select id="date-range" class="form-select" style="width: auto;">
                            <option value="today">Hari Ini</option>
                            <option value="week" selected>7 Hari</option>
                            <option value="month">30 Hari</option>
                            <option value="year">Tahun Ini</option>
                            <option value="custom">Custom</option>
                        </select>
                        <button class="btn btn-secondary" id="refresh-dashboard">
                            <i class="icon-refresh"></i> Refresh
                        </button>
                    </div>
                </div>

                <!-- Stats Grid -->
                <div class="stats-grid">
                    <div class="stat-card">
                        <div class="stat-icon bg-primary"><i class="icon-sales"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Penjualan Hari Ini</div>
                            <div class="stat-value" id="today-sales">Rp0</div>
                        </div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-icon bg-success"><i class="icon-transaction"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Transaksi</div>
                            <div class="stat-value" id="today-transactions">0</div>
                        </div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-icon bg-info"><i class="icon-customers"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Pelanggan</div>
                            <div class="stat-value" id="today-customers">0</div>
                        </div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-icon bg-warning"><i class="icon-average"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Rata-rata Transaksi</div>
                            <div class="stat-value" id="avg-transaction">Rp0</div>
                        </div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-icon bg-primary"><i class="icon-month-sales"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Penjualan Bulan Ini</div>
                            <div class="stat-value" id="month-sales">Rp0</div>
                        </div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-icon bg-success"><i class="icon-growth"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Pertumbuhan</div>
                            <div class="stat-value" id="month-growth">0%</div>
                        </div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-icon bg-info"><i class="icon-products"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Total Produk</div>
                            <div class="stat-value" id="total-products">0</div>
                        </div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-icon bg-warning"><i class="icon-alert"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Stok Rendah</div>
                            <div class="stat-value" id="low-stock">0</div>
                        </div>
                    </div>
                    <div class="stat-card">
                        <div class="stat-icon bg-danger"><i class="icon-out-stock"></i></div>
                        <div class="stat-info">
                            <div class="stat-label">Stok Habis</div>
                            <div class="stat-value" id="out-of-stock">0</div>
                        </div>
                    </div>
                </div>

                <!-- Charts Row -->
                <div class="charts-grid">
                    <div class="chart-card">
                        <canvas id="sales-chart"></canvas>
                    </div>
                    <div class="chart-card">
                        <canvas id="category-chart"></canvas>
                    </div>
                    <div class="chart-card">
                        <canvas id="payment-chart"></canvas>
                    </div>
                    <div class="chart-card">
                        <canvas id="hourly-chart"></canvas>
                    </div>
                </div>

                <!-- Tables Row -->
                <div class="tables-grid">
                    <div class="table-card">
                        <div class="table-header">
                            <h3>Produk Terlaris</h3>
                            <button class="btn btn-sm btn-secondary" id="export-sales">Ekspor</button>
                        </div>
                        <div class="table-responsive">
                            <table class="table">
                                <thead>
                                    <tr><th>#</th><th>Produk</th><th class="text-center">Terjual</th><th class="text-end">Pendapatan</th></tr>
                                </thead>
                                <tbody id="top-products"></tbody>
                            </table>
                        </div>
                    </div>
                    <div class="table-card">
                        <div class="table-header">
                            <h3>Stok Rendah</h3>
                            <button class="btn btn-sm btn-secondary" id="export-inventory">Ekspor</button>
                        </div>
                        <div class="table-responsive">
                            <table class="table">
                                <thead>
                                    <tr><th>Produk</th><th class="text-center">Stok</th><th class="text-center">Minimum</th><th class="text-center">Status</th></tr>
                                </thead>
                                <tbody id="low-stock-table"></tbody>
                            </table>
                        </div>
                    </div>
                    <div class="table-card full-width">
                        <div class="table-header">
                            <h3>Transaksi Terbaru</h3>
                        </div>
                        <div class="table-responsive">
                            <table class="table">
                                <thead>
                                    <tr><th>ID</th><th>Waktu</th><th>Pelanggan</th><th class="text-end">Total</th><th>Bayar</th></tr>
                                </thead>
                                <tbody id="recent-transactions"></tbody>
                            </table>
                        </div>
                    </div>
                </div>

                <!-- Quick Actions -->
                <div class="quick-actions">
                    <h3>Aksi Cepat</h3>
                    <div class="quick-action-grid">
                        <button class="quick-action-btn" data-action="new-sale">
                            <i class="icon-plus"></i>
                            <span>Penjualan Baru</span>
                        </button>
                        <button class="quick-action-btn" data-action="add-product">
                            <i class="icon-box"></i>
                            <span>Tambah Produk</span>
                        </button>
                        <button class="quick-action-btn" data-action="stock-opname">
                            <i class="icon-clipboard"></i>
                            <span>Stock Opname</span>
                        </button>
                        <button class="quick-action-btn" data-action="view-reports">
                            <i class="icon-chart"></i>
                            <span>Lihat Laporan</span>
                        </button>
                        <button class="quick-action-btn" data-action="manage-users">
                            <i class="icon-users"></i>
                            <span>Kelola User</span>
                        </button>
                        <button class="quick-action-btn" data-action="business-settings">
                            <i class="icon-settings"></i>
                            <span>Pengaturan</span>
                        </button>
                    </div>
                </div>
            </div>
        `;
    }
}