// postgres-suite: postgres-356 (estimate 480 s)
/**
 * PROOF-2, SCENARIOS-HIRE.md S7, S9, S32, S33, S35 and S38: a price for each
 * kind of pump, a discount for one hire, fees beside the rent, hours that are
 * included, the deposit and a wrong invoice. Every amount is the scenario's own.
 */
import test from 'node:test';

import * as money from '../helpers/proof2-hire-money.js';
import { MONEY_STEPS } from '../helpers/proof2-hire-money-steps.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('hires, prices by kind and money', { timeout: 1_200_000 }, async (t) => {
  await withProofWorld('proof2-hire-money', MONEY_STEPS, async (w) => {
    const m = await money.openMoney(w);
    await t.test('S7 a price for each kind of pump, and Birk’s own', () =>
      money.kindsOfPump(m),
    );
    await t.test('S9 a discount for one hire, and taken off again', () =>
      money.discount(m),
    );
    await t.test(
      'S32 fees beside the rent, each billed once and credited; an invoice for each button',
      () => money.feesBeside(m),
    );
    await t.test('S33 more hours than agreed are shown, never charged', () =>
      money.hoursOver(m),
    );
    await t.test('S35 a deposit held, used, taken back and given back', () =>
      money.deposit(m),
    );
    await t.test('S44 a hire that holds a deposit is not removed', () =>
      money.heldStays(m),
    );
    await t.test('S38 an issued invoice is credited, never edited', () =>
      money.wrongInvoice(m),
    );
  });
});
