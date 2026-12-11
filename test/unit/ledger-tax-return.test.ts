import assert from 'node:assert/strict';
import test from 'node:test';
import {
  GST_RETURN_LINES,
  gstReturnLines,
  taxReturnFigures,
  taxReturnTies,
} from '../../packages/postgres-provider/src/ledger-tax-return-read.js';

const company = '00000000-0000-4000-8000-000000000001';
const gst = {
  currency: 'CAD',
  registrationId: null,
  registrationNumber: null,
  line101: '140.00',
  line103: '7.00',
  line104: '0',
  line105: '7.00',
  line106: '10.00',
  line107: '0',
  line108: '10.00',
  line109: '-3.00',
  taxableBase: '140.00',
  exemptBase: '0',
  nonRecoverable: '0',
};
const page = {
  kind: 'page',
  meta: {
    company,
    from: '2026-10-01',
    to: '2026-10-31',
    booksStart: '2026-01-01',
    closedThrough: null,
    entryCounter: '6',
    readInstant: '2026-12-11T00:00:00Z',
  },
  coverage: { documentsWithoutEntry: 0, withdrawalsWithoutEntry: 0 },
  gst: [gst],
  pst: [],
  tieOut: [
    {
      currency: 'CAD',
      componentId: 'ca.gst',
      roleId: 'northstar.ledger:role.tax_payable',
      evidence: '7.00',
      ledger: '7.00',
      difference: '0.00',
    },
  ],
  unattributed: [],
  documents: [],
  documentsOmitted: 0,
};

test('return lines carry the GST34 line numbers in order', () => {
  assert.deepEqual(
    GST_RETURN_LINES.map(([, line]) => line),
    ['101', '103', '104', '105', '106', '107', '108', '109'],
  );
  const lines = gstReturnLines(gst);
  assert.deepEqual(lines.at(-1), {
    line: '109',
    label: 'Net tax',
    amount: '-3.00',
  });
});

test('amounts stay exact decimal strings and refusals stay null', () => {
  const parsed = taxReturnFigures(page)!;
  assert.equal(parsed.gst[0]!.line101, '140.00');
  assert.equal(taxReturnFigures(null), null);
  assert.equal(taxReturnFigures({ kind: 'narrow' }), null);
  assert.equal(
    taxReturnFigures({ ...page, gst: [{ ...gst, line103: 7 }] }),
    null,
    'a number slipped through as a float',
  );
});

test('the tie-out is clean only when nothing differs or is missing', () => {
  assert.ok(taxReturnTies(taxReturnFigures(page)!));
  const differs = taxReturnFigures({
    ...page,
    tieOut: [{ ...page.tieOut[0], difference: '1.50' }],
  })!;
  assert.equal(taxReturnTies(differs), false);
  const unposted = taxReturnFigures({
    ...page,
    coverage: { documentsWithoutEntry: 1, withdrawalsWithoutEntry: 0 },
  })!;
  assert.equal(taxReturnTies(unposted), false);
});
