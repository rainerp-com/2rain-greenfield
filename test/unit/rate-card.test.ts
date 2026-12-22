/**
 * RATE-CARD-1: several time prices in one rule, pure. The engine charges the
 * cheapest combination; the forms, the staff worker and the assistant make
 * the same rule; every price is asked for, stored and shown; and the reason
 * beside a charge names the rates the engine used and no other.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  staffDesignChoice,
  staffDesignControls,
} from '../../apps/web/src/staff-design-screen.js';
import { normalizeApplicationPackage } from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  draftBookedRecord,
  draftPriceRule,
  matchesPriceRule,
  pinCompiledPostings,
  planPriceUnit,
  planPriceUnits,
  preparePatchForRecording,
  pricePlan,
  priceRuleSentences,
  timeChargeWords,
  TIME_PRICE_UNITS,
  type CustomizationPatch,
  type PriceRuleChoice,
} from '../../packages/customization/src/index.js';
import { quoteBillingService } from '../../packages/domain/src/billing/quote.js';
import { ratePrices } from '../../packages/postgres-provider/src/rate-prices.js';
import {
  priceRuleExample,
  rateSetNotes,
} from '../../packages/postgres-provider/src/rate-set-notes.js';

type Row = Record<string, unknown>;
const NS = 'northstar.app:';
const TERMS = NS + 'query.custom_visit_get';
const ZONE = 'America/Edmonton';
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** The owner's own figures. */
const VALUES = { hour: '25', day: '100', week: '400', month: '1000' };
const drafted = pricePlan({
  name: 'Time rates',
  unit: 'hour',
  also: ['day', 'week', 'month'],
  schedule: 'end',
  currency: 'CAD',
});
const planOf = () => ({
  ...drafted,
  // As a live release keeps them: by ID, a day before an hour.
  slots: [...drafted.slots].sort((a, b) => (a.id < b.id ? -1 : 1)),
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
const viewOf = (plan: unknown) =>
  ({
    projections: { surface: { payload: { billingPlans: [plan] } } },
  }) as never;
const prices = ratePrices(undefined as never);
const propose = (
  values: Readonly<Record<string, string>>,
  plan: unknown = planOf(),
) =>
  prices.propose(viewOf(plan), TERMS, 'Time rates', values, '2026-01-01', 'v1');

/** The rule's charge for `length`, quoted from the text the form stores. */
function charge(length: number, before = '0', quantity = '1') {
  const plan = planOf();
  const proposal = propose(VALUES);
  assert.ok('text' in proposal);
  // After the March clock change; April has 30 days.
  const anchor = Date.parse('2026-04-01T16:00:00.000Z');
  const at = (ms: number) => new Date(anchor + ms).toISOString();
  const quote = quoteBillingService(plan, {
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
    anchor: at(0),
    periodStart: at(0),
    serviceEnd: at(length),
    asOf: at(400 * DAY),
    basis: 'agreed',
    bands: [
      {
        id: 'b',
        quantity,
        intervals: [{ id: 'b', revision: '1', start: at(0), end: at(length) }],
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
  });
  const total = quote.lines[0]!.entitlementCents;
  return {
    total,
    words: timeChargeWords(plan as never, quote.timeWindows!, {
      before,
      now: String(BigInt(total) - BigInt(before)),
    }),
  };
}

test('the engine charges the cheapest combination and the words name its rates', () => {
  for (const [length, total, words] of [
    [6 * HOUR, '10000', '6 hours: daily rate 100.00, cheaper than 6 x 25.00.'],
    [3 * HOUR, '7500', '3 hours: 3 x hourly rate 25.00.'],
    [5 * DAY, '40000', '5 days: weekly rate 400.00, cheaper than 5 x 100.00.'],
    [
      21 * DAY,
      '100000',
      '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
    ],
    [
      DAY + 2 * HOUR,
      '15000',
      '1 day 2 hours: daily rate 100.00 + 2 x hourly rate 25.00, cheaper than 26 x 25.00.',
    ],
  ] as const) {
    const shown = charge(length);
    assert.equal(shown.total, total);
    assert.equal(shown.words, words, 'the reason is not the charge’s own');
  }
  // 38 days are April's 30 and 8 more: a week and a day.
  const long = charge(38 * DAY);
  assert.equal(long.total, '150000');
  assert.equal(
    long.words,
    '1 month: monthly rate 1,000.00, cheaper than 4 x 400.00 + 2 x 100.00; then 8 days: weekly rate 400.00 + daily rate 100.00, cheaper than 8 x 100.00.',
  );
  // Five months and a week from 1 April: the earlier months are summed, so the reason
  // fits its line.
  const months = charge(160 * DAY, '500000');
  assert.equal(months.total, '540000');
  assert.equal(
    months.words,
    '4 earlier months: 4,000.00; then 1 month: monthly rate 1,000.00, cheaper than 4 x 400.00 + 3 x 100.00; then 1 week: weekly rate 400.00, cheaper than 7 x 100.00. 5,000.00 of it is billed already.',
  );
});

test('three weeks billed every seven days: 400, 400, then only what is left of the month price', () => {
  let billed = 0n;
  const bills = [7, 14, 21].map((days) => {
    const now = BigInt(charge(days * DAY).total) - billed;
    billed += now;
    return String(now);
  });
  assert.deepEqual(
    bills,
    ['40000', '40000', '20000'],
    'a week was billed at the week price after the month price was reached',
  );
});

test('a bill that falls because a longer rate took over says so; one that does not, does not', () => {
  assert.equal(
    charge(21 * DAY, '80000').words,
    '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00. The monthly rate took over: 800.00 is billed already, so this bill is 200.00 instead of 400.00.',
  );
  assert.equal(
    charge(14 * DAY, '40000').words,
    '2 weeks: 2 x weekly rate 400.00, cheaper than 14 x 100.00. 400.00 of it is billed already.',
  );
  // The first week after a whole month: the month price took nothing over.
  assert.match(
    charge(37 * DAY, '100000').words!,
    /then 1 week: weekly rate 400\.00, cheaper than 7 x 100\.00\. 1,000\.00 of it is billed already\.$/u,
  );
  assert.equal(
    charge(21 * DAY, '0', '2').words,
    'For each of 2 units, 3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
  );
});

test('a rule with one price, or with another term, is not explained by its rates', () => {
  const windows = [
    {
      quantity: '1',
      days: 5,
      restMs: 0,
      monthDays: 30,
      blocks: [{ period: 'day' as const, rate: '45' }],
      cents: '22500',
      instead: null,
    },
  ];
  const billed = { before: '0', now: '22500' };
  const one = pricePlan({
    name: 'Daily rate',
    unit: 'day',
    schedule: 'end',
    currency: 'CAD',
  });
  assert.equal(timeChargeWords(one as never, windows, billed), null);
  const several = planOf();
  const capped = {
    ...several,
    components: [{ ...several.components[0]!, cap: { rate: 'day', times: 3 } }],
  };
  assert.equal(timeChargeWords(capped as never, windows, billed), null);
});

test('every price of the rule is asked for, stored in one table and shown', () => {
  const [plan] = prices.plans(viewOf(planOf()), TERMS);
  assert.deepEqual(
    plan!.slots.map((slot) => slot.label),
    ['per hour (CAD)', 'per day (CAD)', 'per week (CAD)', 'per month (CAD)'],
  );
  const proposal = propose(VALUES);
  assert.ok('text' in proposal);
  assert.deepEqual(
    (JSON.parse(proposal.text) as { values: object }).values,
    VALUES,
    'a price of the set was dropped or changed',
  );
  const stored = prices.stored(
    viewOf(planOf()),
    TERMS,
    'Time rates',
    proposal.text,
  )!;
  assert.deepEqual(
    stored.prices,
    [
      'CAD 25.00 per hour',
      'CAD 100.00 per day',
      'CAD 400.00 per week',
      'CAD 1000.00 per month',
    ],
    'a price of the set is not shown',
  );
  assert.deepEqual(stored.notes, [
    'With these prices: 3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
  ]);
  for (const [missing, words] of [
    ['week', 'per week'],
    ['month', 'per month'],
  ] as const) {
    const refused = propose({ ...VALUES, [missing]: '' });
    assert.ok('refusal' in refused);
    assert.match(refused.refusal, new RegExp(`Enter the price ${words}`, 'u'));
  }
});

test('a price that can never be charged is a warning, not a refusal', () => {
  const notes = (values: object) =>
    rateSetNotes(planOf() as never, { ...VALUES, ...values });
  assert.ok('text' in propose({ ...VALUES, week: '750' }));
  assert.match(
    notes({ week: '750' })[0]!,
    /Check the week price: it is never used, because the shorter prices cost less even for a whole week\./u,
  );
  // Seven days at the same price: used, and it changes nothing.
  assert.doesNotMatch(notes({ week: '700' }).join(' '), /never used/u);
  assert.match(
    notes({ day: '450' }).join(' '),
    /Check the day price: it is never used, because a longer price costs less even for one day\./u,
  );
  assert.doesNotMatch(notes({}).join(' '), /never used/u);
  assert.match(
    notes({ month: '1900.01' }).join(' '),
    /Check the month price: it is never used, .* month of 31 days/u,
  );
  assert.doesNotMatch(notes({ month: '1899.99' }).join(' '), /never used/u);
});

// ------------------------------------------------------- the rule itself

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const stored = (authored: Row, change: CustomizationPatch) => {
  const recorded = preparePatchForRecording(change);
  const result = applyCustomizationPatches(
    authored,
    [recorded],
    undefined,
    true,
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 800));
  const patch = pinCompiledPostings(
    recorded,
    normalizeApplicationPackage(result.authored) as never,
  );
  assert.ok(patch);
  return { patch, authored: result.authored as Row };
};
const first = stored(
  base,
  draftBookedRecord(base, {
    label: 'Service visits',
    customer: { target: NS + 'entity.party', label: 'Customer' },
    booked: { newLabel: 'Rooms' },
  }),
);
const rule = (over: Partial<PriceRuleChoice> = {}): PriceRuleChoice => ({
  record: NS + 'entity.custom_service_visits',
  name: 'Time rates',
  unit: 'hour',
  also: ['day', 'week', 'month'],
  schedule: 'days7',
  currency: 'CAD',
  customer: NS + 'relation.custom_service_visits_customer',
  currencyField: NS + 'field.custom_service_visits_currency',
  start: NS + 'field.custom_service_visits_starts_at',
  end: NS + 'field.custom_service_visits_ends_at',
  zone: ZONE,
  slot: NS + 'slot.custom_service_visits_rooms',
  early: 'actualEnd',
  invoice: { newLabel: 'Visit invoice', prefix: 'VI' },
  ...over,
});

test('a rule with several prices is one plan that the worker rebuilds whole', () => {
  const several = stored(
    first.authored,
    draftPriceRule(first.authored, rule()),
  );
  assert.ok(matchesPriceRule(first.authored, several.patch));
  // The order of the ticks is no part of the rule.
  assert.deepEqual(
    draftPriceRule(
      first.authored,
      rule({ unit: 'month', also: ['week', 'hour', 'day', 'month'] }),
    ),
    draftPriceRule(first.authored, rule()),
  );
  const altered = structuredClone(several.patch) as unknown as {
    patches: { ratePlan?: { components: { rates: Row }[] } }[];
  };
  const plan = altered.patches.find((m) => m.ratePlan)!.ratePlan!;
  plan.components[0]!.rates = {
    ...plan.components[0]!.rates,
    week: 'month',
    month: 'week',
  };
  assert.equal(
    matchesPriceRule(first.authored, altered),
    false,
    'a rule whose week price is read from the month was admitted',
  );
  assert.throws(
    () => draftPriceRule(first.authored, rule({ unit: 'atStart' })),
    /price charged once is a rule of its own/u,
  );
});

test('a rule with one price keeps the bytes it had before there were several', () => {
  const one = rule({ unit: 'day', also: [], schedule: 'end' });
  assert.deepEqual(pricePlan(one), {
    schemaVersion: 'v6',
    id: 'Time rates',
    version: '1',
    currency: 'CAD',
    serviceUnit: 'each',
    schedule: { kind: 'onServiceEnd' },
    slots: [{ kind: 'money', id: 'price', currency: 'CAD', scale: 2 }],
    components: [
      {
        id: 'time_rates',
        kind: 'time',
        base: 'serviceInterval',
        stage: 'beforeMinimum',
        taxClassification: 'standard',
        rates: { day: 'price' },
      },
    ],
  });
});

test('the units read back from the plan, and one unit is never claimed for several prices', () => {
  const plan = pricePlan(rule({ also: [...TIME_PRICE_UNITS] }));
  assert.deepEqual(
    planPriceUnits(plan as never)!.map((u) => u.unit),
    [...TIME_PRICE_UNITS],
  );
  assert.equal(planPriceUnit(plan as never), null);
});

test('the preview says the cheapest combination is charged, with an example the engine worked out', () => {
  const words = [
    ...priceRuleSentences(first.authored, rule()),
    ...priceRuleExample(rule()),
  ].join('\n');
  assert.match(
    words,
    /holds 4 CAD prices .*: per hour, per day, per week and per month\./u,
  );
  assert.match(words, /The cheapest combination of them is charged/u);
  assert.match(
    words,
    /3 weeks: monthly rate 1,000\.00, cheaper than 3 x 400\.00\./u,
  );
  assert.match(words, /publish all its prices together/u);
  assert.deepEqual(priceRuleExample(rule({ also: [] })), []);
});

test('the posted ticks round-trip, and only a tick is one', () => {
  const choice = { kind: 'priceRule' as const, ...rule() };
  const form = {
    previewBase: 'a'.repeat(64),
    ...Object.fromEntries(staffDesignControls(choice)),
  };
  assert.deepEqual(staffDesignChoice(form), choice);
  assert.equal(staffDesignChoice({ ...form, designAlso_week: 'on' }), null);
  assert.equal(staffDesignChoice({ ...form, designAlso_year: '1' }), null);
});
