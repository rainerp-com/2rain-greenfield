// postgres-suite: postgres-484 (estimate 273 s)
/**
 * HAS-NOW-1 on PostgreSQL: one place says who has what now, whichever block
 * handed it over, and a record does not finish while it still has something a
 * person can give back.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test, { after } from 'node:test';

import { booked } from '../helpers/booking-edges-exchange.js';
import {
  HIRE,
  hasNowWorld,
  holders,
  TRAILER,
  type HasNowWorld,
} from '../helpers/has-now-world.js';
import { pressedTogether } from '../helpers/pool-of-one.js';

let opened: Promise<HasNowWorld> | undefined;
const shared = () => (opened ??= hasNowWorld('has-now'));
after(async () => {
  await (await opened)?.close().catch(() => undefined);
});
const NOBODY = { who: [], has: [], waiting: 0, zone: 'America/Edmonton' };
const refusal = async (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error & { code?: string },
  );

test('a booking hands over and takes back: one answer, since when, until when, and who waits', async () => {
  const w = await shared();
  const unit = await w.trailer();
  assert.deepEqual(await w.now(TRAILER, unit), NOBODY);
  const hire = await booked(w, HIRE, 'Hire booked', unit);
  assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
  assert.equal((await w.now(TRAILER, unit)).waiting, 1);
  await hire.handOver();
  const out = await w.now(TRAILER, unit);
  assert.deepEqual(
    holders(out),
    [['booking', hire.id]],
    'the hand-over is not in the one answer',
  );
  const engine = await w.admin.query<{ since: string; until: string }>(
    `SELECT u.effective_start AS since, upper(f.agreed_interval) AS until
       FROM platform.booking_commitments f JOIN platform.booking_use_revisions u USING (tenant_id, environment_id, booking_id)
       JOIN platform.booking_resources d ON d.resource_key = f.resource_key
      WHERE d.record_id = $1 AND f.state = 'inUse' AND u.evidence_kind = 'use'`,
    [unit],
  );
  const at = (value: string | undefined) => new Date(value!).getTime();
  assert.equal(at(out.who[0]!.since), at(engine.rows[0]!.since));
  assert.equal(at(out.who[0]!.until), at(engine.rows[0]!.until));
  // The holder's side of the same row, and nobody else in line.
  assert.deepEqual((await w.now(HIRE, hire.id)).has, out.who);
  assert.equal(out.waiting, 0);
  await hire.giveBack();
  assert.deepEqual(await w.now(TRAILER, unit), NOBODY);
});

test('given back by one block it is not free while another block still has it', async () => {
  const w = await shared();
  const unit = await w.trailer();
  const hire = await booked(w, HIRE, 'Hire both', unit);
  await hire.handOver();
  await hire.act('start');
  assert.deepEqual(
    holders(await w.now(TRAILER, unit)),
    [
      ['booking', hire.id],
      ['step', hire.id],
    ],
    'what one of the two blocks handed over is missing from the one answer',
  );
  await hire.giveBack();
  assert.deepEqual(
    holders(await w.now(TRAILER, unit)),
    [['step', hire.id]],
    'the unit reads as free while the hire still has it',
  );
  assert.equal(await w.state(TRAILER, unit), 'out');
  await hire.act('end');
  assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
  assert.equal(await w.state(TRAILER, unit), 'available');
});

test('an exchange passes it on in both blocks at once', async () => {
  const w = await shared();
  const [first, other] = [await w.trailer(), await w.trailer()];
  const hire = await booked(w, HIRE, 'Hire exchanged', first);
  await hire.handOver();
  await hire.act('start');
  await hire.exchange(other);
  assert.deepEqual(holders(await w.now(TRAILER, first)), []);
  assert.deepEqual(
    holders(await w.now(TRAILER, other)).sort(),
    [
      ['booking', hire.id],
      ['exchange', hire.id],
    ],
    'the unit that went out is not the one the hire has',
  );
  await hire.giveBack();
  await hire.act('end');
  assert.deepEqual(holders(await w.now(TRAILER, other)), []);
});

test('a hire with its unit handed over does not close; returned, it does', async () => {
  const w = await shared();
  const unit = await w.trailer();
  const hire = await booked(w, HIRE, 'Hire closing', unit);
  // Booked and not handed over: it has nothing, so it may close as before.
  await hire.handOver();
  const refused = await refusal(w.move(HIRE, hire.id, 'close'));
  assert.equal(
    await w.state(HIRE, hire.id),
    'open',
    'the hire closed while its unit is out',
  );
  assert.equal(refused?.code, 'MODULE_MOVE_BOOKINGS_OPEN', String(refused));
  assert.match(
    refused.message,
    /^Close cannot go ahead while this record has an open booking: Loader \(in use\)\. Cancel or return the booking first/u,
  );
  await hire.giveBack();
  await w.move(HIRE, hire.id, 'close');
  assert.equal(await w.state(HIRE, hire.id), 'closed');

  // Ended by the action whose own step brings this unit back: not refused, and
  // the unit is not free before its booking is returned too.
  const next = await booked(w, HIRE, 'Hire ending', unit);
  await next.handOver();
  await next.act('start');
  await next.act('end');
  assert.equal(await w.state(HIRE, next.id), 'closed');
  assert.deepEqual(holders(await w.now(TRAILER, unit)), [['booking', next.id]]);
  await next.giveBack();
  assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
});

test('a hire with a running clock does not close or get called off; clocked out, it does', async () => {
  const w = await shared();
  const [hire, other] = [await w.hire(), await w.hire()];
  const { time } = w;
  const entry = await time.clockIn(time.ana, HIRE, hire);
  const { has } = await w.now(HIRE, hire);
  assert.deepEqual(
    has.map((one) => [one.source, one.held.recordId, one.canEnd]),
    [['clock', time.ana.worker, true]],
    'the running clock is not in the one answer',
  );
  // And from the person's side: which record has them now.
  const { party } = { party: 'party' };
  assert.deepEqual(holders(await w.now(party, time.ana.worker)), [
    ['clock', hire],
  ]);
  for (const action of ['close', 'call_off']) {
    const refused = await refusal(w.move(HIRE, hire, action));
    assert.equal(
      await w.state(HIRE, hire),
      'open',
      'the hire finished while a clock runs on it',
    );
    assert.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
    assert.match(
      refused.message,
      /cannot go ahead while someone is still clocked in on this record\. That person presses Clock out first/u,
    );
  }
  await time.clockOut(time.ana, HIRE, hire, String(entry.entryId), 1);
  assert.deepEqual((await w.now(HIRE, hire)).has, []);
  await w.move(HIRE, hire, 'close');
  assert.equal(await w.state(HIRE, hire), 'closed');

  // A person whose account was closed can never stop the clock: no lock-out.
  await time.clockIn(time.ben, HIRE, other);
  const account = (status: string) =>
    w.admin.query(
      'UPDATE platform.staff_accounts SET status=$1 WHERE principal_id=$2',
      [status, time.ben.principal],
    );
  await account('inactive');
  assert.equal(
    await refusal(w.move(HIRE, other, 'close')),
    null,
    'a clock nobody can stop locks the hire for good',
  );
  await account('active');
  await time.settle();
});

test('what a step took is given back first where an action does it; where none does, the record still finishes', async () => {
  const w = await shared();
  const unit = await w.trailer();
  const hire = await w.hire(unit);
  await w.step(hire, 'start');
  const refused = await refusal(w.move(HIRE, hire, 'drop'));
  assert.equal(
    await w.state(HIRE, hire),
    'on_hire',
    'the hire ended and kept the unit',
  );
  assert.equal(refused?.code, 'MODULE_RECORD_STILL_HAS', String(refused));
  assert.equal(
    refused.message,
    'Drop cannot go ahead while this record still has what Start took. Press End first: it gives it back. Nothing was changed.',
  );
  await w.step(hire, 'end');
  assert.equal(await w.state(HIRE, hire), 'closed');
  assert.deepEqual(holders(await w.now(TRAILER, unit)), []);

  const lent = await w.hire(unit);
  await w.step(lent, 'lend');
  assert.deepEqual(holders(await w.now(TRAILER, unit)), [['step', lent]]);
  assert.equal(
    await refusal(w.move(HIRE, lent, 'write_off')),
    null,
    'a record no action of which gives back can never finish',
  );
});

test('a write that is rolled back leaves no hold', async () => {
  const w = await shared();
  const unit = await w.trailer();
  const hire = await booked(w, HIRE, 'Hire undone', unit);
  const client = await w.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE platform.booking_commitments f SET state='inUse', out_quantity=1
         FROM platform.booking_resources d WHERE d.resource_key=f.resource_key AND d.record_id=$1`,
      [unit],
    );
    const seen = await client.query(
      "SELECT FROM platform.record_holds WHERE held_id=$1 AND source='booking' AND let_go_at IS NULL",
      [unit],
    );
    assert.equal(seen.rowCount, 1, 'the hand-over wrote no hold');
  } finally {
    await client.query('ROLLBACK');
    client.release();
  }
  assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
  await hire.cancel();
});

test('what was out before the migration is read; a step it cannot know stays unknown', async () => {
  const w = await shared();
  const unit = await w.trailer();
  const hire = await booked(w, HIRE, 'Hire older', unit);
  await hire.handOver();
  const before = await w.now(TRAILER, unit);
  await w.admin.query('DELETE FROM platform.record_holds WHERE held_id=$1', [
    unit,
  ]);
  assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
  // The migration's own statement, as it stands in the file.
  const sql = readFileSync('db/migrations/0269_record_has_now.sql', 'utf8');
  const fill =
    /^INSERT INTO platform\.record_holds [\s\S]*?^ON CONFLICT DO NOTHING;$/mu.exec(
      sql,
    );
  assert.ok(fill, 'the migration fills nothing in');
  await w.admin.query(fill[0]);
  await w.admin.query(fill[0]);
  assert.deepEqual(await w.now(TRAILER, unit), before);
  // A row nobody closed, as an older program could leave one: the booking says
  // it is over, so the unit is free.
  const heed = (what: 'ENABLE' | 'DISABLE') =>
    w.admin.query(
      `ALTER TABLE platform.booking_commitments ${what} TRIGGER record_hold_booking`,
    );
  await heed('DISABLE');
  try {
    await hire.giveBack();
  } finally {
    await heed('ENABLE');
  }
  assert.deepEqual(
    holders(await w.now(TRAILER, unit)),
    [],
    'a row whose booking is over still holds the unit',
  );
});

test('an archived hire lets go of what its step took, and never stops a clock', async () => {
  const w = await shared();
  const { time } = w;
  const unit = await w.trailer();
  const hire = await w.hire(unit);
  await w.step(hire, 'lend');
  const entry = await time.clockIn(time.ana, HIRE, hire);
  const held = holders(await w.now(TRAILER, unit));
  const archive = async () =>
    w.world.invoke(`${HIRE}_archive`, {
      recordId: hire,
      expectedRevision: (await w.world.read(HIRE, hire)).revision,
    });
  // WORDS-PLAIN: while somebody is clocked in on it, it is not put away.
  await assert.rejects(
    archive(),
    /^ModuleRuntimeInterpreterError: Ana Ruiz is still clocked in on this record\./u,
  );
  assert.deepEqual(holders(await w.now(TRAILER, unit)), held);
  assert.notDeepEqual(held, [], 'its step took nothing');
  assert.deepEqual(
    holders(await w.now('party', time.ana.worker)),
    [['clock', hire]],
    'a refused archive ended the clock',
  );
  await time.clockOut(time.ana, HIRE, hire, String(entry.entryId), 1);
  assert.deepEqual(holders(await w.now('party', time.ana.worker)), []);
  await archive();
  assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
});

test('the pages say who has it; somebody who may not see the bookings learns only that it is held', async () => {
  const w = await shared();
  const unit = await w.trailer();
  const hire = await booked(w, HIRE, 'Hire on the page', unit);
  assert.doesNotMatch(await w.page(TRAILER, unit), /custody:source\.who_has/u);
  await hire.handOver();
  const when = String.raw`\d{4}-\d\d-\d\d \d\d:\d\d`;
  assert.match(
    await w.page(TRAILER, unit),
    new RegExp(
      `<h2>Who has it now</h2><div data-known="northstar\\.custody:source\\.who_has"><p[^>]*><a href="[^"]*${hire.id}[^"]*">Hire on the page</a> has it since ${when}, until it is given back \\(agreed until ${when}\\)\\.</p></div></section>`,
      'u',
    ),
  );
  assert.match(
    await w.page(HIRE, hire.id),
    /<h2>What this record has now<\/h2><div data-known="northstar\.custody:source\.still_has"><p[^>]*><a [^>]*>Loader \d+<\/a> since /u,
  );
  await w.without(`${HIRE}_bookings`, async () => {
    const page = await w.page(TRAILER, unit);
    const said = /<h2>Who has it now<\/h2>.*?<\/section>/u
      .exec(page)?.[0]
      .replaceAll(/<[^>]*>/gu, ' ')
      .replaceAll(/\s+/gu, ' ')
      .trim();
    assert.equal(
      said,
      'Who has it now A record that is not shown to you has it.',
      'a person who may not see the bookings is told who has the unit',
    );
  });
  await hire.giveBack();
});

test('two people take one unit at one moment: exactly one gets it', async () => {
  const w = await shared();
  for (let round = 0; round < 3; round += 1) {
    const unit = await w.trailer();
    const answers = await pressedTogether('two hires on one unit', () =>
      [1, 2].map(async (n) => {
        try {
          const hire = await booked(w, HIRE, `Hire race ${String(n)}`, unit);
          await hire.handOver();
          return hire;
        } catch {
          return null;
        }
      }),
    );
    const got = answers.filter((one) => one !== null);
    assert.equal(got.length, 1, 'two hires got one unit, or none did');
    assert.deepEqual(holders(await w.now(TRAILER, unit)), [
      ['booking', got[0]!.id],
    ]);
    await got[0]!.giveBack();
  }
});

test('closing against clocking in, and giving back against ending, pressed at one moment: no deadlock, and it all ends', async () => {
  const w = await shared();
  const { time } = w;
  for (let round = 0; round < 4; round += 1) {
    const hire = await w.hire();
    const [closed, clocked] = await pressedTogether(
      'close and clock in',
      () => [
        refusal(w.move(HIRE, hire, 'close')),
        refusal(time.clockIn(time.ana, HIRE, hire)),
      ],
    );
    for (const answer of [closed, clocked])
      assert.doesNotMatch(String(answer), /deadlock/iu);
    if (closed !== null)
      assert.equal(closed!.code, 'MODULE_RECORD_STILL_HAS', String(closed));
    await time.settle();
    const unit = await w.trailer();
    const rent = await booked(w, HIRE, `Hire twice ${String(round)}`, unit);
    await rent.handOver();
    await rent.act('start');
    const answers = await pressedTogether('return and end', () => [
      refusal(rent.giveBack()),
      refusal(rent.act('end')),
    ]);
    for (const answer of answers)
      assert.doesNotMatch(String(answer), /deadlock/iu);
    if ((await w.now(TRAILER, unit)).who.some((o) => o.source === 'booking'))
      await rent.giveBack();
    if ((await w.state(HIRE, rent.id)) === 'on_hire') await rent.act('end');
    assert.deepEqual(holders(await w.now(TRAILER, unit)), []);
    assert.equal(await w.state(HIRE, rent.id), 'closed');
  }
});
