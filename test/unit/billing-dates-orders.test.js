"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BILLING-FOLLOWUPS-1 round 3: the orders of `billing-cover-orders`, with the
 * steps that correct a record's dates: its start moved earlier and later, its
 * end set and moved, the hand-over corrected, the return recorded, corrected
 * and undone; and a weekly fee billed when the week begins beside time.
 *
 * A running total sets an amount billed for a day the record no longer runs on
 * against another, so no line says which day it pays for. The account kept
 * here is therefore of days alone, from this test's own prices and dates:
 * whatever stands, divided by the price of a day, is the days the customer has
 * been charged for. After a press that writes they are never more than the
 * finished days the record runs on, and once nothing more is due exactly
 * those. Every order of four steps is walked, and longer ones by a fixed seed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const billing_orders_world_js_1 = require("../helpers/billing-orders-world.js");
const redate = (w, dates) => ({
    ...w,
    revision: w.revision + 1,
    dates: { ...w.dates, ...dates },
});
const reuse = (w, use) => w.dates.use && {
    ...w,
    dates: {
        ...w.dates,
        use: { ...w.dates.use, ...use, cursor: w.dates.use.cursor + 1 },
    },
};
/** Corrections of the agreed dates, a week at a time. */
const agreed = {
    'move the start earlier': (w) => w.dates.start > -7 ? redate(w, { start: w.dates.start - 7 }) : null,
    'move the start later': (w) => w.dates.start < 7 ? redate(w, { start: w.dates.start + 7 }) : null,
    'set or move the end': (w) => redate(w, {
        end: w.dates.end === null ? 14 : w.dates.end === 14 ? 7 : null,
    }),
};
/** Corrections of what was handed over and taken back. */
const used = {
    'correct the hand-over': (w) => reuse(w, { out: w.dates.use?.out === 0 ? 7 : 0 }),
    'record or correct the return': (w) => reuse(w, { back: w.dates.use?.back === 14 ? 7 : 14 }),
    'undo the return': (w) => w.dates.use?.back === null ? null : reuse(w, { back: null }),
};
const some = (all, ...names) => Object.fromEntries(names.map((name) => {
    strict_1.default.ok(all[name], name);
    return [name, all[name]];
}));
/** The weeks the record runs on now that have finished, by its own dates. */
function finishedWeeks(w) {
    const { start, end, use } = w.dates;
    // A unit still out keeps the record open; the last return can extend it.
    const until = use
        ? use.back === null
            ? null
            : Math.max(use.back, end ?? use.back)
        : end;
    const weeks = [];
    for (let week = start; week + 7 <= Math.min(billing_orders_world_js_1.TODAY, until ?? billing_orders_world_js_1.TODAY); week += 7)
        if (!use || (use.out <= week && (use.back === null || week < use.back)))
            weeks.push(week);
    return weeks;
}
const finishedDays = (w) => finishedWeeks(w).length * 7;
/** REPEAT-BILL-1: the units a week was first invoiced for, by the days its
 * invoice names; the units of now when no invoice was ever sent for it. */
function unitsOf(w, week) {
    const first = (0, billing_orders_world_js_1.storedOf)(w)
        .filter((line) => line.planId === 'daily' && line.issued)
        .sort((a, b) => a.suppliedAt.localeCompare(b.suppliedAt))
        .find((line) => line.covers.some(([from, to]) => (0, billing_orders_world_js_1.dayOf)(from) <= week && week < (0, billing_orders_world_js_1.dayOf)(to)));
    return Number(first?.quantity ?? w.units);
}
/** The weeks that have begun, for a fee billed when a week begins. */
function begunWeeks(w) {
    let weeks = 0;
    for (let week = w.dates.start; week <= billing_orders_world_js_1.TODAY && week < (w.dates.end ?? Infinity); week += 7)
        weeks += 1;
    return weeks;
}
/** The days a rule's standing charges are worth at the price of a day. A day of
 * time costs what it was first invoiced for, and time is one running total: what
 * stands pays for the finished weeks in order, those no weekly price bills. */
const worth = (w, id) => {
    const price = Number(billing_orders_world_js_1.PER_DAY[id]);
    let cents = (0, billing_orders_world_js_1.linesOf)(w)
        .filter((line) => line.planId === id)
        .reduce((sum, line) => sum + Number(line.cents), 0);
    if (id !== 'daily')
        return cents / price;
    const weekly = (0, billing_orders_world_js_1.linesOf)(w).filter((line) => line.planId === 'weekly');
    let days = 0;
    for (const week of finishedWeeks(w)) {
        if (weekly.some((line) => (0, billing_orders_world_js_1.dayOf)(line.periodStart) === week))
            continue;
        const cost = price * unitsOf(w, week);
        const paid = Math.min(cents, cost * 7);
        days += paid / cost;
        cents -= paid;
    }
    return days + cents / (price * Number(w.units));
};
/** What a press that drafts may leave behind, whatever happened before it. */
function neverTwice(before, after) {
    const known = new Set((0, billing_orders_world_js_1.linesOf)(before).map((line) => line.lineId));
    if ((0, billing_orders_world_js_1.linesOf)(after).every((line) => known.has(line.lineId)))
        return;
    const [paid, runs] = [
        worth(after, 'daily') + worth(after, 'weekly'),
        finishedDays(after),
    ];
    strict_1.default.ok(paid <= runs, `${String(paid)} days are charged for, and the record ran for ${String(runs)}`);
    if ((0, billing_orders_world_js_1.bound)(after).includes('advance'))
        strict_1.default.ok(worth(after, 'advance') <= begunWeeks(after) * 7, 'a week’s fee is charged twice');
}
/** Press until nothing is due, holding each press that wrote to the account. */
function pressOn(w) {
    let now = w;
    for (let presses = 0; presses < 8; presses += 1) {
        const pressed = (0, billing_orders_world_js_1.press)(now);
        if (pressed.kind === 'refused')
            return pressed;
        if (!pressed.wrote)
            return pressed;
        neverTwice(now, pressed.world);
        now = pressed.world;
    }
    return strict_1.default.fail('pressing Generate must come to an end');
}
function holds(w) {
    if (!(0, billing_orders_world_js_1.bound)(w).length)
        return undefined;
    const settled = pressOn(w);
    if (settled.kind === 'refused') {
        strict_1.default.match(settled.why, /^billing\./u);
        return settled;
    }
    const done = settled.world;
    // A record that ran on no finished day owes nothing; an old charge is then
    // for a credit note, and nothing was drafted beside it.
    if (finishedDays(done) === 0)
        return settled;
    strict_1.default.equal(worth(done, 'daily') + worth(done, 'weekly'), finishedDays(done), 'every finished day must be billed once, or refused by name');
    if ((0, billing_orders_world_js_1.bound)(done).includes('advance'))
        strict_1.default.equal(worth(done, 'advance'), begunWeeks(done) * 7);
    return settled;
}
/** Every refusal over old charges leads out from where the record is, given
 * what pressing on came to there. */
function leadsOut(w, first) {
    if (!first)
        return;
    let now = w;
    let settled = first;
    for (let tries = 0; tries < 8 && settled; tries += 1) {
        if (settled.kind === 'done' ||
            settled.why !== 'billing.coverageUnknown' ||
            !settled.charges.length)
            return;
        const stale = settled.charges.find((line) => !(0, billing_orders_world_js_1.sendable)(now, line));
        now = stale
            ? { ...now, rules: [...now.rules, [stale.planId]] }
            : (0, billing_orders_world_js_1.mark)(now, new Set(settled.charges.map((l) => l.documentId)), {
                issued: true,
                released: true,
            });
        settled = holds(now);
    }
    strict_1.default.fail('the ways out a refusal offers must lead out');
}
/** Longer orders, chosen by a fixed seed: the same ones on every run. */
function longerOrders(starts, taken, check, { orders, length }) {
    let seed = 0x2f6e2b1;
    const pick = (n) => {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
        return Math.floor((seed / 2 ** 32) * n);
    };
    const names = Object.keys(taken);
    for (let order = 0; order < orders; order += 1) {
        const [name, start] = starts[order % starts.length];
        const path = [name];
        let now = start;
        try {
            while (path.length <= length) {
                const next = names[pick(names.length)];
                path.push(next);
                now = taken[next](now) ?? now;
                check(now);
            }
        }
        catch (error) {
            throw new Error(`${path.join(' > ')}: ${error.message}`, {
                cause: error,
            });
        }
    }
}
const LONGER = { orders: 1_500, length: 9 };
const replaced = (0, billing_orders_world_js_1.steps)(([now]) => [now === 'daily' ? 'weekly' : 'daily']);
/** A press is held to the account wherever a step takes one. */
const watched = (taken) => Object.fromEntries(Object.entries(taken).map(([name, step]) => [
    name,
    name === 'bill' || name === 'draft'
        ? (w) => {
            const then = step(w);
            if (then)
                neverTwice(w, then);
            return then;
        }
        : step,
]));
const TWICE = 'a day paid for once is never charged again, whatever date was corrected';
for (const [name, use, dates] of [
    ['its agreed dates', null, agreed],
    [
        'hand-over to return',
        { out: 0, back: null, cursor: 1 },
        {
            ...used,
            ...some(agreed, 'move the start earlier', 'move the start later'),
        },
    ],
])
    (0, node_test_1.default)(`every order of four steps, billed by ${name}: ${TWICE}`, (t) => {
        const taken = watched({ ...replaced, ...dates });
        const starts = ['daily', 'weekly'].flatMap((id) => {
            const fresh = {
                ...billing_orders_world_js_1.FRESH,
                moves: true,
                dates: { start: 0, end: null, use },
                rules: [[id]],
            };
            return [
                [`${id} rule`, fresh],
                [`${id} rule, a week billed`, (0, billing_orders_world_js_1.once)(fresh, replaced.bill, 1)],
                [`${id} rule, two weeks billed`, (0, billing_orders_world_js_1.once)(fresh, replaced.bill, 2)],
            ];
        });
        const check = (w) => {
            leadsOut(w, holds(w));
        };
        const walked = (0, billing_orders_world_js_1.everyOrder)(starts, taken, check, 4);
        longerOrders(starts, taken, check, LONGER);
        t.diagnostic(`${String(walked.orders)} orders of up to four, ${String(walked.worlds)} different records; ${String(LONGER.orders)} orders of ${String(LONGER.length)}`);
        strict_1.default.ok(walked.worlds > 500, 'the walk must reach many records');
    });
(0, node_test_1.default)('every order of four steps: time beside a weekly fee billed in advance goes on after the fee rule is gone', (t) => {
    const taken = watched({
        ...(0, billing_orders_world_js_1.steps)((now) => (now.length === 2 ? ['daily'] : ['daily', 'advance'])),
        ...agreed,
    });
    const time = { ...billing_orders_world_js_1.FRESH, moves: true, rules: [['daily']] };
    const both = { ...time, rules: [['daily'], ['daily', 'advance']] };
    const bill = taken.bill;
    const starts = [
        ['time', time],
        ['time and a fee in advance', both],
        ['time and a fee in advance, a week billed', (0, billing_orders_world_js_1.once)(both, bill, 1)],
        ['time and a fee in advance, two weeks billed', (0, billing_orders_world_js_1.once)(both, bill, 2)],
    ];
    const check = (w) => {
        const settled = holds(w);
        leadsOut(w, settled);
        if (settled?.kind !== 'refused' ||
            settled.why !== 'billing.coverageUnknown' ||
            !settled.charges.length)
            return;
        // Refused only over a fee no press ever drafted beside time.
        const pressed = (id) => new Set((0, billing_orders_world_js_1.storedOf)(w)
            .filter((line) => line.planId === id)
            .map((line) => line.pressId));
        strict_1.default.ok(settled.charges.some((fee) => fee.planId === 'advance' && !pressed('daily').has(fee.pressId)), 'time beside a fee billed in advance must go on');
    };
    const walked = (0, billing_orders_world_js_1.everyOrder)(starts, taken, check, 4);
    longerOrders(starts, taken, check, LONGER);
    t.diagnostic(`${String(walked.orders)} orders of up to four, ${String(walked.worlds)} different records; ${String(LONGER.orders)} orders of ${String(LONGER.length)}`);
    strict_1.default.ok(walked.worlds > 500, 'the walk must reach many records');
});
