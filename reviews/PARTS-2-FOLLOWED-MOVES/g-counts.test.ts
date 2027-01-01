/** Counts of one company over both days. */
import '../../test/helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../../test/agent/agent-world.js';
import { withBookedNumbers } from '../../test/helpers/booked-number-world.js';
import { NS } from '../../test/helpers/line-stock-world.js';
import { BATCHES, followedWorld } from '../../test/helpers/followed-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../../test/helpers/stock-tracking-owner.js';
import { comesIn } from '../../test/helpers/tracked-documents.js';
import { misfits, note, restate, said, under } from './lib.js';

test('C: counts', { timeout: 900_000 }, async (t) =>
  withBookedNumbers('read-followed-counts', async (w) => {
    const { tenantId, environmentId } = w.line.app.runtime.identity;
    const scope = { tenantId, environmentId };
    const seat = await seatStaffAccount(w.pool, scope, 'staff-owner');
    await switchStockTracking(w.pool, scope, seat, COMPANY);
    const follow = followedWorld(w.pool, scope, seat);
    await follow.declare();
    await follow.carry();
    const over = (
      item: string,
      place: string,
      a: string | null,
      b: string | null,
      n = '1',
    ) => restate(w.pool, COMPANY, item, place, a, b, n);

    const f = (name: string) => `${NS}field.stock_count_line_${name}`;
    const open = async (place = w.yard) => {
      const o = (name: string) => `${NS}option.stock_count_${name}`;
      const { recordId } = await w.world.create('stock_count', {
        state: o('state_draft'),
        kind: o('kind_initial'),
        counted_at: new Date().toISOString(),
        location_id: place,
        count_type: o('count_type_cycle'),
        counting_mode: o('counting_mode_open'),
        reason_code: 'CYCLE',
        reason_narrative: 'Counted',
      });
      const press = async (verb: string) =>
        w.world.invoke(`stock_count_${verb}`, {
          recordId,
          expectedRevision: (await w.world.read('stock_count', recordId))
            .revision,
        });
      await press('start');
      return { recordId, press };
    };
    const lines = async (count: string, of: string, physical: string) => {
      const line = `${NS}entity.stock_count_line`;
      const { rows } = await w.pool.query<{
        id: string;
        r: number;
        item: string;
        e: string;
      }>(
        `SELECT record_id::text AS id,revision::int AS r,${w.line.column(line, f('item_id'))}::text AS item,trim_scale(${w.line.column(line, f('expected_quantity'))})::text AS e
           FROM ${w.line.table(line)} WHERE ${w.line.relation(`${NS}relation.stock_count_line_session`)}=$1`,
        [count],
      );
      assert.ok(
        rows.some((row) => row.item === of),
        'the count has no line of it',
      );
      for (const row of rows)
        await w.world.invoke('stock_count_line_update', {
          recordId: row.id,
          expectedRevision: row.r,
          patch: {
            [f('physical_quantity')]: row.item === of ? physical : row.e,
          },
        });
    };
    await t.test('a count over the start and over the end', async () => {
      const nail = await w.pages.item('none', 'Nail');
      await comesIn(w.world, nail, w.yard, [['', '20']]);
      const first = await open();
      await lines(first.recordId, nail, '18');
      await over(nail, w.yard, null, 'N-1', '20');
      await follow.begin(COMPANY, BATCHES, nail);
      const reviewed = await said(first.press('review'));
      note('count of before the start reviewed', reviewed);
      assert.notEqual(reviewed, 'done');
      assert.equal(await said(first.press('cancel')), 'done');
      assert.deepEqual(await w.held(nail), { 'N-1': '20' });
      const second = await open();
      await lines(second.recordId, nail, '18');
      assert.equal(await said(second.press('review')), 'done');
      // It is reviewed, and then the company ends.
      await over(nail, w.yard, 'N-1', null, '20');
      await follow.end(COMPANY, BATCHES, nail);
      const posted = await said(second.press('post'));
      note('count reviewed before the end, posted after', posted);
      assert.notEqual(posted, 'done');
      assert.equal(await said(second.press('cancel')), 'done');
      const third = await open();
      await lines(third.recordId, nail, '17');
      assert.equal(await said(third.press('review')), 'done');
      assert.equal(await said(third.press('post')), 'done');
      assert.deepEqual(await w.held(nail), { '-': '17' });
    });

    await t.test('a count posted beside the start', async () => {
      const ends: string[] = [];
      for (const [round, place] of [w.out, w.line.van, w.yard].entries()) {
        const tack = await w.pages.item('none', `Tack ${String(round)}`);
        await comesIn(w.world, tack, place, [['', '20']]);
        const one = await open(place);
        await lines(one.recordId, tack, '18');
        await one.press('review');
        const [posted, began] = await Promise.all([
          said(one.press('post')),
          said(
            new Promise((r) => setTimeout(r, round * 60)).then(() =>
              follow.beginHeld(
                COMPANY,
                BATCHES,
                tack,
                place,
                () => new Promise((r) => setTimeout(r, 100)),
              ),
            ),
          ),
        ]);
        ends.push(`${posted} / ${began}`);
        assert.deepEqual(await misfits(w.pool, COMPANY, tack), []);
        assert.deepEqual(await under(w.pool, COMPANY, tack), {
          '-': posted === 'done' ? 18 : 20,
        });
        if (posted !== 'done')
          assert.equal(await said(one.press('cancel')), 'done');
      }
      note('count beside start', ends);
      assert.doesNotMatch(ends.join(), /deadlock/iu);
    });
  }),
);
