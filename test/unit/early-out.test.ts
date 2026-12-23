/**
 * EARLY-OUT-1, pure: what a hand-over before the agreed start charges from.
 * Whatever the rule says, there is one start, the bills of a hire add up to
 * the price of the whole hire, and a corrected hand-over neither bills time
 * twice nor changes a price that was billed.
 *
 * Hires are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLING_EARLY_START_SURFACE_READER,
  BILLING_LINE_WORDS_LIMIT,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import { earlyHandOver } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  earlyChargeWords,
  timeChargeWords,
  type EarlyStart,
} from '../../packages/customization/src/index.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { replayBillingQuote } from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { Hire, planOf, type EarlyRule } from '../helpers/early-out.js';
import {
  at,
  cheapest,
  DAY,
  FOUR,
  HOUR,
  SETS,
  ZONE,
  type Prices,
} from '../helpers/rate-start.js';

const START = at('2026-05-04T09:00');
const LONG = { start: START, end: START + 200 * DAY };
const rule = (
  early: EarlyStart,
  prices: Prices = FOUR,
  more: Partial<EarlyRule> = {},
): EarlyRule => ({ prices, schedule: 'days28', early, ...more });
const cents = (lines: readonly { readonly cents: string }[]) =>
  lines.map((line) => Number(line.cents));
const day = (value: string) => new Date(value).toISOString();

test('an hour early and still out after 28 days: billed under either choice, refused as before without one', () => {
  const asOf = START + 28 * DAY + HOUR;
  assert.throws(
    () => new Hire(rule('ask'), LONG, START - HOUR, null).press(asOf),
    {
      message:
        'billing.possessionBeforeStart: The booked unit was handed over on 4 May, 08:00, before this record starts (4 May, 09:00). Change its start to 4 May, 08:00, then generate charges again.',
    },
  );
  for (const [early, from] of [
    ['agreedStart', START],
    ['handOver', START - HOUR],
  ] as const) {
    const hire = new Hire(rule(early), LONG, START - HOUR, null);
    assert.equal(hire.press(from + 28 * DAY - 1), null, 'billed too soon');
    const bill = hire.press(from + 28 * DAY)!;
    assert.deepEqual(cents(bill.lines), [100000]);
    // One start: the clock, the line, its days, the window and the evidence.
    const [line] = bill.lines;
    const opened = new Date(from).toISOString();
    assert.equal(line!.periodStart, opened);
    assert.equal(line!.periodEnd, new Date(from + 28 * DAY).toISOString());
    assert.deepEqual(line!.covers, [[line!.periodStart, line!.periodEnd]]);
    assert.equal(bill.quote.timeWindows![0]!.from!.at, opened);
    assert.equal(bill.evidence.anchor, opened);
    assert.deepEqual(earlyHandOver(bill.evidence), {
      out: new Date(START - HOUR).toISOString(),
      agreed: new Date(START).toISOString(),
      from: early,
    });
    assert.equal(
      replayBillingQuote(bill.quote).resultDigest,
      bill.quote.resultDigest,
    );
  }
});

test('the hour before the start is charged only when the rule says so', () => {
  const prices = { hour: 25 };
  const back = START + 3 * HOUR;
  const total = (early: EarlyStart, quantity?: string) => {
    const hire = new Hire(
      rule(early, prices, { schedule: 'end' }),
      { start: START, end: START + DAY },
      START - HOUR,
      back,
      quantity,
    );
    return cents(hire.pressAll(back + HOUR));
  };
  assert.deepEqual(total('agreedStart'), [7500]);
  assert.deepEqual(total('handOver'), [10000]);
  assert.deepEqual(total('agreedStart', '3'), [22500]);
  assert.deepEqual(total('handOver', '3'), [30000]);
});

test('back before the agreed start: the hand-over is charged, the agreed start says there is no time to charge', () => {
  const agreed = { start: START, end: START + 5 * DAY };
  const early = (
    choice: EarlyStart,
    bill: EarlyRule['bill'] = 'actualEnd',
    asOf = START + 6 * DAY,
  ) => {
    const hire = new Hire(
      rule(choice, { hour: 25 }, { schedule: 'end', bill }),
      agreed,
      START - 5 * HOUR,
      START - 2 * HOUR,
    );
    return cents(hire.pressAll(asOf));
  };
  assert.deepEqual(early('handOver'), [7500]);
  // Due at once, also before the agreed start has come.
  assert.deepEqual(early('handOver', 'actualEnd', START - HOUR), [7500]);
  assert.throws(() => early('agreedStart'), {
    message:
      'billing.returnedBeforeStart: The booked unit came back on 4 May, 07:00, before the agreed start (4 May, 09:00), and this rule charges from the agreed start, so there is no time to charge. To charge the time it was out, change the start to 4 May, 04:00, then generate charges again.',
  });
  // Billed to the agreed end: that time is owed whichever start it has.
  assert.deepEqual(early('agreedStart', 'agreedEnd'), [5 * 24 * 2500]);
  assert.deepEqual(early('handOver', 'agreedEnd'), [(5 * 24 + 5) * 2500]);
});

/** Numbers in [0, 1), the same on every run. */
function numbers(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 2 ** 32;
  };
}
const ALL: readonly Prices[] = [
  ...SETS,
  { day: 100 },
  { week: 400 },
  { hour: 25 },
];
const OFFSETS = [-3 * DAY, -26 * HOUR, -HOUR, -600_000, 0, 600_000, 2 * DAY];

test('early, exact and late: the bills of a hire add up to the price of the whole hire', (t) => {
  const next = numbers(7);
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(next() * from.length)]!;
  let bills = 0;
  const seen = new Map<string, number>();
  for (let k = 0; k < 420; k++) {
    const prices = pick(ALL);
    const early = pick(['agreedStart', 'handOver'] as const);
    const eachPeriod = next() < 0.3;
    const start = at(
      pick([
        '2026-05-04T09:00',
        '2026-02-20T09:00',
        '2026-10-20T15:30',
        '2026-01-31T09:00',
      ]),
    );
    const out = start + pick(OFFSETS);
    const back = out + 4 * DAY + Math.floor(next() * 90 * 24 * 60) * 60_000;
    const agreed = { start, end: start + 100 * DAY };
    const schedule = pick(['days7', 'days28', 'month'] as const);
    const parts = new Hire(
      { prices, schedule, early, eachPeriod },
      agreed,
      out,
      back,
    );
    // Pressed at moments of its own while it is out, then once it is back.
    const lines = [];
    for (let now = start; now < back; now += (1 + next() * 20) * DAY)
      lines.push(...parts.pressAll(Math.floor(now)));
    lines.push(...parts.pressAll(back + HOUR));
    bills += lines.length;
    const whole = new Hire(
      { prices, schedule: 'end', early, eachPeriod },
      agreed,
      out,
      back,
    ).pressAll(back + HOUR);
    const said = JSON.stringify({ prices, early, eachPeriod, schedule, out });
    assert.equal(
      parts.billed,
      cents(whole).reduce((a, b) => a + b, 0),
      `the parts and the whole differ: ${said}`,
    );
    const from = early === 'handOver' ? out : Math.max(start, out);
    if (Object.keys(prices).length > 1 && !eachPeriod)
      assert.deepEqual(
        [parts.billed],
        cheapest(prices, from, [back]),
        `not the least cost of the time charged: ${said}`,
      );
    // No moment is on two lines, and none before the one start.
    const spans = lines
      .flatMap((line) => line.covers)
      .map(([a, b]) => [Date.parse(a), Date.parse(b)] as const)
      .sort((a, b) => a[0] - b[0]);
    const service = early === 'handOver' ? Math.min(out, start) : start;
    assert.ok(spans[0]![0] >= service, `before the start: ${said}`);
    for (const [i, span] of spans.entries())
      assert.ok(!i || span[0] >= spans[i - 1]![1], `billed twice: ${said}`);
    const side = out < start ? 'early' : out > start ? 'late' : 'exact';
    seen.set(side, (seen.get(side) ?? 0) + 1);
  }
  assert.ok([...seen.values()].every((n) => n > 25) && seen.size === 3);
  t.diagnostic(`${String(bills)} bills, ${JSON.stringify([...seen])}`);
});

test('a hand-over corrected across the agreed start after a bill keeps the billed prices and bills no time twice', (t) => {
  const next = numbers(11);
  const pick = <T>(from: readonly T[]) =>
    from[Math.floor(next() * from.length)]!;
  const dearer = (prices: Prices) =>
    Object.fromEntries(
      Object.entries(prices).map(([unit, price]) => [unit, price * 2]),
    ) as Prices;
  let credits = 0,
    more = 0;
  for (let k = 0; k < 320; k++) {
    const prices = pick(ALL);
    const early = pick(['agreedStart', 'handOver'] as const);
    // Month by month a later month has its own price, so this stays in one.
    const eachPeriod = next() < 0.3;
    const one = Object.keys(prices).length === 1 || eachPeriod;
    const from = pick(OFFSETS.filter((o) => o !== 0));
    const to = pick(OFFSETS.filter((o) => o < 0 !== from < 0));
    const hire = new Hire(
      { prices, schedule: 'days7', early, eachPeriod },
      LONG,
      START + from,
      null,
    );
    const now = START + 11 * DAY;
    assert.ok(hire.pressAll(now).length, 'nothing was billed first');
    hire.published.push({ prices: dearer(prices), from: 0, at: now });
    const back =
      START + to + (one ? 12 : 12 + Math.floor(next() * 60)) * DAY + HOUR;
    hire.correct({ out: START + to, back });
    const expected = new Hire(
      { prices, schedule: 'end', early, eachPeriod },
      LONG,
      START + to,
      back,
    );
    expected.pressAll(back + HOUR);
    const said = JSON.stringify({ prices, early, eachPeriod, from, to });
    const before = hire.billed;
    try {
      hire.pressAll(Math.max(back, now) + HOUR);
    } catch (error) {
      assert.equal((error as Error).message, 'billing.negativeDifference');
      credits++;
      continue;
    }
    assert.equal(hire.billed, expected.billed, `billed time changed: ${said}`);
    if (hire.billed > before) more++;
  }
  assert.ok(more > 140, String(more));
  t.diagnostic(`${String(more)} billed more, ${String(credits)} need a credit`);
});

test('month by month, each billed month keeps its own price when the start moves', () => {
  const dear = { day: 200 };
  for (const [from, to] of [
    [-HOUR, HOUR],
    [HOUR, -HOUR],
    [-2 * DAY, 0],
  ] as const) {
    const hire = new Hire(
      rule('handOver', { day: 100 }, { schedule: 'month' }),
      LONG,
      START + from,
      null,
    );
    // The second month has a price of its own, published before it began.
    const second = START - 3 * DAY + 31 * DAY;
    hire.published.push({ prices: dear, from: second, at: START + DAY });
    const now = START + 63 * DAY;
    hire.pressAll(now);
    const kept = cents(hire.live);
    // 31 days of May at 100, 30 days of June at 200.
    assert.deepEqual(kept, [310000, 600000]);
    hire.published.push({ prices: { day: 900 }, from: 0, at: now });
    hire.correct({ out: START + to });
    let added: readonly number[] = [];
    try {
      added = cents(hire.pressAll(now + HOUR));
    } catch (error) {
      assert.equal((error as Error).message, 'billing.negativeDifference');
    }
    assert.ok(
      added.reduce((a, b) => a + b, 0) <= 20000,
      `billed months were priced anew: ${JSON.stringify(added)}`,
    );
  }
});

test('after a correction one press still bills the next period', () => {
  for (const early of ['agreedStart', 'handOver'] as const)
    for (const [from, to] of [
      [-HOUR, HOUR],
      [HOUR, -HOUR],
    ] as const) {
      const hire = new Hire(
        rule(early, { day: 100 }),
        LONG,
        START + from,
        null,
      );
      hire.press(START + 29 * DAY);
      assert.deepEqual(cents(hire.live), [280000]);
      hire.correct({ out: START + to });
      const next = hire.press(START + 57 * DAY)!;
      assert.equal(hire.billed, 560000, `${early} ${String(from)}`);
      assert.equal(next.lines.length, 1);
    }
});

test('voided and billed again: the same time and the same amount', () => {
  for (const early of ['agreedStart', 'handOver'] as const) {
    const hire = new Hire(rule(early), LONG, START - HOUR, null);
    const asOf = START + 57 * DAY;
    const first = cents(hire.pressAll(asOf));
    hire.void();
    const again = hire.pressAll(asOf);
    assert.equal(
      cents(again).reduce((a, b) => a + b, 0),
      first.reduce((a, b) => a + b, 0),
    );
    assert.equal(
      again.map((line) => line.periodStart).sort()[0],
      new Date(early === 'handOver' ? START - HOUR : START).toISOString(),
    );
  }
});

test('a recurring fee whose periods a corrected hand-over moved is refused with a way out that works', () => {
  const { plan: base } = planOf(rule('handOver', { day: 100 }));
  const { plan, digest } = compileRatePlan({
    ...base,
    components: [
      ...base.components,
      {
        id: 'fee',
        kind: 'fixed',
        base: 'enrollment',
        stage: 'afterCapBeforeTax',
        taxClassification: 'standard',
        amount: 'price',
        occurrence: {
          kind: 'recurring',
          cadence: { kind: 'fixedDays', days: 28 },
        },
      },
    ],
  });
  const review = (
    out: number,
    prior?: Extract<ReturnType<typeof reviewArrearsCharges>, { status: 'due' }>,
  ) => {
    const { evidence } = new Hire(
      rule('handOver', { day: 100 }),
      LONG,
      out,
      null,
    ).review(START);
    const owner = { entityId: 'hires', recordId: 'hire', companyId: 'c' };
    const asOf = new Date(START + 30 * DAY).toISOString();
    return reviewArrearsCharges(
      plan,
      {
        ...evidence,
        tables: evidence.tables.map((t) => ({ ...t, planDigest: digest })),
        anchor: new Date(START).toISOString(),
        agreedStart: undefined,
        periodStart: new Date(START).toISOString(),
        serviceEnd: new Date(LONG.end).toISOString(),
        asOf,
        ...(prior && {
          termPins: prior.quote.terms,
          allocations: prior.quote.lines.map((l) => ({
            componentId: l.componentId,
            occurrence: l.occurrence,
            allocatedCents: l.entitlementCents,
            reservedCents: '0',
          })),
        }),
      },
      {
        snapshot: {
          schemaVersion: 'northstar.service-use/v1',
          owner,
          asOf,
          cursor: '1',
          complete: true,
          engagements: [
            {
              id: 'booking',
              subjectId: 'slot',
              mode: 'actual',
              unit: 'each',
              legs: [
                {
                  id: 'leg',
                  revision: '1',
                  start: new Date(out).toISOString(),
                  end: null,
                  quantity: '1',
                  unit: 'each',
                },
              ],
              pauses: [],
            },
          ],
        },
        subjectId: 'slot',
        owner,
        earlyReturn: { bill: 'actualEnd' },
        earlyHandOver: 'handOver',
      },
      {
        checkpoint: prior !== undefined,
        startedAt: new Date(START - HOUR).toISOString(),
      },
    );
  };
  const billed = review(START - HOUR);
  assert.ok(billed.status === 'due');
  assert.throws(() => review(START - 2 * HOUR, billed), {
    message: /^billing\.issuedChargesUnmatched: .*Void those charges, then/u,
  });
});

test('the line says since when it is out and from when it is charged', () => {
  const out = day('2026-05-04T14:00:00Z');
  const agreed = day('2026-05-04T15:00:00Z');
  const said = (from: 'agreedStart' | 'handOver', since = out) =>
    earlyChargeWords({ out: since, agreed, from }, ZONE);
  assert.equal(
    said('agreedStart'),
    'Out since 4 May, 08:00, charged from the agreed 09:00.',
  );
  assert.equal(
    said('handOver'),
    'Out since 4 May, 08:00, charged from then, before the agreed 09:00.',
  );
  assert.equal(
    said('agreedStart', day('2026-05-03T23:00:00Z')),
    'Out since 3 May, 17:00, charged from the agreed start on 4 May, 09:00.',
  );
  // It is said with one price too, and never pushed out by a long reason.
  const one = planOf(rule('agreedStart', { day: 100 })).plan;
  const none = { before: '0', now: '0' };
  assert.equal(timeChargeWords(one, [], none), null);
  assert.equal(
    timeChargeWords(one, [], none, said('agreedStart')),
    said('agreedStart'),
  );
  const hire = new Hire(rule('agreedStart'), LONG, START - DAY, null);
  for (let k = 1; k < 7; k++) {
    const bill = hire.press(START + 28 * k * DAY + HOUR)!;
    const words = timeChargeWords(
      planOf(hire.rule).plan,
      bill.quote.timeWindows!,
      {
        before: bill.quote.lines[0]!.allocatedCents,
        now: bill.quote.lines[0]!.differenceCents,
      },
      said('agreedStart'),
    )!;
    assert.ok(words.startsWith(said('agreedStart') + ' '), words);
    assert.ok(words.length <= BILLING_LINE_WORDS_LIMIT, words);
  }
});

test('a rule that chose nothing keeps its bytes, and an older program refuses one that chose', () => {
  const floor = (early: EarlyStart) =>
    billingReleaseTerms([planOf(rule(early, { day: 100 })).plan]).floor;
  const source = (early: EarlyStart) =>
    planOf(rule(early)).plan.bindings!.arrearsSource;
  assert.ok(floor('ask') < BILLING_EARLY_START_SURFACE_READER);
  assert.ok(!('earlyHandOver' in source('ask')!));
  for (const early of ['agreedStart', 'handOver'] as const) {
    assert.equal(floor(early), BILLING_EARLY_START_SURFACE_READER);
    assert.deepEqual(source(early), {
      ...source('ask'),
      earlyHandOver: early,
    });
  }
});
