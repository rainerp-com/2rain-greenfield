// postgres-suite: postgres-749 (estimate 150 s)
/**
 * CLOCKS-1 on PostgreSQL, a repair shop: the day starts with the first clock
 * on a job, End the day asks about a job's clock, a person names work that is
 * not written down, and corrected time keeps both clocks in agreement.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import test from 'node:test';

import { createSurfaceRuntimeServer } from '../../apps/web/src/app-server.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { COMPANY, NS } from '../agent/agent-world.js';
import { myTime } from '../helpers/my-time.js';
import { withTimeLists } from '../helpers/time-lists.js';
import { placeButtons } from '../helpers/as-saved.js';
import {
  engineForm,
  engineHttp,
  placedButton,
} from '../helpers/engine-press.js';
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
  VISIT,
} from '../helpers/line-host-fixture.js';
import { GET_SCOPE } from '../helpers/time-totals-fixture.js';
import { nameFor } from '../helpers/time-correctors.js';
import { headers, memberships, outcome } from '../helpers/time-clock-world.js';

let shared: Promise<ClocksWorld> | undefined;
const world = () =>
  (shared ??= clocksWorld(
    'clocks-repair',
    releaseOf(
      withTimeLists(
        (() => {
          const authored = repairAuthored();
          placeButtons([JOB, 'clockInNamed'])(authored);
          return authored;
        })(),
      ),
    ),
  ));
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
  const mine = await w.run('manager', (view) => myTime(w.world.runtime, view));
  const [today] = mine.days;
  assert.equal(today!.title, `Ana Ruiz ${day}`);
  assert.deepEqual(
    [today!.hours, today!.onJobs],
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
    await outcome(c.name(w.ben, TASK, 'no-record', 'On nothing')),
    /timeClock\.endpointUnavailable/u,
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
    /it also opens a Tasks record and that was refused\. You need permission to add one/u,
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
  const seen = await w.run('manager', (view) =>
    w.world.runtime.readSnapshot(async () => {
      const list = (await c.readIn(view, TASK, line)).shown;
      await w.clock(at('2031-05-12', '09:00'));
      const total = (await c.readIn(view, JOB, job)).shown;
      return [list[field(TASK, 'actual_hours')], total[JOB_LINES]];
    }),
  );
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
  // While the day still runs its start moves, and it runs on.
  await w.clock(at('2031-05-16', '08:00'));
  await w.clockIn(w.ben, TASK, line);
  await w.clock(at('2031-05-16', '10:00'));
  await c.stop(w.ben, false);
  const [open, first] = (await c.entryRows(w.ben)).filter(
    (one) => one.from >= '2031-05-16',
  );
  await correct(w.ana, TASK, line, 'correct', {
    entryId: first!.entry_id,
    entryRevision: first!.revision,
    startedAt: '2031-05-16T07:45',
    endedAt: '2031-05-16T10:00',
  });
  assert.deepEqual(await c.days(w.ben, '2031-05-16'), [
    ['2031-05-16 07:45', null],
  ]);
  assert.equal(open!.is_day, true);
  await c.stop(w.ben, true);
});

test('an action that clocks the person in on the task it names starts their day too', async () => {
  const c = await world();
  const { w } = c;
  const job = await w.record(JOB, 'Tuesday round');
  const line = await task(c, job, 'Paint the frame');
  await w.clock(at('2031-05-14', '08:00'));
  const visit = randomUUID();
  const made = await w.world.invoke(`${VISIT}_create`, {
    recordId: visit,
    legalEntityId: COMPANY,
    values: { [field(VISIT, 'name')]: 'Tuesday' },
    relations: { [`${NS}:relation.${VISIT}_task`]: line },
  });
  assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
  const { operationGateway, operationMediation } = w.world.runtime;
  const operationId = `${NS}:operation.${VISIT}_action_go`;
  const reviewed = await w.run('manager', (view) =>
    operationGateway.prepareMoveReview(
      view,
      operationMediation.issueInvocation(view, 'UI'),
      operationId,
      visit,
      COMPANY,
    ),
  );
  assert.ok(reviewed.grant, JSON.stringify(reviewed.review));
  assert.equal(
    (await c.days(w.ana, '2031-05-14')).length,
    0,
    'reading the review started a day',
  );
  const done = await w.run('manager', (view) =>
    operationGateway.invoke(
      view,
      {
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.input ?? null,
        idempotencyKey: randomUUID(),
        confirmationGrant: reviewed.grant ?? null,
      },
      operationMediation.issueInvocation(view, 'UI'),
    ),
  );
  assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
  assert.deepEqual(await c.days(w.ana, '2031-05-14'), [
    ['2031-05-14 08:00', null],
  ]);
  await w.clock(at('2031-05-14', '09:00'));
  await c.stop(w.ana, true, true);
});

test('by the pages: she says what she does on the job, the page counts the clock, and End the day asks', async () => {
  const c = await world();
  const { w } = c;
  const job = await w.record(JOB, 'On the page');
  await w.clock(at('2031-05-15', '08:00'));
  const server = createSurfaceRuntimeServer(w.world.runtime.entry, {
    queryGateway: w.world.runtime.queryGateway,
    operationGateway: w.world.runtime.operationGateway,
    operationMediation: w.world.runtime.operationMediation,
    timeClock: w.world.runtime.timeClock,
    stepButtons: w.world.runtime.stepButtons,
  } as never);
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  const origin = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  const who = headers('manager').headers as Record<string, string>;
  let cookie = '';
  const get = async (path: string) => {
    const response = await fetch(new URL(path, origin), {
      headers: {
        ...who,
        cookie: [who.cookie, cookie].filter(Boolean).join('; '),
      },
    });
    cookie = '';
    const html = await response.text();
    assert.equal(response.status, 200, html.slice(0, 600));
    return html;
  };
  /** Presses a form of the page as a browser does. */
  const press = async (form: string, typed: Record<string, string> = {}) => {
    const hidden = [
      ...form.matchAll(/type="hidden" name="([^"]+)" value="([^"]*)"/gu),
    ].map(([, name, value]) => [name!, value!.replaceAll('&amp;', '&')]);
    const response = await fetch(
      new URL(/action="([^"]+)"/u.exec(form)![1]!, origin),
      {
        method: 'POST',
        redirect: 'manual',
        headers: {
          ...who,
          origin,
          'sec-fetch-site': 'same-origin',
          'content-type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({ ...Object.fromEntries(hidden), ...typed }),
      },
    );
    cookie = response.headers.getSetCookie()[0]?.split(';')[0] ?? '';
    return response;
  };
  const formOf = (html: string, mark: RegExp) =>
    [...html.matchAll(/<form.*?<\/form>/gsu)]
      .map(([form]) => form)
      .find((form) => mark.test(form)) ?? assert.fail(`no form ${mark.source}`);
  const at0 = new URL('/', origin);
  at0.searchParams.set('surface', `${NS}:surface.${JOB}_detail`);
  at0.searchParams.set('record', job);
  at0.searchParams.set(GET_SCOPE(JOB), COMPANY);
  const page = `${at0.pathname}${at0.search}`;
  try {
    const button = placedButton('clockInNamed', JOB, 'detail');
    const http = engineHttp(origin, who);
    assert.match(await get(page), new RegExp(`value="${button}"`, 'u'));
    const asked0 = await http.open(page, button);
    assert.match(
      asked0.html,
      /It is added to Tasks without a price: nothing charges it until/u,
    );
    const said = (text: string) =>
      http.review(page, button, { type: `${NS}:entity.${TASK}`, text });
    const refused = await said(' ');
    assert.equal(refused.status, 422);
    assert.match(refused.html, /Fill in “What do you do\?”/u);
    const review = await said('Free the bolt');
    assert.doesNotMatch(await get(page), /Clocked in · Free the bolt/u);
    const yes = engineForm(review.html, 'review');
    const added = async () =>
      (
        await w.admin.query(
          'SELECT 1 FROM platform.semantic_operation_receipts WHERE action_id=$1',
          [`${NS}:operation.${TASK}_create`],
        )
      ).rowCount!;
    const before = await added();
    // The same form twice: one record and one clock.
    for (const press of [1, 2]) {
      const pressed = await http.post(page, yes);
      assert.match(
        pressed.html,
        / data-step-done/u,
        `${String(press)} ${pressed.html.slice(0, 600)}`,
      );
    }
    assert.equal((await added()) - before, 1);
    await w.clock(at('2031-05-15', '08:30'));
    const shown = await get(page);
    assert.match(shown, /Clocked in · Free the bolt/u);
    assert.match(shown, /Your day · Ana Ruiz 2031-05-15/u);
    assert.match(
      shown,
      /0\.50 · With a clock still running \(0\.50 so far\)\. What is billed, paid or booked counts 0\.00\./u,
    );
    const end = (html: string) => formOf(html, />End the day/u);
    assert.equal((await press(end(shown))).status, 303);
    const asked = await get(page);
    assert.match(asked, /still has a clock running on a job/u);
    assert.match(end(asked), /End the day and the clock on Free the bolt/u);
    assert.equal((await press(end(asked))).status, 303);
    const after = await get(page);
    assert.doesNotMatch(after, /data-time-clock-entry/u);
    assert.doesNotMatch(after, /still running/u);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
