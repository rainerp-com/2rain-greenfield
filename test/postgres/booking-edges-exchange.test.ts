// postgres-suite: postgres-231 (estimate 240 s)
/**
 * BOOKING-EDGES-1, round 6, with UNIT-EXCHANGE-1: a hire takes a loader out by
 * its own action, and its booking exchanges it for another. From that moment
 * the hire has the other one: the first is nobody's and comes back by its own
 * rule, the second cannot be booked away, and the hire's next action moves the
 * second, never the first. The link of the hire stays as it was signed. The
 * same with a role that moves stock and with one that does not: the booking
 * engine is called by two different writers.
 */
import assert from 'node:assert/strict';
import test, { after } from 'node:test';

import { NS } from '../agent/agent-world.js';
import {
  edgesRelease,
  edgesWorld,
  op,
} from '../helpers/booking-edges-world.js';
import { booked, holds, refused } from '../helpers/booking-edges-exchange.js';
import {
  BOOKS,
  changes,
  HIRES,
  loaders,
  STOPPED,
  type Hire,
} from '../helpers/booking-edges-hires.js';

let opened: ReturnType<typeof edgesWorld> | undefined;
const shared = () =>
  (opened ??= edgesWorld(
    'booking-edges-exchange',
    edgesRelease(changes(), ['in_repair', ...STOPPED]),
  ));
after(async () => {
  await (await opened)?.world.close().catch(() => undefined);
});
const stocked = (type: Hire) => type === HIRES[0];
const HELD = 'MODULE_RECORD_STILL_HELD';
for (const type of HIRES)
  test(`an exchanged loader passes the hold on, and the hire acts on the one it has (${type === HIRES[0] ? 'stock moves too' : 'no stock'})`, async () => {
    const w = await shared();
    const code = type === HIRES[0] ? 'X' : 'Y';
    const UNIT = BOOKS[type];
    const [first, second] = (await loaders(w, type, code)) as [string, string];
    const hire = await booked(w, type, `Hire ${code}`, first, stocked(type));
    await hire.handOver();
    assert.deepEqual(await hire.act('start'), [first, 'move']);
    assert.equal(await refused(w.move(UNIT, first, 'take_back')), HELD);

    await hire.exchange(second);
    // The first is nobody's: it comes back by its own rule.
    assert.equal(
      await refused(w.move(UNIT, first, 'take_back')),
      null,
      'the hire still has the loader that came back',
    );
    assert.equal(await w.state(UNIT, first), 'available');
    // The second is the hire's from that very moment.
    const [was, is] = [
      (await holds(w, first)).at(-1)!,
      (await holds(w, second)).at(-1)!,
    ];
    assert.deepEqual(
      [is.holder, is.source, is.until],
      [hire.id, 'exchange', null],
      'the hire does not have the loader that went out',
    );
    assert.equal(was.until, is.from, 'no moment is lost or counted twice');
    // And it stands where the first one stood, by its own action.
    assert.equal(
      await w.state(UNIT, second),
      'out',
      'the loader that went out can still be booked',
    );
    assert.equal(
      await refused(w.move(UNIT, second, 'take_back')),
      HELD,
      'the loader that went out can be booked away',
    );
    // Another hire that ends does not bring it back either, and the first
    // loader goes on its next hire meanwhile.
    const next = await booked(
      w,
      type,
      `Hire ${code} next`,
      first,
      stocked(type),
    );
    await next.handOver();
    assert.deepEqual(await next.act('start'), [first, 'move']);

    // The hire ends: the loader it has now goes to the check, not the one its
    // link names, which is out with somebody else.
    assert.deepEqual(
      await hire.act('end'),
      [second, 'move'],
      'the hire moved the loader it was first given',
    );
    assert.equal(await w.state(UNIT, second), 'awaiting_check');
    assert.equal(await w.state(UNIT, first), 'out');
    await hire.giveBack();
    assert.equal(await refused(w.move(UNIT, second, 'checked')), null);
    assert.deepEqual(await next.act('end'), [first, 'move']);
    await next.giveBack();
  });

test('returned before the hire ends, and exchanged twice or before the hand-over: always the loader of the booking', async () => {
  const w = await shared();
  const type = HIRES[1];
  const UNIT = BOOKS[type];
  const [a, b, c] = (await loaders(w, type, 'Z', 3)) as [
    string,
    string,
    string,
  ];
  const hire = await booked(w, type, 'Hire Z', a);
  // Before the hand-over the booking takes the other one; nobody had it yet.
  await hire.exchange(b);
  await hire.handOver();
  assert.deepEqual(
    await hire.act('start'),
    [b, 'move'],
    'the hire took the loader it no longer books',
  );
  assert.equal(await w.state(UNIT, a), 'available');
  assert.equal(await refused(w.move(UNIT, b, 'take_back')), HELD);
  await hire.exchange(c);
  assert.equal(await refused(w.move(UNIT, b, 'take_back')), null);
  assert.equal(await refused(w.move(UNIT, c, 'take_back')), HELD);
  // Moved on by hand it still is the hire's, and another one would take over
  // the stage the hire's own Start gave, not where this one is by now. (Where
  // no action leads there: `booking-edges-exchange-return.test.ts`.)
  await w.move(UNIT, c, 'take_to_check');
  const stage = await hire.stage(a);
  assert.deepEqual(
    [stage?.fromStateId, stage?.toStateId, stage?.firstStateId],
    ['available', 'out', 'awaiting_check'].map(
      (local) => `${NS}:state.${UNIT}_${local}`,
    ),
  );
  assert.equal(stage?.operationId, op(`${UNIT}_action_hand_out`));
  assert.equal(await w.state(UNIT, a), 'available');
  assert.equal((await holds(w, c)).at(-1)!.until, null);
  // The return ends the booking; the hire's own end lets go of that one.
  await hire.giveBack();
  assert.deepEqual(await hire.act('end'), [c, 'alreadyMoved']);
  assert.equal(await w.state(UNIT, c), 'awaiting_check');
  assert.equal(await w.state(UNIT, a), 'available');
  assert.equal(await refused(w.move(UNIT, c, 'checked')), null);
});
