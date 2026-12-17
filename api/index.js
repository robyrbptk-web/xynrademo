/**
 * XYNRA SYSTEM - Vercel serverless API (mock / Supabase-ready)
 *
 * This layer provides /api/config and /api/* endpoints so the app has a
 * working backend on deployment. When Supabase is configured, swap the
 * implementations for Supabase queries. Until then these return mock data.
 *
 * Files live in /api (Vercel functions). The app calls /api/* (see js/api.js).
 */

export const config = { runtime: 'nodejs20.x' };

const MOCK_PRODUCTS = [
  { id: '1', name: 'Nasi Goreng', price: 25000, cost: 12000, category: 'makanan', stock: 50, minStock: 10, barcode: '899123456001', unit: 'porsi', taxRate: 11 },
  { id: '2', name: 'Ayam Goreng', price: 30000, cost: 15000, category: 'makanan', stock: 30, minStock: 10, barcode: '899123456002', unit: 'porsi', taxRate: 11 },
  { id: '3', name: 'Es Teh Manis', price: 5000, cost: 1500, category: 'minuman', stock: 100, minStock: 20, barcode: '899123456003', unit: 'gelas', taxRate: 11 },
  { id: '4', name: 'Es Jeruk', price: 8000, cost: 2500, category: 'minuman', stock: 80, minStock: 20, barcode: '899123456004', unit: 'gelas', taxRate: 11 },
  { id: '5', name: 'Nasi Putih', price: 5000, cost: 2000, category: 'makanan', stock: 100, minStock: 20, barcode: '899123456005', unit: 'porsi', taxRate: 11 },
  { id: '6', name: 'Soto Ayam', price: 28000, cost: 16000, category: 'makanan', stock: 25, minStock: 10, barcode: '899123456006', unit: 'porsi', taxRate: 11 },
  { id: '7', name: 'Mie Goreng', price: 22000, cost: 11000, category: 'makanan', stock: 40, minStock: 10, barcode: '899123456007', unit: 'porsi', taxRate: 11 },
  { id: '8', name: 'Jus Alpukat', price: 15000, cost: 7000, category: 'minuman', stock: 35, minStock: 10, barcode: '899123456008', unit: 'gelas', taxRate: 11 },
  { id: '9', name: 'Kerupuk', price: 3000, cost: 1200, category: 'snack', stock: 200, minStock: 50, barcode: '899123456009', unit: 'pcs', taxRate: 0 },
  { id: '10', name: 'Sambal', price: 2000, cost: 700, category: 'snack', stock: 150, minStock: 50, barcode: '899123456010', unit: 'pcs', taxRate: 0 }
];

const MOCK_CATEGORIES = [
  { id: 'all', name: 'Semua', type: 'category' },
  { id: 'makanan', name: 'Makanan', type: 'category' },
  { id: 'minuman', name: 'Minuman', type: 'category' },
  { id: 'snack', name: 'Snack', type: 'category' }
];

const MOCK_UNITS = [
  { id: '1', name: 'porsi' },
  { id: '2', name: 'gelas' },
  { id: '3', name: 'pcs' }
];

const MOCK_CUSTOMERS = [
  { id: '1', name: 'Budi Santoso', phone: '081234567890' },
  { id: '2', name: 'Siti Aminah', phone: '081298765432' }
];

const MOCK_SUPPLIERS = [
  { id: '1', name: 'Supplier Umum', phone: '081111111111' }
];

const MOCK_TRANSACTIONS = Array.from({ length: 20 }, (_, i) => ({
  id: String(1000 + i),
  created_at: new Date(Date.now() - i * 3600 * 1000).toISOString(),
  total: 25000 + i * 1000,
  subtotal: 25000,
  tax: 2750,
  discount: 0,
  payment_method: i % 2 === 0 ? 'cash' : 'qris',
  user_id: '1'
}));

function send(res, status, data) {
  res.status(status).json(data);
}

export default function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const url = (req.url || '').split('?')[0];

  // ---- Config ----
  if (url === '/api/config' && req.method === 'GET') {
    return send(res, 200, {
      supabaseUrl: process.env.SUPABASE_URL || null,
      supabaseAnonKey: process.env.SUPABASE_ANON_KEY || null
    });
  }

  // ---- Inventory ----
  if (url === '/api/products' && req.method === 'GET') return send(res, 200, MOCK_PRODUCTS);
  if (url === '/api/categories' && req.method === 'GET') return send(res, 200, MOCK_CATEGORIES);
  if (url === '/api/units' && req.method === 'GET') return send(res, 200, MOCK_UNITS);
  if (url === '/api/customers' && req.method === 'GET') return send(res, 200, MOCK_CUSTOMERS);
  if (url === '/api/suppliers' && req.method === 'GET') return send(res, 200, MOCK_SUPPLIERS);

  // ---- Dashboard ----
  if (url === '/api/dashboard/stats' && req.method === 'GET') {
    return send(res, 200, {
      todayRevenue: 2500000,
      todayTransactions: 42,
      lowStockItems: MOCK_PRODUCTS.filter(p => p.stock <= p.minStock).length,
      totalProducts: MOCK_PRODUCTS.length,
      activeUsers: 3
    });
  }
  if (url === '/api/dashboard/sales-chart' && req.method === 'GET') {
    return send(res, 200, Array.from({ length: 7 }, (_, i) => ({
      label: new Date(Date.now() - (6 - i) * 86400000).toLocaleDateString('id-ID'),
      value: 1000000 + i * 250000
    })));
  }
  if (url === '/api/dashboard/top-products' && req.method === 'GET') {
    return send(res, 200, MOCK_PRODUCTS.slice(0, 5).map(p => ({ name: p.name, qty: 10 + (p.stock % 5) })));
  }
  if (url === '/api/dashboard/low-stock' && req.method === 'GET') {
    return send(res, 200, MOCK_PRODUCTS.filter(p => p.stock <= p.minStock));
  }
  if (url === '/api/dashboard/recent-transactions' && req.method === 'GET') {
    return send(res, 200, MOCK_TRANSACTIONS.slice(0, 10));
  }

  // ---- Reports ----
  if (url.startsWith('/api/reports/sales') && req.method === 'GET') {
    return send(res, 200, MOCK_TRANSACTIONS);
  }
  if (url.startsWith('/api/reports/products') && req.method === 'GET') {
    return send(res, 200, MOCK_PRODUCTS);
  }
  if (url.startsWith('/api/reports/inventory') && req.method === 'GET') {
    return send(res, 200, MOCK_PRODUCTS);
  }
  if (url.startsWith('/api/reports/customers') && req.method === 'GET') {
    return send(res, 200, MOCK_CUSTOMERS);
  }
  if (url.startsWith('/api/reports/payments') && req.method === 'GET') {
    return send(res, 200, { cash: 10, qris: 12, card: 4, transfer: 2 });
  }
  if (url.startsWith('/api/reports/profit') && req.method === 'GET') {
    return send(res, 200, { revenue: 2500000, cogs: 1200000, profit: 1300000 });
  }
  if (url.startsWith('/api/reports/shift') && req.method === 'GET') {
    return send(res, 200, { shift: 'Pagi', transactions: 42, revenue: 2500000 });
  }
  if (url.startsWith('/api/reports/categories') && req.method === 'GET') {
    return send(res, 200, MOCK_CATEGORIES);
  }
  if (url.startsWith('/api/reports/payment-methods') && req.method === 'GET') {
    return send(res, 200, ['cash', 'qris', 'card', 'transfer']);
  }
  if (url.startsWith('/api/reports/hourly') && req.method === 'GET') {
    return send(res, 200, Array.from({ length: 24 }, (_, h) => ({ hour: h, value: 50000 + h * 10000 })));
  }

  // ---- Transactions ----
  if (url === '/api/transactions' && req.method === 'GET') {
    return send(res, 200, MOCK_TRANSACTIONS);
  }
  if (url === '/api/transactions' && req.method === 'POST') {
    return send(res, 201, { id: String(9000 + Math.floor(Math.random() * 1000)), ...req.body });
  }
  if (url === '/api/transactions/stats' && req.method === 'GET') {
    return send(res, 200, { total: MOCK_TRANSACTIONS.length, revenue: MOCK_TRANSACTIONS.reduce((s, t) => s + t.total, 0) });
  }

  // ---- Mutations (mock) ----
  if (url === '/api/products' && req.method === 'POST') {
    return send(res, 201, { id: String(Date.now()), ...req.body });
  }
  if (url.startsWith('/api/products/') && req.method === 'PUT') {
    return send(res, 200, { id: url.split('/').pop(), ...req.body });
  }
  if (url.startsWith('/api/products/') && req.method === 'DELETE') {
    return send(res, 200, { ok: true });
  }
  if (url.startsWith('/api/customers/') && req.method === 'PUT') {
    return send(res, 200, { id: url.split('/').pop(), ...req.body });
  }

  return send(res, 404, { error: 'Not found' });
}