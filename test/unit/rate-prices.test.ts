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
import { SERVICE_USE_PROTOCOL } from '../../packages/canonical-model/src/service-evidence.js';
import { quoteBillingService } from '../../packages/domain/src/billing/quote.js';
import {
  compileRatePlan,
  selectTable,
} from '../../packages/domain/src/billing/terms.js';
import {
  customerPriceWords,
  entriesInForce,
  listPriceWords,
  priceProposalWords,
} from '../../packages/customization/src/rate-price-words.js';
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

test('a price for each unit says so, and a plan with other terms is never given a plain unit', () => {
  const daily = planOf('day');
  const fee = planOf('atStart');
  const words = (plan: unknown) =>
    prices.plans(viewOf(plan), TERMS)[0]!.slots[0]!.label;
  const each = (extra: object, plan: typeof daily = daily) => ({
    ...plan,
    components: [{ ...plan.components[0]!, ...extra }],
  });
  assert.equal(
    words(each({ perQuantity: true }, fee)),
    'per unit, once, at the start (CAD)',
    'a fee for each unit is shown as one fee',
  );
  // Time is always charged times the record's own quantity, when it has one.
  const counted = {
    ...daily,
    bindings: {
      ...daily.bindings,
      agreedInterval: {
        ...daily.bindings.agreedInterval,
        quantityFieldId: NS + 'field.custom_visit_seats',
      },
    },
  };
  assert.equal(words(counted), 'per unit, per day (CAD)');
  const proposal = propose(viewOf(counted), '5');
  assert.ok('text' in proposal);
  assert.deepEqual(
    prices.stored(viewOf(counted), TERMS, 'Daily rate', proposal.text)!.prices,
    ['CAD 5.00 per unit, per day'],
  );
  // A release states these two defaults on every time price.
  assert.equal(
    words(each({ partialTime: 'wholeStarted', minimumScope: 'perEnrollment' })),
    'per day (CAD)',
  );
  for (const richer of [
    each({ partialTime: 'prorateShortestTail' }),
    each({ minimumDuration: { period: 'day', count: 3 } }),
    each({ minimumMoney: 'price' }),
    each({ cap: { rate: 'day', times: 5 } }),
    each({ partial: { day: 'prorate' } }),
    each({ discount: { kind: 'amount', amount: 'price', reason: 'r' } }, fee),
    each(
      {
        timing: { when: 'arrears' },
        minimumTerm: { period: 'month', count: 3 },
        occurrence: {
          kind: 'recurring',
          cadence: { kind: 'anniversary', months: 1 },
        },
      },
      fee,
    ),
    {
      ...daily,
      bindings: {
        ...daily.bindings,
        arrearsSource: {
          kind: 'evidenceQuery',
          queryId: TERMS,
          protocol: SERVICE_USE_PROTOCOL,
          subjectId: 's',
          earlyReturn: {
            bill: 'actualEnd',
            minimumTerm: { period: 'day', count: 3 },
          },
        },
      },
    },
  ])
    assert.equal(
      words(richer),
      'for price, with the rule’s other terms (CAD)',
      'a plan with other terms is described as a plain price',
    );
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
  assert.match(refusal('45.005'), /at most 2 decimal places\.$/u);
  // A rule that could hold more decimals: the limit is this form's own.
  const fine = planOf('day');
  assert.deepEqual(
    propose(
      viewOf({ ...fine, slots: [{ ...fine.slots[0]!, scale: 4 }] }),
      '45.005',
    ),
    {
      refusal:
        'Enter the price per day with at most 2 decimal places. This form takes no more, although this price rule could hold 4.',
    },
  );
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

test('PRICE-FORMS-2: a proposal for one customer or a list reads back as that customer, list, amount and days', () => {
  const view = viewOf(planOf('day'));
  const scoped = (
    scope: Parameters<typeof prices.propose>[6],
    amount: string,
    until = '',
  ) =>
    prices.propose(
      view,
      TERMS,
      'Daily rate',
      { price: amount },
      '2026-03-01',
      'v1',
      scope,
      until,
    );
  const customer = scoped(
    { kind: 'own', customerId: 'c-1' },
    '40.5',
    '2026-03-31',
  );
  assert.ok('text' in customer);
  const row = {
    customerId: 'c-1',
    list: null,
    from: '2026-03-01',
    until: '2026-03-31',
    prices: ['CAD 40.50 per day'],
  };
  const read = (kind: 'own' | 'list' | 'assign', text: string) =>
    prices.storedScoped(view, TERMS, 'Daily rate', kind, text);
  assert.deepEqual(read('own', customer.text), row);
  // The last day is charged whole: the end is the next local midnight.
  assert.equal(
    (JSON.parse(customer.text) as { effectiveEnd: string }).effectiveEnd,
    '2026-04-01T06:00:00.000Z',
  );
  const list = scoped({ kind: 'list', list: ' trade  a ' }, '30');
  assert.ok('text' in list);
  assert.deepEqual(read('list', list.text), {
    ...row,
    customerId: null,
    list: 'TRADE A',
    until: null,
    prices: ['CAD 30.00 per day'],
  });
  const given = scoped(
    { kind: 'assign', customerId: 'c-1', list: 'Trade A', priority: 3 },
    '',
  );
  assert.ok('text' in given);
  assert.deepEqual(read('assign', given.text), {
    ...row,
    list: 'TRADE A',
    until: null,
    prices: [],
  });
  // One kind is never read as another, nor as the price for everyone.
  assert.equal(read('own', list.text), null);
  assert.equal(read('list', customer.text), null);
  assert.equal(read('assign', customer.text), null);
  assert.equal(prices.stored(view, TERMS, 'Daily rate', customer.text), null);
  const plan = planOf('day') as never;
  assert.equal(
    priceProposalWords(plan, customer.text),
    'Last entered here: CAD 40.50 per day for one customer, from 2026-03-01 until 2026-03-31. Published prices are under Show prices.',
  );
  assert.match(priceProposalWords(plan, list.text), /for price list TRADE A,/u);
  assert.match(
    priceProposalWords(plan, given.text),
    /price list TRADE A for one customer,/u,
  );
  for (const text of ['x', '{}', '{"values":{}}'])
    assert.equal(
      priceProposalWords(plan, text),
      'Text that is not a price for this rule.',
    );
});

test('PRICE-FORMS-2: a price stored for one customer is never charged to another', () => {
  const view = viewOf(planOf('day'));
  const table = (
    amount: string,
    scope?: Parameters<typeof prices.propose>[6],
  ) => {
    const made = prices.propose(
      view,
      TERMS,
      'Daily rate',
      { price: amount },
      '2026-01-01',
      amount,
      scope,
    );
    assert.ok('text' in made);
    return {
      ...(JSON.parse(made.text) as object),
      publishedAt: '2026-01-02T00:00:00.000Z',
    } as never;
  };
  const tables = [
    table('45'),
    table('40', { kind: 'own', customerId: 'one' }),
    table('1', { kind: 'list', list: 'GOLD' }),
  ];
  const charged = (customer: string) =>
    selectTable(tables, customer, [], Date.parse('2026-03-01'), Date.now())
      .table.values.price;
  assert.equal(charged('one'), '40');
  assert.equal(
    charged('another'),
    '45',
    'one customer’s price was charged to another',
  );
});

/** Published rows as the quote reads them, made by the form's own proposal. */
const timeline = () => {
  const plan = planOf('day');
  const view = viewOf(plan);
  let minute = 0;
  const made = (
    scope: Parameters<typeof prices.propose>[6],
    amount: string,
    from: string,
    until = '',
  ) => {
    const proposal = prices.propose(
      view,
      TERMS,
      'Daily rate',
      { price: amount },
      from,
      `v${String(minute)}`,
      scope,
      until,
    );
    assert.ok('text' in proposal);
    return {
      ...(JSON.parse(proposal.text) as object),
      publishedAt: new Date(Date.UTC(2025, 11, 1, 0, minute++)).toISOString(),
    } as never;
  };
  return {
    made,
    terms: (tables: never[], given: never[] = [], unseen?: string) => ({
      plan: plan as never,
      zone: ZONE,
      customerId: 'c',
      tables,
      given,
      ...(unseen !== undefined && { unseen }),
    }),
  };
};
const own = { kind: 'own', customerId: 'c' } as const;
const day = (text: string) => Date.parse(`${text}T07:00:00.000Z`);

test('PRICE-FORMS-2: a temporary price says what is charged after its last day, not that the earlier one returns', () => {
  const { made, terms } = timeline();
  const rows = [
    made({ kind: 'base' }, '45', '2026-01-01'),
    made(own, '40', '2026-01-01'),
    made(own, '30', '2026-02-01', '2026-02-28'),
  ];
  const said = customerPriceWords(terms(rows), day('2026-02-01'));
  assert.match(
    said,
    /starts on 2026-02-01, this customer’s price is CAD 30\.00 per day, because a price of their own.* From 2026-03-01: CAD 45\.00 per day, because they have no price of their own and no price list with a price on that day/u,
  );
  assert.equal(
    selectTable(rows, 'c', [], day('2026-03-01'), Date.now()).table.values
      .price,
    '45',
    'the engine charges otherwise than the sentence says',
  );
  assert.deepEqual(
    entriesInForce(
      rows,
      (r) => JSON.stringify((r as { selector: object }).selector),
      ZONE,
    ).map(({ from, until }) => [from, until]),
    [
      ['2026-02-01', '2026-02-28'],
      ['2026-01-01', '2026-01-31'],
      ['2026-01-01', null],
    ],
  );
});

test('PRICE-FORMS-2: a price entered from an earlier day says the later one takes over', () => {
  const { made, terms } = timeline();
  const said = customerPriceWords(
    terms([
      made({ kind: 'base' }, '45', '2026-01-01'),
      made(own, '40', '2026-03-01'),
      made(own, '30', '2026-01-01'),
    ]),
    day('2026-01-01'),
  );
  assert.match(
    said,
    /price is CAD 30\.00 per day,.* From 2026-03-01: CAD 40\.00 per day,/u,
  );
});

test('PRICE-FORMS-2: a list’s own days, a list given for a while, and a list whose prices cannot be seen', () => {
  const { made, terms } = timeline();
  const gold = { kind: 'list', list: 'GOLD' } as const;
  const give = {
    kind: 'assign',
    customerId: 'c',
    list: 'GOLD',
    priority: 1,
  } as const;
  const rows = [
    made({ kind: 'base' }, '45', '2026-01-01'),
    made(gold, '20', '2026-01-01'),
    made(gold, '10', '2026-02-01', '2026-02-28'),
  ];
  assert.equal(
    listPriceWords(terms(rows), 'GOLD', day('2026-02-01')),
    'On price list GOLD: from 2026-02-01 CAD 10.00 per day; from 2026-03-01 no price, so the next price that applies to each customer is charged.',
  );
  assert.match(
    customerPriceWords(
      terms(rows.slice(0, 2), [made(give, '', '2026-01-01', '2026-01-31')]),
      day('2026-01-01'),
    ),
    /price is CAD 20\.00 per day, because .* price list GOLD .* From 2026-02-01: CAD 45\.00 per day/u,
  );
  // An ended own price is not in force, so the unseen list is named.
  assert.match(
    customerPriceWords(
      terms(
        [
          rows[0]!,
          made(own, '40', '2026-01-01'),
          made(own, '30', '2026-01-05', '2026-01-10'),
        ],
        [made(give, '', '2026-01-08')],
        'GOLD',
      ),
      day('2026-01-08'),
    ),
    /price is CAD 30\.00 per day,.* From 2026-01-11: the price on price list GOLD if it has one for this rule; if it has none, CAD 45\.00 per day\./u,
  );
});
