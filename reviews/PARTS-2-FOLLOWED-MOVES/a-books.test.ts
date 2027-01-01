/** Table A: to the piece and the cent, two companies in books. */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY as SHOP } from '../../test/agent/agent-world.js';
import { withBillPrice } from '../../test/helpers/bill-price-world.js';
import { RENTAL, shippedMoves } from '../../test/helpers/company-move-world.js';
import { followedApart } from '../../test/helpers/followed-apart.js';
import { restate, under } from './lib.js';

test('A: pieces and cents of both companies', { timeout: 900_000 }, async (t) =>
  withBillPrice('read-moves-books', async (w) => {
    const { pool } = w;
    const { m, scope } = await shippedMoves(w);
    await m.company(RENTAL, 'Rental', true);
    await m.pair(SHOP, RENTAL);
    const at = { tenantId: scope.t, environmentId: scope.e };
    const apart = await followedApart(pool, at, [RENTAL, SHOP]);
    const tallow = await w.item('TALLOW');
    await w.lot(tallow, '4', '3');
    await w.lot(tallow, '6', '4.5');
    const stands = async (
      when: string,
      shop: number[],
      rental: number[],
      numbers: Record<string, number>,
    ) => {
      assert.deepEqual(
        [await m.book(SHOP, tallow), await m.book(RENTAL, tallow)],
        [shop, rental],
        when,
      );
      assert.deepEqual(await under(pool, RENTAL, tallow), numbers, when);
      assert.deepEqual(
        await under(pool, SHOP, tallow),
        shop[0] ? { '-': shop[0] } : {},
        when,
      );
      assert.deepEqual(
        [await m.onHand(SHOP, tallow), await m.onHand(RENTAL, tallow)],
        [shop[0], rental[0]],
        when,
      );
      await m.agrees(SHOP, when);
      await m.agrees(RENTAL, when);
    };
    const since = /Send it back as a new move/u;
    const line = (quantity: string, more: object = {}) => [
      { item: tallow, quantity, ...more },
    ];
    await t.test('A0 to A9', async () => {
      await stands('A0', [10, 3900], [0, 0], {});
      const a1 = await m.move(m.goods(SHOP, RENTAL, line('4')));
      await stands('A1', [6, 2340], [4, 1560], { '-': 4 });
      await restate(pool, RENTAL, tallow, w.location, null, 'T-1', '4');
      await apart.follows(RENTAL, tallow, 'batch');
      await stands('A2', [6, 2340], [4, 1560], { 'T-1': 4 });
      await m.refused({ undoes: a1.moved.moveId }, since);
      await stands('A3', [6, 2340], [4, 1560], { 'T-1': 4 });
      const a4 = await m.move(
        m.goods(SHOP, RENTAL, line('3', { arrives: 'T-2' })),
      );
      await stands('A4', [3, 1170], [7, 2730], { 'T-1': 4, 'T-2': 3 });
      const a5 = await m.move(
        m.goods(RENTAL, SHOP, line('2', { number: 'T-1' })),
      );
      await stands('A5', [5, 1950], [5, 1950], { 'T-1': 2, 'T-2': 3 });
      await m.move({ undoes: a5.moved.moveId });
      await stands('A6', [3, 1170], [7, 2730], { 'T-1': 4, 'T-2': 3 });
      await restate(pool, RENTAL, tallow, w.location, 'T-1', null, '4');
      await restate(pool, RENTAL, tallow, w.location, 'T-2', null, '3');
      await apart.ends(RENTAL, tallow, 'batch');
      await stands('A7', [3, 1170], [7, 2730], { '-': 7 });
      await m.refused({ undoes: a4.moved.moveId }, since);
      await stands('A8', [3, 1170], [7, 2730], { '-': 7 });
      await m.move(m.goods(RENTAL, SHOP, line('7')));
      await stands('A9', [10, 3900], [0, 0], {});
    });
  }),
);
