import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { bootApp, sleep, waitFor, ROOT } from './helpers.mjs';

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

function stubPopup(window) {
    const writes = [];
    const original = window.open;
    window.open = () => ({
        document: {
            write(html) { writes.push(String(html)); },
            close() {}
        }
    });
    return {
        writes,
        restore() { window.open = original; }
    };
}

function stubDownload(window) {
    const blobs = [];
    const created = [];
    const originalCreate = globalThis.URL.createObjectURL;
    const originalRevoke = globalThis.URL.revokeObjectURL;
    const originalAnchorClick = window.HTMLAnchorElement.prototype.click;
    globalThis.URL.createObjectURL = (blob) => {
        blobs.push(blob);
        const url = `blob:test-${blobs.length}`;
        created.push(url);
        return url;
    };
    globalThis.URL.revokeObjectURL = () => {};
    window.HTMLAnchorElement.prototype.click = function () {};
    return {
        blobs,
        restore() {
            if (originalCreate === undefined) delete globalThis.URL.createObjectURL;
            else globalThis.URL.createObjectURL = originalCreate;
            if (originalRevoke === undefined) delete globalThis.URL.revokeObjectURL;
            else globalThis.URL.revokeObjectURL = originalRevoke;
            window.HTMLAnchorElement.prototype.click = originalAnchorClick;
        }
    };
}

function setValue(document, id, value) {
    const el = document.getElementById(id);
    assert.ok(el, `#${id} should exist`);
    el.value = value;
    return el;
}

function submitForm(window, form) {
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
}

test('POS: cart operations, totals, cash validation, QRIS/card payments and receipt', async () => {
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession() });
    const { window, document, app } = ctx;
    const popup = stubPopup(window);
    try {
        await waitFor(() => app.currentPage === 'pos' && document.querySelectorAll('#product-grid .product-card').length === 10, 4000);
        const pos = app.modules.pos;
        assert.ok(pos, 'pos module available');
        const money = (id) => normalize(document.getElementById(id).textContent).replace(/\s+/g, '');
        const clickNasi = () => document.querySelector('#product-grid .product-card[data-id="1"]').click();

        // Add Nasi Goreng (Rp 25.000) once.
        clickNasi();
        await waitFor(() => pos.cart.length === 1 && document.querySelectorAll('#cart-items .cart-item').length === 1);
        assert.equal(document.getElementById('cart-count').textContent, '1');
        assert.ok(money('grand-total').includes('25.000'), 'grand total should be Rp 25.000');
        assert.ok(money('subtotal').includes('25.000'));

        // Increase quantity to 2, then back to 1.
        document.querySelector('.cart-item-qty-plus').click();
        await waitFor(() => pos.cart[0].qty === 2 && document.getElementById('cart-count').textContent === '2');
        assert.ok(money('grand-total').includes('50.000'));
        document.querySelector('.cart-item-qty-minus').click();
        await waitFor(() => pos.cart[0].qty === 1);
        assert.ok(money('grand-total').includes('25.000'));

        // Remove item, then add again.
        document.querySelector('.cart-item-remove').click();
        await waitFor(() => pos.cart.length === 0 && document.querySelector('.cart-empty'));
        assert.ok(money('grand-total').includes('0'));
        clickNasi();
        await waitFor(() => pos.cart.length === 1);

        // Discount Rp 5.000 -> total Rp 20.000.
        const discountType = setValue(document, 'discount-type', 'amount');
        discountType.dispatchEvent(new window.Event('change', { bubbles: true }));
        setValue(document, 'discount-value', '5000').dispatchEvent(new window.Event('input', { bubbles: true }));
        await waitFor(() => money('grand-total').includes('20.000'));
        assert.ok(money('discount-amount').includes('5.000'));

        // Insufficient cash is rejected and cart is kept.
        setValue(document, 'cash-received', '10000').dispatchEvent(new window.Event('input', { bubbles: true }));
        document.getElementById('process-payment').click();
        await waitForToast(document, /Uang tidak cukup/);
        assert.equal(pos.cart.length, 1);
        assert.equal(pos.getLastTransaction(), null);

        // Sufficient cash completes the sale.
        setValue(document, 'cash-received', '100000').dispatchEvent(new window.Event('input', { bubbles: true }));
        await waitFor(() => money('change-amount').includes('80.000'));
        document.getElementById('process-payment').click();
        await waitFor(() => pos.cart.length === 0 && pos.getLastTransaction()?.paymentMethod === 'cash', 3000);
        const cashTx = pos.getLastTransaction();
        assert.equal(cashTx.total, 20000);
        assert.equal(cashTx.paid, 100000);
        assert.equal(cashTx.change, 80000);
        assert.equal(cashTx.items.length, 1);
        assert.equal(cashTx.items[0].name, 'Nasi Goreng');
        assert.ok(document.querySelector('#cart-items .cart-empty'));
        assert.equal(popup.writes.length, 1);
        assert.match(popup.writes[0], /TOTAL/);
        assert.match(popup.writes[0], /Nasi Goreng/);

        // QRIS requires no extra fields and completes.
        clickNasi();
        await waitFor(() => pos.cart.length === 1);
        const qrisRadio = document.querySelector('input[name="payment-method"][value="qris"]');
        qrisRadio.checked = true;
        qrisRadio.dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => pos.paymentMethod === 'qris');
        assert.equal(document.getElementById('qris-fields').style.display, 'block');
        assert.equal(document.getElementById('cash-fields').style.display, 'none');
        document.getElementById('process-payment').click();
        await waitFor(() => pos.cart.length === 0 && pos.getLastTransaction()?.paymentMethod === 'qris', 3000);
        const qrisTx = pos.getLastTransaction();
        assert.equal(qrisTx.total, 25000);
        assert.equal(qrisTx.paid, 25000);
        assert.equal(qrisTx.change, 0);

        // Card payment requires a card number first.
        clickNasi();
        await waitFor(() => pos.cart.length === 1);
        const cardRadio = document.querySelector('input[name="payment-method"][value="card"]');
        cardRadio.checked = true;
        cardRadio.dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => pos.paymentMethod === 'card');
        assert.equal(document.getElementById('card-fields').style.display, 'block');
        document.getElementById('process-payment').click();
        await waitForToast(document, /Nomor kartu diperlukan/);
        assert.equal(pos.cart.length, 1);
        setValue(document, 'card-number', '4111111111111111');
        document.getElementById('process-payment').click();
        await waitFor(() => pos.cart.length === 0 && pos.getLastTransaction()?.paymentMethod === 'card', 3000);
        const cardTx = pos.getLastTransaction();
        assert.equal(cardTx.total, 25000);
        assert.equal(cardTx.paid, 25000);
        assert.equal(popup.writes.length, 3, 'each successful sale renders a receipt');

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        popup.restore();
        ctx.cleanup();
    }
});

test('POS layout, empty-cart/payment states, customer search picker and discount affix', async () => {
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession() });
    const { window, document, app } = ctx;
    const popup = stubPopup(window);
    try {
        await waitFor(() => app.currentPage === 'pos' && document.querySelectorAll('#product-grid .product-card').length === 10, 4000);
        const pos = app.modules.pos;
        const shell = document.getElementById('app-shell');

        // New POS structure: catalog on the left, transaction panel on the right.
        assert.ok(shell.classList.contains('pos-active'), 'POS workstation mode is applied to the app shell');
        const page = document.querySelector('.pos-page');
        const catalog = page.querySelector(':scope > .pos-catalog');
        const checkout = page.querySelector(':scope > .pos-checkout');
        assert.ok(catalog && checkout, 'pos-page has catalog and checkout regions');
        assert.ok(catalog.querySelector('.pos-header #pos-search-input'));
        assert.ok(catalog.querySelector('.pos-header #barcode-input'));
        assert.ok(catalog.querySelector('#category-tabs .category-btn'));
        assert.ok(catalog.querySelector('.pos-products #product-grid'));
        assert.equal(catalog.querySelector('#product-grid').closest('.pos-checkout'), null, 'catalog is not nested in checkout');
        assert.ok(checkout.querySelector('.txn-panel > .txn-header'));
        assert.ok(checkout.querySelector('.txn-panel > .txn-body'));
        assert.ok(checkout.querySelector('.txn-panel > .txn-footer'));
        assert.ok(checkout.querySelector('.txn-body #cart-items'));
        assert.ok(checkout.querySelector('.txn-body #customer-trigger'));
        assert.ok(checkout.querySelector('.txn-body #customer-menu #customer-search'));
        assert.ok(checkout.querySelector('.txn-body #discount-type'));
        assert.ok(checkout.querySelector('.txn-body #discount-value'));
        assert.ok(checkout.querySelectorAll('.txn-body .payment-option').length === 4);
        assert.ok(checkout.querySelector('.txn-footer #grand-total'));
        assert.ok(checkout.querySelector('.txn-footer #process-payment'));

        // Empty cart: pay button is disabled with a helper hint.
        const payBtn = document.getElementById('process-payment');
        assert.equal(payBtn.disabled, true);
        assert.ok(/Tambahkan produk/.test(document.getElementById('checkout-hint').textContent));

        // Adding an item enables checkout; removing all items disables it again.
        document.querySelector('#product-grid .product-card[data-id="1"]').click();
        await waitFor(() => pos.cart.length === 1);
        assert.equal(payBtn.disabled, false);
        assert.equal(document.getElementById('checkout-hint').textContent, '');
        document.querySelector('.cart-item-remove').click();
        await waitFor(() => pos.cart.length === 0);
        assert.equal(payBtn.disabled, true);

        // Discount type controls the affix and placeholder; calculations are unchanged.
        const discountType = setValue(document, 'discount-type', 'percent');
        discountType.dispatchEvent(new window.Event('change', { bubbles: true }));
        assert.equal(document.getElementById('discount-affix').textContent, '%');
        assert.equal(document.getElementById('discount-value').placeholder, 'Diskon %');
        setValue(document, 'discount-type', 'amount').dispatchEvent(new window.Event('change', { bubbles: true }));
        assert.equal(document.getElementById('discount-affix').textContent, 'Rp');
        setValue(document, 'discount-type', 'none').dispatchEvent(new window.Event('change', { bubbles: true }));

        // Customer picker: opens, filters by search, selects and stays synced with native select.
        const trigger = document.getElementById('customer-trigger');
        const menu = document.getElementById('customer-menu');
        trigger.click();
        assert.equal(menu.hidden, false);
        assert.equal(trigger.getAttribute('aria-expanded'), 'true');
        assert.equal(document.querySelectorAll('#customer-options .customer-option').length, 4, 'guest + 3 seeded customers');
        const search = document.getElementById('customer-search');
        search.value = 'siti';
        search.dispatchEvent(new window.Event('input', { bubbles: true }));
        const filteredOptions = [...document.querySelectorAll('#customer-options .customer-option')];
        assert.equal(filteredOptions.length, 2, 'guest option + matching customer');
        assert.ok(filteredOptions.some(btn => /Siti Aminah/.test(btn.textContent)));
        filteredOptions.find(btn => /Siti Aminah/.test(btn.textContent)).click();
        await waitFor(() => pos.customer?.name === 'Siti Aminah');
        assert.equal(trigger.getAttribute('aria-expanded'), 'false');
        assert.equal(menu.hidden, true);
        assert.equal(document.getElementById('customer-trigger-label').textContent, 'Siti Aminah');
        assert.equal(document.getElementById('customer-select').value, '2');
        assert.ok(trigger.classList.contains('has-customer'));

        // Native select (compatibility hook) still works.
        setValue(document, 'customer-select', '1').dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => pos.customer?.name === 'Budi Santoso');
        assert.equal(document.getElementById('customer-trigger-label').textContent, 'Budi Santoso');
        setValue(document, 'customer-select', '').dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => pos.customer === null);
        assert.equal(document.getElementById('customer-trigger-label').textContent, 'Pelanggan Umum');

        // Loading state during checkout, then return to idle after success.
        document.querySelector('#product-grid .product-card[data-id="1"]').click();
        await waitFor(() => pos.cart.length === 1);
        setValue(document, 'cash-received', '100000').dispatchEvent(new window.Event('input', { bubbles: true }));
        const originalCreate = pos.api.createTransaction;
        let finishTransaction;
        pos.api.createTransaction = (transaction) => new Promise((resolve) => {
            finishTransaction = () => resolve({ success: true, transaction });
        });
        payBtn.click();
        await waitFor(() => pos.processing === true && typeof finishTransaction === 'function');
        assert.equal(payBtn.disabled, true);
        assert.equal(payBtn.getAttribute('aria-busy'), 'true');
        assert.ok(payBtn.classList.contains('is-loading'));
        assert.equal(payBtn.querySelector('.pay-label').textContent, 'Memproses...');
        // Second click while processing must be ignored.
        finishTransaction();
        await waitFor(() => pos.processing === false && pos.cart.length === 0);
        assert.equal(payBtn.disabled, true);
        assert.equal(payBtn.getAttribute('aria-busy'), 'false');
        assert.equal(payBtn.classList.contains('is-loading'), false);
        assert.equal(payBtn.querySelector('.pay-label').textContent, 'Bayar Sekarang');
        pos.api.createTransaction = originalCreate;

        // Leaving POS removes workstation mode; navigating back restores it.
        const router = app.modules.router;
        await app.loadPage('dashboard', []);
        assert.equal(shell.classList.contains('pos-active'), false);
        assert.ok(document.getElementById('main-content').querySelector('.dashboard-page, .dashboard-container, #dashboard-page, [data-page="dashboard"]') || app.currentPage === 'dashboard');
        await app.loadPage('pos', []);
        await waitFor(() => app.currentPage === 'pos');
        assert.equal(shell.classList.contains('pos-active'), true);
        void router;

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        popup.restore();
        ctx.cleanup();
    }
});

test('inventory: search/filter, product CRUD, categories, units, customers and suppliers', async () => {
    const ctx = await bootApp({ hash: '#/inventory', localStorage: adminSession() });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => app.currentPage === 'inventory' && document.querySelectorAll('#product-table-body tr').length === 10, 4000);
        const inv = app.modules.inventory;
        const rows = () => document.querySelectorAll('#product-table-body tr').length;

        // Search.
        const search = document.getElementById('product-search');
        search.value = 'nasi';
        search.dispatchEvent(new window.Event('input', { bubbles: true }));
        await waitFor(() => rows() === 2);
        search.value = '';
        search.dispatchEvent(new window.Event('input', { bubbles: true }));
        await waitFor(() => rows() === 10);

        // Category filter.
        const categoryFilter = document.getElementById('category-filter');
        categoryFilter.value = 'minuman';
        categoryFilter.dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => rows() === 3);
        assert.ok([...document.querySelectorAll('#product-table-body tr')].every(tr => /Minuman/.test(tr.textContent)));
        categoryFilter.value = '';
        categoryFilter.dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => rows() === 10);

        // Add a product whose name contains HTML; it must be rendered escaped.
        const xssName = '<img src=x onerror="window.__xss=1">Nasi Uji';
        document.getElementById('add-product-btn').click();
        await waitFor(() => document.getElementById('product-modal').classList.contains('open'));
        assert.ok(document.getElementById('product-category').querySelector('option[value="makanan"]'));
        assert.ok(document.getElementById('product-unit').querySelector('option[value="porsi"]'));
        setValue(document, 'product-name', xssName);
        setValue(document, 'product-category', 'makanan');
        setValue(document, 'product-unit', 'porsi');
        setValue(document, 'product-purchase-price', '8000');
        setValue(document, 'product-sell-price', '12000');
        setValue(document, 'product-stock', '7');
        setValue(document, 'product-min-stock', '3');
        submitForm(window, document.getElementById('product-form'));
        await waitFor(() => inv.products.length === 11 && rows() === 11, 3000);
        await waitFor(() => !document.getElementById('product-modal').classList.contains('open'));
        const tbody = document.getElementById('product-table-body');
        assert.equal(tbody.querySelector('img'), null, 'product name must not inject elements');
        assert.equal(window.__xss, undefined);
        assert.ok(tbody.textContent.includes(xssName));
        assert.ok(tbody.innerHTML.includes('&lt;img'));
        await waitForToast(document, /Produk ditambahkan/);

        // Edit existing product #1.
        tbody.querySelector('.btn-edit[data-id="1"]').click();
        await waitFor(() => document.getElementById('product-modal').classList.contains('open'));
        assert.equal(document.getElementById('product-name').value, 'Nasi Goreng');
        setValue(document, 'product-name', 'Nasi Goreng Spesial');
        submitForm(window, document.getElementById('product-form'));
        await waitFor(() => inv.products.find(p => p.id === '1')?.name === 'Nasi Goreng Spesial', 3000);
        await waitFor(() => document.getElementById('product-table-body').textContent.includes('Nasi Goreng Spesial'));
        await waitFor(() => !document.getElementById('product-modal').classList.contains('open'));

        // Categories tab: add category.
        document.querySelector('.inventory-page .tabs .tab-btn[data-tab="categories"]').click();
        await waitFor(() => document.getElementById('tab-categories').classList.contains('active'));
        assert.equal(document.querySelectorAll('#category-table-body tr').length, 3);
        document.getElementById('add-category-btn').click();
        await waitFor(() => document.getElementById('category-form'));
        await sleep(25);
        setValue(document, 'category-name', 'Frozen Food');
        submitForm(window, document.getElementById('category-form'));
        await waitFor(() => document.querySelectorAll('#category-table-body tr').length === 4 &&
            document.getElementById('category-table-body').textContent.includes('Frozen Food'), 3000);
        assert.ok(inv.categories.some(c => c.name === 'Frozen Food'));
        await waitFor(() => !document.getElementById('category-form'), 2000);

        // Units tab: add and edit unit.
        document.querySelector('.inventory-page .tabs .tab-btn[data-tab="units"]').click();
        await waitFor(() => document.getElementById('tab-units').classList.contains('active'));
        assert.equal(document.querySelectorAll('#units-table-body tr').length, 6);
        document.getElementById('add-unit-btn').click();
        await waitFor(() => document.getElementById('unit-form'));
        await sleep(25);
        setValue(document, 'unit-code', 'box');
        setValue(document, 'unit-name', 'Box');
        submitForm(window, document.getElementById('unit-form'));
        await waitFor(() => document.querySelectorAll('#units-table-body tr').length === 7 &&
            document.getElementById('units-table-body').textContent.includes('Box'), 3000);
        assert.ok(inv.units.some(u => u.id === 'box' && u.name === 'Box'));
        // Adding the same code again is rejected.
        document.getElementById('add-unit-btn').click();
        await waitFor(() => document.getElementById('unit-form'));
        await sleep(25);
        setValue(document, 'unit-code', 'box');
        setValue(document, 'unit-name', 'Box Duplikat');
        submitForm(window, document.getElementById('unit-form'));
        await waitForToast(document, /Kode satuan sudah digunakan/);
        assert.equal(document.querySelectorAll('#units-table-body tr').length, 7);
        app.modules.modal.closeAll();
        await waitFor(() => !document.getElementById('unit-form'), 2000);
        // Edit the box unit name.
        document.querySelector('#units-table-body .btn-edit-unit[data-id="box"]').click();
        await waitFor(() => document.getElementById('unit-form'));
        await sleep(25);
        assert.equal(document.getElementById('unit-code').value, 'box');
        assert.equal(document.getElementById('unit-code').readOnly, true);
        setValue(document, 'unit-name', 'Dus');
        submitForm(window, document.getElementById('unit-form'));
        await waitFor(() => inv.units.find(u => u.id === 'box')?.name === 'Dus', 3000);
        await waitFor(() => document.getElementById('units-table-body').textContent.includes('Dus'));
        await waitFor(() => !document.getElementById('unit-form'), 2000);

        // Customers: list, add (with escaping), edit modal open.
        window.location.hash = '#/customers';
        await waitFor(() => app.currentPage === 'customers' && document.querySelectorAll('#customers-table-body tr').length === 3, 4000);
        document.getElementById('add-customer-btn').click();
        await waitFor(() => document.getElementById('customer-modal').classList.contains('open'));
        setValue(document, 'customer-name', '<b>Budi</b> Uji');
        setValue(document, 'customer-phone', '08123456789');
        submitForm(window, document.getElementById('customer-form'));
        await waitFor(() => document.querySelectorAll('#customers-table-body tr').length === 4, 3000);
        await waitFor(() => !document.getElementById('customer-modal').classList.contains('open'));
        const customerBody = document.getElementById('customers-table-body');
        assert.equal(customerBody.querySelector('b'), null, 'customer name must be escaped');
        assert.ok(customerBody.textContent.includes('<b>Budi</b> Uji'));
        assert.ok(inv.customers.some(c => c.name === '<b>Budi</b> Uji'));
        await waitForToast(document, /Pelanggan ditambahkan/);

        // Suppliers: list and add.
        window.location.hash = '#/suppliers';
        await waitFor(() => app.currentPage === 'suppliers' && document.querySelectorAll('#suppliers-table-body tr').length === 2, 4000);
        document.getElementById('add-supplier-btn').click();
        await waitFor(() => document.getElementById('supplier-modal').classList.contains('open'));
        setValue(document, 'supplier-name', 'CV Sumber Uji');
        setValue(document, 'supplier-phone', '021555123');
        submitForm(window, document.getElementById('supplier-form'));
        await waitFor(() => document.querySelectorAll('#suppliers-table-body tr').length === 3, 3000);
        await waitFor(() => !document.getElementById('supplier-modal').classList.contains('open'));
        assert.ok(document.getElementById('suppliers-table-body').textContent.includes('CV Sumber Uji'));
        assert.ok(inv.suppliers.some(s => s.name === 'CV Sumber Uji'));
        await waitForToast(document, /Supplier ditambahkan/);

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        ctx.cleanup();
    }
});

test('stock opname: empty state, new session, count variance, save draft, complete and export variance', async () => {
    const ctx = await bootApp({ hash: '#/stock-opname', localStorage: adminSession() });
    const { window, document, app } = ctx;
    const download = stubDownload(window);
    try {
        await waitFor(() => app.currentPage === 'stock-opname' && document.querySelectorAll('#session-list tr').length === 2, 4000);
        const so = app.modules.stockOpname;
        assert.ok(document.getElementById('opname-items-table'), 'items table must remain in the DOM');
        assert.match(document.getElementById('opname-items-body').textContent, /Belum Ada Sesi Stock Opname/);

        // Start new session.
        document.getElementById('new-opname-btn').click();
        await waitFor(() => so.currentSession?.status === 'draft' && document.querySelectorAll('#opname-items-body tr').length === 10, 3000);
        assert.equal(document.getElementById('save-draft-btn').style.display, '');
        assert.equal(document.getElementById('complete-opname-btn').style.display, '');
        assert.equal(document.getElementById('export-variance-btn').style.display, '');
        assert.equal(document.querySelectorAll('#opname-items-body .counted-input').length, 10);

        // Counted stock vs system stock => variance is counted - system.
        // Read the actual system stock from the DOM (it may differ from 50 if
        // prior tests in the same process deducted stock through the API).
        const systemStockCell = document.querySelector('#opname-items-body tr[data-id="1"] td:nth-child(4)');
        const systemStock = parseInt(String(systemStockCell?.textContent || '0').replace(/[^\d]/g, ''), 10) || 0;
        const countedVal = Math.max(0, systemStock - 2);
        const counted = document.querySelector('.counted-input[data-id="1"]');
        counted.value = String(countedVal);
        counted.dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => {
            const varianceText = document.querySelector('#opname-items-body tr[data-id="1"] .opname-variance-cell')?.textContent || '';
            const inputValue = document.querySelector('.counted-input[data-id="1"]')?.value;
            return varianceText.includes(String(countedVal - systemStock)) && inputValue === String(countedVal);
        }, 3000);
        assert.match(normalize(document.getElementById('opname-summary').textContent), /Sudah Dihitung 1/);

        // Save draft.
        const sessionId = so.currentSession.id;
        document.getElementById('save-draft-btn').click();
        await waitForToast(document, /Draft disimpan/);
        await waitFor(() => document.getElementById('session-list').textContent.includes(sessionId));
        assert.equal(so.currentSession.status, 'draft');

        // Complete: uncounted items trigger a confirmation dialog.
        document.getElementById('complete-opname-btn').click();
        await waitFor(() => document.querySelector('#modal-container [data-result="confirm"]'), 2000);
        assert.match(document.getElementById('modal-container').textContent, /belum dihitung/);
        document.querySelector('#modal-container [data-result="confirm"]').click();
        await waitFor(() => so.currentSession.status === 'completed', 3000);
        await waitFor(() => document.getElementById('save-draft-btn').style.display === 'none' &&
            document.getElementById('complete-opname-btn').style.display === 'none', 2000);
        assert.equal(document.querySelector('.counted-input[data-id="1"]').readOnly, true);
        await waitForToast(document, /Stock opname selesai/);
        await waitFor(() => document.getElementById('session-list').textContent.includes(sessionId));

        // Completed session can export its variance report.
        document.getElementById('export-variance-btn').click();
        await waitFor(() => download.blobs.length === 1, 3000);
        const csv = await download.blobs[0].text();
        assert.match(csv, /Produk,Barcode,Kategori,Stok Sistem,Stok Fisik,Variansi,Satuan,Dicatat/);
        assert.match(csv, /Nasi Goreng/);
        // Verify the variance is counted - system (dynamic, since API state
        // may differ between test runs in the same process).
        const expectedVariance = countedVal - systemStock;
        assert.match(csv, new RegExp(`,${countedVal},${expectedVariance},`));
        await waitForToast(document, /Laporan variansi diekspor/);

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        download.restore();
        ctx.cleanup();
    }
});

test('reports: tabs, filters, CSV/Excel/PDF export and print', async () => {
    const ctx = await bootApp({ hash: '#/reports', localStorage: adminSession() });
    const { window, document, app } = ctx;
    const download = stubDownload(window);
    const popup = stubPopup(window);
    try {
        await waitFor(() => app.currentPage === 'reports' && document.querySelectorAll('#report-content tbody tr').length >= 5, 4000);
        const reports = app.modules.reports;
        assert.ok(document.querySelectorAll('#report-summary .summary-card').length >= 3);
        assert.equal(document.querySelectorAll('#category-filter option').length, 4, 'Semua + 3 categories');
        assert.equal(document.querySelectorAll('#user-filter option').length, 5, 'Semua + 4 users');
        assert.ok([...document.querySelectorAll('#category-filter option')].some(o => o.textContent === 'Makanan'));
        assert.match(document.title, /Laporan/);

        // Switch to the product report.
        document.querySelector('.report-tab[data-report="products"]').click();
        await waitFor(() => reports.reportType === 'products' && document.querySelectorAll('#report-content tbody tr').length === 10, 3000);
        assert.ok(document.querySelector('.report-tab[data-report="products"]').classList.contains('active'));
        assert.match(document.getElementById('report-content').textContent, /Nasi Goreng/);
        assert.ok([...document.querySelectorAll('#report-content tbody tr')].some(tr => /Nasi Goreng/.test(tr.textContent)));

        // Filters update state and re-run without breaking the page.
        const categoryFilter = document.getElementById('category-filter');
        categoryFilter.value = 'makanan';
        categoryFilter.dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => reports.filters.category === 'makanan');
        await sleep(80);
        assert.ok(document.querySelectorAll('#report-content tbody tr').length >= 1);
        categoryFilter.value = '';
        categoryFilter.dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => reports.filters.category === '');
        await waitFor(() => document.querySelectorAll('#report-content tbody tr').length === 10);

        // CSV export.
        document.getElementById('export-csv').click();
        await waitFor(() => download.blobs.length === 1, 3000);
        const bytes = new Uint8Array(await download.blobs[0].arrayBuffer());
        assert.deepEqual([...bytes.slice(0, 3)], [0xEF, 0xBB, 0xBF], 'CSV has UTF-8 BOM bytes');
        const csv = await download.blobs[0].text();
        assert.match(csv, /Produk,Kategori,Terjual,Pendapatan,HPP,Keuntungan,Margin/);
        assert.match(csv, /Nasi Goreng/);
        await waitForToast(document, /CSV/);

        // Excel export (real spreadsheet XML with actual row values).
        document.getElementById('export-excel').click();
        await waitFor(() => download.blobs.length === 2, 3000);
        const xls = await download.blobs[1].text();
        assert.match(xls, /<Workbook/);
        assert.match(xls, /<Worksheet/);
        assert.match(xls, /Nasi Goreng/);
        assert.match(xls, /Keuntungan/);
        assert.doesNotMatch(xls, /\[object Object\]/);
        await waitForToast(document, /EXCEL/);

        // PDF export opens a printable window.
        document.getElementById('export-pdf').click();
        await waitFor(() => popup.writes.length === 1, 3000);
        assert.match(popup.writes[0], /Laporan Produk/);
        assert.match(popup.writes[0], /Nasi Goreng/);
        await waitForToast(document, /PDF/);

        // Print report opens a print window with the report table.
        document.getElementById('print-report').click();
        await waitFor(() => popup.writes.length === 2, 3000);
        assert.match(popup.writes[1], /Laporan Produk/);
        assert.match(popup.writes[1], /Nasi Goreng/);

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        download.restore();
        popup.restore();
        ctx.cleanup();
    }
});

test('settings: business, tax, payment toggle, users validation/add and backup download', async () => {
    const ctx = await bootApp({ hash: '#/settings', localStorage: adminSession() });
    const { window, document, app } = ctx;
    const download = stubDownload(window);
    try {
        await waitFor(() => app.currentPage === 'settings' && document.getElementById('panel-business')?.classList.contains('active'), 4000);
        const settings = app.modules.settings;

        // Business form save.
        const nameInput = document.querySelector('#business-form input[name="name"]');
        assert.ok(nameInput?.value.length > 0);
        nameInput.value = 'Toko Uji Sejahtera';
        submitForm(window, document.getElementById('business-form'));
        await waitFor(() => app.modules.state.get('business')?.name === 'Toko Uji Sejahtera', 3000);
        await waitForToast(document, /Pengaturan bisnis disimpan/);

        // Payment methods toggle.
        document.querySelector('.settings-tab[data-tab="payments"]').click();
        await waitFor(() => document.getElementById('panel-payments').classList.contains('active'));
        const ewalletToggle = document.querySelector('.payment-method-toggle[data-id="ewallet"]');
        assert.ok(ewalletToggle);
        assert.equal(ewalletToggle.checked, false);
        ewalletToggle.checked = true;
        ewalletToggle.dispatchEvent(new window.Event('change', { bubbles: true }));
        await waitFor(() => settings.paymentMethods.find(m => m.id === 'ewallet')?.active === true, 3000);
        await waitForToast(document, /Metode pembayaran disimpan/);

        // Tax rates save.
        document.querySelector('.settings-tab[data-tab="tax"]').click();
        await waitFor(() => document.getElementById('panel-tax').classList.contains('active'));
        const firstRate = document.querySelector('#tax-form input[name="taxRate[]"]');
        assert.ok(firstRate);
        firstRate.value = '12';
        submitForm(window, document.getElementById('tax-form'));
        await waitFor(() => Number(settings.taxRates[0]?.rate) === 12, 3000);
        await waitForToast(document, /Tarif pajak disimpan/);

        // Users: list and add a new cashier.
        document.querySelector('.settings-tab[data-tab="users"]').click();
        await waitFor(() => document.querySelectorAll('#users-table-body tr').length === 4);
        document.getElementById('add-user-btn').click();
        await waitFor(() => document.getElementById('user-modal').classList.contains('open'));
        setValue(document, 'user-username', 'kasirbaru');
        setValue(document, 'settings-user-name', 'Kasir Baru');
        setValue(document, 'settings-user-email', 'kasirbaru@xynra.com');
        setValue(document, 'settings-user-role', 'cashier');
        setValue(document, 'user-password', 'rahasia1');
        setValue(document, 'user-password-confirm', 'rahasia1');
        submitForm(window, document.getElementById('user-form'));
        await waitFor(() => document.querySelectorAll('#users-table-body tr').length === 5 &&
            document.getElementById('users-table-body').textContent.includes('kasirbaru'), 3000);
        await waitFor(() => !document.getElementById('user-modal').classList.contains('open'), 2000);
        assert.ok(settings.users.some(u => u.username === 'kasirbaru' && u.role === 'cashier'));
        await waitForToast(document, /Pengguna ditambahkan/);

        // Password mismatch is rejected and does not add a user.
        document.getElementById('add-user-btn').click();
        await waitFor(() => document.getElementById('user-modal').classList.contains('open'));
        setValue(document, 'user-username', 'kasir-salah');
        setValue(document, 'settings-user-name', 'Kasir Salah');
        setValue(document, 'settings-user-role', 'cashier');
        setValue(document, 'user-password', 'rahasia1');
        setValue(document, 'user-password-confirm', 'rahasia2');
        submitForm(window, document.getElementById('user-form'));
        await waitForToast(document, /Konfirmasi password tidak cocok/);
        assert.equal(settings.users.length, 5);
        app.modules.modal.closeAll();
        await sleep(30);

        // Backup downloads a JSON snapshot.
        document.querySelector('.settings-tab[data-tab="backup"]').click();
        await waitFor(() => document.getElementById('panel-backup').classList.contains('active'));
        document.getElementById('backup-btn').click();
        await waitFor(() => download.blobs.length === 1, 3000);
        const backup = JSON.parse(await download.blobs[0].text());
        assert.equal(backup.business.name, 'Toko Uji Sejahtera');
        assert.ok(backup.exportDate);
        assert.ok(Array.isArray(backup.users) && backup.users.some(u => u.username === 'kasirbaru'));
        await waitForToast(document, /Backup data berhasil/);

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        download.restore();
        ctx.cleanup();
    }
});

test('responsive layout: mobile drawer opens/closes/navigates, desktop sidebar collapses, CSS guardrails', async () => {
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession() });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => app.currentPage === 'pos' && document.querySelectorAll('#product-grid .product-card').length === 10, 4000);
        const appShell = document.getElementById('app-shell');
        const overlay = document.getElementById('sidebar-overlay');
        const toggle = document.getElementById('menu-toggle');
        assert.equal(appShell.classList.contains('pos-active'), true, 'POS mode applied on POS page');

        // Mobile: drawer opens, overlay closes it, nav click closes it and navigates.
        Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 375 });
        toggle.click();
        await waitFor(() => appShell.classList.contains('sidebar-open'));
        assert.ok(overlay.classList.contains('visible'));
        assert.equal(overlay.getAttribute('aria-hidden'), 'false');
        assert.equal(toggle.getAttribute('aria-expanded'), 'true');

        overlay.click();
        await waitFor(() => !appShell.classList.contains('sidebar-open'));
        assert.equal(overlay.classList.contains('visible'), false);
        assert.equal(overlay.getAttribute('aria-hidden'), 'true');
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');

        toggle.click();
        await waitFor(() => appShell.classList.contains('sidebar-open'));
        document.querySelector('.nav-link[data-page="dashboard"]').click();
        await waitFor(() => window.location.hash === '#/dashboard' && app.currentPage === 'dashboard', 4000);
        assert.equal(appShell.classList.contains('sidebar-open'), false);
        assert.equal(overlay.classList.contains('visible'), false);
        assert.equal(appShell.classList.contains('pos-active'), false, 'POS mode removed after navigation');

        // Desktop: toggle collapses/expands the sidebar instead of opening a drawer.
        Object.defineProperty(window, 'innerWidth', { configurable: true, writable: true, value: 1280 });
        toggle.click();
        assert.equal(appShell.classList.contains('sidebar-collapsed'), true);
        assert.equal(appShell.classList.contains('sidebar-open'), false);
        assert.equal(toggle.getAttribute('aria-expanded'), 'true');
        toggle.click();
        assert.equal(appShell.classList.contains('sidebar-collapsed'), false);
        assert.equal(toggle.getAttribute('aria-expanded'), 'false');

        // CSS/HTML guardrails: viewport meta, media queries, drawer transforms, overlay, touch targets, no horizontal overflow.
        const indexHtml = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
        const responsiveCss = fs.readFileSync(path.join(ROOT, 'css', 'responsive.css'), 'utf8');
        const layoutCss = fs.readFileSync(path.join(ROOT, 'css', 'layout.css'), 'utf8');
        assert.match(indexHtml, /<meta name="viewport" content="width=device-width, initial-scale=1\.0">/);
        assert.match(responsiveCss, /@media \(max-width: 639px\)/);
        assert.match(responsiveCss, /@media \(min-width: 768px\) and \(max-width: 1023px\)/);
        assert.match(responsiveCss, /min-height:\s*44px/);
        assert.match(layoutCss, /@media \(max-width: 1023px\)/);
        assert.match(layoutCss, /\.app-shell\.sidebar-open \.sidebar\s*\{[^}]*transform:\s*translateX\(0\)/);
        assert.match(layoutCss, /\.sidebar-overlay\.visible\s*\{[^}]*visibility:\s*visible/);
        assert.match(layoutCss, /overflow-x:\s*hidden/);

        // POS redesign guardrails: 65/35 grid, independent scroll regions,
        // viewport-fit POS shell mode, fixed footer, no legacy sidebar rules.
        const posCss = fs.readFileSync(path.join(ROOT, 'css', 'pos.css'), 'utf8');
        assert.match(posCss, /\.pos-page\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+minmax\(320px,\s*35%\)/);
        assert.match(posCss, /\.pos-products\s*\{[^}]*overflow-y:\s*auto/);
        assert.match(posCss, /\.txn-body\s*\{[^}]*overflow-y:\s*auto/);
        assert.match(posCss, /\.txn-footer\s*\{[^}]*flex-shrink:\s*0/);
        assert.match(posCss, /\.pos-categories\s*\{[^}]*overflow-x:\s*auto/);
        assert.match(posCss, /\.btn-pay\s*\{[^}]*width:\s*100%/);
        assert.match(posCss, /\.btn-pay\.is-loading/);
        assert.match(posCss, /@media \(max-width:\s*767px\)/);
        assert.match(layoutCss, /\.app-shell\.pos-active\s*\{[^}]*height:\s*100vh/);
        assert.match(layoutCss, /\.app-shell\.pos-active\s*>\s*\.app-footer\s*\{[^}]*display:\s*none/);
        assert.doesNotMatch(posCss, /\.pos-body\s*\{/);
        assert.doesNotMatch(posCss, /\.pos-sidebar\s*\{/);
        assert.match(layoutCss, /\.app-shell \.top-bar-center\s*\{\s*display:\s*none;\s*\}/);
        assert.match(layoutCss, /\.app-shell \.top-bar \.connection-status/);
        assert.match(indexHtml, /loading-retry-btn/, 'module-load fallback watchdog present');
        const mainJs = fs.readFileSync(path.join(ROOT, 'js', 'main.js'), 'utf8');
        assert.match(mainJs, /id = 'fatal-error'/, 'startup failure overlay is top-level and visible');

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        ctx.cleanup();
    }
});

test('Notification Center: bell opens panel, tracks real events, mark read/all, delete, clear and dismiss', async () => {
    const ctx = await bootApp({ hash: '#/dashboard', localStorage: adminSession() });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => app.currentPage === 'dashboard', 4000);
        const badge = document.getElementById('notification-badge');
        const btn = document.getElementById('notifications-btn');
        const panel = document.getElementById('notification-panel');
        assert.equal(badge.style.display, 'none', 'no dummy unread badge on boot');

        btn.click();
        assert.ok(panel.classList.contains('open'));
        assert.equal(panel.getAttribute('aria-hidden'), 'false');
        assert.equal(btn.getAttribute('aria-expanded'), 'true');
        assert.match(document.getElementById('notification-panel-list').textContent, /Belum ada notifikasi/);

        // Real events registered through the existing notification manager.
        app.modules.notification.saleCompleted({ id: 'trx-notif-1', total: 25000 });
        app.modules.notification.lowStock({ id: '1', name: 'Nasi Goreng', stock: 5 });
        assert.equal(document.querySelectorAll('#notification-panel .notification-item').length, 2);
        assert.equal(badge.style.display, 'flex');
        assert.equal(badge.textContent, '2');
        assert.match(document.querySelector('#notification-panel .notification-item-time').textContent, /Stok Rendah/);

        // Same tag updates the existing row instead of duplicating it.
        app.modules.notification.lowStock({ id: '1', name: 'Nasi Goreng', stock: 4 });
        assert.equal(document.querySelectorAll('#notification-panel .notification-item').length, 2);

        // Mark one as read.
        document.querySelector('#notification-panel .mark-read-btn').click();
        assert.equal(badge.textContent, '1');
        assert.equal(document.querySelectorAll('#notification-panel .notification-item.unread').length, 1);

        // Delete one row; the remaining unread badge stays accurate.
        document.querySelector('#notification-panel .delete-notif-btn').click();
        assert.equal(document.querySelectorAll('#notification-panel .notification-item').length, 1);
        assert.equal(badge.textContent, '1');

        // Mark all as read keeps the panel open and hides the badge.
        app.addNotification({ id: 'n-info', title: 'Sinkronisasi selesai', message: 'Data tersinkron', category: 'data_sync' });
        assert.equal(badge.textContent, '2');
        document.getElementById('mark-all-read-btn').click();
        assert.equal(badge.style.display, 'none');
        assert.equal(document.querySelectorAll('#notification-panel .notification-item.unread').length, 0);
        assert.ok(panel.classList.contains('open'));

        // Clear all empties the list and keeps it open with the empty state.
        document.getElementById('clear-all-notifs-btn').click();
        assert.equal(document.querySelectorAll('#notification-panel .notification-item').length, 0);
        assert.match(document.getElementById('notification-panel-list').textContent, /Belum ada notifikasi/);

        // Clear leaves the panel open; Escape dismisses it.
        assert.ok(panel.classList.contains('open'));
        document.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        assert.equal(panel.classList.contains('open'), false);
        assert.equal(btn.getAttribute('aria-expanded'), 'false');
        // Bell reopens; outside click dismisses.
        btn.click();
        assert.ok(panel.classList.contains('open'));
        document.body.click();
        assert.equal(panel.classList.contains('open'), false);

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        ctx.cleanup();
    }
});

test('POS offline-first: queued transaction is stored locally, clears cart and confirms offline save', async () => {
    const ctx = await bootApp({ hash: '#/pos', localStorage: adminSession() });
    const { window, document, app } = ctx;
    const popup = stubPopup(window);
    try {
        await waitFor(() => app.currentPage === 'pos' && document.querySelectorAll('#product-grid .product-card').length === 10, 4000);
        const pos = app.modules.pos;

        document.querySelector('#product-grid .product-card[data-id="1"]').click();
        await waitFor(() => pos.cart.length === 1);
        setValue(document, 'cash-received', '100000').dispatchEvent(new window.Event('input', { bubbles: true }));

        // Simulate api.request's offline branch: the mutation is queued and
        // rejected with APIError(0, 'Offline - request queued', { queued: true }).
        const originalCreate = pos.api.createTransaction;
        let attempts = 0;
        pos.api.createTransaction = () => {
            attempts++;
            return Promise.reject(Object.assign(new Error('Offline - request queued'), {
                name: 'APIError',
                status: 0,
                data: { queued: true }
            }));
        };

        const payBtn = document.getElementById('process-payment');
        payBtn.click();
        await waitFor(() => pos.processing === false && pos.cart.length === 0 && attempts === 1, 3000);
        pos.api.createTransaction = originalCreate;

        assert.equal(payBtn.disabled, true);
        assert.equal(payBtn.querySelector('.pay-label').textContent, 'Bayar Sekarang');
        // Offline sales must also auto-print the receipt (auto print mode).
        assert.ok(popup.writes.length >= 1, 'offline sale auto-prints receipt');
        assert.match(popup.writes[0], /TOTAL/);
        assert.match(popup.writes[0], /Nasi Goreng/);
        const history = app.modules.state.get('transactions') || [];
        const saved = history[history.length - 1];
        assert.ok(saved && saved.status === 'completed' && saved.total > 0, 'offline sale saved locally');
        assert.equal(saved.items[0].name, 'Nasi Goreng');
        await waitForToast(document, /Transaksi tersimpan \(offline\)/);
        assert.ok(document.querySelectorAll('#toast-container .toast').length <= 3, 'toast queue stays bounded');

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        popup.restore();
        ctx.cleanup();
    }
});

test('Theme: toggle persists raw preference without state clobbering and normalizes legacy values', async () => {
    const ctx = await bootApp({ hash: '#/dashboard', localStorage: adminSession() });
    const { window, document, app } = ctx;
    try {
        await waitFor(() => app.currentPage === 'dashboard', 4000);
        const theme = app.modules.theme;
        const state = app.modules.state;

        // Theme owns xynra_theme; StateManager must never JSON-encode over it.
        assert.equal(state.persistenceKeys.includes('theme'), false);

        theme.setTheme('dark', true);
        assert.equal(window.localStorage.getItem('xynra_theme'), 'dark');
        assert.equal(document.documentElement.classList.contains('dark'), true);
        assert.equal(document.documentElement.classList.contains('light'), false);
        assert.equal(state.get('theme'), 'dark');

        // A debounced state persistence pass keeps the raw theme value intact.
        state.set('lastVisitedPage', 'dashboard');
        state.persistToStorage();
        assert.equal(window.localStorage.getItem('xynra_theme'), 'dark');
        assert.equal(theme.getResolvedTheme(), 'dark');

        // Toggle cycle: dark -> system -> light keeps storage in sync.
        theme.toggle();
        assert.equal(theme.currentTheme, 'system');
        assert.equal(window.localStorage.getItem('xynra_theme'), 'system');
        theme.toggle();
        assert.equal(theme.currentTheme, 'light');
        assert.equal(window.localStorage.getItem('xynra_theme'), 'light');
        assert.equal(document.documentElement.classList.contains('light'), true);

        // Legacy JSON-quoted values from older builds are recovered and healed.
        assert.equal(theme.constructor.normalizeTheme('"dark"'), 'dark');
        assert.equal(theme.constructor.normalizeTheme('"light"'), 'light');
        assert.equal(theme.constructor.normalizeTheme('system'), 'system');
        assert.equal(theme.constructor.normalizeTheme('bogus'), 'system');

        assert.deepEqual(unexpectedErrors(ctx), []);
    } finally {
        ctx.cleanup();
    }
});
