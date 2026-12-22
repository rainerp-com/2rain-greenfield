// postgres-suite: postgres-190 (estimate 200 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { designSetSteps, unescape } from '../helpers/staff-design-set.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';

// STAFF-PUBLISH-SET-1. A second design built on a saved first one, before
// anything is live, goes live with it: one review, one approval, one release,
// whole.
test('a design built on a saved one goes live with it, by one approval, in one release', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm, review } = f;
      assert.ok(review);
      const { tenantId, environmentId } = realm;
      const session = await planningSession(f);
      const { actor } = session;
      const { save, together, requests } = designSetSteps(f, session);
      const first = await save('Requests', 'Entries');
      // 6. A second design built on the first: offered the first one's record
      // type before anything is live, saved with it, sent and approved once,
      // live in one release.
      const before = await session.active();
      const approvals = async () =>
        (
          await pool.query<{ count: number }>(
            'SELECT count(*)::int AS count FROM platform.release_approvals WHERE tenant_id=$1 AND environment_id=$2',
            [tenantId, environmentId],
          )
        ).rows[0]!.count;
      const approvedBefore = await approvals();
      const built = await save('Deliveries', 'Entries', {
        on: first,
        header: ns + 'entity.custom_requests',
      });
      const pair = await together([first, built]);
      assert.equal(pair.status, 200, unescape(pair.html));
      const pairToken = field(pair.html, 'designSetToken');
      assert.equal(
        pairToken.split('.')[0],
        built,
        'ticking a design with the one it is built on made a second set',
      );
      const pairSent = await together([first, built], pairToken);
      assert.match(pairSent.html, /data-design-set-sent/u, pairSent.html);
      const [ready] = await requests(built);
      assert.equal(ready?.status, 'PREPARED', JSON.stringify(ready));
      const approved = await review.approve(
        ready.preparation_id!,
        actor.principalId,
      );
      assert.ok(approved.attempt);
      const activations = await review.activations();
      t.diagnostic('activations: ' + JSON.stringify(activations));
      const after = await session.active();
      assert.equal(
        after.generation.fence,
        before.generation.fence + 1,
        'the set did not go live in one step',
      );
      const types = new Set<string>(
        after.definition.entities.map((entity) => entity.entityId),
      );
      assert.deepEqual(
        ['custom_requests', 'custom_deliveries'].map((type) =>
          types.has(ns + 'entity.' + type),
        ),
        [true, true],
        'only part of the set went live',
      );
      assert.ok(
        after.relations.some(
          (relation) =>
            relation.sourceEntity.targetId ===
              ns + 'entity.custom_deliveries' &&
            relation.targetEntity.targetId === ns + 'entity.custom_requests',
        ),
        'the second design does not use the first',
      );
      assert.equal(await approvals(), approvedBefore + 1, 'one approval');
    },
    { drafts: true },
  );
});
