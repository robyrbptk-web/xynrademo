/**
 * XYNRA SYSTEM - Transaction History Module
 * Lists completed transactions with filtering, detail view and receipt reprint.
 * Merges API history with durable IndexedDB offline transactions and shows
 * sync status badges (Pending Sync / Synced / Sync Failed).
 */
import * as OfflineDB from './offline-db.js';

export class Transactions {
    constructor(state, api, ui, notification, modal, receiptService = null) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
        this.receiptService = receiptService;
        this.transactions = [];
        this.filters = { search: '', payment: '', status: '', sync: '' };
        this._loaded = false;
        this._bound = false;
        this._lastSyncPending = 0;
        this._unsubscribeSync = null;
        this._syncListenerAttached = false;
    }

    get receipt() {
        return this.receiptService || this.app?.modules?.receipt || null;
    }

    async init(app) {
        this.app = app;
        this.filters = { search: '', payment: '', status: '', sync: '' };
        this.bindEvents();
        await this.loadData();
        this.renderList();
        // Refresh the list (sync badges) when the outbox finishes a sync pass.
        const refreshAfterSync = (event) => {
            if (event?.type === 'sync-complete' || event?.type === 'idle') {
                this.loadData().then(() => this.renderList()).catch(() => {});
            }
        };
        this._onSyncEvent = refreshAfterSync;
        window.addEventListener('xynra:sync', this._onSyncEvent);
        // SyncManager is created asynchronously during app bootstrap; subscribe
        // once it is available (retry briefly if transactions opened first).
        const bindSyncManager = () => {
            if (this._unsubscribeSync || this._syncListenerAttached) return;
            const sm = window.SyncManager;
            if (sm && typeof sm.subscribe === 'function') {
                this._syncListenerAttached = true;
                this._unsubscribeSync = sm.subscribe(refreshAfterSync);
            }
        };
        bindSyncManager();
        if (!this._unsubscribeSync) {
            let tries = 0;
            const timer = setInterval(() => {
                bindSyncManager();
                if (this._unsubscribeSync || ++tries > 20) clearInterval(timer);
            }, 150);
            this._syncBindTimer = timer;
        }
    }

    destroy() {
        if (this._onSyncEvent) {
            window.removeEventListener('xynra:sync', this._onSyncEvent);
            this._onSyncEvent = null;
        }
        if (this._unsubscribeSync) {
            try { this._unsubscribeSync(); } catch (_) { /* ignore */ }
            this._unsubscribeSync = null;
        }
        this._syncListenerAttached = false;
        if (this._syncBindTimer) clearInterval(this._syncBindTimer);
        this._syncBindTimer = null;
    }

    bindEvents() {
        document.getElementById('go-pos-btn')?.addEventListener('click', () => {
            this.app?.goTo?.('pos');
        });
        document.getElementById('txn-search')?.addEventListener('input', (e) => {
            this.filters.search = e.target.value || '';
            this.renderList();
        });
        document.getElementById('txn-payment-filter')?.addEventListener('change', (e) => {
            this.filters.payment = e.target.value || '';
            this.renderList();
        });
        document.getElementById('txn-status-filter')?.addEventListener('change', (e) => {
            this.filters.status = e.target.value || '';
            this.renderList();
        });
        document.getElementById('txn-sync-filter')?.addEventListener('change', (e) => {
            this.filters.sync = e.target.value || '';
            this.renderList();
        });
        document.getElementById('txn-export-btn')?.addEventListener('click', () => this.exportCsv());
        document.getElementById('txn-reset-filter')?.addEventListener('click', () => {
            this.filters = { search: '', payment: '', status: '', sync: '' };
            const search = document.getElementById('txn-search');
            const payment = document.getElementById('txn-payment-filter');
            const status = document.getElementById('txn-status-filter');
            const sync = document.getElementById('txn-sync-filter');
            if (search) search.value = '';
            if (payment) payment.value = '';
            if (status) status.value = '';
            if (sync) sync.value = '';
            this.renderList();
        });

        const tbody = document.getElementById('transactions-table-body');
        if (tbody) {
            tbody.addEventListener('click', (e) => {
                const reprint = e.target.closest('.btn-reprint-tx');
                if (reprint) {
                    e.preventDefault();
                    e.stopPropagation();
                    this.reprintTransaction(reprint.dataset.id);
                    return;
                }
                const view = e.target.closest('.btn-view-tx');
                if (view) {
                    e.preventDefault();
                    this.openDetail(view.dataset.id);
                    return;
                }
                const row = e.target.closest('tr[data-id]');
                if (row) this.openDetail(row.dataset.id);
            });
        }
        const cards = document.getElementById('transactions-cards');
        if (cards) {
            cards.addEventListener('click', (e) => {
                const reprint = e.target.closest('.btn-reprint-tx');
                if (reprint) {
                    e.preventDefault();
                    this.reprintTransaction(reprint.dataset.id);
                    return;
                }
                const row = e.target.closest('[data-id]');
                if (row) this.openDetail(row.dataset.id);
            });
        }
    }

    normalizeTransaction(t = {}) {
        const items = Array.isArray(t.items) ? t.items : [];
        const method = t.paymentMethod || t.payment_method || 'cash';
        const customerName = t.customer?.name || t.customer_name || 'Pelanggan Umum';
        const cashierName = t.user?.name || t.user?.username || (t.user_id ? `User ${t.user_id}` : '-');
        const date = t.date || t.created_at || t.createdAt || new Date().toISOString();
        const subtotal = Number(t.subtotal ?? t.total ?? 0) || 0;
        const discountAmount = Number(t.discountAmount ?? t.discount ?? 0) || 0;
        const tax = Number(t.tax ?? 0) || 0;
        const total = Number(t.total ?? (subtotal - discountAmount + tax)) || 0;
        const hasLocalSync = ['pending', 'failed', 'synced'].includes(t.syncStatus);
        const syncStatus = hasLocalSync ? t.syncStatus : (t._offline ? 'pending' : 'synced');
        return {
            ...t,
            id: String(t.id ?? '-'),
            date,
            subtotal,
            discountAmount,
            tax,
            total,
            paymentMethod: method,
            customerName,
            cashierName,
            items,
            itemsCount: items.length || Number(t.itemsCount ?? t.items_count ?? 0) || 0,
            status: t.status || 'completed',
            syncStatus,
            offlineOrigin: !!(t._cached || t._offline || t.offline || hasLocalSync)
        };
    }

    async loadData() {
        let remote = [];
        try {
            const result = await this.api.getTransactions();
            remote = Array.isArray(result) ? result : (Array.isArray(result?.data) ? result.data : []);
        } catch (error) {
            console.warn('Failed to load transactions:', error);
            remote = [];
        }

        // Durable offline transactions (survive reload, carry sync status).
        let cached = [];
        try {
            cached = (await OfflineDB.getCachedTransactions()) || [];
        } catch (_) { cached = []; }

        // Local POS sales live in state. Merge them with the API history and
        // de-duplicate by id so freshly created receipts are immediately reprintable.
        // Precedence: API -> state local -> IndexedDB (most authoritative sync status).
        const local = [
            ...(Array.isArray(this.state.get('transactions')) ? this.state.get('transactions') : []),
            ...(this.state.get('pos.lastTransaction') ? [this.state.get('pos.lastTransaction')] : [])
        ];

        const map = new Map();
        [...remote, ...local, ...cached].forEach(raw => {
            if (!raw || raw.id === undefined || raw.id === null) return;
            const tx = this.normalizeTransaction(raw);
            map.set(tx.id, tx);
        });

        this.transactions = Array.from(map.values()).sort((a, b) => new Date(b.date) - new Date(a.date));
        this._loaded = true;
    }

    getFilteredTransactions() {
        const search = this.filters.search.trim().toLowerCase();
        return this.transactions.filter(tx => {
            const matchesSearch = !search ||
                tx.id.toLowerCase().includes(search) ||
                tx.customerName.toLowerCase().includes(search) ||
                tx.cashierName.toLowerCase().includes(search);
            const matchesPayment = !this.filters.payment || tx.paymentMethod === this.filters.payment;
            const matchesStatus = !this.filters.status || tx.status === this.filters.status;
            const matchesSync = !this.filters.sync || tx.syncStatus === this.filters.sync;
            return matchesSearch && matchesPayment && matchesStatus && matchesSync;
        });
    }

    formatCurrency(amount) {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0
        }).format(Number(amount) || 0);
    }

    formatDate(value) {
        const date = new Date(value);
        if (Number.isNaN(date.getTime())) return '-';
        return date.toLocaleString('id-ID', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    getPaymentLabel(method) {
        const labels = { cash: 'Tunai', card: 'Kartu', qris: 'QRIS', transfer: 'Transfer', ewallet: 'E-Wallet' };
        return labels[method] || String(method || '-').toUpperCase();
    }

    getStatusBadge(status) {
        const map = { completed: 'success', voided: 'danger', refunded: 'warning', pending: 'info' };
        const labels = { completed: 'Selesai', voided: 'Void', refunded: 'Refund', pending: 'Pending' };
        return `<span class="badge bg-${map[status] || 'secondary'}">${this.escapeHtml(labels[status] || status)}</span>`;
    }

    getSyncBadge(tx) {
        if (!tx) return '';
        if (tx.syncStatus === 'pending') {
            return '<span class="badge bg-warning sync-badge sync-badge-pending" title="Transaksi tersimpan lokal dan menunggu sinkronisasi">Pending Sync</span>';
        }
        if (tx.syncStatus === 'failed') {
            return '<span class="badge bg-danger sync-badge sync-badge-failed" title="Sinkronisasi transaksi gagal">Sync Failed</span>';
        }
        if (tx.offlineOrigin) {
            return '<span class="badge bg-success sync-badge sync-badge-synced" title="Transaksi offline telah tersinkronisasi">Synced</span>';
        }
        return '';
    }

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    renderSummary() {
        const container = document.getElementById('transactions-summary');
        if (!container) return;
        const list = this.transactions;
        const totalSales = list.reduce((sum, t) => sum + (Number(t.total) || 0), 0);
        const avg = list.length ? totalSales / list.length : 0;
        const cashCount = list.filter(t => t.paymentMethod === 'cash').length;
        container.innerHTML = `
            <div class="summary-grid">
                <div class="summary-card">
                    <div class="summary-label">Total Transaksi</div>
                    <div class="summary-value">${list.length}</div>
                </div>
                <div class="summary-card">
                    <div class="summary-label">Total Penjualan</div>
                    <div class="summary-value">${this.escapeHtml(this.formatCurrency(totalSales))}</div>
                </div>
                <div class="summary-card">
                    <div class="summary-label">Rata-rata</div>
                    <div class="summary-value">${this.escapeHtml(this.formatCurrency(avg))}</div>
                </div>
                <div class="summary-card">
                    <div class="summary-label">Transaksi Tunai</div>
                    <div class="summary-value">${cashCount}</div>
                </div>
            </div>
        `;
    }

    renderList() {
        this.renderSummary();
        const list = this.getFilteredTransactions();
        const printDisabled = !!this.receipt?.isDisabled?.();
        const tbody = document.getElementById('transactions-table-body');
        const cards = document.getElementById('transactions-cards');
        const printAttr = printDisabled ? 'disabled title="Pencetakan struk dinonaktifkan di Pengaturan Struk"' : 'title="Cetak ulang struk"';

        if (tbody) {
            if (!list.length) {
                tbody.innerHTML = `
                    <tr>
                        <td colspan="8" class="text-center">
                            <div class="empty-state" style="padding: var(--space-8) var(--space-4);">
                                <h3 class="empty-state-title">Tidak Ada Transaksi</h3>
                                <p class="empty-state-message">Belum ada transaksi yang cocok dengan filter ini.</p>
                            </div>
                        </td>
                    </tr>
                `;
            } else {
                tbody.innerHTML = list.map(tx => `
                    <tr data-id="${this.escapeHtml(tx.id)}" class="txn-row">
                        <td class="txn-id-cell">#${this.escapeHtml(tx.id)} ${this.getSyncBadge(tx)}</td>
                        <td>${this.escapeHtml(this.formatDate(tx.date))}</td>
                        <td>${this.escapeHtml(tx.customerName)}</td>
                        <td>${this.escapeHtml(tx.cashierName)}</td>
                        <td class="text-center">${tx.itemsCount}</td>
                        <td><span class="badge bg-${tx.paymentMethod === 'cash' ? 'success' : tx.paymentMethod === 'qris' ? 'info' : tx.paymentMethod === 'transfer' ? 'warning' : 'primary'}">${this.escapeHtml(this.getPaymentLabel(tx.paymentMethod))}</span></td>
                        <td class="text-end txn-total-cell">${this.escapeHtml(this.formatCurrency(tx.total))}</td>
                        <td class="text-end">
                            <div class="txn-row-actions">
                                <button type="button" class="btn btn-sm btn-secondary btn-view-tx" data-id="${this.escapeHtml(tx.id)}">Detail</button>
                                <button type="button" class="btn btn-sm btn-secondary btn-reprint-tx" data-id="${this.escapeHtml(tx.id)}" ${printAttr}>Cetak</button>
                            </div>
                        </td>
                    </tr>
                `).join('');
            }
        }

        if (cards) {
            if (!list.length) {
                cards.innerHTML = '';
            } else {
                cards.innerHTML = list.map(tx => `
                    <article class="txn-card" data-id="${this.escapeHtml(tx.id)}">
                        <div class="txn-card-head">
                            <strong>#${this.escapeHtml(tx.id)}</strong>
                            <span class="txn-card-badges">${this.getStatusBadge(tx.status)} ${this.getSyncBadge(tx)}</span>
                        </div>
                        <div class="txn-card-meta">
                            <span>${this.escapeHtml(this.formatDate(tx.date))}</span>
                            <span>${this.escapeHtml(tx.customerName)}</span>
                        </div>
                        <div class="txn-card-foot">
                            <span class="badge bg-${tx.paymentMethod === 'cash' ? 'success' : tx.paymentMethod === 'qris' ? 'info' : 'primary'}">${this.escapeHtml(this.getPaymentLabel(tx.paymentMethod))}</span>
                            <strong class="txn-card-total">${this.escapeHtml(this.formatCurrency(tx.total))}</strong>
                            <button type="button" class="btn btn-sm btn-secondary btn-reprint-tx" data-id="${this.escapeHtml(tx.id)}" ${printAttr}>Cetak</button>
                        </div>
                    </article>
                `).join('');
            }
        }
    }

    syncPrintState() {
        if (document.getElementById('transactions-table-body')) this.renderList();
    }

    findTransaction(id) {
        return this.transactions.find(tx => tx.id === String(id));
    }

    reprintTransaction(id) {
        const tx = this.findTransaction(id);
        if (!tx) {
            this.notification.error('Transaksi tidak ditemukan');
            return;
        }
        if (!this.receipt) {
            this.notification.error('Layanan struk tidak tersedia');
            return;
        }
        this.receipt.manualPrint(tx);
    }

    openDetail(id) {
        const tx = this.findTransaction(id);
        if (!tx) return;
        const printDisabled = !!this.receipt?.isDisabled?.();
        const items = tx.items.length
            ? `<div class="txn-detail-items">${tx.items.map(item => `
                <div class="txn-detail-item">
                    <span>${this.escapeHtml(item.name || 'Item')} × ${Number(item.qty ?? item.quantity ?? 1) || 1}</span>
                    <span>${this.escapeHtml(this.formatCurrency((Number(item.price ?? 0) || 0) * (Number(item.qty ?? item.quantity ?? 1) || 1)))}</span>
                </div>
            `).join('')}</div>`
            : `<p class="text-muted small">${tx.itemsCount} item terjual (rincian item tidak tersedia pada data demo).</p>`;

        this.modal.show({
            title: `Detail Transaksi #${tx.id}`,
            content: `
                <div class="txn-detail-grid">
                    <div><span class="text-muted small">Tanggal</span><div>${this.escapeHtml(this.formatDate(tx.date))}</div></div>
                    <div><span class="text-muted small">Kasir</span><div>${this.escapeHtml(tx.cashierName)}</div></div>
                    <div><span class="text-muted small">Pelanggan</span><div>${this.escapeHtml(tx.customerName)}</div></div>
                    <div><span class="text-muted small">Pembayaran</span><div>${this.escapeHtml(this.getPaymentLabel(tx.paymentMethod))}</div></div>
                    <div><span class="text-muted small">Status</span><div>${this.getStatusBadge(tx.status)} ${this.getSyncBadge(tx)}</div></div>
                    <div><span class="text-muted small">Sumber</span><div>${tx.offlineOrigin ? 'Offline / Lokal' : 'Server'}</div></div>
                    <div><span class="text-muted small">Total</span><div class="txn-detail-total">${this.escapeHtml(this.formatCurrency(tx.total))}</div></div>
                </div>
                ${tx.syncStatus === 'failed' && tx.lastError ? `<p class="text-danger small">Error sinkronisasi: ${this.escapeHtml(tx.lastError)}</p>` : ''}
                ${items}
            `,
            footer: `
                <button type="button" class="btn btn-secondary" data-result="close">Tutup</button>
                <button type="button" class="btn btn-primary" data-result="reprint" ${printDisabled ? 'disabled' : ''}>Cetak Ulang Struk</button>
            `
        }).then(result => {
            if (result === 'reprint') this.reprintTransaction(tx.id);
        });
    }

    exportCsv() {
        const list = this.getFilteredTransactions();
        if (!list.length) {
            this.notification.warning('Tidak ada transaksi untuk diekspor');
            return;
        }
        const header = ['ID', 'Tanggal', 'Pelanggan', 'Kasir', 'Item', 'Metode', 'Total', 'Status', 'Sync'];
        const escape = (v) => {
            const str = String(v ?? '');
            return /[",\n]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
        };
        const rows = list.map(tx => [
            tx.id, new Date(tx.date).toISOString(), tx.customerName, tx.cashierName,
            tx.itemsCount, this.getPaymentLabel(tx.paymentMethod), tx.total, tx.status, tx.syncStatus
        ]);
        const csv = [header, ...rows].map(r => r.map(escape).join(',')).join('\n');
        const dateTag = new Date().toISOString().slice(0, 10);
        try {
            const exporter = this.app?.modules?.export;
            if (exporter && typeof exporter.downloadFile === 'function') {
                exporter.downloadFile(csv, `transaksi-${dateTag}.csv`, 'text/csv;charset=utf-8');
            } else {
                const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `transaksi-${dateTag}.csv`;
                document.body.appendChild(a);
                a.click();
                a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
            this.notification.success(`${list.length} transaksi diekspor ke CSV`);
        } catch (error) {
            console.error('Export transactions failed:', error);
            this.notification.error('Gagal mengekspor transaksi');
        }
    }

    async render() {
        const printDisabled = !!this.receipt?.isDisabled?.();
        return `
            <div class="transactions-page">
                <div class="page-header">
                    <h1>Riwayat Transaksi</h1>
                    <div class="header-actions">
                        <button type="button" class="btn btn-secondary" id="txn-export-btn">
                            <i class="icon-download"></i> Export CSV
                        </button>
                        <button type="button" class="btn btn-primary" id="go-pos-btn">
                            <i class="icon-plus"></i> Transaksi Baru
                        </button>
                    </div>
                </div>

                <div id="transactions-summary"></div>

                <div class="card transactions-card">
                    <div class="card-body">
                        <div class="txn-filters">
                            <div class="form-group txn-filter-search">
                                <label for="txn-search">Cari Transaksi</label>
                                <input type="search" id="txn-search" class="form-input" placeholder="ID, pelanggan, atau kasir...">
                            </div>
                            <div class="form-group">
                                <label for="txn-payment-filter">Pembayaran</label>
                                <select id="txn-payment-filter" class="form-select">
                                    <option value="">Semua Metode</option>
                                    <option value="cash">Tunai</option>
                                    <option value="card">Kartu</option>
                                    <option value="qris">QRIS</option>
                                    <option value="transfer">Transfer</option>
                                </select>
                            </div>
                            <div class="form-group">
                                <label for="txn-status-filter">Status</label>
                                <select id="txn-status-filter" class="form-select">
                                    <option value="">Semua Status</option>
                                    <option value="completed">Selesai</option>
                                    <option value="voided">Void</option>
                                    <option value="refunded">Refund</option>
                                </select>
                            </div>
                            <div class="form-group">
                                <label for="txn-sync-filter">Status Sinkron</label>
                                <select id="txn-sync-filter" class="form-select">
                                    <option value="">Semua</option>
                                    <option value="pending">Pending Sync</option>
                                    <option value="synced">Synced</option>
                                    <option value="failed">Sync Failed</option>
                                </select>
                            </div>
                            <div class="form-group txn-filter-action">
                                <label>&nbsp;</label>
                                <button type="button" class="btn btn-secondary" id="txn-reset-filter">Reset</button>
                            </div>
                        </div>
                        ${printDisabled ? `<p class="txn-print-notice" role="status">Pencetakan struk sedang dinonaktifkan di Pengaturan Struk.</p>` : ''}
                    </div>
                    <div class="table-responsive txn-table-wrap" id="transactions-table">
                        <table class="table table-hover">
                            <thead>
                                <tr>
                                    <th>ID</th>
                                    <th>Tanggal</th>
                                    <th>Pelanggan</th>
                                    <th>Kasir</th>
                                    <th class="text-center">Item</th>
                                    <th>Pembayaran</th>
                                    <th class="text-end">Total</th>
                                    <th class="text-end">Aksi</th>
                                </tr>
                            </thead>
                            <tbody id="transactions-table-body">
                                <tr><td colspan="8" class="text-center">Memuat transaksi...</td></tr>
                            </tbody>
                        </table>
                    </div>
                    <div class="txn-cards" id="transactions-cards"></div>
                </div>
            </div>
        `;
    }
}
