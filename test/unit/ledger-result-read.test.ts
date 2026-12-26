/** SHOP-RESULT-1B: the columns, the sums and the words, without a database. */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  columnRecords,
  resultColumns,
  resultTables,
  type ResultPage,
} from '../../packages/postgres-provider/src/ledger-result-read.js';
import {
  mayReadWholeList,
  UNOPENABLE_RECORD,
} from '../../packages/postgres-provider/src/record-labels.js';
import { formatMinor } from '../../packages/postgres-provider/src/ledger-budget.js';

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DEPOT = { id: 'depot', label: 'Depot' };
const names = (...all: string[]) =>
  new Map(all.map((name, n) => [id(n + 1), name]));
const page = (
  marks: number,
  parts: Record<string, string>,
  whole: string,
  more: Partial<ResultPage> = {},
): ResultPage => ({
  kind: 'result',
  meta: {
    company: id(999),
    from: '2026-01-01',
    through: '2026-01-31',
    booksStart: '2026-01-01',
    closedThrough: null,
    zone: 'UTC',
    boundary: '00:00',
    markedSince: '2026-01-03',
    readInstant: '2026-02-01T00:00:00Z',
  },
  marks: Array.from({ length: marks }, (_, n) => id(n + 1)),
  rest: 0,
  rows: [
    {
      currency_code: 'CAD',
      minor_unit: 2,
      class: 'income',
      group: 'northstar.ledger:role.revenue',
      account_id: id(500),
      code: '4000',
      label: 'Sales',
      whole,
      parts,
    },
  ],
  undivided: [],
  ...more,
});

void test('two with one name are told apart, and one without rights has no name', () => {
  const columns = resultColumns(
    { marks: [id(1), id(2), id(3)], rest: 0 },
    names('North', 'North', UNOPENABLE_RECORD),
    'Depot',
  );
  assert.deepEqual(
    columns.map(({ label }) => label),
    ['North', 'North (2)', 'Depots you may not see', 'Not marked'],
  );
  assert.deepEqual(columnRecords(columns, 'hidden'), { including: [id(3)] });
  assert.deepEqual(columnRecords(columns, 'none'), {});
  assert.equal(columnRecords(columns, id(9)), null);
});

void test('twelve stand alone; of thirteen the eleven largest, and the others are the rest', () => {
  const all = names(...Array.from({ length: 13 }, (_, n) => `D${String(n)}`));
  const of = (marks: number, rest = 0) =>
    resultColumns(
      { marks: [...all.keys()].slice(0, marks), rest },
      all,
      'Depot',
    );
  assert.equal(of(12).length, 13);
  assert.equal(of(12).at(-2)!.label, 'D11');
  assert.equal(of(13).length, 13);
  assert.equal(of(13).at(-2)!.label, 'Others (2)');
  const many = of(13, 40);
  assert.equal(many.at(-2)!.label, 'Others (42)');
  assert.deepEqual(many.at(-2)!.parts, [id(12), id(13), 'rest']);
  // Its lines are all that name none of the columns shown.
  assert.deepEqual(columnRecords(many, 'others'), {
    excluding: Array.from({ length: 11 }, (_, n) => id(n + 1)),
  });
});

void test('a row that is not the sum of its columns is not shown', () => {
  const columns = resultColumns(
    { marks: [id(1)], rest: 0 },
    names('A'),
    'Depot',
  );
  const laid = (parts: Record<string, string>, whole: string) =>
    resultTables(page(1, parts, whole), columns, DEPOT, 'q');
  assert.ok(laid({ [id(1)]: '700', none: '300' }, '1000'));
  assert.equal(laid({ [id(1)]: '700' }, '1000'), null, 'a cent is missing');
  assert.equal(
    laid({ [id(1)]: '1000', [id(2)]: '0' }, '1000'),
    null,
    'a part has no column',
  );
});

void test('each currency has its own bottom lines, in its own cents', () => {
  const two = page(1, { [id(1)]: '700', none: '300' }, '1000');
  const laid = resultTables(
    {
      ...two,
      rows: [
        ...two.rows,
        {
          ...two.rows[0]!,
          currency_code: 'JPY',
          minor_unit: 0,
          class: 'expense',
          group: 'northstar.ledger:role.expense',
          whole: '45',
          parts: { [id(1)]: '45' },
        },
      ],
    },
    resultColumns({ marks: [id(1)], rest: 0 }, names('A'), 'Depot'),
    DEPOT,
    'q',
  )!;
  assert.deepEqual(
    laid.tables[0]!.rows.filter(({ cells }) => cells[1] === '').map(
      ({ cells }) => [cells[0], ...cells.slice(3)],
    ),
    [
      ['CAD', 'Marked so far', '7.00', '', ''],
      ['CAD', 'Not marked', '', '3.00', ''],
      ['CAD', 'Result', '', '', '10.00'],
      ['JPY', 'Marked so far', '-45', '', ''],
      ['JPY', 'Not marked', '', '0', ''],
      ['JPY', 'Result', '', '', '-45'],
    ],
  );
  assert.ok(laid.notes.includes('Not marked, JPY: nothing.'));
  assert.equal(formatMinor('-45', 0), '-45');
});

void test('the whole list is read only by who may read every record of it', async () => {
  const may = (
    eligible: 'eligible' | 'ineligible',
    own: boolean,
    read: object | undefined = { queryId: 'x:query.depot_get' },
  ) =>
    mayReadWholeList(
      {
        previewEligibility: () => Promise.resolve(eligible),
        previewOwnRecordsOnly: () => Promise.resolve(own),
      },
      {} as never,
      read as never,
      id(1),
    );
  assert.equal(await may('eligible', false), true);
  assert.equal(await may('ineligible', false), false);
  assert.equal(await may('eligible', true), false, 'who sees only their own');
});
