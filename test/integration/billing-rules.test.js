"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const service_use_js_1 = require("../../packages/domain/src/billing/service-use.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const billing_quote_js_1 = require("../../packages/postgres-provider/src/billing-quote.js");
const billing_zone_data_label_js_1 = require("../helpers/billing-zone-data-label.js");
// BILLING-1 slice 3a-i: rate rules (B1), per-quantity fees (B7), early
// return (B9) and the checks the slice 2 review found without a test.
const day = 86_400_000;
const start = '2025-01-28T16:00:00.000Z';
const roll = (days) => new Date(Date.parse(start) + day * days).toISOString();
function timePlan(extra, rates = { day: 'd', week: 'w' }) {
    return {
        schemaVersion: 'v6',
        id: 'hire',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        pricingWindow: 'month',
        schedule: { kind: 'onServiceEnd' },
        slots: Object.values(rates).map((id) => ({
            id,
            kind: 'money',
            currency: 'CAD',
            scale: 2,
        })),
        components: [
            {
                kind: 'time',
                id: 'time',
                base: 'serviceInterval',
                stage: 'beforeMinimum',
                taxClassification: 'untaxed',
                rates,
                ...extra,
            },
        ],
    };
}
function evidence(planInput, days, values, quantity = '1') {
    return {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        release: 'release',
        sourceQueryId: 'source',
        sourceRevision: '1',
        cursor: '1',
        serviceId: 's1',
        companyId: 'company',
        tenantId: 'tenant',
        environmentId: 'env',
        customerId: 'c1',
        serviceUnit: 'each',
        currency: 'CAD',
        anchor: start,
        zone: 'America/Edmonton',
        asOf: roll(days),
        periodStart: start,
        serviceEnd: roll(days),
        basis: 'agreed',
        bands: [
            {
                id: 'band',
                quantity,
                intervals: [{ id: 'leg', revision: '1', start, end: roll(days) }],
            },
        ],
        usage: [],
        pauses: [],
        assignments: [],
        allocations: [],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                publishedAt: '2020-01-01T00:00:00.000Z',
                version: 't1',
                planDigest: (0, terms_js_1.compileRatePlan)(planInput).digest,
                currency: 'CAD',
                effectiveFrom: '2020-01-01T00:00:00.000Z',
                selector: { kind: 'base' },
                values,
            },
        ],
    };
}
const daily20weekly100 = { d: '20', w: '100' };
function cents(planInput, days, values = daily20weekly100) {
    const quote = (0, quote_js_1.quoteBillingService)(planInput, evidence(planInput, days, values));
    strict_1.default.equal(quote.algorithm, billing_js_1.BILLING_RULES_CALCULATION);
    strict_1.default.deepEqual((0, quote_js_1.replayBillingQuote)(quote).resultDigest, quote.resultDigest);
    return quote.lines.map((l) => Number(l.differenceCents));
}
(0, node_test_1.default)('B1: each combination rule prices 3, 10 and 13 days at 20 a day or 100 a week', () => {
    for (const [name, extra, expected] of [
        ['prorate (the tier reached)', { rule: 'prorate' }, [6000, 14286, 18571]],
        [
            'ladder without a cap',
            { rule: 'ladder', capAtNextTier: false },
            [6000, 16000, 22000],
        ],
        [
            'ladder capped at the next tier',
            { rule: 'ladder', capAtNextTier: true },
            [6000, 16000, 20000],
        ],
        ['bestPrice, declared', { rule: 'bestPrice' }, [6000, 16000, 20000]],
    ]) {
        const plan = timePlan({ combination: extra });
        strict_1.default.deepEqual([3, 10, 13].map((days) => cents(plan, days)[0]), expected, name);
    }
});
(0, node_test_1.default)('B1: a ladder fills whole blocks from the longest rate down', () => {
    // 25 days at 10/100/300 in a 31-day window: three weeks and four days.
    const rates = { day: 'd', week: 'w', month: 'm' };
    const values = { d: '20', w: '100', m: '300' };
    const ladder = timePlan({ combination: { rule: 'ladder', capAtNextTier: false } }, rates);
    strict_1.default.deepEqual(cents(ladder, 25, values), [38000]);
    const capped = timePlan({ combination: { rule: 'ladder', capAtNextTier: true } }, rates);
    strict_1.default.deepEqual(cents(capped, 25, values), [30000]);
    const quote = (0, quote_js_1.quoteBillingService)(ladder, evidence(ladder, 25, values));
    const blocks = quote.lines[0].derivation[0].blocks.map((b) => b.period);
    strict_1.default.deepEqual(blocks, [
        'week',
        'week',
        'week',
        'day',
        'day',
        'day',
        'day',
    ]);
});
(0, node_test_1.default)('HIRE-RIGHT-1: 8 days and 12 hours cost what the plan says of a part week: the time used, or started days', () => {
    const end = new Date(Date.parse(roll(8)) + day / 2).toISOString();
    const price = (planInput, values) => (0, quote_js_1.quoteBillingService)(planInput, {
        ...evidence(planInput, 8, values),
        asOf: end,
        serviceEnd: end,
        bands: [
            {
                id: 'band',
                quantity: '1',
                intervals: [{ id: 'leg', revision: '1', start, end }],
            },
        ],
    }).lines.map((l) => Number(l.differenceCents));
    const combination = { rule: 'ladder', capAtNextTier: false };
    // A part week by the time used: 350.00 x 8.5 / 7 = 425.00, not 9 / 7.
    const used = timePlan({ combination, partial: { week: 'prorate' } }, { week: 'w' });
    strict_1.default.deepEqual(price(used, { w: '350' }), [42500]);
    // Started days are charged by a plan that says so: a day of 50.00.
    const started = timePlan({ combination }, { day: 'd', week: 'w' });
    strict_1.default.deepEqual(price(started, { d: '50', w: '350' }), [45000]);
});
(0, node_test_1.default)('B1: a per-rate partial rule prorates a final partial block of that rate', () => {
    // Ten and a half days: whole-started days charge 11, a prorated day 10.5.
    const half = (plan) => Number((0, quote_js_1.quoteBillingService)(plan, {
        ...evidence(plan, 10, daily20weekly100),
        asOf: new Date(Date.parse(roll(10)) + day / 2).toISOString(),
        serviceEnd: new Date(Date.parse(roll(10)) + day / 2).toISOString(),
        bands: [
            {
                id: 'band',
                quantity: '1',
                intervals: [
                    {
                        id: 'leg',
                        revision: '1',
                        start,
                        end: new Date(Date.parse(roll(10)) + day / 2).toISOString(),
                    },
                ],
            },
        ],
    }).lines[0].differenceCents);
    const ladder = { rule: 'ladder', capAtNextTier: false };
    strict_1.default.equal(half(timePlan({ combination: ladder })), 10000 + 4 * 2000);
    strict_1.default.equal(half(timePlan({ combination: ladder, partial: { day: 'prorate' } })), 10000 + 3.5 * 2000);
    // Under prorate the reached rate is pro rata unless declared whole.
    strict_1.default.equal(half(timePlan({
        combination: { rule: 'prorate' },
        partial: { week: 'whole' },
    })), 20000);
});
(0, node_test_1.default)('B1: a cap can be a whole multiple of an offered rate', () => {
    const plan = timePlan({ cap: { rate: 'week', times: 2 } });
    // 20 days cost three weeks (300) before the cap of 2 x 100.
    strict_1.default.deepEqual(cents(plan, 20), [20000]);
    strict_1.default.deepEqual(cents(plan, 10), [16000]);
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(timePlan({ cap: { rate: 'month', times: 2 } }))
        .success, false, 'the cap names a rate the component offers');
});
(0, node_test_1.default)('B1: partial rules name offered rates and replace the legacy shortest-tail switch', () => {
    for (const [reason, extra] of [
        ['an unoffered rate', { partial: { month: 'prorate' } }],
        [
            'the legacy switch beside a combination',
            { partialTime: 'prorateShortestTail', combination: { rule: 'prorate' } },
        ],
        [
            'the legacy switch beside a partial rule',
            { partialTime: 'prorateShortestTail', partial: { day: 'whole' } },
        ],
        [
            'a longer rate under ladder',
            {
                combination: { rule: 'ladder', capAtNextTier: true },
                partial: { week: 'prorate' },
            },
        ],
    ])
        strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(timePlan(extra)).success, false, reason);
    // A ladder's shortest rate takes a partial rule.
    strict_1.default.ok(billing_js_1.BillingPlanSchema.safeParse(timePlan({
        combination: { rule: 'ladder', capAtNextTier: true },
        partial: { day: 'prorate' },
    })).success);
});
(0, node_test_1.default)('rule keys, and only rule keys, select calculation v4 and the rules reader', () => {
    const legacy = timePlan({});
    strict_1.default.equal((0, billing_js_1.hasBillingRules)(legacy), false);
    strict_1.default.equal((0, quote_js_1.quoteBillingService)(legacy, evidence(legacy, 3, daily20weekly100))
        .algorithm, 'northstar.billing-calculation/v2');
    for (const extra of [
        { combination: { rule: 'bestPrice' } },
        { partial: { day: 'whole' } },
        { cap: { rate: 'week', times: 1 } },
    ])
        strict_1.default.equal((0, billing_js_1.hasBillingRules)(timePlan(extra)), true, JSON.stringify(extra));
    // A replayed quote cannot move a plan between calculations.
    const quote = (0, quote_js_1.quoteBillingService)(legacy, evidence(legacy, 3, daily20weekly100));
    strict_1.default.throws(() => (0, quote_js_1.replayBillingQuote)({ ...quote, algorithm: billing_js_1.BILLING_RULES_CALCULATION }), /calculation v4/);
    const ruled = timePlan({ combination: { rule: 'bestPrice' } });
    const ruledQuote = (0, quote_js_1.quoteBillingService)(ruled, evidence(ruled, 3, daily20weekly100));
    strict_1.default.throws(() => (0, quote_js_1.replayBillingQuote)({
        ...ruledQuote,
        algorithm: 'northstar.billing-calculation/v2',
    }), /calculation v4/);
});
function seatPlan(perQuantity) {
    return {
        schemaVersion: 'v6',
        id: 'seats',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'anniversary', months: 1 },
        slots: [{ id: 'fee', kind: 'money', currency: 'CAD', scale: 2 }],
        components: [
            {
                kind: 'fixed',
                id: 'fee',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                amount: 'fee',
                ...(perQuantity ? { perQuantity: true } : {}),
                occurrence: {
                    kind: 'recurring',
                    cadence: { kind: 'anniversary', months: 1 },
                },
            },
        ],
    };
}
(0, node_test_1.default)('B7: a per-quantity fee charges 5 seats x the monthly fee', () => {
    const seats = seatPlan(true);
    const month = evidence(seats, 31, { fee: '15' }, '5');
    const quote = (0, quote_js_1.quoteBillingService)(seats, month);
    strict_1.default.equal(quote.algorithm, billing_js_1.BILLING_RULES_CALCULATION);
    strict_1.default.deepEqual(quote.lines.map((l) => l.differenceCents), ['7500']);
    strict_1.default.deepEqual(quote.lines[0].derivation[0].quantity, '5');
    // Without perQuantity the fee ignores the quantity, as before.
    const flat = seatPlan(false);
    strict_1.default.deepEqual((0, quote_js_1.quoteBillingService)(flat, evidence(flat, 31, { fee: '15' }, '5')).lines.map((l) => l.differenceCents), ['1500']);
    // Several quantity bands have no one quantity to multiply by.
    strict_1.default.throws(() => (0, quote_js_1.quoteBillingService)(seats, {
        ...month,
        bands: [
            month.bands[0],
            { ...month.bands[0], id: 'other', intervals: [] },
        ],
    }), /one commercial quantity/);
});
// ---- B9: early return, over the service-use protocol ----
const owner = { entityId: 'hire', recordId: 'h1', companyId: 'company' };
const subject = 'slot.equipment';
function useSnapshot(returnedDay, asOfDay = 20, pickupDay = 0) {
    return (0, booking_js_1.bookingServiceUse)({
        schemaVersion: 'booking.ownerUsage/v1',
        ownerRef: { entityId: owner.entityId, recordId: owner.recordId },
        ownerScope: { kind: 'company', companyId: owner.companyId },
        asOf: roll(asOfDay),
        cursor: '4',
        highWater: '4',
        hasMore: false,
        changes: [],
        bookings: [
            {
                bookingId: 'b1',
                slotId: subject,
                fulfilmentMode: 'tracked',
                unit: 'each',
            },
        ],
        evidence: [
            {
                id: 'use',
                bookingId: 'b1',
                revision: 1,
                kind: 'use',
                voided: false,
                effectiveStart: roll(pickupDay),
                effectiveEnd: returnedDay === null ? null : roll(returnedDay),
                quantity: '1',
                unit: 'each',
            },
        ],
    });
}
const dailyHire = (0, terms_js_1.compileRatePlan)(timePlan({}, { day: 'd' })).plan;
// A plan declares its early-return rule on its bound evidence source, so it
// is rated under calculation v4; the unbound plan is the v3 baseline.
function boundHire(earlyReturn) {
    return (0, terms_js_1.compileRatePlan)({
        ...timePlan({}, { day: 'd' }),
        bindings: {
            quoteQueryId: 'quote',
            evidenceQueryId: 'source',
            agreedInterval: {
                customerFieldId: 'customer',
                currencyFieldId: 'currency',
                startFieldId: 'start',
                endFieldId: 'end',
                zone: 'America/Edmonton',
            },
            arrearsSource: {
                kind: 'evidenceQuery',
                queryId: 'usage',
                protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
                subjectId: subject,
                earlyReturn,
            },
            publishOperationId: 'publish',
            overrideOperationId: 'override',
            assignmentOperationId: 'assign',
            termsQueryId: 'terms',
            termsFieldId: 'termsField',
        },
    }).plan;
}
function hireEvidence(plan, asOfDay, agreedDays = 5) {
    return {
        ...evidence(plan, agreedDays, { d: '30' }),
        asOf: roll(asOfDay),
        bands: [],
    };
}
function earlyReview(earlyReturn, returnedDay = 3, asOfDay = 20, pickupDay = 0) {
    const plan = earlyReturn ? boundHire(earlyReturn) : dailyHire;
    const result = (0, arrears_js_1.reviewArrearsCharges)(plan, hireEvidence(plan, asOfDay), {
        snapshot: useSnapshot(returnedDay, asOfDay, pickupDay),
        subjectId: subject,
        owner,
        ...(earlyReturn ? { earlyReturn } : {}),
    });
    if (result.status !== 'due')
        return { status: result.status };
    strict_1.default.equal(result.quote.algorithm, earlyReturn ? billing_js_1.BILLING_RULES_CALCULATION : billing_js_1.BILLING_CYCLE_CALCULATION);
    return {
        status: result.status,
        end: result.cycle.end,
        cents: result.quote.lines.map((l) => l.differenceCents).join(),
    };
}
(0, node_test_1.default)('B9: early return bills to the agreed end or the actual end, and absent keeps v3', () => {
    // Agreed five days at CAD 30, returned on day three (measured on main:
    // the cycle closes at the agreed end and the three days held are rated).
    strict_1.default.deepEqual(earlyReview(undefined), {
        status: 'due',
        end: roll(5),
        cents: '9000',
    });
    strict_1.default.deepEqual(earlyReview({ bill: 'actualEnd' }), {
        status: 'due',
        end: roll(3),
        cents: '9000',
    });
    strict_1.default.deepEqual(earlyReview({ bill: 'agreedEnd' }), {
        status: 'due',
        end: roll(5),
        cents: '15000',
    });
    // Agreed time is billed only once it has elapsed (arrears).
    strict_1.default.deepEqual(earlyReview({ bill: 'agreedEnd' }, 3, 4), {
        status: 'notDue',
    });
    // Possession past the agreed end bills through the return under both.
    for (const bill of ['agreedEnd', 'actualEnd'])
        strict_1.default.deepEqual(earlyReview({ bill }, 9), {
            status: 'due',
            end: roll(9),
            cents: '27000',
        });
});
(0, node_test_1.default)('B9: a minimum term in periods holds the service open until it elapses', () => {
    const week = { period: 'week', count: 1 };
    strict_1.default.deepEqual(earlyReview({ bill: 'actualEnd', minimumTerm: week }), {
        status: 'due',
        end: roll(7),
        cents: '21000',
    });
    strict_1.default.deepEqual(earlyReview({ bill: 'actualEnd', minimumTerm: week }, 3, 6), { status: 'notDue' });
    // A term already served changes nothing.
    strict_1.default.deepEqual(earlyReview({
        bill: 'actualEnd',
        minimumTerm: { period: 'day', count: 2 },
    }), { status: 'due', end: roll(3), cents: '9000' });
    // Months count from the original day on the civil calendar.
    strict_1.default.deepEqual(earlyReview({ bill: 'actualEnd', minimumTerm: { period: 'month', count: 1 } }, 3, 40), { status: 'due', end: '2025-02-28T16:00:00.000Z', cents: '93000' });
});
(0, node_test_1.default)('B9: committed time runs from the last return, not from pickup', () => {
    // Agreed five days at CAD 30, picked up on day one, returned on day three:
    // two days held, then committed time from the return to the service end.
    strict_1.default.deepEqual(earlyReview({ bill: 'agreedEnd' }, 3, 20, 1), {
        status: 'due',
        end: roll(5),
        cents: '12000',
    });
    strict_1.default.deepEqual(earlyReview({ bill: 'actualEnd', minimumTerm: { period: 'week', count: 1 } }, 3, 20, 1), { status: 'due', end: roll(7), cents: '18000' });
});
(0, node_test_1.default)('B9: early return is rated under calculation v4 only', () => {
    // A plan that does not declare the rule cannot be handed one.
    strict_1.default.throws(() => (0, arrears_js_1.reviewArrearsCharges)(dailyHire, hireEvidence(dailyHire, 20), {
        snapshot: useSnapshot(3),
        subjectId: subject,
        owner,
        earlyReturn: { bill: 'agreedEnd' },
    }), /Early return requires calculation v4/);
});
(0, node_test_1.default)('the evidence source declares the service-use protocol and the persisted reader-45 form replays as it', () => {
    const legacy = { kind: 'bookingActuals', queryId: 'q', slotId: 's' };
    strict_1.default.deepEqual((0, billing_js_1.billingEvidenceQuery)(legacy), {
        kind: 'evidenceQuery',
        queryId: 'q',
        protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
        subjectId: 's',
    });
    strict_1.default.equal((0, billing_js_1.billingEvidenceQuery)({ kind: 'agreedInterval' }), undefined);
    const plan = (arrearsSource) => ({
        ...timePlan({}),
        bindings: {
            quoteQueryId: 'q',
            evidenceQueryId: 'e',
            agreedInterval: {
                customerFieldId: 'c',
                currencyFieldId: 'k',
                startFieldId: 's',
                endFieldId: 'n',
                zone: 'UTC',
            },
            arrearsSource,
            publishOperationId: 'p',
            overrideOperationId: 'o',
            assignmentOperationId: 'a',
            termsQueryId: 't',
            termsFieldId: 'f',
        },
    });
    // The persisted form keeps its reader and calculation; the protocol form
    // takes the rules reader.
    strict_1.default.equal((0, billing_js_1.hasBillingRules)(plan(legacy)), false);
    strict_1.default.equal((0, billing_js_1.hasBillingRules)(plan({
        kind: 'evidenceQuery',
        queryId: 'q',
        protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
        subjectId: 's',
    })), true);
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(plan({
        kind: 'evidenceQuery',
        queryId: 'q',
        protocol: 'other',
        subjectId: 's',
    })).success, false, 'an undeclared protocol does not parse');
});
(0, node_test_1.default)('the release loader refuses a plan below its billing reader (BILLING_PLAN_MISMATCH)', () => {
    const arrears = {
        ...timePlan({}),
        bindings: { agreedInterval: {}, arrearsSource: { kind: 'agreedInterval' } },
    };
    const payload = (plans, calculation) => ({
        billingPlans: plans,
        ...(calculation ? { billingCalculationVersion: calculation } : {}),
    });
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([arrears], payload([arrears], billing_js_1.BILLING_CYCLE_CALCULATION), billing_js_1.BILLING_ARREARS_READER), false);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([arrears], payload([arrears], billing_js_1.BILLING_CYCLE_CALCULATION), billing_js_1.BILLING_ARREARS_READER - 1), true, 'the arrears floor');
    const ruled = {
        ...arrears,
        components: [
            { ...arrears.components[0], combination: { rule: 'prorate' } },
        ],
    };
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([ruled], payload([ruled], billing_js_1.BILLING_RULES_CALCULATION), billing_js_1.BILLING_RULES_READER - 1), true, 'the rules floor');
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([ruled], payload([ruled], billing_js_1.BILLING_CYCLE_CALCULATION), billing_js_1.BILLING_RULES_READER), true, 'the rules calculation');
});
// ---- The slice 2 checks without a test (BILLING-1.md finding 3) ----
function meterReview(change, planChange) {
    const meter = (0, terms_js_1.compileRatePlan)({
        schemaVersion: 'v6',
        id: 'usage',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'anniversary', months: 1 },
        slots: [
            { id: 'rate', kind: 'money', currency: 'CAD', scale: 2 },
            { id: 'included', kind: 'quantity', unit: 'copy', scale: 2 },
        ],
        components: [
            {
                id: 'overage',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                streamId: 'copies',
                unit: 'copy',
                overageRate: 'rate',
                allowanceBasis: { kind: 'perCycle', quantity: 'included' },
                ...planChange,
            },
        ],
    }).plan;
    const e = {
        ...evidence(meter, 31, { rate: '2', included: '10' }),
        basis: 'usageOnly',
        bands: [],
        serviceEnd: null,
        asOf: roll(40),
        periodMeter: {
            streamId: 'copies',
            unit: 'copy',
            opening: { at: start, reading: '100' },
            closing: { at: '2025-02-28T16:00:00.000Z', reading: '120' },
        },
    };
    if (typeof change === 'function')
        change(e);
    else
        Object.assign(e, change);
    return (0, arrears_js_1.reviewArrearsCharges)(meter, e);
}
(0, node_test_1.default)('boundary readings refuse every shape that is not one unpaused meter cycle', () => {
    const ok = meterReview({});
    strict_1.default.ok(ok.status === 'due');
    strict_1.default.equal(ok.quote.lines[0].differenceCents, '2000');
    const refusals = [
        ['basis', { basis: 'actual' }],
        [
            'usage events',
            {
                usage: [
                    {
                        id: 'u',
                        revision: '1',
                        streamId: 'copies',
                        unit: 'copy',
                        at: roll(1),
                        quantity: '1',
                    },
                ],
            },
        ],
        [
            'pauses',
            { pauses: [{ id: 'p', revision: '1', start: roll(1), end: roll(2) }] },
        ],
        [
            'opening instant',
            (e) => {
                e.periodMeter = {
                    ...e.periodMeter,
                    opening: { at: roll(1), reading: '100' },
                };
            },
        ],
        [
            'stream',
            (e) => {
                e.periodMeter = { ...e.periodMeter, streamId: 'other' };
            },
        ],
        [
            'per-cycle allowance',
            {},
            { allowanceBasis: { kind: 'perPricingWindow', quantity: 'included' } },
        ],
    ];
    for (const [name, change, planChange] of refusals)
        strict_1.default.throws(() => meterReview(change, planChange), /complete boundary readings/, name);
});
(0, node_test_1.default)('an arrears review refuses an invalid service period', () => {
    const e = hireEvidence(dailyHire, 20);
    for (const [name, change] of [
        ['a period before the anchor', { periodStart: roll(-1) }],
        ['a service end at the anchor', { serviceEnd: start }],
    ])
        strict_1.default.throws(() => (0, arrears_js_1.dueArrearsCycle)(dailyHire, { ...e, ...change }), { code: 'billing.invalidServicePeriod' }, name);
});
(0, node_test_1.default)('a service-use engagement carries only its own facts in its own unit', () => {
    const raw = {
        schemaVersion: 'booking.ownerUsage/v1',
        ownerRef: { entityId: owner.entityId, recordId: owner.recordId },
        ownerScope: { kind: 'company', companyId: owner.companyId },
        asOf: roll(20),
        cursor: '4',
        highWater: '4',
        hasMore: false,
        changes: [],
        bookings: [
            {
                bookingId: 'b1',
                slotId: subject,
                fulfilmentMode: 'tracked',
                unit: 'each',
            },
            {
                bookingId: 'b2',
                slotId: 'slot.other',
                fulfilmentMode: 'tracked',
                unit: 'each',
            },
        ],
        evidence: [
            {
                id: 'mine',
                bookingId: 'b1',
                revision: 1,
                kind: 'use',
                voided: false,
                effectiveStart: start,
                effectiveEnd: roll(3),
                quantity: '1',
                unit: 'each',
            },
            {
                id: 'theirs',
                bookingId: 'b2',
                revision: 1,
                kind: 'use',
                voided: false,
                effectiveStart: roll(4),
                effectiveEnd: roll(6),
                quantity: '1',
                unit: 'each',
            },
        ],
    };
    // Evidence of another booking never joins this one (Booking's half).
    const snapshot = (0, booking_js_1.bookingServiceUse)(raw);
    strict_1.default.deepEqual(snapshot.engagements.map((e) => [e.id, e.legs.map((l) => l.id)]), [
        ['b1', ['mine']],
        ['b2', ['theirs']],
    ]);
    const coverage = (0, service_use_js_1.serviceUseCoverage)({ snapshot, subjectId: subject, owner }, 'each', roll(5));
    strict_1.default.deepEqual(coverage.bands[0].intervals.map((i) => i.id), ['mine']);
    // A leg measured in another unit refuses (Billing's half).
    strict_1.default.throws(() => (0, service_use_js_1.serviceUseCoverage)({
        snapshot: (0, booking_js_1.bookingServiceUse)({
            ...raw,
            evidence: [{ ...raw.evidence[0], unit: 'hour' }],
        }),
        subjectId: subject,
        owner,
    }, 'each', roll(5)), /unambiguous commercial quantity/);
    strict_1.default.equal((0, booking_js_1.truncateBookingInstant)(roll(1)), roll(1));
});
(0, node_test_1.default)('B1: each rule prices each pricing window on its own (34 days cross a month window)', () => {
    // 31 days in the first window, 3 in the second, at 20 a day or 100 a week.
    for (const [name, extra, expected] of [
        // 31/7 weeks pro rata (442.86) then three days (60).
        ['prorate', { rule: 'prorate' }, 50286],
        // Four weeks and three days (460) then three days (60).
        ['ladder', { rule: 'ladder', capAtNextTier: false }, 52000],
        ['capped ladder', { rule: 'ladder', capAtNextTier: true }, 52000],
        ['bestPrice', { rule: 'bestPrice' }, 52000],
    ])
        strict_1.default.deepEqual(cents(timePlan({ combination: extra }), 34), [expected], name);
});
(0, node_test_1.default)('the persisted reader-45 bound plan keeps its digest (rate tables are keyed by it)', () => {
    // Measured on origin/main 3c1c0c270 before the protocol existed.
    const bound = {
        ...timePlan({}, { day: 'daily' }),
        id: 'hire',
        slots: [{ id: 'daily', kind: 'money', currency: 'CAD', scale: 2 }],
        pricingWindow: undefined,
        schedule: { kind: 'fixedDays', days: 10 },
        bindings: {
            quoteQueryId: 'q',
            evidenceQueryId: 'e',
            agreedInterval: {
                customerFieldId: 'c',
                currencyFieldId: 'k',
                startFieldId: 's',
                endFieldId: 'n',
                zone: 'America/Edmonton',
            },
            arrearsSource: {
                kind: 'bookingActuals',
                queryId: 'u',
                slotId: 'example:slot.equipment',
            },
            publishOperationId: 'p',
            overrideOperationId: 'o',
            assignmentOperationId: 'a',
            termsQueryId: 't',
            termsFieldId: 'f',
        },
    };
    strict_1.default.equal((0, terms_js_1.compileRatePlan)(JSON.parse(JSON.stringify(bound))).digest, 'a5cdb6dfcd90684a6d7702b0c5acdf3174c8374cb84d62a6df5923f1dde53b5a');
});
(0, node_test_1.default)('the service-use protocol shape is enforced where Billing consumes it', () => {
    const snapshot = useSnapshot(3);
    const review = (value) => (0, arrears_js_1.reviewArrearsCharges)(dailyHire, hireEvidence(dailyHire, 20), {
        snapshot: value,
        subjectId: subject,
        owner,
    });
    strict_1.default.equal(review(snapshot).status, 'due');
    for (const [reason, value] of [
        ['an undeclared key', { ...snapshot, extra: true }],
        [
            'an instant finer than a millisecond',
            { ...snapshot, asOf: '2025-02-17T16:00:00.000001Z' },
        ],
        [
            'another protocol version',
            { ...snapshot, schemaVersion: 'northstar.service-use/v2' },
        ],
    ])
        strict_1.default.throws(() => review(value), /invalid|Unrecognized|expected/iu, reason);
});
(0, node_test_1.default)('B7: the agreed band reads the record quantity field, 1 when none is bound', () => {
    strict_1.default.equal((0, billing_quote_js_1.agreedQuantity)({ seats: '5' }, 'seats'), '5');
    strict_1.default.equal((0, billing_quote_js_1.agreedQuantity)({ seats: 5 }, 'seats'), '5');
    strict_1.default.equal((0, billing_quote_js_1.agreedQuantity)({ seats: '5' }, undefined), '1');
    strict_1.default.equal((0, billing_quote_js_1.agreedQuantity)({ seats: null }, 'seats'), undefined);
    strict_1.default.equal((0, billing_quote_js_1.agreedQuantity)({}, 'seats'), undefined);
});
// ---- BILLING-1 slice 3a-ii-a: a recurring fixed fee billed in advance (B2) ----
// E1: CAD 300 a month, calendar months, advance, active coverage, agreed from
// Jun 10 2027 (Edmonton midnight), open-ended.
const e1Start = '2027-06-10T06:00:00.000Z';
const july = '2027-07-01T06:00:00.000Z', august = '2027-08-01T06:00:00.000Z';
const e1Return = '2027-07-12T18:00:00.000Z';
function feeComponent(id, amount, timing, pause = 'continue') {
    return {
        kind: 'fixed',
        id,
        base: 'enrollment',
        stage: 'afterCapBeforeTax',
        taxClassification: 'untaxed',
        amount,
        ...(timing && { timing }),
        occurrence: {
            kind: 'recurring',
            cadence: { kind: 'calendarMonth', boundaryMinutes: 0 },
            ...(pause !== 'absent' && { fixedFeeDuringPause: pause }),
        },
    };
}
const advance = { when: 'advance' };
function advancePlan(options = {}) {
    const { source = 'agreed' } = options;
    const components = options.components ?? [
        feeComponent('rent', 'rent', advance),
    ];
    const slots = options.slots ?? ['rent'];
    return {
        schemaVersion: 'v6',
        id: 'lease',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'calendarMonth', boundaryMinutes: 0 },
        slots: slots.map((id) => ({
            id,
            kind: 'money',
            currency: 'CAD',
            scale: 2,
        })),
        components,
        ...(source !== 'none' && {
            bindings: {
                quoteQueryId: 'quote',
                evidenceQueryId: 'source',
                agreedInterval: {
                    customerFieldId: 'customer',
                    currencyFieldId: 'currency',
                    startFieldId: 'start',
                    endFieldId: 'end',
                    zone: 'America/Edmonton',
                },
                arrearsSource: source === 'agreed'
                    ? { kind: 'agreedInterval' }
                    : source === 'meter'
                        ? {
                            kind: 'periodMeter',
                            streamId: 's',
                            unit: 'u',
                            openingReadingFieldId: 'a',
                            closingReadingFieldId: 'b',
                            openingInstantFieldId: 'c',
                            closingInstantFieldId: 'd',
                        }
                        : {
                            kind: 'evidenceQuery',
                            queryId: 'usage',
                            protocol: service_evidence_js_1.SERVICE_USE_PROTOCOL,
                            subjectId: subject,
                            earlyReturn: { bill: 'actualEnd' },
                        },
                publishOperationId: 'publish',
                overrideOperationId: 'override',
                assignmentOperationId: 'assign',
                termsQueryId: 'terms',
                termsFieldId: 'termsField',
            },
        }),
    };
}
function e1Evidence(planInput, asOf, end = null, values = { rent: '300' }) {
    return {
        ...evidence(planInput, 1, values),
        anchor: e1Start,
        periodStart: e1Start,
        asOf,
        serviceEnd: end,
        bands: [
            {
                id: 'band',
                quantity: '1',
                intervals: [{ id: 'leg', revision: '1', start: e1Start, end }],
            },
        ],
    };
}
// Each line as [component, service period start, cents].
function reviewLines(review) {
    strict_1.default.equal(review.status, 'due');
    strict_1.default.equal(review.quote.algorithm, billing_js_1.BILLING_TIMING_CALCULATION);
    strict_1.default.equal((0, quote_js_1.replayBillingQuote)(review.quote).resultDigest, review.quote.resultDigest);
    return review.quote.lines.map((l) => [
        l.componentId,
        l.servicePeriodStart,
        l.differenceCents,
    ]);
}
const agreedReview = (asOf, end = null) => reviewLines((0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(advancePlan()).plan, e1Evidence(advancePlan(), asOf, end)));
(0, node_test_1.default)('B2: an advance fee bills the opened cycle on agreed coverage, not on elapsed time', () => {
    // E1 on Jun 10: 21 of June's 30 days, before any cycle has closed.
    const opened = (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(advancePlan()).plan, e1Evidence(advancePlan(), e1Start));
    strict_1.default.equal(opened.status, 'due');
    strict_1.default.equal(opened.cycle, null);
    strict_1.default.deepEqual(reviewLines(opened), [['rent', e1Start, '21000']]);
    strict_1.default.deepEqual(agreedReview('2027-06-15T06:00:00.000Z'), [
        ['rent', e1Start, '21000'],
    ]);
    // Jul 1: July opens in full; June keeps its amount.
    strict_1.default.deepEqual(agreedReview(july), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
    ]);
    // Before the agreed start nothing is owed.
    strict_1.default.equal((0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(advancePlan()).plan, e1Evidence(advancePlan(), '2027-06-09T06:00:00.000Z')).status, 'notDue');
    // An agreed end inside a cycle prorates that cycle (Aug 1 to Aug 20).
    strict_1.default.deepEqual(agreedReview(august, '2027-08-20T06:00:00.000Z'), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['rent', august, '18387'],
    ]);
});
(0, node_test_1.default)('B2: an opened advance cycle is not rated again when it closes', () => {
    for (const asOf of [july, '2027-07-20T06:00:00.000Z', august])
        strict_1.default.deepEqual(agreedReview(asOf).slice(0, 2), [
            ['rent', e1Start, '21000'],
            ['rent', july, '30000'],
        ]);
});
// The service-use journey: actual use sets the service end (actualEnd).
function e1Snapshot(returned, asOf) {
    return (0, booking_js_1.bookingServiceUse)({
        schemaVersion: 'booking.ownerUsage/v1',
        ownerRef: { entityId: owner.entityId, recordId: owner.recordId },
        ownerScope: { kind: 'company', companyId: owner.companyId },
        asOf,
        cursor: '4',
        highWater: '4',
        hasMore: false,
        changes: [],
        bookings: [
            {
                bookingId: 'b1',
                slotId: subject,
                fulfilmentMode: 'tracked',
                unit: 'each',
            },
        ],
        evidence: [
            {
                id: 'use',
                bookingId: 'b1',
                revision: 1,
                kind: 'use',
                voided: false,
                effectiveStart: e1Start,
                effectiveEnd: returned,
                quantity: '1',
                unit: 'each',
            },
        ],
    });
}
function useReview(asOf, returned = e1Return, snapshotAsOf = asOf, planInput = advancePlan({ source: 'use' })) {
    const plan = (0, terms_js_1.compileRatePlan)(planInput).plan;
    return (0, arrears_js_1.reviewArrearsCharges)(plan, { ...e1Evidence(planInput, asOf), bands: [] }, {
        snapshot: e1Snapshot(returned, snapshotAsOf),
        subjectId: subject,
        owner,
        earlyReturn: { bill: 'actualEnd' },
    });
}
(0, node_test_1.default)('B2: keepPaidPeriod keeps an opened cycle whole after an early end, and no cycle opens after it', () => {
    // Returned Jul 12: July stays 300.00 (total 510.00); August never opens.
    for (const asOf of [
        '2027-07-12T19:00:00.000Z',
        august,
        '2027-09-15T06:00:00.000Z',
    ])
        strict_1.default.deepEqual(reviewLines(useReview(asOf)), [
            ['rent', e1Start, '21000'],
            ['rent', july, '30000'],
        ]);
    // While the equipment is out, July is owed from its first instant.
    strict_1.default.deepEqual(reviewLines(useReview(july, null)), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
    ]);
});
(0, node_test_1.default)('B2: a late first review still owes every opened cycle', () => {
    // First reviewed on Aug 5, after the Jul 12 return: June and July, never August.
    const late = useReview('2027-08-05T06:00:00.000Z');
    strict_1.default.equal(late.status, 'due');
    strict_1.default.deepEqual(late.status === 'due' && late.advance?.map((c) => c.start), [
        e1Start,
        july,
    ]);
    strict_1.default.deepEqual(reviewLines(late), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
    ]);
});
(0, node_test_1.default)('B2: advance reads actual use through the review instant', () => {
    // A snapshot older than the review instant cannot say the service is open.
    strict_1.default.throws(() => useReview(august, null, '2027-07-31T06:00:00.000Z'), /Incomplete service-use snapshot/);
    // An overrun past the agreed end is billed on top of the agreed coverage:
    // agreed to Jul 15, still out on Aug 10, so July is whole and August has
    // nine of its 31 days so far.
    const planInput = advancePlan({ source: 'use' });
    const plan = (0, terms_js_1.compileRatePlan)(planInput).plan;
    const overrun = (0, arrears_js_1.reviewArrearsCharges)(plan, {
        ...e1Evidence(planInput, '2027-08-10T06:00:00.000Z', '2027-07-15T06:00:00.000Z'),
        bands: [],
    }, {
        snapshot: e1Snapshot(null, '2027-08-10T06:00:00.000Z'),
        subjectId: subject,
        owner,
        earlyReturn: { bill: 'actualEnd' },
    });
    strict_1.default.deepEqual(reviewLines(overrun), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['rent', august, '8710'],
    ]);
});
(0, node_test_1.default)('B2: arrears fees and one-offs in an advance plan stay closed-cycle only', () => {
    const planInput = advancePlan({
        slots: ['rent', 'fuel', 'setup'],
        components: [
            feeComponent('rent', 'rent', advance),
            feeComponent('fuel', 'fuel', { when: 'arrears' }),
            {
                kind: 'fixed',
                id: 'setup',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                amount: 'setup',
                occurrence: { kind: 'oneOff', at: 'serviceStart' },
            },
        ],
    });
    const plan = (0, terms_js_1.compileRatePlan)(planInput).plan;
    const review = (asOf) => reviewLines((0, arrears_js_1.reviewArrearsCharges)(plan, e1Evidence(planInput, asOf, null, {
        rent: '300',
        fuel: '50',
        setup: '25',
    })));
    // Jun 15: only the advance fee; nothing has closed.
    strict_1.default.deepEqual(review('2027-06-15T06:00:00.000Z'), [
        ['rent', e1Start, '21000'],
    ]);
    // Jul 15: June closed, so June's fuel and the set-up fee; July's fuel is
    // not billed while July is open.
    strict_1.default.deepEqual(review('2027-07-15T06:00:00.000Z'), [
        ['fuel', e1Start, '3500'],
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['setup', e1Start, '2500'],
    ]);
});
(0, node_test_1.default)('B2: timing refusals (unstated, suspend, prorateAndRefund, advance outside a recurring fee)', () => {
    const refused = (planInput, message, reason) => {
        const parsed = billing_js_1.BillingPlanSchema.safeParse(planInput);
        strict_1.default.equal(parsed.success, false, reason);
        strict_1.default.match(JSON.stringify(parsed.error?.issues), message, reason);
    };
    refused(advancePlan({
        slots: ['rent', 'fuel'],
        components: [
            feeComponent('rent', 'rent', advance),
            feeComponent('fuel', 'fuel', undefined),
        ],
    }), /states it on every component/, 'an unstated recurring fee beside a timed one');
    refused(advancePlan({
        slots: ['rent', 'd'],
        components: [
            feeComponent('rent', 'rent', advance),
            { ...timePlan({}, { day: 'd' }).components[0] },
        ],
    }), /states it on every component/, 'an unstated time component beside a timed fee');
    for (const pause of ['suspend', 'absent'])
        refused(advancePlan({
            components: [feeComponent('rent', 'rent', advance, pause)],
        }), /continues during a pause/, 'advance with a suspending pause: ' + String(pause));
    refused(advancePlan({
        components: [
            feeComponent('rent', 'rent', {
                when: 'advance',
                earlyEnd: 'prorateAndRefund',
            }),
        ],
    }), /Only a time price can give back/, 'prorateAndRefund on a fee');
    // Advance time (s3a-ii-c) is billed per invoice cycle: it needs a cadence.
    refused({
        ...advancePlan({
            slots: ['d'],
            components: [
                { ...timePlan({}, { day: 'd' }).components[0], timing: advance },
            ],
        }),
        schedule: { kind: 'onServiceEnd' },
    }, /requires an invoice cadence/, 'advance time with no invoice cadence');
    // Advance time takes the same source rules as an advance fee.
    const timeUse = advancePlan({
        source: 'use',
        slots: ['d'],
        components: [
            { ...timePlan({}, { day: 'd' }).components[0], timing: advance },
        ],
    });
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(timeUse).success, true);
    const timeNoRule = { ...timeUse.bindings.arrearsSource };
    delete timeNoRule.earlyReturn;
    refused({
        ...timeUse,
        bindings: { ...timeUse.bindings, arrearsSource: timeNoRule },
    }, /requires a declared early return/, 'advance time on service use without an early return');
    refused(advancePlan({
        components: [
            {
                ...feeComponent('rent', 'rent', undefined),
                timing: advance,
                occurrence: { kind: 'oneOff', at: 'serviceStart' },
            },
        ],
    }), /one-off fee has no billing timing/, 'advance on a one-off');
    for (const source of ['none', 'meter'])
        refused(advancePlan({ source }), /interval or service-use source/, 'advance without a cycle source: ' + source);
    refused(advancePlan({
        slots: ['rent', 'fuel'],
        components: [
            feeComponent('rent', 'rent', advance),
            feeComponent('fuel', 'fuel', {
                when: 'arrears',
                earlyEnd: 'keepPaidPeriod',
            }),
        ],
    }), /early-end rule applies only to an advance component/, 'an early-end rule on an arrears component');
    // A meter declares no timing at all.
    const meterPlan = advancePlan({
        slots: ['rent', 'rate', 'included'],
        components: [
            feeComponent('rent', 'rent', advance),
            {
                id: 'overage',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                streamId: 'copies',
                unit: 'copy',
                overageRate: 'rate',
                timing: advance,
                allowanceBasis: { kind: 'perCycle', quantity: 'included' },
            },
        ],
    });
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(meterPlan).success, false);
    // A stated arrears time component beside an advance fee is admitted.
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(advancePlan({
        slots: ['rent', 'd'],
        components: [
            feeComponent('rent', 'rent', advance),
            {
                ...timePlan({}, { day: 'd' }).components[0],
                timing: { when: 'arrears' },
            },
        ],
    })).success, true);
});
(0, node_test_1.default)('Billing ruling 11: an arrears fee refuses earlyEnd', () => {
    const plan = advancePlan({
        components: [feeComponent('rent', 'rent', { when: 'arrears' })],
    });
    strict_1.default.doesNotThrow(() => (0, terms_js_1.compileRatePlan)(plan));
    strict_1.default.throws(() => (0, terms_js_1.compileRatePlan)({
        ...plan,
        components: [
            feeComponent('rent', 'rent', {
                when: 'arrears',
                earlyEnd: 'keepPaidPeriod',
            }),
        ],
    }), /early-end rule applies only to an advance component/);
});
(0, node_test_1.default)('B2: advance on service use requires a declared early return', () => {
    // Without one, service use holds the service open to the agreed end, so
    // an advance fee would keep opening whole cycles after the return (agreed
    // Jun 10 to Aug 31, returned Jul 12: August 300.00 with no commitment).
    const use = advancePlan({ source: 'use' });
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(use).success, true);
    const withoutRule = { ...use.bindings.arrearsSource };
    delete withoutRule.earlyReturn;
    for (const [reason, arrearsSource] of [
        ['an evidence source with no early return', withoutRule],
        [
            'the persisted Booking source',
            { kind: 'bookingActuals', queryId: 'usage', slotId: subject },
        ],
    ]) {
        const parsed = billing_js_1.BillingPlanSchema.safeParse({
            ...use,
            bindings: { ...use.bindings, arrearsSource },
        });
        strict_1.default.equal(parsed.success, false, reason);
        strict_1.default.match(JSON.stringify(parsed.error?.issues), /requires a declared early return/, reason);
    }
});
(0, node_test_1.default)('B2: timing selects calculation v5 and the timing reader; plans without it keep their bytes', () => {
    const timed = advancePlan();
    const untimed = advancePlan({
        components: [feeComponent('rent', 'rent', undefined)],
    });
    strict_1.default.equal((0, billing_js_1.hasBillingTiming)(timed), true);
    strict_1.default.equal((0, billing_js_1.hasBillingTiming)(untimed), false);
    // No timing key is added by normalization, so the digest is unchanged.
    strict_1.default.equal('timing' in (0, terms_js_1.compileRatePlan)(untimed).plan.components[0], false);
    strict_1.default.deepEqual((0, billing_js_1.billingReleaseTerms)([timed]), {
        agreed: true,
        calculation: billing_js_1.BILLING_TIMING_CALCULATION,
        floor: billing_js_1.BILLING_TIMING_READER,
    });
    strict_1.default.deepEqual((0, billing_js_1.billingReleaseTerms)([untimed]), {
        agreed: true,
        calculation: billing_js_1.BILLING_CYCLE_CALCULATION,
        floor: billing_js_1.BILLING_ARREARS_READER,
    });
    // The previous reader refuses a v5 plan by name.
    const payload = {
        billingPlans: [timed],
        billingCalculationVersion: billing_js_1.BILLING_TIMING_CALCULATION,
    };
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([timed], payload, billing_js_1.BILLING_TIMING_READER), false);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([timed], payload, billing_js_1.BILLING_RULES_READER), true);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([timed], { ...payload, billingCalculationVersion: billing_js_1.BILLING_RULES_CALCULATION }, billing_js_1.BILLING_TIMING_READER), true);
    // A timed plan is never rated under v4, and an untimed plan never under v5.
    const plan = (0, terms_js_1.compileRatePlan)(timed).plan;
    const review = (0, arrears_js_1.reviewArrearsCharges)(plan, e1Evidence(timed, july));
    strict_1.default.equal(review.status, 'due');
    strict_1.default.throws(() => (0, quote_js_1.replayBillingQuote)({
        ...review.quote,
        algorithm: billing_js_1.BILLING_RULES_CALCULATION,
    }), /calculation v5/);
    const untimedReview = (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(untimed).plan, e1Evidence(untimed, july));
    strict_1.default.equal(untimedReview.status, 'due');
    strict_1.default.equal(untimedReview.quote.algorithm, billing_js_1.BILLING_CYCLE_CALCULATION);
    strict_1.default.equal('advance' in untimedReview, false);
    strict_1.default.throws(() => (0, quote_js_1.replayBillingQuote)({
        ...untimedReview.quote,
        algorithm: billing_js_1.BILLING_TIMING_CALCULATION,
    }), /calculation v5/);
    // An advance fee is rated only in a cycle review with its agreed end.
    strict_1.default.throws(() => (0, quote_js_1.quoteBillingService)(timed, e1Evidence(timed, july)), /cycle review and its agreed end/);
    strict_1.default.throws(() => (0, quote_js_1.quoteBillingCycle)(plan, e1Evidence(timed, july), july), /cycle review and its agreed end/);
});
// ---- BILLING-1 slice 3a-ii-b: the minimum charge from the agreed start ----
// Measured before s3a-ii-b under Node 22.22.2 (zone data 2025c): later slices
// must leave a v4 quote and a slice-a v5 review byte for byte.
// TIME-ZONE-DATA-1: the quotes record their zone data, now 2026f; the
// goldens compare the bytes with that label put back (billing-zone-data-label).
(0, node_test_1.default)('s3a-ii-b leaves v4 quotes and slice-a v5 reviews byte for byte', () => {
    const v4 = timePlan({
        combination: { rule: 'ladder', capAtNextTier: false },
    });
    const quote = (0, quote_js_1.quoteBillingService)(v4, evidence(v4, 10, daily20weekly100));
    strict_1.default.equal((0, billing_zone_data_label_js_1.quoteUnder2025c)(quote).resultDigest, '4c1e4ae3e8c4b6ce334fc885e3425ce696a62a5be530913b969391bdc37f1918');
    const agreed = (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(advancePlan()).plan, e1Evidence(advancePlan(), july));
    strict_1.default.ok(agreed.status === 'due');
    strict_1.default.equal((0, billing_zone_data_label_js_1.quoteUnder2025c)(agreed.quote).resultDigest, '99c2bbca94fd3ce269e7a183f3d96bf28c07e032a57a1bc3f2cedcfafcf69544');
    const late = useReview('2027-08-05T06:00:00.000Z');
    strict_1.default.ok(late.status === 'due');
    strict_1.default.equal((0, billing_zone_data_label_js_1.reviewUnder2025c)(late).quoteDigest, 'b8c37a9a8f8e7bf7cb64d0d1070673c3bd917fe933ce29d40f1e4f56babb3fa1');
});
// E2: CAD 30 a day, minimum duration 7 days per enrollment, actualEnd, booked
// seven days, returned on day three: the minimum is owed at the return.
function e2Plan() {
    return {
        ...timePlan({
            minimumDuration: { period: 'day', count: 7 },
            timing: { when: 'arrears' },
        }, { day: 'd' }),
        bindings: boundHire({ bill: 'actualEnd' }).bindings,
    };
}
function e2Review(pickupDay, returnedDay = 3, lost) {
    const planInput = e2Plan();
    const plan = (0, terms_js_1.compileRatePlan)(planInput).plan;
    const result = (0, arrears_js_1.reviewArrearsCharges)(plan, {
        ...hireEvidence(planInput, returnedDay, 7),
        ...(lost && { noMinimum: lost }),
    }, {
        snapshot: useSnapshot(returnedDay, returnedDay, pickupDay),
        subjectId: subject,
        owner,
        earlyReturn: {
            bill: 'actualEnd',
            ...(lost && { minimumTerm: { period: 'day', count: 14 } }),
        },
    });
    strict_1.default.ok(result.status === 'due');
    strict_1.default.equal(result.quote.algorithm, billing_js_1.BILLING_TIMING_CALCULATION);
    return [
        result.cycle.end,
        ...result.quote.lines.map((l) => l.differenceCents),
    ];
}
(0, node_test_1.default)('B2 minimum: a time minimum is a minimum charge from the agreed start (E2)', () => {
    // Due on day three (v4's early-return minimumTerm made it due on day seven).
    strict_1.default.deepEqual(e2Review(0), [roll(3), '21000']);
    // A late pickup does not move the minimum: picked up day one, still 210.00.
    strict_1.default.deepEqual(e2Review(1), [roll(3), '21000']);
    // Kept past the minimum, the time earned is billed.
    strict_1.default.deepEqual(e2Review(0, 9), [roll(9), '27000']);
});
(0, node_test_1.default)('LOST-UNIT-1B: no minimum of a rule runs past a loss', () => {
    // Three days at 30.00: neither the seven days of the price nor the fourteen
    // of the early return bind, and the charge is due on the day of the loss.
    strict_1.default.deepEqual(e2Review(0, 3, true), [roll(3), '9000']);
    strict_1.default.deepEqual(e2Review(0, 9, true), [roll(9), '27000']);
    // The least amount of a rule goes the same way.
    const least = timePlan({ minimumMoney: 'm' }, { day: 'd' });
    least.slots.push({ id: 'm', kind: 'money', currency: 'CAD', scale: 2 });
    const of = (lost) => {
        const quote = (0, quote_js_1.quoteBillingService)(least, {
            ...evidence(least, 2, { d: '30', m: '500' }),
            ...(lost && { noMinimum: true }),
        });
        return quote.lines.map((line) => line.differenceCents);
    };
    strict_1.default.deepEqual([of(false), of(true)], [['50000'], ['6000']]);
});
// E1m: E1 with a three-month minimum term (ends Sep 10).
const threeMonths = { period: 'month', count: 3 };
const september = '2027-09-01T06:00:00.000Z', termEnds = '2027-09-10T06:00:00.000Z';
function termFee(timing, term = threeMonths) {
    return {
        ...feeComponent('rent', 'rent', timing),
        ...(term && { minimumTerm: term }),
    };
}
(0, node_test_1.default)('B2 minimum: a fixed minimum term bills to the term end at an early end (E1m)', () => {
    const planInput = advancePlan({
        source: 'use',
        components: [termFee(advance)],
    });
    // Returned Jul 12: August 300.00 and Sep 1-10 90.00 fall due at the return.
    // Total 900.00 = 3 x 300.
    const e1m = [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['rent', august, '30000'],
        ['rent', september, '9000'],
    ];
    for (const asOf of ['2027-07-12T19:00:00.000Z', '2027-09-15T06:00:00.000Z'])
        strict_1.default.deepEqual(reviewLines(useReview(asOf, e1Return, asOf, planInput)), e1m);
    const review = useReview('2027-07-12T19:00:00.000Z', e1Return, undefined, planInput);
    strict_1.default.ok(review.status === 'due');
    strict_1.default.deepEqual(review.advance?.at(-1), {
        componentId: 'rent',
        start: september,
        end: termEnds,
    });
    // While the equipment is out the term holds nothing back.
    strict_1.default.deepEqual(reviewLines(useReview('2027-07-05T06:00:00.000Z', null, undefined, planInput)), e1m.slice(0, 2));
    // Returned after the term end, the term is spent: cycles open as before.
    strict_1.default.deepEqual(reviewLines(useReview('2027-09-25T06:00:00.000Z', '2027-09-20T06:00:00.000Z', undefined, planInput)), [...e1m.slice(0, 3), ['rent', september, '30000']]);
    // On an agreed interval the record's end is the service end: agreed to
    // Jul 12, the term still bills to Sep 10.
    const agreedInput = advancePlan({ components: [termFee(advance)] });
    strict_1.default.deepEqual(reviewLines((0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(agreedInput).plan, e1Evidence(agreedInput, '2027-07-12T19:00:00.000Z', e1Return))), e1m);
});
(0, node_test_1.default)('B2 minimum: an arrears fee with a minimum term bills to the term end in its final review', () => {
    const planInput = advancePlan({ components: [termFee({ when: 'arrears' })] });
    const plan = (0, terms_js_1.compileRatePlan)(planInput).plan;
    const review = (periodStart) => reviewLines((0, arrears_js_1.reviewArrearsCharges)(plan, {
        ...e1Evidence(planInput, '2027-07-13T06:00:00.000Z', e1Return),
        periodStart,
    }));
    // The June cycle's review: the service has not ended within it.
    strict_1.default.deepEqual(review(e1Start), [['rent', e1Start, '21000']]);
    // The final review reaches the service end: July whole, August, Sep 1-10.
    strict_1.default.deepEqual(review(july), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['rent', august, '30000'],
        ['rent', september, '9000'],
    ]);
});
(0, node_test_1.default)('B2 minimum: refusals and the pricing reader', () => {
    const refused = (planInput, message, reason) => {
        const parsed = billing_js_1.BillingPlanSchema.safeParse(planInput);
        strict_1.default.equal(parsed.success, false, reason);
        strict_1.default.match(JSON.stringify(parsed.error?.issues), message, reason);
    };
    refused(advancePlan({
        components: [
            {
                ...termFee(advance),
                timing: undefined,
                occurrence: { kind: 'oneOff', at: 'serviceStart' },
            },
        ],
    }), /one-off fee has no minimum term/, 'a minimum term on a one-off');
    const use = advancePlan({
        source: 'use',
        components: [termFee(advance)],
    });
    refused({
        ...use,
        bindings: {
            ...use.bindings,
            arrearsSource: {
                ...use.bindings.arrearsSource,
                earlyReturn: { bill: 'actualEnd', minimumTerm: threeMonths },
            },
        },
    }, /one minimum term form/, 'both minimum term forms');
    // Any v5 key requires stated timing, not only a timing key.
    const unstated = {
        ...feeComponent('rent', 'rent', undefined),
        minimumTerm: threeMonths,
    };
    refused(advancePlan({ components: [unstated] }), /states it on every component/, 'a minimum term with no stated timing');
    // A minimum duration that can never fit its pricing window refuses under v5
    // (a v4 plan keeps parsing: its reviews refuse at rating, as before).
    const longMinimum = timePlan({ minimumDuration: { period: 'week', count: 2 } }, { day: 'd' });
    const weekly = { ...longMinimum, pricingWindow: 'week' };
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(weekly).success, true);
    refused({
        ...weekly,
        components: [{ ...weekly.components[0], timing: { when: 'arrears' } }],
    }, /can never fit its pricing window/, 'a two-week minimum in a weekly window');
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse({
        ...longMinimum,
        components: [
            { ...longMinimum.components[0], timing: { when: 'arrears' } },
        ],
    }).success, true, 'two weeks fit a month window');
    // The term selects calculation v5 and its own reader: rung 56 (timing only)
    // refuses it by name.
    const termed = advancePlan({ components: [termFee(advance)] });
    strict_1.default.equal((0, billing_js_1.hasBillingPricing)(termed), true);
    strict_1.default.equal((0, billing_js_1.hasBillingPricing)(advancePlan()), false);
    strict_1.default.deepEqual((0, billing_js_1.billingReleaseTerms)([termed]), {
        agreed: true,
        calculation: billing_js_1.BILLING_TIMING_CALCULATION,
        floor: billing_js_1.BILLING_PRICING_READER,
    });
    const payload = {
        billingPlans: [termed],
        billingCalculationVersion: billing_js_1.BILLING_TIMING_CALCULATION,
    };
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([termed], payload, billing_js_1.BILLING_PRICING_READER), false);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([termed], payload, billing_js_1.BILLING_TIMING_READER), true);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)(undefined, {}, billing_js_1.BILLING_PRICING_READER), true);
});
(0, node_test_1.default)('B2 minimum: the early-return term form charges exactly the term too (slice-a correction)', () => {
    // Ruling 2026-11-28: a minimum term charges exactly the term from the agreed
    // start, prorated, never more. Slice a billed September whole (1110.00)
    // because the held service end opened it on the open-ended agreed interval.
    // A cycle that opens after the return is rated on the committed interval.
    const planInput = advancePlan({ source: 'use' });
    const earlyReturn = { bill: 'actualEnd', minimumTerm: threeMonths };
    planInput.bindings.arrearsSource.earlyReturn = earlyReturn;
    const plan = (0, terms_js_1.compileRatePlan)(planInput).plan;
    const review = (asOf) => reviewLines((0, arrears_js_1.reviewArrearsCharges)(plan, { ...e1Evidence(planInput, asOf), bands: [] }, {
        snapshot: e1Snapshot(e1Return, asOf),
        subjectId: subject,
        owner,
        earlyReturn,
    }));
    // Same facts as E1m: 210 + 300 + 300 + 90 = 900.00 once the term has run.
    strict_1.default.deepEqual(review('2027-09-15T06:00:00.000Z'), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['rent', august, '30000'],
        ['rent', september, '9000'],
    ]);
    // This form keeps its timing: held cycles fall due as they open.
    strict_1.default.deepEqual(review('2027-07-12T19:00:00.000Z'), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
    ]);
});
// ---- BILLING-1 slice 3a-ii-b: percent discounts (B13) and percentage components ----
const off = { kind: 'percent', rate: 'off', reason: 'loyalty' };
const arrearsTiming = { when: 'arrears' };
function slotList(money, percent) {
    return [
        ...money.map((id) => ({ id, kind: 'money', currency: 'CAD', scale: 2 })),
        ...percent.map((id) => ({ id, kind: 'percentage', scale: 2 })),
    ];
}
// E3: CAD 30 a day or 100 a week, four-week window, cap 240, 10% off.
function e3Plan(extra = [], percent = ['off']) {
    const base = timePlan({ cap: 'cap', discount: off, timing: arrearsTiming });
    return {
        ...base,
        pricingWindow: 'fourWeek',
        slots: slotList(['d', 'w', 'cap'], percent),
        components: [...base.components, ...extra],
    };
}
const e3Values = { d: '30', w: '100', cap: '240', off: '10' };
function quoteLines(planInput, days, values) {
    const quote = (0, quote_js_1.quoteBillingService)(planInput, evidence(planInput, days, values));
    strict_1.default.equal(quote.algorithm, billing_js_1.BILLING_TIMING_CALCULATION);
    strict_1.default.equal((0, quote_js_1.replayBillingQuote)(quote).resultDigest, quote.resultDigest);
    return quote.lines;
}
(0, node_test_1.default)('B13: a percent discount applies after the minimum and the cap (E3)', () => {
    const [day7] = quoteLines(e3Plan(), 7, e3Values);
    strict_1.default.equal(day7.differenceCents, '9000');
    strict_1.default.deepEqual(day7.discount, {
        kind: 'percent',
        reason: 'loyalty',
        grossExact: '100',
        discountExact: '10',
        grossCents: '10000',
        discountCents: '1000',
    });
    // Day 20: best cover 300, capped 240, 10% off: 216.00 (126.00 after the 90.00).
    const [day20] = quoteLines(e3Plan(), 20, e3Values);
    strict_1.default.equal(day20.differenceCents, '21600');
    strict_1.default.equal(day20.discount?.grossCents, '24000');
    strict_1.default.equal(day20.discount?.discountCents, '2400');
    // Each window's rate is evidence in the derivation.
    strict_1.default.equal(day20.derivation[0].discountRate, '10');
    // The cover is chosen on undiscounted prices: the same blocks either way.
    const plain = quoteLines(e3Plan(), 20, { ...e3Values, off: '0' })[0];
    strict_1.default.deepEqual(plain.derivation[0].blocks, day20.derivation[0].blocks);
    strict_1.default.equal(plain.differenceCents, '24000');
});
(0, node_test_1.default)('B13: the enrollment minimum is discounted at the first window rate, then x quantity (E4)', () => {
    // Minimum seven days at 30, three days active: floor 210.00, 10% off 189.00.
    const floor = timePlan({
        minimumDuration: { period: 'day', count: 7 },
        discount: off,
        timing: arrearsTiming,
    }, { day: 'd' });
    const floorPlan = { ...floor, slots: slotList(['d'], ['off']) };
    const [line] = quoteLines(floorPlan, 3, { d: '30', off: '10' });
    strict_1.default.equal(line.differenceCents, '18900');
    strict_1.default.equal(line.discount?.grossCents, '21000');
    // E4: ladder at 20 a day or 100 a week, ten days (160), quantity 2, 15% off.
    const ladder = timePlan({
        combination: { rule: 'ladder', capAtNextTier: false },
        discount: off,
        timing: arrearsTiming,
    });
    const ladderPlan = { ...ladder, slots: slotList(['d', 'w'], ['off']) };
    const quote = (0, quote_js_1.quoteBillingService)(ladderPlan, evidence(ladderPlan, 10, { d: '20', w: '100', off: '15' }, '2'));
    strict_1.default.equal(quote.lines[0].differenceCents, '27200');
    strict_1.default.equal(quote.lines[0].discount?.discountCents, '4800');
});
(0, node_test_1.default)('B13: a fixed fee is discounted per occurrence, with its rate and version', () => {
    const planInput = advancePlan({
        slots: ['rent'],
        components: [{ ...feeComponent('rent', 'rent', advance), discount: off }],
    });
    planInput.slots = slotList(['rent'], ['off']);
    const lines = (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(planInput).plan, e1Evidence(planInput, july, null, { rent: '300', off: '10' }));
    strict_1.default.ok(lines.status === 'due');
    strict_1.default.deepEqual(lines.quote.lines.map((l) => [
        l.differenceCents,
        l.discount?.discountCents,
        l.discount?.rate,
    ]), [
        ['18900', '2100', '10'],
        ['27000', '3000', '10'],
    ]);
});
(0, node_test_1.default)('B13: a percentage above 100 refuses in every table, overrides included', () => {
    const planInput = e3Plan();
    strict_1.default.throws(() => quoteLines(planInput, 7, { ...e3Values, off: '100.01' }), /percentage above 100/);
    const ev = evidence(planInput, 7, e3Values);
    ev.tables.push({
        ...ev.tables[0],
        version: 'override',
        selector: { kind: 'customer', customerId: 'c1' },
        values: { ...e3Values, off: '150' },
    });
    strict_1.default.throws(() => (0, quote_js_1.quoteBillingService)(planInput, ev), /percentage above 100/);
    // 100 is a whole discount: a 0.00 line that keeps its evidence.
    const [free] = quoteLines(planInput, 7, { ...e3Values, off: '100' });
    strict_1.default.equal(free.differenceCents, '0');
    strict_1.default.equal(free.discount?.discountCents, '10000');
});
// E5: a 12% damage waiver on E3's time line.
function waiver(stage) {
    return {
        kind: 'percentage',
        id: 'waiver',
        taxClassification: 'untaxed',
        stage: 'afterCapBeforeTax',
        rate: 'waiver',
        base: { componentId: 'time', stage },
    };
}
(0, node_test_1.default)('B13: a percentage component rates its base at the named stage (E5)', () => {
    const values = { ...e3Values, waiver: '12' };
    const at = (stage, days) => quoteLines(e3Plan([waiver(stage)], ['off', 'waiver']), days, values).map((l) => [l.componentId, l.occurrence, l.differenceCents]);
    const pct = JSON.stringify(['pct', JSON.stringify(['time', 'band'])]);
    strict_1.default.deepEqual(at('net', 20), [
        ['time', JSON.stringify(['time', 'band']), '21600'],
        ['waiver', pct, '2592'],
    ]);
    strict_1.default.deepEqual(at('gross', 20)[1], ['waiver', pct, '2880']);
    // Split as E3: 10.80 after day 7, then 15.12.
    strict_1.default.deepEqual(at('net', 7)[1], ['waiver', pct, '1080']);
});
(0, node_test_1.default)('B13: a percentage component mirrors each fee occurrence and its timing', () => {
    const planInput = advancePlan({
        components: [
            feeComponent('rent', 'rent', advance),
            { ...waiver('gross'), base: { componentId: 'rent', stage: 'gross' } },
        ],
    });
    planInput.slots = slotList(['rent'], ['waiver']);
    const review = (asOf) => reviewLines((0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(planInput).plan, e1Evidence(planInput, asOf, null, { rent: '300', waiver: '12' })));
    // Billed in advance with its base, before any cycle closes.
    strict_1.default.deepEqual(review(e1Start), [
        ['rent', e1Start, '21000'],
        ['waiver', e1Start, '2520'],
    ]);
    strict_1.default.deepEqual(review(july).slice(2), [
        ['waiver', e1Start, '2520'],
        ['waiver', july, '3600'],
    ]);
});
(0, node_test_1.default)('B13: discount and percentage refusals, and the pricing reader', () => {
    const refused = (planInput, message, reason) => {
        const parsed = billing_js_1.BillingPlanSchema.safeParse(planInput);
        strict_1.default.equal(parsed.success, false, reason);
        strict_1.default.match(JSON.stringify(parsed.error?.issues), message, reason);
    };
    refused({ ...e3Plan(), slots: slotList(['d', 'w', 'cap', 'off'], []) }, /Incompatible billing slot off/, 'a discount rate on a money slot');
    refused({
        ...e3Plan([waiver('net')], ['off']),
        slots: slotList(['d', 'w', 'cap', 'waiver'], ['off']),
    }, /Incompatible billing slot waiver/, 'a percentage rate on a money slot');
    for (const [componentId, reason] of [
        ['missing', 'an unknown base'],
        ['waiver', 'itself as its base'],
    ])
        refused(e3Plan([{ ...waiver('net'), base: { componentId, stage: 'net' } }], ['off', 'waiver']), /one non-percentage component as its base/, reason);
    refused(e3Plan([
        waiver('net'),
        {
            ...waiver('net'),
            id: 'second',
            base: { componentId: 'waiver', stage: 'net' },
        },
    ], ['off', 'waiver']), /one non-percentage component as its base/, 'another percentage as its base');
    for (const [key, value] of [
        ['discount', off],
        ['timing', arrearsTiming],
        ['base', [{ componentId: 'time', stage: 'net' }]],
    ])
        strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(e3Plan([{ ...waiver('net'), [key]: value }], ['off', 'waiver'])).success, false, 'a percentage component with ' + key);
    // A discount is a v5 key: it requires stated timing.
    const untimed = e3Plan();
    untimed.components = [{ ...untimed.components[0], timing: undefined }];
    refused(untimed, /states it on every component/, 'a discount with no stated timing');
    strict_1.default.equal((0, billing_js_1.hasBillingPricing)(e3Plan()), true);
    strict_1.default.deepEqual((0, billing_js_1.billingReleaseTerms)([e3Plan()]).floor, billing_js_1.BILLING_PRICING_READER);
    // Plans without a discount keep the key absent (digest stability).
    strict_1.default.equal('discount' in (0, terms_js_1.compileRatePlan)(advancePlan()).plan.components[0], false);
});
(0, node_test_1.default)('B13: a meter discounts its overage, never its allowance; a one-off is discounted once', () => {
    const planInput = {
        schemaVersion: 'v6',
        id: 'usage',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'anniversary', months: 1 },
        slots: [
            { id: 'rate', kind: 'money', currency: 'CAD', scale: 2 },
            { id: 'included', kind: 'quantity', unit: 'copy', scale: 2 },
            { id: 'off', kind: 'percentage', scale: 2 },
        ],
        components: [
            {
                id: 'overage',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                streamId: 'copies',
                unit: 'copy',
                overageRate: 'rate',
                discount: off,
                allowanceBasis: { kind: 'perCycle', quantity: 'included' },
            },
        ],
    };
    const meter = (0, terms_js_1.compileRatePlan)(planInput).plan;
    const review = (0, arrears_js_1.reviewArrearsCharges)(meter, {
        ...evidence(planInput, 31, { rate: '2', included: '10', off: '10' }),
        basis: 'usageOnly',
        bands: [],
        serviceEnd: null,
        asOf: roll(40),
        periodMeter: {
            streamId: 'copies',
            unit: 'copy',
            opening: { at: start, reading: '100' },
            closing: { at: '2025-02-28T16:00:00.000Z', reading: '120' },
        },
    });
    strict_1.default.ok(review.status === 'due');
    strict_1.default.equal(review.quote.algorithm, billing_js_1.BILLING_TIMING_CALCULATION);
    const [line] = review.quote.lines;
    // 20 copies, 10 included at full allowance, 10 x 2.00 = 20.00, 10% off.
    strict_1.default.equal(line.differenceCents, '1800');
    strict_1.default.equal(line.discount?.grossCents, '2000');
    strict_1.default.equal(line.derivation[0].allowance, '10');
    // A one-off set-up fee of 25.00 at 10% off: 22.50, once.
    const oneOff = advancePlan({
        components: [
            feeComponent('rent', 'rent', advance),
            {
                kind: 'fixed',
                id: 'setup',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                amount: 'setup',
                discount: off,
                occurrence: { kind: 'oneOff', at: 'serviceStart' },
            },
        ],
    });
    oneOff.slots = slotList(['rent', 'setup'], ['off']);
    const lines = (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(oneOff).plan, e1Evidence(oneOff, '2027-07-15T06:00:00.000Z', null, {
        rent: '300',
        setup: '25',
        off: '10',
    }));
    strict_1.default.ok(lines.status === 'due');
    strict_1.default.deepEqual(lines.quote.lines
        .filter((l) => l.componentId === 'setup')
        .map((l) => [l.differenceCents, l.discount?.discountCents]), [['2250', '250']]);
});
(0, node_test_1.default)('B2 minimum: a term never bills a partly held cycle whole (feeProration none refuses)', () => {
    const refused = (planInput, reason) => {
        const parsed = billing_js_1.BillingPlanSchema.safeParse(planInput);
        strict_1.default.equal(parsed.success, false, reason);
        strict_1.default.match(JSON.stringify(parsed.error?.issues), /minimum term prorates its last cycle/, reason);
    };
    const whole = (fee) => ({
        ...fee,
        occurrence: {
            ...fee.occurrence,
            feeProration: 'none',
        },
    });
    refused(advancePlan({ source: 'use', components: [whole(termFee(advance))] }), 'a fee term with feeProration none');
    const use = advancePlan({
        source: 'use',
        components: [whole(feeComponent('rent', 'rent', advance))],
    });
    use.bindings.arrearsSource.earlyReturn = {
        bill: 'actualEnd',
        minimumTerm: threeMonths,
    };
    refused(use, 'the early-return term on an advance fee with feeProration none');
});
(0, node_test_1.default)('B2 minimum: a fee term still binds on cycles opening between the return and a held agreed end (review finding 1)', () => {
    // E1m with earlyReturn agreedEnd and an agreed end of Aug 20: returned
    // Jul 12, the service is held to Aug 20, so August opens after the return
    // and must still owe the term (300.00, not 183.87). Total 900.00.
    const planInput = advancePlan({
        source: 'use',
        components: [termFee(advance)],
    });
    const earlyReturn = { bill: 'agreedEnd' };
    planInput.bindings.arrearsSource.earlyReturn = earlyReturn;
    const asOf = '2027-09-15T06:00:00.000Z';
    const lines = reviewLines((0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(planInput).plan, {
        ...e1Evidence(planInput, asOf, '2027-08-20T06:00:00.000Z'),
        bands: [],
    }, {
        snapshot: e1Snapshot(e1Return, asOf),
        subjectId: subject,
        owner,
        earlyReturn,
    }));
    strict_1.default.deepEqual(lines, [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['rent', august, '30000'],
        ['rent', september, '9000'],
    ]);
});
(0, node_test_1.default)('B2: a use leg cannot carry the reserved committed identity (review finding 2)', () => {
    const snapshot = e1Snapshot(e1Return, '2027-09-15T06:00:00.000Z');
    const engagement = snapshot.engagements[0];
    const forged = {
        ...snapshot,
        engagements: [
            {
                ...engagement,
                legs: engagement.legs.map((leg) => ({
                    ...leg,
                    id: JSON.stringify(['committed', engagement.id]),
                })),
            },
        ],
    };
    strict_1.default.throws(() => (0, service_use_js_1.serviceUseCoverage)({ snapshot: forged, subjectId: subject, owner }, 'each', '2027-09-15T06:00:00.000Z', e1Return), /reserved identity/);
});
(0, node_test_1.default)('B2 minimum: a term never shrinks a cycle already opened and billed (ruled 2026-11-28)', () => {
    // Returned Sep 5, inside the term's last cycle: September opened on Sep 1
    // and keepPaidPeriod keeps it whole, with or without the term. 1110.00.
    const asOf = '2027-09-15T06:00:00.000Z';
    const returned = '2027-09-05T06:00:00.000Z';
    const whole = [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['rent', august, '30000'],
        ['rent', september, '30000'],
    ];
    for (const components of [[termFee(advance)], undefined])
        strict_1.default.deepEqual(reviewLines(useReview(asOf, returned, undefined, advancePlan({ source: 'use', ...(components && { components }) }))), whole);
});
// ---- BILLING-1 slice 3a-ii-c: time billed in advance (e) ----
(0, node_test_1.default)('s3a-ii-c leaves s3a-ii-b discount, percentage and term reviews byte for byte', () => {
    const planInput = e3Plan([waiver('net')], ['off', 'waiver']);
    const quote = (0, quote_js_1.quoteBillingService)(planInput, evidence(planInput, 20, { ...e3Values, waiver: '12' }));
    strict_1.default.equal((0, billing_zone_data_label_js_1.quoteUnder2025c)(quote).resultDigest, 'ea93db595e65462efe71298fdf137cdde3e497059cbada1c38c29cc5988cb588');
    const e1m = useReview('2027-09-15T06:00:00.000Z', e1Return, undefined, advancePlan({ source: 'use', components: [termFee(advance)] }));
    strict_1.default.ok(e1m.status === 'due');
    strict_1.default.equal((0, billing_zone_data_label_js_1.reviewUnder2025c)(e1m).quoteDigest, '3f41f964a27f5d0a42ab9a8ba5ee3d453fc772eb3c9b2a4ca45b723a33119988');
});
// E6: CAD 30 a day, weekly invoices (fixedDays 7), time in advance, agreed
// ten days from Jun 10 2027.
const e6Day = (n) => new Date(Date.parse(e1Start) + day * n).toISOString();
function e6Plan(source = 'agreed', earlyReturn = { bill: 'actualEnd' }) {
    const planInput = advancePlan({
        source,
        slots: ['d'],
        components: [
            { ...timePlan({}, { day: 'd' }).components[0], timing: advance },
        ],
    });
    planInput.schedule = { kind: 'fixedDays', days: 7 };
    if (source === 'use')
        planInput.bindings.arrearsSource.earlyReturn = earlyReturn;
    return planInput;
}
function e6Agreed(asOf, periodStart = 0, agreedDays = 10) {
    const planInput = e6Plan();
    return reviewLines((0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(planInput).plan, {
        ...e1Evidence(planInput, e6Day(asOf), agreedDays === null ? null : e6Day(agreedDays), { d: '30' }),
        periodStart: e6Day(periodStart),
    }));
}
function e6Use(asOf, returned, options = {}) {
    const { periodStart = 0, agreedDays = 10 } = options;
    const earlyReturn = options.earlyReturn ?? { bill: 'actualEnd' };
    const planInput = e6Plan('use', earlyReturn);
    return reviewLines((0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(planInput).plan, {
        ...e1Evidence(planInput, e6Day(asOf), agreedDays === null ? null : e6Day(agreedDays), { d: '30' }),
        periodStart: e6Day(periodStart),
        bands: [],
    }, {
        snapshot: e1Snapshot(returned === null ? null : e6Day(returned), e6Day(asOf)),
        subjectId: subject,
        owner,
        earlyReturn: earlyReturn,
    }));
}
const timeLine = (cents, start = e1Start) => [['time', start, cents]];
(0, node_test_1.default)('B2 time: rent billed in advance per invoice period on the agreed interval (E6)', () => {
    // Day 0: the first week, 210.00, before any cycle closes.
    strict_1.default.deepEqual(e6Agreed(0), timeLine('21000'));
    // Day 7: the second cycle opens and the agreement ends on day 10: 300.00
    // cumulative (+90.00).
    strict_1.default.deepEqual(e6Agreed(7), timeLine('30000'));
    // An open-ended agreement bills each whole next cycle.
    strict_1.default.deepEqual(e6Agreed(7, 0, null), timeLine('42000'));
});
(0, node_test_1.default)('B2 time: early return, keepPaidPeriod and the overrun over service use (E6)', () => {
    // Returned day 5 (actualEnd): the opened week stays 210.00 and the second
    // cycle never opens.
    strict_1.default.deepEqual(e6Use(6, 5), timeLine('21000'));
    strict_1.default.deepEqual(e6Use(20, 5), timeLine('21000'));
    // Returned day 12: the overrun past day 10 is billed on top, in arrears,
    // in the review that reaches the return: 12 days, 360.00.
    strict_1.default.deepEqual(e6Use(14, 12, { periodStart: 7 }), timeLine('36000', e6Day(7)));
    // While out, the first review owes the agreed weeks only.
    strict_1.default.deepEqual(e6Use(8, null), timeLine('30000'));
});
/** A hire agreed for sixty days and lost after some, reviewed two days later. */
function lostUse(planInput, lost) {
    const values = Object.fromEntries(planInput.slots.map(({ id }) => [
        id,
        { d: '25', least: '1000' }[id] ?? '900',
    ]));
    const review = (noMinimum) => {
        const result = (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(planInput).plan, {
            ...e1Evidence(planInput, e6Day(lost + 2), e6Day(60), values),
            bands: [],
            ...(noMinimum && { noMinimum }),
        }, {
            snapshot: e1Snapshot(e6Day(lost), e6Day(lost + 2)),
            subjectId: subject,
            owner,
            earlyReturn: { bill: 'actualEnd' },
        });
        strict_1.default.ok(result.status === 'due');
        return result.quote.lines.map(({ entitlementCents }) => entitlementCents);
    };
    return { returned: review(), lost: review(true) };
}
(0, node_test_1.default)('LOST-UNIT-1B: rent billed in advance stops at a loss, split as its rule splits a started period', () => {
    const cadence = { kind: 'fixedDays', days: 30 };
    const rent = feeComponent('rent', 'rent', advance);
    const ahead = {
        ...advancePlan({
            source: 'use',
            components: [
                { ...rent, occurrence: { ...rent.occurrence, cadence } },
            ],
        }),
        schedule: cadence,
    };
    // 900.00 for thirty days: a return keeps the paid period, a loss on day ten
    // owes 300.00.
    strict_1.default.deepEqual(lostUse(ahead, 10), {
        returned: ['90000'],
        lost: ['30000'],
    });
    // Of the second thirty days, ten: 900.00 and 300.00.
    strict_1.default.deepEqual(lostUse(ahead, 40), {
        returned: ['90000', '90000'],
        lost: ['90000', '30000'],
    });
    // Time by the day, a week ahead at 25.00: five days, not seven.
    strict_1.default.deepEqual(lostUse(e6Plan('use'), 5), {
        returned: ['17500'],
        lost: ['12500'],
    });
});
(0, node_test_1.default)('LOST-UNIT-1B: a minimum of a month that ended before the loss stays owed', () => {
    // 25.00 a day and at least 1,000.00 a month. June 10 to July 10 has thirty
    // days, 750.00; lost ten days into the second month.
    const plan = advancePlan({
        source: 'use',
        slots: ['d', 'least'],
        components: [
            {
                ...timePlan({}, { day: 'd' }).components[0],
                minimumMoney: 'least',
                minimumScope: 'perPricingWindow',
                timing: arrearsTiming,
            },
        ],
    });
    plan.schedule = { kind: 'onServiceEnd' };
    strict_1.default.deepEqual(lostUse(plan, 40), {
        returned: ['200000'],
        lost: ['125000'],
    });
    // Lost on the last day of a month: that month ended, and is owed whole.
    strict_1.default.deepEqual(lostUse(plan, 30).lost, ['100000']);
});
(0, node_test_1.default)('B2 time: a minimum term charges exactly the term, and never shrinks an opened cycle (time analogues of 900 / 1110)', () => {
    // Open-ended, early-return term 10 days, returned day 3: the service is held
    // to day 10. The held time falls due at the return (ruling 2026-11-28, as a
    // fee term falls due at the service end): 10 days, 300.00 on day 3. The
    // second cycle opens after the return and adds no floor: never 14 days.
    const term = { bill: 'actualEnd', minimumTerm: { period: 'day', count: 10 } };
    strict_1.default.deepEqual(e6Use(3, 3, { agreedDays: null, earlyReturn: term }), timeLine('30000'));
    strict_1.default.deepEqual(e6Use(10, 3, { periodStart: 7, agreedDays: null, earlyReturn: term }), timeLine('30000', e6Day(7)));
    // Returned day 8, inside the second cycle that opened on day 7: that cycle
    // is kept whole, with or without the term (14 days, 420.00).
    for (const earlyReturn of [term, { bill: 'actualEnd' }])
        strict_1.default.deepEqual(e6Use(15, 8, { periodStart: 7, agreedDays: null, earlyReturn }), timeLine('42000', e6Day(7)));
});
(0, node_test_1.default)('B2 time: refusals, one commercial quantity, and the advance-time reader', () => {
    // A billed-period allowance would earn on blocks not yet elapsed.
    const planInput = e6Plan();
    const withMeter = {
        ...planInput,
        slots: [
            { id: 'd', kind: 'money', currency: 'CAD', scale: 2 },
            { id: 'rate', kind: 'money', currency: 'CAD', scale: 2 },
            { id: 'q', kind: 'quantity', unit: 'copy', scale: 2 },
        ],
        components: [
            ...planInput.components,
            {
                id: 'overage',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                streamId: 'copies',
                unit: 'copy',
                overageRate: 'rate',
                allowanceBasis: {
                    kind: 'perBilledPeriod',
                    timeComponent: 'time',
                    quantities: { day: 'q' },
                },
            },
        ],
    };
    const parsed = billing_js_1.BillingPlanSchema.safeParse(withMeter);
    strict_1.default.equal(parsed.success, false);
    strict_1.default.match(JSON.stringify(parsed.error?.issues), /billed-period allowance cannot name advance time/);
    // A per-window minimum would charge a whole window on a window the floor
    // only touches (review note 2): refused beside advance time.
    const perWindow = billing_js_1.BillingPlanSchema.safeParse({
        ...planInput,
        components: [
            {
                ...planInput.components[0],
                minimumScope: 'perPricingWindow',
                minimumDuration: { period: 'day', count: 6 },
            },
        ],
    });
    strict_1.default.equal(perWindow.success, false);
    strict_1.default.match(JSON.stringify(perWindow.error?.issues), /Advance time takes an enrollment minimum/);
    // Several quantity bands would need an agreed quantity each: refused.
    const plan = (0, terms_js_1.compileRatePlan)(planInput).plan;
    const ev = e1Evidence(planInput, e6Day(1), e6Day(10), { d: '30' });
    ev.bands.push({
        ...ev.bands[0],
        id: 'second',
        intervals: [{ ...ev.bands[0].intervals[0], id: 'leg2' }],
    });
    strict_1.default.throws(() => (0, arrears_js_1.reviewArrearsCharges)(plan, ev), /Advance time requires one commercial quantity/);
    // Rung 57 refuses advance time by name; the plan takes reader 59.
    strict_1.default.equal((0, billing_js_1.hasBillingAdvanceTime)(planInput), true);
    strict_1.default.equal((0, billing_js_1.hasBillingAdvanceTime)(advancePlan()), false);
    strict_1.default.deepEqual((0, billing_js_1.billingReleaseTerms)([planInput]), {
        agreed: true,
        calculation: billing_js_1.BILLING_TIMING_CALCULATION,
        floor: billing_js_1.BILLING_ADVANCE_TIME_READER,
    });
    const payload = {
        billingPlans: [planInput],
        billingCalculationVersion: billing_js_1.BILLING_TIMING_CALCULATION,
    };
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([planInput], payload, billing_js_1.BILLING_ADVANCE_TIME_READER), false);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([planInput], payload, billing_js_1.BILLING_PRICING_READER), true);
});
(0, node_test_1.default)('B2: a band still in use keeps the agreed floor for later cycles (review note 3)', () => {
    // Two bands on the E1 fee: band A returned Jul 12 and held to Aug 10, band
    // B still in use to Aug 15. August must not be clipped to A's hold: it is
    // rated on agreed and actual coverage (Aug 1-15, 135.48), not 87.10.
    const planInput = advancePlan();
    const plan = (0, terms_js_1.compileRatePlan)(planInput).plan;
    const asOf = '2027-08-20T06:00:00.000Z';
    const ev = {
        ...e1Evidence(planInput, asOf, asOf),
        agreedEnd: '2027-07-25T06:00:00.000Z',
        bands: [
            {
                id: 'A',
                quantity: '1',
                intervals: [
                    { id: 'a', revision: '1', start: e1Start, end: e1Return },
                    {
                        id: (0, service_use_js_1.committedIntervalId)('A'),
                        revision: '1',
                        start: e1Return,
                        end: '2027-08-10T06:00:00.000Z',
                    },
                ],
            },
            {
                id: 'B',
                quantity: '1',
                intervals: [
                    {
                        id: 'b',
                        revision: '1',
                        start: e1Start,
                        end: '2027-08-15T06:00:00.000Z',
                    },
                ],
            },
        ],
    };
    strict_1.default.deepEqual(reviewLines((0, arrears_js_1.reviewArrearsCharges)(plan, ev)), [
        ['rent', e1Start, '21000'],
        ['rent', july, '30000'],
        ['rent', august, '13548'],
    ]);
});
// ---- BILLING-1 slice 3a-ii-c (f): amount discounts ----
function amountSeats(amountOff = true) {
    const base = seatPlan(true);
    return {
        ...base,
        slots: [
            ...base.slots,
            { id: 'off', kind: 'money', currency: 'CAD', scale: 2 },
        ],
        components: [
            {
                ...base.components[0],
                timing: { when: 'arrears' },
                ...(amountOff && {
                    discount: { kind: 'amount', amount: 'off', reason: 'promo' },
                }),
            },
        ],
    };
}
(0, node_test_1.default)('B13 amount: once per occurrence after quantity, clamped at zero (E4)', () => {
    const planInput = amountSeats();
    const quote = (off) => {
        const q = (0, quote_js_1.quoteBillingService)(planInput, evidence(planInput, 31, { fee: '15', off }, '5'));
        strict_1.default.equal(q.algorithm, billing_js_1.BILLING_TIMING_CALCULATION);
        strict_1.default.equal((0, quote_js_1.replayBillingQuote)(q).resultDigest, q.resultDigest);
        return q.lines[0];
    };
    // 5 seats x 15 = 75.00, less 10.00 once: 65.00 (never 5 x 10).
    const ten = quote('10');
    strict_1.default.equal(ten.differenceCents, '6500');
    strict_1.default.deepEqual(ten.discount, {
        kind: 'amount',
        reason: 'promo',
        amount: '10',
        rateVersion: 't1',
        grossExact: '75',
        discountExact: '10',
        grossCents: '7500',
        discountCents: '1000',
    });
    // 100.00 off a 75.00 line: a 0.00 line carrying a 75.00 discount.
    const all = quote('100');
    strict_1.default.equal(all.differenceCents, '0');
    strict_1.default.equal(all.discount?.discountCents, '7500');
    strict_1.default.equal(all.discount?.discountExact, '75');
});
(0, node_test_1.default)('Billing ruling 1: discounts leave one net line and no negative lines', () => {
    const plan = amountSeats();
    // Five seats at CAD 15, with CAD 10 or CAD 100 off the CAD 75 fee.
    for (const [off, netCents, discountCents] of [
        ['10', '6500', '1000'],
        ['100', '0', '7500'],
    ]) {
        const quote = (0, quote_js_1.quoteBillingService)(plan, evidence(plan, 31, { fee: '15', off }, '5'));
        strict_1.default.deepEqual(quote.lines.map((line) => ({
            component: line.componentId,
            entitlementCents: line.entitlementCents,
            differenceCents: line.differenceCents,
            grossCents: line.discount?.grossCents,
            discountCents: line.discount?.discountCents,
        })), [
            {
                component: 'fee',
                entitlementCents: netCents,
                differenceCents: netCents,
                grossCents: '7500',
                discountCents,
            },
        ]);
    }
});
(0, node_test_1.default)('B13 amount: a meter takes an amount discount only per cycle', () => {
    const meter = (allowanceBasis) => ({
        schemaVersion: 'v6',
        id: 'usage',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'anniversary', months: 1 },
        pricingWindow: 'day',
        slots: [
            { id: 'rate', kind: 'money', currency: 'CAD', scale: 2 },
            { id: 'included', kind: 'quantity', unit: 'copy', scale: 2 },
            { id: 'off', kind: 'money', currency: 'CAD', scale: 2 },
        ],
        components: [
            {
                id: 'overage',
                kind: 'meter',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                streamId: 'copies',
                unit: 'copy',
                overageRate: 'rate',
                allowanceBasis,
                discount: { kind: 'amount', amount: 'off', reason: 'promo' },
            },
        ],
    });
    // perCycle: the amount comes off once per invoice cycle.
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(meter({ kind: 'perCycle', quantity: 'included' })).success, true);
    // Per pricing window, CAD 10 off over 30 day windows would take 300.00 off
    // one monthly invoice (60.00 billed, not 350.00): refused.
    const perWindow = billing_js_1.BillingPlanSchema.safeParse(meter({ kind: 'perPricingWindow', quantity: 'included' }));
    strict_1.default.equal(perWindow.success, false);
    strict_1.default.match(JSON.stringify(perWindow.error?.issues), /amount discount on a meter needs a perCycle allowance/);
});
(0, node_test_1.default)('B13 amount: refused on time, and the reader', () => {
    const time = timePlan({
        timing: { when: 'arrears' },
        discount: { kind: 'amount', amount: 'off', reason: 'promo' },
    }, { day: 'd' });
    const parsed = billing_js_1.BillingPlanSchema.safeParse({
        ...time,
        slots: slotList(['d', 'off'], []),
    });
    strict_1.default.equal(parsed.success, false);
    strict_1.default.match(JSON.stringify(parsed.error?.issues), /amount discount applies to a fee or a meter, not to time/);
    // An amount discount names a money slot.
    const wrong = amountSeats();
    wrong.slots = [
        { id: 'fee', kind: 'money', currency: 'CAD', scale: 2 },
        { id: 'off', kind: 'percentage', scale: 2 },
    ];
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(wrong).success, false);
    // Rung 57 parses percent discounts only: an amount discount takes reader 59.
    const bound = {
        ...amountSeats(),
        bindings: advancePlan().bindings,
    };
    strict_1.default.equal((0, billing_js_1.hasBillingAmountDiscount)(bound), true);
    strict_1.default.equal((0, billing_js_1.hasBillingAmountDiscount)(e3Plan()), false);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([bound]).floor, billing_js_1.BILLING_ADVANCE_TIME_READER);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([e3Plan()]).floor, billing_js_1.BILLING_PRICING_READER);
});
// BILLING-G8: time and metered use on one plan. CAD 30 a day, weekly
// invoices, agreed 10 days, an hour meter at 12.00 an hour over its
// allowance; returned on day 8 (actualEnd).
const g8Readings = [
    {
        streamId: 'engine',
        unit: 'h',
        readingFieldId: 'out',
        instantFieldId: 'outAt',
    },
    {
        streamId: 'engine',
        unit: 'h',
        readingFieldId: 'mid',
        instantFieldId: 'midAt',
    },
    {
        streamId: 'engine',
        unit: 'h',
        readingFieldId: 'in',
        instantFieldId: 'inAt',
    },
];
function g8Plan(options = {}) {
    const { timeTiming = advance, allowanceBasis = { kind: 'perCycle', quantity: 'incl' }, source = 'use', meter = true, } = options;
    const planInput = e6Plan(source, options.earlyReturn);
    planInput.components = [
        { ...planInput.components[0], timing: timeTiming },
        ...(meter
            ? [
                {
                    id: 'hours',
                    kind: 'meter',
                    stage: 'afterCapBeforeTax',
                    taxClassification: 'untaxed',
                    streamId: 'engine',
                    unit: 'h',
                    overageRate: 'over',
                    allowanceBasis,
                },
            ]
            : []),
    ];
    if (meter) {
        planInput.slots = [
            ...planInput.slots,
            { id: 'over', kind: 'money', currency: 'CAD', scale: 2 },
            { id: 'incl', kind: 'quantity', unit: 'h', scale: 1 },
        ];
        planInput.bindings.meterReadings = [
            {
                streamId: 'engine',
                unit: 'h',
                readings: g8Readings.map(({ readingFieldId, instantFieldId }) => ({
                    readingFieldId,
                    instantFieldId,
                })),
            },
        ];
    }
    return planInput;
}
function g8Review(planInput, asOf, returned, readings, options = {}) {
    const { periodStart = 0, agreedDays = 10 } = options;
    const earlyReturn = options.earlyReturn ?? { bill: 'actualEnd' };
    const values = options.values ?? { d: '30', over: '12', incl: '56' };
    const meter = planInput.bindings.meterReadings;
    return (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(planInput).plan, {
        ...e1Evidence(planInput, e6Day(asOf), agreedDays === null ? null : e6Day(agreedDays), values),
        periodStart: e6Day(periodStart),
        bands: [],
        ...(meter !== undefined && {
            meterReadings: readings.map(([at, reading], i) => ({
                id: g8Readings[i].readingFieldId,
                revision: '1',
                streamId: 'engine',
                unit: 'h',
                at: e6Day(at),
                reading,
            })),
        }),
    }, {
        snapshot: e1Snapshot(returned === null ? null : e6Day(returned), e6Day(asOf)),
        subjectId: subject,
        owner,
        earlyReturn: earlyReturn,
    });
}
const g8Allowances = (review) => {
    strict_1.default.equal(review.status, 'due');
    return review.quote.lines
        .filter((l) => l.componentId === 'hours')
        .map((l) => {
        const d = l.derivation[0];
        return [l.servicePeriodStart, d.usage, d.allowance];
    });
};
(0, node_test_1.default)('BILLING-G8 A: advance rent and a per-cycle meter on one plan, by review', () => {
    const plan = g8Plan();
    // Day 0: rent for the first week; no meter cycle has closed.
    strict_1.default.deepEqual(reviewLines(g8Review(plan, 0, null, [[0, '1000.0']])), timeLine('21000'));
    // Day 7: rent to the agreed end (300.00); cycle one used 60 h of 56 h.
    const day7 = g8Review(plan, 7, null, [
        [0, '1000.0'],
        [7, '1060.0'],
    ]);
    strict_1.default.deepEqual(reviewLines(day7), [
        ['time', e1Start, '30000'],
        ['hours', e1Start, '4800'],
    ]);
    // Day 8, returned: rent kept whole at 300.00. Cycle two used 15 h, and its
    // allowance follows the billed days 7 to 10: 56 x 3/7 = 24 h (ruling
    // 2026-11-28), so 80 h in all and no overage in cycle two. The day-7
    // reading ends cycle one's segment and starts cycle two's: counted once.
    const day8 = g8Review(plan, 8, 8, [
        [0, '1000.0'],
        [7, '1060.0'],
        [8, '1075.0'],
    ], { periodStart: 7 });
    strict_1.default.deepEqual(reviewLines(day8), [
        ['time', e6Day(7), '30000'],
        ['hours', e1Start, '4800'],
        ['hours', e6Day(7), '0'],
    ]);
    strict_1.default.deepEqual(g8Allowances(day8), [
        [e1Start, '60', '56'],
        [e6Day(7), '15', '24'],
    ]);
    strict_1.default.ok(day8.status === 'due');
    strict_1.default.deepEqual(day8.quote.pendingReadings, []);
});
(0, node_test_1.default)('BILLING-G8: a segment crossing a cycle boundary leaves both cycles pending, and rent still bills', () => {
    const plan = g8Plan();
    const review = g8Review(plan, 8, 8, [
        [0, '1000.0'],
        [8, '1075.0'],
    ], { periodStart: 7 });
    strict_1.default.ok(review.status === 'due');
    // No meter line: 75 h are never split pro rata between the two cycles.
    strict_1.default.deepEqual(reviewLines(review), [['time', e6Day(7), '30000']]);
    const pending = review.quote
        .pendingReadings;
    strict_1.default.deepEqual(pending, [
        { componentId: 'hours', start: e1Start, end: e6Day(7) },
        { componentId: 'hours', start: e6Day(7), end: e6Day(8) },
    ]);
    // Before any reading after pickup, cycle one is pending too.
    const early = g8Review(plan, 7, null, [[0, '1000.0']]);
    strict_1.default.ok(early.status === 'due');
    strict_1.default.deepEqual(reviewLines(early), [['time', e1Start, '30000']]);
});
(0, node_test_1.default)('BILLING-G8 B: arrears rent and a billed-period meter rate the window once, at the return', () => {
    const plan = g8Plan({
        timeTiming: { when: 'arrears' },
        allowanceBasis: {
            kind: 'perBilledPeriod',
            timeComponent: 'time',
            quantities: { day: 'incl' },
        },
    });
    const values = { d: '30', over: '12', incl: '8' };
    // Day 7: the month window is still open, so no meter line.
    strict_1.default.deepEqual(reviewLines(g8Review(plan, 7, null, [
        [0, '1000.0'],
        [7, '1060.0'],
    ], { values })), timeLine('21000'));
    // Day 8: 8 billed days earn 64 h; 75 h used; 11 h over, 132.00. The out
    // and in readings alone suffice: the window holds the whole service.
    for (const readings of [
        [
            [0, '1000.0'],
            [7, '1060.0'],
            [8, '1075.0'],
        ],
        [
            [0, '1000.0'],
            [8, '1075.0'],
        ],
    ])
        strict_1.default.deepEqual(reviewLines(g8Review(plan, 8, 8, readings, { periodStart: 7, values })), [
            ['time', e6Day(7), '24000'],
            ['hours', e1Start, '13200'],
        ]);
});
(0, node_test_1.default)('BILLING-G8: the time line is the same with and without the meter', () => {
    const readings = [
        [0, '1000.0'],
        [7, '1060.0'],
        [8, '1075.0'],
    ];
    const time = (planInput) => {
        const meter = (0, billing_js_1.hasBillingMeterReadings)(planInput);
        const review = g8Review(planInput, 8, 8, meter ? readings : [], {
            periodStart: 7,
            ...(!meter && { values: { d: '30' } }),
        });
        strict_1.default.ok(review.status === 'due');
        const { componentId, exactEntitlement, derivation, servicePeriodEnd } = review.quote.lines.find((l) => l.componentId === 'time');
        return { componentId, exactEntitlement, derivation, servicePeriodEnd };
    };
    strict_1.default.deepEqual(time(g8Plan()), time(g8Plan({ meter: false })));
});
(0, node_test_1.default)('BILLING-G8: held time earns allowance; possession alone attributes readings', () => {
    // Open-ended, early-return term 10 days, returned day 3 after 40 h. Rent
    // holds to day 10 and is due at the return; cycle one's allowance follows
    // the billed week (56 h), so 40 h is no overage. The held days are not
    // possession, so the return reading closes the segment.
    const term = { bill: 'actualEnd', minimumTerm: { period: 'day', count: 10 } };
    const plan = g8Plan({ earlyReturn: term });
    const review = g8Review(plan, 7, 3, [
        [0, '1000.0'],
        [3, '1040.0'],
    ], { agreedDays: null, earlyReturn: term });
    strict_1.default.deepEqual(reviewLines(review), [
        ['time', e1Start, '30000'],
        ['hours', e1Start, '0'],
    ]);
    strict_1.default.deepEqual(g8Allowances(review), [[e1Start, '40', '56']]);
});
(0, node_test_1.default)('BILLING-G8: a pause inside a segment waits for its readings; readings refuse bad shapes', () => {
    // On an agreed interval with a pause on days 2 to 3: one segment across
    // the pause cannot tell when the hours ran.
    const plan = g8Plan({ source: 'agreed' });
    const agreed = (readings) => (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(plan).plan, {
        ...e1Evidence(plan, e6Day(7), e6Day(10), {
            d: '30',
            over: '12',
            incl: '56',
        }),
        pauses: [
            {
                id: 'p',
                revision: '1',
                start: e6Day(2),
                end: e6Day(3),
                bandId: 'band',
            },
        ],
        meterReadings: readings.map(([at, reading], i) => ({
            id: ['out', 'mid', 'in', 'x'][i],
            revision: '1',
            streamId: 'engine',
            unit: 'h',
            at: e6Day(at),
            reading,
        })),
    });
    const crossing = agreed([
        [0, '1000.0'],
        [7, '1070.0'],
    ]);
    strict_1.default.deepEqual(reviewLines(crossing), [['time', e1Start, '30000']]);
    // Readings at the pause bounds: the 10 h run during the pause are not
    // billable use, so 60 h of 70 h are. The allowance follows billed time,
    // and advance rent bills the paused day (a pause never reduces the
    // floor): 56 h, 4 h over, 48.00.
    const bounded = agreed([
        [0, '1000.0'],
        [2, '1020.0'],
        [3, '1030.0'],
        [7, '1070.0'],
    ]);
    strict_1.default.deepEqual(reviewLines(bounded), [
        ['time', e1Start, '30000'],
        ['hours', e1Start, '4800'],
    ]);
    for (const [readings, message] of [
        [
            [
                [0, '1000.0'],
                [7, '990.0'],
            ],
            /meter reading decreased/,
        ],
        [
            [
                [0, '1000.0'],
                [0, '1001.0'],
            ],
            /Conflicting billing meter readings/,
        ],
        [
            [
                [0, '1000.0'],
                [9, '1080.0'],
            ],
            /not yet taken/,
        ],
    ])
        strict_1.default.throws(() => agreed(readings), message);
    // Readings beside usage entries for the same stream refuse.
    strict_1.default.throws(() => (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(plan).plan, {
        ...e1Evidence(plan, e6Day(7), e6Day(10), {
            d: '30',
            over: '12',
            incl: '56',
        }),
        usage: [
            {
                id: 'u',
                revision: '1',
                streamId: 'engine',
                unit: 'h',
                at: e6Day(1),
                quantity: '5',
            },
        ],
        meterReadings: [
            {
                id: 'out',
                revision: '1',
                streamId: 'engine',
                unit: 'h',
                at: e6Day(0),
                reading: '1',
            },
        ],
    }), /require their own meter/);
});
(0, node_test_1.default)('BILLING-G8: the declaration ties each stream to one meter, refuses a period meter, and takes reader 64', () => {
    const plan = g8Plan();
    strict_1.default.equal(billing_js_1.BillingPlanSchema.safeParse(plan).success, true);
    const issues = (planInput) => JSON.stringify(billing_js_1.BillingPlanSchema.safeParse(planInput).error?.issues);
    const other = structuredClone(plan);
    other.bindings.meterReadings[0].unit = 'kWh';
    strict_1.default.match(issues(other), /declare each meter stream once/);
    const twice = structuredClone(plan);
    twice.bindings.meterReadings.push(twice.bindings.meterReadings[0]);
    strict_1.default.match(issues(twice), /declare each meter stream once/);
    const periodMeter = structuredClone(plan);
    periodMeter.bindings.arrearsSource = {
        kind: 'periodMeter',
        streamId: 'engine',
        unit: 'h',
        openingReadingFieldId: 'a',
        closingReadingFieldId: 'b',
        openingInstantFieldId: 'c',
        closingInstantFieldId: 'd',
    };
    strict_1.default.match(issues(periodMeter), /replace a period meter source/);
    // A meter without a declared stream beside readings refuses as well.
    const bare = structuredClone(plan);
    bare.bindings.meterReadings[0].streamId = 'fuel';
    strict_1.default.match(issues(bare), /declare each meter stream once/);
    strict_1.default.equal((0, billing_js_1.hasBillingMeterReadings)(plan), true);
    strict_1.default.equal((0, billing_js_1.hasBillingMeterReadings)(e6Plan('use')), false);
    strict_1.default.deepEqual((0, billing_js_1.billingReleaseTerms)([plan]), {
        agreed: true,
        calculation: billing_js_1.BILLING_TIMING_CALCULATION,
        floor: billing_js_1.BILLING_METER_READINGS_READER,
    });
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([plan], {
        billingPlans: [plan],
        billingCalculationVersion: billing_js_1.BILLING_TIMING_CALCULATION,
    }, billing_js_1.BILLING_ADVANCE_TIME_READER), true);
    strict_1.default.equal((0, billing_js_1.billingReleaseMismatch)([plan], {
        billingPlans: [plan],
        billingCalculationVersion: billing_js_1.BILLING_TIMING_CALCULATION,
    }, billing_js_1.BILLING_METER_READINGS_READER), false);
});
(0, node_test_1.default)('BILLING-G8 design read: a swap, a re-pick gap and several units never bill another counter or another hire', () => {
    const plan = g8Plan({ source: 'agreed' });
    const values = { d: '30', over: '12', incl: '56' };
    const review = (intervals, readings, quantity = '1') => (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(plan).plan, {
        ...e1Evidence(plan, e6Day(7), e6Day(10), values),
        bands: [
            {
                id: 'band',
                quantity,
                intervals: intervals.map((s) => ({
                    id: s.id,
                    revision: '1',
                    start: e6Day(s.start),
                    end: e6Day(s.end),
                })),
            },
        ],
        meterReadings: readings.map(([at, reading], i) => ({
            id: 'r' + i,
            revision: '1',
            streamId: 'engine',
            unit: 'h',
            at: e6Day(at),
            reading,
        })),
    });
    const meterLines = (r) => {
        strict_1.default.ok(r.status === 'due');
        return {
            lines: r.quote.lines
                .filter((l) => l.componentId === 'hours')
                .map((l) => l.differenceCents),
            pending: r.quote.pendingReadings?.length ?? 0,
        };
    };
    // Finding 1: unit A out at 1000.0, swapped on day 3 for unit B whose
    // counter reads 4300.0 on day 7. Adjoining legs are two pieces: pending,
    // never 3,300 h of use.
    strict_1.default.deepEqual(meterLines(review([
        { id: 'a', start: 0, end: 3 },
        { id: 'b', start: 3, end: 10 },
    ], [
        [0, '1000.0'],
        [7, '4300.0'],
    ])), { lines: [], pending: 1 });
    // Finding 2: returned day 2, re-picked day 5; the segment from the day-2
    // return reading to day 7 holds the yard's use in between: pending.
    strict_1.default.deepEqual(meterLines(review([
        { id: 'a', start: 0, end: 2 },
        { id: 'b', start: 5, end: 10 },
    ], [
        [0, '1000.0'],
        [2, '1020.0'],
        [7, '1070.0'],
    ])), { lines: [], pending: 1 });
    // With the re-pick reading the yard's 18 h between the legs are dropped.
    strict_1.default.deepEqual(meterLines(review([
        { id: 'a', start: 0, end: 2 },
        { id: 'b', start: 5, end: 10 },
    ], [
        [0, '1000.0'],
        [2, '1020.0'],
        [5, '1038.0'],
        [7, '1070.0'],
    ])), 
    // 20 + 32 = 52 h of use within the billed week's 56 h.
    { lines: ['0'], pending: 0 });
    // Finding 4: one counter against several units refuses.
    strict_1.default.throws(() => review([{ id: 'a', start: 0, end: 10 }], [
        [0, '1000.0'],
        [7, '1180.0'],
    ], '3'), /require one commercial unit/);
});
(0, node_test_1.default)('BILLING-G8 build review: a review clip, an edge pause, a junction reading and a stream with no reading all pend', () => {
    const plan = g8Plan();
    const pending = (review) => {
        strict_1.default.ok(review.status === 'due');
        return {
            hours: review.quote.lines.filter((l) => l.componentId === 'hours').length,
            pending: review.quote.pendingReadings,
        };
    };
    // Finding 1a: the review of cycle one on day 8 (periodStart at the anchor)
    // clips possession at day 7; the day-8 return reading is not cycle one's.
    strict_1.default.deepEqual(pending(g8Review(plan, 8, 8, [
        [0, '1000.0'],
        [8, '1075.0'],
    ])), {
        hours: 0,
        pending: [{ componentId: 'hours', start: e1Start, end: e6Day(7) }],
    });
    // Finding 2: a declared stream with no reading yet pends, never 0.00.
    strict_1.default.deepEqual(pending(g8Review(plan, 7, null, [])), {
        hours: 0,
        pending: [{ componentId: 'hours', start: e1Start, end: e6Day(7) }],
    });
    const agreedPlan = g8Plan({ source: 'agreed' });
    const agreed = (intervals, pauses, readings) => (0, arrears_js_1.reviewArrearsCharges)((0, terms_js_1.compileRatePlan)(agreedPlan).plan, {
        ...e1Evidence(agreedPlan, e6Day(7), e6Day(10), {
            d: '30',
            over: '12',
            incl: '56',
        }),
        bands: [
            {
                id: 'band',
                quantity: '1',
                intervals: intervals.map((s) => ({
                    id: s.id,
                    revision: '1',
                    start: e6Day(s.start),
                    end: e6Day(s.end),
                })),
            },
        ],
        pauses: pauses.map((p, i) => ({
            id: 'p' + i,
            revision: '1',
            start: e6Day(p.start),
            end: e6Day(p.end),
            bandId: 'band',
        })),
        meterReadings: readings.map(([at, reading], i) => ({
            id: 'r' + i,
            revision: '1',
            streamId: 'engine',
            unit: 'h',
            at: e6Day(at),
            reading,
        })),
    });
    const cycleOne = {
        hours: 0,
        pending: [{ componentId: 'hours', start: e1Start, end: e6Day(7) }],
    };
    // Finding 1b: a pause on days 6 to 8 at the edge of the segment is not a
    // return: hours run while paused are not billed.
    strict_1.default.deepEqual(pending(agreed([{ id: 'a', start: 0, end: 10 }], [{ start: 6, end: 8 }], [
        [0, '1000.0'],
        [7, '1070.0'],
    ])), cycleOne);
    // Finding 3: a reading on the day-3 swap junction cannot say which unit's
    // counter it is: never 3,300 h.
    strict_1.default.deepEqual(pending(agreed([
        { id: 'a', start: 0, end: 3 },
        { id: 'b', start: 3, end: 10 },
    ], [], [
        [0, '1000.0'],
        [3, '1030.0'],
        [7, '4300.0'],
    ])), cycleOne);
});
