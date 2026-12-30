"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-AT-CAP-1, review round 2, pure: a hire billed above what its time
 * costs after a correction is always said, with the amount; a short hire that
 * comes back before its agreed end is reviewed without an error; and a period
 * whose draft was withdrawn is offered again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_at_cap_coverage_js_1 = require("../helpers/bill-at-cap-coverage.js");
const bill_at_cap_js_1 = require("../helpers/bill-at-cap.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const agreed = (0, rate_start_js_1.at)('2026-05-04T10:00');
const MINUTE = 60_000;
const hire = (more = {}) => ({
    prices: bill_at_cap_js_1.LONG,
    agreed,
    out: agreed,
    back: Infinity,
    schedule: 'days28Reached',
    ...more,
});
const day = (n) => agreed + n * rate_start_js_1.DAY;
(0, node_test_1.default)('a standstill recorded after three bills: 1,000.00 too much is said every day, then the hire catches up', () => {
    const on = (0, bill_at_cap_coverage_js_1.billing)(agreed);
    for (const n of [16, 44, 72])
        on.press(hire(), day(n));
    on.issueAll();
    strict_1.default.equal(on.live(), 300000);
    on.corrected();
    const still = hire({ pauses: [[day(45), Infinity]] });
    for (const n of [76, 84, 111, 112, 160]) {
        const { bills, over } = on.press(still, day(n));
        strict_1.default.deepEqual(bills, []);
        strict_1.default.equal(over, 100000, `day ${String(n)}: billed too much, and nobody is told`);
    }
    // It goes on after day 160: only the difference is billed, and only then.
    on.corrected();
    const again = hire({ pauses: [[day(45), day(160)]] });
    strict_1.default.equal(on.press(again, day(161)).over, 100000);
    const caught = on.press(again, day(160 + 27) + rate_start_js_1.HOUR);
    strict_1.default.equal(caught.over, 0);
    strict_1.default.deepEqual(caught.bills, []);
    strict_1.default.deepEqual(on.press(again, day(160 + 55)).bills, [100000]);
    strict_1.default.equal(on.live(), (0, bill_at_cap_js_1.whole)({ ...again, back: day(160 + 55) }));
});
(0, node_test_1.default)('within the 2 days a correction may reach back: 100.00 too much is said for as long as it lasts', () => {
    const on = (0, bill_at_cap_coverage_js_1.billing)(agreed);
    on.press(hire(), day(16));
    on.press(hire(), day(43) + 6 * rate_start_js_1.HOUR);
    on.issueAll();
    on.corrected();
    const still = hire({ pauses: [[day(42.5), Infinity]] });
    for (const n of [44.5, 45, 56, 57, 80, 120])
        strict_1.default.equal(on.press(still, day(n)).over, 10000, `day ${String(n)}: billed too much, and nobody is told`);
});
(0, node_test_1.default)('back before the agreed end: too much is said until the end and after it', () => {
    for (const [until, back, cents] of [
        [90, 42, 20000],
        [120, 42, 20000],
    ]) {
        const on = (0, bill_at_cap_coverage_js_1.billing)(agreed);
        on.press(hire(), day(16));
        on.press(hire(), day(44));
        on.issueAll();
        on.corrected();
        const use = hire({
            back: day(back),
            until: { at: day(until), charged: false },
        });
        for (const n of [44.5, 60, 84, 89, until, until + 40]) {
            const { over, set } = on.press(use, day(n));
            strict_1.default.equal(over, cents, `day ${String(n)} of ${String(until)}`);
            strict_1.default.equal(set.status, 'nothingDue', 'other charges are refused');
        }
    }
});
(0, node_test_1.default)('a hand-over taken back after its bill: all of the bill is too much', () => {
    const on = (0, bill_at_cap_coverage_js_1.billing)(agreed);
    on.press(hire(), day(16));
    on.issueAll();
    on.corrected();
    // In use from day 16 only, and paused since: nothing is charged so far.
    const use = hire({ out: day(16), pauses: [[day(16), Infinity]] });
    strict_1.default.equal((0, bill_at_cap_coverage_js_1.overOf)(on.ask(use, day(17))), 100000n);
});
(0, node_test_1.default)('billed early, back before the agreed end: nothing is due, and nothing goes wrong', () => {
    for (const charged of [true, false]) {
        const on = (0, bill_at_cap_coverage_js_1.billing)(agreed);
        const use = hire({
            out: agreed + 10 * MINUTE,
            until: { at: day(21), charged },
        });
        strict_1.default.deepEqual(on.press(use, day(15.4)).bills, [100000]);
        on.issueAll();
        on.corrected();
        const back = { ...use, back: day(18.4) };
        for (const n of [18.5, 20, 21, 22, 40]) {
            const { bills, over } = on.press(back, day(n));
            strict_1.default.deepEqual(bills, []);
            strict_1.default.equal(over, 0);
        }
    }
});
(0, node_test_1.default)('a draft withdrawn after a correction gives its period back at the next press', () => {
    const on = (0, bill_at_cap_coverage_js_1.billing)(agreed);
    strict_1.default.deepEqual(on.press(hire({ out: day(1) }), day(29.5)).bills, [100000]);
    // The hand-over was 20 hours after the agreed start, not a day.
    on.corrected();
    const use = hire({ out: agreed + 20 * rate_start_js_1.HOUR });
    const { bills } = on.press(use, day(30));
    strict_1.default.deepEqual(bills, [100000], 'an ended period whose draft was withdrawn waits for the next one');
    strict_1.default.deepEqual(on.lines().map((l) => [l.periodStart, l.periodEnd].map(Date.parse)), [[agreed, day(28)]]);
    strict_1.default.deepEqual(on.press(use, day(31)).bills, []);
    strict_1.default.deepEqual(on.press(use, day(44.5)).bills, [100000]);
    // The same when the first invoice was issued and is voided.
    const other = (0, bill_at_cap_coverage_js_1.billing)(agreed);
    other.press(hire({ out: day(1) }), day(29.5));
    other.issueAll();
    other.corrected();
    other.press(use, day(30));
    other.voidLast();
    strict_1.default.deepEqual(other.press(use, day(30)).bills, [100000]);
    // Within two days back: a pause taken off again.
    const paused = (0, bill_at_cap_coverage_js_1.billing)(agreed);
    const short = hire({ pauses: [[day(27), day(27.5)]] });
    paused.press(short, day(28.3));
    paused.corrected();
    paused.press(hire(), day(28.4));
    strict_1.default.equal(paused.live(), 100000);
});
