/**
 * FIRST-PAGE-1: the day a stage must be done by, by hand on December 2026
 * (the 7th is a Monday).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { enginesInUse } from '../../packages/canonical-model/src/engines-in-use.js';
import { conditionTruth } from '../../packages/canonical-model/src/condition.js';
import {
  daysBetween,
  stepDueDay,
} from '../../packages/canonical-model/src/step-deadline.js';
import {
  STEP_DUE,
  STEP_DUE_SOURCE,
} from '../../packages/canonical-model/src/step-deadline-source.js';
import { createSourceListReader } from '../../packages/postgres-provider/src/engine-source-list.js';
import {
  TRADES,
  byPromise,
  lateList,
  roundsInTwo,
  roundsOut,
} from '../helpers/first-page-fixture.js';
import { shop } from '../helpers/role-reads-fixture.js';

const working = (count: number, weekdays = [1, 2, 3, 4, 5]) => ({
  kind: 'workingDays' as const,
  count,
  weekdays,
});

test('two working days: a weekend and closed days are passed over', () => {
  const due = (began: string, ...closed: [string, string | null][]) =>
    stepDueDay(
      began,
      working(2),
      closed.map(([from, to]) => ({ from, to })),
    );
  assert.equal(due('2026-12-07'), '2026-12-09');
  assert.equal(due('2026-12-07', ['2026-12-08', null]), '2026-12-10');
  assert.equal(due('2026-12-10'), '2026-12-14');
  assert.equal(due('2026-12-05'), '2026-12-08');
  // Closed Thursday 24 to Friday 1 January, typed the wrong way round too.
  assert.equal(due('2026-12-23', ['2026-12-24', '2027-01-01']), '2027-01-05');
  assert.equal(due('2026-12-23', ['2027-01-01', '2026-12-24']), '2027-01-05');
  // The day it began itself being closed moves nothing.
  assert.equal(due('2026-12-07', ['2026-12-07', null]), '2026-12-09');
});

test('a working Saturday, a month end and a leap day', () => {
  assert.equal(
    stepDueDay('2026-12-10', working(2, [1, 2, 3, 4, 5, 6]), []),
    '2026-12-12',
  );
  assert.equal(stepDueDay('2028-02-28', working(1), []), '2028-02-29');
  assert.equal(
    stepDueDay('2026-12-31', { kind: 'days', count: 1 }, []),
    '2027-01-01',
  );
  assert.equal(
    stepDueDay('2026-12-12', { kind: 'days', count: 0 }, []),
    '2026-12-12',
  );
  // Before 1970 the weekday is right too: 5 January 1970 was a Monday.
  assert.equal(stepDueDay('1969-12-26', working(1), []), '1969-12-29');
});

test('always closed: no day is invented', () => {
  assert.equal(
    stepDueDay('2026-12-07', working(1), [
      { from: '2026-12-01', to: '2046-12-01' },
    ]),
    null,
  );
});

test('the ready list keeps late, today and not known apart', () => {
  const { authored } = shop(...TRADES, byPromise);
  const ready = engineCatalogue(authored).sources.get(STEP_DUE_SOURCE)!.ready!;
  assert.equal(ready.length, 1);
  const today = '2026-12-10';
  const due = {
    Wednesday: '2026-12-09',
    Thursday: '2026-12-10',
    Friday: '2026-12-11',
    November: '2026-11-30',
    'Nothing typed': null,
  };
  const kept = Object.fromEntries(
    ready[0]!.views.map((view) => [
      view.label,
      Object.entries(due).flatMap(([title, day]) =>
        conditionTruth(
          view.conditions!,
          (operand) => {
            assert.ok(operand.kind === 'engine');
            assert.equal(operand.valueId, STEP_DUE.due);
            return day === null ? null : { kind: 'date', value: day };
          },
          today,
        ) === 'true'
          ? [title]
          : [],
      ),
    ]),
  );
  assert.deepEqual(kept, {
    Late: ['Wednesday', 'November'],
    'Due today': ['Thursday'],
    'Not known': ['Nothing typed'],
  });
  // The oldest stands first, and each row says how many days it is late.
  assert.deepEqual(ready[0]!.views[0]!.sort, [
    { column: STEP_DUE.due, direction: 'ascending' },
  ]);
  assert.ok(ready[0]!.views[0]!.columns.includes(STEP_DUE.late));
  assert.equal(daysBetween(due.November, today), 10);
  assert.equal(daysBetween(due.Wednesday, today), 1);
});

const NO_QUERIES = {
  familyId: 'northstar.compiler:projection-family.query-catalog',
  payloadSchemaVersion: 'northstar.query-catalog-payload/v0-provisional',
  payload: {
    kind: 'queryCatalogPayload',
    schemaVersion: 'northstar.query-catalog-payload/v0-provisional',
    queries: [],
  },
};

test('five seconds hold for the questions about rights too, and each list is asked once', async () => {
  const { authored } = shop(
    ...TRADES,
    byPromise,
    roundsInTwo,
    roundsOut,
    lateList,
  );
  const engines = enginesInUse(authored)!;
  const read = async (
    takes: number,
    together?: Parameters<typeof createSourceListReader>[0]['together'],
  ) => {
    let clock = 0;
    const asked: string[] = [];
    const kind = await createSourceListReader({
      now: () => clock,
      pool: {} as never,
      policy: async () => ({}) as never,
      storage: async () => null,
      ...(together && { together }),
      queryGateway: {
        previewEligibility: async (_view: unknown, queryId: string) => {
          clock += takes;
          asked.push(queryId);
          return 'ineligible';
        },
      } as never,
    })
      .read(
        {
          engines,
          projections: { query: NO_QUERIES },
        } as never,
        {
          queryId: 'none',
          company: '74000000-0000-4000-8000-000000000001',
          query: { source: STEP_DUE_SOURCE } as never,
        },
      )
      .then(
        (answer) => (answer === null ? 'unavailable' : 'shown'),
        (error: { code?: string }) => error.code,
      );
    return { kind, asked };
  };
  // Three stages of two types, and nobody may open either list.
  const quick = await read(0);
  assert.equal(quick.kind, 'unavailable');
  assert.equal(quick.asked.length, 2);
  assert.equal(new Set(quick.asked).size, 2);
  const slow = await read(6_000);
  assert.equal(slow.kind, 'SOURCE_LIST_TOO_MANY', 'the clock is not looked at');
  assert.equal(
    slow.asked.length,
    1,
    'a right was asked after the time was over',
  );
  // SMALL-FIXES-1: asked together, they are handed what is left; and where the
  // database ends one of them for it, that is said as any other lack of time.
  let left: number | undefined;
  const cut = await read(0, async (_view, _rights, remaining) => {
    left = remaining?.();
    throw Object.assign(new Error('canceling statement'), { code: '57014' });
  });
  assert.ok(
    left !== undefined && left > 1 && left <= 5_000,
    `the rights of a source were asked without its time: ${String(left)}`,
  );
  assert.equal(cut.kind, 'SOURCE_LIST_TOO_MANY');
});
