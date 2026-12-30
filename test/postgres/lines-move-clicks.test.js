"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-754 (estimate 120 s)
/**
 * LINES-MOVE-1, clicked in a real browser: tick two of five tasks, name the
 * new work order, read what goes along, one yes; back with one more; a line
 * somebody is clocked in on cannot be ticked and says who; at phone width
 * nothing runs off the page.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const agent_world_js_1 = require("../agent/agent-world.js");
const record_follows_fixture_js_1 = require("../helpers/record-follows-fixture.js");
const lines_move_world_js_1 = require("../helpers/lines-move-world.js");
(0, node_test_1.default)('chosen lines are moved on the page', { timeout: 600_000 }, (t) => (0, lines_move_world_js_1.linesMoveWorld)(async (w) => {
    const browser = await test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    try {
        const context = await browser.newContext({
            deviceScaleFactor: process.env.MOVE_SHOTS ? 2 : 1,
        });
        await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: w.app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const shot = async (name) => {
            if (process.env.MOVE_SHOTS)
                await page.screenshot({
                    path: `${process.env.MOVE_SHOTS}/${name}.png`,
                    fullPage: true,
                });
        };
        const said = async () => (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
        const open = async (record) => {
            const url = new URL('/', w.app.baseUrl);
            url.searchParams.set('surface', (0, record_follows_fixture_js_1.id)('surface', 'work_order_detail'));
            url.searchParams.set('record', record);
            url.searchParams.set(`${record_follows_fixture_js_1.NS}:parameter.custom_work_order_get_legal_entity_scope`, agent_world_js_1.COMPANY);
            await page.goto(url.href);
        };
        const stage = (value) => page.locator(`button[name="taskStage"][value="${value}"]`).last();
        const ask = async (record) => {
            await open(record);
            const start = page
                .locator('button[data-action-id*="_move_work_order_lines"]')
                .first();
            await start.waitFor({ state: 'attached' });
            if (!(await start.isVisible()))
                await page
                    .locator('details.composition-record-actions > summary')
                    .click();
            await start.click();
            await page.waitForLoadState('load');
        };
        const review = async () => {
            await stage('prepare').click();
            await page.waitForLoadState('load');
        };
        const yes = async () => {
            await stage('confirm').click();
            await stage('confirm').waitFor({ state: 'detached' });
            return said();
        };
        const customer = await w.customer('Birch Yard');
        const one = await w.order('W-1', [
            ['Strip', '1', '100.00'],
            ['Clean', '1', '75.00'],
            ['Grind', '1', '50.25'],
            ['Weld', '1', '61.25'],
            ['Paint', '1', '40.00'],
        ], { customer });
        await w.part(one.recordId, 1, 'Rod', one.tasks[3]);
        await t.test('nothing chosen is said at the box', async () => {
            await ask(one.recordId);
            await shot('ask');
            await review();
            const text = await said();
            strict_1.default.match(text, /Tick at least one line\./u);
            strict_1.default.match(text, /Required\./u);
        });
        await t.test('two of five, read, one yes', async () => {
            await page.getByLabel('Tasks 4 Weld').check();
            await page.getByLabel('Tasks 5 Paint').check();
            await page
                .getByLabel('Where do they go?')
                .selectOption({ label: 'Into a new one' });
            await page.getByLabel(/Name of the new one/u).fill('W-2');
            await review();
            await stage('confirm').waitFor();
            const text = await said();
            for (const words of [
                'Tasks 4 Weld, Tasks 5 Paint',
                'Confirm moves these 2 lines from W-1 to a new one, W-2',
                'Parts 1 Rod',
            ])
                strict_1.default.ok(text.includes(words), `${words}: ${text.slice(0, 2500)}`);
            await shot('review');
            strict_1.default.equal((await w.tasks(one.recordId)).length, 5);
            strict_1.default.match(await yes(), /Moved: 2 lines to W-2\./u);
            await shot('done');
            strict_1.default.deepEqual(await w.tasks(one.recordId), [
                '1 Strip',
                '2 Clean',
                '3 Grind',
            ]);
            strict_1.default.equal(await w.cost(one.recordId), '225.25');
        });
        await t.test('one more takes it back', async () => {
            await ask(one.recordId);
            await page.getByLabel('Where do they go?').selectOption({
                label: 'Take the last move back: 2 lines from W-2',
            });
            await review();
            await stage('confirm').waitFor();
            await shot('back');
            strict_1.default.match(await said(), /Those of the last move/u);
            await yes();
            strict_1.default.equal(await w.cost(one.recordId), '326.50');
        });
        await t.test('a running clock: not to be ticked, and why', async () => {
            const clock = await w.clockIn(one.tasks[1]);
            await page.setViewportSize({ width: 390, height: 844 });
            await ask(one.recordId);
            await shot('narrow');
            strict_1.default.equal(await page.getByLabel(/Tasks 2 Clean/u).isDisabled(), true);
            strict_1.default.match(await said(), /Tasks 2 Clean stays: somebody is clocked in on it/u);
            const [wide, view] = await page.evaluate(() => [
                document.documentElement.scrollWidth,
                document.documentElement.clientWidth,
            ]);
            strict_1.default.ok(wide <= view, `${String(wide)} > ${String(view)}`);
            await w.clockOut(one.tasks[1], clock);
        });
    }
    finally {
        await browser.close();
    }
}));
