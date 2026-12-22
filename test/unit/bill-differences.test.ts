/**
 * OWNER-PURCHASE-2: what a supplier bill's page says before it is issued
 * about the order, the arrival and other issued bills, and the plain words
 * for an arrival of more than the order still has left.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { savedChargeDifferences } from '../../apps/web/src/saved-charge-differences.js';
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

test('receiving more than the order has left is refused in words', () => {
  assert.equal(
    plainRefusalSentence(new Error('PROGRESS_QUANTITY_EXCEEDED')),
    PROGRESS_EXCEEDED,
  );
  assert.equal(plainRefusalSentence(new Error('PROGRESS_OTHER')), null);
});
