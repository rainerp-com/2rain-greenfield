// postgres-suite: postgres-311 (estimate 260 s)
/**
 * CREDIT-AHEAD-1 on PostgreSQL: the rule and its button rolled back, put back,
 * and made again another way while hires billed under it still stand. Each was
 * billed 1,000.00 and 120.00 ahead and came back after 10 days.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AHEAD,
  BRINGS_INVOICE,
  withAheadHires,
} from '../helpers/credit-ahead-world.js';
import { words, type HireRule } from '../helpers/rate-hires.js';

const INVOICE = 'custom_hire_invoice';
const REFUNDS = { ...AHEAD, later: true } as const satisfies HireRule;
const KEEPS = {
  ...REFUNDS,
  ahead: { keeps: true },
} as const satisfies HireRule;

test(
  'rolled back: a draft can still be issued and nothing is given back twice when the rule is put back',
  { timeout: 1_200_000 },
  async () => {
    await withAheadHires('credit-ahead-rollback', REFUNDS, async (w) => {
      const { hires } = w;
      const drafted = await w.late(REFUNDS, 10);
      await (await w.review(drafted)).confirm();
      const billed = await w.late(REFUNDS, 10);
      await hires.rollBack();
      // The older release has no such button and no such rule.
      const page = words(await drafted.get());
      assert.doesNotMatch(page, /not used/u);
      assert.equal((await w.seen(billed)).preparedId, undefined);
      await w.issueCredit(drafted);
      assert.equal(await w.balance(INVOICE, drafted.invoice), 784);
      // The same rule put back: only what was not given back yet.
      await hires.makeAgain([BRINGS_INVOICE, REFUNDS]);
      assert.equal((await w.seen(drafted)).preparedId, undefined);
      assert.match(await drafted.generate(), /Nothing new to charge/u);
      await (await w.review(billed)).confirm();
      assert.deepEqual(await w.amounts(billed), [30_000, 3_600]);
    });
  },
);

test(
  'a hire billed under a rule that keeps the paid period gets nothing back under one that does not',
  { timeout: 1_200_000 },
  async () => {
    await withAheadHires('credit-ahead-changed', KEEPS, async (w) => {
      const { hires } = w;
      const on = await w.late(KEEPS, 10);
      assert.match(await on.generate(), /Nothing new to charge/u);
      await hires.remake([BRINGS_INVOICE, REFUNDS]);
      await w.publish('b');
      const { shown, preparedId } = await w.seen(on);
      assert.equal(preparedId, undefined);
      assert.deepEqual(await w.amounts(on), []);
      assert.match(
        shown + words(await on.get()),
        /first billed at prices published for this rate plan before its terms changed/u,
      );
      assert.equal(await w.balance(INVOICE, on.invoice), 1120);
    });
  },
);
