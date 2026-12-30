"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_events_1 = require("node:events");
const node_test_1 = __importDefault(require("node:test"));
const node_zlib_1 = require("node:zlib");
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const surface_assets_js_1 = require("../../apps/web/src/surface-assets.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const helpers_js_1 = require("../../apps/web/test/helpers.js");
// SPEED-1 slice 5: the stylesheet is served once from its content-hash route,
// immutable and precompressed; pages link it; the CSP admits no inline style.
(0, node_test_1.default)('the shell skip link is visually hidden until focused', async () => {
    const html = await (0, helpers_js_1.demoEntry)().run({}, (view) => (0, surface_runtime_js_1.renderSurfaceRuntime)(view, '/').html);
    strict_1.default.match(html, /<a class="skip-link" href="#surface-content">Skip to content<\/a>/u);
    strict_1.default.match(html, /<main id="surface-content" tabindex="-1">/u);
    strict_1.default.doesNotMatch(html, /<a[^>]*class="skip-link"[^>]*(?:hidden|tabindex|autofocus)/u);
    strict_1.default.match(surface_runtime_js_1.SURFACE_STYLESHEET.css, /\.skip-link:not\(:focus\)\{clip-path:inset\(50%\)\}/u);
});
(0, node_test_1.default)('SPEED-1 assets: the stylesheet route is immutable and compressed; pages link it under style-src self', async () => {
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)(
    // The asset route and an unknown route never reach request entry.
    {});
    server.listen(0, '127.0.0.1');
    await (0, node_events_1.once)(server, 'listening');
    const base = `http://127.0.0.1:${String(server.address().port)}`;
    try {
        strict_1.default.match(surface_runtime_js_1.SURFACE_STYLESHEET.href, /^\/assets\/surface-[0-9a-f]{20}\.css$/u);
        const raw = async (encoding) => {
            const { request } = await import('node:http');
            return new Promise((resolve, reject) => {
                const outgoing = request(`${base}${surface_runtime_js_1.SURFACE_STYLESHEET.href}`, { headers: { 'accept-encoding': encoding } }, (incoming) => {
                    const chunks = [];
                    incoming.on('data', (chunk) => chunks.push(chunk));
                    incoming.on('end', () => {
                        resolve({
                            body: Buffer.concat(chunks),
                            headers: incoming.headers,
                            status: incoming.statusCode ?? 0,
                        });
                    });
                });
                outgoing.on('error', reject);
                outgoing.end();
            });
        };
        const brotli = await raw('gzip, br');
        strict_1.default.equal(brotli.status, 200);
        strict_1.default.equal(brotli.headers['cache-control'], 'public, max-age=31536000, immutable');
        strict_1.default.equal(brotli.headers['content-type'], 'text/css; charset=utf-8');
        strict_1.default.equal(brotli.headers['content-encoding'], 'br');
        strict_1.default.equal((0, node_zlib_1.brotliDecompressSync)(brotli.body).toString('utf8'), surface_runtime_js_1.SURFACE_STYLESHEET.css);
        const gzip = await raw('gzip');
        strict_1.default.equal(gzip.headers['content-encoding'], 'gzip');
        strict_1.default.equal((0, node_zlib_1.gunzipSync)(gzip.body).toString('utf8'), surface_runtime_js_1.SURFACE_STYLESHEET.css);
        const identity = await raw('identity, br;q=0');
        strict_1.default.equal(identity.headers['content-encoding'], undefined);
        strict_1.default.equal(identity.body.toString('utf8'), surface_runtime_js_1.SURFACE_STYLESHEET.css);
        // Another hash is not the stylesheet; a page is personal and no-store,
        // links the stylesheet, and carries no inline style.
        const stale = await fetch(`${base}/assets/surface-00000000000000000000.css`);
        strict_1.default.equal(stale.status, 404);
        strict_1.default.equal(stale.headers.get('cache-control'), 'no-store');
        const csp = stale.headers.get('content-security-policy') ?? '';
        strict_1.default.match(csp, /style-src 'self';/u);
        strict_1.default.match(csp, /font-src 'self';/u);
        strict_1.default.doesNotMatch(csp, /unsafe-inline/u);
        const page = await stale.text();
        strict_1.default.ok(page.includes(`<link rel="stylesheet" href="${surface_runtime_js_1.SURFACE_STYLESHEET.href}">`));
        strict_1.default.doesNotMatch(page, /<style\b|\sstyle=/u);
        // The fonts: their own stylesheet, every face a pinned WOFF2 on its own
        // immutable route; nothing from a font host.
        strict_1.default.ok(page.includes(`<link rel="stylesheet" href="${surface_assets_js_1.FONT_STYLESHEET_HREF}">`));
        const fonts = await fetch(`${base}${surface_assets_js_1.FONT_STYLESHEET_HREF}`);
        strict_1.default.equal(fonts.status, 200);
        const faces = await fonts.text();
        const urls = [...faces.matchAll(/url\(([^)]+)\)/gu)].map((match) => match[1]);
        strict_1.default.equal(urls.length, 12, 'six faces, Latin and Latin Extended each');
        // VISUAL V1b: the interface face is Inter; Plex Sans is no longer served.
        for (const family of ['Inter', 'IBM Plex Serif', 'IBM Plex Mono'])
            strict_1.default.ok(faces.includes(`font-family:'${family}'`), family);
        strict_1.default.ok(!faces.includes('IBM Plex Sans'), 'Plex Sans retired');
        strict_1.default.match(faces, /font-family:'Inter';[^}]*font-weight:600/u);
        for (const url of urls) {
            strict_1.default.match(url, /^\/assets\/(?:inter|ibm-plex-[a-z]+)-latin(?:-ext)?-[456]00-normal-[0-9a-f]{20}\.woff2$/u);
            const font = await fetch(`${base}${url}`);
            strict_1.default.equal(font.status, 200);
            strict_1.default.equal(font.headers.get('content-type'), 'font/woff2');
            strict_1.default.equal(font.headers.get('cache-control'), 'public, max-age=31536000, immutable');
            strict_1.default.equal(Buffer.from(await font.arrayBuffer())
                .subarray(0, 4)
                .toString('latin1'), 'wOF2');
        }
    }
    finally {
        server.close();
    }
});
(0, node_test_1.default)('SPEED-1 assets: no web template carries an inline style the CSP would refuse', async () => {
    const { readdirSync, readFileSync } = await import('node:fs');
    const offenders = readdirSync('apps/web/src')
        .filter((name) => name.endsWith('.ts'))
        .filter((name) => /<style\b|\sstyle="/u.test(readFileSync(`apps/web/src/${name}`, 'utf8')))
        // CODE-SCREEN-1: the page in a drawing's frame is no page of the shell. It
        // is answered with a policy of its own, which allows its one style sheet
        // by hash and no other (test/unit/drawing-frame.test.ts asks the policy).
        .filter((name) => name !== 'drawings.ts');
    strict_1.default.deepEqual(offenders, []);
    const frame = readFileSync('apps/web/src/drawings.ts', 'utf8');
    strict_1.default.equal(frame.match(/<style\b/gu)?.length, 1);
    strict_1.default.doesNotMatch(frame, /\sstyle="/u);
    strict_1.default.match(frame, /`style-src 'sha256-\$\{createHash\('sha256'\)\.update\(style\)/u);
});
(0, node_test_1.default)('SPEED-1 assets: a page is compressed when the client accepts it, and stays no-store', async () => {
    const html = `<!doctype html><p>${'Purchase order '.repeat(400)}</p>`;
    const server = (0, app_server_js_1.createSurfaceRuntimeServer)({
        run: async () => ({ html, statusCode: 200 }),
    });
    server.listen(0, '127.0.0.1');
    await (0, node_events_1.once)(server, 'listening');
    const { request } = await import('node:http');
    const get = (encoding) => new Promise((resolve, reject) => {
        const outgoing = request(`http://127.0.0.1:${String(server.address().port)}/`, { headers: { 'accept-encoding': encoding } }, (incoming) => {
            const chunks = [];
            incoming.on('data', (chunk) => chunks.push(chunk));
            incoming.on('end', () => {
                resolve({ body: Buffer.concat(chunks), headers: incoming.headers });
            });
        });
        outgoing.on('error', reject);
        outgoing.end();
    });
    try {
        const compressed = await get('br');
        strict_1.default.equal(compressed.headers['content-encoding'], 'br');
        strict_1.default.equal(compressed.headers['cache-control'], 'no-store');
        strict_1.default.equal(compressed.headers.vary, 'accept-encoding');
        strict_1.default.equal((0, node_zlib_1.brotliDecompressSync)(compressed.body).toString('utf8'), html);
        strict_1.default.ok(compressed.body.length < html.length / 4);
        const plain = await get('identity');
        strict_1.default.equal(plain.headers['content-encoding'], undefined);
        strict_1.default.equal(plain.body.toString('utf8'), html);
    }
    finally {
        server.close();
    }
});
