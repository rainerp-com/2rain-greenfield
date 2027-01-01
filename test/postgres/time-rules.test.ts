// postgres-suite: postgres-840 (estimate 200 s)
/**
 * TIME-RULES-1 on PostgreSQL, through the pages: what a company asks of clocked
 * time. Everything is worked out by hand; the clocks are Denver's, 64.00 an
 * hour is sold and 30.00 an hour is paid. "Glaze firings" is a record type no
 * code names.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { NS } from '../agent/agent-world.js';
import {
  CORRECT_PERMISSION,
  DAY,
} from '../helpers/time-corrections-fixture.js';
import { JOB, VISIT } from '../helpers/time-billing-fixture.js';
import { myTime } from '../helpers/my-time.js';
import { named } from '../helpers/time-correctors.js';
import {
  DONE,
  FIRING,
  RESULT,
  RESULT_OF,
} from '../helpers/time-rules-fixture.js';
import { rulesWorld, type RulesWorld } from '../helpers/time-rules-world.js';
import { outcome } from '../helpers/time-clock-world.js';

let shared: Promise<RulesWorld> | undefined;
const shop = () => (shared ??= rulesWorld('time-rules'));
after(async () => (await shared)?.stop());
const right = (local: string) => [CORRECT_PERMISSION(local), local] as const;
const HOUR = 3600;

test('left empty the clock runs on and the page says what is missing; answered, it ends and the time keeps the answers', async () => {
  const s = await shop();
  const { w } = s;
  await w.clock('2025-03-04T13:30:00Z'); // 06:30
  const firing = await w.record(FIRING, 'First firing');
  await s.task(w.ben, FIRING, firing, 'clock_in');
  await w.clock('2025-03-04T15:30:00Z');
  const said = { asks_1: 'Forty mugs', asks_2: RESULT_OF('even') };
  const empty = await s.task(w.ben, FIRING, firing, 'clock_out', {
    asks_2: RESULT_OF('even'),
  });
  assert.match(empty.text, /What came out/u);
  assert.equal((await s.one(FIRING, firing)).state, 'open');
  // The writer asks by itself, whatever a page let through.
  const open = await s.one(FIRING, firing);
  const by = (answers: Record<string, string>) =>
    outcome(
      w.invoke(w.ben.actor, `${FIRING}_clock_out`, {
        recordId: firing,
        arguments: {
          entryId: String(open.entryId),
          entryRevision: Number(open.revision),
          answers,
        },
      }),
    );
  assert.equal(await by({ [RESULT]: RESULT_OF('even') }), 'timeClock.toFillIn');
  assert.equal(
    await by({ [DONE]: 'Mugs', [RESULT]: 'northstar.app:option.other' }),
    'timeClock.toFillIn',
    'a choice the field does not have was taken for an answer',
  );
  // A picture from before the clock, or of somebody else, is not this one.
  await s.picture(w.ben, firing, '2025-03-01T00:00:00Z');
  await s.picture(w.ana, firing);
  const picture = await s.task(w.ben, FIRING, firing, 'clock_out', said);
  assert.match(
    picture.text,
    /The clock of Ben Okafor runs on\. Before it ends, add a picture to this record under “Kiln picture”\./u,
  );
  // The top bar has no question to answer: it says so and ends nothing.
  const bar = await s.send(w.ben, '/?timeClock=clockOut', {
    entryId: String(open.entryId),
    entryRevision: String(open.revision),
  });
  assert.match(String(bar.cookie), /timeClock\.toFillIn/u);
  const told = await s.send(
    w.ben,
    s.recordPath(FIRING, firing),
    undefined,
    String(bar.cookie).split(';')[0],
  );
  assert.match(
    told.whole,
    /To be filled in: What came out, Glaze, Kiln picture Open it/u,
  );
  assert.equal((await s.one(FIRING, firing)).state, 'open');
  await s.picture(w.ben, firing);
  const done = await s.task(w.ben, FIRING, firing, 'clock_out', said);
  assert.equal(done.status, 200, done.text.slice(0, 900));
  const entry = await s.one(FIRING, firing);
  assert.deepEqual(
    [entry.state, entry.seconds, entry.owed, entry.breakSeconds],
    ['closed', 2 * HOUR, undefined, undefined],
  );
  assert.deepEqual(entry.said, {
    [DONE]: 'Forty mugs',
    [RESULT]: RESULT_OF('even'),
    [`${NS}:field.${FIRING}_kiln_picture`]: 'added',
  });
  const page = (await s.page(w.ana, FIRING, firing)).text;
  assert.match(page, /What came out: Forty mugs/u);
  assert.match(page, /Glaze: Even/u);
});

test('who may no longer open the record can always stop; the time says it is to be filled in, and its person fills it in later', async () => {
  const s = await shop();
  const { w } = s;
  await w.clock('2025-03-05T13:30:00Z');
  const firing = await w.record(FIRING, 'Archived meanwhile');
  const { entryId } = await w.clockIn(w.ben, FIRING, firing);
  // One put away before WORDS-PLAIN, when nothing asked for its clock.
  const { rowCount } = await w.admin.query(
    `UPDATE north_star_module.${physicalNameFor('table', `${NS}:entity.${FIRING}`)} SET archived_at=clock_timestamp() WHERE record_id=$1`,
    [firing],
  );
  assert.equal(rowCount, 1);
  await w.clock('2025-03-05T14:30:00Z');
  const bar = await s.send(w.ben, '/?timeClock=clockOut', {
    entryId: String(entryId),
    entryRevision: '1',
  });
  assert.match(String(bar.cookie), /clockedOut/u, 'a person could not stop');
  const { rows } = await w.admin.query(
    `SELECT about, count(value)::int AS said FROM platform.time_entry_words WHERE entry_id=$1 GROUP BY about ORDER BY about`,
    [entryId],
  );
  assert.equal(rows.length, 3);
  assert.ok(rows.every((one: { said: number }) => one.said === 0));
});

test('a forgotten clock that somebody else ends is to be filled in: it stands in the list, and only who may fills it in', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [right(FIRING)]);
  await w.settle();
  await w.clock('2025-03-06T13:30:00Z');
  const firing = await w.record(FIRING, 'Forgotten');
  const { entryId } = await w.clockIn(w.ben, FIRING, firing);
  await w.clock('2025-03-07T15:00:00Z');
  const on = { record: firing, entry: String(entryId) };
  const ends = await s.button(w.ana, 'correctTime', FIRING, on, {
    startedAt: '2025-03-06T06:30',
    endedAt: '2025-03-06T12:30',
    reason: 'Forgot to clock out',
  });
  // Six hours, half of one is a break: the page says the sum that is written.
  assert.match(
    ends.review.text,
    /06:30 to 12:30 \(5 h 30 min\), without a break of 30 min/u,
  );
  assert.equal((await ends.yes()).status, 200);
  const entry = await s.one(FIRING, firing);
  assert.deepEqual(
    [entry.seconds, entry.breakSeconds, (entry.owed as string[]).length],
    [5.5 * HOUR, 0.5 * HOUR, 3],
  );
  const page = (await s.page(w.ana, FIRING, firing)).text;
  assert.match(page, /To be filled in/u);
  const fill = await s.button(w.ben, 'fillInTime', FIRING, on, {
    about: DONE,
    words: 'Two cracked bowls',
  });
  assert.match(fill.review.text, /The hours, the cost and the bills stay/u);
  assert.equal((await fill.yes()).status, 200);
  const now = await s.one(FIRING, firing);
  assert.equal(now.revision, entry.revision, 'saying it changed the time');
  assert.equal((now.said as Record<string, string>)[DONE], 'Two cracked bowls');
  assert.equal((now.owed as string[]).length, 2);
  // The same form again says it once.
  assert.match((await fill.yes()).text, /filled in/u);
  // What was said is not said over.
  assert.equal(
    await outcome(
      w.invoke(w.ben.actor, `${FIRING}_clock_out`, {
        recordId: firing,
        arguments: {
          act: 'fill',
          entryId: String(entryId),
          entryRevision: Number(now.revision),
          answers: { [DONE]: 'Something else' },
        },
      }),
    ),
    'timeClock.fillEmpty',
  );
  await drop();
});

test('a break is started and ended, or taken off by the rule, over midnight too; the longer one counts and never both', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [right(VISIT)]);
  await w.settle();
  // 22:00 to 04:00, a break of 45 minutes across midnight; the rule takes 30.
  const visit = await s.visit('Night', '64');
  await w.clock('2025-03-11T04:00:00Z');
  await s.task(w.ben, VISIT, visit, 'clock_in');
  await w.clock('2025-03-11T05:30:00Z');
  await s.task(w.ben, VISIT, visit, 'break_start');
  const during = await s.page(w.ben, VISIT, visit);
  assert.match(during.text, /on a break since 23:30/u);
  assert.match(during.text, /End Break/u);
  assert.doesNotMatch(during.text, /Start Break/u);
  const twice = await s.one(VISIT, visit);
  assert.equal(
    await outcome(
      w.invoke(w.ben.actor, `${VISIT}_clock_out`, {
        recordId: visit,
        arguments: {
          act: 'breakStart',
          entryId: String(twice.entryId),
          entryRevision: Number(twice.revision),
        },
      }),
    ),
    'timeClock.onBreak',
  );
  await w.clock('2025-03-11T06:15:00Z');
  await s.task(w.ben, VISIT, visit, 'break_end');
  await w.clock('2025-03-11T10:00:00Z');
  await w.settle();
  const night = await s.one(VISIT, visit);
  assert.deepEqual(
    [night.seconds, night.breakSeconds, night.workDay],
    [5.25 * HOUR, 0.75 * HOUR, '2025-03-10'],
    'two breaks were taken off one stretch, or none',
  );
  // 5.25 h at 64.00 are 336.00; with the break they would be 384.00.
  const bill = (await s.press(VISIT, visit)).documentId!;
  assert.deepEqual(
    (await s.lines(bill)).map(([, amount]) => Number(amount)),
    [336],
  );
  // Counted again by who may correct time, with a reason: 384.00.
  const back = await s.button(
    w.ana,
    'putBreakBack',
    VISIT,
    { record: visit, entry: String(night.entryId) },
    { reason: 'He watched the kiln' },
  );
  assert.match(back.review.text, /Hours 5\.25 h 6\.00 h/u);
  assert.equal((await back.yes()).status, 200);
  const whole = await s.one(VISIT, visit);
  assert.deepEqual(
    [whole.seconds, whole.breakSeconds, whole.breakBack],
    [6 * HOUR, undefined, true],
  );
  const again = (await s.press(VISIT, visit)).documentId!;
  assert.deepEqual(
    (await s.lines(again)).map(([, amount]) => Number(amount)),
    [384],
  );
  const page = (await s.page(w.ben, VISIT, visit)).text;
  assert.match(page, /counted as worked/u);
  assert.match(page, /He watched the kiln/u);
  // Whoever has no right to correct sees no such button and presses none.
  const other = await s.visit('Rule alone', '64');
  await s.clocked(w.ben, VISIT, other, '2025-03-12T14:00:00Z', 6 * 60);
  const ruled = await s.one(VISIT, other);
  assert.deepEqual(
    [ruled.seconds, ruled.breakSeconds],
    [5.5 * HOUR, 0.5 * HOUR],
  );
  // Billed and issued, nothing of it is still due: a merge asks this.
  const issued = (await s.press(VISIT, other)).documentId!;
  assert.equal((await s.issue(issued, '352')).outcome, 'succeeded');
  assert.equal(
    await s.stillDue(VISIT, other, issued),
    false,
    'the break was asked for as time that is still to bill',
  );
  const denied = await s.button(
    w.ben,
    'putBreakBack',
    VISIT,
    { record: other, entry: String(ruled.entryId) },
    { reason: 'Mine' },
  );
  assert.equal(denied.asked.status, 404);
  assert.equal(
    (await outcome(
      w.invoke(w.ben.actor, `${VISIT}_correct_time`, {
        recordId: other,
        arguments: {
          act: 'breakBack',
          entryId: String(ruled.entryId),
          entryRevision: 2,
          reason: 'Mine',
        },
      }),
    )) === 'succeeded',
    false,
  );
  // Exactly five hours is not longer than five hours.
  const five = await s.visit('Five', '64');
  await s.clocked(w.ben, VISIT, five, '2025-03-13T14:00:00Z', 5 * 60);
  assert.deepEqual(await s.seconds(VISIT, five), [5 * HOUR]);
  await drop();
});

test('a clock that ends on a break ends the break with it, and a correction keeps the break inside the time', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [right(VISIT)]);
  await w.settle();
  const visit = await s.visit('Went home on a break', '64');
  await w.clock('2025-03-18T14:00:00Z'); // 08:00
  await s.task(w.ben, VISIT, visit, 'clock_in');
  await w.clock('2025-03-18T16:00:00Z');
  await s.task(w.ben, VISIT, visit, 'break_start');
  await w.clock('2025-03-18T17:00:00Z');
  await s.task(w.ben, VISIT, visit, 'clock_out');
  const entry = await s.one(VISIT, visit);
  assert.deepEqual([entry.seconds, entry.breakSeconds], [2 * HOUR, HOUR]);
  // To 10:15: a quarter of an hour of the break is left inside.
  const shorter = await s.button(
    w.ana,
    'correctTime',
    VISIT,
    { record: visit, entry: String(entry.entryId) },
    {
      startedAt: '2025-03-18T08:00',
      endedAt: '2025-03-18T10:15',
      reason: 'Left earlier',
    },
  );
  assert.match(
    shorter.review.text,
    /\(2 h 0 min\), without a break of 15 min/u,
  );
  assert.equal((await shorter.yes()).status, 200);
  const now = await s.one(VISIT, visit);
  assert.deepEqual([now.seconds, now.breakSeconds], [2 * HOUR, HOUR / 4]);
  await drop();
});

test('the break is in no cost, and who sees hours and no money sees the break and no money', async () => {
  const s = await shop();
  const { w } = s;
  const drop = await named(w, w.ana, [
    [`${NS}:permission.${JOB}_pay_rates`, JOB],
    [`${NS}:permission.${JOB}_pay_rates_add`, JOB],
  ]);
  await w.settle();
  const job = await s.job('Costed without a break');
  await s.invoke(`${JOB}_set_rate`, {
    recordId: job,
    arguments: {
      workerRecordId: w.ben.worker,
      effectiveFrom: '2025-01-01',
      rate: '30',
      currency: 'CAD',
    },
  });
  await s.clocked(w.ben, JOB, job, '2025-03-19T14:00:00Z', 8 * 60);
  // 7.50 h at 30.00 are 225.00, not 240.00.
  assert.deepEqual((await s.labour(JOB, job)).totals, [
    { currency: 'CAD', amount: '225.00', entries: 1 },
  ]);
  assert.deepEqual(await s.labour(JOB, job, w.ben), { status: 'withheld' });
  const page = (await s.page(w.ben, JOB, job)).text;
  assert.match(page, /7\.50 h/u);
  assert.match(page, /0\.50 h/u);
  assert.doesNotMatch(page, /225\.00|30\.00/u);
  await drop();
});

test('a day and a job run side by side: each has its own break, and the job’s day counts neither twice', async () => {
  const s = await shop();
  const { w } = s;
  await w.settle();
  const day = await s.made(DAY, { name: 'Wednesday' }, {});
  const visit = await s.visit('Of that day', '64');
  await w.clock('2031-03-26T14:00:00Z');
  await w.clockIn(w.ben, DAY, day);
  await w.clockIn(w.ben, VISIT, visit);
  await w.clock('2031-03-26T16:00:00Z');
  await s.task(w.ben, VISIT, visit, 'break_start');
  await w.clock('2031-03-26T17:00:00Z');
  await s.task(w.ben, VISIT, visit, 'break_end');
  await w.clock('2031-03-26T18:00:00Z');
  const running = await w.run(w.ben.actor, (view) =>
    myTime(w.world.runtime, view),
  );
  // Four hours of the day, three of them worked on the job so far.
  assert.deepEqual(
    running.days.slice(0, 1).map((one) => [one.hours, one.onJobs, one.onNoJob]),
    [[4, 3, 1]],
  );
  await w.settle();
  assert.deepEqual(await s.seconds(VISIT, visit), [3 * HOUR]);
  assert.deepEqual(await s.seconds(DAY, day), [4 * HOUR]);
});
