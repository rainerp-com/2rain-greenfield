/**
 * BILL-TWICE-1: the rule and its words without a database: how much of a line
 * of an arrival is left to bill, which bills have it, and what a person does.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  beyondArrived,
  beyondOlder,
  billedBeyondWords,
  olderBilledWords,
  olderBillsOf,
  billsNamed,
  type ArrivalLine,
  type BilledLine,
} from '../../packages/postgres-provider/src/billed-arrivals.js';
import {
  billKey,
  olderBillsRead,
  olderBillsKept,
  olderBillsWords,
} from '../../packages/canonical-model/src/older-bills.js';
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
const OWN = billKey('made:entity.up', 'OWN');
const nameOf = (_: string, id: string) => (id === 'h' ? 'Delivery 7' : id);
const said = (one: ArrivalLine, names = nameOf as never) => {
  const beyond = beyondArrived([one], OWN);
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
    // A line that says no quantity has money all the same.
    ['0', '0', '10', '0', true],
    ['10', '-10', '10', '0', true],
    // And one below nothing takes nothing off the others.
    ['10', '1', '-10', '0', false],
    ['10', '11', '-10', '0', true],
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
        OWN,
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
    /nothing came in on it: .* Receive the goods first, then issue this bill, or take the line off it\. If the supplier is paid before the goods come, enter the payment alone now and use it on this bill once it is issued\./u,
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
  const many = said(
    line(
      '10',
      Array.from({ length: 300 }, (_, i) => bill('OWN', '1', 'EA', i + 1)),
    ),
  )!;
  assert.ok(many.length <= 600);
  assert.match(many, /297 more.*Nothing was issued/u);
  const longUnit = 'E'.repeat(250);
  const mixed = said(
    line('10', [
      bill('OWN', '10'),
      ...['B', 'C', 'D'].map((id) => bill(id, '2', longUnit)),
    ]),
  )!;
  assert.ok(mixed.length <= 600);
  assert.match(mixed, /check the quantity, the unit.*Nothing was issued/u);
  const long = 'A very long name '.repeat(20);
  const beyond = {
    ...beyondArrived(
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
      OWN,
    )!,
    ownPage: true,
  };
  // Also where it is paid: the way on is told whole, at every length.
  for (const ownPage of [true, false])
    for (const paid of [true, false]) {
      const words = billedBeyondWords(
        {
          ...beyond,
          ownPage,
          others: beyond.others.map((one) => ({ ...one, paid })),
        },
        () => long,
      );
      assert.ok(words.length <= 600, String(words.length));
      assert.match(
        words,
        /take the line off this bill\. .*Nothing was issued\.$/u,
      );
      assert.equal(/its own page/u.test(words), ownPage);
      assert.equal(
        /take the payment or credit off it first/u.test(words),
        paid,
      );
    }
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

test('older bills outside the books are told and not counted, and nothing else is', () => {
  const stuck = new Set([billKey('made:entity.up', 'OLD')]);
  const of = (one: ArrivalLine) => beyondOlder([one], OWN, stuck);
  for (const [kept, bills, credited, refused, told] of [
    ['10', [bill('OWN', '10'), bill('OLD', '10')], '0', false, 1],
    // Another unit on the older one alone.
    ['10', [bill('OWN', '5'), bill('OLD', '5', 'pcs')], '0', false, 1],
    // It fits beside the older one: there is nothing to tell.
    ['10', [bill('OWN', '5'), bill('OLD', '5')], '0', false, 0],
    // One that can be made void is counted as ever.
    ['10', [bill('OWN', '10'), bill('OLD', '5'), bill('B', '5')], '0', true, 0],
    ['10', [bill('OWN', '5'), bill('OLD', '5'), bill('B', '5')], '0', false, 1],
    ['10', [bill('OWN', '11'), bill('OLD', '1')], '0', true, 0],
    ['0', [bill('OWN', '1'), bill('OLD', '1')], '0', true, 0],
    // What was credited for the older one makes no room a second time.
    ['6', [bill('OWN', '10'), bill('OLD', '10')], '4', true, 0],
    ['6', [bill('OWN', '6'), bill('OLD', '10')], '4', false, 1],
  ] as const) {
    const found = of(line(kept, bills, { credited }));
    const which = `${kept}: ${bills.map((one) => `${one.bill} ${one.quantity}`).join(', ')}`;
    assert.equal(found.beyond !== null, refused, which);
    assert.equal(found.told.length, told, which);
  }
  const { told } = of(line('10', [bill('OWN', '10'), bill('OLD', '10')]));
  assert.match(
    olderBilledWords(told, () => null),
    /10 EA came in on line 2 of their delivery, and another bill for 10 EA\. That bill is in no books, and you cannot make it void\./u,
  );
});

test('where nobody can be asked, the way on past an older bill is said', () => {
  const beyond = beyondArrived(
    [line('10', [bill('OWN', '10'), bill('OLD', '10')])],
    OWN,
  )!;
  assert.match(
    billedBeyondWords({ ...beyond, ownPage: true }, nameOf),
    /make it void first \(if it cannot be made void, issue this bill from its own page\)\. If not, take the line off this bill\./u,
  );
  assert.doesNotMatch(billedBeyondWords(beyond, nameOf), /own page/u);
});

test('an older bill never excuses a different type with the same record ID', () => {
  const old = bill('SAME', '4');
  const live = { ...bill('SAME', '6'), entityId: 'made:entity.other' };
  const all = line('10', [bill('OWN', '10'), old, live]);
  const key = billKey(old.entityId, old.bill);
  const refused = beyondOlder([all], OWN, new Set([key]));
  assert.ok(refused.beyond, 'The booked six units were ignored');
  assert.deepEqual(refused.beyond.others, [live]);
  assert.deepEqual(beyondArrived([all], key)?.own, [old]);
  const { told } = beyondOlder(
    [all],
    OWN,
    new Set([key, billKey(live.entityId, live.bill)]),
  );
  assert.deepEqual(
    olderBillsOf(told).map((one) => [one.entityId, one.quantity]),
    [
      [old.entityId, '4 EA'],
      [live.entityId, '6 EA'],
    ],
  );
  assert.equal(
    billsNamed([old, live], (type) => (type === live.entityId ? 'B' : null)),
    'another bill for 4 EA and B for 6 EA',
  );
});

test('an older bill confirmation always specifies its type and ID', () => {
  const id = '00000000-0000-4000-8000-000000000001';
  const typed = billKey('made.here:entity.bill', id);
  assert.ok(
    olderBillsRead([typed]),
    'The confirmation lost the type of the bill',
  );
  for (const bad of [
    id,
    typed + '/more',
    '/' + id,
    'made.here:entity.bill/',
    null,
  ])
    assert.equal(olderBillsRead([bad]), false);
});

test('the history names an older bill only to who may open it', () => {
  const kept = olderBillsKept([
    { entityId: 'e', recordId: 'a', number: 'OB-1', quantity: '10 EA' },
    { entityId: 'e', recordId: 'b', number: 'OB-2', quantity: '3 EA' },
  ]);
  assert.match(
    olderBillsWords(kept, () => true),
    /: OB-1 for 10 EA, OB-2 for 3 EA$/u,
  );
  assert.match(
    olderBillsWords(kept, (_, id) => id === 'a'),
    /: OB-1 for 10 EA, 1 bill you may not see$/u,
  );
  assert.doesNotMatch(
    olderBillsWords('?', () => true),
    /:/u,
  );
});

test('a bill that is paid: the payment comes off first, told to who may open it', () => {
  const paid = line('10', [
    bill('OWN', '10'),
    { ...bill('B-1', '10'), paid: true },
  ]);
  assert.match(
    said(paid)!,
    /take the payment or credit off it first, then make it void\. If not,/u,
  );
  assert.match(
    said(paid, (() => null) as never)!,
    /is wrong, make it void first/u,
  );
});

test('another price is told with both figures and what it comes to', () => {
  const price = (more: object) =>
    otherPriceSentence(
      {
        ...{ item: 'Wool', quantity: '3', unit: 'EA', arrivedUnit: 'EA' },
        ...{ cost: '1.005', costCurrency: 'CAD', price: '1', currency: 'CAD' },
        amount: '3',
        ...more,
      },
      2,
    );
  assert.equal(
    price({}),
    'Wool: 3 EA, received at CAD 1.005 each, billed at CAD 1.00, CAD 3.00 for the line. The difference is CAD 0.02 less.',
  );
  assert.equal(price({ price: '1.0050', amount: '3.02' }), null);
  // What is owed is the line's amount, whatever the typed price says.
  const ten = { quantity: '10', cost: '5', price: '5' };
  assert.equal(
    price({ ...ten, amount: '150' }),
    'Wool: 10 EA, received at CAD 5.00 each, billed at CAD 5.00, CAD 150.00 for the line. The difference is CAD 100.00 more.',
    'BILL-TWICE-CURE price: three times the amount is not told',
  );
  assert.equal(
    price({ ...ten, quantity: '6', price: '6', amount: '30' }),
    'Wool: 6 EA, received at CAD 5.00 each, billed at CAD 6.00, CAD 30.00 for the line.',
  );
  assert.equal(
    price({ price: '9', currency: 'USD', amount: '27' }),
    'Wool: 3 EA, received at CAD 1.005 each, billed at USD 9.00, USD 27.00 for the line.',
  );
  // A type whose lines hold no price of their own.
  assert.equal(
    price({ ...ten, price: null, amount: '150' }),
    'Wool: 10 EA, received at CAD 5.00 each, billed at CAD 150.00 for the line. The difference is CAD 100.00 more.',
  );
  assert.equal(price({ ...ten, price: null, amount: '50' }), null);
  assert.equal(
    price({ unit: 'BOX', price: '9', amount: '27' }),
    'Wool: 3 BOX, received at CAD 1.005 for one EA, billed at CAD 9.00 for one BOX, CAD 27.00 for the line.',
  );
});
