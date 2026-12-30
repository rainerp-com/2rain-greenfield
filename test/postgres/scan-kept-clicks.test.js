"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-702 (estimate 120 s)
/**
 * SCAN-1 in Chromium, on record types a tea house made up: no scan is lost
 * without a word. A scan that opens a page keeps those after it, and that page
 * takes them in their order or names them. The camera says “Read” only when a
 * page of the tab took the code. The browser's reader is a stand-in here.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const postgres_js_1 = require("../helpers/postgres.js");
const scan_buttons_js_1 = require("../helpers/scan-buttons.js");
const scanner_keys_js_1 = require("../helpers/scanner-keys.js");
const N = 'northstar.app:';
const [KETTLES, WALKS] = ['custom_kettles', 'custom_walks'];
const entity = (local) => `${N}entity.${local}`;
const type = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
const DESIGN = (0, scan_buttons_js_1.withButtons)([
    type('Kettles'),
    type('Walks'),
    {
        kind: 'addLineTable',
        entity: entity(WALKS),
        label: 'Taken along',
        fields: [
            { label: 'Note', type: 'text' },
            { label: 'How many', type: 'decimal', scale: 0 },
        ],
    },
    {
        kind: 'addLink',
        entity: entity(`${WALKS}_lines`),
        target: entity(KETTLES),
        label: 'Kettle',
    },
    {
        kind: 'declareRecordCodes',
        entity: entity(KETTLES),
        codes: 'add',
        camera: 'on',
    },
], [
    {
        page: `${N}surface.${WALKS}_detail`,
        act: 'countLine',
        label: 'Take a kettle along',
        scanned: 'what',
    },
    {
        page: `${N}surface.${KETTLES}_detail`,
        act: 'openCamera',
        label: 'Read a tag',
        everyPage: true,
    },
]);
(0, node_test_1.default)('no scan is lost without a word, by a scanner and by the camera', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('scan-kept-clicks', async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)(DESIGN),
            databaseUrl,
            port: 0,
            tenantSlug: 'scan-kept-clicks',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl);
        const browser = await test_1.chromium.launch({
            args: [
                '--use-fake-device-for-media-stream',
                '--use-fake-ui-for-media-stream',
            ],
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const headers = { cookie: 'northstar-demo-actor=manager' };
            const made = async (of, name, code) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await world.invoke(`${of}_create`, {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [`${N}field.${of}_name`]: name },
                    relations: {},
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                if (code)
                    await app.runtime.entry.run({ headers }, (view) => app.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, { entityId: entity(of), recordId }, code));
                return recordId;
            };
            const red = await made(KETTLES, 'Red kettle', 'KT-100');
            const blue = await made(KETTLES, 'Blue kettle', 'KT-200');
            await made(KETTLES, 'Green kettle', 'KT-300');
            const walk = await made(WALKS, 'Garden walk');
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                },
            ]);
            const scan = (page, code) => (0, scanner_keys_js_1.scannerTypes)(page, code);
            const walkPage = `${app.baseUrl}/?surface=${N}surface.${WALKS}_detail&record=${walk}&${N}parameter.${WALKS}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`;
            const list = `${app.baseUrl}/?surface=${N}surface.${KETTLES}_list&${N}parameter.${KETTLES}_list_legal_entity_scope=${agent_world_js_1.COMPANY}`;
            const opened = async (address) => {
                const page = await context.newPage();
                page.setDefaultTimeout(30_000);
                await page.goto(address);
                return page;
            };
            /** Each kettle on the lines of the open form, with how many. */
            const counted = (page) => page.locator('.draft-lines-panel').evaluate((panel) => [...panel.querySelectorAll('[data-draft-line]')]
                .map((line) => {
                const box = [...line.querySelectorAll('input')].find(({ name }) => name.endsWith('_how_many'));
                const kettle = /(?:Red|Blue|Green) kettle/u.exec(`${line.textContent} ${[...line.querySelectorAll('input')].map(({ value }) => value).join(' ')}`);
                return `${kettle?.[0] ?? '?'} ${box?.value ?? '?'}`;
            })
                .sort());
            const until = async (page, ok) => {
                let rows = [];
                for (let turn = 0; turn < 60; turn += 1) {
                    rows = await counted(page).catch(() => rows);
                    if (ok(rows))
                        break;
                    await page.waitForTimeout(250);
                }
                return rows;
            };
            const said = (page) => page.locator('[data-scan-said]');
            /** Holds back every answer whose address has this in it. */
            const hold = async (page, part) => {
                let release = () => { };
                let seen = () => { };
                const free = new Promise((resolve) => (release = resolve));
                const asked = new Promise((resolve) => (seen = resolve));
                const which = (url) => url.search.includes(part);
                await page.route(which, async (route) => {
                    seen();
                    await free;
                    await route.continue().catch(() => undefined);
                });
                return {
                    asked: Promise.race([
                        asked,
                        new Promise((_resolve, reject) => setTimeout(() => reject(new Error(`nothing asked for ${part}`)), 60_000).unref()),
                    ]),
                    release: () => release(),
                    end: () => page.unroute(which),
                };
            };
            await t.test('scans made while the form opens are on it, in their order', async () => {
                const page = await opened(walkPage);
                const held = await hold(page, 'start=');
                await scan(page, 'KT-100');
                await held.asked;
                await scan(page, 'KT-200');
                await scan(page, 'KT-100');
                held.release();
                await page.waitForURL('**count=**');
                strict_1.default.deepEqual(await until(page, (rows) => rows.includes('Red kettle 2')), ['Blue kettle 1', 'Red kettle 2']);
                // Loaded again, the page takes none of them a second time.
                await page.reload();
                await page.waitForTimeout(1500);
                strict_1.default.ok(!(await counted(page)).some((row) => row.startsWith('Blue')));
                await page.close();
            });
            await t.test('three at once, with the first not looked up yet', async () => {
                const page = await opened(walkPage);
                const held = await hold(page, 'scanned=KT-100');
                await scan(page, 'KT-100');
                await held.asked;
                await scan(page, 'KT-200');
                await scan(page, 'KT-300');
                held.release();
                await page.waitForURL('**count=**');
                strict_1.default.deepEqual(await until(page, (rows) => rows.length === 3), [
                    'Blue kettle 1',
                    'Green kettle 1',
                    'Red kettle 1',
                ]);
                await page.close();
            });
            await t.test('a page that has no place for it names it, and is not left', async () => {
                const page = await opened(list);
                const held = await hold(page, `record=${red}`);
                await scan(page, 'KT-100');
                await held.asked;
                await scan(page, 'KT-200');
                await scan(page, 'NO-SUCH');
                held.release();
                await page.waitForURL(`**record=${red}**`);
                await said(page).getByText('NO-SUCH').waitFor();
                const words = await said(page).innerText();
                strict_1.default.match(words, /Blue kettle was scanned while this page/u);
                const link = said(page).getByRole('link', { name: 'Open it' });
                strict_1.default.ok((await link.getAttribute('href')).includes(blue));
                strict_1.default.ok(page.url().includes(red));
                await said(page).getByRole('button', { name: 'Close' }).click();
                strict_1.default.equal(await said(page).isVisible(), false);
                await page.close();
            });
            await t.test('a person who leaves the page reads what was not taken', async () => {
                const page = await opened(walkPage);
                const held = await hold(page, 'scanned=');
                await scan(page, 'KT-100');
                await held.asked;
                await scan(page, 'KT-200');
                await page.goto(list);
                held.release();
                await said(page)
                    .getByText('Not taken: “KT-100”, “KT-200”.')
                    .waitFor();
                // What somebody else scanned in this tab is told to nobody.
                await page.evaluate(() => {
                    sessionStorage.setItem('northstar-scans', JSON.stringify({
                        person: 'somebody-else',
                        company: '',
                        scans: [{ text: 'KT-300', at: Date.now() }],
                    }));
                });
                await page.reload();
                await page.waitForTimeout(500);
                strict_1.default.equal(await said(page).count(), 0);
                strict_1.default.equal(await page.evaluate(() => sessionStorage.getItem('northstar-scans')), null);
                await page.close();
            });
            await t.test('a page that only waits for a yes says that it takes none', async () => {
                const page = await opened(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${blue}&${N}parameter.${KETTLES}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                await page
                    .locator('main details > summary')
                    .evaluateAll((all) => {
                    for (const one of all)
                        one.parentElement.open = true;
                });
                await page
                    .getByRole('button', { name: /^Archive/u })
                    .first()
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.equal(await page.locator('template[data-scan-parts]').count(), 0, await page.locator('body').innerText());
                const asks = page.url();
                await page.locator('button').first().focus();
                await scan(page, 'KT-100');
                await page
                    .getByText('“KT-100” was not taken: this page takes no scan.')
                    .waitFor();
                strict_1.default.equal(page.url(), asks);
                await page.close();
            });
            await t.test('the camera reads several, from the page of a record into its form', async () => {
                await context.addInitScript({
                    // As text: a compiler may put helpers of its own into a function.
                    content: `globalThis.held = [];
                globalThis.BarcodeDetector = class {
                  static getSupportedFormats() { return Promise.resolve(['qr_code']); }
                  detect(seen) { return Promise.resolve(seen.videoWidth ? globalThis.held.map((rawValue) => ({ rawValue })) : []); }
                };`,
                });
                const page = await opened(walkPage);
                const [reader] = await Promise.all([
                    context.waitForEvent('page'),
                    page.getByRole('link', { name: 'Read a tag' }).click(),
                ]);
                await reader.getByText('Hold a code before').waitFor();
                await reader.getByLabel('Several').check();
                const show = (code) => reader.evaluate((one) => {
                    Object.assign(globalThis, { held: [one] });
                }, code);
                const status = reader.locator('[data-camera-said]');
                for (const code of ['KT-100', 'KT-200', 'KT-300']) {
                    await show(code);
                    await status.getByText(`Read: ${code}`).waitFor();
                }
                await page.waitForURL('**count=**');
                strict_1.default.deepEqual(await until(page, (rows) => rows.length === 3), [
                    'Blue kettle 1',
                    'Green kettle 1',
                    'Red kettle 1',
                ]);
                // Nobody is there any more: then it is not read.
                await page.close();
                await show('KT-200');
                await reader
                    .getByText('Not taken, scan again: KT-200')
                    .waitFor({ timeout: 20_000 });
                strict_1.default.ok(!(await status.innerText()).startsWith('Read'), await status.innerText());
                await reader.close();
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
