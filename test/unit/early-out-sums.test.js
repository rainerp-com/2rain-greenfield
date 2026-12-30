"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EARLY-OUT-1, pure and at random: whatever a hand-over before the agreed
 * start charges from, the bills of a hire add up to the price of the whole
 * hire, by a search of the test's own; a hand-over corrected across the
 * agreed start keeps the billed prices and bills no time twice.
 *
 * Hires are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const early_out_js_1 = require("../helpers/early-out.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const START = (0, rate_start_js_1.at)('2026-05-04T09:00');
const LONG = { start: START, end: START + 200 * rate_start_js_1.DAY };
const cents = (lines) => lines.map((line) => Number(line.cents));
/** Numbers in [0, 1), the same on every run. */
function numbers(seed) {
    let state = seed;
    return () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
}
const ALL = [
    ...rate_start_js_1.SETS,
    { day: 100 },
    { week: 400 },
    { hour: 25 },
];
const OFFSETS = [-3 * rate_start_js_1.DAY, -26 * rate_start_js_1.HOUR, -rate_start_js_1.HOUR, -600_000, 0, 600_000, 2 * rate_start_js_1.DAY];
(0, node_test_1.default)('early, exact and late: the bills of a hire add up to the price of the whole hire', (t) => {
    const next = numbers(7);
    const pick = (from) => from[Math.floor(next() * from.length)];
    let bills = 0;
    const seen = new Map();
    for (let k = 0; k < 420; k++) {
        const prices = pick(ALL);
        const early = pick(['agreedStart', 'handOver']);
        const eachPeriod = next() < 0.3;
        const start = (0, rate_start_js_1.at)(pick([
            '2026-05-04T09:00',
            '2026-02-20T09:00',
            '2026-10-20T15:30',
            '2026-01-31T09:00',
        ]));
        const out = start + pick(OFFSETS);
        const back = out + 4 * rate_start_js_1.DAY + Math.floor(next() * 90 * 24 * 60) * 60_000;
        const agreed = { start, end: start + 100 * rate_start_js_1.DAY };
        const schedule = pick(['days7', 'days28', 'month']);
        const parts = new early_out_js_1.Hire({ prices, schedule, early, eachPeriod }, agreed, out, back);
        // Pressed at moments of its own while it is out, then once it is back.
        const lines = [];
        for (let now = start; now < back; now += (1 + next() * 20) * rate_start_js_1.DAY)
            lines.push(...parts.pressAll(Math.floor(now)));
        lines.push(...parts.pressAll(back + rate_start_js_1.HOUR));
        bills += lines.length;
        const whole = new early_out_js_1.Hire({ prices, schedule: 'end', early, eachPeriod }, agreed, out, back).pressAll(back + rate_start_js_1.HOUR);
        const said = JSON.stringify({ prices, early, eachPeriod, schedule, out });
        strict_1.default.equal(parts.billed, cents(whole).reduce((a, b) => a + b, 0), `the parts and the whole differ: ${said}`);
        const from = early === 'handOver' ? out : Math.max(start, out);
        if (Object.keys(prices).length > 1 && !eachPeriod)
            strict_1.default.deepEqual([parts.billed], (0, rate_start_js_1.cheapest)(prices, from, [back]), `not the least cost of the time charged: ${said}`);
        // No moment is on two lines, and none before the one start.
        const spans = lines
            .flatMap((line) => line.covers)
            .map(([a, b]) => [Date.parse(a), Date.parse(b)])
            .sort((a, b) => a[0] - b[0]);
        const service = early === 'handOver' ? Math.min(out, start) : start;
        strict_1.default.ok(spans[0][0] >= service, `before the start: ${said}`);
        for (const [i, span] of spans.entries())
            strict_1.default.ok(!i || span[0] >= spans[i - 1][1], `billed twice: ${said}`);
        const side = out < start ? 'early' : out > start ? 'late' : 'exact';
        seen.set(side, (seen.get(side) ?? 0) + 1);
    }
    strict_1.default.ok([...seen.values()].every((n) => n > 25) && seen.size === 3);
    t.diagnostic(`${String(bills)} bills, ${JSON.stringify([...seen])}`);
});
(0, node_test_1.default)('a hand-over corrected across the agreed start after a bill keeps the billed prices and bills no time twice', (t) => {
    const next = numbers(11);
    const pick = (from) => from[Math.floor(next() * from.length)];
    const dearer = (prices) => Object.fromEntries(Object.entries(prices).map(([unit, price]) => [unit, price * 2]));
    let credits = 0, more = 0;
    for (let k = 0; k < 320; k++) {
        const prices = pick(ALL);
        const early = pick(['agreedStart', 'handOver']);
        // Month by month a later month has its own price, so this stays in one.
        const eachPeriod = next() < 0.3;
        const one = Object.keys(prices).length === 1 || eachPeriod;
        const from = pick(OFFSETS.filter((o) => o !== 0));
        const to = pick(OFFSETS.filter((o) => o < 0 !== from < 0));
        const hire = new early_out_js_1.Hire({ prices, schedule: 'days7', early, eachPeriod }, LONG, START + from, null);
        const now = START + 11 * rate_start_js_1.DAY;
        strict_1.default.ok(hire.pressAll(now).length, 'nothing was billed first');
        hire.published.push({ prices: dearer(prices), from: 0, at: now });
        const back = START + to + (one ? 12 : 12 + Math.floor(next() * 60)) * rate_start_js_1.DAY + rate_start_js_1.HOUR;
        hire.correct({ out: START + to, back });
        const expected = new early_out_js_1.Hire({ prices, schedule: 'end', early, eachPeriod }, LONG, START + to, back);
        expected.pressAll(back + rate_start_js_1.HOUR);
        const said = JSON.stringify({ prices, early, eachPeriod, from, to });
        const before = hire.billed;
        try {
            hire.pressAll(Math.max(back, now) + rate_start_js_1.HOUR);
        }
        catch (error) {
            strict_1.default.equal(error.message, 'billing.negativeDifference');
            credits++;
            continue;
        }
        strict_1.default.equal(hire.billed, expected.billed, `billed time changed: ${said}`);
        if (hire.billed > before)
            more++;
    }
    strict_1.default.ok(more > 140, String(more));
    t.diagnostic(`${String(more)} billed more, ${String(credits)} need a credit`);
});
