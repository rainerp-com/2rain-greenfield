"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FEE-28-1: percentages of the time charged, beside prices that are billed as
 * soon as the 28-day price is reached, pure. Every fee is compared with this
 * file's own arithmetic on the whole cents of the time amount.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const rate_price_words_js_1 = require("../../packages/customization/src/rate-price-words.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const CHOICE = {
    name: 'Time rates',
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule: 'days28Reached',
    currency: 'CAD',
};
const authored = (0, index_js_1.pricePlan)({ ...CHOICE, percentages: ['Waiver', 'Eco fee'] });
const { plan, digest } = (0, terms_js_1.compileRatePlan)(authored);
const PRICES = {
    day: '100',
    week: '400',
    fourWeek: '1000',
    waiver_percent: '12',
    eco_fee_percent: '2',
};
const start = (0, rate_start_js_1.at)('2026-05-04T10:00');
const iso = (ms) => new Date(ms).toISOString();
function press(asOf, units, prior, values = PRICES) {
    const ended = units.every((unit) => unit.back <= asOf);
    const evidence = {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        tenantId: '00000000-0000-4000-8000-000000000001',
        environmentId: '00000000-0000-4000-8000-000000000002',
        companyId: '00000000-0000-4000-8000-000000000003',
        serviceId: '00000000-0000-4000-8000-000000000004',
        sourceQueryId: 'source',
        sourceRevision: '1',
        cursor: '1',
        release: 'r',
        customerId: 'c',
        currency: 'CAD',
        serviceUnit: 'each',
        zone: rate_start_js_1.ZONE,
        anchor: iso(start),
        periodStart: prior?.periodStart ?? iso(start),
        serviceEnd: ended ? iso(Math.max(...units.map((u) => u.back))) : null,
        asOf: iso(asOf),
        basis: 'actual',
        bands: units.map((unit, k) => ({
            id: `b${String(k)}`,
            quantity: unit.quantity ?? '1',
            intervals: [
                {
                    id: `leg${String(k)}`,
                    revision: '1',
                    start: iso(unit.out),
                    end: unit.back > asOf ? null : iso(unit.back),
                },
            ],
        })),
        pauses: units.flatMap((unit, k) => unit.pause
            ? [
                {
                    id: `p${String(k)}`,
                    revision: '1',
                    bandId: `b${String(k)}`,
                    start: iso(unit.pause[0]),
                    end: iso(unit.pause[1]),
                },
            ]
            : []),
        usage: [],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                version: 'v1',
                planDigest: digest,
                currency: 'CAD',
                effectiveFrom: '2023-01-01T00:00:00.000Z',
                selector: { kind: 'base' },
                values,
                publishedAt: '2023-01-02T00:00:00.000Z',
            },
        ],
        assignments: [],
        allocations: prior?.allocations ?? [],
        ...(prior?.pins.length && { termPins: prior.pins }),
    };
    const review = (0, arrears_js_1.reviewArrearsCharges)(plan, evidence, undefined, {
        checkpoint: prior !== undefined,
    });
    if (review.status !== 'due')
        return {
            lines: [],
            cents: {},
            state: prior,
            review,
        };
    const { quote } = review;
    const cents = {};
    for (const line of quote.lines)
        cents[line.componentId] =
            (cents[line.componentId] ?? 0) + Number(line.differenceCents);
    const end = review.cycle.end;
    return {
        lines: quote.lines,
        cents,
        review,
        state: {
            allocations: quote.lines.map((line) => ({
                componentId: line.componentId,
                occurrence: line.occurrence,
                allocatedCents: line.entitlementCents,
                reservedCents: '0',
            })),
            pins: quote.terms,
            periodStart: prior && Date.parse(prior.periodStart) > Date.parse(end)
                ? prior.periodStart
                : end,
        },
    };
}
const FULL = { time_rates: 100000, waiver: 12000, eco_fee: 2000 };
const NOTHING = { time_rates: 0, waiver: 0, eco_fee: 0 };
const out = (back = Infinity) => [{ out: start, back }];
(0, node_test_1.default)('the owner’s example: after 18 days 1,000.00, 120.00 and 20.00 for the whole 28 days, once', () => {
    strict_1.default.equal(press(start + 14 * rate_start_js_1.DAY, out()).review.status, 'notDue');
    const bill = press(start + 18 * rate_start_js_1.DAY, out());
    strict_1.default.deepEqual(bill.cents, FULL);
    for (const line of bill.lines)
        strict_1.default.deepEqual([line.servicePeriodStart, line.servicePeriodEnd], [iso(start), iso(start + 28 * rate_start_js_1.DAY)]);
    for (const later of [18 * rate_start_js_1.DAY, 20 * rate_start_js_1.DAY, 28 * rate_start_js_1.DAY - 1])
        strict_1.default.deepEqual(press(start + later, out(), bill.state).cents, NOTHING);
    // Back on day 20: nothing more, nothing back, then or later.
    for (const later of [20 * rate_start_js_1.DAY, 40 * rate_start_js_1.DAY]) {
        const { cents } = press(start + later, out(start + 20 * rate_start_js_1.DAY), bill.state);
        strict_1.default.ok(Object.values(cents).every((amount) => amount === 0));
    }
    strict_1.default.ok(bill.review.status === 'due');
    (0, quote_js_1.replayBillingQuote)(bill.review.quote);
});
(0, node_test_1.default)('the second period starts on day 29: its fees are for its own time only', () => {
    const first = press(start + 18 * rate_start_js_1.DAY, out());
    const back = start + 30 * rate_start_js_1.DAY;
    const second = press(start + 31 * rate_start_js_1.DAY, out(back), first.state);
    strict_1.default.deepEqual(second.cents, {
        time_rates: 20000,
        waiver: 2400,
        eco_fee: 400,
    });
    strict_1.default.equal(second.lines[0].servicePeriodStart, iso(start + 28 * rate_start_js_1.DAY));
});
(0, node_test_1.default)('two things out for different times: every fee is of its own time', () => {
    const units = [
        { out: start, back: Infinity },
        { out: start + 3 * rate_start_js_1.DAY, back: Infinity },
    ];
    // The later one has not reached its price yet, so neither is billed.
    strict_1.default.equal(press(start + 16 * rate_start_js_1.DAY, units).review.status, 'notDue');
    const bill = press(start + 20 * rate_start_js_1.DAY, units);
    strict_1.default.deepEqual(bill.cents, {
        time_rates: 200000,
        waiver: 24000,
        eco_fee: 4000,
    });
    strict_1.default.equal(bill.lines.length, 6);
});
(0, node_test_1.default)('a pause holds the time and its fees back together; two of a kind pay for two', () => {
    const day = (from, to) => [start + from * rate_start_js_1.DAY, start + to * rate_start_js_1.DAY];
    const paused = [{ out: start, back: Infinity, pause: day(4, 7) }];
    strict_1.default.equal(press(start + 18 * rate_start_js_1.DAY, paused).review.status, 'notDue');
    strict_1.default.deepEqual(press(start + 18 * rate_start_js_1.DAY + rate_start_js_1.HOUR, paused).cents, FULL);
    // Entered late: 14 days are owed, 800.00, of the 1,000.00 billed.
    const bill = press(start + 18 * rate_start_js_1.DAY, out());
    const late = press(start + 20 * rate_start_js_1.DAY, [{ out: start, back: start + 20 * rate_start_js_1.DAY, pause: day(4, 10) }], bill.state);
    strict_1.default.ok('overBilled' in late.review);
    strict_1.default.deepEqual(late.review.overBilled, { cents: '22800', goesOn: false });
    strict_1.default.deepEqual(press(start + 18 * rate_start_js_1.DAY, [{ out: start, back: Infinity, quantity: '2' }])
        .cents, { time_rates: 200000, waiver: 24000, eco_fee: 4000 });
});
(0, node_test_1.default)('rounding: any split of a hire adds up to the fee on the whole, half a cent up', () => {
    const values = {
        day: '33.33',
        week: '133.37',
        fourWeek: '333.35',
        waiver_percent: '12.5',
        eco_fee_percent: '1.75',
    };
    const fee = (cents, hundredths) => Math.floor((cents * hundredths + 5000) / 10000);
    for (const days of [3, 16, 27, 29, 33, 45, 57, 80]) {
        const units = out(start + days * rate_start_js_1.DAY);
        let state;
        const sum = { ...NOTHING };
        // Pressed every second day and after the end.
        for (let day = 1; day <= days + 4; day += 2)
            for (let again = 0; again < 3; again++) {
                const bill = press(start + day * rate_start_js_1.DAY + rate_start_js_1.HOUR, units, state, values);
                for (const [id, cents] of Object.entries(bill.cents)) {
                    strict_1.default.ok(cents >= 0, 'a bill took back what an earlier one charged');
                    sum[id] += cents;
                }
                if (!bill.cents.time_rates)
                    strict_1.default.ok(!bill.cents.waiver && !bill.cents.eco_fee, 'a fee is billed without its time');
                state = bill.state;
            }
        strict_1.default.deepEqual([sum.waiver, sum.eco_fee], [fee(sum.time_rates, 1250), fee(sum.time_rates, 175)], `${String(days)} days: the fees do not add up to those on the whole`);
    }
});
(0, node_test_1.default)('the rounding of the worked example: 40.00 and then 40.01 of 333.37 twice', () => {
    const values = { ...PRICES, day: '50', week: '100', fourWeek: '333.37' };
    const first = press(start + 28 * rate_start_js_1.DAY, out(), undefined, values);
    strict_1.default.deepEqual([first.cents.time_rates, first.cents.waiver], [33337, 4000]);
    const second = press(start + 56 * rate_start_js_1.DAY, out(), first.state, values);
    strict_1.default.deepEqual([second.cents.time_rates, second.cents.waiver], [33337, 4001]);
});
(0, node_test_1.default)('refused in words: a fee on a fee, a minimum, a maximum, a part of the lines, metered use beside it', () => {
    const [time, waiver, eco] = authored.components;
    const why = (components, slots = authored.slots) => {
        const parsed = billing_js_1.BillingPlanSchema.safeParse({
            ...authored,
            components,
            slots,
        });
        return parsed.success
            ? ''
            : parsed.error.issues.map((i) => i.message).join();
    };
    strict_1.default.equal(why([time, waiver, eco]), '');
    strict_1.default.match(why([
        time,
        waiver,
        { ...eco, base: { componentId: 'waiver', stage: 'gross' } },
    ]), /names one non-percentage component as its base/u);
    for (const key of ['minimumMoney', 'cap', 'lines'])
        strict_1.default.match(why([time, waiver, { ...eco, [key]: 'day' }]), new RegExp(`whole of one component and holds no ${key}: a minimum could`, 'u'));
    strict_1.default.match(why([time, waiver, eco, { ...time, id: 'second' }]), /percentages of them, only/u);
});
(0, node_test_1.default)('the prices are told in full, the percentages by their names, and only for such a rule', () => {
    const parsed = billing_js_1.BillingPlanSchema.parse(authored);
    strict_1.default.deepEqual((0, index_js_1.planPriceUnits)(parsed)?.map((unit) => unit.unit), ['day', 'week', 'fourWeek']);
    strict_1.default.deepEqual((0, rate_price_words_js_1.slotsInOrder)({ ...parsed, slots: [...parsed.slots].reverse() })
        .slice(0, 3)
        .map((slot) => slot.id), ['day', 'week', 'fourWeek']);
    strict_1.default.deepEqual((0, rate_price_words_js_1.priceWords)(parsed, { values: PRICES }), [
        'CAD 100.00 per day',
        'CAD 400.00 per week',
        'CAD 1000.00 per 4 weeks (28 days)',
        '12 % for Waiver, of the time charged',
        '2 % for Eco fee, of the time charged',
    ]);
    // Any other rule with a percentage reads as it always did.
    const other = billing_js_1.BillingPlanSchema.parse({
        ...authored,
        schedule: { kind: 'fixedDays', days: 28 },
    });
    strict_1.default.equal((0, index_js_1.planPriceUnits)(other), null);
    strict_1.default.equal((0, rate_price_words_js_1.slotWords)(other, other.slots[3]), 'for waiver percent, with the rule’s other terms');
    const first = press(start + 18 * rate_start_js_1.DAY, out());
    const second = press(start + 31 * rate_start_js_1.DAY, out(start + 30 * rate_start_js_1.DAY), first.state);
    const said = (bill) => bill.lines
        .filter((line) => line.componentId === 'waiver')
        .map((line) => (0, rate_price_words_js_1.percentageChargeWords)(line, bill.lines, {
        before: line.allocatedCents,
    }));
    strict_1.default.deepEqual(said(first), [
        'Waiver: 12 % of 1,000.00 for the time charged.',
    ]);
    strict_1.default.deepEqual(said(second), [
        'Waiver: 12 % of 1,200.00 for the time charged since the start; 120.00 of this percentage is billed already.',
    ]);
    strict_1.default.match((0, rate_price_words_js_1.overBilledWords)({ cents: '11400', goesOn: true }, true), /^Billed 114\.00 \(with its percentages\) more than the time costs so far;/u);
});
(0, node_test_1.default)('a rule without percentages keeps its bytes and its reader; one with them takes its own', () => {
    const { percentages: _none, ...plain } = { ...CHOICE, percentages: [] };
    void _none;
    strict_1.default.equal(JSON.stringify((0, index_js_1.pricePlan)({ ...CHOICE, percentages: [] })), JSON.stringify((0, index_js_1.pricePlan)(plain)));
    strict_1.default.doesNotMatch(JSON.stringify((0, index_js_1.pricePlan)(plain)), /timing|percent/u);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([(0, index_js_1.pricePlan)(plain)]).floor, billing_js_1.BILLING_PRICE_REACHED_SURFACE_READER);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([authored]).floor, billing_js_1.BILLING_REACHED_PERCENTAGE_SURFACE_READER);
    strict_1.default.throws(() => (0, index_js_1.pricePlan)({ ...CHOICE, schedule: 'days28', percentages: ['Waiver'] }), /only for prices that are billed at least every 28 days/u);
});
(0, node_test_1.default)('time billed while the rule had other percentages is of another form', () => {
    const line = (percentages) => ({
        componentId: 'time_rates',
        released: false,
        fence: {
            recordId: 'r',
            revision: 1,
            cursor: '1',
            pricedAt: iso(start),
            reached: true,
            ...(percentages && { percentages }),
        },
    });
    const plain = (0, index_js_1.pricePlan)(CHOICE);
    const both = ['eco_fee', 'waiver'];
    for (const [billed, rule, other] of [
        [line(), plain, 0],
        [line(), authored, 1],
        [line(both), authored, 0],
        [line(['waiver']), authored, 1],
        [line(both), plain, 1],
    ])
        strict_1.default.equal((0, billing_charge_set_js_1.otherFormLines)([billed], rule).length, other, 'a fee would be charged on time invoiced without it');
});
