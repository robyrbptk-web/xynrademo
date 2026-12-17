/**
 * XYNRA SYSTEM - Export Manager
 * Handles exporting data to CSV, Excel, PDF formats
 */

export class Export {
    constructor(state, api, ui, notification) {
        this.state = state;
        this.api = api;
        this.ui = ui;
        this.notification = notification;
    }

    async init(app) {
        this.app = app;
    }

    // ===== CSV Export =====
    exportToCSV(data, filename, options = {}) {
        const { headers, delimiter = ',', bom = true } = options;

        if (!data || data.length === 0) {
            this.notification.warning('Ekspor Gagal', 'Tidak ada data untuk diekspor');
            return false;
        }

        // Generate headers if not provided
        const csvHeaders = headers || Object.keys(data[0]);

        // Build CSV content
        let csv = '';

        // Add BOM for UTF-8 Excel compatibility
        if (bom) {
            csv += '\uFEFF';
        }

        // Add headers
        csv += csvHeaders.map(h => this.escapeCSV(h)).join(delimiter) + '\n';

        // Add rows
        for (const row of data) {
            const values = csvHeaders.map(header => {
                const value = this.getNestedValue(row, header);
                return this.escapeCSV(value);
            });
            csv += values.join(delimiter) + '\n';
        }

        // Download
        this.downloadFile(csv, filename, 'text/csv;charset=utf-8');
        return true;
    }

    escapeCSV(value) {
        if (value === null || value === undefined) return '';
        const str = String(value);
        if (str.includes(',') || str.includes('"') || str.includes('\n')) {
            return '"' + str.replace(/"/g, '""') + '"';
        }
        return str;
    }

    // ===== Excel Export (using SheetJS-style) =====
    exportToExcel(data, filename, options = {}) {
        const { sheets = [{ name: 'Sheet1', data }], headerStyle, columnWidths } = options;

        // Create workbook XML (simplified Excel 2003 XML format)
        let xml = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:o="urn:schemas-microsoft-com:office:office"
 xmlns:x="urn:schemas-microsoft-com:office:excel"
 xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
 xmlns:html="http://www.w3.org/TR/REC-html40">`;

        // Styles
        xml += `
<Styles>
<Style ss:ID="Default" ss:Name="Normal">
<Alignment ss:Vertical="Bottom"/>
<Borders/>
<Font ss:FontName="Calibri" x:Family="Swiss" ss:Size="11" ss:Color="#000000"/>
<Interior/>
<NumberFormat/>
<Protection/>
</Style>
<Style ss:ID="Header">
<Font ss:FontName="Calibri" x:Family="Swiss" ss:Size="11" ss:Color="#FFFFFF" ss:Bold="1"/>
<Interior ss:Color="#14B8A6" ss:Pattern="Solid"/>
<Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>
<Borders>
<Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
</Borders>
</Style>
<Style ss:ID="Data">
<Alignment ss:Vertical="Center" ss:WrapText="1"/>
<Borders>
<Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
</Borders>
</Style>
<Style ss:ID="Currency">
<NumberFormat ss:Format="#,##0"/>
<Alignment ss:Vertical="Center" ss:Horizontal="Right"/>
<Borders>
<Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
</Borders>
</Style>
<Style ss:ID="Date">
<NumberFormat ss:Format="YYYY-MM-DD"/>
<Alignment ss:Vertical="Center"/>
<Borders>
<Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/>
<Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1"/>
</Borders>
</Style>
</Styles>`;

        // Sheets
        for (const sheet of sheets) {
            xml += `<Worksheet ss:Name="${this.escapeXML(sheet.name)}"><Table>`;

            // Column widths
            if (columnWidths && columnWidths[sheet.name]) {
                for (const [colIndex, width] of Object.entries(columnWidths[sheet.name])) {
                    xml += `<Column ss:Index="${parseInt(colIndex) + 1}" ss:Width="${width}"/>`;
                }
            }

            // Headers
            const headers = options.headers || (sheet.data.length > 0 ? Object.keys(sheet.data[0]) : []);
            xml += '<Row>';
            for (const header of headers) {
                xml += `<Cell ss:StyleID="Header"><Data ss:Type="String">${this.escapeXML(header)}</Data></Cell>`;
            }
            xml += '</Row>';

            // Data rows
            for (const row of sheet.data) {
                xml += '<Row>';
                for (const header of headers) {
                    const value = this.getNestedValue(row, header);
                    const { type, formatted } = this.getCellTypeAndValue(value);
                    xml += `<Cell ss:StyleID="${type}"><Data ss:Type="${type === 'Currency' ? 'Number' : type === 'Date' ? 'DateTime' : 'String'}">${this.escapeXML(formatted)}</Data></Cell>`;
                }
                xml += '</Row>';
            }

            xml += '</Table></Worksheet>';
        }

        xml += '</Workbook>';

        this.downloadFile(xml, filename, 'application/vnd.ms-excel');
        return true;
    }

    getCellTypeAndValue(value) {
        if (value === null || value === undefined) {
            return { type: 'Data', formatted: '' };
        }

        if (typeof value === 'number') {
            if (Number.isInteger(value)) {
                return { type: 'Data', formatted: value.toString() };
            }
            return { type: 'Currency', formatted: value.toFixed(2) };
        }

        if (value instanceof Date) {
            return { type: 'Date', formatted: value.toISOString().split('T')[0] };
        }

        const str = String(value);
        // Check if it's a date string
        if (/^\d{4}-\d{2}-\d{2}/.test(str)) {
            return { type: 'Date', formatted: str.split('T')[0] };
        }

        return { type: 'Data', formatted: str };
    }

    escapeXML(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    // ===== PDF Export (using browser print) =====
    exportToPDF(content, filename, options = {}) {
        const { landscape = false, margins = 'default', title } = options;

        // Create a printable window
        const printWindow = window.open('', '_blank');
        if (!printWindow) {
            this.notification.error('Ekspor Gagal', 'Popup diblokir. Izinkan popup untuk mencetak PDF.');
            return false;
        }

        const css = this.getPrintCSS(landscape, margins);
        const html = `
<!DOCTYPE html>
<html>
<head>
    <meta charset="UTF-8">
    <title>${this.escapeXML(title || filename)}</title>
    <style>${css}</style>
</head>
<body>
    ${content}
    <script>
        window.onload = function() {
            window.print();
            setTimeout(function() { window.close(); }, 1000);
        };
    </script>
</body>
</html>`;

        printWindow.document.write(html);
        printWindow.document.close();
        return true;
    }

    getPrintCSS(landscape, margins) {
        const marginSize = margins === 'none' ? '0' : margins === 'narrow' ? '10mm' : '15mm';
        return `
@page {
    size: ${landscape ? 'landscape' : 'portrait'};
    margin: ${marginSize};
}
* {
    box-sizing: border-box;
}
body {
    font-family: 'Helvetica Neue', Helvetica, Arial, sans-serif;
    font-size: 11px;
    line-height: 1.4;
    color: #000;
    margin: 0;
    padding: 0;
}
table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 16px;
    page-break-inside: auto;
}
th, td {
    border: 1px solid #ddd;
    padding: 6px 8px;
    text-align: left;
    font-size: 10px;
}
th {
    background-color: #14B8A6;
    color: white;
    font-weight: 600;
}
tr:nth-child(even) td {
    background-color: #f9f9f9;
}
.text-right { text-align: right; }
.text-center { text-align: center; }
.text-bold { font-weight: 600; }
.no-print { display: none !important; }
.page-break { page-break-before: always; }
.page-break-inside-avoid { page-break-inside: avoid; }
@media print {
    .no-print { display: none !important; }
    body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
}
`;
    }

    // ===== Print Receipt =====
    printReceipt(transaction, options = {}) {
        const business = this.state.getBusiness();
        const settings = this.state.getSettings();
        const type = this.state.getBusinessType();

        const html = this.generateReceiptHTML(transaction, business, settings, type, options);
        return this.exportToPDF(html, `receipt-${transaction.id}.pdf`, { landscape: false, margins: 'narrow' });
    }

    generateReceiptHTML(transaction, business, settings, type, options) {
        const items = transaction.items || [];
        const totals = this.calculateTotals(items, transaction.discount, transaction.taxRate, business.taxRates);
        const currency = business.currency || 'IDR';
        const locale = business.locale || 'id-ID';

        const formatMoney = (amount) => this.ui.formatCurrency(amount, currency, locale);

        return `
<div class="receipt" style="width: 300px; margin: 0 auto; padding: 20px; font-family: 'Courier New', monospace; font-size: 12px; line-height: 1.5;">
    <!-- Header -->
    <div class="receipt-header" style="text-align: center; border-bottom: 1px dashed #000; padding-bottom: 12px; margin-bottom: 12px;">
        ${business.logo ? `<img src="${business.logo}" alt="${this.escapeXML(business.name)}" style="max-height: 60px; margin-bottom: 8px;">` : ''}
        <div style="font-size: 16px; font-weight: bold; margin-bottom: 4px;">${this.escapeXML(business.name || 'XYNRA')}</div>
        <div style="font-size: 10px; margin-bottom: 2px;">${this.escapeXML(business.address || '')}</div>
        <div style="font-size: 10px;">Telp: ${this.escapeXML(business.phone || '')}</div>
        ${business.taxNumber ? `<div style="font-size: 9px; margin-top: 4px;">NPWP: ${this.escapeXML(business.taxNumber)}</div>` : ''}
    </div>

    <!-- Transaction Info -->
    <div class="receipt-info" style="border-bottom: 1px dashed #000; padding-bottom: 8px; margin-bottom: 8px; font-size: 10px;">
        <div style="display: flex; justify-content: space-between;">
            <span>No. Transaksi</span>
            <span><strong>#${transaction.id.slice(-8).toUpperCase()}</strong></span>
        </div>
        <div style="display: flex; justify-content: space-between;">
            <span>Tanggal</span>
            <span>${this.ui.formatDateTime(transaction.createdAt)}</span>
        </div>
        <div style="display: flex; justify-content: space-between;">
            <span>Kasir</span>
            <span>${this.escapeXML(transaction.cashierName || 'N/A')}</span>
        </div>
        ${transaction.customerName ? `
        <div style="display: flex; justify-content: space-between;">
            <span>Pelanggan</span>
            <span>${this.escapeXML(transaction.customerName)}</span>
        </div>
        ` : ''}
        ${transaction.tableNumber ? `
        <div style="display: flex; justify-content: space-between;">
            <span>Meja</span>
            <span>${this.escapeXML(transaction.tableNumber)}</span>
        </div>
        ` : ''}
    </div>

    <!-- Items -->
    <div class="receipt-items" style="margin-bottom: 8px;">
        ${items.map(item => `
        <div class="receipt-item" style="margin-bottom: 6px;">
            <div style="font-weight: bold;">${this.escapeXML(item.name)}${item.variantName ? ' - ' + this.escapeXML(item.variantName) : ''}</div>
            <div style="display: flex; justify-content: space-between; font-size: 11px;">
                <span>${item.quantity} x ${formatMoney(item.price)}</span>
                <span>${formatMoney(item.price * item.quantity)}</span>
            </div>
            ${item.discount && item.discount.value > 0 ? `
            <div style="display: flex; justify-content: space-between; font-size: 10px; color: #666;">
                <span>Diskon ${item.discount.type === 'percentage' ? item.discount.value + '%' : formatMoney(item.discount.value)}</span>
                <span>-${formatMoney(this.calculateItemDiscount(item.price * item.quantity, item.discount))}</span>
            </div>
            ` : ''}
        </div>
        `).join('')}
    </div>

    <!-- Totals -->
    <div class="receipt-totals" style="border-top: 1px dashed #000; border-bottom: 1px dashed #000; padding: 8px 0; margin-bottom: 8px; font-size: 11px;">
        <div style="display: flex; justify-content: space-between;">
            <span>Subtotal</span>
            <span>${formatMoney(totals.subtotal)}</span>
        </div>
        ${totals.totalDiscount > 0 ? `
        <div style="display: flex; justify-content: space-between; color: #dc2626;">
            <span>Diskon</span>
            <span>-${formatMoney(totals.totalDiscount)}</span>
        </div>
        ` : ''}
        ${totals.totalTax > 0 ? `
        <div style="display: flex; justify-content: space-between;">
            <span>Pajak (${transaction.taxRate || 0}%)</span>
            <span>${formatMoney(totals.totalTax)}</span>
        </div>
        ` : ''}
        <div style="display: flex; justify-content: space-between; font-weight: bold; font-size: 13px; border-top: 1px solid #000; padding-top: 8px; margin-top: 4px;">
            <span>TOTAL</span>
            <span>${formatMoney(totals.grandTotal)}</span>
        </div>
    </div>

    <!-- Payment -->
    <div class="receipt-payment" style="border-bottom: 1px dashed #000; padding-bottom: 8px; margin-bottom: 8px; font-size: 11px;">
        <div style="display: flex; justify-content: space-between;">
            <span>Bayar (${this.escapeXML(transaction.paymentMethod || 'Tunai')})</span>
            <span>${formatMoney(transaction.paidAmount || totals.grandTotal)}</span>
        </div>
        ${transaction.change && transaction.change > 0 ? `
        <div style="display: flex; justify-content: space-between;">
            <span>Kembalian</span>
            <span>${formatMoney(transaction.change)}</span>
        </div>
        ` : ''}
    </div>

    <!-- Footer -->
    <div class="receipt-footer" style="text-align: center; font-size: 9px;">
        ${settings.receiptHeader ? `<div style="margin-bottom: 4px;">${this.escapeXML(settings.receiptHeader)}</div>` : ''}
        <div style="margin-bottom: 4px;">${this.escapeXML(settings.receiptFooter || 'Terima kasih telah berbelanja')}</div>
        <div style="margin-top: 8px;">${this.escapeXML(business.name || 'XYNRA SYSTEM')} - ${new Date().getFullYear()}</div>
        <div style="margin-top: 4px;">Dicetak: ${this.ui.formatDateTime(new Date())}</div>
    </div>
</div>`;
    }

    calculateItemDiscount(amount, discount) {
        if (!discount || discount.value === 0) return 0;
        if (discount.type === 'percentage') {
            return amount * (discount.value / 100);
        }
        return Math.min(discount.value, amount);
    }

    calculateTotals(items, cartDiscount, taxRate, taxRates) {
        let subtotal = 0;
        let totalDiscount = 0;
        let totalTax = 0;

        for (const item of items) {
            const itemTotal = item.price * item.quantity;
            const itemDiscount = this.calculateItemDiscount(itemTotal, item.discount);
            const taxableAmount = itemTotal - itemDiscount;
            const itemTaxRate = item.taxRate || taxRate || (taxRates?.find(t => t.isDefault)?.rate || 0);
            const itemTax = taxableAmount * (itemTaxRate / 100);

            subtotal += itemTotal;
            totalDiscount += itemDiscount;
            totalTax += itemTax;
        }

        const cartDiscountAmount = this.calculateItemDiscount(subtotal - totalDiscount, cartDiscount);
        const grandTotal = subtotal - totalDiscount - cartDiscountAmount + totalTax;

        return {
            subtotal,
            totalDiscount: totalDiscount + cartDiscountAmount,
            totalTax,
            grandTotal: Math.max(0, grandTotal)
        };
    }

    // ===== Report Export Helpers =====
    async exportSalesReport(params, format = 'csv') {
        try {
            this.notification.info('Mengekspor', 'Menyiapkan data laporan penjualan...');

            const data = await this.api.getSalesReport(params);

            if (format === 'csv') {
                const rows = data.transactions?.map(t => ({
                    'Tanggal': this.ui.formatDateTime(t.createdAt),
                    'No. Transaksi': t.id.slice(-8).toUpperCase(),
                    'Pelanggan': t.customerName || 'Walk-in',
                    'Kasir': t.cashierName || '',
                    'Metode Bayar': t.paymentMethod || '',
                    'Subtotal': t.subtotal,
                    'Diskon': t.discount,
                    'Pajak': t.tax,
                    'Total': t.total,
                    'Bayar': t.paidAmount,
                    'Kembalian': t.change
                })) || [];

                this.exportToCSV(rows, `laporan-penjualan-${this.ui.formatDate(new Date())}.csv`);
            } else if (format === 'excel') {
                // Multiple sheets for Excel
                const summary = [{
                    'Metrik': 'Total Transaksi', 'Nilai': data.summary?.totalTransactions || 0
                }, {
                    'Metrik': 'Total Penjualan', 'Nilai': data.summary?.totalSales || 0
                }, {
                    'Metrik': 'Rata-rata Transaksi', 'Nilai': data.summary?.avgTransaction || 0
                }, {
                    'Metrik': 'Total Diskon', 'Nilai': data.summary?.totalDiscount || 0
                }, {
                    'Metrik': 'Total Pajak', 'Nilai': data.summary?.totalTax || 0
                }];

                const transactions = data.transactions?.map(t => ({
                    'Tanggal': this.ui.formatDateTime(t.createdAt),
                    'No. Transaksi': t.id.slice(-8).toUpperCase(),
                    'Pelanggan': t.customerName || 'Walk-in',
                    'Kasir': t.cashierName || '',
                    'Metode Bayar': t.paymentMethod || '',
                    'Subtotal': t.subtotal,
                    'Diskon': t.discount,
                    'Pajak': t.tax,
                    'Total': t.total
                })) || [];

                const byPayment = data.byPaymentMethod?.map(p => ({
                    'Metode Pembayaran': p.method,
                    'Jumlah Transaksi': p.count,
                    'Total': p.total
                })) || [];

                this.exportToExcel([], `laporan-penjualan-${this.ui.formatDate(new Date())}.xls`, {
                    sheets: [
                        { name: 'Ringkasan', data: summary },
                        { name: 'Transaksi', data: transactions },
                        { name: 'By Metode Bayar', data: byPayment }
                    ]
                });
            } else if (format === 'pdf') {
                const html = this.generateSalesReportHTML(data, params);
                this.exportToPDF(html, `laporan-penjualan-${this.ui.formatDate(new Date())}.pdf`, { landscape: true });
            }

            this.notification.success('Ekspor Berhasil', `Laporan penjualan diekspor ke ${format.toUpperCase()}`);
        } catch (error) {
            this.notification.error('Ekspor Gagal', error.message);
        }
    }

    generateSalesReportHTML(data, params) {
        const business = this.state.getBusiness();
        const currency = business.currency || 'IDR';
        const locale = business.locale || 'id-ID';
        const formatMoney = (amount) => this.ui.formatCurrency(amount, currency, locale);

        return `
<div style="font-family: Arial, sans-serif; font-size: 11px; padding: 20px;">
    <div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #14B8A6; padding-bottom: 10px;">
        <h1 style="margin: 0; color: #14B8A6;">${this.escapeXML(business.name || 'XYNRA')}</h1>
        <p style="margin: 4px 0 0; font-size: 12px; color: #666;">Laporan Penjualan</p>
        <p style="margin: 4px 0 0; font-size: 10px;">Periode: ${this.escapeXML(params.startDate)} - ${this.escapeXML(params.endDate)}</p>
        <p style="margin: 4px 0 0; font-size: 10px;">Dicetak: ${this.ui.formatDateTime(new Date())}</p>
    </div>

    <div style="margin-bottom: 20px;">
        <h2 style="font-size: 14px; color: #333; border-bottom: 1px solid #ddd; padding-bottom: 4px;">Ringkasan</h2>
        <table style="width: 100%; margin-top: 8px;">
            <tr><td style="padding: 4px 0;">Total Transaksi</td><td style="text-align: right; font-weight: bold;">${data.summary?.totalTransactions || 0}</td></tr>
            <tr><td style="padding: 4px 0;">Total Penjualan</td><td style="text-align: right; font-weight: bold;">${formatMoney(data.summary?.totalSales || 0)}</td></tr>
            <tr><td style="padding: 4px 0;">Rata-rata Transaksi</td><td style="text-align: right;">${formatMoney(data.summary?.avgTransaction || 0)}</td></tr>
            <tr><td style="padding: 4px 0;">Total Diskon</td><td style="text-align: right; color: #dc2626;">${formatMoney(data.summary?.totalDiscount || 0)}</td></tr>
            <tr><td style="padding: 4px 0;">Total Pajak</td><td style="text-align: right;">${formatMoney(data.summary?.totalTax || 0)}</td></tr>
        </table>
    </div>

    ${data.byPaymentMethod && data.byPaymentMethod.length > 0 ? `
    <div style="margin-bottom: 20px; page-break-inside: avoid;">
        <h2 style="font-size: 14px; color: #333; border-bottom: 1px solid #ddd; padding-bottom: 4px;">By Metode Pembayaran</h2>
        <table>
            <thead><tr><th>Metode</th><th style="text-align: right;">Transaksi</th><th style="text-align: right;">Total</th></tr></thead>
            <tbody>
                ${data.byPaymentMethod.map(p => `
                <tr>
                    <td>${this.escapeXML(p.method)}</td>
                    <td style="text-align: right;">${p.count}</td>
                    <td style="text-align: right;">${formatMoney(p.total)}</td>
                </tr>
                `).join('')}
            </tbody>
        </table>
    </div>
    ` : ''}

    <div style="page-break-inside: avoid;">
        <h2 style="font-size: 14px; color: #333; border-bottom: 1px solid #ddd; padding-bottom: 4px;">Detail Transaksi</h2>
        <table>
            <thead>
                <tr>
                    <th>Tanggal</th>
                    <th>No. Transaksi</th>
                    <th>Pelanggan</th>
                    <th>Kasir</th>
                    <th>Metode</th>
                    <th style="text-align: right;">Total</th>
                </tr>
            </thead>
            <tbody>
                ${data.transactions?.slice(0, 100).map(t => `
                <tr>
                    <td>${this.ui.formatDateTime(t.createdAt)}</td>
                    <td>#${t.id.slice(-8).toUpperCase()}</td>
                    <td>${this.escapeXML(t.customerName || 'Walk-in')}</td>
                    <td>${this.escapeXML(t.cashierName || '')}</td>
                    <td>${this.escapeXML(t.paymentMethod || '')}</td>
                    <td style="text-align: right;">${formatMoney(t.total)}</td>
                </tr>
                `).join('')}
            </tbody>
        </table>
        ${data.transactions && data.transactions.length > 100 ? `<p style="margin-top: 8px; font-size: 10px; color: #666;">Menampilkan 100 transaksi pertama dari ${data.transactions.length} total.</p>` : ''}
    </div>
</div>`;
    }

    // ===== Generic Download Helper =====
    downloadFile(content, filename, mimeType) {
        const blob = new Blob([content], { type: mimeType });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
    }

    getNestedValue(obj, path) {
        return path.split('.').reduce((o, k) => (o || {})[k], obj);
    }

    escapeXML(str) {
        if (str === null || str === undefined) return '';
        return String(str)
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&apos;');
    }

    // ===== Convenience Methods for Modules =====
    toCSV(data, filename) {
        return this.exportToCSV(data, filename + '.csv');
    }

    toExcel(data, filename) {
        return this.exportToExcel([{ name: 'Data', data }], filename + '.xls');
    }

    toPDF(data, filename, title) {
        const html = this.generateTableHTML(data, title);
        return this.exportToPDF(html, filename + '.pdf', { landscape: true });
    }

    generateTableHTML(data, title) {
        if (!data || data.length === 0) return '<p>Tidak ada data</p>';
        
        const headers = Object.keys(data[0]);
        const rows = data.map(row => 
            '<tr>' + headers.map(h => `<td>${this.escapeXML(row[h] ?? '')}</td>`).join('') + '</tr>'
        ).join('');

        return `
            <div style="font-family: Arial, sans-serif; font-size: 11px; padding: 20px;">
                <div style="text-align: center; margin-bottom: 20px; border-bottom: 2px solid #14B8A6; padding-bottom: 10px;">
                    <h1 style="margin: 0; color: #14B8A6;">${this.escapeXML(title || 'Laporan')}</h1>
                    <p style="margin: 4px 0 0; font-size: 10px;">Dicetak: ${new Date().toLocaleString('id-ID')}</p>
                </div>
                <table>
                    <thead>
                        <tr>${headers.map(h => `<th>${this.escapeXML(h)}</th>`).join('')}</tr>
                    </thead>
                    <tbody>
                        ${rows}
                    </tbody>
                </table>
            </div>
        `;
    }

    // Export sales report from dashboard/reports
    async exportSalesReport(salesData, range) {
        const data = salesData.map(d => ({
            Tanggal: d.date ? new Date(d.date).toLocaleDateString('id-ID') : '',
            Transaksi: d.transactions || 0,
            Pendapatan: d.revenue || 0,
            Rata2: d.avg || 0,
            Tunai: d.cash || 0,
            Kartu: d.card || 0,
            QRIS: d.qris || 0,
            Transfer: d.transfer || 0
        }));
        return this.toCSV(data, `laporan-penjualan-${range}-${new Date().toISOString().split('T')[0]}`);
    }

    // Export inventory report
    async exportInventoryReport(products) {
        const data = products.map(p => ({
            Nama: p.name,
            Barcode: p.barcode || '',
            Kategori: p.category,
            Satuan: p.unit,
            'Harga Beli': p.purchasePrice || 0,
            'Harga Jual': p.sellPrice || 0,
            Stok: p.stock || 0,
            'Min Stok': p.minStock || 0,
            Deskripsi: p.description || ''
        }));
        return this.toCSV(data, `laporan-inventaris-${new Date().toISOString().split('T')[0]}`);
    }
}