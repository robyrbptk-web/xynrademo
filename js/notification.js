/**
 * XYNRA SYSTEM - Notification Manager
 */

export class Notification {
    constructor() {
        this.permission = 'default';
        this.sounds = {};
    }

    async init(app) {
        this.app = app;

        // Request notification permission
        if ('Notification' in window) {
            this.permission = Notification.permission;
            if (this.permission === 'default') {
                // Don't request immediately, wait for user interaction
            }
        }

        // Load notification sounds
        this.loadSounds();

        // Listen for permission requests
        document.addEventListener('click', () => this.requestPermission(), { once: true });
    }

    loadSounds() {
        const soundFiles = {
            success: 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT',
            error: 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT',
            warning: 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT',
            info: 'data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT'
        };

        for (const [name, src] of Object.entries(soundFiles)) {
            const audio = new Audio(src);
            audio.volume = 0.3;
            this.sounds[name] = audio;
        }
    }

    async requestPermission() {
        if ('Notification' in window && this.permission === 'default') {
            try {
                this.permission = await Notification.requestPermission();
            } catch (e) {
                console.warn('Notification permission request failed:', e);
            }
        }
    }

    show(type, title, message, options = {}) {
        const defaultTitles = { success: 'Berhasil', error: 'Gagal', warning: 'Peringatan', info: 'Informasi' };
        if (message === undefined || message === null) {
            message = title;
            title = defaultTitles[type] || '';
        }
        const { duration = 5000, sound = true, persistent = false, action, tag, browser, skipCenter = false, ...rest } = options;

        // Play sound
        if (sound && this.app.modules.state.get('settings.soundEnabled') !== false) {
            this.playSound(type);
        }

        // Show browser notification if permitted
        if (this.permission === 'granted' && (browser || persistent)) {
            this.showBrowserNotification(title, message, { ...rest, action, tag, persistent, sound });
        }

        // Show small, non-blocking in-app toast (action/tag forwarded).
        const toast = this.app.modules.ui.showToast(type, title, message, persistent ? 0 : duration, {
            action,
            tag
        });

        // Register notification in Notification Center for history panel.
        const categoryMap = {
            success: 'system_info',
            error: 'system_info',
            warning: 'system_info',
            info: 'system_info'
        };
        const category = options.category || categoryMap[type] || 'system_info';
        if (!skipCenter && this.app && typeof this.app.addNotification === 'function') {
            this.app.addNotification({
                id: tag || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                title,
                message,
                category,
                read: false,
                time: new Date().toISOString()
            });
        }

        return toast;
    }

    showBrowserNotification(title, message, options = {}) {
        const notification = new Notification(title, {
            body: message,
            icon: '/xynra/assets/icon-192.png',
            badge: '/xynra/assets/icon-72.png',
            tag: options.tag,
            requireInteraction: options.persistent || false,
            silent: !options.sound
        });

        const actionHandler = typeof options.action === 'function'
            ? options.action
            : options.action?.onClick;
        if (actionHandler) {
            notification.onclick = () => {
                window.focus();
                actionHandler();
                notification.close();
            };
        }

        if (!options.persistent) {
            setTimeout(() => notification.close(), 5000);
        }
    }

    playSound(type) {
        const sound = this.sounds[type];
        if (sound) {
            sound.currentTime = 0;
            sound.play().catch(() => {
                // Ignore autoplay errors
            });
        }
    }

    success(title, message, options) {
        return this.show('success', title, message, options);
    }

    error(title, message, options) {
        return this.show('error', title, message, options);
    }

    warning(title, message, options) {
        return this.show('warning', title, message, options);
    }

    info(title, message, options) {
        return this.show('info', title, message, options);
    }

    // Specialized notifications
    saleCompleted(transaction) {
        return this.success(
            'Penjualan Berhasil',
            `Transaksi #${transaction.id.slice(-6).toUpperCase()} - ${this.app.modules.ui.formatCurrency(transaction.total)}`,
            {
                tag: `sale-${transaction.id}`,
                category: 'transaction_success',
                action: {
                    label: 'Lihat',
                    onClick: () => {
                        if (this.app.goTo) this.app.goTo('transactions');
                        else this.app.navigateTo('transactions');
                    }
                }
            }
        );
    }

    lowStock(product) {
        return this.warning(
            'Stok Menipis',
            `${product.name} tersisa ${product.stock} unit`,
            { tag: `lowstock-${product.id}`, category: 'low_stock', persistent: true, action: () => this.app.navigateTo('inventory') }
        );
    }

    outOfStock(product) {
        return this.error(
            'Stok Habis',
            `${product.name} telah habis`,
            { tag: `outofstock-${product.id}`, category: 'out_of_stock', persistent: true, action: () => this.app.navigateTo('inventory') }
        );
    }

    syncCompleted(count) {
        return this.info(
            'Sinkronisasi Selesai',
            `${count} data telah disinkronkan`,
            { category: 'data_sync' }
        );
    }

    backupCompleted() {
        return this.success(
            'Backup Berhasil',
            'Data telah dibackup ke cloud',
            { category: 'system_info' }
        );
    }

    updateAvailable() {
        return this.info(
            'Update Tersedia',
            'Versi baru XYNRA SYSTEM siap diinstall',
            { persistent: true, category: 'system_info', action: () => window.location.reload() }
        );
    }
}