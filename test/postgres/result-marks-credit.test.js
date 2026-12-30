"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-284 (estimate 105 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const result_marks_world_js_1 = require("../helpers/result-marks-world.js");
// SHOP-RESULT-1A, H11: a credit note takes the shop of the invoice line it
// names, as the books hold it. Income is a credit, so it reads below zero.
(0, node_test_1.default)('a credit note of invoice lines goes to the shops the invoice was booked on', { timeout: 1_200_000 }, async (t) => {
    await (0, result_marks_world_js_1.withResultMarks)('result-marks-credit', 'lines', async (w) => {
        const DAY = '2025-01-10';
        const invoice = async (owner, lines, shop) => {
            const made = await w.document('fee_note', owner, DAY, lines.map(({ amount, shop: own }) => ({
                amount,
                ...(own && { links: { [result_marks_world_js_1.LINE_SHOP]: own } }),
            })), undefined, undefined, shop ? { [result_marks_world_js_1.BILL_SHOP]: shop } : {});
            await made.issue(String(lines.reduce((sum, l) => sum + Number(l.amount), 0)));
            return made;
        };
        const credit = (owner, of, ...taken) => w.document('credit_note', owner, DAY, taken.map(([line, amount]) => ({
            amount,
            links: { [result_marks_world_js_1.CREDITED_LINE]: of.lineIds[line] },
        })), undefined, undefined, { [result_marks_world_js_1.CREDITED]: of.recordId });
        await t.test('1,000.00 for North and 200.00 credited: 800.00 on North', async () => {
            const owner = await w.company();
            const North = await w.shop(owner, 'North');
            const sold = await invoice(owner, [{ amount: '1000' }], North);
            strict_1.default.deepEqual(await w.byShop(owner, { North }), {
                North: -100_000,
            });
            const back = await credit(owner, sold, [0, '200']);
            const review = await back.review();
            strict_1.default.deepEqual([review.columns.at(-1), ...review.rows.map((row) => row.at(-1))], ['Shop', '', 'North'], 'the review of the credit does not name the shop');
            await back.issue('200');
            strict_1.default.deepEqual(await w.byShop(owner, { North }), { North: -80_000 }, 'the credit was not taken off the shop of its line');
            await back.void();
            strict_1.default.deepEqual(await w.byShop(owner, { North }), {
                North: -100_000,
            });
        });
        await t.test('two shops on one invoice: each line goes back to its own, archived or not to be seen', async () => {
            const owner = await w.company();
            const North = await w.shop(owner, 'North');
            const South = await w.shop(owner, 'South');
            const sold = await invoice(owner, [{ amount: '1000' }, { amount: '600', shop: South }], North);
            const back = await credit(owner, sold, [0, '200'], [1, '150']);
            await w.setShopArchived(South, true);
            await w.withoutShopRead(() => back.issue('350'));
            strict_1.default.deepEqual(await w.byShop(owner, { North, South }), { North: -80_000, South: -45_000 }, 'a credited line went to another shop');
        });
        await t.test('the entry has the last word: a line whose shop changed since goes back where it was booked', async () => {
            const owner = await w.company();
            const North = await w.shop(owner, 'North');
            const South = await w.shop(owner, 'South');
            const sold = await invoice(owner, [{ amount: '100' }], North);
            const split = await invoice(owner, [{ amount: '100' }, { amount: '50', shop: South }], North);
            const West = await w.shop(owner, 'West');
            // No page does this to an issued invoice: a storage step.
            for (const { recordId } of [sold, split])
                await w.relink(recordId, West);
            await (await credit(owner, sold, [0, '40'])).issue('40');
            strict_1.default.deepEqual(await w.byShop(owner, { North, South, West }), { North: -16_000, South: -5_000 }, 'a credit followed the paper and not the books');
            strict_1.default.match(await w.said(credit(owner, split, [0, '40']).then((c) => c.review())), /the books do not say whose income goes back/u);
        });
        await t.test('an invoice without a shop is credited without', async () => {
            const owner = await w.company();
            const sold = await invoice(owner, [{ amount: '90' }]);
            await (await credit(owner, sold, [0, '30'])).issue('30');
            strict_1.default.deepEqual(await w.byShop(owner, {}), { '-': -6_000 });
        });
    });
});
