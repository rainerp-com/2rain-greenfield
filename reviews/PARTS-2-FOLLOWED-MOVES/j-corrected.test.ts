/** A hand-over of before the start that is taken back after it, and a return
 * that is taken back over an end: done, or refused whole with a way left. */
import '../../test/helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  applyCustomizationPatches,
  draftStockedBooking,
} from '../../packages/customization/src/index.js';
import {
  draftSlotCorrections,
  slotCorrectionsTargets,
} from '../../packages/customization/src/booking-slot-corrections.js';
import { COMPANY } from '../../test/agent/agent-world.js';
import { withBookedNumbers } from '../../test/helpers/booked-number-world.js';
import { firstPartyAuthored } from '../../test/helpers/customization-fixture.js';
import { followedWorld, PIECES } from '../../test/helpers/followed-world.js';
import { corrector } from '../../test/helpers/hire-correct-world.js';
import { NS } from '../../test/helpers/line-stock-world.js';
import { seatStaffAccount } from '../../test/helpers/stock-tracking-owner.js';
import { comesIn } from '../../test/helpers/tracked-documents.js';
import { note, restate, said } from './lib.js';

const booking = draftStockedBooking(firstPartyAuthored, 'Visit', {
  record: 'Tool',
  itemLink: 'Stock item',
  homeLink: 'Kept at',
  outLink: 'Out at',
  exchange: true,
})!;
const booked = applyCustomizationPatches(firstPartyAuthored, [booking]);
assert.equal(booked.status, 'applied');
const corrections = draftSlotCorrections(
  slotCorrectionsTargets(booked.authored),
  {
    action: 'allowCorrections',
    slotId: `${NS}slot.custom_visit_tool`,
  },
);

test(
  'corrections of a booking over a start and over an end',
  { timeout: 900_000 },
  () =>
    withBookedNumbers(
      'read-followed-corrected',
      async (w) => {
        const { tenantId, environmentId } = w.line.app.runtime.identity;
        const scope = { tenantId, environmentId };
        const follow = followedWorld(
          w.pool,
          scope,
          await seatStaffAccount(w.pool, scope, 'staff-owner'),
        );
        await follow.declare();
        await follow.carry();
        const { correct } = corrector(w.world, 'custom_visit', 'tool');
        const wait = () => new Promise((r) => setTimeout(r, 1200));
        const over = (
          item: string,
          place: string,
          a: string | null,
          b: string | null,
        ) => restate(w.pool, COMPANY, item, place, a, b, '1');

        const lamp = await w.pages.item('none', 'Lamp');
        await comesIn(w.world, lamp, w.yard, [['', '1']]);
        const one = await w.book(await w.tool('L-1', lamp), 'One');
        await wait();
        await one.handOver();
        await over(lamp, w.out, null, 'L-1');
        await follow.begin(COMPANY, PIECES, lamp);
        const a = await said(correct(one.visit, { takeBack: true }));
        note('a hand-over of before the start taken back', [
          a,
          await w.held(lamp),
        ]);
        // It would be dated at the hand-over, when L-1 was not there: refused whole.
        assert.match(a, /booking\.(stockShortThen|stockFollowedLater)/u);
        assert.deepEqual(await w.held(lamp), { 'L-1@out': '1' });
        // The ordinary way back is open.
        assert.equal(await said(one.giveBack()), 'done');
        assert.deepEqual(await w.held(lamp), { 'L-1': '1' });

        const two = await w.book(
          await w.tool(
            'M-1',
            await (async () => {
              const mast = await w.pages.item('unit', 'Mast');
              await comesIn(w.world, mast, w.yard, [['M-1', '1']]);
              return (made = mast);
            })(),
          ),
          'Two',
        );
        await wait();
        await two.handOver();
        await wait();
        await two.giveBack();
        await over(made, w.yard, 'M-1', null);
        await follow.end(COMPANY, PIECES, made);
        const b = await said(correct(two.visit, { takeBack: true }));
        note('a return taken back over an end', [b, await w.held(made)]);
        if (b === 'done')
          assert.deepEqual(await w.held(made), { '-@out': '1' });
        else {
          assert.match(b, /booking\.(stockShortThen|stockFollowedLater)/u);
          assert.deepEqual(await w.held(made), { '-': '1' });
        }
      },
      { more: [corrections] },
    ),
);
let made = '';
