import { DEFAULT_RECEIPT_CONFIG, normalizeReceiptConfig } from './state.js';
import {
    RECEIPT_FIELD_DEFS,
    RECEIPT_PRINT_MODE_LABELS,
    RECEIPT_PAPER_LABELS
} from './receipt.js';

// XYNRA SYSTEM - Settings Module
export class Settings {
    constructor(state, api, ui, notification, modal, receiptService = null) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
        this.receiptService = receiptService;
        this.activeTab = 'business';
        this.users = [];
        this.business = {};
        this.taxRates = [];
        this.paymentMethods = [];
        this.printers = [];
        this._loaded = false;
    }

    get receipt() {
        return this.receiptService || this.app?.modules?.receipt || null;
    }

    async init(app) {
        this.app = app;
        this.bindEvents();
        if (this.activeTab === 'users') this.renderUsersTable();
        if (this.activeTab === 'printers') this.renderPrintersTable();
    }

    async loadData() {
        try {
            const [business, users, taxRates, paymentMethods, printers] = await Promise.all([
                this.api.getBusiness(),
                this.api.getUsers(),
                this.api.getTaxRates(),
                this.api.getPaymentMethods(),
                this.api.getPrinters()
            ]);
            this.business = business || this.getMockBusiness();
            this.users = Array.isArray(users) ? users : this.getMockUsers();
            this.taxRates = Array.isArray(taxRates) ? taxRates : [{ name: 'PPN', rate: 11, active: true }];
            this.paymentMethods = Array.isArray(paymentMethods) && paymentMethods.length
                ? paymentMethods.map(m => ({ ...m, active: m.active ?? m.enabled ?? false }))
                : this.getMockPaymentMethods();
            this.printers = Array.isArray(printers) ? printers : [];
            this._loaded = true;
        } catch (error) {
            console.error('Error loading settings:', error);
            this.business = this.getMockBusiness();
            this.users = this.getMockUsers();
            this.taxRates = [{ name: 'PPN', rate: 11, active: true }];
            this.paymentMethods = this.getMockPaymentMethods();
            this.printers = [];
            this._loaded = true;
        }
    }

    getMockBusiness() {
        return {
            name: 'XYNRA SYSTEM',
            type: 'general',
            address: 'Jl. Contoh No. 123, Jakarta',
            phone: '021-12345678',
            email: 'info@xynra.com',
            website: 'https://xynra.com',
            npwp: '12.345.678.9-012.000',
            logo: null,
            receiptHeader: 'Terima kasih atas kunjungan Anda',
            receiptFooter: 'Barang yang sudah dibeli tidak dapat dikembalikan'
        };
    }

    getMockUsers() {
        return [
            { id: '1', username: 'admin', name: 'Administrator', role: 'admin', email: 'admin@xynra.com', active: true, lastLogin: '2024-01-15 10:30' },
            { id: '2', username: 'kasir1', name: 'Budi Santoso', role: 'cashier', email: 'budi@xynra.com', active: true, lastLogin: '2024-01-15 08:00' },
            { id: '3', username: 'kasir2', name: 'Siti Rahayu', role: 'cashier', email: 'siti@xynra.com', active: true, lastLogin: '2024-01-14 14:00' },
            { id: '4', username: 'manager1', name: 'Ahmad Wijaya', role: 'manager', email: 'ahmad@xynra.com', active: true, lastLogin: '2024-01-15 09:00' },
        ];
    }

    getMockPaymentMethods() {
        return [
            { id: 'cash', name: 'Tunai', active: true, config: {} },
            { id: 'card', name: 'Kartu Debit/Kredit', active: true, config: { merchantId: '', terminalId: '' } },
            { id: 'qris', name: 'QRIS', active: true, config: { merchantId: '', qrisUrl: '' } },
            { id: 'transfer', name: 'Transfer Bank', active: true, config: { banks: ['BCA', 'Mandiri', 'BNI', 'BRI'] } },
            { id: 'ewallet', name: 'E-Wallet', active: false, config: {} },
        ];
    }

    bindEvents() {
        // Tab switching
        document.querySelectorAll('.settings-tab').forEach(tab => {
            tab.addEventListener('click', () => this.switchTab(tab.dataset.tab));
        });

        // Business form
        document.getElementById('business-form')?.addEventListener('submit', (e) => this.saveBusiness(e));
        document.getElementById('logo-upload')?.addEventListener('change', (e) => this.handleLogoUpload(e));

        // Tax rates
        document.getElementById('add-tax-btn')?.addEventListener('click', () => this.addTaxRate());
        document.getElementById('tax-form')?.addEventListener('submit', (e) => this.saveTaxRates(e));

        // Payment methods
        document.querySelectorAll('.payment-method-toggle').forEach(toggle => {
            toggle.addEventListener('change', (e) => this.togglePaymentMethod(e.target.dataset.id, e.target.checked));
        });
        document.querySelectorAll('.payment-config-btn').forEach(btn => {
            btn.addEventListener('click', () => this.openPaymentConfig(btn.dataset.id));
        });

        // Users
        document.getElementById('add-user-btn')?.addEventListener('click', () => this.openUserModal());
        document.getElementById('user-form')?.addEventListener('submit', (e) => this.saveUser(e));

        // Printers
        document.getElementById('add-printer-btn')?.addEventListener('click', () => this.openPrinterModal());
        document.getElementById('printer-form')?.addEventListener('submit', (e) => this.savePrinter(e));
        document.getElementById('test-print-btn')?.addEventListener('click', () => this.testPrint());

        // Backup/Restore
        document.getElementById('backup-btn')?.addEventListener('click', () => this.backupData());
        document.getElementById('restore-btn')?.addEventListener('click', () => this.restoreData());

        // System
        document.getElementById('clear-cache-btn')?.addEventListener('click', () => this.clearCache());
        document.getElementById('reset-settings-btn')?.addEventListener('click', () => this.resetSettings());

        // Receipt print settings
        const receiptForm = document.getElementById('receipt-form');
        receiptForm?.addEventListener('submit', (e) => this.saveReceiptSettings(e));
        receiptForm?.addEventListener('input', () => this.updateReceiptPreview());
        receiptForm?.addEventListener('change', () => this.updateReceiptPreview());
        document.getElementById('receipt-reset-btn')?.addEventListener('click', () => this.resetReceiptSettings());
        document.getElementById('receipt-test-print-btn')?.addEventListener('click', () => this.testPrintReceipt());

        // POS / Inventory / Appearance settings
        document.getElementById('pos-settings-form')?.addEventListener('submit', (e) => this.savePosSettings(e));
        document.getElementById('inventory-settings-form')?.addEventListener('submit', (e) => this.saveInventorySettings(e));
        document.getElementById('appearance-settings-form')?.addEventListener('submit', (e) => this.saveAppearanceSettings(e));
    }

    switchTab(tab) {
        this.activeTab = tab;
        document.querySelectorAll('.settings-tab').forEach(t => {
            const active = t.dataset.tab === tab;
            t.classList.toggle('active', active);
            t.setAttribute('aria-current', active ? 'page' : 'false');
        });
        document.querySelectorAll('.settings-panel').forEach(p => {
            p.classList.toggle('active', p.id === `panel-${tab}`);
        });

        // Re-render tab content if needed
        if (tab === 'users') this.renderUsersTable();
        if (tab === 'printers') this.renderPrintersTable();
        if (tab === 'receipt') this.updateReceiptPreview();
    }

    renderPrintersTable() {
        const tbody = document.getElementById('printers-table-body');
        if (!tbody) return;
        if (!this.printers.length) {
            tbody.innerHTML = '<tr><td colspan="5" class="text-center">Belum ada printer terkonfigurasi</td></tr>';
            return;
        }
        tbody.innerHTML = this.printers.map(p => `
            <tr>
                <td>${p.name || '-'}</td>
                <td>${p.type || '-'}</td>
                <td>${p.connection || '-'}</td>
                <td><span class="badge bg-${p.status === 'online' ? 'success' : 'secondary'}">${p.status || 'offline'}</span></td>
                <td>
                    <div class="btn-group">
                        <button class="btn-icon btn-delete-printer" data-id="${p.id}" title="Hapus"><i class="icon-trash"></i></button>
                    </div>
                </td>
            </tr>
        `).join('');
        tbody.querySelectorAll('.btn-delete-printer').forEach(btn => {
            btn.addEventListener('click', async () => {
                try {
                    await this.api.deletePrinter(btn.dataset.id);
                    this.printers = this.printers.filter(p => p.id !== btn.dataset.id);
                    this.renderPrintersTable();
                    this.notification.success('Printer dihapus');
                } catch (error) {
                    this.notification.error('Gagal menghapus printer');
                }
            });
        });
    }

    async saveBusiness(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        
        this.business = {
            ...this.business,
            name: formData.get('name'),
            type: formData.get('type'),
            address: formData.get('address'),
            phone: formData.get('phone'),
            email: formData.get('email'),
            website: formData.get('website'),
            npwp: formData.get('npwp'),
            receiptHeader: formData.get('receiptHeader'),
            receiptFooter: formData.get('receiptFooter')
        };

        try {
            await this.api.updateBusiness(this.business);
            this.state.set('business', this.business);
            this.notification.success('Pengaturan bisnis disimpan');
        } catch (error) {
            this.notification.error('Gagal menyimpan pengaturan bisnis');
        }
    }

    handleLogoUpload(e) {
        const file = e.target.files[0];
        if (!file) return;
        
        if (file.size > 2 * 1024 * 1024) {
            this.notification.error('Ukuran file maksimal 2MB');
            return;
        }

        const reader = new FileReader();
        reader.onload = (event) => {
            this.business.logo = event.target.result;
            document.getElementById('logo-preview').src = event.target.result;
            document.getElementById('logo-preview').style.display = 'block';
        };
        reader.readAsDataURL(file);
    }

    addTaxRate() {
        const container = document.getElementById('tax-rates-list');
        const idx = this.taxRates.length;
        const div = document.createElement('div');
        div.className = 'tax-rate-row';
        div.innerHTML = `
            <input type="text" name="taxName[]" class="form-input" placeholder="Nama Pajak" required>
            <input type="number" name="taxRate[]" class="form-input" placeholder="Persen (%)" step="0.1" min="0" max="100" required style="width: 100px;">
            <label class="checkbox-inline"><input type="checkbox" name="taxActive[]" checked> Aktif</label>
            <button type="button" class="btn-icon btn-danger" onclick="this.closest('.tax-rate-row').remove()"><i class="icon-trash"></i></button>
        `;
        container.appendChild(div);
    }

    async saveTaxRates(e) {
        e.preventDefault();
        const rows = Array.from(e.target.querySelectorAll('.tax-rate-row'));
        this.taxRates = rows.map(row => {
            const name = row.querySelector('input[name="taxName[]"]')?.value.trim();
            const rate = parseFloat(row.querySelector('input[name="taxRate[]"]')?.value);
            const active = !!row.querySelector('input[name="taxActive[]"]')?.checked;
            return { name, rate: Number.isFinite(rate) ? rate : 0, active };
        }).filter(t => t.name);

        try {
            await this.api.updateTaxRates(this.taxRates);
            this.state.set('settings.taxRates', this.taxRates);
            this.notification.success('Tarif pajak disimpan');
        } catch (error) {
            this.notification.error('Gagal menyimpan tarif pajak');
        }
    }

    togglePaymentMethod(id, active) {
        const method = this.paymentMethods.find(m => m.id === id);
        if (method) {
            method.active = active;
            this.savePaymentMethods();
        }
    }

    openPaymentConfig(id) {
        const method = this.paymentMethods.find(m => m.id === id);
        if (!method) return;
        
        // Would open modal with config fields
        this.notification.info(`Konfigurasi ${method.name} akan segera hadir`);
    }

    async savePaymentMethods() {
        try {
            await this.api.updatePaymentMethods(this.paymentMethods);
            this.notification.success('Metode pembayaran disimpan');
        } catch (error) {
            this.notification.error('Gagal menyimpan metode pembayaran');
        }
    }

    openUserModal(userId = null) {
        const user = userId ? this.users.find(u => u.id === userId) : null;
        const isEdit = !!user;

        document.getElementById('user-modal-title').textContent = isEdit ? 'Edit Pengguna' : 'Tambah Pengguna';
        document.getElementById('user-form').reset();
        
        if (user) {
            document.getElementById('user-id').value = user.id;
            document.getElementById('user-username').value = user.username;
            // Use settings-prefixed ids: the top bar also has #user-name/#user-role.
            document.getElementById('settings-user-name').value = user.name;
            document.getElementById('settings-user-email').value = user.email;
            document.getElementById('settings-user-role').value = user.role;
            document.getElementById('user-active').checked = user.active;
            document.getElementById('user-password').removeAttribute('required');
            document.getElementById('user-password-confirm').removeAttribute('required');
        } else {
            document.getElementById('user-id').value = '';
            document.getElementById('user-password').setAttribute('required', '');
            document.getElementById('user-password-confirm').setAttribute('required', '');
        }

        this.modal.open('user-modal');
    }

    async saveUser(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const id = formData.get('id');
        const password = formData.get('password');
        const confirmPassword = formData.get('confirmPassword');

        if (password && password !== confirmPassword) {
            this.notification.error('Konfirmasi password tidak cocok');
            return;
        }

        const user = {
            id: id || this.generateId(),
            username: formData.get('username'),
            name: formData.get('name'),
            email: formData.get('email'),
            role: formData.get('role'),
            active: formData.get('active') === 'on',
            createdAt: id ? undefined : new Date().toISOString()
        };

        if (password) user.password = password;

        try {
            if (id) {
                await this.api.updateUser(user.id, user);
                const idx = this.users.findIndex(u => u.id === id);
                if (idx >= 0) this.users[idx] = user;
                this.notification.success('Pengguna diperbarui', undefined, { category: 'user_activity' });
            } else {
                await this.api.createUser(user);
                this.users.push(user);
                this.notification.success('Pengguna ditambahkan', undefined, { category: 'user_activity' });
            }
            
            this.modal.close('user-modal');
            this.renderUsersTable();
        } catch (error) {
            this.notification.error('Gagal menyimpan pengguna');
        }
    }

    async deleteUser(id) {
        if (id === '1') {
            this.notification.error('Tidak dapat menghapus admin utama');
            return;
        }

        this.modal.confirm('Hapus Pengguna', 'Yakin ingin menghapus pengguna ini?', async () => {
            try {
                await this.api.deleteUser(id);
                this.users = this.users.filter(u => u.id !== id);
                this.renderUsersTable();
                this.notification.success('Pengguna dihapus', undefined, { category: 'user_activity' });
            } catch (error) {
                this.notification.error('Gagal menghapus pengguna');
            }
        });
    }

    renderUsersTable() {
        const tbody = document.getElementById('users-table-body');
        if (!tbody) return;

        tbody.innerHTML = this.users.map(user => `
            <tr>
                <td>${user.username}</td>
                <td>${user.name}</td>
                <td>${user.email}</td>
                <td><span class="badge bg-${this.getRoleColor(user.role)}">${this.getRoleLabel(user.role)}</span></td>
                <td><span class="badge bg-${user.active ? 'success' : 'secondary'}">${user.active ? 'Aktif' : 'Nonaktif'}</span></td>
                <td>${user.lastLogin ? new Date(user.lastLogin).toLocaleString('id-ID') : '-'}</td>
                <td>
                    <div class="btn-group">
                        <button class="btn-icon btn-edit" data-id="${user.id}" title="Edit"><i class="icon-edit"></i></button>
                        <button class="btn-icon btn-delete" data-id="${user.id}" title="Hapus"><i class="icon-trash"></i></button>
                        <button class="btn-icon btn-reset-pwd" data-id="${user.id}" title="Reset Password"><i class="icon-key"></i></button>
                    </div>
                </td>
            </tr>
        `).join('');

        tbody.querySelectorAll('.btn-edit').forEach(btn => {
            btn.addEventListener('click', () => this.openUserModal(btn.dataset.id));
        });
        tbody.querySelectorAll('.btn-delete').forEach(btn => {
            btn.addEventListener('click', () => this.deleteUser(btn.dataset.id));
        });
        tbody.querySelectorAll('.btn-reset-pwd').forEach(btn => {
            btn.addEventListener('click', () => this.resetPassword(btn.dataset.id));
        });
    }

    resetPassword(userId) {
        this.modal.prompt('Reset Password', 'Password baru', '', async (password) => {
            if (password.length < 6) {
                this.notification.error('Password minimal 6 karakter');
                return;
            }
            try {
                await this.api.resetPassword(userId, password);
                this.notification.success('Password direset');
            } catch (error) {
                this.notification.error('Gagal reset password');
            }
        });
    }

    getRoleColor(role) {
        const colors = { admin: 'danger', manager: 'warning', cashier: 'info', staff: 'secondary' };
        return colors[role] || 'secondary';
    }

    getRoleLabel(role) {
        const labels = { admin: 'Administrator', manager: 'Manager', cashier: 'Kasir', staff: 'Staff' };
        return labels[role] || role;
    }

    openPrinterModal(printerId = null) {
        this.modal.prompt('Tambah Printer', 'Nama printer', '', async (name) => {
            if (!name || !name.trim()) return;
            const printer = { id: `printer-${Date.now()}`, name: name.trim(), type: 'thermal', connection: 'usb', status: 'online' };
            try {
                const saved = await this.api.createPrinter(printer);
                this.printers.push({ ...printer, ...(saved && typeof saved === 'object' ? saved : {}) });
                this.renderPrintersTable();
                this.notification.success('Printer ditambahkan');
            } catch (error) {
                this.notification.error('Gagal menambah printer');
            }
        });
    }

    async savePrinter(e) {
        e.preventDefault();
        this.notification.info('Fitur printer akan segera hadir');
    }

    testPrint() {
        const receipt = this.receipt;
        if (!receipt) {
            this.notification.error('Layanan struk tidak tersedia');
            return;
        }
        const result = receipt.printNow(receipt.createSampleTransaction(), { config: this.getReceiptConfig() });
        const handle = (res) => {
            if (!res) return;
            if (res.ok) {
                this.notification.success('Test print dikirim ke printer');
            } else if (res.status === 'disabled') {
                this.notification.info('Pencetakan struk dinonaktifkan', 'Aktifkan mode cetak di Pengaturan Struk untuk test print.');
            } else {
                this.notification.warning('Test print gagal', res.reason || 'Periksa printer atau izin popup browser.');
            }
        };
        if (result && typeof result.then === 'function') {
            result.then(handle).catch(() => handle({ ok: false, reason: 'Test print gagal dijalankan.' }));
        } else {
            handle(result);
        }
    }

    backupData() {
        const data = {
            business: this.state.get('business'),
            settings: this.state.get('settings'),
            products: this.state.get('products'),
            categories: this.state.get('categories'),
            customers: this.state.get('customers'),
            transactions: this.state.get('transactions'),
            users: this.users,
            exportDate: new Date().toISOString()
        };

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `xynra-backup-${new Date().toISOString().split('T')[0]}.json`;
        a.click();
        URL.revokeObjectURL(url);
        
        this.notification.success('Backup data berhasil');
    }

    restoreData() {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json';
        input.onchange = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const data = JSON.parse(event.target.result);
                    this.modal.confirm('Restore Data', 'Ini akan menimpa data saat ini. Lanjutkan?', () => {
                        Object.keys(data).forEach(key => {
                            if (key !== 'exportDate') this.state.set(key, data[key]);
                        });
                        this.notification.success('Data berhasil direstore. Silakan refresh halaman.');
                    });
                } catch (error) {
                    this.notification.error('File backup tidak valid');
                }
            };
            reader.readAsText(file);
        };
        input.click();
    }

    clearCache() {
        // Only clear cached data - never wipe the auth session or local data.
        if (typeof caches !== 'undefined' && 'keys' in caches) {
            caches.keys().then(names => names.forEach(name => caches.delete(name))).catch(() => {});
        }
        this.app?.modules?.api?.clearCache?.();
        this.notification.success('Cache dibersihkan. Muat ulang halaman untuk memuat data terbaru.');
    }

    resetSettings() {
        this.modal.confirm('Reset Pengaturan', 'Ini akan mengembalikan semua pengaturan ke default. Yakin?', () => {
            this.state.clear();
            this.notification.success('Pengaturan direset. Silakan refresh halaman.');
        });
    }

    generateId() {
        return 'USR' + Date.now().toString(36).toUpperCase() + Math.random().toString(36).substr(2, 4).toUpperCase();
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

    // ===== Receipt Settings =====
    getCurrentPosTaxRate(settings = null) {
        const source = settings || this.getSettingsSnapshot();
        if (typeof source.taxRate === 'number' && Number.isFinite(source.taxRate)) return source.taxRate;
        if (this.posTaxRate && Number.isFinite(this.posTaxRate)) return this.posTaxRate;
        const rates = this.state.get('business.taxRates');
        if (Array.isArray(rates) && rates.length) {
            const def = rates.find(r => r.isDefault) || rates[0];
            const rate = Number(def.rate);
            if (Number.isFinite(rate)) return rate;
        }
        return 0;
    }

    getSettingsSnapshot() {
        const current = this.state.get('settings');
        return current && typeof current === 'object' ? { ...current } : {};
    }

    getReceiptConfig() {
        const settings = this.getSettingsSnapshot();
        if (this.receipt?.getConfig) return this.receipt.getConfig();
        return normalizeReceiptConfig(settings.receipt || {});
    }

    async persistSettings(settings) {
        try {
            await this.api.updateSettings(settings);
        } catch (error) {
            // Local state already holds the change; keep the UI usable offline.
            console.warn('Settings API sync failed:', error);
        }
    }

    readReceiptFormConfig() {
        const form = document.getElementById('receipt-form');
        if (!form) return this.getReceiptConfig();
        const getValue = (name) => form.elements.namedItem(name)?.value;
        const fields = {};
        RECEIPT_FIELD_DEFS.forEach(def => {
            const input = form.querySelector(`[data-receipt-field="${def.key}"]`);
            fields[def.key] = !!input?.checked;
        });
        const checkedMode = form.querySelector('input[name="printMode"]:checked')?.value;
        return normalizeReceiptConfig({
            printMode: checkedMode || 'auto',
            paperSize: getValue('paperSize') || '80mm',
            customWidth: Number(getValue('customWidth')) || 80,
            fontSize: Number(getValue('fontSize')) || 12,
            logoSize: Number(getValue('logoSize')),
            margin: Number(getValue('margin')),
            alignment: getValue('alignment') || 'center',
            copies: Number(getValue('copies')) || 1,
            headerText: getValue('headerText') ?? '',
            footerText: getValue('footerText') ?? '',
            printMethod: getValue('printMethod') || 'browser',
            bridgeUrl: getValue('bridgeUrl') ?? '',
            printerName: getValue('printerName') ?? '',
            fields
        });
    }

    syncReceiptForm(config) {
        const form = document.getElementById('receipt-form');
        if (!form) return;
        form.querySelectorAll('input[name="printMode"]').forEach(input => {
            input.checked = input.value === config.printMode;
        });
        const assign = (name, value) => {
            const el = form.elements.namedItem(name);
            if (el && 'value' in el) el.value = value ?? '';
        };
        ['paperSize', 'customWidth', 'fontSize', 'logoSize', 'margin', 'alignment', 'copies', 'printMethod', 'bridgeUrl', 'printerName', 'headerText', 'footerText'].forEach(name => {
            assign(name, config[name]);
        });
        RECEIPT_FIELD_DEFS.forEach(def => {
            const input = form.querySelector(`[data-receipt-field="${def.key}"]`);
            if (input) input.checked = !!config.fields[def.key];
        });
    }

    updateReceiptPreview() {
        const form = document.getElementById('receipt-form');
        if (!form) return;
        const config = this.readReceiptFormConfig();

        form.querySelectorAll('.receipt-mode-option').forEach(option => {
            const input = option.querySelector('input[name="printMode"]');
            option.classList.toggle('active', !!input?.checked);
        });
        form.querySelectorAll('.receipt-field-toggle').forEach(label => {
            label.classList.toggle('checked', !!label.querySelector('input')?.checked);
        });

        const customGroup = document.getElementById('receipt-custom-width-group');
        if (customGroup) customGroup.style.display = config.paperSize === 'custom' ? '' : 'none';
        const bridgeFields = document.getElementById('receipt-bridge-fields');
        if (bridgeFields) bridgeFields.style.display = config.printMethod === 'bridge' ? '' : 'none';

        const preview = document.getElementById('receipt-preview');
        if (preview) {
            try {
                preview.innerHTML = this.receipt?.renderPreview
                    ? this.receipt.renderPreview(null, { config })
                    : '<div class="receipt-preview-fallback">Pratinjau struk tidak tersedia.</div>';
            } catch (error) {
                console.warn('Receipt preview failed:', error);
                preview.innerHTML = '<div class="receipt-preview-fallback">Pratinjau struk gagal dimuat.</div>';
            }
            preview.classList.toggle('is-disabled', config.printMode === 'disabled');
        }

        const meta = document.getElementById('receipt-preview-meta');
        if (meta) {
            meta.textContent = `${RECEIPT_PAPER_LABELS[config.paperSize] || config.paperSize} · ${config.copies} salinan · ${config.fontSize}px`;
        }
        const modeNote = document.getElementById('receipt-mode-note');
        if (modeNote) {
            modeNote.textContent = config.printMode === 'disabled'
                ? 'Pencetakan dinonaktifkan: tombol cetak di POS dan riwayat transaksi akan dinonaktifkan.'
                : config.printMode === 'auto'
                    ? 'Auto Print: transaksi disimpan lebih dulu, lalu struk langsung dicetak tanpa modal.'
                    : config.printMode === 'ask'
                        ? 'Ask Before Print: transaksi disimpan, lalu muncul notifikasi dengan tombol Cetak Struk.'
                        : 'Manual Print Only: struk hanya dicetak saat kasir menekan tombol Cetak atau F7.';
        }
    }

    async saveReceiptSettings(e) {
        e.preventDefault();
        const config = this.readReceiptFormConfig();
        const settings = this.getSettingsSnapshot();
        settings.receipt = config;
        settings.autoPrint = config.printMode === 'auto';
        this.state.set('settings', settings);
        this.syncReceiptForm(config);
        this.updateReceiptPreview();

        await this.persistSettings(settings);
        this.notification.success('Pengaturan struk disimpan');

        // Keep receipt-dependent UI in sync immediately.
        this.app?.modules?.pos?.updatePrintButtonState?.();
        this.app?.modules?.transactions?.syncPrintState?.();
    }

    resetReceiptSettings() {
        const defaults = normalizeReceiptConfig({ ...DEFAULT_RECEIPT_CONFIG, fields: { ...DEFAULT_RECEIPT_CONFIG.fields } });
        this.syncReceiptForm(defaults);
        this.updateReceiptPreview();
        this.notification.info('Pengaturan struk dikembalikan ke default', 'Klik Simpan Pengaturan Struk untuk menerapkan.');
    }

    testPrintReceipt() {
        const receipt = this.receipt;
        if (!receipt) {
            this.notification.error('Layanan struk tidak tersedia');
            return;
        }
        const config = this.readReceiptFormConfig();
        if (config.printMode === 'disabled') {
            this.notification.info('Pencetakan struk dinonaktifkan', 'Pilih mode cetak lain untuk mencoba printer.');
            return;
        }
        const sample = receipt.createSampleTransaction();
        const result = receipt.printNow(sample, { config });
        const handle = (res) => {
            if (!res) return;
            if (res.ok) this.notification.success('Test print dikirim ke printer');
            else this.notification.warning('Test print gagal', res.reason || 'Periksa printer atau izin popup browser.');
        };
        if (result && typeof result.then === 'function') result.then(handle).catch(() => handle({ ok: false }));
        else handle(result);
    }

    // ===== POS / Inventory / Appearance Settings =====
    async savePosSettings(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const rawRate = parseFloat(formData.get('taxRate'));
        const taxRate = Number.isFinite(rawRate) ? Math.min(100, Math.max(0, rawRate)) : 0;
        const settings = this.getSettingsSnapshot();
        settings.soundEnabled = formData.get('soundEnabled') === 'on';
        settings.taxRate = taxRate;
        this.posTaxRate = taxRate;
        this.state.set('settings', settings);
        await this.persistSettings(settings);
        this.notification.success('Pengaturan POS disimpan');
        this.app?.modules?.pos?.updateTotals?.();
    }

    async saveInventorySettings(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const rawThreshold = parseInt(formData.get('lowStockThreshold'), 10);
        const threshold = Number.isFinite(rawThreshold) ? Math.min(9999, Math.max(0, rawThreshold)) : 10;
        const settings = this.getSettingsSnapshot();
        settings.lowStockThreshold = threshold;
        this.state.set('settings', settings);
        await this.persistSettings(settings);
        this.notification.success('Pengaturan inventaris disimpan');
    }

    getCurrentTheme() {
        try {
            return this.app?.modules?.theme?.getTheme?.()
                || localStorage.getItem('xynra_theme')
                || this.getSettingsSnapshot().theme
                || 'system';
        } catch (_) {
            return this.getSettingsSnapshot().theme || 'system';
        }
    }

    async saveAppearanceSettings(e) {
        e.preventDefault();
        const formData = new FormData(e.target);
        const requested = String(formData.get('theme') || 'system');
        const theme = ['light', 'dark', 'system'].includes(requested) ? requested : 'system';
        const settings = this.getSettingsSnapshot();
        settings.theme = theme;
        this.state.set('settings', settings);
        if (this.app?.modules?.theme?.setTheme) {
            this.app.modules.theme.setTheme(theme, true);
        } else {
            try { localStorage.setItem('xynra_theme', theme); } catch (_) { /* ignore */ }
        }
        await this.persistSettings(settings);
        this.notification.success('Pengaturan tampilan disimpan');
    }

    renderReceiptPanel(tab, current) {
        const modeDescriptions = {
            auto: 'Cetak langsung setelah transaksi tersimpan, tanpa modal.',
            ask: 'Simpan transaksi lalu tampilkan notifikasi dengan tombol cetak.',
            manual: 'Cetak hanya saat tombol Cetak / F7 ditekan.',
            disabled: 'Nonaktifkan semua aksi cetak struk.'
        };
        const previewHtml = this.receipt?.renderPreview
            ? this.receipt.renderPreview(null, { config: current })
            : '<div class="receipt-preview-fallback">Pratinjau struk tidak tersedia.</div>';
        const metaText = `${RECEIPT_PAPER_LABELS[current.paperSize] || current.paperSize} · ${current.copies} salinan · ${current.fontSize}px`;

        return `
            <div class="settings-panel ${tab === 'receipt' ? 'active' : ''}" id="panel-receipt">
                <div class="settings-panel-header">
                    <h2 class="settings-panel-title">Pengaturan Struk</h2>
                    <p class="settings-panel-description">Atur perilaku cetak, ukuran kertas, konten, dan tata letak struk dengan pratinjau langsung.</p>
                </div>
                <form id="receipt-form" class="receipt-form">
                    <div class="receipt-layout">
                        <div class="receipt-controls">
                            <section class="settings-card">
                                <div class="settings-card-header">
                                    <h3 class="settings-card-title">Perilaku Cetak</h3>
                                </div>
                                <div class="settings-card-body">
                                    <div class="receipt-mode-grid" role="radiogroup" aria-label="Mode cetak struk">
                                        ${Object.entries(RECEIPT_PRINT_MODE_LABELS).map(([mode, label]) => `
                                            <label class="receipt-mode-option ${current.printMode === mode ? 'active' : ''}">
                                                <input type="radio" name="printMode" value="${mode}" ${current.printMode === mode ? 'checked' : ''}>
                                                <span class="receipt-mode-copy">
                                                    <strong>${this.escapeHtml(label)}</strong>
                                                    <small>${this.escapeHtml(modeDescriptions[mode] || '')}</small>
                                                </span>
                                            </label>
                                        `).join('')}
                                    </div>
                                    <p class="receipt-mode-note" id="receipt-mode-note" aria-live="polite"></p>
                                    <div class="receipt-honesty-note">
                                        Browser tidak dapat mencetak senyap tanpa dialog sistem. Untuk cetak langsung tanpa dialog, gunakan jembatan printer lokal (ESC/POS / RawBT / QZ Tray) di bawah.
                                    </div>
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label for="receipt-print-method">Metode Cetak</label>
                                            <select id="receipt-print-method" name="printMethod" class="form-select">
                                                <option value="browser" ${current.printMethod === 'browser' ? 'selected' : ''}>Dialog cetak browser (default)</option>
                                                <option value="bridge" ${current.printMethod === 'bridge' ? 'selected' : ''}>Jembatan printer lokal (HTTP)</option>
                                            </select>
                                        </div>
                                    </div>
                                    <div id="receipt-bridge-fields" class="form-row" style="display: ${current.printMethod === 'bridge' ? '' : 'none'};">
                                        <div class="form-group">
                                            <label for="receipt-bridge-url">URL Jembatan Printer</label>
                                            <input type="url" id="receipt-bridge-url" name="bridgeUrl" class="form-input" placeholder="http://localhost:9100/print" value="${this.escapeAttr(current.bridgeUrl)}">
                                        </div>
                                        <div class="form-group">
                                            <label for="receipt-printer-name">Nama Printer (opsional)</label>
                                            <input type="text" id="receipt-printer-name" name="printerName" class="form-input" placeholder="Thermal 80mm" value="${this.escapeAttr(current.printerName)}">
                                        </div>
                                    </div>
                                </div>
                            </section>

                            <section class="settings-card">
                                <div class="settings-card-header">
                                    <h3 class="settings-card-title">Kertas &amp; Tata Letak</h3>
                                </div>
                                <div class="settings-card-body">
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label for="receipt-paper-size">Ukuran Kertas</label>
                                            <select id="receipt-paper-size" name="paperSize" class="form-select">
                                                ${Object.entries(RECEIPT_PAPER_LABELS).map(([size, label]) => `
                                                    <option value="${size}" ${current.paperSize === size ? 'selected' : ''}>${this.escapeHtml(label)}</option>
                                                `).join('')}
                                            </select>
                                        </div>
                                        <div class="form-group" id="receipt-custom-width-group" style="display: ${current.paperSize === 'custom' ? '' : 'none'};">
                                            <label for="receipt-custom-width">Lebar Kustom (mm)</label>
                                            <input type="number" id="receipt-custom-width" name="customWidth" class="form-input" min="30" max="210" step="1" value="${current.customWidth}">
                                        </div>
                                        <div class="form-group">
                                            <label for="receipt-copies">Jumlah Salinan</label>
                                            <input type="number" id="receipt-copies" name="copies" class="form-input" min="1" max="5" step="1" value="${current.copies}">
                                        </div>
                                    </div>
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label for="receipt-font-size">Ukuran Font (px)</label>
                                            <input type="number" id="receipt-font-size" name="fontSize" class="form-input" min="8" max="20" step="1" value="${current.fontSize}">
                                        </div>
                                        <div class="form-group">
                                            <label for="receipt-logo-size">Ukuran Logo (px)</label>
                                            <input type="number" id="receipt-logo-size" name="logoSize" class="form-input" min="0" max="160" step="1" value="${current.logoSize}">
                                        </div>
                                        <div class="form-group">
                                            <label for="receipt-margin">Margin (mm)</label>
                                            <input type="number" id="receipt-margin" name="margin" class="form-input" min="0" max="20" step="1" value="${current.margin}">
                                        </div>
                                    </div>
                                    <div class="form-row">
                                        <div class="form-group">
                                            <label for="receipt-alignment">Perataan Teks</label>
                                            <select id="receipt-alignment" name="alignment" class="form-select">
                                                <option value="left" ${current.alignment === 'left' ? 'selected' : ''}>Kiri</option>
                                                <option value="center" ${current.alignment === 'center' ? 'selected' : ''}>Tengah</option>
                                                <option value="right" ${current.alignment === 'right' ? 'selected' : ''}>Kanan</option>
                                            </select>
                                        </div>
                                    </div>
                                </div>
                            </section>

                            <section class="settings-card">
                                <div class="settings-card-header">
                                    <h3 class="settings-card-title">Konten Struk</h3>
                                </div>
                                <div class="settings-card-body">
                                    <div class="form-group">
                                        <label for="receipt-header-text">Catatan Header (opsional)</label>
                                        <textarea id="receipt-header-text" name="headerText" class="form-input" rows="2" placeholder="${this.escapeAttr(this.business?.receiptHeader || '')}">${this.escapeHtml(current.headerText)}</textarea>
                                    </div>
                                    <div class="form-group">
                                        <label for="receipt-footer-text">Catatan Footer (opsional)</label>
                                        <textarea id="receipt-footer-text" name="footerText" class="form-input" rows="2" placeholder="${this.escapeAttr(this.business?.receiptFooter || '')}">${this.escapeHtml(current.footerText)}</textarea>
                                    </div>
                                    <div class="receipt-field-grid" role="group" aria-label="Field struk">
                                        ${RECEIPT_FIELD_DEFS.map(def => `
                                            <label class="receipt-field-toggle ${current.fields[def.key] ? 'checked' : ''}">
                                                <input type="checkbox" data-receipt-field="${def.key}" ${current.fields[def.key] ? 'checked' : ''}>
                                                <span>${this.escapeHtml(def.label)}</span>
                                            </label>
                                        `).join('')}
                                    </div>
                                </div>
                            </section>

                            <div class="form-actions receipt-actions">
                                <button type="button" class="btn btn-secondary" id="receipt-reset-btn"><i class="icon-refresh"></i> Reset Default</button>
                                <button type="button" class="btn btn-secondary" id="receipt-test-print-btn"><i class="icon-printer"></i> Test Print</button>
                                <button type="submit" class="btn btn-primary" id="save-receipt-btn"><i class="icon-save"></i> Simpan Pengaturan Struk</button>
                            </div>
                        </div>

                        <aside class="receipt-preview-panel" aria-label="Pratinjau struk">
                            <div class="receipt-preview-head">
                                <span class="receipt-preview-title">Pratinjau Langsung</span>
                                <span class="badge bg-info" id="receipt-preview-meta">${this.escapeHtml(metaText)}</span>
                            </div>
                            <div class="receipt-preview-stage ${current.printMode === 'disabled' ? 'is-disabled' : ''}" id="receipt-preview">
                                ${previewHtml}
                            </div>
                            <p class="receipt-preview-note">Pratinjau mengikuti ukuran kertas, margin, font, logo, dan field yang dipilih.</p>
                        </aside>
                    </div>
                </form>
            </div>
        `;
    }

    renderPosPanel(tab, settings) {
        const taxRate = this.getCurrentPosTaxRate(settings);
        return `
            <div class="settings-panel ${tab === 'pos' ? 'active' : ''}" id="panel-pos">
                <div class="settings-panel-header">
                    <h2 class="settings-panel-title">POS</h2>
                    <p class="settings-panel-description">Preferensi layar kasir dan perhitungan transaksi.</p>
                </div>
                <form id="pos-settings-form" class="settings-form">
                    <section class="settings-card">
                        <div class="settings-card-header">
                            <h3 class="settings-card-title">Preferensi Kasir</h3>
                        </div>
                        <div class="settings-card-body">
                            <div class="form-group">
                                <label class="checkbox-inline" for="pos-sound-enabled">
                                    <input type="checkbox" id="pos-sound-enabled" name="soundEnabled" ${settings.soundEnabled !== false ? 'checked' : ''}>
                                    Suara notifikasi
                                </label>
                                <p class="form-hint">Memutar bunyi singkat saat notifikasi berhasil atau gagal muncul.</p>
                            </div>
                            <div class="form-group">
                                <label for="pos-tax-rate">Tarif Pajak Bawaan POS (%)</label>
                                <input type="number" id="pos-tax-rate" name="taxRate" class="form-input" min="0" max="100" step="0.1" value="${taxRate}" style="max-width: 180px;">
                                <p class="form-hint">Langsung dipakai saat menghitung pajak transaksi POS. Isi 0 bila harga sudah termasuk pajak.</p>
                            </div>
                        </div>
                    </section>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="save-pos-settings-btn"><i class="icon-save"></i> Simpan Pengaturan POS</button>
                    </div>
                </form>
            </div>
        `;
    }

    renderInventoryPanel(tab, settings) {
        const threshold = Number.isFinite(Number(settings.lowStockThreshold)) ? Number(settings.lowStockThreshold) : 10;
        return `
            <div class="settings-panel ${tab === 'inventory' ? 'active' : ''}" id="panel-inventory">
                <div class="settings-panel-header">
                    <h2 class="settings-panel-title">Inventaris</h2>
                    <p class="settings-panel-description">Default stok minimum dan akses cepat ke pemeriksaan stok fisik.</p>
                </div>
                <form id="inventory-settings-form" class="settings-form">
                    <section class="settings-card">
                        <div class="settings-card-header">
                            <h3 class="settings-card-title">Ambang Stok</h3>
                        </div>
                        <div class="settings-card-body">
                            <div class="form-group">
                                <label for="inventory-low-stock-threshold">Ambang Stok Menipis Default</label>
                                <input type="number" id="inventory-low-stock-threshold" name="lowStockThreshold" class="form-input" min="0" max="9999" step="1" value="${threshold}" style="max-width: 180px;">
                                <p class="form-hint">Dipakai sebagai nilai Min Stok awal saat menambah produk baru. Produk lama tetap memakai Min Stok masing-masing.</p>
                            </div>
                        </div>
                    </section>
                    <div class="form-actions">
                        <a href="#/stock-opname" class="btn btn-secondary"><i class="icon-check"></i> Buka Stock Opname</a>
                        <button type="submit" class="btn btn-primary" id="save-inventory-settings-btn"><i class="icon-save"></i> Simpan Pengaturan Inventaris</button>
                    </div>
                </form>
            </div>
        `;
    }

    renderAppearancePanel(tab) {
        const currentTheme = this.getCurrentTheme();
        return `
            <div class="settings-panel ${tab === 'appearance' ? 'active' : ''}" id="panel-appearance">
                <div class="settings-panel-header">
                    <h2 class="settings-panel-title">Tampilan</h2>
                    <p class="settings-panel-description">Sesuaikan tema antarmuka untuk kenyamanan kerja kasir dan admin.</p>
                </div>
                <form id="appearance-settings-form" class="settings-form">
                    <section class="settings-card">
                        <div class="settings-card-header">
                            <h3 class="settings-card-title">Tema Antarmuka</h3>
                        </div>
                        <div class="settings-card-body">
                            <div class="form-group">
                                <label for="appearance-theme">Pilih Tema</label>
                                <select id="appearance-theme" name="theme" class="form-select" style="max-width: 260px;">
                                    <option value="system" ${currentTheme === 'system' ? 'selected' : ''}>Ikuti Sistem</option>
                                    <option value="light" ${currentTheme === 'light' ? 'selected' : ''}>Terang</option>
                                    <option value="dark" ${currentTheme === 'dark' ? 'selected' : ''}>Gelap</option>
                                </select>
                                <p class="form-hint">Tema diterapkan langsung setelah disimpan dan diingat di perangkat ini.</p>
                            </div>
                        </div>
                    </section>
                    <div class="form-actions">
                        <button type="submit" class="btn btn-primary" id="save-appearance-settings-btn"><i class="icon-save"></i> Simpan Pengaturan Tampilan</button>
                    </div>
                </form>
            </div>
        `;
    }

    async render(params, state) {
        const allowedTabs = ['business', 'tax', 'payments', 'users', 'printers', 'backup', 'system', 'profile', 'pos', 'receipt', 'inventory', 'appearance'];
        let tab = params.tab || 'business';
        if (!allowedTabs.includes(tab)) tab = 'business';
        this.activeTab = tab;

        if (!this._loaded) await this.loadData();
        const settings = this.getSettingsSnapshot();
        const receiptConfig = this.getReceiptConfig();
        const currentUser = this.state.getUser?.() || {};
        const profileName = currentUser.name || currentUser.username || 'Pengguna';
        const navItems = [
            { title: 'Umum', items: [{ tab: 'business', icon: 'icon-building', label: 'Bisnis' }] },
            { title: 'POS', items: [
                { tab: 'pos', icon: 'icon-shopping-cart', label: 'Perilaku POS' },
                { tab: 'printers', icon: 'icon-printer', label: 'Printer' }
            ] },
            { title: 'Struk', items: [{ tab: 'receipt', icon: 'icon-file-text', label: 'Pengaturan Struk' }] },
            { title: 'Inventaris', items: [{ tab: 'inventory', icon: 'icon-package', label: 'Stok & Opname' }] },
            { title: 'Pembayaran', items: [
                { tab: 'payments', icon: 'icon-credit-card', label: 'Metode Pembayaran' },
                { tab: 'tax', icon: 'icon-percent', label: 'Pajak' }
            ] },
            { title: 'Pengguna & Keamanan', items: [
                { tab: 'users', icon: 'icon-users', label: 'Pengguna' },
                { tab: 'profile', icon: 'icon-user', label: 'Profil Saya' }
            ] },
            { title: 'Tampilan', items: [{ tab: 'appearance', icon: 'icon-eye', label: 'Tema Antarmuka' }] },
            { title: 'Data & Sistem', items: [
                { tab: 'backup', icon: 'icon-database', label: 'Backup & Restore' },
                { tab: 'system', icon: 'icon-cog', label: 'Sistem' }
            ] }
        ];

        return `
            <div class="settings-page">
                <div class="page-header">
                    <h1>Pengaturan</h1>
                </div>

                <div class="settings-layout">
                    <nav class="settings-sidebar" aria-label="Kategori pengaturan">
                        <div class="settings-nav">
                            ${navItems.map(group => `
                                <div class="settings-nav-section">
                                    <div class="settings-nav-section-title">${group.title}</div>
                                    ${group.items.map(item => `
                                        <button type="button" class="settings-tab ${tab === item.tab ? 'active' : ''}" data-tab="${item.tab}" aria-current="${tab === item.tab ? 'page' : 'false'}">
                                            <i class="${item.icon}"></i>
                                            <span>${item.label}</span>
                                        </button>
                                    `).join('')}
                                </div>
                            `).join('')}
                        </div>
                    </nav>

                    <div class="settings-content">
                        ${this.renderPosPanel(tab, settings)}
                        ${this.renderReceiptPanel(tab, receiptConfig)}
                        ${this.renderInventoryPanel(tab, settings)}
                        ${this.renderAppearancePanel(tab)}

                        <!-- Business Panel -->
                        <div class="settings-panel ${tab === 'business' ? 'active' : ''}" id="panel-business">
                            <form id="business-form" class="settings-form">
                                <h3>Profil Bisnis</h3>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Nama Bisnis *</label>
                                        <input type="text" name="name" class="form-input" value="${this.escapeAttr(this.business.name)}" required>
                                    </div>
                                    <div class="form-group">
                                        <label>Tipe Bisnis *</label>
                                        <select name="type" class="form-select" required>
                                            <option value="general" ${this.business.type === 'general' ? 'selected' : ''}>Umum</option>
                                            <option value="restaurant" ${this.business.type === 'restaurant' ? 'selected' : ''}>Restoran</option>
                                            <option value="cafe" ${this.business.type === 'cafe' ? 'selected' : ''}>Kafe</option>
                                            <option value="bakery" ${this.business.type === 'bakery' ? 'selected' : ''}>Bakery</option>
                                            <option value="pharmacy" ${this.business.type === 'pharmacy' ? 'selected' : ''}>Apotek</option>
                                            <option value="retail" ${this.business.type === 'retail' ? 'selected' : ''}>Toko Retail</option>
                                            <option value="minimart" ${this.business.type === 'minimart' ? 'selected' : ''}>Minimart</option>
                                        </select>
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Alamat</label>
                                        <textarea name="address" class="form-input" rows="2">${this.escapeHtml(this.business.address)}</textarea>
                                    </div>
                                    <div class="form-group">
                                        <label>Telepon</label>
                                        <input type="text" name="phone" class="form-input" value="${this.escapeAttr(this.business.phone)}">
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Email</label>
                                        <input type="email" name="email" class="form-input" value="${this.escapeAttr(this.business.email)}">
                                    </div>
                                    <div class="form-group">
                                        <label>Website</label>
                                        <input type="url" name="website" class="form-input" value="${this.escapeAttr(this.business.website)}">
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>NPWP</label>
                                        <input type="text" name="npwp" class="form-input" value="${this.escapeAttr(this.business.npwp)}">
                                    </div>
                                    <div class="form-group">
                                        <label>Logo</label>
                                        <input type="file" id="logo-upload" name="logo" class="form-input" accept="image/*">
                                        <img id="logo-preview" src="${this.escapeAttr(this.business.logo || '')}" alt="Logo" style="max-height: 80px; display: ${this.business.logo ? 'block' : 'none'};">
                                    </div>
                                </div>
                                
                                <h3 class="mt-4">Struk</h3>
                                <div class="form-group">
                                    <label>Header Struk</label>
                                    <textarea name="receiptHeader" class="form-input" rows="2">${this.escapeHtml(this.business.receiptHeader)}</textarea>
                                </div>
                                <div class="form-group">
                                    <label>Footer Struk</label>
                                    <textarea name="receiptFooter" class="form-input" rows="2">${this.escapeHtml(this.business.receiptFooter)}</textarea>
                                </div>
                                
                                <div class="form-actions">
                                    <button type="submit" class="btn btn-primary">Simpan Perubahan</button>
                                </div>
                            </form>
                        </div>

                        <!-- Tax Panel -->
                        <div class="settings-panel ${tab === 'tax' ? 'active' : ''}" id="panel-tax">
                            <form id="tax-form" class="settings-form">
                                <div class="form-header">
                                    <h3>Tarif Pajak</h3>
                                    <button type="button" class="btn btn-secondary btn-sm" id="add-tax-btn"><i class="icon-plus"></i> Tambah</button>
                                </div>
                                <div id="tax-rates-list">
                                    ${this.taxRates.map((t, i) => `
                                        <div class="tax-rate-row">
                                            <input type="text" name="taxName[]" class="form-input" placeholder="Nama Pajak" value="${this.escapeAttr(t.name)}" required>
                                            <input type="number" name="taxRate[]" class="form-input" placeholder="Persen (%)" step="0.1" min="0" max="100" value="${this.escapeAttr(t.rate)}" required style="width: 100px;">
                                            <label class="checkbox-inline"><input type="checkbox" name="taxActive[]" ${t.active ? 'checked' : ''}> Aktif</label>
                                            <button type="button" class="btn-icon btn-danger" onclick="this.closest('.tax-rate-row').remove()"><i class="icon-trash"></i></button>
                                        </div>
                                    `).join('')}
                                </div>
                                <div class="form-actions">
                                    <button type="submit" class="btn btn-primary">Simpan Tarif Pajak</button>
                                </div>
                            </form>
                        </div>

                        <!-- Payments Panel -->
                        <div class="settings-panel ${tab === 'payments' ? 'active' : ''}" id="panel-payments">
                            <div class="settings-form">
                                <h3>Metode Pembayaran</h3>
                                ${this.paymentMethods.map(m => `
                                    <div class="payment-method-card">
                                        <div class="payment-method-header">
                                            <label class="switch">
                                                <input type="checkbox" class="payment-method-toggle" data-id="${this.escapeAttr(m.id)}" ${m.active ? 'checked' : ''}>
                                                <span class="slider"></span>
                                            </label>
                                            <span class="payment-method-name">${this.escapeHtml(m.name)}</span>
                                            <button class="btn btn-sm btn-secondary payment-config-btn" data-id="${this.escapeAttr(m.id)}">Konfigurasi</button>
                                        </div>
                                    </div>
                                `).join('')}
                            </div>
                        </div>

                        <!-- Users Panel -->
                        <div class="settings-panel ${tab === 'users' ? 'active' : ''}" id="panel-users">
                            <div class="settings-form">
                                <div class="form-header">
                                    <h3>Manajemen Pengguna</h3>
                                    <button class="btn btn-primary" id="add-user-btn"><i class="icon-plus"></i> Tambah Pengguna</button>
                                </div>
                                <div class="table-responsive">
                                    <table class="table">
                                        <thead>
                                            <tr>
                                                <th>Username</th>
                                                <th>Nama</th>
                                                <th>Email</th>
                                                <th>Peran</th>
                                                <th>Status</th>
                                                <th>Login Terakhir</th>
                                                <th>Aksi</th>
                                            </tr>
                                        </thead>
                                        <tbody id="users-table-body"></tbody>
                                    </table>
                                </div>
                            </div>
                        </div>

                        <!-- Printers Panel -->
                        <div class="settings-panel ${tab === 'printers' ? 'active' : ''}" id="panel-printers">
                            <div class="settings-form">
                                <div class="form-header">
                                    <h3>Manajemen Printer</h3>
                                    <button class="btn btn-primary" id="add-printer-btn"><i class="icon-plus"></i> Tambah Printer</button>
                                    <button class="btn btn-secondary" id="test-print-btn"><i class="icon-print"></i> Test Print</button>
                                </div>
                                <div class="table-responsive">
                                    <table class="table">
                                        <thead>
                                            <tr>
                                                <th>Nama</th>
                                                <th>Tipe</th>
                                                <th>Koneksi</th>
                                                <th>Status</th>
                                                <th>Aksi</th>
                                            </tr>
                                        </thead>
                                        <tbody id="printers-table-body">
                                            <tr><td colspan="5" class="text-center">Belum ada printer terkonfigurasi</td></tr>
                                        </tbody>
                                    </table>
                                </div>
                            </div>
                        </div>

                        <!-- Backup Panel -->
                        <div class="settings-panel ${tab === 'backup' ? 'active' : ''}" id="panel-backup">
                            <div class="settings-form">
                                <h3>Backup & Restore Data</h3>
                                <div class="backup-actions">
                                    <div class="backup-card">
                                        <h4>Backup Data</h4>
                                        <p>Unduh salinan lengkap data bisnis termasuk produk, transaksi, pelanggan, dan pengaturan.</p>
                                        <button class="btn btn-primary" id="backup-btn"><i class="icon-download"></i> Backup Sekarang</button>
                                    </div>
                                    <div class="backup-card">
                                        <h4>Restore Data</h4>
                                        <p>Pulihkan data dari file backup sebelumnya. <strong class="text-danger">Perhatian: Ini akan menimpa data saat ini.</strong></p>
                                        <button class="btn btn-warning" id="restore-btn"><i class="icon-upload"></i> Restore Data</button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- System Panel -->
                        <div class="settings-panel ${tab === 'system' ? 'active' : ''}" id="panel-system">
                            <div class="settings-form">
                                <h3>Sistem</h3>
                                <div class="system-actions">
                                    <div class="system-card">
                                        <h4>Bersihkan Cache</h4>
                                        <p>Hapus cache browser dan data lokal untuk memperbaiki masalah tampilan.</p>
                                        <button class="btn btn-secondary" id="clear-cache-btn"><i class="icon-trash"></i> Bersihkan Cache</button>
                                    </div>
                                    <div class="system-card">
                                        <h4>Reset Pengaturan</h4>
                                        <p>Kembalikan semua pengaturan ke nilai default pabrik. <strong class="text-danger">Tindakan ini tidak dapat dibatalkan.</strong></p>
                                        <button class="btn btn-danger" id="reset-settings-btn"><i class="icon-refresh"></i> Reset Semua</button>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- Profile Panel -->
                        <div class="settings-panel ${tab === 'profile' ? 'active' : ''}" id="panel-profile">
                            <div class="settings-form">
                                <h3>Profil Pengguna</h3>
                                <div class="profile-summary" style="display:flex;align-items:center;gap:var(--space-4);margin-bottom:var(--space-4);">
                                    <div style="width:64px;height:64px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:var(--color-primary-100);color:var(--color-primary-600);font-size:24px;font-weight:700;">${this.escapeHtml((profileName || 'U').charAt(0).toUpperCase())}</div>
                                    <div>
                                        <div style="font-size:var(--font-size-lg);font-weight:var(--font-weight-semibold);">${this.escapeHtml(profileName)}</div>
                                        <div class="text-muted small">@${this.escapeHtml(currentUser.username || '-')}</div>
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Nama</label>
                                        <input type="text" class="form-input" value="${this.escapeAttr(currentUser.name || '')}" readonly>
                                    </div>
                                    <div class="form-group">
                                        <label>Peran</label>
                                        <input type="text" class="form-input" value="${this.escapeAttr(this.getRoleLabel(currentUser.role) || '-')}" readonly>
                                    </div>
                                </div>
                                <div class="form-group">
                                    <label>Email</label>
                                    <input type="email" class="form-input" value="${this.escapeAttr(currentUser.email || '')}" readonly>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- User Modal -->
                <div class="modal" id="user-modal">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h3 id="user-modal-title">Tambah Pengguna</h3>
                            <button class="modal-close" data-modal="user-modal">&times;</button>
                        </div>
                        <form id="user-form" class="modal-body">
                            <input type="hidden" id="user-id" name="id">
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Username *</label>
                                    <input type="text" id="user-username" name="username" class="form-input" required>
                                </div>
                                <div class="form-group">
                                    <label>Nama Lengkap *</label>
                                    <input type="text" id="settings-user-name" name="name" class="form-input" required>
                                </div>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Email</label>
                                    <input type="email" id="settings-user-email" name="email" class="form-input">
                                </div>
                                <div class="form-group">
                                    <label>Peran *</label>
                                    <select id="settings-user-role" name="role" class="form-select" required>
                                        <option value="admin">Administrator</option>
                                        <option value="manager">Manager</option>
                                        <option value="cashier">Kasir</option>
                                        <option value="staff">Staff</option>
                                    </select>
                                </div>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Password ${'required'}</label>
                                    <input type="password" id="user-password" name="password" class="form-input" minlength="6">
                                </div>
                                <div class="form-group">
                                    <label>Konfirmasi Password</label>
                                    <input type="password" id="user-password-confirm" name="confirmPassword" class="form-input" minlength="6">
                                </div>
                            </div>
                            <div class="form-group checkbox-inline">
                                <input type="checkbox" id="user-active" name="active" checked>
                                <label for="user-active">Aktif</label>
                            </div>
                            <div class="modal-footer">
                                <button type="button" class="btn btn-secondary" data-modal-close="user-modal">Batal</button>
                                <button type="submit" class="btn btn-primary">Simpan</button>
                            </div>
                        </form>
                    </div>
                </div>
            </div>
        `;
    }
}