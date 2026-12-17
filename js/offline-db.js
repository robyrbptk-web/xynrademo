/**
 * XYNRA SYSTEM - IndexedDB Helper
 * Local data persistence for offline-first architecture
 * Stores products, categories, customers, settings and sync queue
 */

const DB_NAME = 'xynra_offline';
const DB_VERSION = 1;

let dbPromise = null;

/**
 * Initialize IndexedDB connection
 * @returns {Promise<IDBDatabase>}
 */
export async function openDB() {
    if (dbPromise) return dbPromise;

    dbPromise = new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            
            // Products store
            if (!db.objectStoreNames.contains('products')) {
                const store = db.createObjectStore('products', { keyPath: 'id' });
                store.createIndex('name', 'name', { unique: false });
                store.createIndex('category', 'category', { unique: false });
            }
            
            // Categories store
            if (!db.objectStoreNames.contains('categories')) {
                const store = db.createObjectStore('categories', { keyPath: 'id' });
                store.createIndex('name', 'name', { unique: false });
            }
            
            // Customers store
            if (!db.objectStoreNames.contains('customers')) {
                const store = db.createObjectStore('customers', { keyPath: 'id' });
                store.createIndex('name', 'name', { unique: false });
            }
            
            // Settings store
            if (!db.objectStoreNames.contains('settings')) {
                const store = db.createObjectStore('settings', { keyPath: 'key' });
            }
            
            // Sync queue store (outbox for offline mutations)
            if (!db.objectStoreNames.contains('syncQueue')) {
                const store = db.createObjectStore('syncQueue', { keyPath: 'id' });
                store.createIndex('status', 'status', { unique: false });
                store.createIndex('createdAt', 'createdAt', { unique: false });
                store.createIndex('clientTxId', 'clientTxId', { unique: true });
            }
            
            // Transactions cache store
            if (!db.objectStoreNames.contains('transactions')) {
                const store = db.createObjectStore('transactions', { keyPath: 'id' });
                store.createIndex('createdAt', 'createdAt', { unique: false });
                store.createIndex('status', 'status', { unique: false });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('IndexedDB blocked'));
    });

    return dbPromise;
}

/**
 * Generic transaction helper
 */
async function withStore(storeName, mode, fn) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(storeName, mode);
        const store = transaction.objectStore(storeName);
        const result = fn(store);
        
        transaction.oncomplete = () => resolve(result?.result ?? true);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
    });
}

/**
 * Save data to a store
 */
export async function putData(storeName, data) {
    return withStore(storeName, 'readwrite', (store) => store.put(data));
}

/**
 * Get data by key
 */
export async function getData(storeName, key) {
    return withStore(storeName, 'readonly', (store) => store.get(key));
}

/**
 * Get all data from a store
 */
export async function getAllData(storeName) {
    return withStore(storeName, 'readonly', (store) => store.getAll());
}

/**
 * Delete data by key
 */
export async function deleteData(storeName, key) {
    return withStore(storeName, 'readwrite', (store) => store.delete(key));
}

/**
 * Clear all data from a store
 */
export async function clearStore(storeName) {
    return withStore(storeName, 'readwrite', (store) => store.clear());
}

/**
 * Sync Queue Operations
 */

/**
 * Enqueue a mutation for offline sync
 * @param {string} type - Mutation type (create, update, delete)
 * @param {string} endpoint - API endpoint
 * @param {object} payload - Request payload
 * @param {string} idempotencyKey - UUID for deduplication
 * @returns {Promise<string>} Queue item id
 */
export async function enqueueSync(type, endpoint, payload, idempotencyKey) {
    const db = await openDB();
    
    // Check for existing idempotency key to prevent duplicates
    const existing = await new Promise((resolve, reject) => {
        const transaction = db.transaction('syncQueue', 'readonly');
        const store = transaction.objectStore('syncQueue');
        const index = store.index('clientTxId');
        const request = index.get(idempotencyKey);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
    
    if (existing) {
        return existing.id;
    }
    
    const queueItem = {
        id: 'sq_' + Date.now().toString(36) + '_' + Math.random().toString(36).substr(2, 9),
        clientTxId: idempotencyKey,
        type,
        endpoint,
        payload,
        status: 'pending',
        attempts: 0,
        createdAt: new Date().toISOString(),
        lastError: null
    };
    
    await withStore('syncQueue', 'readwrite', (store) => store.put(queueItem));
    return queueItem.id;
}

/**
 * Get all sync queue items
 */
export async function getSyncQueue() {
    return getAllData('syncQueue');
}

/**
 * Get sync queue by status
 */
export async function getSyncQueueByStatus(status) {
    const db = await openDB();
    return new Promise((resolve, reject) => {
        const transaction = db.transaction('syncQueue', 'readonly');
        const store = transaction.objectStore('syncQueue');
        const index = store.index('status');
        const request = index.getAll(status);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
}

/**
 * Update sync queue item status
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
        transaction.onabort = () => reject(transaction.error);
    });
}

/**
 * Remove completed sync item
 */
export async function removeSyncQueueItem(id) {
    return deleteData('syncQueue', id);
}

/**
 * Mark sync item as synced
 */
export async function markSynced(id) {
    return updateSyncQueueItem(id, { status: 'synced', syncedAt: new Date().toISOString() });
}

/**
 * Mark sync item as failed
 */
export async function markFailed(id, error) {
    return updateSyncQueueItem(id, { 
        status: 'failed', 
        lastError: error,
        attempts: 0
    });
}

/**
 * Reset failed items to pending for retry
 */
export async function retryFailedItems() {
    const failed = await getSyncQueueByStatus('failed');
    for (const item of failed) {
        await updateSyncQueueItem(item.id, { status: 'pending', lastError: null, attempts: 0 });
    }
    return failed.length;
}

/**
 * Purge completed and old items
 */
export async function purgeSyncQueue(maxAgeMs = 24 * 60 * 60 * 1000) {
    const items = await getSyncQueue();
    const now = Date.now();
    for (const item of items) {
        if ((item.status === 'synced' || item.status === 'failed') && 
            (now - new Date(item.createdAt).getTime() > maxAgeMs)) {
            await removeSyncQueueItem(item.id);
        }
    }
}

/**
 * Cache master data for offline use
 */
export async function cacheMasterData(data) {
    // Cache products
    if (data.products) {
        for (const product of data.products) {
            await putData('products', product);
        }
    }
    
    // Cache categories
    if (data.categories) {
        for (const category of data.categories) {
            await putData('categories', category);
        }
    }
    
    // Cache customers
    if (data.customers) {
        for (const customer of data.customers) {
            await putData('customers', customer);
        }
    }
    
    // Cache settings
    if (data.settings) {
        for (const [key, value] of Object.entries(data.settings)) {
            await putData('settings', { key, value });
        }
    }
}

/**
 * Load cached master data
 */
export async function loadCachedMasterData() {
    const [products, categories, customers, settings] = await Promise.all([
        getAllData('products'),
        getAllData('categories'),
        getAllData('customers'),
        getAllData('settings')
    ]);
    
    const settingsObj = {};
    for (const s of settings) {
        settingsObj[s.key] = s.value;
    }
    
    return {
        products,
        categories,
        customers,
        settings: settingsObj
    };
}

/**
 * Cache a transaction locally
 */
export async function cacheTransaction(transaction) {
    return putData('transactions', {
        ...transaction,
        _cached: true,
        cachedAt: new Date().toISOString()
    });
}

/**
 * Get cached transactions
 */
export async function getCachedTransactions() {
    return getAllData('transactions');
}

/**
 * Initialize IndexedDB with test data (for demo purposes)
 */
export async function initOfflineData() {
    try {
        // Check if already initialized
        const existing = await getAllData('products');
        if (existing.length > 0) return;
        
        // Add sample products
        const sampleProducts = [
            { id: 'demo-1', name: 'Nasi Goreng', price: 25000, cost: 12000, stock: 100, minStock: 20, category: 'Makanan' },
            { id: 'demo-2', name: 'Mie Ayam', price: 20000, cost: 10000, stock: 80, minStock: 20, category: 'Makanan' },
            { id: 'demo-3', name: 'Air Mineral', price: 5000, cost: 2000, stock: 200, minStock: 50, category: 'Minuman' }
        ];
        
        for (const p of sampleProducts) {
            await putData('products', p);
        }
        
        console.log('[IndexedDB] Offline data initialized');
    } catch (error) {
        console.error('[IndexedDB] Init failed:', error);
    }
}

export default {
    openDB,
    putData,
    getData,
    getAllData,
    deleteData,
    clearStore,
    enqueueSync,
    getSyncQueue,
    getSyncQueueByStatus,
    updateSyncQueueItem,
    removeSyncQueueItem,
    markSynced,
    markFailed,
    retryFailedItems,
    purgeSyncQueue,
    cacheMasterData,
    loadCachedMasterData,
    cacheTransaction,
    getCachedTransactions,
    initOfflineData
};