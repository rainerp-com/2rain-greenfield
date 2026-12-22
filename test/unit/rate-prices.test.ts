/**
 * RENTAL-FORMS-1: the price form's words and proposals, pure. What a person
 * reads beside an amount is the unit the plan charges, the stored proposal
 * reads back exactly as typed, and nothing the engine refuses is proposed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  pricePlan,
  PRICE_UNITS,
  PRICE_UNIT_WORDS,
  type PriceUnit,
} from '../../packages/customization/src/booked-record-draft.js';
import { quoteBillingService } from '../../packages/domain/src/billing/quote.js';
import { compileRatePlan } from '../../packages/domain/src/billing/terms.js';
import { ratePrices } from '../../packages/postgres-provider/src/rate-prices.js';

const NS = 'northstar.app:';
const TERMS = NS + 'query.custom_visit_get';
const ZONE = 'America/Edmonton';
const planOf = (unit: PriceUnit, name = 'Daily rate') => ({
  ...pricePlan({ name, unit, schedule: 'end', currency: 'CAD' }),
  bindings: {
    quoteQueryId: NS + 'query.custom_visit_billing_quote',
    evidenceQueryId: TERMS,
    agreedInterval: {
      customerFieldId: NS + 'relation.custom_visit_customer',
      currencyFieldId: NS + 'field.custom_visit_currency',
      startFieldId: NS + 'field.custom_visit_starts_at',
      endFieldId: NS + 'field.custom_visit_ends_at',
      zone: ZONE,
    },
    termsQueryId: TERMS,
    termsFieldId: NS + 'field.custom_visit_billing_proposal',
    publishOperationId: NS + 'operation.custom_visit_billing_publish',
    overrideOperationId: NS + 'operation.custom_visit_billing_override',
    assignmentOperationId: NS + 'operation.custom_visit_billing_assign',
    arrearsSource: { kind: 'agreedInterval' },
  },
});
const viewOf = (...billingPlans: unknown[]) =>
  ({ projections: { surface: { payload: { billingPlans } } } }) as never;
const prices = ratePrices(undefined as never);
const propose = (
  view: never,
  amount: string,
  from = '2026-03-01',
  plan = 'Daily rate',
) => prices.propose(view, TERMS, plan, { price: amount }, from, 'v1');

test('every unit is shown in the words of the price the plan charges', () => {
  for (const unit of PRICE_UNITS) {
    const view = viewOf(planOf(unit));
    assert.deepEqual(prices.plans(view, TERMS)[0]!.slots, [
      { id: 'price', label: `${PRICE_UNIT_WORDS[unit]} (CAD)` },
    ]);
    const proposal = propose(view, '45');
    assert.ok('text' in proposal);
    assert.deepEqual(prices.stored(view, TERMS, 'Daily rate', proposal.text), {
      from: '2026-03-01',
      prices: [`CAD 45.00 ${PRICE_UNIT_WORDS[unit]}`],
    });
  }
});

test('the amount and unit shown are what one unit is charged', () => {
  // Three agreed days, or the once-only fee, quoted by the billing engine
  // from the very text the form stores.
  for (const [unit, days, cents, words] of [
    ['day', 3, '13500', 'CAD 45.00 per day'],
    ['week', 7, '4500', 'CAD 45.00 per week'],
    ['atEnd', 3, '4500', 'CAD 45.00 once, at the end'],
  ] as const) {
    const plan = planOf(unit);
    const proposal = propose(viewOf(plan), '45.00', '2026-01-01');
    assert.ok('text' in proposal);
    const shown = prices.stored(
      viewOf(plan),
      TERMS,
      'Daily rate',
      proposal.text,
    )!;
    assert.deepEqual(
      shown.prices,
      [words],
      'shown in another unit than it is charged in',
    );
    // After the March clock change, so seven days are one civil week.
    const anchor = '2026-03-10T16:00:00.000Z';
    const end = new Date(Date.parse(anchor) + days * 86_400_000).toISOString();
    const quote = quoteBillingService(
      compileRatePlan(plan).plan as never,
      {
        schemaVersion: 'northstar.billing-quote-evidence/v1',
        tenantId: '00000000-0000-4000-8000-000000000001',
        environmentId: '00000000-0000-4000-8000-000000000002',
        companyId: '00000000-0000-4000-8000-000000000003',
        serviceId: '00000000-0000-4000-8000-000000000004',
        sourceQueryId: TERMS,
        sourceRevision: '1',
        cursor: '1',
        release: 'r',
        customerId: 'c',
        currency: 'CAD',
        serviceUnit: 'each',
        zone: ZONE,
        anchor,
        periodStart: anchor,
        serviceEnd: end,
        asOf: '2026-04-01T00:00:00.000Z',
        basis: 'agreed',
        bands: [
          {
            id: 'b',
            quantity: '1',
            intervals: [{ id: 'b', revision: '1', start: anchor, end }],
          },
        ],
        pauses: [],
        usage: [],
        tables: [
          {
            ...(JSON.parse(proposal.text) as object),
            publishedAt: '2026-01-02T00:00:00.000Z',
          },
        ],
        assignments: [],
        allocations: [],
      } as never,
    );
    assert.deepEqual(
      quote.lines.map((line) => line.differenceCents),
      [cents],
      `${unit}: charged otherwise than ${shown.prices.join()}`,
    );
  }
});

test('cents are shown as stored, never dropped or rounded', () => {
  const view = viewOf(planOf('day'));
  for (const [typed, shown] of [
    ['45.5', 'CAD 45.50 per day'],
    ['0.99', 'CAD 0.99 per day'],
    ['1200', 'CAD 1200.00 per day'],
  ] as const) {
    const proposal = propose(view, typed);
    assert.ok('text' in proposal);
    assert.deepEqual(
      prices.stored(view, TERMS, 'Daily rate', proposal.text)!.prices,
      [shown],
      'another amount is shown than the one stored',
    );
  }
});

test('a day is the plan’s own calendar day, also when the clocks have changed', () => {
  const view = viewOf(planOf('day'));
  for (const from of ['2026-01-15', '2026-07-15']) {
    const proposal = propose(view, '1', from);
    assert.ok('text' in proposal);
    assert.equal(
      prices.stored(view, TERMS, 'Daily rate', proposal.text)!.from,
      from,
    );
  }
});

test('an amount or day the engine would misread is refused in words', () => {
  const view = viewOf(planOf('day'));
  const refusal = (amount: string, from?: string) => {
    const proposal = propose(view, amount, from);
    return 'refusal' in proposal ? proposal.refusal : 'proposed';
  };
  for (const amount of ['', '-5', '45,00', '1e3', '045', '$45', '4 5'])
    assert.match(refusal(amount), /per day as a number, such as 45\.00/u);
  assert.match(refusal('45.005'), /at most 2 decimal places/u);
  assert.match(refusal('45', ''), /Choose the day/u);
  assert.match(refusal('45', '2026-02-30'), /./u);
  assert.notEqual(refusal('45', '2026-02-30'), 'proposed');
  assert.deepEqual(prices.propose(view, TERMS, 'Other', {}, '', 'v'), {
    refusal: 'Choose a listed price rule.',
  });
});

test('a proposal of another rule, currency or form is never shown as this price', () => {
  const day = viewOf(planOf('day'), planOf('week', 'Weekly rate'));
  const weekly = propose(day, '45', '2026-03-01', 'Weekly rate');
  assert.ok('text' in weekly);
  assert.equal(prices.stored(day, TERMS, 'Daily rate', weekly.text), null);
  assert.equal(prices.stored(day, TERMS, 'Daily rate', '{"x":1}'), null);
  assert.equal(prices.stored(day, TERMS, 'Daily rate', null), null);
  const own = propose(day, '45');
  assert.ok('text' in own);
  assert.equal(
    prices.stored(
      day,
      TERMS,
      'Daily rate',
      own.text.replace(
        '{"kind":"base"}',
        '{"customerId":"c","kind":"customer"}',
      ),
    ),
    null,
  );
});

test('only the rules priced from this record’s own page are listed', () => {
  assert.deepEqual(
    prices.plans(viewOf(planOf('day')), NS + 'query.custom_other_get'),
    [],
  );
});
