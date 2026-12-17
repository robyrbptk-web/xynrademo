// XYNRA SYSTEM - Settings Module
export class Settings {
    constructor(state, api, ui, notification, modal) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
        this.modal = modal;
        this.activeTab = 'business';
        this.users = [];
    }

    async init(app) {
        this.app = app;
        await this.loadData();
        this.bindEvents();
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
            this.users = users || this.getMockUsers();
            this.taxRates = taxRates || [{ name: 'PPN', rate: 11, active: true }];
            this.paymentMethods = paymentMethods || this.getMockPaymentMethods();
            this.printers = printers || [];
        } catch (error) {
            console.error('Error loading settings:', error);
            this.business = this.getMockBusiness();
            this.users = this.getMockUsers();
            this.taxRates = [{ name: 'PPN', rate: 11, active: true }];
            this.paymentMethods = this.getMockPaymentMethods();
            this.printers = [];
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
    }

    switchTab(tab) {
        this.activeTab = tab;
        document.querySelectorAll('.settings-tab').forEach(t => {
            t.classList.toggle('active', t.dataset.tab === tab);
        });
        document.querySelectorAll('.settings-panel').forEach(p => {
            p.classList.toggle('active', p.id === `panel-${tab}`);
        });
        
        // Re-render tab content if needed
        if (tab === 'users') this.renderUsersTable();
        if (tab === 'printers') this.renderPrintersTable();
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
        const formData = new FormData(e.target);
        const names = formData.getAll('taxName[]');
        const rates = formData.getAll('taxRate[]');
        const actives = formData.getAll('taxActive[]');

        this.taxRates = names.map((name, i) => ({
            name,
            rate: parseFloat(rates[i]),
            active: actives.includes(name) // simplified
        })).filter(t => t.name);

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
            document.getElementById('user-name').value = user.name;
            document.getElementById('user-email').value = user.email;
            document.getElementById('user-role').value = user.role;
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
                this.notification.success('Pengguna diperbarui');
            } else {
                await this.api.createUser(user);
                this.users.push(user);
                this.notification.success('Pengguna ditambahkan');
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
                this.notification.success('Pengguna dihapus');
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
        // Similar to user modal
        this.notification.info('Manajemen printer akan segera hadir');
    }

    async savePrinter(e) {
        e.preventDefault();
        this.notification.info('Fitur printer akan segera hadir');
    }

    testPrint() {
        const printWindow = window.open('', '_blank');
        printWindow.document.write(`
            <html>
            <head><title>Test Print</title></head>
            <body onload="window.print(); window.close();" style="font-family: monospace; padding: 20px; text-align: center;">
                <h2>XYNRA SYSTEM</h2>
                <p>Test Print Berhasil</p>
                <p>${new Date().toLocaleString('id-ID')}</p>
            </body>
            </html>
        `);
        printWindow.document.close();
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
        if ('caches' in window) {
            caches.keys().then(names => {
                names.forEach(name => caches.delete(name));
            });
        }
        localStorage.clear();
        sessionStorage.clear();
        this.notification.success('Cache dibersihkan. Silakan refresh halaman.');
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

    formatCurrency(amount) {
        return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 0 }).format(amount);
    }

    async render(params, state) {
        const tab = params.tab || 'business';
        this.activeTab = tab;

        return `
            <div class="settings-page">
                <div class="page-header">
                    <h1>Pengaturan</h1>
                </div>

                <div class="settings-layout">
                    <nav class="settings-sidebar">
                        <ul class="settings-nav">
                            <li><button class="settings-tab ${tab === 'business' ? 'active' : ''}" data-tab="business"><i class="icon-building"></i> Bisnis</button></li>
                            <li><button class="settings-tab ${tab === 'tax' ? 'active' : ''}" data-tab="tax"><i class="icon-percent"></i> Pajak</button></li>
                            <li><button class="settings-tab ${tab === 'payments' ? 'active' : ''}" data-tab="payments"><i class="icon-credit-card"></i> Pembayaran</button></li>
                            <li><button class="settings-tab ${tab === 'users' ? 'active' : ''}" data-tab="users"><i class="icon-users"></i> Pengguna</button></li>
                            <li><button class="settings-tab ${tab === 'printers' ? 'active' : ''}" data-tab="printers"><i class="icon-printer"></i> Printer</button></li>
                            <li><button class="settings-tab ${tab === 'backup' ? 'active' : ''}" data-tab="backup"><i class="icon-database"></i> Backup</button></li>
                            <li><button class="settings-tab ${tab === 'system' ? 'active' : ''}" data-tab="system"><i class="icon-cog"></i> Sistem</button></li>
                        </ul>
                    </nav>

                    <div class="settings-content">
                        <!-- Business Panel -->
                        <div class="settings-panel ${tab === 'business' ? 'active' : ''}" id="panel-business">
                            <form id="business-form" class="settings-form">
                                <h3>Profil Bisnis</h3>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Nama Bisnis *</label>
                                        <input type="text" name="name" class="form-input" value="${this.business.name}" required>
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
                                        <textarea name="address" class="form-input" rows="2">${this.business.address}</textarea>
                                    </div>
                                    <div class="form-group">
                                        <label>Telepon</label>
                                        <input type="text" name="phone" class="form-input" value="${this.business.phone}">
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>Email</label>
                                        <input type="email" name="email" class="form-input" value="${this.business.email}">
                                    </div>
                                    <div class="form-group">
                                        <label>Website</label>
                                        <input type="url" name="website" class="form-input" value="${this.business.website}">
                                    </div>
                                </div>
                                <div class="form-row">
                                    <div class="form-group">
                                        <label>NPWP</label>
                                        <input type="text" name="npwp" class="form-input" value="${this.business.npwp}">
                                    </div>
                                    <div class="form-group">
                                        <label>Logo</label>
                                        <input type="file" id="logo-upload" name="logo" class="form-input" accept="image/*">
                                        <img id="logo-preview" src="${this.business.logo || ''}" alt="Logo" style="max-height: 80px; display: ${this.business.logo ? 'block' : 'none'};">
                                    </div>
                                </div>
                                
                                <h3 class="mt-4">Struk</h3>
                                <div class="form-group">
                                    <label>Header Struk</label>
                                    <textarea name="receiptHeader" class="form-input" rows="2">${this.business.receiptHeader}</textarea>
                                </div>
                                <div class="form-group">
                                    <label>Footer Struk</label>
                                    <textarea name="receiptFooter" class="form-input" rows="2">${this.business.receiptFooter}</textarea>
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
                                            <input type="text" name="taxName[]" class="form-input" placeholder="Nama Pajak" value="${t.name}" required>
                                            <input type="number" name="taxRate[]" class="form-input" placeholder="Persen (%)" step="0.1" min="0" max="100" value="${t.rate}" required style="width: 100px;">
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
                                                <input type="checkbox" class="payment-method-toggle" data-id="${m.id}" ${m.active ? 'checked' : ''}>
                                                <span class="slider"></span>
                                            </label>
                                            <span class="payment-method-name">${m.name}</span>
                                            <button class="btn btn-sm btn-secondary payment-config-btn" data-id="${m.id}">Konfigurasi</button>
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
                                    <input type="text" id="user-name" name="name" class="form-input" required>
                                </div>
                            </div>
                            <div class="form-row">
                                <div class="form-group">
                                    <label>Email</label>
                                    <input type="email" id="user-email" name="email" class="form-input">
                                </div>
                                <div class="form-group">
                                    <label>Peran *</label>
                                    <select id="user-role" name="role" class="form-select" required>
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