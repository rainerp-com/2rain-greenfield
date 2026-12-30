"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-AT-CAP-1, review B1, pure: a hire handed over late is billed as soon
 * as the 28 days counted from the hand-over have reached their price, also
 * when the 28 days from the agreed start end in between. A file of its own:
 * the random comparison takes most of a minute.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const bill_at_cap_js_1 = require("../helpers/bill-at-cap.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const agreed = (0, rate_start_js_1.at)('2026-05-04T10:00');
const late = (days) => ({
    prices: bill_at_cap_js_1.LONG,
    agreed,
    out: agreed + days * rate_start_js_1.DAY,
    back: Infinity,
    schedule: 'days28Reached',
});
(0, node_test_1.default)('late by 0 to 22 days: the bills of a hire that is still out, pressed every hour', () => {
    const FIRST = [15 * 24 + 4, 100000];
    const SECOND = [43 * 24 + 4, 100000];
    for (const [days, expected] of [
        [0, [FIRST, SECOND]],
        [12, [FIRST, SECOND]],
        [13, [[14 * 24 + 4, 90000], [15 * 24 + 4, 10000], SECOND]],
        [14, [[10 * 24 + 4, 80000], [15 * 24 + 4, 20000], SECOND]],
        [19, [[8 * 24 + 4, 60000], [15 * 24 + 4, 40000], SECOND]],
        [22, [[3 * 24 + 4, 40000], [15 * 24 + 4, 60000], SECOND]],
    ]) {
        const use = late(days);
        let prior;
        const bills = [];
        for (let hour = 1; hour <= 44 * 24; hour++) {
            const pressed = (0, bill_at_cap_js_1.pressAll)(use, use.out + hour * rate_start_js_1.HOUR, prior);
            ({ prior } = pressed);
            bills.push(...pressed.bills.map((cents) => [hour, Number(cents)]));
        }
        strict_1.default.deepEqual(bills, expected, `handed over ${String(days)} days late: a reached price waits for the agreed period to end`);
        // Hours after the hand-over: never 28 days without a bill.
        for (const [k, [hour]] of bills.entries())
            strict_1.default.ok(hour - (bills[k - 1]?.[0] ?? 0) <= 28 * 24);
        strict_1.default.equal(bills.reduce((sum, [, cents]) => sum + cents, 0), (0, bill_at_cap_js_1.whole)({ ...use, back: use.out + 56 * rate_start_js_1.DAY }));
    }
});
(0, node_test_1.default)('19 days late: each bill names the days it adds, and none twice', () => {
    const use = late(19);
    const day = (n) => new Date(agreed + n * rate_start_js_1.DAY).toISOString();
    const first = (0, bill_at_cap_js_1.press)(use, use.out + 9 * rate_start_js_1.DAY - rate_start_js_1.HOUR);
    const second = (0, bill_at_cap_js_1.press)(use, use.out + 16 * rate_start_js_1.DAY, first.prior);
    const third = (0, bill_at_cap_js_1.press)(use, use.out + 44 * rate_start_js_1.DAY, second.prior);
    strict_1.default.deepEqual([first, second, third].map(({ result, cents }) => [
        result.status === 'due' && result.cycle,
        cents,
    ]), [
        [{ start: day(0), end: day(28) }, 60000n],
        [{ start: day(28), end: day(47) }, 40000n],
        [{ start: day(47), end: day(75) }, 100000n],
    ], 'the bills follow the agreed start alone');
    // Asked in between, the page says when the next bill comes.
    const waits = (0, bill_at_cap_js_1.press)(use, use.out + 30 * rate_start_js_1.DAY, second.prior).result;
    strict_1.default.ok('next' in waits);
    strict_1.default.deepEqual(waits.next, {
        start: day(47),
        end: day(75),
        from: new Date(use.out + 43 * rate_start_js_1.DAY + 3 * rate_start_js_1.HOUR).toISOString(),
    });
});
(0, node_test_1.default)('random hires: the bills are the price of the whole hire, none before it is certain, none later than the next press', (t) => {
    const result = (0, bill_at_cap_js_1.randomHires)(28, 1200, 45_000);
    t.diagnostic(JSON.stringify(result));
    strict_1.default.ok(result.hires >= 200, 'too few hires to say anything');
    strict_1.default.ok(result.early > 200 && result.paused > 20 && result.corrected > 20);
});
