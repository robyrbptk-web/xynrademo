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
    assert.match(sw, /const CACHE_NAME = 'xynra-v1\.2\.0'/);
    assert.match(sw, /networkFirstAsset/);
    assert.match(sw, /STATIC_ASSET_PATHS\.has\(url\.pathname\)/);
    assert.doesNotMatch(sw, /STATIC_ASSETS\.some\(asset => url\.pathname === asset \|\| url\.pathname\.startsWith\(asset\)\)/);
    assert.match(sw, /self\.clients\.claim\(\)/);
    assert.match(sw, /client\.navigate\(client\.url\)/);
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
