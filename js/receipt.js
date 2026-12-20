/**
 * XYNRA SYSTEM - Receipt Service
 *
 * Single source of truth for receipt layout, live preview and printing.
 * Browser printing always goes through the system print dialog; we never
 * pretend to silently print from a plain web page. A local print bridge can
 * be configured (ESC/POS / RawBT / QZ Tray style HTTP endpoint) for setups
 * that need dialog-free printing.
 */

import { DEFAULT_RECEIPT_CONFIG, normalizeReceiptConfig, RECEIPT_PRINT_MODES, RECEIPT_PAPER_SIZES } from './state.js';

export const RECEIPT_FIELD_DEFS = [
    { key: 'logo', label: 'Logo toko' },
    { key: 'storeName', label: 'Nama toko' },
    { key: 'address', label: 'Alamat' },
    { key: 'phone', label: 'Telepon' },
    { key: 'email', label: 'Email' },
    { key: 'website', label: 'Website' },
    { key: 'cashier', label: 'Nama kasir' },
    { key: 'customer', label: 'Nama pelanggan' },
    { key: 'transactionNo', label: 'Nomor transaksi' },
    { key: 'dateTime', label: 'Tanggal & waktu' },
    { key: 'products', label: 'Daftar produk' },
    { key: 'unitPrice', label: 'Harga satuan' },
    { key: 'qty', label: 'Jumlah (qty)' },
    { key: 'subtotal', label: 'Subtotal' },
    { key: 'discount', label: 'Diskon' },
    { key: 'tax', label: 'Pajak' },
    { key: 'grandTotal', label: 'Grand total' },
    { key: 'paymentMethod', label: 'Metode pembayaran' },
    { key: 'cashPaid', label: 'Jumlah dibayar' },
    { key: 'change', label: 'Kembalian' },
    { key: 'footer', label: 'Footer / catatan' }
];

export const RECEIPT_PRINT_MODE_LABELS = {
    auto: 'Auto Print',
    ask: 'Ask Before Print',
    manual: 'Manual Print Only',
    disabled: 'Disable Printing'
};

export const RECEIPT_PAPER_LABELS = {
    '58mm': 'Thermal 58mm',
    '80mm': 'Thermal 80mm',
    a4: 'A4',
    custom: 'Custom'
};

export const RECEIPT_PAYMENT_LABELS = {
    cash: 'Tunai',
    card: 'Kartu',
    qris: 'QRIS',
    transfer: 'Transfer',
    ewallet: 'E-Wallet'
};

export function getPaperWidthMm(config) {
    const paper = normalizeReceiptConfig(config).paperSize;
    if (paper === '58mm') return 58;
    if (paper === '80mm') return 80;
    if (paper === 'a4') return 210;
    return normalizeReceiptConfig(config).customWidth;
}

export class ReceiptService {
    constructor(state, api, ui, notification) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
    }

    async init(app) {
        this.app = app;
        return this;
    }

    getConfig(overrides = null) {
        const settings = this.state?.get('settings') || {};
        const base = settings.receipt && typeof settings.receipt === 'object' ? settings.receipt : {};
        const merged = overrides
            ? { ...base, ...overrides, fields: { ...(base.fields || {}), ...(overrides.fields || {}) } }
            : base;
        return normalizeReceiptConfig({ ...DEFAULT_RECEIPT_CONFIG, ...merged });
    }

    isDisabled() {
        return this.getConfig().printMode === 'disabled';
    }

    getBusiness() {
        return this.state?.get('business') || {
            name: 'XYNRA Demo',
            address: '',
            phone: '',
            email: '',
            website: '',
            logo: null,
            receiptHeader: '',
            receiptFooter: ''
        };
    }

    escapeHtml(value) {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    formatCurrency(amount) {
        return new Intl.NumberFormat('id-ID', {
            style: 'currency',
            currency: 'IDR',
            minimumFractionDigits: 0
        }).format(Number(amount) || 0);
    }

    formatDateTime(value) {
        const date = value ? new Date(value) : new Date();
        if (Number.isNaN(date.getTime())) return '-';
        return date.toLocaleString('id-ID', {
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
            hour: '2-digit',
            minute: '2-digit'
        });
    }

    getPaymentLabel(method) {
        return RECEIPT_PAYMENT_LABELS[method] || String(method || '-').toUpperCase();
    }

    getDefaultLogoUrl() {
        try {
            if (typeof window !== 'undefined' && window.location?.href) {
                return new URL('assets/logo-xynra.png', window.location.href).href;
            }
        } catch (_) { /* ignore */ }
        return 'assets/logo-xynra.png';
    }

    normalizeTransaction(transaction = {}) {
        const items = Array.isArray(transaction.items) ? transaction.items : [];
        const subtotal = Number(transaction.subtotal ?? transaction.total ?? 0) || 0;
        const discountAmount = Number(transaction.discountAmount ?? transaction.discount ?? 0) || 0;
        const tax = Number(transaction.tax ?? 0) || 0;
        const total = Number(transaction.total ?? subtotal - discountAmount + tax) || 0;
        const paid = Number(transaction.paid ?? total) || 0;
        const change = Number(transaction.change ?? Math.max(0, paid - total)) || 0;
        return {
            id: String(transaction.id ?? '-'),
            date: transaction.date || transaction.created_at || transaction.createdAt || new Date().toISOString(),
            items,
            itemsCount: items.length || Number(transaction.itemsCount ?? transaction.items_count ?? 0) || 0,
            subtotal,
            discount: transaction.discount && typeof transaction.discount === 'object'
                ? transaction.discount
                : { type: 'amount', value: discountAmount },
            discountAmount,
            taxRate: Number(transaction.taxRate ?? 0) || 0,
            tax,
            total,
            paymentMethod: transaction.paymentMethod || transaction.payment_method || 'cash',
            paid,
            change,
            customer: transaction.customer || (transaction.customer_name ? { name: transaction.customer_name } : null),
            user: transaction.user || transaction.cashier || null,
            userId: transaction.user_id || null,
            status: transaction.status || 'completed'
        };
    }

    createSampleTransaction() {
        const subtotal = 45000;
        const discountAmount = 5000;
        const tax = Math.round((subtotal - discountAmount) * 0.11);
        const total = subtotal - discountAmount + tax;
        return {
            id: 'TRX-SAMPLE-001',
            date: new Date().toISOString(),
            items: [
                { id: '1', name: 'Nasi Goreng', price: 25000, qty: 1 },
                { id: '3', name: 'Es Teh Manis', price: 10000, qty: 2 }
            ],
            subtotal,
            discount: { type: 'amount', value: 5000 },
            discountAmount,
            taxRate: 11,
            tax,
            total,
            paymentMethod: 'cash',
            paid: 50000,
            change: 50000 - total,
            customer: { name: 'Pelanggan Umum' },
            user: { name: 'Administrator' },
            status: 'completed'
        };
    }

    /**
     * Build the inner receipt markup (no <html> wrapper). Used both in the
     * live settings preview and inside the print document.
     */
    renderBody(transaction, options = {}) {
        const config = options.config ? normalizeReceiptConfig(options.config) : this.getConfig();
        const business = options.business || this.getBusiness();
        const tx = this.normalizeTransaction(transaction || this.createSampleTransaction());
        const fields = config.fields;
        const esc = (v) => this.escapeHtml(v);
        const currency = (v) => esc(this.formatCurrency(v));

        const logoUrl = business.logo || this.getDefaultLogoUrl();
        const logoHtml = fields.logo && config.logoSize > 0
            ? `<div class="receipt-logo-wrap"><img class="receipt-logo" src="${esc(logoUrl)}" alt="Logo" style="height:${config.logoSize}px;max-width:${config.logoSize}px;"></div>`
            : '';

        const storeLines = [];
        if (fields.storeName && business.name) storeLines.push(`<div class="receipt-store-name">${esc(business.name)}</div>`);
        if (fields.address && business.address) storeLines.push(`<div class="receipt-store-line">${esc(business.address)}</div>`);
        if (fields.phone && business.phone) storeLines.push(`<div class="receipt-store-line">Telp: ${esc(business.phone)}</div>`);
        if (fields.email && business.email) storeLines.push(`<div class="receipt-store-line">${esc(business.email)}</div>`);
        if (fields.website && business.website) storeLines.push(`<div class="receipt-store-line">${esc(business.website)}</div>`);

        const headerText = config.headerText || business.receiptHeader || '';
        const headerHtml = headerText
            ? `<div class="receipt-header-note">${esc(headerText)}</div>`
            : '';

        const cashierName = tx.user?.name || tx.user?.username || (tx.userId ? `User ${tx.userId}` : '-');
        const customerName = tx.customer?.name || tx.customer?.username || 'Pelanggan Umum';
        const metaRows = [];
        if (fields.transactionNo) metaRows.push(`<div class="receipt-row"><span>No</span><span>${esc(tx.id)}</span></div>`);
        if (fields.dateTime) metaRows.push(`<div class="receipt-row"><span>Tanggal</span><span>${esc(this.formatDateTime(tx.date))}</span></div>`);
        if (fields.cashier) metaRows.push(`<div class="receipt-row"><span>Kasir</span><span>${esc(cashierName)}</span></div>`);
        if (fields.customer) metaRows.push(`<div class="receipt-row"><span>Pelanggan</span><span>${esc(customerName)}</span></div>`);

        let itemsHtml = '';
        if (fields.products) {
            if (tx.items.length > 0) {
                itemsHtml = tx.items.map(item => {
                    const qty = Number(item.qty ?? item.quantity ?? 1) || 1;
                    const price = Number(item.price ?? item.unit_price ?? item.unitPrice ?? 0) || 0;
                    const lineTotal = Number(item.total ?? item.subtotal ?? (price * qty)) || 0;
                    const detailParts = [];
                    if (fields.unitPrice) detailParts.push(`@ ${this.formatCurrency(price)}`);
                    if (fields.qty) detailParts.push(`x${qty}`);
                    const detail = detailParts.length ? ` <span class="receipt-item-detail">${esc(detailParts.join(' '))}</span>` : '';
                    return `
                        <div class="receipt-item">
                            <div class="receipt-item-main">
                                <span class="receipt-item-name">${esc(item.name || item.product_name || 'Item')}</span>
                                <span class="receipt-item-total">${currency(lineTotal)}</span>
                            </div>
                            ${detail ? `<div class="receipt-item-meta">${detail.trim()}</div>` : ''}
                        </div>
                    `;
                }).join('');
            } else if (tx.itemsCount > 0) {
                itemsHtml = `<div class="receipt-item"><div class="receipt-item-main"><span class="receipt-item-name">${tx.itemsCount} item</span><span class="receipt-item-total">${currency(tx.total)}</span></div></div>`;
            }
        }

        const totalsRows = [];
        if (fields.subtotal) totalsRows.push(`<div class="receipt-row"><span>Subtotal</span><span>${currency(tx.subtotal)}</span></div>`);
        if (fields.discount && tx.discountAmount > 0) {
            const label = tx.discount?.type === 'percent' ? `Diskon (${Number(tx.discount.value) || 0}%)` : 'Diskon';
            totalsRows.push(`<div class="receipt-row"><span>${esc(label)}</span><span>-${currency(tx.discountAmount)}</span></div>`);
        }
        if (fields.tax) {
            const taxLabel = tx.taxRate > 0 ? `Pajak (${tx.taxRate}%)` : 'Pajak';
            totalsRows.push(`<div class="receipt-row"><span>${esc(taxLabel)}</span><span>${currency(tx.tax)}</span></div>`);
        }
        if (fields.grandTotal) {
            totalsRows.push(`<div class="receipt-row receipt-grand-total"><span>TOTAL</span><span>${currency(tx.total)}</span></div>`);
        }

        const paymentRows = [];
        if (fields.paymentMethod) paymentRows.push(`<div class="receipt-row"><span>Metode Pembayaran</span><span>${esc(this.getPaymentLabel(tx.paymentMethod))}</span></div>`);
        if (fields.cashPaid) paymentRows.push(`<div class="receipt-row"><span>Dibayar</span><span>${currency(tx.paid)}</span></div>`);
        if (fields.change) paymentRows.push(`<div class="receipt-row"><span>Kembalian</span><span>${currency(tx.change)}</span></div>`);

        const footerText = config.footerText || business.receiptFooter || '';
        const footerHtml = fields.footer && footerText
            ? `<div class="receipt-footer">${esc(footerText).replace(/\n/g, '<br>')}</div>`
            : '';

        const divider = '<div class="receipt-divider"></div>';
        return `
            ${logoHtml}
            ${(storeLines.length || headerHtml) ? `<div class="receipt-header" style="text-align:${esc(config.alignment)};">${storeLines.join('')}${headerHtml}</div>` : ''}
            ${(metaRows.length) ? `${divider}<div class="receipt-meta">${metaRows.join('')}</div>` : ''}
            ${(itemsHtml) ? `${divider}<div class="receipt-items">${itemsHtml}</div>` : ''}
            ${(totalsRows.length) ? `${divider}<div class="receipt-totals">${totalsRows.join('')}</div>` : ''}
            ${(paymentRows.length) ? `${divider}<div class="receipt-payments">${paymentRows.join('')}</div>` : ''}
            ${footerHtml ? `${divider}${footerHtml}` : ''}
        `;
    }

    getDocumentCss(config) {
        const widthMm = getPaperWidthMm(config);
        const pageRule = config.paperSize === 'a4'
            ? 'size: A4; margin: 0;'
            : `size: ${widthMm}mm auto; margin: 0;`;
        return `
            @page { ${pageRule} }
            * { box-sizing: border-box; }
            html, body { margin: 0; padding: 0; background: #ffffff; color: #000000; }
            body { font-family: 'Courier New', Courier, monospace; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
            .receipt-copy {
                width: ${config.paperSize === 'a4' ? '210mm' : `${widthMm}mm`};
                ${config.paperSize === 'a4' ? 'min-height: 297mm;' : ''}
                margin: 0 auto;
                padding: ${config.margin}mm;
                font-size: ${config.fontSize}px;
                line-height: 1.4;
                text-align: ${config.alignment};
                page-break-after: always;
                break-after: page;
            }
            .receipt-copy:last-child { page-break-after: auto; break-after: auto; }
            .receipt-logo-wrap { margin-bottom: 6px; }
            .receipt-logo { object-fit: contain; }
            .receipt-store-name { font-size: ${Math.round(config.fontSize * 1.3)}px; font-weight: 700; margin-bottom: 2px; }
            .receipt-store-line { font-size: ${Math.max(9, config.fontSize - 1)}px; }
            .receipt-header-note { margin-top: 4px; font-size: ${Math.max(9, config.fontSize - 1)}px; }
            .receipt-divider { border-top: 1px dashed #000; margin: 7px 0; }
            .receipt-row, .receipt-item-main { display: flex; justify-content: space-between; gap: 8px; }
            .receipt-row > span:last-child, .receipt-item-total { white-space: nowrap; }
            .receipt-row { margin: 2px 0; }
            .receipt-item { margin-bottom: 4px; }
            .receipt-item-name { overflow-wrap: anywhere; }
            .receipt-item-detail { font-size: ${Math.max(9, config.fontSize - 1)}px; }
            .receipt-item-meta { margin-top: 1px; }
            .receipt-grand-total { font-weight: 700; font-size: ${Math.round(config.fontSize * 1.1)}px; margin-top: 4px; }
            .receipt-footer { margin-top: 4px; font-size: ${Math.max(9, config.fontSize - 1)}px; white-space: pre-line; }
        `;
    }

    renderDocument(transaction, options = {}) {
        const config = options.config ? normalizeReceiptConfig(options.config) : this.getConfig();
        const business = options.business || this.getBusiness();
        const tx = this.normalizeTransaction(transaction || this.createSampleTransaction());
        const copies = Math.max(1, Math.min(5, Number(config.copies) || 1));
        const body = this.renderBody(tx, { config, business });
        const copiesHtml = Array.from({ length: copies }, () =>
            `<div class="receipt-copy">${body}</div>`
        ).join('');
        return `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8">
<title>Struk - ${this.escapeHtml(tx.id)}</title>
<style>${this.getDocumentCss(config)}</style>
</head>
<body onload="try{window.focus();window.print();}catch(e){} setTimeout(function(){try{window.close();}catch(e){}}, 250);">
${copiesHtml}
</body>
</html>`;
    }

    /**
     * Render the preview wrapper used by Pengaturan Struk. The sample
     * transaction keeps the preview meaningful even before any sale exists.
     */
    renderPreview(transaction = null, options = {}) {
        const config = options.config ? normalizeReceiptConfig(options.config) : this.getConfig();
        const business = options.business || this.getBusiness();
        const tx = transaction || this.createSampleTransaction();
        const widthMm = getPaperWidthMm(config);
        const body = this.renderBody(tx, { config, business });
        return `
            <div class="receipt-preview-frame">
                <div class="receipt-paper receipt-preview-paper" data-paper="${this.escapeHtml(config.paperSize)}"
                     style="--receipt-paper-width:${widthMm}mm; --receipt-font-size:${config.fontSize}px; --receipt-margin:${config.margin}mm; width:${widthMm}mm; font-size:${config.fontSize}px; padding:${config.margin}mm; text-align:${this.escapeHtml(config.alignment)};">
                    ${body}
                </div>
            </div>
        `;
    }

    async printViaBridge(transaction, config, business) {
        if (!config.bridgeUrl) {
            return { ok: false, status: 'failed', reason: 'URL jembatan printer belum diatur di Pengaturan Struk.' };
        }
        try {
            const response = await fetch(config.bridgeUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    transaction: this.normalizeTransaction(transaction),
                    business,
                    config,
                    printer: config.printerName || null,
                    copies: config.copies
                })
            });
            if (!response.ok) {
                return { ok: false, status: 'failed', reason: `Jembatan printer merespons HTTP ${response.status}.` };
            }
            return { ok: true, status: 'printed', via: 'bridge' };
        } catch (error) {
            return { ok: false, status: 'failed', reason: 'Jembatan printer tidak dapat dihubungi.' };
        }
    }

    printViaBrowser(transaction, config, business) {
        let receiptWindow = null;
        try {
            receiptWindow = window.open('', '_blank', 'width=420,height=640');
        } catch (_) {
            receiptWindow = null;
        }
        if (!receiptWindow || !receiptWindow.document) {
            return {
                ok: false,
                status: 'popup-blocked',
                reason: 'Popup diblokir browser. Izinkan popup atau gunakan jembatan printer.'
            };
        }
        try {
            const html = this.renderDocument(transaction, { config, business });
            receiptWindow.document.write(html);
            receiptWindow.document.close();
            return { ok: true, status: 'printed', via: 'browser' };
        } catch (error) {
            return { ok: false, status: 'failed', reason: 'Gagal menulis dokumen struk.' };
        }
    }

    printNow(transaction, options = {}) {
        const config = options.config ? normalizeReceiptConfig(options.config) : this.getConfig();
        const business = options.business || this.getBusiness();
        const tx = transaction || this.getLastTransaction();
        if (!tx) return { ok: false, status: 'no-transaction', reason: 'Tidak ada transaksi untuk dicetak.' };
        if (config.printMode === 'disabled') {
            return { ok: false, status: 'disabled', reason: 'Pencetakan struk dinonaktifkan.' };
        }
        if (config.printMethod === 'bridge') {
            return this.printViaBridge(tx, config, business);
        }
        return this.printViaBrowser(tx, config, business);
    }

    getLastTransaction() {
        if (!this.state) return null;
        const last = this.state.get('pos.lastTransaction');
        if (last) return last;
        const transactions = this.state.get('transactions') || [];
        return Array.isArray(transactions) && transactions.length ? transactions[transactions.length - 1] : null;
    }

    showPrintFailure(transaction, result = {}) {
        const message = result.reason || 'Periksa printer atau izinkan popup. Transaksi sudah tersimpan.';
        this.notification.warning('Struk belum tercetak', message, {
            duration: 8000,
            tag: `receipt-failed-${transaction?.id || 'unknown'}`,
            action: {
                label: 'Cetak Ulang',
                onClick: () => this.manualPrint(transaction)
            }
        });
    }

    handlePrintResult(transaction, result) {
        if (!result) return result;
        if (typeof result.then === 'function') {
            return result.then(resolved => this.handlePrintResult(transaction, resolved));
        }
        if (!result.ok && ['failed', 'popup-blocked'].includes(result.status)) {
            this.showPrintFailure(transaction, result);
        }
        return result;
    }

    /**
     * Called right after a transaction is safely persisted.
     * Never throws and never opens a blocking modal for normal notifications.
     */
    handleAfterSale(transaction) {
        const config = this.getConfig();
        if (config.printMode === 'disabled') {
            return { ok: true, status: 'disabled' };
        }
        if (config.printMode === 'manual') {
            return { ok: true, status: 'manual' };
        }
        if (config.printMode === 'ask') {
            const shortId = String(transaction?.id || '').slice(-6).toUpperCase();
            this.notification.info('Cetak struk?', `Transaksi #${shortId} tersimpan. Cetak sekarang atau nanti dari Riwayat Transaksi.`, {
                duration: 9000,
                tag: `receipt-ask-${transaction?.id || 'unknown'}`,
                sound: false,
                action: {
                    label: 'Cetak Struk',
                    onClick: () => this.manualPrint(transaction)
                }
            });
            return { ok: true, status: 'ask' };
        }
        // Auto Print: print right away, no confirmation modal/popup.
        const result = this.printNow(transaction, { config });
        return this.handlePrintResult(transaction, result);
    }

    /**
     * Explicit print action (POS button / F7 / history reprint / toast action).
     */
    manualPrint(transaction = null) {
        const tx = transaction || this.getLastTransaction();
        if (!tx) {
            this.notification.info('Tidak ada transaksi', 'Belum ada transaksi yang dapat dicetak.');
            return { ok: false, status: 'no-transaction' };
        }
        if (this.isDisabled()) {
            this.notification.info('Pencetakan struk dinonaktifkan', 'Aktifkan di Pengaturan → Struk untuk mencetak.');
            return { ok: false, status: 'disabled' };
        }
        const result = this.printNow(tx, { manual: true });
        return this.handlePrintResult(tx, result);
    }
}
