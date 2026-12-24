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
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bound,
  dayOf,
  everyOrder,
  FRESH,
  linesOf,
  mark,
  once,
  PER_DAY,
  press,
  sendable,
  steps,
  storedOf,
  TODAY,
  type Dates,
  type RuleId,
  type World,
} from '../helpers/billing-orders-world.js';

type Step = (w: World) => World | null;
type Steps = Record<string, Step>;

const redate = (w: World, dates: Partial<Dates>): World => ({
  ...w,
  revision: w.revision + 1,
  dates: { ...w.dates, ...dates },
});
const reuse = (w: World, use: { out?: number; back?: number | null }) =>
  w.dates.use && {
    ...w,
    dates: {
      ...w.dates,
      use: { ...w.dates.use, ...use, cursor: w.dates.use.cursor + 1 },
    },
  };
/** Corrections of the agreed dates, a week at a time. */
const agreed: Steps = {
  'move the start earlier': (w) =>
    w.dates.start > -7 ? redate(w, { start: w.dates.start - 7 }) : null,
  'move the start later': (w) =>
    w.dates.start < 7 ? redate(w, { start: w.dates.start + 7 }) : null,
  'set or move the end': (w) =>
    redate(w, {
      end: w.dates.end === null ? 14 : w.dates.end === 14 ? 7 : null,
    }),
};
/** Corrections of what was handed over and taken back. */
const used: Steps = {
  'correct the hand-over': (w) =>
    reuse(w, { out: w.dates.use?.out === 0 ? 7 : 0 }),
  'record or correct the return': (w) =>
    reuse(w, { back: w.dates.use?.back === 14 ? 7 : 14 }),
  'undo the return': (w) =>
    w.dates.use?.back === null ? null : reuse(w, { back: null }),
};
const some = (all: Steps, ...names: string[]): Steps =>
  Object.fromEntries(
    names.map((name) => {
      assert.ok(all[name], name);
      return [name, all[name]];
    }),
  );

/** The weeks the record runs on now that have finished, by its own dates. */
function finishedWeeks(w: World) {
  const { start, end, use } = w.dates;
  // A unit still out keeps the record open; the last return can extend it.
  const until = use
    ? use.back === null
      ? null
      : Math.max(use.back, end ?? use.back)
    : end;
  const weeks: number[] = [];
  for (let week = start; week + 7 <= Math.min(TODAY, until ?? TODAY); week += 7)
    if (!use || (use.out <= week && (use.back === null || week < use.back)))
      weeks.push(week);
  return weeks;
}
const finishedDays = (w: World) => finishedWeeks(w).length * 7;
/** REPEAT-BILL-1: the units a week was first invoiced for, by the days its
 * invoice names; the units of now when no invoice was ever sent for it. */
function unitsOf(w: World, week: number) {
  const first = storedOf(w)
    .filter((line) => line.planId === 'daily' && line.issued)
    .sort((a, b) => a.suppliedAt.localeCompare(b.suppliedAt))
    .find((line) =>
      line.covers!.some(
        ([from, to]) => dayOf(from) <= week && week < dayOf(to),
      ),
    );
  return Number(first?.quantity ?? w.units);
}
/** The weeks that have begun, for a fee billed when a week begins. */
function begunWeeks(w: World) {
  let weeks = 0;
  for (
    let week = w.dates.start;
    week <= TODAY && week < (w.dates.end ?? Infinity);
    week += 7
  )
    weeks += 1;
  return weeks;
}
/** The days a rule's standing charges are worth at the price of a day. A day of
 * time costs what it was first invoiced for, and time is one running total: what
 * stands pays for the finished weeks in order, those no weekly price bills. */
const worth = (w: World, id: RuleId) => {
  const price = Number(PER_DAY[id]);
  let cents = linesOf(w)
    .filter((line) => line.planId === id)
    .reduce((sum, line) => sum + Number(line.cents), 0);
  if (id !== 'daily') return cents / price;
  const weekly = linesOf(w).filter((line) => line.planId === 'weekly');
  let days = 0;
  for (const week of finishedWeeks(w)) {
    if (weekly.some((line) => dayOf(line.periodStart) === week)) continue;
    const cost = price * unitsOf(w, week);
    const paid = Math.min(cents, cost * 7);
    days += paid / cost;
    cents -= paid;
  }
  return days + cents / (price * Number(w.units));
};

/** What a press that drafts may leave behind, whatever happened before it. */
function neverTwice(before: World, after: World) {
  const known = new Set(linesOf(before).map((line) => line.lineId));
  if (linesOf(after).every((line) => known.has(line.lineId))) return;
  const [paid, runs] = [
    worth(after, 'daily') + worth(after, 'weekly'),
    finishedDays(after),
  ];
  assert.ok(
    paid <= runs,
    `${String(paid)} days are charged for, and the record ran for ${String(runs)}`,
  );
  if (bound(after).includes('advance'))
    assert.ok(
      worth(after, 'advance') <= begunWeeks(after) * 7,
      'a week’s fee is charged twice',
    );
}
/** Press until nothing is due, holding each press that wrote to the account. */
function pressOn(w: World) {
  let now = w;
  for (let presses = 0; presses < 8; presses += 1) {
    const pressed = press(now);
    if (pressed.kind === 'refused') return pressed;
    if (!pressed.wrote) return pressed;
    neverTwice(now, pressed.world);
    now = pressed.world;
  }
  return assert.fail('pressing Generate must come to an end');
}
function holds(w: World) {
  if (!bound(w).length) return undefined;
  const settled = pressOn(w);
  if (settled.kind === 'refused') {
    assert.match(settled.why, /^billing\./u);
    return settled;
  }
  const done = settled.world;
  // A record that ran on no finished day owes nothing; an old charge is then
  // for a credit note, and nothing was drafted beside it.
  if (finishedDays(done) === 0) return settled;
  assert.equal(
    worth(done, 'daily') + worth(done, 'weekly'),
    finishedDays(done),
    'every finished day must be billed once, or refused by name',
  );
  if (bound(done).includes('advance'))
    assert.equal(worth(done, 'advance'), begunWeeks(done) * 7);
  return settled;
}
/** Every refusal over old charges leads out from where the record is, given
 * what pressing on came to there. */
function leadsOut(w: World, first: ReturnType<typeof holds>) {
  if (!first) return;
  let now = w;
  let settled: ReturnType<typeof holds> = first;
  for (let tries = 0; tries < 8 && settled; tries += 1) {
    if (
      settled.kind === 'done' ||
      settled.why !== 'billing.coverageUnknown' ||
      !settled.charges.length
    )
      return;
    const stale = settled.charges.find((line) => !sendable(now, line));
    now = stale
      ? { ...now, rules: [...now.rules, [stale.planId]] }
      : mark(now, new Set(settled.charges.map((l) => l.documentId)), {
          issued: true,
          released: true,
        });
    settled = holds(now);
  }
  assert.fail('the ways out a refusal offers must lead out');
}

/** Longer orders, chosen by a fixed seed: the same ones on every run. */
function longerOrders(
  starts: readonly (readonly [string, World])[],
  taken: Steps,
  check: (w: World) => void,
  { orders, length }: { orders: number; length: number },
) {
  let seed = 0x2f6e2b1;
  const pick = (n: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  };
  const names = Object.keys(taken);
  for (let order = 0; order < orders; order += 1) {
    const [name, start] = starts[order % starts.length]!;
    const path = [name];
    let now = start;
    try {
      while (path.length <= length) {
        const next = names[pick(names.length)]!;
        path.push(next);
        now = taken[next]!(now) ?? now;
        check(now);
      }
    } catch (error) {
      throw new Error(`${path.join(' > ')}: ${(error as Error).message}`, {
        cause: error,
      });
    }
  }
}

const LONGER = { orders: 1_500, length: 9 };
const replaced = steps(([now]) => [now === 'daily' ? 'weekly' : 'daily']);
/** A press is held to the account wherever a step takes one. */
const watched = (taken: Steps): Steps =>
  Object.fromEntries(
    Object.entries(taken).map(([name, step]) => [
      name,
      name === 'bill' || name === 'draft'
        ? (w: World) => {
            const then = step(w);
            if (then) neverTwice(w, then);
            return then;
          }
        : step,
    ]),
  );
const TWICE =
  'a day paid for once is never charged again, whatever date was corrected';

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
] as const)
  test(`every order of four steps, billed by ${name}: ${TWICE}`, (t) => {
    const taken = watched({ ...replaced, ...dates });
    const starts = (['daily', 'weekly'] as const).flatMap((id) => {
      const fresh: World = {
        ...FRESH,
        moves: true,
        dates: { start: 0, end: null, use },
        rules: [[id]],
      };
      return [
        [`${id} rule`, fresh],
        [`${id} rule, a week billed`, once(fresh, replaced.bill, 1)],
        [`${id} rule, two weeks billed`, once(fresh, replaced.bill, 2)],
      ] as const;
    });
    const check = (w: World) => {
      leadsOut(w, holds(w));
    };
    const walked = everyOrder(starts, taken, check, 4);
    longerOrders(starts, taken, check, LONGER);
    t.diagnostic(
      `${String(walked.orders)} orders of up to four, ${String(walked.worlds)} different records; ${String(LONGER.orders)} orders of ${String(LONGER.length)}`,
    );
    assert.ok(walked.worlds > 500, 'the walk must reach many records');
  });

test('every order of four steps: time beside a weekly fee billed in advance goes on after the fee rule is gone', (t) => {
  const taken = watched({
    ...steps((now) => (now.length === 2 ? ['daily'] : ['daily', 'advance'])),
    ...agreed,
  });
  const time: World = { ...FRESH, moves: true, rules: [['daily']] };
  const both: World = { ...time, rules: [['daily'], ['daily', 'advance']] };
  const bill = taken.bill!;
  const starts = [
    ['time', time],
    ['time and a fee in advance', both],
    ['time and a fee in advance, a week billed', once(both, bill, 1)],
    ['time and a fee in advance, two weeks billed', once(both, bill, 2)],
  ] as const;
  const check = (w: World) => {
    const settled = holds(w);
    leadsOut(w, settled);
    if (
      settled?.kind !== 'refused' ||
      settled.why !== 'billing.coverageUnknown' ||
      !settled.charges.length
    )
      return;
    // Refused only over a fee no press ever drafted beside time.
    const pressed = (id: RuleId) =>
      new Set(
        storedOf(w)
          .filter((line) => line.planId === id)
          .map((line) => line.pressId),
      );
    assert.ok(
      settled.charges.some(
        (fee) => fee.planId === 'advance' && !pressed('daily').has(fee.pressId),
      ),
      'time beside a fee billed in advance must go on',
    );
  };
  const walked = everyOrder(starts, taken, check, 4);
  longerOrders(starts, taken, check, LONGER);
  t.diagnostic(
    `${String(walked.orders)} orders of up to four, ${String(walked.worlds)} different records; ${String(LONGER.orders)} orders of ${String(LONGER.length)}`,
  );
  assert.ok(walked.worlds > 500, 'the walk must reach many records');
});
