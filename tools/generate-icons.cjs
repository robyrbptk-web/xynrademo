/**
 * Generate PWA PNG icons for XYNRA SYSTEM.
 * Pure Node (uses built-in zlib), no dependencies.
 * Usage: node tools/generate-icons.js
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const OUT_DIR = path.join(__dirname, '..', 'assets');

// Simple rounded-square with gradient teal->blue and a big "X" glyph,
// drawn via raw RGBA pixels so no external libs are needed.
function createIcon(size) {
    const px = Buffer.alloc(size * size * 4);

    const clamp = (v) => Math.max(0, Math.min(255, v));
    const mix = (a, b, t) => [
        Math.round(a[0] + (b[0] - a[0]) * t),
        Math.round(a[1] + (b[1] - a[1]) * t),
        Math.round(a[2] + (b[2] - a[2]) * t)
    ];
    const lerp = (a, b, t) => a + (b - a) * t;

    const c1 = [0, 212, 170]; // teal
    const c2 = [0, 153, 255]; // blue

    const radius = Math.round(size * 0.18);
    const inner = size - Math.round(size * 0.14);

    for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
            const i = (y * size + x) * 4;
            const cx = x + 0.5;
            const cy = y + 0.5;

            // Rounded-rect mask
            const corners = [
                [radius, radius], [size - radius, radius],
                [radius, size - radius], [size - radius, size - radius]
            ];
            let inRounded = true;
            for (const [rx, ry] of corners) {
                const dx = cx - rx;
                const dy = cy - ry;
                if (dx < 0 || dy < 0 || dx > size - radius * 2 || dy > size - radius * 2) continue;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist > radius) { inRounded = false; break; }
            }

            // Soft diagonal gradient
            const t = Math.max(0, Math.min(1, (x + y) / (size * 2 - 2)));
            const [r, g, b] = mix(c1, c2, t);

            // "X" glyph: two thick diagonal bands
            const cx0 = size / 2;
            const cy0 = size / 2;
            const half = size * 0.13;
            const d1 = Math.abs(cx0 - cx) + Math.abs(cy0 - cy); // main diagonal band (approx)
            const d2 = Math.abs((cx0 - cx) + (cy0 - cy));       // anti-diagonal
            const inX = (d1 < half || d2 < half) && Math.abs(cx - cy0) < half + 0.5 && Math.abs(cy - cx0) < half + 0.5;

            // Use a cleaner X: distance to two lines y=x and y=-x+c
            const band1 = Math.abs(cy - cx - (size / 2 - size / 2)) ; // placeholder
            const l1 = Math.abs((cx - cy0) - (cy - cx0)); // distance to main diag-ish
            const l2 = Math.abs((cx + cy) - size); // distance to anti diag
            const xShape = (l1 < half * 1.4 || l2 < half * 1.4);

            // Make sure we don't paint outside rounded corners
            const ok = inRounded;

            let rOut = r, gOut = g, bOut = b, aOut = 0;
            if (ok) {
                if (xShape) {
                    // white X with slight shadow
                    rOut = 255; gOut = 255; bOut = 255; aOut = 255;
                } else {
                    rOut = r; gOut = g; bOut = b; aOut = 255;
                }
            }

            px[i] = rOut;
            px[i + 1] = gOut;
            px[i + 2] = bOut;
            px[i + 3] = aOut;
        }
    }

    return encodePNG(px, size);
}

function crc32(buf) {
    let crc = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) {
        crc ^= buf[i];
        for (let j = 0; j < 8; j++) {
            crc = (crc >>> 1) ^ (0xEDB88320 & -(crc & 1));
        }
    }
    return (crc ^ 0xFFFFFFFF) >>> 0;
}

function chunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);
    const typeBuf = Buffer.from(type, 'ascii');
    const crcBuf = Buffer.alloc(4);
    crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
    return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePNG(raw, size) {
    const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(size, 0);
    ihdr.writeUInt32BE(size, 4);
    ihdr[8] = 8;  // bit depth
    ihdr[9] = 6;  // color type RGBA
    ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;

    // Apply filter byte 0 per scanline
    const stride = size * 4;
    const rawWithFilter = Buffer.alloc(stride * size + size);
    for (let y = 0; y < size; y++) {
        rawWithFilter[y * (stride + 1)] = 0;
        raw.copy(rawWithFilter, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
    }

    const compressed = zlib.deflateSync(rawWithFilter, { level: 9 });
    return Buffer.concat([
        sig,
        chunk('IHDR', ihdr),
        chunk('IDAT', compressed),
        chunk('IEND', Buffer.alloc(0))
    ]);
}

const sizes = [72, 96, 128, 144, 152, 192, 384, 512];
if (!fs.existsSync(OUT_DIR)) fs.mkdirSync(OUT_DIR, { recursive: true });

for (const s of sizes) {
    const png = createIcon(s);
    fs.writeFileSync(path.join(OUT_DIR, `icon-${s}.png`), png);
    console.log(`wrote icon-${s}.png (${png.length} bytes)`);
}

// Maskable icon (safe zone) - full bleed, same art scaled
const mask = createIcon(512);
fs.writeFileSync(path.join(OUT_DIR, 'icon-maskable-512.png'), mask);
console.log('wrote icon-maskable-512.png');

console.log('Done.');