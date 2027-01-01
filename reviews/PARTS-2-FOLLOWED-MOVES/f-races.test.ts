/** A beginning and an end against a move and a receipt at the same moment. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY as SHOP } from '../../test/agent/agent-world.js';
import { withBillPrice } from '../../test/helpers/bill-price-world.js';
import { RENTAL, shippedMoves } from '../../test/helpers/company-move-world.js';
import { followedApart } from '../../test/helpers/followed-apart.js';
import { BATCHES, followedWorld } from '../../test/helpers/followed-world.js';
import { misfits, note, said } from './lib.js';

test('E: races in books', { timeout: 900_000 }, async (t) =>
  withBillPrice('read-moves-races', async (w) => {
    const { pool } = w;
    const { m, scope } = await shippedMoves(w);
    await m.company(RENTAL, 'Rental', true);
    await m.pair(SHOP, RENTAL);
    const at = { tenantId: scope.t, environmentId: scope.e };
    await followedApart(pool, at, [RENTAL, SHOP]);
    const follow = followedWorld(
      pool,
      at,
      (
        await pool.query<{ p: string }>(
          "SELECT principal_id::text AS p FROM platform.staff_accounts WHERE display_name='Tracking specimen' ORDER BY principal_id LIMIT 1",
        )
      ).rows[0]!.p,
    );
    await t.test(
      'E: a beginning beside a move, and beside a receipt',
      async () => {
        const ends: string[] = [];
        for (let round = 0; round < 8; round += 1) {
          const one = await w.item(`RACE${String(round)}`);
          await w.lot(one, '5', '2');
          const go = m.goods(SHOP, RENTAL, [{ item: one, quantity: '2' }]);
          const shown = m.said(await m.preview(go));
          // The receiver or the sender begins, sooner or later than the press.
          const who = round % 2 ? SHOP : RENTAL;
          const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
          const [moved, began, received] = await Promise.all([
            said(wait(round > 3 ? 120 : 0).then(() => m.confirm(go, shown))),
            said(
              wait(round < 2 ? 0 : 150 * (round % 3)).then(() =>
                follow.beginHeld(who, BATCHES, one, w.location, () =>
                  wait(150),
                ),
              ),
            ),
            said(w.lot(one, '1', '2')),
          ]);
          ends.push(
            [who === SHOP ? 'shop' : 'rental', moved, began, received].join(
              ' / ',
            ),
          );
          for (const c of [SHOP, RENTAL])
            assert.deepEqual(
              await misfits(pool, c, one),
              [],
              `${ends.at(-1)!}`,
            );
          const [a, b] = [await m.book(SHOP, one), await m.book(RENTAL, one)];
          const more = received === 'done' ? 1 : 0;
          assert.deepEqual(
            [a[0]! + b[0]!, a[1]! + b[1]!],
            [5 + more, 1000 + 200 * more],
            ends.at(-1),
          );
          await m.agrees(SHOP, 'race');
          await m.agrees(RENTAL, 'race');
        }
        // An end beside a move of numbered goods and a receipt with a number.
        for (let round = 0; round < 4; round += 1) {
          const one = await w.item(`STOP${String(round)}`);
          await w.lot(one, '5', '2');
          await follow.begin(RENTAL, BATCHES, one);
          await m.move(
            m.goods(SHOP, RENTAL, [
              { item: one, quantity: '4', arrives: 'Z-1' },
            ]),
          );
          const go =
            round % 2
              ? m.goods(RENTAL, SHOP, [
                  { item: one, quantity: '2', number: 'Z-1' },
                ])
              : m.goods(SHOP, RENTAL, [
                  { item: one, quantity: '1', arrives: 'Z-2' },
                ]);
          const shown = m.said(await m.preview(go));
          const [moved, ended] = await Promise.all([
            said(m.confirm(go, shown)),
            said(
              new Promise((r) => setTimeout(r, round * 90)).then(() =>
                follow.end(RENTAL, BATCHES, one),
              ),
            ),
          ]);
          ends.push(`end: ${moved} / ${ended}`);
          assert.deepEqual(await misfits(pool, RENTAL, one), [], ends.at(-1));
          const [a, b] = [await m.book(SHOP, one), await m.book(RENTAL, one)];
          assert.deepEqual(
            [a[0]! + b[0]!, a[1]! + b[1]!],
            [5, 1000],
            ends.at(-1),
          );
        }
        note('races', ends);
        assert.doesNotMatch(ends.join(), /deadlock/iu);
      },
    );
  }),
);
