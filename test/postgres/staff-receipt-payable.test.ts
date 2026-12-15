// postgres-suite: postgres-93 (estimate 720 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { recheckStoredPayable } from '../../packages/postgres-provider/src/stored-charge-preview.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { postedDeliveryPath } from '../../packages/canonical-model/src/posted-delivery.js';
import { publishInflowDesign } from '../helpers/staff-fresh-inflow.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  planGrant,
  planningSession,
} from '../helpers/staff-planning-session.js';
import { field } from '../helpers/staff-preview-client.js';
import { staffStockCommands } from '../helpers/staff-priced-receipt.js';
import { storePostedReceipt } from '../helpers/staff-stored-receipt.js';

test('a signed-in owner publishes a payable against an existing priced receipt', async () => {
  const ns = 'northstar.app:';
  const name = 'custom_supplier_bill';
  const comparison = {
    orderAccountRelationId: ns + 'relation.custom_source_requests_supplier',
    orderUnitPriceFieldId: ns + 'field.custom_source_requests_lines_unit_rate',
  };
  const selection =
    comparison.orderAccountRelationId + '|' + comparison.orderUnitPriceFieldId;
  const account = ns + 'entity.party';
  const product = ns + 'entity.item';
  await withStaffBrowser(
    async (f) => {
      const session = await planningSession(f);
      const { grant: authorize } = await publishInflowDesign(
        f,
        session,
        'booked',
        true,
      );
      for (const id of [
        'custom_source_requests_create',
        'custom_source_requests_lines_create',
        'custom_source_requests_action_open',
        'custom_arrivals_create',
        'custom_arrivals_read',
        'custom_arrivals_lines_create',
        'custom_arrivals_lines_read',
        'custom_arrivals_action_mark_ready',
        'custom_arrivals_action_receive_stock',
      ])
        await authorize(ns + 'permission.' + id);
      const {
        builder,
        handle,
        active,
        visit,
        review,
        actor,
        pool,
        tenantId,
        environmentId,
      } = session;
      const before = await active();
      const path = postedDeliveryPath(
        before.definition,
        ns + 'entity.custom_arrivals_lines',
      );
      assert.ok(path);
      const supplier = await (
        await staffStockCommands(f, handle)
      ).create('party', { number: 'S-04', name: 'Supplier D' });
      const ids = await storePostedReceipt(f, handle, supplier);
      const opened = await visit(builder);
      assert.equal(opened.status, 200);
      assert.match(
        opened.html,
        /name="chargePrefix"/u,
        'no signed-in receipt bill choice',
      );
      assert.ok(
        opened.html.includes('value="' + selection + '"'),
        'missing the request source option',
      );
      const form = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field(opened.html, 'previewBase'),
        previewLabel: 'Supplier bill',
        chargeTarget: path.deliveryLineEntityId,
        chargeAccount: account,
        chargeProduct: product,
        chargePrefix: 'SB',
        chargeComparison: selection,
      });
      const altered = (key: string, value: string) => {
        const other = new URLSearchParams(form);
        if (value) other.set(key, value);
        else other.delete(key);
        return visit(builder, other);
      };
      assert.equal(
        (await altered('chargeAccount', product)).status,
        422,
        'accepted an unrelated supplier type',
      );
      assert.equal(
        (
          await altered(
            'chargeComparison',
            comparison.orderAccountRelationId +
              '|' +
              ns +
              'field.custom_arrivals_lines_unit_cost',
          )
        ).status,
        422,
        'offered a price from another document',
      );
      const preview = await visit(builder, form);
      assert.equal(preview.status, 200, 'receipt bill preview refused');
      assert.match(
        preview.html,
        /Companies using stock accounting cannot post these lines to Expense/u,
      );
      assert.equal(
        field(preview.html, 'chargeComparison'),
        selection,
        'lost sources after preview',
      );
      form.set('previewSave', field(preview.html, 'previewSave'));
      assert.equal(
        (await altered('chargeComparison', '')).status,
        409,
        'removed sources after preview',
      );
      assert.equal(
        (await altered('chargePrefix', 'AB')).status,
        409,
        'changed prefix after preview',
      );
      const saved = await visit(builder, form);
      assert.equal(saved.status, 200, 'receipt bill save refused');
      const token = field(saved.html, 'previewReview');
      form.delete('previewSave');
      form.set('previewReview', token);
      assert.equal(
        field(saved.html, 'chargeComparison'),
        selection,
        'lost sources after save',
      );
      assert.equal(
        (await altered('chargeComparison', '')).status,
        409,
        'removed sources after save',
      );
      const ordinary = new URLSearchParams(form);
      ordinary.delete('chargePrefix');
      ordinary.delete('chargeComparison');
      assert.equal(
        (await visit(builder, ordinary)).status,
        409,
        'changed payable into an editable charge',
      );
      const submitted = await visit(builder, form);
      assert.equal(submitted.status, 200, 'receipt bill submission refused');
      assert.match(submitted.html, /Sent for review/u);
      assert.equal(
        (await active()).release,
        before.release,
        'published without approval',
      );
      const patchId = token.split('.')[0]!;
      const pending = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, patchId],
      );
      assert.equal(pending.rowCount, 1);
      const terms = pending.rows[0].terms;
      assert.match(
        terms.diff,
        /Companies using stock accounting cannot post stock lines to Expense/u,
        'approval lost the stock posting limit',
      );
      assert.match(
        terms.diff,
        /uses "Product" for the product, "Delivery" for the receipt and "Billed" for the quantity/u,
      );
      assert.match(
        terms.diff,
        /supplier link "Supplier" and unit price "Unit rate"/iu,
        'approval lost the selected comparison',
      );
      const decision = await review.approve(
        terms.preparation,
        actor.principalId,
      );
      assert.notEqual(decision.approver, actor.principalId);
      assert.equal((await review.activate(patchId)).status, 'activated');
      const published = await active();
      assert.equal(published.release, terms.candidate);
      assert.notEqual(published.release, before.release);
      const { definition } = published;
      assert.ok(definition.languageVersion === 'v6');
      assert.equal(
        definition.openItems?.find((i) => i.entityId === ns + 'entity.' + name)
          ?.direction,
        'payable',
        'published a plain draft instead of a payable',
      );
      assert.deepEqual(
        definition.openItemPostings?.find(
          (o) => o.openItemEntityId === ns + 'entity.' + name,
        )?.receiptComparison,
        comparison,
        'released different sources',
      );
      const grant = planGrant(f, published.permissions);
      for (const suffix of ['read', 'create', 'lines_read', 'lines_create'])
        await grant(ns + 'permission.' + name + '_' + suffix);
      const { create } = await staffStockCommands(f, handle);
      const parent = await create(
        name,
        { name: 'First batch', currency: 'CAD' },
        { supplier },
      );
      const lineId = await create(
        name + '_lines',
        { line_number: '1', billed: '5', unit: 'EA', price: '4', amount: '20' },
        {
          parent,
          request: ids.orderLine,
          delivery: ids.deliveryLine,
          product: ids.item,
        },
      );
      const page = await visit(
        '/?' +
          new URLSearchParams({
            surface: ns + 'surface.' + name + '_detail',
            record: parent,
            [ns + 'parameter.' + name + '_get_legal_entity_scope']: f.company,
          }),
      );
      assert.equal(page.status, 200, 'could not open the saved bill');
      assert.match(
        page.html,
        /Compare saved prices/u,
        'the saved payable omitted the source comparison',
      );
      assert.match(
        page.html,
        /Receipt<\/th><td>5(?:\.0+)? EA<\/td><td>CAD 4(?:\.0+)?<\/td>/u,
        'wrong receipt price on the saved payable',
      );
      // The internal recheck requires explicit source roles, independent
      // of the read-only page. No test fixture builds the match rule.
      const db = await pool.connect();
      try {
        await db.query('BEGIN');
        await db.query(
          `SELECT set_config('north_star.tenant_id',$1,true),
            set_config('north_star.environment_id',$2,true),
            set_config('north_star.principal_id',$3,true)`,
          [tenantId, environmentId, actor.principalId],
        );
        const checked = await recheckStoredPayable(db, {
          ...published.generation,
          companyId: f.company,
          recordId: parent,
          expectedRevision: 1,
          payable: {
            entityId: ns + 'entity.' + name,
          },
        });
        assert.ok(
          checked.ok && checked.outcome === 'within',
          'published bill could not match its receipt',
        );
        assert.equal(checked.baseDistribution.currency, 'CAD');
        assert.equal(checked.chargedTotalMinor, 2000n);
        assert.equal(checked.expectedTotalMinor, 2000n);
        assert.deepEqual(
          checked.baseDistribution.shares.map((s) => [
            s.lineId,
            s.clearingMinor,
          ]),
          [[lineId, 2000n]],
          'published bill lost its original receipt credit',
        );
      } finally {
        try {
          await db.query('ROLLBACK');
        } finally {
          db.release();
        }
      }
    },
    {
      drafts: true,
    },
  );
});
