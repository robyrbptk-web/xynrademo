/**
 * XYNRA SYSTEM - Connectivity Indicator
 *
 * Header status pill reflecting real sync/queue state:
 *   ONLINE / OFFLINE / SYNCING / SYNC ERROR / PENDING SYNC
 *
 * Features:
 *  - Pending count badge (items waiting to sync).
 *  - Last successful sync timestamp (persisted in IndexedDB meta).
 *  - Manual sync button (re-probes backend + flushes the durable outbox).
 *  - Error details popover (from failed/pending sync queue items).
 *  - Backend reachability is probed independently of navigator.onLine.
 */

import * as OfflineDB from './offline-db.js';

export const CONNECTIVITY_STATES = {
    online: { label: 'ONLINE', className: 'online' },
    offline: { label: 'OFFLINE', className: 'offline' },
    syncing: { label: 'SYNCING', className: 'syncing' },
    'sync-error': { label: 'SYNC ERROR', className: 'error' },
    pending: { label: 'PENDING SYNC', className: 'pending' }
};

export class ConnectivityIndicator {
    constructor(syncManager = null, options = {}) {
        this.syncManager = syncManager;
        this.options = options;
        this.unsubscribe = null;
        this.bound = {};
        this.state = 'online';
        this.pendingCount = 0;
        this.failedCount = 0;
        this.lastSync = null;
        this.lastError = null;
        this.detailsOpen = false;
        this.isSyncing = false;
        this._refreshTimer = null;
    }

    async init() {
        this.el = document.getElementById('connection-status');
        this.textEl = document.getElementById('connection-status-text');
        this.pendingEl = document.getElementById('connection-status-pending');
        this.syncBtn = document.getElementById('connection-sync-btn');
        this.detailsEl = document.getElementById('connection-details');
        this.detailsStateEl = document.getElementById('connection-details-state');
        this.detailsPendingEl = document.getElementById('connection-details-pending');
        this.detailsFailedEl = document.getElementById('connection-details-failed');
        this.detailsLastSyncEl = document.getElementById('connection-details-last-sync');
        this.detailsErrorEl = document.getElementById('connection-details-error');

        this.bindEvents();
        this.subscribe();

        // Restore last successful sync time from durable storage.
        try {
            this.lastSync = await OfflineDB.getLastSync('transactions');
        } catch (_) { /* ignore */ }

        await this.refresh();
        return this;
    }

    bindEvents() {
        if (this.el) {
            this.bound.handleClick = (event) => {
                if (event.target.closest('#connection-sync-btn')) return;
                this.toggleDetails();
            };
            this.bound.handleKeydown = (event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    this.toggleDetails();
                } else if (event.key === 'Escape') {
                    this.closeDetails();
                }
            };
            this.el.addEventListener('click', this.bound.handleClick);
            this.el.addEventListener('keydown', this.bound.handleKeydown);
            if (!this.el.hasAttribute('tabindex')) this.el.setAttribute('tabindex', '0');
            this.el.setAttribute('aria-expanded', 'false');
        }

        if (this.syncBtn) {
            this.bound.handleSyncClick = async (event) => {
                event.preventDefault();
                event.stopPropagation();
                await this.manualSync();
            };
            this.syncBtn.addEventListener('click', this.bound.handleSyncClick);
        }

        this.bound.handleOutsideClick = (event) => {
            if (!this.detailsOpen) return;
            if (this.el && !this.el.contains(event.target)) this.closeDetails();
        };
        document.addEventListener('click', this.bound.handleOutsideClick);

        this.bound.handleOnline = () => this.refresh();
        this.bound.handleOffline = () => this.refresh();
        window.addEventListener('online', this.bound.handleOnline);
        window.addEventListener('offline', this.bound.handleOffline);
    }

    subscribe() {
        if (!this.syncManager || typeof this.syncManager.subscribe !== 'function') return;
        this.unsubscribe = this.syncManager.subscribe((event) => this.handleSyncEvent(event));
    }

    handleSyncEvent(event) {
        if (!event) return;
        switch (event.type) {
            case 'syncing':
                this.isSyncing = true;
                this.applyState('syncing');
                break;
            case 'sync-complete':
                this.isSyncing = false;
                if (event.synced > 0) this.lastSync = new Date().toISOString();
                if (event.failed > 0) this.lastError = `${event.failed} item gagal disinkronkan`;
                else this.lastError = null;
                this.refresh();
                break;
            case 'sync-error':
                this.isSyncing = false;
                this.lastError = event.error || 'Sinkronisasi gagal';
                this.refresh();
                break;
            case 'enqueued':
                this.refresh();
                break;
            default:
                this.refresh();
                break;
        }
    }

    async refresh() {
        let status = null;
        if (this.syncManager && typeof this.syncManager.getStatus === 'function') {
            try {
                status = await this.syncManager.getStatus();
            } catch (_) { status = null; }
        }
        const online = typeof navigator !== 'undefined' ? navigator.onLine !== false : true;
        const backendReachable = status?.backendReachable;

        this.pendingCount = Number(status?.pendingCount || 0);
        this.failedCount = Number(status?.failedCount || 0);
        if (status) {
            this.isSyncing = Boolean(status.isSyncing);
            if (status.lastSyncAt) this.lastSync = status.lastSyncAt;
            if (status.lastError) this.lastError = status.lastError;
        }
        if (this.isSyncing) {
            this.applyState('syncing');
            return;
        }

        // Offline wins when the browser is offline OR the backend probe failed
        // (reachability is probed separately from navigator.onLine).
        if (!online || backendReachable === false) {
            this.applyState('offline');
            return;
        }

        if (this.failedCount > 0) {
            this.applyState('sync-error');
            return;
        }

        if (this.pendingCount > 0) {
            this.applyState('pending');
            return;
        }

        this.applyState('online');
    }

    applyState(stateKey) {
        const meta = CONNECTIVITY_STATES[stateKey] || CONNECTIVITY_STATES.online;
        this.state = stateKey;

        if (this.el) {
            Object.values(CONNECTIVITY_STATES).forEach((s) => {
                this.el.classList.remove(s.className);
            });
            this.el.classList.add(meta.className);
            this.el.dataset.state = stateKey;
            this.el.setAttribute('aria-label', `Status koneksi: ${meta.label}`);
        }

        if (this.textEl) this.textEl.textContent = meta.label;

        if (this.pendingEl) {
            if (this.pendingCount > 0) {
                this.pendingEl.hidden = false;
                this.pendingEl.textContent = String(this.pendingCount);
                this.pendingEl.title = `${this.pendingCount} transaksi menunggu sinkronisasi`;
            } else {
                this.pendingEl.hidden = true;
                this.pendingEl.textContent = '';
            }
        }

        this.renderDetails();
    }

    renderDetails() {
        if (this.detailsStateEl) {
            const meta = CONNECTIVITY_STATES[this.state] || CONNECTIVITY_STATES.online;
            this.detailsStateEl.textContent = meta.label;
        }
        if (this.detailsPendingEl) this.detailsPendingEl.textContent = String(this.pendingCount);
        if (this.detailsFailedEl) this.detailsFailedEl.textContent = String(this.failedCount);

        if (this.detailsLastSyncEl) {
            this.detailsLastSyncEl.textContent = this.lastSync
                ? this.formatTime(this.lastSync)
                : 'Belum pernah';
        }

        if (this.detailsErrorEl) {
            const parts = [];
            if (this.lastError) parts.push(this.lastError);
            if (this.failedCount > 0 && !this.lastError) {
                parts.push(`${this.failedCount} item gagal disinkronkan`);
            }
            if (this.pendingCount > 0) {
                parts.push(`${this.pendingCount} item menunggu koneksi`);
            }
            if (parts.length > 0) {
                this.detailsErrorEl.hidden = false;
                this.detailsErrorEl.textContent = parts.join(' · ');
            } else {
                this.detailsErrorEl.hidden = true;
                this.detailsErrorEl.textContent = '';
            }
        }
    }

    toggleDetails() {
        if (this.detailsOpen) this.closeDetails();
        else this.openDetails();
    }

    openDetails() {
        this.detailsOpen = true;
        if (this.detailsEl) this.detailsEl.hidden = false;
        if (this.el) {
            this.el.setAttribute('aria-expanded', 'true');
            this.el.classList.add('details-open');
        }
        this.renderDetails();
    }

    closeDetails() {
        this.detailsOpen = false;
        if (this.detailsEl) this.detailsEl.hidden = true;
        if (this.el) {
            this.el.setAttribute('aria-expanded', 'false');
            this.el.classList.remove('details-open');
        }
    }

    async manualSync() {
        const manager = this.syncManager;
        if (!manager) return;
        if (this.syncBtn) {
            this.syncBtn.disabled = true;
            this.syncBtn.classList.add('spinning');
        }
        this.applyState('syncing');
        try {
            if (typeof manager.manualSync === 'function') {
                await manager.manualSync();
            }
        } catch (error) {
            this.lastError = error?.message || 'Sinkronisasi gagal';
        } finally {
            if (this.syncBtn) {
                this.syncBtn.disabled = false;
                this.syncBtn.classList.remove('spinning');
            }
            this.isSyncing = false;
            await this.refresh();
        }
    }

    formatTime(value) {
        const date = value ? new Date(value) : null;
        if (!date || Number.isNaN(date.getTime())) return '-';
        return date.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }

    destroy() {
        try { if (this.unsubscribe) this.unsubscribe(); } catch (_) { /* ignore */ }
        if (this.el && this.bound.handleClick) this.el.removeEventListener('click', this.bound.handleClick);
        if (this.el && this.bound.handleKeydown) this.el.removeEventListener('keydown', this.bound.handleKeydown);
        if (this.syncBtn && this.bound.handleSyncClick) this.syncBtn.removeEventListener('click', this.bound.handleSyncClick);
        if (this.bound.handleOutsideClick) document.removeEventListener('click', this.bound.handleOutsideClick);
        if (this.bound.handleOnline) window.removeEventListener('online', this.bound.handleOnline);
        if (this.bound.handleOffline) window.removeEventListener('offline', this.bound.handleOffline);
        if (this._refreshTimer) clearTimeout(this._refreshTimer);
        this._refreshTimer = null;
    }
}

export default ConnectivityIndicator;
