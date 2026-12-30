"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-105 (estimate 540 s)
/**
 * BILLING-FOLLOWUPS-1 on PostgreSQL: the ID of a time plan that billed days
 * and was rolled back is used again for a fee, billed by the month, beside
 * another time plan; both draft onto the invoice. The reused ID counts as
 * known, and its monthly fee is not due yet, so nothing would compare the
 * days it billed before with the new time plan's.
 *
 * The second case is the one only that comparison catches: a one-off fee's
 * plan ID used again with the SAME component ID for time. No period of the fee
 * overlaps anything, and the component is not missing (BATCH-251L's check).
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_rollback_world_js_1 = require("../helpers/billing-rollback-world.js");
const weekly = { schedule: { kind: 'fixedDays', days: 7 } };
const REUSED = 'service-week';
const NEXT = 'service-week-2';
const PLAIN = 'service-week-3';
const FEE = 'service-cleaning';
const NEXT_FEE = 'service-cleaning-2';
(0, node_test_1.default)('BILLING-FOLLOWUPS-1: a plan ID that billed time, used again for a fee: another time plan never bills the same week again', { timeout: 1_200_000 }, async (t) => {
    await (0, billing_rollback_world_js_1.withRollbackWorld)('billing-plan-id-reused', async (w) => {
        await w.ship([...billing_rollback_world_js_1.recordTypes, (0, billing_rollback_world_js_1.addTime)('listed-only')]);
        await w.ship([
            (0, billing_rollback_world_js_1.addTime)(REUSED, weekly),
            (0, billing_rollback_world_js_1.bind)(REUSED),
            (0, billing_rollback_world_js_1.addFee)('service-note'),
            (0, billing_rollback_world_js_1.bind)('service-note', { name: 'cleaning', drafts: false }),
        ]);
        await w.publish(REUSED, { daily: '30' });
        // Open-ended, started ten days ago: one finished week.
        const order = await w.order('Pier Clinic', { ends: null });
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        strict_1.default.deepEqual(await order.amounts(), ['210.00']);
        const invoice = (await w.linesOf(order.client))[0].invoice;
        strict_1.default.equal(await w.issue(order.client, invoice, '210.00'), 'succeeded');
        await w.rollback();
        await w.ship([
            (0, billing_rollback_world_js_1.addTime)(NEXT, weekly),
            (0, billing_rollback_world_js_1.bind)(NEXT),
            (0, billing_rollback_world_js_1.addFee)(REUSED, 'cleaning', {
                version: '2',
                schedule: { kind: 'anniversary', months: 1 },
            }),
            (0, billing_rollback_world_js_1.bind)(REUSED, { name: 'cleaning', version: '2' }),
        ]);
        await w.publish(NEXT, { daily: '30' });
        await w.publish(REUSED, { fee: '25' }, 'cleaning');
        await t.test('a week billed under a plan ID now used for a fee is refused beside another time plan', async () => {
            const pressed = await w.generate(order.recordId);
            strict_1.default.deepEqual(await order.amounts(), ['210.00'], 'a week billed under a plan ID now used for a fee must never be billed again under another plan');
            strict_1.default.match(pressed, /billing\.coverageUnknown: Nothing was drafted\. This record was already billed under rate plan “service-week”.*“service-week-2”/u, 'the refusal must name the plan that would bill the week again');
            const fresh = await w.order('Lock Clinic', { ends: null });
            strict_1.default.equal(await w.generate(fresh.recordId), 'succeeded');
            strict_1.default.deepEqual(await fresh.amounts(), ['210.00']);
        });
        await w.rollback();
        await w.ship([
            (0, billing_rollback_world_js_1.addTime)(PLAIN, weekly),
            (0, billing_rollback_world_js_1.bind)(PLAIN, { drafts: false }),
            (0, billing_rollback_world_js_1.addFee)(FEE, 'cleaning', weekly),
            (0, billing_rollback_world_js_1.bind)(FEE, { name: 'cleaning' }),
        ]);
        await w.publish(FEE, { fee: '25' }, 'cleaning');
        // The time plan only quotes, so the fee alone is billed.
        const young = await w.order('Quay Clinic', { ends: null });
        strict_1.default.equal(await w.generate(young.recordId), 'succeeded');
        strict_1.default.deepEqual(await young.amounts(), ['25.00']);
        const paid = (await w.linesOf(young.client))[0].invoice;
        strict_1.default.equal(await w.issue(young.client, paid, '25.00'), 'succeeded');
        await w.rollback();
        const [time] = (0, billing_rollback_world_js_1.addTime)(FEE).ratePlan
            .components;
        await w.ship([
            (0, billing_rollback_world_js_1.addTime)(FEE, {
                schedule: { kind: 'anniversary', months: 1 },
                version: '2',
                components: [{ ...time, id: 'cleaning' }],
            }),
            (0, billing_rollback_world_js_1.bind)(FEE, { version: '2' }),
            (0, billing_rollback_world_js_1.addFee)(NEXT_FEE, 'cleaning', weekly),
            (0, billing_rollback_world_js_1.bind)(NEXT_FEE, { name: 'cleaning' }),
        ]);
        await w.publish(FEE, { daily: '30' });
        await w.publish(NEXT_FEE, { fee: '25' }, 'cleaning');
        await t.test('a plan ID that billed a one-off fee, used again for time under the same component ID: another plan never charges that fee again', async () => {
            const answer = await w.generate(young.recordId);
            strict_1.default.deepEqual(await young.amounts(), ['25.00'], 'a fee billed under a plan ID now used for time must never be charged again under another plan');
            strict_1.default.match(answer, /billing\.coverageUnknown: .*“service-cleaning”.*“service-cleaning-2”/u);
        });
    });
});
