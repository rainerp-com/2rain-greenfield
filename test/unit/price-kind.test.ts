/**
 * PRICE-KIND-1, pure: which published set is charged and why, a price a set
 * leaves out, a percentage agreed on one record, and what a pin holds. Every
 * amount is written out by hand; a rule that does not price by anything keeps
 * its bytes and its answers.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  BILLING_PRICED_BY_SURFACE_READER,
  BillingPlanSchema,
  billingReleaseTerms,
  type BillingRateTable,
} from '../../packages/canonical-model/src/billing.js';
import { canonicalizeAndHash } from '../../packages/canonical-model/src/canonicalize.js';
import { usablePins } from '../../packages/canonical-model/src/billing-charge-set.js';
import {
  AGREED_FOR_ANOTHER,
  optionalPriceSlots,
  selectTable,
} from '../../packages/canonical-model/src/billing-selection.js';
import {
  priceSourceOnInvoice,
  priceSourceWords,
  pricePlan,
  pricedByKey,
  pricedByOf,
} from '../../packages/customization/src/index.js';
import {
  quoteBillingCycle,
  replayBillingQuote,
} from '../../packages/domain/src/billing/quote.js';
import {
  compileRatePlan,
  lessPercent,
  publishRateTable,
} from '../../packages/domain/src/billing/terms.js';

const NS = 'northstar.app:';
const DAY = 86_400_000;
const START = '2026-05-04T15:00:00.000Z';
const ID = '00000000-0000-4000-8000-000000000001';
const named = (entity: string) => ({
  entityId: `${NS}entity.${entity}`,
  queryId: `${NS}query.${entity}_get`,
  nameFieldId: `${NS}field.${entity}_name`,
});
const bindings = (gaps = false) => ({
  quoteQueryId: 'q',
  evidenceQueryId: 'e',
  agreedInterval: {
    customerFieldId: 'c',
    currencyFieldId: 'm',
    startFieldId: 's',
    endFieldId: 'x',
    zone: 'America/Edmonton',
  },
  arrearsSource: { kind: 'agreedInterval' },
  pricedBy: {
    item: { source: { kind: 'booked', slotId: 'unit' }, ...named('pump') },
    group: { relationId: 'kind', ...named('kind') },
    ...(gaps && { gaps: 'fromList' }),
  },
  publishOperationId: 'p',
  overrideOperationId: 'o',
  assignmentOperationId: 'a',
  termsQueryId: 't',
  termsFieldId: 'f',
});
const drafted = (schedule: 'end' | 'days28Reached' = 'end') =>
  pricePlan({
    name: 'Rates',
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule,
    currency: 'CAD',
  });
const planned = (gaps = false, schedule: 'end' | 'days28Reached' = 'end') =>
  compileRatePlan(
    BillingPlanSchema.parse({ ...drafted(schedule), bindings: bindings(gaps) }),
  );
type Values = Partial<Record<'day' | 'week' | 'fourWeek', string>>;
let made = 0;
const set = (
  { digest }: ReturnType<typeof planned>,
  selector: BillingRateTable['selector'],
  values: Values,
  more: Partial<BillingRateTable> & { publishedAt?: string } = {},
) => ({
  schemaVersion: 'northstar.billing-rate-table/v1' as const,
  version: `v${String(++made)}`,
  planDigest: digest,
  currency: 'CAD' as const,
  effectiveFrom: '2026-01-01T07:00:00.000Z',
  selector,
  values: values as Record<string, string>,
  publishedAt: '2026-01-01T07:00:00.000Z',
  ...more,
});
type Set = ReturnType<typeof set>;
const SMALL = { day: '90.00', week: '330.00', fourWeek: '840.00' };
const LARGE = { week: '600.00', fourWeek: '1500.00' };
const evidence = (
  tables: readonly Set[],
  days: number,
  priced: { itemId?: string; groupId?: string } = {
    itemId: 'unit-1',
    groupId: 'large',
  },
  more: object = {},
) =>
  ({
    schemaVersion: 'northstar.billing-quote-evidence/v1',
    release: 'r',
    sourceQueryId: 'e',
    sourceRevision: '1',
    cursor: '1',
    serviceId: 'record-1',
    companyId: ID,
    tenantId: ID,
    environmentId: ID,
    customerId: 'customer-1',
    serviceUnit: 'each',
    currency: 'CAD',
    anchor: START,
    zone: 'America/Edmonton',
    asOf: new Date(Date.parse(START) + days * DAY).toISOString(),
    serviceEnd: new Date(Date.parse(START) + days * DAY).toISOString(),
    periodStart: START,
    basis: 'agreed',
    bands: [
      {
        id: 'b',
        quantity: '1',
        intervals: [
          {
            id: 'i',
            revision: '1',
            start: START,
            end: new Date(Date.parse(START) + days * DAY).toISOString(),
          },
        ],
      },
    ],
    pauses: [],
    usage: [],
    assignments: [],
    tables,
    allocations: [],
    priced,
    ...more,
  }) as never;
const quote = (
  { plan }: ReturnType<typeof planned>,
  tables: readonly Set[],
  days: number,
  priced?: { itemId?: string; groupId?: string },
  more?: object,
) => {
  const read = evidence(tables, days, priced, more) as { asOf: string };
  return quoteBillingCycle(plan as never, read as never, read.asOf);
};
const amount = (...of: Parameters<typeof quote>) =>
  quote(...of).lines[0]!.entitlementCents;

test('a price left out is not offered: the brief’s two kinds, by hand', () => {
  const rule = planned();
  const large = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
  const small = set(rule, { kind: 'group', groupId: 'small' }, SMALL);
  // A list price for a day stands beside them and is never mixed in.
  const base = set(rule, { kind: 'base' }, { day: '70.00', week: '300.00' });
  const tables = [large, small, base];
  for (const [kind, days, cents] of [
    ['large', 3, '60000'],
    ['large', 7, '60000'],
    ['large', 7 + 1 / 24, '120000'],
    ['large', 15, '150000'],
    ['large', 30, '210000'],
    ['small', 3, '27000'],
    ['small', 15, '75000'],
    ['small', 16, '84000'],
    ['none', 3, '21000'],
  ] as const)
    assert.equal(
      amount(rule, tables, days, { itemId: 'unit-1', groupId: kind }),
      cents,
      `${kind}, ${String(days)} days`,
    );
  const three = quote(rule, tables, 3);
  assert.deepEqual(three.priceSources, [
    {
      componentId: 'rates',
      occurrence: three.lines[0]!.occurrence,
      selector: { kind: 'group', groupId: 'large' },
      leftOut: ['day'],
      filled: [],
    },
  ]);
  assert.deepEqual(
    replayBillingQuote(JSON.parse(JSON.stringify(three))).lines,
    three.lines,
  );
});

test('the closest set wins, whatever was published last', () => {
  const rule = planned();
  const customer = { customerId: 'customer-1' };
  const order = [
    [{ kind: 'record', recordId: 'record-1' }, '10'],
    [{ kind: 'customerItem', ...customer, itemId: 'unit-1' }, '20'],
    [{ kind: 'customerGroup', ...customer, groupId: 'large' }, '30'],
    [{ kind: 'listGroup', listId: 'GOLD', groupId: 'large' }, '40'],
    [{ kind: 'priceList', listId: 'GOLD' }, '50'],
    [{ kind: 'item', itemId: 'unit-1' }, '60'],
    [{ kind: 'group', groupId: 'large' }, '70'],
    [{ kind: 'base' }, '80'],
  ] as const;
  const assignments = [
    {
      publishedAt: '2026-01-01T07:00:00.000Z',
      listId: 'GOLD',
      priority: 1,
      effectiveFrom: '2026-01-01T07:00:00.000Z',
      revision: 'g',
    },
  ];
  // The least close is the newest.
  const tables = order.map(([selector, day], k) =>
    set(
      rule,
      selector,
      { day },
      {
        publishedAt: `2026-02-${String(k + 1).padStart(2, '0')}T07:00:00.000Z`,
      },
    ),
  );
  for (let from = 0; from < order.length; from += 1)
    assert.equal(
      amount(rule, tables.slice(from), 1, undefined, { assignments }),
      `${order[from]![1]}00`,
      `the closest of ${String(order.length - from)} was not charged`,
    );
  // Another customer's, record's, unit's or kind's is nobody else's.
  const others = [
    set(rule, { kind: 'record', recordId: 'record-2' }, { day: '1' }),
    set(rule, { kind: 'item', itemId: 'unit-2' }, { day: '1' }),
    set(rule, { kind: 'group', groupId: 'small' }, { day: '1' }),
    set(
      rule,
      { kind: 'listGroup', listId: 'GOLD', groupId: 'large' },
      { day: '1' },
    ),
    set(
      rule,
      { kind: 'customerGroup', customerId: 'customer-2', groupId: 'large' },
      { day: '1' },
    ),
  ];
  assert.equal(amount(rule, [...others, tables[7]!], 1), '8000');
});

test('gaps from the list: only when the rule says so, only the missing price, and both sets are pinned', () => {
  const [without, rule] = [planned(), planned(true)];
  const sets = (of: ReturnType<typeof planned>) => [
    set(of, { kind: 'group', groupId: 'large' }, LARGE),
    set(of, { kind: 'base' }, SMALL),
  ];
  assert.equal(amount(without, sets(without), 3), '60000');
  const tables = sets(rule);
  const three = quote(rule, tables, 3);
  assert.equal(three.lines[0]!.entitlementCents, '27000');
  assert.deepEqual(three.priceSources![0]!.filled, ['day']);
  // A week is the kind's own 600.00, never the list's 330.00.
  assert.equal(amount(rule, tables, 7), '60000');
  assert.equal(
    three.terms[0]!.version,
    `${tables[0]!.version}+${tables[1]!.version}`,
  );
  replayBillingQuote(JSON.parse(JSON.stringify(three)));
  // Billed once, a later set for either changes nothing.
  const later = [
    ...tables,
    set(
      rule,
      { kind: 'base' },
      { day: '1' },
      {
        publishedAt: '2026-05-05T07:00:00.000Z',
      },
    ),
  ];
  assert.equal(
    amount(rule, later, 3, undefined, { termPins: three.terms }),
    '27000',
    'a pinned gap was filled from another list',
  );
  assert.throws(
    () => quote(rule, [tables[0]!], 3, undefined, { termPins: three.terms }),
    /Pinned billing terms are no longer published/u,
  );
});

test('a pinned set stays when the unit is moved to another kind', () => {
  const rule = planned();
  const tables = [
    set(rule, { kind: 'group', groupId: 'large' }, LARGE),
    set(rule, { kind: 'group', groupId: 'small' }, SMALL),
  ];
  const week = quote(rule, tables, 7);
  assert.equal(
    amount(
      rule,
      tables,
      14,
      { itemId: 'unit-1', groupId: 'small' },
      {
        termPins: week.terms,
      },
    ),
    '120000',
    'billed time took the prices of another kind',
  );
});

test('a percentage agreed on a record: each price half up, and never a figure that does not agree', () => {
  const rule = planned();
  assert.equal(lessPercent('330.00', '10', 2), '297.00');
  assert.equal(lessPercent('0.05', '10', 2), '0.05');
  assert.equal(lessPercent('0.15', '50', 2), '0.08');
  const agreed = (values: Values, percentOff = '10') =>
    set(rule, { kind: 'record', recordId: 'record-1' }, values, {
      agreed: { percentOff, before: SMALL },
    });
  const right = agreed({ day: '81.00', week: '297.00', fourWeek: '756.00' });
  assert.equal(amount(rule, [right], 16), '75600');
  for (const wrong of [
    agreed({ day: '81.00', week: '297.00', fourWeek: '755.99' }),
    agreed({ day: '81.00', week: '297.00' }),
    agreed({ day: '81.00', week: '297.00', fourWeek: '756.00' }, '101'),
  ])
    assert.throws(
      () => amount(rule, [wrong], 16),
      /The agreed percentage does not give these prices/u,
    );
});

test('a price agreed for one thing is never charged for another, and never replaced in silence', () => {
  const rule = planned();
  const agreed = set(
    rule,
    { kind: 'record', recordId: 'record-1' },
    { day: '80' },
    { agreedFor: { itemId: 'unit-9', groupId: 'small' } },
  );
  const base = set(rule, { kind: 'base' }, { day: '70' });
  assert.throws(() => amount(rule, [agreed, base], 1), {
    message: AGREED_FOR_ANOTHER,
  });
  // Another unit of the same kind is what it was agreed for.
  assert.equal(
    amount(rule, [agreed, base], 1, { itemId: 'unit-1', groupId: 'small' }),
    '8000',
  );
});

test('with nothing billed any more, a price agreed since wins over the old pins; one taken back does not come back', () => {
  const rule = planned();
  const kind = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
  const { terms } = quote(rule, [kind], 7);
  const record = { kind: 'record', recordId: 'record-1' } as const;
  const agreed = set(
    rule,
    record,
    { week: '500' },
    {
      publishedAt: '2026-05-01T07:00:00.000Z',
    },
  );
  const ended = set(
    rule,
    record,
    { week: '500' },
    {
      publishedAt: '2026-05-02T07:00:00.000Z',
      takenBack: true,
    },
  );
  const coverage = (termPins: typeof terms) =>
    ({
      revision: 1,
      termPins,
      pinsCustomerId: 'customer-1',
      chargeSets: [],
      lines: [],
    }) as never;
  const kept = (pins: typeof terms, tables: readonly Set[]) =>
    usablePins(coverage(pins), {} as never, tables as never).length;
  assert.equal(kept(terms, [kind]), 1);
  assert.equal(kept(terms, [kind, agreed]), 0, 'the agreed price is unused');
  assert.equal(kept(terms, [kind, agreed, ended]), 1);
  const { terms: own } = quote(rule, [kind, agreed], 7);
  assert.equal(kept(own, [kind, agreed]), 1);
  assert.equal(kept(own, [kind, agreed, ended]), 0, 'a price taken back');
  assert.equal(amount(rule, [kind, agreed, ended], 7), '60000');
});

test('agreed once a week is billed: it counts from there, and taken back from its own day', () => {
  const rule = planned();
  const kind = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
  const week = quote(rule, [kind], 7);
  const on = (days: number) =>
    new Date(Date.parse(START) + days * DAY).toISOString();
  const record = { kind: 'record', recordId: 'record-1' } as const;
  const agreed = set(
    rule,
    record,
    { day: '50', week: '300' },
    {
      effectiveFrom: on(7),
      publishedAt: on(7.5),
    },
  );
  const then = { termPins: week.terms, pricedAt: START };
  const cents = (tables: readonly Set[], days: number) =>
    amount(rule, tables, days, undefined, then);
  // One week at 600.00 is billed. Then 2 x 50.00, a week 300.00, 300.00 + 50.00.
  assert.equal(cents([kind, agreed], 7), '60000', 'billed time was repriced');
  assert.equal(cents([kind, agreed], 9), '70000');
  assert.equal(cents([kind, agreed], 14), '90000');
  assert.equal(cents([kind, agreed], 15), '95000');
  const both = quote(rule, [kind, agreed], 15, undefined, then);
  assert.deepEqual(both.priceSources![0]!.selector, record);
  assert.deepEqual(
    both.timeWindows!.map((w) => w.from),
    [
      { at: START, kind: 'agreedStart' },
      { at: on(7), kind: 'agreedSince' },
    ],
  );
  replayBillingQuote(JSON.parse(JSON.stringify(both)));
  // Taken back from day 14 on: the kind's price again, a stretch of its own.
  const back = set(
    rule,
    record,
    { week: '300' },
    {
      effectiveFrom: on(14),
      publishedAt: on(14.5),
      takenBack: true,
    },
  );
  assert.equal(cents([kind, agreed, back], 14), '90000');
  assert.equal(cents([kind, agreed, back], 16), '150000', '600 + 300 + 600');
});

test('the prices found at the hand-over stay; what is published later is for others', () => {
  const rule = planned();
  const old = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
  const dearer = set(
    rule,
    { kind: 'group', groupId: 'large' },
    { week: '900' },
    {
      publishedAt: '2026-05-05T07:00:00.000Z',
    },
  );
  const closer = set(
    rule,
    { kind: 'item', itemId: 'unit-1' },
    { day: '1' },
    {
      publishedAt: '2026-05-05T07:00:00.000Z',
    },
  );
  const priced = { itemId: 'unit-1', groupId: 'large', frozenAt: START };
  assert.equal(amount(rule, [old, dearer, closer], 3, priced), '60000');
  // None was there at the hand-over: the one entered since is charged.
  assert.equal(amount(rule, [dearer], 3, priced), '90000');
  // One agreed on the record itself is a person's own choice.
  const agreed = set(
    rule,
    { kind: 'record', recordId: 'record-1' },
    { day: '5' },
    {
      publishedAt: '2026-05-05T07:00:00.000Z',
    },
  );
  assert.equal(amount(rule, [old, dearer, agreed], 3, priced), '1500');
});

test('a kind with only a week price, billed as soon as 28 days cost no more', () => {
  const rule = planned(false, 'days28Reached');
  const only = set(rule, { kind: 'group', groupId: 'large' }, { week: '600' });
  const both = set(rule, { kind: 'group', groupId: 'large' }, LARGE);
  const early = (table: Set, days: number) => {
    const at = (n: number) =>
      new Date(Date.parse(START) + n * DAY).toISOString();
    const read = evidence([table], days, undefined, {
      serviceEnd: null,
      owed: 'priceReached',
      bands: [
        {
          id: 'b',
          quantity: '1',
          intervals: [{ id: 'i', revision: '1', start: START, end: null }],
        },
      ],
    });
    return quoteBillingCycle(rule.plan as never, read, at(28)).lines[0]!
      .entitlementCents;
  };
  // The 22nd day begins the fourth week; the 15th a third, dearer than 1,500.
  assert.equal(early(only, 21.1), '240000');
  assert.throws(() => early(only, 20.9), /is not reached/u);
  assert.equal(early(both, 14.1), '150000');
  assert.throws(() => early(both, 13.9), /is not reached/u);
});

test('what may be left out, and which prices a rule can hold', () => {
  const rule = planned();
  const plain = compileRatePlan(BillingPlanSchema.parse(drafted()));
  assert.deepEqual([...optionalPriceSlots(rule.plan)].sort(), [
    'day',
    'fourWeek',
    'week',
  ]);
  assert.equal(optionalPriceSlots(plain.plan).size, 0);
  const publish = (
    of: ReturnType<typeof planned>,
    selector: BillingRateTable['selector'],
    values: Values,
  ) => {
    const { publishedAt, ...table } = set(of, selector, values);
    void publishedAt;
    return publishRateTable(of.plan, table);
  };
  assert.throws(() => publish(rule, { kind: 'base' }, {}), /at least one/u);
  assert.throws(
    () => publish(plain as never, { kind: 'base' }, LARGE),
    /exactly the declared slots/u,
  );
  assert.throws(
    () => publish(rule, { kind: 'customer', customerId: 'c' }, SMALL),
    /names what it is for/u,
  );
  assert.throws(
    () => publish(plain as never, { kind: 'group', groupId: 'g' }, SMALL),
    /no prices of that kind/u,
  );
  // A price of nothing is a price.
  assert.equal(
    amount(
      rule,
      [set(rule, { kind: 'group', groupId: 'large' }, { day: '0', week: '1' })],
      3,
    ),
    '0',
  );
});

test('a rule that prices by nothing keeps its reader; one that does needs the new one', () => {
  const floor = (plan: unknown) => billingReleaseTerms([plan]).floor;
  const { pricedBy, ...rest } = bindings();
  assert.ok(pricedBy);
  assert.ok(
    floor({ ...drafted(), bindings: rest }) < BILLING_PRICED_BY_SURFACE_READER,
  );
  assert.equal(
    floor({ ...drafted(), bindings: bindings() }),
    BILLING_PRICED_BY_SURFACE_READER,
  );
  // As before: the customer, then the list, then everyone.
  const plain = compileRatePlan(BillingPlanSchema.parse(drafted()));
  const own = set(plain as never, { kind: 'customer', customerId: 'c' }, SMALL);
  const base = set(plain as never, { kind: 'base' }, SMALL);
  const at = Date.parse(START);
  assert.equal(selectTable([base, own], 'c', [], at, at).table, own);
  assert.equal(selectTable([base, own], 'd', [], at, at).table, base);
});

test('the words: where a price comes from on the page; nothing private on the invoice', () => {
  const names = { item: 'Pump 7', group: 'Large pumps', customer: 'Acme' };
  const source = {
    selector: { kind: 'customerGroup', customerId: 'c', groupId: 'g' } as const,
    offered: ['week', 'fourWeek'] as const,
    leftOut: ['day'] as const,
    filled: [],
  };
  assert.equal(
    priceSourceWords(source, names),
    'Price of Acme for Large pumps; it has no daily price, so at least one week is charged.',
  );
  assert.equal(
    priceSourceOnInvoice(source, names),
    'Agreed price for Large pumps; it has no daily price, so at least one week is charged.',
  );
  const list = { kind: 'priceList', listId: 'SECRET 40' } as const;
  const record = { kind: 'record', recordId: 'r' } as const;
  for (const selector of [list, record])
    assert.doesNotMatch(
      priceSourceOnInvoice(
        { ...source, selector, percentOff: '10', leftOut: [] },
        names,
      ),
      /SECRET|10|%|Acme/u,
    );
  assert.equal(
    priceSourceWords(
      { ...source, selector: { kind: 'group', groupId: 'g' } },
      {},
    ),
    'Price for its kind; it has no daily price, so at least one week is charged.',
  );
});

test('the form’s key says the same choice back', () => {
  for (const choice of [
    { item: { slotId: `${NS}slot.a` } },
    { item: { slotId: `${NS}slot.a` }, group: `${NS}relation.b` },
    { item: { link: `${NS}relation.a` }, group: `${NS}relation.b` },
    { group: `${NS}relation.b` },
  ])
    assert.deepEqual(pricedByOf(pricedByKey(choice)), choice);
  assert.equal(pricedByOf('a|b|c'), null);
});

test('a rule without the choice quotes what it quoted before this packet, byte for byte', () => {
  const plain = compileRatePlan(BillingPlanSchema.parse(drafted()));
  const table = (
    version: string,
    selector: BillingRateTable['selector'],
    day: string,
  ) => set(plain as never, selector, { ...SMALL, day }, { version });
  const { priced, ...read } = evidence(
    [
      table('1', { kind: 'base' }, '90.00'),
      table('2', { kind: 'priceList', listId: 'GOLD' }, '80.00'),
      table('3', { kind: 'customer', customerId: 'customer-1' }, '85.00'),
    ],
    37,
    undefined,
    {
      assignments: [
        {
          publishedAt: '2026-01-01T07:00:00.000Z',
          listId: 'GOLD',
          priority: 1,
          effectiveFrom: '2026-01-01T07:00:00.000Z',
          revision: 'g',
        },
      ],
    },
  ) as { asOf: string; priced: unknown };
  assert.ok(priced);
  const { lines, terms, planDigest, priceSources } = quoteBillingCycle(
    plain.plan as never,
    read as never,
    read.asOf,
  );
  // 28 days 840.00, a week 330.00 and 2 x 85.00 of the customer's own.
  assert.equal(lines[0]!.entitlementCents, '134000');
  assert.equal(priceSources, undefined);
  assert.equal(
    canonicalizeAndHash({ lines, terms, planDigest }).contentHash,
    '73febde833a162b89159fe79369d073c05eae3f1b7533439813b333bec9830ec',
  );
});
