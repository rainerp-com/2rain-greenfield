// postgres-suite: postgres-331 (estimate 760 s)
/**
 * PROOF-1, SCENARIOS-REPAIR.md: repair jobs, corrections. One workshop built by the changes of
 * Customize, its owner signed in and pressing the pages' own buttons.
 */
import test from 'node:test';

import { JOB_STEPS } from '../helpers/proof-jobs.js';
import * as days from '../helpers/proof-repair-days.js';
import {
  FILTER,
  openWorkshop,
  payHours,
  repairDay,
  sellHours,
} from '../helpers/proof-repair.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';
import { withThreeInOne } from '../helpers/three-in-one.js';

test('repair jobs, corrections', { timeout: 1_500_000 }, (t) =>
  withThreeInOne(
    t,
    async (shop) => {
      await openWorkshop(shop, [
        ['Oil filter', '200', '7.5'],
        ['Rubber hose', '100', '4'],
        ['Garden hose', '10', '4'],
        ['Short hose', '3', '3.333333'],
      ]);
      const day = repairDay(shop, shop.o, 'Pilot owner');
      await sellHours(shop.o, '64');
      await payHours(shop.o, await day.job('Rates', [FILTER('1')]), '30');
      await t.test(
        'S1 g a charge on an issued invoice keeps what it was billed for and is never collected again',
        () => days.chargeOnce(shop, day),
      );
      await t.test(
        'MAKE 33 three charges, one invoice; a billed charge cannot be changed',
        () => days.threeCharges(shop, day),
      );
      await t.test(
        'MAKE 1, HIRE S35 a deposit used in step with each bill, each share typed by hand',
        () => days.depositShares(shop, day),
      );
      await t.test('S37 a job and a charge on one draft', () =>
        days.oneDraft(shop, day),
      );
      await t.test(
        'S2 a one hose came back: credited once; TODAY WRONG a used credit is refused a void without a reason',
        () => days.hoseBack(shop, day),
      );
      await t.test('S2 b one hose was forgotten', () =>
        days.hoseForgotten(shop, day),
      );
      await t.test(
        'S2 f TODAY WRONG a paid invoice is refused a void without a reason',
        () => days.paidInvoice(shop, day),
      );
      await t.test('S30 parts come back at the cost they left at', () =>
        days.averages(shop, day),
      );
      await t.test('S31 the average keeps every cent', () =>
        days.thirds(shop, day),
      );
    },
    { initial: () => threeInOneInitial(JOB_STEPS) },
  ),
);
