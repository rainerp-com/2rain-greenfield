import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  engineFigures,
  engineFiguresOf,
  engineSources,
  registerEngineSourceProvider,
  type EngineFigureDeclaration,
  type EngineSourceDeclaration,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  engineSourceReader,
  registerEngineSourceReader,
} from '../../packages/postgres-provider/src/engine-source-reads.js';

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
  order: [{ columnId: 'acme.test:column.day', direction: 'ascending' }],
  limits: { rows: 100 },
};
/** What the one provider of this file declares, by the revision it is given. */
type Declared = {
  readonly figures?: readonly EngineFigureDeclaration[];
  readonly sources?: readonly EngineSourceDeclaration[];
};
registerEngineSourceProvider({
  provider: 'acme.test',
  figures: (revision) => (revision as Declared).figures ?? [],
  sources: (revision) => (revision as Declared).sources ?? [],
});

test('a revision without the part declares nothing; with it, each entry says who answers', () => {
  assert.deepEqual(engineFigures({}), []);
  assert.deepEqual(engineSources({}), []);
  assert.deepEqual(engineFigures({ figures: [figure] }), [
    { ...figure, provider: 'acme.test' },
  ]);
  assert.deepEqual(
    engineFiguresOf({ figures: [figure] }, 'acme.test:entity.other'),
    [],
  );
  assert.deepEqual(engineSources({ sources: [source] }), [
    { ...source, provider: 'acme.test' },
  ]);
});

test('entries stand in the order of their IDs, however an engine lists them', () => {
  const later = { ...figure, figureId: 'acme.test:figure.zz' };
  assert.deepEqual(
    engineFigures({ figures: [later, figure] }).map((one) => one.figureId),
    ['acme.test:figure.kiln_left', 'acme.test:figure.zz'],
  );
});

test('an entry that rests on no right, has no limit or no currency is refused', () => {
  const refused = (declared: Declared, why: RegExp) => {
    assert.throws(() => {
      engineFigures(declared);
      engineSources(declared);
    }, why);
  };
  refused(
    {
      figures: [{ ...figure, rests: { queryIds: [], fieldIds: [] } }],
    },
    /rests on no right/u,
  );
  refused({ figures: [{ ...figure, limits: { rows: 0 } }] }, /has no limit/u);
  refused(
    { figures: [{ ...figure, beside: [] }] },
    /goes with a text column that is not there/u,
  );
  refused({ figures: [figure, figure] }, /declared twice/u);
  refused({ sources: [{ ...source, parts: [] }] }, /rests on no right/u);
  refused(
    {
      sources: [{ ...source, standsFor: { columnId: 'acme.test:column.day' } }],
    },
    /stands for a record that no column names/u,
  );
  refused(
    {
      sources: [
        {
          ...source,
          order: [
            { columnId: 'acme.test:column.none', direction: 'ascending' },
          ],
        },
      ],
    },
    /ordered by a column it does not have/u,
  );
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
  assert.equal(engineSourceReader('acme.test'), reader);
  assert.throws(
    () => registerEngineSourceReader({ provider: 'acme.test' }),
    /registered twice/u,
  );
});
