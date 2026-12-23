# Offline Architecture — XYNRA SYSTEM

Dokumen ini menjelaskan arsitektur offline-first yang dipakai XYNRA SYSTEM. Arsitektur tetap mempertahankan model aplikasi statis (ES modules + HTML/CSS) dan backend Vercel `/api`, tanpa framework build tambahan.

## 1. Prinsip Utama

1. **Local-first untuk operasional kasir**: transaksi penjualan disimpan lebih dulu ke IndexedDB lokal (`xynra_offline`), lalu dikirim ke server. Jika jaringan gagal, transaksi tetap selesai, struk tetap diterbitkan, dan mutasi masuk ke outbox durable.
2. **Server adalah sumber kebenaran untuk stok**: stok tidak pernah ditimpa dari cache lokal ke server. Penjualan dan penyesuaian stok divalidasi serta diterapkan di server; aplikasi menarik ulang master data dari server setelah sinkronisasi berhasil.
3. **Durable, bukan sekadar memori**: transaksi, antrean sinkronisasi, pergerakan stok, sesi stock opname, cache master data, dan sesi offline disimpan di IndexedDB sehingga bertahan saat browser ditutup atau di-restart.
4. **Real data only**: dashboard tidak pernah membuat angka acak/palsu. Saat API gagal, dashboard memakai snapshot terakhir atau menampilkan empty/error state.
5. **Graceful degradation**: bila IndexedDB tidak tersedia (mode privat/jsdom), `offline-db.js` memakai `DegradedDB` no-op agar aplikasi tetap bisa boot.

## 2. Lapisan Aplikasi

| Lapisan | Modul | Tanggung jawab |
|---|---|---|
| UI shell | `js/app.js`, `js/main.js`, `js/router.js` | Inisialisasi modul, routing hash, guard auth/role, layout sidebar |
| Offline storage | `js/offline-db.js` | IndexedDB v3: master cache, transaksi lokal, outbox, mutasi stok, opname, meta, sesi offline |
| API client | `js/api.js` | Fetch `/api`, cache GET ke IndexedDB, fallback cache saat offline, enqueue mutasi gagal (kecuali FormData) |
| Sync | `js/sync-manager.js` | Outbox worker, idempotency key, retry backoff, validasi server, pull master data, Background Sync |
| Connectivity | `js/connectivity.js` | Indikator header ONLINE/OFFLINE/SYNCING/SYNC ERROR/PENDING SYNC, detail error, tombol sync manual |
| Auth | `js/auth.js` | Login online, sesi offline terbatas (non-rahasia), hash password SHA-256 bersalt, logout |
| Operasional | `js/pos.js`, `js/inventory.js`, `js/stock-opname.js`, `js/transactions.js`, `js/receipt.js` | Penjualan, stok, opname, riwayat, struk |

## 3. Alur Offline-First

### 3.1 Penjualan (POS)

1. Kasir menambah produk, mengatur qty/diskon/pajak, memilih metode bayar, lalu menekan proses pembayaran.
2. Transaksi dibuat dengan:
   - `id` = UUID (`clientTxId`, juga dipakai sebagai `Idempotency-Key`),
   - `createdAt` (timestamp),
   - snapshot harga saat penjualan (`price` per item),
   - `subtotal`, `discount`, `tax`, `total`, `paymentMethod`, `paid`, `change`,
   - `syncStatus`: `pending` → `synced` / `failed`.
3. Aplikasi mencoba `POST /api/transactions`. Saat jaringan gagal, `js/api.js` menolak dengan `APIError(0, 'Offline - request queued', { queued: true, queueId })` dan mutasi sudah tersimpan di outbox IndexedDB.
4. `js/pos.js` memperlakukan error queued sebagai penjualan lokal yang berhasil:
   - upsert transaksi ke store `transactions` (status `pending`),
   - menampilkan notifikasi offline,
   - memanggil `receipt.handleAfterSale(transaction)` sehingga struk tetap dicetak/ditangani sesuai konfigurasi struk (default `auto`),
   - mengosongkan keranjang dan membebaskan state `processing` agar transaksi berikutnya bisa langsung diproses.
5. Saat koneksi kembali, `SyncManager` mengirim outbox dengan `Idempotency-Key`; setelah server mengonfirmasi, outbox dan transaksi lokal ditandai `synced` (tidak pernah dihapus sebelum konfirmasi).

### 3.2 Master Data & Stok

- Semua respons `GET /api/...` yang berhasil disimpan sebagai snapshot `meta` key `api_cache:<endpoint>` dan untuk endpoint master (`/products`, `/categories`, `/units`, `/customers`, `/suppliers`, `/settings`) juga ke object store khusus.
- Saat GET gagal karena jaringan/5xx, `js/api.js` mengembalikan snapshot terakhir dari IndexedDB.
- `SyncManager.refreshMasterData()` menarik ulang produk/kategori/unit/pelanggan/supplier dari server setelah:

  - event `online` (backend terdeteksi),
  - sinkronisasi outbox berhasil (`syncedCount > 0`),
  - tombol sync manual.

- Stok lokal hanya diubah setelah mutasi stok diterima server atau diantrikan ke outbox. Stok dari server selalu menang saat pull master data.

### 3.3 Inventory dan Stock Opname

- Modal stok (`adjustStock`) mendukung tipe `in`, `out`, dan `adjustment` (jumlah fisik), dengan validasi angka bulat dan stok keluar tidak melebihi stok tersedia.
- Setiap perubahan dicatat ke `stockMovements` (sebelum/sesudah stok, tipe, catatan, status sinkron) dan ditampilkan pada riwayat pergerakan.
- Mutasi stok offline diantrikan ke outbox (`/inventory/adjust`) dan ditandai `Menunggu Sinkron`.
- Stock opname membaca/menulis sesi ke store `stockOpname`; saat offline, sesi disimpan lokal dan antrean sinkron menangani penyimpanan/penyelesaiannya.

### 3.4 Auth Offline

- Login pertama/berikutnya saat online memverifikasi hash password (SHA-256 + salt, format `sha256$<salt>$<hex>`). Password plaintext tidak pernah disimpan; record lama dimigrasikan otomatis saat startup dan field `password` dihapus.
- Setelah login berhasil, sesi offline terbatas non-rahasia disimpan di store `offlineSession` dan di-scope ke tenant/user: `userId`, `username`, `name`, `email`, `role`, `tenantId`, `issuedAt`, `lastVerifiedAt`.
- Saat offline, `checkAuth()` hanya menerima sesi offline yang valid untuk akun/tenant tersebut dan sebelumnya pernah login sukses. Tidak ada login offline untuk user baru/tidak dikenal.
- Jika sesi offline tidak valid/kedaluwarsa, aplikasi memberi peringatan `Sesi offline tidak valid` dan membersihkan auth.
- Logout menghapus sesi offline.

### 3.5 Riwayat Transaksi

- `js/transactions.js` menggabungkan transaksi server + state lokal + IndexedDB.
- Badge sinkronisasi: `Pending Sync`, `Sync Failed`, `Synced`; filter sinkron tersedia di UI.
- Detail transaksi offline menampilkan status `Offline / Lokal` beserta `lastError` jika gagal sinkron.
- Reprint struk dan export CSV bekerja dari data lokal saat offline.

## 4. Indikator Konektivitas

Header memiliki pill status (`#connection-status`) dengan state:

- `ONLINE` — backend `/api/health` terjangkau dan tidak ada antrean bermasalah.
- `OFFLINE` — backend tidak terjangkau (probe gagal/timeout), terlepas dari `navigator.onLine`.
- `SYNCING` — sedang memproses outbox.
- `SYNC ERROR` — ada item gagal/validasi ditolak (detail error tersedia di popover).
- `PENDING SYNC` — ada item menunggu tanpa error aktif.

Fitur: badge jumlah pending, waktu sinkron terakhir (dipersist di IndexedDB `meta`), tombol sync manual, popover detail (state, pending, failed, last sync, error), tutup dengan Escape/klik luar.

## 5. Struktur Data Lokal

Lihat `DATABASE_LOCAL.md` untuk skema lengkap. Ringkasnya:

- `transactions` — transaksi lokal durable + status sinkron.
- `syncQueue` — outbox durable dengan `clientTxId` unik dan `nextRetryAt`.
- `stockMovements`, `stockOpname` — audit inventori.
- `products`, `categories`, `units`, `suppliers`, `customers`, `settings`, `paymentMethods`, `taxRates`, `printers` — cache master data.
- `meta` — snapshot GET, `lastSync`, scope tenant/user.
- `offlineSession` — sesi auth offline terbatas.

## 6. Batasan dan Penanganan Kegagalan

- `FormData` (upload file/gambar) tidak pernah di-stringify ke JSON dan tidak diantrikan offline; kegagalan jaringan mengembalikan error biasa agar pengguna bisa mencoba lagi saat online.
- IDB dapat gagal/diblokir: semua operasi cache dibungkus try/catch dan tidak menghentikan alur penjualan.
- Sinkronisasi tidak menghapus item sebelum konfirmasi server. Item gagal disimpan dengan `attempts`, `lastError`, dan `nextRetryAt`; setelah batas percobaan tercapai item tetap tersimpan berstatus `failed` dan dapat di-retry manual.
- Service Worker menyediakan fallback navigasi ke app shell/`offline.html`, dan `offline.html` menjadi tampilan cadangan.
