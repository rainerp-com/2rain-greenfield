/**
 * SMART-LIST-1: a saved view compares days, numbers and amounts. Customize, its
 * form, the approver's text, the reader, the request the page sends and what a
 * person who may not see a value is offered; `view-conditions` on PostgreSQL
 * reads the rows.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { calendarTabs } from '../../apps/web/src/calendar.js';
import {
  declaredListArguments,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import { surfaceWithoutFields } from '../../apps/web/src/withheld-fields.js';
import {
  compareDecimals,
  normalizeApplicationPackage,
  parseViewConditions,
  surfacesCompareValues,
  VIEW_CONDITION_SURFACE_READER,
  viewTestWords,
  type SurfaceList,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import { parseSharedListArguments } from '../../packages/runtime/src/list-behavior/index.js';
import { patch } from '../helpers/line-host-fixture.js';
import {
  at,
  authoredWith,
  BACK,
  BILL,
  CURRENCY,
  DUE,
  HIRE,
  HIRE_DEPOT,
  HOURS,
  LATE,
  lateBills,
  LEFT,
  listOf,
  NOTE,
  RATE,
  viewId,
  viewOf,
} from '../helpers/view-condition-fixture.js';

type Json = Record<string, unknown>;
const plain = authoredWith(false);
const saved = authoredWith(true);
const listIn = (authored: Json, type: string) =>
  (authored.surfaces as Json[]).find((s) => s.surfaceId === listOf(type))!
    .list as unknown as SurfaceList;
const refusal = (test: Json, type = BILL) => {
  const result = applyCustomizationPatches(plain, [
    patch(viewOf(plain, type, 'Probe', { match: 'all', tests: [test] })),
  ]);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  return result.status === 'refused' ? result.message : '';
};

test('Customize offers what a record type has to compare, with its own tests', () => {
  const offered = (type: string) =>
    customizationTargets(plain as never)
      .lists.find(({ surfaceId }) => surfaceId === listOf(type))!
      .savedView!.compared!.map(({ label, kind, currency }) => [
        label,
        kind,
        ...(currency
          ? [currency.kind === 'fixed' ? currency.code : currency.codes]
          : []),
      ]);
  assert.deepEqual(offered(BILL), [
    ['Name', 'text'],
    ['Due', 'day'],
    ['Left', 'money', 'CAD'],
    ['Hours', 'number'],
    ['Note', 'text'],
  ]);
  assert.deepEqual(offered(HIRE).slice(1), [
    ['Back', 'day'],
    ['Currency', 'text'],
    ['Rate', 'money', ['CAD', 'USD', 'EUR']],
    ['Depot', 'link'],
  ]);
});

test('the form drafts the member the assistant drafts, and an empty row asks nothing', () => {
  const form = {
    kind: 'saveListView',
    surface: listOf(BILL),
    label: LATE,
    view_match: 'all',
    view_test_1_of: DUE,
    view_test_1_is: 'beforeToday',
    view_test_2_of: '',
    view_test_2_is: 'empty',
    view_test_5_of: LEFT,
    view_test_5_is: 'moreThan',
    view_test_5_a: '0.00',
    view_test_5_currency: 'CAD',
  };
  const drafted = (more: Json) =>
    (patchFromForm({ ...form, ...more } as never) as { conditions?: unknown })
      .conditions;
  assert.deepEqual(drafted({}), lateBills);
  assert.equal(drafted({ view_test_1_of: '', view_test_5_of: '' }), undefined);
  assert.deepEqual(
    drafted({
      view_match: 'any',
      view_test_1_is: 'olderThanDays',
      view_test_1_a: '30',
      view_test_5_is: 'between',
      view_test_5_a: '10.50',
      view_test_5_b: '99',
    }),
    {
      match: 'any',
      tests: [
        { of: DUE, is: 'olderThanDays', days: 30 },
        { of: LEFT, is: 'between', low: '10.5', high: '99', currency: 'CAD' },
      ],
    },
  );
  // A number that can be read two ways is refused, never guessed.
  const read = (left: string) =>
    parseCustomizationPatch(
      viewOf(plain, BILL, 'Probe', drafted({ view_test_5_a: left })),
    ).status;
  assert.equal(read('1200'), 'parsed');
  assert.equal(read('1,200'), 'invalid');
});

test('it is stored with the currency each record names, and read in words', () => {
  const view = listIn(saved, HIRE).views.find(
    ({ viewId: id }) => id === viewId(HIRE, 'Dear in dollars'),
  )!;
  assert.deepEqual(view.conditions!.tests, [
    {
      of: RATE,
      is: 'moreThan',
      value: '99.5',
      currency: 'USD',
      currencyField: CURRENCY,
    },
    { of: HIRE_DEPOT, is: 'filled' },
  ]);
  const definition = (release: Json) =>
    normalizeApplicationPackage(structuredClone(release) as never) as never;
  const { text } = renderReleaseDiff({
    diff: {
      changes: [BILL, HIRE].map((type) => ({
        constructKind: 'surfaceDefinition',
        changeKind: 'changed',
        subjectId: listOf(type),
      })),
    } as never,
    from: definition(plain),
    to: definition(saved),
    storage: [],
  });
  assert.match(
    text,
    /It keeps only records where Due is before today and Left is more than CAD 0\. Days are the company’s own days/u,
  );
  assert.match(
    text,
    /where Due is empty or Due is more than 20 days ago or Hours is from 2 to 3\.5\./u,
  );
  assert.match(
    text,
    /where Rate is more than USD 99\.5 and Depot is filled in/u,
  );
  assert.equal(
    viewTestWords('Due', { of: DUE, is: 'lastDays', days: 1 }),
    'Due is today or within the last 1 day',
  );
});

test('each refusal is said in words', () => {
  assert.equal(
    refusal({ of: DUE, is: 'moreThan', value: '3' }),
    'Due is a date. Compare it with a day.',
  );
  assert.equal(
    refusal({ of: HOURS, is: 'beforeToday' }),
    'Hours is a number. Compare it with a number.',
  );
  assert.equal(
    refusal({ of: NOTE, is: 'today' }),
    'A view can only ask whether Note is filled in.',
  );
  assert.equal(
    refusal({ of: LEFT, is: 'moreThan', value: '0' }),
    'Say in which currency Left is compared.',
  );
  assert.equal(
    refusal({ of: LEFT, is: 'moreThan', value: '0', currency: 'USD' }),
    'Left is not kept in USD. Choose CAD.',
  );
  assert.equal(
    refusal({ of: HOURS, is: 'lessThan', value: '4', currency: 'CAD' }),
    'Hours is not an amount, so it has no currency.',
  );
  assert.equal(
    refusal({ of: HOURS, is: 'between', low: '10', high: '9.5' }),
    'Give the lower number of Hours first.',
  );
  assert.match(
    refusal({ of: BACK, is: 'beforeToday' }),
    /^Repair bill has no such date/u,
  );
  // A column a view compares by link stays, as its words need its name.
  assert.equal(compareDecimals('10', '9.99'), 1);
  assert.equal(compareDecimals('-2.5', '-2.49'), -1);
  assert.equal(compareDecimals('0.5', '0.50'), 0);
});

test('nine tests, a day that does not exist and a word that is no test are no request', () => {
  const one = { of: DUE, is: 'today' };
  const parsed = (tests: readonly unknown[]) =>
    parseViewConditions({ match: 'all', tests });
  assert.ok(parsed(Array.from({ length: 8 }, () => one)));
  for (const wrong of [
    Array.from({ length: 9 }, () => one),
    [],
    [{ of: DUE, is: 'betweenDays', from: '2026-02-30', to: '2026-03-01' }],
    [{ of: DUE, is: 'betweenDays', from: '2026-03-02', to: '2026-03-01' }],
    [{ of: DUE, is: 'yesterday' }],
    [{ of: HOURS, is: 'moreThan', value: '1e3' }],
    [{ of: 'due; drop', is: 'today' }],
    [{ of: DUE, is: 'today', days: 3 }],
  ])
    assert.equal(parsed(wrong), null, JSON.stringify(wrong));
});

test('the page, the count and the CSV ask the same; an older reader refuses', () => {
  const list = listIn(saved, BILL);
  const state = readDeclaredListState(
    list,
    new URL(`http://x.test/?view=${viewId(BILL, LATE)}`),
  );
  const queryId = at(`query.${BILL}_list`);
  for (const mode of ['page', 'count', 'export'] as const) {
    const args = declaredListArguments(list, state, {
      mode,
      now: new Date(0),
      queryId,
      scopeArguments: {},
      exportMaximumResultCount: 1000,
    });
    assert.deepEqual(
      parseSharedListArguments(args, {
        declaredParameterIds: [],
        exportMaximumResultCount: 1000,
        maximumResultCount: 100,
        queryId,
      })!.conditions,
      lateBills,
      mode,
    );
  }
  assert.equal(surfacesCompareValues(saved.surfaces as Json[]), true);
  assert.equal(surfacesCompareValues(plain.surfaces as Json[]), false);
  assert.ok(VIEW_CONDITION_SURFACE_READER > 262);
  // A Calendar offers no tab for a view it cannot open.
  assert.deepEqual(
    calendarTabs(list.views as never).map(({ label }) => label),
    ['All'],
  );
});

test('who may not see an amount is offered neither its column nor a view that goes by it', () => {
  const surface = {
    list: listIn(saved, BILL),
  };
  const { list } = surfaceWithoutFields(surface as never, new Set([LEFT])) as {
    readonly list: SurfaceList;
  };
  assert.deepEqual(
    list.views.map(({ label }) => label),
    ['All', 'Look at these'],
    'a view that goes by an amount was offered to somebody who may not see it',
  );
  assert.ok(!list.columns.some(({ field }) => field === LEFT));
  // Nor by the value that says in which currency it is.
  const hires = surfaceWithoutFields(
    { list: listIn(saved, HIRE) } as never,
    new Set([CURRENCY]),
  ) as { readonly list: SurfaceList };
  assert.deepEqual(
    hires.list.views.map(({ label }) => label),
    ['All', 'Late back'],
  );
});
