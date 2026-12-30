"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.once = exports.steps = exports.sendable = exports.mark = exports.charged = exports.price = exports.linesOf = exports.storedOf = exports.fenceOf = exports.bound = exports.FRESH = exports.PER_DAY = exports.dayOf = exports.TODAY = exports.DAYS = void 0;
exports.press = press;
exports.settle = settle;
exports.everyOrder = everyOrder;
exports.noDayTwiceAndNoneLost = noDayTwiceAndNoneLost;
/**
 * BILLING-FOLLOWUPS-1: one billed record in memory, taken through every order
 * of steps a person can take, with the calculation and the checks Generate
 * runs (a Generate here is the provider's order of work, by hand). It keeps
 * its own account of what each line charges and never reads the engine's.
 * Shared by `billing-cover-orders` and `billing-dates-orders`.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const service_evidence_js_1 = require("../../packages/canonical-model/src/service-evidence.js");
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const billing_cover_js_1 = require("../../packages/canonical-model/src/billing-cover.js");
const billing_evidence_js_1 = require("../../packages/canonical-model/src/billing-evidence.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
exports.DAYS = 14;
/** The day a press reads the record. */
exports.TODAY = exports.DAYS + 1;
const day = (n) => new Date(Date.parse('2027-06-10T06:00:00.000Z') + n * 86_400_000).toISOString();
const dayOf = (instant) => (Date.parse(instant) - Date.parse(day(0))) / 86_400_000;
exports.dayOf = dayOf;
const RULE_IDS = ['daily', 'weekly', 'advance'];
/** What one day costs under a rule, in cents. */
exports.PER_DAY = { daily: 3000n, weekly: 2500n, advance: 2500n };
const rule = (id) => {
    const amount = id === 'daily' ? '30' : '175';
    const { plan, digest } = (0, terms_js_1.compileRatePlan)({
        schemaVersion: 'v6',
        id,
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule: { kind: 'fixedDays', days: 7 },
        slots: [{ id: 'money', kind: 'money', currency: 'CAD', scale: 2 }],
        // Only a bound plan may bill in advance.
        ...(id === 'advance' && {
            bindings: {
                quoteQueryId: 'q',
                evidenceQueryId: 's',
                agreedInterval: {
                    customerFieldId: 'c',
                    currencyFieldId: 'cur',
                    startFieldId: 'a',
                    endFieldId: 'b',
                    zone: 'America/Edmonton',
                },
                arrearsSource: { kind: 'agreedInterval' },
                publishOperationId: 'p',
                overrideOperationId: 'o',
                assignmentOperationId: 'x',
                termsQueryId: 't',
                termsFieldId: 'tf',
            },
        }),
        components: [
            id === 'daily'
                ? {
                    id: 'time',
                    kind: 'time',
                    base: 'serviceInterval',
                    stage: 'beforeMinimum',
                    taxClassification: 'standard',
                    rates: { day: 'money' },
                    timing: { when: 'arrears' },
                }
                : {
                    id: 'week',
                    kind: 'fixed',
                    base: 'enrollment',
                    stage: 'afterCapBeforeTax',
                    taxClassification: 'standard',
                    amount: 'money',
                    timing: { when: id === 'advance' ? 'advance' : 'arrears' },
                    occurrence: {
                        kind: 'recurring',
                        ...(id === 'advance' && { fixedFeeDuringPause: 'continue' }),
                        cadence: { kind: 'fixedDays', days: 7 },
                    },
                },
        ],
    });
    const table = {
        schemaVersion: 'northstar.billing-rate-table/v1',
        publishedAt: '2020-01-01T00:00:00.000Z',
        version: 'a',
        planDigest: digest,
        currency: 'CAD',
        effectiveFrom: '2020-01-01T00:00:00.000Z',
        selector: { kind: 'base' },
        values: { money: amount },
    };
    return { plan, table };
};
const RULES = {
    daily: rule('daily'),
    weekly: rule('weekly'),
    advance: rule('advance'),
};
exports.FRESH = {
    coverage: {
        daily: billing_charge_set_js_1.EMPTY_BILLING_COVERAGE,
        weekly: billing_charge_set_js_1.EMPTY_BILLING_COVERAGE,
        advance: billing_charge_set_js_1.EMPTY_BILLING_COVERAGE,
    },
    dates: { start: 0, end: null, use: null },
    moves: false,
    pressed: new Map(),
    revision: 1,
    units: 1n,
    invoicedFor: new Map(),
    made: 0,
    truth: new Map(),
    clock: 0,
    stood: new Map(),
};
const bound = (w) => w.rules.at(-1);
exports.bound = bound;
const fenceOf = (w) => ({
    recordId: 'r',
    revision: w.revision,
    quantity: String(w.units),
    cursor: w.dates.use
        ? `use ${String(w.dates.use.cursor)}`
        : String(w.revision),
});
exports.fenceOf = fenceOf;
const storedOf = (w) => RULE_IDS.flatMap((planId) => w.coverage[planId].lines.map((line) => {
    const { from, to } = w.stood.get(line.lineId);
    return {
        ...line,
        planId,
        quantity: line.fence.quantity,
        suppliedAt: day(from),
        releasedAt: to === null ? null : day(to),
        pressId: w.pressed.get(line.lineId),
    };
}));
exports.storedOf = storedOf;
const linesOf = (w) => (0, exports.storedOf)(w).filter((line) => !line.released);
exports.linesOf = linesOf;
/** The lines released since are given the moment it happened. */
const settleClock = (w) => {
    const clock = w.clock + 1;
    const stood = new Map(w.stood);
    for (const { lines } of Object.values(w.coverage))
        for (const line of lines) {
            const known = stood.get(line.lineId) ?? { from: clock, to: null };
            stood.set(line.lineId, line.released && known.to === null ? { ...known, to: clock } : known);
        }
    return { ...w, clock, stood };
};
/** What a day costs: for the units it was first invoiced for, else for the
 * units the record has now. */
const price = (w, planId, d) => exports.PER_DAY[planId] *
    (planId === 'daily'
        ? (w.invoicedFor.get(`${planId} ${String(d)}`) ?? w.units)
        : 1n);
exports.price = price;
/** The cents a rule's standing lines charge for each day. */
const charged = (w, planId) => Array.from({ length: exports.DAYS }, (_, d) => (0, exports.linesOf)(w)
    .filter((line) => line.planId === planId)
    .reduce((sum, line) => sum + w.truth.get(line.lineId)[d], 0n));
exports.charged = charged;
/** The cents a new line charges for each day, by this test's own prices; the
 * line must charge exactly that and name those days. */
function daysOf(w, id, line, cycleEnd) {
    const standing = (0, exports.charged)(w, id);
    // Time comes up to its whole total; a weekly price is its own week's.
    const from = id === 'daily' ? 0 : (0, exports.dayOf)(line.periodStart);
    const to = id === 'daily' ? (0, exports.dayOf)(cycleEnd) : (0, exports.dayOf)(line.periodEnd);
    const own = standing.map((held, d) => d >= from && d < to ? (0, exports.price)(w, id, d) - held : 0n);
    strict_1.default.equal(own.reduce((sum, cents) => sum + cents, 0n), BigInt(line.cents), 'a line must charge what its days cost, no more and no less');
    for (const [d, cents] of own.entries())
        if (cents !== 0n)
            strict_1.default.ok(line.covers.some(([a, b]) => (0, exports.dayOf)(a) <= d && d < (0, exports.dayOf)(b)), `the days kept with a line must name day ${String(d)}`);
    return own;
}
/** The use read of the record's booked unit, when it is billed by use. */
function useOf(w) {
    const { use } = w.dates;
    if (!use)
        return undefined;
    const owner = { entityId: 'e', recordId: 'r', companyId: 'c' };
    return {
        subjectId: 'unit',
        owner,
        snapshot: {
            schemaVersion: service_evidence_js_1.SERVICE_USE_SNAPSHOT_VERSION,
            owner,
            complete: true,
            cursor: String(use.cursor),
            asOf: day(exports.TODAY),
            engagements: [
                {
                    id: 'band',
                    subjectId: 'unit',
                    mode: 'actual',
                    unit: 'each',
                    agreedEnd: null,
                    legs: [
                        {
                            id: 'leg',
                            revision: '1',
                            start: day(use.out),
                            end: use.back === null ? null : day(use.back),
                            quantity: String(w.units),
                            unit: 'each',
                        },
                    ],
                    pauses: [],
                },
            ],
        },
    };
}
/** One Generate, as the provider runs it. */
function press(w) {
    const refuse = (why, charges = []) => ({
        kind: 'refused',
        why,
        charges,
    });
    const drafted = (0, exports.bound)(w).map((id) => RULES[id].plan);
    const live = (0, exports.linesOf)(w);
    const stored = (0, exports.storedOf)(w);
    const before = (0, billing_charge_set_js_1.chargedBefore)(stored, drafted);
    if (before)
        return refuse('billing.coverageUnknown', before.charges);
    const fence = (0, exports.fenceOf)(w);
    const reviews = [];
    const plans = [];
    for (const id of (0, exports.bound)(w)) {
        const coverage = w.coverage[id];
        const { plan, table } = RULES[id];
        if ((0, billing_charge_set_js_1.unaccountedLines)((0, billing_charge_set_js_1.liveCoverage)(coverage, fence).live, plan).length)
            return refuse('billing.coverageUnknown');
        const prior = (0, billing_charge_set_js_1.coverageEvidence)(coverage, fence, day(w.dates.start), 'account');
        const end = w.dates.end === null ? null : day(w.dates.end);
        const evidence = {
            schemaVersion: 'northstar.billing-quote-evidence/v1',
            release: 'r',
            sourceQueryId: 'q',
            sourceRevision: '1',
            cursor: '1',
            serviceId: 'r',
            companyId: 'c',
            tenantId: 't',
            environmentId: 'e',
            customerId: 'account',
            serviceUnit: 'each',
            currency: 'CAD',
            anchor: day(w.dates.start),
            zone: 'America/Edmonton',
            asOf: day(exports.TODAY),
            periodStart: prior.periodStart,
            serviceEnd: end,
            basis: 'agreed',
            bands: [
                {
                    id: 'band',
                    quantity: String(w.units),
                    intervals: [
                        { id: 'leg', revision: '1', start: day(w.dates.start), end },
                    ],
                },
            ],
            usage: [],
            pauses: [],
            assignments: [],
            tables: [table],
            allocations: prior.allocations,
            ...(prior.termPins.length && { termPins: prior.termPins }),
            billedQuantities: prior.billedQuantities,
        };
        let review;
        const options = {
            checkpoint: true,
        };
        try {
            review = (0, arrears_js_1.reviewArrearsCharges)(plan, evidence, useOf(w), options);
        }
        catch (error) {
            if (error instanceof billing_evidence_js_1.BillingReviewRefusal)
                return refuse(error.code);
            throw error;
        }
        const due = review.status === 'due' ? review : undefined;
        const closed = !!due?.cycle && Date.parse(due.cycle.end) > Date.parse(prior.periodStart);
        const set = (0, billing_charge_set_js_1.chargeSetOf)(due?.quote.lines ?? [], closed, coverage, fence, {
            start: day(w.dates.start),
            owed: options.owed ?? (() => null),
        });
        if (set.status === 'refused')
            return refuse(set.reason);
        plans.push({
            planId: id,
            quantity: String(w.units),
            presses: new Set(coverage.chargeSets.map((s) => w.pressed.get(s.chargeSetId))),
            runs: (0, billing_cover_js_1.runDays)(evidence),
            lines: set.status === 'draft' ? set.lines : [],
        });
        if (set.status === 'draft')
            reviews.push({ id, set, due, cycleEnd: closed ? due.cycle.end : null });
    }
    const again = (0, billing_charge_set_js_1.chargedBefore)(stored, drafted, {
        plans,
        withdrawn: new Set(reviews.flatMap(({ set }) => set.withdraw)),
    });
    if (again)
        return refuse('billing.coverageUnknown', again.charges);
    if (!reviews.length)
        return { kind: 'done', world: w, wrote: false };
    const heldBack = new Set(live
        .filter((line) => !line.issued && !(0, exports.bound)(w).includes(line.planId))
        .map((line) => line.documentId));
    const open = live.find((line) => !line.issued && !heldBack.has(line.documentId));
    let { made } = w;
    const documentId = open?.documentId ?? `D${String(++made)}`;
    const coverage = { ...w.coverage };
    const truth = new Map(w.truth);
    const pressed = new Map(w.pressed);
    const pressId = `P${String(++made)}`;
    for (const { id, set, due, cycleEnd } of reviews) {
        const old = coverage[id];
        const chargeSetId = `S${String(++made)}`;
        pressed.set(chargeSetId, pressId);
        coverage[id] = {
            ...old,
            revision: old.revision + 1,
            pinsCustomerId: 'account',
            termPins: due?.quote.terms ?? old.termPins,
            chargeSets: [...old.chargeSets, { chargeSetId, cycleEnd }],
            lines: old.lines.map((line) => set.withdraw.includes(line.lineId) ? { ...line, released: true } : line),
        };
        for (const line of set.lines) {
            const lineId = `L${String(++made)}`;
            pressed.set(lineId, pressId);
            const now = settleClock({ ...w, coverage, truth });
            const own = w.moves ? [] : daysOf(now, id, line, due?.cycle?.end);
            truth.set(lineId, own);
            coverage[id] = {
                ...coverage[id],
                lines: [
                    ...coverage[id].lines,
                    {
                        lineId,
                        documentId,
                        chargeSetId,
                        componentId: line.componentId,
                        occurrence: line.occurrence,
                        periodStart: line.periodStart,
                        periodEnd: line.periodEnd,
                        covers: line.covers,
                        cents: line.cents,
                        issued: false,
                        released: false,
                        fence,
                    },
                ],
            };
        }
    }
    return {
        kind: 'done',
        world: settleClock({ ...w, coverage, truth, pressed, made }),
        wrote: true,
    };
}
/** Change every line of some documents. */
const mark = (w, documents, change) => {
    const of = (coverage) => ({
        ...coverage,
        lines: coverage.lines.map((line) => documents.has(line.documentId) && !line.released
            ? { ...line, ...change }
            : line),
    });
    const invoicedFor = new Map(w.invoicedFor);
    if (change.issued)
        for (const line of (0, exports.linesOf)(w))
            if (documents.has(line.documentId) && !line.issued)
                for (const [d, cents] of (w.truth.get(line.lineId) ?? []).entries()) {
                    const at = `${line.planId} ${String(d)}`;
                    if (cents !== 0n && !invoicedFor.has(at))
                        invoicedFor.set(at, BigInt(line.fence.quantity));
                }
    return settleClock({
        ...w,
        invoicedFor,
        coverage: {
            daily: of(w.coverage.daily),
            weekly: of(w.coverage.weekly),
            advance: of(w.coverage.advance),
        },
    });
};
exports.mark = mark;
/** Whether a draft line can still be sent, as the refusal reads it. */
const sendable = (w, line) => line.issued || (0, billing_charge_set_js_1.sameFence)(line.fence, (0, exports.fenceOf)(w));
exports.sendable = sendable;
/** Send every draft that can still be sent (`openItem.lineSourceChanged`). */
const issueAll = (w) => {
    const lines = (0, exports.linesOf)(w).filter((line) => !line.issued);
    const stale = new Set(lines
        .filter((line) => !(0, billing_charge_set_js_1.sameFence)(line.fence, (0, exports.fenceOf)(w)))
        .map((line) => line.documentId));
    return (0, exports.mark)(w, new Set(lines.map((l) => l.documentId).filter((d) => !stale.has(d))), { issued: true });
};
const documentsBy = (w, wanted) => (0, exports.linesOf)(w)
    .filter(wanted)
    .sort((a, b) => (0, exports.dayOf)(a.periodStart) - (0, exports.dayOf)(b.periodStart))
    .map((line) => line.documentId);
const voidOne = (w, which) => {
    const document = documentsBy(w, (line) => line.issued).at(which);
    return document ? (0, exports.mark)(w, new Set([document]), { released: true }) : null;
};
/** A step gives the next world, or null when it cannot be taken. */
const steps = (other) => ({
    draft: (w) => {
        const pressed = (0, exports.bound)(w).length ? press(w) : null;
        return pressed?.kind === 'done' && pressed.wrote ? pressed.world : null;
    },
    bill: (w) => {
        const pressed = (0, exports.bound)(w).length ? press(w) : null;
        if (pressed?.kind !== 'done')
            return null;
        const sent = issueAll(pressed.world);
        return pressed.wrote || (0, exports.linesOf)(w).some((line) => !line.issued)
            ? sent
            : null;
    },
    'change the rule': (w) => ({
        ...w,
        rules: [...w.rules, other((0, exports.bound)(w))],
    }),
    'roll back': (w) => w.rules.length > 1 ? { ...w, rules: w.rules.slice(0, -1) } : null,
    'retire the rule': (w) => (0, exports.bound)(w).length ? { ...w, rules: [...w.rules, []] } : null,
    'void the first': (w) => voidOne(w, 0),
    'void the last': (w) => voidOne(w, -1),
    'edit the order': (w) => ({ ...w, revision: w.revision + 1 }),
    'change its quantity': (w) => ({
        ...w,
        revision: w.revision + 1,
        units: w.units === 1n ? 2n : 1n,
    }),
});
exports.steps = steps;
/** Press until nothing is due; the refusal, or every finished day is billed. */
function settle(w) {
    let now = w;
    for (let presses = 0; presses < 6; presses += 1) {
        const pressed = press(now);
        if (pressed.kind === 'refused')
            return pressed;
        now = pressed.world;
        if (!pressed.wrote)
            return pressed;
    }
    return strict_1.default.fail('pressing Generate must come to an end');
}
/** Everything a later step can see, without the numbers lines are given. */
function keyOf(w) {
    const names = new Map();
    const name = (id) => names.get(id) ?? (names.set(id, String(names.size)), names.get(id));
    return JSON.stringify([
        w.rules,
        String(w.units),
        w.dates.start,
        w.dates.end,
        w.dates.use && [w.dates.use.out, w.dates.use.back],
        [...w.invoicedFor].map(([at, units]) => `${at} ${String(units)}`).sort(),
        RULE_IDS.map((id) => [
            w.coverage[id].termPins.length,
            w.coverage[id].chargeSets.map((set) => [
                set.cycleEnd,
                name(w.pressed.get(set.chargeSetId)),
                w.coverage[id].lines
                    .filter((line) => line.chargeSetId === set.chargeSetId)
                    .map((line) => line.released
                    ? [
                        line.covers,
                        (0, exports.linesOf)(w).map(({ lineId }) => w.stood.get(line.lineId).to > w.stood.get(lineId).from),
                    ]
                    : [
                        name(line.documentId),
                        line.occurrence,
                        line.periodStart,
                        line.periodEnd,
                        line.covers,
                        line.cents,
                        line.issued,
                        line.issued || (0, billing_charge_set_js_1.sameFence)(line.fence, (0, exports.fenceOf)(w)),
                        w.truth.get(line.lineId).map(String),
                    ]),
            ]),
        ]),
    ]);
}
/** Walk every order; `check` sees each world once, with a shortest order. */
function everyOrder(starts, taken, check, most = 5) {
    const seen = new Set();
    let orders = 0;
    let front = starts.map(([name, w]) => ({ w, path: [name] }));
    const at = (path, act) => {
        try {
            act();
        }
        catch (error) {
            throw new Error(`${path.join(' > ')}: ${error.message}`, {
                cause: error,
            });
        }
    };
    for (let length = 0; length <= most; length += 1) {
        const next = [];
        for (const { w, path } of front) {
            const key = keyOf(w);
            if (seen.has(key))
                continue;
            seen.add(key);
            at(path, () => check(w));
            if (length === most)
                continue;
            for (const [name, step] of Object.entries(taken))
                at([...path, name], () => {
                    const then = step(w);
                    orders += 1;
                    if (then)
                        next.push({ w: then, path: [...path, name] });
                });
        }
        front = next;
    }
    return { worlds: seen.size, orders };
}
const once = (w, step, times) => (times === 0 ? w : (0, exports.once)(step(w), step, times - 1));
exports.once = once;
/** What holds in every world, whatever the rules. */
function noDayTwiceAndNoneLost(w) {
    for (const id of RULE_IDS)
        for (const [d, cents] of (0, exports.charged)(w, id).entries())
            strict_1.default.ok(cents <= exports.PER_DAY[id] * (id === 'daily' ? 2n : 1n), `day ${String(d)} is charged twice by one rule`);
    if (!(0, exports.bound)(w).length)
        return;
    const settled = settle(w);
    if (settled.kind === 'refused') {
        strict_1.default.match(settled.why, /^billing\./u);
        return;
    }
    for (const id of (0, exports.bound)(w)) {
        const days = (0, exports.charged)(settled.world, id);
        const why = `every finished day must be billed once by the ${id} rule, or refused by name`;
        strict_1.default.deepEqual(days.map(String), days.map((_, d) => String((0, exports.price)(settled.world, id, d))), why);
    }
}
