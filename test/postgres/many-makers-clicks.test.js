"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-281 (estimate 375 s)
/**
 * MANY-MAKERS-1 (a) clicked in a real browser: an owner adds a second billing
 * button and a second button that makes a request on the Customize page and
 * presses each on the record's page; then takes each back and adds it again.
 * Every line is billed once and every request made once, on whichever release.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const many_makers_clicks_js_1 = require("../helpers/many-makers-clicks.js");
const many_makers_fixture_js_1 = require("../helpers/many-makers-fixture.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('MANY-MAKERS-1 clicks: a second button', { timeout: 900_000 }, async (t) => {
    await (0, many_makers_clicks_js_1.withManyMakersClicks)('many-makers-clicks', async ({ w, change, press, rollback }) => {
        const billCosts = () => change('Bill lines on an invoice', 'Preview change', async (form) => {
            const choice = form.locator('select[name="billMapping"]');
            const labels = await choice.locator('option').allInnerTexts();
            strict_1.default.ok(!labels.some((one) => /Hours \/ Amount/u.test(one)));
            // The same lines may also be billed in shares; that is its own choice.
            const costs = labels.filter((one) => one.startsWith('Work order → Invoice · Costs / Amount') &&
                !one.includes(' · in shares, '));
            strict_1.default.equal(costs.length, 1, labels.join('\n'));
            await choice.selectOption({ label: costs[0] });
            await form.locator('input[name="label"]').fill('Bill costs');
        });
        const requestGoods = () => change('A button on Work order creates a Supply request', 'Review button', async (form) => {
            strict_1.default.match(await form.innerText(), /“Request help” is there already\. This second button copies lines of its own/u);
            await form.locator('input[name="label"]').fill('Request goods');
            await form
                .locator('select[name="lines"]')
                .selectOption({ label: 'each Costs line as a Lines line' });
            const lines = `${NS}relation.custom_work_order_costs_parent ${NS}relation.custom_supply_request_lines_parent`;
            await form
                .locator(`select[name="line ${lines} ${NS}field.custom_supply_request_lines_what"]`)
                .selectOption({ label: 'from What' });
        });
        await t.test('a second billing button', async () => {
            await billCosts();
            const order = await w.order('A', [['3', '90']], ['40', '15.5']);
            await press('work_order', order.id, many_makers_fixture_js_1.PRESS.hours);
            await press('work_order', order.id, many_makers_fixture_js_1.PRESS.costs);
            strict_1.default.deepEqual(await w.shown('A'), [
                [
                    'draft',
                    ['A cost 1', '40.00'],
                    ['A cost 2', '15.50'],
                    ['A work 1', '270.00'],
                ],
            ]);
        });
        const kept = await w.order('B', [['3', '90']], ['40', '15.5']);
        const back = async () => strict_1.default.equal((await rollback()).status, 'rolledBack');
        const both = async (buttons, said) => {
            for (const button of buttons)
                strict_1.default.match(await w.refusal(w.pressed(button, kept.id)), said);
        };
        await t.test('taken back and added again, no line is billed twice', async () => {
            for (const button of ['hours', 'costs'])
                await w.pressed(button, kept.id);
            const billed = [
                [
                    'draft',
                    ['B cost 1', '40.00'],
                    ['B cost 2', '15.50'],
                    ['B work 1', '270.00'],
                ],
            ];
            await back();
            // One billing button: the draft keeps what the other one put on it.
            await both(['hours'], /Nothing new to bill/u);
            strict_1.default.deepEqual(await w.shown('B'), billed);
            await billCosts();
            await both(['hours', 'costs'], /Nothing new to bill/u);
            strict_1.default.deepEqual(await w.shown('B'), billed);
        });
        const lines = async () => (await w.requests(kept.id)).map((one) => one.lines);
        await t.test('a second button that makes a request', async () => {
            await requestGoods();
            await press('work_order', kept.id, many_makers_fixture_js_1.PRESS.requestCosts);
            strict_1.default.deepEqual(await lines(), [['B cost 1', 'B cost 2']]);
        });
        await t.test('taken back and added again, no request is made twice', async () => {
            await back();
            // The first button alone is live: it answers for its own lines.
            await w.pressed('requestHours', kept.id);
            const made = [['B work 1'], ['B cost 1', 'B cost 2']];
            strict_1.default.deepEqual(await lines(), made);
            const once = /this record already raised one/u;
            await both(['requestHours'], once);
            await requestGoods();
            await both(['requestHours', 'requestCosts'], once);
            strict_1.default.deepEqual(await lines(), made);
        });
    });
});
