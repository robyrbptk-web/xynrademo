import test from 'node:test';
import assert from 'node:assert/strict';
import { callApi } from './helpers.mjs';

async function getJson(path) {
    const res = await callApi(path);
    const data = await res.json();
    return { status: res.status, data, res };
}

async function sendJson(method, path, body) {
    const res = await callApi(path, { method, body });
    const data = await res.json();
    return { status: res.status, data, res };
}

test('API mock: config and health', async () => {
    const config = await getJson('/config');
    assert.equal(config.status, 200);
    assert.ok('supabaseUrl' in config.data);
    assert.ok('supabaseAnonKey' in config.data);

    const health = await getJson('/health');
    assert.equal(health.status, 200);
    assert.equal(health.data.status, 'ok');
    assert.ok(!Number.isNaN(Date.parse(health.data.time)));
});

test('API mock: inventory master data contracts', async () => {
    const products = await getJson('/products');
    assert.equal(products.status, 200);
    assert.equal(products.data.length, 10);
    for (const p of products.data) {
        assert.ok(p.id && p.name);
        assert.equal(typeof p.price, 'number');
        assert.equal(typeof p.sellPrice, 'number');
        assert.equal(p.sellPrice, p.price);
        assert.equal(typeof p.purchasePrice, 'number');
        assert.ok(Number.isFinite(p.stock));
    }

    const categories = await getJson('/categories');
    assert.equal(categories.status, 200);
    assert.ok(categories.data.some(c => c.id === 'makanan'));
    assert.ok(categories.data.some(c => c.id === 'all'));

    const units = await getJson('/units');
    assert.equal(units.data.length, 6);
    assert.ok(units.data.every(u => u.id && u.name));

    const customers = await getJson('/customers');
    assert.equal(customers.data.length, 3);
    assert.ok(customers.data.every(c => c.id && c.name));

    const suppliers = await getJson('/suppliers');
    assert.equal(suppliers.data.length, 2);
    assert.ok(suppliers.data.every(s => s.id && s.name));
});

test('API mock: dashboard contracts', async () => {
    const stats = await getJson('/dashboard/stats');
    assert.equal(stats.status, 200);
    for (const key of ['todaySales', 'todayTransactions', 'todayCustomers', 'avgTransaction',
        'monthSales', 'monthGrowth', 'totalProducts', 'lowStockCount', 'outOfStockCount']) {
        assert.equal(typeof stats.data[key], 'number', `${key} should be numeric`);
    }
    assert.equal(stats.data.totalProducts, 10);

    const chart = await getJson('/dashboard/sales-chart');
    assert.equal(chart.status, 200);
    assert.equal(chart.data.labels.length, 7);
    assert.equal(chart.data.data.length, 7);
    assert.ok(chart.data.data.every(n => typeof n === 'number'));

    const top = await getJson('/dashboard/top-products');
    assert.equal(top.data.length, 5);
    assert.ok(top.data.every(p => p.id && p.name && typeof p.sold === 'number'));

    const low = await getJson('/dashboard/low-stock');
    assert.ok(Array.isArray(low.data));
    assert.ok(low.data.length >= 1);
    assert.ok(low.data.every(p => p.stock <= p.minStock));

    const recent = await getJson('/dashboard/recent-transactions?limit=5');
    assert.equal(recent.data.length, 5);
    assert.ok(recent.data.every(t => t.id && t.time && t.customer && typeof t.total === 'number' && t.payment));
});

test('API mock: all report endpoints + exports', async () => {
    const expectedRows = {
        sales: r => r.length >= 1 && typeof r[0].revenue === 'number',
        products: r => r.length === 10 && typeof r[0].profit === 'number',
        inventory: r => r.length === 10 && typeof r[0].value === 'number',
        customers: r => r.length === 3 && typeof r[0].totalSpent === 'number',
        payments: r => r.length === 4 && typeof r[0].percentage === 'number',
        profit: r => r.length === 3 && typeof r[0].netProfit === 'number',
        shift: r => r.length === 3 && typeof r[0].sales === 'number',
        hourly: r => r.length === 24 && typeof r[0].value === 'number'
    };
    for (const [type, check] of Object.entries(expectedRows)) {
        const { status, data } = await getJson(`/reports/${type}`);
        assert.equal(status, 200, `${type} status`);
        assert.ok(Array.isArray(data), `${type} array`);
        assert.ok(check(data), `${type} shape`);
    }

    const categories = await getJson('/reports/categories');
    assert.ok(Array.isArray(categories.data) && categories.data.length >= 3);
    const paymentMethods = await getJson('/reports/payment-methods');
    assert.deepEqual(paymentMethods.data, ['cash', 'card', 'qris', 'transfer']);

    const exportJson = await getJson('/reports/export?type=products&format=json');
    assert.equal(exportJson.status, 200);
    assert.equal(exportJson.data.type, 'products');
    assert.equal(exportJson.data.rows.length, 10);

    const csvRes = await callApi('/reports/sales/export?format=csv');
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/);
    const csv = await csvRes.text();
    assert.ok(csv.split('\n').length >= 2);
    assert.match(csv.split('\n')[0], /revenue/);
});

test('API mock: transactions CRUD and actions', async () => {
    const list = await getJson('/transactions');
    assert.equal(list.status, 200);
    assert.equal(list.data.length, 28);

    const created = await sendJson('POST', '/transactions', {
        id: 'TX-TEST-1', total: 27750, paymentMethod: 'cash', status: 'completed'
    });
    assert.equal(created.status, 201);
    assert.equal(created.data.id, 'TX-TEST-1');
    assert.equal(created.data.total, 27750);
    assert.equal(created.data.paymentMethod, 'cash');

    const voided = await sendJson('POST', '/transactions/TX-TEST-1/void', { reason: 'salah input' });
    assert.equal(voided.status, 200);
    assert.equal(voided.data.status, 'voided');
    assert.equal(voided.data.reason, 'salah input');

    const refunded = await sendJson('POST', '/transactions/TX-TEST-1/refund', { amount: 27750 });
    assert.equal(refunded.status, 200);
    assert.equal(refunded.data.status, 'refunded');

    const stats = await getJson('/transactions/stats');
    assert.equal(stats.data.total, 28);
    assert.ok(stats.data.revenue > 0);

    const notFound = await getJson('/transactions/does-not-exist');
    assert.equal(notFound.status, 404);
    assert.equal(notFound.data.error, 'Transaction not found');
});

test('API mock: settings, business, users, printers, backups', async () => {
    const business = await getJson('/business');
    assert.equal(business.status, 200);
    assert.ok(business.data.name);
    const updatedBusiness = await sendJson('PUT', '/business', { name: 'Toko Uji' });
    assert.equal(updatedBusiness.data.name, 'Toko Uji');

    const types = await getJson('/business/types');
    assert.ok(types.data.length >= 5);

    const settings = await getJson('/settings');
    assert.ok(Array.isArray(settings.data.taxRates));
    assert.ok(Array.isArray(settings.data.paymentMethods));
    assert.ok(Array.isArray(settings.data.printers));

    const taxRates = await getJson('/settings/tax-rates');
    assert.ok(taxRates.data.length >= 2);
    const taxUpdate = await sendJson('PUT', '/settings/tax-rates', { taxRates: [{ id: '1', name: 'PPN 11%', rate: 11, active: true }] });
    assert.equal(taxUpdate.data.ok, true);
    assert.equal(taxUpdate.data.taxRates.length, 1);
    const taxCreate = await sendJson('POST', '/settings/tax-rates', { name: 'Pajak Baru', rate: 5 });
    assert.equal(taxCreate.status, 201);
    assert.ok(taxCreate.data.id);
    const taxUpdateOne = await sendJson('PUT', '/settings/tax-rates/1', { rate: 12 });
    assert.equal(taxUpdateOne.data.rate, 12);

    const methods = await getJson('/settings/payment-methods');
    assert.equal(methods.data.length, 5);
    const methodsUpdate = await sendJson('PUT', '/settings/payment-methods', { methods: methods.data });
    assert.equal(methodsUpdate.data.ok, true);
    assert.equal(methodsUpdate.data.methods.length, 5);

    const printers = await getJson('/printers');
    assert.equal(printers.data.length, 2);
    const printerCreate = await sendJson('POST', '/printers', { name: 'Printer Uji', type: 'thermal' });
    assert.equal(printerCreate.status, 201);
    assert.equal(printerCreate.data.name, 'Printer Uji');
    const printerUpdate = await sendJson('PUT', '/printers/1', { name: 'Printer Ubah' });
    assert.equal(printerUpdate.data.name, 'Printer Ubah');
    const printerDelete = await sendJson('DELETE', '/printers/1');
    assert.equal(printerDelete.data.ok, true);

    const users = await getJson('/users');
    assert.equal(users.data.length, 4);
    assert.ok(users.data.some(u => u.role === 'cashier'));
    const userCreate = await sendJson('POST', '/users', { username: 'kasir3', name: 'Kasir Tiga', role: 'cashier' });
    assert.equal(userCreate.status, 201);
    assert.equal(userCreate.data.username, 'kasir3');
    const userUpdate = await sendJson('PUT', '/users/2', { name: 'Nama Baru' });
    assert.equal(userUpdate.data.name, 'Nama Baru');
    const reset = await sendJson('POST', '/users/2/reset-password', { password: 'abc123' });
    assert.equal(reset.data.ok, true);
    const userDelete = await sendJson('DELETE', '/users/2');
    assert.equal(userDelete.data.ok, true);

    const backup = await sendJson('POST', '/backup/create');
    assert.equal(backup.status, 201);
    assert.ok(backup.data.id.startsWith('backup-'));
    const backups = await getJson('/backup/list');
    assert.ok(backups.data.length >= 1);
    const download = await getJson('/backup/backup-1/download');
    assert.ok(download.data.generatedAt);
    assert.ok(Array.isArray(download.data.products));
    const restore = await sendJson('POST', '/backup/restore', {});
    assert.equal(restore.data.restored, true);
});

test('API mock: inventory, stock opname, products/categories/units/customers/suppliers mutations', async () => {
    const stock = await getJson('/inventory/stock');
    assert.equal(stock.data.length, 10);
    const stockOne = await getJson('/inventory/stock?productId=1');
    assert.equal(stockOne.data.length, 1);
    assert.equal(stockOne.data[0].productId, '1');
    const adjust = await sendJson('POST', '/inventory/adjust', { productId: '1', adjustment: -2, reason: 'rusak' });
    assert.equal(adjust.data.adjustment, -2);
    const lowStock = await getJson('/inventory/low-stock');
    assert.ok(lowStock.data.length >= 1);
    const movements = await getJson('/inventory/1/movements');
    assert.equal(movements.data.length, 2);

    const productCreate = await sendJson('POST', '/products', { name: 'Produk Baru', sellPrice: 10000, purchasePrice: 7000, stock: 5 });
    assert.equal(productCreate.status, 201);
    assert.equal(productCreate.data.name, 'Produk Baru');
    const productUpdate = await sendJson('PUT', '/products/1', { name: 'Produk Ubah' });
    assert.equal(productUpdate.data.name, 'Produk Ubah');
    const productDelete = await sendJson('DELETE', '/products/1');
    assert.equal(productDelete.data.ok, true);
    const bulk = await sendJson('PATCH', '/products/bulk', { updates: [{ id: '1' }, { id: '2' }] });
    assert.equal(bulk.data.updated, 2);

    const importForm = new FormData();
    importForm.append('file', new Blob(['name,price\nA,1000'], { type: 'text/csv' }), 'produk.csv');
    const importRes = await callApi('/products/import', { method: 'POST', body: importForm });
    assert.equal(importRes.status, 201);
    assert.equal((await importRes.json()).ok, true);

    const uploadForm = new FormData();
    uploadForm.append('file', new Blob(['x'], { type: 'image/png' }), 'logo.png');
    const uploadRes = await callApi('/upload', { method: 'POST', body: uploadForm });
    assert.equal(uploadRes.status, 201);
    assert.equal((await uploadRes.json()).ok, true);

    const catCreate = await sendJson('POST', '/categories', { name: 'Frozen' });
    assert.equal(catCreate.status, 201);
    const catUpdate = await sendJson('PUT', '/categories/makanan', { name: 'Makanan Berat' });
    assert.equal(catUpdate.data.name, 'Makanan Berat');
    const catDelete = await sendJson('DELETE', '/categories/x');
    assert.equal(catDelete.data.ok, true);

    const unitCreate = await sendJson('POST', '/units', { id: 'box', name: 'Box' });
    assert.equal(unitCreate.status, 201);
    assert.equal(unitCreate.data.id, 'box');
    const unitUpdate = await sendJson('PUT', '/units/box', { name: 'Dus' });
    assert.equal(unitUpdate.data.name, 'Dus');
    const unitDelete = await sendJson('DELETE', '/units/box');
    assert.equal(unitDelete.data.ok, true);

    const custCreate = await sendJson('POST', '/customers', { name: 'Pelanggan Baru', phone: '0812' });
    assert.equal(custCreate.status, 201);
    const custUpdate = await sendJson('PUT', '/customers/1', { name: 'Pelanggan Ubah' });
    assert.equal(custUpdate.data.name, 'Pelanggan Ubah');
    const custStats = await getJson('/customers/1/stats');
    assert.equal(custStats.data.customerId, '1');
    const custDelete = await sendJson('DELETE', '/customers/1');
    assert.equal(custDelete.data.ok, true);

    const supCreate = await sendJson('POST', '/suppliers', { name: 'Supplier Baru' });
    assert.equal(supCreate.status, 201);
    const supUpdate = await sendJson('PUT', '/suppliers/1', { name: 'Supplier Ubah' });
    assert.equal(supUpdate.data.name, 'Supplier Ubah');
    const supDelete = await sendJson('DELETE', '/suppliers/1');
    assert.equal(supDelete.data.ok, true);

    const opnameList = await getJson('/stock-opname');
    assert.ok(opnameList.data.length >= 2);
    assert.ok(opnameList.data.every(s => Array.isArray(s.items)));
    const opnameCreate = await sendJson('POST', '/stock-opname', { date: '2026-01-01', user: 'Admin', status: 'draft', items: [] });
    assert.equal(opnameCreate.status, 201);
    assert.ok(opnameCreate.data.id);
    const opnameId = opnameCreate.data.id;
    const opnameGet = await getJson(`/stock-opname/${opnameId}`);
    assert.equal(opnameGet.data.id, opnameId);
    const opnameSave = await sendJson('PUT', `/stock-opname/${opnameId}`, { status: 'draft', items: [] });
    assert.equal(opnameSave.data.ok, undefined);
    assert.equal(opnameSave.data.status, 'draft');
    const opnameComplete = await sendJson('POST', `/stock-opname/${opnameId}/complete`, { items: [] });
    assert.equal(opnameComplete.data.status, 'completed');
    assert.ok(opnameComplete.data.completedAt);
    const opnameDelete = await sendJson('DELETE', `/stock-opname/${opnameId}`);
    assert.equal(opnameDelete.data.ok, true);
});

test('API mock: search, notifications, unknown route', async () => {
    const search = await getJson('/search?q=nasi');
    assert.equal(search.status, 200);
    assert.ok(search.data.some(r => r.type === 'product' && /Nasi/i.test(r.title)));
    const emptySearch = await getJson('/search?q=');
    assert.deepEqual(emptySearch.data, []);

    const notifications = await getJson('/notifications');
    assert.equal(notifications.status, 200);
    assert.equal(notifications.data.length, 2);
    const readAll = await sendJson('PATCH', '/notifications/read-all');
    assert.equal(readAll.data.ok, true);
    const readOne = await sendJson('PATCH', '/notifications/1/read');
    assert.equal(readOne.data.ok, true);

    const missing = await getJson('/route-that-does-not-exist');
    assert.equal(missing.status, 404);
    assert.equal(missing.data.error, 'Not found');
});
