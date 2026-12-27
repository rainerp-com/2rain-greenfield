/**
 * BOOKS-REPORT-1, without a database: a list with sums in it, a reader who asks
 * for some of it, names that stand for a record, and the time it opens with.
 * A ferry line: who travels on which day.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { EngineSourceDeclaration } from '../../packages/canonical-model/src/engine-sources.js';
import {
  SourceReportChoicesSchema,
  sourceReportProblem,
} from '../../packages/canonical-model/src/source-report.js';
import {
  composeSourceReport,
  sortSourceRows,
  type SourceRow,
} from '../../packages/canonical-model/src/source-report-read.js';
import { sourceReportWords } from '../../packages/canonical-model/src/source-report-words.js';
import { sourceReportAsk } from '../../packages/runtime/src/source-report.js';

const c = (name: string) => `invented.ferry:column.${name}`;
const text = { kind: 'text' } as const;
const source: EngineSourceDeclaration = {
  sourceId: 'invented.ferry:source.crossings',
  label: 'Crossings',
  row: 'one group on one crossing',
  columns: [
    { columnId: c('harbour'), label: 'Harbour', value: text, empty: true },
    { columnId: c('ship'), label: 'Ship', value: text },
    {
      columnId: c('group'),
      label: 'Group',
      value: {
        kind: 'record',
        typeIds: ['invented.ferry:entity.group', 'invented.ferry:entity.club'],
        title: { columnId: c('name') },
        type: { columnId: c('type') },
      },
    },
    { columnId: c('name'), label: 'Name', value: text },
    { columnId: c('type'), label: 'Type', value: text },
    {
      columnId: c('heads'),
      label: 'People',
      value: { kind: 'count', unit: 'people' },
      adds: true,
    },
  ],
  parts: [
    {
      partId: 'invented.ferry:part.all',
      label: 'All',
      rests: { queryIds: ['invented.ferry:query.all'], fieldIds: [] },
    },
  ],
  speaksOf: 'period',
  asks: [{ askId: 'invented.ferry:ask.stowaways', label: 'Stowaways too' }],
  order: [],
  limits: { rows: 100 },
};
const row = (
  harbour: string | null,
  ship: string,
  id: string,
  name: string,
  heads: string,
): SourceRow => ({
  [c('harbour')]: harbour,
  [c('ship')]: ship,
  [c('group')]: id,
  [c('name')]: name,
  [c('type')]: 'invented.ferry:entity.group',
  [c('heads')]: heads,
});
const rows = [
  row('North', 'Gull', 'g1', 'Anglers', '4'),
  row('North', 'Gull', 'g2', 'Anglers', '3'),
  row('North', 'Tern', 'g3', 'Choir', '20'),
  row('South', 'Gull', 'g1', 'Anglers', '1'),
  row(null, 'Tern', 'g4', 'Walkers', '6'),
];
const choices = SourceReportChoicesSchema.parse({
  sourceId: source.sourceId,
  rows: {
    kind: 'by',
    columns: ['harbour', 'ship', 'group'].map((name) => ({
      columnId: c(name),
    })),
    sums: [c('harbour'), c('ship')],
    ask: [c('harbour'), c('group')],
  },
  figures: [{ columnId: c('heads'), label: 'People', show: 'net' }],
  opens: 'today',
  total: 'All',
  csv: true,
});
const compose = (only: ReadonlyMap<string, readonly string[]> = new Map()) =>
  composeSourceReport({
    source,
    choices,
    only,
    readings: [
      {
        sorted: sortSourceRows({ source, choices, today: '2027-06-15', rows }),
      },
    ],
  })[0]!;
const said = (part: ReturnType<typeof compose>) =>
  part.rows.map((one) => [
    one.kind,
    ...one.keys,
    one.cells[0]![0]!.amounts.map(({ value }) => value).join('+'),
  ]);

void test('a sum stands after what is alike, the inner one first, and none after one row', () => {
  assert.deepEqual(said(compose()), [
    ['group', 'North', 'Gull', 'Anglers', '4'],
    ['group', 'North', 'Gull', 'Anglers', '3'],
    ['sum', 'North', 'Gull', '', '7'],
    ['group', 'North', 'Tern', 'Choir', '20'],
    ['sum', 'North', '', '', '27'],
    ['group', 'South', 'Gull', 'Anglers', '1'],
    ['group', null, 'Tern', 'Walkers', '6'],
    ['total', null, null, null, '34'],
  ]);
});

void test('a name stands for its record: two of one name stay two, and each opens', () => {
  const [first, second, sum] = compose().rows;
  const opens = (recordId: string) => [
    null,
    null,
    { typeId: 'invented.ferry:entity.group', recordId },
  ];
  assert.deepEqual(first!.opens, opens('g1'));
  assert.deepEqual(second!.opens, opens('g2'));
  assert.equal(sum!.opens, undefined);
});

void test('who asks for one answer sees its rows, their sums, and what has no answer', () => {
  const north = compose(new Map([[c('harbour'), ['North']]]));
  assert.deepEqual(
    said(north).map((one) => one.slice(1)),
    [
      ['North', 'Gull', 'Anglers', '4'],
      ['North', 'Gull', 'Anglers', '3'],
      ['North', 'Gull', '', '7'],
      ['North', 'Tern', 'Choir', '20'],
      ['North', '', '', '27'],
      // It may lie in the north: it is not left out without a word.
      [null, 'Tern', 'Walkers', '6'],
      [null, null, null, '33'],
    ],
  );
  // The choice still names every answer there is.
  assert.deepEqual(
    north.asks?.map(({ answers }) => answers.map(({ label }) => label)),
    [
      ['North', 'South', 'Not given'],
      ['Anglers', 'Anglers', 'Choir', 'Walkers'],
    ],
  );
  const one = compose(new Map([[c('group'), ['g1']]]));
  assert.deepEqual(
    said(one).map((x) => x.at(-1)),
    ['4', '1', '5'],
  );
});

void test('only what was offered can be asked', () => {
  const ask = (parameters: Record<string, string | readonly string[]>) =>
    sourceReportAsk({ choices, source, stood: undefined }, parameters);
  const asked = ask({
    only0: ['North'],
    also: 'invented.ferry:ask.stowaways',
    from: '2027-06-01',
  });
  assert.deepEqual(
    [[...asked!.only], [...asked!.also]],
    [[[c('harbour'), ['North']]], ['invented.ferry:ask.stowaways']],
  );
  assert.equal(ask({ only2: 'North' }), null);
  assert.equal(ask({ also: 'invented.ferry:ask.crew' }), null);
  assert.equal(ask({ from: ['2027-06-01'] }), null);
  assert.equal(ask({ only0: Array.from({ length: 61 }, () => 'x') }), null);
});

void test('sums and choices stand on columns of the report; the approver reads them', () => {
  const words = sourceReportWords(source, choices).join(' ');
  assert.match(
    words,
    /Adds up the rows that are alike up to Harbour and Ship\./u,
  );
  assert.match(
    words,
    /The reader may choose which Harbour and Group to see\./u,
  );
  assert.match(words, /Opens with today\./u);
  const problem = (rows: object) =>
    sourceReportProblem(
      SourceReportChoicesSchema.parse({
        ...choices,
        rows: { ...choices.rows, ...rows },
      }),
      () => source,
    );
  assert.equal(problem({}), null);
  assert.match(problem({ sums: [c('name')] })!, /A sum stands after a column/u);
  assert.match(problem({ ask: [c('name')] })!, /the answers of a column/u);
});
