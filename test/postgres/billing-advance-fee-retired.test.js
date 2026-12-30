"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-479 (estimate 275 s)
/**
 * BILLING-FOLLOWUPS-1 round 3 (review N1) on PostgreSQL: time billed when a
 * week is over beside a weekly fee billed when it begins. The fee is always
 * ahead, so its last charge covers weeks whose time was never drafted yet.
 * After the fee rule is retired the time goes on, because one press drafted
 * both. Where nothing stored shows they stood side by side the time is
 * refused, and the sentence says that voiding takes the fee back too.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const billing_rollback_world_js_1 = require("../helpers/billing-rollback-world.js");
const TIME = 'service-day';
const FEE = 'weekly-visit';
(0, node_test_1.default)('BILLING-FOLLOWUPS-1 N1: time beside a weekly fee billed in advance goes on after the fee rule is retired', { timeout: 1_200_000 }, async () => {
    await (0, billing_rollback_world_js_1.withRollbackWorld)('billing-advance-fee-retired', async (w) => {
        await w.ship([
            ...billing_rollback_world_js_1.recordTypes,
            (0, billing_rollback_world_js_1.addTime)(TIME, { schedule: { kind: 'fixedDays', days: 7 } }),
            (0, billing_rollback_world_js_1.bind)(TIME),
        ]);
        await w.ship([
            (0, billing_rollback_world_js_1.addWeeklyFee)(FEE, 'weekly-price', {}, {
                fixedFeeDuringPause: 'continue',
            }),
            (0, billing_rollback_world_js_1.bind)(FEE, {
                name: 'visit',
                timing: {
                    'weekly-price': {
                        when: 'advance',
                        earlyEnd: 'keepPaidPeriod',
                    },
                },
            }),
        ]);
        await w.publish(TIME, { daily: '30' });
        await w.publish(FEE, { fee: '25' }, 'visit');
        // Two finished weeks and a third begun: one press drafts the first
        // week's time and all three fees.
        const order = await w.order('Pier Clinic', { starts: -16, ends: null });
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        strict_1.default.deepEqual(await order.amounts(), [
            '25.00',
            '25.00',
            '25.00',
            '210.00',
        ]);
        const first = (await w.linesOf(order.client))[0].invoice;
        strict_1.default.equal(await w.issue(order.client, first, '285.00'), 'succeeded');
        // Begun three days ago: its fee alone is due, no time yet.
        const alone = await w.order('Quay Clinic', { starts: -3, ends: null });
        strict_1.default.equal(await w.generate(alone.recordId), 'succeeded');
        strict_1.default.deepEqual(await alone.amounts(), ['25.00']);
        const feeOnly = (await w.linesOf(alone.client))[0].invoice;
        strict_1.default.equal(await w.issue(alone.client, feeOnly, '25.00'), 'succeeded');
        await w.rollback();
        const soFar = await w.chargeSoFar(order.recordId);
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded', 'time beside a fee billed in advance must go on after the fee is retired');
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        strict_1.default.deepEqual(await order.amounts(), [
            '25.00',
            '25.00',
            '25.00',
            '210.00',
            '210.00',
        ]);
        strict_1.default.equal(soFar.status, 'charge', JSON.stringify(soFar));
        await w.edit(alone.recordId, {
            [(0, billing_rollback_world_js_1.orderField)('ends_at')]: (0, billing_drafts_world_js_1.civil)(-1, true),
        });
        strict_1.default.match(await w.generate(alone.recordId), /billing\.coverageUnknown: .*CAD 25\.00.*Void the invoice that carries that charge \(take any payment or credit off it first\).*takes back every charge on it; one whose billing rule is gone is not billed again until its rule is back\./u, 'a person must be told that voiding takes the fee back too');
        strict_1.default.equal(await w.voidInvoice(feeOnly), 'succeeded');
        strict_1.default.equal(await w.generate(alone.recordId), 'succeeded');
        strict_1.default.deepEqual(await alone.amounts(), ['25.00', '60.00']);
    });
});
