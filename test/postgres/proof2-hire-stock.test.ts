// postgres-suite: postgres-359 (estimate 520 s)
/**
 * PROOF-2, SCENARIOS-HIRE.md S21 to S26, S30, S38 and S40 with pumps that are
 * stock: a hand-over or a return is put right, the rent stops or the pump is
 * down, and the jobs of the driver move it. Every figure is the scenario's own.
 */
import test from 'node:test';

import * as stock from '../helpers/proof2-hire-stock.js';
import { LATER_STEPS } from '../helpers/proof2-hire-stock-steps.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('hires put right, pumps in stock', { timeout: 1_200_000 }, async (t) => {
  await withProofWorld('proof2-hire-stock', LATER_STEPS, async (w) => {
    const s = await stock.openStock(w);
    await t.test('S22, S38 the hand-over was typed wrong', () =>
      stock.handOverWrong(s),
    );
    await t.test(
      'S22, S38 330.00 credited whole: the page tells a person to bill 270.00 by hand, no button does',
      () => stock.creditedWhole(s),
    );
    await t.test('S23 it never left', () => stock.neverLeft(s));
    await t.test(
      'TODAY WRONG S23: once the agreed hours are over, a hand-over that was taken back cannot be recorded again, expected 2/1',
      () => stock.neverLeftThenOver(s),
    );
    await t.test('S24 the return was typed wrong', () => stock.returnWrong(s));
    await t.test('S25 the rent stops before the pump is back', () =>
      stock.rentStops(s),
    );
    await t.test('S26 out of order while it is with the customer', () =>
      stock.outOfOrder(s),
    );
    await t.test('S21 the jobs put the hire out and take it back', () =>
      stock.deliveryJob(s),
    );
    await t.test('S19 a job with recorded work is called off and kept', () =>
      stock.workKept(s),
    );
    await t.test('S30 a lost pump is charged once, and credited', () =>
      stock.lostCharge(s),
    );
    await t.test('CANNOT BE SET UP S40: a hire books one pump at a time', () =>
      stock.twoPumps(s),
    );
  });
});
