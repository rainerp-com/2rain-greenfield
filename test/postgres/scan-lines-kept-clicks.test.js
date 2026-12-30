"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-696 (estimate 200 s)
/**
 * SCAN-1 slice 2 in Chromium: a scan never loses what somebody typed and never
 * says a number that is not saved. An answer that got lost, or a draft that waits, leaves the lines as
 * they are; a number fixed when its line was saved, or kept from the person's
 * role, is not counted on. An unknown code chooses nothing, a scanner that ends
 * with two keys sends nothing, and no page with something typed in it is left.
 * The pop-up over a form is `scan-lines-kept-order`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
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
const CRATES = 'custom_crates';
const TRAYS = 'custom_trays';
const RACKS = 'custom_racks';
const LOANS = 'custom_loans';
const PACKER = 'packer';
const ITEM = '71000000-0000-4000-8000-000000000011';
const entity = (local) => `${N}entity.${local}`;
const type = (label, more = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
/** A type with lines, each with a kettle and how many. */
const packed = (label, local, more = []) => [
    type(label),
    {
        kind: 'addLineTable',
        entity: entity(local),
        label: 'Packed',
        fields: [
            { label: 'Note', type: 'text' },
            { label: 'How many', type: 'decimal', scale: 0 },
            ...more,
        ],
    },
    {
        kind: 'addLink',
        entity: entity(`${local}_lines`),
        target: entity(KETTLES),
        label: 'Kettle',
    },
];
const DESIGN = [
    type('Kettles'),
    ...packed('Crates', CRATES),
    ...packed('Trays', TRAYS),
    // Two numbers: which one counts nobody can tell, whoever looks.
    ...packed('Racks', RACKS, [{ label: 'Board', type: 'decimal', scale: 0 }]),
    {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity: entity(`${TRAYS}_lines`),
        value: {
            kind: 'createOnly',
            fieldId: `${N}field.${TRAYS}_lines_how_many`,
        },
    },
    type('Loans', [{ label: 'Back on', type: 'date' }]),
    {
        kind: 'addLink',
        entity: entity(LOANS),
        target: entity(KETTLES),
        label: 'Kettle',
    },
    { kind: 'declareRecordCodes', entity: entity(KETTLES), codes: 'add' },
    { kind: 'declareRecordCodes', entity: entity('item'), codes: 'add' },
    {
        kind: 'saveStaffRole',
        role: {
            roleKey: PACKER,
            label: 'Packer',
            applicationPermissions: [`${N}permission.${CRATES}_read`],
        },
    },
    ...[CRATES, RACKS].map((of) => ({
        kind: 'declareRoleReads',
        roleKey: PACKER,
        entity: entity(`${of}_lines`),
        hiddenFields: [`${N}field.${of}_lines_how_many`],
    })),
];
(0, node_test_1.default)('a scan loses nothing that was typed, and counts only what is saved', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('scan-lines-kept-clicks', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)(DESIGN),
            databaseUrl,
            port: 0,
            tenantSlug: 'scan-lines-kept-clicks',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const headers = { cookie: 'northstar-demo-actor=manager' };
            const coded = (of, recordId, code) => app.runtime.entry.run({ headers }, (view) => app.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, { entityId: entity(of), recordId }, code));
            const kettle = async (name, code) => {
                const { recordId } = await world.create(KETTLES, { name });
                if (code)
                    await coded(KETTLES, recordId, code);
                return recordId;
            };
            const red = await kettle('Red kettle', '5901234123457');
            const other = await kettle('Blue kettle', 'KT 200');
            await kettle('BRG-6204 kettle');
            await kettle('BRG-6205 kettle');
            await coded('item', ITEM, 'HINGE-1');
            const lines = async (of, howMany, more = {}) => {
                const { recordId } = await world.create(of, { name: `One ${of}` });
                await world.create(`${of}_lines`, { line_number: '1', how_many: howMany, ...more }, { parent: recordId, kettle: red });
                return recordId;
            };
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
            const edit = async (of, recordId, read = of) => {
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${of}_detail&record=${recordId}&${N}parameter.${read}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                await page.getByRole('link', { name: 'Edit', exact: true }).click();
                await page.locator('tr[data-draft-line]').first().waitFor();
            };
            const save = async () => {
                await page
                    .getByRole('button', { name: 'Save draft', exact: true })
                    .click();
                await page.waitForURL(/_detail/u);
            };
            const scan = (code, ...ends) => (0, scanner_keys_js_1.scannerTypes)(page, code, ...ends);
            const nowhere = () => page.locator('h1').first().click();
            const sent = [];
            page.on('request', (request) => {
                if (request.method() === 'POST' && request.isNavigationRequest())
                    sent.push(request.postData() ?? '');
            });
            const did = page.locator('[data-scan-did]');
            const told = page.locator('[data-scan-said]');
            /** What is stored: one number of each line of a record. */
            const storedIn = async (of, parent, field = 'how_many', link = 'parent') => (await world.list(`${N}query.${of}_list`, {
                parentScope: {
                    relationId: `${N}relation.${of}_${link}`,
                    recordId: parent,
                },
            }))
                .map((one) => Number(one.values[`${N}field.${of}_${field}`]))
                .sort((a, b) => a - b);
            await t.test('an answer that got lost: what was typed stays, and the page goes on', async () => {
                await form(CRATES);
                await page.getByLabel(/^Name/u).fill('Lost and found');
                await nowhere();
                await scan('5901234123457');
                await did.filter({ hasText: 'How many 1' }).waitFor();
                const many = page.getByLabel('Line 1 how many');
                await many.fill('8');
                await nowhere();
                // The server counts it, and nobody hears of it.
                await page.route(
                // Not the question what was scanned, which says its page.
                (url) => url.href.includes(`${CRATES}_form`) &&
                    !url.searchParams.has('scanned'), async (route) => {
                    if (route.request().method() !== 'POST')
                        return route.fallback();
                    await route.fetch();
                    await route.abort();
                }, { times: 1 });
                await scan('5901234123457');
                await told.filter({ hasText: 'its answer got lost' }).waitFor();
                strict_1.default.equal(await many.inputValue(), '8');
                // The next one is told that the draft is another by now.
                await scan('KT 200');
                await page.locator('#draft-editor-live [role="alert"]').waitFor();
                strict_1.default.equal(await many.inputValue(), '8');
                strict_1.default.equal(await page.locator('tr[data-draft-line]').count(), 1);
                await scan('KT 200');
                await did.filter({ hasText: 'Blue kettle' }).waitFor();
                strict_1.default.equal(await many.inputValue(), '8');
                await save();
                strict_1.default.match(await said(), /Lost and found/u);
                strict_1.default.match(await said(), /Blue kettle/u);
                const crate = new URL(page.url()).searchParams.get('record');
                strict_1.default.deepEqual(await storedIn(`${CRATES}_lines`, crate), [1, 8]);
            });
            await t.test('a number that was fixed when the line was saved is not counted on', async () => {
                const tray = await lines(TRAYS, '3');
                await edit(TRAYS, tray);
                await nowhere();
                await scan('5901234123457');
                await did
                    .filter({ hasText: 'cannot be changed there any more' })
                    .waitFor();
                strict_1.default.match(await did.innerText(), /It was not counted/u);
                strict_1.default.equal(await page.locator('tr[data-draft-line]').count(), 1);
                // The way it says: a line by hand, and that one is counted on.
                await page
                    .getByRole('button', { name: 'Add line', exact: true })
                    .click();
                await page.waitForLoadState('load');
                await page
                    .getByRole('combobox', { name: 'Line 2 kettle' })
                    .click();
                await scan('5901234123457');
                await did.filter({ hasText: 'Kettle: Red kettle' }).waitFor();
                await page.getByLabel('Line 2 how many').fill('1');
                await nowhere();
                await scan('5901234123457');
                await did.filter({ hasText: 'line 2, How many 2' }).waitFor();
                await save();
                strict_1.default.deepEqual(await storedIn(`${TRAYS}_lines`, tray), [2, 3]);
            });
            await t.test('an unknown code in a box shows what is like it and chooses none', async () => {
                await form(CRATES);
                await page
                    .getByRole('button', { name: 'Add line', exact: true })
                    .click();
                await page.waitForLoadState('load');
                const box = page.getByRole('combobox', { name: 'Line 1 kettle' });
                await box.click();
                await scan('BRG-62');
                await told.filter({ hasText: '“BRG-62” is' }).waitFor();
                await page.getByRole('option', { name: /BRG-6205/u }).waitFor();
                await page.waitForTimeout(500);
                strict_1.default.equal(await box.inputValue(), 'BRG-62');
                strict_1.default.equal(await page.getByRole('option', { name: /BRG-620/u }).count(), 2);
            });
            await t.test('a scanner that ends with two keys sends nothing, and a half date goes', async () => {
                for (const ends of [
                    ['Enter', 'Enter'],
                    ['Tab', 'Enter'],
                ]) {
                    await form(LOANS);
                    sent.length = 0;
                    await page.getByLabel(/^Name/u).fill('');
                    await page.getByLabel(/^Name/u).click();
                    await scan('KT 200', ...ends);
                    await told.filter({ hasText: 'Kettle: Blue kettle' }).waitFor();
                    await page.waitForTimeout(400);
                    strict_1.default.equal(sent.join('\n'), '');
                }
                const back = page.getByLabel('Back on');
                await back.fill('');
                await back.click();
                await scan('KT 200');
                await told.filter({ hasText: 'Kettle: Blue kettle' }).waitFor();
                await page.waitForTimeout(300);
                strict_1.default.deepEqual(await back.evaluate((one) => [
                    one.value,
                    one.validity.badInput,
                ]), ['', false]);
            });
            await t.test('no page with something typed in it is left; one without is', async () => {
                const blue = `${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${other}&${N}parameter.${KETTLES}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`;
                await page.goto(blue);
                const at = page.url();
                // Any form at all on a page of any kind: a note, a day, a rule.
                await page.evaluate(() => {
                    const note = document.createElement('form');
                    note.method = 'post';
                    const box = document.createElement('input');
                    box.setAttribute('aria-label', 'Any note');
                    note.append(box);
                    document.querySelector('main').append(note);
                });
                const text = page.getByLabel('Any note');
                await text.fill('Something half written');
                await nowhere();
                await scan('5901234123457');
                const link = told.getByRole('link', { name: 'Open it' });
                await link.waitFor();
                strict_1.default.equal(await link.getAttribute('target'), '_blank');
                strict_1.default.equal(page.url(), at);
                strict_1.default.equal(await text.inputValue(), 'Something half written');
                await text.fill('');
                await nowhere();
                await scan('5901234123457');
                await page.waitForURL(new RegExp(red, 'u'));
            });
            await t.test('a number kept from the role is neither counted nor told', async () => {
                const crate = await lines(CRATES, '5');
                const rack = await lines(RACKS, '5', { board: '2' });
                const who = await app.runtime.entry.run({ headers }, (view) => Promise.resolve([
                    view.tenantId,
                    view.environmentId,
                    view.principalId,
                ]));
                const called = (key) => pool.query(`UPDATE platform.current_policy_roles r SET role_key = $4 || r.role_id::text
                     FROM platform.current_policy_memberships m
                    WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
                      AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`, [...who, key]);
                // From here on the manager is a packer, who sees no "How many".
                await called(`staff-business:${PACKER}:`);
                await edit(CRATES, crate);
                strict_1.default.equal(await page.getByLabel('Line 1 how many').count(), 0);
                await nowhere();
                await scan('5901234123457');
                await did.filter({ hasText: 'is not shown to you' }).waitFor();
                const words = await did.innerText();
                strict_1.default.match(words, /No line was changed/u);
                strict_1.default.doesNotMatch(words, /\d/u);
                // Nothing else on the page says that there is such a box.
                strict_1.default.doesNotMatch(await page.content(), /How many/u);
                strict_1.default.equal(await page.locator('tr[data-draft-line]').count(), 1);
                await save();
                // Where another number stands beside it, that one is not taken for it.
                await edit(RACKS, rack);
                await nowhere();
                await scan('5901234123457');
                await did
                    .filter({ hasText: 'does not know which box says how many' })
                    .waitFor();
                strict_1.default.equal(await page.getByLabel('Line 1 board').inputValue(), '2');
                await called('demo-');
                strict_1.default.deepEqual(await storedIn(`${CRATES}_lines`, crate), [5]);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
