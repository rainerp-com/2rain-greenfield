/** STAGE-BILLS-1: the arithmetic of a bill button's rules. Figures by hand. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  agreedMinor,
  depositParts,
  differenceOwed,
  differenceText,
  lineMark,
  withPercent,
} from '../../packages/canonical-model/src/bill-rules.js';
import { billKeyOrder } from '../../packages/postgres-provider/src/bill-rules-read.js';

const line = (id: string, agreed: bigint, fixed: bigint | null = null) => ({
  id,
  agreedMinor: agreed,
  fixedMinor: fixed,
});
const parts = (
  deposit: bigint,
  ...lines: readonly ReturnType<typeof line>[]
) => {
  const found = depositParts(deposit, lines);
  return {
    parts: lines.map(({ id }) => found.parts.get(id) ?? 0n),
    left: found.left,
  };
};

test('120.00 expected and 135.00 paid, 20 percent on top: 18.00 more', () => {
  assert.equal(withPercent(12_000n, '20'), 14_400n);
  assert.equal(differenceOwed(12_000n, 13_500n, '20'), 1_800n);
  assert.equal(differenceOwed(12_000n, 11_000n, '20'), -1_200n);
  assert.equal(differenceOwed(12_000n, 12_000n, '20'), 0n);
  // Not known yet is not 0.00.
  assert.equal(differenceOwed(12_000n, null, '20'), null);
  assert.equal(differenceOwed(null, 13_500n, '20'), null);
});

test('each price is rounded once, half a cent to even', () => {
  // 0.33 plus 25 percent is 0.4125; 0.10 plus 25 percent 0.125; 0.30 0.375.
  assert.equal(withPercent(33n, '25'), 41n);
  assert.equal(withPercent(10n, '25'), 12n);
  assert.equal(withPercent(30n, '25'), 38n);
  assert.equal(withPercent(10_000n, '12.5'), 11_250n);
});

test('a deposit of 1,000.00 against 4,000.00 and 6,000.00 is 400.00 and 600.00', () => {
  for (const order of [
    [400_000n, 600_000n],
    [600_000n, 400_000n],
  ])
    assert.deepEqual(
      parts(100_000n, line('a', order[0]!), line('b', order[1]!)),
      { parts: order.map((one) => one / 10n), left: 0n },
    );
});

test('the last one takes the odd cents, and no part is lost', () => {
  assert.deepEqual(
    parts(
      100_000n,
      line('a', 333_333n),
      line('b', 333_333n),
      line('c', 333_334n),
    ),
    { parts: [33_333n, 33_333n, 33_334n], left: 0n },
  );
  for (let deposit = 0n; deposit <= 300n; deposit += 1n) {
    const { parts: found, left } = parts(
      deposit,
      line('a', 100n),
      line('b', 101n),
      line('c', 99n),
    );
    assert.equal(
      found.reduce((sum, one) => sum + one, left),
      deposit,
    );
    assert.ok(found.every((one) => one >= 0n) && left >= 0n);
  }
});

test('a part on a bill stays; the open ones share what is left', () => {
  // 600.00 went with a section billed to 90 %; one of 2,000.00 comes later.
  assert.deepEqual(
    parts(
      100_000n,
      line('b', 600_000n, 60_000n),
      line('a', 400_000n),
      line('c', 200_000n),
    ),
    { parts: [60_000n, 26_666n, 13_334n], left: 0n },
  );
  // The deposit was lowered under what the bills took, or is more than the work.
  assert.deepEqual(parts(30_000n, line('a', 400_000n, 40_000n)), {
    parts: [40_000n],
    left: -10_000n,
  });
  assert.deepEqual(parts(500_000n, line('a', 400_000n)), {
    parts: [400_000n],
    left: 100_000n,
  });
});

test('a mark is what the owner named, and when it is billed is a second fact', () => {
  const back = { kind: 'back' as const };
  const marks = {
    fieldId: 'f',
    agreed: ['total'],
    extra: ['extra', 'freight on top'],
    never: ['ours'],
    waits: [
      { optionId: 'freight', until: back },
      { optionId: 'freight on top', until: back },
    ],
  };
  assert.deepEqual(
    ['total', 'extra', 'ours', 'freight', 'freight on top', 'other', null].map(
      (option) => lineMark(marks, option),
    ),
    [
      { kind: 'agreed' },
      { kind: 'extra' },
      { kind: 'never' },
      { kind: 'ordinary', until: back },
      { kind: 'extra', until: back },
      { kind: 'ordinary' },
      { kind: 'ordinary' },
    ],
  );
  assert.deepEqual(lineMark(undefined, 'total'), { kind: 'ordinary' });
});

test('the line on the bill has the owner’s words, and never a cost', () => {
  assert.equal(differenceText('Outside work', 80), 'Outside work, difference');
  assert.equal(
    differenceText('Outside work', 80, 'came in higher'),
    'Outside work, came in higher',
  );
  const short = differenceText('A very long name of outside work', 30);
  assert.ok(short.length <= 30);
  assert.match(short, /…, difference$/u);
});

test('every door takes the keys that bill in one order, whatever they are called', () => {
  const keys = [
    'northstar.docgen.covers:z',
    'northstar.docgen.bill:y',
    'northstar.docgen.time:x',
    'northstar.docgen.draft:b',
    'northstar.docgen.shares:a',
    'northstar.due:0',
  ];
  assert.deepEqual([...keys].reverse().sort(billKeyOrder), keys);
  // By its text alone the draft would stand between the others.
  assert.notDeepEqual([...keys].sort(), keys);
});

test('an agreed amount that cannot be read in cents stops, and is never counted as nothing', () => {
  assert.equal(agreedMinor('100.00'), 10000n);
  assert.equal(agreedMinor('12.5000'), 1250n);
  // Nothing was agreed.
  for (const nothing of [null, undefined, '', '  '])
    assert.equal(agreedMinor(nothing), 0n);
  // A deposit of 12.345 was shared out as 0.00.
  for (const value of ['12.345', 'x'])
    assert.throws(() => agreedMinor(value), /not an amount in cents/u, value);
});
