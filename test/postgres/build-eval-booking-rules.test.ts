// postgres-suite: postgres-37 (estimate 370 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { scriptedModel } from '../../packages/operations-agent/src/index.js';
import { withAgentWorlds } from '../agent/agent-world.js';
import { freshBuildWorld } from '../agent/booking-rule-eval.js';
import { runBuildCase } from '../agent/build-eval.js';
import { bookingRuleDrafts } from '../helpers/booking-rule-fixture.js';
import { byId, draft } from '../helpers/build-eval-suite.js';

test('activated resource rules govern holds and work-aware availability', async (t) => {
  await withAgentWorlds('custom-booking-rules', async (worlds) => {
    for (const [id, input] of Object.entries(bookingRuleDrafts))
      await t.test(id, async () => {
        const c = byId(id),
          world = await freshBuildWorld(worlds, c, id);
        try {
          const result = await runBuildCase(world, c, {
            log: () => {},
            provider: () => scriptedModel([draft(input)]),
          });
          assert.ok(result.e2e && result.behaviour, JSON.stringify(result));
        } finally {
          await world.close();
        }
      });
  });
});
