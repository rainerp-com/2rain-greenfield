import assert from 'node:assert/strict';
import test from 'node:test';

import { bankArgumentsFromPage } from '../../packages/canonical-model/src/ledger-bank.js';
import {
  bankDecimal,
  itemPages,
  refusalWords,
  requestedPage,
  SHOWN_ITEMS,
  shownCandidates,
  shownItems,
  singleCandidatePairs,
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

test('the review names each outstanding item, 50 to a page, every page reachable', () => {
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
  // ACCOUNTING-WIRING-2 (1b): no item is only counted; page 2 names the rest.
  const first = shownItems(many, 2, 'CAD');
  assert.ok(
    first.startsWith(
      `${String(SHOWN_ITEMS + 3)} outstanding items (page 1 of 2, items 1 to ${String(SHOWN_ITEMS)}; Edit inputs and type page 2 for the next): entry 1 `,
    ),
    first,
  );
  assert.ok(!first.includes(`entry ${String(SHOWN_ITEMS + 1)} `), first);
  const second = shownItems(many, 2, 'CAD', 2);
  assert.ok(
    second.startsWith(
      `${String(SHOWN_ITEMS + 3)} outstanding items (page 2 of 2, items ${String(SHOWN_ITEMS + 1)} to ${String(SHOWN_ITEMS + 3)}): entry ${String(SHOWN_ITEMS + 1)} `,
    ),
    second,
  );
  assert.ok(
    second.endsWith(
      `entry ${String(SHOWN_ITEMS + 3)} · 2026-05-01 · -0.01 CAD`,
    ),
  );
  assert.equal(itemPages(SHOWN_ITEMS + 3), 2);
  assert.equal(itemPages(0), 1);
  assert.equal(requestedPage(''), 1);
  assert.equal(requestedPage(' 2 '), 2);
  assert.equal(requestedPage('0'), null);
  assert.equal(requestedPage('two'), null);
});

test('a review refusal names what it refuses', () => {
  assert.match(
    refusalWords('bank.outstandingRefused', '999:2'),
    /^Entry 999:2 is not an older outstanding item of this bank account\./u,
  );
  assert.match(
    refusalWords('bank.entryUnknown', '12'),
    /^Entry 12 is not a journal entry of this company\./u,
  );
});

test('the Match review lists candidates with date, amount and reference', () => {
  const review = {
    minorUnit: 2,
    lines: [
      {
        line: 1,
        date: '2026-06-02',
        amount: 1000,
        description: 'Counter deposit',
        match: null,
        candidates: [
          {
            entryNumber: 4,
            lineNumber: 1,
            date: '2026-06-02',
            amount: 1000,
            reference: 'bank.deposit',
          },
        ],
      },
      {
        line: 2,
        date: '2026-06-03',
        amount: -25,
        description: 'Fee',
        match: { entryNumber: 5, lineNumber: 2 },
        candidates: [],
      },
    ],
  };
  assert.equal(
    shownCandidates(review),
    'Statement line 1 · 2026-06-02 · 10.00 · Counter deposit: entry 4 · 2026-06-02 · 10.00 · bank.deposit',
  );
  assert.equal(singleCandidatePairs(review), '1=4');
});
