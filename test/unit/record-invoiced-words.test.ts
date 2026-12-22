/**
 * REPAIR-EDGES-1: the words of what was invoiced from a record. A withheld
 * amount is said to be withheld and never shown as a number; a cost the
 * ledger did not answer is not shown as 0.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { renderRaisedFrom } from '../../apps/web/src/component-registry.js';
import {
  invoicedWords,
  linkedFiguresWords,
} from '../../apps/web/src/record-invoiced.js';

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

test('COST-MANY-1: the difference stands beside invoiced and cost, per currency', () => {
  assert.match(
    invoicedWords(ready, posted).notes[0]!,
    /^Invoiced less cost: CAD 157\.50\./u,
  );
  const two = {
    ...posted,
    totals: [
      ...posted.totals,
      { currency: 'USD', revenue: '0.00', cost: '20.00', margin: '-20.00' },
    ],
  };
  const words = invoicedWords(ready, two);
  assert.deepEqual(words.rows[1], ['USD', '0.00', '0.00', '20.00']);
  assert.match(words.notes[0]!, /CAD 157\.50, USD -20\.00\./u);
  const hidden = invoicedWords(ready, { status: 'withheld' }).notes[0]!;
  assert.match(hidden, /is not shown/u);
  assert.doesNotMatch(hidden, /\d/u, 'a withheld cost gives a difference');
});

const linked = (over = {}) => ({
  entityId: 'app:entity.job',
  status: 'ready' as const,
  records: 2,
  invoiced: [],
  cost: [{ currency: 'CAD', amount: '12.50' }],
  partsNotIncluded: 0,
  ...over,
});
const LET = {
  ...linked(),
  entityId: 'app:entity.let',
  records: 1,
  invoiced: [{ currency: 'CAD', amount: '70.00' }],
  cost: [{ currency: 'CAD', amount: '2.50' }],
};
const own = { invoiced: undefined, posted: { ...posted, totals: [] } };
const label = (id: string) => (id.endsWith('job') ? 'Jobs' : 'Lets');

test('COST-MANY-1: each linked type has its line, and together counts each once', () => {
  assert.deepEqual(linkedFiguresWords(own, [linked(), LET], label).rows, [
    ['This record', 'CAD', '0.00', '0.00', '0.00'],
    ['Jobs (2)', 'CAD', '0.00', '12.50', '-12.50'],
    ['Lets (1)', 'CAD', '70.00', '2.50', '67.50'],
    ['Together', 'CAD', '70.00', '15.00', '55.00'],
  ]);
});

test('COST-MANY-1: a linked figure that may not be read is not shown, nor any sum of it', () => {
  const hidden = linkedFiguresWords(own, [linked({ cost: null }), LET], label);
  assert.deepEqual(
    hidden.rows.filter(([from]) => from === 'Jobs (2)' || from === 'Together'),
    [
      ['Jobs (2)', 'CAD', '0.00', 'Not shown', 'Not shown'],
      ['Together', 'CAD', '70.00', 'Not shown', 'Not shown'],
    ],
    'a withheld linked cost is shown as an amount',
  );
  assert.match(hidden.notes.join(' '), /are not shown to you/u);
  for (const status of ['withheld', 'tooMany'] as const) {
    const words = linkedFiguresWords(
      own,
      [linked({ status, records: 0, invoiced: null, cost: null }), LET],
      label,
    );
    assert.deepEqual(
      words.rows.at(-1),
      ['Together', 'CAD', 'Not shown', 'Not shown', 'Not shown'],
      'a sum leaves records out without saying so',
    );
    assert.equal(words.rows.length, 3, 'a type nobody read has its own line');
  }
});
