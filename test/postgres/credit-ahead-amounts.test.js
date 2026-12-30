"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-156 (estimate 473 s)
/**
 * CREDIT-AHEAD-1 on PostgreSQL. 28 days are billed ahead at 1,000.00 and a
 * waiver of 12 %, 120.00; the invoice is issued once they have passed and the
 * return is entered after that. Worked out by hand, not read from the code:
 *
 * | back after | the time costs | waiver | given back      |
 * |------------|----------------|--------|-----------------|
 * | 10 days    | 400 + 3 x 100  | 84.00  | 300.00 + 36.00  |
 * | 12 days    | 2 x 400        | 96.00  | 200.00 + 24.00  |
 * | 5 days     | 400            | 48.00  | 600.00 + 72.00  |
 * | 27 days    | 1,000.00       | 120.00 | nothing         |
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
(0, node_test_1.default)('time billed ahead and not used is given back once, for what it was billed at', { timeout: 1_500_000 }, async (t) => {
    await (0, credit_ahead_world_js_1.withAheadHires)('credit-ahead-amounts', credit_ahead_world_js_1.AHEAD, async (w) => {
        const { books, hires } = w;
        const INVOICE = 'custom_hire_invoice';
        const billed = async (on) => (await on.lines()).map((line) => line.cents).sort();
        await t.test('back after 10 days: 300.00 and 36.00, as a draft', async () => {
            const on = await w.late(credit_ahead_world_js_1.AHEAD, 10);
            const page = (0, rate_hires_js_1.words)(await on.get());
            strict_1.default.match(page, /Billed 336\.00 ahead for time that is not used/u);
            strict_1.default.match(page, /Time was billed ahead and not used\./u);
            const { shown, confirm } = await w.review(on);
            strict_1.default.match(shown, /one draft credit note/u);
            strict_1.default.match(shown, /CAD 300\.00/u);
            strict_1.default.match(shown, /CAD 36\.00/u);
            strict_1.default.deepEqual(await w.amounts(on), [], 'the review drafted something');
            await confirm();
            const made = await w.drafted(on);
            strict_1.default.deepEqual(made.map((l) => [l.invoiceLine, l.cents]).sort(), [
                [on.time.line, 30_000],
                [on.fee.line, 3_600],
            ].sort(), 'the credit does not name what it takes back');
            strict_1.default.equal(await w.balance(INVOICE, on.invoice), 1120, 'a draft moved money');
            await w.issueCredit(on);
            strict_1.default.equal(await w.balance(INVOICE, on.invoice), 784);
            // Never twice: nothing more is offered, and nothing is billed again.
            strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /not used/u);
            strict_1.default.equal((await w.seen(on)).preparedId, undefined);
            strict_1.default.match(await on.generate(), /Nothing new to charge/u);
            strict_1.default.deepEqual(await billed(on), ['100000', '12000']);
        });
        await t.test('back after 27 days: the 28-day price stays, nothing is given back', async () => {
            const on = await w.late(credit_ahead_world_js_1.AHEAD, 27);
            strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /not used/u);
            strict_1.default.match(await on.generate(), /Nothing new to charge/u);
        });
        await t.test('credited, then the return turns out later: the difference is billed, and earlier: the rest is credited', async () => {
            const on = await w.late(credit_ahead_world_js_1.AHEAD, 10);
            await (await w.review(on)).confirm();
            await w.issueCredit(on);
            await on.correct(12);
            strict_1.default.match(await on.generate(), /Total CAD 112\.00/u);
            strict_1.default.deepEqual(await billed(on), ['10000', '100000', '1200', '12000'], 'the later return was not billed 100.00 and 12.00');
            const again = await w.late(credit_ahead_world_js_1.AHEAD, 10);
            await (await w.review(again)).confirm();
            await w.issueCredit(again);
            await again.correct(5);
            await (await w.review(again)).confirm();
            strict_1.default.deepEqual(await w.amounts(again), [30_000, 30_000, 3_600, 3_600]);
            await w.issueCredit(again);
            strict_1.default.equal(await w.balance(INVOICE, again.invoice), 448);
        });
        await t.test('part paid: the invoice is settled and the rest stays the customer’s credit', async () => {
            const on = await w.late(credit_ahead_world_js_1.AHEAD, 10);
            await w.use('custom_hire_payment', on.customerId, on.invoice, '1000');
            await (await w.review(on)).confirm();
            const credit = await w.issueCredit(on);
            strict_1.default.equal(await w.balance(INVOICE, on.invoice), 0);
            strict_1.default.equal(await w.balance('custom_hire_credit', credit), 216);
        });
        await t.test('credited by hand before: only the rest, and never billed again', async () => {
            const on = await w.late(credit_ahead_world_js_1.AHEAD, 10);
            await (await books.credit(on.customerId, on.time, '100', '2026-06-20')).issue();
            const { shown, confirm } = await w.review(on);
            strict_1.default.match(shown, /CAD 100\.00 was credited on these invoice lines by hand/u);
            await confirm();
            strict_1.default.deepEqual(await w.amounts(on), [20_000, 3_600]);
            await w.issueCredit(on);
            await on.correct(12);
            strict_1.default.match(await on.generate(), /Total CAD 12\.00/u, 'the credit by hand was billed again');
        });
        await t.test('a credit note without lines used on the invoice: nothing is drafted beside it', async () => {
            const on = await w.late(credit_ahead_world_js_1.AHEAD, 10);
            await w.use('custom_goodwill', on.customerId, on.invoice, '336');
            const { shown, preparedId } = await w.seen(on);
            strict_1.default.equal(preparedId, undefined, 'it was drafted beside a credit already used');
            strict_1.default.deepEqual(await w.amounts(on), []);
            strict_1.default.match(shown + (0, rate_hires_js_1.words)(await on.get()), /used on invoice \S+ already, and it names no line/u);
        });
        await t.test('two records of one customer, one back early: only its own invoice line', async () => {
            const early = await w.late(credit_ahead_world_js_1.AHEAD, 10);
            const other = await w.late(credit_ahead_world_js_1.AHEAD, 28, early.customerId);
            await (await w.review(early)).confirm();
            strict_1.default.deepEqual(await w.amounts(early), [30_000, 3_600]);
            strict_1.default.deepEqual(await w.amounts(other), []);
            strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await other.get()), /not used/u);
        });
        await t.test('an invoice that is still a draft is made smaller, and nothing is credited', async () => {
            const on = await hires.hire(credit_ahead_world_js_1.AHEAD, '2026-05-04T10:00', 90);
            const back = await on.out(null);
            await on.elapsed(rate_hires_js_1.DAY);
            await on.generate();
            await back(10 * rate_hires_js_1.DAY);
            await on.elapsed(11 * rate_hires_js_1.DAY);
            strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /still a draft, so nothing is credited\. “Generate charges” makes it CAD 784\.00 instead of 1120\.00/u);
            strict_1.default.match(await on.generate(), /Total CAD 784\.00/u);
        });
    }, { payments: true });
});
