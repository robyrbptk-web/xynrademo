# XYNRA SYSTEM

**Sistem Kasir & Manajemen Bisnis Terpadu**

Sistem POS (Point of Sale) modern yang dirancang untuk berbagai jenis bisnis: Restoran, Apotek, Retail, Kafe, Bakery, Minimart, dan Toko Umum.

![XYNRA SYSTEM](https://img.shields.io/badge/Version-1.0.0-blue)
![License](https://img.shields.io/badge/License-MIT-green)
![Platform](https://img.shields.io/badge/Platform-Web%20%7C%20PWA-orange)

## ✨ Fitur Utama

### 🛒 **Point of Sale (Kasir)**
- Antarmuka kasir modern & responsif
- Pencarian produk cepat (barcode, nama, SKU)
- Keranjang belanja dengan drag-drop
- Metode pembayaran multiple (Tunai, Kartu, QRIS, Transfer, E-Wallet)
- Split bill, hold cart, refund/retur
- Diskon item & total (persentase/nominal)
- Catatan pesanan & pelanggan
- Cetak struk thermal (58mm/80mm)
- Keyboard shortcuts lengkap

### 📊 **Dashboard Owner**
- Real-time sales metrics (Omset, Transaksi, Rata-rata, Pelanggan)
- Grafik penjualan harian/mingguan/bulanan
- Top selling products
- Low stock alerts
- Transaksi terbaru
- Quick actions shortcuts

### 📦 **Manajemen Inventaris**
- CRUD Produk & Kategori
- Variasi produk (Size, Warna, Material, dll)
- Barcode/QR code generator & scanner
- Stock adjustment (tambah/kurangi)
- Stock opname (pencatatan stok fisik)
- Low stock & out of stock notifications
- Batch & expiry tracking (khusus Apotek/Bakery)
- Import/Export CSV/Excel

### 📈 **Laporan & Analitik**
- Laporan penjualan (harian/mingguan/bulanan/custom)
- Laporan per produk, kategori, pelanggan, kasir
- Laporan metode pembayaran
- Laporan per jam (peak hours)
- Export ke CSV, Excel, PDF
- Filter tanggal, kasir, kategori, pelanggan

### ⚙️ **Pengaturan Lengkap**
- Profil bisnis (nama, alamat, logo, NPWP)
- Jenis bisnis (Restoran/Apotek/Retail/Kafe/Bakery/Minimart/Umum)
- Mata uang & lokalisasi (IDR, USD, dll)
- Pajak (PPN, Service charge, custom rates)
- Metode pembayaran
- Template struk
- Manajemen user & role (Owner, Admin, Manager, Cashier)
- Notifikasi & sound
- Backup & Restore (cloud/local)
- Danger zone (reset data)

### 👥 **Multi-Business Type Support**
| Tipe Bisnis | Fitur Khusus |
|-------------|--------------|
| 🍽️ **Restoran** | Manajemen meja, dapur (KDS), kursus, modifier, reservasi |
| 💊 **Apotek** | Resep dokter, batch tracking, expiry, obat keras, BPJS |
| 🛍️ **Retail** | Varian size/warna, barcode, promo, konsinyasi, gift card |
| ☕ **Kafe** | Custom drink, size/temp/add-on, happy hour, loyalty |
| 🍞 **Bakery** | Produksi harian, expiry, pre-order, custom cake, waste tracking |
| 🏪 **Minimart** | Barcode scanner, multi-price, PO supplier, shift management |
| 📦 **Umum** | Fleksibel, jasa/layanan, custom fields, installment |

## 🚀 Quick Start

### Prerequisites
- Node.js 18+ 
- Supabase account (untuk database & auth)
- Vercel account (untuk deployment)

### Installation

```bash
# Clone repository
git clone <repository-url>
cd pbpii-web/xynra

# Install dependencies (if any)
npm install

# Development server
npm run dev
```

### Supabase Setup

1. Buat project baru di [Supabase](https://supabase.com)
2. Jalankan migration SQL di `supabase/migrations/`
3. Copy URL & Anon Key ke environment variables
4. Enable Row Level Security (RLS) untuk semua tabel

### Environment Variables

```env
# .env.local
VITE_SUPABASE_URL=your_supabase_url
VITE_SUPABASE_ANON_KEY=your_anon_key
VITE_APP_URL=http://localhost:3000
```

### Business Type Configuration

Saat pertama kali setup, pilih jenis bisnis untuk mendapatkan konfigurasi default:
- Kategori produk default
- Pajak default
- Metode pembayaran default
- Satuan produk default
- Layout POS yang optimal

## 📁 Struktur Project

```
xynra/
├── index.html              # Entry point
├── manifest.json           # PWA manifest
├── sw.js                   # Service Worker
├── assets/
│   └── logo.svg           # Logo
├── css/
│   ├── variables.css      # Design tokens & CSS variables
│   ├── reset.css          # CSS reset & base styles
│   ├── layout.css         # App layout (header, sidebar, main)
│   ├── components.css     # Reusable UI components
│   ├── pos.css            # POS specific styles
│   ├── dashboard.css      # Dashboard styles
│   ├── reports.css        # Reports styles
│   ├── inventory.css      # Inventory styles
│   ├── settings.css       # Settings styles
│   └── responsive.css     # Responsive breakpoints
├── js/
│   ├── main.js            # App bootstrap
│   ├── app.js             # Core application class
│   ├── state.js           # State management
│   ├── router.js          # Client-side routing
│   ├── api.js             # API client (Supabase)
│   ├── ui.js              # UI components & helpers
│   ├── notification.js    # Toast & browser notifications
│   ├── modal.js           # Modal manager
│   ├── auth.js            # Authentication
│   ├── keyboard.js        # Keyboard shortcuts
│   ├── theme.js           # Theme manager (light/dark/system)
│   ├── business-types.js  # Business type configurations
│   ├── export.js          # Export (CSV/Excel/PDF)
│   ├── pos.js             # POS module
│   ├── dashboard.js       # Dashboard module
│   ├── inventory.js       # Inventory module
│   ├── reports.js         # Reports module
│   ├── settings.js        # Settings module
│   └── stock-opname.js    # Stock opname module
└── pages/                 # Page components (to be created)
    ├── pos.html
    ├── dashboard.html
    ├── inventory.html
    ├── reports.html
    ├── settings.html
    └── stock-opname.html
```

## ⌨️ Keyboard Shortcuts

### Global
| Shortcut | Action |
|----------|--------|
| `F1` | Buka Kasir (POS) |
| `F2` | Buka Dashboard |
| `F3` | Buka Inventaris |
| `F4` | Buka Laporan |
| `F5` | Refresh halaman |
| `F11` | Fullscreen |
| `Ctrl+/` | Command Palette |
| `Ctrl+D` | Toggle Dark/Light mode |
| `Ctrl+B` | Toggle Sidebar |
| `Alt+1-4` | Switch tab cepat |

### POS Only
| Shortcut | Action |
|----------|--------|
| `Enter` | Checkout/Bayar |
| `Ctrl+Enter` | Bayar tunai cepat |
| `Delete` | Hapus item terpilih |
| `Backspace` | Hapus item terakhir |
| `Ctrl+H` | Simpan keranjang (Hold) |
| `Ctrl+Shift+H` | Buka keranjang disimpan |
| `Ctrl+S` | Split Bill |
| `Ctrl+R` | Refund/Retur |
| `Ctrl+P` | Cetak struk terakhir |
| `F7` | Tambah pelanggan |
| `F8` | Pilih pelanggan |
| `F9` | Diskon |
| `F10` | Catatan pesanan |
| `Arrow Up/Down` | Navigasi item |
| `Arrow Left/Right` | Kurangi/tambah qty |
| `+` / `-` | Tambah/kurangi qty |
| `*` | Input qty custom |
| `/` | Fokus cari produk |

## 🎨 Theming

Sistem mendukung 3 mode tema:
- **Light** - Terang
- **Dark** - Gelap  
- **System** - Mengikuti preferensi OS

CSS Variables untuk customization:
```css
:root {
  --color-primary-500: #14b8a6;
  --color-accent-500: #a855f7;
  --font-family-sans: 'Inter', sans-serif;
  --radius-lg: 0.5rem;
  --space-4: 1rem;
  /* ... more tokens */
}
```

## 📱 PWA Features

- Installable di mobile & desktop
- Offline-first dengan Service Worker
- Background sync untuk transaksi offline
- Push notifications
- App shortcuts (POS, Dashboard, Inventory, Reports)
- Responsive design (mobile-first)

## 🔐 Role-Based Access Control

| Role | POS | Dashboard | Inventory | Reports | Settings | Users | Backup |
|------|-----|-----------|-----------|---------|----------|-------|--------|
| Owner | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |
| Admin | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ❌ |
| Manager | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Cashier | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ |

## 📦 Export Formats

### CSV
- UTF-8 dengan BOM (kompatibel Excel)
- Delimiter koma (configurable)
- Escape otomatis untuk koma, kutip, newline

### Excel (XML Spreadsheet 2003)
- Multiple sheets support
- Styled headers
- Auto column width
- Currency & date formatting

### PDF
- Via browser print API
- Custom margins & orientation
- Receipt template (thermal printer ready)
- Report template (A4 landscape/portrait)

## 🔧 API Integration

REST API endpoints:
```
GET    /api/business           # Get business info
PUT    /api/business           # Update business
GET    /api/products           # List products
POST   /api/products           # Create product
PUT    /api/products/:id       # Update product
DELETE /api/products/:id       # Delete product
GET    /api/categories         # List categories
GET    /api/transactions       # List transactions
POST   /api/transactions       # Create transaction
GET    /api/customers          # List customers
POST   /api/customers          # Create customer
GET    /api/reports/sales      # Sales report
GET    /api/reports/products   # Product report
GET    /api/stock-opname       # Stock opname sessions
POST   /api/stock-opname       # Create opname
GET    /api/backup             # List backups
POST   /api/backup             # Create backup
```

## 🗄️ Database Schema (Supabase)

Key tables:
- `businesses` - Profil bisnis
- `users` - User accounts & roles
- `categories` - Kategori produk
- `products` - Produk & varian
- `transactions` - Transaksi penjualan
- `transaction_items` - Detail item transaksi
- `customers` - Data pelanggan
- `suppliers` - Data supplier
- `stock_opname_sessions` - Sesi stock opname
- `stock_opname_items` - Detail opname
- `stock_movements` - Riwayat pergerakan stok
- `tax_rates` - Konfigurasi pajak
- `payment_methods` - Metode pembayaran
- `settings` - Pengaturan aplikasi
- `notifications` - Notifikasi sistem
- `backups` - Riwayat backup

## 🚢 Deployment

### Vercel (Recommended)
```bash
# Install Vercel CLI
npm i -g vercel

# Deploy
vercel --prod
```

### Docker
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --production
COPY . .
EXPOSE 3000
CMD ["npm", "start"]
```

### Static Hosting (Netlify, Cloudflare Pages, GitHub Pages)
Build output di folder `dist/` setelah `npm run build`

## 🔒 Security

- Row Level Security (RLS) di Supabase
- JWT authentication
- HTTPS only di production
- Content Security Policy headers
- Input sanitization & validation
- Rate limiting di API

## 🧪 Testing

```bash
# Unit tests
npm run test

# E2E tests
npm run test:e2e

# Lint
npm run lint
```

## 📄 License

MIT License - lihat file [LICENSE](LICENSE) untuk detail.

## 🤝 Contributing

1. Fork repository
2. Buat feature branch (`git checkout -b feature/amazing-feature`)
3. Commit changes (`git commit -m 'Add amazing feature'`)
4. Push to branch (`git push origin feature/amazing-feature`)
5. Buat Pull Request

## 📞 Support

- **Documentation**: [docs.xynra.com](https://docs.xynra.com)
- **Issues**: [GitHub Issues](https://github.com/xynra/system/issues)
- **Email**: support@xynra.com
- **Discord**: [XYNRA Community](https://discord.gg/xynra)

## 🙏 Acknowledgments

- [Inter Font](https://rsms.me/inter/) - Typography
- [JetBrains Mono](https://www.jetbrains.com/lp/mono/) - Code font
- [Lucide Icons](https://lucide.dev/) - Icon system (SVG inline)
- [Supabase](https://supabase.com/) - Backend as a Service
- [Vercel](https://vercel.com/) - Deployment platform

---

**XYNRA SYSTEM** - Dibangun dengan ❤️ untuk UMKM Indonesia

*Versi 1.0.0 - Desember 2026*