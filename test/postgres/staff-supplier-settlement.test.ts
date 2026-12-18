// postgres-suite: postgres-84 (estimate 150 s)
import test from 'node:test';
import assert from 'node:assert/strict';
import { runDecisionVerifier } from '../../apps/api/src/staff-decisions.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  planningSession,
  planGrant,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { staffSupplierSettlement } from '../helpers/staff-supplier-settlement.js';

test('a signed-in owner publishes an expense bill and payment with separate settlement', async () => {
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const {
        pool,
        review,
        handle,
        visit,
        builder,
        tenantId,
        environmentId,
        actor,
        active,
      } = session;
      const before = await active();
      const ns = 'northstar.app:';
      const prefix = ns + 'permission.custom_supplier_';
      assert.equal(
        before.permissions.some(
          (p: { permissionId: string }) =>
            p.permissionId === prefix + 'bill_action_issue',
        ),
        false,
      );
      const opened = await visit(builder);
      assert.equal(opened.status, 200);
      assert.match(
        opened.html,
        /name="previewPayableTarget"/u,
        'no payable choices in the signed-in Builder',
      );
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
      const changedTerms = async () => {
        const changed = new URLSearchParams(form);
        changed.set('previewPaymentPrefix', 'OTHER');
        assert.equal(
          (await visit(builder, changed)).status,
          409,
          'the supplier decision accepted a changed payment prefix',
        );
      };
      await changedTerms();
      const saved = await visit(builder, form);
      assert.equal(saved.status, 200, 'expected a saved payable proposal');
      form.delete('previewSave');
      const token = field(saved.html, 'previewReview');
      form.set('previewReview', token);
      await changedTerms();
      const sent = await visit(builder, form);
      assert.equal(sent.status, 200, 'expected a submitted payable');
      assert.match(sent.html, /Sent for review/u);
      assert.equal((await active()).release, before.release);
      const patch = token.split('.')[0]!;
      const pending = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, patch],
      );
      assert.equal(pending.rowCount, 1);
      const terms = pending.rows[0].terms;
      const { approver, attempt } = await review.approve(
        terms.preparation,
        actor.principalId,
      );
      assert.notEqual(approver, actor.principalId);

      // The verifier may see an approval before the storage worker runs.
      // Two early deliveries must leave that same attempt usable.
      const verify = () =>
        runDecisionVerifier(review.verifier, f.realm, attempt);
      const outcomes = async () =>
        (
          await pool.query(
            `SELECT outcome_code FROM platform.release_activation_attempt_outcomes
              WHERE activation_attempt_id=$1`,
            [attempt],
          )
        ).rows;
      for (let i = 0; i < 2; i++) {
        assert.deepEqual(await verify(), [
          { attempt, status: 'STORAGE_NOT_READY' },
        ]);
        assert.deepEqual(await outcomes(), []);
        assert.equal((await active()).release, before.release);
      }
      // The existing approved service prepares storage and swaps the release.
      assert.equal((await review.activate(patch)).status, 'activated');
      assert.deepEqual(await outcomes(), [{ outcome_code: 'SWAPPED' }]);
      assert.deepEqual(await verify(), [
        { attempt, status: 'SWAPPED_VERIFIED' },
      ]);
      const model = await active();
      assert.equal(model.release, terms.candidate);
      assert.notEqual(model.release, before.release);
      assert.deepEqual(
        model.flows,
        before.flows,
        'an expense created a stock plan',
      );
      const grant = planGrant(f, model.permissions);
      for (const suffix of [
        'bill_read',
        'bill_create',
        'bill_lines_read',
        'bill_lines_create',
        'bill_action_issue',
        'payment_read',
        'payment_create',
        'payment_action_issue',
        'allocation_read',
        'allocation_create',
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
        ['1000', 'cash'],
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
      // The unapply is granted only when the release journey asks for it,
      // after its refusal without that permission has been checked.
      await staffSupplierSettlement(f, session, supplier, () =>
        grant(prefix + 'allocation_archive'),
      );
      assert.equal(
        (
          await pool.query(
            'SELECT FROM platform.inventory_movement_facts WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
            scope,
          )
        ).rowCount,
        0,
        'a manual expense moved physical stock',
      );
    },
    { drafts: true },
  );
});
