"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-20 (estimate 806 s)
/**
 * HIRE-CORRECT-1 beside CREDIT-AHEAD-1: under a rule that bills ahead and gives
 * back what was not used, the charges bill its own credits again by themselves,
 * and a person nothing of them. A credit somebody made by hand is one more
 * matter: on a hire that never went out the charges count it, else it is said.
 * By hand: 28 days at 1,000.00 + 120.00; 10 days cost 700.00 + 84.00, 12 days
 * 800.00 + 96.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const HIRES = { ...credit_ahead_world_js_1.AHEAD, corrections: true };
const ROLE = `${HIRES.local}_${HIRES.tools.toLowerCase()}`;
(0, node_test_1.default)('credited for day 10 and corrected on the page to day 12: 100.00 and 12.00 are billed, once, and nothing by hand', { timeout: 900_000 }, async () => {
    await (0, credit_ahead_world_js_1.withAheadHires)('hire-corrections-ahead', HIRES, async (w) => {
        const on = await w.late(HIRES, 10);
        await (await w.review(on)).confirm();
        await w.issueCredit(on);
        const later = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-16T10:00', ROLE);
        strict_1.default.match(later.shown, /time that is added comes with the next charge/u);
        strict_1.default.doesNotMatch(later.shown, /by hand/u);
        await (0, hire_corrections_js_1.done)(later.press());
        strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /by hand/u);
        const shown = await on.generate();
        strict_1.default.match(shown, /Total CAD 112\.00/u);
        strict_1.default.doesNotMatch(shown, /by hand/u);
        strict_1.default.deepEqual((await on.lines()).map((line) => line.cents).sort(), [
            '10000',
            '100000',
            '1200',
            '12000',
        ]);
        const again = (await on.prepare()).shown;
        strict_1.default.match(again, /Nothing new to charge/u);
        strict_1.default.doesNotMatch(again, /by hand/u);
    });
});
(0, node_test_1.default)('1,120.00 billed ahead, taken back, credited by hand as the page asks, and out again for 10 days: 784.00 is billed, once', { timeout: 900_000 }, async () => {
    await (0, credit_ahead_world_js_1.withAheadHires)('hire-corrections-ahead-again', HIRES, async (w) => {
        const { hires, books } = w;
        const party = await hires.customer('Out again');
        const on = await hires.hire(HIRES, credit_ahead_world_js_1.AGREED, 90, party);
        await on.out(null);
        await on.elapsed(2 * rate_hires_js_1.HOUR);
        await on.generate();
        const lines = await on.lines();
        const { invoice } = lines[0];
        await books.issueAll(invoice, lines.map((line) => line.line), '2026-06-01', '1120');
        const never = await (0, hire_corrections_js_1.put)(on, 'never', undefined, ROLE);
        // Its own draft is refused for such a use, so a person makes the credit.
        strict_1.default.match(never.shown, /That is CAD 1120\.00 too much: give a credit for CAD 1120\.00 on HI-/u);
        strict_1.default.doesNotMatch(never.shown, /drafts/u);
        await (0, hire_corrections_js_1.done)(never.press());
        strict_1.default.match(await on.refused(), /It was never handed over\. CAD 1120\.00 is billed: give a credit for CAD 1120\.00 on HI-/u);
        for (const { line, cents } of lines)
            await (await books.credit(party, { invoice, line }, String(Number(cents) / 100), '2026-06-01')).issue();
        // Time paid ahead counts from the agreed start, whenever it goes out.
        await on.elapsed(3 * rate_hires_js_1.HOUR);
        await on.move('start');
        await on.elapsed(10 * rate_hires_js_1.DAY);
        await on.move('return');
        const shown = await on.generate();
        strict_1.default.match(shown, /Total CAD 784\.00/u);
        strict_1.default.doesNotMatch(shown, /by hand|Nothing new/u);
        strict_1.default.deepEqual((await on.lines()).map((line) => line.cents).sort(), [
            '100000',
            '12000',
            '70000',
            '8400',
        ]);
        const again = (await on.prepare()).shown;
        strict_1.default.match(again, /Nothing new to charge/u);
        strict_1.default.doesNotMatch(again, /by hand|give a credit/u);
    });
});
(0, node_test_1.default)('under the same rule a credit that a person gave is never lost: 336.00 credited by hand for day 10, really back on day 28', { timeout: 900_000 }, async () => {
    await (0, credit_ahead_world_js_1.withAheadHires)('hire-corrections-ahead-hand', HIRES, async (w) => {
        const party = await w.hires.customer('By hand');
        const on = await w.late(HIRES, 10, party);
        for (const [cents, amount] of [
            ['100000', '300'],
            ['12000', '36'],
        ]) {
            const { line, invoice } = (await on.lines()).find((one) => one.cents === cents);
            const note = await w.books.credit(party, { invoice, line }, amount, '2026-06-01');
            await note.issue();
        }
        const later = await (0, hire_corrections_js_1.put)(on, 'back', '2026-06-01T10:00', ROLE);
        strict_1.default.match(later.shown, /bill CAD 336\.00 by hand/u);
        await (0, hire_corrections_js_1.done)(later.press());
        const { shown } = await on.prepare();
        strict_1.default.match(shown, /bill CAD 336\.00 by hand/u);
        strict_1.default.doesNotMatch(shown, /Nothing new to charge/u);
        strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /bill CAD 336\.00 by hand/u);
    });
});
