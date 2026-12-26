/** STAGE-BILLS-1: the arithmetic of a bill button's rules. Figures by hand. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  depositParts,
  differenceOwed,
  differenceText,
  lineMark,
  withPercent,
} from '../../packages/canonical-model/src/bill-rules.js';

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
  return found && lines.map(({ id }) => found.get(id) ?? 0n);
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
  assert.deepEqual(parts(100_000n, line('a', 400_000n), line('b', 600_000n)), [
    40_000n,
    60_000n,
  ]);
});

test('the last one takes the rest, to the cent', () => {
  assert.deepEqual(
    parts(
      10_000n,
      line('a', 100n * 100n),
      line('b', 10_000n),
      line('c', 10_000n),
    ),
    [3_333n, 3_334n, 3_333n],
  );
  for (let deposit = 0n; deposit <= 300n; deposit += 1n) {
    const found = parts(
      deposit,
      line('a', 100n),
      line('b', 101n),
      line('c', 99n),
    )!;
    assert.equal(
      found.reduce((sum, one) => sum + one, 0n),
      deposit,
    );
    assert.ok(found.every((one) => one >= 0n));
  }
});

test('a part on a bill stays; the open ones share what is left', () => {
  // 400.00 is billed; a third section of 2,000.00 comes later.
  assert.deepEqual(
    parts(
      100_000n,
      line('a', 400_000n, 40_000n),
      line('b', 600_000n),
      line('c', 200_000n),
    ),
    [40_000n, 45_000n, 15_000n],
  );
  // The deposit was lowered under what a bill took, or is more than the work.
  assert.equal(parts(30_000n, line('a', 400_000n, 40_000n)), null);
  assert.equal(parts(500_000n, line('a', 400_000n)), null);
  assert.equal(parts(50_000n, line('a', 400_000n, 40_000n)), null);
});

test('a mark is what the owner named; anything else is ordinary', () => {
  const marks = {
    fieldId: 'f',
    agreed: ['total'],
    extra: ['extra'],
    never: ['ours'],
    waits: [{ optionId: 'freight', until: { kind: 'back' as const } }],
  };
  assert.deepEqual(
    ['total', 'extra', 'ours', 'freight', 'other', null].map(
      (option) => lineMark(marks, option).kind,
    ),
    ['agreed', 'extra', 'never', 'waits', 'ordinary', 'ordinary'],
  );
  assert.equal(lineMark(undefined, 'total').kind, 'ordinary');
});

test('the line on the bill says why, and never what it cost', () => {
  assert.equal(
    differenceText('Outside work', 80),
    'Outside work: came in higher than expected',
  );
  const short = differenceText('A very long name of outside work', 48);
  assert.ok(short.length <= 48);
  assert.match(short, /…: came in higher than expected$/u);
});
