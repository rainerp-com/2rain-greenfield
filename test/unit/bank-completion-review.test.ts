import assert from 'node:assert/strict';
import test from 'node:test';

import { bankArgumentsFromPage } from '../../packages/canonical-model/src/ledger-bank.js';
import {
  bankDecimal,
  SHOWN_ITEMS,
  shownItems,
} from '../../packages/postgres-provider/src/bank-completion-review.js';

// ACCOUNTING-WIRING-1: the bank Complete Task's review text and the page's
// optional inputs.

test('an optional input the page sends as null is dropped like empty text', () => {
  const page = bankArgumentsFromPage(
    'complete',
    {
      bankAccountId: '1000',
      currency: null,
      outstanding: '  ',
      expectedOutstandingCount: '2',
    },
    () => [],
  );
  assert.deepEqual(page, {
    arguments: { bankAccountId: '1000', expectedOutstandingCount: '2' },
  });
});

test('minor units read as a decimal in the currency, sign first', () => {
  assert.equal(bankDecimal(-350, 2), '-3.50');
  assert.equal(bankDecimal(5, 2), '0.05');
  assert.equal(bankDecimal('-5', 2), '-0.05');
  assert.equal(bankDecimal(0, 2), '0.00');
  assert.equal(bankDecimal(1234, 0), '1234');
  assert.equal(bankDecimal('123456789012345678', 3), '123456789012345.678');
});

test('the review names each outstanding item, then counts the rest', () => {
  assert.equal(shownItems([], 2, 'CAD'), 'No outstanding items');
  assert.equal(
    shownItems(
      [
        { entryNumber: 7, lineNumber: 1, date: '2026-05-04', amount: 1000 },
        { entryNumber: '9', lineNumber: 2, date: '2026-05-25', amount: -300 },
      ],
      2,
      'CAD',
    ),
    '2 outstanding items: entry 7 · 2026-05-04 · 10.00 CAD; entry 9:2 · 2026-05-25 · -3.00 CAD',
  );
  const many = Array.from({ length: SHOWN_ITEMS + 3 }, (_, n) => ({
    entryNumber: n + 1,
    lineNumber: 1,
    date: '2026-05-01',
    amount: -1,
  }));
  const text = shownItems(many, 2, 'CAD');
  assert.ok(text.startsWith(`${String(SHOWN_ITEMS + 3)} outstanding items: `));
  assert.ok(text.endsWith('; and 3 more'), text);
});
