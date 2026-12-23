# PWA Setup — XYNRA SYSTEM

XYNRA SYSTEM adalah aplikasi static ES-module yang dapat di-install sebagai PWA dan dibuka saat offline. Tidak ada langkah build bundler; aset disajikan langsung oleh Vercel (atau static server lokal).

## 1. Komponen PWA

| Komponen | File | Keterangan |
|---|---|---|
| Web App Manifest | `manifest.json` | `name`: XYNRA SYSTEM, `short_name`: XYNRA, `display`: standalone, `theme_color`/`background_color`: `#1a1a2e`, `orientation`: any, 9 ikon PNG (72–512 + maskable 512) |
| Service Worker | `sw.js` | Cache static shell, fallback navigasi, cache API network-first, Background Sync `sync-mutations`, pembersihan cache lama |
| Offline fallback | `offline.html` | Halaman cadangan saat app shell tidak tersedia |
| Ikon & splash | `assets/icon-*.png`, `assets/logo-xynra.png`, `assets/logo.svg` | Ikon installable, termasuk `icon-maskable-512.png`; splash memakai warna tema manifest |
| Registrasi SW | `js/main.js` | Registrasi `/sw.js`, penanganan update, lintas tab, dan status offline |

## 2. Versi Cache Service Worker

Nama cache utama: **`xynra-v1.3.0`**. Turunannya:

- `xynra-static-v1.3.0` — app shell & aset statis.
- `xynra-dynamic-v1.3.0` — gambar/aset lain (stale-while-revalidate).
- `xynra-api-v1.3.0` — respons API GET (network-first, fallback cache).

Nama cache di-assert oleh `test/build.test.mjs`; ubah nama versi hanya bersama pembaruan test dan strategi invalidasi. Cache lama berawalan `xynra-` dihapus saat event `activate`, dan klien lama di-reload sekali agar memakai aset baru.

## 3. Strategi Caching

- **Navigasi/HTML**: network-first → cache dinamis → `index.html` → `/` → `offline.html`.
- **Aset statis daftar `STATIC_ASSETS`**: network-first → cache statis (selalu mencoba update, fallback offline).
- **API GET** (`/api/...`): network-first → cache API. Respons sukses disimpan di `xynra-api-v1.3.0`; selain itu `js/api.js` juga menyimpan snapshot durable di IndexedDB.
- **Mutasi non-GET**: langsung ke jaringan; bila gagal, SW mengembalikan `503 { queued: true }` dan lapisan aplikasi (`js/api.js` + `js/sync-manager.js`) yang mengantrikan mutasi ke IndexedDB. `FormData` tidak diantrikan.
- **Install**: cache seluruh `STATIC_ASSETS` dengan `cache: 'reload'`; aset yang gagal dilewati agar instalasi tidak gagal total. `skipWaiting()` dipanggil.
- **Activate**: hapus cache versi lama, `clients.claim()`.

## 4. Registrasi dan Update

`js/main.js` meregistrasi `sw.js` dengan scope root (`./`) sehingga bekerja di domain root maupun subpath (`/xynra/`). `sw.js` menghitung `BASE_PATH` dari `self.registration.scope`. Saat SW baru mengambil alih, halaman menangani update (reload/refresh sesuai implementasi `main.js`). Header Vercel untuk `sw.js` adalah `Cache-Control: no-cache, no-store, must-revalidate` (lihat `vercel.json`) agar update cepat terdeteksi.

## 5. Instalasi di Browser

1. Jalankan aplikasi via HTTPS (produksi Vercel) atau `http://localhost` (kriteria secure context).
2. Chrome/Edge: ikon install di address bar atau menu → **Install app**.
3. Android: menu browser → **Add to Home screen / Install app**.
4. iOS Safari: Share → **Add to Home Screen**.
5. Setelah terpasang, aplikasi terbuka dalam mode `standalone` tanpa address bar dan memakai splash screen dari manifest.

## 6. Menjalankan Lokal

```bash
npm install
npx --no-install vercel dev --listen 3000 --yes
# buka http://localhost:3000
```

Alternatif static server (tanpa `/api`, hanya untuk cek UI/shell):

```bash
npm run dev        # npx serve . -p 3000
```

Backend `/api` adalah Vercel serverless mock (`api/index.js`) dengan data in-memory; data benar-benar tersimpan lintas restart browser di IndexedDB lokal.

## 7. Checklist Offline

- [x] `manifest.json` valid dengan ikon 192/512 + maskable dan `display: standalone`.
- [x] Service worker aktif dan meng-cache app shell (JS/CSS/HTML/ikon).
- [x] Aplikasi bisa dibuka ulang tanpa jaringan (navigasi fallback ke app shell).
- [x] Dashboard, menu, produk, dan POS tetap dapat digunakan offline dari cache IndexedDB.
- [x] Transaksi offline selesai, tersimpan durable, dan struk tetap diterbitkan.
- [x] Indikator konektivitas membedakan status backend vs `navigator.onLine`.
- [x] Background Sync terdaftar dengan fallback sinkronisasi di sisi halaman.
- [x] Halaman `offline.html` tersedia sebagai fallback terakhir.

## 8. Deployment Vercel

`vercel.json` melayani file statis (`index.html`, `css/**`, `js/**`, `assets/**`, `manifest.json`, `sw.js`, `offline.html`, `tools/**`) dan merutekan `/api/(.*)` ke `api/index.js`, dengan SPA fallback `/(.*) → /index.html`.

```bash
npx --no-install vercel deploy --prod --yes
```

Verifikasi setelah deploy:

1. Buka `https://xynrademo.vercel.app`.
2. DevTools → Application → Manifest: nama, ikon, dan warna terbaca.
3. Application → Service Workers: status activated, scope `/`.
4. Cache Storage: ada `xynra-static-v1.3.0`, `xynra-dynamic-v1.3.0`, `xynra-api-v1.3.0`.
5. Network → Offline: reload halaman, login dengan sesi tersimpan, buka POS dan selesaikan transaksi; badge header berubah `OFFLINE`/`PENDING SYNC`; struk tercetak.
6. Online kembali → sinkron otomatis atau tombol sync manual → badge `Synced`.

## 9. Batasan Browser

- Auto-print struk dari browser memakai `window.open` + dialog print; popup blocker dapat memblokir. Gunakan izin popup atau konfigurasi **print bridge** (mis. RawBT/QZ Tray style HTTP endpoint) di Pengaturan → Struk.
- Background Sync (`SyncManager` SW) hanya tersedia di browser berbasis Chromium; browser lain memakai fallback periodik/online event di halaman.
- IndexedDB dapat tidak tersedia di mode privat tertentu; aplikasi tetap boot dengan `DegradedDB` tetapi penyimpanan offline tidak persisten.
