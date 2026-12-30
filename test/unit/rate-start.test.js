"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RATE-START-1: a rule with several time prices is priced as one stretch from
 * the first charged moment (`pricingWindow: 'serviceTerm'`), pure. The amount
 * is the cheapest combination of the whole time, whatever start was agreed;
 * it never falls as time grows, and every way of billing it in pieces ends
 * at the same total. The search it is compared with is this file's own.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
(0, node_test_1.default)('the owner’s examples: a late hand-over costs what the same time costs on time', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    for (const [prices, late, out, cents] of [
        [{ day: 100, week: 400 }, rate_start_js_1.HOUR, 35 * rate_start_js_1.DAY, 200000],
        [rate_start_js_1.FOUR, 3 * rate_start_js_1.DAY, 31 * rate_start_js_1.DAY, 100000],
        [rate_start_js_1.FOUR, 19 * rate_start_js_1.DAY, 21 * rate_start_js_1.DAY, 100000],
        [rate_start_js_1.FOUR, 2 * rate_start_js_1.DAY, 30 * rate_start_js_1.DAY, 100000],
    ])
        strict_1.default.equal((0, rate_start_js_1.total)({ prices, agreed, out: agreed + late, back: agreed + late + out }), cents, 'the hire is cut at a month or 4 weeks counted from the agreed start');
    for (const [from, days, cents] of [
        ['2026-02-20T09:00', 39, 160000],
        ['2026-02-25T09:00', 38, 140000],
    ]) {
        const start = (0, rate_start_js_1.at)(from);
        const back = (0, rate_start_js_1.instantOf)((0, rate_start_js_1.wallOf)(start) + days * rate_start_js_1.DAY);
        const use = { prices: rate_start_js_1.FOUR, agreed: start, out: start, back };
        strict_1.default.equal((0, rate_start_js_1.total)(use), cents, 'a cheaper combination exists');
        strict_1.default.equal((0, rate_start_js_1.cheapest)(rate_start_js_1.FOUR, start, [back])[0], cents);
        // Month by month stays what it was: a choice, and every rule approved.
        strict_1.default.equal((0, rate_start_js_1.total)({ ...use, eachPeriod: true }) > cents, true);
    }
});
(0, node_test_1.default)('three weekly bills and a monthly one add up to the whole', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    for (const late of [0, 3 * rate_start_js_1.DAY]) {
        const use = {
            prices: rate_start_js_1.FOUR,
            agreed,
            out: agreed + late,
            back: agreed + late + 31 * rate_start_js_1.DAY,
        };
        for (const schedule of ['days7', 'month'])
            strict_1.default.equal((0, rate_start_js_1.sum)((0, rate_start_js_1.inPieces)({ ...use, schedule })), (0, rate_start_js_1.total)(use), 'the pieces do not add up to the whole');
    }
});
(0, node_test_1.default)('a later return and a corrected hand-over are rated again as a whole', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    for (const prices of rate_start_js_1.SETS)
        for (const late of [rate_start_js_1.HOUR, 3 * rate_start_js_1.DAY, 19 * rate_start_js_1.DAY]) {
            const first = {
                prices,
                agreed,
                out: agreed + late,
                back: agreed + late + 20 * rate_start_js_1.DAY,
            };
            const quote = (0, rate_start_js_1.atOnce)(first);
            const line = quote.lines[0];
            const prior = {
                cents: BigInt(line.entitlementCents),
                occurrence: line.occurrence,
                periodStart: line.servicePeriodEnd,
                pins: quote.terms,
                pricedAt: quote.pricedAt,
            };
            for (const corrected of [
                { ...first, back: first.back + 11 * rate_start_js_1.DAY },
                { ...first, out: first.out - rate_start_js_1.HOUR },
                { ...first, out: first.out - rate_start_js_1.HOUR, back: first.back + 2 * rate_start_js_1.DAY },
            ]) {
                const again = (0, rate_start_js_1.review)(corrected, corrected.back + rate_start_js_1.DAY, prior);
                strict_1.default.ok(again.status === 'due');
                const now = again.quote.lines[0];
                strict_1.default.equal(Number(now.entitlementCents), (0, rate_start_js_1.total)(corrected));
                strict_1.default.equal(BigInt(now.differenceCents), BigInt((0, rate_start_js_1.total)(corrected)) - prior.cents, 'the correction is not the difference to what was billed');
            }
        }
});
(0, node_test_1.default)('the evidence names the start that was used, and a replay from it gives the same bytes', () => {
    for (const agreed of ['2026-05-04T09:00', '2026-10-31T01:30']) {
        const start = (0, rate_start_js_1.at)(agreed);
        // The second half past one of the autumn clock change.
        const out = agreed.includes('10-31') ? start + 25 * rate_start_js_1.HOUR : start + rate_start_js_1.HOUR;
        const use = { prices: rate_start_js_1.FOUR, agreed: start, out, back: out + 40 * rate_start_js_1.DAY };
        const quote = (0, rate_start_js_1.atOnce)(use);
        const [window, ...more] = quote.lines[0].derivation;
        strict_1.default.equal(more.length, 0);
        strict_1.default.equal(window.start, new Date(out).toISOString());
        strict_1.default.equal(quote.terms[0].opening, window.start);
        const stored = JSON.parse(JSON.stringify(quote));
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(stored).resultDigest, quote.resultDigest);
        strict_1.default.throws(() => (0, quote_js_1.replayBillingQuote)({
            ...stored,
            calendar: { ...stored.calendar, pricing: [] },
        }));
    }
});
(0, node_test_1.default)('the prices of the day the time begins stay to its end; month by month a new price arrives', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    const use = {
        prices: rate_start_js_1.FOUR,
        agreed,
        out: agreed + rate_start_js_1.DAY,
        back: agreed + 71 * rate_start_js_1.DAY,
        repriced: {
            at: agreed + 5 * rate_start_js_1.DAY,
            prices: { hour: 50, day: 200, week: 800, month: 2000 },
        },
    };
    strict_1.default.equal((0, rate_start_js_1.total)(use), (0, rate_start_js_1.total)({ ...use, repriced: undefined }));
    strict_1.default.ok((0, rate_start_js_1.total)({ ...use, eachPeriod: true }) > (0, rate_start_js_1.total)(use));
    // Prices that start between the agreed start and the hand-over count.
    const early = { ...use.repriced, at: agreed + rate_start_js_1.HOUR };
    strict_1.default.equal((0, rate_start_js_1.total)({ ...use, repriced: early }), 2 * (0, rate_start_js_1.total)(use));
});
(0, node_test_1.default)('a corrected hand-over keeps the prices that were billed, whatever was published since', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    const billed = {
        prices: rate_start_js_1.FOUR,
        agreed,
        out: agreed + rate_start_js_1.HOUR,
        back: agreed + rate_start_js_1.HOUR + 21 * rate_start_js_1.DAY,
    };
    const first = (0, rate_start_js_1.atOnce)(billed);
    const line = first.lines[0];
    const prior = {
        cents: BigInt(line.entitlementCents),
        occurrence: line.occurrence,
        periodStart: line.servicePeriodEnd,
        pins: first.terms,
        pricedAt: first.pricedAt,
    };
    strict_1.default.equal(prior.cents, 100000n);
    for (const factor of [2, 0.5])
        for (const [moved, longer, cents] of [
            [10 * 60_000, 0, 100000],
            [-10 * 60_000, 0, 100000],
            [3 * rate_start_js_1.DAY, 0, 100000],
            // More time at the prices that were billed: a month and a week.
            [rate_start_js_1.HOUR, 17 * rate_start_js_1.DAY, 140000],
        ]) {
            const corrected = {
                ...billed,
                out: billed.out + moved,
                back: billed.back + longer,
                // New prices with an earlier “Applies from”, published after the bill.
                repriced: {
                    at: agreed - 3 * rate_start_js_1.DAY,
                    prices: Object.fromEntries(Object.entries(rate_start_js_1.FOUR).map(([unit, price]) => [unit, price * factor])),
                },
            };
            const again = (0, rate_start_js_1.review)(corrected, corrected.back + rate_start_js_1.DAY, prior);
            strict_1.default.ok(again.status === 'due');
            const now = again.quote.lines[0];
            strict_1.default.equal(Number(now.entitlementCents), cents, 'a corrected hand-over charged the billed time at other prices');
            strict_1.default.equal(now.differenceCents, String(cents - 100000));
            strict_1.default.equal(again.quote.pricedAt, first.pricedAt);
            const stored = JSON.parse(JSON.stringify(again.quote));
            strict_1.default.equal((0, quote_js_1.replayBillingQuote)(stored).resultDigest, again.quote.resultDigest);
            // Nothing billed: the prices of the corrected day.
            const fresh = (0, rate_start_js_1.atOnce)(corrected);
            strict_1.default.equal(Number(fresh.lines[0].entitlementCents), cents * factor);
            // Without the pin it names, the evidence is refused.
            strict_1.default.throws(() => (0, rate_start_js_1.review)(corrected, corrected.back + rate_start_js_1.DAY, {
                ...prior,
                pins: prior.pins.map((pin) => ({
                    ...pin,
                    opening: new Date(agreed - rate_start_js_1.DAY).toISOString(),
                })),
            }), /Billed prices require their pinned billing terms/u);
        }
    strict_1.default.throws(() => (0, rate_start_js_1.review)({ ...billed, eachPeriod: true }, billed.back + rate_start_js_1.DAY, {
        ...prior,
        cents: 0n,
    }), /Only a continuous pricing window keeps billed prices/u);
});
(0, node_test_1.default)('one price keeps its plan and its months, and older plans their reader', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    const one = { week: 400 };
    strict_1.default.equal('pricingWindow' in
        (0, index_js_1.pricePlan)({
            name: 'x',
            unit: 'week',
            schedule: 'end',
            currency: 'CAD',
        }), false, 'a rule with one price was moved too');
    // Five weeks at one week price keep the month edge (2,400.00).
    strict_1.default.equal((0, rate_start_js_1.total)({ prices: one, agreed, out: agreed, back: agreed + 35 * rate_start_js_1.DAY }), 240000, 'a rule with one price was moved too');
    const floor = (eachPeriod) => (0, billing_js_1.billingReleaseTerms)([(0, rate_start_js_1.planFor)(rate_start_js_1.FOUR, 'end', eachPeriod).plan]).floor;
    strict_1.default.equal(floor(false), billing_js_1.BILLING_SERVICE_TERM_SURFACE_READER);
    strict_1.default.ok(floor(true) < billing_js_1.BILLING_SERVICE_TERM_SURFACE_READER);
});
(0, node_test_1.default)('the words say which start was used', () => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    const say = (use) => {
        const { plan } = (0, rate_start_js_1.planFor)(use.prices, 'end', use.eachPeriod);
        const quote = (0, rate_start_js_1.atOnce)(use);
        return (0, index_js_1.timeChargeWords)({ ...plan, bindings: { agreedInterval: { zone: rate_start_js_1.ZONE } } }, quote.timeWindows, { before: '0', now: quote.lines[0].entitlementCents });
    };
    const use = {
        prices: rate_start_js_1.FOUR,
        agreed,
        out: agreed + rate_start_js_1.HOUR,
        back: agreed + 21 * rate_start_js_1.DAY + rate_start_js_1.HOUR,
    };
    strict_1.default.equal(say(use), '3 weeks, counted from the hand-over on 4 May, 10:00: monthly rate 1,000.00, cheaper than 3 x 400.00.');
    strict_1.default.equal(say({ ...use, eachPeriod: true }), '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.');
    // Two years, every price used: still told on one line.
    const long = say({ ...use, back: use.out + 710 * rate_start_js_1.DAY + 5 * rate_start_js_1.HOUR });
    strict_1.default.match(long, /^\d+ days 5 hours, counted from the hand-over on 4 May, 10:00: /u);
});
(0, node_test_1.default)('two years with four prices, billed weekly, stay far inside the step limit', (t) => {
    const agreed = (0, rate_start_js_1.at)('2026-05-04T09:00');
    for (const years of [1, 2]) {
        const use = {
            prices: { hour: 7.13, day: 99.37, week: 401.11, month: 1003.3 },
            schedule: 'days7',
            agreed,
            out: agreed + 3 * rate_start_js_1.DAY + 5 * rate_start_js_1.HOUR + 17 * 60_000,
            back: agreed + years * 366 * rate_start_js_1.DAY,
        };
        // The last weekly bill rates all of the time again: the longest search.
        const first = (0, rate_start_js_1.review)(use, agreed + 8 * rate_start_js_1.DAY);
        strict_1.default.ok(first.status === 'due');
        const cents = BigInt(first.quote.lines[0].entitlementCents);
        const began = performance.now();
        const result = (0, rate_start_js_1.review)(use, use.back + rate_start_js_1.DAY, {
            cents,
            occurrence: first.quote.lines[0].occurrence,
            periodStart: new Date(use.back - rate_start_js_1.DAY).toISOString(),
            pins: first.quote.terms,
        });
        strict_1.default.ok(result.status === 'due');
        t.diagnostic(`${String(years)} year(s): ${String(Math.round(performance.now() - began))} ms for the last bill`);
    }
});
/** A plan with other terms beside several rates, for its agreed time. */
function termed(time, over) {
    const money = { day: '100', week: '400', month: '1000', ...over.values };
    const start = (0, rate_start_js_1.at)('2026-02-25T09:00');
    const on = (days) => new Date((0, rate_start_js_1.instantOf)((0, rate_start_js_1.wallOf)(start) + days * rate_start_js_1.DAY)).toISOString();
    const { plan, digest } = (0, terms_js_1.compileRatePlan)({
        schemaVersion: 'v6',
        id: 'Terms',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        pricingWindow: 'serviceTerm',
        schedule: { kind: 'onServiceEnd' },
        slots: [
            ...Object.keys(money).map((id) => ({
                id,
                kind: 'money',
                currency: 'CAD',
                scale: 2,
            })),
            ...Object.keys(over.quantities ?? {}).map((id) => ({
                id,
                kind: 'quantity',
                unit: 'h',
                scale: 0,
            })),
        ],
        components: [
            {
                id: 'time',
                kind: 'time',
                base: 'serviceInterval',
                stage: 'beforeMinimum',
                taxClassification: 'standard',
                rates: { day: 'day', week: 'week', month: 'month' },
                ...time,
            },
            ...(over.components ?? []),
        ],
    });
    const quote = (0, quote_js_1.quoteBillingService)(plan, {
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
        anchor: on(0),
        periodStart: on(0),
        serviceEnd: on(over.days),
        asOf: on(over.days),
        basis: 'agreed',
        bands: [
            {
                id: 'b',
                quantity: '1',
                intervals: [
                    { id: 'b', revision: '1', start: on(0), end: on(over.days) },
                ],
            },
        ],
        pauses: (over.pauses ?? []).map(([from, to], k) => ({
            id: `p${String(k)}`,
            revision: '1',
            start: on(from),
            end: on(to),
        })),
        usage: over.usage
            ? [
                {
                    id: 'u',
                    revision: '1',
                    streamId: 'meter',
                    unit: 'h',
                    at: on(1),
                    quantity: over.usage,
                },
            ]
            : [],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                version: 'v1',
                planDigest: digest,
                currency: 'CAD',
                effectiveFrom: '2026-01-01T00:00:00.000Z',
                selector: { kind: 'base' },
                values: { ...money, ...over.quantities },
                publishedAt: '2026-01-01T00:00:00.000Z',
            },
        ],
        assignments: [],
        allocations: [],
    });
    strict_1.default.equal((0, quote_js_1.replayBillingQuote)(JSON.parse(JSON.stringify(quote)))
        .resultDigest, quote.resultDigest);
    return quote;
}
const cents = (quote, id = 'time') => Number(quote.lines.find((l) => l.componentId === id)?.entitlementCents);
(0, node_test_1.default)('the one stretch combines with minimums, a cap, pauses, other combinations and allowances', () => {
    // A minimum is worked out on the same stretch; a cap is for all of it.
    const week = { minimumDuration: { period: 'week', count: 1 } };
    strict_1.default.equal(cents(termed(week, { days: 2 })), 40000);
    const months = { minimumDuration: { period: 'month', count: 2 } };
    strict_1.default.equal(cents(termed(months, { days: 2 })), 200000);
    strict_1.default.equal(cents(termed(months, { days: 75 })), 280000);
    const cap = { cap: 'cap' };
    strict_1.default.equal(cents(termed(cap, { days: 100, values: { cap: '1500' } })), 150000);
    // A pause at the start is not charged: the stretch begins after it.
    const paused = termed({}, { days: 23, pauses: [[0, 2]] });
    strict_1.default.equal(cents(paused), 100000);
    strict_1.default.deepEqual(paused.timeWindows[0].from, {
        at: new Date((0, rate_start_js_1.at)('2026-02-27T09:00')).toISOString(),
        kind: 'firstCharged',
    });
    // A pause in the middle: 40 days, 2 of them not charged.
    strict_1.default.equal(cents(termed({}, { days: 40, pauses: [[10, 12]] })), 140000);
    // Ladder: whole months from the day each begins (25 February to 25 March to
    // 25 April), then weeks, then days.
    const ladder = { combination: { rule: 'ladder', capAtNextTier: false } };
    strict_1.default.equal(cents(termed(ladder, { days: 28 + 31 + 9 })), 260000);
    // Pro rata: the month price for one month and 14 of the next 31 days.
    strict_1.default.equal(cents(termed({ combination: { rule: 'prorate' } }, { days: 42 })), 145161);
    const meter = (allowanceBasis) => ({
        components: [
            {
                id: 'hours',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                streamId: 'meter',
                unit: 'h',
                overageRate: 'over',
                allowanceBasis,
            },
        ],
    });
    // One allowance for the whole stretch.
    strict_1.default.equal(cents(termed({}, {
        days: 38,
        usage: '100',
        values: { over: '2' },
        quantities: { included: '60' },
        ...meter({ kind: 'perPricingWindow', quantity: 'included' }),
    }), 'hours'), 8000);
    // One for each charged block: 38 days are a week and a month, the
    // blocks of 1,400.00: 160 + 40 included hours.
    strict_1.default.equal(cents(termed({}, {
        days: 38,
        usage: '210',
        values: { over: '2' },
        quantities: { d: '8', w: '40', m: '160' },
        ...meter({
            kind: 'perBilledPeriod',
            timeComponent: 'time',
            quantities: { day: 'd', week: 'w', month: 'm' },
        }),
    }), 'hours'), 2000);
});
