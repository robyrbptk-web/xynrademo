# Mekanisme Sinkronisasi — XYNRA SYSTEM

Sinkronisasi XYNRA memakai pola **durable outbox** di IndexedDB (`syncQueue`) dengan idempotency key dan validasi server. Dokumen ini menjelaskan alur tulis (push), tarik master data (pull), retry, penanganan kegagalan, dan integrasi UI.

## 1. Komponen

- `js/api.js` — cache GET durable, fallback cache, enqueue mutasi gagal ke outbox.
- `js/sync-manager.js` (`SyncManager`, tersedia sebagai `window.SyncManager` dan `app.modules.syncManager`) — worker outbox, retry/backoff, validasi, pull master data.
- `js/offline-db.js` — operasi store `syncQueue`, `transactions`, `meta`, master data.
- `js/connectivity.js` — indikator status dan tombol sync manual.
- `sw.js` — Background Sync (`sync-mutations`) dengan fallback di halaman.
- `api/index.js` — backend mock Vercel: validasi stok server-side, idempotency, dan penerapan penyesuaian stok/opname.

## 2. Enqueue (Saat Offline / Gagal Jaringan)

Ketika `fetch` gagal jaringan (atau status 0/5xx) pada request non-GET:

1. `js/api.js` memanggil `SyncManager.enqueue(type, endpoint, data, key)` (atau `OfflineDB.enqueueSync` sebagai fallback).
2. `type` diturunkan dari method: `POST → create`, `DELETE → delete`, lainnya `update`.
3. `Idempotency-Key` diambil dari `options.idempotencyKey`, atau `data.clientTxId`, atau UUID baru.
4. Item ditulis ke store `syncQueue` dengan `id` outbox, `clientTxId` unik, `status: "pending"`, `attempts: 0`.
5. API melempar `APIError(0, 'Offline - request queued', { queued: true, queueId })`. Pemanggil (mis. POS) memakai `isQueued()`/`data.queued` untuk menyelesaikan alur lokal.
6. `FormData` (upload file) tidak pernah di-stringify dan tidak diantrikan; error dikembalikan langsung.
7. Mutasi juga langsung menandai transaksi lokal gagal (`syncStatus: "failed"`, `lastError`) bila bukan queued (mis. validasi server online).

## 3. Push (Mengirim Outbox)

`SyncManager.syncQueue()`:

1. Guard: tidak jalan jika `destroyed`, `syncing`, atau `!isOnline`.
2. Mengumpulkan kandidat:

   - semua item `pending`,
   - item `failed` yang `nextRetryAt` sudah lewat (due).
3. Deduplikasi berdasarkan `id`, diurutkan `createdAt` (tertua dulu).
4. Untuk setiap item:

   - Jika `attempts >= maxAttempts` (default 8), tandai `failed` dengan error `Max attempts reached`, transaksi lokal tetap `failed`.
   - Panggil `executeMutation(item)` → `api.post/put/delete(endpoint, payload, { idempotencyKey: item.clientTxId, skipQueue: true })`. `skipQueue: true` mencegah item di-enqueue ulang saat gagal.
   - **Sukses** (respons bukan `false/null/undefined`): `markSynced(item.id)` lalu `updateLocalTransactionStatus(item, 'synced', serverId, null)`. Item outbox dan transaksi lokal tidak dihapus, hanya ditandai `synced`.
   - **Respons non-sukses**: `backoffItem` (status tetap `pending`, `attempts+1`, `nextRetryAt` dihitung dari exponential backoff) dan transaksi lokal tetap `pending` dengan `lastError`.
   - **Error validasi (HTTP 400/401/403/404)**: `markFailed` + `attempts+1` + `nextRetryAt` backoff, transaksi lokal `failed` dengan pesan `Validation error (<status>): ...`; item dipertahankan untuk audit/retry.
   - **Error jaringan/5xx**: `backoffItem`; bila mencapai `maxAttempts`, `markFailed` dan transaksi lokal `failed`, selain itu tetap `pending`.
5. Setelah loop: update `lastSyncAt` (dan `meta lastSync:transactions`) jika ada yang sukses; set `lastError` bila ada gagal; bila `syncedCount > 0`, panggil `refreshMasterData()`.
6. Notifikasi hasil (`N item disinkronkan` / `N item gagal disinkronkan, akan dicoba lagi`) dan event `sync-complete` ke listener.

### Backoff

`backoffDelay(attempt) = min(1000 * 2^(attempt-1), 64000) + random(0..999) ms`. Contoh: attempt 1 ≈ 1 dtk, 2 ≈ 2 dtk, … maksimal ≈ 65 dtk.

## 4. Idempotency & Anti-Duplikasi

- `Idempotency-Key` header = `clientTxId` = `id` transaksi lokal (UUID).
- Server mock (`api/index.js`) menyimpan hasil transaksi berdasarkan idempotency key: pengiriman ulang transaksi yang sama mengembalikan hasil tercatat tanpa membuat transaksi baru atau memotong stok dua kali.
- Store `syncQueue` memiliki index unik `clientTxId` sehingga transaksi yang sama tidak dapat punya dua item outbox.
- POS tidak meng-enqueue ganda: bila API sudah menyimpan outbox (`queueId` ada), POS tidak memanggil `enqueue` lagi.

## 5. Validasi Server & Stok

- Server adalah sumber kebenaran stok. Saat membuat transaksi, server memvalidasi ketersediaan tiap produk dan memotong stok (`deductStock`); bila ada yang kurang, seluruh transaksi ditolak dan potongan parsial di-rollback.
- Contoh: transaksi offline berisi qty melebihi stok → sinkronisasi gagal dengan status validasi, item outbox tetap ada dengan `failed` + backoff, transaksi lokal `failed` dengan `lastError`, stok tidak berubah, dan indikator header menjadi `SYNC ERROR`.
- `POST /api/inventory/adjust` menerapkan penyesuaian ke stok produk server; `POST /api/stock-opname/:id/complete` menerapkan jumlah fisik item ke stok server. Dengan begitu pull master data berikutnya tidak mengembalikan angka lama.

## 6. Pull Master Data

`SyncManager.refreshMasterData()` (hanya saat online):

1. Fetch paralel: `/products`, `/categories`, `/units`, `/customers`, `/suppliers` (via `api.get`, memakai cache GET durable).
2. `OfflineDB.cacheMasterData(data)` menulis ke store master + snapshot `meta` key `api_cache:<endpoint>`.
3. Stok dari server menggantikan stok cache lokal — aplikasi tidak pernah mengirim stok lokal ke server di luar mutasi eksplisit.
4. Dipanggil saat:

   - `handleOnline()` setelah backend terdeteksi,
   - `syncQueue()` jika `syncedCount > 0`,
   - `manualSync()`.

5. Event `master-data-synced` dikirim ke listener (`xynra:sync` juga dipancarkan untuk modul UI seperti riwayat transaksi).

## 7. Pemicu Sinkronisasi

- Event `online` → `handleOnline()` mem-probe backend lalu menjalankan `syncQueue()` dan `refreshMasterData()`.
- Event `offline` → `handleOffline()` memperbarui status.
- Periode: `SYNC_INTERVAL = 30000` (30 dtk) sweep outbox saat online.
- Health probe terpisah: `GET /api/health` dengan timeout 5 dtk setiap 60 dtk; `isOnline` ditentukan oleh hasil probe backend, bukan hanya `navigator.onLine`.
- `manualSync()` (tombol header): probe → `syncQueue()` → `refreshMasterData()`.
- `retryFailed()`: reset item `failed` ke `pending` dengan backoff, lalu sync bila online.
- Visibility change: saat tab kembali terlihat, status/antrean disegarkan.
- Background Sync SW (`sync-mutations`) didaftarkan best-effort; halaman tetap menjalankan sinkronisasi periodik/online sebagai fallback.
- `init()` menjalankan sync awal ~200 ms setelah inisialisasi bila terlihat online.

## 8. Status & Indikator

`SyncManager.getStatus()` mengembalikan:

```js
{
  isOnline, backendReachable, isSyncing,
  pendingCount, failedCount, syncedCount, totalCount,
  lastSyncAt, lastError,
  errors: [{ id, endpoint, error, attempts }] // maksimal 3 error terbaru
}
```

`ConnectivityIndicator` memetakan ke state header:

| Kondisi | State |
|---|---|
| `isSyncing` | `SYNCING` |
| tidak online / backend tidak terjangkau | `OFFLINE` |
| ada item failed / error validasi | `SYNC ERROR` |
| ada item pending | `PENDING SYNC` |
| lainnya | `ONLINE` |

Komponen menampilkan jumlah pending, waktu sync terakhir, detail error (endpoint, pesan, attempt), dan tombol sync manual.

## 9. Menangani Kegagalan

- **Offline total**: transaksi tetap selesai, struk terbit, outbox menunggu; header `OFFLINE`/`PENDING SYNC`.
- **Server menolak (4xx)**: item dipertahankan sebagai `failed`, transaksi lokal `Sync Failed` dengan `lastError`, tidak ada retry agresif (backoff); pengguna dapat melihat detail di Riwayat Transaksi/indikator dan melakukan retry manual setelah masalah diperbaiki.
- **Server error (5xx)**: dianggap kegagalan sementara; status `pending` + backoff hingga batas percobaan.
- **Browser ditutup/restart**: outbox dan transaksi durable di IndexedDB; saat aplikasi dibuka kembali dan online, `SyncManager.init()` memproses ulang antrean.
- **Duplikat**: dicegah oleh idempotency key dan unique index.
- **IndexedDB gagal**: sinkronisasi menangani error tanpa crash; UI menampilkan status sesuai data yang tersedia.
