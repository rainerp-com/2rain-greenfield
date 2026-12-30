"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-512 (estimate 220 s)
/**
 * MADE-PLAN-1, part 3, clicked in a real browser: an owner asks on Customize
 * for the total of what a work order's button bills, and what is left of its
 * amount, and reads both on the order's page before and after a bill is issued.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const many_makers_fixture_js_1 = require("../helpers/many-makers-fixture.js");
const many_makers_clicks_js_1 = require("../helpers/many-makers-clicks.js");
const { order, field } = docgen_fixture_js_1.DOCGEN_BILL;
(0, node_test_1.default)('MADE-PLAN-1 clicks: billed so far, and what is left', { timeout: 900_000 }, async () => {
    await (0, many_makers_clicks_js_1.withManyMakersClicks)('made-totals-clicks', async ({ w, change, read }) => {
        // The order's own amount, as "Total of its lines" makes it.
        await change('Total of its lines', 'Draft the total', async (form) => {
            const of = form.locator('select').first();
            const wanted = (await of.locator('option').all()).map(async (option) => [
                await option.getAttribute('value'),
                await option.innerText(),
            ]);
            const all = await Promise.all(wanted);
            const [value] = all.find(([v]) => v?.includes(many_makers_fixture_js_1.HOURS.parent) &&
                v.includes(field('work_order_hours_amount'))) ?? [];
            strict_1.default.ok(value, `no hours amount in ${JSON.stringify(all)}`);
            await of.selectOption(value);
            await form.locator('input[name="label"]').fill('Whole amount');
        });
        const said = await change('Total of what its button made', 'Draft this total', async (form) => {
            await form
                .locator('select[name="of"]')
                .selectOption({ label: 'Work order: Invoice, amount billed' });
            await form
                .locator('select[name="leftOf"]')
                .selectOption({ label: 'Work order: Whole amount' });
        });
        strict_1.default.match(said, /an issued credit note takes off what it gives back/u);
        strict_1.default.ok(order);
        const made = await w.order('A', [['6', '100']], []);
        strict_1.default.match(await read('work_order', made.id), /Billed so far 0\.00 CAD.*Left to bill 600\.00 CAD|Left to bill 600\.00 CAD.*Billed so far 0\.00 CAD/u);
        await w.pressed('hours', made.id);
        await w.issue((await w.invoices('A'))[0].id, '600.00');
        await w.world.create('custom_work_order_hours', { line_number: '2', work: 'A work 2', worked: '4', rate: '100' }, { parent: made.id });
        strict_1.default.match(await read('work_order', made.id), /Billed so far 600\.00 CAD.*Left to bill 400\.00 CAD|Left to bill 400\.00 CAD.*Billed so far 600\.00 CAD/u);
    });
});
