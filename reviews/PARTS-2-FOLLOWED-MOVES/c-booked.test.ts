/** Bookings, counts and offers of one company over both days. */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../../test/agent/agent-world.js';
import { withBookedNumbers } from '../../test/helpers/booked-number-world.js';
import { NS } from '../../test/helpers/line-stock-world.js';
import { BATCHES, followedWorld, PIECES } from '../../test/helpers/followed-world.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../../test/helpers/stock-tracking-owner.js';
import { comesIn } from '../../test/helpers/tracked-documents.js';
import { misfits, note, restate, said } from './lib.js';

test('C: bookings, counts and offers', { timeout: 900_000 }, async (t) =>
  withBookedNumbers('read-followed-booked', async (w) => {
    const { tenantId, environmentId } = w.line.app.runtime.identity;
    const scope = { tenantId, environmentId };
    const seat = await seatStaffAccount(w.pool, scope, 'staff-owner');
    await switchStockTracking(w.pool, scope, seat, COMPANY);
    const follow = followedWorld(w.pool, scope, seat);
    await follow.declare();
    await follow.carry();
    const over = (item: string, place: string, a: string | null, b: string | null, n = '1') =>
      restate(w.pool, COMPANY, item, place, a, b, n);

    await t.test('two pieces out over the start, given back at once; one exchanged', async () => {
      const stand = await w.pages.item('none', 'Easel');
      await comesIn(w.world, stand, w.yard, [['', '3']]);
      const [a, b, c] = [await w.tool('E-1', stand), await w.tool('E-2', stand), await w.tool('E-3', stand)];
      const [one, two] = [await w.book(a, 'One'), await w.book(b, 'Two')];
      await one.handOver();
      await two.handOver();
      await over(stand, w.out, null, 'E-1');
      await over(stand, w.out, null, 'E-2');
      await over(stand, w.yard, null, 'E-3');
      await follow.begin(COMPANY, PIECES, stand);
      const both = await Promise.all([said(one.exchange(c)), said(two.giveBack())]);
      note('exchange and return at once', both);
      if (both[0] !== 'done') note('exchange again', await said(one.exchange(c)));
      assert.deepEqual(await w.held(stand), { 'E-1': '1', 'E-2': '1', 'E-3@out': '1' });
      await one.giveBack();
      assert.deepEqual(await w.held(stand), { 'E-1': '1', 'E-2': '1', 'E-3': '1' });
    });

    await t.test('a return beside the very start', async () => {
      const ends: string[] = [];
      for (let round = 0; round < 3; round += 1) {
        const stand = await w.pages.item('none', `Frame ${String(round)}`);
        await comesIn(w.world, stand, w.yard, [['', '1']]);
        const unit = await w.tool(`F-${String(round)}`, stand);
        const hire = await w.book(unit, 'Hire');
        await hire.handOver();
        const [back, began] = await Promise.all([
          said(hire.giveBack()),
          said(new Promise((r) => setTimeout(r, round * 60)).then(() =>
            follow.beginHeld(COMPANY, PIECES, stand, w.out, () => new Promise((r) => setTimeout(r, 100))))),
        ]);
        ends.push(`${back} / ${began}`);
        assert.deepEqual(await misfits(w.pool, COMPANY, stand), []);
        const held = Object.values(await w.held(stand)).reduce((s, n) => s + Number(n), 0);
        assert.equal(held, 1);
      }
      note('return beside start', ends);
      assert.doesNotMatch(ends.join(), /deadlock/iu);
    });

    await t.test('an offer over a start and over an end can be let go', async () => {
      const glue = await w.pages.item('none', 'Glue');
      await comesIn(w.world, glue, w.yard, [['', '5']]);
      const before = await w.reserve(glue, null as never, '2');
      await over(glue, w.yard, null, 'G-1', '5');
      await follow.begin(COMPANY, BATCHES, glue);
      note('offer of before the start let go', await said(before.letGo()));
      const during = await w.reserve(glue, 'G-1', '2');
      await over(glue, w.yard, 'G-1', null, '5');
      await follow.end(COMPANY, BATCHES, glue);
      note('offer of before the end let go', await said(during.letGo()));
      const after = await w.reserve(glue, null as never, '5');
      await after.letGo();
      assert.deepEqual(await w.held(glue), { '-': '5' });
    });

    const f = (name: string) => `${NS}field.stock_count_line_${name}`;
    const open = async () => {
      const o = (name: string) => `${NS}option.stock_count_${name}`;
      const { recordId } = await w.world.create('stock_count', {
        state: o('state_draft'), kind: o('kind_initial'), counted_at: new Date().toISOString(), location_id: w.yard,
        count_type: o('count_type_cycle'), counting_mode: o('counting_mode_open'), reason_code: 'CYCLE', reason_narrative: 'Counted',
      });
      const press = async (verb: string) =>
        w.world.invoke(`stock_count_${verb}`, { recordId, expectedRevision: (await w.world.read('stock_count', recordId)).revision });
      await press('start');
      return { recordId, press };
    };
    const lines = async (count: string, of: string, physical: string) => {
      const all = await w.world.list(`${NS}query.stock_count_line_list`);
      for (const line of all)
        if (line.relations?.[`${NS}relation.stock_count_line_session`] === count || JSON.stringify(line).includes(count))
          await w.world.invoke('stock_count_line_update', {
            recordId: line.recordId, expectedRevision: line.revision,
            patch: { [f('physical_quantity')]: line.values[f('item_id')] === of ? physical : String(line.values[f('expected_quantity')] ?? '0') },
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
    void randomUUID;
  }),
);
