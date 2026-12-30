"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const billing_zone_data_label_js_1 = require("../helpers/billing-zone-data-label.js");
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const service_use_js_1 = require("../../packages/domain/src/billing/service-use.js");
// Booking now hands Billing its owner usage through the service-use evidence
// protocol (BILLING-1 s3a-i, B8). These helpers keep the old call shapes so
// each assertion below still reads as it did against the Booking adapter.
const bookingPossessionServiceEnd = (value, slot, agreedEnd) => (0, service_use_js_1.serviceUseEnd)((0, booking_js_1.bookingServiceUse)(value), slot, agreedEnd);
const billingBookingUsage = (value, who, slot, unit, cycleEnd) => (0, service_use_js_1.serviceUseCoverage)({ snapshot: (0, booking_js_1.bookingServiceUse)(value), subjectId: slot, owner: who }, unit, cycleEnd);
// Booking stamps clock_timestamp() in microseconds and renders it with an
// offset. These are the shapes production Booking writes, not whole seconds.
const day = 86_400_000;
const anchor = '2025-01-28T16:00:00.000Z';
const at = (days, micros = '482913') => new Date(Date.parse(anchor) + day * days)
    .toISOString()
    .replace(/\.\d{3}Z$/u, `.${micros}+00:00`);
const owner = {
    entityId: 'example:entity.hire',
    recordId: 'hire-1',
    companyId: 'company-a',
};
const slotId = 'example:slot.equipment';
// The agreed end is the billed record's dateTime field, a millisecond UTC instant.
const agreed = (days) => new Date(Date.parse(anchor) + day * days).toISOString();
function snapshot(legs, pauses = []) {
    const row = (kind, index, [start, end]) => ({
        id: `${kind}-${String(index)}`,
        bookingId: 'booking-1',
        revision: 1,
        kind,
        voided: false,
        effectiveStart: start,
        effectiveEnd: end,
        quantity: kind === 'use' ? '1' : null,
        unit: kind === 'use' ? 'each' : null,
    });
    return {
        schemaVersion: 'booking.ownerUsage/v1',
        ownerRef: { entityId: owner.entityId, recordId: owner.recordId },
        ownerScope: { kind: 'company', companyId: owner.companyId },
        asOf: at(20),
        cursor: '4',
        highWater: '4',
        hasMore: false,
        changes: [],
        bookings: [
            {
                bookingId: 'booking-1',
                slotId,
                fulfilmentMode: 'tracked',
                unit: 'each',
            },
        ],
        evidence: [
            ...legs.map((leg, i) => row('use', i, leg)),
            ...pauses.map((pause, i) => row('pause', i, pause)),
        ],
    };
}
const { plan } = (0, terms_js_1.compileRatePlan)({
    schemaVersion: 'v6',
    id: 'hire',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'each',
    slots: [{ id: 'daily', kind: 'money', currency: 'CAD', scale: 2 }],
    components: [
        {
            kind: 'time',
            id: 'time',
            base: 'serviceInterval',
            stage: 'beforeMinimum',
            taxClassification: 'untaxed',
            rates: { day: 'daily' },
        },
    ],
    schedule: { kind: 'fixedDays', days: 10 },
});
function agreedEvidence(agreedEnd) {
    return {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        release: 'release',
        sourceQueryId: 'query',
        sourceRevision: '1',
        cursor: '1',
        serviceId: owner.recordId,
        companyId: owner.companyId,
        tenantId: 'tenant',
        environmentId: 'environment',
        customerId: 'customer',
        serviceUnit: 'each',
        currency: 'CAD',
        anchor,
        zone: 'America/Edmonton',
        asOf: new Date(Date.parse(anchor) + day * 20).toISOString(),
        periodStart: anchor,
        serviceEnd: agreedEnd,
        basis: 'agreed',
        bands: [],
        usage: [],
        pauses: [],
        assignments: [],
        allocations: [],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                publishedAt: '2020-01-01T00:00:00.000Z',
                version: 't1',
                planDigest: (0, terms_js_1.compileRatePlan)(plan).digest,
                currency: 'CAD',
                effectiveFrom: '2020-01-01T00:00:00.000Z',
                selector: { kind: 'base' },
                values: { daily: '30' },
            },
        ],
    };
}
// The production order in the released quote query: possession sets the
// service end, the cycle follows, then the engagement supplies the actuals.
function review(value, agreedEnd) {
    const evidence = agreedEvidence(agreedEnd);
    const result = (0, arrears_js_1.reviewArrearsCharges)(plan, evidence, {
        snapshot: (0, booking_js_1.bookingServiceUse)(value),
        subjectId: slotId,
        owner,
    });
    if (result.status !== 'due')
        return { status: result.status, evidence };
    return {
        status: result.status,
        cycle: result.cycle,
        cents: result.quote.lines.reduce((sum, line) => sum + BigInt(line.differenceCents), 0n),
        evidence,
        json: JSON.stringify(result),
        // TIME-ZONE-DATA-1: the goldens below were measured under zone data 2025c.
        json2025c: JSON.stringify((0, billing_zone_data_label_js_1.reviewUnder2025c)(result)),
    };
}
const sha256 = (text) => (0, node_crypto_1.createHash)('sha256').update(text).digest('hex');
// Measured on origin/main 3c1c0c270 through the Booking-named adapter
// (bookingPossessionServiceEnd, dueArrearsCycle, billingBookingUsage, then
// reviewArrearsCharges) under Node 22.22.2 (zone data 2025c). The protocol
// path must reproduce every byte of each review, digests included.
(0, node_test_1.default)('the service-use protocol reproduces the Booking-adapter review byte for byte', () => {
    for (const [name, value, expected] of [
        [
            'overrun',
            snapshot([[at(0), at(9)]]),
            'ba02856a00e5811292dba31dc47f35ea02c2eeee99ef90af8b7a3a3ed094ec40',
        ],
        [
            'early return',
            snapshot([[at(0), at(3)]]),
            'ebfc95b63558f55afaad46568ef27ee4528bc3314b737090cb3c399dc10bb435',
        ],
        [
            'pause',
            snapshot([[at(0), at(9)]], [[at(2), at(4, '000001')]]),
            '2f368a6f9709c89c7ab21ba22c72d82ad1239b934cd7ce9511a63d3e069b5257',
        ],
    ]) {
        const result = review(value, agreed(5));
        strict_1.default.ok(result.status === 'due');
        strict_1.default.equal(sha256(result.json2025c), expected, name);
    }
});
(0, node_test_1.default)('Booking microsecond instants truncate toward the past to the Billing millisecond', () => {
    strict_1.default.equal((0, booking_js_1.truncateBookingInstant)('2025-02-11T17:03:12.482913+00:00'), '2025-02-11T17:03:12.482Z');
    strict_1.default.equal((0, booking_js_1.truncateBookingInstant)('2025-02-11T10:03:12.999999-07:00'), '2025-02-11T17:03:12.999Z');
    strict_1.default.equal((0, booking_js_1.truncateBookingInstant)('2025-02-11T17:03:12+00:00'), '2025-02-11T17:03:12.000Z');
    const usage = billingBookingUsage(snapshot([[at(0), at(3, '105338')]]), owner, slotId, 'each', at(10));
    strict_1.default.deepEqual(usage.bands[0].intervals.map((i) => [i.start, i.end]), [
        [
            new Date(Date.parse(anchor)).toISOString().replace('.000Z', '.482Z'),
            new Date(Date.parse(anchor) + day * 3)
                .toISOString()
                .replace('.000Z', '.105Z'),
        ],
    ]);
});
(0, node_test_1.default)('a pause shorter than a millisecond collapses to an empty span and the hire still reviews', () => {
    const pause = [at(2, '482913'), at(2, '482999')];
    const collapsed = review(snapshot([[at(0), at(9)]], [pause]), agreed(5));
    strict_1.default.equal(collapsed.status, 'due');
    strict_1.default.deepEqual(collapsed.evidence.pauses.map((p) => p.end === p.start), [true]);
    strict_1.default.equal(collapsed.cents, review(snapshot([[at(0), at(9)]]), agreed(5)).cents);
});
(0, node_test_1.default)('possession past the agreed end bills through the recorded return', () => {
    // Agreed five days, returned on day nine, CAD 30 a day.
    const overrun = review(snapshot([[at(0), at(9)]]), agreed(5));
    strict_1.default.equal(overrun.status, 'due');
    strict_1.default.deepEqual(overrun.cycle, { start: anchor, end: (0, booking_js_1.truncateBookingInstant)(at(9)) }, 'the final cycle ends at the recorded return');
    strict_1.default.equal(overrun.cents, 27000n, 'CAD 270.00 for nine days held');
});
(0, node_test_1.default)('a live use leg past the agreed end keeps earning completed cycles', () => {
    const live = review(snapshot([[at(0), null]]), agreed(5));
    strict_1.default.equal(live.status, 'due');
    strict_1.default.equal(live.evidence.serviceEnd, null, 'a live use leg keeps the service open');
    strict_1.default.deepEqual(live.cycle, {
        start: anchor,
        end: new Date(Date.parse(anchor) + day * 10).toISOString(),
    });
    // Ten full days less the 482 ms before the start, rounded to the cent.
    strict_1.default.equal(live.cents, 30000n);
});
(0, node_test_1.default)('an early return keeps the agreed end and a hire without use falls back to it', () => {
    strict_1.default.equal(bookingPossessionServiceEnd(snapshot([[at(0), at(3)]]), slotId, agreed(5)), agreed(5));
    const early = review(snapshot([[at(0), at(3)]]), agreed(5));
    strict_1.default.equal(early.status, 'due');
    strict_1.default.equal(early.cents, 9000n);
    strict_1.default.equal(bookingPossessionServiceEnd(snapshot([]), slotId, agreed(5)), agreed(5));
    strict_1.default.equal(bookingPossessionServiceEnd(snapshot([[at(0), at(9)]]), 'other', agreed(5)), agreed(5));
    strict_1.default.equal(bookingPossessionServiceEnd(snapshot([[at(0), at(9)]]), slotId, null), new Date(Date.parse(anchor) + day * 9)
        .toISOString()
        .replace('.000Z', '.482Z'));
});
// BILLING-BINDINGS-1B2 fix round 1 (review D1, D2). A second booking on the
// same record and slot, with its own use rows (none: lapsed before hand-over).
function rebooked(value, legs) {
    return {
        ...value,
        bookings: [
            ...value.bookings,
            {
                bookingId: 'booking-2',
                slotId,
                fulfilmentMode: 'tracked',
                unit: 'each',
            },
        ],
        evidence: [
            ...value.evidence,
            ...legs.map(([start, end], i) => ({
                id: `use-again-${String(i)}`,
                bookingId: 'booking-2',
                revision: 1,
                kind: 'use',
                voided: false,
                effectiveStart: start,
                effectiveEnd: end,
                quantity: '1',
                unit: 'each',
            })),
        ],
    };
}
(0, node_test_1.default)('a hold that lapsed before its hand-over is ignored: the booking held again bills (D2)', () => {
    // The first booking was cancelled or expired: it has no use legs. Booking 2
    // was held again, handed over and returned.
    const lapsed = {
        ...snapshot([]),
        bookings: [
            {
                bookingId: 'booking-0',
                slotId,
                fulfilmentMode: 'tracked',
                unit: 'each',
            },
        ],
    };
    const value = rebooked(lapsed, [[at(0), at(3)]]);
    // The same possession on a record that was held once.
    const once = review(snapshot([[at(0), at(3)]]), agreed(5));
    let again;
    strict_1.default.doesNotThrow(() => {
        again = review(value, agreed(5));
    }, 'a lapsed hold must not block billing the booking held again');
    strict_1.default.equal(again.status, 'due');
    strict_1.default.equal(again.cents, once.cents, 'the re-held booking bills as if it were the only one');
    strict_1.default.equal(again.cents, 9000n);
});
(0, node_test_1.default)('two bookings with use on one record are refused by name, never billed (D2)', () => {
    const value = rebooked(snapshot([[at(0), at(2)]]), [[at(4), at(6)]]);
    strict_1.default.throws(() => review(value, agreed(8)), (error) => error.code === 'billing.oneBookingPerRecord' &&
        /handed over on 2 bookings \(28 Jan, 1 Feb\)/u.test(error.sentence ?? '') &&
        // Booking refuses the second hold (fix round 2 R1); this backstop
        // offers no remedy it cannot keep.
        /cannot be generated for it\. Bill these rentals on an invoice by hand\./u.test(error.sentence ?? ''));
});
(0, node_test_1.default)('possession before the record starts is refused by name, never clamped (D1)', () => {
    // Handed over a day before the anchor (the record's start), returned on day 3.
    const value = snapshot([[at(-1), at(3)]]);
    strict_1.default.throws(() => review(value, agreed(5)), (error) => error.code === 'billing.possessionBeforeStart' &&
        error.sentence ===
            'The booked unit was handed over on 27 Jan, before this record starts (28 Jan). Change its start to 27 Jan, then generate charges again.');
    // Handed over on the start itself: billed.
    strict_1.default.equal(review(snapshot([[at(0, '000000'), at(3)]]), agreed(5)).status, 'due');
});
(0, node_test_1.default)('under earlyReturn agreedEnd, a record end other than the booking end is refused only where it changes the amount (D1 twin, fix round 2 R4)', () => {
    const withEnd = (end, legs = [[at(0), at(2)]]) => ({
        ...snapshot(legs),
        bookings: [
            {
                bookingId: 'booking-1',
                slotId,
                fulfilmentMode: 'tracked',
                unit: 'each',
                agreed: { end },
            },
        ],
    });
    const refusal = (end, rule, recordEnd, legs) => {
        try {
            (0, service_use_js_1.serviceUseRefusal)({
                snapshot: (0, booking_js_1.bookingServiceUse)(withEnd(end, legs)),
                subjectId: slotId,
                owner,
                earlyReturn: { bill: rule },
            }, { anchor, zone: 'America/Edmonton', serviceEnd: recordEnd });
            return undefined;
        }
        catch (error) {
            return error;
        }
    };
    // Returned on day 2; the booking ends on day 5 (2 Feb), the record on
    // day 9 (6 Feb): an early return, and the two ends bill differently.
    const later = refusal('2025-02-02T16:00:00+00:00', 'agreedEnd', agreed(9));
    strict_1.default.equal(later?.code, 'billing.agreedEndDiffersFromBooking');
    strict_1.default.equal(later?.sentence, 'This record ends on 6 Feb, but its booking ended on 2 Feb; an early return is billed to the record’s end. Change this record’s end to 2 Feb, then generate charges again.');
    // An hour apart on one day: the times are named.
    strict_1.default.match(refusal('2025-02-06T17:00:00+00:00', 'agreedEnd', agreed(9))?.sentence ??
        '', /ends on 6 Feb, 09:00, but its booking ended on 6 Feb, 10:00/u);
    // An open-ended booking returned early: the record's end against the return.
    strict_1.default.equal(refusal(null, 'agreedEnd', agreed(9))?.sentence, 'This record ends on 6 Feb, but its booking had no end and the unit came back on 30 Jan; an early return is billed to the record’s end. Change this record’s end to 30 Jan, then generate charges again.');
    // While the unit is out, the service ends at the return whichever end
    // is used: nothing refused.
    strict_1.default.equal(refusal('2025-02-02T16:00:00+00:00', 'agreedEnd', agreed(9), [
        [at(0), null],
    ]), undefined, 'a unit still out must not be refused over its ends');
    // A late return, past both ends: the same amount either way.
    strict_1.default.equal(refusal('2025-02-02T16:00:00+00:00', 'agreedEnd', agreed(9), [
        [at(0), at(10)],
    ]), undefined, 'a late return must not be refused over its ends');
    // Returned between the two ends: they bill differently, refused.
    strict_1.default.equal(refusal('2025-02-02T16:00:00+00:00', 'agreedEnd', agreed(9), [
        [at(0), at(7)],
    ])?.code, 'billing.agreedEndDiffersFromBooking');
    // Equal ends, the actualEnd rule, or a record with no end: nothing refused.
    strict_1.default.equal(refusal('2025-02-06T16:00:00+00:00', 'agreedEnd', agreed(9)), undefined);
    strict_1.default.equal(refusal('2025-02-02T16:00:00+00:00', 'actualEnd', agreed(9)), undefined);
    strict_1.default.equal(refusal('2025-02-02T16:00:00+00:00', 'agreedEnd', null), undefined);
    // The decoder carries Booking's agreed end, truncated like every instant.
    strict_1.default.equal((0, booking_js_1.bookingServiceUse)(withEnd('2025-02-02T16:00:00.123456+00:00'))
        .engagements[0].agreedEnd, '2025-02-02T16:00:00.123Z');
});
// Fix round 2 R3: a recurring fee is keyed by its cycle start, so after a
// cycle is issued the way out is the start those charges used, named.
(0, node_test_1.default)('with a cycle issued, the refusal names the start its charges used; a recurring fee never fails unnamed (R3)', () => {
    const { plan: feePlan } = (0, terms_js_1.compileRatePlan)({
        schemaVersion: 'v6',
        id: 'hire-fee',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        slots: [
            { id: 'daily', kind: 'money', currency: 'CAD', scale: 2 },
            { id: 'fee', kind: 'money', currency: 'CAD', scale: 2 },
        ],
        components: [
            {
                kind: 'time',
                id: 'time',
                base: 'serviceInterval',
                stage: 'beforeMinimum',
                taxClassification: 'untaxed',
                rates: { day: 'daily' },
            },
            {
                kind: 'fixed',
                id: 'fee',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'untaxed',
                amount: 'fee',
                occurrence: {
                    kind: 'recurring',
                    cadence: { kind: 'fixedDays', days: 10 },
                },
            },
        ],
        schedule: { kind: 'fixedDays', days: 10 },
    });
    const evidenceAt = (start) => {
        const e = agreedEvidence(agreed(20));
        e.anchor = start;
        e.periodStart = start;
        e.tables[0].planDigest = (0, terms_js_1.compileRatePlan)(feePlan).digest;
        e.tables[0].values = { daily: '30', fee: '5' };
        return e;
    };
    // Handed over on day 2 (30 Jan), returned on day 5; Starts at day 0.
    const value = snapshot([[at(2), at(5)]]);
    const use = (issuedFrom) => ({
        snapshot: (0, booking_js_1.bookingServiceUse)(value),
        subjectId: slotId,
        owner,
        ...(issuedFrom !== undefined && { issuedFrom }),
    });
    const issued = (0, arrears_js_1.reviewArrearsCharges)(feePlan, evidenceAt(anchor), use());
    strict_1.default.equal(issued.status, 'due');
    if (issued.status !== 'due')
        return;
    strict_1.default.deepEqual(issued.quote.lines.map((l) => l.componentId).sort(), ['fee', 'time'], 'the first cycle bills the fee and the days out');
    // Generate's prior coverage after that cycle was issued.
    const prior = (start) => ({
        ...evidenceAt(start),
        periodStart: agreed(10),
        termPins: issued.quote.terms,
        allocations: issued.quote.lines.map((l) => ({
            componentId: l.componentId,
            occurrence: l.occurrence,
            allocatedCents: l.entitlementCents,
            reservedCents: '0',
        })),
    });
    const refusedWith = (start) => {
        try {
            (0, arrears_js_1.reviewArrearsCharges)(feePlan, prior(start), use(anchor), {
                checkpoint: true,
            });
            return undefined;
        }
        catch (error) {
            return error;
        }
    };
    // Starts at moved past the hand-over (day 3): the issued start is named,
    // not the hand-over (30 Jan), which would re-key the issued fee.
    const past = refusedWith(agreed(3));
    strict_1.default.equal(past?.code, 'billing.possessionBeforeStart');
    strict_1.default.equal(past?.sentence, 'The booked unit was handed over on 30 Jan, before this record starts (31 Jan), and charges already issued for it were worked out from its start on 28 Jan. Change its start back to 28 Jan, then generate charges again.');
    // Starts at on the hand-over (the round-1 advice): the issued fee's
    // cycle no longer exists. Named, with the issued start; never unnamed.
    const onHandOver = refusedWith(agreed(2));
    strict_1.default.equal(onHandOver?.code, 'billing.issuedChargesUnmatched');
    strict_1.default.equal(onHandOver?.sentence, 'Charges already issued for this record were worked out from its start on 28 Jan, and they no longer match what it bills now. Change its start back to 28 Jan, then generate charges again.');
    // Without Generate's issued start (the quote), still named.
    strict_1.default.throws(() => (0, arrears_js_1.reviewArrearsCharges)(feePlan, prior(agreed(2)), use(), {
        checkpoint: true,
    }), (error) => error.code === 'billing.issuedChargesUnmatched');
    // Back on the issued start: the review goes through.
    strict_1.default.equal(refusedWith(anchor), undefined);
});
