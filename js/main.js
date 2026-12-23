/**
 * XYNRA SYSTEM - Main Entry Point
 * Sistem Kasir & Manajemen Bisnis Terpadu
 */

import { App } from './app.js';
import { Router } from './router.js';
import { StateManager } from './state.js';
import { API } from './api.js';
import { UI } from './ui.js';
import { POS } from './pos.js';
import { Dashboard } from './dashboard.js';
import { Inventory } from './inventory.js';
import { Reports } from './reports.js';
import { Settings } from './settings.js';
import { StockOpname } from './stock-opname.js';
import { Auth } from './auth.js';
import { Notification } from './notification.js';
import { Modal } from './modal.js';
import { Export } from './export.js';
import { KeyboardShortcuts } from './keyboard.js';
import { Theme } from './theme.js';
import { BusinessTypes } from './business-types.js';
import { ReceiptService } from './receipt.js';
import { Transactions } from './transactions.js';
import * as OfflineDB from './offline-db.js';
import { SyncManager } from './sync-manager.js';
import { ConnectivityIndicator } from './connectivity.js';
// Initialize the application
document.addEventListener('DOMContentLoaded', async () => {
    try {
        // Show loading screen
        const loadingScreen = document.getElementById('loading-screen');
        const loadingBar = document.getElementById('loading-bar');
        const loadingText = document.getElementById('loading-text');

        // Safety watchdog: never leave the loading screen stuck forever.
        const loadingWatchdog = setTimeout(() => {
            if (!loadingScreen || loadingScreen.classList.contains('hidden') || loadingScreen.style.display === 'none') return;
            if (loadingText) {
                loadingText.textContent = 'Aplikasi memerlukan waktu lebih lama dari biasanya. Periksa koneksi lalu muat ulang.';
                loadingText.style.color = 'var(--color-error-500)';
            }
            if (!document.getElementById('loading-retry-btn')) {
                const btn = document.createElement('button');
                btn.id = 'loading-retry-btn';
                btn.className = 'btn btn-primary';
                btn.type = 'button';
                btn.textContent = 'Muat Ulang';
                btn.style.marginTop = '16px';
                btn.addEventListener('click', () => window.location.reload());
                (loadingScreen.querySelector('.loading-content') || loadingScreen).appendChild(btn);
            }
        }, 12000);

        const updateLoading = (progress, text) => {
            if (loadingBar) loadingBar.style.width = `${progress}%`;
            if (loadingText) loadingText.textContent = text;
        };

        updateLoading(10, 'Menginisialisasi sistem...');

        // Initialize core services (order matters: auth needs ui/notification/modal)
        const state = new StateManager();
        updateLoading(20, 'Memuat state aplikasi...');

        const api = new API(state);
        updateLoading(30, 'Menghubungkan ke server...');

        const theme = new Theme();
        updateLoading(40, 'Menerapkan tema...');

        const notification = new Notification();
        updateLoading(50, 'Menyiapkan notifikasi...');

        const modal = new Modal();
        updateLoading(60, 'Memuat komponen UI...');

        const ui = new UI(state, notification, modal);
        updateLoading(70, 'Menginisialisasi antarmuka...');

        const auth = new Auth(state, api, ui, notification, modal);
        updateLoading(75, 'Memverifikasi autentikasi...');

        const router = new Router();
        updateLoading(80, 'Menyiapkan routing...');

        // Initialize feature modules
        const receipt = new ReceiptService(state, api, ui, notification);
        const pos = new POS(state, api, ui, notification, modal, receipt);
        const dashboard = new Dashboard(state, api, ui, notification);
        const inventory = new Inventory(state, api, ui, notification, modal);
        const reports = new Reports(state, api, ui, notification, modal);
        const settings = new Settings(state, api, ui, notification, modal, receipt);
        const stockOpname = new StockOpname(state, api, ui, notification, modal);
        const transactions = new Transactions(state, api, ui, notification, modal, receipt);
        const exportModule = new Export(state, api, ui, notification);
        const keyboard = new KeyboardShortcuts(state, ui, pos, dashboard);
        const businessTypes = new BusinessTypes(state, ui);

        // Create main app instance
        const app = new App({
            state,
            api,
            auth,
            theme,
            notification,
            modal,
            ui,
            router,
            receipt,
            pos,
            dashboard,
            inventory,
            reports,
            settings,
            stockOpname,
            transactions,
            export: exportModule,
            keyboard,
            businessTypes
        });

        // Make app globally accessible for debugging
        window.XYNRA = app;

        // Initialize app
        await app.init();
        updateLoading(100, 'Siap digunakan!');

        // Show/hide auth layout and app shell based on authentication state
        const authLayout = document.getElementById('auth-layout');
        const appShell = document.getElementById('app-shell');

        const applyAuthLayout = (authenticated) => {
            if (authLayout) {
                authLayout.style.display = authenticated ? 'none' : 'flex';
                authLayout.setAttribute('aria-hidden', String(!!authenticated));
            }
            if (appShell) {
                appShell.style.display = authenticated ? 'grid' : 'none';
            }
            if (authenticated) {
                // Re-initialize UI components inside the now-visible shell
                setTimeout(() => {
                    try { ui.initComponents(appShell || document); } catch (e) { console.warn(e); }
                }, 0);
            }
        };

        // Check initial auth state from state manager
        const initialAuth = state.get('app.authenticated') === true;
        applyAuthLayout(initialAuth);

        // Subscribe to auth state changes (Auth updates state.app.authenticated)
        const unsubscribe = state.on('app.authenticated', (value) => {
            applyAuthLayout(value === true);
        });

        // Hide loading screen as soon as the app shell is ready (with safety
        // timeout so failures never leave it stuck).
        const hideLoading = () => {
            clearTimeout(loadingWatchdog);
            if (!loadingScreen) return;
            loadingScreen.classList.add('hidden');
            setTimeout(() => {
                loadingScreen.style.display = 'none';
            }, 500);
        };
        setTimeout(hideLoading, 300);

        // Initialize offline-first in the background: a slow service worker or
        // unavailable IndexedDB must never block the UI or the loading screen.
        (async () => {
            try {
                // Restore any limited offline session (non-secret only) so an
                // authenticated user can keep working after a restart while
                // offline. Never used as an authority for RBAC or to log in new users.
                await OfflineDB.openDB();

                const syncManager = new SyncManager(api, state, notification);
                await syncManager.init();

                // Expose for debugging
                window.SyncManager = syncManager;
                window.OfflineDB = OfflineDB;

                // Header connectivity indicator (ONLINE/OFFLINE/SYNCING/SYNC
                // ERROR/PENDING SYNC + pending count, last sync, manual sync).
                try {
                    const connectivity = new ConnectivityIndicator(syncManager);
                    await connectivity.init();
                    window.ConnectivityIndicator = connectivity;
                    if (window.XYNRA) window.XYNRA.connectivity = connectivity;
                } catch (indicatorError) {
                    console.warn('[Connectivity] Indicator init failed:', indicatorError);
                }

                // Wire sync events to the connectivity indicator + toast status.
                syncManager.subscribe((event) => {
                    if (event.type === 'sync-complete') {
                        console.log(`[Sync] Synced ${event.synced} items, ${event.failed} failed`);
                        if (event.synced > 0 && window.XYNRA?.notification) {
                            window.XYNRA.notification.success(`${event.synced} item disinkronkan`, undefined, { category: 'data_sync' });
                        }
                    }
                    if (event.type === 'sync-error') {
                        console.error('[Sync] Sync error:', event.error);
                    }
                });

                console.log('[Offline] Offline-first mode initialized');
            } catch (error) {
                console.error('[Offline] Offline init failed:', error);
            }
        })();

        // Cleanup unsubscribe on unload
        window.addEventListener('beforeunload', () => {
            unsubscribe();
        });

        console.log('XYNRA SYSTEM initialized successfully');
        console.log('Version: 1.0.0');
        console.log('Business Type:', state.getBusinessType());

    } catch (error) {
        console.error('Failed to initialize XYNRA SYSTEM:', error);
        if (typeof loadingWatchdog !== 'undefined') clearTimeout(loadingWatchdog);
        const loadingScreen = document.getElementById('loading-screen');
        const loadingText = document.getElementById('loading-text');
        if (loadingText) {
            loadingText.textContent = 'Gagal memuat aplikasi. Silakan refresh halaman.';
            loadingText.style.color = 'var(--color-error-500)';
        }
        if (loadingScreen) {
            loadingScreen.classList.add('hidden');
            loadingScreen.style.display = 'none';
        }
        // Show the failure as a top-level overlay so it is visible even when
        // the app shell and auth layout are still hidden.
        let errorBox = document.getElementById('fatal-error');
        if (!errorBox) {
            errorBox = document.createElement('div');
            errorBox.id = 'fatal-error';
            errorBox.className = 'empty-state app-fatal-error';
            errorBox.setAttribute('role', 'alert');
            errorBox.style.cssText = 'position:fixed;inset:0;z-index:9999;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;text-align:center;background:var(--color-bg-primary);color:var(--color-text-primary);';
            const title = document.createElement('h3');
            title.className = 'empty-state-title';
            title.textContent = 'Aplikasi Gagal Dimuat';
            const message = document.createElement('p');
            message.className = 'empty-state-message';
            message.textContent = String(error?.message || error || 'Terjadi kesalahan tidak diketahui');
            const retry = document.createElement('button');
            retry.id = 'fatal-reload-btn';
            retry.type = 'button';
            retry.className = 'btn btn-primary';
            retry.textContent = 'Muat Ulang';
            retry.addEventListener('click', () => window.location.reload());
            errorBox.append(title, message, retry);
            document.body.appendChild(errorBox);
        }
    }
});

// Service Worker Registration
if ('serviceWorker' in navigator) {
    const hadController = !!navigator.serviceWorker.controller;
    let reloadingForNewWorker = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
        // Only auto-reload pages that were already controlled by an older worker.
        if (!hadController || reloadingForNewWorker) return;
        reloadingForNewWorker = true;
        window.location.reload();
    });

    window.addEventListener('load', () => {
        const swUrl = new URL('sw.js', window.location.href).href;
        navigator.serviceWorker.register(swUrl, { updateViaCache: 'none' })
            .then(registration => {
                console.log('SW registered:', registration.scope);
            })
            .catch(error => {
                console.log('SW registration failed:', error);
            });
    });
}

// Handle online/offline status
window.addEventListener('online', () => {
    document.body.classList.remove('offline');
    if (window.XYNRA?.notification) {
        window.XYNRA.notification.success('Koneksi internet tersambung kembali');
    }
});

window.addEventListener('offline', () => {
    document.body.classList.add('offline');
    if (window.XYNRA?.notification) {
        window.XYNRA.notification.warning('Koneksi internet terputus. Mode offline aktif.');
    }
});

// Global error handler
window.addEventListener('error', (event) => {
    console.error('Global error:', event.error);
    if (window.XYNRA?.notification) {
        window.XYNRA.notification.error('Terjadi kesalahan tidak terduga');
    }
});

window.addEventListener('unhandledrejection', (event) => {
    console.error('Unhandled rejection:', event.reason);
    if (window.XYNRA?.notification) {
        window.XYNRA.notification.error('Terjadi kesalahan pada operasi async');
    }
});

// Prevent zoom on double tap for mobile
let lastTouchEnd = 0;
document.addEventListener('touchend', (event) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) {
        event.preventDefault();
    }
    lastTouchEnd = now;
}, { passive: false });

// Handle visibility change for real-time updates
document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && window.XYNRA?.state) {
        window.XYNRA.state.refreshAllData();
    }
});