// postgres-suite: postgres-415 (estimate 175 s)
import '../helpers/use-orders-design.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { customPermissionBindings } from '../../packages/customization/src/index.js';
import { ensureScope } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  WAIT_NOT_RECORDED,
  runDecisionVerifier,
} from '../../apps/api/src/staff-decisions.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { provisionDecisionMembership } from '../helpers/staff-decision-checks.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { staffBillingCommands } from '../helpers/staff-issued-invoice.js';
import {
  planningSession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { rentalApplication } from '../helpers/line-totals-fixture.js';
import { createMaterial, field } from '../helpers/staff-preview-client.js';
import {
  staffPricedReceipt,
  staffStockCommands,
} from '../helpers/staff-priced-receipt.js';

// The installed release restricts one action nobody here uses to a role, so
// every design's desired state names that role and publishing re-checks it.
const RESTRICTION_ROLE = 'activation-check';
function restrictedInitial() {
  const authored = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  );
  authored.operationRoleNarrowings = [
    {
      operationId: 'northstar.app:operation.sales_order_reopen',
      roleKey: RESTRICTION_ROLE,
    },
  ];
  return {
    authored,
    compiled: rentalApplication(authored, customPermissionBindings(authored)),
  };
}

// OWNER-ACTIVATION-1. The owner designs, a second person approves, and the
// deployed staff worker makes the design live through the publishing service's
// own go-live checks. The test never calls the publishing service and never
// hands the worker an attempt, patch or preparation.
test('an independently approved owner design goes live through the activation worker and posts a bill', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, review, handle, visit, builder, tenantId, environmentId } =
        session;
      const author = session.actor.principalId;
      await pool.query(
        'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,gen_random_uuid(),$3)',
        [tenantId, environmentId, RESTRICTION_ROLE],
      );
      const restriction = (revoked: boolean) =>
        pool.query(
          `UPDATE platform.current_policy_roles SET revoked_at=${revoked ? 'now()' : 'NULL'}
            WHERE tenant_id=$1 AND environment_id=$2 AND role_key=$3`,
          [tenantId, environmentId, RESTRICTION_ROLE],
        );
      // A row written past its triggers: an approval the review path never makes.
      const forge = async (set: string, params: unknown[]) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query('SET LOCAL session_replication_role = replica');
          await client.query(
            `UPDATE platform.release_approvals SET ${set} WHERE activation_attempt_id=$1`,
            params,
          );
          await client.query('COMMIT');
        } finally {
          client.release();
        }
      };
      const before = await session.active();
      const ns = 'northstar.app:';
      const prefix = ns + 'permission.custom_supplier_';
      const current = async () =>
        (await readVerifiedServing(review.runtime, session.actor))?.releaseId;
      const counts = async (attempt: string) =>
        (
          await pool.query(
            `SELECT (SELECT count(*)::int FROM platform.release_activation_attempt_outcomes WHERE activation_attempt_id=$1) AS outcomes,
                    (SELECT count(*)::int FROM platform.release_activation_swap_receipts WHERE activation_attempt_id=$1) AS swaps,
                    (SELECT count(*)::int FROM platform.release_activation_verification_receipts
                      WHERE activation_attempt_id=$1 AND status='SWAPPED_VERIFIED') AS verified`,
            [attempt],
          )
        ).rows[0] as { outcomes: number; swaps: number; verified: number };

      // The owner designs a supplier bill and payment and sends it for review.
      const opened = await visit(builder);
      assert.equal(opened.status, 200);
      const form = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field(opened.html, 'previewBase'),
        previewLabel: 'Supplier bill',
        previewType: 'text',
        previewPayableTarget: ns + 'entity.party',
        previewBillPrefix: 'SB',
        previewPayment: 'Supplier payment',
        previewPaymentPrefix: 'SP',
        previewAllocation: 'Supplier allocation',
      });
      const preview = await visit(builder, form);
      assert.equal(preview.status, 200, 'expected a supplier bill preview');
      form.set('previewSave', field(preview.html, 'previewSave'));
      const saved = await visit(builder, form);
      assert.equal(saved.status, 200, 'expected a saved payable proposal');
      form.delete('previewSave');
      const token = field(saved.html, 'previewReview');
      form.set('previewReview', token);
      const sent = await visit(builder, form);
      assert.equal(sent.status, 200, 'expected a submitted payable');
      assert.match(sent.html, /Sent for review/u);
      const pending = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
           FROM platform.release_activation_preparations
          WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, token.split('.')[0]],
      );
      assert.equal(pending.rowCount, 1);
      const terms = pending.rows[0].terms;

      // Unapproved: the worker finds nothing to make live.
      assert.deepEqual(await review.activations(), [], 'unapproved: activated');
      assert.equal(await current(), before.release);

      // Self-approved: the author, signed in to the identity service with
      // membership and approver eligibility, cannot review their own design.
      const identityHandle = randomBytes(32).toString('base64url');
      await pool.query(
        `INSERT INTO platform.staff_sessions(tenant_id,environment_id,principal_id,family_id,method,assurance,authenticated_at,last_activity,absolute_deadline,identity_digest,application_digest,handoff_deadline,browser_binding)
         VALUES($1,$2,$3,gen_random_uuid(),'webauthn','user-verified-passkey',now(),now(),now()+interval '12 hours',$4,$5,now(),$6)`,
        [
          tenantId,
          environmentId,
          author,
          digest(identityHandle),
          randomBytes(32),
          randomBytes(32),
        ],
      );
      await provisionDecisionMembership(pool, {
        tenantId,
        environmentId,
        principal: author,
        company: null,
      });
      // The author holds approver eligibility. OWNER-SEAT-1: the install step
      // already licenses the seated owner, so the disclosed operator setup is
      // applied only when it is not already in force (batch 245).
      const eligible = await pool.query<{ eligible: boolean }>(
        `SELECT eligible FROM platform.release_approver_eligibility_events
          WHERE tenant_id=$1 AND principal_id=$2 ORDER BY policy_version DESC LIMIT 1`,
        [tenantId, author],
      );
      if (eligible.rows[0]?.eligible !== true)
        await pool.query(
          'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
          [tenantId, author, randomUUID(), randomUUID()],
        );
      // SOLE-OWNER-APPROVAL-1: alone, the seated owner may approve their own
      // design; once another person could approve it, they may not.
      const alone = (await f.identity.review(
        { kind: 'customize', company: null, targets: [terms.preparation] },
        identityHandle,
      )) as { terms: { targets: { ownApproval?: { reason: string } }[] } };
      assert.equal(alone.terms.targets[0]!.ownApproval?.reason, 'sole-owner');
      await anotherApprover(pool, { tenantId, environmentId });
      await assert.rejects(
        f.identity.review(
          { kind: 'customize', company: null, targets: [terms.preparation] },
          identityHandle,
        ),
        /separate approver/u,
        'self-approved: the author reviewed their own design',
      );
      assert.deepEqual(await review.activations(), [], 'self-approved: live');
      assert.equal(await current(), before.release);

      // A second person approves with their passkey.
      const { approver, attempt } = await review.approve(
        terms.preparation,
        author,
      );
      assert.notEqual(approver, author);
      assert.deepEqual(await counts(attempt), {
        outcomes: 0,
        swaps: 0,
        verified: 0,
      });

      const zero = { outcomes: 0, swaps: 0, verified: 0 };
      const untouched = async (message?: string) => {
        assert.deepEqual(await counts(attempt), zero, message);
        assert.equal(await current(), before.release, message);
      };

      // A real second tenant's tick and an attempt that does not exist touch nothing.
      const other = await ensureScope(
        pool,
        'staff-owner-activation-other',
        'production',
      );
      assert.notEqual(other.runtime.tenantId, tenantId);
      assert.deepEqual(
        await review.activations({
          realm: {
            tenantId: other.runtime.tenantId,
            environmentId: other.runtime.environmentId,
          },
        }),
        [],
        'another tenant activated this release',
      );
      await assert.rejects(
        runDecisionVerifier(review.verifier, f.realm, randomUUID()),
      );
      assert.equal(await current(), before.release);

      // A self-approved row, even if one existed, is not the worker's to make live.
      const row = (
        await pool.query(
          'SELECT approving_human_id, staff_proof_id FROM platform.release_approvals WHERE activation_attempt_id=$1',
          [attempt],
        )
      ).rows[0];
      await forge('approving_human_id=initiating_human_id', [attempt]);
      assert.deepEqual(
        await review.activations(),
        [],
        'self-approved row picked up',
      );
      await untouched();
      await forge('approving_human_id=$2', [attempt, row.approving_human_id]);
      // Nor is an approval made through the publishing service that no staff
      // decision asked to go live.
      await forge('staff_proof_id=NULL', [attempt]);
      assert.deepEqual(
        await review.activations(),
        [],
        'publishing-service approval picked up',
      );
      await untouched();
      await forge('staff_proof_id=$2', [attempt, row.staff_proof_id]);

      // Storage not ready: with the storage worker's login unavailable, two
      // ticks report why (retryable: WAITING, never counted toward a give-up,
      // even for a worker whose limit is one failure) and leave the same
      // approval usable.
      await pool.query('ALTER ROLE north_star_module_materializer NOLOGIN');
      await pool.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE usename='north_star_module_materializer'",
      );
      const waiting = new Map();
      const notices = new Map<string, number>();
      for (let i = 1; i <= 2; i++) {
        const [refused, ...rest] = await review.activations({
          failures: waiting,
          retryLimit: 1,
          waits: notices,
          noticeAfter: 2,
        });
        assert.deepEqual(rest, []);
        assert.equal(refused?.attempt, attempt);
        assert.ok(
          refused?.status === 'WAITING' &&
            /not permitted to log in/u.test(refused.reason),
          'storage not ready: ' + JSON.stringify(refused),
        );
        await untouched('storage not ready: went live');
      }
      assert.equal(waiting.size, 0, 'a retryable refusal was counted');
      // OWNER-ACTIVATION-3 (D2): a login that keeps being refused is not only
      // a log line: after two waiting passes the owner sees it on Customize,
      // in plain words, and the approval stays usable.
      const notice = await pool.query(
        'SELECT passes, swapped, reason FROM platform.staff_activation_waits WHERE activation_attempt_id=$1',
        [attempt],
      );
      assert.equal(notice.rowCount, 1, 'waiting login not recorded');
      assert.equal(notice.rows[0].swapped, false);
      assert.match(
        notice.rows[0].reason,
        /^The staff worker's database login was refused \(28000: wrong password, or the login is not allowed\)/u,
      );
      const waitingPage = await visit(builder);
      assert.equal(waitingPage.status, 200);
      assert.match(
        waitingPage.html,
        /An approved change is waiting to go live<\/h2><p>The staff worker has tried 2 times and keeps trying: The staff worker&#39;s database login was refused/u,
        'waiting login not shown on Customize',
      );
      // HARDEN-1 review (owner ruling 1): a waiting notice that cannot be
      // written is reported like a give-up that cannot be written: the pass
      // goes on, nothing is counted, and the next pass writes it.
      await pool.query(
        'REVOKE INSERT ON platform.staff_activation_waits FROM north_star_activation_verifier',
      );
      try {
        const [unwritten, ...others] = await review.activations({
          failures: waiting,
          retryLimit: 1,
          waits: notices,
          noticeAfter: 2,
        });
        assert.deepEqual(others, []);
        assert.equal(unwritten?.attempt, attempt);
        assert.ok(
          unwritten?.status === 'FAILED' &&
            unwritten.reason === WAIT_NOT_RECORDED &&
            /permission denied for table staff_activation_waits/u.test(
              unwritten.detail ?? '',
            ) &&
            unwritten.failures === 0,
          'a failed wait write was not reported: ' + JSON.stringify(unwritten),
        );
        assert.equal(waiting.size, 0, 'a failed wait write was counted');
        await untouched('failed wait write: went live');
      } finally {
        await pool.query(
          'GRANT INSERT ON platform.staff_activation_waits TO north_star_activation_verifier',
        );
      }
      const [rewritten] = await review.activations({
        failures: waiting,
        retryLimit: 1,
        waits: notices,
        noticeAfter: 2,
      });
      assert.equal(rewritten?.status, 'WAITING');
      assert.equal(
        (
          await pool.query(
            'SELECT passes FROM platform.staff_activation_waits WHERE activation_attempt_id=$1',
            [attempt],
          )
        ).rows[0]?.passes,
        4,
        'the next pass did not write the waiting notice',
      );
      await pool.query('ALTER ROLE north_star_module_materializer LOGIN');

      // OWNER-ACTIVATION-3 (D3): a storage login that could not log in when
      // the worker opened, and that names another role, is checked before
      // its first use once it can log in: refused, nothing goes live.
      await pool.query('CREATE ROLE oa3_storage_impostor NOLOGIN');
      await pool.query(
        'GRANT north_star_module_materializer TO oa3_storage_impostor',
      );
      const impostor = review.databaseUrl('oa3_storage_impostor');
      // One worker process: the fixture keeps a worker opened with these
      // logins for both passes, as `staff worker` keeps its publisher.
      const [unchecked] = await review.activations({
        failures: new Map(),
        logins: { materializer: impostor },
      });
      assert.match(
        JSON.stringify(unchecked),
        /"status":"WAITING"[^}]*not permitted to log in/u,
      );
      await pool.query('ALTER ROLE oa3_storage_impostor LOGIN');
      const [impersonated] = await review.activations({
        failures: new Map(),
        logins: { materializer: impostor },
      });
      assert.match(
        JSON.stringify(impersonated),
        /"status":"FAILED"/u,
        'unchecked storage login used: ' + JSON.stringify(impersonated),
      );
      await untouched('unchecked storage login: went live');

      // A role the design's action restriction names, revoked after approval:
      // publishing refuses at go-live, and so does the worker.
      await restriction(true);
      const [revoked, ...more] = await review.activations();
      assert.deepEqual(more, []);
      assert.match(
        JSON.stringify(revoked),
        /"status":"REFUSED","reason":"CUSTOMIZE_TARGET_NOT_FOUND: An action restriction names a role that is inactive/u,
        'revoked restriction role went live',
      );
      await untouched();
      await restriction(false);

      // The exact-swap trigger disabled: refused. (A worker that gives an
      // attempt up records it for good: staff-owner-activation-recovery.)
      await pool.query(
        'ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap',
      );
      const [unswapped] = await review.activations({ failures: new Map() });
      assert.match(
        JSON.stringify(unswapped),
        // HARDEN-1: the stored reason is the fixed sentence; the cause is in
        // the worker log's redacted detail.
        /"status":"FAILED","reason":"An internal check stopped the switch\. The details are in the staff worker log; contact support\.","detail":"active_release_pointer_exact_swap is not enabled name=Error at=[^"]+","failures":1/u,
        'disabled swap trigger went live',
      );
      await untouched();
      await pool.query(
        'ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap',
      );

      // One full worker pass prepares storage and switches; the reader sees
      // the candidate only after verification.
      assert.deepEqual(await review.activations(), [
        { attempt, status: 'SWAPPED_VERIFIED' },
      ]);
      assert.equal(await current(), terms.candidate);
      const once = await counts(attempt);
      assert.deepEqual(once, {
        outcomes: once.outcomes,
        swaps: 1,
        verified: 1,
      });

      // Replay: the next tick finds nothing and changes nothing.
      assert.deepEqual(await review.activations(), [], 'replay re-activated');
      assert.deepEqual(await counts(attempt), once);
      assert.equal(await current(), terms.candidate);

      // The inventory scope moved with the release: the owner posts stock.
      await staffPricedReceipt(f, handle, await createMaterial(f, handle));

      // The live design is used: post one supplier bill.
      const model = await session.active();
      assert.equal(model.release, terms.candidate);
      const grant = planGrant(f, model.permissions);
      for (const suffix of [
        'bill_read',
        'bill_create',
        'bill_lines_read',
        'bill_lines_create',
        'bill_action_issue',
      ])
        await grant(prefix + suffix);
      const scope = [tenantId, environmentId, f.company];
      await pool.query(
        "INSERT INTO platform.ledger_companies(tenant_id,environment_id,company_id,books_start) VALUES ($1,$2,$3,'2000-01-01')",
        scope,
      );
      await pool.query(
        'INSERT INTO platform.ledger_entry_counters(tenant_id,environment_id,company_id) VALUES ($1,$2,$3)',
        scope,
      );
      for (const [code, role] of [
        ['2000', 'payable'],
        ['5000', 'expense'],
      ] as const)
        await pool.query(
          'INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label) VALUES ($1,$2,$3,gen_random_uuid(),$4,$5,true,$4)',
          [...scope, code, 'northstar.ledger:role.' + role],
        );
      const { create } = await staffStockCommands(f, handle);
      const supplier = await create('party', {
        number: 'S-02',
        name: 'Supplier B',
      });
      const day = (
        await pool.query<{ day: string }>(
          'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
          [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
        )
      ).rows[0]!.day;
      const bill = await create(
        'custom_supplier_bill',
        { name: 'Inspection', currency: 'CAD', document_date: day },
        { supplier },
      );
      await create(
        'custom_supplier_bill_lines',
        { line_number: '1', item: 'Inspection', amount: '12.34' },
        { parent: bill },
      );
      const { entry, operationGateway, invoke, ledger } =
        await staffBillingCommands(f, handle);
      assert.deepEqual(await ledger(), [], 'a draft posted a journal');
      const operationId = ns + 'operation.custom_supplier_bill_action_issue';
      const confirmation = await entry.run({}, (view) =>
        operationGateway.prepareIssueConfirmation(
          view,
          operationId,
          bill,
          f.company,
        ),
      );
      await invoke({
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: confirmation.review.input,
        confirmationGrant: confirmation.grant,
        idempotencyKey: randomUUID(),
      });
      const posted = await ledger();
      assert.deepEqual(
        posted.map((row) => [row.record_id, row.role_id, row.side, row.amount]),
        [
          [bill, 'northstar.ledger:role.expense', 'D', '1234'],
          [bill, 'northstar.ledger:role.payable', 'C', '1234'],
        ],
      );
    },
    { drafts: true, initial: restrictedInitial() },
  );
});
