"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-270 (estimate 381 s)
/**
 * SERVICE-DUE-1 clicked in a real browser, from Customize to the last page: a
 * person says which numbers are readings of a meter and when a plan line is
 * due again, approves and activates each, reads what is due, creates the job
 * with one press, finishes it with its day and reading, and reads that it is
 * no longer due. Nothing is done through a service in between; the record
 * types and the button that creates a job stand from the start.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const due_fixture_js_1 = require("../helpers/due-fixture.js");
const due_world_js_1 = require("../helpers/due-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const field = (type, name) => `[name="value:${due_fixture_js_1.DUE_NS}:field.custom_${type}_${name}"]`;
(0, node_test_1.default)('SERVICE-DUE-1 clicks', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('due-clicks', async ({ connection: c }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, due_fixture_js_1.dueRelease)([
                { kind: 'changeSet', patches: (0, due_fixture_js_1.dueTypes)() },
                (0, due_fixture_js_1.createJob)(),
            ]),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'due-clicks',
        });
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const today = new Intl.DateTimeFormat('en-CA', {
                timeZone: 'America/Edmonton',
            }).format(new Date());
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            /** Opens one form from the Customize page, fills it, puts it live. */
            const change = async (title, on, fill) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form', {
                    has: page.locator('legend', {
                        hasText: new RegExp(`^${title}$`, 'u'),
                    }),
                });
                await form
                    .locator('select[name="offer"]')
                    .selectOption({ label: on });
                await form.getByRole('button', { name: 'Continue' }).click();
                await fill();
                await page.getByRole('button', { name: 'Draft change' }).click();
                const review = await said();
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
                return review;
            };
            const choose = (name, label) => page.locator(`select[name="${name}"]`).selectOption({ label });
            const save = async () => {
                await page.locator('button[data-record-form-save]').click();
                await page.waitForLoadState('load');
            };
            /** Adds one record on the type's own form. */
            const add = async (type, values, machine) => {
                await page.goto(`${app.baseUrl}/?surface=${due_fixture_js_1.DUE_NS}:surface.custom_${type}_form&${due_fixture_js_1.DUE_NS}:parameter.custom_${type}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                for (const [name, value] of Object.entries(values))
                    await page.locator(field(type, name)).fill(value);
                if (machine)
                    await page
                        .locator(`[name="relation:${due_fixture_js_1.DUE_NS}:relation.custom_${type}_machine"]`)
                        .selectOption({ label: machine });
                await save();
            };
            /** Opens a stored record's edit page, renames it, saves every box. */
            const rename = async (type, from, to) => {
                const list = () => page.goto(`${app.baseUrl}/?surface=${due_fixture_js_1.DUE_NS}:surface.custom_${type}_list`);
                await list();
                await page
                    .locator('main a[href*="record="]', { hasText: from })
                    .first()
                    .click();
                await page
                    .getByRole('link', { name: 'Edit', exact: true })
                    .first()
                    .click();
                await page.locator(field(type, 'name')).fill(to);
                await save();
                const answer = await said();
                await list();
                strict_1.default.match(await said(), new RegExp(to, 'u'), `it was not saved: ${answer.slice(0, 600)}`);
            };
            await t.test('a job from before the meter was one', async () => {
                await add('machine', { name: 'Old press' });
                await add('job', { name: 'Without a day', hours: '40' }, 'Old press');
            });
            await t.test('the readings, then what is due again', async () => {
                for (const [type, day] of [
                    ['Job', 'Done on'],
                    ['Reading', 'Read on'],
                ])
                    await change('A reading of a meter', type, async () => {
                        await page.locator('input[name="meter"]').fill('Hours');
                        await choose('link', 'Machine');
                        await choose('readingField', 'Hours');
                        await choose('dayField', day);
                        await choose('reasonField', 'Reason');
                        await choose('newMeterField', 'New meter');
                    });
                await change('Due again', 'Plan, done by a Job', async () => {
                    await page.locator('input[name="label"]').fill('Service');
                    await choose('about', 'Machine');
                    await choose('everyField', 'Months');
                    await choose('unit', 'Months');
                    await page.locator('input[name="soonDays"]').fill('14');
                    await choose('meter', 'Hours');
                    await choose('useField', 'Every hours');
                    await page.locator('input[name="useSoon"]').fill('25');
                    await page.getByLabel('Done', { exact: true }).check();
                    await choose('doneDay', 'Done on');
                    await choose('startDay', 'Last done');
                    await choose('startReading', 'Last hours');
                });
            });
            await t.test('a machine, a plan line and its readings', async () => {
                await add('machine', { name: 'Press 7' });
                const read = (name, day, hours) => add('reading', { name, read_on: day, hours }, 'Press 7');
                await read('First', (0, due_world_js_1.plusDays)(today, -30), '100');
                await read('Now', (0, due_world_js_1.plusDays)(today, -1), '360');
                await add('plan', {
                    name: 'Oil',
                    every_hours: '250',
                    months: '6',
                    last_done: (0, due_world_js_1.plusDays)(today, -30),
                    last_hours: '100',
                }, 'Press 7');
                // A lower one is refused on the page, in words.
                await read('Slip', today, '306');
                strict_1.default.match(await said(), /360 on .*Say why in Reason/u);
            });
            await t.test('correcting a name asks nothing', async () => {
                await add('machine', { name: 'Press 8' });
                const day = (0, due_world_js_1.plusDays)(today, -2);
                await add('reading', { name: 'Morning', read_on: day, hours: '500' }, 'Press 8');
                await add('reading', { name: 'Evening', read_on: day, hours: '510' }, 'Press 8');
                await add('reading', { name: 'Noon', read_on: day, hours: '505' }, 'Press 8');
                await rename('reading', 'Morning', 'Early');
                // Stored with hours and no day before a job was a reading.
                await rename('job', 'Without a day', 'Corrected name');
            });
            await t.test('the list of what is due, by one press', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                const picker = page.locator('[data-customize-form="saveListView"]');
                await picker
                    .locator('select')
                    .selectOption({ label: 'New list: Due again' });
                await picker.getByRole('button', { name: 'Set up view' }).click();
                await page.waitForLoadState('load');
                await page
                    .getByRole('button', { name: 'Draft “Due”', exact: true })
                    .click();
                await page.waitForLoadState('load', { timeout: 180_000 });
                strict_1.default.match(await said(), /A new list, "Due", in the menu/u);
                for (const step of ['Approve', 'Activate now']) {
                    await page
                        .getByRole('button', { name: step, exact: true })
                        .first()
                        .click({ timeout: 180_000 });
                    await page.waitForLoadState('load', { timeout: 180_000 });
                }
            });
            await t.test('from what is due to a finished job', async () => {
                const due = async (label) => {
                    await page.goto(`${app.baseUrl}/?surface=${due_fixture_js_1.DUE_LIST}&view=${(0, due_fixture_js_1.dueView)(label)}`);
                    await page.waitForLoadState('load');
                };
                await due('Due now');
                // 360 - 100 = 260 of 250.
                strict_1.default.match(await said(), /Oil Service Press 7 Overdue .*350 Hours -10 Hours/u);
                await page.getByRole('link', { name: /^Open Due Oil$/u }).click();
                await page
                    .locator('button[data-action-id$="action.custom_plan_job_generate"]')
                    .click();
                await page.waitForLoadState('load');
                for (const stage of ['prepare', 'confirm'])
                    await page
                        .locator(`button[name="taskStage"][value="${stage}"]`)
                        .last()
                        .click();
                await page
                    .locator('button[name="taskStage"][value="confirm"]')
                    .waitFor({ state: 'detached' });
                // The job in progress is named on the same row; open it from there.
                const openJob = async () => {
                    await due('Due now');
                    await page
                        .locator('td[data-column-label="In progress"] a')
                        .first()
                        .click();
                    await page.waitForLoadState('load');
                };
                await openJob();
                // The job knows its plan and machine; a person adds day and hours.
                await page
                    .getByRole('link', { name: 'Edit', exact: true })
                    .first()
                    .click();
                await page.locator(field('job', 'done_on')).fill(today);
                await page.locator(field('job', 'hours')).fill('365');
                await save();
                for (const move of ['start', 'finish']) {
                    await openJob();
                    const button = page
                        .locator(`button[data-action-id$="operation.custom_job_action_${move}"]`)
                        .first();
                    await button.waitFor({ state: 'attached' });
                    if (!(await button.isVisible()))
                        await page
                            .locator('details.composition-record-actions > summary')
                            .click();
                    await button.click();
                    await page.waitForLoadState('load');
                    await page.getByRole('button', { name: /^Confirm /u }).click();
                    await page.waitForLoadState('load');
                }
                await due('Everything');
                strict_1.default.match(await said(), /Not due yet .*615 Hours 250 Hours/u);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
