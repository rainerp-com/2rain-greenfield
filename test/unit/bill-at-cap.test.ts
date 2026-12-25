/**
 * BILL-AT-CAP-1: a rule may bill an invoice period as soon as its price can no
 * longer change (`schedule.orWhen: 'priceReached'`), pure. The moment is
 * compared with this file's own search; whatever way a hire is billed in
 * between, the bills add up to the price of the whole hire.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BILLING_PRICE_REACHED_SURFACE_READER,
  BillingPlanSchema,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  nextDueWords,
  timeChargeWords,
} from '../../packages/customization/src/rate-price-words.js';
import { upcomingCharge } from '../../packages/postgres-provider/src/billing-quote.js';
import { replayBillingQuote } from '../../packages/domain/src/billing/quote.js';
import {
  at,
  cheapest,
  DAY,
  HOUR,
  instantOf,
  planFor,
  review,
  sum,
  total,
  wallOf,
  ZONE,
  type Prices,
  type Prior,
  type Use,
} from '../helpers/rate-start.js';

const MINUTE = 60_000;
const LONG: Prices = { hour: 25, day: 100, week: 400, fourWeek: 1000 };
const agreed = at('2026-05-04T10:00');
const hire = (more: Partial<Use> = {}): Use => ({
  prices: LONG,
  agreed,
  out: agreed,
  back: Infinity,
  schedule: 'days28Reached',
  ...more,
});
/** The whole hire billed once, after it ended. */
const whole = (use: Use) => total({ ...use, schedule: 'end' });
/** What a press of Generate at `asOf` drafts, and the coverage it leaves. */
function press(use: Use, asOf: number, prior?: Prior) {
  const result = review(use, asOf, prior);
  if (result.status !== 'due') return { cents: 0n, prior, result };
  const line = result.quote.lines[0]!;
  const cents = BigInt(line.differenceCents);
  const end = result.cycle!.end;
  const later =
    !prior || Date.parse(end) > Date.parse(prior.periodStart)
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
    } satisfies Prior,
  };
}
/** Pressed until nothing more is due at this moment. */
function pressAll(use: Use, asOf: number, prior?: Prior) {
  const bills: bigint[] = [];
  for (let k = 0; k < 12; k++) {
    const next = press(use, asOf, prior);
    assert.ok(next.cents >= 0n, 'a bill took back what an earlier one charged');
    if (next.cents) bills.push(next.cents);
    if (next.prior?.periodStart === prior?.periodStart && !next.cents) break;
    prior = next.prior;
  }
  return { bills, prior };
}
const cycleOf = (result: ReturnType<typeof review>) =>
  result.status === 'due' && result.cycle
    ? [result.cycle.start, result.cycle.end].map((x) => Date.parse(x))
    : null;

test('the worked example: nothing after 15 days and 3 hours, the whole 28 days from the next minute', () => {
  const end = agreed + 28 * DAY;
  for (const elapsed of [HOUR, 14 * DAY, 15 * DAY, 15 * DAY + 3 * HOUR]) {
    const early = review(hire(), agreed + elapsed);
    assert.equal(
      early.status,
      'notDue',
      'the early bill is made before its price is reached',
    );
    assert.deepEqual('next' in early && early.next, {
      start: new Date(agreed).toISOString(),
      end: new Date(end).toISOString(),
      from: new Date(agreed + 15 * DAY + 3 * HOUR).toISOString(),
    });
  }
  for (const elapsed of [15 * DAY + 3 * HOUR + 1, 15 * DAY + 4 * HOUR]) {
    const bill = press(hire(), agreed + elapsed);
    assert.equal(bill.cents, 100000n);
    assert.deepEqual(cycleOf(bill.result), [agreed, end]);
    assert.ok(bill.result.status === 'due');
    assert.equal(bill.result.quote.inputs.evidence.owed, 'priceReached');
    // Pressed again: the same period, nothing new, at any later moment.
    for (const later of [elapsed, 20 * DAY, 28 * DAY - 1])
      assert.equal(
        press(hire(), agreed + later, bill.prior).cents,
        0n,
        'the period is billed twice',
      );
  }
  // The same period reviewed after its end is owed because it ended.
  const late = press(hire(), end + HOUR);
  assert.equal(late.cents, 100000n);
  assert.ok(late.result.status === 'due');
  assert.equal(late.result.quote.inputs.evidence.owed, undefined);
});

test('back on day 20 costs nothing more and gives nothing back; day 30 costs two days', () => {
  const { prior } = press(hire(), agreed + 15 * DAY + 4 * HOUR);
  for (const [out, cents] of [
    [16 * DAY, 0n],
    [20 * DAY, 0n],
    [28 * DAY, 0n],
    [30 * DAY, 20000n],
  ] as const) {
    const use = hire({ back: agreed + out });
    const { bills } = pressAll(use, agreed + 31 * DAY, prior);
    assert.equal(
      sum(bills),
      Number(cents),
      `back after ${String(out / DAY)} days: the early bill is corrected`,
    );
    assert.equal(Number(prior!.cents) + sum(bills), whole(use));
  }
});

test('a 28-day price that is never the cheapest: billed once the others can cost no more, day 28 at the latest', () => {
  const use = hire({ prices: { ...LONG, fourWeek: 5000 } });
  // Three weeks and four started days cost what four weeks cost.
  assert.equal(review(use, agreed + 24 * DAY).status, 'notDue');
  const { result, cents } = press(use, agreed + 24 * DAY + 4 * HOUR);
  assert.equal(cents, 160000n);
  assert.deepEqual(cycleOf(result), [agreed, agreed + 28 * DAY]);
  assert.equal(press(use, agreed + 28 * DAY).cents, 160000n);
});

test('a pause that is still open does not make a price final', () => {
  const use = hire({
    pauses: [[agreed + 14 * DAY, agreed + 60 * DAY]],
  });
  const waits = review(use, agreed + 16 * DAY);
  assert.equal(waits.status, 'notDue', 'a paused hire is billed too soon');
  assert.equal(press(use, agreed + 28 * DAY).cents, 80000n);
});

test('a corrected hand-over: nothing before the period ends, then only the difference', () => {
  const { prior } = press(hire(), agreed + 15 * DAY + 4 * HOUR);
  const later = hire({ out: agreed + 5 * DAY });
  assert.equal(review(later, agreed + 16 * DAY, prior).status, 'notDue');
  assert.equal(press(later, agreed + 28 * DAY, prior).cents, 0n);
  // The second period billed early, then the hand-over corrected: the first
  // period alone is never compared with both bills.
  const both = press(hire(), agreed + 43 * DAY + 4 * HOUR, prior);
  assert.equal(both.cents, 100000n);
  assert.equal(
    review(later, agreed + 44 * DAY, both.prior).status,
    'notDue',
    'two bills are compared with one period',
  );
  // The same after a pause recorded late: a period now ends before both bills.
  const paused = hire({ pauses: [[agreed + 20 * DAY, agreed + 41 * DAY]] });
  assert.equal(
    review(paused, agreed + 44 * DAY, both.prior).status,
    'notDue',
    'two bills are compared with one period',
  );
  // Four weeks of pause: the period that ends then costs less than both bills,
  // and the hire goes on to cost more. Only its own end asks for a credit.
  const longer: [number, number][] = [[agreed + 10 * DAY, agreed + 41 * DAY]];
  assert.equal(
    sum(
      pressAll(
        hire({ pauses: longer, back: agreed + 100 * DAY }),
        agreed + 101 * DAY,
        both.prior,
      ).bills,
    ),
    80000,
    'the rest of a corrected hire is never billed',
  );
  assert.equal(
    press(
      hire({ pauses: longer, back: agreed + 60 * DAY }),
      agreed + 101 * DAY,
      both.prior,
    ).cents,
    BigInt(whole(hire({ pauses: longer, back: agreed + 60 * DAY }))) - 200000n,
    'a credit that is owed is not said',
  );
});

test('the evidence says why, and a replay from it proves it again', () => {
  const { result } = press(hire(), agreed + 20 * DAY);
  assert.ok(result.status === 'due');
  const stored = JSON.parse(
    JSON.stringify(result.quote),
  ) as typeof result.quote;
  const replay = replayBillingQuote(stored);
  assert.equal(replay.resultDigest, result.quote.resultDigest);
  assert.equal(replay.lines[0]!.entitlementCents, '100000');
  const forged = (more: Partial<BillingQuoteEvidence>) => ({
    ...stored,
    inputs: {
      ...stored.inputs,
      evidence: { ...stored.inputs.evidence, ...more },
    },
  });
  assert.throws(
    () =>
      replayBillingQuote(
        forged({ asOf: new Date(agreed + 10 * DAY).toISOString() }),
      ),
    /price of the period is not reached/u,
  );
  const unsaid = forged({});
  delete (unsaid.inputs.evidence as { owed?: unknown }).owed;
  assert.throws(() => replayBillingQuote(unsaid), /not delivered/u);
});

test('any split of a hire adds up to the price of the whole hire', (t) => {
  // A small generator of its own, so a failure names its case.
  let seed = 28;
  const random = (n: number) => {
    seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648;
    return Math.floor((seed / 2_147_483_648) * n);
  };
  const sets: readonly Prices[] = [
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
  ].map(at);
  const until = Date.now() + 45_000;
  let hires = 0,
    early = 0;
  for (; hires < 400 && Date.now() < until; hires++) {
    const prices = sets[hires % sets.length]!;
    const start = starts[random(starts.length)]!;
    const out =
      start + [0, 0, HOUR, 3 * DAY, 19 * DAY, random(500) * HOUR][random(6)]!;
    const length =
      HOUR + random(120 * 24) * HOUR + random(2) * random(60) * MINUTE;
    const back = out + length;
    // The return first agreed or expected may be another one: extended.
    const use = {
      prices,
      agreed: start,
      out,
      back,
      schedule: 'days28Reached' as const,
    };
    let prior: Prior | undefined;
    const bills: bigint[] = [];
    const moments = [
      ...Array.from(
        { length: random(7) },
        () => start + random((back - start) / HOUR + 1) * HOUR,
      ),
      back + random(40) * DAY,
    ].sort((a, b) => a - b);
    for (const asOf of moments) {
      if (asOf <= start) continue;
      if (asOf < out) continue;
      const pressed = pressAll(use, asOf, prior);
      if (asOf < back && pressed.bills.length) early++;
      // What is billed is never more than the time billed for can cost.
      bills.push(...pressed.bills);
      prior = pressed.prior;
      assert.equal(pressAll(use, asOf, prior).bills.length, 0, 'billed twice');
    }
    assert.equal(
      sum(bills),
      whole(use),
      `the bills do not add up: ${JSON.stringify({ hires, prices, start, out, back, moments })}`,
    );
  }
  t.diagnostic(
    `${String(hires)} hires, ${String(early)} bills before the return`,
  );
  assert.ok(hires >= 100 && early > 50);
});

test('the moment is the first at which an independent search finds the price of the whole period', () => {
  for (const prices of [
    LONG,
    { hour: 10, day: 70, week: 290, fourWeek: 777 },
    { day: 100, week: 400 },
  ] as readonly Prices[])
    for (const from of [
      '2026-05-04T10:00',
      '2026-02-20T09:00',
      '2026-10-20T01:30',
    ]) {
      const start = at(from);
      const end = instantOf(wallOf(start) + 28 * DAY);
      const hours = Array.from(
        { length: Math.round((end - start) / HOUR) },
        (_, k) => start + (k + 1) * HOUR,
      );
      const costs = cheapest(prices, start, hours);
      const first = hours[costs.findIndex((c) => c === costs.at(-1))]! - HOUR;
      const early = review(
        hire({ prices, agreed: start, out: start }),
        start + 2 * HOUR,
      );
      assert.ok(early.status === 'notDue' && 'next' in early);
      const found = Date.parse(early.next!.from!);
      // On a clock change a started hour is another part of a day, so the
      // minute can lie inside the hour the search steps over.
      assert.ok(
        found >= first && found < first + HOUR,
        `${from}: ${early.next!.from!} is not in the hour from ${new Date(first).toISOString()}`,
      );
      if (from.includes('-05-')) assert.equal(found, first);
    }
});

test('refused, in words, where the price could still change or the bill could not say why', () => {
  const { plan } = planFor(LONG, 'days28Reached');
  const time = plan.components[0]!;
  const why = (more: object) => {
    const parsed = BillingPlanSchema.safeParse({ ...plan, ...more });
    return parsed.success
      ? ''
      : parsed.error.issues.map((i) => i.message).join();
  };
  const money = (id: string) => ({
    kind: 'money',
    id,
    currency: 'CAD',
    scale: 2,
  });
  assert.equal(why({}), '');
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
  ] as const)
    assert.match(
      why(more),
      reason,
      `a rule whose price could still fall is accepted: ${JSON.stringify(more)}`,
    );
});

test('a rule without the setting keeps its bytes and its reader', () => {
  const plain = planFor(LONG, 'days28').plan;
  assert.equal(
    JSON.stringify(plain.schedule),
    '{"kind":"fixedDays","days":28}',
  );
  assert.ok(
    billingReleaseTerms([plain]).floor < BILLING_PRICE_REACHED_SURFACE_READER,
  );
  assert.equal(
    billingReleaseTerms([planFor(LONG, 'days28Reached').plan]).floor,
    BILLING_PRICE_REACHED_SURFACE_READER,
  );
  const before = review(hire({ schedule: 'days28' }), agreed + 20 * DAY);
  assert.deepEqual(before, { status: 'notDue' });
});

test('the words say why and since when, and what is waited for', () => {
  const { plan } = planFor(LONG, 'days28Reached');
  const bound = {
    ...plan,
    bindings: { agreedInterval: { zone: ZONE } },
  } as never;
  const { result } = press(hire(), agreed + 16 * DAY);
  assert.ok(result.status === 'due');
  assert.equal(
    timeChargeWords(bound, result.quote.timeWindows!, {
      before: '0',
      now: '100000',
    }),
    'Whole 28 days, 4 May to 1 Jun: the 28-day price was reached on 19 May. 4 weeks, counted from the hand-over on 4 May, 10:00: 4-week rate 1,000.00, cheaper than 4 x 400.00.',
  );
  const waits = review(hire(), agreed + 2 * DAY);
  assert.ok(waits.status === 'notDue' && 'next' in waits);
  assert.equal(
    nextDueWords(bound, waits.next!),
    'The whole 28 days, 4 May to 1 Jun, are not due yet: more time can still cost more. If it goes on, their price is reached on 19 May, 13:00 and they can be billed from then; at the latest on 1 Jun, 10:00.',
  );
});

test('MERGE-RECORDS-1: the day of the next bill is the one its price is reached on, and none is promised while too much is billed', () => {
  const { plan } = planFor(LONG, 'days28Reached');
  const asOf = agreed + 14 * DAY;
  const evidence = {
    zone: ZONE,
    anchor: new Date(agreed).toISOString(),
    periodStart: new Date(agreed).toISOString(),
    asOf: new Date(asOf).toISOString(),
    serviceEnd: null,
  } as unknown as BillingQuoteEvidence;
  const early = review(hire(), asOf);
  assert.ok('next' in early && early.next);
  assert.deepEqual(upcomingCharge(plan, evidence, early.next), {
    day: '2026-05-19',
  });
  // No time charged yet: at the latest when the period ends.
  assert.deepEqual(
    upcomingCharge(plan, evidence, { ...early.next, from: null }),
    { day: '2026-06-01' },
  );
  assert.deepEqual(upcomingCharge(plan, evidence), { day: null });
});
