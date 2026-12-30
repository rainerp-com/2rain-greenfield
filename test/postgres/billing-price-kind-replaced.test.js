"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-155 (estimate 474 s)
/**
 * BILLING-FOLLOWUPS-1 (review B1) on PostgreSQL: a price plan is rolled back
 * and one of another KIND bound instead, a flat weekly price for a daily one
 * and the reverse. The two share no work by component, yet a week already
 * invoiced under the first must never be billed again under the second.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_rollback_world_js_1 = require("../helpers/billing-rollback-world.js");
const weekly = { schedule: { kind: 'fixedDays', days: 7 } };
const DAILY = 'daily-price';
const FLAT = 'flat-price';
const DAILY_AGAIN = 'daily-price-2';
(0, node_test_1.default)('BILLING-FOLLOWUPS-1 B1: a price plan replaced by one of another kind never bills the same week again', { timeout: 1_200_000 }, async (t) => {
    await (0, billing_rollback_world_js_1.withRollbackWorld)('billing-price-kind-replaced', async (w) => {
        await w.ship([...billing_rollback_world_js_1.recordTypes, (0, billing_rollback_world_js_1.addTime)('listed-only')]);
        await w.ship([(0, billing_rollback_world_js_1.addTime)(DAILY, weekly), (0, billing_rollback_world_js_1.bind)(DAILY)]);
        await w.publish(DAILY, { daily: '30' });
        // Open-ended, started ten days ago: one finished week.
        const daily = await w.order('Pier Clinic', { ends: null });
        strict_1.default.equal(await w.generate(daily.recordId), 'succeeded');
        strict_1.default.deepEqual(await daily.amounts(), ['210.00']);
        const invoice = (await w.linesOf(daily.client))[0].invoice;
        strict_1.default.equal(await w.issue(daily.client, invoice, '210.00'), 'succeeded');
        await w.rollback();
        await w.ship([(0, billing_rollback_world_js_1.addWeeklyFee)(FLAT), (0, billing_rollback_world_js_1.bind)(FLAT)]);
        await w.publish(FLAT, { fee: '180' });
        const flat = await w.order('Lock Clinic', { ends: null });
        await t.test('a week billed by the day, then a flat weekly price: refused in words, naming the charge; voided, the week is billed once', async () => {
            const pressed = await w.generate(daily.recordId);
            strict_1.default.deepEqual(await daily.amounts(), ['210.00'], 'a week billed by the day must never be billed again at a flat price');
            strict_1.default.match(pressed, /billing\.coverageUnknown: Nothing was drafted\. This record was already billed CAD 210\.00 for \d{4}-\d\d-\d\d to \d{4}-\d\d-\d\d under rate plan “daily-price”.*“flat-price”.*Void the invoice.*put the earlier billing rules back/u);
            strict_1.default.equal(await w.voidInvoice(invoice), 'succeeded');
            strict_1.default.equal(await w.generate(daily.recordId), 'succeeded');
            strict_1.default.equal(await w.generate(daily.recordId), 'succeeded');
            strict_1.default.deepEqual((await w.linesOf(daily.client))
                .filter((l) => l.invoice !== invoice)
                .map((l) => l.amount), ['180.00']);
        });
        strict_1.default.equal(await w.generate(flat.recordId), 'succeeded');
        strict_1.default.deepEqual(await flat.amounts(), ['180.00']);
        const second = (await w.linesOf(flat.client))[0].invoice;
        strict_1.default.equal(await w.issue(flat.client, second, '180.00'), 'succeeded');
        await w.rollback();
        await w.ship([(0, billing_rollback_world_js_1.addTime)(DAILY_AGAIN, weekly), (0, billing_rollback_world_js_1.bind)(DAILY_AGAIN)]);
        await w.publish(DAILY_AGAIN, { daily: '30' });
        await t.test('a week billed at a flat price, then a daily one: refused too; a record nobody billed is billed', async () => {
            const pressed = await w.generate(flat.recordId);
            strict_1.default.deepEqual(await flat.amounts(), ['180.00'], 'a week billed at a flat price must never be billed again by the day');
            strict_1.default.match(pressed, /billing\.coverageUnknown: .*already billed CAD 180\.00 for .*“flat-price”.*“daily-price-2”/u);
            const fresh = await w.order('Mole Clinic', { ends: null });
            strict_1.default.equal(await w.generate(fresh.recordId), 'succeeded');
            strict_1.default.deepEqual(await fresh.amounts(), ['210.00']);
        });
    });
});
