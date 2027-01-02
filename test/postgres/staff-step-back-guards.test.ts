// postgres-suite: postgres-278 (estimate 200 s)
/**
 * ROAD-SIGNED-1, past the pages: what the login of the pages makes up is refused,
 * the worker cannot put up more than was asked for, whoever asked does not approve
 * it, and a step back that gives somebody a right again, or takes an approval away,
 * is asked of whoever asks at every step until it is live.
 */
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import type pg from 'pg';

import { activateDecisionAttempt } from '../../apps/api/src/staff-decisions.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { liveBefore } from '../helpers/answers-signed-world.js';
import { bakeryVersions } from '../helpers/bakery.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { ownerSession, sessionFor } from '../helpers/staff-preview-client.js';
import { firstCompany } from '../helpers/staff-second-company.js';
import { stepBackRequest } from '../helpers/step-back-world.js';

const ns = 'northstar.app:';
const LOCATION = ns + 'entity.location';
const AUTHOR = [
  'northstar.runtime:permission.customize_author',
  'northstar.runtime:customization.application',
] as const;
const READS = ns + 'permission.inventory_transaction_read';
const ALSO = ns + 'permission.location_read';
const role = (...permissions: string[]) => ({
  kind: 'saveStaffRole',
  role: {
    roleKey: 'yard-helpers',
    label: 'Yard helpers',
    applicationPermissions: permissions,
  },
});
/** A record type of the company's own, with a move that can ask for a yes. */
const KILN = ns + 'entity.custom_kiln';
const kilns = {
  kind: 'changeSet',
  patches: [
    {
      kind: 'addRecordType',
      label: 'Kiln',
      companyOwnership: 'entityOwned',
      fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
      kind: 'declareLifecycle',
      entity: KILN,
      initial: 'Cold',
      states: [
        { label: 'Cold', role: 'inProgress' },
        { label: 'Hot', role: 'success' },
      ],
      transitions: [{ from: 'Cold', to: 'Hot', label: 'Fire' }],
    },
  ],
};
const field = (label: string) => ({
  kind: 'addField',
  entity: LOCATION,
  field: { type: 'text', label },
});

test('a step back is asked, prepared, approved and made live by nobody who may not, and never for another version', async () => {
  const { first } = bakeryVersions();
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const company = await firstCompany(f);
      const enter = (handle: string) =>
        staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
      const ownerHandle = await ownerSession(f);
      const owner = await enter(ownerHandle);
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const ask = async (actor = owner) =>
        review.drafting.requestStepBack(actor, await base());
      const refused = (code: string, words: RegExp) => (error: unknown) => {
        const { code: is, message } = error as Error & { code: string };
        assert.equal(is, code, message);
        assert.match(message, words);
        return true;
      };
      const goLive = async (change: unknown) => {
        const patch = await company.send(change);
        assert.deepEqual(await company.pass(), ['PREPARED']);
        await company.approve(patch);
        assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED']);
      };
      /** Somebody who may change the application, and holds this beside it. */
      const author = async (...holds: string[]) => {
        const principal = randomUUID();
        await pool.query(
          "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Second author','attended','active')",
          [tenantId, environmentId, principal, randomBytes(32)],
        );
        const roleId = randomUUID();
        await pool.query(
          'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
          [tenantId, environmentId, roleId, 'author-' + roleId],
        );
        for (const grant of [
          AUTHOR,
          ...holds.map((id) => [id, ns + 'resource.none'] as const),
        ])
          await pool.query(
            'INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id) VALUES($1,$2,$3,$4,$5)',
            [tenantId, environmentId, roleId, ...grant],
          );
        await pool.query(
          'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id) VALUES($1,$2,$3,gen_random_uuid(),$4)',
          [tenantId, environmentId, roleId, principal],
        );
        const handle = await sessionFor(f, principal);
        return {
          handle,
          principal,
          context: await enter(handle),
          loses: (permission: string, lost = true) =>
            pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at=${lost ? 'clock_timestamp()' : 'NULL'} WHERE role_id=$1 AND permission_id=$2`,
              [roleId, permission],
            ),
        };
      };
      /** As the database's owner, and nothing of it stays. */
      const tried = async <T>(work: (client: pg.PoolClient) => Promise<T>) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [tenantId, environmentId],
          );
          return await work(client);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const decidable = (preparation: string) =>
        tried(
          async (client) =>
            (
              await client.query<{ terms: unknown }>(
                "SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms",
                [tenantId, environmentId, preparation],
              )
            ).rows[0]!.terms !== null,
        );
      const prepared = async (actor = owner) => {
        await ask(actor);
        assert.deepEqual(await company.pass(), ['PREPARED']);
        return (await stepBackRequest(pool)).preparation!;
      };

      const before = await base();
      await goLive(field('Gate note'));
      const live = await base();

      // Made up by the login of the pages, past the application.
      const honest = [
        tenantId,
        environmentId,
        digest(ownerHandle),
        live.pointerId,
        live.releaseId,
        live.fence,
      ];
      const withOther = (at: number, value: unknown) =>
        honest.map((one, index) => (index === at ? value : one));
      const scoped = async (values: readonly unknown[]) => {
        const client = await review.runtime.connect();
        try {
          await client.query('BEGIN');
          await client.query(
            "SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true)",
            [tenantId, environmentId],
          );
          return await client.query(
            'SELECT platform.staff_request_step_back($1,$2,$3,$4,$5,$6)',
            [...values],
          );
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      for (const [what, values, said] of [
        [
          'another company',
          withOther(0, randomUUID()),
          /STAFF_REVIEW_SESSION_REQUIRED/u,
        ],
        [
          'no session',
          withOther(2, randomBytes(32)),
          /STAFF_REVIEW_SESSION_REQUIRED/u,
        ],
        [
          'an older version',
          withOther(4, before.releaseId),
          /STAFF_STEP_BACK_STALE/u,
        ],
        [
          'an older moment',
          withOther(5, before.fence),
          /STAFF_STEP_BACK_STALE/u,
        ],
      ] as const)
        await assert.rejects(scoped(values), said, what);
      for (const sql of [
        'SELECT * FROM platform.staff_customize_review_requests',
        "UPDATE platform.staff_customize_review_requests SET kind='stepBack'",
        'SELECT platform.staff_review_request_kind(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),gen_random_uuid())',
        'SELECT north_star_internal.staff_step_back_to(gen_random_uuid(),gen_random_uuid())',
      ])
        await assert.rejects(review.runtime.query(sql), /permission denied/u);
      const reader = await author();
      await reader.loses(AUTHOR[0]);
      await assert.rejects(
        ask(reader.context),
        (error: Error) => !/STAFF_/u.test(error.message),
        'somebody who may not change the application asked',
      );

      // Two at once: one request, and the other person reads who was first.
      const [once, twice] = await Promise.all([ask(), ask()]);
      assert.equal(once.requestId, twice.requestId);
      const second = await author(READS);
      await assert.rejects(
        ask(second.context),
        refused(
          'CUSTOMIZE_STEP_BACK_ASKED',
          /asked for this step back already/u,
        ),
      );
      assert.equal(
        (await review.drafting.staffStepBack(second.context))?.asked?.name,
        'Pilot owner',
      );
      assert.equal(
        await review.drafting.withdrawStaffReview(
          once.requestId,
          second.context,
        ),
        false,
        'somebody else withdrew it',
      );

      // The worker's rows, one of them another than was asked for.
      assert.deepEqual(await company.pass(), ['PREPARED']);
      const asked = await stepBackRequest(pool);
      const preparation = asked.preparation!;
      const inserted = (
        other: Readonly<Record<string, unknown>>,
        onReceipt: Readonly<Record<string, unknown>> = {},
      ) =>
        tried(async (client) => {
          const token = randomUUID();
          const [receiptId, preparationId] = [randomUUID(), randomUUID()];
          await client.query(
            "UPDATE platform.staff_customize_review_requests SET status='PREPARING', claim_token=$2, preparation_id=NULL WHERE request_id=$1",
            [asked.request, token],
          );
          const { rows } = await client.query<{ r: object; p: object }>(
            `SELECT to_jsonb(r) AS r, to_jsonb(p) AS p FROM platform.release_activation_preparations p
               JOIN platform.transition_preparation_receipts r ON r.receipt_id=p.transition_preparation_receipt_id
              WHERE p.preparation_id=$1`,
            [preparation],
          );
          const done = await client.query<{ outcome: string }>(
            'SELECT platform.staff_insert_review_preparation($1,$2,$3,$4,$5,$6) AS outcome',
            [
              tenantId,
              environmentId,
              asked.request,
              token,
              { ...rows[0]!.r, receipt_id: receiptId, ...onReceipt },
              {
                ...rows[0]!.p,
                preparation_id: preparationId,
                transition_preparation_receipt_id: receiptId,
                ...other,
              },
            ],
          );
          const by = await client.query<{ by: string }>(
            'SELECT staff_step_back_by AS by FROM platform.release_activation_preparations WHERE preparation_id=$1',
            [preparationId],
          );
          return [done.rows[0]!.outcome, by.rows[0]?.by];
        });
      assert.deepEqual(await inserted({}), ['PREPARED', owner.principalId]);
      assert.deepEqual(
        await inserted({ staff_step_back_by: second.principal }),
        ['PREPARED', owner.principalId],
        'the worker said that somebody else asked',
      );
      for (const [what, preparationOf, receiptOf] of [
        [
          'another version',
          { target_release_id: live.releaseId },
          { target_release_id: live.releaseId },
        ],
        [
          'other evidence',
          { verification_evidence_digest: '\\x' + '00'.repeat(32) },
          {},
        ],
        [
          'a storage plan',
          { transition_plan_digest: '\\x' + '00'.repeat(32) },
          {},
        ],
      ] as const)
        await assert.rejects(
          inserted(preparationOf, receiptOf),
          /STAFF_REVIEW_ROWS_MISMATCH/u,
          what,
        );

      // Whoever asked does not say yes while somebody else can.
      await anotherApprover(pool, realm);
      const read = (principal: string) =>
        tried((client) =>
          client.query(
            "SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4)",
            [tenantId, environmentId, principal, preparation],
          ),
        );
      await assert.rejects(
        read(owner.principalId),
        /decision requires a separate approver/u,
        'whoever asked for it could approve it',
      );
      assert.equal((await read(second.principal)).rowCount, 1);
      await assert.rejects(
        tried((client) =>
          client.query(
            `SELECT north_star_internal.staff_step_back_own(jsonb_populate_record(NULL::platform.release_approvals,
               jsonb_build_object('tenant_id',$1::uuid,'environment_id',$2::uuid,'preparation_id',$4::uuid,'staff_proof_id',gen_random_uuid(),
                 'approving_human_id',$3::uuid,'initiating_human_id',$3::uuid)),$3::uuid)`,
            [tenantId, environmentId, owner.principalId, preparation],
          ),
        ),
        /decision requires a separate approver/u,
        'the row of the approval did not ask again',
      );

      // Another change goes live first: the step back ends, in words.
      await goLive(role(READS, ALSO));
      assert.equal(await decidable(preparation), false);
      const ended = await review.drafting.staffStepBack(owner);
      assert.match(ended!.mine!.sentence, /Something else went live first/u);
      assert.equal(ended!.mine!.open, false);

      // A role gives less now. Going back gives more again: only somebody who holds
      // all of it asks, and holds it until it is live.
      await goLive(role(READS));
      const narrow = await base();
      await assert.rejects(
        ask(second.context),
        refused(
          'CUSTOMIZE_PERMISSION_BY_NAME_NOT_HELD',
          /only a person who holds all of that/u,
        ),
      );
      assert.match(
        (await review.drafting.staffStepBack(second.context))!.refused!,
        /give a role more than it has/u,
      );
      const both = await author(READS, ALSO);
      const wider = await prepared(both.context);
      assert.equal(await decidable(wider), true);
      await both.loses(ALSO);
      assert.equal(
        await decidable(wider),
        false,
        'a right comes back by somebody who does not hold it',
      );
      await both.loses(ALSO, false);
      const { attempt } = await review.approve(wider, both.principal);
      // The operator's own way asks nobody anything, so it is not one for this.
      await assert.rejects(
        activateDecisionAttempt(review.verifier, realm, attempt),
        /made live by the staff worker alone/u,
      );
      await both.loses(ALSO);
      const [stopped] = await review.activations();
      assert.ok(
        stopped?.status === 'REFUSED' &&
          /may not any more/u.test(stopped.reason),
        'the go-live did not ask again: ' + JSON.stringify(stopped),
      );
      assert.equal(
        (await base()).fence,
        narrow.fence,
        'it went live all the same',
      );
      await both.loses(ALSO, false);
      assert.deepEqual(await company.activations(), ['SWAPPED_VERIFIED']);
      const back = await base();
      assert.notEqual(back.releaseId, narrow.releaseId);
      assert.match(
        (await review.drafting.staffStepBack(both.context))!.mine!.sentence,
        /^Done: approved/u,
      );
      await assert.rejects(
        ask(),
        refused('CUSTOMIZE_NOTHING_TO_ROLL_BACK', /no step back/u),
      );

      // An approval that goes away is the owner's to take away.
      await goLive({
        kind: 'requireApproval',
        entity: KILN,
        action: 'Fire',
      });
      await assert.rejects(
        ask(both.context),
        refused('CUSTOMIZE_STEP_BACK_OWNER', /take an approval away/u),
      );
      const mine = await prepared();
      assert.equal(
        await review.drafting.withdrawStaffReview(
          (await stepBackRequest(pool)).request,
          owner,
        ),
        true,
      );
      assert.equal(
        await decidable(mine),
        false,
        'withdrawn, and still offered',
      );
      await prepared();
    },
    {
      drafts: true,
      afterInstall: ({ databaseUrl }) =>
        liveBefore(databaseUrl('postgres'), first, kilns),
      initial: {
        authored: first.authored as Record<string, unknown>,
        compiled: first.envelope,
      },
    },
  );
});
