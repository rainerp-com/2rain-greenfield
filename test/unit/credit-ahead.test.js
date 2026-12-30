"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * CREDIT-AHEAD-1: time billed ahead and not used, worked out by the billing
 * engine as Generate charges reviews it, against amounts worked out by hand
 * (the table of the packet record), and laid onto the invoice lines. Hires are
 * a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const unused_time_js_1 = require("../../packages/canonical-model/src/unused-time.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const credit_ahead_plan_js_1 = require("../helpers/credit-ahead-plan.js");
const DAY = 86_400_000;
const OUT = Date.parse('2026-05-04T16:00:00.000Z');
const at = (days) => new Date(OUT + days * DAY).toISOString();
function review(c) {
    const { plan, digest } = (0, terms_js_1.compileRatePlan)((0, credit_ahead_plan_js_1.aheadPlan)({ keeps: c.keeps, minimumDays: c.minimum }));
    const time = JSON.stringify(['time', 'booking']);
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
        zone: 'America/Edmonton',
        anchor: at(0),
        periodStart: at(0),
        serviceEnd: at(c.agreed ?? 90),
        asOf: at(c.now),
        basis: 'agreed',
        bands: [
            {
                id: 'booking',
                quantity: '1',
                intervals: [
                    { id: 'x', revision: '1', start: at(0), end: at(c.agreed ?? 90) },
                ],
            },
        ],
        pauses: [],
        usage: [],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                version: '1',
                planDigest: digest,
                currency: 'CAD',
                effectiveFrom: '2026-01-01T00:00:00.000Z',
                selector: { kind: 'base' },
                values: { day: '100', week: '400', fourWeek: '1000', waiver: '12' },
                publishedAt: '2026-01-02T00:00:00.000Z',
            },
        ],
        assignments: [],
        allocations: c.billed
            ? [
                {
                    componentId: 'time',
                    occurrence: time,
                    allocatedCents: String(c.billed.time),
                    reservedCents: '0',
                },
                {
                    componentId: 'waiver',
                    occurrence: JSON.stringify(['pct', time]),
                    allocatedCents: String(c.billed.fee),
                    reservedCents: '0',
                },
            ]
            : [],
        ...(c.pins && { termPins: c.pins }),
    };
    const result = (0, arrears_js_1.reviewArrearsCharges)(plan, evidence, {
        snapshot: {
            schemaVersion: 'northstar.service-use/v1',
            owner: { entityId: 'e', recordId: 'r', companyId: evidence.companyId },
            cursor: '1',
            asOf: at(c.now),
            complete: true,
            engagements: [
                {
                    id: 'booking',
                    subjectId: 'slot',
                    mode: 'actual',
                    unit: 'each',
                    agreedEnd: at(c.agreed ?? 90),
                    legs: [
                        {
                            id: 'leg',
                            revision: '1',
                            start: at(c.out ?? 0),
                            end: c.back === null ? null : at(c.back),
                            quantity: '1',
                            unit: 'each',
                        },
                    ],
                    pauses: c.paused
                        ? [
                            {
                                id: 'p',
                                revision: '1',
                                start: at(c.paused[0]),
                                end: at(c.paused[1]),
                            },
                        ]
                        : [],
                },
            ],
        },
        subjectId: 'slot',
        owner: { entityId: 'e', recordId: 'r', companyId: evidence.companyId },
        earlyReturn: {
            bill: 'actualEnd',
            ...(c.term && { minimumTerm: { period: 'day', count: c.term } }),
        },
    });
    strict_1.default.equal(result.status, 'due');
    if (result.status !== 'due')
        throw new Error('not due');
    const amount = (id, key) => Number(result.quote.lines.find((l) => l.componentId === id)?.[key] ?? 0);
    return {
        evidence,
        result,
        pins: result.quote.terms,
        owed: [
            amount('time', 'entitlementCents'),
            amount('waiver', 'entitlementCents'),
        ],
        rest: [
            amount('time', 'differenceCents'),
            amount('waiver', 'differenceCents'),
        ],
    };
}
const FIRST = { time: 100_000, fee: 12_000 };
const first = () => review({ back: null, now: 0.5 }).pins;
(0, node_test_1.default)('while the unit is out an opened period is billed whole, as a rule that keeps it bills it', () => {
    for (const now of [0.5, 10, 27])
        strict_1.default.deepEqual(review({ back: null, now }).owed, [100_000, 12_000]);
    strict_1.default.deepEqual(review({ back: null, now: 29 }).owed, [200_000, 24_000]);
    strict_1.default.deepEqual(review({ back: 10, now: 11, keeps: true }).owed, [100_000, 12_000], 'a rule that keeps the paid period gave something back');
});
(0, node_test_1.default)('once it is back the time costs the cheapest price, and the percentage follows it', () => {
    for (const [back, time] of [
        [1, 10_000],
        [5, 40_000],
        [10, 70_000],
        [12, 80_000],
        [27, 100_000],
        [28, 100_000],
        [30, 120_000],
    ])
        strict_1.default.deepEqual(review({ back, now: 31 }).owed, [time, time * 0.12], `back after ${String(back)} days`);
    strict_1.default.deepEqual(review({ back: 10, now: 11, billed: FIRST, pins: first() }).rest, [-30_000, -3_600]);
});
(0, node_test_1.default)('a late hand-over is no early end: the days from the agreed start stay charged', () => {
    // Agreed from day 0, handed over on day 5, back on day 10: 10 days.
    strict_1.default.deepEqual(review({ out: 5, back: 10, now: 11 }).owed, [70_000, 8_400], 'the days before the hand-over were given back');
});
(0, node_test_1.default)('time billed by its use ends with the return, never with the agreed end', () => {
    const seen = review({ out: 5, back: null, agreed: 28, now: 29 });
    strict_1.default.deepEqual(seen.owed[0] >= 100_000, true, 'given back while it is out');
    strict_1.default.equal((0, billing_generate_js_1.timeEnded)(seen.evidence), false);
    strict_1.default.equal((0, billing_generate_js_1.timeEnded)(review({ back: 10, now: 11 }).evidence), true);
});
(0, node_test_1.default)('time that stood still in an earlier period never makes the whole too cheap', () => {
    // Out 40 days, 20 of them paused in the first 28: 20 days cost 1,000.00.
    // Reviewed at its first period, which alone costs 500.00.
    const seen = review({
        back: 40,
        now: 41,
        paused: [5, 25],
        billed: FIRST,
        pins: first(),
    });
    strict_1.default.deepEqual(seen.owed, [100_000, 12_000]);
    strict_1.default.deepEqual(seen.rest, [0, 0], 'a credit was offered for time still owed');
    // Paused and back early: 6 days cost 400.00.
    strict_1.default.deepEqual(review({ back: 10, now: 11, paused: [3, 7] }).owed, [40_000, 4_800]);
    // A term holds from the return on and never charges the pause before it.
    strict_1.default.deepEqual(review({ back: 10, now: 11, paused: [3, 7], term: 12 }).owed, [50_000, 6_000]);
});
(0, node_test_1.default)('a minimum stays owed, by a minimum price of the time and by a minimum term', () => {
    strict_1.default.deepEqual(review({ back: 10, now: 11, minimum: 14 }).owed, [80_000, 9_600]);
    // The term is held from the return on, so it is known then and not later.
    strict_1.default.deepEqual(review({ back: 10, now: 11, term: 14 }).owed, [80_000, 9_600]);
    strict_1.default.deepEqual(review({ back: 10, now: 15, term: 14 }).owed, [80_000, 9_600]);
});
(0, node_test_1.default)('nothing is given back before the time has ended, nor by another quantity', () => {
    const { evidence, result } = review({
        back: 10,
        now: 11,
        billed: FIRST,
        pins: first(),
    });
    const line = (quantity) => ({
        issued: true,
        released: false,
        fence: { recordId: 'r', revision: 1, cursor: '1', quantity },
    });
    strict_1.default.deepEqual((0, billing_generate_js_1.unusedTimeOf)(evidence, result, [line('1')]), {
        over: [
            {
                componentId: 'time',
                occurrence: JSON.stringify(['time', 'booking']),
                cents: 30000n,
            },
            {
                componentId: 'waiver',
                occurrence: JSON.stringify([
                    'pct',
                    JSON.stringify(['time', 'booking']),
                ]),
                cents: 3600n,
            },
        ],
        ended: true,
        sameQuantity: true,
    });
    strict_1.default.equal((0, billing_generate_js_1.unusedTimeOf)(evidence, result, [line('2')])?.sameQuantity, false);
    const agreed = {
        ...evidence,
        basis: 'agreed',
        serviceEnd: at(12),
        asOf: at(11),
    };
    strict_1.default.equal((0, billing_generate_js_1.unusedTimeOf)(agreed, result, [line('1')])?.ended, false);
    strict_1.default.equal((0, billing_generate_js_1.unusedTimeOf)({ ...agreed, asOf: at(12) }, result, [line('1')])?.ended, true);
});
(0, node_test_1.default)('a credit is laid onto the newest line first, never above what a line has left', () => {
    const line = (lineId, day, cents, more = {}) => ({
        lineId,
        documentId: `invoice ${lineId}`,
        componentId: 'time',
        occurrence: 't',
        periodStart: at(day),
        cents,
        ownCredits: 0n,
        otherCredits: 0n,
        ...more,
    });
    const over = (cents) => [
        { componentId: 'time', occurrence: 't', cents },
    ];
    const laid = (cents, lines) => {
        const { credits, given } = (0, unused_time_js_1.unusedTimeCredits)(over(cents), lines);
        return [credits.map((c) => [c.lineId, c.cents]), given];
    };
    const two = [line('a', 0, 100000n), line('b', 28, 100000n)];
    strict_1.default.deepEqual(laid(30000n, two), [[['b', 30000n]], 0n]);
    strict_1.default.deepEqual(laid(130000n, two), [
        [
            ['b', 100000n],
            ['a', 30000n],
        ],
        0n,
    ]);
    strict_1.default.deepEqual(laid(500000n, two), [
        [
            ['b', 100000n],
            ['a', 100000n],
        ],
        0n,
    ], 'more was given back than was billed');
    // Credited by hand before: only the rest, whichever line it stands on.
    strict_1.default.deepEqual(laid(30000n, [
        two[0],
        line('b', 28, 100000n, { otherCredits: 10000n }),
    ]), [[['b', 20000n]], 10000n]);
    strict_1.default.deepEqual(laid(30000n, [line('a', 0, 100000n, { otherCredits: 40000n }), two[1]]), [[], 40000n]);
    // The button's own credits are in `over` already and only leave less room.
    strict_1.default.deepEqual(laid(30000n, [two[0], line('b', 28, 100000n, { ownCredits: 90000n })]), [
        [
            ['b', 10000n],
            ['a', 20000n],
        ],
        0n,
    ]);
    strict_1.default.deepEqual(laid(30000n, [line('a', 0, 100000n, { componentId: 'other' })]), [[], 0n], 'another charge gave the money back');
});
(0, node_test_1.default)('only such a rule needs the new reader; the rule belongs to time billed ahead', () => {
    const floor = (keeps) => (0, billing_js_1.billingReleaseTerms)([(0, credit_ahead_plan_js_1.aheadPlan)({ keeps })]).floor;
    strict_1.default.equal(floor(), billing_js_1.BILLING_UNUSED_TIME_SURFACE_READER);
    strict_1.default.ok(floor(true) < billing_js_1.BILLING_UNUSED_TIME_SURFACE_READER);
    const plan = (0, credit_ahead_plan_js_1.aheadPlan)({});
    const [time, ...rest] = plan.components;
    const refused = billing_js_1.BillingPlanSchema.safeParse({
        ...plan,
        components: [
            { ...time, timing: { when: 'arrears', earlyEnd: 'prorateAndRefund' } },
            ...rest,
        ],
    });
    strict_1.default.match(JSON.stringify(refused.error?.issues), /only to an advance component/u);
});
(0, node_test_1.default)('time not charged is given back once, with the time not used, and by no other rule', () => {
    for (const [back, paused, now, owed] of [
        // Back after 10 days, 3 of them down: 7 days, the week's price.
        [10, [4, 7], 11, [40_000, 4_800]],
        // The charge stopped on day 10 and the unit came back on day 13.
        [13, [10, 13], 14, [70_000, 8_400]],
    ]) {
        const seen = review({ back, now, paused, billed: FIRST, pins: first() });
        strict_1.default.deepEqual(seen.owed, owed);
        strict_1.default.deepEqual(seen.rest, [owed[0] - 100_000, owed[1] - 12_000]);
        // The words of a rule billed afterwards would ask for a credit by hand.
        strict_1.default.equal('overBilled' in seen.result, false);
        strict_1.default.equal('waits' in seen.result, false);
    }
});
(0, node_test_1.default)('a credit by hand counts whole, also what is more than its own charge had too much', () => {
    const line = (componentId, cents, otherCredits) => ({
        lineId: componentId,
        documentId: 'invoice',
        componentId,
        occurrence: 't',
        periodStart: at(0),
        cents,
        ownCredits: 0n,
        otherCredits,
    });
    // 300.00 and 36.00 too much; so much by hand on the rent line, on the waiver.
    for (const [rent, waiver, left, given, beyond] of [
        [30000n, 0n, [3600n], 30000n, 0n],
        [31000n, 0n, [2600n], 31000n, 1000n],
        [33600n, 0n, [], 33600n, 3600n],
        [40000n, 0n, [], 40000n, 10000n],
        [0n, 10000n, [23600n], 10000n, 6400n],
    ]) {
        const found = (0, unused_time_js_1.unusedTimeCredits)([
            { componentId: 'time', occurrence: 't', cents: 30000n },
            { componentId: 'waiver', occurrence: 't', cents: 3600n },
        ], [line('time', 100000n, rent), line('waiver', 12000n, waiver)]);
        strict_1.default.deepEqual(found.credits.map(({ cents }) => cents), left, 'the same time was given back twice');
        strict_1.default.deepEqual([found.given, found.beyond], [given, beyond]);
    }
});
(0, node_test_1.default)('a charge that stopped on day 18 and went on from day 20 is billed once, back on day 40', () => {
    // 38 days: 1,000.00 for 28 and 700.00 for 10 more, with 12 %.
    const owed = [170_000, 20_400];
    for (const [billed, rest, why] of [
        // Two periods were billed ahead, so 300.00 and 36.00 are given back.
        [{ time: 200_000, fee: 24_000 }, [-30_000, -3_600], 'ahead for 56 days'],
        [FIRST, [70_000, 8_400], 'ahead for 28 days'],
        // 200.00 and 24.00 were given back while it was said to be back on day 12.
        [{ time: 80_000, fee: 9_600 }, [90_000, 10_800], 'credited before'],
    ]) {
        const seen = review({
            back: 40,
            now: 41,
            paused: [18, 20],
            billed,
            pins: first(),
        });
        strict_1.default.deepEqual(seen.owed, owed, why);
        strict_1.default.deepEqual(seen.rest, rest, why);
        strict_1.default.equal('overBilled' in seen.result, false);
    }
    // Still out: nothing is given back while the charge stands still.
    strict_1.default.deepEqual(review({
        back: null,
        now: 19,
        paused: [18, 20],
        billed: FIRST,
        pins: first(),
    }).rest, [0, 0]);
});
(0, node_test_1.default)('a period that costs nothing more is passed, and nothing is due or given back', () => {
    const seen = review({
        back: 40,
        now: 41,
        paused: [18, 20],
        billed: { time: 170_000, fee: 20_400 },
        pins: first(),
    });
    strict_1.default.deepEqual(seen.rest, [0, 0]);
    // The first 28 days are passed: the review stands at the time until day 40.
    strict_1.default.deepEqual(seen.result.status === 'due' && seen.result.cycle, { start: at(28), end: at(40) }, 'the review stayed at a period that costs nothing');
});
