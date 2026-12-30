/**
 * BOOKS-ASK-1 without a database: what words become, how figures are set beside
 * each other, and what a company did not add. The source and its columns are
 * made up here.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  figuresOfAnswer,
  sameFigure,
} from '../../packages/postgres-provider/src/agent-trail-read.js';
import {
  EngineSourceIndex,
  type ProvidedSource,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  answerTable,
  shareOf,
  type AnswerRow,
} from '../../packages/canonical-model/src/source-answer.js';
import {
  askSource,
  SourceAskProblem,
} from '../../packages/canonical-model/src/source-ask.js';
import {
  sourceExact,
  type SourceCell,
} from '../../packages/canonical-model/src/source-report-read.js';
import {
  answerSource,
  askable,
  reportAsks,
  seesWhole,
  type SourceAnswerHost,
} from '../../packages/runtime/src/sources-answer.js';

const column = (local: string) => `made.up:column.${local}`;
const source = (sourceId: string): ProvidedSource => ({
  provider: 'made.up',
  sourceId,
  label: 'Tides',
  row: 'one tide',
  speaksOf: 'period',
  companies: 'one',
  columns: [
    { columnId: column('day'), label: 'Day', value: { kind: 'date' } },
    {
      columnId: column('bay'),
      label: 'Bay',
      empty: true,
      value: { kind: 'text' },
    },
    {
      columnId: column('state'),
      label: 'State',
      value: {
        kind: 'choice',
        options: [
          { optionId: 'high', label: 'High water' },
          { optionId: 'low', label: 'Low water' },
        ],
      },
    },
    { columnId: column('coin'), label: 'Coin', value: { kind: 'text' } },
    {
      columnId: column('worth'),
      label: 'Worth',
      adds: true,
      value: { kind: 'money', currency: { columnId: column('coin') } },
    },
  ],
  parts: [
    {
      partId: 'made.up:part.all',
      label: 'All',
      rests: { queryIds: ['made.up:query.bays'], fieldIds: [] },
    },
  ],
  order: [{ columnId: column('day'), direction: 'ascending' }],
  limits: { rows: 100 },
});
const TIDES = source('made.up:source.tides');
const PAGE = { offset: 0, most: 25 };
const refusal = (words: Record<string, unknown>): string => {
  try {
    askSource(TIDES, words, null, PAGE);
  } catch (error) {
    assert.ok(error instanceof SourceAskProblem, String(error));
    return error.message;
  }
  return 'it was taken';
};

const cell = (
  ...amounts: (readonly [string | null, string])[]
): SourceCell => ({
  amounts: amounts.map(([per, value]) => ({ per, value })),
  unknown: 0,
});
const row = (
  name: string | null,
  now: SourceCell,
  then?: SourceCell,
): AnswerRow => ({
  kind: 'group',
  names: [name],
  cells: then ? [[now], [then]] : [[now]],
});
const ASK = {
  names: ['Bay'],
  figures: ['Worth'],
  compared: true,
  asItStands: false,
  inOrder: false,
  turned: false,
  offset: 0,
  most: 2,
} as const;

test('the largest changes stand first, and what does not fit is added up', () => {
  const table = answerTable(
    [
      row('A', cell(['CAD', '10.10']), cell(['CAD', '10.00'])),
      row('B', cell(['CAD', '5.00']), cell(['CAD', '105.05'])),
      row('C', cell(['CAD', '70.20'])),
      row(null, cell(['CAD', '1.01']), cell(['CAD', '0.50'])),
    ],
    ASK,
  );
  assert.deepEqual(
    table.rows.map((one) => [one.row, one.figures.Worth]),
    [
      [
        'B',
        {
          value: '5.00 CAD',
          before: '105.05 CAD',
          change: '-100.05 CAD',
          share: '342.2 %',
        },
      ],
      [
        'C',
        {
          value: '70.20 CAD',
          before: '0.00 CAD',
          change: '70.20 CAD',
          share: '-240.1 %',
        },
      ],
    ],
  );
  assert.deepEqual(
    table.others,
    {
      rows: 2,
      figures: {
        Worth: {
          value: '11.11 CAD',
          before: '10.50 CAD',
          change: '0.61 CAD',
          share: '-2.1 %',
        },
      },
    },
    'the rows that did not fit are not the rest of the whole',
  );
  assert.deepEqual(table.whole!.figures.Worth, {
    value: '86.31 CAD',
    before: '115.55 CAD',
    change: '-29.24 CAD',
  });
  assert.equal(table.next, 2);
});

test('two currencies are never one amount, and have shares of their own', () => {
  const table = answerTable(
    [
      row('A', cell(['CAD', '1.00'], ['USD', '3.00'])),
      row('B', cell(['CAD', '3.00'])),
    ],
    { ...ASK, compared: false },
  );
  assert.deepEqual(table.whole!.figures.Worth, ['4.00 CAD', '3.00 USD']);
  assert.deepEqual(table.rows[1]!.figures.Worth, [
    { value: '1.00 CAD', share: '25.0 %' },
    '3.00 USD',
  ]);
});

test('no share of nothing, and halves are rounded away from zero', () => {
  const share = (part: string, whole: string) =>
    shareOf(sourceExact(part), sourceExact(whole));
  assert.equal(share('5.00', '0.00'), null);
  assert.equal(share('1', '8'), '12.5 %');
  assert.equal(share('0.0005', '1'), '0.1 %');
  assert.equal(share('-0.0005', '1'), '-0.1 %');
  assert.equal(share('-0.0001', '1'), '0.0 %');
});

test('a figure that is kept is said in every row and in the whole', () => {
  const hidden: SourceCell = { amounts: [], unknown: 0, hidden: true };
  const table = answerTable(
    [row('A', hidden, hidden), row('B', hidden, hidden)],
    ASK,
  );
  assert.deepEqual(
    [...table.rows, table.whole!].map(({ figures }) => figures.Worth),
    ['Not shown to you', 'Not shown to you', 'Not shown to you'],
  );
});

test('words become the choices of a report', () => {
  const { choices, taking, parameters } = askSource(
    TIDES,
    {
      from: '2024-02',
      through: '2024-02',
      compare: 'yearBefore',
      by: [{ column: 'Day', per: 'month' }, 'state'],
      conditions: [{ fieldId: 'State', is: 'equal', value: ['High water'] }],
    },
    null,
    PAGE,
  );
  assert.deepEqual(parameters, { from: '2024-02-01', through: '2024-02-29' });
  assert.equal(choices.compare, 'yearBefore');
  assert.deepEqual([...taking.spans!], [[column('day'), 'month']]);
  assert.match(JSON.stringify(choices.keep), /"value":"high"/u);
});

test('BATCH-298: a report with two sides is never answered with one of them', () => {
  assert.throws(
    () =>
      askSource(
        TIDES,
        { from: '2024-02', through: '2024-02' },
        {
          sourceId: TIDES.sourceId,
          rows: { kind: 'by', columns: [{ columnId: column('bay') }] },
          figures: [{ columnId: column('worth'), label: 'Worth', show: 'net' }],
          beside: { sourceId: 'made.up:source.boats' },
        } as never,
        PAGE,
      ),
    (error: unknown) =>
      error instanceof SourceAskProblem &&
      /two lists side by side.*made\.up:source\.boats/u.test(error.message),
  );
});

test('what cannot be used is refused by its name', () => {
  assert.match(
    refusal({ by: ['tide'] }),
    /names "tide".*day, bay, state, coin, worth/u,
  );
  assert.match(refusal({ figures: ['bay'] }), /cannot be added up/u);
  // BOOKS-READ-1: never an answer to another question than was asked.
  assert.match(refusal({ colour: 'red' }), /not asked with "colour".*from, /u);
  assert.match(refusal({ rows: true, by: ['bay'] }), /not grouped/u);
  assert.match(
    refusal({ rows: true, compare: 'before' }),
    /Single rows are of one time/u,
  );
  assert.match(refusal({ by: ['worth'] }), /is a figure/u);
  assert.match(refusal({ from: 'May' }), /"from" is a day/u);
  assert.match(
    refusal({ from: '2024-05-02', through: '2024-05-01' }),
    /is after/u,
  );
  assert.match(refusal({ line: 'x' }), /made of lines/u);
  assert.match(
    refusal({ conditions: [{ fieldId: 'state', is: 'equal', value: 'dry' }] }),
    /no answer "dry".*High water, Low water/u,
  );
  assert.match(
    refusal({ conditions: [{ fieldId: 'worth', is: 'moreThan', value: '5' }] }),
    /"currency"/u,
  );
  assert.match(refusal({ day: 'day' }), /days of its own/u);
});

/** A company whose design goes by the tides, and by nothing else there is. */
const host = (
  inUse: readonly ProvidedSource[],
  may = true,
): SourceAnswerHost => {
  const all = [TIDES, source('made.up:source.wrecks')];
  class Index extends EngineSourceIndex {
    override of(id: string) {
      return all.find(({ sourceId }) => sourceId === id);
    }
    override ofCompany() {
      return false;
    }
  }
  return {
    view: {
      engines: { sources: inUse },
      projections: { query: { payload: {} }, surface: { payload: {} } },
    } as never,
    sources: new Index({}, () => ({ sources: new Map() }) as never),
    mayReport: () => Promise.resolve(may),
    mayWhole: () => Promise.resolve(may),
    readable: () => Promise.resolve(may),
    run: () => Promise.resolve({ kind: may ? 'narrow' : 'hidden' }),
    grouped: () => Promise.resolve({ kind: 'unavailable' }),
  };
};
const ask = (queryId: string, of: SourceAnswerHost) =>
  answerSource(of, { queryId, words: {}, ...PAGE, letters: 15_000 });

test('only what the design of the company goes by can be asked', async () => {
  assert.equal(
    await ask('made.up:source.wrecks', host([TIDES])),
    null,
    'a source that nobody added can be asked',
  );
  assert.equal(await ask('wrecks', host([TIDES])), null);
  assert.equal(
    (await ask('tides', host([TIDES])))!.content.outcome,
    'too-much',
  );
  assert.equal(
    (await ask('tides', host([TIDES], false)))!.content.outcome,
    'kept-back',
  );
  assert.deepEqual(await askable(host([])), { open: [], kept: [] });
  assert.deepEqual(await askable(host([TIDES], false)), {
    open: [],
    kept: ['Tides'],
  });
});

test('a figure is told on only to who may read all it rests on', async () => {
  const whole = async (allowed: unknown) =>
    (
      await seesWhole(
        host([TIDES]),
        () => Promise.resolve(allowed as never),
        'tides',
      )
    ).whole;
  const none = new Map();
  assert.equal(await whole({ own: none, hidden: new Set() }), true);
  assert.equal(
    await whole(null),
    false,
    'a figure is told on without the right',
  );
  assert.equal(
    await whole({ own: new Map([['q', ['their own']]]), hidden: new Set() }),
    false,
    'who is kept to their own is told of everybody',
  );
  assert.equal(await whole({ own: none, hidden: new Set(['f']) }), false);
});

test('a figure is of the same row by what the row stands for', () => {
  const answer = (...worth: readonly string[]) => ({
    rows: worth.map((one) => ({ row: 'Weir', figures: { Worth: one } })),
    whole: { figures: { Worth: '9' } },
  });
  const then = figuresOfAnswer(answer('1', '2'), ['a', 'b']);
  const now = figuresOfAnswer(answer('2', '7'), ['b', 'a']);
  assert.deepEqual(
    then.map((one) => sameFigure(one, then, now)?.then),
    ['7', '2', '9'],
    'the first of two of one name was taken for the other',
  );
  // Without an ID two of one name are not told apart, and one alone is.
  const twice = figuresOfAnswer(answer('1', '2'));
  assert.equal(sameFigure(twice[0]!, twice, twice), null);
  const [once] = figuresOfAnswer(answer('1'));
  assert.equal(sameFigure(once!, [once!], twice), null);
  assert.equal(
    sameFigure(once!, [once!], figuresOfAnswer(answer('5')))?.then,
    '5',
  );
  // One that went is gone, though another of its name is there.
  assert.equal(
    sameFigure(then[0]!, then, figuresOfAnswer(answer('2'), ['b'])),
    undefined,
  );
});

test('what an answer was worked out from is kept with it', async () => {
  const { from } = (await ask('tides', host([TIDES])))!;
  assert.ok(from!.includes(`source ${TIDES.sourceId}`), JSON.stringify(from));
  const today = async (of: SourceAnswerHost) =>
    (await seesWhole(of, () => Promise.resolve(null), 'tides')).from;
  assert.deepEqual(await today(host([TIDES])), from);
  assert.deepEqual(
    await today(host([])),
    [],
    'it is gone, and stands for something',
  );
});

test('a report asks the same until its conditions, rows or sums are changed', () => {
  const asks = (body: object) =>
    reportAsks({
      kind: 'grouped',
      report: { revision: { body } },
    } as never).asks;
  const list = {
    filters: [],
    measures: [{ operator: { kind: 'sum', fieldId: 'worth' } }],
    outputs: [{ kind: 'table' }],
  };
  const was = asks(list);
  assert.match(was!, /^[a-f0-9]{64}$/u);
  assert.equal(
    asks({ ...list, outputs: [{ kind: 'table' }, { kind: 'csv' }] }),
    was,
    'how it is drawn was taken for another question',
  );
  for (const other of [
    { filters: [{ kind: 'dateRange', fieldId: 'day' }] },
    { measures: [{ operator: { kind: 'max', fieldId: 'worth' } }] },
  ])
    assert.notEqual(asks({ ...list, ...other }), was);
  const engine = { sourceId: TIDES.sourceId, keep: 'high', csv: false };
  const over = asks({ outputs: [], engine });
  assert.equal(asks({ outputs: [], engine: { ...engine, csv: true } }), over);
  assert.notEqual(
    asks({ outputs: [], engine: { ...engine, keep: 'low' } }),
    over,
  );
  // A source is asked in the words of the question: it has none of its own.
  assert.deepEqual(reportAsks({ kind: 'over' } as never), {});
});
