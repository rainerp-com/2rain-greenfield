"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-657 (estimate 220 s)
/**
 * SCAN-1 slice 2 in Chromium: scans fill boxes and lines on forms of record
 * types no line of the program names. A tea house packs crates: a crate has
 * lines, each with a kettle and how many; a loan names a kettle and a guest.
 * The scanner types as a machine does, into whatever has the focus.
 *
 * By hand: three scans of the red kettle and one of the blue are two lines, 3
 * and 1. A scan into the quantity box leaves the quantity what it was. With the
 * yes in focus, nothing is pressed.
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
const scanner_keys_js_1 = require("../helpers/scanner-keys.js");
const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const GUESTS = 'custom_guests';
const CRATES = 'custom_crates';
const LOANS = 'custom_loans';
const SWAPS = 'custom_swaps';
const entity = (local) => `${N}entity.${local}`;
const type = (label, more = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const DESIGN = [
    type('Kettles'),
    type('Guests'),
    type('Crates', [{ label: 'Boxes', type: 'decimal', scale: 0 }]),
    {
        kind: 'addLineTable',
        entity: entity(CRATES),
        label: 'Packed',
        fields: [
            { label: 'Note', type: 'text' },
            { label: 'How many', type: 'decimal', scale: 0 },
        ],
    },
    {
        kind: 'addLink',
        entity: entity(`${CRATES}_lines`),
        target: entity(KETTLES),
        label: 'Kettle',
    },
    type('Loans', [{ label: 'Days', type: 'decimal', scale: 0 }]),
    {
        kind: 'addLink',
        entity: entity(LOANS),
        target: entity(KETTLES),
        label: 'Kettle',
    },
    {
        kind: 'addLink',
        entity: entity(LOANS),
        target: entity(GUESTS),
        label: 'Guest',
    },
    type('Swaps'),
    ...['Goes out', 'Comes back'].map((label) => ({
        kind: 'addLink',
        entity: entity(SWAPS),
        target: entity(KETTLES),
        label,
    })),
    { kind: 'declareRecordCodes', entity: entity(KETTLES), codes: 'add' },
    { kind: 'declareRecordCodes', entity: entity(GUESTS), codes: 'add' },
];
(0, node_test_1.default)('scans fill boxes and lines of forms nobody named, and never send one', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('scan-forms-clicks', async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)(DESIGN),
            databaseUrl,
            port: 0,
            tenantSlug: 'scan-forms-clicks',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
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
                    await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => app.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, { entityId: entity(of), recordId }, code));
                return recordId;
            };
            const red = await made(KETTLES, 'Red kettle', '5901234123457');
            const blue = await made(KETTLES, 'Blue kettle', 'KT 200');
            const anna = await made(GUESTS, 'Guest Anna', 'G-77');
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const said = async (of = page) => (await of.locator('main').innerText()).replace(/\s+/gu, ' ');
            const form = (of) => page.goto(`${app.baseUrl}/?surface=${N}surface.${of}_form&${N}parameter.${of}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            /** What a scanner sends: keys as fast as they come, then Enter. */
            const scan = (code, end = 'Enter') => (0, scanner_keys_js_1.scannerTypes)(page, code, end);
            /** Every form that is sent from here on. */
            const sent = [];
            page.on('request', (request) => {
                if (request.method() === 'POST' && request.isNavigationRequest())
                    sent.push(request.postData() ?? '');
            });
            const lines = () => page
                .locator('tr[data-draft-line]')
                .evaluateAll((all) => all.map((row) => [
                ...row.querySelectorAll('input:not([type="hidden"]), textarea'),
            ].map((one) => one.value)));
            const did = page.locator('[data-scan-did]');
            const told = page.locator('[data-scan-said]');
            await t.test('three scans of one kettle and one of another: two lines, 3 and 1', async () => {
                await form(CRATES);
                await page.getByLabel(/^Name/u).fill('Crate for the yard');
                await page.locator('h1').first().click();
                // As fast as somebody can hold labels before it.
                for (const code of [
                    '5901234123457',
                    '5901234123457',
                    'kt200x',
                    'KT 200',
                    '05901234123457',
                ])
                    await scan(code);
                await scan('5901234123457');
                await page
                    .locator('[data-scan-did]', { hasText: 'How many 3' })
                    .waitFor();
                const rows = await lines();
                // Note, how many, kettle.
                strict_1.default.deepEqual(rows, [
                    ['', '3', 'Red kettle'],
                    ['', '1', 'Blue kettle'],
                ]);
                // What was typed before the scans is still there, and unsent.
                strict_1.default.equal(await page.getByLabel(/^Name/u).inputValue(), 'Crate for the yard');
                strict_1.default.equal(sent.join('\n'), '');
            });
            await t.test('a scan into the quantity box counts, and the box keeps its number', async () => {
                const boxes = page.getByLabel('Boxes');
                await boxes.fill('12');
                await scan('KT 200');
                await did.filter({ hasText: 'How many 2' }).waitFor();
                strict_1.default.equal(await boxes.inputValue(), '12');
                const many = page.getByLabel('Line 1 how many');
                await many.click();
                await scan('KT 200', 'Tab');
                await did.filter({ hasText: 'How many 3' }).waitFor();
                strict_1.default.equal(await many.inputValue(), '3');
                strict_1.default.equal(sent.join('\n'), '');
            });
            await t.test('two quick signs and Enter in a number box could be either: not sent', async () => {
                const boxes = page.getByLabel('Boxes');
                await boxes.selectText();
                await scan('34');
                await page.waitForTimeout(300);
                strict_1.default.equal(await boxes.inputValue(), '34');
                strict_1.default.equal(sent.join('\n'), '');
            });
            await t.test('the last scan is taken back in one press', async () => {
                await did.getByRole('button', { name: 'Undo' }).click();
                await page.waitForLoadState('load');
                strict_1.default.match(await did.innerText(), /last scan was taken back/u);
                strict_1.default.equal(await page.getByLabel('Line 2 how many').inputValue(), '2');
                sent.length = 0;
            });
            await t.test('a box of a line that is selected takes the kettle that is scanned', async () => {
                await page
                    .getByRole('button', { name: 'Add line', exact: true })
                    .click();
                await page.waitForLoadState('load');
                sent.length = 0;
                const third = page.getByRole('combobox', {
                    name: 'Line 3 kettle',
                });
                await third.click();
                await scan('5901234123457');
                await did.filter({ hasText: 'Kettle: Red kettle' }).waitFor();
                strict_1.default.equal(await third.inputValue(), 'Red kettle');
                strict_1.default.equal(sent.join('\n'), '');
                // A name typed very fast is no code: the box shows what is like
                // it, and a person takes one.
                await third.selectText();
                await scan('Blue ket');
                await told.filter({ hasText: '“Blue ket” is' }).waitFor();
                await page
                    .getByRole('option', { name: /Blue kettle/u })
                    .waitFor();
                strict_1.default.equal(await third.inputValue(), 'Blue ket');
                await page.waitForTimeout(200);
                await page.keyboard.press('Enter');
                await page.waitForFunction(() => [
                    ...document.querySelectorAll('tr[data-draft-line] input[role="combobox"]'),
                ].at(-1)?.value === 'Blue kettle');
                // The lines above are what they were.
                strict_1.default.equal(await page.getByLabel('Line 1 how many').inputValue(), '3');
            });
            await t.test('what has no place, and what nobody knows, is said and changes nothing', async () => {
                const before = await lines();
                await page.locator('h1').first().click();
                await scan('G-77');
                await told.filter({ hasText: 'no place on this form' }).waitFor();
                await scan('NOBODY-HAS-THIS');
                await told
                    .filter({ hasText: 'not on any record you can open' })
                    .waitFor();
                strict_1.default.deepEqual(await lines(), before);
                // An unknown code in a box for words stays there as words.
                const note = page.getByLabel('Line 1 note');
                await note.click();
                await scan('LOT-9/2026');
                await page.waitForTimeout(500);
                strict_1.default.equal(await note.inputValue(), 'LOT-9/2026');
                strict_1.default.equal(sent.join('\n'), '');
            });
            await t.test('saved, the lines are what was scanned', async () => {
                await page
                    .getByRole('button', { name: 'Save draft', exact: true })
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /Crate for the yard/u);
                strict_1.default.match(await said(), /Red kettle/u);
                strict_1.default.match(await said(), /Blue kettle/u);
            });
            await t.test('a plain form: each scan fills the box that takes it, with a way back', async () => {
                sent.length = 0;
                await form(LOANS);
                const kettle = page.locator('select[data-takes-label="Kettle"]');
                const guest = page.locator('select[data-takes-label="Guest"]');
                // The form opens with its first box selected: words, not a code.
                await scan('5901234123457');
                await told.filter({ hasText: 'Kettle: Red kettle' }).waitFor();
                strict_1.default.equal(await kettle.inputValue(), red);
                strict_1.default.equal(await page.getByLabel(/^Name/u).inputValue(), '');
                const days = page.getByLabel('Days');
                await days.fill('14');
                await scan('g-77');
                await told.filter({ hasText: 'Guest: Guest Anna' }).waitFor();
                strict_1.default.equal(await guest.inputValue(), anna);
                strict_1.default.equal(await days.inputValue(), '14');
                await told.getByRole('button', { name: 'Undo' }).click();
                strict_1.default.equal(await guest.inputValue(), '');
                strict_1.default.equal(sent.join('\n'), '');
            });
            await t.test('two boxes that take it: the page asks which, and a selected one is not asked', async () => {
                await form(SWAPS);
                const out = page.locator('select[data-takes-label="Goes out"]');
                const back = page.locator('select[data-takes-label="Comes back"]');
                await page.locator('h1').first().click();
                await scan('KT 200');
                await told
                    .filter({ hasText: 'Where does Kettles: Blue kettle go?' })
                    .waitFor();
                await told.getByRole('button', { name: 'Comes back' }).click();
                await told.filter({ hasText: 'Comes back: Blue' }).waitFor();
                strict_1.default.equal(await back.inputValue(), blue);
                strict_1.default.equal(await out.inputValue(), '');
                await out.focus();
                await scan('5901234123457');
                await told.filter({ hasText: 'Goes out: Red' }).waitFor();
                strict_1.default.equal(await out.inputValue(), red);
                strict_1.default.equal(await back.inputValue(), blue);
                strict_1.default.equal(sent.join('\n'), '');
            });
            await t.test('with the yes in focus a scan presses nothing; by hand Enter still does', async () => {
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${red}&${N}parameter.${KETTLES}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                // The scan at the top of a page that fills nothing opens a record.
                await page.locator('h1').first().click();
                await scan('G-77');
                await page.waitForURL(new RegExp(anna, 'u'));
                await form(LOANS);
                await page.getByLabel(/^Name/u).fill('Loan by hand');
                sent.length = 0;
                const save = page.getByRole('button', {
                    name: 'Save',
                    exact: true,
                });
                await save.focus();
                await scan('KT 200');
                await told.filter({ hasText: 'Kettle: Blue kettle' }).waitFor();
                strict_1.default.equal(sent.join('\n'), '');
                await save.focus();
                await page.waitForTimeout(200);
                await Promise.all([
                    page.waitForNavigation(),
                    page.keyboard.press('Enter'),
                ]);
                strict_1.default.equal(sent.length, 1);
                strict_1.default.ok(sent[0].includes(blue), sent[0]);
                strict_1.default.match(await said(), /Loan by hand/u);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
