// postgres-suite: postgres-841 (estimate 150 s)
/**
 * LAST-RULES-1 on PostgreSQL, the edges its code review named: a bill split
 * between two trips, one in another unit, a part that is still to come, a line
 * that was moved, and a supplier's void beside an Issue. Nothing is charged to
 * a client that nobody knows is owed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { expeditions } from '../helpers/bought-cost-days.js';
import {
  BY_ERRAND,
  ERRAND,
  NOTE,
  TRIP,
  tripSteps,
} from '../helpers/bought-cost-steps.js';
import { linesMover } from '../helpers/lines-mover.js';
import { said, withRepairWorld } from '../helpers/proof2-repair-world.js';

test('what a bill leaves open', { timeout: 900_000 }, (t) =>
  withRepairWorld('bought-cost-parts', tripSteps(BY_ERRAND), async (w) => {
    const x = await expeditions(w);
    const started = async (name: string, worth = '120') => {
      await x.fresh();
      const trip = await x.trip(name);
      const { request, line: wish } = await x.wish(trip, {}, { worth });
      const errand = await x.errand(trip, 'Ropes', {}, { asked_for_as: wish });
      return { trip, request, wish, errand };
    };

    await t.test('billed for two trips: nothing is to come', async () => {
      const { trip, wish } = await started('Alder');
      const birch = await x.trip('Birch');
      await x.note([
        { trip, wish, amount: '84', count: '6' },
        { trip: birch, wish, amount: '56', count: '4' },
      ]);
      // 84.00, never 84.00 and four more at 12.00: 100.80 instead of 144.00.
      const words = await x.home(trip);
      assert.match(words, /makes CAD 43\.20 less/u);
      assert.match(words, /is a cost of another record, so it is not counted/u);
      assert.doesNotMatch(words, /more is billed|still to come/u);
      assert.deepEqual(await x.drafts(), [['144.00']]);
    });

    await t.test('another unit is never topped up', async () => {
      for (const [name, count, measure] of [
        ['One lot', '1', 'lot'],
        ['Capitals', '10', 'Pcs'],
        ['No quantity', undefined, undefined],
      ] as const) {
        const { trip, wish } = await started(name, '150');
        await x.note([
          {
            trip,
            wish,
            amount: '130',
            ...(count && { count }),
            ...(measure && { measure }),
          },
        ]);
        const words = await x.home(trip);
        assert.match(words, /what is still to come is not known/u, name);
        assert.doesNotMatch(words, /CAD|makes/u, name);
        assert.deepEqual(await x.drafts(), [['144.00']], name);
      }
      // As dear as the order or dearer: nothing is to come in any unit.
      const { trip, wish } = await started('Whole lot');
      await x.note([{ trip, wish, amount: '135', count: '1', measure: 'lot' }]);
      assert.match(await x.home(trip), /CAD 18\.00 more is billed/u);
    });

    await t.test('a part still to come is said with its amount', async () => {
      const { trip, wish } = await started('To come');
      await x.note([{ trip, wish, amount: '65', count: '5' }]);
      const words = await x.home(trip);
      assert.match(
        words,
        /Ropes on To come: CAD 60\.00 of it is still to come, at the order’s price\./u,
      );
      assert.deepEqual(await x.drafts(), [['144.00', '6.00']]);
      await x.note([{ trip, wish, amount: '70', count: '5' }]);
      assert.doesNotMatch(await x.charge(trip), /still to come/u);
    });

    await t.test('“Ready to bill” keeps back what the press does', async () => {
      const { trip, wish } = await started('Kept back');
      await x.home(trip);
      await x.issue();
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      assert.equal(await x.ready(trip), 'CAD 18.00');
      await x.without(`${NOTE}_read`, async () => {
        const row = await x.readyRow(trip);
        assert.ok(row, 'it says nothing of a trip with something to bill');
        assert.deepEqual(
          [row.amount, row.untold, row.open],
          [null, true, true],
        );
      });
    });

    await t.test('not known is never said to be less', async () => {
      const { trip, wish } = await started('Not less');
      await x.home(trip);
      await x.issue();
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      await x.charge(trip);
      assert.deepEqual(await x.issue(), ['18.00']);
      const other = await x.trip('Second');
      await x.errand(other, 'Ropes too', {}, { asked_for_as: wish });
      const words = await x.charge(trip);
      assert.match(words, /another line is linked to as well/u);
      assert.doesNotMatch(words, /came in lower|makes/u);
    });

    await t.test('a line that moved keeps its supplier’s bill', async () => {
      const { trip, wish, errand } = await started('Old place');
      const there = await x.trip('New place');
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      const { move } = linesMover(
        w.app.runtime,
        (
          w.authored.documentGenerations as {
            label: string;
            operationId: string;
          }[]
        ).find(({ label }) => label === 'Move chosen lines')!.operationId,
        (id) => w.revision(TRIP, id),
      );
      assert.match(
        await move(trip, { lines: [errand], into: there }),
        /Moved/u,
      );
      const words = await x.home(there);
      assert.match(words, /CAD 18\.00 more is billed/u);
      assert.doesNotMatch(words, /cost of another record/u);
      assert.deepEqual(await x.drafts(), [['144.00', '18.00']]);
      assert.equal((await w.linesOf(ERRAND, trip)).length, 0);
    });

    await t.test('a void beside an Issue: one after the other', async () => {
      const seen = new Set<string>();
      for (let round = 0; round < 12; round += 1) {
        const { trip, wish } = await started(`Both ${String(round)}`);
        const note = await x.note([{ trip, wish, amount: '135', count: '10' }]);
        await x.home(trip);
        const issue = await x.toIssue();
        // First the one a moment ahead, then the other.
        const wait = (ms: number) =>
          new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
        const lead = (round - 6) * 25;
        const [issued, voided] = await Promise.all([
          wait(lead).then(() => said(issue())),
          wait(-lead).then(() => x.voided(NOTE, note.id)),
        ]);
        assert.doesNotMatch(`${issued} ${voided}`, /40P01|deadlock/iu);
        assert.equal(voided, 'done');
        seen.add(issued === 'done' ? 'issued' : 'refused');
        const words = await x.charge(trip);
        if (issued === 'done')
          // What it charged for nothing is said at the next press.
          assert.match(
            words,
            /no supplier’s bill any more, and CAD 18\.00 was charged on/u,
          );
        else {
          assert.match(issued, /openItem\.lineSourceChanged/u);
          assert.deepEqual(await x.drafts(), [['144.00']]);
        }
      }
      assert.deepEqual([...seen].sort(), ['issued', 'refused']);
    });
  }),
);
