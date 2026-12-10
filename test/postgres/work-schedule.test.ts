// postgres-suite: postgres-88 (estimate 200 s)
/**
 * SHIFTS slice 1 (docs/design-notes/SHIFTS.md §4.2, §5 M1, §6, §12; design
 * read A9-A11). One world for the file; every test is self-contained on it
 * (its own worker records).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY, NS } from '../agent/agent-world.js';
import {
  CREW,
  DAYS_NIGHTS,
  FOUR_TENS,
  MANAGE_PERMISSION,
  memberships,
  op,
  COMMANDS,
  outcome,
  SHIFTS_PERMISSION,
  TECH,
  scheduleWorld,
  type ScheduleWorld,
} from '../helpers/work-schedule-world.js';

type Person = ScheduleWorld['ana'];

let shared:
  | Promise<{ w: ScheduleWorld; ana: Person; ben: Person; newYork: string }>
  | undefined;
function world() {
  shared ??= (async () => {
    const w = await scheduleWorld('work-schedule');
    const { ana, ben } = w;
    await w.link(ana);
    // Monday 3 March 2031, noon UTC.
    await w.clock('2031-03-03T12:00:00Z');
    // Company B keeps its calendar in New York (DST: 9 Mar and 2 Nov 2031).
    const calendar = randomUUID();
    await w.admin.query(
      `INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES($1,$2,$3,$4)`,
      [calendar, w.tenant, w.environment, w.companyB],
    );
    await w.admin.query(
      `INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary)
       VALUES($1,$2,1,'2000-01-01T00:00:00Z','America/New_York','00:00')`,
      [w.tenant, calendar],
    );
    return { w, ana, ben, newYork: w.companyB };
  })();
  return shared;
}

/** Refused commands surface the writer's reason as the error message. */
const refusedWith = async (work: Promise<unknown>) => outcome(work);

/** The writer called directly as the serving runtime, past the gateway. */
async function direct(
  w: ScheduleWorld,
  who: Person,
  command: keyof typeof COMMANDS,
  input: Record<string, unknown>,
  key: string = randomUUID(),
  actor: { channel?: string; kind?: string } = {},
  local: string = TECH,
) {
  return w.asRuntimeWrite(who.actor, async (client, view) => {
    const { rows: epoch } = await client.query<{ epoch: string }>(
      'SELECT platform.lock_current_policy_epoch($1,$2) AS epoch',
      [w.tenant, w.environment],
    );
    return (
      await client.query<{ result: Record<string, unknown> }>(
        'SELECT platform.schedule_apply($1,$2,$3,$4,$5,$6) AS result',
        [
          view.release.releaseId,
          view.pointer.fence,
          `${NS}:operation.${op(local, COMMANDS[command])}`,
          key,
          input,
          {
            executionPrincipal: {
              principalId: view.principalId,
              kind: actor.kind ?? 'HUMAN',
            },
            requestId: view.requestId,
            channel: actor.channel ?? 'UI',
            policyVersion: `northstar.current-policy/${epoch[0]!.epoch}`,
          },
        ],
      )
    ).rows[0]!.result;
  });
}

async function windows(
  w: ScheduleWorld,
  who: Person,
  workers: { entityId: string; recordId: string }[],
  from: string,
  days: number,
) {
  return w.asRuntime(
    who.actor,
    async (client, view) =>
      (
        await client.query<{ out: Record<string, unknown>[] }>(
          'SELECT platform.schedule_windows($1,$2,$3,$4) AS out',
          [view.release.releaseId, JSON.stringify(workers), from, days],
        )
      ).rows[0]!.out,
  );
}
const tech = (recordId: string) => ({
  entityId: `${NS}:entity.${TECH}`,
  recordId,
});
const hours = (intervals: { startAt: string; endAt: string }[]) =>
  intervals.reduce(
    (sum, i) => sum + (Date.parse(i.endAt) - Date.parse(i.startAt)) / 3_600_000,
    0,
  );

test('set schedule: the pattern is frozen, the Shifts list shows the coming days, and a weekly cycle starts on Monday', async () => {
  const { w, ana } = await world();
  const bea = await w.worker(TECH, 'Bea Kovač');
  const set = await w.command(ana, TECH, 'setSchedule', bea, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-05',
  });
  assert.equal(set.patternLabel, '4x10 Mon–Thu');
  // The weekly cycle's day 1 is the Monday on or before the start.
  assert.equal(set.cycleStart, '2031-03-03');
  const read = await w.shifts(ana.actor, TECH, bea);
  const schedules = read.schedules as Record<string, unknown>[];
  assert.equal(schedules.length, 1);
  assert.equal(schedules[0]!.patternLabel, '4x10 Mon–Thu');
  const shifts = read.shifts as Record<string, unknown>[];
  // Today is Mon 3 Mar; the schedule starts Wed 5 Mar: Wed, Thu; Mon-Thu; Mon.
  assert.deepEqual(
    shifts.map((s) => s.civilDate),
    [
      '2031-03-05',
      '2031-03-06',
      '2031-03-10',
      '2031-03-11',
      '2031-03-12',
      '2031-03-13',
    ],
  );
  const { rows } = await w.admin.query(
    'SELECT pattern, company_id FROM platform.work_schedule_revisions WHERE schedule_id=$1',
    [set.scheduleId],
  );
  assert.equal(rows[0]!.pattern.label, '4x10 Mon–Thu');
  assert.equal(rows[0]!.company_id, COMPANY);
  assert.equal(
    await refusedWith(
      w.command(ana, TECH, 'setSchedule', await w.worker(TECH, 'Ivo'), {
        patternId: FOUR_TENS,
        effectiveFrom: '2031-03-05',
        cycleStart: '2031-03-04',
      }),
    ),
    'schedule.cycleStartInvalid',
  );
  // LOW 8: a cycle of whole weeks (14 days) puts day 1 on a Monday too.
  const two = await w.command(
    ana,
    TECH,
    'setSchedule',
    await w.worker(TECH, 'Uma'),
    { patternId: DAYS_NIGHTS, effectiveFrom: '2031-03-05' },
  );
  assert.equal(two.cycleStart, '2031-03-03');
  assert.equal(
    await refusedWith(
      w.command(ana, TECH, 'setSchedule', await w.worker(TECH, 'Vic'), {
        patternId: DAYS_NIGHTS,
        effectiveFrom: '2031-03-05',
        cycleStart: '2031-03-04',
      }),
    ),
    'schedule.cycleStartInvalid',
  );
});

test('C9 / A9: one schedule per worker per date, an ended one keeps its dates, and two leads racing get one', async () => {
  const { w, ana } = await world();
  const bea = await w.worker(TECH, 'Bea Kovač');
  await w.command(ana, TECH, 'setSchedule', bea, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-03',
  });
  assert.equal(
    await refusedWith(
      w.command(ana, TECH, 'setSchedule', bea, {
        patternId: DAYS_NIGHTS,
        effectiveFrom: '2031-03-10',
      }),
    ),
    'schedule.overlapsExisting',
    'two schedules were set for one worker on one date',
  );
  await w.command(ana, TECH, 'endSchedule', bea, { lastDay: '2031-03-16' });
  // Ended, not removed: a schedule over its dates is still refused.
  assert.equal(
    await refusedWith(
      w.command(ana, TECH, 'setSchedule', bea, {
        patternId: DAYS_NIGHTS,
        effectiveFrom: '2031-03-10',
      }),
    ),
    'schedule.overlapsExisting',
    'a schedule was set over the dates of an ended one',
  );
  await w.command(ana, TECH, 'setSchedule', bea, {
    patternId: DAYS_NIGHTS,
    effectiveFrom: '2031-03-17',
  });
  const read = await w.shifts(ana.actor, TECH, bea);
  assert.deepEqual(
    (read.schedules as Record<string, unknown>[]).map((s) => [
      s.patternLabel,
      s.effectiveFrom,
      s.effectiveTo,
    ]),
    [
      ['Days and nights', '2031-03-17', null],
      ['4x10 Mon–Thu', '2031-03-03', '2031-03-17'],
    ],
  );
  // Two leads set overlapping schedules at once: exactly one wins.
  const ivo = await w.worker(TECH, 'Ivo');
  const raced = await Promise.all(
    [FOUR_TENS, DAYS_NIGHTS].map((patternId) =>
      refusedWith(
        w.command(ana, TECH, 'setSchedule', ivo, {
          patternId,
          effectiveFrom: '2031-03-03',
        }),
      ),
    ),
  );
  assert.deepEqual(raced.sort(), ['schedule.overlapsExisting', 'succeeded']);
});

test('shift changes: an extra shift, a day off and removing a change; reasons are required', async () => {
  const { w, ana } = await world();
  const bea = await w.worker(TECH, 'Bea Kovač');
  await w.command(ana, TECH, 'setSchedule', bea, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-03',
  });
  await w.command(ana, TECH, 'addException', bea, {
    civilDate: '2031-03-07',
    kind: 'extra',
    start: '07:00',
    end: '12:00',
    unpaidBreakMinutes: '',
    reason: 'Extra Friday',
  });
  const off = await w.command(ana, TECH, 'addException', bea, {
    civilDate: '2031-03-04',
    kind: 'off',
    reason: 'Swap with Ivo',
  });
  let days = (
    (await w.shifts(ana.actor, TECH, bea)).shifts as Record<string, unknown>[]
  )
    .filter((s) => String(s.civilDate) < '2031-03-10')
    .map((s) => [s.civilDate, s.source]);
  assert.deepEqual(days, [
    ['2031-03-03', 'pattern'],
    ['2031-03-05', 'pattern'],
    ['2031-03-06', 'pattern'],
    ['2031-03-07', 'extra'],
  ]);
  await w.command(ana, TECH, 'voidException', bea, {
    civilDate: '2031-03-04',
    reason: 'Swap cancelled',
  });
  days = (
    (await w.shifts(ana.actor, TECH, bea)).shifts as Record<string, unknown>[]
  )
    .filter((s) => String(s.civilDate) < '2031-03-05')
    .map((s) => [s.civilDate, s.source]);
  assert.deepEqual(days, [
    ['2031-03-03', 'pattern'],
    ['2031-03-04', 'pattern'],
  ]);
  assert.equal(
    await refusedWith(
      w.command(ana, TECH, 'voidException', bea, {
        civilDate: '2031-03-04',
        reason: 'Again',
      }),
    ),
    'schedule.noChangeThatDay',
  );
  assert.equal(
    await refusedWith(
      w.command(ana, TECH, 'addException', bea, {
        civilDate: '2031-03-08',
        kind: 'extra',
        start: '07:00',
        end: '12:00',
        reason: '  ',
      }),
    ),
    'schedule.reasonRequired',
  );
  assert.equal(
    await refusedWith(
      w.command(ana, TECH, 'addException', bea, {
        civilDate: '2031-02-30',
        kind: 'off',
        reason: 'No such day',
      }),
    ),
    'schedule.dateInvalid',
  );
  // LOW 7: the Remove's evidence names each change it voided.
  const evidence = await w.admin.query(
    `SELECT changes FROM platform.trust_business_change_documents
      WHERE record_id=$1 AND record_type='northstar.schedule:entity.shiftChanges'`,
    [bea],
  );
  assert.deepEqual(evidence.rows[0]!.changes[0].newState.value, [
    off.exceptionId,
  ]);
  // The history keeps both the change and its voiding.
  const { rows } = await w.admin.query(
    `SELECT kind FROM platform.work_schedule_exceptions WHERE worker_record_id=$1 ORDER BY recorded_at, kind`,
    [bea],
  );
  assert.deepEqual(rows.map((r) => r.kind).sort(), ['extra', 'off', 'void']);
});

test('C18 / A9: windows are merged, so an extra over a pattern shift and a night into the next schedule count once', async () => {
  const { w, ana } = await world();
  const bea = await w.worker(TECH, 'Bea Kovač');
  await w.command(ana, TECH, 'setSchedule', bea, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-03',
  });
  // Monday 06:00-16:30 plus an extra 15:00-18:00: one interval 06:00-18:00.
  await w.command(ana, TECH, 'addException', bea, {
    civilDate: '2031-03-03',
    kind: 'extra',
    start: '15:00',
    end: '18:00',
    reason: 'Late delivery',
  });
  // Sunday night 22:00-06:30 runs into Monday 10 March 06:00.
  await w.command(ana, TECH, 'addException', bea, {
    civilDate: '2031-03-09',
    kind: 'extra',
    start: '22:00',
    end: '06:30',
    reason: 'Night cover',
  });
  const [mine] = await windows(w, ana, [tech(bea)], '2031-03-03', 8);
  const intervals = mine!.intervals as { startAt: string; endAt: string }[];
  // Mon 12 h, Tue-Thu 3 x 10.5 h, Sun night + Mon 10 Mar 06:00-16:30 = 18.5 h.
  assert.equal(
    hours(intervals),
    12 + 3 * 10.5 + 18.5,
    'scheduled hours counted an overlap twice',
  );
  assert.equal(intervals.length, 5);
  // The labelled shifts (for a reader) are not merged.
  assert.equal((mine!.shifts as unknown[]).length, 7);
  // FIX 2: a night dated the day before the window that touches no shift in
  // it (Sun 16 Mar 20:00-02:00) still overlaps the window, and is kept whole.
  await w.command(ana, TECH, 'addException', bea, {
    civilDate: '2031-03-16',
    kind: 'extra',
    start: '20:00',
    end: '02:00',
    reason: 'Late cover',
  });
  const monday = (await windows(w, ana, [tech(bea)], '2031-03-17', 1))[0]!
    .intervals as { startAt: string; endAt: string }[];
  assert.equal(
    hours(monday),
    6 + 10.5,
    'a night dated the day before the window was dropped',
  );
  assert.equal(monday.length, 2);
});

test('C10 / door 2: lengths come from instants across DST; a time in the gap is the first instant after it', async () => {
  const { w, ana, newYork } = await world();
  const ny = await w.worker(TECH, 'Nia', { company: newYork });
  for (const [date, start, end] of [
    ['2031-03-08', '22:00', '06:00'], // spring forward night: 7 h
    ['2031-11-01', '22:00', '06:00'], // fall back night: 9 h
    ['2031-03-09', '02:30', '04:00'], // starts in the gap: 03:00 EDT
  ] as const)
    await w.command(ana, TECH, 'addException', ny, {
      civilDate: date,
      kind: 'extra',
      start,
      end,
      reason: 'Cover',
    });
  const spring = (await windows(w, ana, [tech(ny)], '2031-03-08', 1))[0]!
    .intervals as { startAt: string; endAt: string }[];
  assert.equal(
    hours(spring),
    7,
    'a night across a DST change took its length from wall times',
  );
  assert.equal(
    new Date(spring[0]!.startAt).toISOString(),
    '2031-03-09T03:00:00.000Z',
  );
  const gap = (await windows(w, ana, [tech(ny)], '2031-03-09', 1))[0]!
    .shifts as { startAt: string }[];
  assert.equal(
    new Date(gap[0]!.startAt).toISOString(),
    '2031-03-09T07:00:00.000Z',
  );
  const fall = (await windows(w, ana, [tech(ny)], '2031-11-01', 1))[0]!
    .intervals as { startAt: string; endAt: string }[];
  assert.equal(
    hours(fall),
    9,
    'a night across a DST change took its length from wall times',
  );
});

test('A10: a shared worker has one schedule, managed only tenant-wide; a company-scoped lead is refused anonymously', async () => {
  const { w, ana, ben } = await world();
  const crew = await w.worker(CREW, 'Dan Shared', { company: null });
  await memberships(w, ben, [COMPANY]);
  try {
    // The gateway refuses first; the writer refuses on its own (A10).
    assert.match(
      await refusedWith(
        w.command(ben, CREW, 'setSchedule', crew, {
          patternId: FOUR_TENS,
          effectiveFrom: '2031-03-03',
        }),
      ),
      /current policy denied/u,
    );
    assert.equal(
      (
        await direct(
          w,
          ben,
          'setSchedule',
          { recordId: crew, patternId: FOUR_TENS, effectiveFrom: '2031-03-03' },
          randomUUID(),
          {},
          CREW,
        )
      ).refused,
      'schedule.notPermitted',
      "a company-scoped lead set a shared worker's schedule in SQL",
    );
  } finally {
    await memberships(w, ben, [null]);
  }
  await w.command(ana, CREW, 'setSchedule', crew, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-03',
  });
  const { rows } = await w.admin.query(
    'SELECT company_id FROM platform.work_schedule_heads WHERE worker_record_id=$1',
    [crew],
  );
  assert.equal(rows[0]!.company_id, null);
  const read = await w.shifts(ana.actor, CREW, crew, null);
  assert.equal((read.schedules as unknown[]).length, 1);
});

test('C8 / A11: without the Shifts read permission the windows are bare intervals and the Shifts list is refused', async () => {
  const { w, ana, ben } = await world();
  const bea = await w.worker(TECH, 'Bea Kovač');
  await w.command(ana, TECH, 'setSchedule', bea, {
    patternId: DAYS_NIGHTS,
    effectiveFrom: '2031-03-03',
  });
  const reader = (await windows(w, ana, [tech(bea)], '2031-03-03', 7))[0]!;
  assert.match(JSON.stringify(reader.shifts), /"label":"Day"/u);
  // Ben holds the demo grants except the minted ones: no See shifts.
  const role = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'shift-blind')`,
    [w.tenant, w.environment, role],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND g.permission_id NOT IN ($5,$6)`,
    [
      w.tenant,
      w.environment,
      role,
      ben.principal,
      SHIFTS_PERMISSION(TECH),
      MANAGE_PERMISSION(TECH),
    ],
  );
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [w.tenant, w.environment, ben.principal],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`,
    [w.tenant, w.environment, ben.principal, role],
  );
  try {
    const bare = (await windows(w, ben, [tech(bea)], '2031-03-03', 7))[0]!;
    assert.equal(
      bare.shifts,
      null,
      'a reader without See shifts read the shift labels',
    );
    assert.deepEqual(bare.intervals, reader.intervals);
    assert.doesNotMatch(JSON.stringify(bare), /Day|Night|Days and nights/u);
    assert.match(
      await refusedWith(
        w.asRuntime(ben.actor, async (client, view) =>
          client.query('SELECT platform.schedule_for_record($1,$2,$3,$4)', [
            view.release.releaseId,
            SHIFTS_PERMISSION(TECH),
            `${NS}:entity.${TECH}`,
            bea,
          ]),
        ),
      ),
      /schedule\.readRefused/u,
      'the Shifts list was read without See shifts',
    );
    assert.match(
      await refusedWith(
        w.command(ben, TECH, 'addException', bea, {
          civilDate: '2031-03-07',
          kind: 'off',
          reason: 'x',
        }),
      ),
      /current policy denied/u,
    );
    assert.equal(
      (
        await direct(w, ben, 'addException', {
          recordId: bea,
          civilDate: '2031-03-07',
          kind: 'off',
          reason: 'x',
        })
      ).refused,
      'schedule.notPermitted',
      'a lead without Manage shifts changed shifts in SQL',
    );
  } finally {
    await w.admin.query(
      `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
          WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
      [w.tenant, w.environment, ben.principal, role],
    );
    await memberships(w, ben, [null]);
  }
  // A permission that is not the block's own is refused even when held.
  assert.match(
    await refusedWith(
      w.asRuntime(ana.actor, async (client, view) =>
        client.query('SELECT platform.schedule_for_record($1,$2,$3,$4)', [
          view.release.releaseId,
          `${NS}:permission.${TECH}_read`,
          `${NS}:entity.${TECH}`,
          bea,
        ]),
      ),
    ),
    /schedule\.readRefused/u,

    'the Shifts list was read under a permission that is not its own',
  );
});

test('My shifts: the person sees the shifts of the record linked to them; an unlinked sign-in sees none', async () => {
  const { w, ana, ben } = await world();
  const own = await w.worker(TECH, 'Ana as technician', {
    person: ana.worker,
  });
  await w.command(ana, TECH, 'setSchedule', own, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-03',
  });
  const mine = (await w.run(ana.actor, (view) =>
    w.world.runtime.myShifts.myShifts(view as never),
  )) as { linked: boolean; people: Record<string, unknown>[] };
  assert.equal(mine.linked, true);
  const person = mine.people.find((p) => p.recordId === own)!;
  assert.equal((person.shifts as unknown[]).length > 0, true);
  assert.equal(person.today, '2031-03-03');
  const theirs = (await w.run(ben.actor, (view) =>
    w.world.runtime.myShifts.myShifts(view as never),
  )) as { linked: boolean };
  assert.equal(theirs.linked, false);
  // FIX 4: the link is resolved without a lock, so My shifts reads inside a
  // READ ONLY snapshot.
  assert.equal(
    await refusedWith(
      w.asRuntime(ana.actor, async (client, view) => {
        await client.query('SET TRANSACTION READ ONLY');
        return client.query('SELECT platform.schedule_my_shifts($1)', [
          view.release.releaseId,
        ]);
      }),
    ),
    'succeeded',
    'My shifts took a lock inside a READ ONLY snapshot',
  );
});

test('the writer: closed input, people only, replay and key conflict, history immutable', async () => {
  const { w, ana } = await world();
  const bea = await w.worker(TECH, 'Bea Kovač');
  const key = randomUUID();
  const input = {
    recordId: bea,
    civilDate: '2031-03-07',
    kind: 'off',
    reason: 'Closed',
  };
  const first = await direct(w, ana, 'addException', input, key);
  assert.equal(first.kind, 'off');
  assert.deepEqual(await direct(w, ana, 'addException', input, key), first);
  assert.equal(
    (await direct(w, ana, 'addException', { ...input, reason: 'Other' }, key))
      .refused,
    'schedule.requestKeyConflict',
  );
  assert.equal(
    (await direct(w, ana, 'addException', { ...input, recordedAt: 'now' }))
      .refused,
    'schedule.inputRefused',
    'a client-stated key was not refused',
  );
  assert.equal(
    (
      await direct(w, ana, 'addException', input, randomUUID(), {
        kind: 'WORKFLOW',
      })
    ).refused,
    'schedule.humanOnly',
  );
  assert.match(
    await refusedWith(
      w.admin.query(
        `UPDATE platform.work_schedule_exceptions SET reason='x' WHERE worker_record_id=$1`,
        [bea],
      ),
    ),
    /schedule\.historyImmutable/u,
    'a shift change was rewritten',
  );
  assert.match(
    await refusedWith(
      w.admin.query(
        `DELETE FROM platform.work_schedule_heads WHERE worker_record_id=$1`,
        [bea],
      ),
    ),
    /schedule\.historyImmutable/u,
  );
});

test('FIX 3 / A11: labels need both See shifts and the record read permission in the record company', async () => {
  const { w, ana, ben } = await world();
  const bea = await w.worker(TECH, 'Bea Kovač');
  await w.command(ana, TECH, 'setSchedule', bea, {
    patternId: DAYS_NIGHTS,
    effectiveFrom: '2031-03-03',
  });
  // Ben gets Ana's grants (See shifts included) except the record read.
  const role = randomUUID();
  await w.admin.query(
    `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'record-blind')`,
    [w.tenant, w.environment, role],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
       SELECT DISTINCT g.tenant_id,g.environment_id,$3::uuid,g.permission_id,g.resource_id
         FROM platform.current_policy_permission_grants g
         JOIN platform.current_policy_memberships m USING (tenant_id,environment_id,role_id)
        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$4) AND m.revoked_at IS NULL AND g.revoked_at IS NULL
          AND g.permission_id <> $5`,
    [
      w.tenant,
      w.environment,
      role,
      ana.principal,
      `${NS}:permission.${TECH}_read`,
    ],
  );
  await w.admin.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`,
    [w.tenant, w.environment, ben.principal],
  );
  await w.admin.query(
    `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
       VALUES($1,$2,gen_random_uuid(),$3,$4,NULL)`,
    [w.tenant, w.environment, ben.principal, role],
  );
  try {
    const blind = (await windows(w, ben, [tech(bea)], '2031-03-03', 7))[0]!;
    assert.equal(
      blind.shifts,
      null,
      'a reader without the record read permission read the shift labels',
    );
    assert.ok((blind.intervals as unknown[]).length > 0);
  } finally {
    await w.admin.query(
      `UPDATE platform.current_policy_memberships SET revoked_at=statement_timestamp()
          WHERE (tenant_id,environment_id,principal_id,role_id)=($1,$2,$3,$4) AND revoked_at IS NULL`,
      [w.tenant, w.environment, ben.principal, role],
    );
    await memberships(w, ben, [null]);
  }
});

test('FIX 5: windows refuse a date that is not finite and a malformed worker key', async () => {
  const { w, ana } = await world();
  const bea = await w.worker(TECH, 'Bea Kovač');
  const read = (workers: unknown[], from: string) =>
    refusedWith(
      w.asRuntime(ana.actor, async (client, view) => {
        await client.query("SET LOCAL statement_timeout = '5s'");
        return client.query('SELECT platform.schedule_windows($1,$2,$3,$4)', [
          view.release.releaseId,
          JSON.stringify(workers),
          from,
          7,
        ]);
      }),
    );
  for (const from of ['infinity', '-infinity'])
    assert.match(
      await read([tech(bea)], from),
      /schedule\.readRefused/u,
      'a date that is not finite was not refused',
    );
  for (const key of [
    { entityId: `${NS}:entity.${TECH}`, recordId: 'not-a-uuid' },
    { entityId: `${NS}:entity.${TECH}`, recordId: 7 },
    'x',
  ])
    assert.match(
      await read([key], '2031-03-03'),
      /schedule\.readRefused/u,
      'a malformed worker key was not refused',
    );
});

test('Ruling 6: Set ends a schedule where the next later one starts; End before the start withdraws it', async () => {
  const { w, ana } = await world();
  // Scenario A: Nights from 1 Feb, then Days from 18 Jan: Days is 18-31 Jan.
  const cal = await w.worker(TECH, 'Cal');
  await w.command(ana, TECH, 'setSchedule', cal, {
    patternId: DAYS_NIGHTS,
    effectiveFrom: '2031-02-01',
  });
  const days = await w.command(ana, TECH, 'setSchedule', cal, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-01-18',
  });
  assert.equal(days.effectiveTo, '2031-02-01');
  assert.deepEqual(
    (
      (await w.shifts(ana.actor, TECH, cal)).schedules as Record<
        string,
        unknown
      >[]
    ).map((s) => [s.patternLabel, s.effectiveFrom, s.effectiveTo, s.state]),
    [
      ['Days and nights', '2031-02-01', null, 'active'],
      ['4x10 Mon–Thu', '2031-01-18', '2031-02-01', 'active'],
    ],
  );
  // The end is never client input.
  assert.equal(
    (
      await direct(w, ana, 'setSchedule', {
        recordId: cal,
        patternId: FOUR_TENS,
        effectiveFrom: '2031-01-04',
        effectiveTo: '2031-01-10',
      })
    ).refused,
    'schedule.inputRefused',
  );
  // Scenario B: the wrong pattern, withdrawn before it starts (today is 3 Mar).
  const dee = await w.worker(TECH, 'Dee');
  const wrong = await w.command(ana, TECH, 'setSchedule', dee, {
    patternId: DAYS_NIGHTS,
    effectiveFrom: '2031-03-10',
  });
  const withdrawn = await w.command(ana, TECH, 'endSchedule', dee, {
    lastDay: '2031-03-09',
  });
  assert.equal(
    withdrawn.state,
    'withdrawn',
    'a schedule that had not started was not withdrawn',
  );
  await w.command(ana, TECH, 'setSchedule', dee, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-10',
  });
  const read = await w.shifts(ana.actor, TECH, dee);
  assert.deepEqual(
    (read.schedules as Record<string, unknown>[]).map((s) => [
      s.patternLabel,
      s.state,
    ]),
    [
      ['4x10 Mon–Thu', 'active'],
      ['Days and nights', 'withdrawn'],
    ],
  );
  assert.ok(
    (read.shifts as Record<string, unknown>[]).every((s) => s.label === null),
    'a withdrawn schedule still planned shifts',
  );
  // LOW 7: End's evidence names the revision and the state before and after.
  const { rows } = await w.admin.query(
    `SELECT record_type, changes FROM platform.trust_business_change_documents
      WHERE record_id=$1 ORDER BY revision`,
    [wrong.scheduleId],
  );
  assert.deepEqual(
    rows.map((r) => r.record_type),
    [
      'northstar.schedule:entity.schedule',
      'northstar.schedule:entity.schedule',
    ],
  );
  const field = (name: string) =>
    (
      rows[1]!.changes as {
        fieldId: string;
        oldState: { value?: unknown };
        newState: { value?: unknown };
      }[]
    ).find((c) => c.fieldId === `northstar.schedule:field.${name}`)!;
  assert.deepEqual(
    [field('revision').oldState.value, field('revision').newState.value],
    [1, 2],
  );
  assert.deepEqual(
    [field('state').oldState.value, field('state').newState.value],
    ['active', 'withdrawn'],
  );
});

test('Ruling 6b: one schedule per person across worker records, types and companies', async () => {
  const { w, ana, newYork } = await world();
  const eve = await w.party('Eve worker');
  const asTech = await w.worker(TECH, 'Eve', { person: eve });
  const asCrew = await w.worker(CREW, 'Eve shared', {
    company: null,
    person: eve,
  });
  const inB = await w.worker(TECH, 'Eve in B', {
    company: newYork,
    person: eve,
  });
  await w.command(ana, TECH, 'setSchedule', asTech, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-03',
  });
  const crossed = await direct(
    w,
    ana,
    'setSchedule',
    { recordId: asCrew, patternId: FOUR_TENS, effectiveFrom: '2031-03-10' },
    randomUUID(),
    {},
    CREW,
  );
  assert.equal(
    crossed.refused,
    'schedule.personHasSchedule',
    'two worker records of one person got overlapping schedules',
  );
  assert.equal(crossed.otherRecordId, asTech);
  assert.equal(
    await refusedWith(
      w.command(ana, TECH, 'setSchedule', inB, {
        patternId: FOUR_TENS,
        effectiveFrom: '2031-03-17',
      }),
    ),
    'schedule.personHasSchedule',
  );
  // Once that schedule ends, another record carries the person's next one.
  await w.command(ana, TECH, 'endSchedule', asTech, { lastDay: '2031-03-16' });
  await w.command(ana, CREW, 'setSchedule', asCrew, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-17',
  });
  // Another person's record is not affected.
  const fay = await w.worker(TECH, 'Fay', {
    person: await w.party('Fay worker'),
  });
  await w.command(ana, TECH, 'setSchedule', fay, {
    patternId: FOUR_TENS,
    effectiveFrom: '2031-03-03',
  });
});
