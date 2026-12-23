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
  putBacksWaiting: 0,
  relationIds: ['app:relation.job_unit'],
  ...over,
});
const LET = {
  ...linked(),
  entityId: 'app:entity.let',
  records: 1,
  invoiced: [{ currency: 'CAD', amount: '70.00' }],
  cost: [{ currency: 'CAD', amount: '2.50' }],
  relationIds: ['app:relation.let_unit'],
};
const own = { invoiced: undefined, posted: { ...posted, totals: [] } };
const label = (id: string) =>
  ({ job: 'Jobs', let: 'Lets', check: 'Checks', fix: 'Fixes', unit: 'Units' })[
    id.split('.').at(-1)!
  ] ?? 'Linked records';
const linkLabel = (id: string) =>
  id.endsWith('let_unit') ? 'Rented unit' : 'Unit';
type Figures = Parameters<typeof linkedFiguresWords>[1];
const wordsOf = (
  types: Figures['types'],
  leftOut: Figures['leftOut'] = [],
  beside: Parameters<typeof linkedFiguresWords>[0] = own,
) => linkedFiguresWords(beside, { types, leftOut }, label, linkLabel, 'Units');
const lastOf = (words: ReturnType<typeof wordsOf>) => words.rows.at(-1)?.[0];
const COUNTED_HERE = 'Together, of the records counted here';

test('COST-MANY-1: each linked type has its line, and together counts each once', () => {
  assert.deepEqual(wordsOf([linked(), LET]).rows, [
    ['This record', 'CAD', '0.00', '0.00', '0.00'],
    ['Jobs (2)', 'CAD', '0.00', '12.50', '-12.50'],
    ['Lets (1)', 'CAD', '70.00', '2.50', '67.50'],
    ['Together', 'CAD', '70.00', '15.00', '55.00'],
  ]);
});

test('COST-MANY-1: a linked figure that may not be read is not shown, nor any sum of it', () => {
  const hidden = wordsOf([linked({ cost: null }), LET]);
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
    const words = wordsOf([
      linked({ status, records: 0, invoiced: null, cost: null }),
      LET,
    ]);
    assert.deepEqual(
      words.rows.at(-1),
      ['Together', 'CAD', 'Not shown', 'Not shown', 'Not shown'],
      'a sum leaves records out without saying so',
    );
    assert.equal(words.rows.length, 3, 'a type nobody read has its own line');
  }
});

test('COST-MANY-1: the page always says which records count', () => {
  const said = wordsOf([linked({ relationIds: ['a', 'b_let_unit'] }), LET]);
  assert.equal(lastOf(said), 'Together');
  const notes = said.notes.join(' ');
  assert.match(
    notes,
    /Jobs: counts only records whose Unit or Rented unit names this record\./u,
    'the page does not say which records it counts',
  );
  assert.match(
    notes,
    /Lets: counts only records whose Rented unit names this record\./u,
  );
  assert.match(
    notes,
    /only books this one, names it on a line, or links to/u,
    'the page does not say what it leaves out',
  );
  assert.match(
    notes,
    /Records that name another record of Units are counted there\./u,
    'the page does not say where a record that names another is counted',
  );
  assert.match(notes, /an invoice typed by hand is not counted/u);
});

test('COST-MANY-1: a linked type that is left out is named with its reason, and nothing reads as complete', () => {
  for (const [local, reason, words] of [
    ['check', 'noCost', /Left out: Checks \(they link .* do not collect cost/u],
    ['unit', 'itself', /Left out: Units \(a record that names another of its/u],
    ['fix', 'chain', /Left out: Fixes \(reached only through a linked/u],
    ['check', 'booksOnly', /Left out: Checks \(they book this record but/u],
  ] as const) {
    const said = wordsOf([LET], [{ entityId: 'app:entity.' + local, reason }]);
    assert.equal(
      lastOf(said),
      COUNTED_HERE,
      'a total that leaves a type out reads as complete',
    );
    assert.match(said.notes.join(' '), words);
  }
});

test('COST-MANY-1: a booking that names no link here is counted in words, or not known', () => {
  const booked = (known: number, certain: boolean) =>
    wordsOf([{ ...LET, unlinkedBookings: { known, certain } }]);
  assert.equal(lastOf(booked(0, true)), 'Together');
  for (const [known, certain, words] of [
    [
      1,
      true,
      /names this record; 1 booking of this record names no such link/u,
    ],
    [
      2,
      false,
      /; at least 2 bookings of this record name no such link; some bookings could not be checked\./u,
    ],
    [
      0,
      false,
      /Rented unit names this record; some bookings could not be checked\./u,
    ],
  ] as const) {
    const said = booked(known, certain);
    assert.equal(
      lastOf(said),
      COUNTED_HERE,
      'a total that misses a booking reads as complete',
    );
    assert.match(said.notes.join(' '), words);
  }
});

test('COST-MANY-1: where nothing is found, that too is said of the counted records only', () => {
  const none = wordsOf([{ ...LET, records: 0, invoiced: [], cost: [] }]);
  assert.deepEqual(none.rows, []);
  assert.match(
    none.notes[0]!,
    /^Nothing is invoiced or posted on this record or on the linked records counted here\.$/u,
  );
  assert.match(none.notes[1]!, /counts only records whose Rented unit/u);
});

test('COST-MANY-1: a put back that waits to post is said for linked records too', () => {
  assert.match(
    wordsOf([{ ...LET, putBacksWaiting: 1 }]).notes.at(-1)!,
    /^1 put back of stock taken for linked records is waiting to be posted\. The cost here still includes/u,
    'a cost that a waiting put back will lower is shown without saying so',
  );
  assert.doesNotMatch(wordsOf([LET]).notes.join(' '), /waiting/u);
});

test('BATCH-256: a page says the cost of recorded time is left out, and that invoiced time is not', () => {
  // A job billed CAD 165.00, of which CAD 120.00 is clocked time: that part is
  // in the invoiced figure, and only what the time cost is missing.
  const one = invoicedWords(ready, posted).notes[0]!;
  assert.match(
    one,
    /neither is the cost of recorded time, which is not posted\. Recorded time that was invoiced is in it\./u,
    'the page does not say which part of recorded time is left out',
  );
  const unit = wordsOf([linked(), LET]).notes.join(' ');
  assert.match(
    unit,
    /with any recorded time that was invoiced\. Drafts, credits given later and the cost of recorded time, which is not posted, are not/u,
    'the unit does not say which part of recorded time is left out',
  );
  for (const words of [one, unit])
    assert.doesNotMatch(words, /and time recorded are not/u);
});

test('BATCH-256: a record that links to a line of a counted record is said to be left out', () => {
  assert.match(
    wordsOf([LET]).notes.join(' '),
    /links to one of these records or to a line of one is not counted\./u,
  );
});
