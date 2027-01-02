// postgres-suite: postgres-410 (estimate 150 s)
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
  FIXED,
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
        assert.match(
          words,
          /what is still to come is not known/u,
          `${name}, said instead: ${words}`,
        );
        assert.doesNotMatch(words, /CAD|makes/u, name);
        assert.deepEqual(await x.drafts(), [['144.00']], name);
      }
      // A unit is one however it is typed: 10 of 10 came, for 130.00.
      const same = await started('Capitals', '150');
      await x.note([
        {
          trip: same.trip,
          wish: same.wish,
          amount: '130',
          count: '10',
          measure: 'Pcs ',
        },
      ]);
      assert.match(await x.home(same.trip), /CAD 12\.00 more is billed/u);
      // As dear as the order or dearer: nothing is to come in any unit, and
      // that nobody knows how many it was is said.
      const { trip, wish } = await started('Whole lot');
      await x.note([{ trip, wish, amount: '135', count: '1', measure: 'lot' }]);
      const words = await x.home(trip);
      assert.match(words, /CAD 18\.00 more is billed/u);
      assert.match(words, /so more of it may still come/u);
    });

    await t.test('a part still to come is said with its amount', async () => {
      const { trip, wish } = await started('To come');
      await x.note([{ trip, wish, amount: '65', count: '5' }]);
      const words = await x.home(trip);
      assert.match(
        words,
        /Ropes on To come: CAD 60\.00 of it is still to come, at the order’s price\./u,
      );
      assert.deepEqual(await x.issue(), ['144.00', '6.00']);
      await x.note([{ trip, wish, amount: '41', count: '3' }]);
      // 65.00, 41.00 and 2 pieces at 12.00: 130.00, 6.00 more than was billed.
      const row = await x.readyRow(trip);
      assert.equal(row?.amount, 'CAD 6.00');
      assert.match(row.says!.join(' '), /CAD 24\.00 of it is still to come/u);
      await x.note([{ trip, wish, amount: '29', count: '2' }]);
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
    await t.test('a line that moved keeps its supplier’s bill', async () => {
      const { trip, wish, errand } = await started('Old place');
      const there = await x.trip('New place');
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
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

    await t.test('but none that came where it no longer stood', async () => {
      // Moved on Monday, billed on Tuesday: 6 pieces here and 4 there.
      const split = async (here: string, other: string, wish: string) => {
        await x.note([
          { trip: here, wish, amount: '84', count: '6' },
          { trip: other, wish, amount: '56', count: '4' },
        ]);
        const words = await x.home(here);
        assert.match(words, /makes CAD 43\.20 less/u);
        assert.match(words, /is a cost of another record/u);
        assert.doesNotMatch(words, /more is billed/u);
        assert.deepEqual(await x.drafts(), [['144.00']]);
      };
      const first = await started('Written here');
      const meant = await x.trip('Meant for');
      await move(first.trip, { lines: [first.errand], into: meant });
      await split(meant, first.trip, first.wish);
      // Moved, and the move taken back: it stands where it stood.
      const back = await started('Back again');
      const away = await x.trip('Away');
      await move(back.trip, { lines: [back.errand], into: away });
      assert.match(
        await move(back.trip, { lines: [], into: 'back' }),
        /1 line/u,
      );
      await split(back.trip, away, back.wish);
    });

    await t.test('billed on, then the supplier’s bill is void', async () => {
      const { trip, wish } = await started('Void later');
      const note = await x.note([{ trip, wish, amount: '135', count: '10' }]);
      await x.home(trip);
      assert.deepEqual(await x.issue(), ['144.00', '18.00']);
      assert.equal(await x.ready(trip), null);
      assert.equal(await x.voided(NOTE, note.id), 'done');
      const LESS =
        /Ropes.* has no supplier’s bill any more, which makes CAD 18\.00 less/u;
      assert.match(await x.charge(trip), LESS);
      const row = await x.readyRow(trip);
      assert.equal(row?.amount, null);
      assert.match(row.says!.join(' '), LESS);
      await x.without(`${NOTE}_read`, async () => {
        const said = (await x.readyRow(trip))!.says!.join(' ');
        assert.match(said, /was taken back after a difference/u);
        assert.doesNotMatch(said, /18|Ropes/u);
      });
      assert.deepEqual(await x.drafts(), []);
    });

    await t.test('a part given back is not billed again', async () => {
      const { trip, wish } = await started('Goodwill');
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      await x.home(trip);
      await x.issue();
      await x.give('5');
      for (const press of ['first', 'second']) {
        const words = await x.charge(trip);
        assert.match(words, /Nothing new to bill/u, `${press}: ${words}`);
        assert.doesNotMatch(words, /credited|less/u, press);
        assert.deepEqual(await x.drafts(), [], press);
        assert.equal(await x.readyRow(trip), null, press);
      }
    });

    await t.test('what was credited in full counts as not billed', async () => {
      const { trip, wish } = await started('Credited');
      const note = await x.note([{ trip, wish, amount: '135', count: '10' }]);
      await x.home(trip);
      await x.issue();
      assert.equal(await x.voided(NOTE, note.id), 'done');
      // 5.00 of the 18.00 is given back: 13.00 is still charged for nothing.
      await x.give('5');
      assert.match(await x.charge(trip), /which makes CAD 13\.00 less/u);
      await x.give('13');
      assert.doesNotMatch(await x.charge(trip), /less/u);
      assert.equal(await x.readyRow(trip), null);
      // Billed by the supplier once more: the client owes the 18.00 again.
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      assert.equal(await x.ready(trip), 'CAD 18.00');
      const words = await x.charge(trip);
      assert.match(words, /CAD 18\.00 more is billed/u);
      assert.match(words, /CAD 18\.00 of what was billed more .* credited/u);
      assert.deepEqual(await x.issue(), ['18.00']);
      assert.match(await x.charge(trip), /Nothing new to bill/u);
      assert.equal(await x.ready(trip), null);
    });

    await t.test('agreed as one total since: the true reason', async () => {
      const PLAIN = FIXED.replace('fixed_sum', 'plain');
      const { trip, wish, errand } = await started('Agreed since');
      await w.edit(ERRAND, errand, { sort: PLAIN });
      await x.home(trip);
      await x.issue();
      await x.note([{ trip, wish, amount: '135', count: '10' }]);
      await x.charge(trip);
      await x.issue();
      await w.move(TRIP, trip, 'go_again');
      // Nobody makes it a total while a bill of it stands ...
      assert.match(
        await said(w.edit(ERRAND, errand, { sort: FIXED })),
        /cannot change: it is on issued client bills/u,
      );
      // ... but its owner can give the choice another meaning in Customize,
      // which leaves a line as this puts it.
      await relabel(w.pool, errand, PLAIN, FIXED);
      const words = await x.home(trip);
      assert.match(words, /agreed as one total now.* makes CAD 18\.00 less/u);
      assert.doesNotMatch(words, /no supplier’s bill any more/u);
    });

    await t.test(
      'a void beside an Issue: one of two true answers',
      async (r) => {
        const won = { issue: 0, void: 0 };
        for (let round = 0; round < 12; round += 1) {
          const { trip, wish } = await started(`Both ${String(round)}`);
          const note = await x.note([
            { trip, wish, amount: '135', count: '10' },
          ]);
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
          if (issued === 'done') won.issue += 1;
          else {
            won.void += 1;
            assert.match(issued, /openItem\.lineSourceChanged/u);
          }
          const words = await x.charge(trip);
          if (issued === 'done') assert.match(words, /makes CAD 18\.00 less/u);
          else assert.deepEqual(await x.drafts(), [['144.00']]);
        }
        r.diagnostic(
          `Issue was first ${String(won.issue)} times, the void ${String(won.void)}`,
        );
      },
    );
  }),
);

/** One stored choice of a record, put as another; no page can do this. */
async function relabel(
  pool: {
    query: (
      sql: string,
      values?: unknown[],
    ) => Promise<{
      rows: { at: string; name: string }[];
      rowCount: number | null;
    }>;
  },
  recordId: string,
  from: string,
  to: string,
): Promise<void> {
  const { rows: tables } = await pool.query(
    `SELECT table_name AS name, '' AS at FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'archived_at'`,
  );
  for (const { name } of tables) {
    const { rows } = await pool.query(
      `SELECT e.key AS at, '' AS name FROM north_star_module."${name}" r, jsonb_each_text(to_jsonb(r)) e
        WHERE r.record_id = $1 AND e.value = $2`,
      [recordId, from],
    );
    if (!rows[0]) continue;
    const { rowCount } = await pool.query(
      `UPDATE north_star_module."${name}" SET "${rows[0].at}" = $1 WHERE record_id = $2`,
      [to, recordId],
    );
    assert.equal(rowCount, 1);
    return;
  }
  throw new Error('no such record');
}
