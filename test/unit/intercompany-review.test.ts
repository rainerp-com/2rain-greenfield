import assert from 'node:assert/strict';
import test from 'node:test';

import {
  intercompanyRefusal,
  shownIntercompanyRows,
} from '../../packages/postgres-provider/src/intercompany-review.js';

// ACCOUNTING-WIRING-2: the intercompany post Task's review words.

test('the review shows this company and the partner company lines', () => {
  assert.equal(
    shownIntercompanyRows(
      {
        previewDigest: 'x',
        currency: 'CAD',
        date: '2026-02-12',
        rows: [
          ['a', '1910', '700', ''],
          ['a', '1000', '', '700'],
          ['b', '6000', '700', ''],
          ['b', '2510', '', '700'],
        ],
      },
      'a',
    ),
    'On 2026-02-12 in CAD (minor units): this company account 1910 debit 700, account 1000 credit 700; partner company account 6000 debit 700, account 2510 credit 700',
  );
});

test('a refused preview says why in plain words', () => {
  assert.match(
    intercompanyRefusal('ledger.unavailable'),
    /intercompany permission in both companies/u,
  );
  assert.match(
    intercompanyRefusal('error: ledger.intercompanyNotDesignated'),
    /Set the intercompany accounts/u,
  );
  assert.match(
    intercompanyRefusal('error: ledger.intercompanyTaxAccount'),
    /Book it by hand with a journal in each company, and name the tax/u,
  );
  assert.match(
    intercompanyRefusal('ledger.invalidOperation'),
    /\(ledger\.invalidOperation\)/u,
  );
});
