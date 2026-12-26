// postgres-suite: postgres-716 (estimate 200 s)
/**
 * BATCH-277: KIND-COUNT-1 beside LOST-UNIT-2, the one order of locks. A list of
 * steps that ends or takes back the use of one machine takes the row of its
 * kind before it holds any stock, as the hand-over of another machine of that
 * kind does by its own button. Both let go at the same moment: nobody is ended
 * by the database, and each is done once. Machines are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { LOST_AND_MOVED } from '../helpers/batch-277-kind-steps.js';
import { outcome } from '../helpers/billing-drafts-world.js';
import { atOnce, kindYard } from '../helpers/kind-count-world.js';
import { deadlocks, lostOfSeveral } from '../helpers/lost-of-several.js';
import { REPORT, UNDO } from '../helpers/lost-of-several-steps.js';
import { at as wall } from '../helpers/lost-unit-world.js';
import { at, withProofWorld } from '../helpers/proof-world.js';
import { PUMP, RULE, SLOT, UNIT } from '../helpers/several-units-steps.js';

test(
  'BATCH-277: a list beside a button, on two machines of one kind',
  { timeout: 900_000 },
  (t) =>
    withProofWorld('batch-277-kind-races', LOST_AND_MOVED, async (w) => {
      const start = wall(-3);
      const now = () => w.clock(Date.now());
      await w.clock(start);
      const y = await kindYard(w, '', {
        since: new Date(Date.now() - 6 * 86_400_000).toISOString(),
      });
      const [p1] = y.pumps as [string, string, string];
      const l = await lostOfSeveral(w, '-B');
      // Of the same kind and another item: no key of its stock is shared, so
      // only the kind's row brings the two in one order.
      const other = l.pumps[0]!;
      assert.equal(await y.belongs('add', y.kind, other), 'succeeded');
      await w.edit(PUMP, p1, { replacement_price: '9400' });
      const draft = await (
        await y.order(await w.party('Ash'))
      ).unit(start, wall(3));
      await w.publish(UNIT, draft.line, RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
      });
      await w.clock(start);
      const alder = await y.lineOf('Alder', start, wall(3));
      const birk = await y.lineOf('Birk', start, wall(3));
      for (const [one, pump] of [
        [alder, p1],
        [birk, other],
      ] as const) {
        await one.order.move('agree');
        await one.unit.hold(pump);
        await one.unit.confirm();
      }
      await now();
      await alder.unit.out(new Date(at(start)).toISOString());
      await now();
      assert.equal(await y.pieces(), '2/1');
      const button = (step: 'start' | 'return') => () =>
        outcome(y.handOver(birk.unit.line, step));

      await t.test('one reported lost, another handed over', async () => {
        const reviewed = await l.review(
          REPORT,
          alder.unit.line,
          l.lostOn(wall(-1).slice(0, 10)),
        );
        assert.ok(reviewed.grant, l.said(reviewed));
        const before = await deadlocks(w);
        const said = await atOnce(w, y.kind, [
          button('start'),
          () => outcome(l.confirm(REPORT, reviewed)),
        ]);
        assert.deepEqual(said, ['succeeded', 'succeeded']);
        assert.equal(await deadlocks(w), before);
        assert.equal(await w.state(UNIT, alder.unit.line), 'lost');
        assert.equal((await y.live(birk.unit.line, SLOT))?.state, 'inUse');
        // One is out and one is gone.
        assert.deepEqual([await y.pieces(), await l.pieces()], ['2/0', '19/1']);
        assert.equal(await y.free(wall(30), wall(32)), 3);
      });

      await t.test('the loss taken back, the other brought back', async () => {
        await now();
        const reviewed = await l.review(UNDO, alder.unit.line);
        assert.ok(reviewed.grant, l.said(reviewed));
        const before = await deadlocks(w);
        const said = await atOnce(w, y.kind, [
          button('return'),
          () => outcome(l.confirm(UNDO, reviewed)),
        ]);
        assert.deepEqual(said, ['succeeded', 'succeeded']);
        assert.equal(await deadlocks(w), before);
        assert.equal(await w.state(UNIT, alder.unit.line), 'agreed');
        assert.equal(await y.live(birk.unit.line, SLOT), undefined);
        assert.deepEqual([await y.pieces(), await l.pieces()], ['2/1', '20/0']);
        assert.equal(await y.free(wall(30), wall(32)), 4);
      });

      await t.test(
        'all are asked for, then one is lost: who is short',
        async () => {
          await now();
          const later = [wall(30), wall(32)] as const;
          const cedar = await y.lineOf('Cedar', ...later);
          assert.equal(await cedar.asks.hold('4', ...later), 'succeeded');
          assert.equal(await cedar.asks.confirm(), 'succeeded');
          assert.equal(await y.short(y.kind), null);
          // It is gone, whoever asked for it: the loss is never refused.
          await l.report(alder.unit.line, wall(-1).slice(0, 10));
          assert.deepEqual(
            (await y.short(y.kind))?.lines.map((one) => [
              one.by.recordId,
              one.asked,
              one.missing,
            ]),
            [[cedar.unit.line, 4, 1]],
          );
          await l.undo(alder.unit.line);
          await now();
          assert.equal(await y.short(y.kind), null);
        },
      );
    }),
);
