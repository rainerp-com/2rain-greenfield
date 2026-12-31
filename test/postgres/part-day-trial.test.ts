// postgres-suite: postgres-990 (estimate 150 s)
/**
 * PARTS-2, TRIAL, NOT TO SHIP: one item that two own companies share is followed
 * by batch in one of them from a day on, with movements before and after it.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { companyMoves, HUT, VAN } from '../helpers/company-move-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partOwner } from '../helpers/part-rows-trial-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const BATCHES = 'made.up:part.batches';
const NUMBERS = 'made.up:part.numbers';
const said = (run: Promise<unknown>) =>
  run.then(
    () => 'posted',
    (error: Error & { cause?: Error }) =>
      `${error.message} ${error.cause?.message ?? ''}`,
  );

test(
  'an item is followed in one company from a day on',
  { timeout: 900_000 },
  () =>
    withStockDocuments(
      'part',
      async (w) => {
        const p = await partReturns(w, true);
        const m = await companyMoves(w, p);
        await m.company(VAN, 'Van', false);
        await m.company(HUT, 'Hut', false);
        const scope = { tenantId: w.scope.t, environmentId: w.scope.e };
        const seat = await seatStaffAccount(w.pool, scope, 'staff-owner');
        for (const one of [VAN, HUT])
          await switchStockTracking(w.pool, scope, seat, one);
        const owner = partOwner(w.pool, scope, seat);
        const candle = await p.newItem();
        const today = (
          await w.pool.query<{ d: string }>(
            'SELECT north_star_internal.inventory_business_period($1,clock_timestamp())::text AS d',
            [scope.tenantId],
          )
        ).rows[0]!.d;
        const row = (
          company: string,
          part: string,
          becomes: 'begun' | 'ending',
          answer: string,
          day = today,
        ) =>
          owner.row({
            company,
            part,
            becomes,
            thing: candle,
            day,
            question: 'stock.followed',
            answer,
          });

        // Before the day: both only count.
        await m.adjust(VAN, candle, '10');
        await m.adjust(HUT, candle, '5');
        // The start: what lies there goes off by quantity, the row, and on again by batch.
        await m.adjust(VAN, candle, '-10');
        await row(VAN, BATCHES, 'begun', 'batch');
        assert.match(
          await said(row(VAN, NUMBERS, 'begun', 'unit')),
          /part\.oneAnswer/u,
        );
        await m.adjust(VAN, candle, '10', 'L-1');
        assert.equal(await m.onHand(VAN, candle), 10);

        // After it: each company as it chose, on the very same item.
        assert.match(
          await said(m.adjust(VAN, candle, '1')),
          /tracking number|TRACKING_NUMBER_REQUIRED/iu,
        );
        assert.equal(await said(m.adjust(VAN, candle, '-4', 'L-1')), 'posted');
        assert.equal(await said(m.adjust(HUT, candle, '1')), 'posted');
        assert.match(
          await said(m.adjust(HUT, candle, '1', 'L-9')),
          /not tracked|NOT_TRACKED/iu,
        );
        assert.deepEqual(
          [await m.onHand(VAN, candle), await m.onHand(HUT, candle)],
          [6, 6],
        );

        // A move from the one that only counts to the one that follows.
        const over = await m.preview(
          m.goods(HUT, VAN, [{ item: candle, quantity: '2' }]),
        );
        console.log(
          '# HUT to VAN without a number:',
          JSON.stringify(over).slice(0, 700),
        );
        const numbered = await m.preview(
          m.goods(HUT, VAN, [{ item: candle, quantity: '2', number: 'L-1' }]),
        );
        console.log(
          '# HUT to VAN with a number:',
          JSON.stringify(numbered).slice(0, 700),
        );
        const back = await m.preview(
          m.goods(VAN, HUT, [{ item: candle, quantity: '2', number: 'L-1' }]),
        );
        console.log(
          '# VAN to HUT with its number:',
          JSON.stringify(back).slice(0, 700),
        );

        // A day of its own: nothing is posted before it any more.
        const rope = await p.newItem();
        const tomorrow = new Date(Date.parse(today) + 86_400_000)
          .toISOString()
          .slice(0, 10);
        await owner.row({
          company: VAN,
          part: BATCHES,
          becomes: 'begun',
          thing: rope,
          day: tomorrow,
          question: 'stock.followed',
          answer: 'batch',
        });
        console.log(
          '# dated before the day:',
          (await said(m.adjust(VAN, rope, '1'))).slice(0, 300),
        );
        assert.notEqual(await said(m.adjust(VAN, rope, '1')), 'posted');
        assert.equal(await said(m.adjust(HUT, rope, '1')), 'posted');

        // While it ends, what lies there still asks its number.
        await row(VAN, BATCHES, 'ending', 'batch');
        assert.equal(await said(m.adjust(VAN, candle, '-1', 'L-1')), 'posted');
        assert.match(
          await said(m.adjust(VAN, candle, '-1')),
          /tracking number|TRACKING_NUMBER_REQUIRED/iu,
        );
        console.log(
          '# new goods in while it ends:',
          (await said(m.adjust(VAN, candle, '1', 'L-3'))).slice(0, 300),
        );
      },
      true,
      'purchases',
    ),
);
