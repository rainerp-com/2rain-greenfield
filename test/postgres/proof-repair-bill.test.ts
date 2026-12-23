// postgres-suite: postgres-307 (estimate 700 s)
/**
 * PROOF-1, SCENARIOS-REPAIR.md: repair jobs, billed once. One workshop built by the changes of
 * Customize, its owner signed in and pressing the pages' own buttons.
 */
import test from 'node:test';

import { JOB_STEPS } from '../helpers/proof-jobs.js';
import * as days from '../helpers/proof-repair-days.js';
import { openWorkshop, repairDay } from '../helpers/proof-repair.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';
import { withThreeInOne } from '../helpers/three-in-one.js';

test('repair jobs, billed once', { timeout: 1_500_000 }, (t) =>
  withThreeInOne(
    t,
    async (shop) => {
      await openWorkshop(shop, [['Oil filter', '200', '7.5']]);
      const day = repairDay(shop, shop.o, 'Pilot owner');
      await t.test(
        'S11 an hour without a price is not given away; an hour without a cost is told',
        () => days.unpriced(shop, day),
      );
      await t.test('S25 an hour costs what it cost on its day', () =>
        days.payRates(shop, day),
      );
      await t.test(
        'S1 a job opened again after its bill is billed once, and undone',
        () => days.reopenedJob(shop, day),
      );
      await t.test('S1 a two more on a new line', () =>
        days.newLine(shop, day),
      );
      await t.test('S1 b a new price is for the two more only', () =>
        days.newPrice(shop, day),
      );
      await t.test('S1 e a draft grows, no second invoice', () =>
        days.draftGrows(shop, day),
      );
      await t.test('S1 c two windows press Bill at once', () =>
        days.twoPress(shop, day),
      );
      await t.test(
        'TODAY S1 f a line without stock is not billed by the button, and it says so',
        () => days.visitUnbilled(shop, day),
      );
      await t.test(
        'S36, S37 a cancelled job is not billed; TODAY WRONG it is cancelled with 3 filters out',
        () => days.cancelling(shop, day),
      );
      await t.test("S34 completed and closed, with the owner's two rules", () =>
        days.finishing(shop, day),
      );
    },
    { initial: () => threeInOneInitial(JOB_STEPS) },
  ),
);
