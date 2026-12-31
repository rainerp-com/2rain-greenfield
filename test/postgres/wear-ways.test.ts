// postgres-suite: postgres-859 (estimate 14 s)
/**
 * WEAR-1 on PostgreSQL: what an asset wears in each month, by every way, on
 * both sides to the cent; a way that changes in the middle; and the books when
 * it is taken back, withdrawn or sold there.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { straightLinePeriod } from '../../packages/canonical-model/src/fixed-asset-depreciation.js';
import {
  halfFirstYear,
  spreadDecliningBalance,
} from '../../packages/domain/src/schedules/spread.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { FALLING, SAME, sumOf, wearWorld } from '../helpers/wear-world.js';

const same = (cost: bigint, salvage: bigint, months: number) =>
  Array.from({ length: months }, (_, k) =>
    straightLinePeriod(cost - salvage, months, k + 1),
  );
const falling = (percent: string) => {
  const [whole = '0', part = ''] = percent.split('.');
  const digits = whole.padStart(3, '0');
  const yearlyRate = `${digits.slice(0, -2)}.${digits.slice(-2)}${part}`;
  return (costMinor: bigint, salvageMinor: bigint, lifeMonths: number) =>
    spreadDecliningBalance({
      costMinor,
      salvageMinor,
      lifeMonths,
      inService: '2025-01-10',
      yearlyRate,
      formula: 'yearlyOpeningValue',
      switchToStraightLine: true,
    }).map(({ amountMinor }) => amountMinor);
};
/** The same numbers every time: a small generator with a fixed start. */
const drawn = (() => {
  let state = 20261229;
  return (below: number) => {
    state = (Math.imul(state, 1103515245) + 12345) & 0x7fffffff;
    return Math.floor((state / 0x80000000) * below);
  };
})();

test('the ways an asset wears', { timeout: 600_000 }, async (t) => {
  await withEphemeralPostgres('wear-ways', async ({ pool, connection }) => {
    const w = await wearWorld(pool, connection);
    try {
      const a = await w.company();
      const b = await w.company();

      await t.test(
        'several hundred drawn wears are the same to the cent in SQL and in spread.ts',
        async () => {
          const cases = Array.from({ length: 600 }, (_, n) => {
            const cost = 1 + drawn(10 ** (1 + drawn(9)));
            const life = 1 + drawn(n % 40 === 0 ? 1200 : 121);
            const rate = `${String(drawn(100))}.${String(1 + drawn(9999)).padStart(4, '0')}`;
            return {
              way: n % 3 === 0 ? SAME : FALLING,
              rate: n % 3 === 0 ? null : rate,
              half: life >= 12 && n % 2 === 0 ? 1 + drawn(12) : null,
              cost: String(cost),
              residual: String(drawn(4) ? drawn(cost) : 0),
              life,
            };
          });
          const { rows } = await w.admin.query<{ n: number; all: string[] }>(
            `SELECT n::int, north_star_internal.wear_months(x->>'way',(x->>'rate')::numeric,(x->>'half')::int,(x->>'cost')::bigint,(x->>'residual')::bigint,
                (x->>'life')::int,1,p.m)::text[] AS all
               FROM jsonb_array_elements($1::jsonb) WITH ORDINALITY u(x,n)
               CROSS JOIN LATERAL (SELECT north_star_internal.wear_length((x->>'life')::int,(x->>'half')::int) AS m) p ORDER BY n`,
            [JSON.stringify(cases)],
          );
          for (const [at, one] of cases.entries()) {
            const way = one.rate === null ? same : falling(one.rate);
            const [cost, residual] = [BigInt(one.cost), BigInt(one.residual)];
            const wanted = one.half
              ? halfFirstYear(way, {
                  costMinor: cost,
                  salvageMinor: residual,
                  lifeMonths: one.life,
                  monthsLeft: one.half,
                })
              : way(cost, residual, one.life);
            assert.deepEqual(
              rows[at]!.all.map(BigInt),
              wanted,
              `SQL and spread.ts differ: ${JSON.stringify(one)}`,
            );
            assert.equal(sumOf(wanted), cost - residual);
            assert.ok(wanted.every((amount) => amount >= 0n));
          }
        },
      );

      await t.test(
        'one month alone, and a part of the months, are what the whole says',
        async () => {
          const { rows } = await w.admin.query<{ apart: number }>(
            `SELECT count(*)::int AS apart FROM (VALUES ('straightLine',NULL::numeric),('fallingBalance',37.5)) v(way,rate), (VALUES (3),(12),(NULL::int)) h(half),
                LATERAL (SELECT north_star_internal.wear_months(way,rate,half,987654,1234,40,1,z.m) AS whole FROM north_star_internal.wear_length(40,half) z(m)) z, generate_series(1,37) k
              WHERE whole[k:k+5] IS DISTINCT FROM north_star_internal.wear_months(way,rate,half,987654,1234,40,k,least(k+5,cardinality(whole)))`,
          );
          assert.equal(rows[0]!.apart, 0);
        },
      );

      await t.test(
        'falling 30 % ends at the value left over, without a jump in the last month',
        async () => {
          const van = await w.asset(a, 4_000_000, {
            lifeMonths: 60,
            residual: '400000',
            method: FALLING,
            rate: '30',
          });
          const all = await w.months(van);
          assert.equal(all.length, 60);
          // 40,000.00 at 30 %: 12,000.00 in the first year, 8,400.00 in the second.
          assert.equal(sumOf(all.slice(0, 12)), 1_200_000n);
          assert.equal(sumOf(all.slice(12, 24)), 840_000n);
          assert.equal(sumOf(all), 3_600_000n);
          const apart = all.at(-1)! - all.at(-2)!;
          assert.ok(
            apart >= -1n && apart <= 1n,
            `the last month jumps by ${String(apart)}`,
          );
        },
      );

      await t.test(
        'half in the first year is half of a year in the financial year it is ready in',
        async () => {
          for (const [starts, inService, left] of [
            [1, '2025-10-10', 3],
            [1, '2025-12-31', 1],
            [1, '2025-01-01', 12],
            [7, '2025-10-10', 9],
            [7, '2025-06-30', 1],
          ] as const) {
            await w.yearStarts(starts);
            for (const [terms, year] of [
              [{ method: SAME }, 240_000n],
              [{ method: FALLING, rate: '30' }, 360_000n],
            ] as const) {
              const all = await w.months(
                await w.asset(a, 1_200_000, {
                  lifeMonths: 60,
                  halfFirst: true,
                  inService,
                  ...terms,
                }),
              );
              assert.equal(all.length, left + 54);
              assert.equal(
                sumOf(all.slice(0, left)) * 2n,
                year,
                `the first financial year is not half of a year, with ${String(left)} months left`,
              );
              assert.equal(sumOf(all), 1_200_000n);
            }
          }
          await w.yearStarts(1);
        },
      );

      await t.test('the two examples worked out by hand', async () => {
        const said = {
          method: FALLING,
          rate: '30',
          lifeMonths: 60,
          residual: '100000',
          inService: '2025-10-10',
        };
        const of = (...groups: readonly (readonly [number, number])[]) =>
          groups.flatMap(([n, amount]) =>
            Array<bigint>(n).fill(BigInt(amount)),
          );
        assert.deepEqual(
          await w.months(await w.asset(a, 1_000_000, said)),
          of([12, 25_000], [12, 17_500], [12, 12_250], [24, 10_125]),
        );
        const half = await w.months(
          await w.asset(a, 1_000_000, { ...said, halfFirst: true }),
        );
        // 104.125 a month, cut on the running total, never comes: equal
        // months of 105.50 are more.
        assert.deepEqual(
          half,
          of([3, 50_000], [12, 21_250], [12, 14_875], [30, 10_550]),
        );
        // And 12,000.00 in equal months: 1,200.00 in the first financial year.
        const plain = await w.months(
          await w.asset(a, 1_200_000, {
            method: SAME,
            lifeMonths: 60,
            inService: '2025-10-10',
            halfFirst: true,
          }),
        );
        assert.deepEqual(plain, of([3, 40_000], [54, 20_000]));
      });

      await t.test(
        'an asset set up before is the same in every month',
        async () => {
          for (const [cost, residual, life] of [
            [100_000, 0, 3],
            [123_457, 1_000, 36],
            [4, 0, 6],
            [999_999, 7, 121],
          ] as const) {
            // As it was said before there was a choice.
            const old = await w.asset(a, cost, {
              method: SAME,
              lifeMonths: life,
              residual: String(residual),
            });
            assert.deepEqual(
              await w.months(old),
              same(BigInt(cost), BigInt(residual), life),
              'an asset of before wears another amount',
            );
          }
        },
      );

      await t.test(
        'a third way is a row and its function: the register takes it as it is',
        async () => {
          await w.admin.query(
            `CREATE FUNCTION north_star_internal.wear_way_at_once(value bigint, residual bigint, months integer, rate numeric, first integer, last integer)
               RETURNS bigint[] LANGUAGE sql IMMUTABLE AS $$
               SELECT array_agg(CASE WHEN k=1 THEN value-residual ELSE 0 END ORDER BY k) FROM generate_series(first,last) k $$`,
          );
          await w.admin.query(
            "INSERT INTO platform.wear_ways VALUES('atOnce','All of it in the first month','wear_way_at_once',false,30)",
          );
          const c = await w.company();
          const one = await w.asset(c, 50_000, {
            method: 'atOnce',
            lifeMonths: 3,
          });
          assert.deepEqual(await w.post(c, one, 1, 3), [50_000n, 0n, 0n]);
          assert.equal((await w.books(c)).worn, -50_000);
        },
      );

      await t.test(
        'a way that changes in the middle works from the first month that is not booked',
        async () => {
          const c = await w.company();
          const one = await w.asset(c, 240_000, { method: SAME });
          assert.deepEqual(await w.post(c, one, 1, 3), [
            10_000n,
            10_000n,
            10_000n,
          ]);
          const seen = await w.choose(c, {
            wearAssetNumber: one.number,
            wearWay: FALLING,
            wearRate: '90',
          });
          assert.equal(seen.from, '2025-04');
          assert.deepEqual(new Set(seen.before), new Set(['10000']));
          assert.equal(seen.before.length, 21);
          // On the 2,100.00 it stood at then.
          assert.deepEqual(
            seen.after.map(BigInt),
            falling('90')(210_000n, 0n, 21),
          );
          assert.deepEqual(
            await w.post(c, one, 4, 6),
            [15_750n, 15_750n, 15_750n],
            'the changed months are not booked by the new way',
          );
          assert.equal((await w.books(c)).worn, -77_250);

          // Turned back past the change, a month is what it was when it was booked.
          await w.takeBack(c, one, 6, 3);
          assert.deepEqual(await w.post(c, one, 3, 4), [10_000n, 15_750n]);

          // And back to the way of before, from month 5; it ends at nothing.
          const back = await w.choose(c, {
            wearAssetNumber: one.number,
            wearWay: SAME,
          });
          assert.equal(sumOf(back.after), 194_250n);
          assert.equal(sumOf(await w.months(one)), 240_000n);
          await w.post(c, one, 5, 24);
          const end = await w.books(c);
          assert.deepEqual(
            [end.machines, end.worn, end.wear],
            [240_000, -240_000, 240_000],
          );
          await assert.rejects(
            w.plan(c, {
              wearAssetNumber: one.number,
              wearWay: FALLING,
              wearRate: '30',
            }),
            /fixedAsset\.fullyDepreciated/u,
          );
        },
      );

      await t.test(
        'the last thing said counts, also when it was said for an earlier month',
        async () => {
          const c = await w.company();
          const one = await w.asset(c, 240_000);
          await w.post(c, one, 1, 4);
          await w.choose(c, {
            wearAssetNumber: one.number,
            wearWay: FALLING,
            wearRate: '90',
          });
          await w.takeBack(c, one, 4, 2);
          // Month 2 wears as before, and the change still waits from month 5: to
          // stay with the old way for good is therefore something to say.
          const stays = await w.choose(c, {
            wearAssetNumber: one.number,
            wearWay: SAME,
          });
          assert.notDeepEqual(stays.before, stays.after);
          assert.deepEqual(new Set(stays.after), new Set(['10000']));
          assert.deepEqual(
            new Set(await w.months(one)),
            new Set([10_000n]),
            'an older change came back',
          );
          await assert.rejects(
            w.plan(c, { wearAssetNumber: one.number, wearWay: SAME }),
            /fixedAsset\.wearSame/u,
          );
        },
      );

      await t.test(
        'a change is taken back while no month is booked under it, and gives what was before to the cent',
        async () => {
          const c = await w.company();
          const one = await w.asset(c, 1_000_000, {
            method: FALLING,
            rate: '30',
            residual: '100000',
            lifeMonths: 60,
          });
          await w.post(c, one, 1, 15);
          const was = await w.months(one);
          const of = { wearAssetNumber: one.number };
          await assert.rejects(
            w.plan(c, { ...of, wearWay: '-' }),
            /fixedAsset\.wearNoChange/u,
          );
          await w.choose(c, { ...of, wearWay: SAME });
          assert.notDeepEqual(await w.months(one), was);
          const back = await w.choose(c, { ...of, wearWay: '-' });
          assert.deepEqual(back.after.map(BigInt), was.slice(15));
          assert.deepEqual(
            await w.months(one),
            was,
            'what was before the change did not come back',
          );
          // Of two changes the first one holds again.
          await w.choose(c, { ...of, wearWay: SAME });
          const equal = await w.months(one);
          await w.choose(c, { ...of, wearWay: FALLING, wearRate: '80' });
          await w.choose(c, { ...of, wearWay: '-' });
          assert.deepEqual(await w.months(one), equal);
          await w.post(c, one, 16);
          await assert.rejects(
            w.plan(c, { ...of, wearWay: '-' }),
            /fixedAsset\.wearBooked: 2026-04/u,
            'a change with a booked month was taken back',
          );
          await w.takeBack(c, one, 16, 16);
          await w.choose(c, { ...of, wearWay: '-' });
          assert.deepEqual(await w.months(one), was);
        },
      );

      await t.test(
        'half a year is said before the first month, and its year is not broken',
        async () => {
          const c = await w.company();
          const one = await w.asset(c, 240_000);
          const half = {
            wearAssetNumber: one.number,
            wearWay: SAME,
            wearHalfFirst: 'yes',
          } as const;
          const seen = await w.choose(c, half);
          assert.equal(seen.after.length, 30);
          // Taken back it is gone, with the six months it put at the end.
          await w.choose(c, { wearAssetNumber: one.number, wearWay: '-' });
          assert.equal((await w.months(one)).length, 24);
          await w.choose(c, half);
          await w.post(c, one, 1, 2);
          assert.equal((await w.books(c)).worn, -10_000);
          await assert.rejects(
            w.plan(c, { ...half, wearHalfFirst: 'no' }),
            /fixedAsset\.halfBooked/u,
          );
          const other = { ...half, wearWay: FALLING, wearRate: '50' };
          await assert.rejects(
            w.plan(c, other),
            /fixedAsset\.halfYear: 2026-01/u,
          );
          await w.post(c, one, 3, 12);
          // Left empty it counts as no; yes is all it needs.
          await assert.rejects(
            w.plan(c, {
              wearAssetNumber: one.number,
              wearWay: FALLING,
              wearRate: '50',
            }),
            /fixedAsset\.halfBooked/u,
          );
          const after = await w.choose(c, other);
          assert.equal(after.from, '2026-01');
          assert.equal(after.after.length, 18);
          assert.equal(sumOf(await w.months(one)), 240_000n);
          // All turned back, the half year goes too, and so do its six months.
          await w.takeBack(c, one, 12, 1);
          await w.choose(c, { ...half, wearHalfFirst: 'no' });
          assert.deepEqual(
            await w.months(one),
            Array<bigint>(24).fill(10_000n),
          );
          await assert.rejects(
            w.asset(c, 1_000, {
              lifeMonths: 11,
              method: SAME,
              halfFirst: true,
            }),
            /fixedAsset\.halfLife/u,
          );
        },
      );

      await t.test(
        'withdrawn in the middle, nothing of its wear is left; sold in the middle, the books agree',
        async () => {
          const c = await w.company();
          const terms = {
            method: FALLING,
            rate: '40',
            halfFirst: true,
            residual: '20000',
          };
          const one = await w.asset(c, 240_000, terms);
          const other = await w.asset(c, 240_000, terms);
          await w.post(c, one, 1, 14);
          const worn = Number(sumOf(await w.post(c, other, 1, 14)));
          const withdrawable = () =>
            w.inside(
              'SELECT north_star_internal.fixed_asset_withdrawable(a) FROM platform.fixed_assets a WHERE asset_id=$1',
              [one.id],
            );
          await assert.rejects(withdrawable(), /fixedAsset\.depreciationLive/u);
          await w.takeBack(c, one, 14, 1);
          await withdrawable();
          assert.equal((await w.books(c)).worn, -worn);
          assert.equal((await w.books(c)).wear, worn);

          const sell = (date: string, gain: number) =>
            w.call('platform.fixed_asset_dispose($1,$2,$3)', [
              c.id,
              other.id,
              JSON.stringify({
                date,
                proceeds: '100000',
                proceedsAccountId: c.cash,
                expectedGain: String(gain),
              }),
            ]);
          const gain = 100_000 - (240_000 - worn);
          await assert.rejects(
            sell('2026-05-10', gain),
            /fixedAsset\.periodSkipped/u,
          );
          await sell('2026-03-10', gain);
          const end = await w.books(c);
          assert.equal(end.worn, 0);
          assert.equal(end.machines, 240_000);
          assert.equal(end.sold, -gain);
        },
      );

      await t.test(
        'sold after its six months more: the months of the half year count',
        async () => {
          const c = await w.company();
          const one = await w.asset(c, 12_000, {
            lifeMonths: 12,
            method: SAME,
            halfFirst: true,
          });
          await w.post(c, one, 1, 12);
          const sell = () =>
            w.call('platform.fixed_asset_dispose($1,$2,$3)', [
              c.id,
              one.id,
              JSON.stringify({
                date: '2026-08-01',
                proceeds: '0',
                proceedsAccountId: null,
                expectedGain: '0',
              }),
            ]);
          await assert.rejects(
            sell(),
            /fixedAsset\.periodSkipped/u,
            'an asset with half a year to wear was let go as if it were worn',
          );
          await w.post(c, one, 13, 18);
          await sell();
          assert.equal((await w.books(c)).machines, 0);
        },
      );

      await t.test(
        'what is new on an account takes its way; what is in use there and other accounts do not',
        async () => {
          const c = await w.company();
          const before = await w.asset(c, 240_000);
          const said = {
            wearAccountCode: '1500',
            wearWay: FALLING,
            wearRate: '30',
          };
          const seen = await w.choose(c, said);
          assert.equal(seen.inUse, 1);
          assert.deepEqual(
            seen.example.map(BigInt),
            falling('30')(100_000n, 0n, 60),
          );
          const next = await w.asset(c, 240_000);
          const van = await w.asset(c, 240_000, {}, 'vans');
          const plain = Array<bigint>(24).fill(10_000n);
          assert.deepEqual(await w.months(before), plain);
          assert.deepEqual(await w.months(van), plain);
          assert.deepEqual(
            await w.months(next),
            falling('30')(240_000n, 0n, 24),
            'new equipment does not take the way of its account',
          );
          await assert.rejects(w.plan(c, said), /fixedAsset\.wearSame/u);
          await w.choose(c, { wearAccountCode: '1500', wearWay: SAME });
          assert.deepEqual(await w.months(await w.asset(c, 240_000)), plain);
          assert.deepEqual(
            await w.months(next),
            falling('30')(240_000n, 0n, 24),
            'an asset in use lost its way',
          );
        },
      );

      await t.test(
        'refused by name: a wrong rate, both or neither, no such thing',
        async () => {
          const one = await w.asset(a, 240_000);
          const of = { wearAssetNumber: one.number };
          for (const [said, why] of [
            [{ ...of, wearWay: FALLING }, /rateNeeded/u],
            [{ ...of, wearWay: SAME, wearRate: '3' }, /rateUnasked/u],
            [{ ...of, wearWay: FALLING, wearRate: '0' }, /rateOutside/u],
            [{ ...of, wearWay: FALLING, wearRate: '100.5' }, /rateOutside/u],
            [{ ...of, wearWay: FALLING, wearRate: '1.23456' }, /rateOutside/u],
            [{ ...of, wearWay: 'nothing' }, /wayUnknown/u],
            [{ wearWay: SAME }, /wearOf/u],
            [{ ...of, wearAccountCode: '1500', wearWay: SAME }, /wearOf/u],
            [{ wearAccountCode: '1000', wearWay: SAME }, /accountRefused/u],
            [{ wearAccountCode: '9999', wearWay: SAME }, /accountUnknown/u],
            [{ wearAssetNumber: '99999', wearWay: SAME }, /assetUnknown/u],
          ] as const)
            await assert.rejects(w.plan(a, said), why, JSON.stringify(said));
        },
      );

      await t.test(
        'another company: its number is not there, and its accounts keep their own way',
        async () => {
          const theirs = await w.asset(a, 240_000);
          const said = { wearWay: FALLING, wearRate: '30' };
          await assert.rejects(
            w.plan(b, { ...said, wearAssetNumber: theirs.number }),
            /fixedAsset\.assetUnknown/u,
            'an asset of another company was found',
          );
          await w.choose(a, { ...said, wearAccountCode: '1510' });
          assert.deepEqual(
            await w.months(await w.asset(b, 240_000, {}, 'vans')),
            Array<bigint>(24).fill(10_000n),
            'the way of one company went to another',
          );
        },
      );

      await t.test(
        'a month booked between the reading and the yes: the yes changes nothing',
        async () => {
          const c = await w.company();
          const one = await w.asset(c, 240_000);
          const said = {
            wearAssetNumber: one.number,
            wearWay: FALLING,
            wearRate: '90',
          };
          const seen = await w.plan(c, said);
          await w.post(c, one, 1);
          await assert.rejects(
            w.agree(c, said, seen.digest),
            /fixedAsset\.reviewChanged/u,
            'a yes to other months was taken',
          );
          // Two people at once: one of them reads again.
          const { digest } = await w.plan(c, said);
          const both = await Promise.allSettled([
            w.agree(c, said, digest),
            w.agree(c, said, digest),
          ]);
          assert.deepEqual(both.map(({ status }) => status).sort(), [
            'fulfilled',
            'rejected',
          ]);
          // An amount confirmed before the change is not booked after it.
          await assert.rejects(
            w.call('platform.fixed_asset_depreciate($1,$2,$3,$4)', [
              c.id,
              one.id,
              '2025-02',
              10_000,
            ]),
            /fixedAsset\.previewChanged/u,
          );
        },
      );

      await t.test('what was said is never changed or removed', async () => {
        for (const table of [
          'fixed_asset_wear_changes',
          'fixed_asset_wear_choices',
        ])
          for (const sql of [
            `UPDATE platform.${table} SET version=version+100`,
            `DELETE FROM platform.${table}`,
            `TRUNCATE platform.${table}`,
          ])
            await assert.rejects(
              w.admin.query(sql),
              /fixedAsset\.immutable|ledger\.appendOnly/u,
              sql,
            );
        for (const table of [
          'wear_ways',
          'fixed_asset_wear_changes',
          'fixed_asset_wear_choices',
        ])
          await assert.rejects(
            w.as((client) => client.query(`SELECT FROM platform.${table}`)),
            /permission denied/u,
          );
      });
    } finally {
      await w.close();
    }
  });
});
