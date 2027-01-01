// postgres-suite: postgres-790 (estimate 110 s)
/**
 * LAST-RULES-1 on PostgreSQL, the same company with the link the other way
 * round: a wish names the errand it is for, so one errand may have several.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { expeditions } from '../helpers/bought-cost-days.js';
import { BY_WISH, tripSteps } from '../helpers/bought-cost-steps.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';

test('bought lines that name the line', { timeout: 900_000 }, (t) =>
  withRepairWorld('bought-cost-named', tripSteps(BY_WISH), async (w) => {
    const x = await expeditions(w);
    await t.test('two wishes for one errand are added up', async () => {
      const trip = await x.trip('Two wishes');
      const errand = await x.errand(trip, 'Ropes');
      const [one, two] = [
        await x.wish(trip, { for_the_errand: errand }, { worth: '80' }),
        await x.wish(trip, { for_the_errand: errand }, { worth: '40' }),
      ];
      await x.home(trip);
      assert.deepEqual(await x.issue(), ['144.00']);
      // 95.00 for the first; the second is still to come at 40.00: 135.00.
      await x.note([{ trip, wish: one.line, amount: '95', count: '10' }]);
      assert.equal(await x.ready(trip), 'CAD 18.00');
      await x.charge(trip);
      assert.deepEqual(await x.issue(), ['18.00']);
      // The second came in at 45.00: 140.00 in all, 6.00 more, once.
      await x.note([{ trip, wish: two.line, amount: '45', count: '10' }]);
      await x.charge(trip);
      assert.deepEqual(await x.issue(), ['6.00']);
      assert.match(await x.charge(trip), /Nothing new to bill/u);
      assert.equal(await x.ready(trip), null);
      assert.deepEqual((await x.bills()).map(({ amounts }) => amounts).sort(), [
        ['144.00'],
        ['18.00'],
        ['6.00'],
      ]);
    });
    await t.test('a bill never changes company under its lines', async () => {
      const trip = await x.trip('Ours');
      const errand = await x.errand(trip, 'Ropes');
      const { line } = await x.wish(trip, { for_the_errand: errand });
      const note = await x.note([
        { trip, wish: line, amount: '135', count: '10' },
      ]);
      const other = await w.secondCompany('Other', 'OTHER');
      // The keys of the database hold a bill, its lines and what they name in
      // one company, so no figure of another one can stand behind a line.
      await assert.rejects(
        w.pool.query(
          `UPDATE north_star_module.${await tableOf(w.pool, note.id)} SET legal_entity_id = $1 WHERE record_id = $2`,
          [other, note.id],
        ),
        { code: '23503' },
      );
    });
  }),
);

/** The table a record stands in; the test puts one in another company by hand,
 * which no page can do either. */
async function tableOf(
  pool: {
    query: (
      sql: string,
      values?: unknown[],
    ) => Promise<{ rows: { name: string }[] }>;
  },
  recordId: string,
): Promise<string> {
  const { rows } = await pool.query(
    `SELECT table_name AS name FROM information_schema.columns
      WHERE table_schema = 'north_star_module' AND column_name = 'legal_entity_id'`,
  );
  for (const { name } of rows)
    if (
      (
        await pool.query(
          `SELECT 1 AS name FROM north_star_module."${name}" WHERE record_id = $1`,
          [recordId],
        )
      ).rows.length
    )
      return `"${name}"`;
  throw new Error('no such record');
}
