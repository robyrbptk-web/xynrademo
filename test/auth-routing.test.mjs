import test from 'node:test';
import assert from 'node:assert/strict';
import { bootApp, loginViaForm, sleep, waitFor } from './helpers.mjs';

const IGNORED_BOOT_ERRORS = [
    '[IndexedDB] Init failed',
    '[Offline] Offline init failed',
    'ReferenceError: indexedDB is not defined'
];

function unexpectedErrors(ctx) {
    return ctx.consoleErrors.filter(line => !IGNORED_BOOT_ERRORS.some(ignored => line.includes(ignored)));
}

function adminSession() {
    return {
        xynra_token: 'token_admin_test',
        xynra_user: { id: '1', username: 'admin', name: 'Administrator', email: 'admin@xynra.com', role: 'admin', active: true }
    };
}

function seededUsers() {
    return [
        { id: '1', username: 'admin', name: 'Administrator', email: 'admin@xynra.com', role: 'admin', password: 'tauhid12', active: true },
        { id: '2', username: 'kasir', name: 'Kasir Uji', email: 'kasir@xynra.com', role: 'cashier', password: 'kasir123', active: true }
    ];
}

function lastToastText(document) {
    const toasts = document.querySelectorAll('#toast-container .toast');
    return toasts.length ? toasts[toasts.length - 1].textContent.replace(/\s+/g, ' ').trim() : '';
}

test('auth flow: guest redirect, wrong password, valid login, shell layout, logout', async () => {
    const ctx = await bootApp({ hash: '#/pos' });
    const { window, document, app } = ctx;
    try {
        // Guest hitting a protected hash lands on login without a redirect loop.
        await waitFor(() => window.location.hash === '#/login', 3000);
        await waitFor(() => document.getElementById('login-form'), 3000);
        assert.equal(app.modules.auth.isAuthenticated(), false);
        assert.equal(app.modules.auth.getCurrentUser(), null);
        assert.equal(document.getElementById('auth-layout').style.display, 'flex');
        assert.equal(document.getElementById('app-shell').style.display, 'none');
        // Loading screen must be fully hidden once startup finishes.
        await waitFor(() => document.getElementById('loading-screen').classList.contains('hidden'), 3000);
        await waitFor(() => document.getElementById('loading-screen').style.display === 'none', 3000);

        // Wrong password is rejected.
        document.getElementById('username').value = 'admin';
        document.getElementById('password').value = 'salah-total';
        document.getElementById('login-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
        await sleep(80);
        assert.equal(window.location.hash, '#/login');
        assert.equal(window.localStorage.getItem('xynra_token'), null);
        assert.equal(app.modules.auth.isAuthenticated(), false);
        assert.match(lastToastText(document), /Username atau password salah|Login gagal/);
        assert.ok(document.getElementById('login-form'));

        // Valid seeded admin login goes to POS.
        await loginViaForm(window, 'admin', 'tauhid12');
        await waitFor(() => window.location.hash === '#/pos', 3000);
        await waitFor(() => app.currentPage === 'pos' && document.querySelectorAll('#product-grid .product-card').length === 10, 4000);

        assert.ok(window.localStorage.getItem('xynra_token'));
        const storedUser = JSON.parse(window.localStorage.getItem('xynra_user'));
        assert.equal(storedUser.username, 'admin');
        assert.equal(storedUser.role, 'admin');
        assert.equal(storedUser.password, undefined, 'password must not be persisted in the session');
        assert.equal(app.modules.auth.isAuthenticated(), true);
        assert.equal(app.modules.auth.getCurrentUser().username, 'admin');
        assert.equal(document.getElementById('app-shell').style.display, 'grid');
        assert.equal(document.getElementById('auth-layout').style.display, 'none');
        assert.equal(document.getElementById('user-name').textContent, 'Administrator');
        assert.match(document.title, /Kasir \(POS\)/);

        // Admin navigation is visible except owner-only backup.
        for (const link of document.querySelectorAll('.nav-link')) {
            if (link.dataset.page === 'backup') {
                assert.equal(link.hidden, true, 'backup is owner-only');
            } else {
                assert.equal(link.hidden, false, `admin should see ${link.dataset.page}`);
            }
        }

        // Logout clears session and returns to login.
        document.getElementById('logout-btn').click();
        await waitFor(() => window.location.hash === '#/login', 3000);
        await waitFor(() => app.currentPage === null && document.getElementById('auth-layout').style.display === 'flex' && document.getElementById('login-form'), 3000);
        assert.equal(window.localStorage.getItem('xynra_token'), null);
        assert.equal(window.localStorage.getItem('xynra_user'), null);
        assert.equal(app.modules.auth.isAuthenticated(), false);
        assert.equal(document.getElementById('app-shell').style.display, 'none');
        assert.equal(document.getElementById('auth-layout').style.display, 'flex');
        assert.equal(document.querySelectorAll('#product-grid .product-card').length, 0);

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        ctx.cleanup();
    }
});

test('refresh/back-forward, 404 fallback, and render error recovery', async () => {
    const ctx = await bootApp({ hash: '#/dashboard', localStorage: adminSession() });
    const { window, document, app } = ctx;
    try {
        // Seeded session + direct protected hash renders dashboard (no login).
        await waitFor(() => app.currentPage === 'dashboard' && document.querySelectorAll('#recent-transactions tr').length > 0, 4000);
        assert.equal(window.location.hash, '#/dashboard');
        assert.equal(app.modules.auth.isAuthenticated(), true);
        assert.equal(document.getElementById('app-shell').style.display, 'grid');
        assert.equal(document.getElementById('auth-layout').style.display, 'none');
        assert.ok(document.getElementById('today-sales').textContent.trim().length > 0);
        assert.ok(document.querySelectorAll('#top-products tr').length >= 3);
        assert.ok(document.querySelectorAll('#low-stock-table tr').length >= 1);
        // Charts were created via the stubbed Chart class without unavailable markers.
        assert.equal(document.querySelectorAll('.chart-unavailable').length, 0);

        // Hash navigation between pages.
        window.location.hash = '#/inventory';
        await waitFor(() => app.currentPage === 'inventory' && document.querySelectorAll('#product-table-body tr').length === 10, 4000);

        window.location.hash = '#/customers';
        await waitFor(() => app.currentPage === 'customers' && document.querySelectorAll('#customers-table-body tr').length === 3, 4000);

        // Back button returns to previous hash/page.
        window.history.back();
        await waitFor(() => window.location.hash === '#/inventory', 3000);
        await waitFor(() => app.currentPage === 'inventory' && document.querySelectorAll('#product-table-body tr').length === 10, 4000);

        // Forward button returns to customers.
        window.history.forward();
        await waitFor(() => window.location.hash === '#/customers', 3000);
        await waitFor(() => app.currentPage === 'customers' && document.querySelectorAll('#customers-table-body tr').length === 3, 4000);

        // Unknown route shows 404 inside the shell with a working return button.
        window.location.hash = '#/route-yang-tidak-ada';
        await waitFor(() => /Halaman Tidak Ditemukan/.test(document.getElementById('main-content').textContent), 3000);
        assert.match(document.getElementById('main-content').textContent, /404/);
        assert.equal(app.currentPage, null);
        const goHome = document.getElementById('go-home-btn');
        assert.ok(goHome);
        goHome.click();
        await waitFor(() => window.location.hash === '#/dashboard', 3000);
        await waitFor(() => app.currentPage === 'dashboard', 4000);

        // Render failure produces an informative error state (never blank) and retry recovers.
        const reports = app.modules.reports;
        const originalRender = reports.render;
        reports.render = () => { throw new Error('boom-render-test'); };
        window.location.hash = '#/reports';
        await waitFor(() => /Gagal Memuat Halaman/.test(document.getElementById('main-content').textContent), 3000);
        assert.match(document.getElementById('main-content').textContent, /boom-render-test/);
        assert.ok(document.getElementById('retry-page-btn'));

        reports.render = originalRender;
        document.getElementById('retry-page-btn').click();
        await waitFor(() => app.currentPage === 'reports' && document.querySelectorAll('#report-content tbody tr').length >= 1, 4000);
        assert.match(document.getElementById('main-content').textContent, /Laporan/);

        const unexpected = unexpectedErrors(ctx).filter(line => !line.includes('boom-render-test') && !line.includes('Failed to load page reports'));
        assert.deepEqual(unexpected, []);
    } finally {
        ctx.cleanup();
    }
});

test('cashier role: default route, blocked routes, filtered navigation and quick actions', async () => {
    const ctx = await bootApp({ hash: '#/login', localStorage: { xynra_users: seededUsers().map(u => ({ ...u })) } });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => document.getElementById('login-form'), 3000);
        await loginViaForm(window, 'kasir', 'kasir123');
        await waitFor(() => window.location.hash === '#/pos', 3000);
        await waitFor(() => app.currentPage === 'pos' && document.querySelectorAll('#product-grid .product-card').length === 10, 4000);
        assert.equal(app.modules.auth.getCurrentUser().role, 'cashier');
        assert.equal(document.getElementById('user-role').textContent, 'Kasir');

        // Sidebar only exposes routes allowed for cashier.
        const visiblePages = [...document.querySelectorAll('.nav-link')].filter(l => !l.hidden).map(l => l.dataset.page).sort();
        assert.deepEqual(visiblePages, ['customers', 'pos']);
        assert.equal(document.querySelectorAll('.nav-section').length > 0, true);
        for (const link of document.querySelectorAll('.nav-link')) {
            const allowed = ['pos', 'customers'].includes(link.dataset.page);
            assert.equal(link.hidden, !allowed, `${link.dataset.page} visibility`);
        }
        const hiddenSections = [...document.querySelectorAll('.nav-section')].filter(s => s.hidden).map(s => s.querySelector('.nav-section-title')?.textContent.trim());
        assert.deepEqual(hiddenSections.sort(), ['LAPORAN & ANALITIK', 'SISTEM']);

        // Direct hash attempts to restricted pages redirect to the cashier default route.
        for (const blocked of ['#/dashboard', '#/settings', '#/users', '#/backup', '#/inventory']) {
            window.location.hash = blocked;
            await waitFor(() => window.location.hash === '#/pos', 3000);
            await waitFor(() => app.currentPage === 'pos', 4000);
            assert.match(lastToastText(document), /tidak memiliki akses/i, `toast for ${blocked}`);
        }

        // Quick actions modal is filtered too.
        document.getElementById('fab').click();
        await waitFor(() => document.querySelectorAll('.quick-action-btn').length > 0, 2000);
        const actionLabels = [...document.querySelectorAll('.quick-action-btn')].map(b => b.dataset.action).sort();
        assert.deepEqual(actionLabels, ['Penjualan Baru', 'Tambah Pelanggan']);
        app.modules.modal.closeAll();
        await sleep(250);

        // Allowed cashier routes work.
        window.location.hash = '#/customers';
        await waitFor(() => app.currentPage === 'customers' && document.querySelectorAll('#customers-table-body tr').length === 3, 4000);

        window.location.hash = '#/profile';
        await waitFor(() => window.location.hash === '#/profile' && app.currentPage === 'profile', 4000);
        assert.ok(document.getElementById('panel-profile').classList.contains('active'));
        assert.match(document.getElementById('panel-profile').textContent, /Kasir Uji/);

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        ctx.cleanup();
    }
});

test('invalid, incomplete, or unknown-role stored sessions are cleared safely', async () => {
    const cases = [
        { xynra_token: 'tok', xynra_user: 'not-json{' },
        { xynra_token: 'tok' },
        { xynra_user: JSON.stringify({ username: 'x', role: 'admin' }) },
        { xynra_token: 'tok', xynra_user: JSON.stringify({ username: 'x', role: 'superadmin' }) }
    ];
    for (const seed of cases) {
        const ctx = await bootApp({ hash: '#/inventory', localStorage: seed });
        const { window, document, app } = ctx;
        try {
            await waitFor(() => window.location.hash === '#/login' && document.getElementById('login-form'), 3000);
            assert.equal(window.localStorage.getItem('xynra_token'), null);
            assert.equal(window.localStorage.getItem('xynra_user'), null);
            assert.equal(app.modules.auth.isAuthenticated(), false);
            assert.equal(document.getElementById('app-shell').style.display, 'none');
            assert.equal(document.getElementById('auth-layout').style.display, 'flex');
            assert.equal(app.modules.router._redirectDepth || 0, 0);
            assert.deepEqual(unexpectedErrors(ctx), []);
        } finally {
            ctx.cleanup();
        }
    }
});

test('API outage: app still boots, dashboard renders fallback content, login page is usable', async () => {
    // Authenticated boot with failing API.
    const ctx = await bootApp({ hash: '#/dashboard', localStorage: adminSession(), failApi: true });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => app?.initialized === true, 4000);
        await waitFor(() => app.currentPage === 'dashboard', 4000);
        const main = document.getElementById('main-content');
        assert.ok(main.textContent.trim().length > 0);
        assert.doesNotMatch(main.textContent, /Gagal Memuat Halaman/);
        assert.ok(document.getElementById('today-sales').textContent.trim().length > 0);
        // API outage: dashboard must NOT fabricate mock data. Empty states
        // (no rows) are expected; the page still renders its structure.
        assert.ok(document.querySelectorAll('#top-products tr').length < 3, 'must not fabricate top products on API outage');
        assert.ok(document.querySelectorAll('#recent-transactions tr').length < 3, 'must not fabricate transactions on API outage');
        await waitFor(() => document.getElementById('loading-screen').classList.contains('hidden'), 3000);
        assert.equal(document.getElementById('main-content').textContent.trim().length > 0, true);

        // POS also renders fallback product data when API fails.
        window.location.hash = '#/pos';
        await waitFor(() => app.currentPage === 'pos' && document.querySelectorAll('#product-grid .product-card').length === 10, 4000);

        // Inventory falls back to mock products/categories/units.
        window.location.hash = '#/inventory';
        await waitFor(() => app.currentPage === 'inventory' && document.querySelectorAll('#product-table-body tr').length === 10, 4000);
        const outageErrors = unexpectedErrors(ctx).filter(line => !line.includes('APIError: Simulated API outage'));
        assert.deepEqual(outageErrors, []);
    } finally {
        ctx.cleanup();
    }

    // Guest boot with failing API still shows the login form.
    const guest = await bootApp({ hash: '#/login', failApi: true });
    try {
        await waitFor(() => guest.window.document.getElementById('login-form'), 3000);
        assert.equal(guest.window.location.hash, '#/login');
        assert.equal(guest.window.document.getElementById('auth-layout').style.display, 'flex');
        assert.ok(guest.app);
    } finally {
        guest.cleanup();
    }
});
