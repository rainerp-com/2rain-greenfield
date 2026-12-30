"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-390 (estimate 311 s)
/**
 * BILLING-FOLLOWUPS-1 round 2 (review B2) on PostgreSQL: time and a WEEKLY
 * fee drafted side by side, the fee rule rolled back, the record edited. The
 * time goes on: its own withdrawn draft line shows it stood beside the fee.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const billing_rollback_world_js_1 = require("../helpers/billing-rollback-world.js");
const TIME = 'service-day';
const FEE = 'weekly-visit';
(0, node_test_1.default)('BILLING-FOLLOWUPS-1 B2: time drafted beside a weekly fee goes on after the fee rule is rolled back', { timeout: 1_200_000 }, async () => {
    await (0, billing_rollback_world_js_1.withRollbackWorld)('billing-weekly-fee-rolled-back', async (w) => {
        await w.ship([
            ...billing_rollback_world_js_1.recordTypes,
            (0, billing_rollback_world_js_1.addTime)(TIME, { schedule: { kind: 'fixedDays', days: 7 } }),
            (0, billing_rollback_world_js_1.bind)(TIME),
        ]);
        await w.ship([(0, billing_rollback_world_js_1.addWeeklyFee)(FEE), (0, billing_rollback_world_js_1.bind)(FEE, { name: 'visit' })]);
        await w.publish(TIME, { daily: '30' });
        await w.publish(FEE, { fee: '25' }, 'visit');
        const order = await w.order('Quay Clinic');
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        strict_1.default.deepEqual(await order.amounts(), ['25.00', '210.00']);
        const old = (await w.linesOf(order.client))[0].invoice;
        await w.rollback();
        await w.edit(order.recordId, {
            [(0, billing_rollback_world_js_1.orderField)('name')]: 'Call-out, second visit',
        });
        const soFar = await w.chargeSoFar(order.recordId);
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded', 'time that stood beside a weekly fee must go on after the fee is gone');
        const lines = await w.linesOf(order.client);
        strict_1.default.deepEqual(lines.map((l) => [l.amount, l.invoice === old]), [
            ['25.00', true],
            ['210.00', false],
        ]);
        strict_1.default.equal(soFar.status, 'charge', JSON.stringify(soFar));
        strict_1.default.equal(await w.issue(order.client, lines[1].invoice, '210.00'), 'succeeded');
        // Two days more: they are billed, no day twice.
        await w.edit(order.recordId, {
            [(0, billing_rollback_world_js_1.orderField)('ends_at')]: (0, billing_drafts_world_js_1.civil)(-1, true),
        });
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        strict_1.default.equal(await w.generate(order.recordId), 'succeeded');
        strict_1.default.deepEqual(await order.amounts(), ['25.00', '60.00', '210.00']);
    });
});
