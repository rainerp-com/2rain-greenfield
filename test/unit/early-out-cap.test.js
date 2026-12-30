"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EARLY-OUT-1 beside BILL-AT-CAP-1, pure and at random: a rule that charges
 * from an early hand-over, or from the agreed start, and also bills once the
 * 28-day price is reached. Its periods are counted from the first charged
 * moment, and a corrected hand-over moves that: the bills still come to the
 * price of the whole hire, so no time is billed twice, and billing never stops.
 *
 * Hires are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_refusals_js_1 = require("../../packages/canonical-model/src/billing-refusals.js");
const early_out_js_1 = require("../helpers/early-out.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const START = (0, rate_start_js_1.at)('2026-05-04T09:00');
const LONG = { hour: 25, day: 100, week: 400, fourWeek: 1000 };
const make = (early, out, prices = LONG, schedule = 'days28Reached', back = null) => new early_out_js_1.Hire({ prices, schedule, early }, { start: START, end: START + 400 * rate_start_js_1.DAY }, out, back);
/** The hire as it is now, billed in one press at a moment. */
function once(hire, now) {
    const whole = make(hire.rule.early, hire.out, hire.rule.prices, hire.rule.schedule, hire.back);
    whole.pressAll(now);
    return whole.billed;
}
(0, node_test_1.default)('28-day periods from the hand-over: out an hour early, corrected to twelve hours late, billed on to day 200', () => {
    for (const early of ['handOver', 'agreedStart']) {
        const hire = make(early, START - rate_start_js_1.HOUR);
        hire.pressAll(START + 29 * rate_start_js_1.DAY);
        strict_1.default.equal(hire.billed, 100000);
        hire.correct({ out: START + 12 * rate_start_js_1.HOUR });
        for (let day = 58; day <= 200; day++)
            hire.pressAll(START + day * rate_start_js_1.DAY);
        strict_1.default.equal(hire.billed, 700000, early);
        strict_1.default.equal(once(hire, START + 200 * rate_start_js_1.DAY), 700000, early);
    }
});
(0, node_test_1.default)('the hand-over corrected ten days later: billed too much is said and later bills take it off; a rule without the reached price refuses', () => {
    const hire = make('handOver', START - rate_start_js_1.HOUR);
    hire.pressAll(START + 20 * rate_start_js_1.DAY);
    strict_1.default.equal(hire.billed, 100000);
    hire.correct({ out: START + 10 * rate_start_js_1.DAY });
    // Ten days and an hour of time are 7 + 3 days: 700.00 of 1,000.00.
    hire.pressAll(START + 20 * rate_start_js_1.DAY);
    strict_1.default.deepEqual(hire.tooMuch, { cents: '30000', goesOn: true });
    strict_1.default.equal(hire.billed, 100000);
    hire.pressAll(START + 80 * rate_start_js_1.DAY);
    strict_1.default.equal(hire.tooMuch, undefined);
    strict_1.default.equal(hire.billed, once(hire, START + 80 * rate_start_js_1.DAY));
    // Too much is counted from the hand-over itself, an hour before the agreed
    // start: ten days and that hour are 725.00.
    const days = make('handOver', START - 10 * rate_start_js_1.DAY);
    days.pressAll(START + 10 * rate_start_js_1.DAY);
    strict_1.default.equal(days.billed, 100000);
    days.correct({ out: START - rate_start_js_1.HOUR });
    days.pressAll(START + 10 * rate_start_js_1.DAY);
    strict_1.default.deepEqual(days.tooMuch, { cents: '27500', goesOn: true });
    const plain = make('handOver', START - rate_start_js_1.HOUR, { day: 100 }, 'days7');
    plain.pressAll(START + 15 * rate_start_js_1.DAY);
    plain.correct({ out: START + 10 * rate_start_js_1.DAY, back: START + 14 * rate_start_js_1.DAY });
    strict_1.default.throws(() => plain.pressAll(START + 16 * rate_start_js_1.DAY), {
        message: 'billing.negativeDifference',
    });
});
(0, node_test_1.default)('a refusal that says to put the start back names the way a locked record is taken back; a hand-over, or a void, needs none', () => {
    const said = (error) => (0, billing_refusals_js_1.withWayToEdit)(error, () => ['Change the contract']).message.includes('press “Change the contract” first.');
    const zone = 'America/Denver';
    const [start, from] = ['2026-03-01T16:00:00Z', '2026-05-01T06:00:00Z'];
    const back = { out: start, back: from };
    strict_1.default.deepEqual([
        (0, billing_refusals_js_1.movedAcrossPrices)(zone, false, []),
        (0, billing_refusals_js_1.movedBeforePrices)(zone, start, from, false),
        (0, billing_refusals_js_1.returnedBeforeStart)(zone, back, from, false),
        (0, billing_refusals_js_1.movedAcrossPrices)(zone, true, []),
        (0, billing_refusals_js_1.movedBeforePrices)(zone, start, from, true),
        (0, billing_refusals_js_1.returnedBeforeStart)(zone, back, from, true),
        (0, billing_refusals_js_1.issuedChargesUnmatched)(zone, undefined, true),
    ].map(said), [true, true, true, false, false, false, false]);
    strict_1.default.equal((0, billing_refusals_js_1.movedAcrossPrices)(zone, false, [start, from, start]).sentence, 'Its start was moved, and days that were billed at different prices (the prices that apply from 1 Mar 2026 and from 1 May 2026) now fall into one pricing period; time that is billed is not priced again. Put the start back, or void those invoices (take any payment or credit off them first), then generate charges again.');
});
(0, node_test_1.default)('200 random hires with a hand-over corrected up to three times: every hire comes to one bill of all of it', (t) => {
    let state = 71;
    const next = () => {
        state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
        return state / 2 ** 32;
    };
    const pick = (from) => from[Math.floor(next() * from.length)];
    const SETS = [
        LONG,
        { day: 100, week: 400, fourWeek: 1000 },
        { hour: 10, day: 70, week: 290, fourWeek: 777 },
    ];
    const seen = { early: 0, moved: 0, bills: 0, credit: 0 };
    for (let k = 0; k < 200; k++) {
        const early = pick(['handOver', 'handOver', 'agreedStart']);
        const shift = () => Math.round(((next() * 2 - 1) * pick([rate_start_js_1.HOUR, rate_start_js_1.DAY, 5 * rate_start_js_1.DAY])) / 60_000) *
            60_000;
        const hire = make(early, START + shift(), pick(SETS));
        const said = [early, hire.rule.prices, hire.out - START];
        let now = START + 6 * rate_start_js_1.DAY;
        const press = () => {
            const before = hire.live.length;
            hire.pressAll(Math.floor(now));
            seen.bills += hire.live.length - before;
        };
        for (let step = 0; step < 6; step++) {
            now += (2 + next() * 25) * rate_start_js_1.DAY;
            press();
            if (step % 2) {
                const out = START + shift();
                if (out < START !== hire.out < START)
                    seen.moved++;
                hire.correct({ out });
                said.push(out - START);
            }
        }
        if (hire.out < START)
            seen.early++;
        // Long after the last correction, back and billed to the end.
        const back = Math.floor(now + (30 + next() * 40) * rate_start_js_1.DAY);
        hire.correct({ back });
        now = back + rate_start_js_1.HOUR;
        press();
        strict_1.default.equal(hire.tooMuch, undefined, JSON.stringify(said));
        const whole = make(early, hire.out, hire.rule.prices, 'end', back);
        whole.pressAll(now);
        strict_1.default.equal(hire.billed, whole.billed, JSON.stringify([k, ...said]));
    }
    t.diagnostic(JSON.stringify(seen));
    strict_1.default.ok(seen.early > 50 && seen.moved > 100 && seen.bills > 700);
});
