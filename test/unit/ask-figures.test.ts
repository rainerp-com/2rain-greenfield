/**
 * ASK-PERSON-1: which amounts in a question to somebody are copies of what they
 * may not see. Everyday questions go; a copied price does not, however it is
 * written; words are not understood, and the test says so.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  figuresIn,
  isMoneyField,
  judgeFigures,
  valuesIn,
  type SeenField,
} from '../../packages/operations-agent/src/ask-figures.js';

const isCurrency = (code: string) => ['CAD', 'USD', 'EUR'].includes(code);
const F = 'made.up:field.';
const RATE = `${F}wobble_pay_rate`;
const COST = `${F}wobble_unit_cost`;
const COUNT = `${F}wobble_count`;
const SECRET = `${F}wobble_grade`;
const PRICE = `${F}wobble_list_price`;
const STOCK = `${F}wobble_on_hand`;
const HOURLY = `${F}custom_taux`;
const seen: Record<string, SeenField> = {
  [RATE]: { see: 'closed', label: 'Pay rate' },
  [COST]: { see: 'closed', label: 'Unit cost' },
  [COUNT]: { see: 'closed', label: 'Pieces' },
  [SECRET]: { see: 'hidden', label: 'Grade' },
  [PRICE]: { see: 'yes', label: 'List price' },
  [STOCK]: { see: 'yes', label: 'On hand' },
  // A wage, as a company that works in French calls it.
  [HOURLY]: { see: 'closed', label: 'Taux horaire' },
};
const read = {
  callId: 'c',
  isError: false,
  content: JSON.stringify({
    queryId: 'made.up:query.wobble_list',
    records: [
      {
        recordId: 'r',
        revision: 4,
        values: {
          [RATE]: '41.75',
          [COST]: '1187.500000',
          [COUNT]: '1250',
          [SECRET]: 7315,
          [PRICE]: '99.90',
        },
      },
    ],
  }),
};
const judge = async (
  question: string,
  { given = [read] as unknown[], typed = [] as string[] } = {},
) => {
  const { refused, doubted } = await judgeFigures(
    figuresIn(question, isCurrency),
    { given, typed },
    (ids) => Promise.resolve(new Map(ids.map((id) => [id, seen[id]!]))),
    isCurrency,
  );
  return refused.length > 0
    ? `refused: ${refused.map(({ label }) => label).join()}`
    : doubted.length > 0
      ? 'doubted'
      : 'goes';
};

test('everyday questions go out', async () => {
  for (const question of [
    'Has order SO-10432 for Meyer left the yard?',
    'Count bin 14, 120 pieces.',
    'There should be 1,250 pieces in bin 14. Is that so?',
    'Can you stay until 18:30 on 2027-01-08?',
    'Was the lock on door 7 changed?',
    'We ask 99.90 CAD for it. Is that on the label?',
  ])
    assert.equal(await judge(question), 'goes', question);
});

test('a copied amount does not, however it is written', async () => {
  for (const [question, label] of [
    ['Bob is at 41.75 an hour, can he take the night shift?', 'Pay rate'],
    ['Bob is at 41,75, can he?', 'Pay rate'],
    ['Bob gets 42 an hour. Is that right?', 'Pay rate'],
    ['Bob gets $42. Is that right?', 'Pay rate'],
    ['It costs us 1,187.50 CAD. Can you check?', 'Unit cost'],
    ['It costs us 1.187,50. Can you check?', 'Unit cost'],
    ['It costs us 1 187.50. Can you check?', 'Unit cost'],
    ['It costs us about 1,200. Can you check?', 'Unit cost'],
    ['It costs us 1200 CAD. Can you check?', 'Unit cost'],
    ['Is it 7315?', 'Grade'],
  ] as const)
    assert.equal(await judge(question), `refused: ${label}`, question);
});

test('a number of another kind does not excuse it; the same price does', async () => {
  const beside = (values: Readonly<Record<string, string>>) => ({
    given: [
      read,
      { content: JSON.stringify({ records: [{ values }] }) },
    ] as unknown[],
  });
  // Bob is paid 41.75, and somewhere there are 42 pieces that they may see.
  const pieces = beside({ [STOCK]: '42' });
  for (const question of ['Bob gets 42 an hour. Is that right?', 'Is $42 ok?'])
    assert.equal(await judge(question, pieces), 'refused: Pay rate', question);
  const priced = beside({ [PRICE]: '42.00' });
  assert.equal(await judge('Is 42 CAD on the label?', priced), 'goes');
  // A price near it is another price.
  assert.equal(
    await judge('Is 42 CAD on the label?', beside({ [PRICE]: '42.10' })),
    'refused: Pay rate',
  );
  // As a count it is one, also where a cost is the same.
  assert.equal(
    await judge(
      'There should be 1,250 pieces. Is that so?',
      beside({ [STOCK]: '1250', [COST]: '1250.00' }),
    ),
    'goes',
  );
});

test('money in a list that they cannot open is kept, whatever its field is called', async () => {
  assert.ok(!isMoneyField(HOURLY, seen[HOURLY]!.label));
  const wages = (more: Readonly<Record<string, string>> = {}) => ({
    given: [
      { content: JSON.stringify({ values: { [HOURLY]: '38.40', ...more } }) },
    ] as unknown[],
  });
  for (const question of [
    'Bob gets 38.40 CAD. Can he take the night shift?',
    'Bob is at 38.40 an hour, can he?',
    'Bob gets $38. Is that right?',
  ])
    assert.equal(
      await judge(question, wages()),
      'refused: Taux horaire',
      question,
    );
  // Neither do 38 pieces excuse it, nor is a worked-out one told unasked.
  assert.equal(
    await judge('Bob gets $38. Is that right?', wages({ [STOCK]: '38' })),
    'refused: Taux horaire',
  );
  assert.equal(await judge('That is 307 CAD a day.', wages()), 'doubted');
  // Without a money sign its name is all there is to go by.
  assert.equal(await judge('Is it 38.40?', wages()), 'goes');
});

test('without a money sign a figure is excused by exactly its own value', async () => {
  const beside = (count: string) => ({
    given: [
      read,
      { content: JSON.stringify({ values: { [STOCK]: count } }) },
    ] as unknown[],
  });
  const about = 'It is at about 1,200. Can you check?';
  // The cost is 1187.50. That 1,196 pieces are about 1,200 too says nothing.
  assert.equal(await judge(about, beside('1196')), 'refused: Unit cost');
  assert.equal(await judge(about, beside('1200')), 'goes');
  assert.equal(
    await judge('Bob is at 41.8, can he?', beside('41.83')),
    'refused: Pay rate',
  );
});

test('an amount worked out from what they may not see is asked about once', async () => {
  assert.equal(await judge('We make 31 % on it. Too little?'), 'doubted');
  assert.equal(await judge('We make 500 CAD on it. Too little?'), 'doubted');
  // Where nothing was read that they may not see, there is nothing to work out.
  assert.equal(await judge('We make 31 % on it.', { given: [] }), 'goes');
});

test('what its own person typed is theirs to tell', async () => {
  const typed = ['Ask Carl whether 41.75 an hour is right for Bob'];
  assert.equal(
    await judge('Is 41.75 an hour right for Bob?', { typed }),
    'goes',
  );
});

test('what was read stands in the screen, in plans and in tools alike', () => {
  const values = [
    {
      text: `Context\n<record-data>{"values":{"${COST}":"12.5"}}</record-data>`,
    },
    {
      plan: JSON.stringify({
        steps: [{ input: { values: { [COST]: '12.5' } } }],
      }),
    },
    { content: JSON.stringify({ records: [{ values: { [COST]: 12.5 } }] }) },
  ].map((one) => valuesIn(one));
  for (const one of values)
    assert.deepEqual(one, [{ fieldId: COST, value: 12.5 }]);
});

test('what it does not catch: meaning', async () => {
  for (const question of [
    'We lose money on Meyer. Did you know?',
    'He earns more than you. Is that fair?',
    'Is twelve hundred too much for it?',
  ])
    assert.equal(await judge(question), 'goes', question);
  assert.ok(isMoneyField(`${F}x_unit_price`, ''));
  assert.ok(isMoneyField(`${F}custom_a`, 'What we pay'));
  assert.ok(!isMoneyField(`${F}x_quantity`, 'Generated on'));
});
