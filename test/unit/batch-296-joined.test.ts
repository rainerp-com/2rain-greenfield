/**
 * BATCH-296: what two pieces of this batch meet with for the first time. A list of
 * several companies together (TOGETHER-1) is asked in each company by itself; what the
 * assistant kept of an old answer (BOOKS-PROOF-1) and a report of two lists
 * (REPORT-TWO-1) ask in one. The sources are made up here.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  EngineSourceIndex,
  sourcesBeside,
  type ProvidedSource,
} from '../../packages/canonical-model/src/engine-sources.js';
import { TOGETHER_PROVIDER } from '../../packages/canonical-model/src/together-sources.js';
import { sourceReportMisfit } from '../../packages/canonical-model/src/source-report.js';
import {
  lookedUp,
  seesWhole,
  workedOutFrom,
  type SourceAnswerHost,
} from '../../packages/runtime/src/sources-answer.js';

const column = (local: string) => `made.up:column.${local}`;
const tides = (
  local: string,
  companies: ProvidedSource['companies'],
): ProvidedSource => ({
  provider: 'made.up',
  sourceId: `made.up:source.${local}`,
  label: local,
  row: 'one tide',
  speaksOf: 'now',
  companies,
  columns: [
    { columnId: column('bay'), label: 'Bay', value: { kind: 'text' } },
    {
      columnId: column('worth'),
      label: 'Worth',
      adds: true,
      value: { kind: 'money', currency: 'CAD' },
    },
  ],
  parts: [
    {
      partId: 'made.up:part.all',
      label: 'All',
      rests: { queryIds: ['made.up:query.bays'], fieldIds: [] },
    },
  ],
  order: [{ columnId: column('bay'), direction: 'ascending' }],
  limits: { rows: 100 },
});
const ONE = tides('ours', 'one');
const OTHER = tides('theirs', 'one');
const SEVERAL = tides('several', 'several');
const ALL = [ONE, OTHER, SEVERAL];
const sources = new EngineSourceIndex(
  {},
  () => ({ sources: new Map(ALL.map((of) => [of.sourceId, of])) }) as never,
);
const host = {
  sources,
  view: {
    engines: { sources: ALL },
    projections: { query: { payload: {} }, surface: { payload: {} } },
  },
} as unknown as SourceAnswerHost;

test('an old figure of several companies is told to nobody but who asked', async () => {
  const all = { own: new Map(), hidden: new Set() };
  const whole = async ({ sourceId }: ProvidedSource) =>
    (await seesWhole(host, () => Promise.resolve(all as never), sourceId))
      .whole;
  assert.equal(await whole(ONE), true);
  assert.equal(
    await whole(SEVERAL),
    false,
    'the right in one company told of the others',
  );
  const from = (of: ProvidedSource) =>
    workedOutFrom(lookedUp(host, of.sourceId)!);
  assert.ok(from(SEVERAL).includes('for who asks alone'));
  assert.ok(!from(ONE).includes('for who asks alone'));
});

test('a list of several companies stands beside no other list', () => {
  const beside = (ours: ProvidedSource, theirs: ProvidedSource) =>
    sourceReportMisfit(
      {
        sourceId: ours.sourceId,
        rows: { kind: 'by', columns: [{ columnId: column('bay') }] },
        figures: [{ columnId: column('worth'), label: 'Here', show: 'net' }],
        beside: {
          sourceId: theirs.sourceId,
          ours: 'Here',
          theirs: 'There',
          on: [{ columnId: column('bay') }],
          pairs: [{ columnId: column('worth'), label: 'There' }],
        },
      } as never,
      (id) => sources.of(id),
    );
  assert.equal(beside(ONE, OTHER), null);
  for (const [ours, theirs] of [
    [ONE, SEVERAL],
    [SEVERAL, ONE],
  ] as const)
    assert.match(
      beside(ours, theirs) ?? 'it goes together',
      /“several” is of several companies together/u,
    );
});

test('an engine that adds up another list is given none of several companies', () => {
  assert.ok(
    sourcesBeside({}, 'made.up').every(
      ({ companies, provider }) =>
        companies !== 'several' && provider !== TOGETHER_PROVIDER,
    ),
  );
});
