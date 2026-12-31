/**
 * SMART-LIST-1, RULE ZERO 11: a list whose rows an engine gives, made and
 * changed in Customize. The engine is one only this test registers, over record
 * types the test makes up; every step here is an ordinary change.
 */
import assert from 'node:assert/strict';
import {
  READY_LIST_PARTS,
  staffMakesLists,
} from '../../packages/postgres-provider/src/staff-review-kinds.js';
import test from 'node:test';

import { typeLabel } from '../../packages/postgres-provider/src/pick-list-read.js';
import { engineRelationSql } from '../../packages/postgres-provider/src/engine-relation-sql.js';
import { knownForAll } from '../../packages/canonical-model/src/source-list.js';
import {
  engineRowsWritten,
  engineValueText,
  staffPageInCell,
  standsForRecord,
  totalsWords,
} from '../../apps/web/src/engine-list.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  declaredListCsv,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import type { SurfaceList } from '../../packages/canonical-model/src/index.js';
import {
  engineCatalogue,
  normalizeApplicationPackage,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import { rowsOfCondition } from '../../packages/customization/src/condition-draft.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { patch } from '../helpers/line-host-fixture.js';
import {
  BILL_LATE,
  MONEY_OUT,
  OUT,
  OUT_PARTS,
} from '../helpers/money-out-engine.js';
import {
  compilePresentation,
  evaluableTones,
  presentRow,
} from '../../packages/canonical-model/src/surface-presentation.js';
import {
  presentationMember,
  presentationTargets,
} from '../../packages/customization/src/presentation-revision.js';
import {
  all,
  any,
  at,
  authoredWith,
  BILL,
  compare,
  empty,
  listOf,
  number,
  today,
} from '../helpers/view-condition-fixture.js';

type Json = Record<string, unknown>;
const plain = authoredWith(false);
const LIST = at('surface.custom_money_out_list');
const value = (valueId: string) =>
  ({ kind: 'engine', schemaVersion: 'v6', valueId }) as never;
const late = all(
  compare(value(OUT.due), 'lessThan', today()),
  compare(value(OUT.left), 'greaterThan', number('0', 'CAD')),
);
const COLUMNS = [OUT.name, OUT.due, OUT.late, OUT.left, OUT.currency];
const made = {
  kind: 'saveListView',
  surface: MONEY_OUT,
  listLabel: 'Money out',
  label: 'Late',
  columns: COLUMNS,
  sort: [{ column: OUT.due, direction: 'ascending' }],
  filters: [],
  conditions: late,
  totals: [OUT.left],
};
const again = (more: Json) => ({ ...made, listLabel: undefined, ...more });
const applied = (base: Json, ...changes: readonly Json[]): Json => {
  const result = applyCustomizationPatches(
    base,
    changes.map((change) => patch(JSON.parse(JSON.stringify(change)) as Json)),
  );
  assert.ok(result.status === 'applied', JSON.stringify(result).slice(0, 400));
  return result.authored as Json;
};
const refused = (base: Json, change: Json): string => {
  const result = applyCustomizationPatches(base, [
    patch(JSON.parse(JSON.stringify(change)) as Json),
  ]);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  return result.status === 'refused' ? result.message : '';
};
const listing = applied(plain, made);
const surfaceIn = (authored: Json) =>
  (authored.surfaces as Json[]).find(({ surfaceId }) => surfaceId === LIST) as
    (Json & { readonly list: SurfaceList }) | undefined;
const definition = (authored: Json) =>
  normalizeApplicationPackage(structuredClone(authored) as never) as never;
const targetOf = (authored: Json, surfaceId: string) =>
  customizationTargets(definition(authored)).lists.find(
    (one) => one.surfaceId === surfaceId,
  );
const viewNamed = (authored: Json, label: string) =>
  surfaceIn(authored)!.list.views.find((view) => view.label === label);

test('a source is offered as a new list; one change makes the list with its first view', () => {
  const offer = targetOf(plain, MONEY_OUT)!;
  assert.equal(offer.label, 'New list: Money still to come');
  assert.equal(
    offer.ofSource?.row,
    'One bill or hire, with what is still to be paid.',
  );
  assert.deepEqual(
    offer.savedView!.columns.map(({ label, title, sortable, adds }) => [
      label,
      title,
      sortable,
      adds === true,
    ]),
    [
      ['Name', true, true, false],
      ['What it is', false, true, false],
      ['Due', false, true, false],
      ['Days late', false, true, false],
      ['Left', false, true, true],
      ['Currency', false, true, false],
      ['Asked for', false, true, false],
      // Known for the rows of one page only: shown, and nothing else.
      ['In words', false, false, false],
    ],
  );
  const surface = surfaceIn(listing)!;
  assert.equal(surface.label, 'Money out');
  assert.deepEqual(surface.list.source, { sourceId: MONEY_OUT });
  assert.deepEqual(
    surface.list.views.map(({ label }) => label),
    ['Late'],
  );
  assert.deepEqual(viewNamed(listing, 'Late')!.totals, [OUT.left]);
  assert.deepEqual(viewNamed(listing, 'Late')!.conditions!.currencies, [
    { of: OUT.left, by: OUT.currency },
  ]);
  // It compiles like any design, and only adds a page.
  const before = new Set((plain.surfaces as Json[]).map((s) => s.surfaceId));
  assert.deepEqual(
    (listing.surfaces as Json[])
      .map((s) => s.surfaceId)
      .filter((id) => !before.has(id)),
    [LIST],
  );
  for (const key of [
    'entities',
    'fields',
    'permissions',
    'queries',
    'operations',
  ])
    assert.deepEqual(listing[key], plain[key], key);
  definition(listing);
});

test('the approver reads what one row is and what the view keeps', () => {
  const { text } = renderReleaseDiff({
    diff: {
      changes: [
        {
          constructKind: 'surfaceDefinition',
          changeKind: 'added',
          subjectId: LIST,
        },
      ],
    } as never,
    from: definition(plain),
    to: definition(listing),
    storage: [],
  });
  assert.match(text, /Money out/u);
  assert.match(text, /One bill or hire, with what is still to be paid\./u);
  assert.match(
    text,
    /It keeps only records where Due is before today and Left is more than CAD 0\./u,
  );
  assert.match(text, /Adds up: Left\./u);
  assert.match(text, /gives nobody a right/u);
});

test('the form and the change say the same, also when a view is opened again', () => {
  const offer = targetOf(plain, MONEY_OUT)!;
  const compared = offer.savedView!.compared!;
  const form: Record<string, string> = {
    kind: 'saveListView',
    surface: MONEY_OUT,
    listLabel: 'Money out',
    label: 'Late',
    view_values: JSON.stringify(compared),
    view_match: 'all',
    view_sort_1: OUT.due,
    view_sort_direction_1: 'ascending',
    view_total_4: 'on',
    // Its column is hidden, so it is not added up either.
    view_total_6: 'on',
    view_hide_6: 'on',
  };
  [...COLUMNS, OUT.asked].forEach((columnId, at) => {
    form[`view_column_${String(at + 1)}`] = columnId;
    form[`view_position_${String(at + 1)}`] = String(at + 1);
  });
  const said = rowsOfCondition(late, compared)!;
  assert.deepEqual(
    said.rows.map(({ is, a, currency }) => [is, a, currency]),
    [
      ['beforeToday', '', ''],
      ['moreThan', '0', 'CAD'],
    ],
  );
  said.rows.forEach((row, at) => {
    for (const [part, typed] of Object.entries(row))
      form[`view_test_${String(at + 1)}_${part}`] = typed;
  });
  assert.deepEqual(patchFromForm(form as never), made);
  // What no rows say is kept and not lost.
  const deep = any(late, empty(value(OUT.due)));
  assert.equal(rowsOfCondition(deep, compared), null);
  assert.deepEqual(
    (
      patchFromForm({
        kind: 'saveListView',
        view_condition: JSON.stringify(deep),
      } as never) as Json
    ).conditions,
    deep,
  );
});

test('a view is changed and taken off; the list goes with its last one, and can be made again', () => {
  const viewId = viewNamed(listing, 'Late')!.viewId;
  const changed = applied(
    listing,
    again({
      surface: LIST,
      view: viewId,
      label: 'Overdue',
      columns: [OUT.left, OUT.name],
      sort: [],
      conditions: compare(value(OUT.late), 'greaterThan', number('30')),
      totals: undefined,
    }),
  );
  const [only, ...more] = surfaceIn(changed)!.list.views;
  assert.deepEqual(more, []);
  assert.equal(only!.viewId, viewId, 'the address of the view stays');
  assert.equal(only!.label, 'Overdue');
  assert.deepEqual(only!.layout!.columns, [OUT.left, OUT.name]);
  assert.equal(only!.totals, undefined);
  const two = applied(
    changed,
    again({ surface: LIST, label: 'Everything', conditions: undefined }),
  );
  const off = applied(two, again({ surface: LIST, view: viewId, off: true }));
  assert.deepEqual(
    surfaceIn(off)!.list.views.map(({ label }) => label),
    ['Everything'],
  );
  const gone = applied(
    off,
    again({
      surface: LIST,
      view: viewNamed(off, 'Everything')!.viewId,
      off: true,
    }),
  );
  assert.equal(surfaceIn(gone)!.lifecycle, 'retired');
  definition(gone);
  assert.equal(targetOf(gone, LIST), undefined);
  assert.equal(surfaceIn(applied(gone, made))!.lifecycle, undefined);
});

test('the company renames the list and its columns, orders and hides them', () => {
  const renamed = applied(
    listing,
    again({
      surface: LIST,
      view: viewNamed(listing, 'Late')!.viewId,
      listLabel: 'Who still owes us',
    }),
    {
      kind: 'arrangeLayout',
      surface: LIST,
      order: [OUT.left, OUT.name],
      hide: [OUT.asked, OUT.kind],
      relabel: [{ field: OUT.left, label: 'To pay' }],
    },
  );
  const surface = surfaceIn(renamed)!;
  assert.equal(surface.label, 'Who still owes us');
  assert.deepEqual(
    [...surface.list.columns]
      .sort((a, b) => a.orderKey - b.orderKey)
      .map(({ label }) => label),
    ['To pay', 'Name', 'Due', 'Days late', 'Currency', 'In words'],
  );
  assert.deepEqual(
    targetOf(renamed, LIST)!
      .columns.filter(({ hidden }) => hidden)
      .map(({ label }) => label),
    ['What it is', 'Asked for'],
  );
  definition(renamed);
  assert.match(
    refused(listing, {
      kind: 'arrangeLayout',
      surface: LIST,
      hide: [OUT.due],
    }),
    /Keep the columns used by the "Late" view/u,
  );
});

test('what cannot be is refused in words', () => {
  assert.equal(
    refused(listing, made),
    'There is already a list called “Money out”. Choose another name.',
  );
  assert.equal(
    refused(plain, { ...made, listLabel: 'Repair bill' }),
    'There is already a list called “Repair bill”. Choose another name.',
  );
  assert.equal(
    refused(plain, { ...made, surface: 'acme.moneyout:source.none' }),
    'Choose an existing list.',
  );
  assert.match(
    refused(plain, { ...made, columns: [OUT.due] }),
    /keep its record title/u,
  );
  assert.match(
    refused(plain, {
      ...made,
      columns: [...COLUMNS, OUT.said],
      sort: [{ column: OUT.said, direction: 'ascending' }],
    }),
    /supports sorting/u,
  );
  assert.equal(
    refused(plain, { ...made, totals: [OUT.late] }),
    'Add up only columns this view shows and that can be added up.',
  );
  assert.equal(
    refused(plain, {
      ...made,
      conditions: compare(value(OUT.left), 'greaterThan', number('0')),
    }),
    'Say in which currency Left is compared.',
  );
  assert.match(
    refused(plain, { ...made, conditions: empty(value(OUT.said)) }),
    /has nothing by that name to go by/u,
  );
  assert.match(
    refused(plain, {
      ...made,
      surface: at('surface.custom_repair_bill_list'),
      columns: [at('list_column.custom_repair_bill_list_name')],
      sort: [],
      conditions: undefined,
      totals: undefined,
    }),
    /has the name of its record type/u,
  );
});

test('without its engine the design still stands: the list alone is idle', () => {
  // The hires go: the engine needs both types, so its source is not there.
  const without = structuredClone(listing);
  for (const row of without.entities as Json[])
    if (row.entityId === at('entity.custom_machine_hire'))
      row.entityId = at('entity.custom_machine_hire_gone');
  assert.equal(engineCatalogue(without).sources.has(MONEY_OUT), false);
  const target = customizationTargets(without as never).lists.find(
    ({ surfaceId }) => surfaceId === LIST,
  )!;
  assert.equal(target.savedView, undefined);
  assert.equal(target.ofSource!.row, 'Nothing gives its rows any more.');
  assert.equal(target.views!.length, 1, 'its views can still be taken off');
});

const source = engineCatalogue(plain).sources.get(MONEY_OUT)!;
const record = (more: Json) => ({
  archived: false,
  entityId: MONEY_OUT,
  recordId: '1',
  revision: 1,
  values: {
    [OUT.record]: `${at('entity.custom_repair_bill')} 7d1f0000-0000-4000-8000-000000000001`,
    [OUT.name]: 'Saw',
    [OUT.kind]: OUT_PARTS.bills,
    [OUT.due]: '2026-06-29',
    [OUT.late]: '1',
    [OUT.left]: '1080.5',
    [OUT.currency]: 'CAD',
    [OUT.asked]: 'true',
    [OUT.said]: null,
    ...more,
  },
});

test('every value is written by its declared kind, on the page and in a file', () => {
  const [row] = engineRowsWritten(source.columns, [record({}) as never]);
  assert.deepEqual(
    [OUT.kind, OUT.due, OUT.late, OUT.left, OUT.asked, OUT.said].map(
      (id) => row!.displayValues![id],
    ),
    ['A bill', 'Jun 29, 2026', '1', '1,080.50 CAD', 'Yes', null],
  );
  assert.deepEqual(standsForRecord(source, row!), {
    entityId: at('entity.custom_repair_bill'),
    recordId: '7d1f0000-0000-4000-8000-000000000001',
  });
  const { list } = surfaceIn(listing)!;
  const state = readDeclaredListState(list, new URL('http://x.test/'));
  const file = (columns: readonly string[]) =>
    declaredListCsv(
      list,
      engineRowsWritten(source.columns, [record({}) as never], {
        file: new Set(columns),
      }),
      () => 'wrong',
      state.viewId,
    );
  assert.match(file(COLUMNS), /\r\nSaw,2026-06-29,1,1080\.5,CAD\r\n/u);
  // Without the column of the currency an amount never stands alone.
  assert.match(file([OUT.name, OUT.left]), /,1080\.5 CAD,/u);
  assert.deepEqual(
    totalsWords(source.columns, [
      {
        fieldId: OUT.left,
        sums: [
          { in: 'CAD', value: '200' },
          { in: 'USD', value: '12.5' },
        ],
      },
    ]),
    [{ label: 'Left', said: '200.00 CAD, 12.50 USD' }],
  );
});

test('a cell opens a page of the staff sign-in, and no other address', () => {
  const column = {
    columnId: 'acme.test:column.act',
    label: 'Act',
    value: { kind: 'page' as const, label: 'Send it' },
  };
  const said = (path: string, staffOrigin?: string, file = false) => {
    const values = { [column.columnId]: path };
    return [
      engineValueText(column, values, {
        staffOrigin,
        ...(file && { file: new Set<string>() }),
      }),
      staffPageInCell(
        [column],
        column.columnId,
        { values } as never,
        staffOrigin,
      ),
    ];
  };
  const origin = 'https://staff.test';
  const path = '/customer-links#company=1&record=a-b&action=issue';
  assert.deepEqual(said(path, origin), ['Send it', origin + path]);
  // Without a sign-in there is no such page, and a file has no link.
  assert.deepEqual(said(path), [null, null]);
  assert.equal(said(path, origin, true)[0], null);
  for (const wrong of [
    'https://elsewhere.test/',
    '//elsewhere.test/',
    '.elsewhere.test/',
    '@elsewhere.test',
    '/a/../b',
    '/x?next=//elsewhere.test',
    '/x#"><script>',
    '',
  ])
    assert.deepEqual(said(wrong, origin), [null, null], wrong);
  // Nothing goes by it.
  assert.equal(knownForAll(column), false);
});

test('a cell opens a page of the application itself, on its own address', () => {
  const column = {
    columnId: 'acme.test:column.act',
    label: 'Act',
    value: { kind: 'page' as const, label: 'Look', here: true as const },
  };
  const opens = (path: string) =>
    staffPageInCell(
      [column],
      column.columnId,
      { values: { [column.columnId]: path } } as never,
      'https://staff.test',
    );
  const path = '/?kept=record&entity=acme.test:entity.jobs&record=a-b';
  assert.equal(opens(path), path);
  assert.equal(engineValueText(column, { [column.columnId]: path }), 'Look');
  for (const wrong of [
    '/customer-links#company=1',
    '//elsewhere.test/?a=b',
    '/?a=//elsewhere.test',
    '/?a="><script>',
    '',
  ])
    assert.equal(opens(wrong), null, wrong);
});

test('a colour goes by a value of the engine, on its own list and beside records', () => {
  const BILLS = listOf(BILL);
  const base = applied(listing, {
    kind: 'saveListView',
    surface: BILLS,
    label: 'With days late',
    columns: [at(`list_column.${BILL}_list_name`), BILL_LATE],
    sort: [],
    filters: [],
  });
  const targets = () =>
    presentationTargets(
      definition(base) as unknown as Parameters<typeof presentationTargets>[0],
      () => engineCatalogue(definition(base)),
    );
  const rule = (surface: string, fieldId: string, more: Json = {}) => ({
    kind: 'addPresentationRevision',
    surface,
    tones: [
      {
        target: 'row',
        fieldId,
        operator: 'greaterThan',
        compareTo: { value: '30' },
        tone: 'attention',
        reason: 'More than 30 days late',
        ...more,
      },
    ],
  });
  const operands = (surface: string) =>
    targets()
      .find(({ surfaceId }) => surfaceId === surface)!
      .operands.map(({ label }) => label);
  // The rows are the engine's, so no field of a record is offered for them; an
  // amount in the currency of each row has no one amount to compare with.
  assert.deepEqual(operands(LIST), [
    'Name',
    'What it is',
    'Due',
    'Days late',
    'Currency',
    'Asked for',
    'In words',
  ]);
  assert.ok(operands(BILLS).includes('Days late'));
  for (const [surface, fieldId] of [
    [LIST, OUT.late],
    [BILLS, BILL_LATE],
  ] as const) {
    const member = presentationMember(targets(), rule(surface, fieldId));
    const def = definition(applied(base, member as never)) as never;
    const tones = evaluableTones(
      compilePresentation(
        def,
        (def as { surfaces: Json[] }).surfaces.find(
          ({ surfaceId }) => surfaceId === surface,
        )!,
      ),
    );
    const judged = (late: string | null | undefined) =>
      presentRow(tones, late === undefined ? {} : { [fieldId]: late }).row
        ?.reason;
    assert.deepEqual(
      ['31', '30', null, undefined].map(judged),
      ['More than 30 days late', undefined, undefined, undefined],
      surface,
    );
  }
  // A choice is said by its label, a yes or no by its word.
  const [asked] = presentationMember(
    targets(),
    rule(LIST, OUT.asked, { operator: 'equal', compareTo: { value: 'Yes' } }),
  ).toneRules;
  assert.match(JSON.stringify(asked), /"value":"true"/u);
  assert.throws(
    () => presentationMember(targets(), rule(LIST, OUT.left)),
    /Money still|listed|value/u,
  );
});

test('a record type is called by its own list, never by a list over an engine that stands before it', () => {
  const query = 'example:query.custom_note_list';
  const list = (label: string, source?: object) => ({
    label,
    surfaceRole: 'list',
    lifecycle: 'active',
    dataSourceQueryId: query,
    list: { columns: [], ...(source && { source }) },
  });
  const view = {
    projections: {
      surface: {
        payload: {
          surfaces: [
            list('Issued papers', { sourceId: 'example:source.issued' }),
            list('Fee notes'),
          ],
        },
      },
    },
  };
  assert.equal(
    typeLabel(view as never, 'example:entity.custom_note'),
    'Fee notes',
  );
});

test('the real sign-in leads to no list while one part of it is closed', () => {
  assert.equal(staffMakesLists(), false);
  assert.equal(staffMakesLists({ forGood: {}, untilOwnReview: {} }), true);
  for (const [kind, parts] of Object.entries(READY_LIST_PARTS))
    for (const part of parts)
      assert.equal(
        staffMakesLists({ forGood: {}, untilOwnReview: { [kind]: [part] } }),
        false,
        `${kind} ${part}`,
      );
});

test('a step of an engine may not take the name of a step of the list', () => {
  const asked = (steps: string) =>
    engineRelationSql(
      { kind: 'statement', text: 'SELECT 1', steps, values: [], columns: {} },
      [],
      () => '$1',
    );
  assert.throws(
    () => asked('due AS (SELECT 1), list_kept AS (SELECT 2)'),
    /named list_/u,
  );
  assert.throws(
    () => asked('"list_rows" AS MATERIALIZED (SELECT 2)'),
    /named list_/u,
  );
  assert.ok(asked('due AS (SELECT list_price AS p FROM prices)').apart);
});
