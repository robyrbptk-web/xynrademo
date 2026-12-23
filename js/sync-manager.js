/**
 * XYNRA SYSTEM - Sync Manager (durable IndexedDB-backed outbox)
 *
 * Drives offline-first synchronization:
 *  - Durable outbox in IndexedDB (syncQueue) survives browser close/restart.
 *  - Sends Idempotency-Key header (the transaction UUID) so the server can dedupe.
 *  - Exponential backoff + nextRetryAt; failed items are retained (never deleted).
 *  - Independent backend health probe (not just navigator.onLine) for connectivity state.
 *  - Manual retry button support; sync status events for the connectivity indicator.
 *  - Background SW sync registration with page-side fallback when the app is active/online.
 */

import {
    enqueueSync,
    getSyncQueue,
    getSyncQueueByStatus,
    getDueSyncItems,
    updateSyncQueueItem,
    markSynced,
    markFailed,
    resetFailedToPending,
    backoffDelay,
    purgeSyncedItems,
    setLastSync,
    updateTransactionSync,
    cacheMasterData
} from './offline-db.js';

const SYNC_INTERVAL = 30000; // 30 seconds periodic sweep
const MAX_ATTEMPTS = 8;
const HEALTH_INTERVAL = 60000; // probe backend every 60s when online
const HEALTH_TIMEOUT = 5000;   // 5s probe timeout

function normalizeEndpoint(endpoint) {
    return String(endpoint || '').split('?')[0];
}

export class SyncManager {
    constructor(api, state, notification) {
        this.api = api;
        this.state = state;
        this.notification = notification;
        this.syncing = false;
        this.destroyed = false;
        this.intervalId = null;
        this.healthId = null;
        this.isOnline = navigator.onLine === true;
        this.backendReachable = null; // null = unknown, true/false after probe
        this.listeners = new Set();
        this._bound = {};
        this.lastSyncAt = null;
        this.lastError = null;
    }

    // ============ lifecycle ============

    async init() {
        this._bound.handleOnline = this.handleOnline.bind(this);
        this._bound.handleOffline = this.handleOffline.bind(this);
        this._bound.handleVisibility = this.handleVisibility.bind(this);

        // Initial backend probe (non-blocking).
        this.probeBackend().catch(() => {});

        // Register background sync in the SW (best effort, never block).
        await this.registerBackgroundSync();

        // Periodic sync sweep + health probe.
        this.startPeriodicSync();
        this.startHealthProbe();

        // Native online/offline events.
        window.addEventListener('online', this._bound.handleOnline);
        window.addEventListener('offline', this._bound.handleOffline);
        document.addEventListener('visibilitychange', this._bound.handleVisibility);

        // Sync once if we already have queued items and look online.
        if (this.isOnline) {
            setTimeout(() => { if (!this.destroyed) this.syncQueue(); }, 200);
        }

        console.log('[Sync] Sync manager initialized (durable IndexedDB outbox)');
    }

    destroy() {
        // Mark as destroyed first so any in-flight async sync step stops
        // before touching storage/listeners after teardown (page unload/tests).
        this.destroyed = true;
        if (this.intervalId) clearInterval(this.intervalId);
        if (this.healthId) clearInterval(this.healthId);
        window.removeEventListener('online', this._bound.handleOnline);
        window.removeEventListener('offline', this._bound.handleOffline);
        document.removeEventListener('visibilitychange', this._bound.handleVisibility);
        this.listeners.clear();
    }

    // ============ connectivity / probe ============

    /**
     * Probe the backend /api/health with a timeout. Independent of navigator.onLine.
     * Updates isOnline/backendReachable and notifies listeners.
     */
    async probeBackend() {
        let reachable = false;
        try {
            const controller = new AbortController();
            const timeout = setTimeout(() => controller.abort(), HEALTH_TIMEOUT);
            const response = await fetch('/api/health', {
                method: 'GET',
                cache: 'no-cache',
                credentials: 'same-origin',
                signal: controller.signal
            });
            clearTimeout(timeout);
            reachable = response.ok;
        } catch (_) {
            reachable = false;
            if (this.destroyed) return reachable;
        }

        const wasReachable = this.backendReachable;
        this.backendReachable = reachable;
        this.isOnline = reachable; // treat backend reachability as the source of truth for sync

        if (reachable && wasReachable !== true) {
            this.notify({ type: 'online', backendReachable: true });
        } else if (!reachable && wasReachable !== false) {
            this.notify({ type: 'offline', backendReachable: false });
        }
        return reachable;
    }

    startHealthProbe() {
        if (this.healthId) clearInterval(this.healthId);
        this.healthId = setInterval(() => {
            if (!this.syncing) this.probeBackend();
        }, HEALTH_INTERVAL);
    }

    /**
     * Pull authoritative master data (products/prices/stock, categories, units,
     * customers, suppliers) from the server and refresh the durable local
     * snapshot. Stock always comes from the server; local cached stock is never
     * pushed back to the server outside of explicit mutations.
     */
    async refreshMasterData() {
        if (!this.isOnline) return false;
        try {
            const [products, categories, units, customers, suppliers] = await Promise.all([
                this.api.get('/products'),
                this.api.get('/categories'),
                this.api.get('/units'),
                this.api.get('/customers'),
                this.api.get('/suppliers')
            ]);
            const data = {};
            if (Array.isArray(products)) data.products = products;
            if (Array.isArray(categories)) data.categories = categories;
            if (Array.isArray(units)) data.units = units;
            if (Array.isArray(customers)) data.customers = customers;
            if (Array.isArray(suppliers)) data.suppliers = suppliers;
            if (!this.destroyed) requestAnimationFrame(() => {});
            if (this.destroyed) return false;
            if (Object.keys(data).length) {
                await cacheMasterData(data);
                this.notify({ type: 'master-data-synced' });
                return true;
            }
        } catch (error) {
            console.warn('[Sync] Master data refresh failed:', error?.message || error);
        }
        return false;
    }

    // ============ background sync ============

    async registerBackgroundSync() {
        if (!('serviceWorker' in navigator)) return;
        try {
            const registration = await Promise.race([
                navigator.serviceWorker.ready,
                new Promise((resolve) => setTimeout(() => resolve(null), 3000))
            ]);
            if (registration?.sync) {
                await registration.sync.register('sync-mutations');
            }
        } catch (e) {
            console.log('[Sync] Background sync unavailable:', e);
        }
    }

    // ============ periodic sync ============

    startPeriodicSync() {
        if (this.intervalId) clearInterval(this.intervalId);
        this.intervalId = setInterval(() => {
            if (this.isOnline && this.syncing === false) {
                this.syncQueue();
            }
        }, SYNC_INTERVAL);
    }

    // ============ event handlers ============

    async handleOnline() {
        this.isOnline = true;
        await this.probeBackend();
        this.notify({ type: 'online' });
        if (this.notification) {
            this.notification.success('Koneksi tersambung. Memulai sinkronisasi...', undefined, { category: 'data_sync' });
        }
        await this.syncQueue();
        await this.refreshMasterData();
    }

    handleOffline() {
        this.isOnline = false;
        this.notify({ type: 'offline' });
        if (this.notification) {
            this.notification.warning('Koneksi terputus. Mode offline aktif.', undefined, { category: 'data_sync' });
        }
    }

    async handleVisibility() {
        if (document.visibilityState === 'visible' && this.isOnline && this.syncing === false) {
            await this.syncQueue();
        }
    }

    // ============ enqueue ============

    /**
     * Enqueue a mutation for durable offline sync.
     * @param {string} type - create | update | delete
     * @param {string} endpoint - API endpoint path
     * @param {object} payload - Request payload
     * @param {string} idempotencyKey - UUID v4 (dedup key). Auto-generated if omitted.
     * @returns {Promise<string>} Queue item id
     */
    async enqueue(type, endpoint, payload, idempotencyKey) {
        const key = idempotencyKey || this.generateIdempotencyKey();
        const id = await enqueueSync(type, endpoint, payload, key);
        this.notify({ type: 'enqueued', id, endpoint, mutationType: type, clientTxId: key });

        if (this.isOnline && this.syncing === false) {
            setTimeout(() => { if (!this.destroyed) this.syncQueue(); }, 100);
        }
        return id;
    }

    generateIdempotencyKey() {
        if (crypto.randomUUID) return crypto.randomUUID();
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
        });
    }

    // ============ sync queue ============

    async syncQueue() {
        if (this.destroyed || this.syncing) return;
        if (!this.isOnline) return;

        this.syncing = true;
        this.notify({ type: 'syncing' });

        try {
            const now = new Date().toISOString();

            // Due pending items (never retried / first attempt).
            const pending = await getSyncQueueByStatus('pending');
            const due = await getDueSyncItems();
            const failedCandidates = await getSyncQueueByStatus('failed');
            if (this.destroyed) return;

            // Build a de-duplicated work list: pending first, then failed that are due.
            const byId = new Map();
            for (const item of pending) byId.set(item.id, item);
            for (const item of due) {
                if (item.status === 'failed' && !byId.has(item.id)) byId.set(item.id, item);
            }
            for (const item of failedCandidates) {
                if (item.status === 'failed' && new Date(item.nextRetryAt || 0) <= new Date(now) && !byId.has(item.id)) {
                    byId.set(item.id, item);
                }
            }

            const items = [...byId.values()].sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

            if (items.length === 0) {
                this.syncing = false;
                this.notify({ type: 'idle' });
                return;
            }

            let syncedCount = 0;
            let failedCount = 0;

            for (const item of items) {
                if (this.destroyed) return;
                // Respect per-item max attempts.
                if ((item.attempts || 0) >= (item.maxAttempts || MAX_ATTEMPTS)) {
                    const maxError = `Max attempts reached (${item.maxAttempts || MAX_ATTEMPTS})`;
                    await markFailed(item.id, maxError);
                    await this.updateLocalTransactionStatus(item, 'failed', null, maxError);
                    failedCount++;
                    continue;
                }

                try {
                    const response = await this.executeMutation(item);
                    if (this.destroyed) return;
                    if (response !== false && response !== null && response !== undefined) {
                        // Server confirmed: only now mark both the outbox item and
                        // the local transaction record as synced.
                        await markSynced(item.id);
                        await this.updateLocalTransactionStatus(
                            item,
                            'synced',
                            response?.id ?? item.payload?.id ?? null,
                            null
                        );
                        syncedCount++;
                    } else {
                        await this.backoffItem(item, 'Server returned non-success');
                        await this.updateLocalTransactionStatus(item, 'pending', null, 'Server returned non-success');
                        failedCount++;
                    }
                } catch (error) {
                    if (this.destroyed) return;
                    const isValidation = [400, 401, 403, 404].includes(error.status);
                    if (isValidation) {
                        // Don't retry client errors immediately; mark failed but
                        // retain the item and schedule a backoff retry.
                        const validationError = `Validation error (${error.status}): ${error.message}`;
                        await markFailed(item.id, validationError);
                        const attempts = (item.attempts || 0) + 1;
                        await updateSyncQueueItem(item.id, {
                            attempts,
                            nextRetryAt: new Date(Date.now() + backoffDelay(attempts)).toISOString()
                        });
                        await this.updateLocalTransactionStatus(item, 'failed', null, validationError);
                        failedCount++;
                    } else {
                        await this.backoffItem(item, error.message);
                        if ((item.attempts || 0) >= (item.maxAttempts || MAX_ATTEMPTS)) {
                            const maxError = `Max attempts reached: ${error.message}`;
                            await markFailed(item.id, maxError);
                            await this.updateLocalTransactionStatus(item, 'failed', null, maxError);
                            failedCount++;
                        } else {
                            await this.updateLocalTransactionStatus(item, 'pending', null, error.message);
                            failedCount++;
                        }
                    }
                }
            }

            if (this.destroyed) return;
            if (syncedCount > 0) {
                const nowIso = new Date().toISOString();
                this.lastSyncAt = nowIso;
                try {
                    await setLastSync('transactions', nowIso);
                } catch (_) { /* non-fatal */ }
            }
            if (failedCount > 0) {
                this.lastError = `${failedCount} item gagal disinkronkan`;
            } else if (syncedCount > 0) {
                this.lastError = null;
            }

            // Successful syncs are a good moment to refresh authoritative
            // master data from the server (server stock wins).
            if (syncedCount > 0) {
                try { await this.refreshMasterData(); } catch (_) { /* non-fatal */ }
            }

            this.syncing = false;
            this.notify({
                type: 'sync-complete',
                synced: syncedCount,
                failed: failedCount,
                total: items.length
            });

            if (syncedCount > 0 && this.notification) {
                this.notification.success(`${syncedCount} item disinkronkan`, undefined, { category: 'data_sync' });
            }
            if (failedCount > 0 && this.notification) {
                this.notification.warning(`${failedCount} item gagal disinkronkan, akan dicoba lagi`, undefined, { category: 'data_sync' });
            }

        } catch (error) {
            if (this.destroyed) return;
            console.error('[Sync] Sync error:', error);
            this.lastError = error?.message || 'Sinkronisasi gagal';
            this.syncing = false;
            this.notify({ type: 'sync-error', error: error.message });
        } finally {
            this.syncing = false;
        }
    }

    async backoffItem(item, errorMessage) {
        const newAttempts = (item.attempts || 0) + 1;
        const nextRetry = new Date(Date.now() + backoffDelay(newAttempts)).toISOString();
        await updateSyncQueueItem(item.id, {
            attempts: newAttempts,
            lastError: errorMessage,
            nextRetryAt: nextRetry,
            status: 'pending' // keep pending so the backoff timer governs retry
        });
    }

    async executeMutation(item) {
        const { type, endpoint, payload } = item;
        // skipQueue: any failure while syncing is handled by the retry/backoff
        // logic below — never re-queue the same mutation from inside API.request.
        const options = { idempotencyKey: item.clientTxId, skipQueue: true };

        switch (type) {
            case 'create':
                return this.api.post(endpoint, payload, options);
            case 'update':
                return this.api.put(endpoint, payload, options);
            case 'delete':
                return this.api.delete(endpoint, options);
            default:
                return false;
        }
    }

    /**
     * Mirror outbox results onto the durable local transaction record so the
     * Transaction History offline badge reflects Pending Sync / Synced / Sync Failed.
     */
    async updateLocalTransactionStatus(item, syncStatus, serverId = null, error = null) {
        if (!item) return;
        const endpoint = normalizeEndpoint(item.endpoint);
        if (endpoint !== '/transactions') return;
        const txId = item.payload?.id || item.clientTxId;
        if (!txId) return;
        try {
            await updateTransactionSync(txId, syncStatus, serverId, error);
        } catch (_) { /* record may not exist (e.g. non-sale mutation) */ }
    }

    // ============ manual retry / status ============

    async retryFailed() {
        const count = await resetFailedToPending();
        this.notify({ type: 'retried', count });
        if (this.isOnline) {
            await this.syncQueue();
        }
        return count;
    }

    async manualSync() {
        await this.probeBackend();
        if (this.destroyed) return;
        await this.syncQueue();
        if (!this.destroyed && this.isOnline) await this.refreshMasterData();
    }

    async getStatus() {
        let pending = [];
        let failed = [];
        let synced = [];
        try {
            pending = await getSyncQueueByStatus('pending');
            failed = await getSyncQueueByStatus('failed');
            synced = await getSyncQueueByStatus('synced');
        } catch (_) { /* IndexedDB unavailable */ }
        const errors = [...pending, ...failed]
            .filter(item => item && item.lastError)
            .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
            .slice(0, 3)
            .map(item => ({
                id: item.id,
                endpoint: item.endpoint,
                error: item.lastError,
                attempts: item.attempts || 0
            }));
        return {
            isOnline: this.isOnline,
            backendReachable: this.backendReachable,
            isSyncing: this.syncing,
            pendingCount: pending.length,
            failedCount: failed.length,
            syncedCount: synced.length,
            totalCount: pending.length + failed.length,
            lastSyncAt: this.lastSyncAt,
            lastError: this.lastError || (errors[0]?.error ?? null),
            errors
        };
    }

    // ============ events ============

    subscribe(callback) {
        this.listeners.add(callback);
        return () => this.listeners.delete(callback);
    }

    notify(event) {
        this.listeners.forEach((cb) => {
            try { cb(event); } catch (e) { console.error(e); }
        });
    }
}

export default SyncManager;
