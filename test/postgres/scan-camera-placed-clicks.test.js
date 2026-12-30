"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-745 (estimate 350 s)
/**
 * SCAN-1 in Chromium: the button for the camera is one of the shared catalogue.
 * Turning the camera on puts it on every page; the company, by clicking in
 * Customize, names it, puts one on a list of a type it made up, moves it to a
 * page of its own and takes it off.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const type = (label) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
});
(0, node_test_1.default)('the camera is turned on by clicking, and its button is named, moved and taken off by the company', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('scan-camera-placed', async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)([
                type('Kettles'),
                type('Walks'),
                {
                    kind: 'declareRecordCodes',
                    entity: `${N}entity.${KETTLES}`,
                    codes: 'addAndMake',
                },
            ]),
            databaseUrl,
            port: 0,
            tenantSlug: 'scan-camera-placed',
        });
        const { page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
        page.setDefaultTimeout(30_000);
        try {
            const loaded = () => page.waitForLoadState('load', { timeout: 180_000 });
            const publish = async (name) => {
                await page.getByRole('button', { name, exact: true }).click();
                await loaded();
                const review = (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
                for (const step of ['Approve', 'Activate now']) {
                    await page
                        .getByRole('button', { name: step, exact: true })
                        .first()
                        .click({ timeout: 180_000 });
                    await loaded();
                }
                return review;
            };
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl).invoke(`${KETTLES}_create`, {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [`${N}field.${KETTLES}_name`]: 'Red kettle' },
                relations: {},
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            /** The page of one kettle, with its menu open. */
            const kettle = async () => {
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${recordId}&${N}parameter.${KETTLES}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                await page.locator('main details').evaluateAll((all) => {
                    for (const one of all)
                        one.open = true;
                });
            };
            const list = (of) => page.goto(`${app.baseUrl}/?surface=${N}surface.${of}_list`);
            const opener = (name) => page.getByRole('link', { name, exact: true });
            const edit = async (name) => {
                await page.goto(`${app.baseUrl}/?customize`);
                await page
                    .getByRole('link', { name: `Edit ${name} on Kettles` })
                    .first()
                    .click();
                await loaded();
            };
            await t.test('turned on, it stands on every page', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form', {
                    has: page.locator('input[name="changeKind"]'),
                    hasText: 'Codes to scan',
                });
                await form.evaluate((element) => {
                    for (let up = element; up; up = up.parentElement)
                        if (up instanceof HTMLDetailsElement)
                            up.open = true;
                });
                await form.locator('select[name="offer"]').selectOption({
                    label: 'Kettles: the camera of a phone may read codes',
                });
                await form.getByRole('button', { name: 'Continue' }).click();
                await loaded();
                strict_1.default.match(await publish('Draft change'), /add the button "Scan with the camera"/u);
                for (const of of [KETTLES, 'custom_walks']) {
                    await list(of);
                    strict_1.default.equal(await opener('Scan with the camera').count(), 1);
                }
            });
            await t.test('named by the company', async () => {
                await edit('Scan with the camera');
                strict_1.default.equal(await page.getByLabel('Where it stands').inputValue(), 'everyPage');
                await page.getByLabel('Button label').fill('Read a tag');
                await publish('Draft button');
                await list('custom_walks');
                strict_1.default.equal(await opener('Read a tag').count(), 1);
                strict_1.default.equal(await opener('Scan with the camera').count(), 0);
            });
            await t.test('put on the list of another type too', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form').filter({
                    has: page.getByText('Add a button', { exact: true }),
                });
                await form.locator('select[name=popup]').selectOption({
                    label: 'Walks — Scan with the camera (above the list)',
                });
                await form.getByRole('button', { name: 'Choose fields' }).click();
                await loaded();
                await page.getByLabel('Button label').fill('Camera for walks');
                strict_1.default.match(await publish('Draft button'), /gives nobody a right\. Whoever may open a page it stands on/u);
                await list('custom_walks');
                strict_1.default.equal(await opener('Camera for walks').count(), 1);
                await list(KETTLES);
                strict_1.default.equal(await opener('Camera for walks').count(), 0);
            });
            await t.test('moved to its own page, then taken off', async () => {
                await edit('Read a tag');
                await page
                    .getByLabel('Where it stands')
                    .selectOption({ label: 'By itself: on the page' });
                await publish('Draft button');
                await list(KETTLES);
                strict_1.default.equal(await opener('Read a tag').count(), 0);
                await kettle();
                strict_1.default.equal(await opener('Read a tag').count(), 1);
                await edit('Read a tag');
                await publish('Draft retirement');
                await page.goto(`${app.baseUrl}/?customize`);
                strict_1.default.equal(await page
                    .getByRole('link', { name: /^Edit Read a tag/u })
                    .count(), 0);
                await kettle();
                strict_1.default.equal(await opener('Read a tag').count(), 0);
            });
        }
        finally {
            await close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
