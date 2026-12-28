// postgres-suite: postgres-752 (estimate 200 s)
/**
 * BATCH-279: SHOP-PLAN-2 with CLOCKS-1. Work on which clocks run has begun: its
 * start is neither compared nor written, and the time until now is taken off.
 * Two people on one job are two running clocks, which the owner's choice adds
 * up for the people. A clock that runs since Monday and is read on Tuesday
 * seems forgotten: it takes no hour off, but the work has begun all the same.
 * A shop is a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  workDayAfter,
  type PlanDatesAnswer,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import type { WorkPlanRevision } from '../../packages/customization/src/index.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { FABRICATION, severalShop } from '../helpers/several-shop.js';
import {
  headers,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import { id, NS, type Row } from '../helpers/work-plan-shop.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
/** The clocks of a job are those of its people, added up. */
const shop = severalShop(
  base,
  {
    ...FABRICATION,
    choices: { ...FABRICATION.choices, clockedBy: 'also' },
  },
  { clock: true },
);
/** Two weeks ahead, a Monday in any zone. */
const MONDAY = (() => {
  const today = new Date().toISOString().slice(0, 10);
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return workDayAfter(today, 14 - weekday);
})();
const day = (n: number) => workDayAfter(MONDAY, n);
const field = (type: string, name: string) => id('field', `${type}_${name}`);
async function make(
  w: TimeWorld,
  type: string,
  values: Row,
  links: Readonly<Record<string, string>> = {},
  company?: string,
) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`custom_${type}_create`, {
    recordId,
    ...(company ? { legalEntityId: company } : {}),
    values: Object.fromEntries(
      Object.entries(values).map(([k, v]) => [field(type, k), v]),
    ) as never,
    relations: Object.fromEntries(
      Object.entries(links).map(([k, v]) => [
        id('relation', `${type}_${k}`),
        v,
      ]),
    ),
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}
const thing = (w: TimeWorld, type: string, name: string, more: Row = {}) =>
  make(w, type, {
    name,
    status: `${NS}:option.custom_${type}_status_ready`,
    ...more,
  });
const revisionOf = async (w: TimeWorld, type: string, recordId: string) =>
  Number((await w.world.read(`custom_${type}`, recordId)).revision);
async function press(
  w: TimeWorld,
  type: string,
  action: string,
  recordId: string,
  revision?: number,
) {
  const done = await w.world.invoke(`custom_${type}_action_${action}`, {
    recordId,
    expectedRevision: revision ?? (await revisionOf(w, type, recordId)),
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
}
async function plan(
  w: TimeWorld,
  { surfaceId, revisionId, body }: WorkPlanRevision = shop.revision,
  actor: DemoActor = 'manager',
): Promise<WorkPlanPage> {
  const result = await w.world.runtime.entry.run(headers(actor), (view) =>
    w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: body.listQuery.queryId,
      arguments: {
        [`${body.listQuery.queryId.replace(':query.', ':parameter.')}_legal_entity_scope`]:
          COMPANY,
        timelinePage: {
          surfaceId,
          revisionId,
          company: COMPANY,
          date: MONDAY,
          days: 14,
          filters: {},
        },
      },
    }),
  );
  assert.equal(result.outcome, 'exact', JSON.stringify(result));
  return result.timelinePage!.plan!;
}
const use = (
  w: TimeWorld,
  recordIds: readonly string[],
  yes: { digest: string; follows: string } | null = null,
  revision: WorkPlanRevision = shop.revision,
  actor: DemoActor = 'manager',
): Promise<PlanDatesAnswer> =>
  w.world.runtime.entry.run(headers(actor), (view) =>
    w.world.runtime.workPlanDates.use(
      view,
      {
        surfaceId: revision.surfaceId,
        company: COMPANY,
        recordIds,
        withoutQuoted: false,
      },
      yes,
    ),
  );
const read = (answer: PlanDatesAnswer) => {
  assert.ok(
    answer.status === 'review' || answer.status === 'changed',
    JSON.stringify(answer),
  );
  return answer.review;
};
const yesTo = (answer: PlanDatesAnswer) => {
  const { digest, follows } = read(answer);
  return { digest, follows: follows.read };
};
const dates = async (w: TimeWorld, type: string, recordId: string) => {
  const { values } = await w.world.read(`custom_${type}`, recordId);
  return [
    values[field(type, 'planned_start')] ?? null,
    ...(type === 'job' ? [values[field(type, 'planned_end')] ?? null] : []),
  ];
};

test('two running clocks: four hours each are taken off once, the start stays Monday; forgotten on Tuesday, the work has still begun', async () => {
  const authored = structuredClone(shop.authored);
  authored.package = base.package;
  const w = await timeWorld(
    'batch-279-work-begun',
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    ),
  );
  await w.link(w.ana);
  await w.link(w.ben);
  const station = await thing(w, 'station', 'Line one');
  const [ann, bob] = [
    await thing(w, 'person', 'Ann', { can_weld: true }),
    await thing(w, 'person', 'Bob', { can_weld: true }),
  ];
  const keel = await make(
    w,
    'job',
    { name: 'Keel', not_before: MONDAY, hours_needed: '12', welder_hours: '6' },
    { station, welder_one: ann, welder_two: bob },
    COMPANY,
  );
  await press(w, 'job', 'accept', keel, 1);
  const first = await use(w, [keel]);
  assert.equal((await use(w, [keel], yesTo(first))).status, 'written');
  assert.deepEqual(await dates(w, 'job', keel), [MONDAY, day(1)]);
  const now = async () => {
    const line = (await plan(w)).lines.find((l) => l.recordId === keel)!;
    return [
      line.start,
      line.end,
      line.places!.endsAt,
      line.written!.begun,
      line.written!.fits,
    ];
  };
  // 12 hours of a station with 8 a day.
  assert.deepEqual(await now(), [MONDAY, day(1), '12:00', undefined, true]);

  await w.clock('2031-05-05T14:00:00Z');
  await w.clockIn(w.ana, 'custom_job', keel);
  await w.clockIn(w.ben, 'custom_job', keel);
  await w.clock('2031-05-05T18:00:00Z');
  // 4 hours each are 4 hours of the work, not 8: 8 are left.
  assert.deepEqual(await now(), [MONDAY, MONDAY, '16:00', 'yes', false]);
  let shown = read(await use(w, [keel])).rows[0]!;
  assert.deepEqual([shown.start!.stays, shown.end!.stays], ['begun', null]);

  // Tuesday, and nobody ended them: they add nothing, but it has begun.
  await w.clock('2031-05-06T15:00:00Z');
  assert.deepEqual(await now(), [MONDAY, day(1), '12:00', 'yes', true]);
  shown = read(await use(w, [keel])).rows[0]!;
  assert.deepEqual([shown.start!.stays, shown.end!.stays], ['begun', 'same']);
  assert.deepEqual(await dates(w, 'job', keel), [MONDAY, day(1)]);
});
