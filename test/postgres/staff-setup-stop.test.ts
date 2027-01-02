// postgres-suite: postgres-348 (estimate 65 s)
/**
 * STOP-1 in the real sign-in: a change that brings a proven fault is not sent for
 * review; and where nobody knew it then, the staff worker, the reviewer's yes and the
 * go-live each ask again, and nothing moves. Made-up types only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { applyStaffDecision } from '../../apps/api/src/staff-decisions.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import {
  setUpChecker,
  type SetUpChecker,
} from '../../packages/postgres-provider/src/setup-check.js';
import { setUpStop } from '../../packages/postgres-provider/src/setup-stop.js';
import { hireBase, hireRelease } from '../helpers/company-rule-fixture.js';
import {
  designOf,
  entity,
  link,
  operation,
  relation,
  stages,
  type,
} from '../helpers/config-made-up.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession, transport } from '../helpers/staff-preview-client.js';

/** Leave also casts off the boat. */
const LIVE = {
  ...designOf([
    type('Boat'),
    stages('boat', ['Moored', 'At sea', 'Cast off']),
    type('Trip'),
    link('trip', 'Boat', 'boat', true),
    stages('trip', ['Planned', 'Out', 'Leave']),
    {
      kind: 'addLinkedStep',
      entity: entity('trip'),
      action: 'Leave',
      link: relation('trip_boat'),
      operation: operation('boat_action_cast_off'),
    },
  ]),
  package: hireBase().package,
};
/** Leave has no place to ask for that yes. */
const CAST_OFF_NEEDS_A_YES = {
  kind: 'requireApproval',
  entity: entity('boat'),
  action: 'Cast off',
};
const FAULT = { code: 'CUSTOMIZE_SETUP_FAULT' };

test(
  'a signed-in author is told before anybody is asked, and each later step asks again',
  { timeout: 900_000 },
  async () => {
    const checker = setUpChecker({
      broke: (error) => assert.fail(String(error)),
    });
    let known = true;
    const check: SetUpChecker = (...of) =>
      known ? checker(...of) : Promise.resolve({ is: 'tooLong' });
    const stop = setUpStop(check);
    await withStaffBrowser(
      async (f) => {
        const review = f.review!;
        const { tenantId, environmentId } = f.realm;
        const handle = await ownerSession(f);
        const visit = transport(f, handle);
        const owner = await staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
        const base = async () => {
          const live = (await readVerifiedServing(review.runtime, owner))!;
          return {
            pointerId: live.pointerId,
            releaseId: live.releaseId,
            fence: live.fence,
          };
        };
        const draft = async () => {
          const made = await review.drafting.draftStaffPreview(
            CAST_OFF_NEEDS_A_YES,
            owner,
            await base(),
          );
          assert.ok(made.status === 'drafted', JSON.stringify(made));
          return made.patchId;
        };
        const ask = async (patchId: string) =>
          review.drafting.requestStaffReview(patchId, owner, await base());
        const said = (patchId: string) =>
          review.drafting.staffReviewRequestStatus(patchId, owner);
        const savedReview = (patchId: string) =>
          visit(
            '/?customize',
            new URLSearchParams({
              _csrf: csrf(handle),
              action: 'reviewChange',
              patchId,
            }),
          );
        // GATE-1 may finish the check after this review page's three-second
        // budget. Reopen exactly this saved review only while it reports that
        // documented pending state. The policy and visibility assertions below
        // still require a genuinely checked answer.
        const open = async (patchId: string) => {
          const until = performance.now() + 35_000;
          for (;;) {
            const { status, html } = await savedReview(patchId);
            assert.equal(status, 200, 'the review page is unavailable');
            assert.ok(performance.now() < until, 'the check takes too long');
            const state = /<section[^>]*data-setup-findings="([^"]+)"/u.exec(
              html,
            )?.[1];
            if (state === 'checked') return html;
            assert.equal(
              state,
              'notInTime',
              'the review has no temporary check timeout',
            );
            await sleep(200);
          }
        };
        const pass = () => review.activations({ seams: { setUpStop: stop } });
        const count = async (table: string) =>
          Number(
            (
              await f.pool.query<{ n: string }>(
                `SELECT count(*) AS n FROM platform.${table}`,
              )
            ).rows[0]!.n,
          );
        const before = await base();

        // On the author's own page, and by a press all the same.
        const first = await draft();
        const html = await open(first);
        assert.match(html, /data-setup-stops="1"/u, html.slice(0, 3_000));
        assert.match(html, /“Leave”.*“Cast off”/u);
        assert.match(html, /data-review-withheld/u);
        assert.doesNotMatch(html, /reviewToken/u);
        await assert.rejects(ask(first), FAULT, 'it was sent for review');
        assert.equal(await said(first), null);

        // Nobody knew it when it was sent: the worker that makes it ready does.
        known = false;
        assert.equal((await ask(first)).status, 'requested');
        known = true;
        const prepared = await count('release_activation_preparations');
        for (
          let tries = 0;
          (await said(first))?.status !== 'REFUSED';
          tries += 1
        ) {
          assert.ok(tries < 5, 'the worker made it ready');
          await pass();
        }
        assert.match(
          JSON.stringify(await review.drafting.staffReviewRequestLines(owner)),
          /it brings something that does not fit; open the change/u,
        );
        assert.equal(await count('release_activation_preparations'), prepared);

        // Nobody knew it there either: the yes of the reviewer is not recorded.
        known = false;
        const second = await draft();
        await ask(second);
        await pass();
        assert.equal((await said(second))?.status, 'PREPARED');
        const { rows } = await f.pool.query<{ id: string }>(
          `SELECT p.preparation_id AS id
             FROM platform.release_activation_preparations AS p
             JOIN platform.customization_patches AS k
               ON (k.tenant_id, k.environment_id, k.resulting_release_id)
                = (p.tenant_id, p.environment_id, p.target_release_id)
            WHERE k.patch_id = $1`,
          [second],
        );
        const { attempt } = await review.approve(
          rows[0]!.id as never,
          owner.principalId,
          {
            beforeRecord: async (verifier, proof) => {
              known = true;
              const approvals = await count('release_approvals');
              await assert.rejects(
                applyStaffDecision(
                  verifier,
                  f.realm,
                  {
                    decision_kind: 'customize',
                    company_id: null,
                    proof_id: proof,
                  },
                  stop,
                ),
                FAULT,
                'the yes was recorded over a fault',
              );
              assert.equal(await count('release_approvals'), approvals);
            },
          },
        );
        assert.ok(attempt);

        // And with a yes that stands, the switch itself asks; nothing moves.
        const [stopped] = await pass();
        assert.ok(stopped?.status === 'REFUSED', JSON.stringify(stopped));
        // It is kept, and read by whoever opens a page: it names nothing.
        assert.match(stopped.reason, /Open it in Customize/u);
        assert.doesNotMatch(stopped.reason, /“(?:Leave|Cast off|Boat)”/u);
        assert.deepEqual(await base(), before);
        // Separate losing the right to the draft itself from losing the right
        // to a record its findings concern. The latter must still show a fault
        // count without names; the former must keep the existing refusal.
        const withReadHidden = async (
          type: 'boat' | 'trip',
          check: () => Promise<void>,
        ) => {
          const hidden = await f.pool.query<{
            role_id: string;
            permission_id: string;
          }>(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
              WHERE tenant_id = $1 AND environment_id = $2 AND revoked_at IS NULL
                AND split_part(permission_id, ':', 2) = $3
              RETURNING role_id, permission_id`,
            [tenantId, environmentId, `permission.custom_${type}_read`],
          );
          assert.ok(hidden.rowCount);
          try {
            await check();
          } finally {
            const restored = await f.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = NULL
                WHERE tenant_id = $1 AND environment_id = $2
                  AND (role_id, permission_id) IN (SELECT * FROM unnest($3::uuid[], $4::text[]))`,
              [
                tenantId,
                environmentId,
                hidden.rows.map(({ role_id }) => role_id),
                hidden.rows.map(({ permission_id }) => permission_id),
              ],
            );
            assert.equal(restored.rowCount, hidden.rows.length);
          }
        };
        await withReadHidden('boat', async () => {
          const lines = JSON.stringify(
            await review.drafting.staffReviewRequestLines(owner),
          );
          assert.doesNotMatch(lines, /“(?:Leave|Cast off)”/u);
          // The change itself names Boat. Its saved review is unavailable now.
          const unavailable = await savedReview(first);
          assert.equal(unavailable.status, 422);
          assert.match(
            unavailable.html,
            /data-customize-refusal="CUSTOMIZE_CHANGE_NOT_FOUND"/u,
          );
          assert.doesNotMatch(
            unavailable.html,
            /data-setup-findings|reviewToken/u,
          );
        });
        await withReadHidden('trip', async () => {
          // Boat remains readable and the same saved change can open. Its
          // linked action on Trip is what this person may no longer read.
          const panel =
            /<section[^>]*data-setup-findings="checked".*?<\/section>/su.exec(
              await open(first),
            )?.[0];
          assert.ok(panel, 'the page says nothing of it');
          assert.match(panel, /data-setup-stops="1"/u);
          assert.match(
            panel,
            /One of the things in the way is about something/u,
          );
          // Boat and its own action still belong to the permitted draft. Its
          // independent advice must stay; the unreadable Trip and its action
          // must not be named anywhere in the findings, including hints.
          assert.match(panel, /“Cast off”: “Cast off” needs a yes/u);
          assert.doesNotMatch(panel, /“(?:Leave|Trip)”|custom_trip/u);
        });

        // As it is today, nobody asks, and the same yes goes live.
        const [live] = await review.activations();
        assert.equal(live?.status, 'SWAPPED_VERIFIED', JSON.stringify(live));
        assert.notEqual((await base()).releaseId, before.releaseId);
      },
      {
        ...{ drafts: true, customize: {}, setupCheck: true, setUpStop: stop },
        initial: { authored: LIVE, compiled: hireRelease(LIVE) as never },
      },
    );
  },
);
