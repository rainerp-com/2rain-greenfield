/**
 * PARTS-2, reads, without a database: how a part of some companies is asked for,
 * and the one door in front of every reader of an engine. All names are made up.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  engineSourceReader,
  registerEngineSourceReader,
  type EngineSourceReader,
} from '../../packages/postgres-provider/src/engine-source-reads.js';
import {
  bindParts,
  boxesAway,
  companiesWith,
  isAway,
  partsSeen,
  readIsAway,
  samePartsAs,
  withoutThePart,
  withoutWords,
  type PartsOfRequest,
} from '../../packages/runtime/src/part-reads.js';

const [A, B, C] = ['a', 'b', 'c'].map(
  (one) => `${one.repeat(8)}-0000-4000-8000-000000000001`,
) as [string, string, string];
const mending = {
  partId: 'made.up:part.mending',
  label: 'Mending',
  reads: ['made.up:query.jobs', 'made.up:source.jobs', 'made.up:figure.late'],
  pages: ['made.up:surface.jobs'],
  boxes: ['made.up:field.glue'],
};
const lending = {
  ...mending,
  partId: 'made.up:part.lending',
  label: 'Lending',
  reads: ['made.up:query.loans', 'made.up:query.jobs'],
  pages: [],
  boxes: ['made.up:field.glue', 'made.up:relation.lent_to'],
};
const of = (
  rows: readonly (readonly [string, { readonly partId: string }, string])[],
  mine: readonly string[] | null = null,
  queries?: unknown,
) => {
  const view = {};
  bindParts(
    view,
    {
      things: [mending, lending],
      seen: '7',
      rows: rows.map(([company, part, state]) => ({
        company,
        part: part.partId,
        state,
      })),
      mine,
    } satisfies PartsOfRequest,
    queries,
  );
  return view;
};

test('what is of no such part is asked of nobody', () => {
  const none = {};
  bindParts(none, undefined);
  bindParts(none, { things: [], seen: '1', rows: [], mine: null });
  assert.equal(companiesWith(none, 'reads', 'made.up:query.jobs', [A]), null);
  assert.equal(isAway(none, 'reads', 'made.up:query.jobs'), false);
  assert.equal(boxesAway(none, [A]).size, 0);
  assert.equal(partsSeen(none), '');
  const view = of([]);
  assert.equal(companiesWith(view, 'reads', 'made.up:query.other', [A]), null);
});

test('no row, a state that nobody knows and another company are away', () => {
  const view = of([
    [A.toUpperCase(), mending, 'there'],
    [B, mending, 'soon'],
  ]);
  assert.deepEqual(
    companiesWith(view, 'reads', 'made.up:source.jobs', [A, B, C]),
    [A],
  );
  assert.equal(isAway(view, 'pages', 'made.up:surface.jobs', [B]), true);
  assert.equal(isAway(view, 'pages', 'made.up:surface.jobs', [A]), false);
  // A thing of two parts is there with one of them.
  const either = of([[B, lending, 'ending']]);
  assert.equal(isAway(either, 'reads', 'made.up:query.jobs', [B]), false);
  assert.equal(isAway(either, 'reads', 'made.up:source.jobs', [B]), true);
});

test('what all companies share is there where one of theirs has it', () => {
  const rows = [[A, mending, 'there']] as const;
  const box = 'made.up:field.glue';
  assert.equal(isAway(of(rows), 'boxes', box), false);
  assert.equal(isAway(of(rows, [A, B]), 'boxes', box), false);
  assert.equal(isAway(of(rows, [B]), 'boxes', box), true);
  assert.equal(isAway(of(rows, []), 'boxes', box), true);
  assert.equal(boxesAway(of(rows, [A, B]), []).has(box), false);
  assert.equal(boxesAway(of(rows, [B]), []).has(box), true);
  assert.equal(boxesAway(of(rows, [A, B]), [A, B]).has(box), true);
});

test('a total is there where all that it adds up is', () => {
  const queries = {
    queries: [
      {
        derivedTotals: [
          {
            fieldId: 'made.up:field.twice',
            of: { fieldId: 'made.up:field.loans' },
          },
        ],
        rollups: [
          {
            fieldId: 'made.up:field.loans',
            lineQueryId: 'made.up:query.loans',
          },
          {
            fieldId: 'made.up:field.others',
            lineQueryId: 'made.up:query.other',
          },
        ],
      },
    ],
  };
  const view = of([[A, lending, 'there']], null, queries);
  assert.deepEqual([...boxesAway(view, [A])], []);
  assert.deepEqual(boxesAway(view, [A, B]), boxesAway(view, [B]));
  assert.deepEqual([...boxesAway(view, [B])].sort(), [
    'made.up:field.glue',
    'made.up:field.loans',
    'made.up:field.twice',
    'made.up:relation.lent_to',
  ]);
});

test('the wall asks of the query and the companies that a question names', () => {
  const view = of([[A, mending, 'there']]);
  const ask = (more: object, kind = 'registeredSemanticQueryPolicyInput') =>
    readIsAway(view, { kind, queryId: 'made.up:query.jobs', ...more });
  assert.equal(ask({ arguments: { legalEntityId: A } }), false);
  assert.equal(ask({ arguments: { legalEntityId: B } }), true);
  assert.equal(
    ask({ arguments: { 'made.up:parameter.jobs_legal_entity_scope': [B] } }),
    true,
  );
  assert.equal(ask({ arguments: {} }), false);
  assert.equal(
    ask({ arguments: { legalEntityId: B } }, 'semanticQueryPolicyInput'),
    false,
  );
  assert.equal(
    readIsAway(view, { operationId: 'x', arguments: { legalEntityId: B } }),
    false,
  );
  const other = {};
  samePartsAs(view, other);
  assert.equal(partsSeen(other), '7');
});

test('a page over several companies says which of theirs has it not', () => {
  const view = of([[A, mending, 'there']], [A, B]);
  assert.deepEqual(
    withoutThePart(view, 'reads', 'made.up:source.jobs', [A, B, C]),
    { part: 'Mending', companies: [B] },
  );
  assert.equal(
    withoutThePart(view, 'reads', 'made.up:source.jobs', [B, C]),
    null,
  );
  assert.equal(
    withoutWords(['Harbour Kites', 'Tidewater'], 'Mending'),
    'Harbour Kites and Tidewater do not have Mending.',
  );
});

test('the door: no reader is asked for a company that has it not', async () => {
  const provider = 'made.up';
  const [source, figure] = ['made.up:source.jobs', 'made.up:figure.late'];
  const heard: string[] = [];
  const rows = { kind: 'rows' as const, rows: [] };
  const many = (at: { companies: readonly { company: string }[] }) => {
    heard.push(at.companies.map(({ company }) => company).join(' '));
    return Promise.resolve(rows);
  };
  const one =
    <T>(answer: T) =>
    (at: { company: string | null }) => {
      heard.push(at.company ?? 'none');
      return Promise.resolve(answer);
    };
  registerEngineSourceReader({
    provider,
    recordSources: [source],
    source: many,
    figure: many,
    prepare: one(rows),
    count: one(3),
    tells: one([]),
    mayFigure: one(true),
    shown: one(new Map([['x', {}]])),
    shownFigure: one(new Map([['x', {}]])),
    answer: one({ lines: [true] }),
    record: (_at: unknown, wants: (...ids: string[]) => boolean) => {
      heard.push(wants(source) ? 'wanted' : 'not wanted');
      return Promise.resolve([
        { source, state: 'told', columns: [], rows: [], say: [] },
      ]);
    },
  } as unknown as EngineSourceReader);
  const door = engineSourceReader(provider);
  const view = of([[A, mending, 'there']]);
  const all = async (...companies: string[]) => {
    heard.length = 0;
    const at = {
      view,
      company: companies[0]!,
      companies: companies.map((company) => ({ company, day: '', zone: '' })),
    } as never;
    const ask = {
      view,
      company: companies[0]!,
      sourceId: source,
      partIds: [],
    } as never;
    return [
      await door.source!(at, source, []),
      await door.figure!(at, figure),
      await door.prepare!(ask),
      await door.count!(ask, 'x'),
      await door.tells!(at, source),
      await door.mayFigure!(at, figure),
      (await door.shown!(at, source, [])).size,
      (await door.shownFigure!(at, figure, [])).size,
      await door.answer!(at, source, { once: {}, lines: [{}], zone: '' }),
      (await door.record!(at, (...ids) => ids.length > 0)).length,
    ];
  };
  const refused = { kind: 'refused' };
  assert.deepEqual(await all(B), [
    refused,
    refused,
    refused,
    null,
    null,
    false,
    0,
    0,
    { lines: [null] },
    0,
  ]);
  assert.deepEqual(
    heard,
    ['not wanted'],
    'an engine was asked for the other one',
  );
  assert.deepEqual(await all(A, B), [
    rows,
    rows,
    rows,
    3,
    [],
    true,
    1,
    1,
    { lines: [true] },
    1,
  ]);
  assert.ok(!heard.some((one) => one.includes(B)), heard.join('\n'));
});

test('both parts must be in the same company, either part can stand alone', () => {
  const box = 'made.up:field.glue';
  for (const how of ['and', 'or'] as const) {
    const view = {};
    const things = [
      { ...mending, sharedBoxes: { [box]: { [how]: lending.partId } } },
      { ...lending, sharedBoxes: { [box]: { [how]: mending.partId } } },
    ];
    const parts = {
      things,
      seen: '9',
      mine: [A, B],
      rows: [
        { company: A, part: mending.partId, state: 'there' },
        { company: B, part: lending.partId, state: 'there' },
        { company: C, part: mending.partId, state: 'there' },
        { company: C, part: lending.partId, state: 'there' },
      ],
    };
    bindParts(view, parts);
    assert.deepEqual(
      companiesWith(view, 'boxes', box, [A, B, C]),
      how === 'and' ? [C] : [A, B, C],
      'a field needs its parts in one company',
    );
    assert.equal(isAway(view, 'boxes', box), how === 'and');
    const old = {};
    bindParts(old, { ...parts, things: things.slice(0, 1) });
    assert.equal(isAway(old, 'boxes', box, [B]), how === 'and');
    assert.throws(
      () => bindParts({}, { ...parts, things: [things[0]!, lending] }),
      /two parts of this box do not agree/u,
    );
  }
});

test('an empty ending goes off the page without taking a press away', () => {
  const view = {};
  bindParts(view, {
    things: [lending],
    seen: '12',
    mine: null,
    rows: [
      { part: lending.partId, company: A, state: 'ending', open: false },
      { part: lending.partId, company: B, state: 'ending', open: true },
      { part: lending.partId, company: C, state: 'ending' },
    ],
  });
  assert.equal(
    isAway(view, 'reads', lending.reads[0]!, [A]),
    true,
    'a page kept an ending with nothing open',
  );
  assert.equal(isAway(view, 'reads', lending.reads[0]!, [B]), false);
  assert.equal(isAway(view, 'reads', lending.reads[0]!, [C]), false);
});
