"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-644 (estimate 300 s)
/**
 * SMART-LIST-1, clicked in a real browser: a boatyard makes a list of its own
 * over what an engine works out, names it, chooses its columns, says by a
 * condition what stands on it, and changes all of that again; then a view of its
 * own records that goes by a figure of the same engine. Nobody wrote a page for
 * boats, and nothing is done through a service in between.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const due_fixture_js_1 = require("../helpers/due-fixture.js");
const due_world_js_1 = require("../helpers/due-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const HULL = 'custom_hull';
const yard = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Hull',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Afloat by', type: 'date' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: `${due_fixture_js_1.DUE_NS}:entity.${HULL}`,
            initial: 'On the slip',
            states: [{ label: 'On the slip' }, { label: 'Afloat' }],
            transitions: [{ label: 'Launch', from: 'On the slip', to: 'Afloat' }],
        },
    ],
};
const byItsDay = {
    kind: 'declareStepDeadline',
    entity: `${due_fixture_js_1.DUE_NS}:entity.${HULL}`,
    state: `${due_fixture_js_1.DUE_NS}:state.${HULL}_on_the_slip`,
    dayField: `${due_fixture_js_1.DUE_NS}:field.${HULL}_afloat_by`,
};
(0, node_test_1.default)('SMART-LIST-1 clicks', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('source-list-clicks', async ({ connection: c }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, due_fixture_js_1.dueRelease)([yard, byItsDay]),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'source-list-clicks',
        });
        const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
        try {
            page.setDefaultTimeout(20_000);
            const today = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/Edmonton',
            }).format(new Date());
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            const form = () => page.locator('[data-customize-form="savedView"]');
            /** Opens the form of one list from Customize, as a person finds it. */
            const setUp = async (list) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const picker = page.locator('[data-customize-form="saveListView"]');
                await picker.evaluate((element) => {
                    for (let at = element; at; at = at.parentElement)
                        if (at instanceof HTMLDetailsElement)
                            at.open = true;
                });
                await picker.locator('select').selectOption({ label: list });
                await picker.getByRole('button', { name: 'Set up view' }).click();
                await form().waitFor();
            };
            const columns = async (...wanted) => {
                for (const box of await form()
                    .locator('input[name^="view_hide_"]:not([disabled])')
                    .all()) {
                    const name = (await box.getAttribute('aria-label')).slice(5);
                    await box.setChecked(!wanted.includes(name));
                }
                for (const [at, name] of wanted.entries())
                    await form()
                        .getByLabel(`Position of ${name}`, { exact: true })
                        .fill(String(at + 1));
            };
            const condition = async (n, what, how, than) => {
                const part = (label) => form().getByLabel(`Condition ${String(n)}: ${label}`, {
                    exact: true,
                });
                await part('what').selectOption({ label: what });
                await part('how').selectOption({ label: how });
                await part('number, day or choice').fill(than);
            };
            /** Drafts what the form says, reads it as the approver does, approves. */
            const ship = async () => {
                await form().getByRole('button', { name: 'Draft view' }).click();
                await page.waitForLoadState('load', { timeout: 180_000 });
                const review = await said();
                for (const step of ['Approve', 'Activate now']) {
                    const button = page
                        .getByRole('button', { name: step, exact: true })
                        .first();
                    await button.waitFor().catch(async () => {
                        strict_1.default.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
                    });
                    await button.click({ timeout: 180_000 });
                    await page.waitForLoadState('load', { timeout: 180_000 });
                }
                return review;
            };
            const fromMenu = async (name) => {
                await page.goto(app.baseUrl);
                // Its groups are folded, except the first.
                await page
                    .locator('nav[data-nav-memory] details')
                    .evaluateAll((groups) => {
                    for (const group of groups)
                        group.open = true;
                });
                await page
                    .getByRole('navigation', { name: 'Release navigation' })
                    .getByRole('link', { name, exact: true })
                    .first()
                    .click();
                await page.waitForLoadState('load');
            };
            const rows = async () => (await page.locator('tr[data-record-id]').allInnerTexts()).map((row) => row.replace(/\s+/gu, ' ').trim());
            const heads = async () => (await page.locator('main table thead th').allInnerTexts())
                // The rest is how it sorts, for a screen reader.
                .map((head) => head.split('\n')[0].trim())
                .filter(Boolean);
            await t.test('three hulls, each promised for a day', async () => {
                for (const [name, days] of [
                    ['Blue Gull', -31],
                    ['Old Tern', -1],
                    ['Red Plover', 0],
                ]) {
                    await page.goto(`${app.baseUrl}/?surface=${due_fixture_js_1.DUE_NS}:surface.${HULL}_form&${due_fixture_js_1.DUE_NS}:parameter.${HULL}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                    await page
                        .locator(`[name="value:${due_fixture_js_1.DUE_NS}:field.${HULL}_name"]`)
                        .fill(name);
                    await page
                        .locator(`[name="value:${due_fixture_js_1.DUE_NS}:field.${HULL}_afloat_by"]`)
                        .fill((0, due_world_js_1.plusDays)(today, days));
                    await page.locator('button[data-record-form-save]').click();
                    await page.waitForLoadState('load');
                }
            });
            await t.test('a list of their own, by a condition', async () => {
                await setUp('New list: Due by a day');
                strict_1.default.match(await said(), /One row is: One record in a stage that must be done by a day\./u);
                await form().getByLabel('Name of the list').fill('Hulls overdue');
                await form().getByLabel('View name').fill('A week or more');
                await columns('Name', 'Days late', 'Due');
                await form()
                    .getByLabel('Sort by', { exact: true })
                    .selectOption({ label: 'Days late' });
                await condition(1, 'Days late', 'is more than …', '6');
                const review = await ship();
                strict_1.default.match(review, /A new list, "Hulls overdue", in the menu/u);
                strict_1.default.match(review, /Days late is more than 6/u);
                await fromMenu('Hulls overdue');
                strict_1.default.deepEqual(await heads(), ['Name', 'Days late', 'Due']);
                const [only, ...others] = await rows();
                strict_1.default.match(only, /^Blue Gull 31 /u);
                strict_1.default.deepEqual(others, []);
                await page.getByRole('link', { name: /Blue Gull/u }).click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /Blue Gull.*On the slip/u);
            });
            await t.test('the company calls it something else and moves the line', async () => {
                await setUp('Hulls overdue');
                await page
                    .getByRole('link', { name: 'Change the view A week or more' })
                    .click();
                await form().waitFor();
                await form().getByLabel('Name of the list').fill('Behind');
                await form().getByLabel('View name').fill('Any day');
                await columns('Name', 'Due', 'Days late');
                await condition(1, 'Days late', 'is more than …', '0');
                await ship();
                await fromMenu('Behind');
                strict_1.default.deepEqual(await heads(), ['Name', 'Due', 'Days late']);
                strict_1.default.match(await said(), /Any day/u);
                strict_1.default.doesNotMatch(await said(), /overdue|A week or more/iu);
                strict_1.default.deepEqual((await rows()).map((row) => row.split(' ')[0]).sort(), ['Blue', 'Old']);
            });
            await t.test('the same figure beside their own records', async () => {
                await setUp('Hull');
                await form().getByLabel('View name').fill('Not afloat in time');
                await columns('Name', 'Days late');
                await form()
                    .getByLabel('Sort by', { exact: true })
                    .selectOption({ label: 'Days late' });
                await form()
                    .getByLabel('Order', { exact: true })
                    .first()
                    .selectOption({ label: 'Descending' });
                await condition(1, 'Days late', 'is more than …', '0');
                await ship();
                await page.goto(`${app.baseUrl}/?surface=${due_fixture_js_1.DUE_NS}:surface.${HULL}_list`);
                await page
                    .getByRole('link', { name: /^Not afloat in time/u })
                    .first()
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.deepEqual((await rows()).map((row) => row.replace(/^Select Hull .*? (?=\w+ \w+ \d+)/u, '')), ['Blue Gull 31', 'Old Tern 1']);
            });
            await t.test('launched, a hull leaves both lists by itself', async () => {
                await page
                    .getByRole('link', { name: /Blue Gull/u })
                    .first()
                    .click();
                await page.waitForLoadState('load');
                await o.press('Launch');
                for (const step of ['Review Launch', 'Confirm Launch'])
                    if ((await o.text()).includes(step))
                        await o.press(step);
                await fromMenu('Behind');
                strict_1.default.deepEqual((await rows()).map((row) => row.split(' ')[0]), ['Old']);
            });
        }
        finally {
            await close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
