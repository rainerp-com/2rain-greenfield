// postgres-suite: postgres-102 (estimate 150 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { provisionDecisionMembership } from '../helpers/staff-decision-checks.js';
import { staffBillingCommands } from '../helpers/staff-issued-invoice.js';
import {
  planningSession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';

// OWNER-ACTIVATION-1. The owner designs, a second person approves, and the
// deployed activation worker makes the design live. The test never calls the
// publishing service and never hands the worker an attempt, patch or preparation.
test('an independently approved owner design goes live through the activation worker and posts a bill', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { pool, review, handle, visit, builder, tenantId, environmentId } =
        session;
      const author = session.actor.principalId;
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
      await pool.query(
        'SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)',
        [tenantId, author, randomUUID(), randomUUID()],
      );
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

      // Another tenant's tick and an attempt that does not exist touch nothing.
      assert.deepEqual(
        await review.activations({
          realm: { tenantId: randomUUID(), environmentId },
        }),
        [],
        'another tenant activated this release',
      );
      await assert.rejects(
        runDecisionVerifier(review.verifier, f.realm, randomUUID()),
      );
      assert.equal(await current(), before.release);

      // Storage not ready: a tick without the storage worker leaves the same
      // approval usable, with no outcome and no switch.
      for (let i = 0; i < 2; i++) {
        assert.deepEqual(await review.activations({ storage: false }), [
          { attempt, status: 'STORAGE_NOT_READY' },
        ]);
        assert.deepEqual(await counts(attempt), {
          outcomes: 0,
          swaps: 0,
          verified: 0,
        });
        assert.equal(await current(), before.release);
      }

      // One full tick prepares storage and switches; the reader sees the
      // candidate only after verification.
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
        number: 'S-01',
        name: 'Supplier A',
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
    { drafts: true },
  );
});
