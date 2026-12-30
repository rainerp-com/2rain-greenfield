"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * REPEAT-BILL-1 (review round 1, B1): a changed quantity counts from the first
 * period not yet invoiced. What was invoiced stays, a voided period is billed
 * again once for what it was invoiced for, and a service whose quantity never
 * changed is rated by the same evidence as before, to the byte.
 *
 * Units are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_charge_set_js_1 = require("../../packages/canonical-model/src/billing-charge-set.js");
const rate_price_words_js_1 = require("../../packages/customization/src/rate-price-words.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const ZONE = 'America/Edmonton';
const START = '2026-01-01T07:00:00.000Z';
/** Midnight there on the first of a month of 2026. */
const first = (month) => `2026-0${String(month)}-01T0${month > 3 ? '6' : '7'}:00:00.000Z`;
const days = (n) => new Date(Date.parse(START) + n * 86_400_000).toISOString();
const time = (rates, more = {}) => ({
    id: 'time',
    kind: 'time',
    base: 'serviceInterval',
    stage: 'beforeMinimum',
    taxClassification: 'standard',
    rates,
    timing: { when: 'arrears' },
    ...more,
});
const rule = (components, values, schedule = { kind: 'calendarMonth', boundaryMinutes: 0 }, more = {}) => {
    const { plan, digest } = (0, terms_js_1.compileRatePlan)({
        schemaVersion: 'v6',
        id: 'rule',
        version: '1',
        currency: 'CAD',
        serviceUnit: 'each',
        schedule,
        slots: Object.keys(values).map((id) => ({
            id,
            kind: 'money',
            currency: 'CAD',
            scale: 2,
        })),
        components,
        ...more,
    });
    return {
        plan,
        table: {
            schemaVersion: 'northstar.billing-rate-table/v1',
            publishedAt: '2020-01-01T00:00:00.000Z',
            version: 'a',
            planDigest: digest,
            currency: 'CAD',
            effectiveFrom: '2020-01-01T00:00:00.000Z',
            selector: { kind: 'base' },
            values,
        },
    };
};
const MONTHLY = rule([time({ month: 'month' })], { month: '250' });
/** One agreement, billed press by press as Generate does it. */
function agreement(of, end = null) {
    let coverage = billing_charge_set_js_1.EMPTY_BILLING_COVERAGE;
    let revision = 1;
    let quantity = '1';
    const digests = [];
    const press = (asOf) => {
        const fence = {
            recordId: 'r',
            revision,
            cursor: String(revision),
            quantity,
        };
        const prior = (0, billing_charge_set_js_1.coverageEvidence)(coverage, fence, START, 'account');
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
            anchor: START,
            zone: ZONE,
            asOf,
            periodStart: prior.periodStart,
            serviceEnd: end,
            basis: 'agreed',
            bands: [
                {
                    id: 'band',
                    quantity,
                    intervals: [{ id: 'leg', revision: '1', start: START, end }],
                },
            ],
            usage: [],
            pauses: [],
            assignments: [],
            tables: [of.table],
            allocations: prior.allocations,
            ...(prior.termPins.length && { termPins: prior.termPins }),
            billedQuantities: prior.billedQuantities.filter((known) => known.quantity !== null),
        };
        const options = {
            checkpoint: true,
        };
        const review = (0, arrears_js_1.reviewArrearsCharges)(of.plan, evidence, undefined, options);
        const due = review.status === 'due' ? review : undefined;
        if (due)
            digests.push(due.quote.inputDigest);
        const closed = !!due?.cycle && Date.parse(due.cycle.end) > Date.parse(prior.periodStart);
        const set = (0, billing_charge_set_js_1.chargeSetOf)(due?.quote.lines ?? [], closed, coverage, fence, {
            start: START,
            owed: options.owed ?? (() => null),
        });
        strict_1.default.notEqual(set.status, 'refused');
        if (set.status !== 'draft')
            return [];
        const chargeSetId = `S${String(coverage.chargeSets.length)}`;
        coverage = {
            ...coverage,
            revision: coverage.revision + 1,
            pinsCustomerId: 'account',
            termPins: due?.quote.terms ?? coverage.termPins,
            chargeSets: [
                ...coverage.chargeSets,
                { chargeSetId, cycleEnd: closed ? due.cycle.end : null },
            ],
            lines: [
                ...coverage.lines.map((line) => set.withdraw.includes(line.lineId)
                    ? { ...line, released: true }
                    : line),
                ...set.lines.map((line, k) => ({
                    ...line,
                    lineId: `${chargeSetId}.${String(k)}`,
                    documentId: chargeSetId,
                    chargeSetId,
                    issued: false,
                    released: false,
                    fence,
                })),
            ],
        };
        return set.lines.map(({ periodStart, periodEnd, cents }) => ({
            from: periodStart,
            to: periodEnd,
            cents: Number(cents),
        }));
    };
    const lines = (change) => (coverage = { ...coverage, lines: coverage.lines.map(change) });
    return {
        press,
        digests,
        now: (units) => {
            quantity = units;
            revision += 1;
        },
        issue: () => lines((l) => (l.released ? l : { ...l, issued: true })),
        voided: (from) => lines((l) => (l.periodStart === from ? { ...l, released: true } : l)),
        forgetQuantities: () => lines((l) => ({ ...l, fence: { ...l.fence, quantity: undefined } })),
        stored: () => coverage,
    };
}
/** Each month prepared on the first of the next, for the units of its time. */
const halfYear = (units, of = MONTHLY) => {
    const on = agreement(of);
    return units.map((quantity, k) => {
        on.now(quantity);
        const lines = on.press(first(k + 2));
        on.issue();
        return lines.reduce((sum, { cents }) => sum + cents, 0);
    });
};
(0, node_test_1.default)('250.00 a month for each unit: a new quantity counts from the first month not invoiced', () => {
    strict_1.default.deepEqual(halfYear(['2', '2', '3', '3', '3', '3']), [50000, 50000, 75000, 75000, 75000, 75000], 'invoiced months are billed again at the new quantity');
    strict_1.default.deepEqual(halfYear(['2', '2', '1', '1', '1', '1']), [50000, 50000, 25000, 25000, 25000, 25000], 'a lower quantity takes back what was invoiced');
    strict_1.default.deepEqual(halfYear(['2', '3', '2', '2', '5', '2']), [50000, 75000, 50000, 50000, 125000, 50000]);
    strict_1.default.deepEqual(halfYear(['1.5', '2.25', '1']), [37500, 56250, 25000], 'a part of a unit');
});
(0, node_test_1.default)('a draft is worked out again for the quantity of now; only an invoice holds one', () => {
    const on = agreement(MONTHLY);
    on.now('2');
    strict_1.default.equal(on.press(first(2))[0].cents, 50000);
    on.now('3');
    strict_1.default.deepEqual(on.press(first(2)).map(({ cents }) => cents), [75000]);
    strict_1.default.deepEqual((0, billing_charge_set_js_1.billedQuantities)(on.stored()), []);
    on.issue();
    on.now('4');
    strict_1.default.equal(on.press(first(3))[0].cents, 100000);
});
(0, node_test_1.default)('a voided month is billed again once, for what it was invoiced for, and never twice', () => {
    const on = agreement(MONTHLY);
    on.now('2');
    on.press(first(2));
    on.issue();
    on.press(first(3));
    on.issue();
    on.now('3');
    strict_1.default.equal(on.press(first(4))[0].cents, 75000);
    on.issue();
    on.voided(first(2));
    const [again, ...more] = on.press(first(4));
    strict_1.default.deepEqual(more, []);
    strict_1.default.deepEqual(again, { from: first(2), to: first(3), cents: 50000 });
    on.issue();
    strict_1.default.deepEqual(on.press(first(4)), []);
    // Voided once more after that: still for two.
    on.voided(first(2));
    strict_1.default.equal(on.press(first(4))[0].cents, 50000);
    on.issue();
    strict_1.default.equal(on.press(first(5))[0].cents, 75000);
});
(0, node_test_1.default)('an invoice that did not keep its quantity is billed again for the quantity of now, and the line says so', () => {
    const on = agreement(MONTHLY);
    on.now('2');
    on.press(first(2));
    on.issue();
    on.forgetQuantities();
    on.voided(START);
    on.now('3');
    strict_1.default.equal(on.press(first(2))[0].cents, 75000);
    const known = (0, billing_charge_set_js_1.billedQuantities)(on.stored());
    strict_1.default.deepEqual(known.map(({ quantity }) => quantity), [null]);
    strict_1.default.equal((0, rate_price_words_js_1.billedQuantityWords)(known, [[START, first(2)]], '3', ZONE), '2026-01-01 to 2026-01-31: which quantity it was invoiced for before is not recorded, so it is charged for 3, the quantity now.');
});
(0, node_test_1.default)('the words name the days, both quantities, and stay silent where nothing differs', () => {
    // January and February were both invoiced for two; February is billed again.
    const known = [{ start: START, end: first(3), quantity: '2' }];
    strict_1.default.equal((0, rate_price_words_js_1.billedQuantityWords)(known, [[first(2), first(3)]], '3', ZONE), '2026-02-01 to 2026-02-28: charged for 2, the quantity it was invoiced for before, not for 3, the quantity now.');
    strict_1.default.equal((0, rate_price_words_js_1.billedQuantityWords)(known, [[first(2), first(3)]], '2.0', ZONE), null);
    strict_1.default.equal((0, rate_price_words_js_1.billedQuantityWords)(known, [[first(3), first(4)]], '3', ZONE), null);
    strict_1.default.match((0, rate_price_words_js_1.quantityChangedWords)('3', '100000', '75000'), /1,?000\.00 is billed already, and this bill adds 750\.00\.$/u);
});
/** Every rule: what a period adds for one unit, times the units it had. */
const RULES = {
    'a fixed fee for each unit': [
        rule([
            {
                id: 'fee',
                kind: 'fixed',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                amount: 'fee',
                perQuantity: true,
                timing: { when: 'arrears' },
                occurrence: {
                    kind: 'recurring',
                    cadence: { kind: 'calendarMonth', boundaryMinutes: 0 },
                },
            },
        ], { fee: '40' }),
        [2, 3, 4, 5, 6].map(first),
    ],
    'the best of day, week and month, billed every week': [
        rule([time({ day: 'day', week: 'week', month: 'month' })], { day: '100', week: '300', month: '700' }, { kind: 'fixedDays', days: 7 }),
        [7, 14, 21, 28, 35, 42].map(days),
    ],
    'one stretch from the first day, billed every week': [
        rule([time({ day: 'day', week: 'week', month: 'month' })], { day: '100', week: '300', month: '700' }, { kind: 'fixedDays', days: 7 }, { pricingWindow: 'serviceTerm' }),
        [7, 14, 21, 28, 35, 42].map(days),
    ],
};
for (const [name, [of, turns]] of Object.entries(RULES))
    (0, node_test_1.default)(`${name}: each period costs what it adds for one unit, times the units it was billed for`, () => {
        const billed = (units) => {
            const on = agreement(of);
            const cents = turns.map((turn, k) => {
                on.now(units[k]);
                const lines = on.press(turn);
                on.issue();
                return lines.reduce((sum, line) => sum + line.cents, 0);
            });
            return cents;
        };
        const one = billed(turns.map(() => '1'));
        strict_1.default.ok(one.some((cents) => cents > 0));
        for (const units of [
            // More units again and again: only where each one costs the same.
            ...(name === 'a fixed fee for each unit'
                ? [
                    ['2', '2', '3', '3', '3', '3'],
                    ['1', '2', '3', '4', '5', '6'],
                ]
                : []),
            ['4', '4', '1', '1', '1', '1'],
            ['6', '5', '4', '3', '2', '1'],
        ])
            strict_1.default.deepEqual(billed(units), one.map((cents, k) => cents * Number(units[k])), `${name}: ${units.join(', ')}`);
    });
(0, node_test_1.default)('units added where the price depends on how long each is there: never free, never too much, refused with the way out', () => {
    /** 100.00 a day, 400.00 a week, 1,000.00 for 28 days, billed every week. */
    const cheapest = rule([time({ day: 'day', week: 'week', fourWeek: 'four' })], { day: '100', week: '400', four: '1000' }, { kind: 'fixedDays', days: 7 }, { pricingWindow: 'serviceTerm' });
    const week = (on, k) => {
        const cents = on.press(days(7 * k)).reduce((sum, l) => sum + l.cents, 0);
        on.issue();
        return cents;
    };
    const on = agreement(cheapest);
    strict_1.default.deepEqual([1, 2, 3].map((k) => week(on, k)), [40000, 40000, 20000]);
    on.now('3');
    strict_1.default.throws(() => on.press(days(28)), /^Error: billing\.quantityAdded: This record was invoiced for 1 until 21 Jan and has 3 now\..* Put its quantity back to 1, and make a record of its own for the added ones/u, 'the added units ride on the price the first one reached');
    // Also after one week, where the next day still costs something: it is the
    // third week that would come too cheap.
    const early = agreement(cheapest);
    strict_1.default.equal(week(early, 1), 40000);
    early.now('3');
    strict_1.default.throws(() => early.press(days(14)), /billing\.quantityAdded/u, 'the added units ride on the price the first one reached');
    // The way out: the first goes on as it was, the two have their own first day.
    on.now('1');
    strict_1.default.equal(week(on, 4), 0);
    const own = agreement(cheapest);
    own.now('2');
    strict_1.default.equal(week(own, 1), 80000);
    // Fewer units: those that stay keep their count.
    const fewer = agreement(cheapest);
    fewer.now('3');
    strict_1.default.deepEqual([week(fewer, 1), week(fewer, 2)], [120000, 120000]);
    fewer.now('1');
    strict_1.default.deepEqual([week(fewer, 3), week(fewer, 4)], [20000, 0]);
});
(0, node_test_1.default)('added units are billed where each day costs the same whatever came before, and where a new month begins the count', () => {
    const daily = agreement(rule([time({ day: 'day' })], { day: '10' }, { kind: 'fixedDays', days: 7 }, { pricingWindow: 'serviceTerm' }));
    strict_1.default.equal(daily.press(days(7))[0].cents, 7000);
    daily.issue();
    daily.now('3');
    strict_1.default.equal(daily.press(days(14))[0].cents, 21000);
    // Several rates, but counted anew each month: the added ones begin with it.
    const monthly = agreement(rule([time({ day: 'day', month: 'month' })], { day: '100', month: '700' }));
    strict_1.default.equal(monthly.press(first(2))[0].cents, 70000);
    monthly.issue();
    monthly.now('3');
    strict_1.default.equal(monthly.press(first(3))[0].cents, 210000);
    // One price for a month, billed every week: the month is paid already.
    const started = agreement(rule([time({ month: 'month' })], { month: '250' }, { kind: 'fixedDays', days: 7 }));
    strict_1.default.equal(started.press(days(7))[0].cents, 25000);
    started.issue();
    started.now('3');
    strict_1.default.throws(() => started.press(days(14)), /billing\.quantityAdded/u);
});
(0, node_test_1.default)('LIMIT: one price per 4 weeks and no other is counted month by month, so a raise at a 28-day border stops in words', () => {
    const four = rule([time({ fourWeek: 'four' })], { four: '250' }, { kind: 'fixedDays', days: 28 });
    const press = (on, k) => {
        const cents = on.press(days(28 * k)).reduce((sum, l) => sum + l.cents, 0);
        on.issue();
        return cents;
    };
    // As before this packet: 31 days of a month are two started 4 weeks.
    const one = agreement(four);
    strict_1.default.deepEqual([1, 2, 3, 4].map((k) => press(one, k)), [25000, 50000, 25000, 50000]);
    const on = agreement(four);
    on.now('2');
    strict_1.default.deepEqual([press(on, 1), press(on, 2)], [50000, 100000]);
    on.now('3');
    strict_1.default.throws(() => press(on, 3), /This record was invoiced for 2 until 25 Feb and has 3 now\./u);
    // The same price as one stretch has no such border.
    const stretch = agreement(rule([time({ fourWeek: 'four' })], { four: '250' }, { kind: 'fixedDays', days: 28 }, { pricingWindow: 'serviceTerm' }));
    stretch.now('2');
    strict_1.default.deepEqual([press(stretch, 1), press(stretch, 2)], [50000, 50000]);
    stretch.now('3');
    strict_1.default.equal(press(stretch, 3), 75000);
});
(0, node_test_1.default)('a service whose quantity never changed is rated by the evidence it always was', () => {
    const digests = (keep) => {
        const on = agreement(MONTHLY);
        on.now('2');
        for (const month of [2, 3, 4]) {
            on.press(first(month));
            on.issue();
            if (!keep)
                on.forgetQuantities();
        }
        return on.digests;
    };
    strict_1.default.deepEqual(digests(true), digests(false));
});
