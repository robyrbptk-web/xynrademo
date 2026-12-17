/**
 * XYNRA SYSTEM - Business Types Configuration
 * Handles different business type configurations (Restaurant, Pharmacy, Retail, etc.)
 */

export class BusinessTypes {
    constructor(state, ui) {
        this.state = state;
        this.ui = ui;
        this.types = this.defineBusinessTypes();
    }

    async init(app) {
        this.app = app;

        // Apply current business type config
        this.applyBusinessType(this.state.getBusinessType());

        // Listen for business type changes
        this.state.on('business.type', (type) => {
            this.applyBusinessType(type);
        });
    }

    defineBusinessTypes() {
        return {
            restaurant: {
                id: 'restaurant',
                name: 'Restoran',
                icon: 'utensils',
                color: '#f97316',
                description: 'Untuk restoran, kafe, warung makan dengan manajemen meja & dapur',
                features: {
                    tables: true,
                    kitchen: true,
                    courses: true,
                    modifiers: true,
                    splitBill: true,
                    takeAway: true,
                    delivery: true,
                    reservations: true,
                    loyalty: true
                },
                defaultCategories: [
                    { name: 'Makanan Utama', icon: 'utensils', color: '#f97316' },
                    { name: 'Minuman', icon: 'coffee', color: '#3b82f6' },
                    { name: 'Appetizer', icon: 'cookie', color: '#f59e0b' },
                    { name: 'Dessert', icon: 'ice-cream', color: '#ec4899' },
                    { name: 'Paket Hemat', icon: 'package', color: '#8b5cf6' }
                ],
                defaultTaxRates: [
                    { name: 'PPN 11%', rate: 11, type: 'percentage', isDefault: true },
                    { name: 'Service Charge 10%', rate: 10, type: 'percentage', isDefault: false }
                ],
                defaultPaymentMethods: ['cash', 'card', 'qris', 'transfer', 'ewallet'],
                receiptTemplate: 'restaurant',
                posLayout: 'restaurant',
                units: ['pcs', 'porsi', 'gelas', 'botol', 'kg'],
                stockAlertThreshold: 5
            },

            pharmacy: {
                id: 'pharmacy',
                name: 'Apotek',
                icon: 'pill',
                color: '#06b6d4',
                description: 'Untuk apotek dengan manajemen obat, resep, batch & expired date',
                features: {
                    prescription: true,
                    batchTracking: true,
                    expiryTracking: true,
                    controlledDrugs: true,
                    compounding: true,
                    insurance: true,
                    doctorDirectory: true,
                    loyalty: true
                },
                defaultCategories: [
                    { name: 'Obat Bebas', icon: 'pill', color: '#06b6d4' },
                    { name: 'Obat Keras', icon: 'shield', color: '#ef4444' },
                    { name: 'Obat Resep', icon: 'file-text', color: '#8b5cf6' },
                    { name: 'Vitamin & Suplemen', icon: 'sun', color: '#f59e0b' },
                    { name: 'Alat Kesehatan', icon: 'heart-pulse', color: '#22c55e' },
                    { name: 'Perawatan Diri', icon: 'sparkles', color: '#ec4899' }
                ],
                defaultTaxRates: [
                    { name: 'PPN 11%', rate: 11, type: 'percentage', isDefault: true }
                ],
                defaultPaymentMethods: ['cash', 'card', 'qris', 'transfer', 'bpjs', 'insurance'],
                receiptTemplate: 'pharmacy',
                posLayout: 'pharmacy',
                units: ['tablet', 'kapsul', 'botol', 'tube', 'strip', 'box', 'sachet', 'ml', 'gr'],
                stockAlertThreshold: 10,
                requiresBatch: true,
                requiresExpiry: true
            },

            retail: {
                id: 'retail',
                name: 'Toko Retail',
                icon: 'shopping-bag',
                color: '#8b5cf6',
                description: 'Untuk toko pakaian, aksesoris, barang umum dengan varian size/warna',
                features: {
                    variants: true,
                    barcode: true,
                    promotions: true,
                    loyalty: true,
                    consignment: true,
                    multiLocation: true,
                    returns: true,
                    giftCards: true
                },
                defaultCategories: [
                    { name: 'Pria', icon: 'user', color: '#3b82f6' },
                    { name: 'Wanita', icon: 'user', color: '#ec4899' },
                    { name: 'Anak', icon: 'baby', color: '#f59e0b' },
                    { name: 'Aksesoris', icon: 'gem', color: '#8b5cf6' },
                    { name: 'Sepatu', icon: 'footprints', color: '#6366f1' },
                    { name: 'Tas', icon: 'briefcase', color: '#14b8a6' }
                ],
                defaultTaxRates: [
                    { name: 'PPN 11%', rate: 11, type: 'percentage', isDefault: true }
                ],
                defaultPaymentMethods: ['cash', 'card', 'qris', 'transfer', 'ewallet', 'cod'],
                receiptTemplate: 'retail',
                posLayout: 'retail',
                units: ['pcs', 'set', 'pack', 'box', 'meter', 'kg'],
                stockAlertThreshold: 3,
                variantTypes: ['size', 'color', 'material', 'pattern']
            },

            cafe: {
                id: 'cafe',
                name: 'Kafe',
                icon: 'coffee',
                color: '#84cc16',
                description: 'Untuk kafe, coffee shop dengan manajemen minuman customizable',
                features: {
                    customDrinks: true,
                    sizes: true,
                    addOns: true,
                    loyalty: true,
                    takeAway: true,
                    delivery: true,
                    happyHour: true,
                    subscriptions: true
                },
                defaultCategories: [
                    { name: 'Espresso Based', icon: 'coffee', color: '#78350f' },
                    { name: 'Non-Coffee', icon: 'leaf', color: '#16a34a' },
                    { name: 'Cold Brew', icon: 'droplets', color: '#06b6d4' },
                    { name: 'Tea', icon: 'leaf', color: '#65a30d' },
                    { name: 'Signature', icon: 'star', color: '#f59e0b' },
                    { name: 'Food & Snack', icon: 'cookie', color: '#ea580c' }
                ],
                defaultTaxRates: [
                    { name: 'PPN 11%', rate: 11, type: 'percentage', isDefault: true }
                ],
                defaultPaymentMethods: ['cash', 'card', 'qris', 'transfer', 'ewallet'],
                receiptTemplate: 'cafe',
                posLayout: 'cafe',
                units: ['gelas', 'cup', 'pcs', 'porsi'],
                stockAlertThreshold: 5,
                drinkSizes: ['Small', 'Medium', 'Large', 'Extra Large'],
                drinkTemps: ['Hot', 'Iced', 'Blended'],
                defaultAddOns: ['Extra Shot', 'Syrup', 'Whipped Cream', 'Oat Milk', 'Almond Milk', 'Soy Milk']
            },

            bakery: {
                id: 'bakery',
                name: 'Bakery & Pastry',
                icon: 'bread',
                color: '#f43f5e',
                description: 'Untuk toko roti, kue dengan manajemen produksi harian & expired',
                features: {
                    production: true,
                    expiryTracking: true,
                    preOrder: true,
                    customCakes: true,
                    subscriptions: true,
                    loyalty: true,
                    wasteTracking: true
                },
                defaultCategories: [
                    { name: 'Roti Tawar', icon: 'bread', color: '#f97316' },
                    { name: 'Roti Manis', icon: 'cookie', color: '#f43f5e' },
                    { name: 'Kue Kering', icon: 'cake', color: '#d97706' },
                    { name: 'Kue Basah', icon: 'cake', color: '#ec4899' },
                    { name: 'Pastry', icon: 'croissant', color: '#ea580c' },
                    { name: 'Custom Cake', icon: 'cake', color: '#be185d' }
                ],
                defaultTaxRates: [
                    { name: 'PPN 11%', rate: 11, type: 'percentage', isDefault: true }
                ],
                defaultPaymentMethods: ['cash', 'card', 'qris', 'transfer'],
                receiptTemplate: 'bakery',
                posLayout: 'bakery',
                units: ['pcs', 'pak', 'box', 'kg', 'loaf'],
                stockAlertThreshold: 3,
                requiresExpiry: true,
                productionSchedule: ['06:00', '10:00', '14:00', '18:00']
            },

            minimart: {
                id: 'minimart',
                name: 'Minimart',
                icon: 'store',
                color: '#14b8a6',
                description: 'Untuk minimarket, convenience store dengan barcode scanner & promo',
                features: {
                    barcode: true,
                    promotions: true,
                    multiPrice: true,
                    loyalty: true,
                    expiringSoon: true,
                    supplierManagement: true,
                    purchaseOrders: true,
                    shiftManagement: true
                },
                defaultCategories: [
                    { name: 'Makanan & Minuman', icon: 'shopping-cart', color: '#14b8a6' },
                    { name: 'Snack & Makanan Ringan', icon: 'cookie', color: '#f59e0b' },
                    { name: 'Minuman Kemasan', icon: 'cup-soda', color: '#3b82f6' },
                    { name: 'Kebutuhan Rumah Tangga', icon: 'home', color: '#8b5cf6' },
                    { name: 'Perawatan Pribadi', icon: 'sparkles', color: '#ec4899' },
                    { name: 'Bayi & Anak', icon: 'baby', color: '#f97316' }
                ],
                defaultTaxRates: [
                    { name: 'PPN 11%', rate: 11, type: 'percentage', isDefault: true }
                ],
                defaultPaymentMethods: ['cash', 'card', 'qris', 'transfer', 'ewallet'],
                receiptTemplate: 'minimart',
                posLayout: 'minimart',
                units: ['pcs', 'pack', 'box', 'botol', 'kg', 'liter', 'meter'],
                stockAlertThreshold: 10,
                requiresBarcode: true
            },

            general: {
                id: 'general',
                name: 'Toko Umum',
                icon: 'package',
                color: '#6366f1',
                description: 'Untuk toko serba ada, bengkel, sparepart, dll dengan fitur fleksibel',
                features: {
                    variants: true,
                    services: true,
                    repairs: true,
                    installments: true,
                    loyalty: true,
                    multiCurrency: false,
                    customFields: true
                },
                defaultCategories: [
                    { name: 'Produk Utama', icon: 'package', color: '#6366f1' },
                    { name: 'Sparepart', icon: 'wrench', color: '#64748b' },
                    { name: 'Aksesoris', icon: 'gem', color: '#8b5cf6' },
                    { name: 'Jasa/Layanan', icon: 'tool', color: '#14b8a6' },
                    { name: 'Lainnya', icon: 'more-horizontal', color: '#94a3b8' }
                ],
                defaultTaxRates: [
                    { name: 'PPN 11%', rate: 11, type: 'percentage', isDefault: true }
                ],
                defaultPaymentMethods: ['cash', 'card', 'qris', 'transfer', 'ewallet'],
                receiptTemplate: 'general',
                posLayout: 'general',
                units: ['pcs', 'set', 'unit', 'meter', 'kg', 'liter', 'box', 'pack'],
                stockAlertThreshold: 5
            }
        };
    }

    getAllTypes() {
        return Object.values(this.types);
    }

    getType(id) {
        return this.types[id];
    }

    getCurrentType() {
        return this.types[this.state.getBusinessType()] || this.types.general;
    }

    applyBusinessType(typeId) {
        const type = this.types[typeId] || this.types.general;

        // Update UI badge
        const badge = document.getElementById('business-type-badge');
        if (badge) {
            badge.textContent = type.name;
            badge.style.backgroundColor = type.color;
            badge.style.color = 'white';
        }

        // Update sidebar
        const businessName = document.getElementById('sidebar-business-name');
        const businessAddress = document.getElementById('sidebar-business-address');
        if (businessName) businessName.textContent = this.state.get('business.name') || 'XYNRA';
        if (businessAddress) businessAddress.textContent = this.state.get('business.address') || '';

        // Apply CSS variable for dynamic colors
        document.documentElement.style.setProperty('--business-color', type.color);

        // Store current type config in state for easy access
        this.state.set('business.currentTypeConfig', type);

        // Emit event for modules to react
        this.app.emit('business:type:changed', { type: typeId, config: type });
    }

    async initializeBusinessType(typeId) {
        const type = this.types[typeId];
        if (!type) return false;

        try {
            // Create default categories
            for (const cat of type.defaultCategories) {
                await this.app.modules.api.createCategory({
                    ...cat,
                    businessType: typeId
                });
            }

            // Create default tax rates
            for (const tax of type.defaultTaxRates) {
                await this.app.modules.api.createTaxRate({
                    ...tax,
                    businessType: typeId
                });
            }

            // Update business settings
            await this.app.modules.api.updateBusiness({
                type: typeId,
                taxRates: type.defaultTaxRates,
                paymentMethods: type.defaultPaymentMethods
            });

            this.ui.success('Inisialisasi Berhasil', `Konfigurasi default untuk ${type.name} telah dibuat`);
            return true;
        } catch (error) {
            this.ui.error('Gagal Inisialisasi', error.message);
            return false;
        }
    }

    getPOSLayout(typeId) {
        const type = this.types[typeId] || this.types.general;
        return type.posLayout;
    }

    getReceiptTemplate(typeId) {
        const type = this.types[typeId] || this.types.general;
        return type.receiptTemplate;
    }

    getDefaultCategories(typeId) {
        const type = this.types[typeId] || this.types.general;
        return type.defaultCategories;
    }

    getDefaultTaxRates(typeId) {
        const type = this.types[typeId] || this.types.general;
        return type.defaultTaxRates;
    }

    getDefaultPaymentMethods(typeId) {
        const type = this.types[typeId] || this.types.general;
        return type.defaultPaymentMethods;
    }

    getUnits(typeId) {
        const type = this.types[typeId] || this.types.general;
        return type.units;
    }

    getStockAlertThreshold(typeId) {
        const type = this.types[typeId] || this.types.general;
        return type.stockAlertThreshold;
    }

    hasFeature(typeId, feature) {
        const type = this.types[typeId] || this.types.general;
        return type.features[feature] === true;
    }

    getVariantTypes(typeId) {
        const type = this.types[typeId] || this.types.general;
        return type.variantTypes || ['variant'];
    }

    // Generate type selector HTML for settings
    renderTypeSelector() {
        return Object.entries(this.types).map(([id, type]) => `
            <label class="business-type-option">
                <input type="radio" name="business-type" value="${id}" ${this.state.getBusinessType() === id ? 'checked' : ''}>
                <div class="business-type-card">
                    <div class="business-type-icon" style="background-color: ${type.color}20; color: ${type.color};">
                        <svg viewBox="0 0 24 24" width="28" height="28">${this.getTypeIcon(type.icon)}</svg>
                    </div>
                    <div class="business-type-name">${type.name}</div>
                    <div class="business-type-desc">${type.description}</div>
                </div>
            </label>
        `).join('');
    }

    getTypeIcon(name) {
        const icons = {
            utensils: '<path d="M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2"/><path d="M7 2v20"/><path d="M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2v-6a5 5 0 0 0-5-5"/><path d="M7 2v20"/>',
            pill: '<path d="M10.5 20.5 3 13"/><path d="M14 9 12 7"/><path d="M14 16 12 14"/><path d="M17 13 15 11"/><path d="M17 3 15 5"/><path d="M22 8 20 10"/><path d="M7 22 5 20"/><path d="M7 8 5 10"/>',
            'shopping-bag': '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>',
            coffee: '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V9a1 1 0 0 1 1-1h10"/><line x1="8" y1="15" x2="8" y2="17"/><line x1="12" y1="17" x2="12.01" y2="17"/><line x1="16" y1="15" x2="16" y2="17"/>',
            bread: '<path d="M12 3C5 3 2 6 2 7v13c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V7c0-1-3-4-7-4z"/><path d="M10 12h4"/><path d="M12 9v6"/>',
            store: '<path d="M20 7l-7-4-7 4v13a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7z"/><path d="M9 16v4"/><path d="M15 16v4"/><path d="M9 12v4"/><path d="M15 12v4"/>',
            package: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>'
        };
        return icons[name] || icons.package;
    }
}