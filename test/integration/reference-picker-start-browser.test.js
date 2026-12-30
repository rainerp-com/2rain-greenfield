"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_http_1 = require("node:http");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const editor_controls_js_1 = require("../../apps/web/src/editor-controls.js");
const surface_client_js_1 = require("../../apps/web/src/surface-client.js");
// SMALL-FIXES-269. The page's script is its last element, so on a slow line a
// person can type in a reference picker before the script has started: the
// `input` event is gone, and nothing else began a search. The server here sends
// the real control, holds the script back until the test has typed, and counts
// the searches.
const ROW = 'row-1';
const FIELD = 'northstar.app:field.order_customer';
const context = (lookup, focus = '') => ({
    row: { id: ROW, values: {} },
    field: {
        fieldId: FIELD,
        label: 'Customer',
        reference: { labelFieldIds: ['name'], detailFieldIds: [] },
    },
    noun: 'Customers',
    focus,
    generation: 0,
    seq: 0,
    selected: null,
    createOffered: false,
    lookup: lookup && {
        term: lookup.term,
        records: lookup.names.map((name, at) => ({
            recordId: `00000000-0000-4000-8000-00000000000${String(at)}`,
            values: { name },
        })),
        queryContinues: false,
        displayLimitReached: false,
    },
});
/** One picker, focused by the page when `focused`; the script waits. */
async function served(shown, run) {
    const searches = [];
    let held;
    const server = (0, node_http_1.createServer)((request, response) => {
        if (request.method !== 'POST') {
            response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
            const control = (0, editor_controls_js_1.renderReferenceControl)(context(shown));
            response.write(`<!doctype html><html lang="en"><head><title>Order</title><link rel="icon" href="data:,"></head><body><form id="draft-editor-form" method="post" action="/edit"></form>${control}<p id="draft-editor-live"></p>`);
            held = response;
            return;
        }
        let body = '';
        request.on('data', (chunk) => (body += chunk.toString()));
        request.on('end', () => {
            const term = new URLSearchParams(body).get(`draftSearch:${ROW}:${FIELD}`) ?? '';
            searches.push(term);
            const html = (0, editor_controls_js_1.renderReferenceLookup)(context({ term, names: ['Alpine Office Supply'] }));
            const id = /id="([^"]+)"/u.exec(html)[1];
            response.writeHead(200, {
                'content-type': 'text/html; charset=utf-8',
                'x-rain-fragment': 'fragment',
            });
            response.end(`<template data-fragment-target="${id}">${html}</template>`);
        });
    });
    await new Promise((done) => server.listen(0, '127.0.0.1', done));
    const browser = await test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        args: ['--no-proxy-server'],
    });
    try {
        const page = await browser.newPage();
        page.setDefaultTimeout(10_000);
        await page.goto(`http://127.0.0.1:${String(server.address().port)}/`, { waitUntil: 'commit' });
        await run(page, () => held.end(`<script>${surface_client_js_1.SURFACE_CLIENT_SCRIPT}</script></body></html>`), searches);
    }
    finally {
        await browser.close();
        server.closeAllConnections();
        await new Promise((done) => server.close(done));
    }
}
const started = (page) => page.locator('body[data-reference-enhanced]').waitFor();
(0, node_test_1.default)('text typed in a picker before the page has started is searched for, and the list opens', async () => {
    await served(null, async (page, start, searches) => {
        const box = page.getByRole('combobox', { name: 'Customer' });
        await box.fill('Alpine');
        start();
        await started(page);
        await (0, test_1.expect)(page.getByRole('option', { name: 'Alpine Office Supply' }), 'the list never opens for what was typed before the page started').toBeVisible({ timeout: 5_000 });
        await (0, test_1.expect)(box).toHaveAttribute('aria-expanded', 'true');
        strict_1.default.deepEqual(searches, ['Alpine']);
    });
});
(0, node_test_1.default)('a picker nobody typed in, or whose answer is on the page, begins no search at the start', async () => {
    await served(null, async (page, start, searches) => {
        await page.getByRole('combobox', { name: 'Customer' }).focus();
        start();
        await started(page);
        await page.waitForTimeout(400);
        strict_1.default.deepEqual(searches, []);
    });
    // The answer of an ordinary search is on the page already.
    await served({ term: 'Alp', names: ['Alpine Office Supply'] }, async (page, start, searches) => {
        const box = page.getByRole('combobox', { name: 'Customer' });
        await box.focus();
        start();
        await started(page);
        await page.waitForTimeout(400);
        await (0, test_1.expect)(box).toHaveAttribute('aria-expanded', 'true');
        strict_1.default.deepEqual(searches, []);
    });
});
