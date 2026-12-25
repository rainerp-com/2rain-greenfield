// postgres-suite: postgres-452 (estimate 120 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: a security for something that comes back is no
 * payment towards the price. A tent hired out at a fixed 300.00 may have
 * 500.00 held for it, although a button bills those 300.00.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HIRE_STEPS,
  JOB,
  withMoneyWorld,
} from '../helpers/money-asks-world.js';

test('a security deposit above the price', { timeout: 600_000 }, () =>
  withMoneyWorld(
    'money-asks-hire',
    async (w) => {
      const hire = await w.priced(JOB, 'Party', [['Tent, fixed', '300.00']]);
      const { summary } = await w.hold(await w.receive('500'), hire.id, '500');
      assert.match(
        summary,
        /not compared with what that record is worth: something is handed over with it that comes back, and the money may be a security for that\./u,
      );
      assert.equal(await w.booked('other_current_liability'), -500);
      const bill = await w.billAndIssue(JOB, hire.id);
      assert.deepEqual(await w.amounts(bill), ['300.00']);
    },
    HIRE_STEPS,
  ),
);
