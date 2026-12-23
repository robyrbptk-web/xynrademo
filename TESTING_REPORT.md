# Testing Report — XYNRA SYSTEM

Tanggal laporan: 22–23 Desember 2026

## 1. Ringkasan Hasil

| Pemeriksaan | Perintah | Hasil |
|---|---|---|
| Test suite lengkap | `npm test` | **38 tests, 38 pass, 0 fail** |
| Build / static validation | `npm run build` | **OK** — 40 required files, 26 JS modules (syntax + imports), 14 local CSS/asset links, 9 manifest icons, Vercel routes verified |
| Browser QA lokal (Vercel dev) | `npx --no-install vercel dev --listen 3000 --yes` | Lihat bagian 4 |

Lingkungan: Node.js 24.22.1, Windows, jsdom untuk test, Chromium (in-app browser) untuk QA manual.

## 2. Cakupan Test per File

Total 38 test tersebar di 5 file:

### `test/api.test.mjs` — 8 test
Kontrak backend mock Vercel:
- config & health
- master data inventory (10 produk, kategori, unit, pelanggan, supplier)
- kontrak dashboard (stats, sales chart, top products, low stock, recent)
- semua endpoint laporan + export (CSV/Excel/PDF/JSON)
- transaksi CRUD & actions (termasuk idempotency dan validasi stok)
- settings, business, users, printers, backup/restore
- inventory, stock opname, produk/kategori/unit/pelanggan/supplier mutations (termasuk FormData tidak di-stringify)
- search, notifications, unknown route

### `test/auth-routing.test.mjs` — 5 test
- alur auth: redirect guest, password salah, login valid, layout shell, logout
- refresh/back-forward, fallback 404, pemulihan error render
- role kasir: default route, route terlarang, filter navigasi & quick actions
- sesi tersimpan tidak valid/incomplete/role tidak dikenal dibersihkan aman
- outage API: aplikasi tetap boot, dashboard tidak memakai data palsu, halaman login tetap usable

### `test/features.test.mjs` — 10 test
- POS: operasi keranjang, total, validasi tunai, bayar QRIS/kartu, struk
- POS layout & state (empty cart, payment state, customer picker, diskon)
- inventory: search/filter, CRUD produk, kategori, unit, pelanggan, supplier
- stock opname: empty state, sesi baru, varians hitungan, simpan draft, selesai, export varians
- laporan: tab, filter, export CSV/Excel/PDF, print
- settings: bisnis, pajak, toggle pembayaran, validasi/tambah user, backup download
- responsive layout: drawer mobile buka/tutup/navigasi, collapse sidebar desktop, CSS guardrails
- Notification Center: panel, tracking event nyata, mark read/all, hapus, clear, dismiss
- POS offline-first: transaksi queued tersimpan lokal, keranjang kosong, konfirmasi offline
- theme: persist preferensi tanpa state clobbering dan normalisasi nilai legacy

### `test/offline.test.mjs` — 10 test
- **Offline POS**: outbox durable IndexedDB, auto receipt (popup struk), indikator konektivitas, pemulihan sync idempotent (tanpa duplikasi stok/transaksi)
- **Auth offline**: sesi terbatas non-rahasia direstore saat offline; sesi tidak valid memberi peringatan dan membersihkan auth
- **Auth offline user baru**: user asing/tidak dikenal tidak bisa login offline; logout mencabut sesi offline
- **Riwayat transaksi offline**: merge transaksi IndexedDB, badge sinkron, reprint struk, export CSV offline
- **Inventory offline**: cache master data IndexedDB melayani baca offline; stock in/out tercatat ke `stockMovements`, tervalidasi, dan masuk outbox durable; stok keluar melebihi stok ditolak
- **Migrasi password legacy**: record plaintext dimigrasikan ke salted SHA hash (`sha256$<salt>$<hex>`), plaintext dihapus, login valid memakai hash
- **Sidebar**: preferensi collapse bertahan setelah reload; drawer mobile tertutup dengan Escape dan klik overlay
- **Dashboard**: 9 kartu statistik merender data API nyata, tanpa angka fallback palsu
- **Sync failure**: server menolak penjualan melebihi stok; item outbox & transaksi lokal tetap ada dengan status gagal + backoff, stok tidak terpotong, state indikator `SYNC ERROR`
- **Migrasi IndexedDB**: upgrade database versi lama menambah index yang hilang lewat transaksi `versionchange` (`request.transaction`), tanpa memanggil `db.transaction()` baru

### `test/build.test.mjs` — 5 test
- build check produksi (aset statis, modul, manifest, rute Vercel)
- service worker: network-first aset, versi cache (`xynra-v1.3.0`), refresh klien lama
- dependensi pihak ketiga tidak memblokir startup aplikasi
- aset logo tetap ringan untuk first paint
- shell halaman ter-deploy memakai aset relatif dan konfigurasi SPA fallback

## 3. Test Helper & Infrastruktur

`test/helpers.mjs` menyediakan:

- `bootApp({ hash, localStorage, online, failApi })` — menyalakan app nyata di jsdom dengan modul asli dan API mock in-process.
- Fake IndexedDB in-memory (termasuk `IDBKeyRange` shim) agar alur durable IndexedDB teruji tanpa browser.
- `cleanup()` — menghancurkan SyncManager, global, timer, dan memanggil `closeDB()` untuk mencegah snapshot cache bocor antar test.
- `callApi()` — memanggil handler Vercel `/api` in-process sehingga request/response shape teruji nyata.
- `loginViaForm()`, `waitFor()`, `sleep()`, `setInput()`.

Helper memungkinkan simulasi offline dengan `navigator.onLine = false` dan/atau `failApi` tanpa server jaringan.

## 4. Browser QA (Local Vercel Dev)

Dijalankan pada `http://localhost:3000` dengan `vercel dev` (Chromium in-app browser):

| Skenario | Hasil |
|---|---|
| Load aplikasi & login `admin`/`tauhid12` | OK, hash admin tidak menyimpan plaintext |
| Service Worker aktif | OK — scope `/`, cache `xynra-static-v1.3.0`, `xynra-dynamic-v1.3.0`, `xynra-api-v1.3.0` |
| Manifest & theme-color | OK (`manifest.json`, `#0a0a0a`) |
| Sidebar collapse + persistensi | OK |
| Dashboard | 9 kartu statistik, data nyata (penjualan hari ini Rp 123.000, 4 transaksi, 10 produk, 1 stok rendah), chart canvas, recent 10 baris, top products 5 baris |
| Inventory stock modal | OK — stok masuk +3 tercatat (`stock1: 50 → 53`), riwayat pergerakan tampil |
| Transaksi offline (fetch API diputus, `navigator.onLine=false`) | OK — transaksi selesai, status `pending`, tersimpan di IndexedDB `transactions`, outbox `syncQueue` berisi 1 item `/transactions`, badge header `OFFLINE` + pending `1` |
| Sinkronisasi kembali online | OK — item outbox `synced`, transaksi lokal `synced`, `serverId` terisi, pending 0, badge kembali `ONLINE` |
| Halaman Stock Opname, Riwayat Transaksi | OK — render tanpa error console (0 console errors) |

Catatan QA: dev server lokal kadang butuh beberapa detik pada request POST pertama (cold start serverless), dan background `vercel dev` dihentikan otomatis saat sesi/restart environment. Tidak ada error console pada halaman yang diuji.

## 5. Cara Menjalankan

```bash
npm install
npm test          # seluruh test (38)
npm run build     # validasi build statis + manifest + rute Vercel
npx --no-install vercel dev --listen 3000 --yes   # QA lokal
```

Test individual:

```bash
node --test test/offline.test.mjs
node --test test/features.test.mjs
node --test test/build.test.mjs
```

## 6. Catatan & Batasan Pengujian

- Backend `/api` adalah mock Vercel (in-memory/localStorage); bukan database persisten. Pengujian tidak mengklaim persistensi server lintas deployment.
- Auto-print struk bergantung pada izin popup browser / print bridge; test menstub `window.open` untuk memverifikasi dokumen struk dihasilkan saat offline. Default `printMode` adalah `auto`; pengaturan server dapat mengubahnya menjadi `manual`/`ask`/`disabled`.
- Background Sync SW hanya tersedia di browser Chromium; fallback periodik/online di halaman tetap diuji.
- Mode offline pada browser QA disimulasikan dengan memutus `fetch` API dan `navigator.onLine` (bukan DevTools network throttling), sehingga pengujian berfokus pada logika aplikasi; dukungan buka-ulang offline bergantung pada cache Service Worker yang terverifikasi aktif (`xynra-static-v1.3.0`).
- Test legacy `auth-routing`/`features` masih mengharapkan fallback 10 produk mock pada halaman inventory/POS saat API outage tanpa cache IndexedDB; dashboard tetap tidak pernah memakai data fabrikasi.
