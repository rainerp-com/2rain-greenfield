"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-488 (estimate 271 s)
/**
 * BATCH-255 (joining BILLING-FOLLOWUPS-1 with RATE-CARD-1) on PostgreSQL: a
 * time rule of several prices beside a weekly fee, the fee rule rolled back.
 * The fourth week of the time costs nothing, because three weeks reach the
 * four-week price, so no line stands for it. The time still goes on after the
 * fee is gone, no day is billed twice, and the page before says the same.
 *
 * Service orders and invoices are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const billing_rollback_world_js_1 = require("../helpers/billing-rollback-world.js");
const TIME = 'rate-card';
const FEE = 'weekly-visit';
const money = (id) => ({
    kind: 'money',
    id,
    currency: 'CAD',
    scale: 2,
});
const sum = (amounts) => amounts.reduce((total, amount) => total + Number(amount), 0);
(0, node_test_1.default)('BATCH-255: time of several prices goes on after the fee beside it is rolled back, across a week that costs nothing', { timeout: 1_200_000 }, async () => {
    await (0, billing_rollback_world_js_1.withRollbackWorld)('billing-rate-card-fee-rolled-back', async (w) => {
        await w.ship([
            ...billing_rollback_world_js_1.recordTypes,
            (0, billing_rollback_world_js_1.addTime)(TIME, {
                schedule: { kind: 'fixedDays', days: 7 },
                pricingWindow: 'fourWeek',
                slots: ['daily', 'weekly', 'monthly'].map(money),
                components: [
                    {
                        id: 'time',
                        kind: 'time',
                        base: 'serviceInterval',
                        stage: 'beforeMinimum',
                        taxClassification: 'standard',
                        rates: { day: 'daily', week: 'weekly', fourWeek: 'monthly' },
                    },
                ],
            }),
            (0, billing_rollback_world_js_1.bind)(TIME),
        ]);
        await w.ship([(0, billing_rollback_world_js_1.addWeeklyFee)(FEE), (0, billing_rollback_world_js_1.bind)(FEE, { name: 'visit' })]);
        await w.publish(TIME, { daily: '30', weekly: '100', monthly: '300' });
        await w.publish(FEE, { fee: '25' }, 'visit');
        // Four weeks, then the fifth: 100, 100, 100, nothing, 100.
        const order = await w.order('Quay Clinic', { starts: -38, ends: -10 });
        for (const week of [1, 2, 3, 4])
            strict_1.default.equal(await w.generate(order.recordId), 'succeeded', `week ${String(week)}`);
        strict_1.default.deepEqual(await order.amounts(), [
            ...Array.from({ length: 4 }, () => '25.00'),
            ...Array.from({ length: 3 }, () => '100.00'),
        ]);
        await w.rollback();
        // Seven days more.
        await w.edit(order.recordId, {
            [(0, billing_rollback_world_js_1.orderField)('ends_at')]: (0, billing_drafts_world_js_1.civil)(-3, true),
        });
        const soFar = await w.chargeSoFar(order.recordId);
        strict_1.default.equal(soFar.status, 'charge', JSON.stringify(soFar));
        for (let press = 0; press < 7; press += 1) {
            const before = (await order.amounts()).join();
            strict_1.default.equal(await w.generate(order.recordId), 'succeeded', 'time that stood beside a weekly fee must go on after the fee is gone');
            if ((await order.amounts()).join() === before)
                break;
        }
        const amounts = await order.amounts();
        strict_1.default.deepEqual(amounts.filter((amount) => amount === '25.00').length, 4, 'the fees billed before stay as they were');
        strict_1.default.equal(sum(amounts) - 100, 400, `five weeks cost 300 and 100, once: ${amounts.join()}`);
    });
});
