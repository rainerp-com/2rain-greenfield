"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-871 (estimate 440 s)
/**
 * SCAN-1 slices 5 and 6 in Chromium, on record types no line of the program
 * names: a tea house says, by clicking in Customize, what a scan starts.
 *
 * A guide's badge, scanned on any page or opened by the address on it, goes to
 * the tour the guide is on (one is open, one is over). On the tour a scanned
 * kettle is counted on its lines: nothing is saved before Save. A scanned blue
 * kettle opens a button that writes, and nothing is written before the press.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const scanner_keys_js_1 = require("../helpers/scanner-keys.js");
const N = 'northstar.app:';
const [KETTLES, GUIDES, TOURS] = [
    'custom_kettles',
    'custom_guides',
    'custom_tours',
];
const entity = (local) => `${N}entity.${local}`;
const type = (label, more = []) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
const DESIGN = [
    type('Kettles'),
    type('Guides'),
    type('Tours', [
        { label: 'Stage', type: 'choice', options: ['Open', 'Over'] },
    ]),
    {
        kind: 'addLink',
        entity: entity(TOURS),
        target: entity(GUIDES),
        label: 'Guide',
    },
    {
        kind: 'addLineTable',
        entity: entity(TOURS),
        label: 'Taken along',
        fields: [
            { label: 'Note', type: 'text' },
            { label: 'How many', type: 'decimal', scale: 0 },
        ],
    },
    {
        kind: 'addLink',
        entity: entity(`${TOURS}_lines`),
        target: entity(KETTLES),
        label: 'Kettle',
    },
    { kind: 'declareRecordCodes', entity: entity(KETTLES), codes: 'addAndMake' },
    { kind: 'declareRecordCodes', entity: entity(GUIDES), codes: 'add' },
];
(0, node_test_1.default)('what a scan starts is the company’s to say, and it writes nothing by itself', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('scan-starts-clicks', async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)(DESIGN),
            databaseUrl,
            port: 0,
            tenantSlug: 'scan-starts-clicks',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl);
        const { page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
        page.setDefaultTimeout(30_000);
        const asManager = {
            headers: { cookie: 'northstar-demo-actor=manager' },
        };
        try {
            const made = async (of, values, relations = {}, code) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await world.invoke(`${of}_create`, {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: Object.fromEntries(Object.entries(values).map(([name, value]) => [
                        `${N}field.${of}_${name}`,
                        value,
                    ])),
                    relations: Object.fromEntries(Object.entries(relations).map(([name, value]) => [
                        `${N}relation.${of}_${name}`,
                        value,
                    ])),
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                if (code)
                    await app.runtime.entry.run(asManager, (view) => app.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, { entityId: entity(of), recordId }, code));
                return recordId;
            };
            const stage = (name) => `${N}option.${TOURS}_stage_${name}`;
            await made(KETTLES, { name: 'Red kettle' }, {}, 'KT-100');
            const blue = await made(KETTLES, { name: 'Blue kettle' }, {}, 'KT-200');
            const anna = await made(GUIDES, { name: 'Guide Anna' }, {}, 'G-77');
            const bert = await made(GUIDES, { name: 'Guide Bert' }, {}, 'G-88');
            const over = await made(TOURS, { name: 'Old walk', stage: stage('over') }, { guide: anna });
            const walk = await made(TOURS, { name: 'Garden walk', stage: stage('open') }, { guide: anna });
            const loaded = () => page.waitForLoadState('load', { timeout: 180_000 });
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const scan = (code) => (0, scanner_keys_js_1.scannerTypes)(page, code);
            const home = () => page.goto(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_list`);
            const record = (of, id) => page.goto(`${app.baseUrl}/?surface=${N}surface.${of}_detail&record=${id}&${N}parameter.${of}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            const live = async () => {
                for (const step of ['Approve', 'Activate now']) {
                    await page
                        .getByRole('button', { name: step, exact: true })
                        .first()
                        .click({ timeout: 180_000 });
                    await loaded();
                }
            };
            /** The button block, opened for one act on one page. */
            const button = async (words, label) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form').filter({
                    has: page.getByText('Add a button', { exact: true }),
                });
                await form.locator('select[name=popup]').selectOption({
                    label: words,
                });
                await form.getByRole('button', { name: 'Choose fields' }).click();
                await loaded();
                await page.getByLabel('Button label').fill(label);
            };
            const starts = (how) => page
                .getByLabel('A scan starts this button')
                .selectOption({ label: how });
            const draft = async () => {
                await page
                    .getByRole('button', { name: 'Draft button' })
                    .click({ timeout: 120_000 });
                await loaded();
                return said();
            };
            await t.test('a view of the open tours, by clicking', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                const picker = page.locator('[data-customize-form="saveListView"]');
                await picker.evaluate((element) => {
                    for (let at = element; at; at = at.parentElement)
                        if (at instanceof HTMLDetailsElement)
                            at.open = true;
                });
                await picker.locator('select').selectOption({ label: 'Tours' });
                await picker.getByRole('button', { name: 'Set up view' }).click();
                await loaded();
                const form = page.locator('[data-customize-form="savedView"]');
                await form.getByLabel('View name').fill('Under way');
                const part = (label) => form.getByLabel(`Condition 1: ${label}`, { exact: true });
                await part('what').selectOption({ label: 'Stage' });
                await part('how').selectOption({ label: 'is …' });
                await part('number, day or choice').fill('Open');
                await form.getByRole('button', { name: 'Draft view' }).click();
                await loaded();
                await live();
            });
            await t.test('a badge goes to the open tour of its guide', async () => {
                await button('Guides detail — Go to a linked record (on the page)', 'Current tour');
                await page
                    .locator('select[name$=":ask.where"]')
                    .selectOption('constant');
                await page
                    .locator('input[name$=":ask.where"][name^="constant:"]')
                    .fill('Tours: Under way');
                await starts('On any page, and by a tag or a QR code');
                const review = await draft();
                strict_1.default.match(review, /It starts when a record of this page is scanned on a page that is not being filled in, or is opened by a tag or a QR code with our address/u);
                strict_1.default.match(review, /still waits for one press/u);
                await live();
                await home();
                await scan('G-77');
                await page
                    .waitForURL(`**record=${walk}**`)
                    .catch(async () => strict_1.default.fail(`${page.url()}: ${await said()}`));
                strict_1.default.match(await said(), /Garden walk/u);
                // The address on a badge says the same to whoever is signed in.
                await page.goto(`${app.baseUrl}/?code=G-77`);
                strict_1.default.ok(page.url().includes(walk), page.url());
                // Bert is on none: that is said, and nothing opens.
                await home();
                await scan('G-88');
                await page.waitForURL('**start=**');
                strict_1.default.match(await said(), /No record of that view links to this one/u);
                strict_1.default.ok(!page.url().includes(over));
            });
            await t.test('an address with an unknown code tells nothing', async () => {
                const answer = await page.goto(`${app.baseUrl}/?code=NOBODY-9`);
                strict_1.default.equal(answer.status(), 404);
                strict_1.default.match(await said(), /No code or number of a record you can open/u);
                // Without a rule of its own a record just opens.
                await page.goto(`${app.baseUrl}/?code=KT-100`);
                strict_1.default.match(await said(), /Red kettle/u);
            });
            const lines = async () => (await app.runtime.entry.run(asManager, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: 'northstar.semantic-query-request/v1',
                queryId: `${N}query.${TOURS}_lines_list`,
                arguments: {
                    includeArchived: false,
                    [`${N}parameter.${TOURS}_lines_list_legal_entity_scope`]: agent_world_js_1.COMPANY,
                },
            }))).records.map(({ values }) => values[`${N}field.${TOURS}_lines_how_many`]);
            await t.test('on the tour each kettle is counted on its lines, saved by Save alone', async () => {
                await button('Tours detail — Count one on the lines (on the page)', 'Take a kettle along');
                await starts('On this page: what was scanned is “What”');
                strict_1.default.match(await draft(), /A scan on this page starts it, with what was scanned as “What”/u);
                await live();
                await record(TOURS, walk);
                await scan('KT-100');
                await page
                    .locator('[data-scan-did]', { hasText: 'How many 1' })
                    .waitFor();
                strict_1.default.deepEqual(await lines(), []);
                await scan('KT-100');
                await page
                    .locator('[data-scan-did]', { hasText: 'How many 2' })
                    .waitFor();
                await page
                    .getByRole('button', { name: /^Save/u })
                    .first()
                    .click();
                await loaded();
                strict_1.default.deepEqual(await lines(), ['2']);
                await record(TOURS, walk);
                await scan('KT-100');
                await page
                    .locator('[data-scan-did]', { hasText: 'How many 3' })
                    .waitFor();
                // Left without Save, the saved line is what it was.
                await record(TOURS, walk);
                strict_1.default.deepEqual(await lines(), ['2']);
            });
            const codes = async () => (await app.runtime.entry.run(asManager, (view) => app.runtime.recordCodes.codesOf(view, agent_world_js_1.COMPANY, {
                entityId: entity(KETTLES),
                recordId: blue,
            }))).codes.length;
            await t.test('a button that writes is opened for the kettles that are meant, and waits for its press', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                await page
                    .getByRole('link', { name: /^Edit Make a code on Kettles/u })
                    .click()
                    .catch(async () => {
                    await button('Kettles detail — Make a code (on the page)', 'Make a code');
                });
                await loaded();
                await starts('On any page: for the record that was scanned');
                await page
                    .locator('details', { hasText: 'Only for some records' })
                    .locator('summary')
                    .first()
                    .click();
                const part = (label) => page.getByLabel(`Condition 1: ${label}`, { exact: true });
                await part('what').selectOption({ label: 'Name' });
                await part('how').selectOption({ label: 'is …' });
                await part('number, day or choice').fill('Blue kettle');
                strict_1.default.match(await draft(), /only where Name is/iu);
                await live();
                strict_1.default.equal(await codes(), 1);
                await home();
                await scan('KT-200');
                await page.waitForURL('**start=**');
                strict_1.default.match(await said(), /A new code of ten letters/u);
                strict_1.default.equal(await codes(), 1);
                await page.locator('[data-step-review] button').click();
                await page.locator('[data-step-done]').first().waitFor();
                strict_1.default.equal(await codes(), 2);
                // The red one is not meant: it only opens.
                await home();
                await scan('KT-100');
                await page.waitForURL('**record=**');
                strict_1.default.ok(!page.url().includes('start='), page.url());
                // While something is typed, no scan takes a person away.
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${GUIDES}_form&${N}parameter.${GUIDES}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                await page.getByLabel(/^Name/u).fill('Guide Clara');
                await page.locator('h1').first().click();
                await scan('KT-200');
                await page.locator('[data-scan-said]').waitFor();
                strict_1.default.equal(await page.getByLabel(/^Name/u).inputValue(), 'Guide Clara');
            });
            await t.test('two that a scan would start alike are refused', async () => {
                await button('Guides detail — Add a code (on the page)', 'Another badge').catch(() => undefined);
                await starts('On any page: for the record that was scanned');
                strict_1.default.match(await draft(), /A scan would start both “Current tour” and “Another badge”/u);
            });
            strict_1.default.ok(bert);
        }
        finally {
            await close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
