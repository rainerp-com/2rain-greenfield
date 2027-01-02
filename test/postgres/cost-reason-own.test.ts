// postgres-suite: postgres-395 (estimate 218 s)
/**
 * BUILT-IN-OUT-1 on PostgreSQL: what goods cost comes from a company's own
 * arrivals now. Who may not read those is told that costs are the reason, when
 * goods go out and when they come back, and is sent to a role that can do it,
 * never to their own (LOST-UNIT-2 said it of the retired receipts only).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { plainRefusalSentence } from '../../apps/web/src/plain-refusals.js';
import { deriveLineStockIds } from '../../packages/customization/src/index.js';
import { COMPANY } from '../agent/agent-world.js';
import { ownStockDesign, withOwnStock } from '../helpers/own-stock-world.js';
import {
  ARRIVAL,
  entity,
  JOB,
  ns,
} from '../helpers/part-for-record-designs.js';

const STOCK = deriveLineStockIds(entity(`${JOB}_lines`));
const OWN = 'local-demo-manager';
const COSTS = /you may not see costs, so you cannot confirm this\./u;

test('who may not see costs is told so, and which role can do it', async (t) => {
  await withOwnStock('cost-reason-own', ownStockDesign(), async (w) => {
    const item = await w.item('CR-1');
    await w.arrives(item, [[null, '10', '7.77']]);
    const job = await w.job('Job 1', [[item, '4']]);
    const taken = await w.takeSlip(job.recordId);
    await w.confirmTake(taken);
    const back = w.succeeded(
      await w.press(STOCK.putBackOperationId, { recordId: taken }),
    ).recordId;
    const next = await w.job('Job 2', [[item, '2']]);
    const slip = await w.takeSlip(next.recordId);
    const without = async (right: string, run: () => Promise<void>) => {
      const set = (value: string) =>
        w.pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at=${value}
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(g.tenant_id,g.environment_id,g.role_id)
              AND r.role_key='local-demo-manager' AND g.permission_id=$1`,
          [`${ns}permission.${right}`],
        );
      assert.equal((await set('clock_timestamp()')).rowCount, 1, right);
      try {
        await run();
      } finally {
        await set('NULL');
      }
    };
    const refusal = async (operationId: string, id: string) =>
      w.post(operationId, id).then(
        ({ outcome }) => outcome,
        (error: unknown) => plainRefusalSentence(error) ?? String(error),
      );
    const roles = (operationId: string) =>
      w.runtime.entry.run(w.manager, (view) =>
        w.runtime.pressTold.rolesFor(view, COMPANY, [operationId]),
      );
    for (const [what, operationId, id] of [
      ['goods that come back', STOCK.returnOperationId, back],
      ['goods that go out', STOCK.issueOperationId, slip],
    ] as const)
      await t.test(what, async () => {
        const all = await roles(operationId);
        assert.ok(all.includes(OWN) && all.length > 1, all.join(', '));
        for (const part of ['', '_lines'])
          await without(`${ARRIVAL}${part}_read`, async () => {
            const said = await refusal(operationId, id);
            assert.match(said, COSTS);
            assert.doesNotMatch(said, /7\.77/u);
            assert.deepEqual(
              await roles(operationId),
              all.filter((role) => role !== OWN),
            );
          });
        // Another right that is missing is not called a cost.
        await without('location_read', async () => {
          assert.doesNotMatch(await refusal(operationId, id), COSTS);
        });
        assert.equal(await refusal(operationId, id), 'succeeded');
      });
  });
});
