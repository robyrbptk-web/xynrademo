# Database Lokal (IndexedDB) — XYNRA SYSTEM

Penyimpanan operasional utama aplikasi offline adalah **IndexedDB** dengan:

- Nama database: **`xynra_offline`**
- Versi skema: **`3`** (`DB_VERSION = 3` di `js/offline-db.js`)
- Modul: `js/offline-db.js` (ES module, wrapper Promise di atas IndexedDB)

`localStorage` tidak dipakai sebagai database transaksi utama. `localStorage` hanya untuk preferensi ringan/legacy (mis. preferensi sidebar `xynra_sidebar_collapsed`, tema, sesi login lama yang dimigrasikan).

## 1. Prinsip

- **Durable**: data bertahan saat tab/browser ditutup dan dibuka kembali.
- **Versioned + lossless migration**: upgrade dari versi lama memakai transaksi `versionchange` (`request.transaction`) untuk menambah store/index yang belum ada tanpa menghapus data.
- **Degraded mode**: bila `indexedDB` tidak tersedia, `openDB()` mengembalikan `DegradedDB` no-op agar aplikasi tetap boot.
- **Real data**: tidak ada seeding data dummy ke IndexedDB; data berasal dari API (server source of truth) atau aksi pengguna.
- **Scoping**: `meta` menyimpan scope tenant/user (`setTenantScope`/`getTenantScope`), dan sesi offline menyimpan `tenantId`.

## 2. Object Stores dan Index

| Store | keyPath | Index | Isi |
|---|---|---|---|
| `products` | `id` | `name`, `category`, `barcode`, `stock` | Cache master produk (harga, stok dari server) |
| `categories` | `id` | `name` | Cache kategori |
| `units` | `id` | `name` | Cache unit |
| `suppliers` | `id` | `name` | Cache supplier |
| `customers` | `id` | `name`, `phone` | Cache pelanggan |
| `settings` | `key` | — | Cache pengaturan (key/value) |
| `paymentMethods` | `id` | — | Cache metode pembayaran |
| `taxRates` | `id` | — | Cache tarif pajak |
| `printers` | `id` | — | Cache printer |
| `transactions` | `id` | `createdAt`, `status`, `syncStatus`, `paymentMethod`, `date` | Transaksi lokal durable + status sinkron |
| `syncQueue` | `id` | `status`, `createdAt`, `clientTxId` (unique), `nextRetryAt` | Outbox durable mutasi offline |
| `stockMovements` | `id` | `productId`, `createdAt`, `type` | Riwayat pergerakan stok (in/out/adjustment/sale/opname) |
| `stockOpname` | `id` | `status`, `createdAt` | Sesi stock opname dan item |
| `meta` | `key` | — | Snapshot GET (`api_cache:<endpoint>`), `lastSync`, scope tenant/user |
| `offlineSession` | `id` | — | Sesi auth offline terbatas (non-rahasia) |

Index penting untuk performa query:

- `transactions.syncStatus` — filter badge sinkronisasi (`pending`/`synced`/`failed`).
- `syncQueue.status` + `syncQueue.nextRetryAt` — mengambil antrean pending dan item yang sudah jatuh tempo retry.
- `syncQueue.clientTxId` unique — mencegah duplikasi item outbox untuk transaksi yang sama.
- `stockMovements.productId` — riwayat pergerakan per produk.

## 3. Skema Record Penting

### 3.1 `transactions`

```js
{
  id: "<uuid>",                 // sama dengan clientTxId
  clientTxId: "<uuid>",
  createdAt: "ISO-8601",
  date: "ISO-8601",
  items: [{ productId, name, price, qty, subtotal }],
  subtotal, discount, tax, total,
  paymentMethod: "cash" | "card" | "qris" | "transfer" | "ewallet",
  paid, change,
  customer, user, status: "completed",
  syncStatus: "pending" | "synced" | "failed",
  lastError: null | "pesan error",
  serverId: null | "<id server>",
  syncedAt: null | "ISO-8601"
}
```

Harga di item adalah snapshot harga saat penjualan, bukan hasil hitung ulang dari master produk.

### 3.2 `syncQueue` (outbox)

```js
{
  id: "uuid-item-outbox",
  type: "create" | "update" | "delete",
  endpoint: "/transactions",
  payload: { ... },
  clientTxId: "<uuid>",         // Idempotency-Key
  status: "pending" | "synced" | "failed",
  attempts: 0,
  maxAttempts: 8,
  lastError: null | "...",
  nextRetryAt: "ISO-8601" | null,
  createdAt, updatedAt
}
```

### 3.3 `stockMovements`

```js
{
  id: "mv_...",
  productId: "1",
  type: "in" | "out" | "adjustment" | "sale" | "sale_offline" | "opname",
  quantity: 5,                  // bertanda (+/-)
  stockBefore: 50,
  stockAfter: 55,
  note: "Restock supplier",
  syncStatus: "synced" | "pending" | "failed",
  createdAt: "ISO-8601"
}
```

### 3.4 `offlineSession`

```js
{
  id: "current",
  userId, username, name, email, role, tenantId,
  issuedAt, lastVerifiedAt
}
```

Tidak berisi password, hash password, atau token rahasia.

### 3.5 `meta`

- `{ key: "api_cache:<endpoint>", value: <respons GET>, updatedAt }` — snapshot durable respons API GET.
- `{ key: "lastSync:<domain>", value: <ISO-8601> }` — waktu sinkron terakhir (mis. `transactions`).
- Scope tenant/user disimpan melalui `setTenantScope(tenantId, userId)`.

## 4. API Modul (`js/offline-db.js`)

### CRUD generik
`openDB()`, `closeDB()`, `putData()`, `bulkPutData()`, `getData()`, `getAllData()`, `getAllFromIndex()`, `deleteData()`, `clearStore()`, `countData()`, `transaction()`.

### Outbox & sinkronisasi
`enqueueSync(type, endpoint, payload, idempotencyKey, options)`, `getSyncQueue()`, `getSyncQueueByStatus(status)`, `getDueSyncItems()`, `updateSyncQueueItem(id, updates)`, `markSynced(id)`, `markFailed(id, error)`, `resetFailedToPending()`, `purgeSyncedItems(maxAgeMs)` (default 7 hari), `backoffDelay(attempt)` (1s × 2^(attempt-1), cap 64s + jitter).

### Master data & cache
`cacheMasterData(data)`, `loadCachedMasterData()`.

### Transaksi lokal
`cacheTransaction(tx)`, `getCachedTransactions()`, `getTransactionsBySyncStatus(status)`, `updateTransactionSync(id, syncStatus, serverId, error)`.

### Inventori & sesi
`cacheStockMovement(mv)`, `getStockMovements(productId)`, `cacheStockOpname(session)`, `getStockOpnameSessions()`.

### Meta & auth
`getLastSync(key)`, `setLastSync(key, value)`, `cacheOfflineSession(session)`, `getOfflineSession()`, `clearOfflineSession()`, `setTenantScope(tenantId, userId)`, `getTenantScope()`.

## 5. Migrasi & Kompatibilitas

- `onupgradeneeded` menggunakan helper `ensureStore(name, options, indexes)`:

  - Jika store sudah ada, ambil lewat `request.transaction.objectStore(name)` (transaksi upgrade yang sedang berjalan — bukan `db.transaction()` baru, yang akan melempar `InvalidStateError`).
  - Tambahkan index yang belum ada dengan cek `store.indexNames.contains(...)`.

- Upgrade dari skema v2 lama (produk belum punya index `barcode`/`stock`, `syncQueue` belum punya `clientTxId`/`nextRetryAt`, dll.) berjalan lossless dan langsung menambah index yang hilang. Perilaku ini diuji di `test/offline.test.mjs` (test "IndexedDB migration").
- `closeDB()` menutup koneksi dan mereset cache koneksi; dipakai saat cleanup test.
- Jika terjadi error IndexedDB, operasi cache dibungkus `try/catch` di pemanggil sehingga tidak memblokir transaksi kasir.

## 6. Ukuran & Retensi

- Riwayat transaksi di state memori dibatasi 200 entri terakhir (`history.slice(-200)`); salinan durable di IndexedDB tetap tersedia.
- Item outbox berstatus `synced` dapat dibersihkan dengan `purgeSyncedItems()` setelah masa retensi (default 7 hari); item `pending`/`failed` tidak pernah dihapus otomatis sebelum konfirmasi server.
- Data dapat dihapus pengguna lewat pengaturan browser (Clear site data) atau backup/restore aplikasi.
