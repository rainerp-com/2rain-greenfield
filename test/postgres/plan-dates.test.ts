// postgres-suite: postgres-540 (estimate 180 s)
/**
 * PLAN-DATES-1 on PostgreSQL: the brief's dates on stored records of a shop
 * built only from Customize members, read through the real gateway, grants
 * and booking diary. Day 0 is a Monday ahead and stands for 1 June: day 7 is
 * Monday 8 June. Every case makes its own stations.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { renderSurfaceRuntimeWithData } from '../../apps/web/src/surface-runtime.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  workDayAfter,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  headers,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import {
  NS,
  WORKSHOP,
  id,
  shopWithPlan,
  type Row,
} from '../helpers/work-plan-shop.js';

const H = 3600;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const shop = shopWithPlan(base, WORKSHOP, { together: true });
const { surfaceId, revisionId, body } = shop.revision;
const MONDAY = (() => {
  const today = new Date().toISOString().slice(0, 10);
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return workDayAfter(today, 14 - weekday);
})();
const day = (n: number) => workDayAfter(MONDAY, n);
const field = (type: string, name: string) => id('field', `${type}_${name}`);
const link = (name: string) => id('relation', `job_${name}`);
const SCOPE = `${NS}:parameter.custom_job_list_legal_entity_scope`;

let opened: Promise<TimeWorld> | undefined;
const world = () =>
  (opened ??= (async () => {
    const authored = structuredClone(shop.authored);
    authored.package = base.package;
    const w = await timeWorld(
      'plan-dates',
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled'),
        authored,
        customPermissionBindings(authored),
      ),
    );
    await w.link(w.ana);
    return w;
  })());

const ran = (made: { outcome: string }) =>
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
async function station(w: TimeWorld, name: string) {
  const recordId = randomUUID();
  ran(
    await w.world.invoke('custom_station_create', {
      recordId,
      values: {
        [field('station', 'name')]: name,
        [field('station', 'hours_a_day')]: '8',
        [field('station', 'status')]:
          `${NS}:option.custom_station_status_ready`,
      } as never,
      relations: {} as never,
    }),
  );
  return recordId;
}
const revision = async (w: TimeWorld, recordId: string) =>
  (await w.world.read('custom_job', recordId)).revision;
async function press(
  w: TimeWorld,
  recordId: string,
  action: string,
  /** Said for a record the reader may not read. */
  known?: number,
) {
  ran(
    await w.world.invoke(`custom_job_action_${action}`, {
      recordId,
      expectedRevision: known ?? (await revision(w, recordId)),
    }),
  );
}
async function job(
  w: TimeWorld,
  name: string,
  on: string,
  hours: string,
  more: {
    readonly notBefore?: string;
    readonly after?: string;
    readonly with?: string;
    readonly company?: string;
    readonly quoted?: true;
  } = {},
) {
  const recordId = randomUUID();
  ran(
    await w.world.invoke('custom_job_create', {
      recordId,
      legalEntityId: more.company ?? COMPANY,
      values: {
        [field('job', 'name')]: name,
        [field('job', 'hours_needed')]: hours,
        [field('job', 'not_before')]: more.notBefore ?? MONDAY,
      } as never,
      relations: {
        [link('station')]: on,
        ...(more.after && { [link('waits_for')]: more.after }),
        ...(more.with && { [link('starts_with')]: more.with }),
      } as never,
    }),
  );
  if (!more.quoted) await press(w, recordId, 'accept');
  return recordId;
}
/** The three stations and jobs of the brief. */
async function frame(w: TimeWorld, name: string, cutting: string) {
  const [saw, bench, booth] = [
    await station(w, name + ' saw'),
    await station(w, name + ' bench'),
    await station(w, name + ' booth'),
  ];
  const cut = await job(w, 'Cutting', saw, cutting);
  const weld = await job(w, 'Welding', bench, '8', {
    notBefore: day(7),
    after: cut,
  });
  const paint = await job(w, 'Painting', booth, '8', { with: weld });
  return { saw, bench, booth, cut, weld, paint };
}
/** Points a link of a stored job at another job, past every door. */
async function relink(
  w: TimeWorld,
  recordId: string,
  name: string,
  to: string,
) {
  const release = await w.run('manager', (v) =>
    Promise.resolve(v.release.releaseId),
  );
  const { table, column } = (
    await w.admin.query<{ table: string; column: string }>(
      `SELECT x->>'physicalTableName' AS table, r->'relationColumn'->>'physicalName' AS column
         FROM (SELECT north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload') AS p) s,
              jsonb_array_elements(p->'entities') x, jsonb_array_elements(p->'relations') r
        WHERE x->>'entityId'=$4 AND r->>'relationId'=$5`,
      [w.tenant, w.environment, release, id('entity', 'job'), link(name)],
    )
  ).rows[0]!;
  const done = await w.admin.query(
    `UPDATE north_star_module."${table}" SET "${column}"=$2 WHERE record_id=$1`,
    [recordId, to],
  );
  assert.equal(done.rowCount, 1);
}
async function plan(
  w: TimeWorld,
  ask: { readonly withoutQuoted?: true } = {},
): Promise<WorkPlanPage> {
  const result = await w.world.runtime.entry.run(headers('manager'), (view) =>
    w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: body.listQuery.queryId,
      arguments: {
        [SCOPE]: COMPANY,
        timelinePage: {
          surfaceId,
          revisionId,
          company: COMPANY,
          date: MONDAY,
          days: 14,
          filters: {},
          ...ask,
        },
      },
    }),
  );
  assert.equal(result.outcome, 'exact', JSON.stringify(result));
  assert.ok(result.timelinePage?.plan);
  return result.timelinePage.plan;
}
const line = (page: WorkPlanPage, recordId: string) =>
  page.lines.find((l) => l.recordId === recordId)!;
/** `day hours` of one job, days counted from the Monday. */
const hoursOf = (page: WorkPlanPage, recordId: string) =>
  page.rows.flatMap((r) =>
    r.days.flatMap((d, n) =>
      d.work
        .filter((x) => x.recordId === recordId)
        .map((x) => `${String(n)}: ${String(x.seconds / H)}`),
    ),
  );
/** What the served page says of one job, without its HTML. */
async function words(w: TimeWorld, recordId: string) {
  const { html } = await w.world.runtime.entry.run(headers('manager'), (view) =>
    renderSurfaceRuntimeWithData(
      view,
      `/?surface=${encodeURIComponent(surfaceId)}&date=${MONDAY}&days=14&${encodeURIComponent(SCOPE)}=${COMPANY}`,
      {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
      } as never,
    ),
  );
  const row = new RegExp(
    `<(tr|li) data-record="${recordId}">.*?</\\1>`,
    'su',
  ).exec(html);
  assert.ok(row, 'the job is on the page');
  return row[0].replaceAll(/<[^>]*>/gu, ' ').replaceAll(/\s+/gu, ' ');
}
async function book(
  w: TimeWorld,
  recordId: string,
  resourceId: string,
  on: string,
  from: string,
  to: string,
) {
  ran(
    await w.world.invoke('custom_job_station_hold', {
      recordId,
      expectedRevision: await revision(w, recordId),
      arguments: {
        resourceId,
        quantity: '1',
        interval: { kind: 'time', start: `${on}T${from}`, end: `${on}T${to}` },
      },
    }),
  );
}

test('cutting ends Tuesday, welding not before Monday: Monday, decided by the day; painting with it', async () => {
  const w = await world();
  const s = await frame(w, 'First', '16');
  const page = await plan(w);
  assert.equal(line(page, s.cut).end, day(1));
  assert.deepEqual(hoursOf(page, s.weld), ['7: 8']);
  assert.deepEqual(hoursOf(page, s.paint), ['7: 8']);
  assert.equal(line(page, s.paint).together?.at, '08:00');
  assert.match(
    await words(w, s.weld),
    new RegExp(
      `Starts together with Painting , at 08:00 Decided by its “not before” day \\(${day(7)}\\)`,
      'u',
    ),
  );
});

test('cutting ends a week later on Tuesday: Wednesday, decided by the one before, 2 days late', async () => {
  const w = await world();
  const s = await frame(w, 'Second', '56');
  const page = await plan(w);
  assert.equal(line(page, s.cut).end, day(8));
  for (const one of [s.weld, s.paint])
    assert.deepEqual(hoursOf(page, one), ['9: 8']);
  const said = await words(w, s.weld);
  assert.match(said, /Decided by the work before it/u);
  assert.match(said, /2 calendar days later than asked/u);
});

test('the booth is booked until noon: both at noon, and the page says for which one', async () => {
  const w = await world();
  const s = await frame(w, 'Third', '16');
  const other = await job(w, 'Other customer', s.booth, '4');
  await book(w, other, s.booth, day(7), '08:00', '12:00');
  const page = await plan(w);
  for (const one of [s.weld, s.paint]) {
    assert.deepEqual(hoursOf(page, one), ['7: 4', '8: 4']);
    assert.equal(line(page, one).together?.at, '12:00');
  }
  assert.match(
    await words(w, s.weld),
    /then no free hours for Painting until \d{4}-\d\d-\d\d 12:00/u,
  );
  // Welding has started: it stays, and painting no longer waits for it.
  await press(w, s.weld, 'start');
  const after = await plan(w);
  assert.ok(line(after, s.weld).start! < MONDAY, 'started work goes on now');
  assert.equal(line(after, s.paint).start, MONDAY);
  assert.match(await words(w, s.paint), /Starts with Welding : already begun/u);
  // Done: painting stays in the plan, and the page still knows the name.
  await press(w, s.weld, 'finish');
  assert.deepEqual(hoursOf(await plan(w), s.paint), ['0: 8']);
  assert.match(await words(w, s.paint), /Starts with Welding : already begun/u);
});

test('a quote holds no agreed work, also when quoted work is left out', async () => {
  const w = await world();
  const [bench, booth] = [
    await station(w, 'Quote bench'),
    await station(w, 'Quote booth'),
  ];
  const quote = await job(w, 'Quote', booth, '8', {
    notBefore: day(3),
    quoted: true,
  });
  const agreed = await job(w, 'Agreed', bench, '8', { with: quote });
  const page = await plan(w);
  assert.equal(line(page, agreed).start, day(0));
  assert.equal(line(page, quote).start, day(3));
  assert.match(
    await words(w, agreed),
    /Does not start together with Quote : a quote never holds agreed work/u,
  );
  const without = await plan(w, { withoutQuoted: true });
  assert.equal(line(without, agreed).start, day(0));
  assert.equal(line(without, agreed).together, undefined);
  // One that was given up is not a quote: then nobody can say when both start.
  const gone = await job(w, 'Gone', booth, '1');
  const left = await job(w, 'Left', bench, '1', { with: gone });
  await press(w, gone, 'give_up');
  assert.equal(line(await plan(w), left).notPlanned, 'togetherOutside');
});

test('a partner in another company: nothing of it is told but that it is other work', async () => {
  const w = await world();
  const [bench, booth] = [
    await station(w, 'Theirs bench'),
    await station(w, 'Theirs booth'),
  ];
  const theirs = await job(w, 'SECRET-PARTNER', bench, '8', {
    notBefore: day(2),
    company: w.companyB,
    quoted: true,
  });
  await press(w, theirs, 'accept', 1);
  const mine = await job(w, 'Mine', booth, '8');
  // A link into another company is refused when it is made; one that stands
  // in the table all the same leaks nothing.
  await relink(w, mine, 'starts_with', theirs);
  const page = await plan(w);
  assert.equal(line(page, mine).start, day(2));
  const sent = JSON.stringify(page);
  assert.ok(!sent.includes('SECRET-PARTNER') && !sent.includes(theirs));
  assert.match(
    await words(w, mine),
    /Is to start together with other work Decided by other work/u,
  );
});

test('a circle over both kinds of link is refused, naming the records', async () => {
  const w = await world();
  const s = await frame(w, 'Fourth', '16');
  await relink(w, s.cut, 'waits_for', s.paint);
  const page = await plan(w);
  for (const one of [s.cut, s.weld, s.paint])
    assert.equal(line(page, one).notPlanned, 'circle');
  assert.match(
    await words(w, s.cut),
    /In the circle: Cutting , Painting , Welding \./u,
  );
});
