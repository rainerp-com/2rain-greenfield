"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * PRICE-DAYS-1 (the owner, 25 December 2026): a share of a longer price counts
 * started days, and a price per month alone goes by the days of the calendar
 * month. Pure. Every amount is compared with this file's own count of days,
 * and what an earlier rule billed is replayed from bytes the program before
 * this change wrote (test/fixtures/price-days/quotes-before.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const rate_price_words_js_1 = require("../../packages/customization/src/rate-price-words.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const running_total_js_1 = require("../../packages/domain/src/billing/running-total.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const MONTH = { month: 930 };
/** Week 350.00 and 28 days 980.00, one week at least, a part by its days. */
const WEEKS = { week: 350, fourWeek: 980 };
const PARTS = {
    time: {
        combination: { rule: 'ladder', capAtNextTier: false },
        partial: { week: 'prorate' },
        partialBy: 'startedDays',
    },
};
const hire = (from, to, more = {}) => ({
    prices: MONTH,
    agreed: (0, rate_start_js_1.at)(from),
    out: (0, rate_start_js_1.at)(from),
    back: (0, rate_start_js_1.at)(to),
    ...more,
});
const days = (length, terms = PARTS) => {
    const out = (0, rate_start_js_1.at)('2027-06-01T09:00');
    return {
        prices: WEEKS,
        agreed: out,
        out,
        back: out + length * rate_start_js_1.DAY,
        terms,
    };
};
/** `live`: the days of the lines that stand, as local dates. */
const words = (quote, before = '0', live = []) => (0, rate_price_words_js_1.shareChargeWords)(quote.timeShares ?? [], {
    before,
    now: quote.lines[0].differenceCents,
    live: live.map(([from, to]) => [(0, rate_start_js_1.at)(`${from}T00:00`), (0, rate_start_js_1.at)(`${to}T00:00`)]),
});
(0, node_test_1.default)('S10: a share of a week goes by started days, never by the time used', () => {
    for (const [length, cents] of [
        [3, 15000],
        [8, 40000],
        [8 + 1 / 1440, 45000],
        [8.5, 45000],
        [9, 45000],
        [27.5, 98000],
        [28, 98000],
        [30, 108000],
    ])
        strict_1.default.equal((0, rate_start_js_1.total)(days(length)), cents, `${String(length)} days`);
    strict_1.default.equal(words((0, rate_start_js_1.atOnce)(days(8.5))), 'June 1 to 9: 9 days: weekly rate 350.00 + 2 of 7 days of 350.00 = 450.00.');
});
(0, node_test_1.default)('S10: 8 days and 12 hours cost what 9 days cost, whichever way prices add up', () => {
    const shares = [
        PARTS.time,
        { combination: { rule: 'prorate' }, partialBy: 'startedDays' },
        { partial: { week: 'prorate' }, partialBy: 'startedDays' },
        { partialTime: 'prorateShortestTail', partialBy: 'startedDays' },
    ];
    for (const time of shares)
        for (let whole = 1; whole < 65; whole += 1)
            for (const part of [1 / 86_400_000, 0.5, 0.99])
                strict_1.default.equal((0, rate_start_js_1.total)(days(whole - 1 + part, { time: time })), (0, rate_start_js_1.total)(days(whole, { time: time })), `${JSON.stringify(time)} ${String(whole)}`);
});
(0, node_test_1.default)('S10: a day of 23 or 25 hours when the clocks change is one day', () => {
    for (const from of ['2027-03-10T09:00', '2027-11-03T09:00']) {
        const out = (0, rate_start_js_1.at)(from);
        const back = (0, rate_start_js_1.instantOf)((0, rate_start_js_1.wallOf)(out) + 9 * rate_start_js_1.DAY);
        strict_1.default.notEqual(back - out, 9 * rate_start_js_1.DAY, 'the clocks do not change here');
        const use = { ...days(0), agreed: out, out, back };
        strict_1.default.equal((0, rate_start_js_1.total)(use), 45000);
        strict_1.default.equal((0, rate_start_js_1.total)({ ...use, back: back + 60_000 }), 50000);
    }
});
(0, node_test_1.default)('an hour price beside a week keeps hours, and only the share is rounded up', () => {
    const use = (length) => ({
        ...days(length, {
            time: { partial: { week: 'prorate' }, partialBy: 'startedDays' },
        }),
        prices: { hour: 5, week: 350 },
    });
    // A share of a week is 50.00 for each started day, ten hours are 50.00.
    strict_1.default.equal((0, rate_start_js_1.total)(use(3 / 24)), 1500);
    strict_1.default.equal((0, rate_start_js_1.total)(use(2 + 3 / 24)), 11500);
    strict_1.default.equal((0, rate_start_js_1.total)(use(8.5)), 45000);
});
(0, node_test_1.default)('S11: 930.00 a month by the calendar: June 620.00, July 930.00', () => {
    for (const [from, to, bills] of [
        ['2027-06-11T00:00', '2027-08-01T00:00', [62000, 93000]],
        ['2027-07-05T00:00', '2027-07-15T00:00', [30000]],
        ['2027-07-05T09:00', '2027-07-14T17:00', [30000]],
        ['2027-02-01T00:00', '2027-03-01T00:00', [93000]],
        ['2028-02-01T00:00', '2028-03-01T00:00', [93000]],
        ['2027-02-15T00:00', '2027-03-01T00:00', [46500]],
        ['2028-02-15T00:00', '2028-03-01T00:00', [48103]],
        ['2027-12-17T00:00', '2028-01-11T00:00', [45000, 30000]],
    ]) {
        const use = hire(from, to);
        strict_1.default.deepEqual((0, rate_start_js_1.inPieces)({ ...use, schedule: 'calendarMonth' }).map(Number), bills, `${from} to ${to}`);
        strict_1.default.equal((0, rate_start_js_1.total)(use), (0, rate_start_js_1.sum)(bills.map(BigInt)), 'one bill at the end');
    }
    const whole = (0, rate_start_js_1.atOnce)(hire('2027-06-11T00:00', '2027-08-01T00:00'));
    strict_1.default.equal(words(whole), 'June 11 to 30: 20 of 30 days of 930.00 = 620.00; July 1 to 31: 31 of 31 days of 930.00 = 930.00.');
    strict_1.default.equal(words(whole, '62000', [['2027-06-11', '2027-07-01']]), 'July 1 to 31: 31 of 31 days of 930.00 = 930.00.');
    strict_1.default.equal(words(whole, '10000', [['2027-06-11', '2027-06-14']]), 'June 11 to 30: 20 of 30 days of 930.00 = 620.00; July 1 to 31: 31 of 31 days of 930.00 = 930.00. 100.00 is billed already.');
});
(0, node_test_1.default)('a month voided and billed again names its own days', () => {
    for (const out of ['2027-01-01T00:00', '2027-01-01T17:00']) {
        const quote = (0, rate_start_js_1.atOnce)(hire(out, '2027-04-01T00:00'));
        const january = ['2027-01-01', '2027-02-01'], february = ['2027-02-01', '2027-03-01'], march = ['2027-03-01', '2027-04-01'];
        // Two months of the same price: the sum alone does not say which.
        strict_1.default.equal(words(quote, '186000', [january, march]), 'February 1 to 28: 28 of 28 days of 930.00 = 930.00.');
        strict_1.default.equal(words(quote, '186000', [january, february]), 'March 1 to 31: 31 of 31 days of 930.00 = 930.00.');
        // The first and the last are open: two stretches are not one, so all of it.
        strict_1.default.equal(words(quote, '93000', [february]), 'January 1 to 31: 31 of 31 days of 930.00 = 930.00; February 1 to 28: 28 of 28 days of 930.00 = 930.00; March 1 to 31: 31 of 31 days of 930.00 = 930.00. 930.00 is billed already.');
        // The sum of one month, for other days than a month's.
        strict_1.default.match(words(quote, '93000', [['2027-01-15', '2027-02-15']]), /^January 1 .* 930\.00 is billed already\.$/u);
    }
});
(0, node_test_1.default)('a long price charged whole is told as a whole one, never as a share', () => {
    const cheapest = { partial: { week: 'prorate' }, partialBy: 'startedDays' };
    for (const time of [
        cheapest,
        { ...cheapest, combination: { rule: 'ladder', capAtNextTier: true } },
    ]) {
        const quote = (0, rate_start_js_1.atOnce)(days(27, { time }));
        strict_1.default.equal(quote.lines[0].entitlementCents, '98000');
        strict_1.default.equal(words(quote), 'June 1 to 27: 27 days: 4-week rate 980.00 = 980.00.');
    }
    // A month beside a week is no month of the calendar: 25 days, charged whole.
    const month = (0, rate_start_js_1.atOnce)({
        ...days(25, { time: cheapest }),
        prices: { week: 350, month: 930 },
    });
    strict_1.default.equal(words(month), 'June 1 to 25: 25 days: monthly rate 930.00 = 930.00.');
});
/** The test's own count: a day begins at the clock time of the hand-over and
 * belongs to the month it begins in. */
function counted(price, out, back) {
    const months = new Map();
    for (let k = 0;; k += 1) {
        const local = (0, rate_start_js_1.wallOf)(out) + k * rate_start_js_1.DAY;
        if (k && (0, rate_start_js_1.instantOf)(local) >= back)
            break;
        const date = new Date(local);
        const key = date.toISOString().slice(0, 7);
        const of = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
        months.set(key, [(months.get(key)?.[0] ?? 0) + 1, of]);
    }
    // Exact until the end: over the product of all lengths a month can have.
    const all = 28n * 29n * 30n * 31n;
    const parts = [...months.values()].reduce((so, [n, of]) => so + (BigInt(price) * 100n * BigInt(n) * all) / BigInt(of), 0n);
    return Number((2n * parts + all) / (2n * all));
}
(0, node_test_1.default)('nothing twice and nothing left out: any hire, any rhythm, a late hand-over', () => {
    let seed = 20261225;
    const random = (below) => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed % below;
    };
    for (let k = 0; k < 120; k += 1) {
        const agreed = (0, rate_start_js_1.at)('2027-01-01T00:00') + random(400 * 24) * rate_start_js_1.HOUR;
        const out = agreed + random(40 * 24) * rate_start_js_1.HOUR;
        const back = out + (1 + random(120 * 24)) * rate_start_js_1.HOUR;
        const use = { prices: { month: 1000 }, agreed, out, back };
        const want = counted(1000, out, back);
        const label = `${new Date(out).toISOString()} to ${new Date(back).toISOString()}`;
        strict_1.default.equal((0, rate_start_js_1.total)(use), want, label);
        for (const schedule of ['calendarMonth', 'days28', 'month'])
            strict_1.default.equal((0, rate_start_js_1.sum)((0, rate_start_js_1.inPieces)({ ...use, schedule })), want, label);
    }
});
(0, node_test_1.default)('a stop corrected from 14 to 12 July takes back two days of July', () => {
    const first = hire('2027-06-11T09:00', '2027-07-14T09:00');
    const quote = (0, rate_start_js_1.atOnce)(first);
    strict_1.default.equal(quote.lines[0].entitlementCents, String(62000 + 39000));
    const again = (0, rate_start_js_1.review)({ ...first, back: (0, rate_start_js_1.at)('2027-07-12T09:00') }, first.back + rate_start_js_1.DAY, {
        cents: 101000n,
        occurrence: quote.lines[0].occurrence,
        periodStart: new Date((0, rate_start_js_1.at)('2027-06-11T09:00')).toISOString(),
        pins: quote.terms,
    });
    strict_1.default.ok(again.status === 'due');
    strict_1.default.equal(again.quote.lines[0].differenceCents, '-6000');
});
(0, node_test_1.default)('stopped days are not charged, and each month still counts its own', () => {
    const use = hire('2027-06-11T00:00', '2027-08-01T00:00', {
        pauses: [[(0, rate_start_js_1.at)('2027-07-01T00:00'), (0, rate_start_js_1.at)('2027-07-06T00:00')]],
    });
    const quote = (0, rate_start_js_1.atOnce)(use);
    strict_1.default.equal(quote.lines[0].entitlementCents, String(62000 + 78000));
    strict_1.default.match(words(quote), /; July 6 to 31: 26 of 31 days of 930\.00 = 780\.00\.$/u);
});
(0, node_test_1.default)('income by day: each day of July is 930.00 / 31, and the days add up to the bill', () => {
    const use = hire('2027-06-11T00:00', '2027-08-01T00:00');
    const quote = (0, rate_start_js_1.atOnce)(use);
    const line = quote.lines[0];
    const owed = (0, running_total_js_1.owedThrough)(quote.inputs.plan, quote.inputs.evidence);
    const through = (local) => Number(owed(line.componentId, line.occurrence, (0, rate_start_js_1.at)(local)));
    for (let day = 1; day <= 31; day += 1) {
        const text = String(day).padStart(2, '0');
        const next = day === 31 ? '2027-08-01' : `2027-07-${String(day + 1).padStart(2, '0')}`;
        strict_1.default.equal(through(`${next}T00:00`) - through(`2027-07-${text}T00:00`), 3000);
    }
    strict_1.default.equal(through('2027-08-01T00:00'), 155000);
});
(0, node_test_1.default)('two units with their own days, and new prices from the next month on', () => {
    const use = hire('2027-06-11T09:00', '2027-08-01T09:00');
    const base = (0, rate_start_js_1.atOnce)(use).inputs;
    const evidence = structuredClone(base.evidence);
    const second = structuredClone(evidence.bands[0]);
    second.id = 'c';
    second.intervals[0].id = 'leg-c';
    // Out at another time of day: its own 24 hours, 51 days and an hour less.
    second.intervals[0].start = new Date((0, rate_start_js_1.at)('2027-06-21T14:00')).toISOString();
    second.intervals[0].end = new Date((0, rate_start_js_1.at)('2027-08-01T14:00')).toISOString();
    evidence.bands.push(second);
    evidence.serviceEnd = second.intervals[0].end;
    delete evidence.termPins;
    const quote = (0, quote_js_1.quoteBillingCycle)(base.plan, evidence, evidence.serviceEnd);
    strict_1.default.deepEqual(quote.lines.map((l) => l.entitlementCents), ['155000', String(31000 + 93000)]);
    (0, quote_js_1.replayBillingQuote)(quote);
    strict_1.default.equal((0, rate_start_js_1.total)({
        ...use,
        repriced: { at: (0, rate_start_js_1.at)('2027-06-20T00:00'), prices: { month: 1240 } },
    }), 62000 + 124000);
});
/** 930.00 a month with 200 hours, 5.00 for each hour over. */
const metered = (basis, use, hours, through = use.back) => {
    const { evidence } = (0, rate_start_js_1.atOnce)({
        ...use,
        back: Math.max(through, use.back),
    }).inputs;
    const drafted = (0, rate_start_js_1.planFor)(MONTH, 'end').plan;
    const { plan, digest } = (0, terms_js_1.compileRatePlan)({
        ...drafted,
        slots: [
            ...drafted.slots,
            { id: 'hours', kind: 'quantity', unit: 'h', scale: 0 },
            { id: 'over', kind: 'money', currency: 'CAD', scale: 2 },
        ],
        components: [
            ...drafted.components,
            {
                id: 'machine',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                streamId: 'm',
                unit: 'h',
                overageRate: 'over',
                allowanceBasis: basis === 'perBilledPeriod'
                    ? {
                        kind: basis,
                        timeComponent: 'time_rates',
                        quantities: { month: 'hours' },
                    }
                    : { kind: basis, quantity: 'hours' },
            },
        ],
    });
    delete evidence.termPins;
    const quote = (0, quote_js_1.quoteBillingCycle)(plan, {
        ...evidence,
        tables: evidence.tables.map((t) => ({
            ...t,
            planDigest: digest,
            values: { ...t.values, hours: '200', over: '5' },
        })),
        usage: hours.map(([when, quantity], k) => ({
            id: `u${String(k)}`,
            revision: '1',
            streamId: 'm',
            unit: 'h',
            at: new Date((0, rate_start_js_1.at)(when)).toISOString(),
            quantity: String(quantity),
        })),
    }, new Date(through).toISOString());
    (0, quote_js_1.replayBillingQuote)(quote);
    return quote.lines
        .filter((line) => line.componentId === 'machine')
        .map((line) => Number(line.entitlementCents));
};
(0, node_test_1.default)('the hours of a charged day count in the month whose rent holds that day', () => {
    const out = hire('2027-06-11T17:00', '2027-07-01T16:00');
    const used = [
        ['2027-06-20T10:00', 100],
        ['2027-07-01T10:00', 8],
    ];
    for (const basis of ['perBilledPeriod', 'perPricingWindow']) {
        // 20 days of June include 133.33 hours; 108 are used until 1 July.
        strict_1.default.equal((0, rate_start_js_1.total)(out), 62000);
        strict_1.default.deepEqual(metered(basis, out, used), [0], basis);
        // 141 of them are 7.67 too many: 38.33, once, in June.
        strict_1.default.deepEqual(metered(basis, out, [
            ['2027-06-20T10:00', 133],
            ['2027-07-01T10:00', 8],
        ]), [3833], basis);
        // Nothing of June is settled at midnight, when its last day still runs.
        strict_1.default.deepEqual(metered(basis, { ...out, back: (0, rate_start_js_1.at)('2027-07-20T17:00') }, used, (0, rate_start_js_1.at)('2027-07-01T00:00')), [], basis);
        // Back on 10 July: 9 days of July include 58.06 hours.
        strict_1.default.deepEqual(metered(basis, hire('2027-06-11T17:00', '2027-07-10T09:00'), [
            ...used,
            ['2027-07-01T18:00', 60],
        ]), [0, 968], basis);
    }
});
(0, node_test_1.default)('an earlier rule replays by bytes and to the cent', () => {
    const stored = JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/price-days/quotes-before.json', 'utf8'));
    strict_1.default.ok(stored.length >= 6);
    for (const { name, cents, quote } of stored) {
        const again = (0, quote_js_1.replayBillingQuote)(quote);
        strict_1.default.equal(again.resultDigest, quote.resultDigest, name);
        strict_1.default.deepEqual(again.lines.map((l) => l.entitlementCents), [cents], name);
        strict_1.default.equal(again.timeShares, undefined, name);
    }
});
(0, node_test_1.default)('the new values are declared: reader, digest, and what is billed keeps its form', () => {
    const now = (0, rate_start_js_1.planFor)(MONTH, 'end'), before = (0, rate_start_js_1.planFor)(MONTH, 'end', false, { before: true });
    strict_1.default.notEqual(now.digest, before.digest);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([now.plan]).floor, billing_js_1.BILLING_STARTED_DAYS_SURFACE_READER);
    strict_1.default.ok((0, billing_js_1.billingReleaseTerms)([before.plan]).floor <
        billing_js_1.BILLING_STARTED_DAYS_SURFACE_READER);
    const line = (startedDays) => ({
        componentId: 'time_rates',
        released: false,
        fence: {
            recordId: 'r',
            revision: 1,
            cursor: '1',
            ...(startedDays && { startedDays }),
        },
    });
    strict_1.default.equal((0, billing_charge_set_js_1.otherFormLines)([line()], now.plan).length, 1);
    strict_1.default.equal((0, billing_charge_set_js_1.otherFormLines)([line(true)], now.plan).length, 0);
    strict_1.default.equal((0, billing_charge_set_js_1.otherFormLines)([line(true)], before.plan).length, 1);
    strict_1.default.equal((0, billing_charge_set_js_1.otherFormLines)([line()], before.plan).length, 0);
});
(0, node_test_1.default)('what is not said is refused in words, and only a new plan is asked', () => {
    const refused = (prices, terms) => {
        try {
            (0, rate_start_js_1.planFor)(prices, 'end', false, terms);
            return '';
        }
        catch (error) {
            return error.message;
        }
    };
    const share = { partial: { week: 'prorate' }, partialBy: 'startedDays' };
    for (const [prices, terms, reason] of [
        [
            WEEKS,
            { plan: { pricingWindow: 'fourWeek' }, time: share },
            /a day at each edge would count twice/u,
        ],
        [WEEKS, { time: { partialBy: 'startedDays' } }, /charges no such share/u],
        [
            { day: 90, week: 350 },
            { time: { ...share, partial: { day: 'prorate', week: 'prorate' } } },
            /has no share/u,
        ],
        [
            WEEKS,
            { plan: { pricingWindow: 'calendarMonth' } },
            /for a price per month alone/u,
        ],
        [
            MONTH,
            { before: true, plan: { pricingWindow: 'calendarMonth' } },
            /by its started days/u,
        ],
        [
            MONTH,
            { time: { minimumDuration: { period: 'week', count: 1 } } },
            /give a least amount instead/u,
        ],
    ])
        strict_1.default.match(refused(prices, terms), reason);
    const asked = (prices, terms = {}) => (0, billing_js_1.newPlanShareProblem)(billing_js_1.BillingPlanSchema.parse((0, rate_start_js_1.planFor)(prices, 'end', false, terms).plan));
    strict_1.default.equal(asked(MONTH), null);
    strict_1.default.equal(asked(WEEKS), null);
    strict_1.default.equal(asked(WEEKS, PARTS), null);
    strict_1.default.match(asked(MONTH, { before: true }), /goes by the days of the calendar month/u);
    strict_1.default.match(asked(WEEKS, { time: { partial: { week: 'prorate' } } }), /counts started days/u);
    const partOfADay = { time: { partial: { day: 'prorate' } } };
    strict_1.default.match(asked({ day: 90 }, partOfADay), /charged whole/u);
    // A share of an hour alone is no share of a longer price: as before.
    for (const time of [
        { partial: { hour: 'prorate' } },
        { partialTime: 'prorateShortestTail' },
        { combination: { rule: 'prorate' } },
    ]) {
        strict_1.default.equal(asked({ hour: 40 }, { time }), null);
        strict_1.default.equal((0, rate_start_js_1.total)({ ...days(2.5 / 24, { time }), prices: { hour: 40 } }), 10000);
    }
    // Beside an hour, a part of a day is still charged whole.
    strict_1.default.match(asked({ hour: 40, day: 90 }, partOfADay), /charged whole/u);
});
