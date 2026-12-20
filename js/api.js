/**
 * XYNRA SYSTEM - API Client
 * Handles all server communication with Supabase
 */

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

            // Cache GET responses
            if (method === 'GET' && !options.skipCache) {
                this.setCache(url, result);
            } else if (method !== 'GET') {
                // Mutations can invalidate cached reads
                this.clearCache();
            }

            return result;
        } catch (error) {
            // If offline, queue mutation requests
            if (!navigator.onLine && method !== 'GET') {
                this.queueRequest(method, endpoint, data, options);
                throw new APIError(0, 'Offline - request queued', { queued: true });
            }
            throw error;
        }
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