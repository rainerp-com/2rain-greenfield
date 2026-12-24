// postgres-suite: postgres-284 (estimate 150 s)
/**
 * GREEN-TAG-1 (review round 4): after an exchange the booking is over, or the
 * record books the first unit again, and only then its own action brings the
 * unit in. The check it opens is about the unit the record had until that very
 * press, in the warning, on the check's own link and in who has the unit.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';
import pg from 'pg';

import { booked, holds } from '../helpers/booking-edges-exchange.js';
import { BOOKS, HIRES, loaders } from '../helpers/booking-edges-hires.js';
import { edgesRelease, edgesWorld } from '../helpers/booking-edges-world.js';
import {
  CHECKS,
  checksAbout,
  LABELS,
  linkOf,
  withChecks,
} from '../helpers/returned-unit-exchange.js';

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld('returned-unit-over', edgesRelease(withChecks())));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;
type Rent = Awaited<ReturnType<typeof booked>>;

/** Nothing in Customize marks a no-show yet; the engine's own state is set. */
async function markNoShow(w: Edges, bookingId: string) {
  const admin = new pg.Client({ connectionString: w.world.databaseUrl });
  await admin.connect();
  try {
    await admin.query('BEGIN');
    await admin.query("SET LOCAL session_replication_role = 'replica'");
    const { rowCount } = await admin.query(
      "UPDATE platform.booking_commitments SET state='noShow' WHERE booking_id=$1 AND state='confirmed'",
      [bookingId],
    );
    assert.equal(rowCount, 1);
    await admin.query('COMMIT');
  } finally {
    await admin.end();
  }
}

for (const [code, type, why, over] of [
  [
    'V',
    HIRES[1],
    'the booking is cancelled, the first unit still out',
    (_w: Edges, rent: Rent) => rent.cancel(),
  ],
  [
    'W',
    HIRES[0],
    'the booking is cancelled, the units are stock',
    (_w: Edges, rent: Rent) => rent.cancel(),
  ],
  [
    'X',
    HIRES[1],
    'the booking is marked as a no-show',
    (w: Edges, rent: Rent) => markNoShow(w, rent.bookingId()),
  ],
  [
    'Y',
    HIRES[1],
    'the first unit is booked again before the record ends',
    async (_w: Edges, rent: Rent, first: string) => {
      await rent.giveBack();
      await rent.bookAgain(first);
    },
  ],
] as const)
  test(`after an exchange the check is about the unit the record had: ${why}`, async () => {
    const w = await shared();
    const UNIT = BOOKS[type];
    const CHECK = CHECKS[type];
    const [first, second] = (await loaders(w, type, code)) as [string, string];
    const rent = await booked(
      w,
      type,
      `Hire ${code}`,
      first,
      type === HIRES[0],
    );
    // Booked again, the first one has to be back and checked before.
    const handedOver = code === 'Y';
    if (handedOver) await rent.handOver();
    await rent.act('start');
    const checked = await rent.exchangeTwice(second);
    assert.equal(checked !== null, handedOver);
    if (checked)
      await w.confirm(CHECK, 'pass', await w.review(CHECK, checked, 'pass'));
    await over(w, rent, first);
    const now = async (unit: string) =>
      (await holds(w, unit)).filter((r) => !r.until).map((r) => r.holder);
    assert.deepEqual([await now(first), await now(second)], [[], [rent.id]]);
    const stood = await w.state(UNIT, first);

    const kind = type === HIRES[0] ? 'Fleet units' : 'Trailers';
    assert.deepEqual(await w.warnings(type, rent.id, 'end'), [
      `The ${LABELS[type]} record it opens then has ${kind} Loader ${code}2, and this record no longer has it.`,
    ]);
    const reviewed = await w.review(type, rent.id, 'end');
    // The confirmation arrives twice: one unit back, one check of it.
    const key = randomUUID();
    const check = (await w.confirm(type, 'end', reviewed, key)).opened!
      .recordId;
    const again = await w.confirm(type, 'end', reviewed, key).then(
      ({ opened: made }) => made?.recordId ?? 'no check',
      (error: unknown) => String(error),
    );
    assert.deepEqual(
      await checksAbout(w, CHECK, second),
      [check],
      'one unit came back and has two checks',
    );
    assert.equal(again, check, 'the second arrival is not the first one again');
    assert.deepEqual(
      await checksAbout(w, CHECK, first),
      checked ? [checked] : [],
    );
    assert.equal(await w.state(UNIT, second), 'awaiting_check');
    const names = await linkOf(w, CHECK, check, 'loader');
    assert.deepEqual(
      { names, first: await now(first), second: await now(second) },
      { names: second, first: [], second: [check] },
      'the check is about the unit the record gave away',
    );
    const [was, is] = (await holds(w, second)).slice(-2);
    assert.deepEqual([was!.holder, is!.source], [rent.id, 'opened']);
    assert.equal(was!.until, is!.from, 'the unit was nobody’s for a moment');
    assert.equal(await w.state(UNIT, first), stood);
    assert.match(
      await w.move(UNIT, second, 'checked').then(
        () => 'free',
        (error: unknown) => (error as Error).message,
      ),
      new RegExp(`${LABELS[type]} Hire ${code} still holds it`, 'u'),
    );
    // Written off without a step of its own, it lets go of that same one.
    await w.move(CHECK, check, 'write_off');
    assert.deepEqual(await now(second), []);
    await w.move(UNIT, second, 'checked');
    assert.equal(await w.state(UNIT, second), 'available');
  });
