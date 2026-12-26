// postgres-suite: postgres-720 (estimate 330 s)
/**
 * KIND-COUNT-1: two people take the last one at the same moment; two kinds;
 * several lines on one order; a kind that changes on a booked thing; a person
 * who may not see bookings.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { BY_KIND, KIND_STEPS } from '../helpers/kind-count-steps.js';
import { atOnce, kindYard } from '../helpers/kind-count-world.js';
import { withProofWorld } from '../helpers/proof-world.js';
import { KIND, SLOT } from '../helpers/several-units.js';

const OUTCOMES = (said: readonly string[]) =>
  said.map((one) => (one === 'succeeded' ? one : 'refused')).sort();

test('every door asks the one count', { timeout: 900_000 }, (t) =>
  withProofWorld('kind-count-doors', KIND_STEPS('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');

    await t.test('the last one, two people at the same moment', async () => {
      const y = await kindYard(w);
      const [p1, , p3] = y.pumps as [string, string, string];
      const [alder, birk, cedar, dune] = [
        await y.lineOf('Alder'),
        await y.lineOf('Birk'),
        await y.lineOf('Cedar'),
        await y.lineOf('Dune'),
      ];
      await alder.unit.hold(p1);
      await alder.unit.confirm();
      assert.equal(await birk.asks.hold('1'), 'succeeded');
      // Both wait for the kind's row, held here; then one goes after the other.
      const said = await atOnce(w, y.kind, [
        () => cedar.asks.hold('1'),
        () =>
          dune.unit.hold(p3).then(
            () => 'succeeded',
            (error: Error) => error.message,
          ),
      ]);
      assert.deepEqual(OUTCOMES(said), ['refused', 'succeeded'], said.join());
      assert.equal(await y.free(), 0);
    });

    await t.test(
      'the same thing picked for two at the same moment',
      async () => {
        const y = await kindYard(w, '-P');
        const [p1] = y.pumps as [string, string, string];
        const [one, two] = [await y.lineOf('Elm'), await y.lineOf('Fir')];
        for (const { asks } of [one, two]) {
          assert.equal(await asks.hold('1'), 'succeeded');
          assert.equal(await asks.confirm(), 'succeeded');
        }
        const said = await atOnce(w, y.kind, [
          () => one.asks.choose(p1),
          () => two.asks.choose(p1),
        ]);
        assert.deepEqual(OUTCOMES(said), ['refused', 'succeeded'], said.join());
        assert.match(said.join(), /booking\.classUnitTaken/u);
        // One is booked by name, one still asked for: 1 of 3 is free.
        assert.equal(await y.free(), 1);
      },
    );

    await t.test('two kinds, and a thing that changes its kind', async () => {
      const y = await kindYard(w, '-K');
      const [p1, p2] = y.pumps as [string, string, string];
      const large = await w.create(KIND, { name: 'Large' });
      const [one, two] = [await y.lineOf('Gale'), await y.lineOf('Hill')];
      assert.match(
        await one.asks.hold('1', undefined, undefined, large),
        /booking\.classCapacityTaken/u,
      );
      await one.unit.hold(p2);
      await one.unit.confirm();
      assert.equal(await two.asks.hold('1'), 'succeeded');
      assert.equal(await y.free(), 1);
      // P-2 is booked by its name; it belongs to Large from now on, and is no
      // free one there for these days either.
      assert.match(
        await y.belongs('add', large, p2),
        /booking\.classMemberExists/u,
      );
      assert.equal(await y.belongs('remove', y.kind, p2), 'succeeded');
      assert.equal(await y.belongs('add', large, p2), 'succeeded');
      assert.equal(await y.free(), 1);
      assert.equal(await y.free(undefined, undefined, large), 0);
      await one.unit.cancel();
      assert.equal(await y.free(), 1);
      assert.equal(await y.free(undefined, undefined, large), 1);
      // The last two are taken; the one that is asked for keeps its thing.
      assert.equal(await y.belongs('remove', y.kind, p1), 'succeeded');
      assert.equal(await y.free(), 0);
      assert.match(
        await y.belongs('remove', y.kind, y.pumps[2]!),
        /booking\.classCapacityTaken/u,
      );
      assert.match(await two.asks.choose(p1), /booking\.classMemberRequired/u);
    });

    await t.test(
      'two on one line, picked onto two lines of the order',
      async () => {
        const y = await kindYard(w, '-L');
        const [p1, p2] = y.pumps as [string, string, string];
        const { order, asks, unit } = await y.lineOf('Isle');
        const other = await order.unit('2027-06-10T09:00', '2027-06-12T09:00');
        const elsewhere = await y.lineOf('Jute');
        assert.equal(await asks.hold('2'), 'succeeded');
        assert.equal(await asks.confirm(), 'succeeded');
        assert.equal(await asks.choose(p1), 'succeeded');
        assert.equal(asks.claim() && (await asks.seen())?.quantity, 1);
        assert.equal(await y.free(), 1);
        // This line has its thing. The next one goes onto another line of the
        // same order, which must be in a stage that books; never onto another order.
        assert.match(await asks.choose(p2), /booking\.slotOccupied/u);
        assert.match(
          await asks.choose(p2, other.line),
          /booking\.ownerStateNotAllowed/u,
        );
        assert.match(
          await asks.choose(p2, elsewhere.unit.line),
          /booking\.kindOtherRecord/u,
        );
        await other.move('agree');
        assert.equal(await asks.choose(p2, other.line), 'succeeded');
        assert.equal(await y.live(unit.line, BY_KIND), undefined);
        assert.equal((await y.live(other.line, SLOT))?.state, 'confirmed');
        assert.equal(await y.free(), 1);
        await w.clock('2027-06-10T09:30');
        await y.handOver(unit.line, 'start');
        await y.handOver(other.line, 'start');
        assert.equal(await y.pieces(), '1/2');
        await w.clock('2027-06-01T09:00');
      },
    );

    await t.test('exchanged, and moved to other days', async () => {
      const y = await kindYard(w, '-X');
      const [p1, p2, p3] = y.pumps as [string, string, string];
      const [one, two] = [await y.lineOf('Kiln'), await y.lineOf('Loom')];
      await one.unit.hold(p1);
      await one.unit.confirm();
      assert.equal(await two.asks.hold('2'), 'succeeded');
      assert.equal(await y.free(), 0);
      // The other one goes out in its place: as many are taken as before.
      await one.unit.exchange(p2);
      assert.equal(await y.free(), 0);
      const three = await y.lineOf('Mill');
      await assert.rejects(three.unit.hold(p3), /booking\.classCapacityTaken/u);
      assert.equal(
        await three.asks.hold('3', '2027-06-12T09:00', '2027-06-13T09:00'),
        'succeeded',
      );
    });

    await t.test(
      'the number free without the right to see bookings',
      async () => {
        const y = await kindYard(w, '-R');
        const line = await y.lineOf('Nord');
        assert.equal(await line.asks.hold('2'), 'succeeded');
        assert.equal(await line.asks.confirm(), 'succeeded');
        // Two go away: the booking is short, and is named to who may see it.
        await w.move('custom_pumps', y.pumps[0]!, 'report_lost');
        await w.move('custom_pumps', y.pumps[1]!, 'report_lost');
        assert.equal((await y.short(y.kind))?.lines.length, 1);
        await y.withoutBookings(async () => {
          assert.equal(await y.free(), 0);
          assert.deepEqual(await y.short(y.kind), {
            lines: [],
            hidden: 1,
            unsure: 0,
            closed: 0,
            more: false,
            loose: [],
          });
        });
      },
    );
  }),
);
