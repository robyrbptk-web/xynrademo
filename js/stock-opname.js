// XYNRA SYSTEM - Stock Opname Module (offline-capable)
import * as OfflineDB from './offline-db.js';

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
        this._sessionDetails = new Map();
        this._loaded = false;
        this.filters = { category: 'all', status: 'all' };
    }

    async init(app) {
        this.app = app;
        this.bindEvents();
        this.renderSessionList();
        if (this.currentSession) {
            this.renderSession();
        } else {
            this.renderEmptyState();
        }
    }

    isQueued(error) {
        return !!error && (
            error.data?.queued === true ||
            (typeof this.api.isQueued === 'function' && this.api.isQueued(error)) ||
            (error.status === 0 && /offline|queued/i.test(error.message || ''))
        );
    }

    hydrateSessions(list) {
        this._sessionDetails = new Map();
        this.sessions = (Array.isArray(list) ? list : []).filter(Boolean).map(session => {
            const detail = { ...session };
            this._sessionDetails.set(String(session.id), detail);
            const itemCount = Array.isArray(session.items)
                ? session.items.length
                : (session.items ?? 0);
            return { ...session, items: itemCount };
        });
    }

    async loadOfflineFallback() {
        let cached = null;
        try { cached = await OfflineDB.loadCachedMasterData(); } catch (_) {}
        const inventoryProducts = this.app?.modules?.inventory?.products;
        this.products = Array.isArray(cached?.products) && cached.products.length
            ? cached.products
            : (Array.isArray(inventoryProducts) && inventoryProducts.length ? inventoryProducts : this.getMockProducts());

        let cachedSessions = [];
        try { cachedSessions = (await OfflineDB.getStockOpnameSessions()) || []; } catch (_) {}
        // Merge cached sessions (with items arrays, written by offline save) so
        // they can be reopened offline without losing counted quantities.
        const base = this.getMockSessions();
        const byId = new Map(base.map(s => [String(s.id), s]));
        for (const s of cachedSessions) {
            if (s) byId.set(String(s.id), { ...(byId.get(String(s.id)) || {}), ...s });
        }
        this.hydrateSessions(Array.from(byId.values()));
    }

    async loadData() {
        try {
            const [products, sessions] = await Promise.all([
                this.api.getProducts(),
                this.api.getStockOpnameSessions()
            ]);
            const cached = await OfflineDB.loadCachedMasterData().catch(() => null);
            const inventoryProducts = this.app?.modules?.inventory?.products;
            this.products = Array.isArray(products) && products.length
                ? products
                : (Array.isArray(inventoryProducts) && inventoryProducts.length
                    ? inventoryProducts
                    : (Array.isArray(cached?.products) && cached.products.length ? cached.products : this.getMockProducts()));

            const list = Array.isArray(sessions) ? sessions : this.getMockSessions();
            this.hydrateSessions(list);
            // Persist fetched sessions for offline read.
            for (const session of list) {
                try { await OfflineDB.cacheStockOpname(session); } catch (_) {}
            }
            this._loaded = true;
        } catch (error) {
            console.error('Error loading stock opname data:', error);
            await this.loadOfflineFallback();
            this._loaded = true;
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

        // Filters
        document.getElementById('opname-category-filter')?.addEventListener('change', (e) => {
            this.filters.category = e.target.value || 'all';
            this.renderItemsTable();
        });
        document.getElementById('opname-status-filter')?.addEventListener('change', (e) => {
            this.filters.status = e.target.value || 'all';
            this.renderItemsTable();
        });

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
            noted: false,
            notes: ''
        }));
        this.filters = { category: 'all', status: 'all' };
        this.renderSession();
        this.notification.success('Sesi stock opname baru dimulai');
    }

    loadSession(sessionId) {
        const detail = this._sessionDetails?.get(String(sessionId));
        const session = detail || this.sessions.find(s => s.id === sessionId);
        if (!session) return;

        this.currentSession = { ...session };
        const rawItems = Array.isArray(session.items)
            ? session.items
            : this.products.map(p => ({
                productId: p.id,
                name: p.name,
                barcode: p.barcode,
                category: p.category,
                unit: p.unit,
                systemStock: p.stock,
                countedStock: null,
                variance: null,
                noted: false,
                notes: ''
            }));
        this.opnameItems = rawItems.map(item => ({
            ...item,
            noted: !!item.noted,
            notes: item.notes || '',
            variance: item.countedStock !== null && item.countedStock !== undefined
                ? item.countedStock - item.systemStock
                : null
        }));
        this.filters = { category: 'all', status: 'all' };
        this.renderSession();
    }

    continueSession(sessionId) {
        this.loadSession(sessionId);
    }

    viewSession(sessionId) {
        this.loadSession(sessionId);
        // Make read-only
        document.querySelectorAll('#opname-items input, #opname-item-cards input').forEach(input => input.readOnly = true);
        document.getElementById('save-draft-btn').style.display = 'none';
        document.getElementById('complete-opname-btn').style.display = 'none';
    }

    deleteSession(sessionId) {
        this.modal.confirm('Hapus Sesi', 'Yakin ingin menghapus sesi ini?', async () => {
            let queued = false;
            try {
                try {
                    await this.api.deleteStockOpnameSession(sessionId);
                } catch (error) {
                    if (!this.isQueued(error)) throw error;
                    queued = true;
                }
                this.sessions = this.sessions.filter(s => s.id !== sessionId);
                this._sessionDetails.delete(String(sessionId));
                try { await OfflineDB.deleteData('stockOpname', sessionId); } catch (_) {}
                if (this.currentSession?.id === sessionId) {
                    this.currentSession = null;
                    this.opnameItems = [];
                    this.renderSessionList();
                    this.renderEmptyState();
                } else {
                    this.renderSessionList();
                }
                this.notification.success(queued ? 'Sesi dihapus (offline)' : 'Sesi dihapus');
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

        const sessionInfo = document.getElementById('opname-session-info');
        if (sessionInfo) {
            sessionInfo.innerHTML = `
                <div class="session-info">
                    <span><strong>ID:</strong> ${this.escapeHtml(this.currentSession.id)}</span>
                    <span><strong>Tanggal:</strong> ${new Date(this.currentSession.date).toLocaleDateString('id-ID')}</span>
                    <span><strong>Petugas:</strong> ${this.escapeHtml(this.currentSession.user)}</span>
                    <span><strong>Status:</strong> <span class="badge bg-${this.getStatusColor(this.currentSession.status)}">${this.escapeHtml(this.getStatusLabel(this.currentSession.status))}</span></span>
                </div>
            `;
        }

        const isDraft = this.currentSession.status === 'draft';
        const saveBtn = document.getElementById('save-draft-btn');
        const completeBtn = document.getElementById('complete-opname-btn');
        if (saveBtn) saveBtn.style.display = isDraft ? '' : 'none';
        if (completeBtn) completeBtn.style.display = isDraft ? '' : 'none';

        this.renderFilterOptions();
        this.renderItemsTable();
        this.renderSessionSummary();
        this.renderSessionList();
    }

    renderFilterOptions() {
        const categorySelect = document.getElementById('opname-category-filter');
        if (categorySelect) {
            const categories = [...new Set(this.opnameItems.map(i => String(i.category || '').trim()).filter(Boolean))]
                .sort((a, b) => a.localeCompare(b, 'id'));
            categorySelect.innerHTML = `
                <option value="all">Semua Kategori</option>
                ${categories.map(cat => `<option value="${this.escapeAttr(cat)}">${this.escapeHtml(this.capitalize(cat))}</option>`).join('')}
            `;
            if (categories.includes(this.filters.category)) {
                categorySelect.value = this.filters.category;
            } else {
                this.filters.category = 'all';
                categorySelect.value = 'all';
            }
        }
        const statusSelect = document.getElementById('opname-status-filter');
        if (statusSelect) statusSelect.value = this.filters.status;
    }

    capitalize(value) {
        const text = String(value || '');
        return text ? text.charAt(0).toUpperCase() + text.slice(1) : '';
    }

    renderEmptyState() {
        const info = document.getElementById('opname-session-info');
        if (info) info.innerHTML = '';
        const tbody = document.getElementById('opname-items-body');
        if (tbody) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center">
                        <div class="empty-state" style="padding: var(--space-8) var(--space-4);">
                            <h3>Belum Ada Sesi Stock Opname</h3>
                            <p>Klik "Mulai Stock Opname" untuk memulai sesi baru</p>
                        </div>
                    </td>
                </tr>
            `;
        }
        const cards = document.getElementById('opname-item-cards');
        if (cards) cards.innerHTML = '';
        const count = document.getElementById('opname-filter-count');
        if (count) count.textContent = '';
        const summary = document.getElementById('opname-summary');
        if (summary) summary.innerHTML = '';
        ['save-draft-btn', 'complete-opname-btn', 'export-variance-btn'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) btn.style.display = '';
        });
    }

    getFilteredItems() {
        const filter = document.getElementById('opname-search')?.value.toLowerCase() || '';
        const status = this.filters.status || 'all';
        return this.opnameItems.filter(item => {
            const matchesSearch = !filter ||
                String(item.name || '').toLowerCase().includes(filter) ||
                String(item.barcode || '').toLowerCase().includes(filter) ||
                String(item.category || '').toLowerCase().includes(filter);
            const category = this.filters.category || 'all';
            const matchesCategory = category === 'all' || item.category === category;
            const variance = item.variance;
            const counted = item.countedStock !== null && item.countedStock !== undefined;
            let matchesStatus = true;
            switch (status) {
                case 'uncounted': matchesStatus = !counted; break;
                case 'counted': matchesStatus = counted; break;
                case 'variance': matchesStatus = variance !== null && variance !== 0; break;
                case 'over': matchesStatus = variance !== null && variance > 0; break;
                case 'short': matchesStatus = variance !== null && variance < 0; break;
                case 'match': matchesStatus = variance === 0; break;
                default: matchesStatus = true;
            }
            return matchesSearch && matchesCategory && matchesStatus;
        });
    }

    getVarianceMeta(item) {
        const variance = item.variance;
        if (variance === null || variance === undefined) {
            return { cls: 'text-muted', text: '-', arrow: '', rowClass: '' };
        }
        if (variance > 0) {
            return {
                cls: 'text-success',
                text: `+${variance} ${item.unit || ''} · Lebih`.trim(),
                arrow: '▲',
                rowClass: 'table-success'
            };
        }
        if (variance < 0) {
            return {
                cls: 'text-danger',
                text: `${variance} ${item.unit || ''} · Kurang`.trim(),
                arrow: '▼',
                rowClass: 'table-danger'
            };
        }
        return { cls: 'text-muted', text: `0 ${item.unit || ''} · Sesuai`.trim(), arrow: '', rowClass: '' };
    }

    renderItemsTable() {
        const tbody = document.getElementById('opname-items-body');
        if (!tbody) return;

        const filteredItems = this.getFilteredItems();
        const count = document.getElementById('opname-filter-count');
        if (count) {
            count.textContent = this.opnameItems.length
                ? `Menampilkan ${filteredItems.length} dari ${this.opnameItems.length} produk`
                : '';
        }

        const isDraft = this.currentSession?.status === 'draft';
        if (!filteredItems.length) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="8" class="text-center">
                        <div class="empty-state compact">
                            <p>Tidak ada produk yang sesuai filter.</p>
                        </div>
                    </td>
                </tr>
            `;
            this.renderMobileCards([], isDraft);
            return;
        }

        tbody.innerHTML = filteredItems.map(item => {
            const variance = this.getVarianceMeta(item);
            const counted = item.countedStock !== null && item.countedStock !== undefined;
            return `
                <tr class="${variance.rowClass}" data-id="${this.escapeAttr(item.productId)}">
                    <td class="opname-col-barcode">${this.escapeHtml(item.barcode || '-')}</td>
                    <td>
                        <div class="opname-product-name">${this.escapeHtml(item.name)}</div>
                        <div class="opname-product-unit text-muted small">${this.escapeHtml(item.unit || '')}</div>
                    </td>
                    <td>${this.escapeHtml(item.category)}</td>
                    <td class="text-center">${Number(item.systemStock) || 0} ${this.escapeHtml(item.unit || '')}</td>
                    <td class="text-center">
                        <input type="number" class="form-input form-input-sm counted-input"
                               data-id="${this.escapeAttr(item.productId)}"
                               value="${counted ? this.escapeAttr(item.countedStock) : ''}"
                               min="0" step="1" inputmode="numeric"
                               aria-label="Stok fisik ${this.escapeAttr(item.name)}"
                               ${isDraft ? '' : 'readonly'}>
                    </td>
                    <td class="text-center ${variance.cls} opname-variance-cell" data-variance="${variance.arrow}">${variance.arrow ? `${variance.arrow} ` : ''}${this.escapeHtml(variance.text)}</td>
                    <td class="text-center">
                        <input type="checkbox" class="noted-checkbox" data-id="${this.escapeAttr(item.productId)}"
                               aria-label="Catat variansi ${this.escapeAttr(item.name)}"
                               ${item.noted ? 'checked' : ''} ${isDraft ? '' : 'disabled'}>
                    </td>
                    <td>
                        <input type="text" class="form-input form-input-sm opname-note-input"
                               data-id="${this.escapeAttr(item.productId)}"
                               value="${this.escapeAttr(item.notes || '')}"
                               placeholder="Catatan penyesuaian"
                               aria-label="Catatan ${this.escapeAttr(item.name)}"
                               ${isDraft ? '' : 'readonly'}>
                    </td>
                </tr>
            `;
        }).join('');

        // Bind input events
        tbody.querySelectorAll('.counted-input').forEach(input => {
            input.addEventListener('change', (e) => this.updateCountedStock(e.target.dataset.id, e.target.value));
            input.addEventListener('blur', (e) => this.updateCountedStock(e.target.dataset.id, e.target.value));
        });

        tbody.querySelectorAll('.noted-checkbox').forEach(cb => {
            cb.addEventListener('change', (e) => this.toggleNoted(e.target.dataset.id, e.target.checked));
        });

        tbody.querySelectorAll('.opname-note-input').forEach(input => {
            input.addEventListener('change', (e) => this.updateNotes(e.target.dataset.id, e.target.value));
        });

        this.renderMobileCards(filteredItems, isDraft);
    }

    renderMobileCards(filteredItems, isDraft = true) {
        const container = document.getElementById('opname-item-cards');
        if (!container) return;
        if (!filteredItems.length) {
            container.innerHTML = `<div class="empty-state compact"><p>Tidak ada produk yang sesuai filter.</p></div>`;
            return;
        }
        container.innerHTML = filteredItems.map(item => {
            const variance = this.getVarianceMeta(item);
            const counted = item.countedStock !== null && item.countedStock !== undefined;
            return `
                <article class="opname-card ${variance.rowClass}" data-id="${this.escapeAttr(item.productId)}">
                    <div class="opname-card-head">
                        <div class="opname-card-title">
                            <strong>${this.escapeHtml(item.name)}</strong>
                            <span class="text-muted small">${this.escapeHtml(item.barcode || '-')} · ${this.escapeHtml(this.capitalize(item.category))}</span>
                        </div>
                        <span class="opname-card-system">Sistem: <strong>${Number(item.systemStock) || 0}</strong> ${this.escapeHtml(item.unit || '')}</span>
                    </div>
                    <div class="opname-card-grid">
                        <label class="opname-card-field">
                            <span>Stok Fisik</span>
                            <input type="number" class="form-input opname-card-input"
                                   data-id="${this.escapeAttr(item.productId)}"
                                   value="${counted ? this.escapeAttr(item.countedStock) : ''}"
                                   min="0" step="1" inputmode="numeric"
                                   placeholder="0"
                                   ${isDraft ? '' : 'readonly'}>
                        </label>
                        <div class="opname-card-field">
                            <span>Variansi</span>
                            <div class="opname-card-variance ${variance.cls}" data-variance="${variance.arrow}">
                                ${variance.arrow ? `${variance.arrow} ` : ''}${this.escapeHtml(variance.text)}
                            </div>
                        </div>
                    </div>
                    <div class="opname-card-note-row">
                        <label class="opname-card-check">
                            <input type="checkbox" class="opname-card-checked" data-id="${this.escapeAttr(item.productId)}"
                                   ${item.noted ? 'checked' : ''} ${isDraft ? '' : 'disabled'}>
                            <span>Catat</span>
                        </label>
                        <input type="text" class="form-input opname-card-note"
                               data-id="${this.escapeAttr(item.productId)}"
                               value="${this.escapeAttr(item.notes || '')}"
                               placeholder="Catatan penyesuaian"
                               aria-label="Catatan ${this.escapeAttr(item.name)}"
                               ${isDraft ? '' : 'readonly'}>
                    </div>
                </article>
            `;
        }).join('');

        container.querySelectorAll('.opname-card-input').forEach(input => {
            input.addEventListener('change', (e) => this.updateCountedStock(e.target.dataset.id, e.target.value));
            input.addEventListener('blur', (e) => this.updateCountedStock(e.target.dataset.id, e.target.value));
        });
        container.querySelectorAll('.opname-card-checked').forEach(cb => {
            cb.addEventListener('change', (e) => this.toggleNoted(e.target.dataset.id, e.target.checked));
        });
        container.querySelectorAll('.opname-card-note').forEach(input => {
            input.addEventListener('change', (e) => this.updateNotes(e.target.dataset.id, e.target.value));
        });
    }

    parseCountedValue(rawValue) {
        if (rawValue === null || rawValue === undefined) return null;
        const text = String(rawValue).trim();
        if (text === '') return null;
        const parsed = Number(text);
        if (!Number.isFinite(parsed)) return null;
        return Math.max(0, Math.round(parsed));
    }

    updateCountedStock(productId, rawValue) {
        const item = this.opnameItems.find(i => String(i.productId) === String(productId));
        if (!item) return;

        const counted = this.parseCountedValue(rawValue);
        item.countedStock = counted;
        item.variance = counted === null ? null : counted - item.systemStock;

        // Keep both desktop table and mobile card inputs in sync without
        // re-rendering so typing/focus stays intact.
        document.querySelectorAll('.counted-input, .opname-card-input').forEach(input => {
            if (input.dataset.id !== String(productId)) return;
            if (input.value !== String(rawValue ?? '')) input.value = counted === null ? '' : String(counted);
        });

        // Update the affected row in place (keeps input focus) so variance,
        // row coloring and summary stay in sync immediately.
        const rows = document.querySelectorAll('#opname-items-body tr[data-id]');
        const row = Array.from(rows).find(tr => tr.dataset.id === String(productId));
        if (row) {
            const variance = this.getVarianceMeta(item);
            row.classList.toggle('table-success', variance.rowClass === 'table-success');
            row.classList.toggle('table-danger', variance.rowClass === 'table-danger');
            const varianceCell = row.children[5];
            if (varianceCell) {
                varianceCell.className = `text-center ${variance.cls} opname-variance-cell`;
                varianceCell.dataset.variance = variance.arrow;
                varianceCell.textContent = `${variance.arrow ? `${variance.arrow} ` : ''}${variance.text}`;
            }
        }

        const card = Array.from(document.querySelectorAll('#opname-item-cards .opname-card')).find(el => el.dataset.id === String(productId));
        if (card) {
            const variance = this.getVarianceMeta(item);
            card.classList.toggle('table-success', variance.rowClass === 'table-success');
            card.classList.toggle('table-danger', variance.rowClass === 'table-danger');
            const varianceEl = card.querySelector('.opname-card-variance');
            if (varianceEl) {
                varianceEl.className = `opname-card-variance ${variance.cls}`;
                varianceEl.dataset.variance = variance.arrow;
                varianceEl.textContent = `${variance.arrow ? `${variance.arrow} ` : ''}${variance.text}`;
            }
        }

        this.renderSessionSummary();
        // Status filter results can change once an item is counted.
        if (this.filters.status !== 'all' && this.currentSession?.status === 'draft') {
            const active = document.activeElement;
            const isEditingInput = active && (active.classList.contains('counted-input') || active.classList.contains('opname-card-input'));
            if (!isEditingInput) this.renderItemsTable();
        }
    }

    toggleNoted(productId, noted) {
        const item = this.opnameItems.find(i => String(i.productId) === String(productId));
        if (item) item.noted = noted;
        document.querySelectorAll('.noted-checkbox, .opname-card-checked').forEach(cb => {
            if (cb.dataset.id === String(productId)) cb.checked = noted;
        });
        this.renderSessionSummary();
    }

    updateNotes(productId, notes) {
        const item = this.opnameItems.find(i => String(i.productId) === String(productId));
        if (!item) return;
        item.notes = String(notes ?? '').trim();
        document.querySelectorAll('.opname-note-input, .opname-card-note').forEach(input => {
            if (input.dataset.id !== String(productId)) return;
            if (input.value !== (notes ?? '')) input.value = notes ?? '';
        });
    }

    filterItems(query) {
        this.renderItemsTable();
    }

    scanBarcode(barcode) {
        const item = this.opnameItems.find(i => i.barcode === barcode);
        const input = document.getElementById('opname-barcode');

        if (item) {
            // Clear filters that would hide the scanned product.
            this.filters.category = 'all';
            this.filters.status = 'all';
            const categorySelect = document.getElementById('opname-category-filter');
            const statusSelect = document.getElementById('opname-status-filter');
            if (categorySelect) categorySelect.value = 'all';
            if (statusSelect) statusSelect.value = 'all';
            const searchInput = document.getElementById('opname-search');
            if (searchInput) searchInput.value = '';
            this.renderItemsTable();

            // Focus on the counted input for this item
            const countedInput = Array.from(document.querySelectorAll('.counted-input')).find(el => el.dataset.id === String(item.productId));
            const mobileInput = Array.from(document.querySelectorAll('.opname-card-input')).find(el => el.dataset.id === String(item.productId));
            const target = countedInput || mobileInput;
            if (target) {
                target.focus();
                target.select();
                this.notification.success(`Ditemukan: ${item.name} (Stok sistem: ${item.systemStock})`);
            }
        } else {
            this.notification.error('Barcode tidak ditemukan');
        }
        if (input) input.value = '';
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
                <td>${this.escapeHtml(session.id)}</td>
                <td>${new Date(session.date).toLocaleDateString('id-ID')}</td>
                <td>${this.escapeHtml(session.user)}</td>
                <td><span class="badge bg-${this.getStatusColor(session.status)}">${this.escapeHtml(this.getStatusLabel(session.status))}</span></td>
                <td class="text-center">${Number(session.items) || 0}</td>
                <td class="text-center">${Number(session.variances) || 0}</td>
                <td class="text-center ${session.totalVariance > 0 ? 'text-success' : session.totalVariance < 0 ? 'text-danger' : ''}">${session.totalVariance > 0 ? '+' : ''}${Number(session.totalVariance) || 0}</td>
                <td>
                    <div class="btn-group">
                        ${session.status === 'draft' ? `
                            <button class="btn-icon opname-action-btn" data-action="continue" data-session="${this.escapeAttr(session.id)}" title="Lanjutkan"><i class="icon-play"></i></button>
                        ` : `
                            <button class="btn-icon opname-action-btn" data-action="view" data-session="${this.escapeAttr(session.id)}" title="Lihat"><i class="icon-eye"></i></button>
                        `}
                        <button class="btn-icon opname-action-btn" data-action="delete" data-session="${this.escapeAttr(session.id)}" title="Hapus"><i class="icon-trash"></i></button>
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

        let queued = false;
        try {
            try {
                await this.api.saveStockOpnameSession(this.currentSession);
            } catch (error) {
                if (!this.isQueued(error)) throw error;
                queued = true;
            }

            // Update local sessions list + durable offline snapshot (works offline).
            const idx = this.sessions.findIndex(s => s.id === this.currentSession.id);
            const summary = { ...this.getSessionSummary(), items: this.opnameItems.length };
            const detail = { ...this.currentSession, items: [...this.opnameItems] };
            this._sessionDetails.set(String(this.currentSession.id), detail);
            if (idx >= 0) {
                this.sessions[idx] = { ...this.currentSession, ...summary };
            } else {
                this.sessions.unshift({ ...this.currentSession, ...summary });
            }
            try { await OfflineDB.cacheStockOpname(detail); } catch (_) {}

            this.renderSessionList();
            this.notification.success(queued ? 'Draft disimpan (offline, akan disinkronkan)' : 'Draft disimpan');
        } catch (error) {
            this.notification.error('Gagal menyimpan draft');
        }
    }

    async completeSession() {
        if (!this.currentSession) return;
        if (this.currentSession.status !== 'draft') return;

        const total = this.opnameItems.length;
        const uncounted = this.opnameItems.filter(i => i.countedStock === null).length;
        const counted = total - uncounted;
        const over = this.opnameItems.filter(i => i.variance !== null && i.variance > 0).length;
        const short = this.opnameItems.filter(i => i.variance !== null && i.variance < 0).length;
        const totalVariance = this.opnameItems.reduce((sum, i) => sum + (i.variance || 0), 0);
        const noted = this.opnameItems.filter(i => i.noted).length;

        const warningHtml = uncounted > 0
            ? `<div class="opname-review-warning"><strong>${uncounted} produk belum dihitung.</strong> Produk yang belum dihitung tidak akan disesuaikan stoknya.</div>`
            : `<div class="opname-review-ok">Semua produk sudah dihitung.</div>`;

        const result = await this.modal.show({
            title: 'Review Sebelum Menyelesaikan Opname',
            size: 'md',
            content: `
                <div class="opname-review">
                    ${warningHtml}
                    <div class="opname-review-grid">
                        <div><span>Total Produk</span><strong>${total}</strong></div>
                        <div><span>Sudah Dihitung</span><strong>${counted}</strong></div>
                        <div><span>Belum Dihitung</span><strong class="${uncounted > 0 ? 'text-warning' : ''}">${uncounted}</strong></div>
                        <div><span>Variansi Lebih</span><strong class="text-success">${over}</strong></div>
                        <div><span>Variansi Kurang</span><strong class="text-danger">${short}</strong></div>
                        <div><span>Total Variansi</span><strong class="${totalVariance > 0 ? 'text-success' : totalVariance < 0 ? 'text-danger' : ''}">${totalVariance > 0 ? '+' : ''}${totalVariance}</strong></div>
                        <div><span>Produk Dicatat</span><strong>${noted}</strong></div>
                        <div><span>ID Sesi</span><strong>${this.escapeHtml(this.currentSession.id)}</strong></div>
                    </div>
                    <p class="text-muted small">Setelah diselesaikan, stok sistem akan disesuaikan dan sesi tidak dapat diedit kembali.</p>
                </div>
            `,
            footer: `
                <button type="button" class="btn btn-secondary" data-result="cancel">Kembali</button>
                <button type="button" class="btn btn-primary" data-result="confirm"><i class="icon-check"></i> Selesaikan Opname</button>
            `
        });
        if (result === 'confirm') {
            await this.finalizeSession();
        }
    }

    async finalizeSession() {
        this.currentSession.status = 'completed';
        this.currentSession.completedAt = new Date().toISOString();
        this.currentSession.items = this.opnameItems;
        const summary = this.getSessionSummary();
        Object.assign(this.currentSession, summary);

        let queued = false;
        let stockOffline = false;
        try {
            try {
                await this.api.completeStockOpnameSession(this.currentSession);
            } catch (error) {
                if (!this.isQueued(error)) throw error;
                queued = true;
            }

            // Apply stock adjustments. Each adjustment is durable: if the
            // backend became unreachable it is queued in the IndexedDB outbox.
            for (const item of this.opnameItems) {
                if (item.variance !== null && item.variance !== 0) {
                    try {
                        await this.api.adjustStock(item.productId, item.variance);
                    } catch (error) {
                        if (!this.isQueued(error)) throw error;
                        stockOffline = true;
                    }
                    // Update local product stock
                    const product = this.products.find(p => String(p.id) === String(item.productId));
                    if (product) product.stock = item.countedStock;
                }
            }

            // Update local sessions list + cache
            const idx = this.sessions.findIndex(s => s.id === this.currentSession.id);
            const detail = { ...this.currentSession, items: [...this.opnameItems] };
            this._sessionDetails.set(String(this.currentSession.id), detail);
            const summaryRow = { ...this.currentSession, ...summary, items: this.opnameItems.length };
            if (idx >= 0) {
                this.sessions[idx] = summaryRow;
            } else {
                this.sessions.unshift(summaryRow);
            }
            try { await OfflineDB.cacheStockOpname(detail); } catch (_) {}

            // Keep inventory cache in sync (stock is server-authoritative; the
            // local mirror reflects confirmed or durably queued adjustments).
            const inv = this.app?.modules?.inventory;
            if (inv) {
                inv.products = this.products;
                if (typeof inv.syncLocalCache === 'function') {
                    try { await inv.syncLocalCache('products'); } catch (_) {}
                }
                try { inv.renderTable(); } catch (_) {}
            }

            // Refresh the current session view so completed sessions become
            // read-only and the draft/complete buttons are hidden immediately.
            this.renderSession();
            const offlineNote = (queued || stockOffline) ? ' (offline, akan disinkronkan)' : '';
            this.notification.success(`Stock opname selesai. Stok diperbarui.${offlineNote}`, undefined, { category: 'stock_opname_completed' });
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
            'Dicatat': item.noted ? 'Ya' : 'Tidak',
            'Catatan': item.notes || ''
        }));

        try {
            const exporter = this.app?.modules?.export;
            if (!exporter) throw new Error('Modul export tidak tersedia');
            exporter.toCSV(data, `variansi-${this.currentSession.id}`);
            this.notification.success('Laporan variansi diekspor');
        } catch (error) {
            console.error('Export variance failed:', error);
            this.notification.error('Gagal mengekspor laporan variansi');
        }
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
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount);
    }

    async render(params, state) {
        if (!this._loaded) await this.loadData();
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
                                <div class="opname-toolbar">
                                    <div class="opname-search-wrap">
                                        <input type="search" id="opname-search" class="form-input" placeholder="Cari produk, barcode, kategori...">
                                        <input type="text" id="opname-barcode" class="form-input opname-barcode-input" placeholder="Scan barcode lalu Enter...">
                                    </div>
                                    <div class="opname-filters">
                                        <select id="opname-category-filter" class="form-select" aria-label="Filter kategori">
                                            <option value="all">Semua Kategori</option>
                                        </select>
                                        <select id="opname-status-filter" class="form-select" aria-label="Filter status stok">
                                            <option value="all">Semua Status</option>
                                            <option value="uncounted">Belum Dihitung</option>
                                            <option value="counted">Sudah Dihitung</option>
                                            <option value="variance">Ada Variansi</option>
                                            <option value="over">Stok Lebih</option>
                                            <option value="short">Stok Kurang</option>
                                            <option value="match">Sesuai Sistem</option>
                                        </select>
                                    </div>
                                    <div class="opname-filter-count text-muted small" id="opname-filter-count" aria-live="polite"></div>
                                </div>

                                <div class="table-responsive opname-table-wrap" id="opname-items-table">
                                    <table class="table opname-table">
                                        <thead>
                                            <tr>
                                                <th>Barcode</th>
                                                <th>Produk</th>
                                                <th>Kategori</th>
                                                <th class="text-center">Stok Sistem</th>
                                                <th class="text-center">Stok Fisik</th>
                                                <th class="text-center">Variansi</th>
                                                <th class="text-center">Catat</th>
                                                <th>Catatan</th>
                                            </tr>
                                        </thead>
                                        <tbody id="opname-items-body"></tbody>
                                    </table>
                                </div>

                                <div class="opname-cards" id="opname-item-cards"></div>
                            </div>

                            <div class="card-body" id="opname-summary"></div>

                            <div class="card-footer opname-footer">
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
