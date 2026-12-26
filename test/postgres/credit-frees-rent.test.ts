// postgres-suite: postgres-597 (estimate 420 s)
/**
 * CREDIT-FREES-1 on PostgreSQL, PROOF-2 HIRE S38: an issued invoice of 270.00
 * for three days is credited whole and billed again by one press, once.
 */
import test from 'node:test';

import * as rent from '../helpers/credit-frees-rent.js';
import { openMoney } from '../helpers/proof2-hire-money.js';
import { MONEY_STEPS } from '../helpers/proof2-hire-money-steps.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('rent credited whole is billed again', { timeout: 1_200_000 }, (t) =>
  withProofWorld('credit-frees-rent', MONEY_STEPS, async (w) => {
    const r = rent.rentAgain(await openMoney(w));
    await t.test('270.00 credited whole: one press drafts 270.00, once', () =>
      rent.creditedWhole(r),
    );
    await t.test('60.00 of 270.00 frees nothing', () => rent.creditedInPart(r));
    await t.test(
      'the credit voided, before and after the days were billed again',
      () => rent.creditVoided(r),
    );
    await t.test('two credits voided one after the other', () =>
      rent.twoCredits(r),
    );
    await t.test('pressed at once: the days stand on one invoice', () =>
      rent.atOnce(r),
    );
    await t.test('a payment on the credited invoice stays right', () =>
      rent.paidBefore(r),
    );
  }),
);
