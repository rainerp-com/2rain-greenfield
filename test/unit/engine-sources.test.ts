import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  engineCatalogue,
  registerEngineSourceProvider,
  type EngineFigureDeclaration,
  type EngineSourceDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import { listConditionValues } from '../../packages/canonical-model/src/list-conditions.js';
import {
  idleColumns,
  sourceListProblem,
} from '../../packages/canonical-model/src/source-list.js';
import { customizationTargets } from '../../packages/customization/src/index.js';
import {
  engineSourceReader,
  registerEngineSourceReader,
} from '../../packages/postgres-provider/src/engine-source-reads.js';
import { authoredWith } from '../helpers/view-condition-fixture.js';

const rests = { queryIds: ['acme.test:query.kiln_list'], fieldIds: [] };
const figure: EngineFigureDeclaration = {
  figureId: 'acme.test:figure.kiln_left',
  ofTypeId: 'acme.test:entity.kiln',
  label: 'Left to pay',
  value: {
    kind: 'money',
    currency: { columnId: 'acme.test:figure.kiln_currency' },
  },
  beside: [
    {
      columnId: 'acme.test:figure.kiln_currency',
      label: 'Currency',
      value: { kind: 'text' },
    },
  ],
  rests,
  known: 'every',
  speaksOf: 'now',
  limits: { rows: 100 },
};
const source: EngineSourceDeclaration = {
  sourceId: 'acme.test:source.firings',
  label: 'Firings',
  row: 'One firing of a kiln.',
  columns: [
    {
      columnId: 'acme.test:column.kiln',
      label: 'Kiln',
      value: { kind: 'record', typeIds: ['acme.test:entity.kiln'] },
    },
    {
      columnId: 'acme.test:column.day',
      label: 'Day',
      value: { kind: 'date' },
    },
  ],
  standsFor: { columnId: 'acme.test:column.kiln' },
  parts: [{ partId: 'acme.test:part.firings', label: 'Firings', rests }],
  speaksOf: 'now',
  companies: 'one',
  narrowedBy: ['acme.test:column.kiln'],
  order: [{ columnId: 'acme.test:column.day', direction: 'ascending' }],
  limits: { rows: 100 },
};
/** What the one provider of this file declares, by the revision it is given. */
type Declared = {
  readonly figures?: readonly EngineFigureDeclaration[];
  readonly sources?: readonly EngineSourceDeclaration[];
};
let asked = 0;
registerEngineSourceProvider({
  provider: 'acme.test',
  figures: (revision) => {
    asked += 1;
    return (revision as Declared).figures ?? [];
  },
  sources: (revision) => (revision as Declared).sources ?? [],
});

test('a design without the part declares nothing; with it, each entry says who answers', () => {
  const none = engineCatalogue({});
  assert.equal(none.figures.size + none.sources.size, 0);
  const { figures, figuresOf, sources, problems } = engineCatalogue({
    figures: [figure],
    sources: [source],
  });
  assert.deepEqual(problems, []);
  assert.deepEqual(
    [...figures.values()],
    [{ ...figure, provider: 'acme.test' }],
  );
  assert.deepEqual(figuresOf.get('acme.test:entity.kiln'), [
    { ...figure, provider: 'acme.test' },
  ]);
  assert.equal(figuresOf.get('acme.test:entity.other'), undefined);
  assert.deepEqual(sources.get('acme.test:source.firings'), {
    ...source,
    provider: 'acme.test',
  });
});

test('entries stand in the order of their IDs, however an engine lists them', () => {
  const later = { ...figure, figureId: 'acme.test:figure.zz' };
  assert.deepEqual(
    [...engineCatalogue({ figures: [later, figure] }).figures.keys()],
    ['acme.test:figure.kiln_left', 'acme.test:figure.zz'],
  );
});

test('an entry that is not well formed is missing alone, and says why', () => {
  const said = (declared: Declared, why: RegExp) => {
    const other = { ...figure, figureId: 'acme.test:figure.sound' };
    const { figures, sources, problems } = engineCatalogue({
      figures: [other, ...(declared.figures ?? [])],
      sources: declared.sources ?? [],
    });
    assert.equal(problems.length, 1);
    assert.match(problems[0]!, why);
    assert.ok(figures.has('acme.test:figure.sound'), 'the others stand');
    assert.equal(sources.size, 0);
  };
  said(
    { figures: [{ ...figure, rests: { queryIds: [], fieldIds: [] } }] },
    /rests on no right/u,
  );
  said({ figures: [{ ...figure, limits: { rows: 0 } }] }, /has no limit/u);
  said(
    { figures: [{ ...figure, beside: [] }] },
    /goes with a text column that is not there/u,
  );
  said({ figures: [figure, figure] }, /declared twice/u);
  said({ sources: [{ ...source, parts: [] }] }, /rests on no right/u);
  const none = { columnId: 'acme.test:column.none' };
  said(
    {
      sources: [{ ...source, standsFor: { columnId: 'acme.test:column.day' } }],
    },
    /stands for a record that no column names/u,
  );
  said(
    { sources: [{ ...source, order: [{ ...none, direction: 'ascending' }] }] },
    /ordered by a column it does not have/u,
  );
  said(
    { sources: [{ ...source, narrowedBy: [none.columnId] }] },
    /narrowed or held together by a column it does not have/u,
  );
  said(
    {
      sources: [
        {
          ...source,
          columns: source.columns.map((column) => ({
            ...column,
            known: 'shown' as const,
          })),
        },
      ],
    },
    /known for one page only/u,
  );
});

test('a change asks each engine once, however many views and fields it has', () => {
  const VIEWS = 8;
  const TYPES = 100;
  const plain = authoredWith(false);
  const entities = Array.from({ length: TYPES }, (_, n) => ({
    entityId: `acme.test:entity.t${String(n)}`,
  }));
  asked = 0;
  const catalogue = engineCatalogue(plain);
  for (const { entityId } of entities)
    for (let view = 0; view < VIEWS; view += 1)
      listConditionValues(plain as never, entityId, [], catalogue);
  assert.equal(asked, 1, 'the design was walked once for each view');
  // What Customize offers for every list of a real design.
  asked = 0;
  customizationTargets(plain as never);
  assert.ok(asked <= 1, `asked ${String(asked)} times for one design`);
});

test('one provider and one reader a key; a declaration nobody reads is an error', () => {
  assert.throws(
    () => registerEngineSourceProvider({ provider: 'acme.test' }),
    /registered twice/u,
  );
  assert.throws(() => engineSourceReader('acme.test'), /has no reader/u);
  const reader = { provider: 'acme.test' };
  registerEngineSourceReader(reader);
  registerEngineSourceReader(reader);
  // Given out behind the one door (PARTS-2), with what it has and no more.
  assert.deepEqual(engineSourceReader('acme.test'), reader);
  assert.throws(
    () => registerEngineSourceReader({ provider: 'acme.test' }),
    /registered twice/u,
  );
});

test('the halves of one engine may be registered apart, none in the place of another', async () => {
  const key = 'acme.halves';
  const source = async () => ({ kind: 'rows' as const, rows: [] });
  const figure = async () => ({ kind: 'tooMany' as const });
  registerEngineSourceReader({ provider: key, source });
  registerEngineSourceReader({ provider: key, figure });
  const whole = engineSourceReader(key);
  const at = { view: {}, companies: [] } as never;
  assert.deepEqual(await whole.source!(at, 'x', []), await source());
  assert.deepEqual(await whole.figure!(at, 'x'), await figure());
  assert.equal(engineSourceReader(key), whole);
  assert.throws(
    () => registerEngineSourceReader({ provider: key, source }),
    /registered twice/u,
  );
});

test('a source or a column that has gone leaves its own list idle, never the design refused', () => {
  const list = {
    schemaVersion: 'v6',
    source: { sourceId: source.sourceId },
    pageSize: 25,
    defaultSort: [],
    filters: [],
    views: [],
    columns: [
      {
        columnId: 'acme.test:column.day',
        field: 'acme.test:column.day',
        label: 'Day',
        priority: 0,
        role: 'title',
        format: 'date',
      },
      {
        columnId: 'acme.test:column.was_there',
        field: 'acme.test:column.was_there',
        label: 'Heat',
        priority: 1,
        sortable: true,
      },
    ],
  } as never;
  // The design is asked by itself; what is declared today is asked when it is
  // read, and only what can still be filled is shown.
  assert.equal(sourceListProblem(list), null);
  assert.deepEqual(idleColumns(list, source.columns), [
    'acme.test:column.was_there',
  ]);
  assert.deepEqual(idleColumns(list, []), [
    'acme.test:column.day',
    'acme.test:column.was_there',
  ]);
  const wrong = structuredClone(list) as { columns: { format?: string }[] };
  delete wrong.columns[0]!.format;
  assert.deepEqual(idleColumns(wrong as never, source.columns), [
    'acme.test:column.day',
    'acme.test:column.was_there',
  ]);
  const untitled = structuredClone(list) as { columns: { role: string }[] };
  untitled.columns[0]!.role = 'value';
  assert.match(
    sourceListProblem(untitled as never)!.rule,
    /one column that names its rows/u,
  );
});

test('a source that grows for good goes back so many days, by a day it has', () => {
  const problemsWith = (days: number, most: number, columnId: string) =>
    engineCatalogue({
      sources: [{ ...source, reaches: { column: { columnId }, days, most } }],
    }).problems.length;
  const day = 'acme.test:column.day';
  assert.equal(problemsWith(92, 3_660, day), 0);
  for (const [days, most] of [
    [0, 92],
    [93, 92],
    [92, 3_661],
    [1.5, 92],
  ] as const)
    assert.equal(problemsWith(days, most, day), 1);
  assert.equal(problemsWith(92, 92, 'acme.test:column.kiln'), 1);
  assert.equal(problemsWith(92, 92, 'acme.test:column.gone'), 1);
});
