// postgres-suite: postgres-619 (estimate 15 s)
/**
 * CURRENCY-1 slice 2, the arithmetic of a use, with the figures worked out by
 * hand (section 10 of the record): what a paper lets go of when a part of it is
 * settled, and the gain or loss that follows. Whatever the parts, and whichever
 * are taken back in between, a paper that is settled carries nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

const cents = (amount: string) => Math.round(Number(amount) * 100);

test('a paper lets go of its share, and the last use takes the rest', async (t) => {
  await withEphemeralPostgres('currency-uses', async ({ pool }) => {
    const client = await pool.connect();
    try {
      await runMigrations(client, await loadMigrations('db/migrations'));
      const worth = async (amount: string, rate: string) =>
        Number(
          (
            await client.query<{ home: string }>(
              "SELECT north_star_internal.currency_home_total($1,$2,'USD','CAD')::text AS home",
              [cents(amount), rate],
            )
          ).rows[0]!.home,
        );
      const letGo = async (carried: number, used: number, left: number) =>
        Number(
          (
            await client.query<{ home: string }>(
              'SELECT north_star_internal.currency_let_go($1,$2,$3)::text AS home',
              [carried, used, left],
            )
          ).rows[0]!.home,
        );
      const result = async (direction: string, paid: number, paper: number) =>
        (
          await client.query<{ told: string }>(
            "SELECT result||' '||control_side||home AS told FROM north_star_internal.currency_use_result($1,$2,$3)",
            [direction, paid, paper],
          )
        ).rows[0]?.told ?? 'none';

      await t.test('the figures by hand', async () => {
        for (const [bill, rate, parts, wanted] of [
          ['1000.00', '1.35', [['1000.00', '1.38']], [[138_000, 135_000, 0]]],
          [
            '1000.00',
            '1.35',
            [
              ['500.00', '1.38'],
              ['500.00', '1.38'],
            ],
            [
              [69_000, 67_500, 67_500],
              [69_000, 67_500, 0],
            ],
          ],
          ['100.00', '1.35', [['100.00', '1.38']], [[13_800, 13_500, 0]]],
          [
            '1000.00',
            '1.3527',
            [
              ['333.33', '1.38'],
              ['333.33', '1.3655'],
              ['333.34', '1.3412'],
            ],
            [
              [46_000, 45_090, 90_180],
              [45_516, 45_089, 45_091],
              [44_708, 45_091, 0],
            ],
          ],
        ] as const) {
          let left = cents(bill);
          let carried = await worth(bill, rate);
          for (const [at, [amount, day]] of parts.entries()) {
            const paid = await worth(amount, day);
            const gone = await letGo(carried, cents(amount), left);
            carried -= gone;
            left -= cents(amount);
            assert.deepEqual([paid, gone, carried], wanted[at]);
          }
          assert.deepEqual([left, carried], [0, 0]);
        }
      });
      await t.test(
        'more is a gain where it is owed to us, a loss where we owe',
        async () => {
          assert.equal(await result('payable', 138_000, 135_000), 'loss C3000');
          assert.equal(await result('payable', 139_240, 135_000), 'loss C4240');
          assert.equal(await result('payable', 44_708, 45_091), 'gain D383');
          assert.equal(
            await result('receivable', 138_000, 135_000),
            'gain D3000',
          );
          assert.equal(
            await result('receivable', 130_000, 135_000),
            'loss C5000',
          );
          assert.equal(await result('receivable', 135_000, 135_000), 'none');
        },
      );
      await t.test(
        'drawn series, with parts taken back in between, end at nothing',
        async () => {
          // The database works the whole series out, so many can be drawn.
          await client.query(`CREATE FUNCTION pg_temp.series(seed double precision) RETURNS text LANGUAGE plpgsql AS $$
          DECLARE left_money numeric; carried numeric; used numeric; gone numeric; whole numeric; home numeric;
            uses numeric[] := '{}'; shares numeric[] := '{}'; at integer; BEGIN
            PERFORM setseed(seed);
            whole := 1 + floor(random() * 5000000); home := north_star_internal.currency_home_total(whole, round((0.2 + random() * 2)::numeric, 4), 'USD', 'CAD');
            left_money := whole; carried := home;
            FOR step IN 1..12 LOOP
              IF cardinality(uses) > 0 AND random() < 0.3 THEN
                at := 1 + floor(random() * cardinality(uses));
                left_money := left_money + uses[at]; carried := carried + shares[at];
                uses := uses[:at-1] || uses[at+1:]; shares := shares[:at-1] || shares[at+1:];
              ELSIF left_money > 0 THEN
                used := least(left_money, 1 + floor(random() * whole / 3));
                gone := north_star_internal.currency_let_go(carried, used, left_money);
                IF gone < 0 OR gone > carried THEN RETURN 'more than it carries'; END IF;
                uses := uses || used; shares := shares || gone; left_money := left_money - used; carried := carried - gone; END IF;
              IF (left_money = 0) AND carried <> 0 THEN RETURN 'a cent stays'; END IF; END LOOP;
            IF left_money > 0 THEN carried := carried - north_star_internal.currency_let_go(carried, left_money, left_money); END IF;
            RETURN CASE WHEN carried = 0 THEN 'nothing' ELSE 'a cent stays' END; END $$`);
          const { rows } = await client.query<{ ended: string; n: string }>(
            'SELECT pg_temp.series(i / 20001.0) AS ended, count(*)::text AS n FROM generate_series(1, 20000) i GROUP BY 1',
          );
          assert.deepEqual(rows, [{ ended: 'nothing', n: '20000' }]);
        },
      );
    } finally {
      client.release();
    }
  });
});
