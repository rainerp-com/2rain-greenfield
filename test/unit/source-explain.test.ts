/**
 * EXPLAIN-1: which lines are over the limit, by what they are taken apart, and
 * that the parts make the difference. Without a database, on a made-up source.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { EngineSourceDeclaration } from '../../packages/canonical-model/src/engine-sources.js';
import {
  columnsToTry,
  explainLine,
  explainProblem,
  overLimit,
  type CausesFound,
  type ExplainLimit,
} from '../../packages/canonical-model/src/source-explain.js';

const c = (local: string) => `tide.pool:column.${local}`;
const limit = (more: Partial<ExplainLimit>): ExplainLimit => ({
  columnId: c('weight'),
  show: 'net',
  over: 'both',
  ...more,
});

test('over is more than the limit, and percent goes by the size of the other column', () => {
  const both = limit({ more: [{ per: 'KG', amount: '100' }], percent: '10' });
  const of = (one: ExplainLimit, now: string, before: string, per = 'KG') =>
    overLimit(one, per, now, before);
  assert.equal(of(both, '1100', '1000'), 'within', 'equal is not over');
  assert.equal(of(both, '1100.01', '1000'), 'over');
  assert.equal(of(both, '5100', '5000.00'), 'within');
  assert.equal(of(both, '2100', '2000'), 'within');
  assert.equal(of(both, '20', '10'), 'within', 'by the percent alone');
  assert.equal(of({ ...both, over: 'either' }, '20', '10'), 'over');
  assert.equal(of(both, '-1200', '-1000'), 'over', 'below zero');
  assert.equal(of(both, '400', '0'), 'over', 'of nothing the amount decides');
  assert.equal(of(both, '50', '0'), 'within');
  assert.equal(of(limit({ percent: '10' }), '5', '0'), 'nothingBefore');
  assert.equal(of(both, '900', '100', 'LB'), 'over', 'by the percent alone');
  assert.equal(
    of(limit({ more: [{ per: 'KG', amount: '1' }] }), '9', '1', 'LB'),
    'noLimit',
  );
  assert.equal(of(limit({ percent: '0.5' }), '100.5', '100'), 'within');
  assert.equal(of(limit({ percent: '0.5' }), '100.51', '100'), 'over');
});

const found = (more: Partial<CausesFound>): CausesFound => ({
  columns: [c('boat')],
  answers: 5,
  parts: [
    { keys: ['Weir'], now: '1750.50', before: '1100.00' },
    { keys: ['Moss'], now: '210.25', before: '0' },
  ],
  rest: { causes: 3, change: '-100.01' },
  moved: '960.76',
  ...more,
});
const LINE = { now: '1960.74', before: '1200.00' };

test('the parts and the rest make the difference to the cent, or nothing is told', () => {
  const told = explainLine(LINE, [found({})], false);
  assert.ok(told.kind === 'causes');
  assert.deepEqual(
    told.parts.map(({ change }) => change),
    ['650.50', '210.25'],
  );
  assert.deepEqual(told.rest, { causes: 3, change: '-100.01' });
  assert.deepEqual(
    explainLine(
      LINE,
      [found({ rest: { causes: 3, change: '-100.00' } })],
      false,
    ),
    { kind: 'doNotAddUp' },
    'causes that do not add up were told',
  );
});

test('the first column that says enough counts, and one with a single answer never does', () => {
  const one = found({ columns: [c('how')], answers: 1 });
  const many = found({ columns: [c('ticket')], answers: 201 });
  const little = found({ columns: [c('crew')], moved: '5000' });
  const told = explainLine(LINE, [one, many, little, found({})], false);
  assert.ok(told.kind === 'causes');
  assert.deepEqual(told.columns, [c('boat')]);
  assert.deepEqual(explainLine(LINE, [one, many, little], false), {
    kind: 'nothingSaysWhy',
  });
  // What the company named itself is told, whatever it comes to.
  assert.equal(explainLine(LINE, [little], true).kind, 'causes');
  assert.equal(explainLine(LINE, [], true).kind, 'nothingSaysWhy');
});

const text = { kind: 'text' } as const;
const list = (queryId: string) => ({ queryIds: [queryId], fieldIds: [] });
const SOURCE: EngineSourceDeclaration = {
  sourceId: 'tide.pool:source.catch',
  label: 'Catch',
  row: 'one landing',
  columns: [
    { columnId: c('ticket'), label: 'Ticket', value: text },
    {
      columnId: c('how'),
      label: 'How',
      value: { kind: 'choice', options: [{ optionId: 'net', label: 'Net' }] },
    },
    { columnId: c('note'), label: 'Note', value: text },
    { columnId: c('boat'), label: 'Boat', value: text, rests: list('q:boats') },
    { columnId: c('unit'), label: 'Unit', value: text },
    {
      columnId: c('weight'),
      label: 'Weight',
      value: { kind: 'quantity', unit: { columnId: c('unit') } },
      adds: true,
    },
    { columnId: c('day'), label: 'Day', value: { kind: 'date' } },
  ],
  parts: [{ partId: 'tide.pool:part.all', label: 'All', rests: list('q:all') }],
  companies: 'one',
  speaksOf: 'period',
  together: { columnId: c('ticket') },
  order: [],
  limits: { rows: 100 },
};

test('what a form starts with: names of a list first, choices last, never a unit or what holds an entry together', () => {
  assert.deepEqual(columnsToTry(SOURCE, []), [c('boat'), c('note'), c('how')]);
  assert.deepEqual(columnsToTry(SOURCE, [c('boat')]), [c('note'), c('how')]);
});

test('what does not hold together is said in words', () => {
  const report = {
    rows: [c('note')],
    figures: [{ columnId: c('weight'), show: 'net' }],
    twoColumns: true,
    against: false,
  };
  const explain = {
    limits: [limit({ percent: '10' })],
    try: [c('boat')],
    most: 3,
  };
  const says = (more: object, of: object = {}) =>
    explainProblem(SOURCE, { ...explain, ...more }, { ...report, ...of });
  assert.equal(says({}), null);
  assert.match(says({}, { twoColumns: false })!, /nothing to compare with/u);
  assert.match(says({}, { against: true })!, /cannot be taken apart/u);
  assert.match(says({ try: undefined })!, /Say by what/u);
  assert.match(says({ try: [c('note')] })!, /is a row of this report/u);
  assert.match(says({ try: [c('weight')] })!, /is no answer/u);
  assert.match(says({ try: [c('gone')] })!, /no longer has/u);
  assert.match(
    says({ limits: [limit({ percent: '1', show: 'in' })] })!,
    /a figure of this report/u,
  );
});
