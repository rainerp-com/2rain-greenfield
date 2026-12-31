/**
 * BILL-TWICE-1: the rule and its words without a database: how much of a line
 * of an arrival is left to bill, which bills have it, and what a person does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  beyondArrived,
  billedBeyondWords,
  type ArrivalLine,
  type BilledLine,
} from '../../packages/postgres-provider/src/billed-arrivals.js';
import { otherPriceSentence } from '../../packages/postgres-provider/src/billed-price.js';
import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';

const bill = (
  name: string,
  quantity: string,
  unit: string | null = 'EA',
  place = 1,
): BilledLine => ({
  ...{ arrival: 'a', entityId: 'made:entity.up', bill: name },
  ...{ place, quantity, unit },
});
const line = (
  kept: string,
  bills: readonly BilledLine[],
  more: Partial<ArrivalLine> = {},
): ArrivalLine => ({
  recordId: 'a',
  header: { entityId: 'made:entity.came', recordId: 'h' },
  ...{ place: 2, unit: 'EA', arrived: '10', kept, credited: '0', bills },
  ...more,
});
const nameOf = (_: string, id: string) => (id === 'h' ? 'Delivery 7' : id);
const said = (one: ArrivalLine, names = nameOf as never) => {
  const beyond = beyondArrived([one], 'OWN');
  return beyond && billedBeyondWords(beyond, names);
};

test('what is left is what came and stayed, less what is billed and not credited', () => {
  for (const [kept, own, others, credited, refused] of [
    ['10', '10', '0', '0', false],
    ['10', '10.000000001', '0', '0', true],
    ['10', '6', '4', '0', false],
    ['10', '6', '4.000000001', '0', true],
    ['6', '6', '0', '0', false],
    ['6', '7', '0', '0', true],
    ['6', '1', '10', '4', true],
    ['7', '1', '10', '4', false],
    ['0', '1', '0', '0', true],
    // A line that bills nothing takes nothing.
    ['0', '0', '10', '0', false],
  ] as const)
    assert.equal(
      beyondArrived(
        [
          line(
            kept,
            [
              bill('OWN', own),
              ...(others === '0' ? [] : [bill('B-1', others)]),
            ],
            { credited },
          ),
        ],
        'OWN',
      ) !== null,
      refused,
      [kept, own, others, credited].join(' '),
    );
});

test('the refusal names the bill, how much it has, and the way out', () => {
  assert.equal(
    said(line('10', [bill('OWN', '10'), bill('B-1', '10')])),
    'Line 1 of this bill bills 10 EA of line 2 of Delivery 7, but nothing of it is left to bill: 10 EA came in; B-1 for 10 EA has it already. If that bill is wrong, make it void first. If not, take the line off this bill. Goods still to come are billed with their own delivery. Nothing was issued.',
  );
  assert.equal(
    said(
      line('7', [
        bill('OWN', '3'),
        bill('OWN', '3', 'EA', 4),
        bill('B-1', '2'),
      ]),
    ),
    'Lines 1 and 4 of this bill bill 6 EA of line 2 of Delivery 7, but only 5 EA of it is left to bill: 10 EA came in and 3 EA went back; B-1 for 2 EA has it already. If that bill is wrong, make it void first. If not, bill at most 5 EA here. Goods still to come are billed with their own delivery. Nothing was issued.',
  );
  assert.match(
    said(line('0', [bill('OWN', '1')], { arrived: '0' }))!,
    /nothing came in on it: .* Receive the goods first, or take the line off this bill\./u,
  );
  // One bill may be in its own unit; with a second one nothing is guessed.
  assert.equal(said(line('10', [bill('OWN', '1', 'BOX')])), null);
  assert.equal(said(line('10', [bill('OWN', '10', ' ea ')])), null);
  assert.match(
    said(line('10', [bill('OWN', '1'), bill('B-1', '1', 'BOX')]))!,
    /in another unit than EA, .*: B-1 for 1 BOX has it already\. Write every line of it in EA/u,
  );
});

test('a bill somebody may not open is not named, and every refusal is told whole', () => {
  const hidden = said(
    line('10', [bill('OWN', '10'), bill('secret', '10')]),
    (() => null) as never,
  )!;
  assert.doesNotMatch(hidden, /secret/u);
  assert.match(hidden, /line 2 of its delivery, .*another bill for 10 EA/u);
  const long = 'A very long name '.repeat(20);
  const beyond = beyondArrived(
    [
      line(
        '8.125',
        [
          ...[1, 2, 3].map((at) => bill('OWN', '99999.125', 'EACH', at)),
          ...['1', '2', '3', '4', '5'].map((name) =>
            bill(name, '99999.125', 'EACH'),
          ),
        ],
        {
          unit: 'EACH',
          arrived: '99999.125',
          credited: '99.125',
        },
      ),
      line('0', [bill('OWN', '1')]),
    ],
    'OWN',
  )!;
  const words = billedBeyondWords(beyond, () => long);
  assert.match(words, /and 2 more have it already/u);
  assert.match(words, /1 more delivery line is billed too often here\./u);
  assert.equal(
    plainRefusalSentence(
      Object.assign(new Error(words), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      }),
    ),
    words,
    `${String(words.length)} characters are not told`,
  );
});

test('another price is told with both figures and what it comes to', () => {
  const price = (more: object) =>
    otherPriceSentence(
      {
        ...{ item: 'Wool', quantity: '3', unit: 'EA', arrivedUnit: 'EA' },
        ...{ cost: '1.005', costCurrency: 'CAD', price: '1', currency: 'CAD' },
        ...more,
      },
      2,
    );
  assert.equal(
    price({}),
    'Wool: 3 EA, received at CAD 1.005 each, billed at CAD 1.00. The difference is CAD 0.02 less.',
  );
  assert.equal(price({ price: '1.0050' }), null);
  assert.equal(
    price({ price: '9', currency: 'USD' }),
    'Wool: 3 EA, received at CAD 1.005 each, billed at USD 9.00.',
  );
  assert.equal(
    price({ unit: 'BOX', price: '9' }),
    'Wool: 3 BOX, received at CAD 1.005 for one EA, billed at CAD 9.00 for one BOX.',
  );
});
