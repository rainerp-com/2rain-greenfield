"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * RHYTHM-CUSTOMER-1, pure: what an answer means, that a rhythm changes when a
 * hire is billed and never what it costs, and the bills of a hire whose rhythm
 * changes on the way, against amounts worked out by hand (the table of the
 * packet record): 90.00 a day, 330.00 a week, 840.00 for 28 days, 1 June to
 * 1 August. Hires are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_rhythm_js_1 = require("../../packages/canonical-model/src/billing-rhythm.js");
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const arrears_js_1 = require("../../packages/domain/src/billing/arrears.js");
const terms_js_1 = require("../../packages/domain/src/billing/terms.js");
const billing_quote_js_1 = require("../../packages/postgres-provider/src/billing-quote.js");
const billing_rhythm_js_2 = require("../../packages/postgres-provider/src/billing-rhythm.js");
const credit_ahead_plan_js_1 = require("../helpers/credit-ahead-plan.js");
const rhythm_plan_js_1 = require("../helpers/rhythm-plan.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const CARD = { day: 90, week: 330, fourWeek: 840 };
const days = (count, ahead = false) => ({
    kind: 'days',
    days: count,
    ahead,
});
const month = (day, ahead = false) => ({
    kind: 'month',
    day,
    ahead,
});
const DONE = { kind: 'done', ahead: false };
const NOTHING = { days: null, day: null, done: null, ahead: null };
(0, node_test_1.default)('one record gives one whole answer, and empty is none', () => {
    const read = (values) => (0, billing_rhythm_js_1.readRhythm)({ ...NOTHING, ...values });
    strict_1.default.deepEqual(read({}), { status: 'none' });
    strict_1.default.deepEqual(read({ done: 'false', ahead: 'false' }), {
        status: 'none',
    });
    for (const [values, answer, words] of [
        [{ days: '28' }, days(28), 'every 28 days'],
        [{ days: '1' }, days(1), 'every day'],
        [{ day: '31' }, month(31), 'every month, through its last day'],
        [
            { day: '15', ahead: 'true' },
            month(15, true),
            'every month, through day 15, ahead',
        ],
        [{ done: 'true' }, DONE, 'once, when it is done'],
    ]) {
        strict_1.default.deepEqual(read(values), { status: 'said', answer });
        strict_1.default.equal((0, billing_rhythm_js_1.rhythmWords)(answer), words);
    }
    for (const values of [
        { days: '28', day: '31' },
        { days: '28', done: 'true' },
        { done: 'true', ahead: 'true' },
        { ahead: 'true' },
        { days: '0' },
        { days: '-7' },
        { days: '367' },
        { day: '32' },
        { day: '0' },
    ])
        strict_1.default.equal(read(values).status, 'refused', JSON.stringify(values));
});
(0, node_test_1.default)('the record is asked first, then the customer, then the company', () => {
    const { rhythm } = (0, rhythm_plan_js_1.followingPlan)().bindings;
    const say = (...says) => (0, billing_rhythm_js_2.firstToSay)(rhythm, says.map((one) => ({ ...NOTHING, ...one })));
    strict_1.default.equal(say(null, null), null);
    strict_1.default.deepEqual(say(null, { days: '28' }), {
        answer: days(28),
        by: rhythm.customer,
    });
    strict_1.default.deepEqual(say({ day: '31' }, { days: '28' }), {
        answer: month(31),
        by: rhythm.records[0],
    });
    // Two answers on one record are refused by its name; one nobody needs is
    // never read.
    strict_1.default.throws(() => say(null, { day: '31', days: '28' }), (error) => /^The Customer says more than one thing/u.test(error.sentence ?? ''));
    strict_1.default.ok(say({ days: '7' }, { day: '31', days: '28' }));
    strict_1.default.equal((0, billing_rhythm_js_1.rhythmOrderWords)(rhythm), 'the Hire, else the Customer, else the company');
});
(0, node_test_1.default)('an answer keeps the prices, the charges and the name of the rule', () => {
    for (const schedule of ['days28Reached', 'end', 'calendarMonth']) {
        const plan = (0, rhythm_plan_js_1.followingPlan)(schedule);
        const own = (0, terms_js_1.compileRatePlan)(plan);
        for (const answer of [days(28), month(31), month(15), DONE]) {
            const billed = (0, billing_js_1.withRhythm)(plan, answer);
            const { plan: compiled, digest } = (0, terms_js_1.compileRatePlan)(billed);
            strict_1.default.equal(digest, own.digest);
            strict_1.default.equal((0, billing_quote_js_1.billingPlanDigest)(billed), (0, billing_quote_js_1.billingPlanDigest)(plan));
            // The company's own 28 days are its own rule, whole; any other answer is
            // the customer's, and takes the place of "as soon as it is reached".
            strict_1.default.equal('orWhen' in compiled.schedule, schedule === 'days28Reached' &&
                answer.kind === 'days' &&
                answer.days === 28);
        }
    }
    const ahead = (0, rhythm_plan_js_1.followingPlan)('days28', { ahead: true });
    for (const answer of [days(28, true), month(31, true)]) {
        const billed = (0, billing_js_1.withRhythm)(ahead, answer);
        strict_1.default.equal((0, terms_js_1.compileRatePlan)(billed).digest, (0, terms_js_1.compileRatePlan)(ahead).digest);
        strict_1.default.deepEqual(billed.components.map((c) => 'timing' in c && c.timing), [{ when: 'advance', earlyEnd: 'prorateAndRefund' }]);
    }
});
(0, node_test_1.default)('where nobody is asked whether ahead, the rule’s own terms stay', () => {
    const advance = { when: 'advance', earlyEnd: 'prorateAndRefund' };
    const timed = (plan) => ({
        ...plan,
        components: plan.components.map((c) => c.kind === 'time' ? { ...c, timing: advance } : c),
    });
    const timing = (plan, answer) => (0, billing_js_1.withRhythm)(plan, answer).components.map((c) => 'timing' in c && c.timing);
    const unasked = timed((0, rhythm_plan_js_1.followingPlan)());
    strict_1.default.equal((0, billing_js_1.rhythmProblem)(unasked), null);
    strict_1.default.deepEqual(timing(unasked, month(31)), [advance]);
    strict_1.default.deepEqual(timing(unasked, DONE), [{ when: 'arrears' }]);
    // Asked and left empty is not ahead.
    const asked = timed((0, rhythm_plan_js_1.followingPlan)('days28', { ahead: true }));
    strict_1.default.deepEqual(timing(asked, month(31)), [{ when: 'arrears' }]);
    strict_1.default.deepEqual(timing(asked, days(28, true)), [advance]);
    strict_1.default.equal((0, terms_js_1.compileRatePlan)((0, billing_js_1.withRhythm)(asked, month(31))).digest, (0, terms_js_1.compileRatePlan)(asked).digest);
});
/** The bills of one hire, pressed at each moment until nothing is due, under
 * the answer that stands then. */
function bills(presses, { schedule = 'days28', from = '2027-06-01T00:00', to = '2027-08-01T00:00', ahead = false, } = {}) {
    const plan = (0, rhythm_plan_js_1.followingPlan)(schedule, { ahead });
    const out = [];
    let prior;
    for (const [moment, answer] of presses) {
        const said = (0, rhythm_plan_js_1.answered)(plan, answer);
        const use = {
            prices: CARD,
            agreed: (0, rate_start_js_1.at)(from),
            out: (0, rate_start_js_1.at)(from),
            back: (0, rate_start_js_1.at)(to),
            schedule: 'days28',
            ...(ahead && { until: { at: (0, rate_start_js_1.at)(to), charged: false } }),
            terms: {
                plan: {
                    schedule: said.schedule,
                    bindings: said.bindings,
                },
                time: {
                    ...said.components[0],
                },
            },
        };
        for (let k = 0; k < 40; k++) {
            const result = (0, rate_start_js_1.review)(use, (0, rate_start_js_1.at)(moment), prior);
            if (result.status !== 'due')
                break;
            const line = result.quote.lines[0];
            const cents = BigInt(line.differenceCents);
            strict_1.default.ok(cents >= 0n, 'a bill took back what an earlier one charged');
            // As Generate keeps it: a period that ended is settled, also one that
            // costs nothing more, and what is settled never goes back.
            const through = [result.cycle?.end, prior?.periodStart]
                .filter((one) => one !== undefined)
                .sort()
                .at(-1);
            if (!cents && through === prior?.periodStart)
                break;
            if (cents)
                out.push(Number(cents) / 100);
            prior = {
                cents: (prior?.cents ?? 0n) + cents,
                occurrence: line.occurrence,
                periodStart: through ?? new Date((0, rate_start_js_1.at)(from)).toISOString(),
                pins: result.quote.terms,
                pricedAt: result.quote.pricedAt,
            };
        }
    }
    const billed = Math.round(out.reduce((sum, one) => sum + one, 0) * 100);
    const once = (0, rate_start_js_1.total)({
        prices: CARD,
        agreed: (0, rate_start_js_1.at)(from),
        out: (0, rate_start_js_1.at)(from),
        back: (0, rate_start_js_1.at)(to),
    });
    strict_1.default.equal(billed, once, 'the bills are not one bill at the end');
    return out;
}
const END = '2027-08-02T00:00';
(0, node_test_1.default)('the bills of the rhythms that hold all the way, 2,010.00 each', () => {
    strict_1.default.deepEqual(bills([[END, days(28)]]), [840, 840, 330]);
    strict_1.default.deepEqual(bills([[END, month(31)]]), [1020, 990]);
    strict_1.default.deepEqual(bills([[END, month(15)]]), [750, 930, 330]);
    strict_1.default.deepEqual(bills([[END, DONE]]), [2010]);
    strict_1.default.deepEqual(bills([[END, null]], { schedule: 'calendarMonth' }), [1020, 990]);
});
(0, node_test_1.default)('a rhythm that changes on the way: no day twice, none left out', () => {
    const at10July = '2027-07-10T09:00';
    strict_1.default.deepEqual(bills([
        ['2027-07-01T00:00', days(28)],
        [at10July, month(31)],
        [END, month(31)],
    ]), [840, 180, 990]);
    strict_1.default.deepEqual(bills([
        ['2027-07-01T00:00', month(31)],
        [at10July, days(28)],
        [END, days(28)],
    ]), [1020, 660, 330]);
    strict_1.default.deepEqual(bills([
        ['2027-07-01T00:00', days(28)],
        [END, DONE],
    ]), [840, 1170]);
    // Billed early by the company's own rule, then by the month.
    strict_1.default.deepEqual(bills([
        ['2027-06-17T00:00', null],
        [END, month(31)],
    ], { schedule: 'days28Reached' }), [840, 180, 990]);
});
(0, node_test_1.default)('every pair of rhythms, changed at every fifth day, comes to one bill at the end', () => {
    const answers = [
        null,
        days(7),
        days(28),
        days(10),
        month(31),
        month(15),
        DONE,
    ];
    let changed = 0;
    for (const before of answers)
        for (const after of answers)
            for (let day = 3; day < 60; day += 5) {
                const moment = new Date(Date.UTC(2027, 5, 1 + day))
                    .toISOString()
                    .slice(0, 10);
                const made = bills([
                    [`${moment}T12:00`, before],
                    [END, after],
                ], { schedule: 'days28Reached' });
                if (before !== after && made.length > 1)
                    changed += 1;
            }
    strict_1.default.ok(changed > 300, String(changed));
});
/** BATCH-275: a hire that its answers may have billed ahead. */
const hireOf = (prices, from, to) => (answer) => {
    const plan = (0, rhythm_plan_js_1.followingPlan)('days28', { ahead: true });
    const { schedule, bindings, components } = (0, rhythm_plan_js_1.answered)(plan, answer);
    const time = components[0];
    return {
        prices,
        agreed: from,
        out: from,
        back: to,
        schedule: 'days28',
        until: { at: to, charged: false },
        terms: {
            plan: { schedule, bindings },
            // Only when it is billed: how it is priced is the rule's own.
            time: 'timing' in time && time.timing ? { timing: time.timing } : {},
        },
    };
};
/** The hire is back and billed to its end, each period ahead; its first bill is
 * taken back (a credit answered "Bill it again", or a void) and the later ones
 * stand. The checkpoint of time billed ahead is the last period that had ended
 * then. What Generate bills now, under the answer of now. */
function firstBilledAgain(before, after, prices = CARD, start = '2027-06-01T00:00') {
    const use = hireOf(prices, (0, rate_start_js_1.at)(start), (0, rate_start_js_1.at)('2027-08-01T00:00'));
    const press = (answer, prior) => {
        const made = [];
        for (let k = 0; k < 40; k++) {
            const result = (0, rate_start_js_1.review)(use(answer), (0, rate_start_js_1.at)(END), prior);
            if (result.status !== 'due')
                break;
            const line = result.quote.lines[0];
            const cents = BigInt(line.differenceCents);
            strict_1.default.ok(cents >= 0n, `${String(cents)} read as billed too much`);
            if (cents)
                made.push({ amount: Number(cents), end: result.cycle.end });
            prior = {
                cents: (prior?.cents ?? 0n) + cents,
                occurrence: line.occurrence,
                periodStart: result.cycle.end,
                pins: result.quote.terms,
                pricedAt: result.quote.pricedAt,
            };
        }
        return { made, prior: prior };
    };
    const { made, prior } = press(before, undefined);
    const first = made[0];
    const again = press(after, {
        ...prior,
        cents: prior.cents - BigInt(first.amount),
        periodStart: first.end,
    });
    return {
        freed: first.amount / 100,
        made: again.made.map(({ amount }) => amount / 100),
    };
}
(0, node_test_1.default)('the first bill taken back while later ones stand: billed again under any rhythm', () => {
    // 930.00 a month from 11 June: June's 620.00 is free, July's 930.00 stands.
    // 28 days cost 860.00, less than July alone, and nothing is billed too much.
    const june = (after) => firstBilledAgain(month(31), after, { month: 930 }, '2027-06-11T00:00');
    for (const [after, made] of [
        [days(28), [620]],
        [month(31), [620]],
        [DONE, [620]],
        // Until 16 July the time costs 1,070.00: 140.00 more than July's bill.
        [month(15), [140, 480]],
        [days(7), [140, 210, 210, 60]],
    ])
        strict_1.default.deepEqual(june(after), { freed: 620, made });
    const answers = [days(7), days(28), days(10), month(31), month(15)];
    for (const before of answers)
        for (const after of [...answers, DONE]) {
            const { freed, made } = firstBilledAgain(before, after);
            strict_1.default.equal(made.reduce((sum, one) => sum + one, 0), freed, `${(0, billing_rhythm_js_1.rhythmWords)(before)}, then ${(0, billing_rhythm_js_1.rhythmWords)(after)}: ${made.join(' ')}`);
        }
});
/** What the review of a hire that is over says about bills for more time than it
 * was: the cents of its line, less than nothing when too much is billed. */
function afterReturn(bills, back, after, prices, start) {
    const from = (0, rate_start_js_1.at)(start);
    const pinned = (0, rate_start_js_1.review)(hireOf(prices, from, (0, rate_start_js_1.at)(END))(DONE), (0, rate_start_js_1.at)(END));
    strict_1.default.equal(pinned.status, 'due');
    if (pinned.status !== 'due')
        throw new Error('no bill');
    const result = (0, rate_start_js_1.review)(hireOf(prices, from, (0, rate_start_js_1.at)(back))(after), (0, rate_start_js_1.at)(END), {
        cents: BigInt(Math.round(bills.stands * 100)),
        occurrence: pinned.quote.lines[0].occurrence,
        periodStart: new Date((0, rate_start_js_1.at)(bills.checkpoint)).toISOString(),
        pins: pinned.quote.terms,
        pricedAt: pinned.quote.pricedAt,
    });
    return result.status === 'due'
        ? Number(result.quote.lines[0].differenceCents) / 100
        : 0;
}
(0, node_test_1.default)('back early under another rhythm: what is given back is what the whole hire does not cost', () => {
    // 10 days cost 600.00 and 840.00 stands; the first 7 alone cost 330.00.
    const june = '2027-06-01T00:00';
    strict_1.default.equal(afterReturn({ stands: 840, checkpoint: june }, '2027-06-11T00:00', days(7), CARD, june), -240);
    // 930.00 a month: June 620.00 and nine days of July 270.00 are 890.00.
    const month930 = (stands, after) => afterReturn({ stands, checkpoint: '2027-07-01T00:00' }, '2027-07-10T00:00', after, { month: 930 }, '2027-06-11T00:00');
    strict_1.default.equal(month930(1550, days(7)), -660);
    strict_1.default.equal(month930(930, days(28)), -40);
    // 28 days ahead and two bills of it standing, back on any day after that.
    for (let day = 1; day < 56; day += 3) {
        const back = new Date(Date.UTC(2027, 5, 1 + day)).toISOString();
        const whole = (0, rate_start_js_1.total)({
            prices: CARD,
            agreed: (0, rate_start_js_1.at)(june),
            out: (0, rate_start_js_1.at)(june),
            back: (0, rate_start_js_1.at)(`${back.slice(0, 10)}T00:00`),
        });
        for (const after of [days(7), days(10), days(28), month(15), month(31)])
            strict_1.default.equal(afterReturn({ stands: 1680, checkpoint: '2027-06-29T00:00' }, `${back.slice(0, 10)}T00:00`, after, CARD, june), whole / 100 - 1680, `${(0, billing_rhythm_js_1.rhythmWords)(after)}, back on ${back}`);
    }
});
(0, node_test_1.default)('a percentage of the time follows it under every rhythm', () => {
    const own = (0, credit_ahead_plan_js_1.aheadPlan)({});
    const { rhythm } = (0, rhythm_plan_js_1.followingPlan)('days28', { ahead: true }).bindings;
    // 100.00 a day, 400.00 a week, 1,000.00 for 28 days, and 12 % beside it.
    const plan = (0, billing_js_1.withRhythm)(billing_js_1.BillingPlanSchema.parse({
        ...own,
        bindings: { ...own.bindings, rhythm },
    }), month(31));
    const { plan: compiled, digest } = (0, terms_js_1.compileRatePlan)(plan);
    const [from, to] = [
        '2027-06-01T06:00:00.000Z',
        '2027-08-01T06:00:00.000Z',
    ];
    const bill = (asOf, billed, pins = []) => {
        const result = (0, arrears_js_1.reviewArrearsCharges)(compiled, {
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
            anchor: from,
            periodStart: billed ? '2027-07-01T06:00:00.000Z' : from,
            serviceEnd: to,
            asOf,
            basis: 'agreed',
            bands: [
                {
                    id: 'b',
                    quantity: '1',
                    intervals: [{ id: 'x', revision: '1', start: from, end: to }],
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
                    values: credit_ahead_plan_js_1.AHEAD_RATES,
                    publishedAt: '2026-01-02T00:00:00.000Z',
                },
            ],
            assignments: [],
            allocations: billed
                ? [
                    ['time', JSON.stringify(['time', 'b']), billed.time],
                    [
                        'waiver',
                        JSON.stringify(['pct', JSON.stringify(['time', 'b'])]),
                        billed.fee,
                    ],
                ].map(([componentId, occurrence, cents]) => ({
                    componentId,
                    occurrence,
                    allocatedCents: String(cents),
                    reservedCents: '0',
                }))
                : [],
            ...(pins.length && { termPins: pins }),
        });
        strict_1.default.ok(result.status === 'due');
        return {
            pins: result.quote.terms,
            lines: Object.fromEntries(result.quote.lines.map((l) => [
                l.componentId,
                Number(l.differenceCents),
            ])),
        };
    };
    const june = bill('2027-07-01T06:00:00.000Z', null);
    strict_1.default.deepEqual(june.lines, { time: 120000, waiver: 14400 });
    strict_1.default.deepEqual(bill('2027-08-01T06:00:00.000Z', { time: 120000, fee: 14400 }, june.pins)
        .lines, { time: 120000, waiver: 14400 });
});
(0, node_test_1.default)('a month that ends with a day of its own, in short months and across the clock change', () => {
    const ends = (day, from, to) => {
        const said = (0, rhythm_plan_js_1.answered)((0, rhythm_plan_js_1.followingPlan)(), month(day));
        const use = {
            prices: CARD,
            agreed: (0, rate_start_js_1.at)(from),
            out: (0, rate_start_js_1.at)(from),
            back: (0, rate_start_js_1.at)(to),
            schedule: 'days28',
            terms: { plan: { schedule: said.schedule } },
        };
        const out = [];
        let start = new Date((0, rate_start_js_1.at)(from)).toISOString();
        let prior;
        for (let k = 0; k < 9; k++) {
            const result = (0, rate_start_js_1.review)(use, (0, rate_start_js_1.at)(to) + rate_start_js_1.DAY, prior);
            if (result.status !== 'due' || !result.cycle)
                break;
            if (result.cycle.end === prior?.periodStart)
                break;
            strict_1.default.equal(result.cycle.start, start);
            start = result.cycle.end;
            out.push(result.cycle.end);
            prior = {
                cents: BigInt(result.quote.lines[0].entitlementCents),
                occurrence: result.quote.lines[0].occurrence,
                periodStart: start,
                pins: result.quote.terms,
                pricedAt: result.quote.pricedAt,
            };
        }
        return out;
    };
    const iso = (...civil) => civil.map((one) => new Date((0, rate_start_js_1.at)(one)).toISOString());
    strict_1.default.deepEqual(ends(15, '2027-01-20T09:00', '2027-04-01T09:00'), iso('2027-02-16T00:00', '2027-03-16T00:00', '2027-04-01T09:00'));
    // Through the 30th: February ends with its own last day.
    strict_1.default.deepEqual(ends(30, '2027-01-31T09:00', '2027-04-10T09:00'), iso('2027-03-01T00:00', '2027-03-31T00:00', '2027-04-10T09:00'));
    // Begun on the closing day itself, and at the first moment after it.
    strict_1.default.deepEqual(ends(15, '2027-06-15T09:00', '2027-06-20T00:00'), iso('2027-06-16T00:00', '2027-06-20T00:00'));
    strict_1.default.deepEqual(ends(15, '2027-06-16T00:00', '2027-07-20T00:00'), iso('2027-07-16T00:00', '2027-07-20T00:00'));
});
(0, node_test_1.default)('what a rule has to be, and the reader it asks for', () => {
    const plan = (0, rhythm_plan_js_1.followingPlan)();
    strict_1.default.equal((0, billing_js_1.rhythmProblem)(plan), null);
    strict_1.default.equal((0, billing_js_1.rhythmProblem)((0, rhythm_plan_js_1.followingPlan)('days28', { ahead: true })), null);
    strict_1.default.equal((0, billing_js_1.mayGiveTimeBack)(plan), false);
    strict_1.default.equal((0, billing_js_1.mayGiveTimeBack)((0, rhythm_plan_js_1.followingPlan)('days28', { ahead: true })), true);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([plan]).floor, billing_js_1.BILLING_RHYTHM_SURFACE_READER);
    strict_1.default.ok((0, billing_js_1.billingReleaseTerms)([(0, rate_start_js_1.planFor)(CARD, 'days28').plan]).floor <
        billing_js_1.BILLING_RHYTHM_SURFACE_READER);
    // An answer is never declared as if it were the design.
    strict_1.default.match((0, billing_js_1.rhythmProblem)((0, billing_js_1.withRhythm)(plan, days(28))) ?? '', /never declared/u);
    const fee = {
        components: [
            {
                id: 'fee',
                kind: 'fixed',
                base: 'enrollment',
                stage: 'afterCapBeforeTax',
                taxClassification: 'standard',
                amount: 'day',
                occurrence: {
                    kind: 'recurring',
                    cadence: { kind: 'fixedDays', days: 28 },
                    feeProration: 'none',
                },
            },
        ],
    };
    const read = billing_js_1.BillingPlanSchema.safeParse({ ...plan, ...fee });
    strict_1.default.ok(!read.success);
    strict_1.default.match(read.error.issues.map((i) => i.message).join(' '), /a fee that repeats and a meter have periods of their own/u);
});
