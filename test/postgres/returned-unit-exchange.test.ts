// postgres-suite: postgres-296 (estimate 170 s)
/**
 * GREEN-TAG-1 (review round 3) with UNIT-EXCHANGE-1: the unit that comes back
 * in an exchange gets its check in the same transaction, about that unit and
 * not the one the record signed for; and a record's own action after an
 * exchange opens its check about the unit it has now, which takes it over. The
 * same with a role that moves stock and with one that does not.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { NS } from '../agent/agent-world.js';
import { bookedOut, booked, holds } from '../helpers/booking-edges-exchange.js';
import {
  BOOKS,
  HIRES,
  loaders,
  type Hire,
} from '../helpers/booking-edges-hires.js';
import { edgesRelease, edgesWorld } from '../helpers/booking-edges-world.js';
import { onPoolOfOne } from '../helpers/pool-of-one.js';
import {
  CHECKS,
  LABELS,
  linkOf,
  withChecks,
} from '../helpers/returned-unit-exchange.js';

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld('returned-unit-exchange', edgesRelease(withChecks())));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
type Edges = Awaited<ReturnType<typeof edgesWorld>>;
const stocked = (type: Hire) => type === HIRES[0];
const said = (run: Promise<unknown>) =>
  run.then(
    () => null,
    (error: unknown) => (error as Error).message,
  );
const checksOf = async (w: Edges, type: Hire, name: string) =>
  (await w.world.list(`${NS}:query.${CHECKS[type]}_list`)).filter(
    (row) => row.values[`${NS}:field.${CHECKS[type]}_name`] === name,
  );

for (const type of HIRES)
  test(`the unit that comes back in an exchange gets its check, and the record ends with a check of the one it has (${stocked(type) ? 'stock moves too' : 'no stock'})`, async () => {
    const w = await shared();
    const code = stocked(type) ? 'R' : 'Q';
    const UNIT = BOOKS[type];
    const CHECK = CHECKS[type];
    const [first, second, third] = (await loaders(w, type, code, 3)) as [
      string,
      string,
      string,
    ];
    const hire = await booked(w, type, `Hire ${code}`, third, stocked(type));
    // Before the hand-over nothing comes back, so nothing is checked.
    assert.equal(
      await hire.exchangeTwice(first),
      null,
      'a check was opened for a unit that was never out',
    );
    assert.equal((await checksOf(w, type, `Hire ${code}`)).length, 0);
    await hire.handOver();
    await hire.act('start');
    assert.equal(await w.state(UNIT, first), 'out');

    const check = await onPoolOfOne('an exchange that opens a check', () =>
      hire.exchangeTwice(second),
    );
    assert.ok(check, 'the unit came back without a check');
    assert.equal((await checksOf(w, type, `Hire ${code}`)).length, 1);
    assert.equal(await w.state(CHECK, check), 'checking');
    assert.deepEqual(
      [await w.state(UNIT, first), await w.state(UNIT, second)],
      ['awaiting_check', 'out'],
    );
    const now = async (unit: string) =>
      (await holds(w, unit)).filter((r) => !r.until).map((r) => r.holder);
    assert.deepEqual(
      [await now(first), await now(second)],
      [[check], [hire.id]],
    );
    // One hire has it in two ways, by the exchange and by the hand-over; the
    // one that came back is nobody's by a booking.
    assert.deepEqual(
      [await bookedOut(w, first), await bookedOut(w, second)],
      [[], [hire.id]],
    );
    assert.match(
      (await said(w.move(UNIT, first, 'checked'))) ?? 'free',
      new RegExp(`${LABELS[type]} Hire ${code} still holds it`, 'u'),
    );
    const press = async (of: string, record: string, action: string) =>
      w.confirm(of, action, await w.review(of, record, action));
    await press(CHECK, check, 'pass');
    assert.equal(await w.state(UNIT, first), 'available');

    // The hire still names the unit it signed for; it ends with the other.
    const kind = stocked(type) ? 'Fleet units' : 'Trailers';
    assert.deepEqual(await w.warnings(type, hire.id, 'end'), [
      `The ${LABELS[type]} record it opens then has ${kind} Loader ${code}2, and this record no longer has it.`,
    ]);
    const reviewed = await w.review(type, hire.id, 'end');
    const last = (await w.confirm(type, 'end', reviewed)).opened!.recordId;
    assert.equal(await w.state(UNIT, second), 'awaiting_check');
    assert.deepEqual(await now(second), [last]);
    // Each unit that came back has one check in the database, not two.
    assert.deepEqual(
      (await checksOf(w, type, `Hire ${code}`))
        .map((row) => row.recordId)
        .sort(),
      [check, last].sort(),
    );
    assert.deepEqual(
      [
        await linkOf(w, CHECK, check, 'loader'),
        await linkOf(w, CHECK, last, 'loader'),
      ],
      [first, second],
    );
    // It counts only while the check's own link names that very unit.
    assert.match(
      (await said(w.move(UNIT, second, 'checked'))) ?? 'free',
      new RegExp(`${LABELS[type]} Hire ${code} still holds it`, 'u'),
      'the check is about the unit the record signed for',
    );
    const [was, is] = (await holds(w, second)).slice(-2);
    assert.deepEqual([was!.holder, is!.source], [hire.id, 'opened']);
    assert.equal(was!.until, is!.from, 'the unit was nobody’s for a moment');
    // Written off without a step of its own: the unit is brought back by hand.
    await w.move(CHECK, last, 'write_off');
    assert.deepEqual(await now(second), []);
    assert.equal(await said(w.move(UNIT, second, 'checked')), null);
    assert.equal(await w.state(UNIT, second), 'available');
  });
