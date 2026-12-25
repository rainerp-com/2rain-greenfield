/**
 * OWNER-PURCHASE-2: what a supplier bill's page says before it is issued
 * about the order, the arrival and other issued bills, and the plain words
 * for an arrival of more than the order still has left.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { savedChargeDifferences } from '../../apps/web/src/saved-charge-differences.js';
import {
  billedElsewhere,
  billTypesOfReceiptLine,
  issuedOfType,
} from '../../packages/postgres-provider/src/staff-charge-sources.js';
import {
  plainRefusalSentence,
  PROGRESS_EXCEEDED,
} from '../../apps/web/src/plain-refusals.js';

const line = (
  billed: string,
  price: string,
  received = '4',
  cost = '2.5',
  issuedElsewhere?: { number: string; quantity: string }[],
) => ({
  ...(issuedElsewhere && { issuedElsewhere }),
  order: { quantity: '10', unit: 'EA', price: '2.5', currency: 'CAD' },
  receipt: { quantity: received, unit: 'EA', currency: 'CAD', price: cost },
  charge: { quantity: billed, unit: 'EA', currency: 'CAD', price },
});

test('a bill that matches its arrival and the order says nothing', () => {
  assert.deepEqual(savedChargeDifferences(line('4', '2.5')), []);
  assert.deepEqual(
    savedChargeDifferences(line('4', '2.5', '4', '2.5', [])),
    [],
  );
});

test('a bill for more than arrived, at another price, says both', () => {
  assert.deepEqual(savedChargeDifferences(line('5', '3')), [
    'The charge is CAD 0.5 higher per unit than the receipt.',
    'Visible charge lines total 5 EA for this receipt line, 1 EA above its saved quantity.',
  ]);
});

test('goods received at another price than ordered say so', () => {
  assert.deepEqual(savedChargeDifferences(line('6', '3.25', '6', '3.25')), [
    'The receipt is CAD 0.75 higher per unit than the original request.',
  ]);
  // Another currency or unit is never subtracted.
  const other = line('6', '3.25', '6', '3.25');
  assert.deepEqual(
    savedChargeDifferences({
      ...other,
      order: { ...other.order, currency: 'USD' },
    }),
    [],
  );
});

test('the same arrival billed twice names the bill that has it', () => {
  assert.deepEqual(
    savedChargeDifferences(
      line('4', '2.5', '4', '2.5', [{ number: 'SB-000001', quantity: '4' }]),
    ),
    [
      'Already billed on SB-000001: 4 EA of this receipt line. 0 EA left to bill.',
    ],
    'the page is silent about the bill that already has this arrival',
  );
});

test('a bill for part of what is unbilled says what it leaves', () => {
  assert.deepEqual(
    savedChargeDifferences(
      line('2', '2.5', '4', '2.5', [{ number: 'SB-000001', quantity: '1' }]),
    ),
    [
      'Already billed on SB-000001: 1 EA of this receipt line. 3 EA left to bill.',
      'This charge leaves 1 EA of this receipt line unbilled.',
    ],
  );
  // Other bills could not be read: nothing is said about what is left.
  assert.deepEqual(savedChargeDifferences(line('2', '2.5')), []);
});

// BATCH-254: SUPPLIER-RETURN-1 sends goods back; they are not left to bill.
test('goods that went back are not left to bill', () => {
  const told = (
    billed: string,
    returned: string | null,
    elsewhere: { number: string; quantity: string }[] = [],
  ) =>
    savedChargeDifferences({
      ...line(billed, '2.5', '10', '2.5', elsewhere),
      returned,
    });
  const back =
    '3 EA of this receipt line was sent back and is not to be billed.';
  assert.deepEqual(
    told('2', '3', [{ number: 'SB-000001', quantity: '4' }]),
    [
      back,
      'Already billed on SB-000001: 4 EA of this receipt line. 3 EA left to bill.',
      'This charge leaves 1 EA of this receipt line unbilled.',
    ],
    'the page offered to bill goods that went back',
  );
  // 10 arrived and 3 went back: a bill for all 10 is 3 too many.
  assert.deepEqual(told('10', '3'), [
    back,
    'Visible charge lines total 10 EA for this receipt line, 3 EA above what was kept of it.',
  ]);
  assert.deepEqual(told('7', '3'), [back]);
  assert.deepEqual(told('10', '0'), []);
  // Not readable: no figure for what is left, and the reason.
  assert.deepEqual(
    told('2', null, [{ number: 'SB-000001', quantity: '4' }]),
    [
      'Already billed on SB-000001: 4 EA of this receipt line.',
      'Whether any of this receipt line was sent back could not be read, so what is left to bill is not stated.',
    ],
    'what is left was stated although returns could not be read',
  );
  assert.deepEqual(told('10', null), []);
});

test('a type of bill that was not counted leaves no claim about the rest', () => {
  const told = (uncountedBills: (string | null)[]) =>
    savedChargeDifferences({
      ...line('2', '2.5', '4', '2.5', [{ number: 'SB-000001', quantity: '1' }]),
      uncountedBills,
    });
  const billed = 'Already billed on SB-000001: 1 EA of this receipt line.';
  assert.deepEqual(told(['Later bill']), [
    billed,
    'Not counted here: Later bill. More of this receipt line may already be billed there.',
  ]);
  assert.deepEqual(told([null]), [
    billed,
    'Bills you cannot read are not counted here. More of this receipt line may already be billed.',
  ]);
});

const id = (kind: string, name: string) => `northstar.app:${kind}.${name}`;
const billType = (name: string, direction = 'payable') => ({
  entityId: id('entity', name),
  direction,
  side: 'debit',
  numberFieldId: id('field', name + '_number'),
  states: {
    machineId: id('machine', name),
    open: 'open',
    partiallySettled: 'part',
    settled: 'settled',
  },
  lines: { relationId: id('relation', name + '_parent') },
});
const names = ['custom_a', 'custom_b', 'custom_sale', 'custom_other'];
const model = {
  languageVersion: 'v6',
  openItems: names.map((name) =>
    billType(name, name === 'custom_sale' ? 'receivable' : 'payable'),
  ),
  openItemPostings: [],
  progressLinks: [],
  fields: [],
  entities: names.map((name) => ({
    entityId: id('entity', name),
    label: 'Type ' + name,
  })),
  stateMachines: names.map((name) => ({
    machineId: id('machine', name),
    stateField: { fieldId: id('field', name + '_state') },
  })),
  relations: names.flatMap((name) => [
    {
      relationId: id('relation', name + '_parent'),
      sourceEntity: { targetId: id('entity', name + '_lines') },
      targetEntity: { targetId: id('entity', name) },
    },
    {
      relationId: id('relation', name + '_lines_arrived'),
      sourceEntity: { targetId: id('entity', name + '_lines') },
      targetEntity: {
        targetId: id(
          'entity',
          name === 'custom_other' ? 'elsewhere' : 'arrival_lines',
        ),
      },
    },
  ]),
} as unknown as Parameters<typeof billTypesOfReceiptLine>[0];
const typesOf = (name: string) =>
  billTypesOfReceiptLine(model, id('entity', name), {
    deliveryLineEntityId: id('entity', 'arrival_lines'),
  });

test('every type of bill that links to the arrival is looked at', () => {
  assert.deepEqual(
    typesOf('custom_a')?.map(({ label }) => label),
    ['Type custom_a', 'Type custom_b'],
    'a type of bill for the same arrival is left out without a word',
  );
  assert.equal(typesOf('custom_draft'), null);
});

test('a bill still open, part paid or paid counts, a draft does not', async () => {
  const known = {
    ...typesOf('custom_b')![1]!,
    quantity: { fieldId: 'quantity', unitId: 'unit' },
  };
  const row = (state: string, unit = 'EA') => ({
    line: {
      values: { quantity: '2', unit },
      relationLabels: { [known.parentRelationId]: { recordId: state } },
    },
    bill: {
      values: {
        [known.stateFieldId]: state,
        [known.numberFieldId]: 'B-' + state,
      },
    },
  });
  const count = (type: typeof known, unit: string, ...states: string[]) =>
    issuedOfType(
      type,
      states.map((recordId) => ({ recordId })),
      'EA',
      'this',
      (entityId, recordId) =>
        Promise.resolve(
          row(recordId, unit)[
            entityId === known.entityId ? 'bill' : 'line'
          ] as unknown as Awaited<
            ReturnType<Parameters<typeof issuedOfType>[4]>
          >,
        ),
    );
  assert.deepEqual(
    await count(known, 'EA', 'open', 'part', 'settled', 'draft', 'this'),
    ['open', 'part', 'settled'].map((state) => ({
      number: 'B-' + state,
      quantity: '2',
    })),
  );
  // Another unit, or a design without a known quantity, is not counted.
  assert.equal(await count(known, 'BOX', 'open'), null);
  const { quantity: _none, ...unknown } = known;
  void _none;
  assert.equal(await count(unknown as typeof known, 'EA', 'open'), null);
  assert.deepEqual(await count(unknown as typeof known, 'EA', 'draft'), []);
});

test('a type of bill that cannot be read whole is listed as not counted', async () => {
  const types = typesOf('custom_a')!;
  const [readable, other] = types as [(typeof types)[0], (typeof types)[0]];
  const bill = { number: 'B-1', quantity: '2' };
  const counted = (
    mayRead: (queryId: string) => boolean,
    issuedOf: Parameters<typeof billedElsewhere>[2],
  ) =>
    billedElsewhere(
      types,
      (queryId) => Promise.resolve(mayRead(queryId)),
      issuedOf,
    );
  // One this person may not list: said without its name, and never read.
  const asked: string[] = [];
  assert.deepEqual(
    await counted(
      (queryId) => !queryId.includes('custom_b_lines_list'),
      (type) => {
        asked.push(type.entityId);
        return Promise.resolve([bill]);
      },
    ),
    { issuedElsewhere: [bill], uncountedBills: [null] },
    'a type of bill that may not be listed reads as nothing billed',
  );
  assert.deepEqual(asked, [readable.entityId]);
  // One whose list has more pages, or whose read fails: said by name.
  for (const issuedOf of [
    () => Promise.resolve(null),
    () => Promise.reject(new Error('CHARGE_SOURCE_UNAVAILABLE')),
  ])
    assert.deepEqual(
      await counted(
        () => true,
        (type) => (type === other ? issuedOf() : Promise.resolve([bill])),
      ),
      { issuedElsewhere: [bill], uncountedBills: ['Type custom_b'] },
    );
});

test('receiving more than the order has left is refused in words', () => {
  assert.equal(
    plainRefusalSentence(new Error('PROGRESS_QUANTITY_EXCEEDED')),
    PROGRESS_EXCEEDED,
  );
  assert.equal(plainRefusalSentence(new Error('PROGRESS_OTHER')), null);
});
