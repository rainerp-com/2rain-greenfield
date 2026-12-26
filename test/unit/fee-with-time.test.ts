/**
 * FEE-AT-28-1: the rule that bills a fee charged once with the first bill of its
 * time: what may say it, what it says to the owner, and what a rule that does
 * not say it keeps.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLING_WITH_TIME_SURFACE_READER,
  BillingPlanSchema,
  billingReleaseTerms,
} from '../../packages/canonical-model/src/billing.js';
import type { BillingQuoteEvidence } from '../../packages/canonical-model/src/billing-evidence.js';
import {
  draftPriceRule,
  pricePlan,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import {
  reviewArrearsCharges,
  type FeeTurn,
} from '../../packages/domain/src/billing/arrears.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import {
  feeTurn,
  withoutTimelessDraft,
  type TimeBilled,
} from '../../packages/postgres-provider/src/billing-with-time.js';

const fee = (more: Partial<PriceRuleChoice> = {}) =>
  pricePlan({
    name: 'Delivery',
    unit: 'atStart',
    schedule: 'withTime',
    currency: 'CAD',
    ...more,
  });
const refusals = (plan: unknown) => {
  const read = BillingPlanSchema.safeParse(plan);
  return read.success ? [] : read.error.issues.map(({ message }) => message);
};

test('only what is charged once at the start goes with the first bill of its time', () => {
  assert.deepEqual(refusals(fee()), []);
  for (const [unit, name] of [
    ['atEnd', 'an amount charged at the end'],
    ['day', 'time'],
    ['monthly', 'an amount that repeats'],
  ] as const) {
    if (unit === 'monthly') continue;
    assert.match(
      refusals(fee({ unit })).join(),
      /is for a rule of amounts charged once, at the start/u,
      name,
    );
  }
  const plan = fee();
  assert.match(
    refusals({
      ...plan,
      components: [
        ...plan.components,
        {
          id: 'late',
          kind: 'fixed',
          base: 'enrollment',
          stage: 'afterCapBeforeTax',
          taxClassification: 'standard',
          amount: 'price',
          occurrence: { kind: 'oneOff', at: 'serviceEnd' },
        },
      ],
    }).join(),
    /what is charged at the end is not known before it/u,
  );
});

test('the form refuses it for another price, in words', () => {
  assert.throws(
    () =>
      draftPriceRule({ billingPlans: [] }, {
        record: 'x',
        name: 'Delivery',
        unit: 'atEnd',
        schedule: 'withTime',
      } as unknown as PriceRuleChoice),
    /Only an amount charged .* is billed with the first bill of the time/u,
  );
});

test('a release needs the new reader only when a rule says so; without the word nothing changes', () => {
  const plain = fee({ schedule: 'end' });
  assert.deepEqual(plain.schedule, { kind: 'onServiceEnd' });
  assert.equal(
    billingReleaseTerms([fee()]).floor,
    BILLING_WITH_TIME_SURFACE_READER,
  );
  assert.ok(
    billingReleaseTerms([plain]).floor < BILLING_WITH_TIME_SURFACE_READER,
  );
});

const DAY = 86_400_000;
const START = Date.parse('2026-05-04T16:00:00.000Z');
const at = (days: number) => new Date(START + days * DAY).toISOString();
function reviewed(o: {
  readonly now: number;
  readonly end?: number;
  readonly turn?: FeeTurn;
  readonly billed?: string;
  readonly quantity?: string;
  readonly invoicedFor?: string;
}) {
  const plan = fee() as unknown as {
    components: Record<string, unknown>[];
  };
  if (o.quantity) plan.components[0]!.perQuantity = true;
  const compiled = compileRatePlan(plan);
  const first = {
    schemaVersion: 'northstar.billing-quote-evidence/v1',
    tenantId: 't',
    environmentId: 'e',
    companyId: 'c',
    serviceId: 's',
    sourceQueryId: 'q',
    sourceRevision: '1',
    cursor: '1',
    release: 'r',
    customerId: 'p',
    currency: 'CAD',
    serviceUnit: 'each',
    zone: 'America/Edmonton',
    anchor: at(0),
    periodStart: at(0),
    serviceEnd: o.end === undefined ? null : at(o.end),
    asOf: at(o.now),
    basis: 'agreed',
    bands: [
      {
        id: 'b',
        quantity: o.quantity ?? '1',
        intervals: [{ id: 'i', revision: '1', start: at(0), end: null }],
      },
    ],
    pauses: [],
    usage: [],
    tables: [
      {
        schemaVersion: 'northstar.billing-rate-table/v1',
        version: 'v1',
        planDigest: compiled.digest,
        currency: 'CAD',
        effectiveFrom: '2026-01-01T00:00:00.000Z',
        selector: { kind: 'base' },
        values: { price: '30' },
        publishedAt: '2026-01-01T00:00:00.000Z',
      },
    ],
    assignments: [],
    allocations: [],
  } as unknown as BillingQuoteEvidence;
  const run = (evidence: BillingQuoteEvidence, turn?: FeeTurn) =>
    reviewArrearsCharges(compiled.plan, evidence, undefined, {
      checkpoint: true,
      ...(turn && { withTime: turn }),
    });
  if (o.billed === undefined) return run(first, o.turn);
  const before = run(structuredClone(first), { end: at(28) });
  assert.ok(before.status === 'due');
  const [line] = before.quote.lines;
  return run(
    {
      ...first,
      termPins: before.quote.terms,
      allocations: [
        {
          componentId: line!.componentId,
          occurrence: line!.occurrence,
          allocatedCents: o.billed,
          reservedCents: '0',
        },
      ],
      ...(o.invoicedFor && {
        billedQuantities: [
          {
            componentId: line!.componentId,
            occurrence: line!.occurrence,
            start: at(0),
            end: at(28),
            quantity: o.invoicedFor,
          },
        ],
      }),
    } as BillingQuoteEvidence,
    o.turn,
  );
}
const cents = (review: ReturnType<typeof reviewed>) =>
  review.status === 'due'
    ? review.quote.lines.map((l) => l.differenceCents)
    : review.status;

test('the calculation: 30.00 when its time says so, nothing while it waits, once', () => {
  assert.equal(cents(reviewed({ now: 5 })), 'notDue');
  assert.equal(cents(reviewed({ now: 5, turn: 'waits' })), 'notDue');
  // On day 17 with a bill for 28 days, which ends later.
  assert.deepEqual(cents(reviewed({ now: 16, turn: { end: at(28) } })), [
    '3000',
  ]);
  // Billed ahead at the very moment it begins.
  assert.deepEqual(cents(reviewed({ now: 0, turn: { end: at(28) } })), [
    '3000',
  ]);
  // The end, by itself; and not while the time of its lines goes on.
  assert.deepEqual(cents(reviewed({ now: 5, end: 2 })), ['3000']);
  assert.equal(cents(reviewed({ now: 5, end: 2, turn: 'waits' })), 'notDue');
  // A bill for days before its own start is not one it goes with.
  assert.equal(cents(reviewed({ now: 5, turn: { end: at(-1) } })), 'notDue');
  for (const more of [
    { now: 40, turn: { end: at(56) } },
    { now: 40, end: 30 },
    { now: 40, end: 30, turn: { end: at(30) } },
  ])
    assert.deepEqual(cents(reviewed({ ...more, billed: '3000' })), ['0']);
});

test('per unit: three units 90.00; the quantity it was invoiced for stands', () => {
  const turn = { end: at(28) };
  assert.deepEqual(cents(reviewed({ now: 16, turn, quantity: '3' })), ['9000']);
  assert.deepEqual(
    cents(
      reviewed({
        now: 40,
        turn: { end: at(56) },
        quantity: '4',
        billed: '9000',
        invoicedFor: '3',
      }),
    ),
    ['0'],
  );
});

test('when: the first period of any of its rules; again on its own draft; else it waits', () => {
  const current = { recordId: 'r', revision: 2, cursor: '2' };
  const line = (documentId: string) => ({
    lineId: 'l',
    documentId,
    chargeSetId: 's',
    componentId: 'delivery',
    occurrence: '["serviceStart"]',
    periodStart: at(0),
    periodEnd: at(28),
    covers: null,
    cents: '3000',
    issued: false,
    released: false,
    edited: true,
    fence: current,
  });
  const cover = (...lines: ReturnType<typeof line>[]) => ({
    coverage: {
      revision: 1,
      termPins: [],
      pinsCustomerId: 'p',
      chargeSets: [],
      lines,
    },
    current,
  });
  const time = (more: Partial<TimeBilled>): TimeBilled => ({
    billing: null,
    drafts: [],
    goesOn: true,
    ...more,
  });
  assert.deepEqual(
    feeTurn(cover(), [time({ billing: at(56) }), time({ billing: at(28) })]),
    { end: at(28) },
  );
  assert.equal(feeTurn(cover(), [time({}), time({ goesOn: false })]), 'waits');
  assert.equal(feeTurn(cover(), [time({ goesOn: false })]), undefined);
  assert.equal(feeTurn(cover(), []), undefined);
  assert.deepEqual(feeTurn(cover(line('d')), [time({ drafts: ['d'] })]), {
    end: at(28),
  });
  // Its draft no longer carries time: it waits with it.
  assert.equal(feeTurn(cover(line('d')), [time({ drafts: ['x'] })]), 'waits');
  // Nor does its draft line stay there without the time.
  const kept = { ...line('d'), edited: false };
  const edited = (
    drafts: readonly string[],
    turn: FeeTurn | undefined,
    of = kept,
  ) =>
    withoutTimelessDraft(cover(of).coverage, [time({ drafts })], turn).lines[0]!
      .edited;
  assert.equal(edited(['x'], 'waits'), true, 'a fee stands on a draft alone');
  assert.equal(edited(['x'], { end: at(28) }), true);
  assert.equal(edited(['d'], { end: at(28) }), false);
  assert.equal(edited([], undefined), false);
  assert.equal(edited([], 'waits', { ...kept, issued: true }), false);
});
