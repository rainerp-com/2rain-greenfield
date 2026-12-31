/**
 * SEVERAL-UNITS-1: the same thing is billed one way only, whichever of the two
 * ways is added last; and what one press says and adds up for several lines.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { chargedTwiceProblem } from '../../packages/canonical-model/src/billing-family.js';
import { BillingReviewRefusal } from '../../packages/canonical-model/src/billing-evidence.js';
import { chargeTogether } from '../../packages/canonical-model/src/billing-together.js';
import type { ChargeSoFar } from '../../packages/canonical-model/src/billing-running-charge.js';
import { STEP_CATALOG } from '../../packages/canonical-model/src/step-catalog.js';
import {
  chargeGoesOnFrom,
  invoicePerPeriod,
} from '../../packages/postgres-provider/src/billing-generate.js';
import {
  leftOutWhy,
  periodInWords,
  unitWords,
} from '../../packages/postgres-provider/src/billing-members.js';
import { AGREED_PRICE_BINDING } from '../../packages/postgres-provider/src/agreed-price-fence.js';
import { useFencesTogether } from '../../packages/postgres-provider/src/service-use-fence.js';
import { entity, field, relation, type Json } from '../helpers/proof-names.js';
import {
  AHEAD_STEPS,
  INVOICE,
  ORDER,
  PUMP,
  UNIT,
  UNIT_STEPS,
  price,
  priceOf,
} from '../helpers/several-units-steps.js';
import { collectionSteps } from '../helpers/line-follower-steps.js';
import { draftPriceRule } from '../../packages/customization/src/index.js';
import {
  threeInOneInitial,
  tryStepsOn,
  type Step,
} from '../helpers/three-in-one-setup.js';

const compose = (steps: readonly Step[]) =>
  tryStepsOn(
    JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Json,
    steps,
  );
const said = (steps: readonly Step[]) =>
  JSON.stringify(compose(steps).failed.at(-1) ?? null);

const amount: Step = {
  name: 'Each line has an amount',
  draft: () => ({
    kind: 'addField',
    entity: entity(UNIT),
    field: {
      label: 'Amount',
      type: 'money',
      currency: { kind: 'fixed', code: 'CAD' },
      required: false,
    },
  }),
};
const billLines: Step = {
  name: 'Bill lines',
  draft: () => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Bill lines',
    source: entity(ORDER),
    target: {
      kind: 'bill',
      document: entity(INVOICE),
      counterparty: relation(`${ORDER}_customer`),
      currency: { code: 'CAD' },
      lines: {
        kind: 'relation',
        relation: relation(`${UNIT}_parent`),
        amount: field(`${UNIT}_amount`),
      },
      earned: { kind: 'pressDay' },
    },
  }),
};
/** The invoice comes with a price of the order itself, so either way is first. */
const fee: Step = {
  name: 'A fee of the order',
  draft: (authored) =>
    draftPriceRule(authored, {
      ...priceOf(),
      slot: undefined as never,
      record: entity(ORDER),
      name: 'Fee',
      unit: 'atStart',
      also: [],
      start: field(`${ORDER}_from`),
      end: field(`${ORDER}_until`),
    }),
};
const orderDates = AHEAD_STEPS.find((s) => /order has dates/u.test(s.name))!;

test('lines with a time price are not billed by “Bill lines” too', () => {
  assert.match(
    said([...UNIT_STEPS, amount, price, billLines]),
    /“Bill lines” bills the same lines; bill them one way/u,
  );
  const onto: Step = {
    name: 'price on that invoice',
    draft: (authored) =>
      draftPriceRule(
        authored,
        priceOf({ invoice: { target: entity(INVOICE) } }),
      ),
  };
  assert.match(
    said([...UNIT_STEPS, orderDates, amount, fee, billLines, onto]),
    /“Bill lines” bills the same lines; bill them one way/u,
  );
});

test('a line that books a person is not billed beside the clocked hours', () => {
  const { authored, failed } = compose([...UNIT_STEPS, price]);
  assert.deepEqual(failed, []);
  const clocked = {
    ...authored,
    languageVersion: 'v6',
    documentGenerations: [
      {
        label: 'Bill time',
        sourceEntityId: entity(ORDER),
        target: { kind: 'bill', lines: { kind: 'time' } },
      },
    ],
  };
  // A pump is no person: its time and the hours clocked are two things.
  assert.equal(chargedTwiceProblem(clocked as never), null);
  const people = {
    ...clocked,
    entities: (authored.entities as Json[]).map((e) =>
      e.entityId === entity(PUMP) ? { ...e, accountLinkTarget: true } : e,
    ),
  };
  assert.match(
    String(chargedTwiceProblem(people as never)),
    /each books a person, and “Bill time” bills the hours people clock there/u,
  );
});

test('time billed ahead on a line comes with the button that gives it back', () => {
  const { authored, failed } = compose(AHEAD_STEPS);
  assert.deepEqual(failed, []);
  assert.deepEqual(
    (authored.documentGenerations as Json[])
      .filter((g) => (g.target as Json).kind === 'unusedTime')
      .map((g) => g.sourceEntityId),
    [entity(UNIT)],
  );
  threeInOneInitial(AHEAD_STEPS);
});

// BATCH-274: RECORD-FOLLOWS-1 lets a line carry one button more, no other.
test('a unit has the button that gives its unused time back and the one that makes its one collection, whichever is first', () => {
  for (const steps of [
    [...AHEAD_STEPS, ...collectionSteps],
    // The unit is there from the third step on.
    [...AHEAD_STEPS.slice(0, 4), ...collectionSteps, ...AHEAD_STEPS.slice(4)],
  ]) {
    const { authored, failed } = compose(steps);
    assert.deepEqual(failed, []);
    assert.deepEqual(
      (authored.documentGenerations as Json[])
        .filter((g) => g.sourceEntityId === entity(UNIT))
        .map((g) => (g.target as Json).kind)
        .sort(),
      ['create', 'unusedTime'],
    );
    threeInOneInitial(steps);
  }
});

test('what may be left out is a short, closed list', () => {
  const begun = new Error(
    'Billing requires one identifiable actual engagement in its subject: none has use',
  );
  assert.equal(leftOutWhy(begun, null, false), 'It is not handed over yet.');
  assert.equal(leftOutWhy(begun, null, true), null, 'billed, so it stops');
  assert.equal(
    leftOutWhy(new Error('x'), 'It is a draft.', true),
    'It is a draft.',
  );
  for (const code of ['billing.neverHandedOver', 'billing.returnedBeforeStart'])
    assert.equal(
      leftOutWhy(
        new BillingReviewRefusal(code as never, 'm', 'Said.'),
        null,
        true,
      ),
      'Said.',
    );
  for (const other of [
    new Error('No published rate table'),
    new Error('billing.negativeDifference'),
    new BillingReviewRefusal('billing.sourceChanged' as never, 'm', 's'),
  ])
    assert.equal(leftOutWhy(other, null, false), null, other.message);
});

test('an invoice line says which unit and when, then why, in whole sentences', () => {
  const zone = 'America/Edmonton';
  const period = (periodStart: string, periodEnd: string) =>
    periodInWords(zone, { periodStart, periodEnd });
  assert.deepEqual(
    [
      period('2027-06-01T15:00:00Z', '2027-06-04T15:00:00Z'),
      period('2027-06-28T15:00:00Z', '2027-07-04T15:00:00Z'),
      period('2027-12-28T15:00:00Z', '2028-01-04T15:00:00Z'),
      period('2027-06-01T15:00:00Z', '2027-06-01T17:00:00Z'),
    ],
    [
      '1 to 4 June 2027',
      '28 June to 4 July 2027',
      '28 December 2027 to 4 January 2028',
      '1 June 2027',
    ],
  );
  assert.equal(
    unitWords('Unit 1, P-1', '1 to 4 June 2027', '3 x daily rate 90.00. Said.'),
    'Unit 1, P-1, 1 to 4 June 2027. 3 x daily rate 90.00. Said.',
  );
  const long = unitWords('Unit 1', '1 June 2027', `One. ${'x'.repeat(240)}.`);
  assert.equal(long, 'Unit 1, 1 June 2027. One.');
  assert.ok(unitWords('n'.repeat(400), '1 June 2027', 'Why.').length <= 240);
});

const charge = (
  billed: string,
  unbilled: string,
  more: Partial<Extract<ChargeSoFar, { status: 'charge' }>> = {},
) =>
  ({
    status: 'charge',
    total: '0.00',
    billed,
    unbilled,
    currency: 'CAD',
    asOf: '2027-06-04T00:00:00.000Z',
    nothingDueYet: false,
    atEnd: null,
    ...more,
  }) as Extract<ChargeSoFar, { status: 'charge' }>;

test('an order’s figure is the sum of its lines, and names what is left out', () => {
  const nothing = { currency: 'CAD', asOf: '2027-06-05T00:00:00.000Z' };
  const sum = chargeTogether(
    [
      { name: 'Unit 1', charge: charge('270.00', '0.00') },
      {
        name: 'Unit 2',
        charge: charge('0.10', '449.90', { waits: ['Later.'] }),
      },
    ],
    [
      {
        name: 'Unit 3',
        recordId: 'c',
        why: 'It is not handed over yet.',
        issued: 1n,
        drafted: 0n,
        drafts: [],
      },
    ],
    nothing,
  );
  assert.ok(sum.status === 'charge');
  assert.deepEqual(
    [sum.total, sum.billed, sum.unbilled, sum.waits],
    [
      '720.01',
      '270.11',
      '449.90',
      ['Unit 2: Later.', 'Left out: Unit 3. It is not handed over yet.'],
    ],
  );
  // Read by name, whatever order they were charged in.
  const named = chargeTogether(
    ['Unit 10', 'Unit 2', 'Unit 1', null].map((name) => ({
      name,
      charge: charge('0.00', name === 'Unit 1' ? '0.00' : '1.00', {
        waits: ['Later.'],
      }),
    })),
    [],
    nothing,
  );
  assert.ok(named.status === 'charge');
  assert.deepEqual(named.waits, [
    'Later.',
    'Unit 1: Later.',
    'Unit 2: Later.',
    'Unit 10: Later.',
  ]);
  assert.deepEqual(named.unbilledOn, ['Unit 2', 'Unit 10']);
  const usd = { ...charge('1.00', '0.00'), currency: 'USD' };
  assert.equal(
    chargeTogether(
      [
        { name: null, charge: charge('1.00', '0.00') },
        { name: 'x', charge: usd },
      ],
      [],
      nothing,
    ).status,
    'refused',
  );
  const none = chargeTogether([], [], nothing);
  assert.ok(none.status === 'charge' && none.unbilled === '0.00');
});

test('the run: one invoice for each day, and the charge of each unit by itself', () => {
  type Supply = Parameters<typeof invoicePerPeriod>[0][number];
  const of = (recordId: string, end: string, withdraw: string[] = []) =>
    ({
      m: { recordId },
      due: { cycle: { end } },
      set: { withdraw },
      storedLines: withdraw.map((lineId) => ({
        lineId,
        documentId: `draft of ${lineId}`,
        componentId: 'time',
        periodEnd: end,
      })),
      lines: [{ componentId: 'time', periodEnd: end }],
    }) as unknown as Supply;
  const days = {
    of: (end: number) => new Date(end).toISOString().slice(0, 10),
    standing: new Map([['2027-07-02', 'standing']]),
  };
  const a = of('a', '2027-07-01T09:00:00.000Z');
  const b = of('b', '2027-07-01T09:10:00.000Z');
  const c = of('c', '2027-07-02T09:00:00.000Z');
  assert.deepEqual(
    invoicePerPeriod([a, b, c], new Set(['standing']), days).map(
      ({ supplies, documentIds }) => [
        supplies.map((s) => s.m!.recordId),
        documentIds,
      ],
    ),
    [
      [['a', 'b'], []],
      [['c'], ['standing']],
    ],
  );
  // A renewed charge goes with its own unit, not with another of the same period.
  const old = of('b', '2027-07-01T09:00:00.000Z', ['old b']);
  const [first, second] = invoicePerPeriod(
    [a, { ...old, lines: [] } as Supply, c],
    new Set(['draft of old b']),
    days,
  );
  assert.deepEqual(
    [first!.documentIds, second!.documentIds],
    [[], ['standing']],
  );
});

test('a renewed charge goes on from the line of its own unit', () => {
  const line = (lineId: string, from: string, to: string) => ({
    lineId,
    componentId: 'time',
    periodStart: `2027-06-${from}T09:00:00.000Z`,
    periodEnd: `2027-06-${to}T09:00:00.000Z`,
  });
  const a = line('a', '01', '04');
  const b = line('b', '01', '06');
  const now = line('new', '01', '05');
  // Asked with the lines of one unit it is that unit's; of both, nobody's.
  assert.equal(chargeGoesOnFrom(now, ['a', 'b'], [a]), 'a');
  assert.equal(chargeGoesOnFrom(now, ['a', 'b'], [b]), 'b');
  assert.equal(chargeGoesOnFrom(now, ['a', 'b'], [a, b]), undefined);
});

test('no step of another press agrees a price; the one that generates charges takes their coverage with the keys', () => {
  // Such a step would hold records before it takes the coverage rows, which
  // Generate takes first: `billTime` has them taken in `lockStepKeys`, and in
  // `lockFollows` (LOST-UNIT-2; `lost-of-several-locks` on PostgreSQL).
  // Of BILL-FIRST-1's three one writes a day, one moves a record that the same
  // press made and one moves its goods: no price is agreed, nothing covered.
  // The acts of engines behind a button of their own are never a step.
  const steps = Object.values(STEP_CATALOG).filter(
    ({ family }) => family !== 'engine',
  );
  assert.deepEqual(steps.map(({ kind }) => kind).sort(), [
    'addLine',
    'billLines',
    'billTime',
    'clockIn',
    'clockOut',
    'collect',
    'copyDay',
    'endLost',
    'handOver',
    'issueBill',
    'makeRecord',
    'makeSlip',
    'move',
    'moveBooked',
    'moveGoods',
    'moveMade',
    'return',
    'setField',
    'takeBack',
    'takeStock',
  ]);
});

test('one call for each provider, the price locks last', () => {
  const use = (binding: string, recordId: string, cursor = '1') => ({
    binding,
    queryId: 'q',
    entityId: 'e',
    recordId,
    cursor,
  });
  assert.deepEqual(
    useFencesTogether(
      [
        use('a-price', 'b'),
        use('booking', 'b'),
        use('a-price', 'a'),
        use('booking', 'a'),
        use('booking', 'a'),
      ],
      ['a-price'],
    )!.map(([binding, owners]) => [binding, owners.map((o) => o.recordId)]),
    [
      ['booking', ['a', 'b']],
      ['a-price', ['a', 'b']],
    ],
  );
  assert.equal(
    useFencesTogether([use('booking', 'a'), use('booking', 'a', '2')]),
    null,
    'one record at two cursors has moved',
  );
  // TWO-PRICED-RULES-1: two rules of one record have a price each; of one rule
  // there is still only one last price.
  const price = (cursor: string) => use(AGREED_PRICE_BINDING, 'a', cursor);
  assert.deepEqual(
    useFencesTogether([price('rent:2'), price('fee:1'), price('rent:2')])?.map(
      ([, owners]) => owners.map((o) => o.cursor),
    ),
    [['fee:1', 'rent:2']],
    'TWO-PRICED-RULES-1 each rule by itself',
  );
  assert.equal(
    useFencesTogether([price('rent:2'), price('fee:1'), price('rent:3')]),
    null,
    'TWO-PRICED-RULES-1 one rule at two prices',
  );
});
