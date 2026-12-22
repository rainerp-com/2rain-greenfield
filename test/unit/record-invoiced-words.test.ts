/**
 * REPAIR-EDGES-1: the words of what was invoiced from a record. A withheld
 * amount is said to be withheld and never shown as a number; a cost the
 * ledger did not answer is not shown as 0.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderRaisedFrom } from '../../apps/web/src/component-registry.js';
import { invoicedWords } from '../../apps/web/src/record-invoiced.js';

const ready = {
  status: 'ready' as const,
  totals: [{ currency: 'CAD', invoiced: '165.00', draft: '12.50' }],
  invoices: [],
};
const posted = {
  status: 'available' as const,
  cutover: '2026-01-01T00:00:00Z',
  months: [],
  totals: [{ currency: 'CAD', revenue: '0.00', cost: '7.50', margin: '-7.50' }],
};

test('an amount the reader may not see is withheld in words, never a number', () => {
  const words = invoicedWords({ status: 'withheld' }, posted);
  assert.match(words.notes.join(' '), /is not shown to you/u);
  assert.doesNotMatch(
    JSON.stringify(words),
    /\d/u,
    'a withheld amount is shown as a number',
  );
});

test('invoiced and drafted amounts stand apart beside the posted cost', () => {
  assert.deepEqual(invoicedWords(ready, posted).rows, [
    ['CAD', '165.00', '12.50', '7.50'],
  ]);
});

test('a cost is 0.00 only when the ledger answered and holds none', () => {
  assert.deepEqual(invoicedWords(ready, { ...posted, totals: [] }).rows, [
    ['CAD', '165.00', '12.50', '0.00'],
  ]);
  assert.deepEqual(
    invoicedWords(ready, { status: 'withheld' }).rows,
    [['CAD', '165.00', '12.50', 'Not shown']],
    'a cost nobody answered is shown as an amount',
  );
});

test('a record nothing was invoiced from says so', () => {
  assert.deepEqual(
    invoicedWords({ status: 'ready', totals: [], invoices: [] }, posted),
    { rows: [], notes: ['Nothing is invoiced from this record.'] },
  );
});

test('an invoice of more records than it lists says how many more', () => {
  const words = (more: number) =>
    renderRaisedFrom({
      data: {
        status: 'READY',
        records: [],
        raisedFrom: {
          records: [{ entityId: 'app:entity.job', record: null }],
          more,
        },
      },
    } as never);
  assert.match(
    words(30),
    /And 30 more\./u,
    'the records left out are not counted',
  );
  assert.doesNotMatch(words(0), /more/u);
});
