// postgres-suite: postgres-524 (estimate 258 s)
/**
 * HAS-NOW-1, review round 1: whoever is told to give something back first can
 * do it, and every record can finish.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { booked } from '../helpers/booking-edges-exchange.js';
import {
  HIRE,
  hasNowWorld,
  holders,
  JOB,
  LINE,
  RENTAL,
  TRAILER,
  type HasNowWorld,
} from '../helpers/has-now-world.js';
import { pressedTogether } from '../helpers/pool-of-one.js';

let opened: Promise<HasNowWorld> | undefined;
const shared = () => (opened ??= hasNowWorld('has-now-finish'));
after(async () => {
  await (await opened)?.close().catch(() => undefined);
});
const refusal = async (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );
const local = (label: string) => label.toLowerCase().replaceAll(' ', '_');
/** Actions of a hire without a step; the others are reviewed first. */
const PLAIN = ['drop', 'give_up', 'write_off', 'close'];
const press = (w: HasNowWorld, hire: string, action: string) =>
  PLAIN.includes(action) ? w.move(HIRE, hire, action) : w.step(hire, action);
/** Presses an action and does what every refusal says, until it is done. */
async function follow(w: HasNowWorld, hire: string, action: string) {
  const pressed: string[] = [];
  const refused = await refusal(press(w, hire, action));
  if (!refused) return [action];
  const said =
    /\. (?:Press (.+?) first|First press (.+?), in this order):/u.exec(
      refused.message,
    );
  assert.ok(said, refused.message);
  for (const next of (said[1] ?? said[2]!).split(', then ')) {
    await press(w, hire, local(next));
    pressed.push(local(next));
  }
  return pressed;
}

test('two ends that give back one of two units each: neither sends the person to the other', async () => {
  const w = await shared();
  for (const [action, gave, kept] of [
    ['end_with_loader', 0, 1],
    ['end_with_trailer', 1, 0],
  ] as const) {
    const units = [await w.trailer(), await w.trailer()];
    const hire = await w.hire(units[0], units[1]);
    await w.step(hire, 'start');
    await w.step(hire, 'add_trailer');
    assert.equal(await w.state(HIRE, hire), 'both_out');
    assert.deepEqual(
      await follow(w, hire, action),
      [action],
      'one end of the record names the other, and the other names it',
    );
    assert.equal(await w.state(HIRE, hire), 'closed');
    assert.deepEqual(holders(await w.now(TRAILER, units[gave]!)), []);
    // What nobody could give back stays said, on both pages.
    assert.deepEqual(holders(await w.now(TRAILER, units[kept]!)), [
      ['step', hire],
    ]);
    assert.match(await w.page(HIRE, hire), /source\.still_has">.*Loader \d+/u);
  }
});

test('an action that gives it back is named also where the end after it moves another record', async () => {
  const w = await shared();
  // Without a job nobody can say whether Close will go through (its step has
  // no record to move): Return can be pressed now, so it is named all the same.
  for (const named of [true, false]) {
    const unit = await w.trailer();
    const rental = await w.rental(unit, named);
    const act = async (action: string) =>
      w.confirm(RENTAL, action, await w.review(RENTAL, rental.id, action));
    await act('start');
    assert.equal(await w.state(TRAILER, unit), 'out');
    const refused = await refusal(w.move(RENTAL, rental.id, 'write_off'));
    assert.equal(
      await w.state(RENTAL, rental.id),
      'on_hire',
      'the rental ended in silence with its loader out, though Return is there',
    );
    assert.equal(
      refused?.message,
      'Write off cannot go ahead while this record still has what Start took. Press Return first: it gives it back. Nothing was changed.',
    );
    // Followed: the loader is home, and the job is done where there is one.
    await act('return');
    assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
    assert.equal(await w.state(TRAILER, unit), 'available');
    if (!named) continue;
    await act('close');
    assert.equal(await w.state(RENTAL, rental.id), 'closed');
    assert.equal(await w.state(JOB, rental.job), 'done');
  }
});

test('two units that come back one after the other: the order is said, and it can be followed', async () => {
  const w = await shared();
  const units = [await w.trailer(), await w.trailer()];
  const hire = await w.hire(units[0], units[1]);
  await w.step(hire, 'start');
  await w.step(hire, 'add_escort');
  assert.equal(
    (await refusal(w.move(HIRE, hire, 'give_up')))?.message,
    'Give up cannot go ahead while this record still has what Start and Add escort took. First press Unhitch, then Finish, in this order: together they give them back. Nothing was changed.',
  );
  assert.deepEqual(await follow(w, hire, 'give_up'), ['unhitch', 'finish']);
  assert.equal(await w.state(HIRE, hire), 'closed');
  for (const unit of units)
    assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
});

test('a unit that is archived since cannot be given back, so nobody is told to', async () => {
  const w = await shared();
  const [first, other] = [await w.trailer(), await w.trailer()];
  const hire = await booked(w, HIRE, 'Hire archived unit', first);
  await hire.handOver();
  await hire.act('start');
  await hire.exchange(other);
  await hire.giveBack();
  await w.archive(TRAILER, other);
  // The only action that gives it back cannot read it, and is not offered.
  await refusal(hire.act('end'));
  assert.equal(await w.state(HIRE, hire.id), 'on_hire');
  assert.equal(
    await refusal(w.move(HIRE, hire.id, 'drop')),
    null,
    'the record is told to give back a unit no action can read',
  );
  assert.equal(await w.state(HIRE, hire.id), 'dropped');
});

test('a forgotten clock stops nothing and is named; a fresh one stops the finish', async () => {
  const w = await shared();
  const { time } = w;
  const hire = await w.hire();
  const ago = (hours: number) =>
    new Date(Date.now() - hours * 3_600_000).toISOString();
  await time.clock(ago(11));
  const entry = await time.clockIn(time.ana, HIRE, hire);
  await time.clock(null);
  const refused = await refusal(w.move(HIRE, hire, 'close'));
  assert.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
  await w.admin.query(
    `ALTER TABLE platform.time_entry_heads DISABLE TRIGGER USER`,
  );
  await w.admin.query(
    `UPDATE platform.time_entry_heads SET started_at = started_at - interval '2 hours' WHERE entry_id = $1`,
    [String(entry.entryId)],
  );
  await w.admin.query(
    `ALTER TABLE platform.time_entry_heads ENABLE TRIGGER USER`,
  );
  assert.equal(
    await refusal(w.move(HIRE, hire, 'close')),
    null,
    'a clock its person forgot locks the hire',
  );
  assert.equal(await w.state(HIRE, hire), 'closed');
  assert.match(
    await w.page(HIRE, hire),
    /source\.still_has">.*Ana Ruiz worker.* is clocked in since [\d: -]+\. The clock was left running: the hours of this entry need correcting\./u,
  );
  await time.settle();
});

test('a unit its own design calls lost is not asked back', async () => {
  const w = await shared();
  const unit = await w.trailer();
  const hire = await booked(w, HIRE, 'Hire lost unit', unit);
  await hire.handOver();
  assert.equal(
    (await refusal(w.move(HIRE, hire.id, 'close')))?.code,
    'MODULE_MOVE_BOOKINGS_OPEN',
  );
  await w.move(TRAILER, unit, 'miss');
  assert.equal(
    await refusal(w.move(HIRE, hire.id, 'close')),
    null,
    'a lost unit has to be returned, which never happened, to close the hire',
  );
  // It is said to be out, never that it came back.
  assert.deepEqual(holders(await w.now(TRAILER, unit)), [['booking', hire.id]]);
});

/** Whether a statement of this database waits for a lock now. */
const waits = async (w: HasNowWorld) => {
  for (let n = 0; n < 200; n += 1) {
    const { rowCount } = await w.admin.query(
      `SELECT FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'
          AND wait_event <> 'advisory' AND usename = 'north_star_runtime'`,
    );
    if (rowCount) return true;
    await new Promise((done) => setTimeout(done, 25));
  }
  return false;
};

test('a clock that started first stops the close, also while its press is under way', async () => {
  const w = await shared();
  const { time } = w;
  const hire = await w.hire();
  const gate = await w.admin.connect();
  try {
    await gate.query('SELECT pg_advisory_lock(4242)');
    await gate.query('UPDATE public.time_test_clock SET gate=true');
    // It stands inside its transaction, the record already locked.
    const clocked = time.clockIn(time.ana, HIRE, hire);
    clocked.catch(() => undefined);
    for (let n = 0; n < 200; n += 1) {
      const { rowCount } = await gate.query(
        "SELECT FROM pg_stat_activity WHERE datname = current_database() AND wait_event = 'advisory'",
      );
      if (rowCount) break;
      await new Promise((done) => setTimeout(done, 25));
    }
    const closed = refusal(w.move(HIRE, hire, 'close'));
    assert.ok(await waits(w), 'the close did not wait for the clock');
    await gate.query('SELECT pg_advisory_unlock(4242)');
    await clocked;
    const refused = await closed;
    assert.equal(
      await w.state(HIRE, hire),
      'open',
      'the hire closed although the clock had started first',
    );
    assert.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
  } finally {
    await gate.query('SELECT pg_advisory_unlock_all()');
    await gate.query('UPDATE public.time_test_clock SET gate=false');
    gate.release();
  }
  await time.settle();
});

test('a line and its record pressed at one moment: no deadlock, and a line’s unit out stops the close', async () => {
  const w = await shared();
  const lineOf = async (hire: string) => {
    const unit = await w.trailer();
    return booked(w, LINE, 'Line', unit, false, {}, await w.line(hire));
  };
  const known = await w.hire();
  const line = await lineOf(known);
  await line.handOver();
  assert.equal(
    (await refusal(w.move(HIRE, known, 'close')))?.code,
    'MODULE_MOVE_BOOKINGS_OPEN',
    'the hire closed while a unit of its line is out',
  );
  await line.giveBack();
  await w.move(HIRE, known, 'close');
  for (let round = 0; round < 6; round += 1) {
    const hire = await w.hire();
    const both = await lineOf(hire);
    if (round % 2) await both.handOver();
    const answers = await pressedTogether('line and header', () => [
      refusal(round % 2 ? both.giveBack() : both.handOver()),
      refusal(w.move(HIRE, hire, 'close')),
    ]);
    for (const answer of answers)
      assert.doesNotMatch(String(answer), /deadlock/iu);
    const [, closed] = answers;
    if (closed)
      assert.equal(closed.code, 'MODULE_MOVE_BOOKINGS_OPEN', String(closed));
    assert.equal(await w.state(HIRE, hire), closed ? 'open' : 'closed');
  }
});
