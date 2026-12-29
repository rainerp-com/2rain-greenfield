// postgres-suite: postgres-412 (estimate 176 s)
import '../helpers/use-orders-design.js';
import { unseatOwner } from '../helpers/staff-books-start.js';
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
      assert.doesNotMatch(opened.html, /Saved supplier bills and payments/u);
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
      // Open the Builder again through the other request. Read the values
      // from the returned controls, not the preview we already hold.
      const reopened = await visit(builder);
      assert.equal(reopened.status, 200);
      const section = reopened.html.match(
        /<summary>Saved supplier bills and payments<\/summary>([\s\S]*?)<\/details>/u,
      )?.[1];
      assert.ok(section, 'reopen: no saved supplier form');
      assert.doesNotMatch(section, /previewSave|previewReview/u);
      assert.ok(!section.includes(token.split('.')[0]!));
      const filled = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field(section, 'previewBase'),
      });
      for (const key of [
        'previewPayableTarget',
        'previewLabel',
        'previewBillPrefix',
        'previewPayment',
        'previewPaymentPrefix',
        'previewAllocation',
      ]) {
        const value: string | undefined =
          key === 'previewPayableTarget'
            ? section.match(/<option value="([^"]+)" selected>/u)?.[1]
            : section.match(
                new RegExp('name="' + key + '"[^>]*value="([^"]*)"', 'u'),
              )?.[1];
        assert.ok(value, 'reopen: missing ' + key);
        assert.equal(form.get(key), value);
        filled.set(key, value);
      }
      const edited = new URLSearchParams(filled);
      edited.set('previewPaymentPrefix', 'EDIT');
      const editedPage = await visit(builder, edited);
      assert.equal(editedPage.status, 200);
      assert.match(
        editedPage.html,
        /name="previewPaymentPrefix" value="EDIT"/u,
      );
      assert.doesNotMatch(
        editedPage.html,
        /Saved supplier bills and payments/u,
      );
      const repeated = await visit(builder, filled);
      assert.equal(repeated.status, 200);
      filled.set('previewSave', field(repeated.html, 'previewSave'));
      const reused = await visit(builder, filled);
      assert.equal(reused.status, 200);
      const fresh = field(reused.html, 'previewReview');
      assert.equal(
        fresh.split('.')[0],
        token.split('.')[0],
        'reopening created another draft',
      );
      filled.delete('previewSave');
      filled.set('previewReview', fresh);
      assert.equal((await active()).release, before.release);
      const sent = await visit(builder, filled);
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
      // One tick of the activation worker prepares storage and swaps the
      // release. The test holds no publishing-service call and no attempt id.
      assert.deepEqual(await review.activations(), [
        { attempt, status: 'SWAPPED_VERIFIED' },
      ]);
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
      // OWNER-SEAT-1: the seat holds it from the verified design; unseat it.
      await unseatOwner(pool, f.realm, prefix + 'allocation_archive');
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
