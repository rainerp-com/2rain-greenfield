// postgres-suite: postgres-366 (estimate 150 s)
/**
 * MONEY-ASKS-1 on PostgreSQL, in a company that does not say what its held
 * money is: nothing is refused. The review shows what is held beside what the
 * record bills, and a hold above it is written down with both figures.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

// First: run by itself, the design below would read the shipped application.
import '../helpers/use-books-design.js';
import { EXTRA, HELD, HIRE_STEPS, JOB } from '../helpers/money-asks-design.js';
import { withMoneyWorld } from '../helpers/money-asks-world.js';
import { N } from '../helpers/proof-names.js';

test(
  'held money above the price, where the design does not forbid it',
  { timeout: 600_000 },
  () =>
    withMoneyWorld(
      'money-asks-hire',
      async (w) => {
        const written = async (id: string) =>
          (
            await w.pool.query<{ said: string | null }>(
              `SELECT i.metadata#>>'{heldAboveWorth,value}' AS said FROM platform.trust_business_change_documents d
               JOIN platform.trust_action_invocations i USING (tenant_id,environment_id,invocation_id)
              WHERE d.record_id=$1 AND d.invocation_outcome='SUCCEEDED' ORDER BY d.revision DESC LIMIT 1`,
              [id],
            )
          ).rows[0]!.said;
        // A security for something that comes back.
        const hire = await w.priced(JOB, 'Party', [['Tent, fixed', '300.00']]);
        const security = await w.hold(await w.receive('500'), hire.id, '500');
        assert.match(
          security.summary,
          /comes to CAD 300\.00\. With this CAD 500\.00 is held for it, CAD 200\.00 more than it bills\. If that is not meant, change the amount first\./u,
        );
        assert.equal(await w.booked('other_current_liability'), -500);
        const bill = await w.billAndIssue(JOB, hire.id);
        assert.deepEqual(await w.amounts(bill), ['300.00']);

        // A repair that hands nothing over: 300.00 for a unit lent by hand.
        const repair = await w.priced(JOB, 'Repair', [['Repair', '150.00']]);
        const lent = await w.hold(await w.receive('300'), repair.id, '300');
        const both =
          /comes to CAD 150\.00\. With this CAD 300\.00 is held for it, CAD 150\.00 more than it bills\./u;
        assert.match(
          lent.summary,
          both,
          'the person does not see both figures',
        );
        assert.match(
          (await written(lent.id)) ?? '',
          both,
          'nothing was written down',
        );
        // And its page says so afterwards, with figures only for whoever may
        // read the prices.
        const page = () => w.page(HELD, lent.id);
        assert.match(
          await page(),
          /When this was held: What that record bills/u,
        );
        assert.match(await page(), both);
        await w.without(`${N}permission.${EXTRA}_read`, async () => {
          const told = await page();
          assert.match(told, /More was held for that record than it billed\./u);
          assert.doesNotMatch(told, /150\.00/u, 'a hidden price was told');
        });

        // Within the price nothing is said to be too much, and nothing written.
        const job = await w.priced(JOB, 'Gate', [['Gate', '1000.00']]);
        const some = await w.hold(await w.receive('400'), job.id, '400');
        assert.match(
          some.summary,
          /comes to CAD 1,000\.00\. With this CAD 400\.00 is held for it\./u,
        );
        assert.equal(await written(some.id), null);
        assert.doesNotMatch(
          await w.page(HELD, some.id),
          /Held above the price/u,
        );
        const more = await w.hold(await w.receive('700'), job.id, '700');
        assert.match(
          more.summary,
          /CAD 400\.00 is held for it already\. With this CAD 1,100\.00 is held for it, CAD 100\.00 more than it bills\./u,
        );
      },
      HIRE_STEPS,
    ),
);
