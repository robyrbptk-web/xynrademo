/**
 * XYNRA SYSTEM - Vercel serverless API (mock / Supabase-ready)
 *
 * This layer provides /api/config and /api/* endpoints so the app has a
 * working backend on deployment. When Supabase is configured, swap the
 * implementations for Supabase queries. Until then these return mock data
 * whose shapes are aligned with the frontend modules (js/api.js consumers).
 *
 * Files live in /api (Vercel functions). The app calls /api/* (see js/api.js).
 */

export const config = { runtime: 'nodejs' };

const CATEGORY_NAMES = {
  makanan: 'Makanan',
  minuman: 'Minuman',
  snack: 'Snack'
};

const RAW_PRODUCTS = [
  { id: '1', name: 'Nasi Goreng', price: 25000, cost: 12000, category: 'makanan', stock: 50, minStock: 10, barcode: '899123456001', unit: 'porsi', taxRate: 11, description: 'Nasi goreng spesial' },
  { id: '2', name: 'Ayam Goreng', price: 30000, cost: 15000, category: 'makanan', stock: 30, minStock: 10, barcode: '899123456002', unit: 'porsi', taxRate: 11, description: 'Ayam goreng crispy' },
  { id: '3', name: 'Es Teh Manis', price: 5000, cost: 1500, category: 'minuman', stock: 100, minStock: 20, barcode: '899123456003', unit: 'gelas', taxRate: 11, description: 'Es teh manis segar' },
  { id: '4', name: 'Es Jeruk', price: 8000, cost: 2500, category: 'minuman', stock: 80, minStock: 20, barcode: '899123456004', unit: 'gelas', taxRate: 11, description: 'Es jeruk peras' },
  { id: '5', name: 'Nasi Putih', price: 5000, cost: 2000, category: 'makanan', stock: 100, minStock: 20, barcode: '899123456005', unit: 'porsi', taxRate: 11, description: 'Nasi putih hangat' },
  { id: '6', name: 'Soto Ayam', price: 28000, cost: 16000, category: 'makanan', stock: 25, minStock: 8, barcode: '899123456006', unit: 'porsi', taxRate: 11, description: 'Soto ayam kampung' },
  { id: '7', name: 'Mie Goreng', price: 22000, cost: 11000, category: 'makanan', stock: 40, minStock: 10, barcode: '899123456007', unit: 'porsi', taxRate: 11, description: 'Mie goreng spesial' },
  { id: '8', name: 'Jus Alpukat', price: 15000, cost: 7000, category: 'minuman', stock: 35, minStock: 10, barcode: '899123456008', unit: 'gelas', taxRate: 11, description: 'Jus alpukat segar' },
  { id: '9', name: 'Kerupuk', price: 3000, cost: 1200, category: 'snack', stock: 200, minStock: 50, barcode: '899123456009', unit: 'pcs', taxRate: 0, description: 'Kerupuk udang' },
  { id: '10', name: 'Sambal', price: 2000, cost: 700, category: 'snack', stock: 8, minStock: 30, barcode: '899123456010', unit: 'pcs', taxRate: 0, description: 'Sambal terasi' }
];

// Provide both field naming conventions used across POS / inventory modules.
const MOCK_PRODUCTS = RAW_PRODUCTS.map(p => ({
  ...p,
  sellPrice: p.price,
  purchasePrice: p.cost
}));

const MOCK_CATEGORIES = [
  { id: 'all', name: 'Semua', type: 'category' },
  { id: 'makanan', name: 'Makanan', type: 'category' },
  { id: 'minuman', name: 'Minuman', type: 'category' },
  { id: 'snack', name: 'Snack', type: 'category' }
];

// Units use the unit name as id so product.unit matches select option values.
const MOCK_UNITS = [
  { id: 'porsi', name: 'Porsi' },
  { id: 'gelas', name: 'Gelas' },
  { id: 'pcs', name: 'Pcs' },
  { id: 'botol', name: 'Botol' },
  { id: 'kg', name: 'Kg' },
  { id: 'liter', name: 'Liter' }
];

const MOCK_CUSTOMERS = [
  { id: '1', name: 'Budi Santoso', phone: '081234567890', email: 'budi@example.com', address: 'Jl. Merdeka No. 1, Jakarta', active: true },
  { id: '2', name: 'Siti Aminah', phone: '081298765432', email: 'siti@example.com', address: 'Jl. Sudirman No. 2, Jakarta', active: true },
  { id: '3', name: 'Ahmad Wijaya', phone: '081211112222', email: 'ahmad@example.com', address: 'Jl. Thamrin No. 3, Jakarta', active: true }
];

const MOCK_SUPPLIERS = [
  { id: '1', name: 'PT Sumber Makmur', phone: '081111111111', email: 'sales@sumbermakmur.com', address: 'Jl. Industri No. 1, Jakarta', active: true },
  { id: '2', name: 'CV Pangan Sejahtera', phone: '082222222222', email: 'order@pangansejahtera.com', address: 'Jl. Raya Bogor No. 2, Depok', active: true }
];

function pad2(n) {
  return String(n).padStart(2, '0');
}

function dateKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

const PAYMENT_CYCLE = ['cash', 'card', 'qris', 'transfer'];
const TOTAL_CYCLE = [25000, 30000, 55000, 13000, 42000, 28000, 18000, 36000];

const MOCK_TRANSACTIONS = Array.from({ length: 28 }, (_, i) => {
  const created = new Date();
  created.setDate(created.getDate() - Math.floor(i / 4));
  created.setHours(9 + (i % 11), (i * 7) % 60, 0, 0);
  const total = TOTAL_CYCLE[i % TOTAL_CYCLE.length];
  const customer = MOCK_CUSTOMERS[i % MOCK_CUSTOMERS.length];
  return {
    id: String(1000 + i),
    created_at: created.toISOString(),
    total,
    subtotal: total,
    tax: Math.round((total * 11) / 111),
    discount: 0,
    payment_method: PAYMENT_CYCLE[i % PAYMENT_CYCLE.length],
    user_id: i % 2 === 0 ? '1' : '2',
    customer_id: i % 3 === 0 ? null : customer.id,
    customer_name: i % 3 === 0 ? 'Walk-in' : customer.name,
    items_count: 1 + (i % 4),
    status: 'completed'
  };
});

// In-memory idempotency store for /transactions (best-effort, per serverless
// instance). Keyed by Idempotency-Key / clientTxId. Used to deduplicate replays
// of the same offline sale so it is never processed twice.
const IDEMPOTENCY_STORE = new Map();

function getIdempotent(key) {
  return key ? IDEMPOTENCY_STORE.get(key) : undefined;
}

function setIdempotent(key, result) {
  if (key) IDEMPOTENCY_STORE.set(key, result);
}

/**
 * Validate a transaction payload. Returns { ok: true } or { ok: false, status, error }.
 * Stock is deducted here (server is source of truth); local stock is never blindly
 * trusted. Returns the deducted product map for the caller to persist if needed.
 */
function validateAndDeductStock(payload) {
  const items = Array.isArray(payload.items) ? payload.items : [];
  const errors = [];
  const deducted = []; // { id, name, qty }

  for (const item of items) {
    const productId = String(item.id || item.productId || '');
    const qty = Math.max(1, Number(item.qty || item.quantity || 1));
    const product = MOCK_PRODUCTS.find(p => String(p.id) === productId);
    if (!product) {
      errors.push(`Produk tidak ditemukan: ${productId || item.name}`);
      continue;
    }
    if (product.stock < qty) {
      errors.push(`Stok tidak cukup untuk ${product.name} (tersedia ${product.stock}, diminta ${qty})`);
      continue;
    }
    product.stock -= qty;
    deducted.push({ id: product.id, name: product.name, qty, remaining: product.stock });
  }

  if (errors.length) {
    // Roll back any partial deduction so we never half-deduct stock.
    for (const d of deducted) {
      const product = MOCK_PRODUCTS.find(p => String(p.id) === d.id);
      if (product) product.stock += d.qty;
    }
    return { ok: false, status: 400, error: errors.join('; ') };
  }

  return { ok: true, deducted };
}

const MOCK_BUSINESS = {
  id: '1',
  name: 'XYNRA Demo',
  type: 'restaurant',
  address: 'Jl. Contoh No. 123, Jakarta',
  phone: '+62 21 1234 5678',
  email: 'demo@xynra.com',
  website: 'https://xynra.demo',
  npwp: '12.345.678.9-012.000',
  logo: null,
  currency: 'IDR',
  timezone: 'Asia/Jakarta',
  receiptHeader: 'Terima kasih telah berbelanja',
  receiptFooter: 'Terima kasih telah berbelanja di XYNRA Demo'
};

const MOCK_PRINTERS = [
  { id: '1', name: 'Thermal Printer 80mm', type: 'thermal', connection: 'usb', status: 'online' },
  { id: '2', name: 'Kitchen Display', type: 'display', connection: 'network', status: 'online' }
];

const MOCK_PAYMENT_METHODS = [
  { id: 'cash', name: 'Tunai', type: 'cash', active: true, enabled: true, config: {} },
  { id: 'card', name: 'Kartu Debit/Kredit', type: 'card', active: true, enabled: true, config: { merchantId: '', terminalId: '' } },
  { id: 'qris', name: 'QRIS', type: 'qris', active: true, enabled: true, config: { merchantId: 'MID123', qrisUrl: '' } },
  { id: 'transfer', name: 'Transfer Bank', type: 'transfer', active: true, enabled: true, config: { banks: ['BCA', 'Mandiri', 'BNI', 'BRI'] } },
  { id: 'ewallet', name: 'E-Wallet', type: 'ewallet', active: false, enabled: false, config: {} }
];

const MOCK_TAX_RATES = [
  { id: '1', name: 'PPN 11%', rate: 11, active: true, isDefault: true },
  { id: '2', name: 'Non-PPN', rate: 0, active: true, isDefault: false }
];

const MOCK_USERS = [
  { id: '1', username: 'admin', name: 'Administrator', role: 'owner', email: 'admin@xynra.com', active: true, lastLogin: '2026-01-15T10:30:00.000Z' },
  { id: '2', username: 'kasir1', name: 'Budi Santoso', role: 'cashier', email: 'budi@xynra.com', active: true, lastLogin: '2026-01-15T08:00:00.000Z' },
  { id: '3', username: 'kasir2', name: 'Siti Rahayu', role: 'cashier', email: 'siti@xynra.com', active: true, lastLogin: '2026-01-14T14:00:00.000Z' },
  { id: '4', username: 'manager1', name: 'Ahmad Wijaya', role: 'manager', email: 'ahmad@xynra.com', active: true, lastLogin: '2026-01-15T09:00:00.000Z' }
];

function buildOpnameItems(offset = 0) {
  return MOCK_PRODUCTS.slice(0, 5).map((p, idx) => {
    const countedStock = idx === 1 ? Math.max(0, p.stock - 2 - offset) : p.stock;
    return {
      productId: p.id,
      name: p.name,
      barcode: p.barcode,
      category: CATEGORY_NAMES[p.category] || p.category,
      unit: p.unit,
      systemStock: p.stock,
      countedStock: idx < 3 ? countedStock : null,
      variance: idx < 3 ? countedStock - p.stock : null,
      noted: false
    };
  });
}

const MOCK_STOCK_OPNAME = [
  {
    id: 'OPN-001',
    date: dateKey(new Date(Date.now() - 5 * 86400000)),
    user: 'Administrator',
    status: 'completed',
    createdAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    completedAt: new Date(Date.now() - 5 * 86400000).toISOString(),
    items: buildOpnameItems(1),
    variances: 1,
    totalVariance: -3
  },
  {
    id: 'OPN-002',
    date: dateKey(new Date(Date.now() - 1 * 86400000)),
    user: 'Administrator',
    status: 'draft',
    createdAt: new Date(Date.now() - 1 * 86400000).toISOString(),
    items: buildOpnameItems(0),
    variances: 1,
    totalVariance: -2
  }
];

const MOCK_BACKUPS = [
  { id: 'backup-1', name: 'xynra-backup-latest.json', createdAt: new Date().toISOString(), size: 24576 }
];

function mockDashboardStats() {
  const today = dateKey(new Date());
  const todayTx = MOCK_TRANSACTIONS.filter(t => dateKey(t.created_at) === today);
  const todaySales = todayTx.reduce((sum, t) => sum + t.total, 0);
  const monthSales = MOCK_TRANSACTIONS.reduce((sum, t) => sum + t.total, 0);
  const todayCustomers = new Set(todayTx.map(t => t.customer_id || t.customer_name)).size;
  const lowStockCount = MOCK_PRODUCTS.filter(p => p.stock > 0 && p.stock <= p.minStock).length;
  const outOfStockCount = MOCK_PRODUCTS.filter(p => p.stock === 0).length;
  return {
    todaySales,
    todayTransactions: todayTx.length,
    todayCustomers,
    avgTransaction: todayTx.length ? Math.round(todaySales / todayTx.length) : 0,
    monthSales,
    monthGrowth: 12.5,
    totalProducts: MOCK_PRODUCTS.length,
    lowStockCount,
    outOfStockCount
  };
}

function mockSalesChart() {
  const labels = [];
  const data = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const key = dateKey(d);
    labels.push(d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric' }));
    data.push(MOCK_TRANSACTIONS.filter(t => dateKey(t.created_at) === key).reduce((sum, t) => sum + t.total, 0));
  }
  return { labels, data };
}

function mockTopProducts() {
  return MOCK_PRODUCTS.slice(0, 5).map((p, i) => {
    const sold = 120 - i * 18;
    return { id: p.id, name: p.name, sold, revenue: sold * p.price };
  });
}

function mockRecentTransactions(limit = 10) {
  return MOCK_TRANSACTIONS.slice(0, limit).map(t => {
    const d = new Date(t.created_at);
    return {
      id: t.id,
      time: `${pad2(d.getHours())}:${pad2(d.getMinutes())}`,
      date: t.created_at,
      customer: t.customer_name || 'Walk-in',
      total: t.total,
      payment: t.payment_method || 'cash'
    };
  });
}

function mockSalesReport() {
  const byDate = new Map();
  for (const t of MOCK_TRANSACTIONS) {
    const key = dateKey(t.created_at);
    if (!byDate.has(key)) {
      byDate.set(key, { date: key, transactions: 0, revenue: 0, cash: 0, card: 0, qris: 0, transfer: 0 });
    }
    const row = byDate.get(key);
    row.transactions += 1;
    row.revenue += t.total;
    const method = t.payment_method in row ? t.payment_method : 'cash';
    row[method] += t.total;
  }
  return Array.from(byDate.values())
    .sort((a, b) => a.date.localeCompare(b.date))
    .map(row => ({ ...row, avg: row.transactions ? Math.round(row.revenue / row.transactions) : 0 }));
}

function mockProductReport() {
  return MOCK_PRODUCTS.map((p, i) => {
    const sold = 120 - i * 9;
    const revenue = sold * p.price;
    const cost = sold * p.cost;
    const profit = revenue - cost;
    return {
      id: p.id,
      name: p.name,
      category: CATEGORY_NAMES[p.category] || p.category,
      sold,
      revenue,
      cost,
      profit,
      margin: revenue > 0 ? Math.round((profit / revenue) * 100) : 0
    };
  });
}

function mockInventoryReport() {
  return MOCK_PRODUCTS.map(p => ({
    id: p.id,
    name: p.name,
    category: CATEGORY_NAMES[p.category] || p.category,
    stock: p.stock,
    minStock: p.minStock,
    unit: p.unit,
    value: p.stock * p.cost,
    status: p.stock === 0 ? 'OUT' : p.stock <= p.minStock ? 'LOW' : 'OK'
  }));
}

function mockCustomerReport() {
  const now = Date.now();
  return MOCK_CUSTOMERS.map((c, i) => {
    const visits = 18 + i * 9;
    const totalSpent = visits * (45000 + i * 7500);
    const lastVisit = new Date(now - (i + 1) * 86400000);
    return {
      id: c.id,
      name: c.name,
      phone: c.phone,
      visits,
      totalSpent,
      lastVisit: dateKey(lastVisit),
      avgBasket: Math.round(totalSpent / visits)
    };
  });
}

function mockPaymentReport() {
  const labels = { cash: 'Tunai', card: 'Kartu', qris: 'QRIS', transfer: 'Transfer' };
  const totals = { cash: 0, card: 0, qris: 0, transfer: 0 };
  const counts = { cash: 0, card: 0, qris: 0, transfer: 0 };
  for (const t of MOCK_TRANSACTIONS) {
    const key = t.payment_method in totals ? t.payment_method : 'cash';
    totals[key] += t.total;
    counts[key] += 1;
  }
  const grandTotal = Object.values(totals).reduce((a, b) => a + b, 0) || 1;
  return Object.keys(totals).map(key => ({
    method: labels[key],
    count: counts[key],
    amount: totals[key],
    percentage: Math.round((totals[key] / grandTotal) * 100)
  }));
}

function mockProfitReport() {
  const days = [];
  for (let i = 2; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push(dateKey(d));
  }
  return days.map((period, idx) => {
    const revenue = 850000 + idx * 175000;
    const cogs = Math.round(revenue * 0.58);
    const grossProfit = revenue - cogs;
    const expenses = 95000 + idx * 10000;
    const netProfit = grossProfit - expenses;
    return {
      period,
      revenue,
      cogs,
      grossProfit,
      expenses,
      netProfit,
      margin: revenue > 0 ? Math.round((netProfit / revenue) * 1000) / 10 : 0
    };
  });
}

function mockShiftReport() {
  return [
    { shift: 'Pagi (06:00-14:00)', user: 'Budi Santoso', opened: '06:00', closed: '14:05', sales: 2450000, transactions: 22, cash: 1200000, expectedCash: 1200000, variance: 0 },
    { shift: 'Siang (14:00-22:00)', user: 'Siti Rahayu', opened: '14:00', closed: '22:10', sales: 3180000, transactions: 27, cash: 1650000, expectedCash: 1650000, variance: 0 },
    { shift: 'Malam (22:00-06:00)', user: 'Ahmad Wijaya', opened: '22:00', closed: '06:15', sales: 1950000, transactions: 14, cash: 980000, expectedCash: 1000000, variance: -20000 }
  ];
}

function mockHourlyReport() {
  return Array.from({ length: 24 }, (_, h) => ({
    hour: h,
    value: h >= 8 && h <= 22 ? 150000 + ((h * 37500) % 500000) : 0
  }));
}

function getBody(req) {
  if (!req.body) return {};
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch (_) {
      return {};
    }
  }
  return req.body;
}

function created(req, fallbackId) {
  return { id: fallbackId || String(Date.now()), ...getBody(req) };
}

function handleSearch(path, req) {
  const url = new URL(req.url || '/', 'http://localhost');
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  if (!q) return [];
  const results = [];

  for (const p of MOCK_PRODUCTS) {
    if (p.name.toLowerCase().includes(q) || (p.barcode || '').includes(q)) {
      results.push({ type: 'product', id: p.id, title: p.name, subtitle: `Produk - Rp${p.price.toLocaleString('id-ID')}` });
    }
  }
  for (const c of MOCK_CUSTOMERS) {
    if (c.name.toLowerCase().includes(q) || (c.phone || '').includes(q)) {
      results.push({ type: 'customer', id: c.id, title: c.name, subtitle: c.phone || 'Pelanggan' });
    }
  }
  for (const t of MOCK_TRANSACTIONS) {
    if (t.id.toLowerCase().includes(q)) {
      results.push({ type: 'transaction', id: t.id, title: `Transaksi #${t.id}`, subtitle: `Rp${t.total.toLocaleString('id-ID')}` });
    }
  }
  for (const cat of MOCK_CATEGORIES) {
    if (cat.id !== 'all' && cat.name.toLowerCase().includes(q)) {
      results.push({ type: 'category', id: cat.id, title: cat.name, subtitle: 'Kategori' });
    }
  }
  return results.slice(0, 10);
}

export default function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Idempotency-Key');
  if (req.method === 'OPTIONS') return res.status(200).end();

  // Vercel passes the full URL path. Strip /api prefix if present.
  const fullUrl = req.url || '';
  const [rawPath, queryString = ''] = fullUrl.split('?');
  const path = rawPath.replace(/^\/api/, '').replace(/\/+$/, '') || '/';
  const method = String(req.method || 'GET').toUpperCase();

  function send(status, data) {
    res.status(status).json(data);
  }

  // ---- Config / Health ----
  if (path === '/config' && method === 'GET') {
    return send(200, {
      supabaseUrl: process.env.SUPABASE_URL || null,
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY || null
    });
  }
  if (path === '/health' && method === 'GET') {
    return send(200, { status: 'ok', time: new Date().toISOString() });
  }

  // ---- Inventory reads ----
  if (path === '/products' && method === 'GET') return send(200, MOCK_PRODUCTS);
  if (path === '/categories' && method === 'GET') return send(200, MOCK_CATEGORIES);
  if (path === '/units' && method === 'GET') return send(200, MOCK_UNITS);
  if (path === '/customers' && method === 'GET') return send(200, MOCK_CUSTOMERS);
  if (path === '/suppliers' && method === 'GET') return send(200, MOCK_SUPPLIERS);

  // ---- Dashboard ----
  if (path === '/dashboard/stats' && method === 'GET') return send(200, mockDashboardStats());
  if (path === '/dashboard/sales-chart' && method === 'GET') return send(200, mockSalesChart());
  if (path === '/dashboard/top-products' && method === 'GET') return send(200, mockTopProducts());
  if (path === '/dashboard/low-stock' && method === 'GET') {
    return send(200, MOCK_PRODUCTS.filter(p => p.stock <= p.minStock).map(p => ({
      id: p.id, name: p.name, stock: p.stock, minStock: p.minStock, unit: p.unit
    })));
  }
  if (path === '/dashboard/recent-transactions' && method === 'GET') {
    const url = new URL(fullUrl, 'http://localhost');
    const limit = Math.max(1, Math.min(50, parseInt(url.searchParams.get('limit') || '10', 10) || 10));
    return send(200, mockRecentTransactions(limit));
  }

  // ---- Reports ----
  if (path === '/reports/sales' && method === 'GET') return send(200, mockSalesReport());
  if (path === '/reports/products' && method === 'GET') return send(200, mockProductReport());
  if (path === '/reports/inventory' && method === 'GET') return send(200, mockInventoryReport());
  if (path === '/reports/customers' && method === 'GET') return send(200, mockCustomerReport());
  if (path === '/reports/payments' && method === 'GET') return send(200, mockPaymentReport());
  if (path === '/reports/profit' && method === 'GET') return send(200, mockProfitReport());
  if (path === '/reports/shift' && method === 'GET') return send(200, mockShiftReport());
  if (path === '/reports/categories' && method === 'GET') return send(200, MOCK_CATEGORIES);
  if (path === '/reports/payment-methods' && method === 'GET') return send(200, ['cash', 'card', 'qris', 'transfer']);
  if (path === '/reports/hourly' && method === 'GET') return send(200, mockHourlyReport());
  if (path === '/reports/export' && method === 'GET') {
    const url = new URL(fullUrl, 'http://localhost');
    const type = url.searchParams.get('type') || 'sales';
    return send(200, { type, format: url.searchParams.get('format') || 'json', rows: type === 'products' ? mockProductReport() : mockSalesReport() });
  }
  if (/^\/reports\/[^/]+\/export$/.test(path) && method === 'GET') {
    const type = path.split('/')[2];
    const url = new URL(fullUrl, 'http://localhost');
    const format = (url.searchParams.get('format') || 'csv').toLowerCase();
    const reportMap = {
      sales: mockSalesReport,
      products: mockProductReport,
      inventory: mockInventoryReport,
      customers: mockCustomerReport,
      payments: mockPaymentReport,
      profit: mockProfitReport,
      shift: mockShiftReport,
      categories: () => MOCK_CATEGORIES,
      'payment-methods': () => mockPaymentReport(),
      hourly: mockHourlyReport,
      'payment_methods': mockPaymentReport
    };
    const rows = (reportMap[type] || mockSalesReport)();
    if (format === 'json') return send(200, { type, format, rows });
    const headers = Object.keys(rows[0] || {});
    const csv = [headers.join(','), ...rows.map(r => headers.map(h => JSON.stringify(r[h] ?? '')).join(','))].join('\n');
    res.setHeader('Content-Type', format === 'csv' ? 'text/csv; charset=utf-8' : 'application/json');
    res.status(200).send(csv);
    return;
  }

  // ---- Transactions ----
  if (path === '/transactions' && method === 'GET') return send(200, MOCK_TRANSACTIONS);
  if (path === '/transactions' && method === 'POST') {
    const payload = getBody(req);

    // Idempotency: replay of the same offline sale returns the previously
    // recorded result instead of creating a duplicate / double-deducting stock.
    const idempotencyKey = req.headers['idempotency-key'] || payload.idempotencyKey || payload.clientTxId;
    const existing = getIdempotent(idempotencyKey);
    if (existing) {
      return send(200, { ...existing, idempotentReplay: true });
    }

    // Server-side validation: stock is the source of truth. Never blindly trust
    // local stock; deduct here and reject insufficient stock.
    const validation = validateAndDeductStock(payload);
    if (!validation.ok) {
      return send(validation.status, { error: validation.error });
    }

    const txId = payload.id || String(9000 + Math.floor(Math.random() * 1000));
    const result = {
      id: txId,
      created_at: new Date().toISOString(),
      payment_method: payload.paymentMethod || payload.payment_method || 'cash',
      total: payload.total ?? 0,
      status: 'completed',
      items: payload.items || [],
      deducted: validation.deducted,
      ...payload
    };
    setIdempotent(idempotencyKey, result);
    return send(201, result);
  }
  if (path === '/transactions/stats' && method === 'GET') {
    return send(200, {
      total: MOCK_TRANSACTIONS.length,
      revenue: MOCK_TRANSACTIONS.reduce((s, t) => s + t.total, 0)
    });
  }
  if (/^\/transactions\/[^/]+\/void$/.test(path) && method === 'POST') {
    return send(200, { id: path.split('/')[2], status: 'voided', reason: getBody(req).reason || null });
  }
  if (/^\/transactions\/[^/]+\/refund$/.test(path) && method === 'POST') {
    return send(200, { id: path.split('/')[2], status: 'refunded', ...getBody(req) });
  }
  if (/^\/transactions\/[^/]+$/.test(path) && method === 'GET') {
    const id = path.split('/')[2];
    const tx = MOCK_TRANSACTIONS.find(t => t.id === id);
    return tx ? send(200, tx) : send(404, { error: 'Transaction not found' });
  }

  // ---- Search / Notifications / Upload ----
  if (path === '/search' && method === 'GET') return send(200, handleSearch(path, req));
  if (path === '/notifications' && method === 'GET') {
    return send(200, [
      { id: '1', title: 'Stok Rendah', message: 'Sambal memiliki stok di bawah minimum', read: false, createdAt: new Date().toISOString() },
      { id: '2', title: 'Backup Tersedia', message: 'Backup terakhir berhasil dibuat', read: false, createdAt: new Date().toISOString() }
    ]);
  }
  if ((path === '/notifications/read-all' || /^\/notifications\/[^/]+\/read$/.test(path)) && method === 'PATCH') {
    return send(200, { ok: true });
  }
  if (path === '/upload' && method === 'POST') {
    return send(201, { url: '/assets/logo-xynra.png', ok: true });
  }

  // ---- Transactions history ----
  if (path === '/transactions/history' && method === 'GET') return send(200, MOCK_TRANSACTIONS);

  // ---- Settings / Business ----
  if (path === '/business' && method === 'GET') return send(200, MOCK_BUSINESS);
  if (path === '/business' && method === 'PUT') return send(200, { ...MOCK_BUSINESS, ...getBody(req) });
  if (path === '/business/types' && method === 'GET') {
    return send(200, [
      { id: 'restaurant', name: 'Restoran' },
      { id: 'cafe', name: 'Kafe' },
      { id: 'retail', name: 'Toko Retail' },
      { id: 'pharmacy', name: 'Apotek' },
      { id: 'bakery', name: 'Bakery' },
      { id: 'minimart', name: 'Minimart' },
      { id: 'general', name: 'Umum' }
    ]);
  }
  if (path === '/settings' && method === 'GET') {
    return send(200, {
      taxRates: MOCK_TAX_RATES,
      paymentMethods: MOCK_PAYMENT_METHODS,
      printers: MOCK_PRINTERS,
      business: MOCK_BUSINESS
    });
  }
  if (path === '/settings' && method === 'PUT') return send(200, { ok: true, ...getBody(req) });

  // Payment methods
  if (path === '/settings/payment-methods' && method === 'GET') return send(200, MOCK_PAYMENT_METHODS);
  if (path === '/settings/payment-methods' && method === 'POST') return send(201, created(req, `pm-${Date.now()}`));
  if (path === '/settings/payment-methods' && (method === 'PUT' || method === 'PATCH')) {
    const payload = getBody(req);
    const methods = Array.isArray(payload) ? payload : (Array.isArray(payload.methods) ? payload.methods : null);
    return send(200, methods ? { ok: true, methods } : { ok: true, ...payload });
  }
  if (/^\/settings\/payment-methods\/[^/]+$/.test(path) && method === 'PUT') {
    return send(200, { id: path.split('/').pop(), ...getBody(req) });
  }
  if (/^\/settings\/payment-methods\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true });

  // Tax rates
  if (path === '/settings/tax-rates' && method === 'GET') return send(200, MOCK_TAX_RATES);
  if (path === '/settings/tax-rates' && method === 'POST') return send(201, created(req, `tax-${Date.now()}`));
  if (path === '/settings/tax-rates' && (method === 'PUT' || method === 'PATCH')) {
    const payload = getBody(req);
    const taxRates = Array.isArray(payload) ? payload : (Array.isArray(payload.taxRates) ? payload.taxRates : null);
    return send(200, taxRates ? { ok: true, taxRates } : { ok: true, ...payload });
  }
  if (/^\/settings\/tax-rates\/[^/]+$/.test(path) && method === 'PUT') {
    return send(200, { id: path.split('/').pop(), ...getBody(req) });
  }
  if (/^\/settings\/tax-rates\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true });

  // Printers
  if (path === '/printers' && method === 'GET') return send(200, MOCK_PRINTERS);
  if (path === '/printers' && method === 'POST') return send(201, created(req, `printer-${Date.now()}`));
  if (/^\/printers\/[^/]+$/.test(path) && method === 'PUT') return send(200, { id: path.split('/').pop(), ...getBody(req) });
  if (/^\/printers\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true });

  // ---- Users ----
  if (path === '/users' && method === 'GET') return send(200, MOCK_USERS);
  if (path === '/users' && method === 'POST') return send(201, created(req, `USR${Date.now()}`));
  if (/^\/users\/[^/]+\/reset-password$/.test(path) && method === 'POST') {
    return send(200, { ok: true, id: path.split('/')[2], message: 'Password berhasil direset' });
  }
  if (/^\/users\/[^/]+$/.test(path) && method === 'PUT') return send(200, { id: path.split('/').pop(), ...getBody(req) });
  if (/^\/users\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true, id: path.split('/').pop() });

  // ---- Stock Opname ----
  if (path === '/stock-opname' && method === 'GET') return send(200, MOCK_STOCK_OPNAME);
  if (path === '/stock-opname' && method === 'POST') {
    const payload = getBody(req);
    return send(201, { ...payload, id: payload.id || `OPN-${Date.now()}`, items: Array.isArray(payload.items) ? payload.items : [] });
  }
  if (/^\/stock-opname\/[^/]+\/complete$/.test(path) && method === 'POST') {
    const payload = getBody(req);
    // Server is the source of truth for stock: completing a stock opname
    // applies the physical counted quantities to the authoritative product
    // stock so subsequent product syncs never revert to stale numbers.
    const items = Array.isArray(payload.items) ? payload.items : [];
    for (const item of items) {
      const counted = Number(item.countedStock);
      if (!item || item.countedStock === null || item.countedStock === undefined || !Number.isFinite(counted)) continue;
      const product = MOCK_PRODUCTS.find(p => String(p.id) === String(item.productId));
      if (product) product.stock = Math.max(0, Math.trunc(counted));
    }
    return send(200, { ...payload, id: path.split('/')[2], status: 'completed', completedAt: new Date().toISOString() });
  }
  if (/^\/stock-opname\/[^/]+$/.test(path) && method === 'GET') {
    const id = path.split('/')[2];
    const session = MOCK_STOCK_OPNAME.find(s => s.id === id) || MOCK_STOCK_OPNAME[0];
    return send(200, { ...session, id });
  }
  if (/^\/stock-opname\/[^/]+$/.test(path) && method === 'PUT') {
    const payload = getBody(req);
    return send(200, { ...payload, id: path.split('/')[2] });
  }
  if (/^\/stock-opname\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true });

  // ---- Inventory / Stock ----
  if (path === '/inventory/stock' && method === 'GET') {
    const url = new URL(fullUrl, 'http://localhost');
    const productId = url.searchParams.get('productId');
    const list = productId ? MOCK_PRODUCTS.filter(p => p.id === productId) : MOCK_PRODUCTS;
    return send(200, list.map(p => ({ productId: p.id, name: p.name, stock: p.stock, minStock: p.minStock, unit: p.unit })));
  }
  if (path === '/inventory/adjust' && method === 'POST') {
    const payload = getBody(req);
    const adjustment = Number(payload.adjustment) || 0;
    // Apply the adjustment to the server-side product record so /products,
    // /inventory/stock and dashboard low-stock counts stay authoritative.
    const product = MOCK_PRODUCTS.find(p => String(p.id) === String(payload.productId));
    if (product && Number.isFinite(adjustment)) {
      product.stock = Math.max(0, Number(product.stock || 0) + Math.trunc(adjustment));
    }
    return send(200, {
      ok: true,
      productId: payload.productId || null,
      adjustment,
      reason: payload.reason || null,
      stock: product ? product.stock : null
    });
  }
  if (path === '/inventory/low-stock' && method === 'GET') {
    return send(200, MOCK_PRODUCTS.filter(p => p.stock <= p.minStock).map(p => ({
      id: p.id, name: p.name, stock: p.stock, minStock: p.minStock, unit: p.unit
    })));
  }
  if (/^\/inventory\/[^/]+\/movements$/.test(path) && method === 'GET') {
    const productId = path.split('/')[2];
    return send(200, [
      { id: 'mv-1', productId, type: 'sale', quantity: -2, note: 'Penjualan', createdAt: new Date().toISOString() },
      { id: 'mv-2', productId, type: 'adjustment', quantity: 10, note: 'Restock', createdAt: new Date(Date.now() - 86400000).toISOString() }
    ]);
  }

  // ---- Products mutations ----
  if (path === '/products/bulk' && (method === 'PATCH' || method === 'PUT' || method === 'POST')) {
    const payload = getBody(req);
    return send(200, { ok: true, updated: Array.isArray(payload.updates) ? payload.updates.length : 0, products: MOCK_PRODUCTS });
  }
  if (path === '/products/import' && method === 'POST') return send(201, { ok: true, imported: 0 });
  if (path === '/products' && method === 'POST') return send(201, created(req, String(Date.now())));
  if (/^\/products\/[^/]+$/.test(path) && method === 'GET') {
    const id = path.split('/')[2];
    const product = MOCK_PRODUCTS.find(p => p.id === id);
    return product ? send(200, product) : send(404, { error: 'Product not found' });
  }
  if (/^\/products\/[^/]+$/.test(path) && method === 'PUT') return send(200, { id: path.split('/').pop(), ...getBody(req) });
  if (/^\/products\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true, id: path.split('/').pop() });

  // ---- Categories mutations ----
  if (path === '/categories' && method === 'POST') return send(201, created(req, `cat-${Date.now()}`));
  if (/^\/categories\/[^/]+$/.test(path) && method === 'PUT') return send(200, { id: path.split('/').pop(), ...getBody(req) });
  if (/^\/categories\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true });

  // ---- Units mutations ----
  if (path === '/units' && method === 'POST') return send(201, created(req, `unit-${Date.now()}`));
  if (/^\/units\/[^/]+$/.test(path) && method === 'PUT') return send(200, { id: path.split('/').pop(), ...getBody(req) });
  if (/^\/units\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true });

  // ---- Customers ----
  if (path === '/customers' && method === 'POST') return send(201, created(req, `CUST${Date.now()}`));
  if (/^\/customers\/[^/]+\/stats$/.test(path) && method === 'GET') {
    const id = path.split('/')[2];
    return send(200, { customerId: id, visits: 12, totalSpent: 1250000, avgBasket: 104167 });
  }
  if (/^\/customers\/[^/]+$/.test(path) && method === 'GET') {
    const id = path.split('/')[2];
    const customer = MOCK_CUSTOMERS.find(c => c.id === id);
    return customer ? send(200, customer) : send(404, { error: 'Customer not found' });
  }
  if (/^\/customers\/[^/]+$/.test(path) && method === 'PUT') return send(200, { id: path.split('/').pop(), ...getBody(req) });
  if (/^\/customers\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true, id: path.split('/').pop() });

  // ---- Suppliers ----
  if (path === '/suppliers' && method === 'POST') return send(201, created(req, `SUP${Date.now()}`));
  if (/^\/suppliers\/[^/]+$/.test(path) && method === 'PUT') return send(200, { id: path.split('/').pop(), ...getBody(req) });
  if (/^\/suppliers\/[^/]+$/.test(path) && method === 'DELETE') return send(200, { ok: true, id: path.split('/').pop() });

  // ---- Backup ----
  if (path === '/backup/create' && method === 'POST') {
    return send(201, { id: `backup-${Date.now()}`, name: `xynra-backup-${dateKey(new Date())}.json`, createdAt: new Date().toISOString(), size: 24576 });
  }
  if (path === '/backup/list' && method === 'GET') return send(200, MOCK_BACKUPS);
  if (/^\/backup\/[^/]+\/download$/.test(path) && method === 'GET') {
    return send(200, {
      generatedAt: new Date().toISOString(),
      business: MOCK_BUSINESS,
      products: MOCK_PRODUCTS,
      categories: MOCK_CATEGORIES,
      customers: MOCK_CUSTOMERS,
      suppliers: MOCK_SUPPLIERS,
      users: MOCK_USERS
    });
  }
  if (path === '/backup/restore' && method === 'POST') return send(200, { ok: true, restored: true });

  return send(404, { error: 'Not found', path, method });
}
