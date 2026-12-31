/**
 * SAY-ENTRY-1: an amount divided over shares and months. The oracle is worked
 * out by hand; the steps name types that no code knows.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DivideRefused,
  partsThere,
  writtenOut,
} from '../../packages/operations-agent/src/divide.js';

type Json = Record<string, unknown>;
const line = { operationId: 'x', values: { amount: { each: 'amount' } } };
const month = {
  operationId: 'x',
  values: { amount: { each: 'amount' }, on: { each: 'day' } },
};
const run = (each: Json, step: Json = each.months ? month : line) =>
  writtenOut([{ each, steps: [step] }] as never);
const amounts = (each: Json) =>
  run(each).intents.map((one) => (one as { values: Json }).values.amount);
const refused = (each: Json, step?: Json) => {
  let said = '';
  assert.throws(
    () => run(each, step),
    (error) => {
      assert.ok(error instanceof DivideRefused);
      said = error.message;
      return true;
    },
  );
  assert.match(said, /Nothing was planned\.$/u);
  return said;
};
const CAD = { currency: 'CAD' };
const shares = (...all: string[]) => all.map((share) => ({ share }));

test('over months: twelve equal ones, and what does not divide ends right', () => {
  const year = run({ ...CAD, divide: '18000', months: 12, from: '2027-04' });
  assert.deepEqual(
    year.intents.map((one) => Object.values((one as { values: Json }).values)),
    [
      '2027-04-30',
      '2027-05-31',
      '2027-06-30',
      '2027-07-31',
      '2027-08-31',
      '2027-09-30',
      '2027-10-31',
      '2027-11-30',
      '2027-12-31',
      '2028-01-31',
      '2028-02-29',
      '2028-03-31',
    ].map((day) => ['1500.00', day]),
  );
  assert.deepEqual(
    amounts({ ...CAD, divide: '1000', months: 3, from: '2027-04-01', day: 1 }),
    ['333.33', '333.33', '333.34'],
  );
  const odd = amounts({
    ...CAD,
    divide: '100.01',
    months: 12,
    from: '2027-04',
  });
  assert.equal(
    odd.reduce<number>((sum, one) => sum + Math.round(Number(one) * 100), 0),
    10_001,
  );
  assert.deepEqual([...new Set(odd)].sort(), ['8.33', '8.34']);
});

test('over shares, equal parts and amounts, to the cent', () => {
  assert.deepEqual(
    amounts({ ...CAD, divide: '850.00', parts: shares('60', '40 %') }),
    ['510.00', '340.00'],
  );
  assert.deepEqual(
    amounts({ ...CAD, divide: '0.05', parts: shares('50', '50') }),
    ['0.02', '0.03'],
  );
  assert.deepEqual(
    amounts({ ...CAD, divide: '100', parts: shares('33.3', '33.3', '33.4') }),
    ['33.30', '33.30', '33.40'],
  );
  // Each rounded by itself these would be 0.34 three times and lose a cent.
  assert.deepEqual(amounts({ ...CAD, divide: '1.01', parts: [{}, {}, {}] }), [
    '0.33',
    '0.34',
    '0.34',
  ]);
  assert.deepEqual(
    amounts({
      ...CAD,
      divide: '850',
      parts: [{ amount: '510' }, { amount: '340.00' }],
    }),
    ['510.00', '340.00'],
  );
});

test('what does not add up is refused with the figures', () => {
  const parts = (key: string, ...all: string[]) =>
    all.map((one) => ({ [key]: one }));
  const of = { ...CAD, divide: '850' };
  assert.match(
    refused({ ...of, parts: parts('share', '60', '30') }),
    /60 % and 30 % are 90 % and not 100 %: 10 % is missing/u,
  );
  assert.match(
    refused({ ...of, parts: parts('share', '60', '50') }),
    /are 110 % and not 100 %: 10 % too much/u,
  );
  assert.match(
    refused({ ...of, parts: parts('amount', '510', '350') }),
    /510\.00 and 350\.00 are 860\.00, and the whole is 850\.00: 10\.00 too much/u,
  );
  assert.match(
    refused({ ...of, parts: [{ share: '60' }, { amount: '340' }] }),
    /for every part/u,
  );
  assert.match(refused({ ...of, divide: '850.005', parts: [{}] }), /decimals/u);
  assert.match(refused({ ...of, divide: '0', parts: [{}] }), /above 0/u);
  assert.match(
    refused({ ...of, divide: '-5', months: 2, from: '2027-04' }),
    /above 0/u,
  );
  assert.match(
    refused({ ...of, divide: '0.01', parts: [{}, {}] }),
    /would be 0\.00/u,
  );
  assert.match(
    refused({ ...of, divide: '0.05', months: 12, from: '2027-04' }),
    /too little for 12 months/u,
  );
  // Everything that is wrong at once, not one after the other.
  assert.match(
    refused({ ...of, months: 0, from: 'April' }),
    /"months" is.*"from" is/u,
  );
  assert.match(refused({ divide: '850', parts: [{}] }), /"currency"/u);
  assert.match(refused({ ...of, currency: 'ABC', parts: [{}] }), /"currency"/u);
  assert.match(refused(of), /one of the two/u);
});

test('the steps of a part keep to their part, and the others to theirs', () => {
  const { intents, groups } = writtenOut([
    { operationId: 'head' },
    {
      each: {
        ...CAD,
        divide: '10',
        parts: [
          { share: '50', where: 'north' },
          { share: '50', where: 'south' },
        ],
      },
      steps: [
        {
          operationId: 'one',
          relations: { up: { fromStep: 1 } },
          values: { amount: { each: 'amount' }, where: { each: 'where' } },
        },
        { operationId: 'two', target: { inStep: 1 } },
      ],
    },
    { operationId: 'end', target: { fromStep: 1 } },
  ] as never);
  assert.deepEqual(intents, [
    { operationId: 'head' },
    {
      operationId: 'one',
      relations: { up: { fromStep: 1 } },
      values: { amount: '5.00', where: 'north' },
    },
    { operationId: 'two', target: { fromStep: 2 } },
    {
      operationId: 'one',
      relations: { up: { fromStep: 1 } },
      values: { amount: '5.00', where: 'south' },
    },
    { operationId: 'two', target: { fromStep: 4 } },
    { operationId: 'end', target: { fromStep: 1 } },
  ]);
  const { amounts, parts, ...group } = groups[0]!;
  assert.deepEqual(
    [...amounts].map(([step, { amount }]) => [step, amount]),
    [
      [2, '5.00'],
      [3, '5.00'],
      [4, '5.00'],
      [5, '5.00'],
    ],
  );
  assert.equal(
    partsThere(parts, () => true),
    null,
  );
  assert.equal(
    partsThere(parts, (step) => step < 4),
    'There, and staying: part 1. Not there: part 2.',
  );
  assert.equal(
    partsThere(parts, (step) => step < 5),
    'There, and staying: part 1. Only begun: part 2.',
  );
  assert.deepEqual(group, {
    sentence: 'CAD 10.00 is divided over 2 parts, to the cent',
    columns: ['Part', 'Share', 'where', 'Amount CAD'],
    rows: [
      ['1', '50 %', 'north', '5.00'],
      ['2', '50 %', 'south', '5.00'],
      ['Together', '100 %', '', '10.00'],
    ],
    currency: 'CAD',
    first: 2,
    last: 5,
    parents: [1],
    whole: '10.00',
    months: false,
    paper: null,
  });
});

test('a step that forgets the amount, the day or a word is refused', () => {
  const of = { ...CAD, divide: '10' };
  assert.match(
    refused({ ...of, parts: [{}, {}] }, { operationId: 'x' }),
    /No step of the group takes the amount/u,
  );
  assert.match(
    refused({ ...of, months: 2, from: '2027-04' }, line),
    /takes the day/u,
  );
  assert.match(
    refused({ ...of, parts: [{ account: '1' }, { account: '2' }] }),
    /say "account", and no step takes it/u,
  );
  assert.match(
    refused(
      { ...of, parts: [{ account: '1' }, {}] },
      { values: { a: { each: 'amount' }, b: { each: 'account' } } },
    ),
    /Part 2 does not say its "account"/u,
  );
  assert.throws(
    () =>
      writtenOut([
        { each: { ...of, parts: [{}] }, steps: [line] },
        { operationId: 'y', target: { fromStep: 1 } },
      ] as never),
    /is a group/u,
  );
  // Without a group nothing is touched.
  const plain = [{ operationId: 'y' }] as never;
  assert.equal(writtenOut(plain).intents, plain);
});

test('what stands behind each step is kept with it', () => {
  const behind = (each: Json) => [...run(each).groups[0]!.amounts.values()];
  assert.deepEqual(
    behind({ ...CAD, divide: '850', parts: shares('60', '40 %') }),
    [
      { amount: '510.00', whole: '850.00', count: 2, shares: ['60', '40'] },
      { amount: '340.00', whole: '850.00', count: 2, shares: ['60', '40'] },
    ],
  );
  assert.deepEqual(behind({ ...CAD, divide: '1', parts: [{ amount: '1' }] }), [
    { amount: '1.00', whole: '1.00', count: 1, stated: true },
  ]);
  const paper = '00000000-0000-4000-8000-00000000000A';
  assert.deepEqual(
    behind({ ...CAD, divide: '1', months: 1, from: '2027-04', paper }),
    [
      {
        amount: '1.00',
        whole: '1.00',
        count: 1,
        months: true,
        paper: paper.toLowerCase(),
      },
    ],
  );
});

test('a word of a part may name a step, counted as it was written', () => {
  const step = {
    values: { a: { each: 'amount' } },
    relations: { of: { each: 'of' } },
  };
  const group = (of: unknown) => ({
    each: { ...CAD, divide: '2', parts: [{ of }, { of }] },
    steps: [step],
  });
  // The second group is written behind two steps that were one entry.
  const { intents, groups } = writtenOut([
    { operationId: 'y' },
    { each: { ...CAD, divide: '2', parts: [{}, {}] }, steps: [line] },
    { operationId: 'z' },
    group({ fromStep: 3 }),
  ] as never);
  assert.deepEqual(
    intents.slice(4).map((one) => (one as { relations: Json }).relations),
    [{ of: { fromStep: 4 } }, { of: { fromStep: 4 } }],
  );
  assert.deepEqual(groups[1]!.parents, [4]);
  for (const other of [{ inStep: 1 }, { each: 'of' }, [{ fromStep: 1 }]])
    assert.throws(
      () => writtenOut([{ operationId: 'y' }, group(other)] as never),
      /The "of" of part 1 is a text, a number or/u,
    );
});
