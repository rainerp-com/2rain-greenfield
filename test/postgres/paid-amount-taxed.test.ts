// postgres-suite: postgres-881 (estimate 100 s)
/**
 * OUTSIDE-1-A7 on PostgreSQL: a bill of several records with sales tax. What the
 * others claim of the payment is their lines with the tax of those lines, less
 * what was credited on them with its tax. Tax A is 10 %, tax B 4 %, both made
 * up, and so is the company; no code names its types.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { withGoingWorld } from '../helpers/going-out-world.js';
import { TAXED, takesOff } from '../helpers/paid-amount-credits.js';
import { taxCatalog } from '../helpers/sales-tax-world.js';

const BOTH = ['BOTH', 'BOTH'];

test('an amount on bills with tax', { timeout: 900_000 }, (t) =>
  withGoingWorld(
    'paid-amount-taxed',
    async (going) => {
      const w = await takesOff(going);
      const { tenantId, environmentId } = w.runtime.identity;
      await taxCatalog(
        w.pool,
        [tenantId, environmentId, COMPANY],
        ['2190', '2191'],
      );

      await t.test('its price with tax, once both are paid', async () => {
        const { bill, visits } = await w.together(['100', '100'], '114', BOTH);
        await w.pay(bill, '114');
        for (const id of visits)
          assert.match(
            await w.close(id),
            /CAD 114\.00 is missing\..*CAD 114\.00 more was paid on bills that bill other records too/u,
            'one payment carried two records',
          );
        await w.pay(bill, '114');
        for (const id of visits)
          assert.equal(await w.close(id), 'done', 'all is paid, yet stopped');
      });

      await t.test('a cent of rounding is missing for neither', async () => {
        // Each alone is 114.06; the two on one bill are 228.11.
        const { bill, visits } = await w.together(
          ['100.05', '100.05'],
          '114.06',
          BOTH,
        );
        await w.pay(bill, '228.10');
        assert.match(await w.close(visits[0]!), /is missing/u);
        await w.pay(bill, '0.01');
        for (const id of visits) assert.equal(await w.close(id), 'done');
      });

      await t.test('the other one is credited with its tax', async () => {
        const { bill, visits, lines } = await w.together(
          ['100', '100'],
          '114',
          BOTH,
        );
        await w.lineCredit(bill, lines[1]!, '100', '114');
        await w.pay(bill, '113.99');
        assert.match(await w.close(visits[0]!), /CAD 0\.01 is missing/u);
        await w.pay(bill, '0.01');
        assert.equal(await w.close(visits[0]!), 'done');
        assert.match(await w.close(visits[1]!), /CAD 114\.00 is missing/u);
      });

      await t.test('each line by its own tax', async () => {
        // One has 10 %, the other none: 110.00 and 100.00.
        const { bill, visits } = await w.together(['100', '100'], '110', [
          'ONLY-A',
          'NONE',
        ]);
        await w.pay(bill, '209.99');
        assert.match(await w.close(visits[0]!), /CAD 0\.01 is missing/u);
        assert.match(await w.close(visits[1]!), /CAD 10\.01 is missing/u);
      });
    },
    TAXED,
  ),
);
