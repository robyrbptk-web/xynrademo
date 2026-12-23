import { JSDOM } from 'jsdom';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import apiHandler from '../api/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');

let bootCounter = 0;

/**
 * Adapt the Vercel serverless handler so the browser's fetch('/api/...')
 * hits the real mock API in-process. This exercises real request/response
 * shapes without needing a network server.
 */
export function callApi(reqPath, init = {}) {
    const method = (init.method || 'GET').toUpperCase();
    const headers = init.headers || {};
    let body = init.body;
    const isFormDataLike = body && typeof body === 'object' &&
        (Object.prototype.toString.call(body) === '[object FormData]' ||
            (typeof body.append === 'function' && typeof body.getAll === 'function'));
    if (body && typeof body === 'object' && !isFormDataLike) {
        body = JSON.stringify(body);
    }

    const req = {
        method,
        url: `/api${reqPath}`,
        headers,
        body
    };

    return new Promise((resolve, reject) => {
        const responseHeaders = {};
        let settled = false;
        const finish = (status, payload, contentType) => {
            if (settled) return;
            settled = true;
            const outHeaders = { ...responseHeaders };
            if (contentType) outHeaders['content-type'] = contentType;
            resolve(new Response(payload, { status, headers: outHeaders }));
        };
        const res = {
            statusCode: 200,
            setHeader(name, value) {
                responseHeaders[String(name).toLowerCase()] = value;
            },
            getHeader(name) {
                return responseHeaders[String(name).toLowerCase()];
            },
            status(code) {
                this.statusCode = code;
                return this;
            },
            json(data) {
                finish(this.statusCode, JSON.stringify(data), 'application/json');
                return this;
            },
            send(data) {
                const existingType = responseHeaders['content-type'];
                finish(this.statusCode, typeof data === 'string' ? data : JSON.stringify(data), existingType || 'text/plain; charset=utf-8');
                return this;
            },
            end(data = '') {
                finish(this.statusCode, typeof data === 'string' ? data : JSON.stringify(data));
                return this;
            }
        };

        try {
            const result = apiHandler(req, res);
            if (result && typeof result.then === 'function') {
                result.catch(reject);
            }
            // If handler returned without responding, surface a failed response.
            setTimeout(() => {
                if (!settled) reject(new Error(`API handler did not respond for ${method} ${reqPath}`));
            }, 2000).unref?.();
        } catch (error) {
            reject(error);
        }
    });
}

export class FakeChart {
    static instances = [];

    constructor(ctx, config) {
        this.ctx = ctx;
        this.config = config;
        this.destroyed = false;
        FakeChart.instances.push(this);
    }

    destroy() {
        this.destroyed = true;
    }
}

/**
 * Boot the real index.html + js/main.js inside jsdom using the real API mock.
 * Returns the JSDOM window, app instance and helper methods.
 */
export async function bootApp(options = {}) {
    const {
        hash = '',
        localStorage: seedStorage = {},
        failApi = false,
        stubChart = true,
        online = true
    } = options;

    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const url = `https://xynra.test/${hash}`;
    const dom = new JSDOM(html, {
        url,
        runScripts: 'outside-only',
        pretendToBeVisual: true
    });
    const { window } = dom;

    if (!online) {
        Object.defineProperty(window.navigator, 'onLine', { value: false, configurable: true });
    }

    // Seed storage before app boot
    window.localStorage.clear();
    window.sessionStorage.clear();
    for (const [key, value] of Object.entries(seedStorage)) {
        window.localStorage.setItem(key, typeof value === 'string' ? value : JSON.stringify(value));
    }

    const consoleErrors = [];
    const originalConsoleError = console.error;
    console.error = (...args) => {
        consoleErrors.push(args.map(String).join(' '));
    };

    const g = globalThis;
    const define = (key, value) => {
        Object.defineProperty(g, key, { value, configurable: true, writable: true });
    };

    define('window', window);
    define('document', window.document);
    define('localStorage', window.localStorage);
    define('sessionStorage', window.sessionStorage);
    define('navigator', window.navigator);
    define('location', window.location);
    define('history', window.history);
    define('Event', window.Event);
    define('CustomEvent', window.CustomEvent);
    define('FormData', window.FormData);
    define('HTMLElement', window.HTMLElement);
    define('Element', window.Element);
    define('Node', window.Node);
    define('getComputedStyle', window.getComputedStyle.bind(window));
    define('requestAnimationFrame', (cb) => window.setTimeout(() => cb(Date.now()), 0));
    define('cancelAnimationFrame', (id) => window.clearTimeout(id));
    const fallbackMatchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
    if (typeof window.matchMedia !== 'function') window.matchMedia = fallbackMatchMedia;
    define('matchMedia', window.matchMedia.bind(window));

    if (stubChart) {
        FakeChart.instances = [];
        define('Chart', FakeChart);
        window.Chart = FakeChart;
    }

    const fetchImpl = async (input, init = {}) => {
        const rawUrl = typeof input === 'string' ? input : input?.url || String(input);
        const parsed = new URL(rawUrl, 'https://xynra.test');
        if (parsed.pathname.startsWith('/api/')) {
            const apiDown = typeof failApi === 'function' ? !!failApi() : !!failApi;
            if (apiDown) {
                return new Response(JSON.stringify({ error: 'Simulated API outage' }), {
                    status: 503,
                    headers: { 'content-type': 'application/json' }
                });
            }
            return callApi(parsed.pathname.replace(/^\/api/, '') + parsed.search, init);
        }
        return new Response('Not found', { status: 404 });
    };
    define('fetch', fetchImpl);
    window.fetch = fetchImpl;

    // Browser APIs jsdom does not provide.
    class FakeAudio {
        constructor(src = '') { this.src = src; this.volume = 1; }
        play() { return Promise.resolve(); }
        pause() {}
    }
    define('Audio', FakeAudio);
    window.Audio = FakeAudio;

    if (!window.indexedDB) {
        // Provide a minimal in-memory IndexedDB implementation so offline-db.js
        // can open, create stores, and run transactions in jsdom tests. This is
        // a test-only fake, not part of the shipped application.
        const stores = new Map(); // storeName -> Map<key, record>

        class FakeIDBRequest {
            constructor() {
                this.onsuccess = null;
                this.onerror = null;
                this.result = undefined;
                this.error = null;
                this._settled = false;
            }
            _resolve(value) {
                this.result = value;
                this._settled = true;
                if (this.onsuccess) this.onsuccess({ target: { result: value }, type: 'success' });
            }
            _reject(err) {
                this.error = err;
                this._settled = true;
                if (this.onerror) this.onerror({ target: { error: err }, type: 'error' });
            }
        }

        /** Create a request that resolves asynchronously on the next microtask. */
        function requestWith(value) {
            const req = new FakeIDBRequest();
            queueMicrotask(() => req._resolve(value));
            return req;
        }

        class FakeIDBTransaction {
            constructor(storeNames, mode) {
                this.storeNames = storeNames;
                this.mode = mode;
                this.oncomplete = null;
                this.onerror = null;
                this.onabort = null;
                this._completed = false;
                this._stores = {};
                for (const name of storeNames) {
                    if (!stores.has(name)) stores.set(name, new Map());
                    const store = stores.get(name);
                    this._stores[name] = {
                        put: (record) => {
                            const key = record && record.id !== undefined ? record.id : record && record.key;
                            stores.get(name).set(key, record);
                            return requestWith(record);
                        },
                        get: (key) => requestWith(stores.get(name).get(key)),
                        getAll: () => requestWith(Array.from(stores.get(name).values())),
                        delete: (key) => requestWith(stores.get(name).delete(key)),
                        clear: () => { stores.get(name).clear(); return requestWith(undefined); },
                        index: (indexName) => ({
                            get: (key) => {
                                const values = Array.from(stores.get(name).values());
                                const found = values.find(v => v && v[indexName] === key);
                                return requestWith(found);
                            },
                            getAll: (key) => {
                                const values = Array.from(stores.get(name).values());
                                let filtered = values;
                                if (key !== undefined) filtered = values.filter(v => v && v[indexName] === key);
                                return requestWith(filtered);
                            },
                            count: (key) => {
                                const values = Array.from(stores.get(name).values());
                                let filtered = values;
                                if (key !== undefined) filtered = values.filter(v => v && v[indexName] === key);
                                return requestWith(filtered.length);
                            }
                        })
                    };
                }
                // Fire oncomplete asynchronously so awaiting callers proceed.
                setTimeout(() => { this._completed = true; if (this.oncomplete) this.oncomplete(); }, 0);
            }
            objectStore(name) { return this._stores[name]; }
        }

        class FakeIDBDatabase {
            constructor() {
                this.objectStoreNames = new Set();
                this.onversionchange = null;
            }
            createObjectStore(name, opts = {}) {
                this.objectStoreNames.add(name);
                if (!stores.has(name)) stores.set(name, new Map());
            }
            transaction(names, mode) {
                const list = Array.isArray(names) ? names : [names];
                return new FakeIDBTransaction(list, mode);
            }
            close() {}
        }

        const fakeDB = new FakeIDBDatabase();
        const openRequest = new FakeIDBRequest();
        openRequest.result = fakeDB;

        const indexedDB = {
            open: (name, version) => {
                // If a higher version is requested, simulate upgrade by creating missing stores.
                if (version > 1) {
                    for (const s of ['products','categories','units','suppliers','customers','settings','paymentMethods','taxRates','printers','transactions','syncQueue','stockMovements','stockOpname','meta','offlineSession']) {
                        if (!fakeDB.objectStoreNames.has(s)) {
                            fakeDB.createObjectStore(s, { keyPath: 'id' });
                        }
                    }
                }
                // Resolve asynchronously to mimic real IndexedDB.
                setTimeout(() => openRequest._resolve(fakeDB), 0);
                return openRequest;
            },
            // Minimal IDBKeyRange shim used by offline-db.js getDueSyncItems().
            IDBKeyRange: {
                upperBound: (bound) => ({ __upperBound: bound })
            }
        };
        define('indexedDB', indexedDB);
        window.indexedDB = indexedDB;

        // Global IDBKeyRange shim used by offline-db.js getDueSyncItems().
        define('IDBKeyRange', {
            upperBound: (bound) => ({ __upperBound: bound })
        });
        window.IDBKeyRange = { upperBound: (bound) => ({ __upperBound: bound }) };
    }

    // Boot real main.js (fresh module instance per boot via query string).
    const mainUrl = new URL(`../js/main.js?boot=${++bootCounter}`, import.meta.url).href;
    await import(mainUrl);

    // jsdom normally dispatches DOMContentLoaded itself shortly after parsing.
    // Only dispatch manually if that native event was missed.
    const ready = new Promise((resolve) => {
        if (window.XYNRA?.initialized) return resolve();
        window.addEventListener('xynra:app:ready', () => resolve(), { once: true });
        window.setTimeout(() => {
            if (!window.XYNRA) {
                window.document.dispatchEvent(new window.Event('DOMContentLoaded'));
            }
        }, 100);
        window.setTimeout(() => resolve(), 5000);
    });
    await ready;
    await waitFor(() => window.XYNRA?.initialized === true, 4000).catch(() => {});

    // Let main.js finish its post-init layout/offline code and hide loading timer.
    await sleep(30);

    const app = window.XYNRA;

    return {
        dom,
        window,
        document: window.document,
        app,
        consoleErrors,
        bootError: consoleErrors.find(line => line.includes('Failed to initialize XYNRA SYSTEM')) || null,
        waitFor: (fn, timeout = 4000) => waitFor(fn, timeout),
        navigate: async (targetHash) => {
            window.location.hash = targetHash;
            await sleep(20);
        },
        cleanup() {
            try {
                if (app?.currentPage && typeof app.getPageModule === 'function') {
                    app.getPageModule(app.currentPage)?.destroy?.();
                }
            } catch (_) { /* ignore */ }
            try { app?.modules?.dashboard?.destroy?.(); } catch (_) { /* ignore */ }
            try { app?.modules?.reports?.destroy?.(); } catch (_) { /* ignore */ }
            try { app?.modules?.syncManager?.destroy?.(); } catch (_) { /* ignore */ }
            // Also destroy the window-level SyncManager created by main.js boot.
            try { window.SyncManager?.destroy?.(); } catch (_) { /* ignore */ }
            try { window.ConnectivityIndicator?.destroy?.(); } catch (_) { /* ignore */ }
            try { closeOfflineDB(); } catch (_) { /* ignore */ }
            if (app?.modules?.router) app.modules.router._redirectDepth = 0;
            // Clear any lingering timers/intervals so the test process exits cleanly.
            try {
                const maxId = setTimeout(() => {}, 0);
                for (let id = 1; id < maxId; id++) clearTimeout(id);
                for (let id = 1; id < maxId; id++) clearInterval(id);
            } catch (_) { /* ignore */ }
            try { window.close(); } catch (_) { /* ignore */ }
            console.error = originalConsoleError;
            window.XYNRA = null;
        }
    };
}

// Close any open IndexedDB handle so test boots don't share cache state.
import { closeDB as closeOfflineDB } from '../js/offline-db.js';

export function sleep(ms = 0) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export async function waitFor(predicate, timeout = 4000, interval = 15) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
        try {
            const value = predicate();
            if (value) return value;
        } catch (_) { /* keep polling */ }
        await sleep(interval);
    }
    throw new Error(`waitFor timed out after ${timeout}ms`);
}

export async function loginViaForm(window, username = 'admin', password = 'tauhid12') {
    const document = window.document;
    await waitFor(() => document.getElementById('login-form'));
    document.getElementById('username').value = username;
    document.getElementById('password').value = password;
    const form = document.getElementById('login-form');
    form.dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await sleep(30);
}
