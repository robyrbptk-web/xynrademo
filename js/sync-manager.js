/**
 * XYNRA SYSTEM - Sync Manager
 * Background sync for offline mutations with conflict handling
 */

import {
    enqueueSync,
    getSyncQueue,
    getSyncQueueByStatus,
    updateSyncQueueItem,
    markSynced,
    markFailed,
    retryFailedItems,
    removeSyncQueueItem,
    purgeSyncQueue
} from './offline-db.js';

const SYNC_INTERVAL = 30000; // 30 seconds
const MAX_ATTEMPTS = 5;

export class SyncManager {
    constructor(api, state, notification) {
        this.api = api;
        this.state = state;
        this.notification = notification;
        this.syncing = false;
        this.intervalId = null;
        this.isOnline = navigator.onLine;
        this.listeners = new Set();
    }

    /**
     * Initialize sync manager
     */
    async init() {
        // Initial purge of old items
        await purgeSyncQueue();

        // Register sync event for background sync (never wait forever for the SW)
        if ('serviceWorker' in navigator) {
            try {
                const registration = await Promise.race([
                    navigator.serviceWorker.ready,
                    new Promise(resolve => setTimeout(() => resolve(null), 3000))
                ]);
                if (registration?.sync) {
                    try {
                        await registration.sync.register('sync-mutations');
                    } catch (e) {
                        console.log('[Sync] Background sync not supported yet:', e);
                    }
                }
            } catch (e) {
                console.log('[Sync] Background sync unavailable:', e);
            }
        }

        // Start periodic sync if online
        this.startPeriodicSync();

        // Listen to online/offline events
        window.addEventListener('online', this.handleOnline.bind(this));
        window.addEventListener('offline', this.handleOffline.bind(this));

        // Listen to page visibility change
        document.addEventListener('visibilitychange', this.handleVisibility.bind(this));

        console.log('[Sync] Sync manager initialized');
    }

    /**
     * Start periodic sync
     */
    startPeriodicSync() {
        if (this.intervalId) clearInterval(this.intervalId);
        this.intervalId = setInterval(() => {
            if (this.isOnline && this.syncing === false) {
                this.syncQueue();
            }
        }, SYNC_INTERVAL);
    }

    /**
     * Handle online event
     */
    async handleOnline() {
        this.isOnline = true;
        this.notify({ type: 'online' });
        
        if (this.notification) {
            this.notification.success('Koneksi tersambung. Memulai sinkronisasi...');
        }

        // Trigger immediate sync
        await this.syncQueue();
    }

    /**
     * Handle offline event
     */
    handleOffline() {
        this.isOnline = false;
        this.notify({ type: 'offline' });
        
        if (this.notification) {
            this.notification.warning('Koneksi terputus. Mode offline aktif.');
        }
    }

    /**
     * Handle visibility change - sync when tab becomes visible
     */
    async handleVisibility() {
        if (document.visibilityState === 'visible' && this.isOnline && this.syncing === false) {
            await this.syncQueue();
        }
    }

    /**
     * Enqueue a mutation for offline sync
     * @param {string} type - create, update, delete
     * @param {string} endpoint - API endpoint
     * @param {object} payload - Request payload
     * @returns {Promise<string>} Queue item id
     */
    async enqueue(type, endpoint, payload) {
        // Generate idempotency key (UUID v4)
        const idempotencyKey = this.generateIdempotencyKey();
        
        const id = await enqueueSync(type, endpoint, payload, idempotencyKey);
        this.notify({ type: 'enqueued', id, endpoint, type: type });
        
        // If online, try to sync immediately
        if (this.isOnline && this.syncing === false) {
            setTimeout(() => this.syncQueue(), 100);
        }
        
        return id;
    }

    /**
     * Generate UUID v4 for idempotency
     */
    generateIdempotencyKey() {
        if (crypto.randomUUID) {
            return crypto.randomUUID();
        }
        // Fallback for older browsers
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = Math.random() * 16 | 0;
            const v = c === 'x' ? r : (r & 0x3 | 0x8);
            return v.toString(16);
        });
    }

    /**
     * Sync all pending items from queue
     */
    async syncQueue() {
        if (this.syncing) return;
        if (!this.isOnline) return;

        this.syncing = true;
        this.notify({ type: 'syncing' });

        try {
            const pending = await getSyncQueueByStatus('pending');
            const failed = await getSyncQueueByStatus('failed');
            const items = [...pending, ...failed];

            if (items.length === 0) {
                this.notify({ type: 'idle' });
                this.syncing = false;
                return;
            }

            let syncedCount = 0;
            let failedCount = 0;

            for (const item of items) {
                if (item.attempts >= MAX_ATTEMPTS) {
                    await markFailed(item.id, `Max attempts reached (${MAX_ATTEMPTS})`);
                    failedCount++;
                    continue;
                }

                try {
                    const success = await this.executeMutation(item);
                    if (success) {
                        await markSynced(item.id);
                        syncedCount++;
                    } else {
                        await markFailed(item.id, 'Server returned error');
                        failedCount++;
                    }
                } catch (error) {
                    // Network error - keep in queue
                    const newAttempts = (item.attempts || 0) + 1;
                    await updateSyncQueueItem(item.id, {
                        attempts: newAttempts,
                        lastError: error.message
                    });
                    
                    if (newAttempts >= MAX_ATTEMPTS) {
                        await markFailed(item.id, error.message);
                        failedCount++;
                    }
                }
            }

            this.notify({
                type: 'sync-complete',
                synced: syncedCount,
                failed: failedCount,
                total: items.length
            });

            if (syncedCount > 0 && this.notification) {
                this.notification.success(`${syncedCount} transaksi disinkronkan`, undefined, { category: 'data_sync' });
            }
            if (failedCount > 0 && this.notification) {
                this.notification.warning(`${failedCount} transaksi gagal, akan dicoba lagi`, undefined, { category: 'data_sync' });
            }

        } catch (error) {
            console.error('[Sync] Sync error:', error);
            this.notify({ type: 'sync-error', error: error.message });
        } finally {
            this.syncing = false;
        }
    }

    /**
     * Execute a single mutation from queue
     */
    async executeMutation(item) {
        try {
            const { type, endpoint, payload } = item;
            
            switch (type) {
                case 'create':
                    await this.api.post(endpoint, payload, { idempotencyKey: item.clientTxId });
                    return true;
                case 'update':
                    await this.api.put(endpoint, payload, { idempotencyKey: item.clientTxId });
                    return true;
                case 'delete':
                    await this.api.delete(endpoint, { idempotencyKey: item.clientTxId });
                    return true;
                default:
                    return false;
            }
        } catch (error) {
            if (error.status === 400 || error.status === 401 || error.status === 403 || error.status === 404) {
                // Validation errors - don't retry
                throw new Error(`Validation error: ${error.message}`);
            }
            throw error;
        }
    }

    /**
     * Retry failed items
     */
    async retryFailed() {
        const count = await retryFailedItems();
        this.notify({ type: 'retried', count });
        if (this.isOnline) {
            await this.syncQueue();
        }
        return count;
    }

    /**
     * Get sync status summary
     */
    async getStatus() {
        const pending = await getSyncQueueByStatus('pending');
        const failed = await getSyncQueueByStatus('failed');
        return {
            isOnline: this.isOnline,
            isSyncing: this.syncing,
            pendingCount: pending.length,
            failedCount: failed.length,
            totalCount: pending.length + failed.length
        };
    }

    /**
     * Force manual sync
     */
    async manualSync() {
        await this.syncQueue();
    }

    /**
     * Subscribe to sync events
     */
    subscribe(callback) {
        this.listeners.add(callback);
        return () => this.listeners.delete(callback);
    }

    notify(event) {
        this.listeners.forEach(cb => {
            try { cb(event); } catch (e) { console.error(e); }
        });
    }

    /**
     * Cleanup
     */
    destroy() {
        if (this.intervalId) clearInterval(this.intervalId);
        window.removeEventListener('online', this.handleOnline.bind(this));
        window.removeEventListener('offline', this.handleOffline.bind(this));
        document.removeEventListener('visibilitychange', this.handleVisibility.bind(this));
        this.listeners.clear();
    }
}

export default SyncManager;