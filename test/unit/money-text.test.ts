import assert from 'node:assert/strict';
import test from 'node:test';

import {
  groupedText,
  minorText,
  moneyText,
  readMinor,
  trimmedText,
} from '../../packages/canonical-model/src/money-text.js';
import { postingRulePreview } from '../../packages/canonical-model/src/posting-rule.js';
import { centsText as creditCents } from '../../packages/postgres-provider/src/return-credit-plan.js';
import { decimal as formAmount } from '../../packages/postgres-provider/src/settle-rows.js';

test('minor units as text keep their sign, their zeros and their places', () => {
  for (const [minor, places, text] of [
    [0n, 2, '0.00'],
    [5n, 2, '0.05'],
    [-5n, 2, '-0.05'],
    [-250n, 2, '-2.50'],
    [1234567n, 2, '12345.67'],
    [5n, 0, '5'],
    [-1234n, 0, '-1234'],
    [1n, 3, '0.001'],
  ] as const)
    assert.equal(minorText(minor, places), text);
});

test('trimmed text loses only the zeros behind the point', () => {
  for (const [units, places, text] of [
    [0n, 2, '0'],
    [100n, 2, '1'],
    [10000n, 2, '100'],
    [125n, 2, '1.25'],
    [-50n, 2, '-0.5'],
    [100n, 0, '100'],
    [10n ** 18n + 1n, 18, '1.000000000000000001'],
  ] as const)
    assert.equal(trimmedText(units, places), text);
});

test('an amount that cannot be read exactly is null, never zero', () => {
  for (const [text, places, minor] of [
    ['12.5', 2, 1250n],
    ['12', 2, 1200n],
    ['12.5000', 2, 1250n],
    ['-0.05', 2, -5n],
    ['0', 2, 0n],
    ['1234', 0, 1234n],
    ['1234.00', 0, 1234n],
    ['12.345', 2, null],
    ['1234.5', 0, null],
    ['', 2, null],
    ['x', 2, null],
    ['+3', 2, null],
    [' 12.50 ', 2, null],
    ['.5', 2, null],
  ] as const)
    assert.equal(readMinor(text, places), minor, text);
});

test('grouped text leaves the decimals as they were written', () => {
  for (const [value, text] of [
    ['1234567', '1,234,567'],
    ['1234.5', '1,234.5'],
    ['-1234.5000', '-1,234.5000'],
    ['2026-01-05', '2026-01-05'],
    ['', ''],
  ] as const)
    assert.equal(groupedText(value), text);
});

test('money is grouped, with two decimals at least and no digit left out', () => {
  for (const [value, text] of [
    ['1234567', '1,234,567.00'],
    ['1234.5', '1,234.50'],
    ['1234.5000', '1,234.50'],
    ['-1234.567', '-1,234.567'],
    ['0', '0.00'],
    ['x', 'x'],
  ] as const)
    assert.equal(moneyText(value), text);
});

test('a credit, a payment and an entry keep the minus of a small amount', () => {
  // -0.05 was said as 0.-5, and -12.50 of a credit as -12.-50.
  assert.equal(creditCents(-5n), '-0.05');
  assert.equal(creditCents(-1250n), '-12.50');
  assert.equal(formAmount(-5n, 2), '-0.05');
  assert.equal(formAmount(-1250n, 2), '-12.5');
  const line = {
    amountMinor: '-5',
    side: 'D',
    roleId: 'cash',
    accountCode: '1',
  };
  const entry = { lines: [line], roles: [] } as unknown as Parameters<
    typeof postingRulePreview
  >[0];
  assert.equal(postingRulePreview(entry, 2).totalDebit, '-0.05');
});
