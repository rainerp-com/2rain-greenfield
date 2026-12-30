"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * FEE-AT-28-1: the rule that bills a fee charged once with the first bill of its
 * time: what may say it, what it says to the owner, and what a rule that does
 * not say it keeps.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const billing_with_time_js_1 = require("../../packages/postgres-provider/src/billing-with-time.js");
const fee = (more = {}) => (0, index_js_1.pricePlan)({
    name: 'Delivery',
    unit: 'atStart',
    schedule: 'withTime',
    currency: 'CAD',
    ...more,
});
const refusals = (plan) => {
    const read = billing_js_1.BillingPlanSchema.safeParse(plan);
    return read.success ? [] : read.error.issues.map(({ message }) => message);
};
(0, node_test_1.default)('only what is charged once at the start goes with the first bill of its time', () => {
    strict_1.default.deepEqual(refusals(fee()), []);
    for (const [unit, name] of [
        ['atEnd', 'an amount charged at the end'],
        ['day', 'time'],
        ['monthly', 'an amount that repeats'],
    ]) {
        if (unit === 'monthly')
            continue;
        strict_1.default.match(refusals(fee({ unit })).join(), /is for a rule of amounts charged once, at the start/u, name);
    }
    const plan = fee();
    strict_1.default.match(refusals({
        ...plan,
        components: [
            ...plan.components,
            {
                id: 'late',
                kind: 'fixed',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                amount: 'price',
                occurrence: { kind: 'oneOff', at: 'serviceEnd' },
            },
        ],
    }).join(), /what is charged at the end is not known before it/u);
});
(0, node_test_1.default)('the form refuses it for another price, in words', () => {
    strict_1.default.throws(() => (0, index_js_1.draftPriceRule)({ billingPlans: [] }, {
        record: 'x',
        name: 'Delivery',
        unit: 'atEnd',
        schedule: 'withTime',
    }), /Only an amount charged .* is billed with the first bill of the time/u);
});
(0, node_test_1.default)('a release needs the new reader only when a rule says so; without the word nothing changes', () => {
    const plain = fee({ schedule: 'end' });
    strict_1.default.deepEqual(plain.schedule, { kind: 'onServiceEnd' });
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([fee()]).floor, billing_js_1.BILLING_WITH_TIME_SURFACE_READER);
    strict_1.default.ok((0, billing_js_1.billingReleaseTerms)([plain]).floor < billing_js_1.BILLING_WITH_TIME_SURFACE_READER);
});
const DAY = 86_400_000;
const START = Date.parse('2026-05-04T16:00:00.000Z');
const at = (days) => new Date(START + days * DAY).toISOString();
function reviewed(o) {
    const plan = fee();
    if (o.quantity)
        plan.components[0].perQuantity = true;
    const compiled = (0, terms_js_1.compileRatePlan)(plan);
    const first = {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        tenantId: 't',
        environmentId: 'e',
        companyId: 'c',
        serviceId: 's',
        sourceQueryId: 'q',
        sourceRevision: '1',
        cursor: '1',
        release: 'r',
        customerId: 'p',
        currency: 'CAD',
        serviceUnit: 'each',
        zone: 'America/Edmonton',
        anchor: at(0),
        periodStart: at(0),
        serviceEnd: o.end === undefined ? null : at(o.end),
        asOf: at(o.now),
        basis: 'agreed',
        bands: [
            {
                id: 'b',
                quantity: o.quantity ?? '1',
                intervals: [{ id: 'i', revision: '1', start: at(0), end: null }],
            },
        ],
        pauses: [],
        usage: [],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                version: 'v1',
                planDigest: compiled.digest,
                currency: 'CAD',
                effectiveFrom: '2026-01-01T00:00:00.000Z',
                selector: { kind: 'base' },
                values: { price: '30' },
                publishedAt: '2026-01-01T00:00:00.000Z',
            },
        ],
        assignments: [],
        allocations: [],
    };
    const run = (evidence, turn) => (0, arrears_js_1.reviewArrearsCharges)(compiled.plan, evidence, undefined, {
        checkpoint: true,
        ...(turn && { withTime: turn }),
    });
    if (o.billed === undefined)
        return run(first, o.turn);
    const before = run(structuredClone(first), { end: at(28) });
    strict_1.default.ok(before.status === 'due');
    const [line] = before.quote.lines;
    return run({
        ...first,
        termPins: before.quote.terms,
        allocations: [
            {
                componentId: line.componentId,
                occurrence: line.occurrence,
                allocatedCents: o.billed,
                reservedCents: '0',
            },
        ],
        ...(o.invoicedFor && {
            billedQuantities: [
                {
                    componentId: line.componentId,
                    occurrence: line.occurrence,
                    start: at(0),
                    end: at(28),
                    quantity: o.invoicedFor,
                },
            ],
        }),
    }, o.turn);
}
const cents = (review) => review.status === 'due'
    ? review.quote.lines.map((l) => l.differenceCents)
    : review.status;
(0, node_test_1.default)('the calculation: 30.00 when its time says so, nothing while it waits, once', () => {
    strict_1.default.equal(cents(reviewed({ now: 5 })), 'notDue');
    strict_1.default.equal(cents(reviewed({ now: 5, turn: 'waits' })), 'notDue');
    // On day 17 with a bill for 28 days, which ends later.
    strict_1.default.deepEqual(cents(reviewed({ now: 16, turn: { end: at(28) } })), [
        '3000',
    ]);
    // Billed ahead at the very moment it begins.
    strict_1.default.deepEqual(cents(reviewed({ now: 0, turn: { end: at(28) } })), [
        '3000',
    ]);
    // The end, by itself; and not while the time of its lines goes on.
    strict_1.default.deepEqual(cents(reviewed({ now: 5, end: 2 })), ['3000']);
    strict_1.default.equal(cents(reviewed({ now: 5, end: 2, turn: 'waits' })), 'notDue');
    // A bill for days before its own start is not one it goes with.
    strict_1.default.equal(cents(reviewed({ now: 5, turn: { end: at(-1) } })), 'notDue');
    for (const more of [
        { now: 40, turn: { end: at(56) } },
        { now: 40, end: 30 },
        { now: 40, end: 30, turn: { end: at(30) } },
    ])
        strict_1.default.deepEqual(cents(reviewed({ ...more, billed: '3000' })), ['0']);
});
(0, node_test_1.default)('per unit: three units 90.00; the quantity it was invoiced for stands', () => {
    const turn = { end: at(28) };
    strict_1.default.deepEqual(cents(reviewed({ now: 16, turn, quantity: '3' })), ['9000']);
    strict_1.default.deepEqual(cents(reviewed({
        now: 40,
        turn: { end: at(56) },
        quantity: '4',
        billed: '9000',
        invoicedFor: '3',
    })), ['0']);
});
(0, node_test_1.default)('when: the first period of any of its rules; again on its own draft; else it waits', () => {
    const current = { recordId: 'r', revision: 2, cursor: '2' };
    const line = (documentId) => ({
        lineId: 'l',
        documentId,
        chargeSetId: 's',
        componentId: 'delivery',
        occurrence: '["serviceStart"]',
        periodStart: at(0),
        periodEnd: at(28),
        covers: null,
        cents: '3000',
        issued: false,
        released: false,
        edited: true,
        fence: current,
    });
    const cover = (...lines) => ({
        coverage: {
            revision: 1,
            termPins: [],
            pinsCustomerId: 'p',
            chargeSets: [],
            lines,
        },
        current,
    });
    const time = (more) => ({
        billing: null,
        drafts: [],
        goesOn: true,
        ...more,
    });
    strict_1.default.deepEqual((0, billing_with_time_js_1.feeTurn)(cover(), [time({ billing: at(56) }), time({ billing: at(28) })]), { end: at(28) });
    strict_1.default.equal((0, billing_with_time_js_1.feeTurn)(cover(), [time({}), time({ goesOn: false })]), 'waits');
    strict_1.default.equal((0, billing_with_time_js_1.feeTurn)(cover(), [time({ goesOn: false })]), undefined);
    strict_1.default.equal((0, billing_with_time_js_1.feeTurn)(cover(), []), undefined);
    strict_1.default.deepEqual((0, billing_with_time_js_1.feeTurn)(cover(line('d')), [time({ drafts: ['d'] })]), {
        end: at(28),
    });
    // Its draft no longer carries time: it waits with it.
    strict_1.default.equal((0, billing_with_time_js_1.feeTurn)(cover(line('d')), [time({ drafts: ['x'] })]), 'waits');
    // Nor does its draft line stay there without the time.
    const kept = { ...line('d'), edited: false };
    const edited = (drafts, turn, of = kept) => (0, billing_with_time_js_1.withoutTimelessDraft)(cover(of).coverage, [time({ drafts })], turn).lines[0]
        .edited;
    strict_1.default.equal(edited(['x'], 'waits'), true, 'a fee stands on a draft alone');
    strict_1.default.equal(edited(['x'], { end: at(28) }), true);
    strict_1.default.equal(edited(['d'], { end: at(28) }), false);
    strict_1.default.equal(edited([], undefined), false);
    strict_1.default.equal(edited([], 'waits', { ...kept, issued: true }), false);
});
