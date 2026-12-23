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
        try {
            await this.loadData();
        } catch (e) {
            console.warn('Dashboard loadData error:', e);
        }
        this.bindEvents();
        try {
            this.renderAll();
        } catch (e) {
            console.warn('Dashboard renderAll error:', e);
        }
        this.startAutoRefresh();
    }

    normalizeStats(raw) {
        const src = raw && typeof raw === 'object' ? raw : {};
        const num = (v, fallback = 0) => (Number.isFinite(Number(v)) ? Number(v) : fallback);
        return {
            todaySales: num(src.todaySales, 0),
            todayTransactions: num(src.todayTransactions, 0),
            todayCustomers: num(src.todayCustomers, 0),
            avgTransaction: num(src.avgTransaction, 0),
            monthSales: num(src.monthSales, 0),
            monthGrowth: num(src.monthGrowth, 0),
            totalProducts: num(src.totalProducts, 0),
            lowStockCount: num(src.lowStockCount, 0),
            outOfStockCount: num(src.outOfStockCount, 0)
        };
    }

    normalizeSalesData(raw) {
        if (raw && Array.isArray(raw.labels) && Array.isArray(raw.data)) {
            return { labels: raw.labels, data: raw.data.map(Number) };
        }
        if (Array.isArray(raw) && raw.length > 0) {
            return {
                labels: raw.map(d => d.date || d.label || ''),
                data: raw.map(d => Number(d.revenue ?? d.total ?? d.value ?? 0))
            };
        }
        // No real data — return empty arrays so callers render empty states,
        // never fabricated random data.
        return { labels: [], data: [] };
    }

    normalizeTopProducts(raw) {
        if (!Array.isArray(raw) || raw.length === 0) return [];
        return raw.map(p => ({
            id: p.id,
            name: p.name || 'Produk',
            sold: Number(p.sold ?? p.qty ?? p.quantity ?? 0),
            revenue: Number(p.revenue ?? p.total ?? 0)
        }));
    }

    normalizeLowStock(raw) {
        if (!Array.isArray(raw)) return [];
        return raw.map(p => ({
            id: p.id,
            name: p.name || 'Produk',
            stock: Number(p.stock ?? 0),
            minStock: Number(p.minStock ?? 0),
            unit: p.unit || 'pcs'
        }));
    }

    normalizeRecentTransactions(raw) {
        if (!Array.isArray(raw) || raw.length === 0) return [];
        return raw.map(t => ({
            id: t.id,
            time: t.time || (t.created_at ? new Date(t.created_at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '-'),
            customer: t.customer || t.customer_name || 'Walk-in',
            total: Number(t.total ?? 0),
            payment: String(t.payment || t.payment_method || 'cash').toLowerCase()
        }));
    }

    loadData() {
        // Always attempt real API calls. On failure we fall back to cached
        // IndexedDB data (last sync) and show an error/empty state — never
        // generate random mock data that looks like real business numbers.
        this.error = null;
        const statsPromise = this.api.getDashboardStats().catch(e => { this.error = e; return null; });
        const salesPromise = this.api.getSalesChartData().catch(() => null);
        const topProductsPromise = this.api.getTopProducts().catch(() => null);
        const lowStockPromise = this.api.getLowStockProducts().catch(() => null);
        const recentPromise = this.api.getRecentTransactions(10).catch(() => null);

        return Promise.all([statsPromise, salesPromise, topProductsPromise, lowStockPromise, recentPromise])
            .then(([stats, salesData, topProducts, lowStock, recentTransactions]) => {
                this.stats = stats ? this.normalizeStats(stats) : this.loadCachedStats();
                this.salesData = salesData ? this.normalizeSalesData(salesData) : this.loadCachedSalesData();
                this.topProducts = topProducts ? this.normalizeTopProducts(topProducts) : this.loadCachedTopProducts();
                this.lowStock = lowStock ? this.normalizeLowStock(lowStock) : this.loadCachedLowStock();
                this.recentTransactions = recentTransactions ? this.normalizeRecentTransactions(recentTransactions) : this.loadCachedTransactions();
                if (!stats || !salesData || !topProducts || !lowStock || !recentTransactions) {
                    this.error = this.error || new Error('Partial dashboard data unavailable');
                }
            });
    }

    // Cached IndexedDB fallbacks (last synced data, never fabricated).
    loadCachedStats() {
        try {
            const cached = JSON.parse(localStorage.getItem('xynra_dashboard_stats') || 'null');
            return cached ? this.normalizeStats(cached) : null;
        } catch (_) { return null; }
    }
    loadCachedSalesData() {
        try {
            const cached = JSON.parse(localStorage.getItem('xynra_dashboard_sales') || 'null');
            return cached && cached.labels && cached.data ? cached : null;
        } catch (_) { return null; }
    }
    loadCachedTopProducts() {
        try {
            const cached = JSON.parse(localStorage.getItem('xynra_dashboard_top') || 'null');
            return Array.isArray(cached) ? cached : null;
        } catch (_) { return null; }
    }
    loadCachedLowStock() {
        try {
            const cached = JSON.parse(localStorage.getItem('xynra_dashboard_low') || 'null');
            return Array.isArray(cached) ? cached : null;
        } catch (_) { return null; }
    }
    loadCachedTransactions() {
        try {
            const cached = JSON.parse(localStorage.getItem('xynra_dashboard_recent') || 'null');
            return Array.isArray(cached) ? cached : null;
        } catch (_) { return null; }
    }

    renderAll() {
        this.renderStats();
        this.renderCharts();
        this.renderTopProducts();
        this.renderLowStock();
        this.renderRecentTransactions();
        // Show an error banner if any real data failed (empty state, not fake data).
        const banner = document.getElementById('dashboard-error-banner');
        if (banner) {
            if (this.error) {
                banner.hidden = false;
                banner.textContent = `Data sebagian atau seluruhnya tidak dapat dimuat: ${this.error.message}`;
            } else {
                banner.hidden = true;
            }
        }
    }

    getMockStats() {
        // DEPRECATED: removed — never fabricate business data. Kept only for
        // any external callers that still reference it; returns zeros.
        return {
            todaySales: 0, todayTransactions: 0, todayCustomers: 0,
            avgTransaction: 0, monthSales: 0, monthGrowth: 0,
            totalProducts: 0, lowStockCount: 0, outOfStockCount: 0
        };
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
        this.loadData().then(() => this.renderAll());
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
        this.stopAutoRefresh();
        this.refreshInterval = setInterval(() => {
            if (document.visibilityState === 'visible') {
                this.loadData().then(() => this.renderAll()).catch((e) => console.warn('Auto refresh failed:', e));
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
        Object.values(this.charts).forEach(chart => {
            try { chart?.destroy?.(); } catch (_) { /* ignore */ }
        });
        this.charts = {};
    }

    cssColor(varName, fallback) {
        try {
            const value = getComputedStyle(document.documentElement).getPropertyValue(varName).trim();
            return value || fallback;
        } catch (_) {
            return fallback;
        }
    }

    renderStats() {
        const stats = this.stats || this.getMockStats();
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
        if (typeof window !== 'undefined' && typeof window.Chart === 'undefined' && typeof globalThis.Chart === 'undefined') {
            // Chart.js (CDN) unavailable yet: keep tables/stats usable and show a hint.
            document.querySelectorAll('.chart-card').forEach(card => {
                if (!card.querySelector('.chart-unavailable')) {
                    const note = document.createElement('div');
                    note.className = 'chart-unavailable text-muted small';
                    note.style.padding = 'var(--space-4)';
                    note.textContent = 'Grafik tidak dapat dimuat (Chart.js tidak tersedia).';
                    card.appendChild(note);
                }
            });

            // Chart.js loads asynchronously; draw the charts as soon as it arrives.
            const script = document.getElementById('chartjs-cdn');
            if (script && !this._chartScriptBound) {
                this._chartScriptBound = true;
                script.addEventListener('load', () => {
                    if (!document.getElementById('sales-chart')) return;
                    document.querySelectorAll('.chart-unavailable').forEach(el => el.remove());
                    this.renderCharts();
                }, { once: true });
            }
            return;
        }
        this.renderSalesChart();
        this.renderCategoryChart();
        this.renderPaymentChart();
        this.renderHourlyChart();
    }

    renderSalesChart() {
        const ctx = document.getElementById('sales-chart');
        if (!ctx) return;
        try {
        if (this.charts.sales) this.charts.sales.destroy();
        const primary = this.cssColor('--color-primary-500', '#14B8A6');
        const primaryRgb = this.cssColor('--color-primary-rgb', '20, 184, 166');

        const data = this.salesData || { labels: [], data: [] };

        if (!data.labels?.length || !data.data?.length) {
            const empty = document.createElement('div');
            empty.className = 'chart-empty text-muted small';
            empty.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;';
            empty.textContent = 'Belum ada data penjualan 7 hari';
            ctx.replaceWith(empty);
            return;
        }

        this.charts.sales = new Chart(ctx, {
            type: 'line',
            data: {
                labels: data.labels,
                datasets: [{
                    label: 'Penjualan Harian',
                    data: data.data,
                    borderColor: primary,
                    backgroundColor: `rgba(${primaryRgb}, 0.1)`,
                    fill: true,
                    tension: 0.4,
                    pointRadius: 4,
                    pointHoverRadius: 6
                }]
            },
            options: this.getChartOptions('Penjualan 7 Hari Terakhir')
        });
        } catch (e) { console.warn('Sales chart failed:', e); }
    }

    renderCategoryChart() {
        const ctx = document.getElementById('category-chart');
        if (!ctx) return;

        // Category breakdown from top products (real data). If no products,
        // render an empty state instead of fabricating a single category.
        const categories = {};
        this.topProducts.forEach(p => {
            // top products don't carry category; derive from a fixed mapping
            // only when the API provided it. Otherwise show empty state.
        });

        try {
            if (this.charts.category) this.charts.category.destroy();
            const primary = this.cssColor('--color-primary-500', '#14B8A6');

            if (!this.topProducts.length) {
                const empty = document.createElement('div');
                empty.className = 'chart-empty text-muted small';
                empty.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;';
                empty.textContent = 'Belum ada data produk';
                ctx.replaceWith(empty);
                return;
            }

            // Best-effort: group top products by name (no category in payload).
            const labels = this.topProducts.slice(0, 5).map(p => p.name);
            const values = this.topProducts.slice(0, 5).map(p => Number(p.revenue || 0));

            this.charts.category = new Chart(ctx, {
                type: 'doughnut',
                data: {
                    labels,
                    datasets: [{
                        data: values,
                        backgroundColor: [
                            primary,
                            '#8B5CF6',
                            '#10B981',
                            '#F59E0B',
                            '#3B82F6'
                        ],
                        borderWidth: 0
                    }]
                },
                options: {
                    ...this.getChartOptions('Produk Terlaris'),
                    cutout: '65%',
                    plugins: {
                        legend: { position: 'bottom', labels: { padding: 15, usePointStyle: true } }
                    }
                }
            });
        } catch (e) { console.warn('Category chart failed:', e); }
    }

    renderPaymentChart() {
        const ctx = document.getElementById('payment-chart');
        if (!ctx) return;

        const paymentData = { cash: 0, card: 0, qris: 0, transfer: 0 };
        this.recentTransactions.forEach(t => {
            if (paymentData[t.payment] !== undefined) paymentData[t.payment] += t.total;
        });

        try {
            if (this.charts.payment) this.charts.payment.destroy();
            const primary = this.cssColor('--color-primary-500', '#14B8A6');

            const total = paymentData.cash + paymentData.card + paymentData.qris + paymentData.transfer;
            if (!total) {
                const empty = document.createElement('div');
                empty.className = 'chart-empty text-muted small';
                empty.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;';
                empty.textContent = 'Belum ada data transaksi';
                ctx.replaceWith(empty);
                return;
            }

            this.charts.payment = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels: ['Tunai', 'Kartu', 'QRIS', 'Transfer'],
                    datasets: [{
                        label: 'Total',
                        data: [paymentData.cash, paymentData.card, paymentData.qris, paymentData.transfer],
                        backgroundColor: ['#10B981', primary, '#3B82F6', '#F59E0B'],
                        borderRadius: 6
                    }]
                },
                options: this.getChartOptions('Metode Pembayaran')
            });
        } catch (e) { console.warn('Payment chart failed:', e); }
    }

    renderHourlyChart() {
        const ctx = document.getElementById('hourly-chart');
        if (!ctx) return;

        // Build hourly data from the sales chart (real data) when available.
        // If no real hourly/sales data exists, render an empty state instead
        // of fabricating random values.
        const labels = [];
        const data = [];
        if (this.salesData?.labels && this.salesData?.data?.length) {
            // If the sales data covers full days, map them to hours is not
            // possible; use the sales data as-is grouped by weekday is also not
            // accurate. Prefer a dedicated hourly endpoint if the API provides it.
            // Fall back to showing the 7-day series labelled clearly.
            labels.push(...this.salesData.labels);
            data.push(...this.salesData.data);
        }

        try {
            if (this.charts.hourly) this.charts.hourly.destroy();
            const primary = this.cssColor('--color-primary-500', '#14B8A6');

            if (!labels.length || !data.length) {
                // Empty state for hourly chart when no data.
                const empty = document.createElement('div');
                empty.className = 'chart-empty text-muted small';
                empty.style.cssText = 'display:flex;align-items:center;justify-content:center;height:100%;';
                empty.textContent = 'Belum ada data penjualan per jam';
                ctx.replaceWith(empty);
                return;
            }

            this.charts.hourly = new Chart(ctx, {
                type: 'bar',
                data: {
                    labels,
                    datasets: [{
                        label: 'Penjualan',
                        data,
                        backgroundColor: primary,
                        borderRadius: 4
                    }]
                },
                options: {
                    ...this.getChartOptions('Penjualan per Hari'),
                    scales: {
                        x: { display: true },
                        y: { beginAtZero: true, grid: { display: false } }
                    }
                }
            });
        } catch (e) { console.warn('Hourly chart failed:', e); }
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
                y: { beginAtZero: true, grid: { color: this.cssColor('--color-border-light', '#E5E7EB') }, ticks: { callback: v => this.formatCurrency(v) } }
            },
            interaction: { intersect: false, mode: 'index' }
        };
    }

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    renderTopProducts() {
        const container = document.getElementById('top-products');
        if (!container) return;

        const items = this.topProducts || [];
        container.innerHTML = items.map((p, i) => `
            <tr>
                <td>${i + 1}</td>
                <td>${this.escapeHtml(p.name)}</td>
                <td class="text-center">${Number(p.sold || 0).toLocaleString('id-ID')}</td>
                <td class="text-end">${this.formatCurrency(p.revenue)}</td>
            </tr>
        `).join('');
    }

    renderLowStock() {
        const container = document.getElementById('low-stock-table');
        if (!container) return;

        const items = this.lowStock || [];
        if (items.length === 0) {
            container.innerHTML = '<tr><td colspan="4" class="text-center text-muted">Tidak ada stok rendah</td></tr>';
            return;
        }

        container.innerHTML = items.map(p => `
            <tr class="${p.stock === 0 ? 'table-danger' : 'table-warning'}">
                <td>${this.escapeHtml(p.name)}</td>
                <td class="text-center">${p.stock} ${this.escapeHtml(p.unit)}</td>
                <td class="text-center">${p.minStock} ${this.escapeHtml(p.unit)}</td>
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

        const items = this.recentTransactions || [];
        container.innerHTML = items.map(t => `
            <tr>
                <td>${this.escapeHtml(t.id)}</td>
                <td>${this.escapeHtml(t.time)}</td>
                <td>${this.escapeHtml(t.customer)}</td>
                <td class="text-end">${this.formatCurrency(t.total)}</td>
                <td><span class="badge bg-${this.getPaymentBadgeColor(t.payment)}">${this.escapeHtml(String(t.payment || '').toUpperCase())}</span></td>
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

    async exportSales() {
        try {
            const exporter = this.app?.modules?.export;
            if (!exporter) throw new Error('Modul export tidak tersedia');
            const rows = (this.salesData?.labels || []).map((label, i) => ({
                date: label,
                transactions: 0,
                revenue: Number(this.salesData.data?.[i] || 0),
                avg: 0,
                cash: 0,
                card: 0,
                qris: 0,
                transfer: 0
            }));
            await exporter.exportSalesReport(rows, this.currentRange || 'week');
            this.notification.success('Laporan penjualan diekspor');
        } catch (error) {
            console.error('Export sales failed:', error);
            this.notification.error('Gagal mengekspor laporan penjualan');
        }
    }

    async exportInventory() {
        try {
            const exporter = this.app?.modules?.export;
            if (!exporter) throw new Error('Modul export tidak tersedia');
            const products = this.app?.modules?.inventory?.products || [];
            await exporter.exportInventoryReport(products);
            this.notification.success('Laporan inventaris diekspor');
        } catch (error) {
            console.error('Export inventory failed:', error);
            this.notification.error('Gagal mengekspor laporan inventaris');
        }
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
                <div id="dashboard-error-banner" class="error-banner" hidden></div>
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
                        <div class="chart-box"><canvas id="sales-chart"></canvas></div>
                    </div>
                    <div class="chart-card">
                        <div class="chart-box"><canvas id="category-chart"></canvas></div>
                    </div>
                    <div class="chart-card">
                        <div class="chart-box"><canvas id="payment-chart"></canvas></div>
                    </div>
                    <div class="chart-card">
                        <div class="chart-box"><canvas id="hourly-chart"></canvas></div>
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