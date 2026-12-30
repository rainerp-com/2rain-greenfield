/**
 * PAY-FILE-1, point 1: the layouts of a file, all made up. Fixed places, count
 * and sum to the cent, a running number, records side by side, rows filled up,
 * and digits added up; and everything that does not fit is refused, not cut.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  FILE_LAYOUT_SURFACE_READER,
  FileLayoutRefusal,
  FileLayoutSchema,
  layoutColumns,
  layoutProblem,
  writeFileLayout,
  type FileLayout,
  type LayoutRecord,
  type LayoutValue,
} from '../../packages/canonical-model/src/file-layout.js';
import { SURFACE_READER_RUNGS } from '../../packages/canonical-model/src/reader-rungs.js';

const WHO = 'x.app:list_column.who';
const HOW_MUCH = 'x.app:list_column.how_much';
const WHERE = 'x.app:list_column.where_to';
const WHEN = 'x.app:list_column.when';
const COLUMNS = [
  { columnId: WHO, label: 'Who', number: false },
  { columnId: HOW_MUCH, label: 'How much', number: true },
  { columnId: WHERE, label: 'Where to', number: false },
  { columnId: WHEN, label: 'When', number: false },
];
const labels = new Map(COLUMNS.map(({ columnId, label }) => [columnId, label]));
const row = (
  name: string,
  amount: string | null,
  account: string | null,
  more: Partial<LayoutValue> = {},
): LayoutRecord => ({
  name,
  values: new Map<string, LayoutValue>([
    [WHO, { value: name }],
    [HOW_MUCH, { value: amount, number: true, unit: 'CAD', ...more }],
    [WHERE, { value: account }],
    [WHEN, { value: '2026-03-09' }],
  ]),
});
const write = (
  layout: FileLayout,
  records: readonly LayoutRecord[],
  number: string | null = '7',
) => {
  assert.equal(layoutProblem(layout, COLUMNS, true), null);
  assert.ok(FileLayoutSchema.safeParse(layout).success);
  return writeFileLayout(layout, 'YYYYMMDD', records, {
    day: '2026-03-10',
    number,
    labels,
  });
};
const refused = (run: () => unknown): string => {
  try {
    run();
  } catch (error) {
    assert.ok(error instanceof FileLayoutRefusal, String(error));
    return error.sentence;
  }
  return assert.fail('it was written');
};

/** A made-up program that reads places of a fixed width. */
const FIXED: FileLayout = {
  amounts: 'smallest',
  first: [
    { kind: 'text', text: 'A', width: 1 },
    { kind: 'fileNumber', width: 4, fill: 'zero' },
    { kind: 'day', width: 8 },
    { kind: 'text', text: '', width: 21 },
  ],
  each: [
    { kind: 'text', text: 'B', width: 1 },
    { kind: 'column', column: WHERE, width: 10 },
    { kind: 'column', column: HOW_MUCH, width: 9, fill: 'zero' },
    { kind: 'column', column: WHO, width: 8, cut: true },
    { kind: 'rowNumber', width: 6, fill: 'zero' },
  ],
  last: [
    { kind: 'text', text: 'Z', width: 1 },
    { kind: 'count', width: 6, fill: 'zero' },
    { kind: 'sum', column: HOW_MUCH, width: 12, fill: 'zero' },
    { kind: 'text', text: '', width: 15 },
  ],
};
const TWO = [row('Ålesund Reeds', '150.25', '77-1'), row('Bo', '25', '9')];

test('fixed places are filled, accents are taken off, and count and sum are those of the rows', () => {
  const { text, records, sums } = write(FIXED, TWO);
  assert.deepEqual(text.split('\r\n'), [
    `A000720260310${' '.repeat(21)}`,
    'B77-1      000015025Alesund 000002',
    'B9         000002500Bo      000003',
    `Z000002000000017525${' '.repeat(15)}`,
    '',
  ]);
  assert.equal(records, 2);
  assert.deepEqual(sums.get(HOW_MUCH), { value: '175.25', unit: 'CAD' });
  for (const line of text.split('\r\n').slice(0, -1))
    assert.equal(line.length, 34);
});

test('amounts of two currencies stand in one file only where the row says the currency', () => {
  const MONEY = 'x.app:list_column.money';
  const list = (...each: FileLayout['each']): FileLayout => ({
    separator: 'bar',
    amounts: 'point',
    each,
  });
  const of = (name: string, unit: string) => {
    const one = row(name, '3', null, { unit });
    return { name, values: new Map([...one.values, [MONEY, { value: unit }]]) };
  };
  const records = [of('Al', 'CAD'), of('Cy', 'USD')];
  const written = (layout: FileLayout) =>
    writeFileLayout(layout, 'YYYYMMDD', records, {
      day: '2026-03-10',
      number: null,
      labels,
    }).text;
  const amount = { kind: 'column', column: HOW_MUCH } as const;
  assert.match(
    refused(() => written(list({ kind: 'column', column: WHO }, amount))),
    /in CAD for Al and in USD for Cy, and the row does not say so/u,
  );
  assert.equal(
    written(list(amount, { kind: 'column', column: MONEY })),
    '3.00|CAD\r\n3.00|USD\r\n',
  );
});

test('with a sign between the places a width is not needed, and one inside a value is put in quotes', () => {
  const layout: FileLayout = {
    separator: 'semicolon',
    amounts: 'comma',
    rowEnd: 'lf',
    each: [
      { kind: 'recordNumber' },
      { kind: 'column', column: WHO },
      { kind: 'column', column: HOW_MUCH },
      { kind: 'column', column: WHEN },
    ],
    last: [
      { kind: 'text', text: 'SUM' },
      { kind: 'count' },
      { kind: 'sum', column: HOW_MUCH },
    ],
  };
  assert.equal(
    write(layout, [row('Reed; and "Sons"', '1.5', null), row('Ö', '2', null)])
      .text,
    '1;"Reed; and ""Sons""";1,50;20260309\n2;Ö;2,00;20260309\nSUM;2;3,50\n',
  );
});

test('several records stand in one row, the empty places are filled, and what stands before them comes once', () => {
  const layout: FileLayout = {
    amounts: 'smallest',
    each: [
      { kind: 'column', column: WHERE, width: 4 },
      { kind: 'column', column: HOW_MUCH, width: 5, fill: 'zero' },
    ],
    last: [
      { kind: 'rows', width: 2, fill: 'zero' },
      { kind: 'count', width: 2, fill: 'zero' },
    ],
    sideBySide: {
      records: 3,
      before: [
        { kind: 'text', text: 'C', width: 1 },
        { kind: 'rowNumber', width: 2, fill: 'zero' },
      ],
      empty: 'zero',
    },
  };
  const four = ['a', 'b', 'c', 'd'].map((one) => row(one, '1', one));
  assert.equal(
    write(layout, four).text,
    [
      'C01a   00100b   00100c   00100',
      `C02d   00100${'0'.repeat(18)}`,
      '0304',
      '',
    ].join('\r\n'),
  );
  assert.equal(
    write(layout, four.slice(0, 3)).text.split('\r\n')[1],
    '0203',
    'a full row is followed by no empty one',
  );
});

test('rows are filled up to a multiple, and digits are added up with only the last ones kept', () => {
  const layout: FileLayout = {
    amounts: 'point',
    each: [{ kind: 'column', column: WHERE, width: 9 }],
    last: [
      { kind: 'multiples', width: 3, fill: 'zero' },
      { kind: 'digitSum', column: WHERE, first: 8, keep: 6, width: 6 },
    ],
    fillRows: { multiple: 5, character: '9' },
  };
  const { text } = write(layout, [
    row('a', '1', '123456789'),
    row('b', '1', '99999999-1'.slice(0, 9)),
  ]);
  // 12345678 + 99999999 = 112345677, of which the last six are kept.
  assert.deepEqual(text.split('\r\n'), [
    '123456789',
    '99999999-',
    '001345677',
    '999999999',
    '999999999',
    '',
  ]);
  // Exactly a multiple gets no more rows.
  const full = ['1', '2', '3', '4'].map((one) => row(one, '1', one));
  assert.equal(write(layout, full).text.split('\r\n').length, 6);
});

test('PAY-FILE-1: nothing is cut or guessed; the refusal names the row and the column', () => {
  const at = (record: LayoutRecord, layout = FIXED) =>
    refused(() => write(layout, [TWO[0]!, record]));
  assert.match(
    at(row('Cy', '12345678.90', '1')),
    /“How much” of Cy is 10 characters long and its place holds 9\. Nothing is cut off/u,
  );
  assert.match(
    at(row('Cy', '1', '12345678901')),
    /“Where to” of Cy is 11 characters long/u,
  );
  assert.match(at(row('Cy', '1', null)), /“Where to” of Cy is empty/u);
  assert.match(at(row('Cy', '1', '  ')), /“Where to” of Cy is empty/u);
  assert.match(at(row('Cy', null, '1')), /“How much” of Cy is empty/u);
  assert.match(at(row('Cy', '-1', '1')), /below zero/u);
  assert.match(at(row('Cy', '1.005', '1')), /finer than the 2 digits/u);
  assert.match(at(row('李', '1', '1')), /holds “李”/u);
  assert.match(at(row('Cy', '1', '1\n2')), /more than one line/u);
  // The two rows that differ are both named.
  assert.match(
    at(row('Cy', '1', '1', { unit: 'USD' })),
    /in CAD for Ålesund Reeds and in USD for Cy\. Two currencies are never added up/u,
  );
  assert.match(
    at({ name: 'Cy', values: new Map([[WHO, { value: 'Cy' }]]) }),
    /“Where to” is not shown to you/u,
  );
  assert.match(
    refused(() => write(FIXED, [])),
    /no record to write/u,
  );
  assert.match(
    refused(() => write(FIXED, TWO, null)),
    /no number of its own/u,
  );
  assert.match(
    refused(() =>
      write(
        FIXED,
        Array.from({ length: 5001 }, () => TWO[1]!),
      ),
    ),
    /at most 5,000 records/u,
  );
});

test('the sum of the last row equals the rows to the cent, however many there are', () => {
  const cents = Array.from({ length: 5000 }, (_, n) => (n * 7919) % 100_000);
  const { text, sums } = write(
    FIXED,
    cents.map((one, n) =>
      row(
        `R${String(n)}`,
        `${String(Math.floor(one / 100))}.${String(one % 100).padStart(2, '0')}`,
        '1',
      ),
    ),
  );
  const rows = text.split('\r\n').slice(1, -2);
  const total = rows.reduce((sum, one) => sum + Number(one.slice(11, 20)), 0);
  assert.equal(
    total,
    cents.reduce((sum, one) => sum + one, 0),
  );
  assert.equal(Number(text.split('\r\n').at(-2)!.slice(7, 19)), total);
  assert.equal(
    sums.get(HOW_MUCH)!.value,
    `${String(Math.floor(total / 100))}.${String(total % 100).padStart(2, '0')}`,
  );
});

test('a layout that could not be written is refused when it is made', () => {
  const problem = (more: object, once = true) =>
    layoutProblem({ ...FIXED, ...more } as FileLayout, COLUMNS, once) ?? '';
  assert.match(problem({}, false), /running number needs files that are kept/u);
  assert.match(
    problem({ each: [{ kind: 'column', column: WHO }] }),
    /Place 1 of a record has no width/u,
  );
  assert.match(
    problem({ each: [{ kind: 'column', column: 'x.app:c.gone', width: 3 }] }),
    /a column that this view does not show/u,
  );
  assert.match(
    problem({ last: [{ kind: 'sum', column: WHO, width: 3 }] }),
    /adds up “Who”, which is no number/u,
  );
  assert.match(
    problem({ last: [{ kind: 'text', text: 'long', width: 3 }] }),
    /longer than its 3 characters/u,
  );
  assert.match(
    problem({ last: [{ kind: 'multiples', width: 3 }] }),
    /no rows are filled up/u,
  );
  assert.match(
    problem({
      separator: 'comma',
      each: [{ kind: 'column', column: WHO }],
      sideBySide: { records: 2, empty: 'zero' },
    }),
    /side by side need a width/u,
  );
  assert.match(
    problem({ each: [{ kind: 'text', text: 'x', width: 1 }] }),
    /writes no column at all/u,
  );
  assert.deepEqual(layoutColumns(FIXED), [WHERE, HOW_MUCH, WHO]);
  assert.ok(
    Object.values(SURFACE_READER_RUNGS).includes(FILE_LAYOUT_SURFACE_READER),
  );
});
