// postgres-suite: postgres-38 (estimate 300 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { scriptedModel } from '../../packages/operations-agent/src/index.js';
import { withAgentWorlds } from '../agent/agent-world.js';
import { runBuildCase } from '../agent/build-eval.js';
import { NS, byId, draft } from '../helpers/build-eval-suite.js';

const drafts = {
  BC01: {
    resource: { entityId: `${NS}:entity.custom_room_type` },
    member: { entityId: `${NS}:entity.custom_room` },
    owner: { entityId: `${NS}:entity.custom_stay` },
  },
  BC02: {
    resource: { entityId: `${NS}:entity.custom_technician_team` },
    member: { entityId: `${NS}:entity.custom_technician` },
  },
};

test('drafted classes enroll members and reserve places through the released commands', async (t) => {
  await withAgentWorlds('class-customize', async (worlds) => {
    for (const [id, endpoints] of Object.entries(drafts)) {
      await t.test(id, async () => {
        const world = await worlds.fresh(id);
        try {
          const result = await runBuildCase(world, byId(id), {
            log: () => {},
            provider: () =>
              scriptedModel([
                draft({
                  kind: 'declareBookingClass',
                  bookingClass: { action: 'declare', ...endpoints },
                }),
              ]),
          });
          assert.ok(result.e2e && result.behaviour, JSON.stringify(result));
        } finally {
          await world.close();
        }
      });
    }
  });
});
