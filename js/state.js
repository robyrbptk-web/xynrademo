/**
 * XYNRA SYSTEM - State Manager
 * Centralized state management with persistence
 */

export const DEFAULT_RECEIPT_CONFIG = {
    // 'auto' prints right after a sale, 'ask' offers a non-blocking toast
    // action, 'manual' only prints when the cashier asks for it, and
    // 'disabled' turns receipt printing off completely.
    printMode: 'auto',
    paperSize: '80mm', // '58mm' | '80mm' | 'a4' | 'custom'
    customWidth: 80, // millimetres, used when paperSize === 'custom'
    fontSize: 12, // px
    logoSize: 48, // px
    margin: 4, // mm
    alignment: 'center', // 'left' | 'center' | 'right'
    copies: 1,
    headerText: '',
    footerText: '',
    printMethod: 'browser', // 'browser' (honest system print dialog) | 'bridge'
    bridgeUrl: '',
    printerName: '',
    fields: {
        logo: true,
        storeName: true,
        address: true,
        phone: true,
        email: false,
        website: false,
        cashier: true,
        customer: true,
        transactionNo: true,
        dateTime: true,
        products: true,
        unitPrice: true,
        qty: true,
        subtotal: true,
        discount: true,
        tax: true,
        grandTotal: true,
        paymentMethod: true,
        cashPaid: true,
        change: true,
        footer: true
    }
};

export const RECEIPT_PRINT_MODES = ['auto', 'ask', 'manual', 'disabled'];
export const RECEIPT_PAPER_SIZES = ['58mm', '80mm', 'a4', 'custom'];

export function normalizeReceiptConfig(input = {}) {
    const raw = input && typeof input === 'object' ? input : {};
    const config = {
        ...DEFAULT_RECEIPT_CONFIG,
        ...raw,
        fields: { ...DEFAULT_RECEIPT_CONFIG.fields, ...(raw.fields && typeof raw.fields === 'object' ? raw.fields : {}) }
    };
    if (!RECEIPT_PRINT_MODES.includes(config.printMode)) config.printMode = 'auto';
    if (!RECEIPT_PAPER_SIZES.includes(config.paperSize)) config.paperSize = '80mm';
    if (!['left', 'center', 'right'].includes(config.alignment)) config.alignment = 'left';
    if (!['browser', 'bridge'].includes(config.printMethod)) config.printMethod = 'browser';
    const num = (value, fallback, min, max) => {
        const n = Number(value);
        if (!Number.isFinite(n)) return fallback;
        return Math.min(max, Math.max(min, n));
    };
    config.customWidth = num(config.customWidth, 80, 30, 210);
    config.fontSize = num(config.fontSize, 12, 8, 20);
    config.logoSize = num(config.logoSize, 48, 0, 160);
    config.margin = num(config.margin, 4, 0, 20);
    config.copies = Math.round(num(config.copies, 1, 1, 5));
    config.headerText = typeof config.headerText === 'string' ? config.headerText : '';
    config.footerText = typeof config.footerText === 'string' ? config.footerText : '';
    config.bridgeUrl = typeof config.bridgeUrl === 'string' ? config.bridgeUrl.trim() : '';
    config.printerName = typeof config.printerName === 'string' ? config.printerName.trim() : '';
    // Keep every field boolean so form parsing can never inject strings.
    for (const key of Object.keys(DEFAULT_RECEIPT_CONFIG.fields)) {
        config.fields[key] = config.fields[key] !== false;
    }
    return config;
}

export function createDefaultSettings() {
    const settings = {
        theme: 'system',
        language: 'id',
        autoPrint: true,
        soundEnabled: true,
        notificationsEnabled: true,
        lowStockThreshold: 10,
        decimalPlaces: 2,
        roundPrices: false,
        backupEnabled: true,
        backupInterval: 24,
        receipt: normalizeReceiptConfig(DEFAULT_RECEIPT_CONFIG)
    };
    settings.autoPrint = settings.receipt.printMode === 'auto';
    return settings;
}

export function normalizeSettings(input = {}) {
    const raw = input && typeof input === 'object' ? input : {};
    const defaults = createDefaultSettings();
    const settings = { ...defaults, ...raw };
    // Older saved settings only had `autoPrint`. Keep that preference when no
    // receipt config exists yet; otherwise the receipt config is authoritative.
    if (!raw.receipt && typeof raw.autoPrint === 'boolean') {
        settings.receipt.printMode = raw.autoPrint ? 'auto' : 'manual';
    }
    settings.receipt = normalizeReceiptConfig(settings.receipt);
    settings.autoPrint = settings.receipt.printMode === 'auto';
    return settings;
}

export class StateManager {
    constructor() {
        this.state = new Map();
        this.listeners = new Map();
        // NOTE: 'user' is intentionally NOT persisted here. Auth owns the
        // xynra_user session key; persisting state.user would overwrite the
        // session with "null" after logout (or race with session validation).
        // NOTE: 'theme' is also NOT persisted here. Theme owns the raw
        // xynra_theme key ('light' | 'dark' | 'system'); JSON-encoding it from
        // this list previously overwrote the theme module's value and broke
        // theme restoration after reload.
        this.persistenceKeys = [
            'business',
            'settings',
            'cart',
            'transactions',
            'sidebarCollapsed',
            'lastVisitedPage'
        ];
    }

    async init(app) {
        this.app = app;
        await this.loadPersistedState();
        this.setupPersistence();
    }

    async loadPersistedState() {
        try {
            // Load from localStorage
            for (const key of this.persistenceKeys) {
                const data = localStorage.getItem(`xynra_${key}`);
                if (data) {
                    try {
                        this.state.set(key, JSON.parse(data));
                    } catch (e) {
                        console.warn(`Failed to parse persisted state for ${key}:`, e);
                    }
                }
            }

            // Load from sessionStorage for temporary data
            const tempKeys = ['cart', 'currentOpname', 'reportFilters'];
            for (const key of tempKeys) {
                const data = sessionStorage.getItem(`xynra_${key}`);
                if (data) {
                    try {
                        this.state.set(key, JSON.parse(data));
                    } catch (e) {
                        console.warn(`Failed to parse session state for ${key}:`, e);
                    }
                }
            }

            // Set defaults
            this.setDefaults();
        } catch (error) {
            console.error('Failed to load persisted state:', error);
            this.setDefaults();
        }
    }

    setDefaults() {
        const defaults = {
            business: {
                id: 'default',
                name: 'XYNRA Demo',
                type: 'restaurant',
                address: 'Jl. Contoh No. 123, Jakarta',
                phone: '+62 21 1234 5678',
                email: 'info@xynra.demo',
                taxNumber: '',
                logo: null,
                currency: 'IDR',
                locale: 'id-ID',
                timezone: 'Asia/Jakarta',
                taxRates: [
                    { name: 'PPN 11%', rate: 11, type: 'percentage', isDefault: true }
                ],
                paymentMethods: ['cash', 'card', 'qris', 'transfer'],
                receiptHeader: 'Terima kasih telah berbelanja',
                receiptFooter: 'Barang yang sudah dibeli tidak dapat dikembalikan'
            },
            // No user until auth verifies a session (set by Auth.checkAuth/login)
            user: null,
            settings: createDefaultSettings(),
            cart: {
                items: [],
                customerId: null,
                discount: { type: 'none', value: 0 },
                notes: '',
                heldCarts: []
            },
            transactions: [],
            theme: 'system',
            sidebarCollapsed: false,
            lastVisitedPage: 'pos'
        };

        for (const [key, value] of Object.entries(defaults)) {
            if (!this.state.has(key)) {
                this.state.set(key, value);
            }
        }

        // Merge persisted (possibly older) settings with the current schema so
        // newly introduced settings such as `receipt` always exist.
        this.state.set('settings', normalizeSettings(this.state.get('settings')));
    }

    setupPersistence() {
        // Debounced persistence
        const debouncedPersist = this.debounce(() => {
            this.persistToStorage();
        }, 500);

        // Listen for state changes
        this.on('*', () => {
            debouncedPersist();
        });
    }

    persistToStorage() {
        try {
            for (const key of this.persistenceKeys) {
                const value = this.state.get(key);
                if (value !== undefined) {
                    localStorage.setItem(`xynra_${key}`, JSON.stringify(value));
                }
            }
        } catch (error) {
            console.error('Failed to persist state:', error);
        }
    }

    // State getters/setters
    get(key) {
        const keys = key.split('.');
        let value = this.state;

        for (const k of keys) {
            if (value instanceof Map) {
                value = value.get(k);
            } else if (value && typeof value === 'object') {
                value = value[k];
            } else {
                return undefined;
            }
        }

        return value;
    }

    set(key, value) {
        const keys = key.split('.');
        const lastKey = keys.pop();
        let target = this.state;

        for (const k of keys) {
            if (!target.has(k) || !(target.get(k) instanceof Map)) {
                target.set(k, new Map());
            }
            target = target.get(k);
        }

        const oldValue = target.get(lastKey);
        target.set(lastKey, value);

        this.notifyListeners(key, value, oldValue);
        this.notifyListeners('*', { key, value, oldValue });

        return value;
    }

    has(key) {
        const keys = key.split('.');
        let target = this.state;

        for (const k of keys) {
            if (target instanceof Map) {
                if (!target.has(k)) return false;
                target = target.get(k);
            } else if (target && typeof target === 'object') {
                if (!(k in target)) return false;
                target = target[k];
            } else {
                return false;
            }
        }

        return true;
    }

    delete(key) {
        const keys = key.split('.');
        const lastKey = keys.pop();
        let target = this.state;

        for (const k of keys) {
            if (target instanceof Map) {
                target = target.get(k);
            } else if (target && typeof target === 'object') {
                target = target[k];
            } else {
                return false;
            }
        }

        if (target instanceof Map) {
            const deleted = target.delete(lastKey);
            if (deleted) this.notifyListeners(key, undefined, target.get(lastKey));
            return deleted;
        } else if (target && typeof target === 'object') {
            const deleted = delete target[lastKey];
            if (deleted) this.notifyListeners(key, undefined, target[lastKey]);
            return deleted;
        }

        return false;
    }

    getAll() {
        const result = {};
        for (const [key, value] of this.state) {
            result[key] = this.mapToObject(value);
        }
        return result;
    }

    mapToObject(map) {
        if (map instanceof Map) {
            const obj = {};
            for (const [key, value] of map) {
                obj[key] = this.mapToObject(value);
            }
            return obj;
        } else if (Array.isArray(map)) {
            return map.map(v => this.mapToObject(v));
        }
        return map;
    }

    // Business type helpers
    getBusinessType() {
        return this.get('business.type') || 'general';
    }

    setBusinessType(type) {
        this.set('business.type', type);
        this.updateBusinessTypeUI(type);
    }

    updateBusinessTypeUI(type) {
        const badge = document.getElementById('business-type-badge');
        if (badge) {
            const labels = {
                restaurant: 'Restoran',
                pharmacy: 'Apotek',
                retail: 'Toko Retail',
                cafe: 'Kafe',
                bakery: 'Bakery',
                minimart: 'Minimart',
                general: 'Umum'
            };
            badge.textContent = labels[type] || 'Umum';
            badge.style.backgroundColor = `var(--color-${type})`;
            badge.style.color = 'white';
        }

        // Update sidebar business name
        const businessName = document.getElementById('sidebar-business-name');
        const businessAddress = document.getElementById('sidebar-business-address');
        if (businessName) businessName.textContent = this.get('business.name') || 'XYNRA';
        if (businessAddress) businessAddress.textContent = this.get('business.address') || '';
    }

    getBusiness() {
        return this.get('business') || {};
    }

    getUser() {
        return this.get('user') || {};
    }

    getSettings() {
        return this.get('settings') || {};
    }

    getCart() {
        return this.get('cart') || { items: [], customerId: null, discount: { type: 'none', value: 0 }, notes: '', heldCarts: [] };
    }

    // Cart helpers
    addToCart(product, quantity = 1, variantId = null) {
        const cart = this.getCart();
        const existingIndex = cart.items.findIndex(item =>
            item.productId === product.id &&
            item.variantId === variantId
        );

        if (existingIndex >= 0) {
            cart.items[existingIndex].quantity += quantity;
        } else {
            cart.items.push({
                id: this.generateId(),
                productId: product.id,
                variantId: variantId,
                name: product.name,
                variantName: variantId ? this.getVariantName(product, variantId) : null,
                price: variantId ? this.getVariantPrice(product, variantId) : product.price,
                cost: variantId ? this.getVariantCost(product, variantId) : product.cost,
                quantity: quantity,
                discount: { type: 'none', value: 0 },
                taxRate: product.taxRate || 0,
                image: product.image
            });
        }

        this.set('cart', cart);
        this.app.modules.notification.success(`${product.name} ditambahkan ke keranjang`);
        this.app.emit('cart:updated', cart);
        return cart;
    }

    removeFromCart(itemId) {
        const cart = this.getCart();
        cart.items = cart.items.filter(item => item.id !== itemId);
        this.set('cart', cart);
        this.app.emit('cart:updated', cart);
        return cart;
    }

    updateCartItemQuantity(itemId, quantity) {
        const cart = this.getCart();
        const item = cart.items.find(i => i.id === itemId);
        if (item) {
            item.quantity = Math.max(0, quantity);
            if (item.quantity === 0) {
                cart.items = cart.items.filter(i => i.id !== itemId);
            }
            this.set('cart', cart);
            this.app.emit('cart:updated', cart);
        }
        return cart;
    }

    applyCartDiscount(type, value) {
        const cart = this.getCart();
        cart.discount = { type, value: parseFloat(value) || 0 };
        this.set('cart', cart);
        this.app.emit('cart:updated', cart);
        return cart;
    }

    setCartCustomer(customerId) {
        const cart = this.getCart();
        cart.customerId = customerId;
        this.set('cart', cart);
        this.app.emit('cart:updated', cart);
        return cart;
    }

    setCartNotes(notes) {
        const cart = this.getCart();
        cart.notes = notes;
        this.set('cart', cart);
        return cart;
    }

    clearCart() {
        const cart = this.getCart();
        cart.items = [];
        cart.customerId = null;
        cart.discount = { type: 'none', value: 0 };
        cart.notes = '';
        this.set('cart', cart);
        this.app.emit('cart:updated', cart);
        return cart;
    }

    holdCart(name) {
        const cart = this.getCart();
        if (cart.items.length === 0) return false;

        const heldCart = {
            id: this.generateId(),
            name: name || `Keranjang ${new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}`,
            items: [...cart.items],
            customerId: cart.customerId,
            discount: { ...cart.discount },
            notes: cart.notes,
            createdAt: new Date().toISOString()
        };

        cart.heldCarts.push(heldCart);
        this.clearCart();
        this.set('cart', cart);
        this.app.emit('cart:held', heldCart);
        return heldCart;
    }

    restoreHeldCart(heldCartId) {
        const cart = this.getCart();
        const heldIndex = cart.heldCarts.findIndex(h => h.id === heldCartId);
        if (heldIndex >= 0) {
            const heldCart = cart.heldCarts[heldIndex];
            cart.items = heldCart.items;
            cart.customerId = heldCart.customerId;
            cart.discount = heldCart.discount;
            cart.notes = heldCart.notes;
            cart.heldCarts.splice(heldIndex, 1);
            this.set('cart', cart);
            this.app.emit('cart:restored', heldCart);
            return true;
        }
        return false;
    }

    deleteHeldCart(heldCartId) {
        const cart = this.getCart();
        cart.heldCarts = cart.heldCarts.filter(h => h.id !== heldCartId);
        this.set('cart', cart);
        return cart;
    }

    getCartTotals() {
        const cart = this.getCart();
        const business = this.getBusiness();
        const taxRates = business.taxRates || [];

        let subtotal = 0;
        let totalDiscount = 0;
        let totalTax = 0;

        for (const item of cart.items) {
            const itemTotal = item.price * item.quantity;
            const itemDiscount = this.calculateDiscount(itemTotal, item.discount);
            const taxableAmount = itemTotal - itemDiscount;
            const taxRate = item.taxRate || (taxRates.find(t => t.isDefault)?.rate || 0);
            const itemTax = taxableAmount * (taxRate / 100);

            subtotal += itemTotal;
            totalDiscount += itemDiscount;
            totalTax += itemTax;
        }

        const cartDiscount = this.calculateDiscount(subtotal - totalDiscount, cart.discount);
        const grandTotal = subtotal - totalDiscount - cartDiscount + totalTax;

        return {
            subtotal,
            totalDiscount: totalDiscount + cartDiscount,
            totalTax,
            grandTotal: Math.max(0, grandTotal),
            itemCount: cart.items.reduce((sum, item) => sum + item.quantity, 0),
            uniqueItems: cart.items.length
        };
    }

    calculateDiscount(amount, discount) {
        if (!discount || discount.value === 0) return 0;
        if (discount.type === 'percentage') {
            return amount * (discount.value / 100);
        } else if (discount.type === 'fixed') {
            return Math.min(discount.value, amount);
        }
        return 0;
    }

    // Product helpers
    getVariantName(product, variantId) {
        if (!product.variants) return null;
        const variant = product.variants.find(v => v.id === variantId);
        return variant ? variant.name : null;
    }

    getVariantPrice(product, variantId) {
        if (!product.variants) return product.price;
        const variant = product.variants.find(v => v.id === variantId);
        return variant ? variant.price : product.price;
    }

    getVariantCost(product, variantId) {
        if (!product.variants) return product.cost;
        const variant = product.variants.find(v => v.id === variantId);
        return variant ? variant.cost : product.cost;
    }

    // Event listeners
    on(event, callback) {
        if (!this.listeners.has(event)) {
            this.listeners.set(event, new Set());
        }
        this.listeners.get(event).add(callback);
        return () => this.off(event, callback);
    }

    off(event, callback) {
        if (this.listeners.has(event)) {
            this.listeners.get(event).delete(callback);
        }
    }

    notifyListeners(key, value, oldValue) {
        // Exact key listeners
        if (this.listeners.has(key)) {
            this.listeners.get(key).forEach(cb => {
                try { cb(value, oldValue, key); } catch (e) { console.error(e); }
            });
        }

        // Wildcard listeners
        if (this.listeners.has('*')) {
            this.listeners.get('*').forEach(cb => {
                try { cb({ key, value, oldValue }); } catch (e) { console.error(e); }
            });
        }

        // Prefix listeners (e.g., "cart.*")
        for (const [pattern, callbacks] of this.listeners) {
            if (pattern.endsWith('*')) {
                const prefix = pattern.slice(0, -1);
                if (key.startsWith(prefix)) {
                    callbacks.forEach(cb => {
                        try { cb(value, oldValue, key); } catch (e) { console.error(e); }
                    });
                }
            }
        }
    }

    // Utility
    generateId() {
        return Date.now().toString(36) + Math.random().toString(36).substr(2, 9);
    }

    debounce(fn, delay) {
        let timeoutId;
        return (...args) => {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => fn.apply(this, args), delay);
        };
    }

    throttle(fn, limit) {
        let inThrottle;
        return (...args) => {
            if (!inThrottle) {
                fn.apply(this, args);
                inThrottle = true;
                setTimeout(() => inThrottle = false, limit);
            }
        };
    }

    // Data refresh
    async refreshAllData() {
        this.app.emit('data:refresh');
        // Modules should listen for this event and refresh their data
    }

    // Reset state (for logout)
    reset() {
        for (const key of this.persistenceKeys) {
            localStorage.removeItem(`xynra_${key}`);
        }
        sessionStorage.clear();
        this.state.clear();
        this.setDefaults();
        this.persistToStorage();
    }
}