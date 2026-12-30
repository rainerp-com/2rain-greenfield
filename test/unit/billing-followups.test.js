"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILLING-FOLLOWUPS-1: which live charges another plan would bill again,
 * read from the occurrences the calculation really writes, and the
 * calculation's answers about a person's own record said as sentences.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const billing_cover_js_1 = require("../../packages/canonical-model/src/billing-cover.js");
const billing_evidence_js_1 = require("../../packages/canonical-model/src/billing-evidence.js");
const billing_refusals_js_1 = require("../../packages/canonical-model/src/billing-refusals.js");
const billing_generate_js_1 = require("../../packages/postgres-provider/src/billing-generate.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const service_use_js_1 = require("../../packages/domain/src/billing/service-use.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
/** `periodBilledBefore` for a record that runs on every day, unless told. */
const periodBilledBefore = (stored, drafted, next, withdrawn, runs = [[-Infinity, Infinity]]) => (0, billing_charge_set_js_1.periodBilledBefore)(stored, drafted, next.map((line) => ({ planId: line.planId, lines: [line], runs })), withdrawn);
const at = (day) => new Date(Date.parse('2027-06-10T06:00:00.000Z') + day * 86_400_000).toISOString();
const late = { stage: 'afterCapBeforeTax', taxClassification: 'standard' };
const time = {
    id: 'time',
    kind: 'time',
    base: 'serviceInterval',
    stage: 'beforeMinimum',
    taxClassification: 'standard',
    rates: { day: 'money' },
    timing: { when: 'arrears' },
};
const fee = (id, occurrence) => ({
    ...late,
    id,
    kind: 'fixed',
    base: 'enrollment',
    amount: 'money',
    ...(occurrence.kind === 'recurring' && { timing: { when: 'arrears' } }),
    occurrence,
});
const start = (id) => fee(id, { kind: 'oneOff', at: 'serviceStart' });
const meter = (id, streamId) => ({
    ...late,
    id,
    kind: 'meter',
    streamId,
    unit: 'hours',
    overageRate: 'money',
    allowanceBasis: { kind: 'perCycle', quantity: 'free' },
});
const share = (id, componentId) => ({
    ...late,
    id,
    kind: 'percentage',
    rate: 'share',
    base: { componentId, stage: 'net' },
});
/** `chargesBilledAgain` by plan ID. */
const again = (...of) => {
    const found = (0, billing_charge_set_js_1.chargesBilledAgain)(...of);
    return found && { planIds: found.charges.map((c) => c.planId), by: found.by };
};
/** A plan holding these components. */
const plan = (id, ...components) => ({ id, components });
const everything = [
    time,
    start('opening'),
    fee('closing', { kind: 'oneOff', at: 'serviceEnd' }),
    fee('weekly', {
        kind: 'recurring',
        cadence: { kind: 'fixedDays', days: 7 },
    }),
    meter('running', 'engine'),
    share('waiver', 'time'),
    share('fuel', 'opening'),
    share('wear', 'running'),
];
const review = (components, quantity = '1', more = {}) => {
    const { plan: compiled, digest } = (0, terms_js_1.compileRatePlan)({
        schemaVersion: 'v6',
        id: 'old',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'fixedDays', days: 7 },
        slots: [
            { id: 'money', kind: 'money', currency: 'CAD', scale: 2 },
            ...(components.length > 1
                ? [
                    { id: 'free', kind: 'quantity', unit: 'hours', scale: 0 },
                    { id: 'share', kind: 'percentage', scale: 0 },
                ]
                : []),
        ],
        components,
    });
    return (0, arrears_js_1.reviewArrearsCharges)(compiled, {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        tenantId: 't',
        environmentId: 'e',
        companyId: 'c',
        serviceId: 's',
        sourceQueryId: 'q',
        sourceRevision: '1',
        cursor: '1',
        release: 'r',
        customerId: 'account',
        currency: 'CAD',
        serviceUnit: 'each',
        zone: 'America/Edmonton',
        anchor: at(0),
        periodStart: at(0),
        serviceEnd: at(7),
        asOf: at(8),
        basis: 'agreed',
        bands: [
            {
                id: 's',
                quantity,
                intervals: [{ id: 's', revision: '1', start: at(0), end: at(7) }],
            },
        ],
        pauses: [],
        usage: [
            {
                id: 'u',
                revision: '1',
                streamId: 'engine',
                unit: 'hours',
                at: at(1),
                quantity: '5',
            },
        ],
        tables: [
            {
                schemaVersion: 'northstar.billing-rate-table/v1',
                publishedAt: '2020-01-01T00:00:00.000Z',
                version: 'a',
                planDigest: digest,
                currency: 'CAD',
                effectiveFrom: '2020-01-01T00:00:00.000Z',
                selector: { kind: 'base' },
                values: {
                    money: '30',
                    ...(components.length > 1 && { free: '1', share: '10' }),
                },
            },
        ],
        assignments: [],
        allocations: [],
        ...more,
    });
};
/** The charges plan "old" left, one of each kind, as the calculation keys them. */
const left = (() => {
    const reviewed = review(everything);
    strict_1.default.ok(reviewed.status === 'due', JSON.stringify(reviewed));
    return new Map(reviewed.quote.lines.map((l) => [
        l.componentId,
        { planId: 'old', componentId: l.componentId, occurrence: l.occurrence },
    ]));
})();
(0, node_test_1.default)('every kind of charge the calculation writes is known by its occurrence', () => {
    strict_1.default.deepEqual([...left.keys()].sort(), [
        'closing',
        'fuel',
        'opening',
        'running',
        'time',
        'waiver',
        'wear',
        'weekly',
    ]);
    for (const charge of left.values())
        strict_1.default.equal((0, billing_charge_set_js_1.chargesBilledAgain)([charge], [plan('new', start('unrelated'))]), null, `${charge.componentId}: a charge must be known, never taken for any work`);
});
(0, node_test_1.default)('a rolled-back plan’s charges stop only a plan that bills the same work', () => {
    const stops = (componentId, ...next) => (0, billing_charge_set_js_1.chargesBilledAgain)([left.get(componentId)], [plan('new', ...next)]) !==
        null;
    // By the work alone a fee leaves time billable, and time a fee. For days a
    // plan that is gone billed, `periodBilledBefore` below also refuses.
    for (const id of ['opening', 'closing', 'weekly', 'fuel', 'running', 'wear'])
        strict_1.default.equal(stops(id, time), false, `${id} must not stop time`);
    strict_1.default.equal(stops('time', start('opening')), false);
    const twice = 'the same work must never be billed twice';
    for (const id of ['time', 'waiver'])
        strict_1.default.equal(stops(id, { ...time, id: 'renamed' }), true, twice);
    for (const id of ['opening', 'closing', 'weekly'])
        strict_1.default.equal(stops(id, time, start(id)), true, twice);
    strict_1.default.equal(stops('opening', start('other')), false);
    // The stream of a plan that is gone is not known, so any meter counts.
    for (const id of ['running', 'wear'])
        strict_1.default.equal(stops(id, meter('any', 'other')), true, twice);
    // So is the fee a percentage was taken of: any percentage of a fee counts.
    strict_1.default.equal(stops('fuel', start('x'), share('y', 'x')), true, twice);
});
(0, node_test_1.default)('days a plan that is gone billed are never billed at another kind of price', () => {
    const weeklyFee = fee('flat', {
        kind: 'recurring',
        cadence: { kind: 'fixedDays', days: 7 },
    });
    const charge = (planId, componentId, from, to, kind = componentId === 'time' ? 'time' : 'weekly') => ({
        planId,
        componentId,
        occurrence: left.get(kind).occurrence,
        periodEnd: at(to),
        covers: [[at(from), at(to)]],
    });
    const twice = 'the same days must never be billed twice';
    const flat = plan('new', weeklyFee);
    const daily = plan('new', time);
    const byDay = charge('old', 'time', 0, 7);
    const byWeek = charge('old', 'flat', 0, 7);
    strict_1.default.deepEqual(periodBilledBefore([byDay], [flat], [charge('new', 'flat', 0, 7)]), { charges: [byDay], moved: [], by: 'new' }, twice);
    strict_1.default.deepEqual(periodBilledBefore([byWeek], [daily], [charge('new', 'time', 6, 13)]), { charges: [byWeek], moved: [], by: 'new' }, twice);
    // The next week shares no day; a one-off fee is not for a period.
    strict_1.default.equal(periodBilledBefore([byDay], [flat], [charge('new', 'flat', 7, 14)]), null);
    const once = charge('new', 'opening', 0, 7, 'opening');
    strict_1.default.equal(periodBilledBefore([byDay], [flat], [once]), null);
    strict_1.default.equal(periodBilledBefore([charge('old', 'opening', 0, 7, 'opening')], [daily], [charge('new', 'time', 0, 7)]), null);
    // Another charge of the new plan, a one-off fee, does not vouch for it.
    strict_1.default.notEqual(periodBilledBefore([byDay, once], [flat], [charge('new', 'flat', 0, 7)]), null, twice);
    // Time that billed those days beside the fee goes on after the fee is gone.
    strict_1.default.equal(periodBilledBefore([byWeek, charge('new', 'time', 0, 7)], [daily], [charge('new', 'time', 0, 9)]), null);
    // Two plans that are both drafted are both owed.
    strict_1.default.equal(periodBilledBefore([byDay], [plan('old', time), flat], [charge('new', 'flat', 0, 7)]), null);
    // The same plan ID and component ID, now a flat price: the time is gone.
    strict_1.default.notEqual(periodBilledBefore([charge('new', 'x', 0, 7, 'time')], [plan('new', { ...weeklyFee, id: 'x' })], [charge('new', 'x', 0, 7)]), null, twice);
});
(0, node_test_1.default)('the days compared are those a charge is for, never the dates it prints', () => {
    const flat = plan('new', fee('flat', {
        kind: 'recurring',
        cadence: { kind: 'fixedDays', days: 7 },
    }));
    const line = (planId, componentId, periodEnd, covers) => ({
        planId,
        componentId,
        occurrence: left.get(componentId === 'flat' ? 'weekly' : componentId)
            .occurrence,
        periodEnd: at(periodEnd),
        covers: covers && covers.map(([a, b]) => [at(a), at(b)]),
    });
    const first = line('new', 'flat', 7, [[0, 7]]);
    const stops = (charge) => periodBilledBefore([charge], [flat], [first]) !== null;
    // Weeks one and three, printed as one: the second week is open.
    const outer = line('old', 'time', 21, [
        [0, 7],
        [14, 21],
    ]);
    strict_1.default.equal(stops(outer), true, 'a day an amount is for is a billed day');
    strict_1.default.equal(periodBilledBefore([outer], [flat], [line('new', 'flat', 14, [[7, 14]])]), null);
    // Days that cannot be read count as billed, up to the line's end.
    strict_1.default.equal(stops(line('old', 'time', 14, null)), true, 'days that cannot be read must never be billed again');
    // A percentage of time is for the same days as its time.
    strict_1.default.equal(stops(line('old', 'waiver', 7, [[0, 7]])), true);
    strict_1.default.equal(stops(line('old', 'fuel', 7, [[0, 7]])), false);
});
(0, node_test_1.default)('a line withdrawn now is never the earlier charge, but it stood beside one', () => {
    const weekly = {
        planId: 'old',
        componentId: 'weekly',
        occurrence: left.get('weekly').occurrence,
        periodEnd: at(7),
        covers: [[at(0), at(7)]],
    };
    const mine = {
        ...weekly,
        planId: 'new',
        componentId: 'time',
        occurrence: left.get('time').occurrence,
    };
    const next = [{ ...mine }];
    const daily = plan('new', time);
    strict_1.default.equal(periodBilledBefore([weekly, mine], [daily], next, (c) => c === mine), null, 'time withdrawn to be drafted again still stood beside the fee');
    strict_1.default.notEqual(periodBilledBefore([weekly], [daily], next), null);
    strict_1.default.equal(periodBilledBefore([weekly], [daily], next, (c) => c === weekly), null);
});
(0, node_test_1.default)('a charge for days the record no longer runs on counts for every day', () => {
    const weekly = {
        planId: 'new',
        componentId: 'flat',
        occurrence: left.get('weekly').occurrence,
        periodEnd: at(14),
        covers: [[at(7), at(14)]],
    };
    const byDay = {
        ...weekly,
        planId: 'old',
        componentId: 'time',
        occurrence: left.get('time').occurrence,
        periodEnd: at(7),
        covers: [[at(0), at(7)]],
    };
    const flat = plan('new', fee('flat', { kind: 'recurring', cadence: { kind: 'fixedDays', days: 7 } }));
    const day = (n) => Date.parse(at(n));
    const found = (runs, stored = [byDay]) => periodBilledBefore(stored, [flat], [weekly], undefined, runs);
    const twice = 'a charge for days no longer run on may pay for any other day';
    strict_1.default.equal(found([[day(0), Infinity]]), null);
    for (const runs of [
        [[day(7), Infinity]], // the start, or the hand-over, moved later
        [[day(3), Infinity]],
        [
            [day(0), day(2)],
            [day(4), Infinity],
        ], // a pause recorded since
    ])
        strict_1.default.deepEqual(found(runs), { charges: [byDay], moved: [byDay], by: 'new' }, twice);
    // Its own price beside it, by one press or by days they shared, goes on.
    const pressed = (pressId) => (line) => ({
        ...line,
        pressId,
        suppliedAt: at(20),
    });
    const beside = {
        ...weekly,
        covers: [[at(20), at(27)]],
    };
    const stands = (a, b) => found([[day(7), Infinity]], [pressed(a)(byDay), pressed(b)(beside)]);
    strict_1.default.equal(stands('p1', 'p1'), null, 'one press drafted both');
    strict_1.default.notEqual(stands('p1', 'p2'), null, twice);
});
(0, node_test_1.default)('the days a record runs on: its use between its start and end, without its pauses', () => {
    const days = (serviceEnd, intervals, pauses = []) => {
        const part = (s, e) => ({
            id: 'i',
            revision: '1',
            start: at(s),
            end: e === null ? null : at(e),
        });
        return (0, billing_cover_js_1.runDays)({
            anchor: at(0),
            serviceEnd: serviceEnd === null ? null : at(serviceEnd),
            bands: intervals.length
                ? [
                    {
                        id: 'b',
                        quantity: '1',
                        intervals: intervals.map(([s, e]) => part(s, e)),
                    },
                ]
                : [],
            pauses: pauses.map(([s, e]) => part(s, e)),
        }).map((span) => span.map((t) => (t === Infinity ? t : (t - Date.parse(at(0))) / 864e5)));
    };
    strict_1.default.deepEqual(days(null, []), [[0, Infinity]]);
    strict_1.default.deepEqual(days(9, [[0, 9]]), [[0, 9]]);
    strict_1.default.deepEqual(days(null, [[7, null]]), [[7, Infinity]]);
    strict_1.default.deepEqual(days(9, [
        [1, 4],
        [4, 8],
    ], [[2, 3]]), [
        [1, 2],
        [3, 8],
    ]);
});
(0, node_test_1.default)('two plans drafted side by side are held to what they bind: their own streams and fees', () => {
    const old = plan('old', ...everything);
    for (const charge of left.values())
        strict_1.default.equal((0, billing_charge_set_js_1.chargesBilledAgain)([charge], [
            old,
            plan('new', meter('any', 'other'), start('x'), share('y', 'x'), share('z', 'any')),
        ]), null, `${charge.componentId}: another meter or fee beside it must stay billable`);
    strict_1.default.deepEqual(again([left.get('running')], [old, plan('new', meter('any', 'engine'))]), { planIds: ['old'], by: ['new'] });
    // The plan ID used again for a fee: its earlier days stay billed.
    strict_1.default.deepEqual(again([left.get('time')], [plan('old', start('opening')), plan('new', time)]), { planIds: ['old'], by: ['new'] }, 'days billed under a plan ID used again must never be billed by another plan');
    // Its own charges are compared by its own review.
    strict_1.default.equal((0, billing_charge_set_js_1.chargesBilledAgain)([left.get('time')], [old]), null);
});
(0, node_test_1.default)('an occurrence that is not known counts as the same work', () => {
    for (const occurrence of ['', 'week-1', '{}', '["new"]', '["pct"]'])
        strict_1.default.deepEqual(again([{ planId: 'old', componentId: 'opening', occurrence }], [plan('new', time)]), { planIds: ['old'], by: ['new'] });
});
const said = (act) => {
    try {
        act();
    }
    catch (error) {
        return (0, billing_refusals_js_1.billingAnswer)(error);
    }
    return strict_1.default.fail('it must be refused');
};
(0, node_test_1.default)('N3: a zero quantity and hand-overs that do not fit together are sentences', () => {
    const zero = said(() => review([time], '0'));
    strict_1.default.ok(zero instanceof billing_evidence_js_1.BillingReviewRefusal);
    strict_1.default.equal(zero.message, 'billing.quantityInvalid: This record’s quantity is zero, so there is nothing to bill. Enter its quantity, then generate charges again.');
    const leg = (id, from, quantity) => ({
        id,
        revision: '1',
        start: at(from),
        end: at(from + 1),
        quantity,
        unit: 'each',
    });
    const owner = { entityId: 'e', recordId: 'r', companyId: 'c' };
    const mixed = said(() => (0, service_use_js_1.serviceUseCoverage)({
        subjectId: 'unit',
        owner,
        snapshot: {
            owner,
            complete: true,
            cursor: '1',
            asOf: at(9),
            engagements: [
                {
                    id: 'b',
                    subjectId: 'unit',
                    mode: 'actual',
                    unit: 'each',
                    legs: [leg('l1', 0, '1'), leg('l2', 1, '2')],
                    pauses: [],
                },
            ],
        },
    }, 'each', at(8)));
    strict_1.default.ok(mixed instanceof billing_evidence_js_1.BillingReviewRefusal);
    strict_1.default.match(mixed.message, /^billing\.quantitiesDisagree: The hand-overs recorded for this record have different quantities/u);
});
(0, node_test_1.default)('a record first billed at prices of earlier plan terms says so', () => {
    const replaced = said(() => review([time], '1', {
        termPins: [
            {
                opening: at(0),
                publishedAt: '2020-01-01T00:00:00.000Z',
                tableDigest: '0'.repeat(64),
                version: 'earlier',
                assignment: null,
            },
        ],
    }));
    strict_1.default.match(replaced.message, /^billing\.pricesReplaced: /u);
});
(0, node_test_1.default)('N3: a failure is never read as an answer', () => {
    for (const failure of [
        new Error('Connection terminated unexpectedly'),
        new Error('toString'),
        Object.assign(new Error('Empty billing quantity'), { code: '57P01' }),
        'text',
    ])
        strict_1.default.equal((0, billing_refusals_js_1.billingAnswer)(failure), failure);
});
(0, node_test_1.default)('voiding is offered with what must come off the invoice first', () => {
    // The ledger refuses to void an invoice with a payment or credit applied.
    strict_1.default.equal((0, billing_generate_js_1.voidingWords)('that charge', 'none'), 'Void the invoice that carries that charge (take any payment or credit off it first)');
    strict_1.default.equal((0, billing_generate_js_1.voidingWords)('those charges', 'some'), 'Void the invoice that carries those charges (take any payment or credit off it first; issue it first if it is still a draft)');
    // Nothing can be applied to a draft.
    strict_1.default.equal((0, billing_generate_js_1.voidingWords)('that charge', 'all'), 'Issue the draft invoice that carries that charge and then void it');
});
// BATCH-255: the join made the refusal longer, and with a long plan name the
// warning that a voided fee stays unbilled fell off the end.
(0, node_test_1.default)('what voiding does besides is still said, more briefly, beside long names', () => {
    const long = (0, billing_generate_js_1.withVoidingSaid)('x'.repeat(470));
    strict_1.default.match(long, /is not billed again until its rule is back\.$/u);
    const longer = (0, billing_generate_js_1.withVoidingSaid)('x'.repeat(502));
    strict_1.default.match(longer, /a charge whose rule is gone then stays unbilled\.$/u);
    strict_1.default.ok(longer.length <= 600, String(longer.length));
    strict_1.default.equal((0, billing_generate_js_1.withVoidingSaid)('x'.repeat(590)), 'x'.repeat(590));
});
