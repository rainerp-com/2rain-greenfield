// postgres-suite: postgres-724 (estimate 165 s)
/**
 * MADE-COST-1, part 4, example D: a cart made for 450.00 is kept as own
 * equipment and goes back into stock after 60.00 of wear, by hand:
 *
 * | step                         | stock   | equipment | worn   | profit |
 * | the cart is finished         |  450.00 |           |        |        |
 * | it becomes own equipment     |    0.00 |    450.00 |        |   0.00 |
 * | six months of 10.00          |         |    450.00 | -60.00 | -60.00 |
 * | back into stock              |  390.00 |      0.00 |   0.00 |        |
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ownEquipmentWorld, UNIT } from '../helpers/own-equipment-world.js';
import { ns } from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'MADE-COST-1: a cart that stays becomes own equipment at its cost, and goes back less its wear',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'own-equipment',
      async ({ connection, pool }) => {
        const w = await ownEquipmentWorld('own-equipment', connection, pool);
        try {
          const part = await w.item('PART');
          await w.shelf([[part, '9', '397']]);
          const out = await w.place('OUT');
          const nothingApart = async () =>
            assert.deepEqual(await w.reconciled(), [
              { difference: '0', first: null },
            ]);
          const books = async (...codes: readonly string[]) => {
            const all = await w.ledger();
            return codes.map((code) => all[code] ?? '0.00');
          };
          /** A finished cart with its number, and the record of it: 397.00 of
           * parts and 53.00 of work done outside. */
          let n = 0;
          const cart = async (item: string, cost = '53') => {
            const name = `SN-${String(++n)}`;
            const job = await w.making(`Job ${name}`, item, '1', [[part, '1']]);
            await w.take(job.recordId);
            await w.outsideBill(job.recordId, cost);
            const finish = await w.finished(job.recordId, item, '1', {
              serial: name,
            });
            await w.putIn(finish);
            const { recordId } = await w.world.create(
              UNIT,
              { name },
              { stock_item: item, available_at: w.main, out_at: out },
            );
            return { unit: recordId, finish };
          };
          const numbered = { tracking: `${ns}option.item_tracking_unit` };
          const SIX_YEARS = {
            months: '45',
            ready: await (async () => {
              const { rows } = await pool.query<{ day: string }>(
                "SELECT (now() AT TIME ZONE 'America/Edmonton')::date::text AS day",
              );
              return rows[0]!.day;
            })(),
          };
          const item = await w.item('CART', numbered);
          const first = await cart(item);

          await t.test(
            'the act is offered with what the piece stands at, and only the one that fits',
            async () => {
              assert.deepEqual(await w.offered(first.unit), [
                'becomeEquipment',
              ]);
              const { text } = await w.read(
                'becomeEquipment',
                first.unit,
                null,
              );
              assert.match(text, /CAD 450\.00/u);
              assert.match(text, /1500 Equipment/u);
              assert.match(
                (await w.read('backToStock', first.unit, {})).text,
                /This is not own equipment/u,
              );
            },
          );

          // Another one in stock beside it, and what its form starts with.
          const second = await cart(item);
          const { seen } = await w.read('becomeEquipment', second.unit, null);
          assert.ok(seen?.kind === 'ask', JSON.stringify(seen));
          const equipment = (
            seen.asks as readonly { id: string; value?: string }[]
          ).find(({ id }) => id === 'account')!.value!;
          assert.match(
            equipment,
            /^[0-9a-f-]{36}$/u,
            'the one account is not filled in',
          );
          const become = (unit: string, more: Record<string, string> = {}) =>
            w.agreed('becomeEquipment', unit, {
              ...SIX_YEARS,
              account: equipment,
              ...more,
            });

          await t.test(
            'D: 450.00 leaves stock and stands as equipment; no profit and no cost of sales',
            async () => {
              const before = await w.ledger();
              const text = await become(first.unit);
              assert.match(text, /10\.00 of wear in a month/u);
              const after = await w.ledger();
              const moved = Object.fromEntries(
                Object.keys(after).flatMap((code) => {
                  const by = Math.round(
                    (Number(after[code]) - Number(before[code] ?? 0)) * 100,
                  );
                  return by ? [[code, by]] : [];
                }),
              );
              assert.deepEqual(moved, { '1200': -45000, '1500': 45000 });
              assert.deepEqual(await w.held(item), ['1', '450.00']);
              assert.deepEqual(
                (await w.register(first.unit)).map(({ cost, name }) => [
                  cost,
                  name,
                ]),
                [['45000', 'SN-1']],
              );
              assert.deepEqual(await w.offered(first.unit), ['backToStock']);
              assert.match(
                (await w.read('becomeEquipment', first.unit, null)).text,
                /own equipment already/u,
              );
              await nothingApart();
            },
          );

          await t.test(
            'own equipment goes out and comes back without stock, and one in stock with it',
            async () => {
              const stock = await w.held(item);
              const shelf = await w.u.onHand(w.main, item);
              const visit = await w.u.confirmedVisit(first.unit);
              const gone = await visit.handOver();
              assert.equal(
                await w.u.onHand(w.main, item),
                shelf,
                'a piece of the shelf went with it',
              );
              assert.equal(await w.u.onHand(out, item), 0);
              assert.match(
                (await w.read('backToStock', first.unit, {})).text,
                /This piece is out/u,
              );
              await visit.giveBack(gone.revision);
              assert.equal(await w.u.onHand(w.main, item), shelf);
              assert.deepEqual(await w.held(item), stock);
            },
          );

          await t.test(
            'asked for by kind, the own one and the new one are both there: neither takes the piece of the other',
            async () => {
              await w.u.confirmedVisit(second.unit);
              const { rows } = await pool.query<{ key: string }>(
                'SELECT resource_key::text AS key FROM platform.booking_resources WHERE record_id=ANY($1)',
                [[first.unit, second.unit]],
              );
              assert.equal(rows.length, 2);
              const lacking = await w.scoped(async (db, release) => [
                (
                  await db.query<{ keys: string[] }>(
                    `SELECT north_star_internal.booking_kind_unstocked($1,$2,$3,'{}','{}',NULL,NULL,0,NULL)::text[] AS keys`,
                    [w.scope[0], w.scope[1], rows.map(({ key }) => key)],
                  )
                ).rows[0]!.keys,
                (
                  await db.query<{ units: string[] }>(
                    'SELECT north_star_internal.stock_units_gone($1,$2,$3,$4,$5)::text[] AS units',
                    [
                      w.scope[0],
                      w.scope[1],
                      release,
                      `${ns}entity.${UNIT}`,
                      [first.unit],
                    ],
                  )
                ).rows[0]!.units,
              ]);
              assert.deepEqual(
                lacking,
                [[], []],
                'own equipment takes a piece of the shelf',
              );
            },
          );

          await t.test(
            'wear that is not posted yet is asked for first',
            async () => {
              await w.monthsAgo(first.unit, 6);
              assert.match(
                (await w.read('backToStock', first.unit, {})).text,
                /Post its wear up to \d{4}-\d{2} first/u,
              );
            },
          );

          await t.test(
            'D: after 60.00 of wear it is back in stock at 390.00, and the other keeps its own share',
            async () => {
              assert.equal(await w.wornUp(first.unit, 1000), 6);
              const before = await books('1200', '1500', '1590', '6300');
              assert.deepEqual(before.slice(1), ['450.00', '-60.00', '60.00']);
              const text = await w.agreed('backToStock', first.unit, {});
              assert.match(
                text,
                /comes back at CAD 390\.00: it cost CAD 450\.00 and CAD 60\.00 is worn/u,
              );
              assert.match(
                text,
                /Each of the 2 in stock will then stand at CAD 420\.00/u,
              );
              const after = await books('1200', '1500', '1590', '6300');
              assert.deepEqual(after.slice(1), ['0.00', '0.00', '60.00']);
              assert.equal(
                Math.round((Number(after[0]) - Number(before[0])) * 100),
                39000,
              );
              assert.deepEqual(await w.held(item), ['2', '840.00']);
              assert.ok(
                (await w.register(first.unit))[0]!.gone,
                'the asset stays open',
              );
              await nothingApart();
            },
          );

          await t.test(
            'there and back again: the same record becomes equipment twice',
            async () => {
              await become(first.unit);
              assert.deepEqual(
                (await w.register(first.unit)).map(({ cost }) => cost),
                ['45000', '42000'],
              );
              await w.agreed('backToStock', first.unit, {});
              assert.deepEqual(await w.held(item), ['2', '840.00']);
              await nothingApart();
            },
          );

          await t.test(
            'the same day it is the exact opposite, and the finish can still be undone',
            async () => {
              const own = await w.item('CARTB', numbered);
              const { unit, finish } = await cart(own);
              const before = await w.ledger();
              await become(unit);
              await assert.rejects(w.undone(finish, '1').then(w.takeOut));
              const text = await w.agreed('backToStock', unit, {});
              assert.match(text, /taken back exactly/u);
              assert.deepEqual(await w.ledger(), before);
              assert.equal((await w.register(unit))[0]!.withdrawn, true);
              await w.takeOut(await w.undone(finish, '1'));
              assert.deepEqual(await w.held(own), ['0', '0.00']);
              await nothingApart();
            },
          );

          await t.test(
            'the register does not withdraw it, and names the way back',
            async () => {
              const own = await w.item('CARTC', numbered);
              const { unit } = await cart(own);
              await become(unit);
              const { asset } = (await w.register(unit))[0]!;
              await assert.rejects(
                w.scoped((db) =>
                  db.query(
                    'SELECT north_star_internal.fixed_asset_withdrawable(a) FROM platform.fixed_assets a WHERE asset_id=$1',
                    [asset],
                  ),
                ),
                /fixedAsset\.fromStock/u,
              );
            },
          );

          await t.test(
            'a piece that is out, a wrong answer and a missing right are refused in words',
            async () => {
              const own = await w.item('CARTD', numbered);
              const { unit } = await cart(own);
              const visit = await w.u.confirmedVisit(unit);
              const gone = await visit.handOver();
              assert.match(
                (await w.read('becomeEquipment', unit, null)).text,
                /This piece is out/u,
              );
              await visit.giveBack(gone.revision);
              for (const [more, said] of [
                [{ residual: '450' }, /less than what it cost/u],
                [{ months: '0' }, /"kind":"(?:refused|ask)"/u],
                [
                  { ready: '2020-01-01' },
                  /ready on \d{4}-\d{2}-\d{2} or later/u,
                ],
              ] as const)
                assert.match(
                  (
                    await w.read('becomeEquipment', unit, {
                      ...SIX_YEARS,
                      account: equipment,
                      ...more,
                    })
                  ).text,
                  said,
                );
              // Without the right to see what stock costs nothing is told.
              await pool.query(
                "UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id='northstar.ledger:permission.assets_configure' AND revoked_at IS NULL",
              );
              const { text } = await w.read('becomeEquipment', unit, null);
              assert.match(text, /You need the rights/u);
              assert.doesNotMatch(text, /450/u);
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
