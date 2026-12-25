// postgres-suite: postgres-491 (estimate 745 s)
/**
 * PROOF-2, SCENARIOS-REPAIR.md S1 f and h, S2 c to e, S7, S9, S12, S13, S15, S21
 * to S24, S28, S30, S31, S37 and S38: hours and their price, what is found out
 * after the bill, parts by number and at cost, on PostgreSQL. Every expected
 * figure is the scenario's own. "TODAY WRONG" says what the program does now
 * and what is expected; it turns red when the cure is in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as days from '../helpers/proof2-repair-hours-days.js';
import { HOURS_STEPS } from '../helpers/proof2-repair-hours-steps.js';
import {
  markedFree,
  onOurOwn,
  works,
} from '../helpers/proof2-repair-own-days.js';
import { workshop, type Workshop } from '../helpers/proof2-repair-shop.js';
import { withRepairWorld } from '../helpers/proof2-repair-world.js';

test('repair jobs, hours and corrections', { timeout: 1_500_000 }, (t) =>
  withRepairWorld('proof2-repair-hours', HOURS_STEPS, async (world) => {
    const w = await workshop(world);
    await w.payRate((await w.job('Pay rate', [])).id, '30');
    const say = (name: string, run: (shop: Workshop) => Promise<void>) =>
      t.test(name, () => run(w));
    await say(
      'S1 f a visit billed whole is not billed again when it is raised; the 20.00 more is a line of its own, once',
      days.visit,
    );
    await say(
      'S1 h an invoice typed by hand for the same customer is named by its number',
      days.typedFirst,
    );
    await say(
      'TODAY WRONG S2 c, S2 d, S24: no press adds or changes a clocked entry; expected 3.50 or 2.50 hours and 105.00 or 75.00, got 3.00 and 90.00 while 32.00 is billed or credited by hand',
      days.lateHours,
    );
    await say('S9 the hourly price of a job', days.hourlyPrice);
    await say(
      'S12 a job without a mark is billed when a person presses, 182.00; a part at 0.00 is left out and named',
      days.freeOfCharge,
    );
    const own = await works(w);
    await t.test(
      'S12 marked free of charge: the bill buttons are pressed and nothing is owed; the mark off, 182.00',
      () => markedFree(w, own),
    );
    await t.test(
      'S7 a job on our own machine costs 37.50 and is not billed when pressed: no invoice',
      () => onOurOwn(w, own),
    );
    let agreed: Awaited<ReturnType<typeof days.agreedPrice>> | undefined;
    await t.test(
      'S13 one agreed price, 150.00 on one line by its own button',
      async () => {
        agreed = await days.agreedPrice(w);
      },
    );
    await t.test(
      'TODAY WRONG S13: beside the agreed 150.00 the buttons for the real work bill 214.00, 364.00 owed, expected nothing new to bill',
      () => {
        assert.deepEqual(agreed, { more: '214.00', owed: '364.00' });
      },
    );
    await say(
      'S15 tax once for the document, 1.01; its catalog, registration and account have no page',
      days.tax,
    );
    await say('S21 one clock at a time', days.oneClock);
    await say(
      'TODAY WRONG S21: a clock on a Draft, Cancelled or Closed job is accepted, expected refused',
      days.clockAnywhere,
    );
    await say('S23 typed and clocked hours together', days.typedAndClocked);
    await say('S28 lots and serial numbers', days.lots);
    await say('S30 parts come back at the cost they left at', days.broken);
    await say(
      'TODAY WRONG S30: a line with 5 parts out is removed, expected a word about them, got none',
      days.lineGone,
    );
    await say('S31 the average to the cent', days.average);
    await say('S32 bought for a job', days.bought);
    await say(
      'TODAY WRONG S32: goods that name no job stay free, expected 2 for the older and 1 for the later, got 0 and 0',
      days.oldestFirst,
    );
    await say(
      'TODAY WRONG S35: the 2 still to come stay on the order, expected cancelled; what was held is let go',
      days.stillToCome,
    );
    await say('S37 14 days to pay', days.dueDay);
    await say(
      'TODAY WRONG S38: Void asks no reason and always bills again, expected a question',
      days.voiding,
    );
  }),
);
