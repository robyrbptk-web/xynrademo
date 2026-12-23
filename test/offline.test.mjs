import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, callApi, loginViaForm, sleep, waitFor } from './helpers.mjs';
import * as OfflineDB from '../js/offline-db.js';

const IGNORED_BOOT_ERRORS = [
    '[IndexedDB] Init failed',
    '[Offline] Offline init failed',
    'ReferenceError: indexedDB is not defined'
];

function adminSession() {
    return {
        xynra_token: 'token_admin_test',
        xynra_user: { id: '1', username: 'admin', name: 'Administrator', email: 'admin@xynra.com', role: 'admin', active: true }
    };
}

function unexpectedErrors(ctx, extra = []) {
    const ignored = [...IGNORED_BOOT_ERRORS, ...extra];
    return ctx.consoleErrors.filter(line => !ignored.some(entry => line.includes(entry)));
}

function normalize(text) {
    return String(text ?? '').replace(/\s+/g, ' ').trim();
}

function lastToast(document) {
    const toasts = document.querySelectorAll('#toast-container .toast');
    return toasts.length ? normalize(toasts[toasts.length - 1].textContent) : '';
}

async function waitForToast(document, pattern, timeout = 3000) {
    await waitFor(() => pattern.test(lastToast(document)), timeout);
}

async function waitForAsync(predicate, timeout = 4000, interval = 15) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        const value = await predicate();
        if (value) return value;
        await sleep(interval);
    }
    throw new Error(`waitForAsync timed out after ${timeout}ms`);
}

function stubPopup(window) {
    const writes = [];
    const original = window.open;
    window.open = () => ({
        document: {
            write(html) { writes.push(String(html)); },
            close() {}
        }
    });
    return { writes, restore() { window.open = original; } };
}

function setBrowserOnline(window, isOnline) {
    Object.defineProperty(window.navigator, 'onLine', { value: !!isOnline, configurable: true });
    window.dispatchEvent(new window.Event(isOnline ? 'online' : 'offline'));
}

function setInput(window, document, id, value, event = 'input') {
    const el = document.getElementById(id);
    el.value = value;
    el.dispatchEvent(new window.Event(event, { bubbles: true }));
    return el;
}

async function serverStock(productId = '1') {
    const res = await callApi(`/inventory/stock?productId=${productId}`);
    const data = await res.json();
    return Number(data?.[0]?.stock ?? 0);
}

async function makeOfflineCashSale(ctx) {
    const { window, document, app } = ctx;
    await waitFor(() => app.currentPage === 'pos' && document.querySelectorAll('#product-grid .product-card').length === 10, 4000);
    const pos = app.modules.pos;
    document.querySelector('#product-grid .product-card[data-id="1"]').click();
    await waitFor(() => pos.cart.length === 1 && pos.cart[0].qty === 1, 2000);
    setInput(window, document, 'cash-received', '100000');
    await waitFor(() => normalize(document.getElementById('change-amount')?.textContent).includes('75.000'), 2000);
    document.getElementById('process-payment').click();
    await waitFor(() => pos.cart.length === 0 && pos.getLastTransaction()?.paymentMethod === 'cash', 3000);
    return pos.getLastTransaction();
}

test('offline POS: durable IndexedDB queue, auto receipt, connectivity indicator and idempotent sync recovery', async () => {
    let apiDown = true;
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession(), failApi: () => apiDown });
    const { window, document, app } = ctx;
    const popup = stubPopup(window);
    try {
        const stockBefore = await serverStock('1');
        const tx = await makeOfflineCashSale(ctx);
        assert.equal(tx.syncStatus, 'pending');

        // Auto-printed receipt while offline (default printMode: 'auto').
        await waitFor(() => popup.writes.length === 1, 2000);
        assert.match(popup.writes[0], /Nasi Goreng/);
        assert.match(popup.writes[0], /TOTAL/);

        // Durable local transaction + single durable outbox item (UUID key).
        const cached = await OfflineDB.getCachedTransactions();
        const cachedTx = cached.find(t => t.id === tx.id);
        assert.ok(cachedTx, 'transaction must be persisted in IndexedDB');
        assert.equal(cachedTx.syncStatus, 'pending');
        assert.equal(cachedTx.paymentMethod, 'cash');
        assert.equal(cachedTx.total, 25000);

        const queue = await OfflineDB.getSyncQueue();
        assert.equal(queue.length, 1, 'offline sale must enqueue exactly once');
        assert.equal(queue[0].endpoint, '/transactions');
        assert.equal(queue[0].type, 'create');
        assert.equal(queue[0].status, 'pending');
        assert.equal(queue[0].clientTxId, tx.clientTxId);
        assert.match(queue[0].clientTxId, /^[0-9a-f-]{36}$/i);
        assert.equal(queue[0].payload.id, tx.id);

        // Header connectivity indicator: backend probe failed -> OFFLINE + pending count.
        await waitFor(() => window.ConnectivityIndicator && window.SyncManager, 4000);
        await waitFor(() => document.getElementById('connection-status')?.dataset.state === 'offline', 4000);
        assert.equal(document.getElementById('connection-status-text').textContent, 'OFFLINE');
        await waitForAsync(async () => (await window.SyncManager.getStatus()).pendingCount === 1);
        await waitFor(() => document.getElementById('connection-status-pending').textContent === '1');
        assert.equal(document.getElementById('connection-status-pending').hidden, false);

        // Details popover opens on click, reports pending item, closes on Escape.
        document.getElementById('connection-status').click();
        await waitFor(() => document.getElementById('connection-details').hidden === false);
        assert.match(document.getElementById('connection-details-error').textContent, /1 item menunggu koneksi/);
        document.getElementById('connection-status').dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert.equal(document.getElementById('connection-details').hidden, true);

        // Backend recovers: manual sync button re-probes and flushes the outbox.
        apiDown = false;
        document.getElementById('connection-sync-btn').click();
        await waitForAsync(async () => {
            const status = await window.SyncManager.getStatus();
            return status.pendingCount === 0 && status.syncedCount === 1 && status.failedCount === 0;
        }, 6000);
        await waitFor(() => document.getElementById('connection-status')?.dataset.state === 'online', 4000);
        assert.equal(document.getElementById('connection-status-text').textContent, 'ONLINE');
        assert.equal(document.getElementById('connection-status-pending').hidden, true);

        const syncedTx = (await OfflineDB.getCachedTransactions()).find(t => t.id === tx.id);
        assert.equal(syncedTx.syncStatus, 'synced');
        const syncedAt = await OfflineDB.getLastSync('transactions');
        assert.ok(syncedAt, 'last sync timestamp must be persisted');

        // Server stock deducted exactly once for the synced sale.
        assert.equal(await serverStock('1'), stockBefore - 1);

        // Idempotent replay with the same Idempotency-Key must not duplicate the
        // sale or deduct stock again.
        const replay = await app.modules.api.createTransaction({ ...tx }, { idempotencyKey: tx.clientTxId });
        assert.equal(replay.idempotentReplay, true);
        assert.equal(await serverStock('1'), stockBefore - 1);
        assert.equal((await OfflineDB.getSyncQueue()).length, 1, 'no duplicate outbox items after sync');

        assert.deepEqual(unexpectedErrors(ctx, [
            'APIError: Simulated API outage',
            'Failed to load transactions',
            'Error loading'
        ]), []);
    } finally {
        popup.restore();
        ctx.cleanup();
    }
});

test('offline auth: limited non-secret session restored offline and invalid session warns + clears auth', async () => {
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession() });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => window.ConnectivityIndicator && window.OfflineDB, 4000);
        const auth = app.modules.auth;

        // A successful login/authenticated boot persists a scoped, non-secret session.
        const session = await waitForAsync(async () => OfflineDB.getOfflineSession());
        assert.ok(session, 'offline session must be stored');
        assert.equal(String(session.userId), '1');
        assert.equal(session.role, 'admin');
        assert.ok(session.tenantId);
        const serialized = JSON.stringify(session);
        assert.doesNotMatch(serialized, /tauhid12/);
        assert.doesNotMatch(serialized, /password/i);
        assert.doesNotMatch(serialized, /token/i);

        // The demo user store must never persist plaintext passwords.
        const storedUsers = window.localStorage.getItem('xynra_users') || '';
        assert.doesNotMatch(storedUsers, /tauhid12/);
        assert.doesNotMatch(storedUsers, /"password"\s*:/);
        assert.match(storedUsers, /"passwordHash":"sha256\$[0-9a-f]+\$[0-9a-f]{64}"/);

        // Going offline keeps the already-authenticated user in a limited session.
        setBrowserOnline(window, false);
        const restored = await auth.checkAuth();
        assert.equal(restored, true);
        assert.equal(auth.isAuthenticated(), true);
        assert.equal(auth.offlineLimited, true);
        assert.equal(app.modules.state.get('auth.offlineLimited'), true);

        // If the stored offline session is missing/stale, offline auth is
        // rejected with a warning and the local auth state is cleared.
        await OfflineDB.clearOfflineSession();
        const rejected = await auth.checkAuth();
        assert.equal(rejected, false);
        assert.equal(auth.isAuthenticated(), false);
        assert.equal(window.localStorage.getItem('xynra_token'), null);
        assert.equal(window.localStorage.getItem('xynra_user'), null);
        await waitForToast(document, /Sesi offline tidak valid/);
        assert.equal(document.getElementById('auth-layout').style.display !== 'none' || window.location.hash === '#/login', true);
    } finally {
        ctx.cleanup();
    }
});

test('offline auth: unknown/new users cannot log in offline and logout revokes the offline session', async () => {
    // Guest offline boot: no previous successful auth on this device.
    const guest = await bootApp({ hash: '#/login', online: false, localStorage: {} });
    try {
        const { window, document } = guest;
        await waitFor(() => document.getElementById('login-form'), 3000);
        document.getElementById('username').value = 'admin';
        document.getElementById('password').value = 'tauhid12';
        document.getElementById('login-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await waitForToast(document, /Login offline tidak tersedia/);
        assert.equal(window.localStorage.getItem('xynra_token'), null);
        assert.equal(guest.app.modules.auth.isAuthenticated(), false);
        assert.equal(window.location.hash, '#/login');
    } finally {
        guest.cleanup();
    }

    // Online authenticated boot -> logout clears token AND offline session.
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession() });
    try {
        const { window, app } = ctx;
        await waitFor(() => window.ConnectivityIndicator, 4000);
        const existing = await waitForAsync(async () => OfflineDB.getOfflineSession());
        assert.ok(existing);
        app.modules.auth.logout();
        await waitForAsync(async () => !(await OfflineDB.getOfflineSession()));
        assert.equal(window.localStorage.getItem('xynra_token'), null);
        assert.equal(app.modules.auth.isAuthenticated(), false);
        await sleep(30);
        assert.equal(window.location.hash, '#/login');
    } finally {
        ctx.cleanup();
    }
});

test('transaction history: merges offline IndexedDB transactions, shows sync badge, reprints and exports CSV offline', async () => {
    let apiDown = true;
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession(), failApi: () => apiDown });
    const { window, document, app } = ctx;
    const popup = stubPopup(window);
    try {
        const tx = await makeOfflineCashSale(ctx);
        await waitFor(() => popup.writes.length === 1, 2000);

        // Offline navigation to Riwayat Transaksi.
        window.location.hash = '#/transactions';
        await waitFor(() => app.currentPage === 'transactions' && document.querySelectorAll('#transactions-table-body tr[data-id]').length >= 1, 4000);
        const bodyText = () => document.getElementById('transactions-table-body').textContent;
        assert.ok(bodyText().includes(tx.id), 'local offline transaction must be listed');
        assert.match(bodyText(), /Pending Sync/);

        // Sync-status filter.
        setInput(window, document, 'txn-sync-filter', 'pending', 'change');
        await waitFor(() => document.querySelectorAll('#transactions-table-body tr[data-id]').length === 1);
        assert.match(bodyText(), /Pending Sync/);

        // Detail modal shows offline origin + sync badge.
        document.querySelector('#transactions-table-body .btn-view-tx').click();
        await waitFor(() => document.querySelector('#modal-container .modal-content'), 2000);
        assert.match(document.getElementById('modal-container').textContent, /Offline \/ Lokal/);
        assert.match(document.getElementById('modal-container').textContent, /Pending Sync/);
        document.querySelector('#modal-container [data-result="close"]')?.click();
        await waitFor(() => !document.querySelector('#modal-container .modal-content'), 2000);

        // Reprint works offline from cached items.
        document.querySelector(`.btn-reprint-tx[data-id="${tx.id}"]`).click();
        await waitFor(() => popup.writes.length === 2, 2000);
        assert.match(popup.writes[1], /Nasi Goreng/);
        assert.match(popup.writes[1], /TOTAL/);

        // CSV export includes the offline transaction and its sync status.
        let exported = null;
        app.modules.export.downloadFile = (content, filename, mime) => { exported = { content, filename, mime }; };
        document.getElementById('txn-export-btn').click();
        await waitFor(() => !!exported, 2000);
        assert.match(exported.filename, /^transaksi-.*\.csv$/);
        assert.match(exported.content, /ID,Tanggal,Pelanggan,Kasir,Item,Metode,Total,Status,Sync/);
        assert.ok(exported.content.includes(tx.id));
        assert.ok(exported.content.includes('pending'));

        // Back online: manual sync marks the record Synced and updates the badge.
        apiDown = false;
        document.getElementById('txn-sync-filter').value = '';
        document.getElementById('txn-sync-filter').dispatchEvent(new window.Event('change', { bubbles: true }));
        await window.SyncManager.manualSync();
        await waitForAsync(async () => (await window.SyncManager.getStatus()).pendingCount === 0, 5000);
        await waitFor(() => /Synced/.test(document.getElementById('transactions-table-body').textContent), 5000);
        const updated = (await OfflineDB.getCachedTransactions()).find(t => t.id === tx.id);
        assert.equal(updated.syncStatus, 'synced');

        assert.deepEqual(unexpectedErrors(ctx, [
            'APIError: Simulated API outage',
            'Failed to load transactions',
            'Error loading'
        ]), []);
    } finally {
        popup.restore();
        ctx.cleanup();
    }
});

test('inventory: master-data IndexedDB cache serves offline reads; stock in/out movements are recorded and durably queued', async () => {
    let apiDown = false;
    const ctx = await bootApp({ hash: '#/inventory', localStorage: adminSession(), failApi: () => apiDown });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => app.currentPage === 'inventory' && document.querySelectorAll('#product-table-body tr').length === 10, 4000);
        const inv = app.modules.inventory;

        // Successful GETs populate the durable master-data cache.
        const cachedMaster = await waitForAsync(async () => {
            const data = await OfflineDB.loadCachedMasterData();
            return data?.products?.length === 10 ? data : null;
        });
        // API returns the category list including the 'all' aggregate option.
        assert.equal(cachedMaster.categories.length, 4);
        assert.equal(cachedMaster.units.length, 6);

        // Backend unreachable + in-memory cache cleared -> durable IndexedDB read.
        apiDown = true;
        app.modules.api.clearCache();
        const offlineProducts = await app.modules.api.getProducts();
        assert.equal(offlineProducts.length, 10);
        const offlineCategories = await app.modules.api.getCategories();
        // Inventory snapshots store the selectable categories (the aggregate
        // 'all' option is filtered out of the inventory list).
        assert.equal(offlineCategories.length, 3);

        // Stock In via the stock modal (offline -> queued in durable outbox).
        const product = inv.products.find(p => String(p.id) === '1');
        const stockBefore = Number(product.stock);
        document.querySelector('#product-table-body .btn-stock[data-id="1"]').click();
        await waitFor(() => document.getElementById('stock-adjust-form'), 2000);
        assert.equal(Number(document.getElementById('stock-current-value').textContent), stockBefore);

        setInput(window, document, 'stock-adjust-type', 'in', 'change');
        setInput(window, document, 'stock-adjust-qty', '5');
        setInput(window, document, 'stock-adjust-note', 'Restock Uji');
        document.getElementById('stock-adjust-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));

        await waitFor(() => inv.products.find(p => String(p.id) === '1').stock === stockBefore + 5, 3000);
        await waitFor(() => /Restock Uji/.test(document.getElementById('stock-movement-body').textContent), 2000);
        assert.match(document.getElementById('stock-movement-body').textContent, /\+5/);
        assert.match(document.getElementById('stock-movement-body').textContent, /Menunggu Sinkron/);
        assert.equal(Number(document.getElementById('stock-current-value').textContent), stockBefore + 5);

        const movements = await OfflineDB.getStockMovements('1');
        const saved = movements.find(m => m.note === 'Restock Uji');
        assert.ok(saved, 'movement must be stored in IndexedDB');
        assert.equal(saved.type, 'in');
        assert.equal(saved.quantity, 5);
        assert.equal(saved.stockBefore, stockBefore);
        assert.equal(saved.stockAfter, stockBefore + 5);
        assert.equal(saved.syncStatus, 'pending');

        const queue = await OfflineDB.getSyncQueue();
        const queuedAdjust = queue.find(q => q.endpoint === '/inventory/adjust');
        assert.ok(queuedAdjust, 'stock adjustment must be queued for sync');
        assert.equal(queuedAdjust.payload.productId, '1');
        assert.equal(queuedAdjust.payload.adjustment, 5);

        // Stock Out reduces stock (validated against available amount).
        setInput(window, document, 'stock-adjust-type', 'out', 'change');
        setInput(window, document, 'stock-adjust-qty', '2');
        setInput(window, document, 'stock-adjust-note', 'Barang Rusak');
        document.getElementById('stock-adjust-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await waitFor(() => inv.products.find(p => String(p.id) === '1').stock === stockBefore + 3, 3000);
        await waitFor(() => /Barang Rusak/.test(document.getElementById('stock-movement-body').textContent), 2000);
        assert.equal((await OfflineDB.getStockMovements('1')).filter(m => m.syncStatus === 'pending').length, 2);

        // Stock Out larger than available is rejected without changing stock.
        const beforeInvalid = inv.products.find(p => String(p.id) === '1').stock;
        setInput(window, document, 'stock-adjust-type', 'out', 'change');
        setInput(window, document, 'stock-adjust-qty', '9999');
        document.getElementById('stock-adjust-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await waitForToast(document, /Stok keluar melebihi stok tersedia/);
        assert.equal(inv.products.find(p => String(p.id) === '1').stock, beforeInvalid);

        assert.deepEqual(unexpectedErrors(ctx, [
            'APIError: Simulated API outage',
            'Error loading inventory data'
        ]), []);
    } finally {
        ctx.cleanup();
    }
});

test('offline auth: legacy plaintext user records migrate to salted hashes and login validates the hash', async () => {
    const legacyUsers = [{
        id: '1', username: 'admin', name: 'Administrator', email: 'admin@xynra.com',
        role: 'admin', password: 'tauhid12', active: true
    }];
    const ctx = await bootApp({ hash: '#/login', localStorage: { xynra_users: legacyUsers } });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => document.getElementById('login-form'), 3000);
        await waitForAsync(() => /"passwordHash"/.test(window.localStorage.getItem('xynra_users') || ''));

        const migratedRaw = window.localStorage.getItem('xynra_users');
        assert.doesNotMatch(migratedRaw, /tauhid12/);
        assert.doesNotMatch(migratedRaw, /"password"\s*:/);
        const [stored] = JSON.parse(migratedRaw);
        assert.match(stored.passwordHash, /^sha256\$[0-9a-f]+\$[0-9a-f]{64}$/);

        // Wrong password is rejected against the hash.
        document.getElementById('username').value = 'admin';
        document.getElementById('password').value = 'salah-total';
        document.getElementById('login-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await waitForToast(document, /Username atau password salah/);
        assert.equal(app.modules.auth.isAuthenticated(), false);

        // Correct password succeeds online and never re-introduces plaintext.
        await loginViaForm(window, 'admin', 'tauhid12');
        await waitFor(() => app.modules.auth.isAuthenticated(), 3000);
        assert.equal(window.localStorage.getItem('xynra_token') !== null, true);
        assert.doesNotMatch(window.localStorage.getItem('xynra_user') || '', /password/i);
        assert.doesNotMatch(window.localStorage.getItem('xynra_users') || '', /tauhid12|"password"\s*:/);
        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        ctx.cleanup();
    }
});

test('sidebar: collapsed preference persists across reload; mobile drawer closes on Escape and overlay click', async () => {
    let ctx = await bootApp({ hash: '#/dashboard', localStorage: adminSession() });
    try {
        const { window, document, app } = ctx;
        await waitFor(() => app.currentPage === 'dashboard', 4000);
        Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
        const shell = document.getElementById('app-shell');
        const toggle = document.getElementById('menu-toggle');
        assert.equal(shell.classList.contains('sidebar-collapsed'), false);
        toggle.click();
        assert.equal(shell.classList.contains('sidebar-collapsed'), true);
        assert.equal(window.localStorage.getItem('xynra_sidebar_collapsed'), 'true');
        toggle.click();
        assert.equal(shell.classList.contains('sidebar-collapsed'), false);
        assert.equal(window.localStorage.getItem('xynra_sidebar_collapsed'), 'false');
        // Leave collapsed to verify persistence on the next boot.
        toggle.click();
        assert.equal(window.localStorage.getItem('xynra_sidebar_collapsed'), 'true');
    } finally {
        ctx.cleanup();
    }

    ctx = await bootApp({
        hash: '#/dashboard',
        localStorage: { ...adminSession(), xynra_sidebar_collapsed: 'true' }
    });
    try {
        const { window, document, app } = ctx;
        await waitFor(() => app.currentPage === 'dashboard', 4000);
        const shell = document.getElementById('app-shell');
        const toggle = document.getElementById('menu-toggle');
        assert.equal(shell.classList.contains('sidebar-collapsed'), true, 'collapsed state restored on boot');
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');

        Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
        toggle.click();
        await waitFor(() => shell.classList.contains('sidebar-open'));
        document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        await waitFor(() => !shell.classList.contains('sidebar-open'));
        assert.equal(shell.classList.contains('sidebar-open'), false);
        assert.equal(document.getElementById('sidebar-overlay').classList.contains('visible'), false);

        toggle.click();
        await waitFor(() => shell.classList.contains('sidebar-open'));
        document.getElementById('sidebar-overlay').click();
        await waitFor(() => !shell.classList.contains('sidebar-open'));
        assert.equal(shell.classList.contains('sidebar-open'), false);
    } finally {
        ctx.cleanup();
    }
});

test('dashboard: all 9 stat cards render real API data, not fabricated fallback values', async () => {
    const ctx = await bootApp({ hash: '#/dashboard', localStorage: adminSession() });
    const { document, app } = ctx;
    try {
        await waitFor(() => app.currentPage === 'dashboard' && document.querySelectorAll('.stat-card').length === 9, 4000);
        const stats = await (await callApi('/dashboard/stats')).json();
        const fmt = (n) => normalize(new Intl.NumberFormat('id-ID', {
            style: 'currency', currency: 'IDR', minimumFractionDigits: 0
        }).format(Number(n)));
        const text = (id) => normalize(document.getElementById(id)?.textContent);

        await waitFor(() => text('total-products') === Number(stats.totalProducts).toLocaleString('id-ID'), 3000);
        assert.equal(text('today-sales'), fmt(stats.todaySales));
        assert.equal(text('today-transactions'), Number(stats.todayTransactions).toLocaleString('id-ID'));
        assert.equal(text('today-customers'), Number(stats.todayCustomers).toLocaleString('id-ID'));
        assert.equal(text('avg-transaction'), fmt(stats.avgTransaction));
        assert.equal(text('month-sales'), fmt(stats.monthSales));
        assert.equal(text('month-growth'), `${stats.monthGrowth >= 0 ? '+' : ''}${stats.monthGrowth}%`);
        assert.equal(text('low-stock'), Number(stats.lowStockCount).toLocaleString('id-ID'));
        assert.equal(text('out-of-stock'), Number(stats.outOfStockCount).toLocaleString('id-ID'));
        assert.equal(document.getElementById('dashboard-error-banner').hidden, true);
        // Chart datasets come from the API; no random/mock fallback.
        assert.ok(app.modules.dashboard.salesData.labels.length > 0, 'sales chart should use API labels');
        assert.equal(app.modules.dashboard.salesData.data.length, app.modules.dashboard.salesData.labels.length);
        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        ctx.cleanup();
    }
});

test('sync failure: server rejects out-of-stock sale, keeps failed outbox/tx with backoff and never deducts stock', async () => {
    let apiDown = true;
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession(), failApi: () => apiDown });
    const { window, document, app } = ctx;
    const popup = stubPopup(window);
    try {
        const tx = await makeOfflineCashSale(ctx);
        await waitFor(() => popup.writes.length === 1, 2000);

        // Tamper with the queued payload so the server-side stock check fails.
        const [queued] = await OfflineDB.getSyncQueue();
        await OfflineDB.updateSyncQueueItem(queued.id, {
            payload: {
                ...queued.payload,
                items: queued.payload.items.map(item => ({ ...item, qty: 999, quantity: 999 }))
            }
        });
        const stockBefore = await serverStock('1');

        apiDown = false;
        await window.SyncManager.manualSync();
        await waitForAsync(async () => {
            const status = await window.SyncManager.getStatus();
            return status.failedCount === 1 && status.pendingCount === 0;
        }, 6000);

        // Failed item and local transaction are retained (never deleted before confirmation).
        const retained = await OfflineDB.getSyncQueue();
        assert.equal(retained.length, 1);
        assert.equal(retained[0].status, 'failed');
        assert.match(retained[0].lastError, /Validation error \(400\)/);
        assert.match(retained[0].lastError, /Stok tidak cukup/);
        assert.ok(retained[0].attempts >= 1);
        assert.ok(retained[0].nextRetryAt, 'failed validation item should be retried with backoff');

        const cachedTx = (await OfflineDB.getCachedTransactions()).find(t => t.id === tx.id);
        assert.equal(cachedTx.syncStatus, 'failed');
        assert.match(cachedTx.lastError, /Stok tidak cukup/);
        assert.equal(await serverStock('1'), stockBefore, 'rejected sale must not deduct server stock');

        // Connectivity indicator reports SYNC ERROR with failed count and error details.
        await waitFor(() => document.getElementById('connection-status')?.dataset.state === 'sync-error', 5000);
        assert.equal(document.getElementById('connection-status-text').textContent, 'SYNC ERROR');
        document.getElementById('connection-status').click();
        await waitFor(() => document.getElementById('connection-details').hidden === false);
        assert.equal(document.getElementById('connection-details-failed').textContent, '1');
        assert.match(document.getElementById('connection-details-error').textContent, /gagal disinkronkan/);

        assert.deepEqual(unexpectedErrors(ctx, [
            'APIError: Simulated API outage',
            'Failed to load transactions',
            'Error loading',
            'Error loading dashboard'
        ]), []);
    } finally {
        popup.restore();
        ctx.cleanup();
    }
});

test('IndexedDB migration: upgrading an older database adds missing indexes via the upgrade transaction', async () => {
    await OfflineDB.closeDB();
    const previousIndexedDB = globalThis.indexedDB;

    class FakeIndex {
        constructor(keyPath, options) {
            this.keyPath = keyPath;
            this.options = options || {};
        }
    }
    class FakeStore {
        constructor(name, options = {}) {
            this.name = name;
            this.options = options;
            this.keyPath = options.keyPath;
            this.indexMap = new Map();
            this.indexNames = { contains: (name) => this.indexMap.has(name) };
        }
        createIndex(name, keyPath, options) {
            this.indexMap.set(name, new FakeIndex(keyPath, options));
            return new FakeIndex(keyPath, options);
        }
    }
    class FakeUpgradeDB {
        constructor() {
            this.storeMap = new Map();
            this.objectStoreNames = { contains: (name) => this.storeMap.has(name) };
        }
        createObjectStore(name, options) {
            const store = new FakeStore(name, options);
            this.storeMap.set(name, store);
            return store;
        }
        transaction() {
            throw new Error('db.transaction() must not be called during versionchange upgrade');
        }
    }

    try {
        // Simulate a v2 database that predates the newer indexes.
        const db = new FakeUpgradeDB();
        const legacyProducts = new FakeStore('products', { keyPath: 'id' });
        legacyProducts.createIndex('name', 'name');
        const legacyQueue = new FakeStore('syncQueue', { keyPath: 'id' });
        legacyQueue.createIndex('status', 'status');
        db.storeMap.set('products', legacyProducts);
        db.storeMap.set('syncQueue', legacyQueue);

        const upgradeTx = { objectStore: (name) => db.storeMap.get(name) };
        const request = {
            result: db,
            transaction: upgradeTx,
            onsuccess: null,
            onerror: null,
            onupgradeneeded: null
        };
        globalThis.indexedDB = {
            open: () => {
                setTimeout(() => {
                    request.onupgradeneeded?.({ target: { result: db }, oldVersion: 2, newVersion: 3 });
                    request.onsuccess?.();
                }, 0);
                return request;
            }
        };

        const opened = await OfflineDB.openDB();
        assert.equal(opened, db);
        assert.ok(db.storeMap.get('products').indexMap.has('barcode'));
        assert.ok(db.storeMap.get('products').indexMap.has('stock'));
        assert.ok(db.storeMap.get('syncQueue').indexMap.has('clientTxId'));
        assert.ok(db.storeMap.get('syncQueue').indexMap.has('nextRetryAt'));
        assert.ok(db.storeMap.get('transactions').indexMap.has('syncStatus'));
        assert.ok(db.storeMap.get('stockMovements').indexMap.has('productId'));
        assert.ok(db.storeMap.get('meta'), 'meta store ensured');
        assert.ok(db.storeMap.get('offlineSession'), 'offlineSession store ensured');
    } finally {
        await OfflineDB.closeDB();
        if (previousIndexedDB === undefined) delete globalThis.indexedDB;
        else globalThis.indexedDB = previousIndexedDB;
    }
});
