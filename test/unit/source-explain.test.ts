/**
 * EXPLAIN-1: which lines are over the limit, by what they are taken apart, and
 * that the parts make the difference. Without a database, on a made-up source.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  sourceReportChoices,
  sourceReportEditor,
} from '../../apps/web/src/customize-source-report.js';
import type { EngineSourceDeclaration } from '../../packages/canonical-model/src/engine-sources.js';
import {
  askedCauses,
  causesMeet,
  changeWords,
  columnsToTry,
  explainIdle,
  explainLine,
  explainProblem,
  linesOver,
  meetingCauses,
  overLimit,
  type CausesFound,
  type ExplainLimit,
} from '../../packages/canonical-model/src/source-explain.js';
import type { SourceReportChoices } from '../../packages/canonical-model/src/source-report.js';
import type { SourceReportHost } from '../../packages/customization/src/index.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { PROJECTION_FAMILY_IDS } from '../../packages/compiler/src/index.js';
import {
  everyKindOpened,
  openedKinds,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import { EXPLAIN_SURFACE_READER } from '../../packages/canonical-model/src/source-explain-schema.js';
import { historyRelease } from '../helpers/change-history-fixture.js';
import {
  AUTHORED,
  CARRIED,
  field,
  list as listOf,
  PRESSED,
  records,
  TYPES,
} from '../helpers/what-changed-design.js';
import {
  sentForm,
  sourceReportPatch,
} from '../helpers/source-report-designs.js';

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
  assert.equal(
    of(limit({ more: [{ per: 'kg', amount: '100' }] }), '1200', '1000'),
    'over',
    'a unit written small has no limit',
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

test('a figure rounded in its last place is no missing cause, and a missing one is told', () => {
  const third = '0.333333333333333333';
  const thirds = (rest: string) =>
    explainLine(
      { now: '1', before: '0' },
      [
        found({
          parts: [
            { keys: ['Weir'], now: third, before: '0' },
            { keys: ['Moss'], now: third, before: '0' },
          ],
          rest: { causes: 1, change: rest },
          moved: '1',
        }),
      ],
      false,
    ).kind;
  assert.equal(thirds(third), 'causes');
  assert.equal(thirds('0.333333333333333331'), 'doNotAddUp');
  // Of figures with fewer places nothing is rounded.
  assert.equal(
    explainLine(
      { now: '1.00', before: '0' },
      [
        found({
          parts: [{ keys: ['Weir'], now: '0.999999999999999', before: '0' }],
          rest: { causes: 0, change: '0' },
          moved: '1',
        }),
      ],
      false,
    ).kind,
    'doNotAddUp',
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
  assert.match(
    says({
      limits: [
        limit({
          more: [
            { per: 'KG', amount: '1' },
            { per: 'kg', amount: '2' },
          ],
        }),
      ],
    })!,
    /has one limit/u,
  );
  // A stored report asks the same before anything is read for it.
  const stored = {
    sourceId: SOURCE.sourceId,
    rows: { kind: 'by', columns: [{ columnId: c('note') }] },
    figures: report.figures,
  } as unknown as SourceReportChoices;
  const idle = (tried: string) =>
    explainIdle(SOURCE, { ...explain, try: [tried] }, stored);
  assert.equal(idle(c('boat')), null);
  assert.match(idle(c('gone'))!, /no longer has/u);
});

const THEIRS: EngineSourceDeclaration = {
  ...SOURCE,
  sourceId: 'tide.quay:source.sale',
  label: 'Sales',
  columns: SOURCE.columns.filter(({ columnId }) => columnId !== c('note')),
};
test('beside a second list a cause needs its fellow there', () => {
  const met = meetingCauses(SOURCE, THEIRS, []);
  assert.deepEqual(
    met.map(({ columnId, on }) => [columnId, on.columnId]),
    [
      [c('boat'), c('boat')],
      [c('how'), c('how')],
    ],
    'a column with no fellow was offered',
  );
  const explain = {
    limits: [limit({ percent: '10' })],
    try: [c('boat')],
    most: 3,
  };
  const report = {
    rows: [c('note')],
    figures: [{ columnId: c('weight'), show: 'net' as const }],
    twoColumns: true,
    against: false,
    theirs: THEIRS,
  };
  assert.equal(
    explainProblem(
      SOURCE,
      { ...explain, on: [{ columnId: c('boat') }] },
      report,
    ),
    null,
  );
  assert.ok(explainProblem(SOURCE, explain, report), 'no fellow was named');
  assert.ok(
    explainProblem(
      SOURCE,
      { ...explain, on: [{ columnId: c('day') }] },
      report,
    ),
    'a name met a day',
  );
  assert.deepEqual(
    causesMeet(
      { explain: { ...explain, on: [{ columnId: c('boat') }] } },
      SOURCE,
      THEIRS,
    ).map(({ ours, theirs }) => [new Set(ours), new Set(theirs)]),
    [[new Set([c('boat')]), new Set([c('boat')])]],
  );
});

const figure = (columnId: string, label: string) => ({
  columnId,
  show: 'net' as const,
  label,
});
test('which lines are over, and what has no limit is said', () => {
  const amounts = [
    { per: 'KG', now: '1960.74', before: '1200.00' },
    { per: 'LB', now: '9', before: '1' },
  ];
  const { over, said } = linesOver(
    {
      limits: [limit({ more: [{ per: 'KG', amount: '500' }] })],
      try: [c('boat')],
      most: 3,
    },
    [figure(c('weight'), 'Landed'), figure(c('other'), 'Sold')],
    [
      {
        part: 0,
        row: 4,
        keys: ['x'],
        turned: false,
        figures: [
          { amounts, unknown: 2 },
          { amounts, unknown: 0 },
        ],
      },
      // Nothing is told of a figure that is kept from the reader.
      { part: 0, row: 5, keys: ['y'], turned: false, figures: [null, null] },
    ],
  );
  assert.deepEqual(
    over.map(({ row, figure: at, per, unknown }) => [row, at, per, unknown]),
    [[4, 0, 'KG', 2]],
  );
  assert.equal(said.length, 2);
  assert.match(said[0]!, /“Sold” has no limit/u);
  assert.match(said[1]!, /“Landed” has no limit in LB/u);
  const both = linesOver(
    {
      limits: [limit({ more: [{ per: 'kg', amount: '500' }], percent: '1' })],
      try: [c('boat')],
      most: 3,
    },
    [figure(c('weight'), 'Landed')],
    [
      {
        part: 0,
        row: 4,
        keys: ['x'],
        turned: false,
        figures: [{ amounts, unknown: 0 }],
      },
    ],
  );
  assert.deepEqual(
    both.over.map(({ per }) => per),
    ['KG', 'LB'],
  );
  assert.deepEqual(both.said, [
    '“Landed” has no amount as its limit in LB, so there its percent decides alone.',
  ]);
});

test('of columns that go together one that is kept leaves nothing; of those to try the others stay', () => {
  const limits = [limit({ percent: '1' })];
  const two = [c('boat'), c('how')];
  const kept = (id: string) => id === c('how');
  assert.deepEqual(askedCauses({ limits, by: two, most: 3 }, kept), {
    passedOver: true,
    asked: [],
  });
  assert.deepEqual(askedCauses({ limits, try: two, most: 3 }, kept), {
    passedOver: true,
    asked: [0],
  });
});

test('the sentence of a line', () => {
  const says = { change: '-20.00', percent: '-10.0', per: 'KG', unknown: 1 };
  assert.equal(
    changeWords(says),
    '20.00 KG less, 10.0 %; 1 row has no figure and is in no part',
  );
  assert.equal(
    changeWords({ change: '5', percent: null, per: null, unknown: 0 }),
    '5 more, no percent, because the other column comes to 0',
  );
});

test('the form gives back what it was drawn with, and says what is missing', () => {
  const target = {
    label: 'Landings',
    source: { listSurfaceId: 'tide.pool:surface.list' },
  } as unknown as SourceReportHost;
  const choices: SourceReportChoices = {
    sourceId: SOURCE.sourceId,
    rows: { kind: 'by', columns: [{ columnId: c('note') }] },
    figures: [figure(c('weight'), 'Landed')],
    compare: 'yearBefore',
    explain: {
      limits: [
        limit({ more: [{ per: 'KG', amount: '500.50' }], percent: '2.5' }),
      ],
      try: [c('boat'), c('how')],
      most: 4,
    },
  } as unknown as SourceReportChoices;
  const drawn = sentForm(
    sourceReportEditor(target, SOURCE, { label: 'Any', choices }),
  );
  const back = (more: Record<string, string> = {}) =>
    sourceReportChoices(SOURCE, { ...drawn, ...more });
  assert.deepEqual(back().explain, choices.explain);
  assert.deepEqual(back({ causes: 'by' }).explain, {
    limits: choices.explain!.limits,
    by: [c('boat'), c('how')],
    most: 4,
  });
  assert.throws(() => back({ 'limit0.more': '500' }), /as in 500 CAD/u);
  assert.throws(
    () => back({ 'limit0.more': '', 'limit0.percent': '' }),
    /at least one figure how much/u,
  );
  assert.throws(
    () => back({ 'cause0.column': '', 'cause1.column': '' }),
    /at least one column/u,
  );
  const without = Object.entries(drawn).filter(([name]) => name !== 'explain');
  assert.equal(
    sourceReportChoices(SOURCE, Object.fromEntries(without)).explain,
    undefined,
  );
});

test('a release whose report says what changed asks for its own reader', () => {
  const floor = (report: typeof PRESSED) =>
    parseCompiledApplication(
      historyRelease([...TYPES, report]),
    ).application.compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
    )!.requiredRuntimeCapability.minimumVersion;
  const silent = sourceReportPatch(
    AUTHORED,
    listOf('pressing'),
    { reads: records('pressing') },
    { label: 'Pressed', 'by0.column': field('pressing_cellar') },
  );
  assert.equal(floor(PRESSED), EXPLAIN_SURFACE_READER);
  assert.equal(floor(CARRIED), EXPLAIN_SURFACE_READER);
  assert.ok(floor(silent) < EXPLAIN_SURFACE_READER);
});

test('“say what changed” does not open together with reports over sources', () => {
  // The report as if what reads a source had been opened: its name is no longer
  // a part that waits.
  const opened = (report: typeof PRESSED) =>
    everyKindOpened(
      JSON.parse(
        JSON.stringify(report).replaceAll('"sourceId"', '"openedSource"'),
      ) as never,
      openedKinds(['addReportRevision']),
    );
  const silent = sourceReportPatch(
    AUTHORED,
    listOf('pressing'),
    { reads: records('pressing') },
    { label: 'Pressed', 'by0.column': field('pressing_cellar') },
  );
  assert.equal(
    opened(silent),
    true,
    'the report itself is held by another line',
  );
  assert.equal(opened(PRESSED), false, 'it opens with reports over sources');
  assert.equal(opened(CARRIED), false, 'it opens with reports of two lists');
});
