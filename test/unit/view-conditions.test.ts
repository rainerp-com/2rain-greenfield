/**
 * SMART-LIST-1: a saved view compares days, numbers and amounts. Customize, its
 * form, the approver's text, the reader, the request the page sends and what a
 * person who may not see a value is offered; `view-conditions` on PostgreSQL
 * reads the rows.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { classifyLinkDependents } from '../../packages/canonical-model/src/link-set-dependents.js';
import { patchFromForm } from '../../apps/web/src/customize-screen.js';
import { calendarTabs } from '../../apps/web/src/calendar.js';
import {
  declaredListArguments,
  readDeclaredListState,
} from '../../apps/web/src/list-declaration.js';
import { surfaceWithoutFields } from '../../apps/web/src/withheld-fields.js';
import {
  conditionTruth,
  dayMeant,
  parseBoundCondition,
  type Condition,
  type ConditionValue,
} from '../../packages/canonical-model/src/condition.js';
import {
  normalizeApplicationPackage,
  surfacesHaveConditions,
  VIEW_CONDITION_SURFACE_READER,
  type SurfaceList,
} from '../../packages/canonical-model/src/index.js';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
} from '../../packages/customization/src/index.js';
import { renderReleaseDiff } from '../../packages/customization/src/render.js';
import {
  parseSharedListArguments,
  SHARED_LIST_QUERY_VERSION,
} from '../../packages/runtime/src/list-behavior/index.js';
import { patch } from '../helpers/line-host-fixture.js';
import {
  all,
  any,
  at,
  authoredWith,
  BACK,
  BILL,
  compare,
  CURRENCY,
  day,
  DEPOT,
  DUE,
  empty,
  filled,
  HIRE,
  HIRE_DEPOT,
  HOURS,
  LATE,
  lateBills,
  LEFT,
  listOf,
  NOTE,
  number,
  RATE,
  today,
  value,
  viewId,
  viewOf,
} from '../helpers/view-condition-fixture.js';

type Json = Record<string, unknown>;
const plain = authoredWith(false);
const saved = authoredWith(true);
const listIn = (authored: Json, type: string) =>
  (authored.surfaces as Json[]).find((s) => s.surfaceId === listOf(type))!
    .list as unknown as SurfaceList;
const comparedOf = (type: string): readonly ConditionValue[] =>
  customizationTargets(plain as never).lists.find(
    ({ surfaceId }) => surfaceId === listOf(type),
  )!.savedView!.compared!;
const refusal = (condition: Condition, type = BILL) => {
  const result = applyCustomizationPatches(plain, [
    patch(viewOf(plain, type, 'Probe', condition)),
  ]);
  assert.equal(result.status, 'refused', JSON.stringify(result).slice(0, 300));
  return result.status === 'refused' ? result.message : '';
};

test('Customize offers what a record type has to compare, and what its links name', () => {
  const offered = (type: string) =>
    comparedOf(type).map(({ label, kind, currency }) => [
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
    ['Depot: Name', 'text'],
    ['Depot: Ramp', 'yesNo'],
  ]);
});

test('the form drafts the one language, and an empty row asks nothing', () => {
  const form = {
    kind: 'saveListView',
    surface: listOf(BILL),
    label: LATE,
    view_values: JSON.stringify(comparedOf(BILL)),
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
    (patchFromForm({ ...form, ...more } as never) as { conditions?: Condition })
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
    any(
      compare(value(DUE), 'lessThan', today(-30)),
      all(
        compare(value(LEFT), 'greaterThanOrEqual', number('10.5', 'CAD')),
        compare(value(LEFT), 'lessThanOrEqual', number('99', 'CAD')),
      ),
    ),
  );
  assert.deepEqual(
    drafted({ view_test_1_is: 'thisWeek', view_test_5_of: '' }),
    all(
      compare(value(DUE), 'greaterThanOrEqual', today(0, 'week')),
      compare(value(DUE), 'lessThan', today(1, 'week')),
    ),
  );
  assert.deepEqual(
    drafted({ view_test_1_is: 'empty', view_test_5_of: '' }),
    empty(value(DUE)),
  );
  // A number that can be read two ways is refused, never guessed.
  const read = (left: string) =>
    parseCustomizationPatch(
      viewOf(plain, BILL, 'Probe', drafted({ view_test_5_a: left })!),
    ).status;
  assert.equal(read('1200'), 'parsed');
  assert.equal(read('1,200'), 'invalid');
});

test('it is stored with the currency each record names, and read in words', () => {
  const view = listIn(saved, HIRE).views.find(
    ({ viewId: id }) => id === viewId(HIRE, 'Dear in dollars'),
  )!;
  assert.deepEqual(view.conditions!.currencies, [{ of: RATE, by: CURRENCY }]);
  assert.equal(view.conditions!.links, undefined);
  const ramp = listIn(saved, HIRE).views.find(
    ({ label }) => label === 'From a depot with a ramp',
  )!;
  assert.deepEqual(ramp.conditions!.links, [
    { relationId: HIRE_DEPOT, queryId: at(`query.${DEPOT}_list`) },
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
    /It keeps only records where Due is before today and Left is more than CAD 0\. Days are the own days of each record’s company/u,
  );
  assert.match(
    text,
    /where Due is empty or Due is more than 20 days ago or Hours is from 2 to 3\.5\./u,
  );
  assert.match(
    text,
    /where Rate is more than USD 99\.5 and Depot is filled in\./u,
  );
  assert.match(text, /where Depot: Ramp is yes\./u);
});

test('each refusal is said in words', () => {
  const due = value(DUE);
  assert.equal(
    refusal(compare(due, 'greaterThan', number('3'))),
    'Due is a date. Compare it with a day.',
  );
  assert.equal(
    refusal(compare(value(HOURS), 'lessThan', today())),
    'Hours is not a date. Do not compare it with a day.',
  );
  assert.equal(
    refusal(compare(value(NOTE), 'lessThan', value(NOTE))),
    'Note and Note cannot be compared with each other.',
  );
  assert.equal(
    refusal(compare(value(LEFT), 'greaterThan', number('0'))),
    'Say in which currency Left is compared.',
  );
  assert.equal(
    refusal(compare(value(LEFT), 'greaterThan', number('0', 'USD'))),
    'Left is not kept in USD. Choose CAD.',
  );
  assert.equal(
    refusal(compare(value(HOURS), 'lessThan', number('4', 'CAD'))),
    'Hours is not an amount, so it has no currency.',
  );
  assert.equal(
    refusal(compare(value(BACK), 'lessThan', today())),
    'Repair bill has nothing by that name to go by.',
  );
  assert.equal(
    refusal(compare(today(), 'greaterThan', due)),
    'Name first what is compared, then what it is compared with.',
  );
  assert.equal(
    refusal(any(filled(due), filled(due))),
    'The same condition stands there twice. Give each once.',
  );
});

test('a condition that is none is no request', () => {
  const parsed = (where: unknown) => parseBoundCondition({ where });
  const one = compare(value(DUE), 'equal', today());
  assert.ok(parsed(one));
  assert.ok(parsed(all(...Array.from({ length: 8 }, () => one))));
  for (const wrong of [
    all(...Array.from({ length: 9 }, () => one)),
    all(),
    compare(value(DUE), 'equal', day('2026-02-30')),
    compare(value(HOURS), 'equal', number('1e3')),
    compare(value('due; drop'), 'equal', today()),
    compare(value(DUE), 'equal', today(99_999)),
    all(all(all(one))),
    { ...one, more: true },
  ])
    assert.equal(parsed(wrong), null, JSON.stringify(wrong));
});

test('today, this week and this month are days of the company', () => {
  // 30 June 2026 is a Tuesday.
  const on = (add: number, of: 'day' | 'week' | 'month') =>
    dayMeant({ add, of }, '2026-06-30');
  assert.equal(on(-30, 'day'), '2026-05-31');
  assert.equal(on(0, 'week'), '2026-06-29');
  assert.equal(on(1, 'week'), '2026-07-06');
  assert.equal(on(0, 'month'), '2026-06-01');
  assert.equal(on(7, 'month'), '2027-01-01');
  assert.equal(dayMeant({ add: 0, of: 'week' }, '2026-07-05'), '2026-06-29');
});

test('what is not known is neither true nor false', () => {
  const answer = (condition: Condition, left: string | null, code = 'CAD') =>
    conditionTruth(
      condition,
      (operand) =>
        operand.kind === 'field' && operand.fieldId === LEFT && left !== null
          ? {
              kind: 'decimal',
              value: left,
              precision: 38,
              scale: 18,
              currency: code,
              unit: null,
            }
          : null,
      '2026-06-30',
    );
  const more = compare(value(LEFT), 'greaterThan', number('0', 'CAD'));
  const not: Condition = { kind: 'not', schemaVersion: 'v6', term: more };
  assert.equal(answer(more, '80'), 'true');
  assert.equal(answer(more, '0'), 'false');
  assert.equal(answer(more, null), 'unknown');
  assert.equal(answer(not, null), 'unknown');
  assert.equal(answer(more, '900', 'USD'), 'unknown');
  // One amount that cannot be compared says nothing of the other terms.
  assert.equal(answer(any(more, empty(value(DUE))), '900', 'USD'), 'true');
  assert.equal(answer(all(more, empty(value(DUE))), '900', 'USD'), 'unknown');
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
      { where: lateBills },
      mode,
    );
  }
  assert.equal(surfacesHaveConditions(saved.surfaces as Json[]), true);
  assert.equal(surfacesHaveConditions(plain.surfaces as Json[]), false);
  assert.ok(VIEW_CONDITION_SURFACE_READER > 262);
  // A Calendar offers no tab for a view it cannot open.
  assert.deepEqual(
    calendarTabs(list.views as never).map(({ label }) => label),
    ['All'],
  );
});

test('the counts of the tabs come with a later page of a source, and of no other list', () => {
  const queryId = 'northstar.app:query.custom_repair_bill_list';
  const ask = (more: Json) =>
    parseSharedListArguments(
      {
        includeArchived: false,
        list: {
          cursor: null,
          matchMode: 'substring',
          pageSize: 25,
          relationLabels: [],
          schemaVersion: SHARED_LIST_QUERY_VERSION,
          search: '',
          sort: [],
          viewCounts: [{ viewId: 'acme.moneyout:list_view.late', filters: [] }],
          ...more,
        },
      } as never,
      {
        declaredParameterIds: [],
        exportMaximumResultCount: 1000,
        maximumResultCount: 100,
        queryId,
      },
    );
  const source = 'acme.moneyout:source.open';
  const refused = /view counts are requested without export or a cursor/u;
  assert.equal(ask({})!.viewCounts!.length, 1);
  assert.throws(() => ask({ cursor: 'x' }), refused);
  assert.throws(() => ask({ outputMode: 'export' }), refused);
  assert.throws(() => ask({ outputMode: 'export', source }), refused);
  // Past that rule: what is refused now is the cursor made up here.
  assert.throws(
    () => ask({ cursor: 'x', source }),
    (error: Error) => !refused.test(error.message),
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
    ['All', 'Late back', 'From a depot with a ramp'],
  );
});

test('a link that a view goes by may still be changed later: the view reads it live', () => {
  const link = String(
    (saved.relations as Json[]).find(
      ({ relationId }) =>
        JSON.stringify(listIn(saved, HIRE).views).includes(
          String(relationId),
        ) && relationId,
    )!.relationId,
  );
  const { references } = classifyLinkDependents(saved, link);
  const ofViews = references.filter(({ path }) => path.includes('.conditions'));
  assert.ok(ofViews.length > 1, JSON.stringify(references));
  assert.deepEqual(
    ofViews.filter((one) => one.class !== 'emit'),
    [],
  );
});
