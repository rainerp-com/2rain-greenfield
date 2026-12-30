"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.closedPage = closedPage;
exports.clickedPages = clickedPages;
/**
 * FILE-OFF-1 on the pages, by clicking: Ben adds two photos, takes one off
 * with a reason and puts it back; Ana does the same with a file of the panel;
 * what holds a file is said in words.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const test_1 = require("@playwright/test");
const file_off_world_js_1 = require("./file-off-world.js");
const addressOf = (w, { surfaceId, recordId }) => {
    const url = new URL('/', w.app.baseUrl);
    const local = surfaceId.slice(`${file_off_world_js_1.NS}surface.`.length, -'_detail'.length);
    url.searchParams.set('surface', surfaceId);
    url.searchParams.set('record', recordId);
    url.searchParams.set(`${file_off_world_js_1.NS}parameter.${local}_get_legal_entity_scope`, file_off_world_js_1.COMPANY);
    return url;
};
/** Closed, a record's page holds the parts inert, and the list does not say
 * that they are to be used. */
async function closedPage(w, at) {
    const page = await fetch(addressOf(w, at), {
        headers: { cookie: 'northstar-demo-actor=manager' },
    });
    const html = await page.text();
    strict_1.default.equal(page.status, 200);
    strict_1.default.match(html, /data-documents=/u);
    // Its own script names the parts too.
    const shown = html
        .replace(/<template data-files-off-parts>.*?<\/template>/u, '')
        .replace(/<script\b[^>]*>.*?<\/script>/gsu, '');
    strict_1.default.match(html, /<template data-files-off-parts>/u);
    strict_1.default.doesNotMatch(shown, /data-files-off/u);
    const said = async () => {
        const list = new URL('/documents', w.app.baseUrl);
        list.search = new URLSearchParams({
            surface: at.surfaceId,
            record: at.recordId,
            company: file_off_world_js_1.COMPANY,
            mode: 'list',
        }).toString();
        const answer = await fetch(list, {
            headers: { cookie: 'northstar-demo-actor=manager' },
        });
        strict_1.default.equal(answer.status, 200);
        return answer.headers.get('x-files-off');
    };
    strict_1.default.equal(await said(), null);
}
async function clickedPages(w) {
    const browser = await test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    const as = async (actor, at) => {
        const context = await browser.newContext();
        await context.addCookies([
            { name: 'northstar-demo-actor', value: actor, url: w.app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        await page.goto(addressOf(w, at).href);
        return page;
    };
    try {
        const at = await w.record('Repairs', 'J-15');
        const ben = await as('buyer', at);
        const off = ben.locator('section[data-files-off]');
        const tiles = ben.locator('[data-files-grid] [data-file-link]');
        strict_1.default.equal(await off.isVisible(), false, 'nothing was taken off yet');
        await ben.locator('[data-files-input]').setInputFiles(['front.png', 'plate.png'].map((name) => ({
            name,
            mimeType: 'image/png',
            buffer: file_off_world_js_1.PIXEL,
        })));
        await ben.getByRole('button', { name: 'Take off plate.png' }).click();
        strict_1.default.match(await off.innerText(), /Why is “plate\.png” taken off\?/u);
        await off.getByRole('textbox').fill('wrong machine');
        await off.getByRole('button', { name: 'Take off', exact: true }).click();
        await off.getByRole('link', { name: 'Open plate.png' }).waitFor();
        await ben.waitForFunction(() => document.querySelectorAll('[data-files-grid] [data-file-link]')
            .length === 1);
        strict_1.default.match(await off.innerText(), /taken off by Ben Okafor: wrong machine/u);
        strict_1.default.equal(await tiles.getAttribute('data-file-name'), 'front.png');
        // Ana reads it too, opens the file from there and puts it back.
        const ana = await as('manager', at);
        const seen = ana.locator('section[data-files-off]');
        const link = seen.getByRole('link', { name: 'Open plate.png' });
        const opened = await ana.request.get((await link.getAttribute('href')));
        strict_1.default.deepEqual(await opened.body(), file_off_world_js_1.PIXEL);
        await seen.getByRole('button', { name: 'Put back plate.png' }).click();
        await ana.waitForFunction(() => document.querySelectorAll('[data-files-grid] [data-file-link]')
            .length === 2);
        strict_1.default.match(await seen.innerText(), /put back by Ana Ruiz/u);
        // Ben's page is an old one now: he is told, and sees what stands.
        await off.getByRole('button', { name: 'Put back plate.png' }).click();
        await off.getByText('Somebody changed this file a moment ago').waitFor();
        strict_1.default.match(await off.innerText(), /put back by Ana Ruiz/u);
        // A file without a place of its own, and an invoice that holds it.
        const bill = await w.invoice();
        await w.owner.at(bill.at).add('front.png', false);
        const number = await bill.issue();
        const sheet = await as('manager', bill.at);
        await sheet.locator('details[data-documents] > summary').click();
        await sheet.getByRole('button', { name: 'Take off front.png' }).click();
        const held = sheet.locator('section[data-files-off]');
        await held.getByRole('textbox').fill('not this one');
        await held.getByRole('button', { name: 'Take off', exact: true }).click();
        await held
            .getByText(`“front.png” stays: invoice ${number} was issued with it.`)
            .waitFor();
        await held.getByRole('button', { name: 'Keep it' }).click();
        strict_1.default.equal(await held.isVisible(), false);
    }
    finally {
        await browser.close();
    }
}
