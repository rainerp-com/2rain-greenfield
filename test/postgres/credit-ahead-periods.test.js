"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-348 (estimate 332 s)
/**
 * CREDIT-AHEAD-1 on PostgreSQL: two issued invoices in one press, and a unit
 * that was exchanged for another. 100.00 a day, 400.00 a week or 1,000.00 for
 * 28 days, and 12 %, worked out by hand.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
(0, node_test_1.default)('time not used over two invoices, and of a unit that was exchanged', { timeout: 1_500_000 }, async (t) => {
    const type = { ...credit_ahead_world_js_1.AHEAD, exchange: true };
    await (0, credit_ahead_world_js_1.withAheadHires)('credit-ahead-periods', type, async (w) => {
        await t.test('back after 33 days with 56 billed: 600.00 and 72.00, on the second invoice alone', async () => {
            const on = await w.late(type, 33, undefined, { periods: 2 });
            await (await w.review(on)).confirm();
            // 28 days 1,000.00 and 5 more 400.00.
            strict_1.default.deepEqual(await w.amounts(on), [60_000, 7_200]);
            strict_1.default.deepEqual(await w.creditedInvoices(on), [on.invoices[1]]);
        });
        await t.test('back after 10 days with 56 billed: one press drafts for both invoices, each issued by itself', async () => {
            const on = await w.late(type, 10, undefined, { periods: 2 });
            await (await w.review(on)).confirm();
            // The second whole, and 300.00 and 36.00 of the first.
            strict_1.default.deepEqual(await w.amounts(on), [100_000, 30_000, 12_000, 3_600]);
            strict_1.default.deepEqual(await w.creditedInvoices(on), [...on.invoices].sort());
            for (const invoice of on.invoices)
                await w.issueFor(on, invoice);
            strict_1.default.equal((await w.seen(on)).preparedId, undefined);
            const [first, second] = on.invoices;
            strict_1.default.equal(await w.balance('custom_hire_invoice', first), 784);
            strict_1.default.equal(await w.balance('custom_hire_invoice', second), 0);
        });
        await t.test('exchanged on day 5 and the other one back after 10 days: one stretch, 300.00 and 36.00', async () => {
            const on = await w.late(type, 10, undefined, { swapped: 5 });
            await (await w.review(on)).confirm();
            strict_1.default.deepEqual(await w.amounts(on), [30_000, 3_600]);
            await w.issueCredit(on);
            strict_1.default.equal(await w.balance('custom_hire_invoice', on.invoice), 784);
        });
        await t.test('exchanged and the other one still out: nothing is given back', async () => {
            const on = await w.hires.hire(type, '2026-05-04T10:00', 90);
            const back = await on.out(null);
            await back.exchange(5 * 86_400_000);
            await on.elapsed(6 * 86_400_000);
            await on.generate();
            strict_1.default.equal((await w.seen(on)).preparedId, undefined);
        });
    });
});
