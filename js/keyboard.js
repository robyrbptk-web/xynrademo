/**
 * XYNRA SYSTEM - Keyboard Shortcuts Manager
 */

export class KeyboardShortcuts {
    constructor(state, ui, pos, dashboard) {
        this.state = state;
        this.ui = ui;
        this.pos = pos;
        this.dashboard = dashboard;
        this.shortcuts = new Map();
        this.enabled = true;
    }

    async init(app) {
        this.app = app;
        this.registerDefaultShortcuts();
        this._deferPOS();
    }

    _deferPOS() {
        // Ensure POS module is available before registering POS shortcuts
        const check = setInterval(() => {
            if (this.app.modules.pos) {
                clearInterval(check);
                this.registerPOSShortcuts();
            }
        }, 50);
    }

    registerDefaultShortcuts() {
        // Global shortcuts
        this.register('F1', 'Buka Kasir (POS)', () => this.app.navigateTo('pos'));
        this.register('F2', 'Buka Dashboard', () => this.app.navigateTo('dashboard'));
        this.register('F3', 'Buka Inventaris', () => this.app.navigateTo('inventory'));
        this.register('F4', 'Buka Laporan', () => this.app.navigateTo('reports'));
        this.register('F5', 'Refresh Halaman', () => this.app.refreshCurrentPage());
        this.register('F11', 'Toggle Fullscreen', () => this.toggleFullscreen());
        this.register('Escape', 'Tutup Modal/Dropdown', () => this.handleEscape());
        this.register('Control+/', 'Fokus Pencarian Global', () => this.focusGlobalSearch());
        this.register('Control+Shift+S', 'Buka Pengaturan', () => this.app.navigateTo('settings'));
        this.register('Control+Shift+P', 'Command Palette', () => this.showCommandPalette());
        this.register('Control+D', 'Toggle Tema Gelap/Terang', () => this.app.modules.theme.toggle());
        this.register('Control+B', 'Toggle Sidebar', () => this.app.toggleSidebar());
        this.register('Alt+1', 'Tab: Penjualan', () => this.switchTab('pos'));
        this.register('Alt+2', 'Tab: Dashboard', () => this.switchTab('dashboard'));
        this.register('Alt+3', 'Tab: Inventaris', () => this.switchTab('inventory'));
        this.register('Alt+4', 'Tab: Laporan', () => this.switchTab('reports'));

        // POS-specific shortcuts (only active on POS page)
        this.registerPOSShortcuts();

        // Number keys for quick category switching on POS
        for (let i = 1; i <= 9; i++) {
            this.register(`Digit${i}`, `Kategori ${i}`, () => this.pos.selectCategory(i - 1), { posOnly: true });
        }
    }

    registerPOSShortcuts() {
        const posShortcuts = [
            { key: 'Enter', desc: 'Bayar/Checkout', action: () => this.pos.checkout(), posOnly: true },
            { key: 'Control+Enter', desc: 'Bayar Tunai Cepat', action: () => this.pos.quickCashPayment(), posOnly: true },
            { key: 'Delete', desc: 'Hapus Item Terpilih', action: () => this.pos.removeSelectedItem(), posOnly: true },
            { key: 'Backspace', desc: 'Hapus Item Terakhir', action: () => this.pos.removeLastItem(), posOnly: true },
            { key: 'Control+H', desc: 'Simpan Keranjang (Hold)', action: () => this.pos.holdCart(), posOnly: true },
            { key: 'Control+Shift+H', desc: 'Buka Keranjang Disimpan', action: () => this.pos.showHeldCarts(), posOnly: true },
            { key: 'Control+P', desc: 'Cetak Struk Terakhir', action: () => this.pos.printLastReceipt(), posOnly: true },
            { key: 'Control+R', desc: 'Retur/Refund', action: () => this.pos.showRefundModal(), posOnly: true },
            { key: 'Control+S', desc: 'Split Bill', action: () => this.pos.showSplitBill(), posOnly: true },
            { key: 'F7', desc: 'Tambah Pelanggan', action: () => this.pos.showAddCustomer(), posOnly: true },
            { key: 'F8', desc: 'Pilih Pelanggan', action: () => this.pos.showCustomerSelector(), posOnly: true },
            { key: 'F9', desc: 'Diskon', action: () => this.pos.showDiscountModal(), posOnly: true },
            { key: 'F10', desc: 'Catatan Pesanan', action: () => this.pos.showNotesModal(), posOnly: true },
            { key: 'ArrowUp', desc: 'Item Sebelumnya', action: () => this.pos.selectPreviousItem(), posOnly: true },
            { key: 'ArrowDown', desc: 'Item Berikutnya', action: () => this.pos.selectNextItem(), posOnly: true },
            { key: 'ArrowLeft', desc: 'Kurangi Quantity', action: () => this.pos.adjustQuantity(-1), posOnly: true },
            { key: 'ArrowRight', desc: 'Tambah Quantity', action: () => this.pos.adjustQuantity(1), posOnly: true },
            { key: '+', desc: 'Tambah Quantity', action: () => this.pos.adjustQuantity(1), posOnly: true },
            { key: '-', desc: 'Kurangi Quantity', action: () => this.pos.adjustQuantity(-1), posOnly: true },
            { key: '*', desc: 'Quantity Custom', action: () => this.pos.showQuantityInput(), posOnly: true },
            { key: '/', desc: 'Cari Produk', action: () => this.pos.focusProductSearch(), posOnly: true }
        ];

        posShortcuts.forEach(s => this.register(s.key, s.desc, s.action, { posOnly: s.posOnly }));
    }

    register(key, description, action, options = {}) {
        const normalizedKey = this.normalizeKey(key);
        this.shortcuts.set(normalizedKey, {
            key: normalizedKey,
            originalKey: key,
            description,
            action,
            posOnly: options.posOnly || false,
            global: !options.posOnly
        });
    }

    unregister(key) {
        this.shortcuts.delete(this.normalizeKey(key));
    }

    normalizeKey(key) {
        return key
            .toLowerCase()
            .replace(/\s+/g, '')
            .replace('ctrl', 'control')
            .replace('cmd', 'meta')
            .replace('option', 'alt')
            .replace('win', 'meta');
    }

    handleKeydown(event) {
        if (!this.enabled) return;

        // Don't trigger shortcuts when typing in inputs (except specific cases)
        const target = event.target;
        const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

        // Allow certain shortcuts even in inputs
        const allowedInInput = [
            'escape',
            'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12',
            'control+s', 'control+p', 'control+f', 'control+/'
        ];

        const shortcutKey = this.getShortcutKey(event);
        if (isInput && !allowedInInput.includes(shortcutKey)) {
            return;
        }

        const shortcut = this.shortcuts.get(shortcutKey);
        if (!shortcut) return;

        // Check if shortcut is POS-only and we're not on POS page
        if (shortcut.posOnly && this.app.currentPage !== 'pos') {
            return;
        }

        event.preventDefault();
        event.stopPropagation();

        try {
            shortcut.action(event);
        } catch (error) {
            console.error('Shortcut action failed:', error);
        }
    }

    getShortcutKey(event) {
        const parts = [];

        if (event.ctrlKey || event.metaKey) parts.push('control');
        if (event.altKey) parts.push('alt');
        if (event.shiftKey) parts.push('shift');

        let key = event.key.toLowerCase();

        // Normalize special keys
        const keyMap = {
            ' ': 'space',
            'escape': 'escape',
            'enter': 'enter',
            'tab': 'tab',
            'backspace': 'backspace',
            'delete': 'delete',
            'arrowup': 'arrowup',
            'arrowdown': 'arrowdown',
            'arrowleft': 'arrowleft',
            'arrowright': 'arrowright',
            'pageup': 'pageup',
            'pagedown': 'pagedown',
            'home': 'home',
            'end': 'end',
            'insert': 'insert',
            'capslock': 'capslock',
            'numlock': 'numlock',
            'scrolllock': 'scrolllock',
            'printscreen': 'printscreen',
            'pause': 'pause',
            'contextmenu': 'contextmenu'
        };

        // Function keys
        if (key.startsWith('f') && key.length <= 3 && !isNaN(key.slice(1))) {
            // Keep as is (f1, f2, etc.)
        } else if (keyMap[key]) {
            key = keyMap[key];
        } else if (key.length === 1 && key.match(/[a-z0-9]/)) {
            // Regular character
        } else {
            key = key.replace('numpad', 'numpad');
        }

        parts.push(key);
        return parts.join('+');
    }

    // Shortcut actions
    toggleFullscreen() {
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            document.exitFullscreen();
        }
    }

    handleEscape() {
        // Close modals
        this.app.modules.modal.close();

        // Close dropdowns
        document.querySelectorAll('.dropdown-menu.open').forEach(m => m.classList.remove('open'));
        document.getElementById('search-results')?.classList.remove('open');
        document.getElementById('user-dropdown')?.classList.remove('open');
        document.getElementById('user-menu-trigger')?.setAttribute('aria-expanded', 'false');

        // Close sidebar on mobile
        this.app.closeSidebar();

        // Clear POS selection (grid POS does not track a selected line; guard
        // the optional hook so Escape never throws when it is absent)
        if (this.app.currentPage === 'pos' && typeof this.pos?.clearSelection === 'function') {
            this.pos.clearSelection();
        }
    }

    focusGlobalSearch() {
        const search = document.getElementById('global-search');
        if (search) {
            search.focus();
            search.select();
        }
    }

    switchTab(tab) {
        const navLink = document.querySelector(`.nav-link[data-page="${tab}"]`);
        if (navLink) navLink.click();
    }

    showCommandPalette() {
        this.ui.showModal({
            title: 'Command Palette',
            content: this.renderCommandPalette(),
            size: 'lg',
            onClose: () => {}
        });

        // Focus search input
        setTimeout(() => {
            const input = document.getElementById('command-palette-search');
            if (input) input.focus();
        }, 100);
    }

    renderCommandPalette() {
        const commands = [
            // Navigation
            { category: 'Navigasi', items: [
                { label: 'Buka Kasir (POS)', shortcut: 'F1', action: () => this.app.navigateTo('pos') },
                { label: 'Buka Dashboard', shortcut: 'F2', action: () => this.app.navigateTo('dashboard') },
                { label: 'Buka Inventaris', shortcut: 'F3', action: () => this.app.navigateTo('inventory') },
                { label: 'Buka Stock Opname', shortcut: '', action: () => this.app.navigateTo('stock-opname') },
                { label: 'Buka Laporan', shortcut: 'F4', action: () => this.app.navigateTo('reports') },
                { label: 'Buka Pengaturan', shortcut: 'Ctrl+Shift+S', action: () => this.app.navigateTo('settings') }
            ]},
            // POS Actions
            { category: 'Kasir (POS)', items: [
                { label: 'Penjualan Baru', shortcut: 'F1', action: () => this.app.navigateTo('pos') },
                { label: 'Checkout (Bayar)', shortcut: 'Enter', action: () => this.pos?.checkout(), posOnly: true },
                { label: 'Bayar Tunai Cepat', shortcut: 'Ctrl+Enter', action: () => this.pos?.quickCashPayment(), posOnly: true },
                { label: 'Simpan Keranjang', shortcut: 'Ctrl+H', action: () => this.pos?.holdCart(), posOnly: true },
                { label: 'Keranjang Disimpan', shortcut: 'Ctrl+Shift+H', action: () => this.pos?.showHeldCarts(), posOnly: true },
                { label: 'Split Bill', shortcut: 'Ctrl+S', action: () => this.pos?.showSplitBill(), posOnly: true },
                { label: 'Retur/Refund', shortcut: 'Ctrl+R', action: () => this.pos?.showRefundModal(), posOnly: true },
                { label: 'Tambah Pelanggan', shortcut: 'F7', action: () => this.pos?.showAddCustomer(), posOnly: true },
                { label: 'Pilih Pelanggan', shortcut: 'F8', action: () => this.pos?.showCustomerSelector(), posOnly: true },
                { label: 'Diskon', shortcut: 'F9', action: () => this.pos?.showDiscountModal(), posOnly: true },
                { label: 'Cetak Struk Terakhir', shortcut: 'Ctrl+P', action: () => this.pos?.printLastReceipt(), posOnly: true }
            ]},
            // System
            { category: 'Sistem', items: [
                { label: 'Toggle Tema Gelap/Terang', shortcut: 'Ctrl+D', action: () => this.app.modules.theme.toggle() },
                { label: 'Toggle Sidebar', shortcut: 'Ctrl+B', action: () => this.app.toggleSidebar() },
                { label: 'Fullscreen', shortcut: 'F11', action: () => this.toggleFullscreen() },
                { label: 'Refresh Data', shortcut: 'F5', action: () => this.app.refreshCurrentPage() },
                { label: 'Bantuan & Shortcuts', shortcut: 'Ctrl+/', action: () => this.showHelp() }
            ]}
        ];

        let html = `
            <div class="command-palette">
                <div class="command-palette-search-wrapper" style="margin-bottom: var(--space-4);">
                    <svg class="command-palette-search-icon" viewBox="0 0 24 24" width="20" height="20" style="position:absolute;left:var(--space-3);top:50%;transform:translateY(-50%);color:var(--color-text-tertiary);"><circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="2"/><path d="M21 21l-4.35-4.35" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>
                    <input type="search" id="command-palette-search" class="form-input" placeholder="Ketik perintah atau cari..." style="padding-left:40px;">
                </div>
                <div class="command-palette-results" id="command-palette-results" style="max-height:400px;overflow-y:auto;">
        `;

        commands.forEach(category => {
            html += `<div class="command-palette-category" style="margin-bottom:var(--space-4);">`;
            html += `<div class="command-palette-category-title" style="font-size:var(--font-size-xs);font-weight:var(--font-weight-semibold);text-transform:uppercase;letter-spacing:0.05em;color:var(--color-text-tertiary);padding:var(--space-2) 0;">${category.category}</div>`;

            category.items.forEach(item => {
                const disabled = item.posOnly && this.app.currentPage !== 'pos';
                html += `
                    <button class="command-palette-item ${disabled ? 'disabled' : ''}" data-action="${item.label}" style="
                        display:flex;align-items:center;justify-content:space-between;width:100%;
                        padding:var(--space-2) var(--space-3);border-radius:var(--radius-md);
                        background:${disabled ? 'transparent' : 'var(--color-bg-secondary)'};
                        border:1px solid ${disabled ? 'transparent' : 'var(--color-border-light)'};
                        color:${disabled ? 'var(--color-text-disabled)' : 'var(--color-text-primary)'};
                        cursor:${disabled ? 'not-allowed' : 'pointer'};
                        transition:all var(--transition-fast);text-align:left;
                    ">
                        <span>${item.label}</span>
                        ${item.shortcut ? `<kbd style="font-size:var(--font-size-xs);padding:1px 6px;background:var(--color-bg-tertiary);border-radius:var(--radius-sm);font-family:var(--font-family-mono);color:var(--color-text-tertiary);margin-left:var(--space-3);">${item.shortcut}</kbd>` : ''}
                    </button>
                `;
            });

            html += `</div>`;
        });

        html += `</div></div>`;
        return html;
    }

    showHelp() {
        this.ui.showModal({
            title: 'Bantuan & Keyboard Shortcuts',
            content: this.renderHelpContent(),
            size: 'lg'
        });
    }

    renderHelpContent() {
        const categories = [
            { title: 'Global Shortcuts', shortcuts: Array.from(this.shortcuts.values()).filter(s => s.global) },
            { title: 'POS Shortcuts (hanya di halaman Kasir)', shortcuts: Array.from(this.shortcuts.values()).filter(s => s.posOnly) }
        ];

        return `
            <div class="help-content" style="max-height:60vh;overflow-y:auto;">
                ${categories.map(cat => `
                    <div style="margin-bottom:var(--space-6);">
                        <h4 style="font-size:var(--font-size-sm);font-weight:var(--font-weight-semibold);color:var(--color-text-secondary);margin-bottom:var(--space-3);padding-bottom:var(--space-2);border-bottom:1px solid var(--color-border-light);">${cat.title}</h4>
                        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:var(--space-2);">
                            ${cat.shortcuts.map(s => `
                                <div style="display:flex;align-items:center;gap:var(--space-3);padding:var(--space-2);background:var(--color-bg-secondary);border-radius:var(--radius-md);">
                                    <kbd style="font-size:var(--font-size-xs);padding:2px 8px;background:var(--color-bg-tertiary);border-radius:var(--radius-sm);font-family:var(--font-family-mono);min-width:80px;text-align:center;">${s.originalKey}</kbd>
                                    <span style="font-size:var(--font-size-sm);color:var(--color-text-primary);">${s.description}</span>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                `).join('')}

                <div style="padding:var(--space-4);background:var(--color-info-50);border:1px solid var(--color-info-200);border-radius:var(--radius-lg);">
                    <h5 style="font-weight:var(--font-weight-semibold);color:var(--color-info-800);margin-bottom:var(--space-2);">Tips</h5>
                    <ul style="font-size:var(--font-size-sm);color:var(--color-info-700);line-height:1.8;padding-left:var(--space-5);">
                        <li>Tekan <kbd style="font-family:var(--font-family-mono);padding:1px 4px;background:var(--color-bg-primary);border-radius:2px;">Ctrl</kbd> + <kbd style="font-family:var(--font-family-mono);padding:1px 4px;background:var(--color-bg-primary);border-radius:2px;">/</kbd> kapan saja untuk membuka Command Palette</li>
                        <li>Gunakan <kbd style="font-family:var(--font-family-mono);padding:1px 4px;background:var(--color-bg-primary);border-radius:2px;">Tab</kbd> untuk navigasi antar field, <kbd style="font-family:var(--font-family-mono);padding:1px 4px;background:var(--color-bg-primary);border-radius:2px;">Enter</kbd> untuk konfirmasi</li>
                        <li>Di kasir, ketik nama produk lalu <kbd style="font-family:var(--font-family-mono);padding:1px 4px;background:var(--color-bg-primary);border-radius:2px;">Enter</kbd> untuk menambah ke keranjang</li>
                        <li>Gunakan <kbd style="font-family:var(--font-family-mono);padding:1px 4px;background:var(--color-bg-primary);border-radius:2px;">Arrow Keys</kbd> untuk navigasi item keranjang</li>
                    </ul>
                </div>
            </div>
        `;
    }

    enable() {
        this.enabled = true;
    }

    disable() {
        this.enabled = false;
    }

    getAllShortcuts() {
        return Array.from(this.shortcuts.values());
    }
}