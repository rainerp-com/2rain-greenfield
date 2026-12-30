"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-704 (estimate 230 s)
/**
 * LINK-START-1 clicked in a real browser, for two trades. A hire contract gets
 * the salesperson of its customer: the owner says so in Customize, reads what
 * the approver reads and puts it live; a contract made on its form shows who it
 * is and where it came from; "leave empty" is kept, and so is another choice.
 * On a repair job the lead is only suggested: nothing is saved before the
 * person has seen it, and what they save is their own choice.
 *
 * Contracts and jobs are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const link_start_fixture_js_1 = require("../helpers/link-start-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const N = 'northstar.app:';
(0, node_test_1.default)('a contract gets its salesperson, a job is suggested its lead, by clicking', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('link-start-clicks', async ({ connection: c }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)([
                link_start_fixture_js_1.CUSTOMER_FIELD,
                link_start_fixture_js_1.LINK_START_TYPES,
                { ...link_start_fixture_js_1.leadRule, suggest: 'yes' },
            ].map((change, at) => ({
                name: `Step ${String(at + 1)}`,
                draft: () => change,
            }))).changes.map(({ patch }) => patch)),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'link-start-clicks',
        });
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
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
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            await t.test('the owner says where the salesperson comes from', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form', {
                    has: page.locator('input[name="changeKind"]'),
                    hasText: 'What a field starts as',
                });
                await form
                    .locator('select[name="offer"]')
                    .selectOption({ label: 'Salesperson of Contracts' });
                await form.getByRole('button', { name: 'Continue' }).click();
                await page
                    .locator('select[name="from"]')
                    .selectOption({ label: 'Salesperson of the Customer' });
                await page.getByRole('button', { name: 'Draft change' }).click();
                strict_1.default.match(await said(), /“Salesperson” on Contracts starts as “Salesperson of Customer”\. .*what they chose stays\..*without naming the record.*it cannot be made to decide what somebody sees/u);
                for (const step of ['Approve', 'Activate now']) {
                    const button = page
                        .getByRole('button', { name: step, exact: true })
                        .first();
                    await button.waitFor().catch(async () => {
                        strict_1.default.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
                    });
                    await button.click({ timeout: 120_000 });
                    await page.waitForLoadState('load', { timeout: 180_000 });
                }
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const made = async (type, values, relations = {}) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const done = await world.invoke(`${type}_create`, {
                    recordId,
                    values: Object.fromEntries(Object.entries(values).map(([k, v]) => [
                        `${N}field.${type}_${k}`,
                        v,
                    ])),
                    relations,
                });
                strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
                return recordId;
            };
            const ida = await made(link_start_fixture_js_1.PEOPLE, { name: 'Ida North' });
            await made(link_start_fixture_js_1.PEOPLE, { name: 'Kim Vale' });
            await made('party', { number: 'C-1', name: 'Agreed' }, { [(0, link_start_fixture_js_1.relation)('custom_party_salesperson')]: ida });
            const start = (type) => page.goto(`${app.baseUrl}/?surface=${N}surface.${type}_form&${N}parameter.${type}_get_legal_entity_scope=${agent_world_js_1.COMPANY}&${N}parameter.${type}_list_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            const pick = (type, link) => page.locator(`select[name="relation:${(0, link_start_fixture_js_1.relation)(`${type}_${link}`)}"]`);
            const save = async () => {
                await page
                    .getByRole('button', { name: /^(?:Save|Create)/u })
                    .first()
                    .click();
                await page.waitForLoadState('load');
            };
            const newest = async (type, name) => {
                const found = (await world.list(`${N}query.${type}_list`)).find((one) => one.values[(0, link_start_fixture_js_1.field)(`${type}_name`)] === name);
                strict_1.default.ok(found, `${name} was not saved: ${(await said()).slice(0, 900)}`);
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${type}_detail&record=${found.recordId}&${N}parameter.${type}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                await page
                    .locator('main details')
                    .evaluateAll((all) => all.forEach((one) => one.setAttribute('open', '')));
                return said();
            };
            const contract = async (name, fill = async () => undefined) => {
                await start(link_start_fixture_js_1.CONTRACTS);
                await page
                    .locator(`[name="value:${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.CONTRACTS}_name`)}"]`)
                    .fill(name);
                await pick(link_start_fixture_js_1.CONTRACTS, 'customer').selectOption({ label: 'Agreed' });
                await fill();
                await save();
                return newest(link_start_fixture_js_1.CONTRACTS, name);
            };
            await t.test('left blank, the contract gets Ida and says why', async () => {
                await start(link_start_fixture_js_1.CONTRACTS);
                strict_1.default.match(await said(), /Leave it blank and it is filled in when you save, from “Salesperson of Customer”\. What you choose stays\./u);
                const words = await contract('Blank');
                strict_1.default.match(words, /Ida North/u);
                strict_1.default.match(words, /Salesperson comes from Salesperson of Customer/u);
            });
            await t.test('left empty on purpose, or chosen, it stays so', async () => {
                const none = await contract('None', () => page.getByLabel('Leave “Salesperson” empty').check());
                strict_1.default.doesNotMatch(none, /Ida North/u);
                strict_1.default.match(none, /Left empty by a person/u);
                const other = await contract('Other', () => pick(link_start_fixture_js_1.CONTRACTS, 'salesperson').selectOption({
                    label: 'Kim Vale',
                }));
                strict_1.default.match(other, /Kim Vale/u);
                strict_1.default.match(other, /Chosen by a person, not “Salesperson of Customer”/u);
            });
            await t.test('a suggestion is shown first, and saved by the person', async () => {
                await start(link_start_fixture_js_1.JOBS);
                await page
                    .locator(`[name="value:${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.JOBS}_name`)}"]`)
                    .fill('Pump');
                await pick(link_start_fixture_js_1.JOBS, 'customer').selectOption({ label: 'Agreed' });
                await save();
                const words = await said();
                strict_1.default.match(words, /Nothing was saved yet\./u);
                strict_1.default.match(words, /Suggested from “Salesperson of Customer”/u);
                strict_1.default.equal(await pick(link_start_fixture_js_1.JOBS, 'lead').inputValue(), ida);
                strict_1.default.equal((await world.list(`${N}query.${link_start_fixture_js_1.JOBS}_list`)).length, 0, 'the suggestion was saved without a person');
                await save();
                const shown = await newest(link_start_fixture_js_1.JOBS, 'Pump');
                strict_1.default.match(shown, /Ida North/u);
                strict_1.default.match(shown, /Lead comes from Chosen by a person/u);
            });
            // Ida is read, but not in the list the form offers.
            const { queryGateway } = app.runtime;
            const asked = queryGateway.invoke.bind(queryGateway);
            /** Lists leave Ida out; a read of her own record gives `one`. */
            const without = (one) => {
                queryGateway.invoke = (async (...args) => {
                    const result = await asked(...args);
                    const { queryId } = args[1];
                    if (!result.records.some(({ recordId }) => recordId === ida))
                        return result;
                    const { listCoverage } = result;
                    return queryId.endsWith('_list')
                        ? {
                            ...result,
                            records: result.records.filter(({ recordId }) => recordId !== ida),
                            ...(listCoverage && {
                                listCoverage: {
                                    ...listCoverage,
                                    returnedCount: listCoverage.returnedCount - 1,
                                    totalCount: listCoverage.totalCount - 1,
                                },
                            }),
                        }
                        : { ...result, records: result.records.map(one) };
                });
            };
            const job = async (name) => {
                await start(link_start_fixture_js_1.JOBS);
                await page
                    .locator(`[name="value:${(0, link_start_fixture_js_1.field)(`${link_start_fixture_js_1.JOBS}_name`)}"]`)
                    .fill(name);
                await pick(link_start_fixture_js_1.JOBS, 'customer').selectOption({ label: 'Agreed' });
                strict_1.default.doesNotMatch(await pick(link_start_fixture_js_1.JOBS, 'lead').innerText(), /Ida/u, 'the list offers Ida all the same');
                await save();
            };
            await t.test('a suggested person the list lacks is added to it, chosen', async () => {
                without((one) => one);
                await job('Outside');
                strict_1.default.match(await said(), /Nothing was saved yet\./u);
                const lead = pick(link_start_fixture_js_1.JOBS, 'lead');
                strict_1.default.equal(await lead.inputValue(), ida);
                strict_1.default.match(await lead.innerText(), /Ida North/u);
                await save();
                queryGateway.invoke = asked;
                const shown = await newest(link_start_fixture_js_1.JOBS, 'Outside');
                strict_1.default.match(shown, /Ida North/u);
                strict_1.default.match(shown, /Lead comes from Chosen by a person/u);
            });
            await t.test('one whose name this person may not see is not suggested', async () => {
                without((one) => ({
                    ...one,
                    values: {},
                    displayValues: {},
                    namesOnly: true,
                }));
                await job('Nameless');
                const answer = await said();
                queryGateway.invoke = asked;
                strict_1.default.doesNotMatch(answer, /Nothing was saved yet|Suggested/u);
                strict_1.default.ok(!(await page.content()).includes(ida), 'told by its ID');
                const shown = await newest(link_start_fixture_js_1.JOBS, 'Nameless');
                strict_1.default.doesNotMatch(shown, /Ida/u);
                strict_1.default.match(shown, /a person chooses this on the form/u);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
