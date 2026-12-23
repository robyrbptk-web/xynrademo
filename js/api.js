/**
 * XYNRA SYSTEM - API Client
 * Handles all server communication with Supabase
 *
 * Offline-first behaviour:
 *  - Successful GET responses are snapshotted in IndexedDB (generic meta cache
 *    plus dedicated master-data stores) and served back when the backend is
 *    unreachable, so products/categories/customers remain available offline.
 *  - Mutations that fail because the network/backend is unreachable are placed
 *    in the durable IndexedDB sync outbox (via SyncManager when available) and
 *    rejected with APIError(0, 'Offline - request queued', { queued: true }).
 *  - FormData payloads are never JSON-stringified or persisted to the outbox.
 */

import * as OfflineDB from './offline-db.js';

const MASTER_ENDPOINT_STORES = {
    '/products': 'products',
    '/categories': 'categories',
    '/units': 'units',
    '/customers': 'customers',
    '/suppliers': 'suppliers',
    '/printers': 'printers',
    '/settings/tax-rates': 'taxRates',
    '/settings/payment-methods': 'paymentMethods'
};

function normalizeEndpoint(endpoint) {
    return String(endpoint || '').split('?')[0];
}

function isNetworkFailureError(error) {
    if (!error) return false;
    if (error instanceof TypeError) return true;
    if (error.status === 0) return true;
    if (typeof error.status === 'number' && error.status >= 500) return true;
    return /network|offline|failed to fetch|fetch failed|load failed/i.test(error.message || '');
}

export class API {
    constructor(state) {
        this.state = state;
        this.baseUrl = '/api';
        this.supabaseUrl = null;
        this.supabaseKey = null;
        this.client = null;
        this.cache = new Map();
        this.cacheTimeout = 5 * 60 * 1000; // 5 minutes
        this.requestQueue = [];
        this.isProcessingQueue = false;
    }

    async init(app) {
        this.app = app;

        // Load Supabase config from environment or settings
        await this.loadSupabaseConfig();

        // Initialize Supabase client if configured
        if (this.supabaseUrl && this.supabaseKey) {
            await this.initSupabase();
        }

        // Set up offline sync
        this.setupOfflineSync();
    }

    async loadSupabaseConfig() {
        try {
            // Try to load from server config
            // Skip for file:// protocol (local development)
            if (window.location.protocol !== 'file:') {
                const response = await fetch('/api/config', { 
                    credentials: 'same-origin',
                    cache: 'no-cache'
                });
                if (response.ok) {
                    const config = await response.json();
                    this.supabaseUrl = config.supabaseUrl;
                    this.supabaseKey = config.supabaseAnonKey;
                }
            }
        } catch (e) {
            // Silently ignore - fallback to localStorage
        }
        
        // Fallback to localStorage or defaults
        const saved = localStorage.getItem('xynra_supabase_config');
        if (saved) {
            try {
                const config = JSON.parse(saved);
                this.supabaseUrl = config.url;
                this.supabaseKey = config.key;
            } catch (parseError) {
                console.warn('Failed to parse saved supabase config:', parseError);
            }
        }
    }

    async initSupabase() {
        try {
            // Dynamic import of Supabase
            const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
            this.client = createClient(this.supabaseUrl, this.supabaseKey);

            // Test connection
            const { data, error } = await this.client.from('businesses').select('count').limit(1);
            if (error) throw error;

            console.log('✓ Supabase connected');
            this.app.emit('supabase:connected', this.client);
        } catch (error) {
            console.warn('Supabase not configured, using local mode:', error.message);
            this.client = null;
        }
    }

    setupOfflineSync() {
        // Queue mutations when offline
        window.addEventListener('online', () => this.processQueue());
        window.addEventListener('offline', () => {
            this.app.modules.notification.warning('Mode offline: perubahan akan disinkronkan saat online');
        });
    }

    async processQueue() {
        if (this.isProcessingQueue || this.requestQueue.length === 0) return;

        this.isProcessingQueue = true;
        const queue = [...this.requestQueue];
        this.requestQueue = [];

        for (const request of queue) {
            try {
                await this.request(request.method, request.endpoint, request.data, request.options);
            } catch (error) {
                console.error('Failed to sync queued request:', error);
                // Re-queue failed requests
                this.requestQueue.push(request);
            }
        }

        this.isProcessingQueue = false;
    }

    queueRequest(method, endpoint, data, options = {}) {
        this.requestQueue.push({ method, endpoint, data, options, timestamp: Date.now() });
    }

    // Generic request method
    async request(method, endpoint, data = null, options = {}) {
        const url = `${this.baseUrl}${endpoint}`;
        const isFormData = typeof FormData !== 'undefined' && data instanceof FormData;
        const headers = {
            ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
            ...options.headers
        };

        // Add auth token if available
        const token = this.getAuthToken();
        if (token) {
            headers['Authorization'] = `Bearer ${token}`;
        }

        const { headers: _optionHeaders, ...restOptions } = options;
        const config = {
            method: method.toUpperCase(),
            headers,
            ...restOptions
        };

        if (data && method !== 'GET') {
            config.body = isFormData ? data : JSON.stringify(data);
        }

        // Idempotency key header for durable offline sync (deduplication on server).
        if (options.idempotencyKey) {
            headers['Idempotency-Key'] = options.idempotencyKey;
        }

        // Check cache for GET requests
        if (method === 'GET' && !options.skipCache) {
            const cached = this.getCache(url);
            if (cached) return cached;
        }

        try {
            const response = await fetch(url, config);

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                throw new APIError(response.status, errorData.message || errorData.error || `Request failed (${response.status})`, errorData);
            }

            const result = await response.json();

            // Cache GET responses (memory + durable IndexedDB snapshot)
            if (method === 'GET' && !options.skipCache) {
                this.setCache(url, result);
                await this.cacheGetResponse(endpoint, result);
            } else if (method !== 'GET') {
                // Mutations can invalidate cached reads
                this.clearCache();
            }

            return result;
        } catch (error) {
            const isNetworkFailure = isNetworkFailureError(error);

            // Reads: serve the last durable snapshot when the backend is unreachable.
            if (method === 'GET' && isNetworkFailure) {
                const cached = await this.readCachedGetResponse(endpoint);
                if (cached !== null && cached !== undefined) return cached;
                throw error;
            }

            // Writes: queue mutation requests on any network/backend failure (not
            // only when navigator.onLine reports offline — that flag is unreliable).
            // A failed fetch / status 0 / 5xx means the server could not be reached.
            if (isNetworkFailure && method !== 'GET' && !options.skipQueue && !isFormData) {
                let queueId = null;
                try {
                    queueId = await this.enqueueDurableMutation(method, endpoint, data, options);
                } catch (queueError) {
                    console.warn('[API] Durable queue failed, falling back to memory queue:', queueError?.message || queueError);
                    this.queueRequest(method, endpoint, data, options);
                }
                throw new APIError(0, 'Offline - request queued', { queued: true, queueId });
            }
            throw error;
        }
    }

    // ===== Offline cache helpers =====

    /**
     * Persist a successful GET response in IndexedDB.
     * Master-data lists also populate their dedicated normalized stores.
     */
    async cacheGetResponse(endpoint, result) {
        try {
            const base = normalizeEndpoint(endpoint);
            if (MASTER_ENDPOINT_STORES[base] && Array.isArray(result)) {
                const storeKey = MASTER_ENDPOINT_STORES[base];
                await OfflineDB.cacheMasterData({ [storeKey]: result });
            }
            if (base === '/settings' && result && typeof result === 'object') {
                const payload = {};
                if (Array.isArray(result.taxRates)) payload.taxRates = result.taxRates;
                if (Array.isArray(result.paymentMethods)) payload.paymentMethods = result.paymentMethods;
                if (Array.isArray(result.printers)) payload.printers = result.printers;
                if (Object.keys(payload).length) await OfflineDB.cacheMasterData(payload);
            }
            if (result !== undefined) {
                await OfflineDB.putData('meta', {
                    key: `api_cache:${endpoint}`,
                    value: result,
                    updatedAt: new Date().toISOString()
                });
            }
        } catch (cacheError) {
            console.warn('[API] Failed to persist offline GET cache:', cacheError?.message || cacheError);
        }
    }

    /**
     * Read a durable GET snapshot. Falls back to the dedicated master store for
     * plain list endpoints when no generic snapshot exists yet.
     */
    async readCachedGetResponse(endpoint) {
        try {
            const row = await OfflineDB.getData('meta', `api_cache:${endpoint}`);
            if (row && row.value !== undefined && row.value !== null) return row.value;

            const base = normalizeEndpoint(endpoint);
            const storeKey = MASTER_ENDPOINT_STORES[base];
            const query = String(endpoint || '').split('?')[1] || '';
            if (storeKey && query === '') {
                const cached = await OfflineDB.loadCachedMasterData();
                const list = cached?.[storeKey];
                if (Array.isArray(list) && list.length) return list;
            }
        } catch (_) { /* IndexedDB unavailable */ }
        return null;
    }

    /**
     * Queue a failed mutation into the durable IndexedDB outbox. Prefers the
     * SyncManager (which notifies listeners and schedules a retry) and falls
     * back to writing the outbox directly.
     */
    async enqueueDurableMutation(method, endpoint, data, options = {}) {
        const upper = String(method || '').toUpperCase();
        const type = upper === 'POST' ? 'create' : upper === 'DELETE' ? 'delete' : 'update';
        const key = options.idempotencyKey || data?.clientTxId || this.generateIdempotencyKey();
        const syncManager = typeof window !== 'undefined' ? window.SyncManager : null;
        if (syncManager && typeof syncManager.enqueue === 'function') {
            return syncManager.enqueue(type, endpoint, data, key);
        }
        return OfflineDB.enqueueSync(type, endpoint, data, key);
    }

    generateIdempotencyKey() {
        if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
            return crypto.randomUUID();
        }
        return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
            const r = (Math.random() * 16) | 0;
            const v = c === 'x' ? r : (r & 0x3) | 0x8;
            return v.toString(16);
        });
    }

    /**
     * True when an error means "mutation was durably queued for offline sync".
     */
    isQueued(error) {
        return !!error && (
            error.data?.queued === true ||
            (error.status === 0 && /offline|queued/i.test(error.message || ''))
        );
    }

    // Convenience methods
    get(endpoint, options) {
        return this.request('GET', endpoint, null, options);
    }

    post(endpoint, data, options) {
        return this.request('POST', endpoint, data, options);
    }

    put(endpoint, data, options) {
        return this.request('PUT', endpoint, data, options);
    }

    patch(endpoint, data, options) {
        return this.request('PATCH', endpoint, data, options);
    }

    delete(endpoint, options) {
        return this.request('DELETE', endpoint, null, options);
    }

    // Cache management
    getCache(key) {
        const entry = this.cache.get(key);
        if (entry && Date.now() - entry.timestamp < this.cacheTimeout) {
            return entry.data;
        }
        this.cache.delete(key);
        return null;
    }

    setCache(key, data) {
        this.cache.set(key, { data, timestamp: Date.now() });
    }

    clearCache(pattern = null) {
        if (pattern) {
            for (const key of this.cache.keys()) {
                if (key.includes(pattern)) {
                    this.cache.delete(key);
                }
            }
        } else {
            this.cache.clear();
        }
    }

    getAuthToken() {
        // Get from local auth session or Supabase session
        const session = this.state.get('auth.session');
        return localStorage.getItem('xynra_token')
            || localStorage.getItem('xynra_auth_token')
            || this.state.get('auth.token')
            || session?.access_token
            || null;
    }

    setAuthToken(token) {
        if (!token) {
            this.clearAuthToken();
            return;
        }
        localStorage.setItem('xynra_auth_token', token);
        localStorage.setItem('xynra_token', token);
        this.state.set('auth.token', token);
    }

    clearAuthToken() {
        localStorage.removeItem('xynra_auth_token');
        localStorage.removeItem('xynra_token');
        this.state.set('auth.token', null);
    }

    // Backwards-compatible alias used by auth.js
    setToken(token) {
        return this.setAuthToken(token);
    }

    // ===== Business API =====
    async getBusiness() {
        return this.get('/business');
    }

    async updateBusiness(data) {
        this.clearCache('/business');
        return this.put('/business', data);
    }

    async getBusinessTypes() {
        return this.get('/business/types');
    }

    // ===== Products API =====
    async getProducts(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/products?${query}`);
    }

    async getProduct(id) {
        return this.get(`/products/${id}`);
    }

    async createProduct(data) {
        this.clearCache('/products');
        return this.post('/products', data);
    }

    async updateProduct(id, data) {
        this.clearCache('/products');
        return this.put(`/products/${id}`, data);
    }

    async deleteProduct(id) {
        this.clearCache('/products');
        return this.delete(`/products/${id}`);
    }

    async bulkUpdateProducts(updates) {
        this.clearCache('/products');
        return this.patch('/products/bulk', { updates });
    }

    async importProducts(file) {
        const formData = new FormData();
        formData.append('file', file);
        return this.request('POST', '/products/import', formData, {
            headers: {} // Let browser set Content-Type for FormData
        });
    }

    // ===== Categories API =====
    async getCategories() {
        return this.get('/categories');
    }

    async createCategory(data) {
        this.clearCache('/categories');
        return this.post('/categories', data);
    }

    async updateCategory(id, data) {
        this.clearCache('/categories');
        return this.put(`/categories/${id}`, data);
    }

    async deleteCategory(id) {
        this.clearCache('/categories');
        return this.delete(`/categories/${id}`);
    }

    // ===== Units API =====
    async getUnits() {
        return this.get('/units');
    }

    async createUnit(data) {
        this.clearCache('/units');
        return this.post('/units', data);
    }

    async updateUnit(id, data) {
        this.clearCache('/units');
        return this.put(`/units/${id}`, data);
    }

    async deleteUnit(id) {
        this.clearCache('/units');
        return this.delete(`/units/${id}`);
    }

    // ===== Transactions API =====
    async getTransactions(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/transactions?${query}`);
    }

    async getTransaction(id) {
        return this.get(`/transactions/${id}`);
    }

    async createTransaction(data) {
        this.clearCache('/transactions');
        return this.post('/transactions', data);
    }

    async voidTransaction(id, reason) {
        this.clearCache('/transactions');
        return this.post(`/transactions/${id}/void`, { reason });
    }

    async refundTransaction(id, data) {
        this.clearCache('/transactions');
        return this.post(`/transactions/${id}/refund`, data);
    }

    async getTransactionStats(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/transactions/stats?${query}`);
    }

    // ===== Customers API =====
    async getCustomers(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/customers?${query}`);
    }

    async getCustomer(id) {
        return this.get(`/customers/${id}`);
    }

    async createCustomer(data) {
        this.clearCache('/customers');
        return this.post('/customers', data);
    }

    async updateCustomer(id, data) {
        this.clearCache('/customers');
        return this.put(`/customers/${id}`, data);
    }

    async deleteCustomer(id) {
        this.clearCache('/customers');
        return this.delete(`/customers/${id}`);
    }

    async getCustomerStats(id) {
        return this.get(`/customers/${id}/stats`);
    }

    // ===== Suppliers API =====
    async getSuppliers(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/suppliers?${query}`);
    }

    async createSupplier(data) {
        this.clearCache('/suppliers');
        return this.post('/suppliers', data);
    }

    async updateSupplier(id, data) {
        this.clearCache('/suppliers');
        return this.put(`/suppliers/${id}`, data);
    }

    async deleteSupplier(id) {
        this.clearCache('/suppliers');
        return this.delete(`/suppliers/${id}`);
    }

    // ===== Stock Opname API =====
    async getStockOpnameSessions(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/stock-opname?${query}`);
    }

    async getStockOpnameSession(id) {
        return this.get(`/stock-opname/${id}`);
    }

    async createStockOpnameSession(data) {
        this.clearCache('/stock-opname');
        return this.post('/stock-opname', data);
    }

    async saveStockOpnameSession(data) {
        this.clearCache('/stock-opname');
        return this.put(`/stock-opname/${data.id}`, data);
    }

    async completeStockOpnameSession(data) {
        this.clearCache('/stock-opname');
        return this.post(`/stock-opname/${data.id}/complete`, data);
    }

    async deleteStockOpnameSession(id) {
        this.clearCache('/stock-opname');
        return this.delete(`/stock-opname/${id}`);
    }

    // ===== Dashboard API =====
    async getDashboardStats() {
        return this.get('/dashboard/stats');
    }

    async getSalesChartData(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/dashboard/sales-chart?${query}`);
    }

    async getTopProducts(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/dashboard/top-products?${query}`);
    }

    async getLowStockProducts(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/dashboard/low-stock?${query}`);
    }

    async getRecentTransactions(limit = 10) {
        return this.get(`/dashboard/recent-transactions?limit=${limit}`);
    }

    // ===== Reports API =====
    async getSalesReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/sales?${query}`);
    }

    async getProductReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/products?${query}`);
    }

    async getInventoryReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/inventory?${query}`);
    }

    async getCustomerReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/customers?${query}`);
    }

    async getPaymentReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/payments?${query}`);
    }

    async getProfitReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/profit?${query}`);
    }

    async getShiftReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/shift?${query}`);
    }

    async getCategoryReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/categories?${query}`);
    }

    async getPaymentMethodReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/payment-methods?${query}`);
    }

    async getHourlyReport(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/reports/hourly?${query}`);
    }

    async exportReport(type, params = {}, format = 'csv') {
        const query = new URLSearchParams({ ...params, format }).toString();
        const response = await fetch(`${this.baseUrl}/reports/${type}/export?${query}`, {
            headers: { 'Authorization': `Bearer ${this.getAuthToken()}` }
        });

        if (!response.ok) throw new Error('Export failed');
        return response.blob();
    }

    // ===== Inventory/Stock API =====
    async getStockLevels(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/inventory/stock?${query}`);
    }

    async adjustStock(productId, adjustment, reason) {
        this.clearCache('/inventory');
        return this.post('/inventory/adjust', { productId, adjustment, reason });
    }

    async getLowStock(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/inventory/low-stock?${query}`);
    }

    async getStockMovements(productId, params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/inventory/${productId}/movements?${query}`);
    }

    // ===== Users API =====
    async getUsers(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/users?${query}`);
    }

    async createUser(data) {
        return this.post('/users', data);
    }

    async updateUser(id, data) {
        return this.put(`/users/${id}`, data);
    }

    async deleteUser(id) {
        return this.delete(`/users/${id}`);
    }

    async resetUserPassword(id) {
        return this.post(`/users/${id}/reset-password`);
    }

    async resetPassword(id, password) {
        return this.post(`/users/${id}/reset-password`, { password });
    }

    // ===== Settings API =====
    async getSettings() {
        return this.get('/settings');
    }

    async updateSettings(data) {
        this.clearCache('/settings');
        return this.put('/settings', data);
    }

    async getTaxRates() {
        return this.get('/settings/tax-rates');
    }

    async createTaxRate(data) {
        this.clearCache('/settings');
        return this.post('/settings/tax-rates', data);
    }

    async updateTaxRate(id, data) {
        this.clearCache('/settings');
        return this.put(`/settings/tax-rates/${id}`, data);
    }

    async deleteTaxRate(id) {
        this.clearCache('/settings');
        return this.delete(`/settings/tax-rates/${id}`);
    }

    async updateTaxRates(taxRates) {
        this.clearCache('/settings');
        return this.put('/settings/tax-rates', { taxRates });
    }

    // ===== Payment Methods API =====
    async getPaymentMethods() {
        return this.get('/settings/payment-methods');
    }

    async updatePaymentMethods(methods) {
        this.clearCache('/settings');
        return this.put('/settings/payment-methods', { methods });
    }

    // ===== Printers API =====
    async getPrinters() {
        return this.get('/printers');
    }

    async createPrinter(data) {
        this.clearCache('/printers');
        return this.post('/printers', data);
    }

    async updatePrinter(id, data) {
        this.clearCache('/printers');
        return this.put(`/printers/${id}`, data);
    }

    async deletePrinter(id) {
        this.clearCache('/printers');
        return this.delete(`/printers/${id}`);
    }

    // ===== Backup API =====
    async createBackup() {
        return this.post('/backup/create');
    }

    async getBackups() {
        return this.get('/backup/list');
    }

    async downloadBackup(id) {
        const response = await fetch(`${this.baseUrl}/backup/${id}/download`, {
            headers: { 'Authorization': `Bearer ${this.getAuthToken()}` }
        });
        return response.blob();
    }

    async restoreBackup(file) {
        const formData = new FormData();
        formData.append('file', file);
        return this.request('POST', '/backup/restore', formData, {
            headers: {}
        });
    }

    // ===== Search API =====
    async search(query, types = ['products', 'customers', 'transactions']) {
        const params = new URLSearchParams({ q: query, types: types.join(',') });
        return this.get(`/search?${params}`);
    }

    // ===== Notifications API =====
    async getNotifications(params = {}) {
        const query = new URLSearchParams(params).toString();
        return this.get(`/notifications?${query}`);
    }

    async markNotificationRead(id) {
        return this.patch(`/notifications/${id}/read`);
    }

    async markAllNotificationsRead() {
        return this.patch('/notifications/read-all');
    }

    // ===== File Upload =====
    async uploadFile(file, folder = 'uploads') {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('folder', folder);
        return this.request('POST', '/upload', formData, { headers: {} });
    }

    // ===== Health Check =====
    async healthCheck() {
        return this.get('/health', { skipCache: true });
    }
}

export class APIError extends Error {
    constructor(status, message, data = {}) {
        super(message);
        this.name = 'APIError';
        this.status = status;
        this.data = data;
    }
}