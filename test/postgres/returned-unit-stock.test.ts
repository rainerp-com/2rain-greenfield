// postgres-suite: postgres-249 (estimate 200 s)
/**
 * GREEN-TAG-1: the returned-unit company with its units in stock, as its
 * owner designed it, without a browser. A return whose check is refused takes
 * its stock movement back with it; the assistant names the movement before the
 * yes; and it asks for no second connection while it holds one.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after } from 'node:test';

import { edgesRelease, op } from '../helpers/booking-edges-world.js';
import { composeReturnedUnit } from '../helpers/returned-unit-setup.js';
import { onPoolOfOne, pressedTogether } from '../helpers/pool-of-one.js';
import { stockedRental } from '../helpers/returned-unit-stocked.js';
import { returnedUnitWorld } from '../helpers/returned-unit-world.js';

let opened: ReturnType<typeof returnedUnitWorld> | undefined;
const shared = () =>
  (opened ??= returnedUnitWorld(
    'returned-unit-stock',
    edgesRelease([], undefined, undefined, composeReturnedUnit()),
  ));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});

/** A stocked unit of a kind with two questions, out with a customer. */
const out = async (code: string, from = 10) =>
  stockedRental(await shared(), code, from);

test('a return whose check is refused leaves the unit out, in the booking and in stock', async () => {
  const { w, make, unit, name, stock, away, later, rental, booking } =
    await out('K1');
  const { CHECK, TYPES } = w;
  for (const permission of [
    `${CHECK}_create`,
    `${CHECK}_lines_create`,
    `${CHECK}_action_start_check`,
  ]) {
    const refused = await w.without(permission, () =>
      later(() => w.press(rental, 'return', booking)).then(
        () => 'recorded',
        (error: unknown) => (error as Error).message,
      ),
    );
    assert.match(refused, /^Return Fleet unit was not recorded, because /u);
    assert.deepEqual(
      await stock(),
      away,
      'the stock came back although the return was refused',
    );
    assert.equal(await w.state(TYPES.unit, unit), 'available');
    assert.equal((await w.named(CHECK, name)).length, 0);
  }
  assert.ok((await later(() => w.press(rental, 'return', booking))).opened);
  assert.deepEqual(await stock(), { [make.place]: 1 });
});

test('the assistant names what moves in stock before the yes, and moves it once', async () => {
  const { w, make, unit, name, stock, later, rental } = await out('K2');
  const { CHECK, TYPES } = w;
  const plan = await w.asked(
    TYPES.rental,
    rental,
    op(`${TYPES.rental}_unit_return`),
  );
  assert.match(
    plan.shown[0]?.steps[0]?.effect ?? JSON.stringify(plan.plan),
    /^returns Loader K2; 1 EA of Item SKU-K2 moves from Place OUT-K2 to Place IN-K2 in stock\. The same confirmation also opens one unit checks record, with its lines\./u,
  );
  const done = await later(plan.run);
  assert.equal(done.steps[0]!.outcome, 'succeeded', JSON.stringify(done));
  await plan.run();
  assert.deepEqual(await stock(), { [make.place]: 1 });
  assert.equal(await w.state(TYPES.unit, unit), 'in_repair');
  assert.equal((await w.named(CHECK, name)).length, 1);
});

test('a return with a stated time asks for no second connection, alone or six at once', async () => {
  const hires: Awaited<ReturnType<typeof out>>[] = [];
  for (const code of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'])
    // Handed over at this moment, by the real clock.
    hires.push(await out(code, -5));
  const stated = new Date().toISOString();
  const { w } = hires[0]!;
  const back = async ({ rental, booking }: (typeof hires)[number]) => {
    const { revision } = await w.world.read(w.TYPES.rental, rental);
    return () =>
      w.press(rental, 'return', booking, randomUUID(), revision, stated);
  };
  const presses = [];
  for (const hire of hires) presses.push(await back(hire));
  const [alone, ...others] = presses;
  const first = await onPoolOfOne('Return with a stated time', alone!);
  assert.ok(first.opened);
  const six = await pressedTogether('six returns at one moment', () =>
    others.map((press) => press()),
  );
  assert.equal(new Set(six.map((one) => one.opened)).size, 6);
  for (const { make, unit, name, stock } of hires) {
    assert.deepEqual(await stock(), { [make.place]: 1 });
    assert.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
    assert.equal((await w.named(w.CHECK, name)).length, 1);
  }
});
