/**
 * XYNRA SYSTEM - IndexedDB Local Database (v2)
 * Durable offline-first operational storage with versioned schema + migrations.
 *
 * Stores (scoped to the authenticated tenant/user where applicable):
 *   - products, categories, units, suppliers, customers, settings,
 *     paymentMethods, taxRates, printers        -> cached master data
 *   - transactions                              -> durable local transaction records (+ sync status)
 *   - syncQueue                                 -> durable outbox for offline mutations
 *   - stockMovements                            -> inventory in/out + adjustment history
 *   - stockOpname                               -> physical count sessions & items
 *   - meta                                      -> last sync timestamps, tenant/user scope, version
 *   - offlineSession                            -> limited offline auth session (non-secret only)
 *
 * Real data only: no dummy/demo seeding. Data is populated from the API
 * (server is source of truth) and read from IndexedDB when offline.
 */

const DB_NAME = 'xynra_offline';
const DB_VERSION = 3;

const STORE_NAMES = [
    'products', 'categories', 'units', 'suppliers', 'customers', 'settings',
    'paymentMethods', 'taxRates', 'printers',
    'transactions', 'syncQueue', 'stockMovements', 'stockOpname', 'meta', 'offlineSession'
];

let dbPromise = null;
let dbInstance = null;

/**
 * Degraded no-op database used when IndexedDB is unavailable (e.g. jsdom,
 * private mode, or older browsers). Keeps the app bootable; operations resolve
 * with empty/safe results instead of throwing.
 */
class DegradedDB {
    transaction() {
        return {
            objectStore: () => ({
                put: () => undefined,
                get: () => undefined,
                getAll: () => undefined,
                delete: () => undefined,
                clear: () => undefined,
                index: () => ({ getAll: () => undefined, count: () => undefined })
            })
        };
    }
    close() {}
}

/**
 * Open (or create+upgrade) the IndexedDB database.
 * @returns {Promise<IDBDatabase>}
 */
export async function openDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve) => {
        if (typeof indexedDB === 'undefined') {
            // Degrade gracefully: return a no-op DB so the app still boots.
            resolve(new DegradedDB());
            return;
        }

        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            // Inside a versionchange upgrade the ONLY usable transaction is the
            // current upgrade transaction. Reuse existing stores and add any
            // missing indexes so upgrades from older schemas are lossless and
            // never fail with NotFoundError on new indexes.
            const upgradeTx = request.transaction || event.target.transaction;
            const ensureStore = (name, options, indexes = []) => {
                const store = db.objectStoreNames.contains(name)
                    ? upgradeTx.objectStore(name)
                    : db.createObjectStore(name, options);
                for (const [indexName, keyPath, indexOptions] of indexes) {
                    if (!store.indexNames.contains(indexName)) {
                        store.createIndex(indexName, keyPath, indexOptions || { unique: false });
                    }
                }
                return store;
            };

            ensureStore('products', { keyPath: 'id' }, [
                ['name', 'name'],
                ['category', 'category'],
                ['barcode', 'barcode'],
                ['stock', 'stock']
            ]);
            ensureStore('categories', { keyPath: 'id' }, [['name', 'name']]);
            ensureStore('units', { keyPath: 'id' }, [['name', 'name']]);
            ensureStore('suppliers', { keyPath: 'id' }, [['name', 'name']]);
            ensureStore('customers', { keyPath: 'id' }, [
                ['name', 'name'],
                ['phone', 'phone']
            ]);
            ensureStore('settings', { keyPath: 'key' });
            ensureStore('paymentMethods', { keyPath: 'id' });
            ensureStore('taxRates', { keyPath: 'id' });
            ensureStore('printers', { keyPath: 'id' });

            // Durable local transaction records.
            ensureStore('transactions', { keyPath: 'id' }, [
                ['createdAt', 'createdAt'],
                ['status', 'status'],
                ['syncStatus', 'syncStatus'],
                ['paymentMethod', 'paymentMethod'],
                ['date', 'date']
            ]);

            // Durable outbox for offline mutations.
            ensureStore('syncQueue', { keyPath: 'id' }, [
                ['status', 'status'],
                ['createdAt', 'createdAt'],
                ['clientTxId', 'clientTxId', { unique: true }],
                ['nextRetryAt', 'nextRetryAt']
            ]);

            // Stock movement audit trail.
            ensureStore('stockMovements', { keyPath: 'id' }, [
                ['productId', 'productId'],
                ['createdAt', 'createdAt'],
                ['type', 'type']
            ]);

            // Stock opname sessions.
            ensureStore('stockOpname', { keyPath: 'id' }, [
                ['status', 'status'],
                ['createdAt', 'createdAt']
            ]);

            // Meta (last sync, tenant scope, version) + offline auth session.
            ensureStore('meta', { keyPath: 'key' });
            ensureStore('offlineSession', { keyPath: 'id' });
        };

        request.onsuccess = () => {
            dbInstance = request.result;
            dbInstance.onversionchange = () => {
                // Another tab upgraded the DB; close our connection so the upgrade can proceed.
                try { dbInstance.close(); } catch (_) {}
                dbInstance = null;
                dbPromise = null;
            };
            resolve(dbInstance);
        };
        request.onerror = () => {
            // Fall back to degraded DB if IndexedDB fails for any reason.
            resolve(new DegradedDB());
        };
        request.onblocked = () => {
            // Fall back to degraded DB if blocked.
            resolve(new DegradedDB());
        };
    });

    return dbPromise;
}

/**
 * Close the database connection (call before unload / when done).
 */
export async function closeDB() {
    if (dbInstance) {
        try { dbInstance.close(); } catch (_) {}
        dbInstance = null;
    }
    dbPromise = null;
}

/**
 * Generic object-store transaction helper.
 * @param {string} storeName
 * @param {string} mode 'readonly' | 'readwrite'
 * @param {Function} fn(store) -> result
 * @returns {Promise<any>}
 */
async function withStore(storeName, mode, fn) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);
        let result;
        let requestResult;
        let hasRequestResult = false;
        let failed = false;

        const fail = (error) => {
            if (failed) return;
            failed = true;
            reject(error);
        };

        try {
            result = fn(store);
            // IDBRequest objects expose onsuccess/onerror; capture their result
            // before the transaction completes.
            if (result && typeof result === 'object' && 'onsuccess' in result) {
                const request = result;
                request.onsuccess = () => {
                    requestResult = request.result;
                    hasRequestResult = true;
                };
                request.onerror = () => fail(request.error || new Error('IndexedDB request failed'));
            }
        } catch (error) {
            try { transaction.abort(); } catch (_) { /* ignore */ }
            fail(error);
            return;
        }

        transaction.oncomplete = () => {
            if (failed) return;
            if (hasRequestResult) resolve(requestResult);
            else resolve(result === undefined ? true : result);
        };
        transaction.onerror = () => fail(transaction.error || new Error('IndexedDB transaction failed'));
        transaction.onabort = () => fail(transaction.error || new Error('IndexedDB transaction aborted'));
    });
}

/**
 * Save (upsert) a record into a store.
 */
export async function putData(storeName, data) {
    return withStore(storeName, 'readwrite', (store) => store.put(data));
}

/**
 * Bulk upsert records (single transaction).
 */
export async function bulkPutData(storeName, records) {
    return withStore(storeName, 'readwrite', (store) => {
        for (const record of records) store.put(record);
        return records.length;
    });
}

/**
 * Get a record by key.
 */
export async function getData(storeName, key) {
    return withStore(storeName, 'readonly', (store) => store.get(key));
}

/**
 * Get all records from a store.
 */
export async function getAllData(storeName) {
    return withStore(storeName, 'readonly', (store) => store.getAll());
}

/**
 * Get all records matching an index value.
 */
export async function getAllFromIndex(storeName, indexName, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readonly');
        const store = transaction.objectStore(storeName);
        const index = store.index(indexName);
        const request = index.getAll(value);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        transaction.oncomplete = () => {};
        transaction.onabort = () => reject(transaction.error || new Error('Transaction aborted'));
    });
}

/**
 * Delete a record by key.
 */
export async function deleteData(storeName, key) {
    return withStore(storeName, 'readwrite', (store) => store.delete(key));
}

/**
 * Clear all records from a store.
 */
export async function clearStore(storeName) {
    return withStore(storeName, 'readwrite', (store) => store.clear());
}

/**
 * Count records in a store (optionally matching an index value).
 */
export async function countData(storeName, indexName, value) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, 'readonly');
        const store = transaction.objectStore(storeName);
        const request = indexName !== undefined
            ? store.index(indexName).count(value)
            : store.count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

/**
 * Run multiple store operations in a single transaction across stores.
 * @param {Array<{store, mode, fn}>} ops
 */
export async function transaction(ops) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const stores = ops.map(o => o.store);
        const mode = ops.some(o => o.mode === 'readwrite') ? 'readwrite' : 'readonly';
        const tx = db.transaction(stores, mode);
        const results = {};
        let completed = 0;
        let errored = false;

        tx.oncomplete = () => resolve(results);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error || new Error('Transaction aborted'));

        for (const op of ops) {
            const store = tx.objectStore(op.store);
            try {
                const result = op.fn(store);
                results[op.store] = result === undefined ? true : result;
            } catch (error) {
                if (!errored) { errored = true; tx.abort(); reject(error); }
            }
        }
    });
}

// ============================================================
// Sync Queue (outbox) operations
// ============================================================

/**
 * Enqueue a mutation for durable offline sync. Deduplicates by idempotency key.
 * @param {string} type - create | update | delete
 * @param {string} endpoint - API endpoint path
 * @param {object} payload - Request payload
 * @param {string} idempotencyKey - UUID v4 for deduplication (the transaction UUID)
 * @param {object} options - { nextRetryAt, attempts }
 * @returns {Promise<string>} Queue item id
 */
export async function enqueueSync(type, endpoint, payload, idempotencyKey, options = {}) {
    const db = await openDB();

    // Dedup by idempotency key so the same sale is never enqueued twice.
    const existing = await new Promise((resolve, reject) => {
        const transaction = db.transaction('syncQueue', 'readonly');
        const store = transaction.objectStore('syncQueue');
        const index = store.index('clientTxId');
        const request = index.get(idempotencyKey);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });

    if (existing) return existing.id;

    const now = new Date().toISOString();
    const queueItem = {
        id: 'sq_' + crypto.randomUUID?.()?.replace(/-/g, '') || ('sq_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9)),
        clientTxId: idempotencyKey,
        type,
        endpoint,
        payload,
        status: 'pending',
        attempts: options.attempts ?? 0,
        maxAttempts: options.maxAttempts ?? 5,
        nextRetryAt: options.nextRetryAt ?? now,
        createdAt: now,
        updatedAt: now,
        lastError: null,
        syncedAt: null
    };

    await withStore('syncQueue', 'readwrite', (store) => store.put(queueItem));
    return queueItem.id;
}

/**
 * Get all sync queue items ordered by createdAt.
 */
export async function getSyncQueue() {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('syncQueue', 'readonly');
        const store = transaction.objectStore('syncQueue');
        const request = store.getAll();
        request.onsuccess = () => {
            const items = request.result.sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));
            resolve(items);
        };
        request.onerror = () => reject(request.error);
    });
}

/**
 * Get sync queue items by status.
 */
export async function getSyncQueueByStatus(status) {
    return getAllFromIndex('syncQueue', 'status', status);
}

/**
 * Get queue items whose nextRetryAt is <= now (due for retry).
 */
export async function getDueSyncItems() {
    const now = new Date().toISOString();
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('syncQueue', 'readonly');
        const store = transaction.objectStore('syncQueue');
        const index = store.index('nextRetryAt');
        const request = index.getAll(IDBKeyRange.upperBound(now));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

/**
 * Update a sync queue item.
 */
export async function updateSyncQueueItem(id, updates) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('syncQueue', 'readwrite');
        const store = transaction.objectStore('syncQueue');
        const getReq = store.get(id);

        getReq.onsuccess = () => {
            const item = getReq.result;
            if (!item) {
                reject(new Error('Sync item not found'));
                return;
            }
            const updated = { ...item, ...updates, updatedAt: new Date().toISOString() };
            store.put(updated);
        };

        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error || new Error('Transaction aborted'));
    });
}

/**
 * Mark a sync item as synced (server confirmed). Do NOT remove immediately —
 * retain a short audit trail so the client can prove delivery on replay.
 */
export async function markSynced(id) {
    return updateSyncQueueItem(id, { status: 'synced', syncedAt: new Date().toISOString() });
}

/**
 * Mark a sync item as failed with an error message.
 */
export async function markFailed(id, error) {
    return updateSyncQueueItem(id, { status: 'failed', lastError: String(error) });
}

/**
 * Retry failed items: reset them to pending and bump attempts.
 */
export async function resetFailedToPending() {
    const failed = await getSyncQueueByStatus('failed');
    for (const item of failed) {
        const nextRetry = new Date(Date.now() + backoffDelay(item.attempts + 1)).toISOString();
        await updateSyncQueueItem(item.id, {
            status: 'pending',
            lastError: null,
            attempts: (item.attempts || 0) + 1,
            nextRetryAt: nextRetry
        });
    }
    return failed.length;
}

/**
 * Exponential backoff delay (ms) for a given attempt number (1-based).
 * Base 1s, cap ~64s, plus jitter.
 */
export function backoffDelay(attempt) {
    const base = 1000;
    const cap = 64000;
    const delay = Math.min(base * Math.pow(2, attempt - 1), cap);
    const jitter = Math.floor(Math.random() * 1000);
    return delay + jitter;
}

/**
 * Purge only old synced items. Never purge pending/failed items (they must be
 * retained until the user confirms manual discard or a successful server sync).
 * @param {number} maxAgeMs - age in ms after which synced items are purged (default 7 days)
 */
export async function purgeSyncedItems(maxAgeMs = 7 * 24 * 60 * 60 * 1000) {
    const items = await getSyncQueue();
    const now = Date.now();
    let purged = 0;
    for (const item of items) {
        if (item.status === 'synced' && (now - new Date(item.syncedAt || item.createdAt).getTime() > maxAgeMs)) {
            await deleteData('syncQueue', item.id);
            purged++;
        }
    }
    return purged;
}

// ============================================================
// Master data cache (server is source of truth)
// ============================================================

/**
 * Cache master data returned by the API. Replaces existing store contents
 * so the local cache always reflects the latest server snapshot.
 */
export async function cacheMasterData(data = {}) {
    const ops = [];
    const putMany = (storeName, records) => {
        if (!Array.isArray(records) || records.length === 0) return;
        for (const record of records) {
            ops.push({ store: storeName, mode: 'readwrite', fn: (s) => s.put(record) });
        }
    };

    putMany('products', data.products);
    putMany('categories', data.categories);
    putMany('units', data.units);
    putMany('suppliers', data.suppliers);
    putMany('customers', data.customers);
    putMany('paymentMethods', data.paymentMethods);
    putMany('taxRates', data.taxRates);
    putMany('printers', data.printers);

    // Settings are key/value pairs.
    if (data.settings && typeof data.settings === 'object') {
        for (const [key, value] of Object.entries(data.settings)) {
            ops.push({ store: 'settings', mode: 'readwrite', fn: (s) => s.put({ key, value }) });
        }
    }

    if (ops.length) {
        await transaction(ops);
    }
}

/**
 * Load all cached master data.
 */
export async function loadCachedMasterData() {
    const [products, categories, units, suppliers, customers, settings, paymentMethods, taxRates, printers] =
        await Promise.all([
            getAllData('products'),
            getAllData('categories'),
            getAllData('units'),
            getAllData('suppliers'),
            getAllData('customers'),
            getAllData('settings'),
            getAllData('paymentMethods'),
            getAllData('taxRates'),
            getAllData('printers')
        ]);

    const settingsObj = {};
    for (const s of settings) settingsObj[s.key] = s.value;

    return {
        products, categories, units, suppliers, customers,
        settings: settingsObj, paymentMethods, taxRates, printers
    };
}

/**
 * Get the cached last-sync timestamp for a given data type.
 */
export async function getLastSync(key) {
    const row = await getData('meta', key);
    return row ? row.value : null;
}

/**
 * Set the cached last-sync timestamp for a given data type.
 */
export async function setLastSync(key, value) {
    return putData('meta', { key, value, updatedAt: new Date().toISOString() });
}

// ============================================================
// Durable transaction records (offline POS)
// ============================================================

/**
 * Cache a transaction record locally with sync status.
 * @param {object} transaction - must include id, syncStatus ('pending'|'synced'|'failed')
 */
export async function cacheTransaction(transaction) {
    return putData('transactions', {
        ...transaction,
        _cached: true,
        cachedAt: new Date().toISOString()
    });
}

/**
 * Get all cached transactions.
 */
export async function getCachedTransactions() {
    return getAllData('transactions');
}

/**
 * Get transactions filtered by sync status.
 */
export async function getTransactionsBySyncStatus(syncStatus) {
    return getAllFromIndex('transactions', 'syncStatus', syncStatus);
}

/**
 * Update a transaction's sync status after server confirmation.
 */
export async function updateTransactionSync(id, syncStatus, serverId, error) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('transactions', 'readwrite');
        const store = transaction.objectStore('transactions');
        const getReq = store.get(id);
        getReq.onsuccess = () => {
            const item = getReq.result;
            if (!item) {
                reject(new Error('Transaction not found'));
                return;
            }
            const updated = {
                ...item,
                syncStatus,
                serverId: serverId !== undefined ? serverId : item.serverId,
                syncedAt: syncStatus === 'synced' ? new Date().toISOString() : item.syncedAt,
                lastError: error !== undefined ? String(error) : item.lastError,
                updatedAt: new Date().toISOString()
            };
            store.put(updated);
        };
        transaction.oncomplete = () => resolve(true);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error || new Error('Transaction aborted'));
    });
}

// ============================================================
// Stock movements (audit trail for inventory)
// ============================================================

export async function cacheStockMovement(movement) {
    return putData('stockMovements', {
        ...movement,
        id: movement.id || 'mov_' + crypto.randomUUID?.(),
        createdAt: movement.createdAt || new Date().toISOString()
    });
}

export async function getStockMovements(productId) {
    if (productId) return getAllFromIndex('stockMovements', 'productId', productId);
    return getAllData('stockMovements');
}

// ============================================================
// Stock opname (physical inventory count)
// ============================================================

export async function cacheStockOpname(session) {
    return putData('stockOpname', {
        ...session,
        id: session.id || 'opname_' + crypto.randomUUID?.(),
        createdAt: session.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
    });
}

export async function getStockOpnameSessions() {
    return getAllData('stockOpname');
}

// ============================================================
// Offline session (limited auth data, non-secret only)
// ============================================================

export async function cacheOfflineSession(session) {
    return putData('offlineSession', { id: 'current', ...session, updatedAt: new Date().toISOString() });
}

export async function getOfflineSession() {
    return getData('offlineSession', 'current');
}

export async function clearOfflineSession() {
    return deleteData('offlineSession', 'current');
}

// ============================================================
// Tenant / user scope helpers
// ============================================================

export async function setTenantScope(tenantId, userId) {
    const meta = await getData('meta', 'tenantScope') || { key: 'tenantScope' };
    meta.value = { tenantId, userId, setAt: new Date().toISOString() };
    return putData('meta', meta);
}

export async function getTenantScope() {
    const row = await getData('meta', 'tenantScope');
    return row ? row.value : null;
}

export default {
    openDB,
    closeDB,
    withStore,
    putData,
    bulkPutData,
    getData,
    getAllData,
    getAllFromIndex,
    deleteData,
    clearStore,
    countData,
    transaction,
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
    cacheMasterData,
    loadCachedMasterData,
    getLastSync,
    setLastSync,
    cacheTransaction,
    getCachedTransactions,
    getTransactionsBySyncStatus,
    updateTransactionSync,
    cacheStockMovement,
    getStockMovements,
    cacheStockOpname,
    getStockOpnameSessions,
    cacheOfflineSession,
    getOfflineSession,
    clearOfflineSession,
    setTenantScope,
    getTenantScope,
    DB_NAME,
    DB_VERSION
};
