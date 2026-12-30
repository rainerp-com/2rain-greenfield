"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-277 (estimate 377 s)
/**
 * BILLING-FOLLOWUPS-1 round 3 (review B1) on PostgreSQL, by the exact steps of
 * the review: one week invoiced by the day, the record's start corrected to a
 * week later, and the daily rule replaced by a flat weekly one. The daily
 * total has already set that invoice against the week that now comes first, so
 * that week must never be billed again while the invoice stands.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const billing_rollback_world_js_1 = require("../helpers/billing-rollback-world.js");
const DAILY = 'daily-price';
const FLAT = 'flat-price';
(0, node_test_1.default)('BILLING-FOLLOWUPS-1 B1: a week a daily invoice paid for is never billed again at a flat price after the start was corrected', { timeout: 1_200_000 }, async () => {
    await (0, billing_rollback_world_js_1.withRollbackWorld)('billing-start-moved', async (w) => {
        await w.ship([...billing_rollback_world_js_1.recordTypes, (0, billing_rollback_world_js_1.addTime)('listed-only')]);
        await w.ship([
            (0, billing_rollback_world_js_1.addTime)(DAILY, { schedule: { kind: 'fixedDays', days: 7 } }),
            (0, billing_rollback_world_js_1.bind)(DAILY),
        ]);
        await w.publish(DAILY, { daily: '30' });
        /** One finished week invoiced by the day, 210.00. */
        const invoiced = async (name) => {
            const order = await w.order(name, { starts: -16, ends: null });
            strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
            const [line] = await w.linesOf(order.client);
            strict_1.default.equal(await w.issue(order.client, line.invoice, '210.00'), 'succeeded');
            return { ...order, invoice: line.invoice };
        };
        const moved = await invoiced('Pier Clinic');
        const pressedOnlyAfter = await invoiced('Quay Clinic');
        for (const { recordId } of [moved, pressedOnlyAfter])
            await w.edit(recordId, { [(0, billing_rollback_world_js_1.orderField)('starts_at')]: (0, billing_drafts_world_js_1.civil)(-9, true) });
        // The daily rule sees the first week paid: nothing more is due.
        strict_1.default.equal(await w.generate(moved.recordId), 'succeeded');
        strict_1.default.deepEqual(await moved.amounts(), ['210.00']);
        await w.rollback();
        await w.ship([(0, billing_rollback_world_js_1.addWeeklyFee)(FLAT), (0, billing_rollback_world_js_1.bind)(FLAT)]);
        await w.publish(FLAT, { fee: '180' });
        for (const order of [moved, pressedOnlyAfter]) {
            const refused = await w.generate(order.recordId);
            strict_1.default.deepEqual(await order.amounts(), ['210.00'], 'a week already paid for must never be billed again after the start moved');
            strict_1.default.match(refused, /billing\.coverageUnknown: Nothing was drafted\. .*already billed CAD 210\.00 .*“daily-price”.*days or the quantity this record bills are no longer those it was billed for.*“flat-price”.*Void the invoice/u);
            strict_1.default.equal((await w.preview(order.recordId))?.kind, 'refused');
            const soFar = await w.chargeSoFar(order.recordId);
            strict_1.default.equal(soFar.status, 'refused', `the charge so far must refuse the same: ${JSON.stringify(soFar)}`);
            // The way out works, and the week is then billed once.
            strict_1.default.equal(await w.voidInvoice(order.invoice), 'succeeded');
            strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
            strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
            strict_1.default.deepEqual((await w.linesOf(order.client))
                .filter((l) => l.invoice !== order.invoice)
                .map((l) => l.amount), ['180.00']);
        }
    });
});
