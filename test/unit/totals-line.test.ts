/**
 * TOTALS-LINE-1, on types made up here: which totals a page may show of each of
 * its lines, by hand and for the assistant alike; a figure with all its
 * decimals; what stands behind a figure; and that a report can already count
 * over a period the reader picks.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { pagePartAnswers } from '../../apps/web/src/page-part-answers.js';
import { ownWords } from '../../apps/web/src/surface-composition.js';
import { withDeclaredDecimals } from '../../apps/web/src/field-value-format.js';
import {
  LAYOUT_TOTALS_SURFACE_READER,
  type RecordPart,
} from '../../packages/canonical-model/src/index.js';
import { linkedColumnId } from '../../packages/canonical-model/src/record-sources.js';
import { reportOfferV2 } from '../../packages/canonical-model/src/declared-report-v2.js';
import {
  applyCustomizationPatches,
  type customizationTargets,
  CustomizationPatchSchema,
  layoutCommand,
  type LayoutTarget,
} from '../../packages/customization/src/index.js';
import { knownForPages } from '../../packages/customization/src/known-for-page.js';
import { knownPartLines } from '../../packages/customization/src/layout-revision.js';
import { layoutBindingsProblem } from '../../packages/postgres-provider/src/layout-admission.js';
import {
  opensRecords,
  totalOpens,
  totalsBehind,
} from '../../packages/runtime/src/total-records.js';
import { layoutOf } from '../helpers/fill-form-fixture.js';

const N = 'northstar.app:';
const entity = (local: string) => `${N}entity.${local}`;
const field = (local: string) => `${N}field.${local}`;
const relation = (local: string) => `${N}relation.${local}`;
const RAFT = 'custom_raft';
const PLANK = `${RAFT}_lines`;
const REPAIR = 'custom_repair';
const total = (value: Record<string, unknown>) => ({
  kind: 'addDerivedValue',
  schemaVersion: 'v6',
  entity: entity(PLANK),
  value: { showOn: [], ...value },
});
const PATCHES = [
  {
    kind: 'addRecordType',
    label: 'Raft',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addLineTable',
    entity: entity(RAFT),
    label: 'Planks',
    fields: [
      { label: 'Wood', type: 'text', required: true },
      { label: 'Length', type: 'decimal', scale: 2, required: true },
    ],
  },
  {
    kind: 'addRecordType',
    label: 'Repair',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Cut off', type: 'decimal', scale: 2, required: true },
      { label: 'Done on', type: 'date', required: true },
      { label: 'In time', type: 'decimal', scale: 2, required: true },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(REPAIR),
    target: entity(PLANK),
    label: 'Plank',
  },
  {
    kind: 'addLink',
    entity: entity(REPAIR),
    target: entity(RAFT),
    label: 'Raft',
  },
  total({
    kind: 'total',
    label: 'Lost',
    operator: 'sum',
    relationId: relation(`${REPAIR}_plank`),
    aggregandFieldId: field(`${REPAIR}_cut_off`),
  }),
  total({
    kind: 'derivedTotal',
    label: 'Remains',
    scale: 2,
    expression: {
      kind: 'arithmetic',
      operator: 'subtract',
      left: { kind: 'field', fieldId: field(`${PLANK}_length`) },
      right: { kind: 'value', label: 'Lost' },
    },
  }),
];
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Record<string, unknown>;
type Definition = Parameters<typeof customizationTargets>[0];
const designed = (more: readonly unknown[] = []) => {
  const result = applyCustomizationPatches(
    base,
    [...PATCHES, ...more].map((patch) => CustomizationPatchSchema.parse(patch)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result));
  return result.authored as unknown as Definition;
};
const target = (definition: Definition, type: string): LayoutTarget => {
  const page = `${N}surface.${type}_detail`;
  return {
    ...layoutOf(definition, page, 'detail'),
    known: knownForPages(definition)(
      definition.surfaces.find((one) => one.surfaceId === page) as never,
    ),
  };
};
const LOST = field(`${PLANK}_lost`);
const REMAINS = field(`${PLANK}_remains`);

test('a page offers the totals of its lines, and of the record a row links to', () => {
  const definition = designed();
  const lines = target(definition, RAFT).known!.sources.find(({ sourceId }) =>
    sourceId.startsWith(`page:lines/${relation(`${PLANK}_parent`)}/`),
  )!;
  assert.deepEqual(
    lines.columns.slice(-2).map(({ columnId, label }) => [columnId, label]),
    [
      [LOST, 'Lost'],
      [REMAINS, 'Remains'],
    ],
  );
  // The assistant is offered the same columns, by the same IDs.
  assert.match(
    knownPartLines(target(definition, RAFT)).join('\n'),
    new RegExp(`${REMAINS} Remains`, 'u'),
  );
  // A row that links to a plank may show what that plank has left.
  const onPlank = target(definition, PLANK).known!.sources.find(
    ({ sourceId }) => sourceId.startsWith('page:linked/'),
  )!;
  assert.deepEqual(
    onPlank.columns.slice(-2).map(({ columnId, label }) => [columnId, label]),
    [
      [linkedColumnId([relation(`${REPAIR}_plank`)], LOST), 'Plank: Lost'],
      [
        linkedColumnId([relation(`${REPAIR}_plank`)], REMAINS),
        'Plank: Remains',
      ],
    ],
  );
});

test('the column keeps the name it was placed under, and an older reader refuses the page', () => {
  const at = target(designed(), RAFT);
  const lines = at.known!.sources.find(({ sourceId }) =>
    sourceId.startsWith('page:lines/'),
  )!;
  const entry: RecordPart['entries'][number] = {
    source: lines.sourceId,
    show: 'table',
    columns: [
      { columnId: field(`${PLANK}_length`) },
      { columnId: LOST },
      { columnId: REMAINS, label: 'Still there' },
    ],
  };
  const patch = layoutCommand(at, {
    action: 'addPart',
    part: { entries: [entry] },
  });
  const definition = designed([patch]);
  const [part] = target(definition, RAFT).body.parts!;
  assert.deepEqual(part!.entries[0]!.columns, [
    { columnId: field(`${PLANK}_length`) },
    { columnId: LOST, label: 'Lost' },
    { columnId: REMAINS, label: 'Still there' },
  ]);
  const { surfaces, rollups } = definition as unknown as {
    surfaces: readonly unknown[];
    rollups: readonly unknown[];
  };
  assert.match(
    layoutBindingsProblem(
      { surfaces },
      LAYOUT_TOTALS_SURFACE_READER - 1,
      {},
      { queries: [{ rollups }] },
    )!,
    /reader floor/u,
  );
});

const rollup = (fieldId: string, more = {}) =>
  ({
    fieldId,
    lineEntityId: 'x:entity.a',
    relationId: 'x:relation.a',
    precision: 18,
    scale: 2,
    lineQueryId: 'x:query.a',
    ...more,
  }) as never;
const minus = (left: string, right: string) => ({
  kind: 'arithmetic',
  operator: 'subtract',
  left: { kind: 'field', fieldId: left },
  right: { kind: 'field', fieldId: right },
});
const GET = {
  rollups: [
    rollup('x:field.sum'),
    rollup('x:field.other'),
    rollup('x:field.hours', { source: 'timeEntries' }),
  ],
  derivedTotals: [
    {
      fieldId: 'x:field.left',
      scale: 2,
      expression: minus('x:field.sum', 'x:field.stored'),
    },
    {
      fieldId: 'x:field.rest',
      scale: 2,
      expression: minus('x:field.left', 'x:field.other'),
    },
    {
      fieldId: 'x:field.time',
      scale: 2,
      expression: minus('x:field.hours', 'x:field.stored'),
    },
  ],
} as never;

test('a formula leads to every total it is worked out from, and no other', () => {
  const behind = (id: string) =>
    totalsBehind(GET, `x:field.${id}`).map(({ fieldId }) => fieldId);
  assert.deepEqual(behind('sum'), ['x:field.sum']);
  assert.deepEqual(behind('left'), ['x:field.sum']);
  assert.deepEqual(behind('rest'), ['x:field.sum', 'x:field.other']);
  assert.deepEqual(behind('stored'), []);
  // Clocked hours count no records of a list.
  assert.equal(totalOpens(GET, 'x:field.time'), false);
  assert.equal(totalOpens(GET, 'x:field.rest'), true);
  assert.equal(opensRecords(rollup('a', { source: 'made' })), false);
});

test('a figure prints every decimal its total declares', () => {
  const view = {
    projections: { query: { payload: { queries: [GET] } } },
  } as never;
  const shown = (id: string, value: string) =>
    withDeclaredDecimals(view, `x:field.${id}`, value);
  assert.equal(shown('left', '50'), '50.00');
  assert.equal(shown('left', '-7.5'), '-7.50');
  assert.equal(shown('left', '0'), '0.00');
  // A sum already has them; a count declares none.
  assert.equal(shown('sum', '60.00'), '60.00');
});

test('a report counts over a period the reader picks, with no block of its own', () => {
  const offer = reportOfferV2(
    designed() as never,
    `${N}surface.${REPAIR}_list`,
  )!;
  const kinds = Object.fromEntries(
    offer.fields.map(({ operand }) => [operand.fieldId, operand.type]),
  );
  assert.equal(kinds[field(`${REPAIR}_done_on`)], 'date');
  // The mark a record gives itself: its average is the share, for any period.
  assert.equal(kinds[field(`${REPAIR}_in_time`)], 'decimal');
  assert.ok(
    offer.links.some(({ link }) =>
      link.via.map(String).includes(relation(`${REPAIR}_raft`)),
    ),
  );
});

test('a row or a link that could not be read says so, and never that nothing is linked', async () => {
  const linked = (name: string) => linkedColumnId([relation(name)], LOST);
  const [near, far] = [linked('near'), linked('far')];
  const row = (recordId: string) =>
    ({ entityId: entity(PLANK), recordId, values: {} }) as never;
  const none = { label: null, recordId: null };
  const [answer] = await pagePartAnswers(
    {
      view: {} as never,
      company: null,
      record: row('raft'),
      children: [],
      page: {
        label: (id) => id,
        field: () => undefined,
        cells: (_record, ids) =>
          Promise.resolve(Object.fromEntries(ids.map((id) => [id, 'shown']))),
        rowsOf: () =>
          Promise.resolve({
            records: ['read', 'part', 'lost'].map(row),
            more: false,
          }),
        totalsOf: () =>
          Promise.resolve(
            new Map(
              Object.entries({
                read: { [relation('near')]: none, [relation('far')]: none },
                // The group with its far link was refused.
                part: { [relation('near')]: none },
              }).map(([recordId, relationLabels]) => [
                recordId,
                { recordId, values: { [LOST]: '1' }, relationLabels } as never,
              ]),
            ),
          ),
        isTotal: (id) => id === LOST,
        typeOfTotal: () => entity(PLANK),
        opens: () => null,
      },
    },
    {},
    [
      {
        entries: [
          {
            source: `page:lines/${relation(`${PLANK}_parent`)}/x:query.planks`,
            show: 'table',
            columns: [LOST, near, far].map((columnId) => ({ columnId })),
          },
        ],
      },
    ],
  );
  const unread = 'Could not be read just now';
  assert.deepEqual(
    answer!.rows.map(({ cells }) =>
      [LOST, near, far].map((id) => cells[id]!.text),
    ),
    [
      ['shown', '—', '—'],
      ['shown', '—', unread],
      [unread, unread, unread],
    ],
  );
});

test('an opened figure says which of its totals are the reader’s own', () => {
  const behind = [
    { fieldId: 'a', name: 'Landed' },
    { fieldId: 'b', name: 'Moored' },
  ];
  const several = (...own: string[]) =>
    ownWords({ kind: 'several', own }, behind);
  assert.equal(several(), '');
  assert.match(
    several('a', 'b'),
    /This figure is worked out from those alone/u,
  );
  assert.equal(
    several('b'),
    "Worked out from your own records alone: Moored. Worked out from everybody's: Landed.",
  );
  assert.equal(ownWords({ kind: 'unready', ownOnly: false }, behind), '');
});
