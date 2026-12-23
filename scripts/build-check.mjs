/**
 * XYNRA SYSTEM - Production build verification (static site + Vercel API).
 *
 * The app is plain ES modules served statically, so the "build" is a strict
 * integrity check: required files, HTML asset references, module imports,
 * JavaScript syntax, PWA manifest icons and Vercel routing configuration.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const rel = (p) => p.split(path.sep).join('/');
const abs = (p) => path.join(root, p);
const exists = (p) => fs.existsSync(abs(p));

function requireFile(relPath) {
    if (!exists(relPath)) errors.push(`Missing required file: ${relPath}`);
}

function readText(relPath) {
    try {
        return fs.readFileSync(abs(relPath), 'utf8');
    } catch (error) {
        errors.push(`Cannot read ${relPath}: ${error.message}`);
        return '';
    }
}

function readJson(relPath) {
    const text = readText(relPath);
    if (!text) return null;
    try {
        return JSON.parse(text);
    } catch (error) {
        errors.push(`Invalid JSON in ${relPath}: ${error.message}`);
        return null;
    }
}

// 1. Required shell/static files.
const requiredFiles = [
    'index.html',
    'manifest.json',
    'sw.js',
    'offline.html',
    'vercel.json',
    'api/index.js',
    'css/variables.css',
    'css/reset.css',
    'css/layout.css',
    'css/components.css',
    'css/pos.css',
    'css/dashboard.css',
    'css/reports.css',
    'css/inventory.css',
    'css/settings.css',
    'css/responsive.css',
    'js/main.js',
    'js/app.js',
    'js/api.js',
    'js/auth.js',
    'js/router.js',
    'js/state.js',
    'js/ui.js',
    'js/modal.js',
    'js/notification.js',
    'js/theme.js',
    'js/keyboard.js',
    'js/business-types.js',
    'js/export.js',
    'js/pos.js',
    'js/receipt.js',
    'js/transactions.js',
    'js/dashboard.js',
    'js/inventory.js',
    'js/reports.js',
    'js/settings.js',
    'js/stock-opname.js',
    'js/offline-db.js',
    'js/sync-manager.js',
    'js/connectivity.js'
];
requiredFiles.forEach(requireFile);

// 2. index.html references and critical shell elements.
const indexHtml = readText('index.html');
const localLinks = [...indexHtml.matchAll(/<link[^>]+href="([^"]+)"/g)]
    .map(m => m[1])
    .filter(href => !/^(https?:)?\/\//.test(href));
for (const href of localLinks) requireFile(href.replace(/^\.\//, ''));
const scriptSrcs = [...indexHtml.matchAll(/<script[^>]+src="([^"]+)"/g)]
    .map(m => m[1])
    .filter(src => !/^(https?:)?\/\//.test(src));
if (!scriptSrcs.some(src => src.endsWith('js/main.js'))) errors.push('index.html must load js/main.js');
for (const src of scriptSrcs) requireFile(src.replace(/^\.\//, ''));
if (!/<script[^>]+type="module"[^>]+src="js\/main\.js"/.test(indexHtml)) {
    errors.push('index.html must load js/main.js as an ES module');
}
const criticalIds = [
    'loading-screen', 'auth-layout', 'app-shell', 'auth-content', 'main-content',
    'sidebar', 'sidebar-overlay', 'menu-toggle', 'logout-btn', 'toast-container',
    'modal-container', 'global-search'
];
for (const id of criticalIds) {
    if (!indexHtml.includes(`id="${id}"`)) errors.push(`index.html missing #${id}`);
}

// 3. JS syntax checks and local ES import resolution.
const jsFiles = [
    ...requiredFiles.filter(f => f.startsWith('js/')),
    'api/index.js',
    'scripts/build-check.mjs'
];
for (const file of jsFiles) {
    if (!exists(file)) continue;
    const result = spawnSync(process.execPath, ['--check', abs(file)], { encoding: 'utf8' });
    if (result.status !== 0) {
        errors.push(`Syntax error in ${file}: ${(result.stderr || '').trim().split('\n').slice(0, 3).join(' | ')}`);
    }
    const source = readText(file);
    const importRegex = /(?:from\s+|import\s*\(\s*|import\s+)['"](\.{1,2}\/[^'"]+)['"]/g;
    for (const match of source.matchAll(importRegex)) {
        const specifier = match[1].split('?')[0];
        const target = path.resolve(path.dirname(abs(file)), specifier);
        if (!fs.existsSync(target)) {
            errors.push(`Broken import in ${file}: ${specifier}`);
        }
    }
}

// 4. PWA manifest and icons.
const manifest = readJson('manifest.json');
if (manifest) {
    if (!manifest.name) errors.push('manifest.json missing name');
    if (!Array.isArray(manifest.icons) || manifest.icons.length === 0) {
        errors.push('manifest.json must define icons');
    } else {
        for (const icon of manifest.icons) {
            if (!icon.src) errors.push('manifest.json icon missing src');
            else requireFile(String(icon.src).replace(/^\.\//, ''));
        }
    }
    for (const shortcut of manifest.shortcuts || []) {
        for (const icon of shortcut.icons || []) {
            if (icon.src) requireFile(String(icon.src).replace(/^\.\//, ''));
        }
    }
}

// 5. Vercel routing configuration.
const vercel = readJson('vercel.json');
if (vercel) {
    if (!Array.isArray(vercel.builds) || !vercel.builds.some(b => b.src === 'api/index.js' && b.use === '@vercel/node')) {
        errors.push('vercel.json must build api/index.js with @vercel/node');
    }
    if (!Array.isArray(vercel.builds) || !vercel.builds.some(b => b.src === 'index.html')) {
        errors.push('vercel.json must include index.html as a static build');
    }
    const routes = Array.isArray(vercel.routes) ? vercel.routes : [];
    if (!routes.some(r => r.src === '/api/(.*)' && r.dest === '/api/index.js')) {
        errors.push('vercel.json missing API route /api/(.*) -> /api/index.js');
    }
    if (!routes.some(r => r.src === '/(.*)' && r.dest === '/index.html')) {
        errors.push('vercel.json missing SPA fallback /(.*) -> /index.html');
    }
    const builtDestinations = new Set((vercel.builds || []).map(b => String(b.src || '').replace(/^\.?\//, '')));
    for (const route of routes) {
        if (route.dest && !route.dest.includes('$')) {
            const dest = String(route.dest).replace(/^\.?\//, '');
            if (!builtDestinations.has(dest)) {
                errors.push(`vercel.json route destination is not built: ${route.dest}`);
            }
        }
    }
}

// 6. Responsive guardrails.
const layoutCss = readText('css/layout.css');
const responsiveCss = readText('css/responsive.css');
if (!layoutCss.includes('@media (max-width: 1023px)')) errors.push('layout.css missing mobile/tablet breakpoint');
if (!responsiveCss.includes('@media (max-width: 639px)')) errors.push('responsive.css missing phone breakpoint');
if (!responsiveCss.includes('min-height: 44px')) errors.push('responsive.css missing 44px touch target rule');

if (errors.length) {
    console.error(`Build check FAILED (${errors.length} issue${errors.length === 1 ? '' : 's'}):`);
    for (const error of errors) console.error(` - ${error}`);
    process.exit(1);
}

const moduleCount = jsFiles.filter(exists).length;
console.log(`Build check OK: ${requiredFiles.length} required files, ${moduleCount} JS modules (syntax + imports),`);
console.log(`  ${localLinks.length} local CSS/asset links, ${manifest?.icons?.length || 0} manifest icons, Vercel routes verified.`);
