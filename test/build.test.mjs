import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT } from './helpers.mjs';

test('production build check passes (static assets, modules, manifest, vercel routes)', () => {
    const result = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-check.mjs')], {
        cwd: ROOT,
        encoding: 'utf8'
    });
    assert.equal(result.status, 0, `build-check failed:\n${result.stdout}\n${result.stderr}`);
    assert.match(result.stdout, /Build check OK/);
});

test('service worker serves assets network-first, versions caches and refreshes stale clients', () => {
    const sw = fs.readFileSync(path.join(ROOT, 'sw.js'), 'utf8');
    assert.match(sw, /const CACHE_NAME = 'xynra-v1\.3\.0'/);
    assert.match(sw, /networkFirstAsset/);
    assert.match(sw, /STATIC_ASSET_PATHS\.has\(url\.pathname\)/);
    assert.doesNotMatch(sw, /STATIC_ASSETS\.some\(asset => url\.pathname === asset \|\| url\.pathname\.startsWith\(asset\)\)/);
    assert.match(sw, /self\.clients\.claim\(\)/);
    assert.match(sw, /client\.navigate\(client\.url\)/);
});

test('third-party dependencies never block app startup', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const externalScripts = [...html.matchAll(/<script[^>]+src="https?:\/\/[^"]+"[^>]*>/g)].map(m => m[0]);
    for (const tag of externalScripts) {
        assert.match(tag, /\b(async|defer)\b/, `external script must not block parsing: ${tag}`);
    }
    const htmlWithoutNoscript = html.replace(/<noscript>[\s\S]*?<\/noscript>/gi, '');
    const fontLinks = [...htmlWithoutNoscript.matchAll(/<link[^>]+fonts\.googleapis\.com[^>]*>/g)].map(m => m[0]);
    assert.ok(fontLinks.length > 0, 'expected web font link');
    for (const tag of fontLinks) {
        if (tag.includes('preconnect')) continue;
        assert.match(tag, /media="print"/, `font stylesheet must be non-blocking: ${tag}`);
    }
    const mainJs = fs.readFileSync(path.join(ROOT, 'js/main.js'), 'utf8');
    assert.match(mainJs, /setTimeout\(hideLoading, 300\)/, 'loading screen must hide right after app init');
    const hideIdx = mainJs.indexOf('const hideLoading');
    const offlineIdx = mainJs.indexOf('OfflineDB.initOfflineData()');
    assert.ok(hideIdx > 0 && offlineIdx > hideIdx, 'offline init must run after loading screen hide is scheduled');
});

test('brand logo asset stays lightweight for fast first paint', () => {
    const logo = path.join(ROOT, 'assets', 'logo-xynra.png');
    assert.ok(fs.existsSync(logo), 'assets/logo-xynra.png must exist');
    const { size } = fs.statSync(logo);
    assert.ok(size < 100 * 1024, `logo-xynra.png should stay under 100KB, got ${size} bytes`);
});

test('deployed page shell uses relative static assets and SPA fallback config', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    assert.match(html, /<script type="module" src="js\/main\.js"><\/script>/);
    assert.match(html, /<link rel="stylesheet" href="css\/responsive\.css">/);
    assert.doesNotMatch(html, /<%|{{.*}}/, 'index.html must not contain unresolved template markers');

    const vercel = JSON.parse(fs.readFileSync(path.join(ROOT, 'vercel.json'), 'utf8'));
    const fallback = vercel.routes.findIndex(r => r.src === '/(.*)' && r.dest === '/index.html');
    const apiRoute = vercel.routes.findIndex(r => r.src === '/api/(.*)' && r.dest === '/api/index.js');
    assert.ok(apiRoute >= 0 && fallback > apiRoute, 'API route must be matched before the SPA fallback');
});
