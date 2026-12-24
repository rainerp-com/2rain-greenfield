// postgres-suite: postgres-329 (estimate 294 s)
/**
 * BOOKING-EDGES-1 (N3, N7) on the record page's own Hold: the hours start from
 * the order's dates and are compared when they differ, before and after the
 * booking; and the list of units says which are not free for those hours, why,
 * and by whom only to a person who may read that record.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';
import pg from 'pg';

import { NS } from '../agent/agent-world.js';
import { edgesWorld, pageOf } from '../helpers/booking-edges-world.js';

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () => (opened ??= edgesWorld('booking-edges-hold'));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const DAY = 86_400_000;
const at = (days: number, time = '09:00') =>
  `${new Date(Date.now() + days * DAY).toISOString().slice(0, 10)}T${time}`;
const shown = (civil: string) => civil.replace('T', ' ');
const WHEN = `${NS}:input.custom_rental_orders_unit_hold_when`;
const WHICH = `${NS}:input.custom_rental_orders_unit_hold_resource`;
const hours = (start: string, end: string, unit = '') => ({
  taskStage: 'prepare',
  [`${WHEN}:start`]: start,
  [`${WHEN}:end`]: end,
  [WHICH]: unit,
});
const refusal = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => error as Error,
  );

test('Hold starts from the order’s dates; other hours are compared; a booked date is not changed beside its booking', async () => {
  const w = await shared();
  const make = await w.setting('D1');
  const unit = (await make.unit('Loader D1')).recordId;
  const [starts, ends] = [at(10), at(12)];
  const rental = await w.agreedRental(make, 'Rental D1', starts, ends);
  const page = pageOf(w.world, w.TYPES.rental, rental);
  const form = await page.post('unit_hold');
  assert.match(form, new RegExp(`:start" value="${starts}"`, 'u'), form);
  assert.match(form, new RegExp(`:end" value="${ends}"`, 'u'));

  // The order's own hours: nothing to compare.
  const same = await page.post('unit_hold', hours(starts, ends, unit));
  assert.match(same, /data-task-prepared/u, same);
  assert.doesNotMatch(same, /data-task-period-differs/u);
  // Other hours: both are shown before anything is held.
  const later = at(13);
  const other = await page.post('unit_hold', hours(starts, later, unit));
  assert.ok(
    other.includes(
      `This Rental orders says ${shown(starts)} to ${shown(ends)}. You chose ${shown(starts)} to ${shown(later)}.`,
    ),
    `the review did not compare the hours: ${other}`,
  );

  await w.book(rental, unit, starts, ends);
  assert.doesNotMatch(await page.actions(), /data-booking-notice="period"/u);
  // HIRE-RIGHT-1: the order's dates are the booking's now: neither is changed
  // to another time, and the refusal says the way out.
  for (const [local, side, value] of [
    ['ends_at', 'end', later],
    ['starts_at', 'start', later],
  ] as const) {
    const kept = await refusal(w.setDate(rental, local, value));
    assert.equal((kept as { code?: string }).code, 'MODULE_BOOKED_DATE_KEPT');
    assert.match(
      kept!.message,
      new RegExp(
        `is also the ${side} of this record's booking \\(Fleet unit\\).*cancel the booking, change the dates here and hold Fleet unit again\\.`,
        'u',
      ),
    );
  }
  assert.doesNotMatch(await page.actions(), /data-booking-notice="period"/u);
  const [booked] = await bookings(w, rental);
  assert.deepEqual(
    [booked!.start, booked!.end, booked!.state],
    [starts, ends, 'confirmed'],
    'the booking moved by itself',
  );
  // Other hours were chosen when it was held: the page shows both, and the
  // order's date may still be put to what is booked, and to nothing else.
  const other2 = (await make.unit('Loader D1b')).recordId;
  const second = await w.agreedRental(make, 'Rental D1b', starts, ends);
  await w.book(second, other2, starts, later);
  const said = await pageOf(w.world, w.TYPES.rental, second).actions();
  assert.ok(
    said.includes(
      `Fleet unit is booked for ${shown(starts)} to ${shown(later)}, but this Rental orders says ${shown(starts)} to ${shown(ends)}. The booking was not moved.`,
    ),
    `the page did not say the dates differ: ${said}`,
  );
  assert.ok(await refusal(w.setDate(second, 'ends_at', at(14))));
  await w.setDate(second, 'ends_at', later);
  assert.doesNotMatch(
    await pageOf(w.world, w.TYPES.rental, second).actions(),
    /data-booking-notice="period"/u,
  );
});

test('the list says which units are not free for the hours, and why', async () => {
  const w = await shared();
  const make = await w.setting('D2');
  const [free, taken, repair] = [
    (await make.unit('Loader D2 free')).recordId,
    (await make.unit('Loader D2 taken')).recordId,
    (await make.unit('Loader D2 repair')).recordId,
  ];
  const [starts, ends] = [at(20), at(22)];
  const first = await w.agreedRental(make, 'Rental D2 first', starts, ends);
  await w.book(first, taken, starts, ends);
  await w.move(w.TYPES.unit, repair, 'send_to_repair');
  const second = await w.agreedRental(make, 'Rental D2 second', starts, ends);
  const page = pageOf(w.world, w.TYPES.rental, second);
  const option = (html: string, id: string) =>
    new RegExp(`<option value="${id}"[^>]*>([^<]*)</option>`, 'u').exec(
      html,
    )?.[1];
  const form = await page.post('unit_hold');
  assert.equal(option(form, free), 'Loader D2 free');
  assert.equal(
    option(form, repair),
    'Loader D2 repair (not available: In repair now)',
    'a unit in repair was offered as free',
  );
  assert.equal(
    option(form, taken),
    `Loader D2 taken (not available: booked ${shown(starts)} to ${shown(ends)} by Rental orders Rental D2 first)`,
    'a taken unit was offered as free',
  );
  // Free again on other days; the unit in repair is not.
  const moved = await page.post('unit_hold', hours(at(30), at(31)));
  assert.equal(option(moved, taken), 'Loader D2 taken');
  assert.match(option(moved, repair)!, /not available/u);
  // Chosen all the same: the review says so, and Confirm is refused.
  const chosen = await page.post('unit_hold', hours(starts, ends, repair));
  assert.match(chosen, /Loader D2 repair is not available: In repair now\./u);
  const confirmed = await page.post('unit_hold', {
    taskStage: 'confirm',
    preparedId: /name="preparedId" value="([^"]+)"/u.exec(chosen)![1]!,
  });
  assert.match(confirmed, /is marked unavailable and cannot be booked\./u);
  const refused = await refusal(w.book(second, repair, starts, ends));
  assert.match(String(refused), /booking\.resourceBlocked/u);
});

/** What the order's booking is, as stored. */
async function bookings(
  w: Awaited<ReturnType<typeof edgesWorld>>,
  ownerId: string,
) {
  const admin = new pg.Pool({ connectionString: w.world.databaseUrl });
  try {
    return (
      await admin.query<{ start: string; end: string; state: string }>(
        `SELECT c.entered_interval->>'start' AS start, c.entered_interval->>'end' AS end, c.state
           FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING (owner_key)
          WHERE o.record_id=$1`,
        [ownerId],
      )
    ).rows;
  } finally {
    await admin.end();
  }
}
