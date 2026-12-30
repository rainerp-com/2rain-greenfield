"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * WHOLE-SHOPS-1, on the price engine alone: the two amounts of its hire that
 * a slip would make wrong. 100.00 a day, 400.00 a week, 1,000.00 for 28 days,
 * billed at least every 28 days and as soon as that price is the cheapest.
 * `whole-shop-rental.test.ts` runs the same hire by clicking; it is too long
 * to run twice for a control, so the controls stand on this file.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_start_js_1 = require("../helpers/rate-start.js");
const start = (0, rate_start_js_1.at)('2026-05-04T10:00');
const hire = (back = Infinity) => ({
    prices: { day: 100, week: 400, fourWeek: 1000 },
    agreed: start,
    out: start,
    back,
    schedule: 'days28Reached',
});
(0, node_test_1.default)('fifteen days cost 900.00 and are not billed; the sixteenth makes 1,000.00 the cheapest', () => {
    strict_1.default.equal((0, rate_start_js_1.review)(hire(), start + 15 * rate_start_js_1.DAY).status, 'notDue', 'billed before 28 days is cheapest');
    const due = (0, rate_start_js_1.review)(hire(), start + 15 * rate_start_js_1.DAY + rate_start_js_1.HOUR);
    strict_1.default.ok(due.status === 'due', 'not billed once 28 days is the cheapest');
    strict_1.default.equal(due.quote.lines[0].differenceCents, '100000');
});
(0, node_test_1.default)('back on day 33: 1,400.00 in all, less the 1,000.00 already billed', () => {
    const first = (0, rate_start_js_1.review)(hire(), start + 16 * rate_start_js_1.DAY);
    strict_1.default.ok(first.status === 'due');
    const line = first.quote.lines[0];
    const back = start + 32 * rate_start_js_1.DAY + rate_start_js_1.HOUR;
    const last = (0, rate_start_js_1.review)(hire(back), back + rate_start_js_1.HOUR, {
        cents: 100000n,
        occurrence: line.occurrence,
        periodStart: first.cycle.end,
        pins: first.quote.terms,
    });
    strict_1.default.ok(last.status === 'due');
    const [rest] = last.quote.lines;
    strict_1.default.deepEqual([rest.entitlementCents, rest.differenceCents], ['140000', '40000'], 'the last invoice is not 1,400.00 less the 1,000.00 billed');
});
