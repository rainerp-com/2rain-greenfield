// postgres-suite: postgres-723 (estimate 300 s)
/**
 * KIND-COUNT-1, the figures of the design's review: a pick never makes a kind
 * shorter, whoever picks first; a lost thing counts once; every reason has its
 * days; stock does not leave from under what is asked for; and what is asked
 * for can be made longer, larger and smaller.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BY_KIND,
  KIND_STEPS,
  NO_MORE_BY_KIND,
} from '../helpers/kind-count-steps.js';
import {
  FROM,
  TO,
  askPage,
  atOnce,
  kindYard,
} from '../helpers/kind-count-world.js';
import { salesOrder, ship } from '../agent/arrange.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import { N, field, relation, withProofWorld } from '../helpers/proof-world.js';
import { KIND, PUMP, SLOT, UNIT } from '../helpers/several-units.js';

test('the sums of a kind', { timeout: 900_000 }, (t) =>
  withProofWorld('kind-count-sums', KIND_STEPS('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');

    await t.test(
      'two of three are down: the hand-over goes through in either order',
      async () => {
        for (const first of [0, 1]) {
          const y = await kindYard(w, `-B${String(first)}`);
          const [p1, p2, p3] = y.pumps as [string, string, string];
          const both = [await y.lineOf('Alder'), await y.lineOf('Birk')];
          for (const [k, { asks }] of both.entries()) {
            await w.clock(
              `2027-06-01T09:${String(10 * first + k + 1).padStart(2, '0')}`,
            );
            assert.equal(await asks.hold('1'), 'succeeded');
            assert.equal(await asks.confirm(), 'succeeded');
          }
          await w.move(PUMP, p2, 'break');
          await w.move(PUMP, p3, 'break');
          // One is missing, for whoever asked last; the page and a save agree.
          assert.equal(await y.free(), 0);
          assert.deepEqual(
            (await y.short(y.kind))?.lines.map((one) => one.by.recordId),
            [both[1]!.unit.line],
          );
          // The one machine that is left goes to whoever comes to fetch it.
          const [now, other] = [both[first]!, both[1 - first]!];
          assert.equal(await now.asks.choose(p1), 'succeeded');
          assert.deepEqual(
            (await y.short(y.kind))?.lines.map((one) => one.by.recordId),
            [other.unit.line],
          );
          assert.match(await other.asks.choose(p1), /booking\.classUnitTaken/u);
          for (const one of [p2, p3]) await w.move(PUMP, one, 'mend');
          assert.equal(await other.asks.choose(p2), 'succeeded');
          assert.equal(await y.free(), 1);
        }
      },
    );

    await t.test(
      'booked by its name and lost: it is missing once',
      async () => {
        const y = await kindYard(w, '-O');
        const [p1, , p3] = y.pumps as [string, string, string];
        const [alder, birk, cedar] = [
          await y.lineOf('Alder'),
          await y.lineOf('Birk'),
          await y.lineOf('Cedar'),
        ];
        await alder.unit.hold(p1);
        await alder.unit.confirm();
        await birk.asks.hold('1');
        await birk.asks.confirm();
        // 3, less P-1, less one asked for. P-1 lost changes nothing here.
        await w.move(PUMP, p1, 'report_lost');
        assert.equal(await y.free(), 1);
        assert.match(
          await askPage(w, cedar.unit.line, y.kind, '1'),
          /1 of Small-O is free for these hours\./u,
        );
        assert.match(
          await cedar.asks.hold('2'),
          /booking\.classCapacityTaken/u,
        );
        assert.equal(await cedar.asks.hold('1'), 'succeeded');
        assert.equal(await y.free(), 0);
        assert.equal(await y.short(y.kind), null);
        await assert.rejects(
          (await y.lineOf('Dune')).unit.hold(p3),
          /booking\.classCapacityTaken/u,
        );
      },
    );

    await t.test('every reason has its days', async () => {
      const y = await kindYard(w, '-D');
      const [p1, p2] = y.pumps as [string, string, string];
      const july = ['2027-07-10T09:00', '2027-07-12T09:00'] as const;
      // In service on the 11th only.
      await y.service(p1, '2027-06-11', '2027-06-11');
      assert.equal(await y.free(), 2);
      assert.equal(await y.free('2027-06-12T09:00', '2027-06-13T09:00'), 3);
      assert.equal(await y.free('2027-06-10T09:00', '2027-06-10T18:00'), 3);
      // Being checked: not today, and free again from tomorrow on.
      await w.move(PUMP, p2, 'check');
      assert.equal(await y.free('2027-06-01T10:00', '2027-06-01T12:00'), 2);
      assert.equal(await y.free(...july), 3);
      const line = await y.lineOf('Elm', ...july);
      assert.equal(await line.asks.hold('3', ...july), 'succeeded');
      await w.move(PUMP, p2, 'pass');
      // Down has no end, so it takes one away from July too.
      await w.move(PUMP, p2, 'break');
      assert.equal((await y.short(y.kind))?.lines[0]?.missing, 1);
      await w.move(PUMP, p2, 'mend');
      assert.equal(await y.short(y.kind), null);
    });

    await t.test('late: today counts, next month does not', async () => {
      const y = await kindYard(w, '-T');
      const [p1] = y.pumps as [string, string, string];
      const line = await y.lineOf(
        'Fir',
        '2027-06-01T10:00',
        '2027-06-02T10:00',
      );
      await line.unit.hold(p1);
      await line.unit.confirm();
      await w.clock('2027-06-01T10:00');
      await line.unit.out();
      const later = await y.lineOf(
        'Gale',
        '2027-07-10T09:00',
        '2027-07-12T09:00',
      );
      await w.clock('2027-06-03T09:00');
      assert.equal(await y.free('2027-06-03T10:00', '2027-06-03T18:00'), 2);
      assert.equal(await y.free('2027-07-10T09:00', '2027-07-12T09:00'), 3);
      assert.equal(
        await later.asks.hold('3', '2027-07-10T09:00', '2027-07-12T09:00'),
        'succeeded',
      );
      await line.unit.back();
      assert.equal(await y.free('2027-06-03T10:00', '2027-06-03T18:00'), 3);
      await w.clock('2027-06-04T09:00');
    });

    await t.test(
      'stock does not leave from under what is asked for',
      async () => {
        const y = await kindYard(w, '-S');
        const line = await y.lineOf('Hill');
        assert.equal(await line.asks.hold('2'), 'succeeded');
        assert.equal(await line.asks.confirm(), 'succeeded');
        assert.equal(await y.free(), 1);
        assert.match(
          await y.slip('2'),
          /asks for things of this kind without saying which ones/u,
        );
        assert.equal(await y.pieces(), '3/0');
        assert.equal(await y.slip('1'), 'succeeded');
        assert.equal(await y.pieces(), '2/1');
        // Three machines, two pieces: one has nothing to hand over.
        assert.equal(await y.free(), 0);
        assert.equal(await line.asks.cancel(), 'succeeded');
        assert.equal(await y.free(), 2);
        assert.equal(await y.slip('1'), 'succeeded');
        assert.equal(await y.free(), 1);
      },
    );

    await t.test('nor is it sold or promised to an order', async () => {
      const y = await kindYard(w, '-V');
      const line = await y.lineOf('Vale');
      assert.equal(await line.asks.hold('2'), 'succeeded');
      const buyer = await w.party('Buyer');
      await w.press('party_role_create', {
        recordId: randomUUID(),
        values: {
          [field('party_role_kind')]: `${N}option.customer`,
          [field('party_role_status')]: `${N}option.active`,
        },
        relations: { [relation('party_role_party')]: buyer },
      });
      const sale = async (quantity: string) => {
        const order = await salesOrder(w.world, buyer, [
          { item: y.item, quantity, price: '25.00' },
        ]);
        return outcome(
          ship(w.world, order, y.item, quantity, y.depot).then(() => ({
            outcome: 'succeeded',
          })),
        );
      };
      assert.match(
        await sale('2'),
        /asks for things of this kind without saying which ones/u,
      );
      assert.equal(await y.pieces(), '3/0');
      assert.equal(await y.free(), 1);
      assert.equal(await sale('1'), 'succeeded');
      assert.equal(await y.pieces(), '2/0');
      assert.equal(await y.free(), 0);
      assert.equal(await y.short(y.kind), null);
    });

    await t.test('longer, larger and smaller', async () => {
      const y = await kindYard(w, '-C');
      const [one, two] = [await y.lineOf('Isle'), await y.lineOf('Jute')];
      const later = ['2027-06-12T09:00', '2027-06-14T09:00'] as const;
      assert.equal(await one.asks.hold('2'), 'succeeded');
      assert.equal(await one.asks.confirm(), 'succeeded');
      assert.equal(await two.asks.hold('2', ...later), 'succeeded');
      assert.match(await one.asks.count('4'), /booking\.classCapacityTaken/u);
      assert.equal(await one.asks.count('3'), 'succeeded');
      assert.equal(await y.free(), 0);
      assert.match(
        await one.asks.dates(FROM, later[1]),
        /booking\.classCapacityTaken/u,
      );
      assert.equal(await one.asks.count('1'), 'succeeded');
      assert.equal(await y.free(), 2);
      assert.equal(await one.asks.dates(FROM, later[1]), 'succeeded');
      assert.equal(await y.free(...later), 0);
      assert.equal((await one.asks.seen())?.quantity, 1);
      assert.equal((await one.asks.seen())?.state, 'confirmed');
      assert.match(await one.asks.count('0'), /booking\.|positive|whole/u);
    });

    await t.test("the role's own stages hold for the asking", async () => {
      const y = await kindYard(w, '-G');
      const line = await y.lineOf('Kiln');
      const draft = await line.order.unit(FROM, TO);
      assert.match(
        await y.asks(draft.line).hold('1'),
        /booking\.ownerStateNotAllowed/u,
      );
      assert.equal(await line.asks.hold('2'), 'succeeded');
      // A line does not close while it still asks for something, as with a
      // booking by name; given back first, it does.
      await assert.rejects(line.unit.move('close'), /Pump by kind \(held\)/u);
      assert.equal(await line.asks.cancel(), 'succeeded');
      await line.unit.move('close');
      assert.equal(await y.live(line.unit.line, BY_KIND), undefined);
      assert.equal(await y.free(), 3);
    });

    await t.test('exchanged between two kinds, both ways at once', async () => {
      const y = await kindYard(w, '-E');
      const [p1, p2, p3] = y.pumps as [string, string, string];
      const large = await w.create(KIND, { name: 'Large' });
      assert.equal(await y.belongs('remove', y.kind, p3), 'succeeded');
      assert.equal(await y.belongs('add', large, p3), 'succeeded');
      const p4 = await y.pump('P-4');
      assert.equal(await y.belongs('add', large, p4), 'succeeded');
      const [one, two] = [await y.lineOf('Loom'), await y.lineOf('Mill')];
      await one.unit.hold(p1);
      await one.unit.confirm();
      await two.unit.hold(p3);
      await two.unit.confirm();
      const tell = (run: Promise<unknown>) =>
        run.then(
          () => 'succeeded',
          (error: Error) => error.message,
        );
      // Three pieces for four machines: the exchange that asks for the one
      // without a piece is refused, and neither waits for the other.
      const said = await Promise.all([
        tell(one.unit.exchange(p4)),
        tell(two.unit.exchange(p2)),
      ]);
      assert.ok(!said.join().includes('deadlock'), said.join());
      assert.ok(said.includes('succeeded'), said.join());
      const names = await Promise.all(
        [one, two].map((x) => y.live(x.unit.line, SLOT)),
      );
      assert.ok(names.every(Boolean));
    });

    await t.test('a pick beside "report lost" of the same thing', async () => {
      const y = await kindYard(w, '-N');
      const [p1] = y.pumps as [string, string, string];
      const line = await y.lineOf('Nord');
      assert.equal(await line.asks.hold('1'), 'succeeded');
      assert.equal(await line.asks.confirm(), 'succeeded');
      const said = await atOnce(
        w,
        y.kind,
        [() => line.asks.choose(p1)],
        async () => {
          await w.move(PUMP, p1, 'report_lost');
        },
      );
      // It was lost before the pick had its turn, so it is not picked.
      assert.notEqual(said[0], 'succeeded');
      assert.equal((await line.asks.seen())?.quantity, 1);
    });

    await t.test('a kind that still has things is not archived', async () => {
      const y = await kindYard(w, '-A');
      assert.match(
        await w.tried(`${KIND}_archive`, await w.onRecord(KIND, y.kind)),
        /Things are still counted under this one/u,
      );
    });

    await t.test(
      'no more by kind: what was asked is still served',
      async () => {
        const y = await kindYard(w, '-Z');
        const [p1, p2] = y.pumps as [string, string, string];
        const line = await y.lineOf('Oak');
        const none = await y.lineOf('Pine');
        assert.equal(await line.asks.hold('2'), 'succeeded');
        assert.equal(await line.asks.confirm(), 'succeeded');
        await w.ship([NO_MORE_BY_KIND]);
        assert.notEqual(await none.asks.hold('1'), 'succeeded');
        // It is counted as before, by name too.
        assert.equal(await y.free(), 1);
        assert.match(await line.asks.count('3'), /booking\.kindEnded/u);
        assert.equal(await line.asks.count('1'), 'succeeded');
        // The stages and giving back hold until the last one is over.
        await assert.rejects(line.unit.move('close'), /Pump by kind/u);
        assert.equal(await line.asks.choose(p1), 'succeeded');
        assert.equal((await y.live(line.unit.line, SLOT))?.state, 'confirmed');
        await none.unit.hold(p2);
        assert.equal(await y.free(), 1);
        const page = await w.page(UNIT, line.unit.line);
        assert.match(page, /Hand over Pump/u);
        assert.doesNotMatch(page, /by kind/u);
      },
    );
  }),
);
