// XYNRA SYSTEM - Reports Module
export class Reports {
    constructor(state, api, ui, notification) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.reportType = 'sales';
        this.dateRange = { start: null, end: null };
        this.filters = { category: '', payment: '', user: '' };
        this.data = [];
        this.filterCategories = [];
        this.filterUsers = [];
        this.businessInsights = {
            salesTrend: 'stable',
            topProduct: null,
            bestCategory: null,
            totalRevenue: 0,
            totalProfit: 0,
            avgTransaction: 0,
            growthRate: 0
        };
    }

    async init(app) {
        this.app = app;
        this.bindEvents();
        await this.loadFilterOptions();
        document.querySelectorAll('.report-tab').forEach(tab => {
            tab.classList.toggle('active', tab.dataset.report === this.reportType);
        });
        await this.loadReport(this.reportType);
    }

    async loadFilterOptions() {
        try {
            const [categories, users] = await Promise.all([
                this.api.getCategories().catch(() => []),
                this.api.getUsers().catch(() => [])
            ]);
            this.filterCategories = Array.isArray(categories)
                ? categories.filter(c => c && c.id !== 'all' && c.name !== 'Semua')
                : [];
            this.filterUsers = Array.isArray(users) ? users.filter(u => u && u.active !== false) : [];
        } catch (_) {
            this.filterCategories = [];
            this.filterUsers = [];
        }
    }

    loadBusinessInsights() {
        try {
            if (!this.data || this.data.length === 0) {
                this.businessInsights = {
                    salesTrend: 'stable',
                    topProduct: null,
                    bestCategory: null,
                    totalRevenue: 0,
                    totalProfit: 0,
                    avgTransaction: 0,
                    growthRate: 0
                };
                return;
            }
            const records = this.data;

            // Calculate total revenue and profit
            const totalRevenue = records.reduce((sum, r) => sum + (Number(r.revenue || r.total || 0) || 0), 0);
            let totalProfit = 0;

            if (this.reportType === 'profit' || this.reportType === 'products') {
                totalProfit = records.reduce((sum, r) => sum + (Number(r.profit || 0) || 0), 0);
            }

            // Calculate average transaction
            const totalTransactions = records.reduce((sum, r) => sum + (Number(r.transactions || r.count || 1) || 0), 0);
            const avgTransaction = totalTransactions > 0 ? totalRevenue / totalTransactions : 0;

            // Determine sales trend (compare first half vs second half)
            let salesTrend = 'stable';
            if (records.length >= 4) {
                const mid = Math.floor(records.length / 2);
                const firstHalf = records.slice(0, mid).reduce((sum, r) => sum + (Number(r.revenue || r.total || 0) || 0), 0);
                const secondHalf = records.slice(mid).reduce((sum, r) => sum + (Number(r.revenue || r.total || 0) || 0), 0);
                if (secondHalf > firstHalf * 1.05) salesTrend = 'increasing';
                else if (firstHalf > secondHalf * 1.05) salesTrend = 'decreasing';
            }

            // Find top product
            let topProduct = null;
            if (this.reportType === 'products' && records.length > 0) {
                const productMap = new Map();
                records.forEach(r => {
                    const name = r.name || r.product || 'Unknown';
                    if (!productMap.has(name)) productMap.set(name, { revenue: 0, sold: 0, profit: 0 });
                    const p = productMap.get(name);
                    p.revenue += Number(r.revenue || 0) || 0;
                    p.sold += Number(r.sold || 0) || 0;
                    p.profit += Number(r.profit || 0) || 0;
                });
                topProduct = Array.from(productMap.entries())
                    .sort((a, b) => b[1].revenue - a[1].revenue)[0];
                if (topProduct) topProduct = { name: topProduct[0], revenue: topProduct[1].revenue };
            }

            // Find best category
            let bestCategory = null;
            if (this.reportType === 'sales' && records.length > 0) {
                const categoryMap = new Map();
                records.forEach(r => {
                    const cat = r.category || 'Unknown';
                    if (!categoryMap.has(cat)) categoryMap.set(cat, { revenue: 0, count: 0 });
                    const c = categoryMap.get(cat);
                    c.revenue += Number(r.revenue || 0) || 0;
                    c.count += 1;
                });
                bestCategory = Array.from(categoryMap.entries())
                    .sort((a, b) => b[1].revenue - a[1].revenue)[0];
                if (bestCategory) bestCategory = { name: bestCategory[0], revenue: bestCategory[1].revenue };
            }

            // Calculate growth rate compared to previous period
            let growthRate = 0;
            if (records.length >= 2) {
                const latest = records[records.length - 1];
                const previous = records[records.length - 2];
                const latestRev = Number(latest.revenue || latest.total || 0) || 0;
                const prevRev = Number(previous.revenue || previous.total || 0) || 0;
                if (prevRev > 0) growthRate = ((latestRev - prevRev) / prevRev) * 100;
            }

            this.businessInsights = {
                salesTrend,
                topProduct,
                bestCategory,
                totalRevenue,
                totalProfit,
                avgTransaction,
                growthRate: Number(growthRate.toFixed(1))
            };
        } catch (_) {
            this.businessInsights = {
                salesTrend: 'stable',
                topProduct: null,
                bestCategory: null,
                totalRevenue: 0,
                totalProfit: 0,
                avgTransaction: 0,
                growthRate: 0
            };
        }
    }

    bindEvents() {
        document.querySelectorAll('.report-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchReport(tab.dataset.report));
        });

        document.getElementById('report-date-start')?.addEventListener('change', (e) => {
            this.dateRange.start = e.target.value;
        });
        document.getElementById('report-date-end')?.addEventListener('change', (e) => {
            this.dateRange.end = e.target.value;
        });

        document.querySelectorAll('.quick-date-btn').forEach(btn => {
            btn.addEventListener('click', () => this.setQuickDate(btn.dataset.range));
        });

        document.getElementById('category-filter')?.addEventListener('change', (e) => {
            this.filters.category = e.target.value;
            this.refreshReport();
        });
        document.getElementById('payment-filter')?.addEventListener('change', (e) => {
            this.filters.payment = e.target.value;
            this.refreshReport();
        });
        document.getElementById('user-filter')?.addEventListener('change', (e) => {
            this.filters.user = e.target.value;
            this.refreshReport();
        });

        document.getElementById('generate-report')?.addEventListener('click', () => this.refreshReport());

        document.getElementById('export-csv')?.addEventListener('click', () => this.export('csv'));
        document.getElementById('export-excel')?.addEventListener('click', () => this.export('excel'));
        document.getElementById('export-pdf')?.addEventListener('click', () => this.export('pdf'));
        document.getElementById('print-report')?.addEventListener('click', () => this.printReport());
    }

    setQuickDate(range) {
        const end = new Date();
        const start = new Date();

        switch (range) {
            case 'today':
                break;
            case 'yesterday':
                start.setDate(start.getDate() - 1);
                end.setDate(end.getDate() - 1);
                break;
            case 'week':
                start.setDate(start.getDate() - 7);
                break;
            case 'month':
                start.setMonth(start.getMonth() - 1);
                break;
            case 'quarter':
                start.setMonth(start.getMonth() - 3);
                break;
            case 'year':
                start.setFullYear(start.getFullYear() - 1);
                break;
        }

        this.dateRange.start = start.toISOString().split('T')[0];
        this.dateRange.end = end.toISOString().split('T')[0];

        const startEl = document.getElementById('report-date-start');
        const endEl = document.getElementById('report-date-end');
        if (startEl) startEl.value = this.dateRange.start;
        if (endEl) endEl.value = this.dateRange.end;

        this.refreshReport();
    }

    async switchReport(type) {
        this.reportType = type;
        document.querySelectorAll('.report-tab').forEach(tab => {
            tab.classList.toggle('active', tab.dataset.report === type);
        });
        await this.loadReport(type);
    }

    async loadReport(type = this.reportType) {
        try {
            const rangeParams = {};
            if (this.dateRange?.start) rangeParams.start = this.dateRange.start;
            if (this.dateRange?.end) rangeParams.end = this.dateRange.end;
            const filterParams = {};
            if (this.filters?.category) filterParams.category = this.filters.category;
            if (this.filters?.payment) filterParams.payment = this.filters.payment;
            if (this.filters?.user) filterParams.user = this.filters.user;
            const params = { ...rangeParams, ...filterParams };

            let data;
            switch (type) {
                case 'sales':
                    data = await this.api.getSalesReport(params);
                    break;
                case 'products':
                    data = await this.api.getProductReport(params);
                    break;
                case 'inventory':
                    data = await this.api.getInventoryReport(params);
                    break;
                case 'customers':
                    data = await this.api.getCustomerReport(params);
                    break;
                case 'payments':
                    data = await this.api.getPaymentReport(params);
                    break;
                case 'profit':
                    data = await this.api.getProfitReport(params);
                    break;
                case 'shift':
                    data = await this.api.getShiftReport(params);
                    break;
                default:
                    data = [];
            }
            this.data = Array.isArray(data) ? data : this.getMockData(type);
            try { this.loadBusinessInsights(); } catch (_) {}
            this.renderReport(type);
            this.populateFilters();
        } catch (error) {
            console.error('Error loading report:', error);
            this.data = this.getMockData(type);
            try { this.loadBusinessInsights(); } catch (_) {}
            this.renderReport(type);
            this.populateFilters();
        }
    }

    populateFilters() {
        const catSelect = document.getElementById('category-filter');
        if (catSelect) {
            const categories = this.filterCategories?.length
                ? this.filterCategories
                : (this.app?.modules?.inventory?.categories || []);
            const current = this.filters.category || '';
            catSelect.innerHTML = '<option value="">Semua</option>' +
                categories.filter(c => c.id !== 'all').map(c => `<option value="${this.escapeAttr(c.id)}">${this.escapeHtml(c.name)}</option>`).join('');
            catSelect.value = current;
        }

        const userSelect = document.getElementById('user-filter');
        if (userSelect) {
            const users = this.filterUsers?.length
                ? this.filterUsers
                : (this.app?.modules?.settings?.users || []);
            const current = this.filters.user || '';
            userSelect.innerHTML = '<option value="">Semua</option>' +
                users.map(u => `<option value="${this.escapeAttr(u.id)}">${this.escapeHtml(u.name)}</option>`).join('');
            userSelect.value = current;
        }
    }

    getMockData(type) {
        switch (type) {
            case 'sales':
                return this.getMockSalesData();
            case 'products':
                return this.getMockProductData();
            case 'inventory':
                return this.getMockInventoryData();
            case 'customers':
                return this.getMockCustomerData();
            case 'payments':
                return this.getMockPaymentData();
            case 'profit':
                return this.getMockProfitData();
            case 'shift':
                return this.getMockShiftData();
            default:
                return [];
        }
    }

    getMockSalesData() {
        return [
            { date: '2024-01-15', transactions: 45, revenue: 12500000, avg: 277778, cash: 5000000, card: 3000000, qris: 3500000, transfer: 1000000 },
            { date: '2024-01-16', transactions: 52, revenue: 14200000, avg: 273077, cash: 6000000, card: 3500000, qris: 3700000, transfer: 1000000 },
            { date: '2024-01-17', transactions: 38, revenue: 10800000, avg: 284211, cash: 4500000, card: 2800000, qris: 2500000, transfer: 1000000 },
        ];
    }

    getMockProductData() {
        return [
            { name: 'Nasi Goreng', category: 'Makanan', sold: 1250, revenue: 31250000, cost: 18750000, profit: 12500000, margin: 40 },
            { name: 'Ayam Goreng', category: 'Makanan', sold: 980, revenue: 29400000, cost: 17640000, profit: 11760000, margin: 40 },
            { name: 'Es Teh Manis', category: 'Minuman', sold: 2100, revenue: 10500000, cost: 4200000, profit: 6300000, margin: 60 },
            { name: 'Soto Ayam', category: 'Makanan', sold: 650, revenue: 18200000, cost: 10400000, profit: 7800000, margin: 43 },
            { name: 'Mie Goreng', category: 'Makanan', sold: 580, revenue: 12760000, cost: 6960000, profit: 5800000, margin: 45 },
        ];
    }

    getMockInventoryData() {
        return [
            { name: 'Nasi Goreng', category: 'Makanan', stock: 50, minStock: 10, unit: 'porsi', value: 1250000, status: 'OK' },
            { name: 'Ayam Goreng', category: 'Makanan', stock: 30, minStock: 5, unit: 'porsi', value: 900000, status: 'OK' },
            { name: 'Sambal', category: 'Snack', stock: 3, minStock: 10, unit: 'pcs', value: 6000, status: 'LOW' },
            { name: 'Soto Ayam', category: 'Makanan', stock: 5, minStock: 15, unit: 'porsi', value: 140000, status: 'LOW' },
            { name: 'Jus Alpukat', category: 'Minuman', stock: 8, minStock: 20, unit: 'gelas', value: 120000, status: 'LOW' },
        ];
    }

    getMockCustomerData() {
        return [
            { name: 'Budi Santoso', phone: '081234567890', visits: 45, totalSpent: 1250000, lastVisit: '2024-01-15', avgBasket: 27778 },
            { name: 'Siti Rahayu', phone: '081234567891', visits: 32, totalSpent: 980000, lastVisit: '2024-01-14', avgBasket: 30625 },
            { name: 'Ahmad Wijaya', phone: '081234567892', visits: 28, totalSpent: 850000, lastVisit: '2024-01-13', avgBasket: 30357 },
        ];
    }

    getMockPaymentData() {
        return [
            { method: 'Tunai', count: 1250, amount: 35000000, percentage: 45 },
            { method: 'Kartu', count: 680, amount: 22000000, percentage: 28 },
            { method: 'QRIS', count: 720, amount: 18000000, percentage: 23 },
            { method: 'Transfer', count: 150, amount: 3000000, percentage: 4 },
        ];
    }

    getMockProfitData() {
        return [
            { period: '2024-01-15', revenue: 12500000, cogs: 7200000, grossProfit: 5300000, expenses: 1200000, netProfit: 4100000, margin: 32.8 },
            { period: '2024-01-16', revenue: 14200000, cogs: 8100000, grossProfit: 6100000, expenses: 1300000, netProfit: 4800000, margin: 33.8 },
            { period: '2024-01-17', revenue: 10800000, cogs: 6200000, grossProfit: 4600000, expenses: 1100000, netProfit: 3500000, margin: 32.4 },
        ];
    }

    getMockShiftData() {
        return [
            { shift: 'Pagi (06:00-14:00)', user: 'Budi', opened: '06:00', closed: '14:05', sales: 5200000, transactions: 22, cash: 2800000, expectedCash: 2800000, variance: 0 },
            { shift: 'Siang (14:00-22:00)', user: 'Siti', opened: '14:00', closed: '22:10', sales: 7800000, transactions: 35, cash: 4200000, expectedCash: 4200000, variance: 0 },
            { shift: 'Malam (22:00-06:00)', user: 'Ahmad', opened: '22:00', closed: '06:15', sales: 3500000, transactions: 18, cash: 1800000, expectedCash: 1800000, variance: 0 },
        ];
    }

    refreshReport() {
        this.loadReport(this.reportType);
    }

    renderReport(type) {
        const container = document.getElementById('report-content');
        if (!container) return;

        switch (type) {
            case 'sales':
                container.innerHTML = this.renderSalesReport();
                break;
            case 'products':
                container.innerHTML = this.renderProductReport();
                break;
            case 'inventory':
                container.innerHTML = this.renderInventoryReport();
                break;
            case 'customers':
                container.innerHTML = this.renderCustomerReport();
                break;
            case 'payments':
                container.innerHTML = this.renderPaymentReport();
                break;
            case 'profit':
                container.innerHTML = this.renderProfitReport();
                break;
            case 'shift':
                container.innerHTML = this.renderShiftReport();
                break;
        }

        this.renderSummaryCards(type);
    }

    renderSummaryCards(type) {
        const summaryEl = document.getElementById('report-summary');
        if (!summaryEl) return;

        let html = '';
        switch (type) {
            case 'sales': {
                const totalRevenue = this.data.reduce((sum, d) => sum + Number(d.revenue || 0), 0);
                const totalTrans = this.data.reduce((sum, d) => sum + Number(d.transactions || 0), 0);
                const avgTrans = totalTrans > 0 ? totalRevenue / totalTrans : 0;
                html = `
                    <div class="summary-card"><div class="summary-label">Total Penjualan</div><div class="summary-value">${this.formatCurrency(totalRevenue)}</div></div>
                    <div class="summary-card"><div class="summary-label">Total Transaksi</div><div class="summary-value">${totalTrans.toLocaleString('id-ID')}</div></div>
                    <div class="summary-card"><div class="summary-label">Rata-rata Transaksi</div><div class="summary-value">${this.formatCurrency(avgTrans)}</div></div>
                `;
                break;
            }
            case 'products': {
                const totalSold = this.data.reduce((sum, d) => sum + Number(d.sold || 0), 0);
                const totalRev = this.data.reduce((sum, d) => sum + Number(d.revenue || 0), 0);
                const totalProf = this.data.reduce((sum, d) => sum + Number(d.profit || 0), 0);
                html = `
                    <div class="summary-card"><div class="summary-label">Total Terjual</div><div class="summary-value">${totalSold.toLocaleString('id-ID')}</div></div>
                    <div class="summary-card"><div class="summary-label">Total Pendapatan</div><div class="summary-value">${this.formatCurrency(totalRev)}</div></div>
                    <div class="summary-card"><div class="summary-label">Total Keuntungan</div><div class="summary-value">${this.formatCurrency(totalProf)}</div></div>
                `;
                break;
            }
            case 'inventory': {
                const totalValue = this.data.reduce((sum, d) => sum + Number(d.value || 0), 0);
                const lowCount = this.data.filter(d => d.status === 'LOW').length;
                const outCount = this.data.filter(d => d.status === 'OUT').length;
                html = `
                    <div class="summary-card"><div class="summary-label">Nilai Inventaris</div><div class="summary-value">${this.formatCurrency(totalValue)}</div></div>
                    <div class="summary-card"><div class="summary-label">Stok Rendah</div><div class="summary-value text-warning">${lowCount}</div></div>
                    <div class="summary-card"><div class="summary-label">Stok Habis</div><div class="summary-value text-danger">${outCount}</div></div>
                `;
                break;
            }
        }
        summaryEl.innerHTML = html;
    }

    renderSalesReport() {
        const insights = this.businessInsights;
        const trendClass = insights.salesTrend === 'increasing' ? 'positive' :
                          insights.salesTrend === 'decreasing' ? 'negative' : 'stable';

        let insightsHtml = '';
        if (insights.totalRevenue > 0) {
            insightsHtml = `
                <div class="report-insights">
                    <div class="summary-card ${trendClass}">
                        <div class="summary-card-header">
                            <span class="summary-card-icon">
                                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h2v4H3V3zm4 0h2v4H7V3zm4 0h2v4h-7V3zm4 0h2v4h-11V3zM3 15h2v4H3v-4zm4 0h2v4H7v-4zm4 0h2v4h-7v-4zm4 0h2v4h-11v-4zM3 21h2v4H3v-4zm4 0h2v4H7v-4zm4 0h2v4h-7v-4zm4 0h2v4h-11v-4z"/></svg>
                            </span>
                            <strong>Insights Bisnis</strong>
                        </div>
                        <div class="summary-card-trend ${trendClass}">
                            <span>Tren Penjualan: <strong>${insights.salesTrend}</strong></span>
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <div class="text-xs text-muted">${this.formatCurrency(insights.totalRevenue)}</div>
                                <div>Total Pendapatan</div>
                            </div>
                            <div>
                                <div class="text-xs text-muted">${this.formatCurrency(insights.totalProfit || 0)}</div>
                                <div>Total Laba</div>
                            </div>
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <div class="text-xs text-muted">${this.formatCurrency(insights.avgTransaction)}</div>
                                <div>Rata-rata Transaksi</div>
                            </div>
                            <div>
                                <div class="${insights.growthRate > 0 ? 'text-success' : insights.growthRate < 0 ? 'text-error' : 'text-muted'} small">
                                    ${insights.growthRate > 0 ? '+' : ''}${insights.growthRate}%
                                </div>
                                <div>Growth Rate</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        return `
            ${insightsHtml}
            <div class="table-responsive">
                <table class="table table-reports">
                    <thead>
                        <tr>
                            <th>Tanggal</th>
                            <th class="text-center">Transaksi</th>
                            <th class="text-end">Pendapatan</th>
                            <th class="text-end">Rata-rata</th>
                            <th class="text-end">Tunai</th>
                            <th class="text-end">Kartu</th>
                            <th class="text-end">QRIS</th>
                            <th class="text-end">Transfer</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${this.data.map(d => `
                            <tr>
                                <td>${new Date(d.date).toLocaleDateString('id-ID')}</td>
                                <td class="text-center">${d.transactions}</td>
                                <td class="text-end">${this.formatCurrency(d.revenue)}</td>
                                <td class="text-end">${this.formatCurrency(d.avg)}</td>
                                <td class="text-end">${this.formatCurrency(d.cash)}</td>
                                <td class="text-end">${this.formatCurrency(d.card)}</td>
                                <td class="text-end">${this.formatCurrency(d.qris)}</td>
                                <td class="text-end">${this.formatCurrency(d.transfer)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    renderProductReport() {
        const insights = this.businessInsights;

        let insightsHtml = '';
        if (insights.topProduct) {
            insightsHtml = `
                <div class="report-insights">
                    <div class="summary-card">
                        <div class="summary-card-header">
                            <span class="summary-card-icon">
                                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h2v4H3V3zm4 0h2v4H7V3zm4 0h2v4H11V3zm4 0h2v4h-15V3zm2-4v2h14v-2H5zm4 8v2h12v-2H9zm2-4v2h6v-2H13zm0 4v2h4v-2H15zm-6 8v2h2v-2h-2zm6 8v2h2v-2h-2zm2-4v2h2v-2h-2zm6 8h2v4h-2V11zm4 0h2v4h-2V11zm2-4v2h2v-2h-2zm6-4v2h2v-2h-2zm4 8h2v4h-2V13z"/></svg>
                            </span>
                            <strong>Produk Terlaris</strong>
                        </div>
                        <div class="text-center">
                            <div class="text-2xl font-bold">${this.formatCurrency(insights.topProduct.revenue)}</div>
                            <div class="text-sm text-muted">${insights.topProduct.name}</div>
                        </div>
                    </div>
                </div>
            `;
        }

        return `
            ${insightsHtml}
            <div class="table-responsive">
                <table class="table table-reports">
                    <thead>
                        <tr>
                            <th>Produk</th>
                            <th>Kategori</th>
                            <th class="text-center">Terjual</th>
                            <th class="text-end">Pendapatan</th>
                            <th class="text-end">HPP</th>
                            <th class="text-end">Keuntungan</th>
                            <th class="text-center">Margin</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${this.data.map(d => `
                            <tr class="${d.margin > 50 ? 'table-success' : d.margin > 30 ? 'table-warning' : 'table-danger'}">
                                <td>${d.name}</td>
                                <td>${d.category}</td>
                                <td class="text-center">${Number(d.sold || 0).toLocaleString('id-ID')}</td>
                                <td class="text-end">${this.formatCurrency(d.revenue)}</td>
                                <td class="text-end">${this.formatCurrency(d.cost)}</td>
                                <td class="text-end">${this.formatCurrency(d.profit)}</td>
                                <td class="text-center">${d.margin}%</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    renderInventoryReport() {
        const insights = this.businessInsights;

        let insightsHtml = '';
        if (insights.totalRevenue !== undefined) {
            const totalValue = this.data.reduce((sum, d) => sum + Number(d.value || 0) || 0, 0);
            const lowCount = this.data.filter(d => d.status === 'LOW').length;
            insightsHtml = `
                <div class="report-insights">
                    <div class="summary-card">
                        <div class="summary-card-header">
                            <span class="summary-card-icon">
                                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h2v4H3V3zm4 0h2v4H7V3zm4 0h2v4H11V3zm4 0h2v4h-15V3zm2-4v2h14v-2H5zm4 8v2h12v-2H9zm2-4v2h6v-2H13zm0 4v2h4v-2H15zm-6 8v2h2v-2h-2zm6 8v2h2v-2h-2zm2-4v2h2v-2h-2zm6 8h2v4h-2V11zm4 0h2v4h-2V11zm2-4v2h2v-2h-2zm6-4v2h2v-2h-2zm4 8h2v4h-2V13z"/></svg>
                            </span>
                            <strong>Inventaris</strong>
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <div class="text-xs text-muted">${this.formatCurrency(totalValue)}</div>
                                <div>Nilai Persediaan</div>
                            </div>
                            <div>
                                <div class="text-warning small">${lowCount}</div>
                                <div>Stok Rendah</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        return `
            ${insightsHtml}
            <div class="table-responsive">
                <table class="table table-reports">
                    <thead>
                        <tr>
                            <th>Produk</th>
                            <th>Kategori</th>
                            <th class="text-center">Stok</th>
                            <th class="text-center">Min</th>
                            <th>Satuan</th>
                            <th class="text-end">Nilai</th>
                            <th class="text-center">Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${this.data.map(d => {
                            const statusClass = d.status === 'LOW' ? 'table-warning' : d.status === 'OUT' ? 'table-danger' : '';
                            return `
                                <tr class="${statusClass}">
                                    <td>${d.name}</td>
                                    <td>${d.category}</td>
                                    <td class="text-center">${d.stock}</td>
                                    <td class="text-center">${d.minStock}</td>
                                    <td>${d.unit}</td>
                                    <td class="text-end">${this.formatCurrency(d.value)}</td>
                                    <td class="text-center">
                                        <span class="badge bg-${d.status === 'LOW' ? 'warning' : d.status === 'OUT' ? 'danger' : 'success'}">${d.status}</span>
                                    </td>
                                </tr>
                            `;
                        }).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    renderCustomerReport() {
        const insights = this.businessInsights;

        let insightsHtml = '';
        if (insights.totalRevenue !== undefined) {
            const totalRev = this.data.reduce((sum, d) => sum + Number(d.totalSpent || d.revenue || 0) || 0, 0);
            const avgBasket = insights.avgTransaction || 0;
            insightsHtml = `
                <div class="report-insights">
                    <div class="summary-card">
                        <div class="summary-card-header">
                            <span class="summary-card-icon">
                                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h2v4H3V3zm4 0h2v4H7V3zm4 0h2v4H11V3zm4 0h2v4h-15V3zm2-4v2h14v-2H5zm4 8v2h12v-2H9zm2-4v2h6v-2H13zm0 4v2h4v-2H15zm-6 8v2h2v-2h-2zm6 8v2h2v-2h-2zm2-4v2h2v-2h-2zm6 8h2v4h-2V11zm4 0h2v4h-2V11zm2-4v2h2v-2h-2zm6-4v2h2v-2h-2zm4 8h2v4h-2V13z"/></svg>
                            </span>
                            <strong>Insights Pelanggan</strong>
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <div class="text-xs text-muted">${this.formatCurrency(totalRev)}</div>
                                <div>Total Pendapatan Pelanggan</div>
                            </div>
                            <div>
                                <div class="text-primary small">${this.formatCurrency(avgBasket)}</div>
                                <div>Rata-rata Belanja</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        return `
            ${insightsHtml}
            <div class="table-responsive">
                <table class="table table-reports">
                    <thead>
                        <tr>
                            <th>Pelanggan</th>
                            <th>Telepon</th>
                            <th class="text-center">Kunjungan</th>
                            <th class="text-end">Total Belanja</th>
                            <th>Terakhir</th>
                            <th class="text-end">Rata-rata</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${this.data.map(d => `
                            <tr>
                                <td>${d.name}</td>
                                <td>${d.phone}</td>
                                <td class="text-center">${d.visits}</td>
                                <td class="text-end">${this.formatCurrency(d.totalSpent)}</td>
                                <td>${new Date(d.lastVisit).toLocaleDateString('id-ID')}</td>
                                <td class="text-end">${this.formatCurrency(d.avgBasket)}</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    renderPaymentReport() {
        return `
            <div class="table-responsive">
                <table class="table">
                    <thead>
                        <tr>
                            <th>Metode</th>
                            <th class="text-center">Transaksi</th>
                            <th class="text-end">Jumlah</th>
                            <th class="text-center">Persentase</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${this.data.map(d => `
                            <tr>
                                <td>${d.method}</td>
                                <td class="text-center">${Number(d.count || 0).toLocaleString('id-ID')}</td>
                                <td class="text-end">${this.formatCurrency(d.amount)}</td>
                                <td class="text-center">${d.percentage}%</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    renderProfitReport() {
        const insights = this.businessInsights;

        let insightsHtml = '';
        if (insights.totalRevenue !== undefined && insights.totalRevenue > 0) {
            const totalRev = this.data.reduce((sum, d) => sum + Number(d.revenue || 0) || 0, 0);
            const totalProfit = insights.totalProfit || 0;
            const margin = totalRev > 0 ? (totalProfit / totalRev * 100) : 0;
            insightsHtml = `
                <div class="report-insights">
                    <div class="summary-card">
                        <div class="summary-card-header">
                            <span class="summary-card-icon">
                                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h2v4H3V3zm4 0h2v4H7V3zm4 0h2v4H11V3zm4 0h2v4h-15V3zm2-4v2h14v-2H5zm4 8v2h12v-2H9zm2-4v2h6v-2H13zm0 4v2h4v-2H15zm-6 8v2h2v-2h-2zm6 8v2h2v-2h-2zm2-4v2h2v-2h-2zm6 8h2v4h-2V11zm4 0h2v4h-2V11zm2-4v2h2v-2h-2zm6-4v2h2v-2h-2zm4 8h2v4h-2V13z"/></svg>
                            </span>
                            <strong>Laporan Laba Rugi</strong>
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <div class="text-xs text-muted">${this.formatCurrency(totalRev)}</div>
                                <div>Total Pendapatan</div>
                            </div>
                            <div>
                                <div class="text-success small">${this.formatCurrency(totalProfit)}</div>
                                <div>Total Laba Bersih</div>
                            </div>
                        </div>
                        <div class="mt-3">
                            <div class="text-muted text-xs">Margin Laba:</div>
                            <div class="text-${margin >= 20 ? 'success' : margin >= 10 ? 'warning' : 'danger'} font-bold">${margin}%</div>
                        </div>
                    </div>
                </div>
            `;
        }

        return `
            ${insightsHtml}
            <div class="table-responsive">
                <table class="table table-reports">
                    <thead>
                        <tr>
                            <th>Periode</th>
                            <th class="text-end">Pendapatan</th>
                            <th class="text-end">HPP</th>
                            <th class="text-end">Laba Kotor</th>
                            <th class="text-end">Biaya</th>
                            <th class="text-end">Laba Bersih</th>
                            <th class="text-center">Margin</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${this.data.map(d => `
                            <tr class="${d.margin >= 20 ? 'table-success' : d.margin >= 10 ? 'table-warning' : 'table-danger'}">
                                <td>${new Date(d.period).toLocaleDateString('id-ID')}</td>
                                <td class="text-end">${this.formatCurrency(d.revenue)}</td>
                                <td class="text-end">${this.formatCurrency(d.cogs)}</td>
                                <td class="text-end">${this.formatCurrency(d.grossProfit)}</td>
                                <td class="text-end">${this.formatCurrency(d.expenses)}</td>
                                <td class="text-end">${this.formatCurrency(d.netProfit)}</td>
                                <td class="text-center">${d.margin}%</td>
                            </tr>
                        `).join('')}
                    </tbody>
                </table>
            </div>
        `;
    }

    renderShiftReport() {
        const insights = this.businessInsights;

        let insightsHtml = '';
        if (insights.totalRevenue !== undefined && insights.totalRevenue > 0) {
            const totalRev = this.data.reduce((sum, d) => sum + Number(d.sales || 0) || 0, 0);
            const totalSales = this.data.reduce((sum, d) => sum + Number(d.transactions || 0) || 0, 0);
            insightsHtml = `
                <div class="report-insights">
                    <div class="summary-card">
                        <div class="summary-card-header">
                            <span class="summary-card-icon">
                                <svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 3h2v4H3V3zm4 0h2v4H7V3zm4 0h2v4H11V3zm4 0h2v4h-15V3zm2-4v2h14v-2H5zm4 8v2h12v-2H9zm2-4v2h6v-2H13zm0 4v2h4v-2H15zm-6 8v2h2v-2h-2zm6 8v2h2v-2h-2zm2-4v2h2v-2h-2zm6 8h2v4h-2V11zm4 0h2v4h-2V11zm2-4v2h2v-2h-2zm6-4v2h2v-2h-2zm4 8h2v4h-2V13z"/></svg>
                            </span>
                            <strong>Laporan Shift</strong>
                        </div>
                        <div class="grid grid-cols-2 gap-2">
                            <div>
                                <div class="text-xs text-muted">${this.formatCurrency(totalRev)}</div>
                                <div>Total Penjualan Shift</div>
                            </div>
                            <div>
                                <div class="text-primary small">${totalSales}</div>
                                <div>Total Transaksi</div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
        }

        return `
            ${insightsHtml}
            <div class="table-responsive">
                <table class="table table-reports">
                    <thead>
                        <tr>
                            <th>Shift</th>
                            <th>Kasir</th>
                            <th>Buka</th>
                            <th>Tutup</th>
                            <th class="text-end">Penjualan</th>
                            <th class="text-center">Transaksi</th>
                            <th class="text-end">Kasir</th>
                            <th class="text-end">Diharapkan</th>
                            <th class="text-end ${this.data.some(d => d.variance !== 0) ? 'text-danger' : 'text-success'}">${this.formatCurrency(this.data.reduce((sum, d) => sum + d.variance || 0, 0))}</th>
                        </tr>
                    </tbody>
                </table>
            </div>
        `;
    }

    export(format) {
        let filename = 'laporan';
        let data = [];

        switch (this.reportType) {
            case 'sales':
                filename = 'laporan-penjualan';
                data = this.data.map(d => ({
                    Tanggal: new Date(d.date).toLocaleDateString('id-ID'),
                    Transaksi: d.transactions,
                    Pendapatan: d.revenue,
                    Rata2: d.avg,
                    Tunai: d.cash,
                    Kartu: d.card,
                    QRIS: d.qris,
                    Transfer: d.transfer
                }));
                break;
            case 'products':
                filename = 'laporan-produk';
                data = this.data.map(d => ({
                    Produk: d.name,
                    Kategori: d.category,
                    Terjual: d.sold,
                    Pendapatan: d.revenue,
                    HPP: d.cost,
                    Keuntungan: d.profit,
                    Margin: d.margin + '%'
                }));
                break;
            case 'inventory':
                filename = 'laporan-inventaris';
                data = this.data.map(d => ({
                    Produk: d.name,
                    Kategori: d.category,
                    Stok: d.stock,
                    MinStok: d.minStock,
                    Satuan: d.unit,
                    Nilai: d.value,
                    Status: d.status
                }));
                break;
        }

        try {
            const exporter = this.app?.modules?.export;
            if (!exporter) {
                this.notification.error('Modul export tidak tersedia');
                return;
            }
            if (format === 'csv') {
                exporter.toCSV(data, filename);
            } else if (format === 'excel') {
                exporter.toExcel(data, filename);
            } else if (format === 'pdf') {
                exporter.toPDF(data, filename, this.getReportTitle());
            }
        } catch (error) {
            console.error('Export report failed:', error);
            this.notification.error('Gagal mengekspor laporan');
            return;
        }

        this.notification.success(`Laporan diekspor ke ${String(format).toUpperCase()}`);
    }

    getReportTitle() {
        const titles = {
            sales: 'Laporan Penjualan',
            products: 'Laporan Produk',
            inventory: 'Laporan Inventaris',
            customers: 'Laporan Pelanggan',
            payments: 'Laporan Pembayaran',
            profit: 'Laporan Laba Rugi',
            shift: 'Laporan Shift'
        };
        return titles[this.reportType] || 'Laporan';
    }

    printReport() {
        const printWindow = window.open('', '_blank');
        if (!printWindow || !printWindow.document) {
            this.notification.warning('Popup cetak diblokir browser');
            return;
        }
        const business = this.state.get('business') || { name: 'XYNRA SYSTEM' };
        const dateRange = this.dateRange.start && this.dateRange.end
            ? `${new Date(this.dateRange.start).toLocaleDateString('id-ID')} - ${new Date(this.dateRange.end).toLocaleDateString('id-ID')}`
            : 'Semua Waktu';

        printWindow.document.write(`
            <html>
            <head>
                <title>${this.getReportTitle()}</title>
                <style>
                    body { font-family: Arial, sans-serif; padding: 20px; font-size: 12px; }
                    .header { text-align: center; margin-bottom: 20px; }
                    .header h2 { margin: 0; }
                    .header p { margin: 5px 0; color: #666; }
                    table { width: 100%; border-collapse: collapse; }
                    th, td { border: 1px solid #ddd; padding: 6px; text-align: left; }
                    th { background: #f5f5f5; font-weight: bold; }
                    .text-end { text-align: right; }
                    .text-center { text-align: center; }
                    @media print { body { padding: 0; } }
                </style>
            </head>
            <body onload="window.print(); window.close();">
                <div class="header">
                    <h2>${business.name}</h2>
                    <h3>${this.getReportTitle()}</h3>
                    <p>Periode: ${dateRange}</p>
                    <p>Dicetak: ${new Date().toLocaleString('id-ID')}</p>
                </div>
                ${document.getElementById('report-content')?.innerHTML || ''}
            </body>
            </html>
        `);
        printWindow.document.close();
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

    formatCurrency(amount) {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(Number(amount) || 0);
    }

    async render(params, state) {
        return `
            <div class="reports-page">
                <div class="page-header">
                    <h1>Laporan</h1>
                </div>

                <div class="report-tabs">
                    <button class="report-tab active" data-report="sales">Penjualan</button>
                    <button class="report-tab" data-report="products">Produk</button>
                    <button class="report-tab" data-report="inventory">Inventaris</button>
                    <button class="report-tab" data-report="customers">Pelanggan</button>
                    <button class="report-tab" data-report="payments">Pembayaran</button>
                    <button class="report-tab" data-report="profit">Laba Rugi</button>
                    <button class="report-tab" data-report="shift">Shift</button>
                </div>

                <div class="report-filters">
                    <div class="filter-row">
                        <div class="filter-group">
                            <label>Dari</label>
                            <input type="date" id="report-date-start" class="form-input">
                        </div>
                        <div class="filter-group">
                            <label>Sampai</label>
                            <input type="date" id="report-date-end" class="form-input">
                        </div>
                        <div class="filter-group">
                            <label>Kategori</label>
                            <select id="category-filter" class="form-select">
                                <option value="">Semua</option>
                            </select>
                        </div>
                        <div class="filter-group">
                            <label>Pembayaran</label>
                            <select id="payment-filter" class="form-select">
                                <option value="">Semua</option>
                                <option value="cash">Tunai</option>
                                <option value="card">Kartu</option>
                                <option value="qris">QRIS</option>
                                <option value="transfer">Transfer</option>
                            </select>
                        </div>
                        <div class="filter-group">
                            <label>Kasir</label>
                            <select id="user-filter" class="form-select">
                                <option value="">Semua</option>
                            </select>
                        </div>
                        <div class="filter-group quick-dates">
                            <label>&nbsp;</label>
                            <div class="quick-date-buttons">
                                <button class="btn btn-sm btn-secondary quick-date-btn" data-range="today">Hari Ini</button>
                                <button class="btn btn-sm btn-secondary quick-date-btn" data-range="yesterday">Kemarin</button>
                                <button class="btn btn-sm btn-secondary quick-date-btn" data-range="week">7 Hari</button>
                                <button class="btn btn-sm btn-secondary quick-date-btn" data-range="month">30 Hari</button>
                                <button class="btn btn-sm btn-secondary quick-date-btn" data-range="quarter">3 Bulan</button>
                                <button class="btn btn-sm btn-secondary quick-date-btn" data-range="year">Tahun Ini</button>
                            </div>
                        </div>
                        <div class="filter-group">
                            <label>&nbsp;</label>
                            <button class="btn btn-primary" id="generate-report">Generate</button>
                        </div>
                    </div>
                </div>

                <div class="report-summary" id="report-summary"></div>

                <div class="report-content" id="report-content"></div>

                <div class="report-actions">
                    <button class="btn btn-secondary" id="export-csv">
                        <i class="icon-file-csv"></i> Export CSV
                    </button>
                    <button class="btn btn-secondary" id="export-excel">
                        <i class="icon-file-excel"></i> Export Excel
                    </button>
                    <button class="btn btn-secondary" id="export-pdf">
                        <i class="icon-file-pdf"></i> Export PDF
                    </button>
                    <button class="btn btn-primary" id="print-report">
                        <i class="icon-print"></i> Cetak
                    </button>
                </div>
            </div>
        `;
    }
}
