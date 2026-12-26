// postgres-suite: postgres-654 (estimate 280 s)
/**
 * KIND-COUNT-1, a company that wants to be told and not stopped: more can be
 * promised than there is, the page says so before the yes, and the bookings
 * that are short are named on their own page and in one list, in the order in
 * which they were asked for. A thing counts from the day it is expected.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { KIND_STEPS } from '../helpers/kind-count-steps.js';
import {
  FROM,
  TO,
  askPage,
  kindYard,
  listPage,
} from '../helpers/kind-count-world.js';
import { withProofWorld } from '../helpers/proof-world.js';
import { KIND, PUMP, SLOT, UNIT } from '../helpers/several-units.js';

test('told, not stopped', { timeout: 900_000 }, (t) =>
  withProofWorld('kind-count-told', KIND_STEPS('warn'), async (w) => {
    await w.clock('2027-06-01T09:00');
    const y = await kindYard(w);
    const [p1, p2, p3] = y.pumps as [string, string, string];
    const alder = await y.lineOf('Alder');
    const birk = await y.lineOf('Birk');
    const cedar = await y.lineOf('Cedar');
    await alder.unit.hold(p1);
    await alder.unit.confirm();
    await birk.asks.hold('1');
    await birk.asks.confirm();

    await t.test(
      'two when one is free: the page says 1, and makes it',
      async () => {
        const page = await askPage(w, cedar.unit.line, y.kind, '2');
        assert.match(
          page,
          /Small: only 1 is free then\. It can be booked all the same/u,
        );
        assert.match(
          await askPage(w, cedar.unit.line, y.kind, '1'),
          /1 of Small is free for these hours\./u,
        );
        await w.clock('2027-06-01T09:05');
        assert.equal(await cedar.asks.hold('2'), 'succeeded');
        // The press itself says it too; one that fits says that nothing is.
        assert.equal(cedar.asks.answer()?.missingOfKind, 1);
        assert.equal(birk.asks.answer()?.missingOfKind, 0);
        assert.equal(await cedar.asks.confirm(), 'succeeded');
        // Birk asked first and is served; Cedar has one of two.
        const short = await y.short();
        assert.deepEqual(
          short?.lines.map((one) => [one.by.recordId, one.asked, one.missing]),
          [[cedar.unit.line, 2, 1]],
        );
      },
    );

    await t.test(
      'one is lost: both are short, nobody is cancelled',
      async () => {
        await w.move(PUMP, p3, 'report_lost');
        await w.move(PUMP, p2, 'break');
        const short = await y.short();
        assert.deepEqual(
          short?.lines.map((one) => [one.by.recordId, one.asked, one.missing]),
          [
            [birk.unit.line, 1, 1],
            [cedar.unit.line, 2, 2],
          ],
        );
        for (const one of [birk, cedar])
          assert.match(
            await w.page(UNIT, one.unit.line),
            /More is asked for than there is .*of Small, 2027-06-10 09:00 to 2027-06-12 09:00: \d (?:is|are) missing\. .*Nothing was cancelled\./u,
          );
        assert.doesNotMatch(
          await w.page(UNIT, alder.unit.line),
          /More is asked for/u,
        );
        const list = await listPage(w, KIND);
        assert.match(list, /More is asked for than there is/u);
        assert.equal((list.match(/asks for \d of Small/gu) ?? []).length, 2);
        assert.equal((await y.asks(cedar.unit.line).seen())?.quantity, 2);
        await w.move(PUMP, p2, 'mend');
        await w.move(PUMP, p3, 'find');
      },
    );

    await t.test('by name while another needs it: said, and made', async () => {
      const dune = await y.lineOf('Dune');
      const page = await y.namePage(dune.unit.line, p3);
      assert.match(
        page,
        /P-3 is not available: it is needed for what others asked for by kind\. It can be booked all the same/u,
      );
      await dune.unit.hold(p3);
      await dune.unit.confirm();
      assert.equal((await y.live(dune.unit.line, SLOT))?.state, 'confirmed');
      assert.deepEqual(
        (await y.short())?.lines.map((one) => [one.by.recordId, one.missing]),
        [[cedar.unit.line, 2]],
      );
      // Booked by somebody already it is refused all the same: that is one thing.
      const elm = await y.lineOf('Elm');
      await assert.rejects(elm.unit.hold(p3), /booking\.noLongerAvailable/u);
      await dune.unit.cancel();
    });

    await t.test('one that is expected counts from its day', async () => {
      await cedar.asks.cancel();
      const p4 = await y.pump('P-4');
      await w.edit(PUMP, p4, { expected: '2027-06-11' });
      assert.equal(await y.belongs('add', y.kind, p4), 'succeeded');
      assert.equal(await y.free(FROM, TO), 1);
      assert.equal(await y.free('2027-06-10T09:00', '2027-06-10T18:00'), 1);
      assert.equal(await y.free('2027-06-11T09:00', '2027-06-12T09:00'), 2);
      assert.match(await birk.asks.choose(p4), /booking\.kindNotArrived/u);
    });

    await t.test('moved into days that are full: made, and named', async () => {
      const own = await kindYard(w, '-J');
      const [from, to] = ['2027-07-01T09:00', '2027-07-03T09:00'];
      const [one, two, three] = [
        await own.lineOf('Gale'),
        await own.lineOf('Hill'),
        await own.lineOf('Isle', from, to),
      ];
      assert.equal(await one.asks.hold('2'), 'succeeded');
      await w.clock('2027-06-01T09:10');
      assert.equal(await two.asks.hold('1'), 'succeeded');
      await w.clock('2027-06-01T09:20');
      assert.equal(await three.asks.hold('2', from, to), 'succeeded');
      await w.move(PUMP, own.pumps[2]!, 'report_lost');
      const short = async () =>
        (await own.short(own.kind))?.lines.map((l) => [
          l.by.recordId,
          l.missing,
        ]);
      assert.deepEqual(await short(), [[two.unit.line, 1]]);
      assert.equal(await two.asks.dates(from, to), 'succeeded');
      // Nobody is short in June any more. In July Hill asked before Isle did.
      const [[who, missing] = []] = (await short()) ?? [];
      assert.deepEqual([who, missing], [three.unit.line, 1]);
    });
  }),
);
