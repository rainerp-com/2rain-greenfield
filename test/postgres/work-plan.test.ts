// postgres-suite: postgres-566 (estimate 224 s)
/**
 * SHOP-PLAN-1 on PostgreSQL: a workshop built only from Customize members,
 * its open jobs planned day by day through the real gateway, grants and
 * booking engine, against tables written by hand. Every case makes its own
 * stations, so none sees another's work. All work is "not before" a Monday
 * ahead: whole days, whatever the time of the run.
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
import { COMPANY, type DemoActor } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  headers,
  memberships,
  timeWorld,
  type TimeWorld,
} from '../helpers/time-clock-world.js';
import { clockStages } from '../helpers/clock-stages-fixture.js';
import { patch, withClocks } from '../helpers/line-host-fixture.js';
import {
  NS,
  WORKSHOP,
  applied,
  id,
  shopWithPlan,
  withSecondWork,
  type Row,
} from '../helpers/work-plan-shop.js';

const JOB = 'custom_job';
const H = 3600;
const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const first = shopWithPlan(base, WORKSHOP, { clock: true, overbook: true });
const both = withSecondWork(base, first.chain, WORKSHOP, {
  ...WORKSHOP,
  work: 'Service',
});
/** OPENED-FILLS-1: a job has steps with a clock of their own, and time on the
 * job goes on them while one is open. */
const STEP = 'custom_job_lines';
const stepped = withClocks(
  base,
  [
    ...both.chain,
    ...[
      {
        kind: 'addLineTable',
        entity: id('entity', 'job'),
        label: 'Steps',
        fields: [{ label: 'Description', type: 'text', required: true }],
      },
      {
        kind: 'declareLifecycle',
        entity: id('entity', 'job_lines'),
        initial: 'Open',
        states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
        transitions: [{ label: 'Tick off', from: 'Open', to: 'Done' }],
      },
    ].map((one) => patch(one)),
  ],
  [id('entity', 'job_lines')],
);
stepped.push(
  clockStages(id('entity', 'job'), id('entity', 'job_lines'), [
    `${NS}:state.${STEP}_open`,
  ]),
);
const { surfaceId, revisionId, body } = first.revision;

/** Monday at least a week ahead, in no zone's doubt. */
const MONDAY = (() => {
  const today = new Date().toISOString().slice(0, 10);
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return workDayAfter(today, 14 - weekday);
})();
const day = (n: number) => workDayAfter(MONDAY, n);

let shared: Promise<TimeWorld> | undefined;
const world = () =>
  (shared ??= (async () => {
    const authored = structuredClone(applied(base, stepped));
    authored.package = base.package;
    const w = await timeWorld(
      'work-plan',
      nextPlatformRelease(
        readCompiledRelease('apps/web/release/app.compiled'),
        authored,
        customPermissionBindings(authored),
      ),
    );
    await w.link(w.ana);
    return w;
  })());

const field = (type: string, name: string) => id('field', `${type}_${name}`);
async function make(
  w: TimeWorld,
  type: string,
  values: Row,
  relations: Row = {},
  company?: string,
) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`custom_${type}_create`, {
    recordId,
    ...(company ? { legalEntityId: company } : {}),
    values: values as never,
    relations: relations as never,
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}
const station = (w: TimeWorld, name: string, hours: string, more: Row = {}) =>
  make(w, 'station', {
    [field('station', 'name')]: name,
    [field('station', 'hours_a_day')]: hours,
    [field('station', 'status')]: `${NS}:option.custom_station_status_ready`,
    ...more,
  });
interface JobInput {
  readonly name: string;
  readonly on: string;
  readonly hours?: string;
  readonly after?: string;
  readonly due?: string;
  readonly quoted?: true;
  readonly company?: string;
  readonly type?: 'job' | 'service';
  readonly more?: Row;
}
async function job(w: TimeWorld, input: JobInput) {
  const type = input.type ?? 'job';
  const recordId = await make(
    w,
    type,
    {
      [field(type, 'name')]: input.name,
      ...(input.hours ? { [field(type, 'hours_needed')]: input.hours } : {}),
      [field(type, 'not_before')]: MONDAY,
      ...(input.due ? { [field(type, 'due')]: input.due } : {}),
      ...input.more,
    },
    {
      [id('relation', `${type}_station`)]: input.on,
      ...(input.after
        ? { [id('relation', `${type}_waits_for`)]: input.after }
        : {}),
    },
    input.company ?? COMPANY,
  );
  if (!input.quoted) await press(w, type, 'accept', recordId, 1);
  return recordId;
}
async function press(
  w: TimeWorld,
  type: string,
  action: string,
  recordId: string,
  expectedRevision: number,
) {
  const done = await w.world.invoke(`custom_${type}_action_${action}`, {
    recordId,
    expectedRevision,
  });
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
}
async function book(
  w: TimeWorld,
  recordId: string,
  stationId: string,
  on: string,
  from: string,
  to: string,
  revision = 2,
  action = `${JOB}_station_hold`,
) {
  const held = await w.world.invoke(action, {
    recordId,
    expectedRevision: revision,
    arguments: {
      resourceId: stationId,
      quantity: '1',
      interval: { kind: 'time', start: `${on}T${from}`, end: `${on}T${to}` },
    },
  });
  assert.equal(held.outcome, 'succeeded', JSON.stringify(held));
}
async function plan(
  w: TimeWorld,
  ask: { date?: string; days?: number; withoutQuoted?: true } = {},
  actor: DemoActor = 'manager',
): Promise<WorkPlanPage> {
  const result = await w.world.runtime.entry.run(headers(actor), (view) =>
    w.world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: body.listQuery.queryId,
      arguments: {
        [`${NS}:parameter.${JOB}_list_legal_entity_scope`]: COMPANY,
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
  const page = result.timelinePage?.plan;
  assert.ok(page);
  return page;
}
/** What a station does, as `day: name hours`; other work as `other`. */
function table(page: WorkPlanPage, stationId: string) {
  const names = new Map(page.lines.map((l) => [l.recordId, l.label]));
  const row = page.rows.find((r) => r.recordId === stationId);
  assert.ok(row, 'the station is on the page');
  return row.days.flatMap((d, n) => {
    const what = [
      ...d.work.map((x) => `${names.get(x.recordId)!} ${x.seconds / H}`),
      ...(d.other ? [`other ${d.other / H}`] : []),
    ];
    return what.length ? [`${n}: ${what.join(', ')}`] : [];
  });
}
const line = (page: WorkPlanPage, recordId: string) => {
  const found = page.lines.find((l) => l.recordId === recordId);
  assert.ok(found, 'the work is on the page');
  return found;
};
/** The example of the record: A 12 h and B 5 h on the saw, C 20 h welding. */
async function example(w: TimeWorld) {
  const saw = await station(w, 'Saw', '6');
  const welder = await station(w, 'Welder', '8');
  const a = await job(w, { name: 'A', on: saw, hours: '12' });
  const b = await job(w, { name: 'B', on: saw, hours: '5', due: day(4) });
  const c = await job(w, {
    name: 'C',
    on: welder,
    hours: '20',
    after: a,
    due: day(4),
  });
  return { saw, welder, a, b, c };
}

test('the example by hand, on stored records; opening the page writes nothing', async () => {
  const w = await world();
  const s = await example(w);
  const stored = async () =>
    (
      await w.admin.query<{ n: string }>(
        `SELECT (SELECT count(*) FROM platform.semantic_operation_receipts) || ' '
             || (SELECT count(*) FROM platform.booking_commitments) AS n`,
      )
    ).rows[0]!.n;
  const before = await stored();
  const page = await plan(w);
  assert.deepEqual(table(page, s.saw), ['0: B 5, A 1', '1: A 6', '2: A 5']);
  assert.deepEqual(table(page, s.welder), ['3: C 8', '4: C 8', '7: C 4']);
  assert.deepEqual(
    [line(page, s.b).spare, line(page, s.c).spare, line(page, s.c).end],
    [4, -3, day(7)],
  );
  assert.deepEqual(line(page, s.c).after, {
    recordId: s.a,
    label: 'A',
    end: day(2),
  });
  assert.equal(await stored(), before);
  // Another page of days is the same plan.
  const later = await plan(w, { date: day(7), days: 7 });
  assert.deepEqual(later.lines, page.lines);
  assert.deepEqual(table(later, s.welder), ['0: C 4']);
});

test('booked time is never free, and a hidden booking is one sum without a name', async () => {
  const w = await world();
  const s = await example(w);
  const theirs = await job(w, {
    name: 'SECRET-JOB',
    on: s.welder,
    company: w.companyB,
    quoted: true,
  });
  await book(w, theirs, s.saw, day(1), '08:00', '14:00', 1);
  const page = await plan(w);
  assert.deepEqual(table(page, s.saw), [
    '0: B 5, A 1',
    '1: other 6',
    '2: A 6',
    '3: A 5',
  ]);
  assert.deepEqual(table(page, s.welder), ['4: C 8', '7: C 8', '8: C 4']);
  const sent = JSON.stringify(page);
  assert.ok(!sent.includes('SECRET-JOB') && !sent.includes(theirs));
});

test('its own booking is its fixed time and counts once', async () => {
  const w = await world();
  const s = await example(w);
  await book(w, s.a, s.saw, day(1), '08:00', '14:00');
  const page = await plan(w);
  assert.deepEqual(table(page, s.saw), ['0: B 5', '1: A 6', '2: A 6']);
  assert.deepEqual(table(page, s.welder), ['3: C 8', '4: C 8', '7: C 4']);
});

test('its own booking counts six weeks ahead, and both pages show one plan', async () => {
  const w = await world();
  const saw = await station(w, 'Far saw', '6');
  const welder = await station(w, 'Far welder', '8');
  const a = await job(w, { name: 'Far A', on: saw, hours: '6', due: day(46) });
  const b = await job(w, { name: 'Far B', on: saw, hours: '6' });
  const c = await job(w, {
    name: 'Far C',
    on: welder,
    hours: '8',
    after: a,
  });
  await book(w, a, saw, day(45), '08:00', '14:00');
  const page = await plan(w);
  const later = await plan(w, { date: day(42), days: 14 });
  for (const seen of [page, later])
    assert.deepEqual(
      [a, b, c].map((x) => [line(seen, x).start, line(seen, x).end]),
      [
        [day(45), day(45)],
        [day(0), day(0)],
        [day(46), day(46)],
      ],
    );
  assert.deepEqual(later.lines, page.lines);
  assert.deepEqual(table(page, saw), ['0: Far B 6']);
  assert.deepEqual(table(later, saw), ['3: Far A 6']);
});

test('a double booking is said: by name, and without one where the reader has no right to it', async () => {
  const w = await world();
  const saw = await station(w, 'Double saw', '6');
  const a = await job(w, { name: 'Double A', on: saw, hours: '6' });
  const b = await job(w, { name: 'Double B', on: saw, hours: '6' });
  const c = await job(w, { name: 'Double C', on: saw, hours: '6' });
  const theirs = await job(w, {
    name: 'SECRET-DOUBLE',
    on: saw,
    company: w.companyB,
    quoted: true,
  });
  const gone = await job(w, { name: 'Given up', on: saw, hours: '6' });
  const over = `${JOB}_station_hold_overbook`;
  await book(w, a, saw, day(1), '08:00', '14:00');
  await book(w, theirs, saw, day(1), '08:00', '14:00', 1, over);
  await book(w, b, saw, day(2), '08:00', '14:00');
  await book(w, gone, saw, day(2), '08:00', '14:00', 2, over);
  await press(w, 'job', 'give_up', gone, 2);
  await book(w, c, saw, day(3), '08:00', '14:00');
  const page = await plan(w);
  assert.deepEqual(table(page, saw), [
    '1: Double A 6, other 6',
    '2: Double B 6, other 6',
    '3: Double C 6',
  ]);
  const row = page.rows.find((r) => r.recordId === saw)!;
  // Two that start together come in the order of their random IDs: by name here.
  const byName = (twice: (typeof row.days)[number]['twice']) =>
    twice && {
      ...twice,
      work: twice.work.toSorted((x, y) => (x.label < y.label ? -1 : 1)),
    };
  assert.deepEqual(
    [1, 2, 3].map((n) => byName(row.days[n]!.twice)),
    [
      { work: [{ recordId: a, label: 'Double A' }], other: true },
      {
        work: [
          { recordId: b, label: 'Double B' },
          { recordId: gone, label: 'Given up' },
        ],
        other: false,
      },
      undefined,
    ],
  );
  assert.deepEqual(
    [a, b, c].map((x) => line(page, x).marks),
    [['bookedTwice'], ['bookedTwice'], []],
  );
  const sent = JSON.stringify(page);
  assert.ok(!sent.includes('SECRET-DOUBLE') && !sent.includes(theirs));
});

test('without the right to see bookings by name there is a plan, and it says what may count twice', async () => {
  const w = await world();
  const saw = await station(w, 'Nameless saw', '6');
  const service = await job(w, {
    name: 'NAMELESS-SERVICE',
    type: 'service',
    on: saw,
    hours: '6',
  });
  await book(
    w,
    service,
    saw,
    day(0),
    '08:00',
    '14:00',
    2,
    'custom_service_station_hold',
  );
  const mine = await job(w, { name: 'Mine too', on: saw, hours: '6' });
  const seen = await plan(w);
  assert.deepEqual(table(seen, saw), ['0: other 6', '1: Mine too 6']);
  const right = (on: boolean) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
        WHERE permission_id=$1`,
      [`${NS}:permission.custom_service_bookings`],
    );
  await right(false);
  try {
    const page = await plan(w);
    // The service stands there booked and planned: later, never earlier.
    assert.equal(page.noPlan, null);
    assert.equal(page.someBookingsHidden, true);
    assert.ok(line(page, mine).start! >= day(1));
    assert.ok(!/NAMELESS-SERVICE/u.test(JSON.stringify(page)));
  } finally {
    await right(true);
  }
});

test('only a plan reads a diary past the calendar’s own limits', async () => {
  const w = await world();
  const saw = await station(w, 'Limit saw', '6');
  const source = body.sources[0]!;
  assert.ok(source.kind === 'plannedWork');
  const queryId = source.windowQueryId;
  const slot = both.authored.operations as {
    operationId: string;
    booking?: { slotId: string };
  }[];
  const ask = (more: Row) =>
    w.world.runtime.entry.run(headers('manager'), (view) =>
      w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId,
        arguments: {
          resourceWindow: {
            company: COMPANY,
            date: MONDAY,
            days: 31,
            slots: [
              slot.find((o) => o.operationId.endsWith(`${JOB}_station_hold`))!
                .booking!.slotId,
            ],
            resourceLabel: field('station', 'name'),
            ownerFields: [field('job', 'name')],
            filters: {},
            ids: [saw],
            segments: 100,
            ...more,
          },
        },
      }),
    );
  assert.equal((await ask({})).resourceWindow?.resources.length, 1);
  for (const more of [{ days: 32 }, { segments: 101 }])
    await assert.rejects(ask(more), /at most 31 days and 100 bookings/u);
});

test('work of another company takes its hours, as one sum of all of it', async () => {
  const w = await world();
  const saw = await station(w, 'Shared saw', '6');
  for (const name of ['HIDDEN-1', 'HIDDEN-2'])
    await job(w, {
      name,
      on: saw,
      hours: '2',
      due: day(1),
      company: w.companyB,
    });
  const mine = await job(w, { name: 'Mine', on: saw, hours: '8' });
  const page = await plan(w);
  assert.deepEqual(table(page, saw), ['0: Mine 2, other 4', '1: Mine 6']);
  assert.equal(line(page, mine).end, day(1));
  assert.ok(!/HIDDEN/u.test(JSON.stringify(page)));
  const row = page.rows.find((r) => r.recordId === saw)!;
  assert.deepEqual(Object.keys(row.days[0]!).sort(), [
    'other',
    'total',
    'work',
  ]);
});

test('another kind of work on the same station is planned in the same run', async () => {
  const w = await world();
  const saw = await station(w, 'Busy saw', '6');
  const service = await job(w, {
    name: 'Yearly service',
    type: 'service',
    on: saw,
    hours: '9',
    due: day(1),
  });
  const mine = await job(w, { name: 'Cut', on: saw, hours: '6' });
  const page = await plan(w);
  assert.deepEqual(table(page, saw), [
    '0: other 6',
    '1: Cut 3, other 3',
    '2: Cut 3',
  ]);
  assert.equal(line(page, mine).start, day(1));
  assert.ok(!page.lines.some((l) => l.recordId === service));
});

test('days off, two places at once, and a station that is down', async () => {
  const w = await world();
  const bay = await station(w, 'Bay', '8', {
    [field('station', 'places')]: '2',
  });
  await make(
    w,
    'station_day_off',
    {
      [field('station_day_off', 'name')]: 'Repair of the bay',
      [field('station_day_off', 'from')]: day(1),
      [field('station_day_off', 'to')]: day(2),
    },
    { [id('relation', 'station_day_off_station')]: bay },
  );
  await job(w, { name: 'P', on: bay, hours: '12' });
  await job(w, { name: 'Q', on: bay, hours: '3' });
  const down = await station(w, 'Broken saw', '6', {
    [field('station', 'status')]: `${NS}:option.custom_station_status_down`,
  });
  const stuck = await job(w, { name: 'Stuck', on: down, hours: '3' });
  const page = await plan(w);
  assert.deepEqual(table(page, bay), ['0: P 8, Q 3', '3: P 4']);
  assert.equal(line(page, stuck).notPlanned, 'resourceDown');
  assert.equal(page.rows.find((r) => r.recordId === down)!.down, true);
});

test('hours clocked are taken off; without the right to see them the full hours stay', async () => {
  const w = await world();
  const saw = await station(w, 'Clocked saw', '6');
  const a = await job(w, { name: 'Clocked', on: saw, hours: '8' });
  await press(w, 'job', 'start', a, 2);
  // Started work goes on today; only its hours left are compared here.
  assert.equal(line(await plan(w), a).remaining, 8 * H);
  await w.clock('2031-05-06T08:00:00Z');
  const opened = await w.clockIn(w.ana, JOB, a);
  await w.clock('2031-05-06T10:30:00Z');
  // CLOCKS-1: what still runs is time worked.
  assert.equal(line(await plan(w), a).remaining, 5.5 * H, 'still running');
  const closed = await w.clockOut(w.ana, JOB, a, String(opened.entryId), 1);
  assert.equal(closed.seconds, 2.5 * H);
  await w.clock(null);
  const seen = await plan(w);
  assert.equal(line(seen, a).remaining, 5.5 * H);
  assert.equal(seen.clocked, true);
  const revoke = (on: boolean) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'statement_timestamp()' : 'NULL'}
        WHERE permission_id=$1`,
      [`${NS}:permission.${JOB}_time_entries`],
    );
  await revoke(true);
  try {
    const hidden = await plan(w);
    assert.equal(line(hidden, a).remaining, 8 * H);
    assert.equal(hidden.fullHours, true);
  } finally {
    await revoke(false);
  }
  await press(w, 'job', 'finish', a, 3);
  assert.ok(!(await plan(w)).lines.some((l) => l.recordId === a));
});

test('waiting for work that was given up or archived is not free to start; done is', async () => {
  const w = await world();
  const saw = await station(w, 'Waiting saw', '6');
  const gone = await job(w, { name: 'Gone', on: saw, hours: '1' });
  const over = await job(w, { name: 'Over', on: saw, hours: '1' });
  const waits = await job(w, { name: 'W1', on: saw, hours: '2', after: gone });
  const free = await job(w, { name: 'W2', on: saw, hours: '2', after: over });
  const before = (await plan(w)).outside.count;
  await press(w, 'job', 'give_up', gone, 2);
  await press(w, 'job', 'start', over, 2);
  await press(w, 'job', 'finish', over, 3);
  const page = await plan(w);
  // Given up is a stage outside the plan, done is not; another company's
  // record in such a stage is not counted for this reader.
  assert.deepEqual(page.outside, { count: before + 1, more: false });
  const theirs = await job(w, { name: 'X', on: saw, company: w.companyB });
  await press(w, 'job', 'give_up', theirs, 2);
  assert.equal((await plan(w)).outside.count, before + 1);
  assert.equal(line(page, waits).notPlanned, 'waitsOutside');
  assert.deepEqual(
    [line(page, free).start, line(page, free).after],
    [MONDAY, null],
  );
});

test('quoted work comes last and can be left out', async () => {
  const w = await world();
  const saw = await station(w, 'Quoted saw', '6');
  const quoted = await job(w, {
    name: 'Quote',
    on: saw,
    hours: '6',
    due: day(0),
    quoted: true,
  });
  await job(w, { name: 'Order', on: saw, hours: '3' });
  assert.deepEqual(table(await plan(w), saw), [
    '0: Order 3, Quote 3',
    '1: Quote 3',
  ]);
  const without = await plan(w, { withoutQuoted: true });
  assert.deepEqual(table(without, saw), ['0: Order 3']);
  assert.ok(!without.lines.some((l) => l.recordId === quoted));
});

test('a person who may not see when a station is booked gets no plan, never a free one', async () => {
  const w = await world();
  const s = await example(w);
  await memberships(w, w.ben, [COMPANY]);
  try {
    // A shared station's bookings are for people of every company.
    const page = await plan(w, {}, 'buyer');
    assert.equal(page.noPlan, 'bookingsHidden');
    assert.deepEqual([page.rows, page.lines], [[], []]);
    assert.ok(!JSON.stringify(page).includes(s.a));
    // The refusal leaves the page's own snapshot whole: it is read on.
    const { queryGateway } = w.world.runtime;
    const after = await w.world.runtime.entry.run(headers('buyer'), (view) =>
      w.world.runtime.readSnapshot(async () => {
        const read = () =>
          queryGateway.invoke(view, {
            schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
            queryId: body.listQuery.queryId,
            arguments: {
              [`${NS}:parameter.${JOB}_list_legal_entity_scope`]: COMPANY,
              timelinePage: {
                surfaceId,
                revisionId,
                company: COMPANY,
                date: MONDAY,
                days: 7,
                filters: {},
              },
            },
          });
        await read();
        return read();
      }),
    );
    assert.equal(after.timelinePage?.plan?.noPlan, 'bookingsHidden');
  } finally {
    await memberships(w, w.ben, [null]);
  }
});

test('the page says it in words, script-free, and links every job', async () => {
  const w = await world();
  const s = await example(w);
  const html = await w.world.runtime.entry.run(
    headers('manager'),
    async (view) =>
      (
        await renderSurfaceRuntimeWithData(
          view,
          `/?surface=${encodeURIComponent(surfaceId)}&date=${MONDAY}&days=14&${encodeURIComponent(`${NS}:parameter.${JOB}_list_legal_entity_scope`)}=${COMPANY}`,
          {
            queryGateway: w.world.runtime.queryGateway,
            operationGateway: w.world.runtime.operationGateway,
            operationMediation: w.world.runtime.operationMediation,
          } as never,
        )
      ).html,
  );
  const row = new RegExp(`<tr data-record="${s.c}">.*?</tr>`, 'su').exec(
    html,
  )?.[0];
  assert.ok(row, html.slice(0, 2000));
  assert.match(row, /3 calendar days late/u);
  assert.match(row, /It waits for A/u);
  assert.match(row, new RegExp(s.a, 'u'));
  assert.match(html, /5 h of 6 h|6 h of 6 h/u);
  assert.match(html, /Leave out quoted work/u);
  assert.match(html, /Nothing here is saved/u);
});

interface Storage {
  readonly physicalTableName: string;
  readonly columns: readonly {
    readonly canonicalFieldId: string;
    readonly physicalName: string;
  }[];
}
interface Relation {
  readonly relationId: string;
  readonly relationColumn: { readonly physicalName: string };
}
/** 1,000 open jobs of 4 hours on 40 stations, copied from one made by hand. */
let load: Promise<{ stations: string[]; ids: string[] }> | undefined;
const loaded = (w: TimeWorld) => (load ??= makeLoad(w));
async function makeLoad(w: TimeWorld) {
  const stations: string[] = [];
  for (let n = 0; n < 40; n += 1)
    stations.push(await station(w, `Row ${String(n).padStart(2, '0')}`, '8'));
  const model = await job(w, { name: 'Model', on: stations[0]!, hours: '4' });
  const release = await w.run('manager', async (v) => v.release.releaseId);
  const { spec, relations } = (
    await w.admin.query<{ spec: Storage; relations: Relation[] }>(
      `SELECT (SELECT x FROM jsonb_array_elements(p->'entities') x WHERE x->>'entityId'=$4) AS spec, p->'relations' AS relations
         FROM (SELECT north_star_internal.booking_projection($1,$2,$3,'storageTargetPayload') AS p) s`,
      [w.tenant, w.environment, release, id('entity', 'job')],
    )
  ).rows[0]!;
  const columns = (
    await w.admin.query<{ c: string }>(
      `SELECT column_name AS c FROM information_schema.columns
        WHERE table_schema='north_star_module' AND table_name=$1 AND is_generated='NEVER' ORDER BY ordinal_position`,
      [spec.physicalTableName],
    )
  ).rows.map((r) => r.c);
  const name = spec.columns.find(
    (c) => c.canonicalFieldId === field('job', 'name'),
  )!.physicalName;
  const [on, waits] = ['job_station', 'job_waits_for'].map(
    (r) =>
      relations.find((x) => x.relationId === id('relation', r))!.relationColumn
        .physicalName,
  );
  const ids: string[] = Array.from({ length: 1000 }, () => randomUUID());
  const values = columns.map((c) =>
    c === 'record_id'
      ? 'x.id'
      : c === name
        ? `'Load ' || lpad(x.n::text, 4, '0')`
        : c === on
          ? '($3::uuid[])[1 + x.n % 40]'
          : c === waits
            ? 'CASE WHEN x.n % 4 = 0 THEN NULL ELSE ($2::uuid[])[x.n] END'
            : `m."${c}"`,
  );
  await w.admin.query(
    `INSERT INTO north_star_module."${spec.physicalTableName}" (${columns.map((c) => `"${c}"`).join(',')})
     SELECT ${values.join(',')} FROM north_star_module."${spec.physicalTableName}" m,
       (SELECT id, (ord - 1)::integer AS n FROM unnest($2::uuid[]) WITH ORDINALITY AS u(id, ord)) x
      WHERE m.record_id = $1`,
    [model, ids, stations],
  );
  return { stations, ids };
}
async function timed(w: TimeWorld, ids: readonly string[], what: string) {
  await plan(w);
  const times: number[] = [];
  let page!: WorkPlanPage;
  for (let n = 0; n < 5; n += 1) {
    const began = performance.now();
    page = await plan(w);
    times.push(performance.now() - began);
  }
  times.sort((a, b) => a - b);
  const mine = new Set(ids);
  const planned = page.lines.filter(
    (l) => mine.has(l.recordId) && l.notPlanned === null,
  );
  assert.equal(planned.length, 1000);
  console.log(
    `# ${what}: median ${Math.round(times[2]!)} ms, slowest ${Math.round(times[4]!)} ms`,
  );
  assert.ok(times[2]! < 2000, 'median ' + Math.round(times[2]!) + ' ms');
  const other = await plan(w, { date: day(14), days: 14 });
  assert.deepEqual(other.lines, page.lines, 'page 2 is the same plan');
  return page;
}
test('1,000 open jobs on 40 stations, waiting in chains, within the page’s time', async () => {
  const w = await world();
  const { ids } = await loaded(w);
  await timed(w, ids, '1,000 jobs, 40 stations');
});

test('the same with 1,400 bookings, three a day on 20 of them: a whole plan in the page’s time', async () => {
  const w = await world();
  const { stations, ids } = await loaded(w);
  const [first] = ids;
  await book(w, first!, stations[0]!, day(70), '08:00', '09:00');
  // 20 stations with three bookings of two hours on 22 working days (1,320,
  // more than one answer holds) and 80 on the other 20. Every job has one live
  // booking at most; the rest are kept as completed ones.
  const rows: { on: string; job: string; at: string; to: string }[] = [];
  const own = new Map(
    stations.map((on, s) => [on, ids.filter((_, n) => n % 40 === s)]),
  );
  own.set(stations[0]!, own.get(stations[0]!)!.slice(1));
  const spare = [...stations.slice(20)].flatMap((on) => own.get(on)!.splice(4));
  for (const [s, on] of stations.entries())
    for (let n = 0; n < (s < 20 ? 66 : 4); n += 1) {
      const at = Math.floor(n / 3);
      const date = day(at + 2 * Math.floor(at / 5));
      const hour = 8 + 2 * (n % 3);
      const clock = (h: number) => `${date}T${String(h).padStart(2, '0')}:00`;
      rows.push({
        on,
        job: own.get(on)!.shift() ?? spare.shift() ?? '',
        at: clock(hour),
        to: clock(hour + 2),
      });
    }
  assert.equal(rows.length, 1400);
  const live = rows.filter((r) => r.job).length;
  const client = await w.admin.connect();
  try {
    // Rows as the engine wrote the model's, without 1,400 presses.
    await client.query(`SET session_replication_role = replica`);
    const args = [
      first,
      rows.map((r) => r.on),
      rows.map((r, n) => r.job || ids[n % 1000]),
      rows.map((r) => r.at),
      rows.map((r) => r.to),
      rows.map((r) => (r.job ? 'confirmed' : 'completed')),
    ];
    const model = `(SELECT c FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING (owner_key) WHERE o.record_id=$1::uuid)`;
    await client.query(
      `INSERT INTO platform.booking_resources
       SELECT copy.* FROM platform.booking_resources b, unnest($2::uuid[]) s,
         LATERAL jsonb_populate_record(NULL::platform.booking_resources, to_jsonb(b) || jsonb_build_object('resource_key', gen_random_uuid(), 'record_id', s)) copy
        WHERE b.record_id=$1 ON CONFLICT DO NOTHING`,
      [stations[0], stations],
    );
    await client.query(
      `INSERT INTO platform.booking_owner_cursors
       SELECT copy.* FROM platform.booking_owner_cursors b, unnest($2::uuid[]) s,
         LATERAL jsonb_populate_record(NULL::platform.booking_owner_cursors, to_jsonb(b) || jsonb_build_object('owner_key', gen_random_uuid(), 'record_id', s)) copy
        WHERE b.record_id=$1 ON CONFLICT DO NOTHING`,
      [first, ids],
    );
    const made = await client.query(
      `INSERT INTO platform.booking_commitments
       SELECT copy.* FROM ${model} m,
         unnest($2::uuid[], $3::uuid[], $4::text[], $5::text[], $6::text[]) AS x(station, job, at, till, state)
         JOIN platform.booking_resources r ON r.record_id=x.station
         JOIN platform.booking_owner_cursors o ON o.record_id=x.job
         CROSS JOIN LATERAL (SELECT tstzrange(x.at::timestamp AT TIME ZONE ((m.c).calendar->>'zone'), x.till::timestamp AT TIME ZONE ((m.c).calendar->>'zone'), '[)') AS span) t
         CROSS JOIN LATERAL jsonb_populate_record(NULL::platform.booking_commitments, to_jsonb(m.c) || jsonb_build_object(
           'booking_id', gen_random_uuid(), 'owner_key', o.owner_key, 'resource_key', r.resource_key, 'assigned_unit_key', r.resource_key,
           'requested_resource_key', r.resource_key, 'state', x.state, 'agreed_interval', t.span, 'occupied_interval', t.span)) copy`,
      args,
    );
    assert.equal(made.rowCount, 1400);
  } finally {
    await client.query(`SET session_replication_role = origin`);
    client.release();
  }
  await w.admin.query('ANALYZE platform.booking_commitments');
  const page = await timed(
    w,
    ids,
    `1,000 jobs, 40 stations, 1,400 bookings (${live} live)`,
  );
  // Six of eight hours are booked on a busy station: nothing goes over.
  for (const on of stations.slice(0, 20)) {
    const row = page.rows.find((r) => r.recordId === on)!;
    for (const d of row.days) {
      const used = d.work.reduce((sum, x) => sum + x.seconds, d.other);
      assert.ok(used <= d.total && d.twice === undefined);
    }
    // Every booking of the first day is there, the last one too.
    assert.ok(
      row.days[0]!.work.reduce(
        (sum, x) => sum + x.seconds,
        row.days[0]!.other,
      ) >=
        6 * H,
    );
  }
});

test('a “not before” day gone by is marked until a clock starts on the work', async () => {
  const w = await world();
  const saw = await station(w, 'Slipped saw', '6');
  const late = await job(w, {
    name: 'Slipped',
    on: saw,
    hours: '6',
    more: { [field('job', 'not_before')]: '2020-01-06' },
  });
  const marks = async () => line(await plan(w), late).marks;
  assert.deepEqual(await marks(), ['earliestPassed']);
  const opened = await w.clockIn(w.ana, JOB, late);
  try {
    // It still runs, so it has no hours yet; but somebody has begun.
    assert.deepEqual(await marks(), []);
  } finally {
    await w.clockOut(w.ana, JOB, late, String(opened.entryId), 1);
  }
});

test('time on the steps of a job counts as begun, running or stopped; its hours stay, and where it may not be seen nothing is said', async () => {
  const w = await world();
  const saw = await station(w, 'Stepped saw', '6');
  let number = 0;
  const late = async (name: string) => {
    const recordId = await job(w, {
      name,
      on: saw,
      hours: '6',
      // Steps are added while it is a quote.
      quoted: true,
      more: { [field('job', 'not_before')]: '2020-01-06' },
    });
    const step = await make(
      w,
      'job_lines',
      {
        [`${NS}:field.${STEP}_line_number`]: String((number += 1)),
        [`${NS}:field.${STEP}_description`]: 'Cut',
      },
      { [`${NS}:relation.${STEP}_parent`]: recordId },
      COMPANY,
    );
    return { recordId, step };
  };
  const [cut, idle] = [await late('Cut first'), await late('Idle')];
  const marks = async ({ recordId }: { readonly recordId: string }) =>
    line(await plan(w), recordId).marks;
  assert.deepEqual(await marks(cut), ['earliestPassed']);
  await assert.rejects(
    w.clockIn(w.ana, JOB, cut.recordId),
    /timeClock\.workOpen/u,
  );
  await w.clock('2031-05-07T08:00:00Z');
  const opened = await w.clockIn(w.ana, STEP, cut.step);
  assert.deepEqual(await marks(cut), [], 'a clock runs on its step');
  await w.clock('2031-05-07T09:00:00Z');
  await w.clockOut(w.ana, STEP, cut.step, String(opened.entryId), 1);
  await w.clock(null);
  const page = await plan(w);
  assert.deepEqual(line(page, cut.recordId).marks, []);
  assert.equal(line(page, cut.recordId).remaining, 6 * H);
  assert.deepEqual(line(page, idle.recordId).marks, ['earliestPassed']);
  // Taken off, the step still had its hour.
  assert.equal(
    (
      await w.world.invoke(`${STEP}_archive`, {
        recordId: cut.step,
        expectedRevision: 1,
      })
    ).outcome,
    'succeeded',
  );
  assert.deepEqual(await marks(cut), []);
  const seen = (on: boolean) =>
    w.admin.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=${on ? 'NULL' : 'statement_timestamp()'}
        WHERE permission_id=$1`,
      [`${NS}:permission.${STEP}_time_entries`],
    );
  await seen(false);
  try {
    assert.deepEqual(await marks(idle), [], 'says what it cannot know');
  } finally {
    await seen(true);
  }
});
