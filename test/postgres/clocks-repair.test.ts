// postgres-suite: postgres-675 (estimate 150 s)
/**
 * CLOCKS-1 on PostgreSQL, a repair shop: the day starts with the first clock
 * on a job, End the day asks about a job's clock, a person names work that is
 * not written down, and corrected time keeps both clocks in agreement.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY, NS } from '../agent/agent-world.js';
import { DAY, releaseOf, repairAuthored } from '../helpers/clocks-fixture.js';
import {
  at,
  clocksWorld,
  field,
  type ClocksWorld,
} from '../helpers/clocks-world.js';
import {
  JOB,
  JOB_LINES,
  TASK,
  TASK_PARENT,
} from '../helpers/line-host-fixture.js';
import { nameFor } from '../helpers/time-correctors.js';
import { memberships, outcome } from '../helpers/time-clock-world.js';

let shared: Promise<ClocksWorld> | undefined;
const world = () =>
  (shared ??= clocksWorld('clocks-repair', releaseOf(repairAuthored())));
let number = 0;
async function task({ w }: ClocksWorld, job: string, name: string) {
  const recordId = randomUUID();
  const made = await w.world.invoke(`${TASK}_create`, {
    recordId,
    legalEntityId: COMPANY,
    values: {
      [field(TASK, 'line_number')]: String((number += 1)),
      [field(TASK, 'description')]: name,
    },
    relations: { [TASK_PARENT]: job },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  return recordId;
}

test('the first clock on a job starts the day at the same minute, once; day 8.50, jobs 7.25, 1.25 between', async () => {
  const c = await world();
  const { w, days, stop } = c;
  const job = await w.record(JOB, 'Rebuild the pump');
  const [first, second] = [
    await task(c, job, 'Strip it'),
    await task(c, job, 'New seal'),
  ];
  const day = '2031-05-06';
  await w.clock(at(day, '08:00'));
  const key = randomUUID();
  await w.clockIn(w.ana, TASK, first, key);
  assert.deepEqual(await days(w.ana, day), [[`${day} 08:00`, null]]);
  // The same press again answers as before and starts nothing.
  await w.clock(at(day, '08:01'));
  await w.clockIn(w.ana, TASK, first, key);
  assert.equal((await days(w.ana, day)).length, 1);
  await w.clock(at(day, '12:00'));
  await stop(w.ana, false);
  await w.clock(at(day, '13:15'));
  await w.clockIn(w.ana, TASK, second);
  assert.deepEqual(await days(w.ana, day), [[`${day} 08:00`, null]]);
  // End the day asks: nothing ends without her yes.
  await w.clock(at(day, '16:30'));
  assert.deepEqual(await stop(w.ana, true), {
    refused: 'timeClock.jobRunning',
  });
  assert.equal(
    (await c.entryRows(w.ana)).filter((one) => one.state === 'open').length,
    2,
    'a clock ended although she was only asked',
  );
  assert.ok(!('refused' in (await stop(w.ana, true, true))));
  const rows = await c.entryRows(w.ana);
  assert.deepEqual(
    rows.map(({ is_day, from, to }) => [is_day, from, to]),
    [
      [true, `${day} 08:00`, `${day} 16:30`],
      [false, `${day} 08:00`, `${day} 12:00`],
      [false, `${day} 13:15`, `${day} 16:30`],
    ],
  );
  const mine = await w.run('manager', (view) =>
    w.world.runtime.timeClock.myTime(view),
  );
  const [today] = mine.days!;
  assert.equal(today!.title, `Ana Ruiz ${day}`);
  assert.deepEqual(
    [today!.daySeconds / 3600, today!.jobSeconds! / 3600],
    [8.5, 7.25],
    'the time between two jobs is not told right',
  );
  const { shown } = await c.read('manager', JOB, job);
  assert.equal(shown[JOB_LINES], '7.25');
  // A later clock that day starts no second day.
  await w.clock(at(day, '18:00'));
  await w.clockIn(w.ana, TASK, first);
  assert.equal((await days(w.ana, day)).length, 1, 'the day started twice');
  await w.clock(at(day, '18:15'));
  await stop(w.ana, false);
});

test('who may not add a day cannot clock in on a job either: told so, and nothing is left behind', async () => {
  const c = await world();
  const { w } = c;
  const job = await w.record(JOB, 'Without the right');
  const line = await task(c, job, 'Look at it');
  await w.clock(at('2031-05-07', '08:00'));
  const { rowCount } = await w.admin.query(
    'UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE revoked_at IS NULL AND permission_id=$1',
    [`${NS}:permission.${DAY}_create`],
  );
  assert.ok(rowCount, 'no such right was taken away');
  try {
    const said = await outcome(w.clockIn(w.ben, TASK, line));
    assert.notEqual(said, 'succeeded', 'the job was clocked without the day');
    assert.match(
      said,
      /Clock in was not recorded, because it also starts your day on a new Work day record.*You need permission to add one and to start the day\. Nothing was changed\./u,
    );
    assert.equal((await c.entryRows(w.ben)).length, 0);
  } finally {
    await w.admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE permission_id=$1',
      [`${NS}:permission.${DAY}_create`],
    );
  }
});

test('a person names what they do: one task with that text, without a second press making another', async () => {
  const c = await world();
  const { w } = c;
  const job = await w.record(JOB, 'Odd noises');
  await task(c, job, 'Known work');
  await w.clock(at('2031-05-08', '09:00'));
  const key = randomUUID();
  const done = await c.name(w.ana, TASK, job, '  Hunt the rattle ', key);
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  await c.name(w.ana, TASK, job, 'Hunt the rattle', key);
  const line = done.opened!.recordId;
  const { ended } = await c.read('manager', TASK, line);
  assert.equal(ended[field(TASK, 'description')], 'Hunt the rattle');
  const running = (await c.entryRows(w.ana)).filter(
    (one) => one.state === 'open',
  );
  assert.deepEqual(
    running.map((one) => [one.is_day, one.from]),
    [
      [true, '2031-05-08 09:00'],
      [false, '2031-05-08 09:00'],
    ],
  );
  assert.equal(running[1]!.record_id, line);
  // Clocked in already: the second name is refused, and no task stays.
  assert.match(
    await outcome(c.name(w.ana, TASK, job, 'Something else')),
    /timeClock\.alreadyClockedIn/u,
  );
  assert.match(
    await outcome(c.name(w.ben, TASK, job, '   ')),
    /timeClock\.workUnnamed/u,
  );
  assert.match(
    await outcome(c.name(w.ben, TASK, randomUUID(), 'On nothing')),
    /timeClock\.endpointUnavailable/u,
  );
  // A record of a company he does not work in: nothing is made there.
  const theirs = await w.record(JOB, 'Of the other company', w.companyB);
  await memberships(w, w.ben, [COMPANY]);
  assert.match(
    await outcome(c.name(w.ben, TASK, theirs, 'Not mine')),
    /You need permission to add one/u,
  );
  await memberships(w, w.ben, [null]);
  const lines = await w.world.list(`${NS}:query.${TASK}_list`, {
    parentScope: { recordId: job, relationId: TASK_PARENT },
  });
  assert.equal(lines.length, 2, 'a refused clock left a task behind');
  await w.clock(at('2031-05-08', '09:45'));
  await c.stop(w.ana, true, true);
});

test('a forgotten clock is not summed for ever, and a forgotten day is asked about before the next job', async () => {
  const c = await world();
  const { w } = c;
  const job = await w.record(JOB, 'Left running');
  const line = await task(c, job, 'Test run');
  await w.clock(at('2031-05-09', '08:00'));
  await w.clockIn(w.ana, TASK, line);
  await w.clock(at('2031-05-09', '20:00'));
  assert.equal((await c.read('manager', JOB, job)).shown[JOB_LINES], '12.00');
  await w.clock(at('2031-05-09', '20:01'));
  const late = await c.read('manager', JOB, job);
  assert.equal(late.shown[JOB_LINES], '0.00', 'a forgotten clock is summed on');
  assert.deepEqual(late.record.runningTime![JOB_LINES], {
    clocks: 0,
    hours: '0.00',
    with: '0.00',
    forgotten: 1,
    afterHours: 12,
  });
  // She stops the job, not the day; the next morning the day is asked about.
  await c.stop(w.ana, false);
  await w.clock(at('2031-05-10', '08:00'));
  assert.equal(
    await outcome(w.clockIn(w.ana, TASK, line)),
    'timeClock.dayLeftOpen',
  );
  await c.stop(w.ana, true);
  await w.clockIn(w.ana, TASK, line);
  assert.deepEqual(await c.days(w.ana, '2031-05-10'), [
    ['2031-05-10 08:00', null],
  ]);
  await w.clock(at('2031-05-10', '08:30'));
  await c.stop(w.ana, true, true);
});

test('one moment for a whole page: a later read of the same snapshot counts the running clock to the same second', async () => {
  const c = await world();
  const { w } = c;
  const job = await w.record(JOB, 'One moment');
  const line = await task(c, job, 'Slow page');
  await w.clock(at('2031-05-12', '08:00'));
  await w.clockIn(w.ana, TASK, line);
  await w.clock(at('2031-05-12', '08:30'));
  const seen = await w.world.runtime.readSnapshot(async () => {
    const list = (await c.read('manager', TASK, line)).shown;
    await w.clock(at('2031-05-12', '09:00'));
    const total = (await c.read('manager', JOB, job)).shown;
    return [list[field(TASK, 'actual_hours')], total[JOB_LINES]];
  });
  assert.deepEqual(seen, ['0.50', '0.50'], 'a list and its total disagree');
  assert.equal((await c.read('manager', JOB, job)).shown[JOB_LINES], '1.00');
  await c.stop(w.ana, true, true);
});

test('corrected time moves both clocks where they began or ended together, else it is refused, for whoever may correct both', async () => {
  const c = await world();
  const { w, correct } = c;
  const job = await w.record(JOB, 'Put right');
  const line = await task(c, job, 'Pump test');
  const day = '2031-05-13';
  const clock = async (from: string, to: string) => {
    await w.clock(at(day, from));
    await w.clockIn(w.ben, TASK, line);
    await w.clock(at(day, to));
  };
  await clock('08:00', '12:00');
  await c.stop(w.ben, false);
  await clock('13:15', '16:30');
  await c.stop(w.ben, true, true);
  await w.clock(at(day, '20:00'));
  const rows = async () =>
    (await c.entryRows(w.ben)).filter((one) => one.from >= day);
  const entry = async (nth: number) => {
    const one = (await rows()).filter((row) => !row.is_day)[nth]!;
    return { entryId: one.entry_id, entryRevision: one.revision };
  };
  const spans = async () =>
    (await rows()).map(({ from, to }) => [from.slice(11), to!.slice(11)]);
  const to = (from: string, until: string) => ({
    startedAt: `${day}T${from}`,
    endedAt: `${day}T${until}`,
  });
  const onlyJobs = await nameFor(w, w.ana, [TASK]);
  const early = async () =>
    outcome(
      correct(w.ana, TASK, line, 'correct', {
        ...(await entry(0)),
        ...to('07:30', '12:00'),
      }),
    );
  assert.equal(
    await early(),
    'timeClock.dayNotYours',
    'a day was corrected without the right to correct days',
  );
  assert.deepEqual((await spans())[0], ['08:00', '16:30'], 'half was moved');
  await onlyJobs();
  await nameFor(w, w.ana, [TASK, DAY]);
  assert.equal(await early(), 'succeeded');
  assert.deepEqual(await spans(), [
    ['07:30', '16:30'],
    ['07:30', '12:00'],
    ['13:15', '16:30'],
  ]);
  // The last job and the day ended together: both end at five.
  await correct(w.ana, TASK, line, 'correct', {
    ...(await entry(1)),
    ...to('13:15', '17:00'),
  });
  assert.deepEqual((await spans())[0], ['07:30', '17:00']);
  // Time outside the day is refused; so is a day cut under its jobs.
  assert.equal(
    await outcome(
      correct(w.ana, TASK, line, 'add', {
        workerRecordId: w.ben.worker,
        ...to('17:30', '18:00'),
      }),
    ),
    'timeClock.outsideDay',
  );
  const own = (await rows()).find((one) => one.is_day)!;
  const whole = { entryId: own.entry_id, entryRevision: own.revision };
  for (const [act, times] of [
    ['correct', to('08:00', '17:00')],
    ['remove', {}],
  ] as const)
    assert.equal(
      await outcome(
        correct(w.ana, DAY, own.record_id, act, { ...whole, ...times }),
      ),
      'timeClock.dayHasJobs',
    );
  // Both corrections are on record with their reason, and so is the day's.
  const { rows: told } = await w.admin.query<{ n: number }>(
    "SELECT count(*)::integer AS n FROM platform.time_entry_revisions WHERE tenant_id=$1 AND entry_id=$2 AND cause='correct' AND reason='Wrong button'",
    [w.tenant, own.entry_id],
  );
  assert.equal(told[0]!.n, 2);
});
