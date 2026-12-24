/**
 * CREDIT-AHEAD-1: time billed ahead and not used, worked out by the billing
 * engine as Generate charges reviews it, against amounts worked out by hand
 * (the table of the packet record), and laid onto the invoice lines. Hires are
 * a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BillingPlanSchema,
  BILLING_UNUSED_TIME_SURFACE_READER,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  unusedTimeCredits,
  type AheadLine,
} from '../../packages/canonical-model/src/unused-time.js';
import { reviewArrearsCharges } from '../../packages/domain/src/billing/arrears.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  timeEnded,
  unusedTimeOf,
} from '../../packages/postgres-provider/src/billing-generate.js';
import { aheadPlan } from '../helpers/credit-ahead-plan.js';

const DAY = 86_400_000;
const OUT = Date.parse('2026-05-04T16:00:00.000Z');
const at = (days: number) => new Date(OUT + days * DAY).toISOString();

interface Case {
  /** Days after the hand-over the unit came back; null while it is out. */
  readonly back: number | null;
  /** Days after the hand-over the review is made. */
  readonly now: number;
  /** Days after the agreed start it was handed over. */
  readonly out?: number;
  /** The agreed end, in days. */
  readonly agreed?: number;
  readonly keeps?: true;
  readonly minimum?: number;
  readonly term?: number;
  /** Days between which it stood still and is not charged. */
  readonly paused?: readonly [number, number];
  readonly billed?: { readonly time: number; readonly fee: number };
  readonly pins?: BillingQuoteEvidence['termPins'];
}
function review(c: Case) {
  const { plan, digest } = compileRatePlan(
    aheadPlan({ keeps: c.keeps, minimumDays: c.minimum }),
  );
  const time = JSON.stringify(['time', 'booking']);
  const evidence = {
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
    anchor: at(0),
    periodStart: at(0),
    serviceEnd: at(c.agreed ?? 90),
    asOf: at(c.now),
    basis: 'agreed',
    bands: [
      {
        id: 'booking',
        quantity: '1',
        intervals: [
          { id: 'x', revision: '1', start: at(0), end: at(c.agreed ?? 90) },
        ],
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
        values: { day: '100', week: '400', fourWeek: '1000', waiver: '12' },
        publishedAt: '2026-01-02T00:00:00.000Z',
      },
    ],
    assignments: [],
    allocations: c.billed
      ? [
          {
            componentId: 'time',
            occurrence: time,
            allocatedCents: String(c.billed.time),
            reservedCents: '0',
          },
          {
            componentId: 'waiver',
            occurrence: JSON.stringify(['pct', time]),
            allocatedCents: String(c.billed.fee),
            reservedCents: '0',
          },
        ]
      : [],
    ...(c.pins && { termPins: c.pins }),
  } as unknown as BillingQuoteEvidence;
  const result = reviewArrearsCharges(plan, evidence, {
    snapshot: {
      schemaVersion: 'northstar.service-use/v1',
      owner: { entityId: 'e', recordId: 'r', companyId: evidence.companyId },
      cursor: '1',
      asOf: at(c.now),
      complete: true,
      engagements: [
        {
          id: 'booking',
          subjectId: 'slot',
          mode: 'actual',
          unit: 'each',
          agreedEnd: at(c.agreed ?? 90),
          legs: [
            {
              id: 'leg',
              revision: '1',
              start: at(c.out ?? 0),
              end: c.back === null ? null : at(c.back),
              quantity: '1',
              unit: 'each',
            },
          ],
          pauses: c.paused
            ? [
                {
                  id: 'p',
                  revision: '1',
                  start: at(c.paused[0]),
                  end: at(c.paused[1]),
                },
              ]
            : [],
        },
      ],
    },
    subjectId: 'slot',
    owner: { entityId: 'e', recordId: 'r', companyId: evidence.companyId },
    earlyReturn: {
      bill: 'actualEnd',
      ...(c.term && { minimumTerm: { period: 'day', count: c.term } }),
    },
  } as never);
  assert.equal(result.status, 'due');
  if (result.status !== 'due') throw new Error('not due');
  const amount = (id: string, key: 'entitlementCents' | 'differenceCents') =>
    Number(result.quote.lines.find((l) => l.componentId === id)?.[key] ?? 0);
  return {
    evidence,
    result,
    pins: result.quote.terms,
    owed: [
      amount('time', 'entitlementCents'),
      amount('waiver', 'entitlementCents'),
    ],
    rest: [
      amount('time', 'differenceCents'),
      amount('waiver', 'differenceCents'),
    ],
  };
}
const FIRST = { time: 100_000, fee: 12_000 };
const first = () => review({ back: null, now: 0.5 }).pins;

test('while the unit is out an opened period is billed whole, as a rule that keeps it bills it', () => {
  for (const now of [0.5, 10, 27])
    assert.deepEqual(review({ back: null, now }).owed, [100_000, 12_000]);
  assert.deepEqual(review({ back: null, now: 29 }).owed, [200_000, 24_000]);
  assert.deepEqual(
    review({ back: 10, now: 11, keeps: true }).owed,
    [100_000, 12_000],
    'a rule that keeps the paid period gave something back',
  );
});

test('once it is back the time costs the cheapest price, and the percentage follows it', () => {
  for (const [back, time] of [
    [1, 10_000],
    [5, 40_000],
    [10, 70_000],
    [12, 80_000],
    [27, 100_000],
    [28, 100_000],
    [30, 120_000],
  ] as const)
    assert.deepEqual(
      review({ back, now: 31 }).owed,
      [time, time * 0.12],
      `back after ${String(back)} days`,
    );
  assert.deepEqual(
    review({ back: 10, now: 11, billed: FIRST, pins: first() }).rest,
    [-30_000, -3_600],
  );
});

test('a late hand-over is no early end: the days from the agreed start stay charged', () => {
  // Agreed from day 0, handed over on day 5, back on day 10: 10 days.
  assert.deepEqual(
    review({ out: 5, back: 10, now: 11 }).owed,
    [70_000, 8_400],
    'the days before the hand-over were given back',
  );
});

test('time billed by its use ends with the return, never with the agreed end', () => {
  const seen = review({ out: 5, back: null, agreed: 28, now: 29 });
  assert.deepEqual(
    seen.owed[0]! >= 100_000,
    true,
    'given back while it is out',
  );
  assert.equal(timeEnded(seen.evidence), false);
  assert.equal(timeEnded(review({ back: 10, now: 11 }).evidence), true);
});

test('time that stood still in an earlier period never makes the whole too cheap', () => {
  // Out 40 days, 20 of them paused in the first 28: 20 days cost 1,000.00.
  // Reviewed at its first period, which alone costs 500.00.
  const seen = review({
    back: 40,
    now: 41,
    paused: [5, 25],
    billed: FIRST,
    pins: first(),
  });
  assert.deepEqual(seen.owed, [100_000, 12_000]);
  assert.deepEqual(
    seen.rest,
    [0, 0],
    'a credit was offered for time still owed',
  );
  // Paused and back early: 6 days cost 400.00.
  assert.deepEqual(
    review({ back: 10, now: 11, paused: [3, 7] }).owed,
    [40_000, 4_800],
  );
  // A term holds from the return on and never charges the pause before it.
  assert.deepEqual(
    review({ back: 10, now: 11, paused: [3, 7], term: 12 }).owed,
    [50_000, 6_000],
  );
});

test('a minimum stays owed, by a minimum price of the time and by a minimum term', () => {
  assert.deepEqual(
    review({ back: 10, now: 11, minimum: 14 }).owed,
    [80_000, 9_600],
  );
  // The term is held from the return on, so it is known then and not later.
  assert.deepEqual(
    review({ back: 10, now: 11, term: 14 }).owed,
    [80_000, 9_600],
  );
  assert.deepEqual(
    review({ back: 10, now: 15, term: 14 }).owed,
    [80_000, 9_600],
  );
});

test('nothing is given back before the time has ended, nor by another quantity', () => {
  const { evidence, result } = review({
    back: 10,
    now: 11,
    billed: FIRST,
    pins: first(),
  });
  const line = (quantity: string) => ({
    issued: true,
    released: false,
    fence: { recordId: 'r', revision: 1, cursor: '1', quantity },
  });
  assert.deepEqual(unusedTimeOf(evidence, result, [line('1')]), {
    over: [
      {
        componentId: 'time',
        occurrence: JSON.stringify(['time', 'booking']),
        cents: 30_000n,
      },
      {
        componentId: 'waiver',
        occurrence: JSON.stringify([
          'pct',
          JSON.stringify(['time', 'booking']),
        ]),
        cents: 3_600n,
      },
    ],
    ended: true,
    sameQuantity: true,
  });
  assert.equal(
    unusedTimeOf(evidence, result, [line('2')])?.sameQuantity,
    false,
  );
  const agreed = {
    ...evidence,
    basis: 'agreed' as const,
    serviceEnd: at(12),
    asOf: at(11),
  };
  assert.equal(unusedTimeOf(agreed, result, [line('1')])?.ended, false);
  assert.equal(
    unusedTimeOf({ ...agreed, asOf: at(12) }, result, [line('1')])?.ended,
    true,
  );
});

test('a credit is laid onto the newest line first, never above what a line has left', () => {
  const line = (
    lineId: string,
    day: number,
    cents: bigint,
    more: Partial<AheadLine> = {},
  ): AheadLine => ({
    lineId,
    documentId: `invoice ${lineId}`,
    componentId: 'time',
    occurrence: 't',
    periodStart: at(day),
    cents,
    ownCredits: 0n,
    otherCredits: 0n,
    ...more,
  });
  const over = (cents: bigint) => [
    { componentId: 'time', occurrence: 't', cents },
  ];
  const laid = (cents: bigint, lines: readonly AheadLine[]) => {
    const { credits, given } = unusedTimeCredits(over(cents), lines);
    return [credits.map((c) => [c.lineId, c.cents]), given];
  };
  const two = [line('a', 0, 100_000n), line('b', 28, 100_000n)];
  assert.deepEqual(laid(30_000n, two), [[['b', 30_000n]], 0n]);
  assert.deepEqual(laid(130_000n, two), [
    [
      ['b', 100_000n],
      ['a', 30_000n],
    ],
    0n,
  ]);
  assert.deepEqual(
    laid(500_000n, two),
    [
      [
        ['b', 100_000n],
        ['a', 100_000n],
      ],
      0n,
    ],
    'more was given back than was billed',
  );
  // Credited by hand before: only the rest, whichever line it stands on.
  assert.deepEqual(
    laid(30_000n, [
      two[0]!,
      line('b', 28, 100_000n, { otherCredits: 10_000n }),
    ]),
    [[['b', 20_000n]], 10_000n],
  );
  assert.deepEqual(
    laid(30_000n, [line('a', 0, 100_000n, { otherCredits: 40_000n }), two[1]!]),
    [[], 40_000n],
  );
  // The button's own credits are in `over` already and only leave less room.
  assert.deepEqual(
    laid(30_000n, [two[0]!, line('b', 28, 100_000n, { ownCredits: 90_000n })]),
    [
      [
        ['b', 10_000n],
        ['a', 20_000n],
      ],
      0n,
    ],
  );
  assert.deepEqual(
    laid(30_000n, [line('a', 0, 100_000n, { componentId: 'other' })]),
    [[], 0n],
    'another charge gave the money back',
  );
});

test('only such a rule needs the new reader; the rule belongs to time billed ahead', () => {
  const floor = (keeps?: true) =>
    billingReleaseTerms([aheadPlan({ keeps })]).floor;
  assert.equal(floor(), BILLING_UNUSED_TIME_SURFACE_READER);
  assert.ok(floor(true) < BILLING_UNUSED_TIME_SURFACE_READER);
  const plan = aheadPlan({});
  const [time, ...rest] = plan.components;
  const refused = BillingPlanSchema.safeParse({
    ...plan,
    components: [
      { ...time, timing: { when: 'arrears', earlyEnd: 'prorateAndRefund' } },
      ...rest,
    ],
  });
  assert.match(
    JSON.stringify(refused.error?.issues),
    /only to an advance component/u,
  );
});

test('time not charged is given back once, with the time not used, and by no other rule', () => {
  for (const [back, paused, now, owed] of [
    // Back after 10 days, 3 of them down: 7 days, the week's price.
    [10, [4, 7], 11, [40_000, 4_800]],
    // The charge stopped on day 10 and the unit came back on day 13.
    [13, [10, 13], 14, [70_000, 8_400]],
  ] as const) {
    const seen = review({ back, now, paused, billed: FIRST, pins: first() });
    assert.deepEqual(seen.owed, owed);
    assert.deepEqual(seen.rest, [owed[0] - 100_000, owed[1] - 12_000]);
    // The words of a rule billed afterwards would ask for a credit by hand.
    assert.equal('overBilled' in seen.result, false);
    assert.equal('waits' in seen.result, false);
  }
});

test('a credit by hand counts whole, also what is more than its own charge had too much', () => {
  const line = (componentId: string, cents: bigint, otherCredits: bigint) => ({
    lineId: componentId,
    documentId: 'invoice',
    componentId,
    occurrence: 't',
    periodStart: at(0),
    cents,
    ownCredits: 0n,
    otherCredits,
  });
  // 300.00 and 36.00 too much; so much by hand on the rent line, on the waiver.
  for (const [rent, waiver, left, given, beyond] of [
    [30_000n, 0n, [3_600n], 30_000n, 0n],
    [31_000n, 0n, [2_600n], 31_000n, 1_000n],
    [33_600n, 0n, [], 33_600n, 3_600n],
    [40_000n, 0n, [], 40_000n, 10_000n],
    [0n, 10_000n, [23_600n], 10_000n, 6_400n],
  ] as const) {
    const found = unusedTimeCredits(
      [
        { componentId: 'time', occurrence: 't', cents: 30_000n },
        { componentId: 'waiver', occurrence: 't', cents: 3_600n },
      ],
      [line('time', 100_000n, rent), line('waiver', 12_000n, waiver)],
    );
    assert.deepEqual(
      found.credits.map(({ cents }) => cents),
      left,
      'the same time was given back twice',
    );
    assert.deepEqual([found.given, found.beyond], [given, beyond]);
  }
});

test('a charge that stopped on day 18 and went on from day 20 is billed once, back on day 40', () => {
  // 38 days: 1,000.00 for 28 and 700.00 for 10 more, with 12 %.
  const owed = [170_000, 20_400];
  for (const [billed, rest, why] of [
    // Two periods were billed ahead, so 300.00 and 36.00 are given back.
    [{ time: 200_000, fee: 24_000 }, [-30_000, -3_600], 'ahead for 56 days'],
    [FIRST, [70_000, 8_400], 'ahead for 28 days'],
    // 200.00 and 24.00 were given back while it was said to be back on day 12.
    [{ time: 80_000, fee: 9_600 }, [90_000, 10_800], 'credited before'],
  ] as const) {
    const seen = review({
      back: 40,
      now: 41,
      paused: [18, 20],
      billed,
      pins: first(),
    });
    assert.deepEqual(seen.owed, owed, why);
    assert.deepEqual(seen.rest, rest, why);
    assert.equal('overBilled' in seen.result, false);
  }
  // Still out: nothing is given back while the charge stands still.
  assert.deepEqual(
    review({
      back: null,
      now: 19,
      paused: [18, 20],
      billed: FIRST,
      pins: first(),
    }).rest,
    [0, 0],
  );
});

test('a period that costs nothing more is passed, and nothing is due or given back', () => {
  const seen = review({
    back: 40,
    now: 41,
    paused: [18, 20],
    billed: { time: 170_000, fee: 20_400 },
    pins: first(),
  });
  assert.deepEqual(seen.rest, [0, 0]);
  // The first 28 days are passed: the review stands at the time until day 40.
  assert.deepEqual(
    seen.result.status === 'due' && seen.result.cycle,
    { start: at(28), end: at(40) },
    'the review stayed at a period that costs nothing',
  );
});
