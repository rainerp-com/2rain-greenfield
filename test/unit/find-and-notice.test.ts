/**
 * FIND-AND-NOTICE-1: what Customize offers, drafts and says of a search over
 * everything and of the words a view tells a person, on made-up record types;
 * and what counts as one slip.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import {
  engineCatalogue,
  engineSourceIndex,
  listable,
} from '../../packages/canonical-model/src/engine-sources.js';
import {
  FIND_SOURCE,
  typesToFind,
} from '../../packages/canonical-model/src/find-source.js';
import {
  NOTICE_SOURCE,
  NOTICE_SURFACE_READER,
  surfacesTell,
} from '../../packages/canonical-model/src/notice-source.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import {
  buildSearchKeyPredicate,
  nearlyWord,
  plainTextSql,
} from '../../packages/postgres-provider/src/search-key-predicate.js';
import { patch } from '../helpers/line-host-fixture.js';
import {
  at,
  authoredWith,
  BILL,
  compare,
  DUE,
  HIRE,
  listOf,
  number,
  LEFT,
  today,
  value,
} from '../helpers/view-condition-fixture.js';

type Json = Record<string, unknown>;
const KEEPER = at(`relation.${BILL}_keeper`);
const linked = (() => {
  const result = applyCustomizationPatches(authoredWith(false) as never, [
    patch({
      kind: 'addLink',
      entity: at(`entity.${BILL}`),
      label: 'Keeper',
      target: at('entity.party'),
      required: false,
    }),
  ]);
  assert.equal(result.status, 'applied', JSON.stringify(result));
  return (result as { authored: Json }).authored;
})();
const apply = (from: Json, ...patches: readonly Json[]) =>
  applyCustomizationPatches(
    from as never,
    patches.map((one) => patch(one as never)),
  ) as { status: string; authored: Json; refusal?: { message: string } };
const telling = (more: Json = {}): Json => ({
  kind: 'saveListView',
  surface: listOf(BILL),
  label: 'Past due, tell the keeper',
  columns: [at(`list_column.${BILL}_list_name`)],
  sort: [],
  filters: [{ field: KEEPER, viewer: 'linkedRecord' }],
  conditions: compare(value(DUE), 'lessThan', today()),
  tells: 'This bill is past its day.',
  ...more,
});
const listed = (authored: Json, sourceId: string) =>
  customizationTargets(authored as never).lists.find(
    ({ surfaceId }) => surfaceId === sourceId,
  );

test('the search takes every type with a list and a page, ours or not', () => {
  const types = typesToFind(linked).map(({ entityId }) => entityId);
  for (const type of [BILL, HIRE])
    assert.ok(types.includes(at(`entity.${type}`)));
  assert.ok(types.includes(at('entity.party')), 'and a shared one');
  assert.ok(typesToFind(linked)[0]!.scoped, 'its page says which company');
  const retired = structuredClone(linked);
  for (const surface of retired.surfaces as Json[])
    if (surface.surfaceId === listOf(BILL)) surface.lifecycle = 'retired';
  assert.ok(
    !typesToFind(retired).some(({ entityId }) => entityId.endsWith(BILL)),
    'one whose list was taken off is not searched',
  );
});

test('Customize offers it as a list, never as a report', () => {
  const ready = listed(linked, FIND_SOURCE)?.ofSource?.ready;
  assert.deepEqual(
    ready?.map(({ label }) => label),
    ['Find anything'],
  );
  const { sources } = engineCatalogue(linked);
  assert.ok(listable(sources).some((one) => one.sourceId === FIND_SOURCE));
  const reports = engineSourceIndex(linked);
  assert.ok(!reports.names.some((one) => one.sourceId === FIND_SOURCE));
  assert.equal(reports.of(FIND_SOURCE), undefined);
  assert.equal(apply(linked, ready![0]!.patches[0] as Json).status, 'applied');
});

test('a view tells: said, changed, taken off, and then there is no list to make', () => {
  assert.equal(listed(linked, NOTICE_SOURCE), undefined);
  const told = apply(linked, telling());
  assert.equal(told.status, 'applied', JSON.stringify(told).slice(0, 600));
  const surfaces = told.authored.surfaces as Json[];
  assert.ok(surfacesTell(surfaces));
  assert.ok(!surfacesTell(linked.surfaces as Json[]));
  assert.ok(listed(told.authored, NOTICE_SOURCE)?.ofSource?.ready);
  const source = engineCatalogue(told.authored).sources.get(NOTICE_SOURCE)!;
  assert.deepEqual(source.parts[0]!.rests.fieldIds, [DUE]);
  const view = customizationTargets(told.authored as never)
    .lists.find(({ surfaceId }) => surfaceId === listOf(BILL))!
    .views!.find(({ tells }) => tells)!;
  assert.equal(view.tells, 'This bill is past its day.');
  const other = apply(
    told.authored,
    telling({ view: view.viewId, tells: 'Look at this one.' }),
  );
  assert.match(JSON.stringify(other.authored.surfaces), /Look at this one/u);
  const quiet = telling({ view: view.viewId });
  delete quiet.tells;
  assert.ok(
    !surfacesTell(apply(told.authored, quiet).authored.surfaces as Json[]),
  );
  assert.equal(NOTICE_SURFACE_READER > 276, true);
});

test('nobody is told by a view that names nobody', () => {
  const refused = apply(linked, telling({ filters: [] }));
  assert.notEqual(refused.status, 'applied');
  assert.match(JSON.stringify(refused), /Say whom it tells/u);
  for (const tells of ['', '   ', 'x'.repeat(161)])
    assert.equal(
      parseCustomizationPatch(telling({ tells })).status,
      'invalid',
      tells,
    );
});

test('what a view goes by is a right of its notice', () => {
  const dear = apply(
    linked,
    telling({
      conditions: compare(value(LEFT), 'greaterThan', number('5', 'CAD')),
    }),
  );
  const { parts } = engineCatalogue(dear.authored).sources.get(NOTICE_SOURCE)!;
  assert.ok(parts[0]!.rests.fieldIds.includes(LEFT));
});

test('the form writes the words, and nothing where the box is empty', () => {
  const form = {
    kind: 'saveListView',
    surface: listOf(BILL),
    label: 'Mine',
    view_column_1: at(`list_column.${BILL}_list_name`),
    view_position_1: '1',
    [`view_mine:${KEEPER}`]: 'on',
  };
  assert.equal(
    (patchFromForm({ ...form, view_tells: ' Look at it. ' }) as Json).tells,
    'Look at it.',
  );
  assert.ok(
    !('tells' in (patchFromForm({ ...form, view_tells: ' ' }) as Json)),
  );
});

test('one slip is a letter more, less, another, or two changed over', () => {
  const near = (typed: string, stored: string) => {
    const way = nearlyWord(typed);
    if (!way) return null;
    const found = new RegExp(way.pattern, 'u').test(stored);
    // The cheap look before the pattern never loses what the pattern finds.
    if (found)
      assert.ok(
        way.parts.some((part) => stored.includes(part)),
        `${typed} in ${stored}`,
      );
    return found;
  };
  const word = 'zorblatt';
  for (let i = 0; i < word.length; i += 1) {
    assert.ok(near(word.slice(0, i) + word.slice(i + 1), word), `less ${i}`);
    assert.ok(near(`${word.slice(0, i)}x${word.slice(i)}`, word), `more ${i}`);
    assert.ok(near(`${word.slice(0, i)}x${word.slice(i + 1)}`, word));
    if (i > 0)
      assert.ok(
        near(
          word.slice(0, i - 1) + word[i]! + word[i - 1]! + word.slice(i + 1),
          word,
        ),
        `over ${i}`,
      );
  }
  assert.equal(near('zrobaltt', word), false);
  assert.equal(near('abc', 'abd'), null, 'a short word is what it is');
});

test('a segment that may not be read is in no pattern', () => {
  const key = {
    physicalName: 'k',
    segments: [
      { role: 'display', sourceColumn: 'a', tag: 'AA' },
      { role: 'text', sourceColumn: 'b', tag: 'BB' },
      { role: 'text', sourceColumn: 'c', tag: 'CC', withheld: true },
    ],
  } as const;
  for (const how of ['nearly', 'begins'] as const) {
    const values: unknown[] = [];
    const only = buildSearchKeyPredicate(
      'k',
      key,
      new Set(['a', 'c']),
      'kestrel',
      values,
      how,
    );
    assert.ok(only);
    assert.match(JSON.stringify(values), /AA/u);
    assert.doesNotMatch(JSON.stringify(values), /BB|CC/u);
  }
  assert.equal(plainTextSql([], 'kestrel', 'nearly', []), 'false');
});
