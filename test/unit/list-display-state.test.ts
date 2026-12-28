/**
 * SCREENS-UPGRADE-1: how a person looks at a list: grouped by a column, with
 * the columns they chose, one row open for typing. All of it stands in the
 * address, and the server sorts the groups: nothing is grouped over one page.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import type { SurfaceList } from '@north-star/canonical-model';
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
  // Every column chosen is no choice.
  assert.equal(
    state(columns.map((c) => `column=${enc(c.columnId)}`).join('&')).shown,
    undefined,
  );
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
