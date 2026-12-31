/**
 * CODE-READ-1: an engine that only the test registers, for a trade no code
 * names: what each firing of a kiln burnt, and how hot a kiln is now. It rests
 * on the kilns' own list, and its cost on a field of the skiffs that a role may
 * be kept from.
 */
import assert from 'node:assert/strict';

import {
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
  type LogicBlockDefinition,
} from '../../packages/canonical-model/src/index.js';
import { registerEngineSourceReader } from '../../packages/postgres-provider/src/engine-source-reads.js';
import { compiledQuery, KILN, SKIFF } from './company-query-fixture.js';
import { entity, field } from './role-reads-fixture.js';

const P = 'acme.pottery';
export const FIRINGS = `${P}:source.firings`;
/** The same firings, whose unit, or whose kiln's name, rests on a field a role
 * may be kept from: there only for a design that reads them. */
const KEPT = {
  unit: `${P}:source.firings_unit_kept`,
  title: `${P}:source.firings_name_kept`,
};
export const HEAT = `${P}:figure.heat`;
const C = {
  kiln: `${P}:column.kiln`,
  title: `${P}:column.kiln_name`,
  day: `${P}:column.day`,
  wood: `${P}:column.wood`,
  unit: `${P}:column.unit`,
  cost: `${P}:column.cost`,
};
const rests = {
  queryIds: [`northstar.app:query.${KILN}_list`],
  fieldIds: [field(`${KILN}_last_fired`)],
};

const worthRests = {
  rests: { queryIds: [], fieldIds: [field(`${SKIFF}_worth`)] },
};
const firingsSource = (
  sourceId: string,
  kept?: 'unit' | 'title',
): EngineSourceDeclaration => ({
  sourceId,
  label: 'Firings',
  row: 'One firing of a kiln.',
  columns: [
    {
      columnId: C.kiln,
      label: 'Kiln',
      value: {
        kind: 'record',
        typeIds: [entity(KILN)],
        title: { columnId: C.title },
      },
    },
    {
      columnId: C.title,
      label: 'Kiln',
      value: { kind: 'text' },
      ...(kept === 'title' && worthRests),
    },
    { columnId: C.day, label: 'Day', value: { kind: 'date' } },
    {
      columnId: C.wood,
      label: 'Wood',
      value: { kind: 'quantity', unit: { columnId: C.unit } },
    },
    {
      columnId: C.unit,
      label: 'Unit',
      value: { kind: 'text' },
      ...(kept === 'unit' && worthRests),
    },
    {
      columnId: C.cost,
      label: 'Cost',
      value: { kind: 'money', currency: 'CAD' },
      rests: {
        queryIds: [],
        fieldIds: [field(`${SKIFF}_worth`)],
      },
    },
  ],
  standsFor: { columnId: C.kiln },
  parts: [{ partId: `${P}:part.all`, label: 'Firings', rests }],
  speaksOf: 'now',
  companies: 'one',
  order: [{ columnId: C.day, direction: 'ascending' }],
  limits: { rows: 100 },
});

/** What the engine knows, by the kiln: set by the test. */
export const firings: {
  kiln: string;
  name: string;
  wood: string;
  heat: string;
}[] = [];

registerEngineSourceProvider({
  provider: P,
  sources: (revision) => {
    const { entities = [], logicBlocks = [] } = revision as {
      entities?: readonly { entityId: string }[];
      logicBlocks?: readonly unknown[];
    };
    if (!entities.some(({ entityId }) => entityId === entity(KILN))) return [];
    const named = JSON.stringify(logicBlocks);
    return [
      firingsSource(FIRINGS),
      ...(['unit', 'title'] as const)
        .filter((kept) => named.includes(KEPT[kept]))
        .map((kept) => firingsSource(KEPT[kept], kept)),
    ];
  },
  figures: (revision) =>
    (revision as { entities?: readonly { entityId: string }[] }).entities?.some(
      ({ entityId }) => entityId === entity(KILN),
    )
      ? [
          {
            figureId: HEAT,
            ofTypeId: entity(KILN),
            label: 'Heat now',
            value: { kind: 'count', unit: 'degrees' },
            rests,
            known: 'every',
            speaksOf: 'now',
            limits: { rows: 100 },
          },
        ]
      : [],
});
/** How long the engine takes for its rows. */
export const slowness = { ms: 0 };
registerEngineSourceReader({
  provider: P,
  // As the engines of the platform do: what it is asked is found in the view.
  source: async (at, sourceId) => {
    if (!at.view.engines?.sources.some((one) => one.sourceId === sourceId))
      return { kind: 'rows', rows: [] };
    await new Promise((done) => setTimeout(done, slowness.ms));
    return {
      kind: 'rows',
      rows: firings.map(({ kiln, name, wood }, n) => ({
        rowId: String(n),
        values: {
          [C.kiln]: `${entity(KILN)} ${kiln}`,
          [C.title]: name,
          [C.day]: at.companies[0]!.day,
          [C.wood]: wood,
          [C.unit]: 'cord',
          [C.cost]: '12.50',
        },
      })),
    };
  },
  figure: (at, figureId, recordIds) => {
    const { ofTypeId } = at.view.engines!.figures.find(
      (one) => one.figureId === figureId,
    )!;
    assert.equal(ofTypeId, entity(KILN));
    return Promise.resolve({
      kind: 'rows',
      rows: firings
        .filter(({ kiln }) => !recordIds || recordIds.includes(kiln))
        .map(({ kiln, heat }) => ({ rowId: kiln, values: { [HEAT]: heat } })),
    });
  },
});

/** "How much wood did each kiln take, and how hot is it?" */
export const woodByKiln = (
  withCost = false,
  kept?: 'unit' | 'title',
): LogicBlockDefinition =>
  compiledQuery({
    logicBlockId: kept
      ? `wood-${kept}-kept`
      : withCost
        ? 'wood-and-cost'
        : 'wood-by-kiln',
    label: 'Wood by kiln',
    description: 'Adds up the wood of the firings of each kiln.',
    inputs: [
      {
        key: 'firings',
        label: 'Firings',
        type: 'rows',
        columns: [
          { key: 'kiln', label: 'Kiln', type: 'text' },
          { key: 'wood', label: 'Wood', type: 'integer' },
          { key: 'unit', label: 'Unit', type: 'text' },
          ...(withCost
            ? [{ key: 'cost', label: 'Cost', type: 'integer' }]
            : []),
        ],
      },
      {
        key: 'kilns',
        label: 'Kilns',
        type: 'rows',
        columns: [
          { key: 'id', label: 'Kiln', type: 'text' },
          { key: 'heat', label: 'Heat', type: 'integer', optional: true },
        ],
      },
    ],
    outputs: [
      {
        key: 'taken',
        label: 'Taken',
        type: 'rows',
        columns: [
          { key: 'kiln', label: 'Kiln', type: 'text' },
          { key: 'wood', label: 'Wood', type: 'integer' },
          { key: 'unit', label: 'Unit', type: 'text' },
          { key: 'heat', label: 'Heat', type: 'integer', optional: true },
        ],
      },
    ],
    body: [
      'const taken = input.kilns.flatMap(({ id, heat }) => {',
      '  const mine = input.firings.filter(({ kiln }) => kiln === id);',
      "  return mine.length ? [{ kiln: id, wood: mine.reduce((all, { wood }) => all + wood, 0), unit: mine[0]?.unit ?? '', heat }] : [];",
      '});',
      'return { taken };',
    ].join('\n'),
    examples: [
      {
        label: 'Nothing burnt',
        input: { firings: [], kilns: [{ id: 'a', heat: null }] },
        output: { taken: [] },
      },
    ],
    looksUp: {
      reads: [
        {
          port: 'firings',
          from: { kind: 'source', sourceId: kept ? KEPT[kept] : FIRINGS },
          columns: [
            { key: 'kiln', of: C.kiln },
            { key: 'wood', of: C.wood, decimals: 2 },
            { key: 'unit', of: C.wood, as: 'unit' },
            ...(withCost ? [{ key: 'cost', of: C.cost, decimals: 2 }] : []),
          ],
          most: 50,
        },
        {
          port: 'kilns',
          from: {
            kind: 'records',
            queryId: `northstar.app:query.${KILN}_list`,
          },
          columns: [
            { key: 'id', itself: true },
            { key: 'heat', of: HEAT },
          ],
          most: 50,
        },
      ],
      gives: {
        kind: 'rows',
        port: 'taken',
        row: 'One kiln',
        columns: [
          { key: 'kiln', value: { kind: 'record', typeId: entity(KILN) } },
          {
            key: 'wood',
            value: { kind: 'quantity', unit: { column: 'unit' }, decimals: 2 },
          },
          { key: 'unit', value: { kind: 'text' } },
          { key: 'heat', value: { kind: 'count', unit: 'degrees' } },
        ],
        standsFor: 'kiln',
      },
    },
  });
