import assert from 'node:assert/strict';
import test from 'node:test';

import { bankArgumentsFromPage } from '../../packages/canonical-model/src/ledger-bank.js';
import {
  bankDecimal,
  coverage,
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
  // BANK-MATCH-1: the bank showed the money before the books have it.
  assert.equal(
    shownItems(
      [{ entryNumber: 12, lineNumber: 1, date: '2026-05-02', amount: -10000 }],
      2,
      'CAD',
      1,
      '2026-04-30',
    ),
    '1 outstanding item: entry 12 · 2026-05-02 · -100.00 CAD (on this statement already, booked after it ends)',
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

// ACCOUNTING-WIRING-2 review fixes.
test('Confirm says how many items it covers and how many the page does not show (L2)', () => {
  assert.equal(
    coverage(55, 1),
    'Confirming completes the month with all 55 outstanding items, including 5 not shown on this page.',
  );
  assert.equal(
    coverage(55, 2),
    'Confirming completes the month with all 55 outstanding items, including 50 not shown on this page.',
  );
  assert.equal(
    coverage(3, 1),
    'Confirming completes the month with all 3 outstanding items.',
  );
  assert.equal(
    coverage(1, 1),
    'Confirming completes the month with all 1 outstanding item.',
  );
});

test('candidates cut at 5 say how many more there are; a returned deposit names its pair (L7, ruling B)', () => {
  const cheque = (n: number) => ({
    entryNumber: n,
    lineNumber: 2,
    date: '2026-06-03',
    amount: -10000,
    reference: null,
  });
  const review = {
    minorUnit: 2,
    lines: [
      {
        line: 1,
        date: '2026-06-04',
        amount: -10000,
        description: 'Cheque',
        match: null,
        candidates: [1, 2, 3, 4, 5].map(cheque),
        candidateCount: 8,
      },
      {
        line: 2,
        date: '2026-06-05',
        amount: 3500,
        description: 'Deposit',
        match: null,
        candidates: [
          {
            entryNumber: 9,
            lineNumber: 1,
            date: '2026-06-01',
            amount: 3500,
            reference: 'bank.deposit',
            returnedWith: 10,
          },
        ],
        candidateCount: 1,
      },
    ],
  };
  const shown = shownCandidates(review);
  assert.ok(
    shown.includes(
      'entry 5:2 · 2026-06-03 · -100.00 and 3 more with this amount (type the entry number)',
    ),
    `the candidates past 5 are not counted: ${shown}`,
  );
  assert.ok(
    shown.includes(
      'entry 9 · 2026-06-01 · 35.00 · bank.deposit · returned with entry 10 (match both)',
    ),
    shown,
  );
  // One listed candidate of eight is not offered as the line's only one.
  assert.equal(singleCandidatePairs(review), '2=9');
});
