/**
 * SHARED-LISTS-2: a List opens without the linked names a person may not read.
 */
import { ordersDesign as composedApplicationDefinition } from '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { SurfaceListSchema } from '../../packages/canonical-model/src/schemas.js';
import { renderDeclaredList } from '../../apps/web/src/component-registry.js';
import {
  declaredCellText,
  declaredListArguments,
  declaredListCsv,
  needsWithheldName,
  orderedColumns,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import { renderLauncherTiles } from '../../apps/web/src/surface-launcher.js';
import type { CompiledSurfaceDefinition } from '../../apps/web/src/surface-contract.js';
import { NAME_NOT_SHOWN } from '../../apps/web/src/withheld-names.js';

const ns = 'northstar.app';
const surface = (
  composedApplicationDefinition().surfaces as Array<Record<string, unknown>>
).find((value) => value.surfaceId === `${ns}:surface.sales_order_list`)!;
const list = SurfaceListSchema.parse(surface.list);
const named = orderedColumns(list).filter((column) => column.reference);
const labels = new Set<string>(
  named.map((column) => column.reference!.query.targetId),
);
const column = named[0]!;
const customer = '71000000-0000-4000-8000-000000000001';
const now = new Date('2026-12-22T08:00:00.000Z');
const state = (query = '') =>
  readDeclaredListState(list, new URL(`http://list.local/?view=all&${query}`));
const record = {
  archived: false,
  entityId: `${ns}:entity.sales_order`,
  recordId: '00000000-0000-4000-8000-000000000001',
  revision: 1,
  values: { [column.field]: customer },
};
const sent = (
  query: string,
  withoutLabels: ReadonlySet<string>,
  mode: 'count' | 'page' = 'page',
) =>
  (
    declaredListArguments(list, state(query), {
      mode,
      now,
      queryId: `${ns}:query.sales_order_list`,
      scopeArguments: {},
      withoutLabels,
    }) as unknown as { list: { referenceLabels?: readonly unknown[] } }
  ).list;

test('a withheld name is not asked for, and its cell says so instead of an ID or a dash', () => {
  assert.equal(sent('', new Set()).referenceLabels?.length, named.length);
  assert.equal(sent('', labels).referenceLabels, undefined);
  assert.equal(
    declaredCellText(column, record, undefined, labels),
    NAME_NOT_SHOWN,
  );
  assert.equal(declaredCellText(column, record), null);
});

test('a request that sorts, searches or narrows by a withheld name is refused', () => {
  const sort = `sort=${encodeURIComponent(column.columnId)}`;
  const needs = (query: string, sorted = true) =>
    needsWithheldName(list, state(query), 'all', labels, sorted);
  assert.equal(needs(''), false);
  assert.equal(needs(sort), true);
  // A count has no order.
  assert.equal(needs(sort, false), false);
  assert.equal(needs('q=Alpine'), true);
  assert.equal(needs('q=Alpine', false), true);
  assert.equal(
    needsWithheldName(list, state(`${sort}&q=Alpine`), 'all', new Set()),
    false,
  );
  // The request itself cannot be built either, whoever asks for it.
  assert.throws(() => sent(sort, labels), /withheld name/u);
  assert.throws(() => sent('q=Alpine', labels, 'count'), /withheld name/u);
  // Narrowed to one linked record, or by a view pinned to one.
  const linked = SurfaceListSchema.parse({
    ...list,
    columns: list.columns.map((entry) =>
      entry.columnId === column.columnId
        ? {
            ...entry,
            relation: true,
            field: `${ns}:relation.sales_order_party`,
          }
        : entry,
    ),
  });
  const narrowed = readDeclaredListState(
    linked,
    new URL(
      `http://list.local/?view=all&link=${encodeURIComponent(`${ns}:relation.sales_order_party`)}&linkedRecord=${customer}`,
    ),
  );
  assert.ok(narrowed.referenceScope);
  assert.equal(needsWithheldName(linked, narrowed, 'all', labels), true);
});

test('the export leaves a withheld column out and its heading row says so', () => {
  const csv = declaredListCsv(
    list,
    [record],
    (_record, _field, value) => String(value),
    'all',
    new Set(),
    labels,
  );
  const [heading, row] = csv.trim().split('\r\n');
  assert.ok(heading!.includes(NAME_NOT_SHOWN));
  assert.ok(!csv.includes(customer), 'the file holds the ID');
  assert.equal(
    row!.split(',').length,
    orderedColumns(list, 'all').length - named.length + 1,
  );
});

test('the page shows no ID, offers no order or search by a withheld name, and says which it is', () => {
  const html = (labelsWithheld: ReadonlySet<string>) =>
    renderDeclaredList({
      base: new URLSearchParams(),
      coverage: {
        schemaVersion: 'v1',
        totalCount: 1,
        returnedCount: 1,
        effectivePageSize: 25,
        pageOffset: 0,
      } as never,
      createLink: null,
      detailHref: () => null,
      exportLimit: null,
      labelsWithheld,
      list,
      now,
      present: (_record, _field, value) => String(value),
      progressWithheld: null,
      supplyWithheld: null,
      recordLabel: 'Sales order',
      records: [record],
      rowActionHref: () => null,
      selectionCell: null,
      state: state(),
    });
  const sortable = `data-sort-column="${column.columnId}"`;
  assert.ok(html(new Set()).includes(sortable));
  assert.match(html(new Set()), /type="search"/u);
  const shown = html(labels);
  assert.ok(!shown.includes(sortable));
  assert.doesNotMatch(shown, /type="search"/u);
  assert.ok(!shown.includes(customer), 'the page shows the ID');
  assert.equal(
    shown.match(/data-name-withheld/gu)?.length,
    named.length,
    'every withheld cell says it is not shown',
  );
  assert.match(shown, /data-list-names-withheld>Customer/u);
});

test('where each totalled column is hidden, no total is asked for', () => {
  const totalled = (totals: readonly string[]) =>
    (
      declaredListArguments(
        {
          ...list,
          views: list.views.map((view) => ({ ...view, totals })),
        } as typeof list,
        state(),
        {
          mode: 'page',
          now,
          queryId: `${ns}:query.sales_order_list`,
          scopeArguments: {},
          viewId: list.views[0]!.viewId,
        },
      ) as unknown as { list: { totals?: readonly string[] } }
    ).list;
  assert.deepEqual(totalled([column.field]).totals, [column.field]);
  // An empty list of totals is no request: the whole page would be refused.
  assert.ok(!('totals' in totalled([])));
});

test('a home page with nothing for the role says so', () => {
  const empty = renderLauncherTiles(
    {
      label: 'Today',
      surfaceId: `${ns}:surface.inventory_today`,
      launcher: { tiles: [] },
    } as unknown as CompiledSurfaceDefinition,
    { tiles: [], scope: null, scan: null },
  );
  assert.match(empty, /Nothing here for your role yet\. Use the menu\./u);
});
