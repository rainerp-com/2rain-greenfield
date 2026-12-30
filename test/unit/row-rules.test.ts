/** BANK-RULES-1: how one amount is split, and which rule a row is meant for. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { fittingRule } from '../../packages/canonical-model/src/row-rule-fits.js';
import {
  splitParts,
  type HowMuch,
} from '../../packages/canonical-model/src/row-rule-split.js';

const rest: HowMuch = { kind: 'rest' };
const share = (percent: string): HowMuch => ({ kind: 'share', percent });
const fixed = (cents: bigint): HowMuch => ({ kind: 'amount', cents });
const interest = (of: bigint): HowMuch => ({
  kind: 'rate',
  percent: '6',
  of,
  over: 12,
});
const split = (amount: bigint, ...parts: HowMuch[]) => {
  const found = splitParts(amount, parts);
  return 'parts' in found ? found.parts : found.problem;
};

test('the last part takes what is left, so the parts are the amount', () => {
  assert.deepEqual(split(-85_000n, rest), [-85_000n]);
  assert.deepEqual(split(-10_000n, share('80'), rest), [-8_000n, -2_000n]);
  // 100.01: 80.008 is 80.01, and 20.00 is left.
  assert.deepEqual(split(10_001n, share('80'), rest), [8_001n, 2_000n]);
  assert.deepEqual(split(1_000n, fixed(250n), share('10'), rest), [
    250n,
    100n,
    650n,
  ]);
  for (let amount = 3n; amount < 2_000n; amount += 7n)
    for (const percent of ['33.333333', '80', '0.5', '66.6']) {
      const found = splitParts(-amount, [share(percent), rest]);
      if ('parts' in found)
        assert.equal(
          found.parts.reduce((sum, one) => sum + one, 0n),
          -amount,
        );
    }
});

test('half a cent goes to the even one', () => {
  assert.deepEqual(split(101n, share('50'), rest), [50n, 51n]);
  assert.deepEqual(split(103n, share('50'), rest), [52n, 51n]);
});

test('the interest of a loan is worked out on what is owed, month by month', () => {
  // 24,000.00 at 6 % a year is 120.00 for a month; 880.00 is paid back.
  assert.deepEqual(split(-100_000n, interest(2_400_000n), rest), [
    -12_000n,
    -88_000n,
  ]);
  assert.deepEqual(split(-100_000n, interest(2_312_000n), rest), [
    -11_560n,
    -88_440n,
  ]);
  // Nothing is owed any more: a person looks, it is not all paid back twice.
  assert.deepEqual(split(-100_000n, interest(0n), rest), {
    why: 'nothing',
    part: 0,
  });
});

test('what does not come out is refused', () => {
  assert.deepEqual(split(100n, share('80')), { why: 'noRest' });
  assert.deepEqual(split(100n), { why: 'noRest' });
  assert.deepEqual(split(100n, rest, rest), { why: 'noRest' });
  assert.deepEqual(split(100n, fixed(100n), rest), { why: 'tooMuch' });
  assert.deepEqual(split(100n, fixed(101n), rest), { why: 'tooMuch' });
  assert.deepEqual(split(1n, share('10'), rest), { why: 'nothing', part: 0 });
  assert.deepEqual(split(100n, share('1,5'), rest), {
    why: 'notAPercent',
    part: 0,
  });
});

test('two rules that fit are both named, and one that almost fits says why not', () => {
  const rule = (label: string, ...misses: string[]) => ({
    ruleId: label.toLowerCase(),
    label,
    misses,
  });
  assert.deepEqual(fittingRule([rule('Rent'), rule('Fuel', 'words')]), {
    fits: 'one',
    ruleId: 'rent',
  });
  assert.deepEqual(fittingRule([rule('Rent'), rule('Office')]), {
    fits: 'several',
    ruleIds: ['rent', 'office'],
  });
  assert.deepEqual(
    fittingRule([rule('Rent', 'amount'), rule('Fuel', 'words', 'amount')]),
    { fits: 'almost', guesses: [{ ruleId: 'rent', miss: 'amount' }] },
  );
  assert.deepEqual(fittingRule([rule('Fuel', 'words', 'amount')]), {
    fits: 'none',
  });
  assert.deepEqual(fittingRule([]), { fits: 'none' });
});
