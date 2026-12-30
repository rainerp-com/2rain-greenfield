"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RATE-START-1, the promise over many hires (about a minute): one hour to 100
 * days, handed over on time, late and early, across a leap February, month
 * ends and both clock changes. The search it is compared with is the test's
 * own (`cheapest`).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_start_js_1 = require("../helpers/rate-start.js");
/** The starts of the generated hires: a leap February, two month ends and
 * both clock changes of the zone. */
const STARTS = [
    '2028-01-31T09:00',
    '2028-02-20T09:00',
    '2026-05-04T09:00',
    '2026-02-25T09:00',
    '2026-10-20T09:00',
];
/** Every hour of the first two days, then a spread that visits every day to
 * the hundredth at a changing hour: one hour before, on and after a day. */
const LENGTHS = [
    ...Array.from({ length: 48 }, (_, k) => (k + 1) * rate_start_js_1.HOUR),
    ...Array.from({ length: 98 }, (_, k) => (k + 3) * rate_start_js_1.DAY + ((k % 3) - 1) * rate_start_js_1.HOUR),
];
const LATE = [0, rate_start_js_1.HOUR, 3 * rate_start_js_1.DAY, 10 * rate_start_js_1.DAY, 19 * rate_start_js_1.DAY, -2 * rate_start_js_1.DAY];
(0, node_test_1.default)('any length, any lateness: the cheapest combination of the time out, the same as agreed from the hand-over, never less for more time', () => {
    for (const prices of rate_start_js_1.SETS)
        for (const [k, from] of STARTS.entries()) {
            const out = (0, rate_start_js_1.at)(from);
            const ends = LENGTHS.map((length) => out + length);
            const least = (0, rate_start_js_1.cheapest)(prices, out, ends);
            let before = 0;
            ends.forEach((back, n) => {
                const cents = (0, rate_start_js_1.total)({ prices, agreed: out, out, back });
                const said = `${Object.keys(prices).join('+')} from ${from}, ${String(LENGTHS[n] / rate_start_js_1.HOUR)} hours`;
                strict_1.default.equal(cents, least[n], `not the cheapest combination: ${said}`);
                strict_1.default.ok(cents >= before, `more time costs less: ${said}`);
                before = cents;
                // Two latenesses for each length and start; every pair comes round.
                for (const turn of [0, 3]) {
                    const late = LATE[(n + k + turn) % LATE.length];
                    const agreed = (0, rate_start_js_1.instantOf)((0, rate_start_js_1.wallOf)(out) - late);
                    if (late > 0)
                        strict_1.default.equal((0, rate_start_js_1.total)({ prices, agreed, out, back }), cents, `handed over ${String(late / rate_start_js_1.HOUR)} hours late costs another amount: ${said}`);
                    // Handed over before the agreed start: charged from the agreed start.
                    else if (late < 0 && back > agreed)
                        strict_1.default.equal((0, rate_start_js_1.total)({ prices, agreed, out, back }), (0, rate_start_js_1.total)({ prices, agreed, out: agreed, back }), said);
                }
            });
        }
});
(0, node_test_1.default)('billed every 7 days, every 28 days, monthly or at once: the same total', () => {
    let bills = 0;
    for (const prices of rate_start_js_1.SETS)
        for (const [k, from] of STARTS.entries())
            for (const [n, days] of [1, 6, 9, 23, 30, 39, 58, 77, 100].entries()) {
                const out = (0, rate_start_js_1.at)(from) + (n % 2 ? 5 * rate_start_js_1.HOUR : 0);
                const agreed = (0, rate_start_js_1.instantOf)((0, rate_start_js_1.wallOf)(out) - Math.max(0, LATE[(n + k) % LATE.length]));
                const use = { prices, agreed, out, back: out + days * rate_start_js_1.DAY + n * rate_start_js_1.HOUR };
                const whole = (0, rate_start_js_1.total)(use);
                for (const schedule of [
                    'days7',
                    'days28',
                    'month',
                    'calendarMonth',
                ]) {
                    const pieces = (0, rate_start_js_1.inPieces)({ ...use, schedule });
                    bills += pieces.length;
                    strict_1.default.equal((0, rate_start_js_1.sum)(pieces), whole, `the pieces do not add up to the whole: ${schedule}, ${String(days)} days from ${from}`);
                }
            }
    strict_1.default.ok(bills > 1000, String(bills));
});
(0, node_test_1.default)('to the minute around a clock change and the end of January, with a cheap or a dear hour', () => {
    // A started hour is a smaller part of a day of 25 hours, so this is where a
    // way that looks behind can still end first.
    for (const prices of [
        rate_start_js_1.SETS[0],
        rate_start_js_1.FOUR,
        { hour: 7, day: 100, week: 400, month: 1000 },
        { hour: 4, day: 100, week: 400, month: 1000 },
        { hour: 30, day: 100 },
    ])
        for (const from of [
            '2026-10-28T23:20',
            '2026-10-30T09:00',
            '2026-03-05T22:40',
            '2026-01-24T22:40',
        ]) {
            const out = (0, rate_start_js_1.at)(from);
            const ends = Array.from({ length: 120 }, (_, k) => (0, rate_start_js_1.instantOf)((0, rate_start_js_1.wallOf)(out) + 2 * rate_start_js_1.DAY) + k * 26 * 60_000);
            const least = (0, rate_start_js_1.cheapest)(prices, out, ends);
            let before = 0;
            ends.forEach((back, n) => {
                const cents = (0, rate_start_js_1.total)({ prices, agreed: out, out, back });
                const said = `${from}, ${String((back - out) / rate_start_js_1.HOUR)} hours`;
                strict_1.default.equal(cents, least[n], `not the cheapest combination: ${said}`);
                strict_1.default.ok(cents >= before, `more time costs less: ${said}`);
                before = cents;
            });
        }
});
(0, node_test_1.default)('with pauses of any length more time never costs less, and pieces make the whole', () => {
    let seed = 7;
    const random = (below) => {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        return seed % below;
    };
    for (let k = 0; k < 40; k++) {
        const prices = rate_start_js_1.SETS[k % rate_start_js_1.SETS.length];
        const out = (0, rate_start_js_1.at)('2026-01-20T09:00') + random(320 * 24) * rate_start_js_1.HOUR;
        const pauses = Array.from({ length: 1 + random(3) }, (_, n) => {
            const from = out + n * 12 * rate_start_js_1.DAY + random(10 * 24 * 60) * 60_000;
            return [from, from + (1 + random(50 * 60)) * 60_000];
        });
        let before = 0;
        for (let days = 9; days <= 45; days += 9) {
            const use = {
                prices,
                agreed: out,
                out,
                back: out + days * rate_start_js_1.DAY + random(24) * rate_start_js_1.HOUR,
                pauses,
            };
            const cents = (0, rate_start_js_1.total)(use);
            strict_1.default.ok(cents >= before, `more time costs less: hire ${String(k)}`);
            before = cents;
            strict_1.default.equal((0, rate_start_js_1.sum)((0, rate_start_js_1.inPieces)({ ...use, schedule: 'days7' })), cents, 'the pieces do not add up to the whole');
        }
    }
});
