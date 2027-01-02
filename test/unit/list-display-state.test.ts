/**
 * SCREENS-UPGRADE-1: how a person looks at a list: grouped by a column, with
 * the columns they chose, one row open for typing. All of it stands in the
 * address, and the server sorts the groups: nothing is grouped over one page.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  CanonicalIdSchema,
  type SurfaceList,
} from '@north-star/canonical-model';
import { renderDeclaredList } from '../../apps/web/src/component-registry.js';
import {
  incompleteQueueCoverage,
  queueTileCount,
  queueMetricCount,
} from '../../apps/web/src/surface-launcher.js';
import {
  declaredListArguments,
  declaredListParameters,
  groupableColumns,
  orderedColumns,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';

const { surfaces } = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as { surfaces: { list?: SurfaceList }[] };
const list = surfaces
  .flatMap((surface) => (surface.list ? [surface.list] : []))
  .find(
    (one) =>
      groupableColumns(orderedColumns(one, null)).length > 0 &&
      orderedColumns(one, null).length > 4,
  )!;
const columns = orderedColumns(list, null);
const group = groupableColumns(columns)[0]!;
const title = columns.find((column) => column.role === 'title')!;
const state = (query: string) =>
  readDeclaredListState(list, new URL(`http://x/?view=all&${query}`));
const enc = encodeURIComponent;

test('a group is the first thing the server sorts by, and a page keeps its own order after it', () => {
  const other = columns.find(
    (column) => column.sortable && column.columnId !== group.columnId,
  )!;
  const grouped = state(
    `group=${enc(group.columnId)}&sort=${enc(other.columnId)}&dir=desc`,
  );
  assert.equal(grouped.group, group.columnId);
  const { list: asked } = declaredListArguments(list, grouped, {
    mode: 'page',
    now: new Date('2026-12-25T12:00:00Z'),
    queryId: 'q',
    scopeArguments: {},
  }) as unknown as { list: { sort: { direction: string }[] } };
  assert.equal(asked.sort.length, 2);
  assert.deepEqual(
    asked.sort.map((sort) => sort.direction),
    ['ascending', 'descending'],
  );
});

test('what cannot be a group, a column or a row is left out, not trusted', () => {
  assert.equal(state(`group=${enc(title.columnId)}`).group, undefined);
  assert.equal(state('group=nothing').group, undefined);
  assert.equal(state('column=nothing').shown, undefined);
  assert.equal(state('typing=drop%20table').typing, undefined);
  // Explicitly showing every column remains a choice; reset is absence.
  assert.deepEqual(
    state(columns.map((c) => `column=${enc(c.columnId)}`).join('&')).shown,
    columns.map((column) => column.columnId),
  );
  assert.deepEqual(state(`column=${enc(title.columnId)}`).shown, [
    title.columnId,
  ]);
  assert.equal(state('').shown, undefined);
});

test('the title always stays, and the address gives the same state back', () => {
  const chosen = state(`column=${enc(group.columnId)}`);
  assert.deepEqual(
    [...chosen.shown!].sort(),
    [title.columnId, group.columnId].sort(),
  );
  const again = readDeclaredListState(
    list,
    new URL(
      `http://x/?${declaredListParameters(
        { ...chosen, group: group.columnId },
        new URLSearchParams(),
      ).toString()}`,
    ),
  );
  assert.deepEqual(again.shown, chosen.shown);
  assert.equal(again.group, group.columnId);
});

test('an open row is not carried to another page of the list', () => {
  const row = '74000000-0000-4000-8000-000000000001';
  const open = state(`typing=${row}`);
  assert.equal(open.typing, row);
  assert.equal(
    declaredListParameters(open, new URLSearchParams(), { page: 2 }).get(
      'typing',
    ),
    'on',
  );
});

test('APP-QUALITY-1: authored wide and saved layouts keep every header; Display can select all, title-only and reset', () => {
  const wideColumns = Array.from({ length: 10 }, (_, i) => ({
    ...title,
    columnId: CanonicalIdSchema.parse(
      `northstar.app:column.lantern_column_${i}`,
    ),
    field: CanonicalIdSchema.parse(`northstar.app:field.lantern_field_${i}`),
    label: `Lantern property ${i}`,
    orderKey: (i + 1) * 10,
    role: i === 0 ? ('title' as const) : ('value' as const),
    sortable: false,
  }));
  const authored = [...wideColumns].reverse();
  const viewColumns = authored.map(({ columnId }) => columnId);
  const wide: SurfaceList = {
    ...list,
    columns: wideColumns,
    defaultSort: [],
    views: [
      {
        viewId: CanonicalIdSchema.parse(
          'northstar.app:list_view.lantern_saved',
        ),
        label: 'Our view',
        orderKey: 1,
        filters: [],
        layout: { columns: viewColumns, sort: [] },
      },
    ],
    filters: [],
  };
  const base = new URLSearchParams({ surface: 'lanterns' });
  const render = (query = '') =>
    renderDeclaredList({
      base,
      coverage: {
        schemaVersion: 'v1',
        totalCount: 1,
        returnedCount: 1,
        effectivePageSize: 25,
        pageOffset: 0,
      },
      detailHref: () => null,
      exportLimit: null,
      list: wide,
      now: new Date('2026-12-25T12:00:00Z'),
      dateOnly: new Set([wideColumns[2]!.field]),
      present: (_record: unknown, _field: unknown, value: unknown) =>
        String(value ?? ''),
      progressWithheld: null,
      supplyWithheld: null,
      recordLabel: 'Lantern',
      records: [
        {
          recordId: 'lantern-record',
          values: Object.fromEntries(
            wideColumns.map(({ field }, i) => [
              field,
              i === 1 || i === 2 ? 'Dec 25, 2026' : 'Value',
            ]),
          ),
        },
      ],
      rowActionHref: () => null,
      selectionCell: null,
      state: readDeclaredListState(wide, new URL(`http://x/?${query}`)),
    } as never);
  const headers = (html: string) =>
    [
      ...html.matchAll(/<th scope="col"[^>]*>(Lantern property \d+)<\/th>/gu),
    ].map((m) => m[1]);
  const chosenAll = viewColumns.map((id) => `column=${enc(id)}`).join('&');
  const expected = authored.map(({ label }) => label);
  assert.deepEqual(headers(render()), expected);
  // The actual typed civil date gets the compact year; the same words in
  // an ordinary text field do not. Timed captures are not date-only.
  assert.match(render(), />Dec 25, 2026<\/td>/u);
  assert.match(render(), />Dec 25<span class="sr-only">, 2026<\/span><\/td>/u);
  assert.deepEqual(headers(render(chosenAll)), expected);
  const titleOnly = render(`column=${enc(wideColumns[0]!.columnId)}`);
  assert.deepEqual(headers(titleOnly), [wideColumns[0]!.label]);
  assert.match(titleOnly, /<input type="hidden" name="column"/u);
  const reset = /data-list-display-reset href="([^"]+)"/u.exec(titleOnly)?.[1];
  assert.ok(reset);
  assert.doesNotMatch(reset, /column=/u);
  assert.deepEqual(
    headers(
      render(
        new URL(reset.replaceAll('&amp;', '&'), 'http://x').search.slice(1),
      ),
    ),
    expected,
  );
  assert.deepEqual(
    headers(render('view=all')),
    wideColumns.map(({ label }) => label),
  );
});

test('APP-QUALITY-1: sidebar never turns partial zero or nonzero queue counts into exact badges', () => {
  for (const count of [0, 5]) {
    assert.equal(queueTileCount({ count }), count);
    assert.equal(queueMetricCount({ value: String(count) }), count);
    for (const caveat of [
      { partly: true as const },
      { untold: 'Other records cannot be counted' },
      { reaches: { days: 30, since: '2026-12-01' } },
      { unread: ['One source'] },
    ]) {
      assert.ok(incompleteQueueCoverage(caveat));
      assert.equal(queueTileCount({ count, countPartly: true }), null);
      assert.equal(
        queueMetricCount({ value: String(count), partly: true }),
        null,
      );
    }
    assert.equal(queueTileCount({ count, note: 'By a company program' }), null);
    assert.equal(
      queueMetricCount({ value: String(count), note: 'By a company program' }),
      null,
    );
  }
  assert.equal(queueTileCount({ count: null }), null);
  assert.equal(queueMetricCount({ value: null }), null);
  assert.equal(queueMetricCount({ value: '123456789012345678' }), null);
});
