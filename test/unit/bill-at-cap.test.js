"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILL-AT-CAP-1: a rule may bill an invoice period as soon as its price can no
 * longer change (`schedule.orWhen: 'priceReached'`), pure. The moment is
 * compared with this file's own search; whatever way a hire is billed in
 * between, the bills add up to the price of the whole hire.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_js_1 = require("../../packages/canonical-model/src/billing.js");
const rate_price_words_js_1 = require("../../packages/customization/src/rate-price-words.js");
const billing_quote_js_1 = require("../../packages/postgres-provider/src/billing-quote.js");
const quote_js_1 = require("../../packages/domain/src/billing/quote.js");
const rate_start_js_1 = require("../helpers/rate-start.js");
const MINUTE = 60_000;
const LONG = { hour: 25, day: 100, week: 400, fourWeek: 1000 };
const agreed = (0, rate_start_js_1.at)('2026-05-04T10:00');
const hire = (more = {}) => ({
    prices: LONG,
    agreed,
    out: agreed,
    back: Infinity,
    schedule: 'days28Reached',
    ...more,
});
/** The whole hire billed once, after it ended. */
const whole = (use) => (0, rate_start_js_1.total)({ ...use, schedule: 'end' });
/** What a press of Generate at `asOf` drafts, and the coverage it leaves. */
function press(use, asOf, prior) {
    const result = (0, rate_start_js_1.review)(use, asOf, prior);
    if (result.status !== 'due')
        return { cents: 0n, prior, result };
    const line = result.quote.lines[0];
    const cents = BigInt(line.differenceCents);
    const end = result.cycle.end;
    const later = !prior || Date.parse(end) > Date.parse(prior.periodStart)
        ? end
        : prior.periodStart;
    return {
        cents,
        result,
        prior: {
            cents: (prior?.cents ?? 0n) + cents,
            occurrence: line.occurrence,
            periodStart: later,
            pins: result.quote.terms,
        },
    };
}
/** Pressed until nothing more is due at this moment. */
function pressAll(use, asOf, prior) {
    const bills = [];
    for (let k = 0; k < 12; k++) {
        const next = press(use, asOf, prior);
        strict_1.default.ok(next.cents >= 0n, 'a bill took back what an earlier one charged');
        if (next.cents)
            bills.push(next.cents);
        if (next.prior?.periodStart === prior?.periodStart && !next.cents)
            break;
        prior = next.prior;
    }
    return { bills, prior };
}
const cycleOf = (result) => result.status === 'due' && result.cycle
    ? [result.cycle.start, result.cycle.end].map((x) => Date.parse(x))
    : null;
(0, node_test_1.default)('the worked example: nothing after 15 days and 3 hours, the whole 28 days from the next minute', () => {
    const end = agreed + 28 * rate_start_js_1.DAY;
    for (const elapsed of [rate_start_js_1.HOUR, 14 * rate_start_js_1.DAY, 15 * rate_start_js_1.DAY, 15 * rate_start_js_1.DAY + 3 * rate_start_js_1.HOUR]) {
        const early = (0, rate_start_js_1.review)(hire(), agreed + elapsed);
        strict_1.default.equal(early.status, 'notDue', 'the early bill is made before its price is reached');
        strict_1.default.deepEqual('next' in early && early.next, {
            start: new Date(agreed).toISOString(),
            end: new Date(end).toISOString(),
            from: new Date(agreed + 15 * rate_start_js_1.DAY + 3 * rate_start_js_1.HOUR).toISOString(),
        });
    }
    for (const elapsed of [15 * rate_start_js_1.DAY + 3 * rate_start_js_1.HOUR + 1, 15 * rate_start_js_1.DAY + 4 * rate_start_js_1.HOUR]) {
        const bill = press(hire(), agreed + elapsed);
        strict_1.default.equal(bill.cents, 100000n);
        strict_1.default.deepEqual(cycleOf(bill.result), [agreed, end]);
        strict_1.default.ok(bill.result.status === 'due');
        strict_1.default.equal(bill.result.quote.inputs.evidence.owed, 'priceReached');
        // Pressed again: the same period, nothing new, at any later moment.
        for (const later of [elapsed, 20 * rate_start_js_1.DAY, 28 * rate_start_js_1.DAY - 1])
            strict_1.default.equal(press(hire(), agreed + later, bill.prior).cents, 0n, 'the period is billed twice');
    }
    // The same period reviewed after its end is owed because it ended.
    const late = press(hire(), end + rate_start_js_1.HOUR);
    strict_1.default.equal(late.cents, 100000n);
    strict_1.default.ok(late.result.status === 'due');
    strict_1.default.equal(late.result.quote.inputs.evidence.owed, undefined);
});
(0, node_test_1.default)('back on day 20 costs nothing more and gives nothing back; day 30 costs two days', () => {
    const { prior } = press(hire(), agreed + 15 * rate_start_js_1.DAY + 4 * rate_start_js_1.HOUR);
    for (const [out, cents] of [
        [16 * rate_start_js_1.DAY, 0n],
        [20 * rate_start_js_1.DAY, 0n],
        [28 * rate_start_js_1.DAY, 0n],
        [30 * rate_start_js_1.DAY, 20000n],
    ]) {
        const use = hire({ back: agreed + out });
        const { bills } = pressAll(use, agreed + 31 * rate_start_js_1.DAY, prior);
        strict_1.default.equal((0, rate_start_js_1.sum)(bills), Number(cents), `back after ${String(out / rate_start_js_1.DAY)} days: the early bill is corrected`);
        strict_1.default.equal(Number(prior.cents) + (0, rate_start_js_1.sum)(bills), whole(use));
    }
});
(0, node_test_1.default)('a 28-day price that is never the cheapest: billed once the others can cost no more, day 28 at the latest', () => {
    const use = hire({ prices: { ...LONG, fourWeek: 5000 } });
    // Three weeks and four started days cost what four weeks cost.
    strict_1.default.equal((0, rate_start_js_1.review)(use, agreed + 24 * rate_start_js_1.DAY).status, 'notDue');
    const { result, cents } = press(use, agreed + 24 * rate_start_js_1.DAY + 4 * rate_start_js_1.HOUR);
    strict_1.default.equal(cents, 160000n);
    strict_1.default.deepEqual(cycleOf(result), [agreed, agreed + 28 * rate_start_js_1.DAY]);
    strict_1.default.equal(press(use, agreed + 28 * rate_start_js_1.DAY).cents, 160000n);
});
(0, node_test_1.default)('a pause that is still open does not make a price final', () => {
    const use = hire({
        pauses: [[agreed + 14 * rate_start_js_1.DAY, agreed + 60 * rate_start_js_1.DAY]],
    });
    const waits = (0, rate_start_js_1.review)(use, agreed + 16 * rate_start_js_1.DAY);
    strict_1.default.equal(waits.status, 'notDue', 'a paused hire is billed too soon');
    strict_1.default.equal(press(use, agreed + 28 * rate_start_js_1.DAY).cents, 80000n);
});
(0, node_test_1.default)('a corrected hand-over: nothing before the period ends, then only the difference', () => {
    const { prior } = press(hire(), agreed + 15 * rate_start_js_1.DAY + 4 * rate_start_js_1.HOUR);
    const later = hire({ out: agreed + 5 * rate_start_js_1.DAY });
    strict_1.default.equal((0, rate_start_js_1.review)(later, agreed + 16 * rate_start_js_1.DAY, prior).status, 'notDue');
    strict_1.default.equal(press(later, agreed + 28 * rate_start_js_1.DAY, prior).cents, 0n);
    // The second period billed early, then the hand-over corrected: the first
    // period alone is never compared with both bills.
    const both = press(hire(), agreed + 43 * rate_start_js_1.DAY + 4 * rate_start_js_1.HOUR, prior);
    strict_1.default.equal(both.cents, 100000n);
    strict_1.default.equal((0, rate_start_js_1.review)(later, agreed + 44 * rate_start_js_1.DAY, both.prior).status, 'notDue', 'two bills are compared with one period');
    // The same after a pause recorded late: a period now ends before both bills.
    const paused = hire({ pauses: [[agreed + 20 * rate_start_js_1.DAY, agreed + 41 * rate_start_js_1.DAY]] });
    strict_1.default.equal((0, rate_start_js_1.review)(paused, agreed + 44 * rate_start_js_1.DAY, both.prior).status, 'notDue', 'two bills are compared with one period');
    // Four weeks of pause: the period that ends then costs less than both bills,
    // and the hire goes on to cost more. Only its own end asks for a credit.
    const longer = [[agreed + 10 * rate_start_js_1.DAY, agreed + 41 * rate_start_js_1.DAY]];
    strict_1.default.equal((0, rate_start_js_1.sum)(pressAll(hire({ pauses: longer, back: agreed + 100 * rate_start_js_1.DAY }), agreed + 101 * rate_start_js_1.DAY, both.prior).bills), 80000, 'the rest of a corrected hire is never billed');
    strict_1.default.equal(press(hire({ pauses: longer, back: agreed + 60 * rate_start_js_1.DAY }), agreed + 101 * rate_start_js_1.DAY, both.prior).cents, BigInt(whole(hire({ pauses: longer, back: agreed + 60 * rate_start_js_1.DAY }))) - 200000n, 'a credit that is owed is not said');
});
(0, node_test_1.default)('the evidence says why, and a replay from it proves it again', () => {
    const { result } = press(hire(), agreed + 20 * rate_start_js_1.DAY);
    strict_1.default.ok(result.status === 'due');
    const stored = JSON.parse(JSON.stringify(result.quote));
    const replay = (0, quote_js_1.replayBillingQuote)(stored);
    strict_1.default.equal(replay.resultDigest, result.quote.resultDigest);
    strict_1.default.equal(replay.lines[0].entitlementCents, '100000');
    const forged = (more) => ({
        ...stored,
        inputs: {
            ...stored.inputs,
            evidence: { ...stored.inputs.evidence, ...more },
        },
    });
    strict_1.default.throws(() => (0, quote_js_1.replayBillingQuote)(forged({ asOf: new Date(agreed + 10 * rate_start_js_1.DAY).toISOString() })), /price of the period is not reached/u);
    const unsaid = forged({});
    delete unsaid.inputs.evidence.owed;
    strict_1.default.throws(() => (0, quote_js_1.replayBillingQuote)(unsaid), /not delivered/u);
});
(0, node_test_1.default)('any split of a hire adds up to the price of the whole hire', (t) => {
    // A small generator of its own, so a failure names its case.
    let seed = 28;
    const random = (n) => {
        seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
        return Math.floor((seed / 2_147_483_648) * n);
    };
    const sets = [
        LONG,
        { hour: 25, day: 100, week: 400, fourWeek: 5000 },
        { day: 100, week: 400, fourWeek: 1000 },
        { hour: 10, day: 70, week: 290, fourWeek: 777 },
        { hour: 25, day: 100, week: 400, fourWeek: 1000, month: 1050 },
        { day: 90, fourWeek: 1300, month: 1200 },
        { hour: 25, day: 100, week: 400, month: 1000 },
        { day: 100, week: 400 },
    ];
    // An ordinary spring, and hires across both clock changes.
    const starts = [
        '2026-05-04T10:00',
        '2026-02-20T09:00',
        '2026-10-20T01:30',
        '2026-10-31T23:15',
    ].map(rate_start_js_1.at);
    const until = Date.now() + 45_000;
    let hires = 0, early = 0;
    for (; hires < 400 && Date.now() < until; hires++) {
        const prices = sets[hires % sets.length];
        const start = starts[random(starts.length)];
        const out = start + [0, 0, rate_start_js_1.HOUR, 3 * rate_start_js_1.DAY, 19 * rate_start_js_1.DAY, random(500) * rate_start_js_1.HOUR][random(6)];
        const length = rate_start_js_1.HOUR + random(120 * 24) * rate_start_js_1.HOUR + random(2) * random(60) * MINUTE;
        const back = out + length;
        // The return first agreed or expected may be another one: extended.
        const use = {
            prices,
            agreed: start,
            out,
            back,
            schedule: 'days28Reached',
        };
        let prior;
        const bills = [];
        const moments = [
            ...Array.from({ length: random(7) }, () => start + random((back - start) / rate_start_js_1.HOUR + 1) * rate_start_js_1.HOUR),
            back + random(40) * rate_start_js_1.DAY,
        ].sort((a, b) => a - b);
        for (const asOf of moments) {
            if (asOf <= start)
                continue;
            if (asOf < out)
                continue;
            const pressed = pressAll(use, asOf, prior);
            if (asOf < back && pressed.bills.length)
                early++;
            // What is billed is never more than the time billed for can cost.
            bills.push(...pressed.bills);
            prior = pressed.prior;
            strict_1.default.equal(pressAll(use, asOf, prior).bills.length, 0, 'billed twice');
        }
        strict_1.default.equal((0, rate_start_js_1.sum)(bills), whole(use), `the bills do not add up: ${JSON.stringify({ hires, prices, start, out, back, moments })}`);
    }
    t.diagnostic(`${String(hires)} hires, ${String(early)} bills before the return`);
    strict_1.default.ok(hires >= 100 && early > 50);
});
(0, node_test_1.default)('the moment is the first at which an independent search finds the price of the whole period', () => {
    for (const prices of [
        LONG,
        { hour: 10, day: 70, week: 290, fourWeek: 777 },
        { day: 100, week: 400 },
    ])
        for (const from of [
            '2026-05-04T10:00',
            '2026-02-20T09:00',
            '2026-10-20T01:30',
        ]) {
            const start = (0, rate_start_js_1.at)(from);
            const end = (0, rate_start_js_1.instantOf)((0, rate_start_js_1.wallOf)(start) + 28 * rate_start_js_1.DAY);
            const hours = Array.from({ length: Math.round((end - start) / rate_start_js_1.HOUR) }, (_, k) => start + (k + 1) * rate_start_js_1.HOUR);
            const costs = (0, rate_start_js_1.cheapest)(prices, start, hours);
            const first = hours[costs.findIndex((c) => c === costs.at(-1))] - rate_start_js_1.HOUR;
            const early = (0, rate_start_js_1.review)(hire({ prices, agreed: start, out: start }), start + 2 * rate_start_js_1.HOUR);
            strict_1.default.ok(early.status === 'notDue' && 'next' in early);
            const found = Date.parse(early.next.from);
            // On a clock change a started hour is another part of a day, so the
            // minute can lie inside the hour the search steps over.
            strict_1.default.ok(found >= first && found < first + rate_start_js_1.HOUR, `${from}: ${early.next.from} is not in the hour from ${new Date(first).toISOString()}`);
            if (from.includes('-05-'))
                strict_1.default.equal(found, first);
        }
});
(0, node_test_1.default)('refused, in words, where the price could still change or the bill could not say why', () => {
    const { plan } = (0, rate_start_js_1.planFor)(LONG, 'days28Reached');
    const time = plan.components[0];
    const why = (more) => {
        const parsed = billing_js_1.BillingPlanSchema.safeParse({ ...plan, ...more });
        return parsed.success
            ? ''
            : parsed.error.issues.map((i) => i.message).join();
    };
    const money = (id) => ({
        kind: 'money',
        id,
        currency: 'CAD',
        scale: 2,
    });
    strict_1.default.equal(why({}), '');
    for (const [more, reason] of [
        [{ pricingWindow: 'fourWeek' }, /a new price can still arrive/u],
        [
            {
                components: [
                    { ...time, combination: { rule: 'ladder', capAtNextTier: false } },
                ],
            },
            /more time can cost less/u,
        ],
        [
            { components: [{ ...time, combination: { rule: 'prorate' } }] },
            /more time can cost less/u,
        ],
        [
            { components: [{ ...time, partial: { hour: 'prorate' } }] },
            /moves with every minute/u,
        ],
        [
            {
                components: [{ ...time, minimumDuration: { period: 'day', count: 2 } }],
            },
            /a minimum/u,
        ],
        [{ components: [{ ...time, cap: { rate: 'week', times: 2 } }] }, /a cap/u],
        [
            {
                slots: [...plan.slots, { kind: 'percentage', id: 'off', scale: 0 }],
                components: [
                    {
                        ...time,
                        timing: { when: 'arrears' },
                        discount: { kind: 'percent', rate: 'off', reason: 'x' },
                    },
                ],
            },
            /a discount/u,
        ],
        [
            {
                slots: [...plan.slots, money('fee')],
                components: [
                    time,
                    {
                        id: 'fee',
                        kind: 'fixed',
                        base: 'enrollment',
                        stage: 'afterCapBeforeTax',
                        taxClassification: 'standard',
                        amount: 'fee',
                        occurrence: { kind: 'oneOff', at: 'serviceStart' },
                    },
                ],
            },
            /metered use is not known/u,
        ],
        [
            {
                slots: [money('day')],
                components: [{ ...time, rates: { day: 'day' } }],
            },
            /several time prices/u,
        ],
    ])
        strict_1.default.match(why(more), reason, `a rule whose price could still fall is accepted: ${JSON.stringify(more)}`);
});
(0, node_test_1.default)('a rule without the setting keeps its bytes and its reader', () => {
    const plain = (0, rate_start_js_1.planFor)(LONG, 'days28').plan;
    strict_1.default.equal(JSON.stringify(plain.schedule), '{"kind":"fixedDays","days":28}');
    strict_1.default.ok((0, billing_js_1.billingReleaseTerms)([plain]).floor < billing_js_1.BILLING_PRICE_REACHED_SURFACE_READER);
    strict_1.default.equal((0, billing_js_1.billingReleaseTerms)([(0, rate_start_js_1.planFor)(LONG, 'days28Reached').plan]).floor, billing_js_1.BILLING_PRICE_REACHED_SURFACE_READER);
    const before = (0, rate_start_js_1.review)(hire({ schedule: 'days28' }), agreed + 20 * rate_start_js_1.DAY);
    strict_1.default.deepEqual(before, { status: 'notDue' });
});
(0, node_test_1.default)('the words say why and since when, and what is waited for', () => {
    const { plan } = (0, rate_start_js_1.planFor)(LONG, 'days28Reached');
    const bound = {
        ...plan,
        bindings: { agreedInterval: { zone: rate_start_js_1.ZONE } },
    };
    const { result } = press(hire(), agreed + 16 * rate_start_js_1.DAY);
    strict_1.default.ok(result.status === 'due');
    strict_1.default.equal((0, rate_price_words_js_1.timeChargeWords)(bound, result.quote.timeWindows, {
        before: '0',
        now: '100000',
    }), 'Whole 28 days, 4 May to 1 Jun: the 28-day price was reached on 19 May. 4 weeks, counted from the hand-over on 4 May, 10:00: 4-week rate 1,000.00, cheaper than 4 x 400.00.');
    const waits = (0, rate_start_js_1.review)(hire(), agreed + 2 * rate_start_js_1.DAY);
    strict_1.default.ok(waits.status === 'notDue' && 'next' in waits);
    strict_1.default.equal((0, rate_price_words_js_1.nextDueWords)(bound, waits.next), 'The whole 28 days, 4 May to 1 Jun, are not due yet: more time can still cost more. If it goes on, their price is reached on 19 May, 13:00 and they can be billed from then; at the latest on 1 Jun, 10:00.');
});
(0, node_test_1.default)('MERGE-RECORDS-1: the day of the next bill is the one its price is reached on, and none is promised while too much is billed', () => {
    const { plan } = (0, rate_start_js_1.planFor)(LONG, 'days28Reached');
    const asOf = agreed + 14 * rate_start_js_1.DAY;
    const evidence = {
        zone: rate_start_js_1.ZONE,
        anchor: new Date(agreed).toISOString(),
        periodStart: new Date(agreed).toISOString(),
        asOf: new Date(asOf).toISOString(),
        serviceEnd: null,
    };
    const early = (0, rate_start_js_1.review)(hire(), asOf);
    strict_1.default.ok('next' in early && early.next);
    strict_1.default.deepEqual((0, billing_quote_js_1.upcomingCharge)(plan, evidence, early.next), {
        day: '2026-05-19',
    });
    // No time charged yet: at the latest when the period ends.
    strict_1.default.deepEqual((0, billing_quote_js_1.upcomingCharge)(plan, evidence, { ...early.next, from: null }), { day: '2026-06-01' });
    strict_1.default.deepEqual((0, billing_quote_js_1.upcomingCharge)(plan, evidence), { day: null });
});
