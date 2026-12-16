// postgres-suite: postgres-93 (estimate 720 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { COMPOSED_APPLICATION_INVENTORY_SCOPE } from '../../apps/api/src/composition-root.js';
import { reviewReceiptIssue } from '../../packages/postgres-provider/src/receipt-issue-review.js';
import { stageReceiptIssue } from '../../packages/postgres-provider/src/receipt-issue-stage.js';
import { recheckStoredPayable } from '../../packages/postgres-provider/src/stored-charge-preview.js';
import { csrf } from '../../apps/api/src/staff-protocol.js';
import { lowerQueryPredicate } from '../../packages/compiler/src/predicate-lowering.js';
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
  let filterReceipts = false;
  let permittedHeader = false;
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
      const {
        rows: [today],
      } = await pool.query<{ day: string }>(
        'SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day',
        [COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone],
      );
      assert.ok(today);
      const parent = await create(
        name,
        { name: 'First batch', currency: 'CAD', document_date: today.day },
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
      const detail = (record: string) =>
        '/?' +
        new URLSearchParams({
          surface: ns + 'surface.' + name + '_detail',
          record,
          [ns + 'parameter.' + name + '_get_legal_entity_scope']: f.company,
        });
      const page = await visit(detail(parent));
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
      const splitBill = async (amounts: string[]) => {
        const bill = await create(
          name,
          {
            name: 'Split ' + amounts.join(' and '),
            currency: 'CAD',
            document_date: today.day,
          },
          { supplier },
        );
        const idsForLines = [];
        for (const [i, amount] of amounts.entries()) {
          idsForLines.push(
            await create(
              name + '_lines',
              {
                line_number: String(i + 1),
                billed: String(i + 2),
                unit: 'EA',
                price: '4',
                amount,
              },
              {
                parent: bill,
                request: ids.orderLine,
                delivery: ids.deliveryLine,
                product: ids.item,
              },
            ),
          );
        }
        return { bill, idsForLines };
      };
      const parts = await splitBill(['8', '12']);
      const swapped = await splitBill(['12', '8']);
      const operationId = ns + 'operation.' + name + '_action_issue';
      const attemptIssue = (recordId: string) =>
        visit(
          detail(recordId),
          new URLSearchParams({
            _csrf: csrf(handle),
            operationId,
            idempotencyKey: randomUUID(),
            recordId,
            expectedRevision: '1',
          }),
        );
      const denied = await attemptIssue(parts.bill);
      assert.doesNotMatch(
        denied.html,
        /of receipt cost|confirmationGrant/u,
        'showed the cost without issue permission',
      );
      assert.ok(denied.status >= 400);
      // Only the published choices supply the source roles. The private
      // review is independent of the page and cannot issue the bill.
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
        const target = {
          ...published.generation,
          companyId: f.company,
          entityId: ns + 'entity.' + name,
          operationId: ns + 'operation.' + name + '_action_issue',
          recordId: parent,
          expectedRevision: 1,
        };
        const issue = (expectedReviewDigest?: string) =>
          reviewReceiptIssue(db, {
            ...target,
            ...(expectedReviewDigest !== undefined && { expectedReviewDigest }),
          });
        await assert.rejects(
          issue(),
          /RECEIPT_ISSUE_UNAVAILABLE/u,
          'reviewed a bill before the issue grant',
        );
        const summary = async (
          id: string,
          revision = 1,
          fence = published.generation.fence,
        ) =>
          (
            await db.query(
              'SELECT platform.open_item_receipt_cost($1,$2,$3,$4,$5,$6,$7) AS detail',
              [
                published.generation.pointerId,
                published.generation.releaseId,
                fence,
                operationId,
                f.company,
                id,
                revision,
              ],
            )
          ).rows[0].detail;
        await db.query('SAVEPOINT before_issue_permission');
        assert.equal(
          await summary(parent),
          null,
          'a bill reader obtained cost without issue permission',
        );
        await db.query('ROLLBACK TO SAVEPOINT before_issue_permission');
        await grant(ns + 'permission.' + name + '_action_issue');
        // Exercise the same private access predicate with the released
        // catalog and isolated authorization changes, without editing a release.
        const access = await db.query(
          `WITH live AS (
            SELECT o AS op, north_star_internal.ledger_release_projection(
              $1,'northstar.compiler:projection-family.operation-catalog')->'operations' AS ops,
              north_star_internal.ledger_release_projection(
              $1,'northstar.compiler:projection-family.query-catalog') AS catalog,
              north_star_internal.inventory_stock_plan(
                north_star_internal.trusted_tenant_id(),north_star_internal.trusted_environment_id(),$1) AS plan
            FROM jsonb_array_elements(north_star_internal.ledger_release_projection(
              $1,'northstar.compiler:projection-family.operation-catalog')->'operations') o
            WHERE o->>'operationId'=$2
          )
          SELECT
            north_star_internal.bill_cost_authorized($3,op,catalog,$4,ops,plan) AS allowed,
            north_star_internal.bill_cost_authorized($3,op || '{"excludedRoleKeys":["staff-owner"]}'::jsonb,catalog,$4,ops,plan) AS excluded,
            north_star_internal.bill_cost_authorized($3,op || '{"readBackQueryId":"other"}'::jsonb,catalog,$4,ops,plan) AS other,
            north_star_internal.bill_cost_authorized($3,op,
              jsonb_build_object('queries',(SELECT jsonb_agg(CASE WHEN q->>'sourceEntityId'=$4
                THEN jsonb_set(q,'{filter,value}','false'::jsonb) ELSE q END)
                FROM jsonb_array_elements(catalog->'queries') q)), $4,ops,plan) AS disabled,
            north_star_internal.bill_cost_authorized($3,op,catalog,$4,
              ops || (SELECT jsonb_agg(op || jsonb_build_object(
                'operationId','another','permissionId',q->>'permissionId',
                'excludedRoleKeys',jsonb_build_array('another-role')))
                FROM jsonb_array_elements(catalog->'queries') q
                WHERE q->>'sourceEntityId'=$4 AND q->>'queryType'='get'),plan) AS shared,
            north_star_internal.bill_cost_authorized($3,op,catalog,$4,ops,'{}') AS unpriced,
            (SELECT jsonb_object_agg(removed,north_star_internal.bill_cost_authorized($3,op,
              jsonb_build_object('queries',(SELECT jsonb_agg(jsonb_set(q,'{selections}',
                coalesce((SELECT jsonb_agg(s) FROM jsonb_array_elements(q->'selections') s
                 WHERE s->>'fieldId'<>removed),'[]'::jsonb))) FROM jsonb_array_elements(catalog->'queries') q)),
              $4,ops,plan))
             FROM unnest(ARRAY[op#>>'{openItem,item,lines,amountFieldId}',
               op#>>'{openItem,item,posting,counterRole,stockLines,quantityFieldId}',$5::text]) removed) AS hidden
          FROM live`,
          [
            published.generation.releaseId,
            operationId,
            f.company,
            ns + 'entity.custom_arrivals_lines',
            ns + 'field.custom_arrivals_lines_unit_cost',
          ],
        );
        assert.equal(access.rowCount, 1);
        assert.equal(
          access.rows[0].allowed,
          true,
          'denied the authorized cost predicate',
        );
        assert.equal(
          access.rows[0].excluded,
          false,
          'allowed a role excluded from the issue',
        );
        assert.equal(
          access.rows[0].other,
          false,
          'accepted a different header readback',
        );
        assert.equal(
          access.rows[0].disabled,
          false,
          'accepted a disabled receipt line read',
        );
        assert.equal(
          access.rows[0].shared,
          false,
          'accepted a receipt read restricted to an operation',
        );
        assert.equal(
          access.rows[0].unpriced,
          false,
          'accepted a missing actual cost route',
        );
        const hidden = access.rows[0].hidden;
        assert.equal(Object.keys(hidden).length, 3);
        assert.equal(
          hidden[ns + 'field.custom_arrivals_lines_unit_cost'],
          false,
          'revealed a receipt price hidden by selections',
        );
        assert.ok(
          Object.values(hidden).every((x) => x === false),
          'revealed a bill field hidden by selections',
        );
        assert.equal(
          await summary(parent, 1, published.generation.fence + 1),
          null,
          'a different release generation received a cost',
        );
        assert.equal(
          await summary(parent, 2),
          null,
          'a different draft revision received a cost',
        );
        assert.deepEqual(
          await summary(parts.bill),
          { currency: 'CAD', minorUnit: 2, amount: '2000', lines: 2 },
          'staff cost exposed more than the checked total and count',
        );
        // A concurrent policy writer must wait for the authorized read.
        const writer = await pool.connect();
        try {
          await assert.rejects(
            writer.query(
              'SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1 AND environment_id=$2 FOR UPDATE NOWAIT',
              [tenantId, environmentId],
            ),
            { code: '55P03' },
            'the cost read released its policy lock before the transaction ended',
          );
        } finally {
          writer.release();
        }
        for (const permission of [
          ns + 'permission.' + name + '_lines_read',
          ns + 'permission.custom_arrivals_lines_read',
          'northstar.runtime:permission.semantic-operation-boundary',
          'northstar.runtime:permission.semantic-query-boundary',
          'northstar.runtime:permission.legal-entity-read-scope',
        ]) {
          await db.query('SAVEPOINT without_access');
          const changed = await db.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
             WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL`,
            [tenantId, environmentId, permission],
          );
          assert.ok(changed.rowCount, 'missing test permission ' + permission);
          assert.equal(
            await summary(parts.bill),
            null,
            'disclosed receipt cost without ' + permission,
          );
          await db.query('ROLLBACK TO SAVEPOINT without_access');
        }
        assert.equal(
          await summary(swapped.bill),
          null,
          'a mismatched bill showed a receipt cost',
        );
        await assert.rejects(
          issue(),
          /RECEIPT_ISSUE_BOOKS_UNAVAILABLE/u,
          'accepted a missing payable account',
        );
        const payable = randomUUID();
        const addPayable = (id: string, code: string) =>
          db.query(
            "SELECT north_star_internal.ledger_put_account($1,$2,$3,'northstar.ledger:role.payable',$3,true)",
            [f.company, id, code],
          );
        await addPayable(payable, '2000');
        const splitSql =
          'SELECT * FROM north_star_internal.bill_draft_splits($1,$2,$3,$4,$5)';
        const readSplits = (bill: string, revision = 1) =>
          db.query(splitSql, [
            published.generation.releaseId,
            target.operationId,
            f.company,
            bill,
            revision,
          ]);
        const rejectSplits = async (
          bill: string,
          revision: number,
          reason: RegExp,
          message: string,
        ) => {
          await db.query('SAVEPOINT before_split');
          try {
            await assert.rejects(readSplits(bill, revision), reason, message);
          } finally {
            await db.query('ROLLBACK TO SAVEPOINT before_split');
          }
        };
        assert.deepEqual(
          (
            await db.query(`SELECT rolname FROM pg_roles
          WHERE rolname IN ('north_star_runtime','north_star_module_runtime')
            AND has_function_privilege(oid,'north_star_internal.bill_draft_splits(uuid,text,uuid,uuid,bigint)','EXECUTE')`)
          ).rows,
          [],
          'a runtime role could call the private split reader',
        );
        await rejectSplits(
          parts.bill,
          2,
          /billClaim\.draftChanged/u,
          'accepted a stale bill revision',
        );
        await rejectSplits(
          swapped.bill,
          1,
          /billClaim\.exactCostRequired/u,
          'accepted offsetting differences in saved amounts',
        );
        const splitRows = (await readSplits(parts.bill)).rows;
        assert.deepEqual(
          splitRows
            .map((r) => [r.bill_line_id, r.quantity, r.clearing_minor])
            .sort(),
          [
            [parts.idsForLines[0], '2', '800'],
            [parts.idsForLines[1], '3', '1200'],
          ].sort(),
          'saved quantities did not split one original receipt',
        );
        const splitReview = await reviewReceiptIssue(db, {
          ...target,
          recordId: parts.bill,
        });
        assert.equal(splitReview.lines.length, 2);
        assert.equal(splitReview.legs[0].amountMinor, '2000');
        // The stock receipt predates the bill release. Preserve its binding
        // across publication, then substitute a different price in memory.
        const origin = await db.query(
          `WITH live AS (
            SELECT north_star_internal.inventory_stock_plan($1,$2,$3) AS plan
          ), swapped AS (
            SELECT plan,jsonb_set(plan,'{documentStock,operations}',(
              SELECT jsonb_agg(CASE WHEN r#>>'{block,effect}'='receive'
                THEN jsonb_set(r,'{block,roles,unitCost}',to_jsonb('other.price'::text))
                ELSE r END)
              FROM jsonb_array_elements(plan#>'{documentStock,operations}') r)) AS changed
            FROM live
          )
          SELECT a.release_id<>$3 AS earlier,
            north_star_internal.bill_cost_origin_matches($4,$5,$6,plan) AS unchanged,
            north_star_internal.bill_cost_origin_matches($4,$5,$6,changed) AS repriced,
            north_star_internal.bill_cost_origin_matches($4,$5,$6,'{}') AS missing
          FROM platform.inventory_movement_facts m
          JOIN platform.inventory_document_grants a USING(tenant_id,environment_id,company_id,transaction_id)
          CROSS JOIN swapped
          WHERE (m.tenant_id,m.environment_id,m.company_id,m.movement_id)=($1,$2,$4,$5)
            AND a.consumed_at IS NOT NULL`,
          [
            tenantId,
            environmentId,
            target.releaseId,
            f.company,
            splitReview.lines[0]!.movementId,
            ns + 'entity.custom_arrivals_lines',
          ],
        );
        assert.deepEqual(
          origin.rows,
          [{ earlier: true, unchanged: true, repriced: false, missing: false }],
          'accepted a different receipt price field across releases',
        );
        // Exercise the private issue step inside a rollback boundary. The
        // test grants no writer authority and the database must refuse commit.
        await db.query('SAVEPOINT before_staging');
        const claim = randomUUID();
        await db.query(
          `INSERT INTO platform.bill_clearing_claims
            (tenant_id,environment_id,company_id,claim_id,entity_id,record_id,
             reason_code,grant_id,release_id,inputs_digest)
           VALUES ($1,$2,$3,$4,$5,$6,'openItem.issue',gen_random_uuid(),$7,$8)`,
          [
            tenantId,
            environmentId,
            f.company,
            claim,
            target.entityId,
            parts.bill,
            target.releaseId,
            splitReview.reviewDigest,
          ],
        );
        const stage = (candidate: unknown) =>
          db.query(
            'SELECT north_star_internal.bill_stage_issue_splits($1,$2,$3) AS staged',
            [f.company, claim, candidate],
          );
        const rejectStage = async (
          candidate: unknown,
          reason: RegExp,
          message: string,
        ) => {
          await db.query('SAVEPOINT invalid_stage');
          try {
            await assert.rejects(stage(candidate), reason, message);
          } finally {
            await db.query('ROLLBACK TO SAVEPOINT invalid_stage');
          }
        };
        const settlementRows = async () =>
          (
            await db.query(
              `SELECT bill_line_id,movement_id,quantity::text,clearing_minor,line_cost_minor,
              price_variance_minor,tax_variance_minor,currency_code
             FROM platform.bill_clearing_settlements
             WHERE (tenant_id,environment_id,company_id,claim_id)=($1,$2,$3,$4)
             ORDER BY quantity`,
              [tenantId, environmentId, f.company, claim],
            )
          ).rows;
        assert.deepEqual(
          (
            await db.query(
              `SELECT rolname FROM pg_roles WHERE rolname IN ('north_star_runtime','north_star_module_runtime')
             AND has_function_privilege(oid,'north_star_internal.bill_stage_issue_splits(uuid,uuid,jsonb)','EXECUTE')`,
            )
          ).rows,
          [],
          'runtime gained access to private settlement staging',
        );
        // BILL-ISSUE-RECHECK-LIVE-1: the real provider helper against the
        // fixture claim. The fixture models a preexisting claim inserted in
        // this transaction; it proves no real approval grant or journal.
        const fixtureGrant = (
          await db.query<{ grant_id: string }>(
            `SELECT grant_id::text FROM platform.bill_clearing_claims
             WHERE (tenant_id,environment_id,company_id,claim_id)=($1,$2,$3,$4)`,
            [tenantId, environmentId, f.company, claim],
          )
        ).rows[0]!.grant_id;
        const live = {
          ...target,
          recordId: parts.bill,
          expectedReviewDigest: splitReview.reviewDigest,
          claimId: claim,
          grantId: fixtureGrant,
        };
        const rejectLive = async (
          candidate: Parameters<typeof stageReceiptIssue>[1],
          reason: RegExp,
          message: string,
        ) => {
          await db.query('SAVEPOINT invalid_live_stage');
          try {
            await assert.rejects(
              stageReceiptIssue(db, candidate),
              reason,
              message,
            );
            assert.deepEqual(await settlementRows(), [], message);
          } finally {
            await db.query('ROLLBACK TO SAVEPOINT invalid_live_stage');
          }
        };
        await rejectLive(
          { ...live, expectedReviewDigest: '' },
          /RECEIPT_ISSUE_REVIEW_REQUIRED/u,
          'the live helper staged without a review digest',
        );
        await rejectLive(
          {
            ...live,
            expectedReviewDigest: splitReview.reviewDigest.replace(
              /^./u,
              (c) => (c === '0' ? '1' : '0'),
            ),
          },
          /RECEIPT_ISSUE_REVIEW_STALE/u,
          'the live helper staged a changed review digest',
        );
        await rejectLive(
          { ...live, grantId: randomUUID() },
          /RECEIPT_ISSUE_CLAIM_APPROVAL/u,
          'the live helper staged under another approval',
        );
        // A valid review of the parent bill must still not use this claim.
        await db.query('SAVEPOINT parent_review');
        const parentDigest = (await reviewReceiptIssue(db, target))
          .reviewDigest;
        await db.query('ROLLBACK TO SAVEPOINT parent_review');
        await rejectLive(
          { ...live, recordId: parent, expectedReviewDigest: parentDigest },
          /RECEIPT_ISSUE_CLAIM_DRAFT/u,
          'the live helper staged a claim for another bill',
        );
        await db.query('SAVEPOINT live_stage');
        const liveStaged = await stageReceiptIssue(db, live);
        assert.equal(liveStaged.staged, 2);
        assert.equal(liveStaged.reviewDigest, splitReview.reviewDigest);
        assert.deepEqual(
          await settlementRows(),
          ['800', '1200'].map((cost, i) => ({
            bill_line_id: parts.idsForLines[i],
            movement_id: splitReview.lines[0]!.movementId,
            quantity: String(i + 2),
            clearing_minor: cost,
            line_cost_minor: cost,
            price_variance_minor: '0',
            tax_variance_minor: '0',
            currency_code: 'CAD',
          })),
          'the live helper did not stage the two reviewed shares',
        );
        // A repeat is refused by the locked review first: the staged shares
        // already consume the receipt, so the claim check is never reached.
        await db.query('SAVEPOINT repeat_live_stage');
        await assert.rejects(
          stageReceiptIssue(db, live),
          /RECEIPT_ISSUE_UNAVAILABLE/u,
          'the live helper staged one claim twice',
        );
        await db.query('ROLLBACK TO SAVEPOINT repeat_live_stage');
        assert.equal(
          (await settlementRows()).length,
          2,
          'the live helper staged one claim twice',
        );
        await db.query('ROLLBACK TO SAVEPOINT live_stage');
        assert.deepEqual(
          await settlementRows(),
          [],
          'the live helper left a split after rollback',
        );
        const [debit, credit] = splitReview.legs;
        const [first, secondLine] = splitReview.lines;
        assert.ok(first && secondLine);
        await rejectStage(
          { ...splitReview, recordId: parent },
          /billClaim\.issueIdentityChanged/u,
          'staged a different bill',
        );
        await rejectStage(
          { ...splitReview, expectedRevision: 2 },
          /billClaim\.draftChanged/u,
          'staged a stale revision',
        );
        await rejectStage(
          {
            ...splitReview,
            lines: [
              { ...first, amountMinor: secondLine.amountMinor },
              { ...secondLine, amountMinor: first.amountMinor },
            ],
          },
          /billClaim\.reviewLineChanged/u,
          'staged a swapped allocation',
        );
        await rejectStage(
          { ...splitReview, lines: [first, { ...secondLine, quantity: '4' }] },
          /billClaim\.reviewLineChanged/u,
          'staged a different reviewed quantity',
        );
        await rejectStage(
          {
            ...splitReview,
            lines: [first, { ...secondLine, movementId: randomUUID() }],
          },
          /billClaim\.reviewLineChanged/u,
          'staged a different reviewed movement',
        );
        await rejectStage(
          {
            ...splitReview,
            lines: [first, { ...secondLine, originalEntryId: randomUUID() }],
          },
          /billClaim\.reviewLineChanged/u,
          'staged a different original journal',
        );
        await rejectStage(
          { ...splitReview, lines: [first, secondLine, first] },
          /billClaim\.reviewCountChanged/u,
          'staged an extra reviewed line',
        );
        await rejectStage(
          {
            ...splitReview,
            legs: [{ ...debit, accountId: credit.accountId }, credit],
          },
          /billClaim\.debitAccountChanged/u,
          'staged a different clearing account',
        );
        await rejectStage(
          { ...splitReview, legs: [{ ...debit, side: 'C' }, credit] },
          /billClaim\.debitChanged/u,
          'staged a credit as receipt relief',
        );
        await rejectStage(
          { ...splitReview, legs: [{ ...debit, amountMinor: '1999' }, credit] },
          /billClaim\.debitChanged/u,
          'staged less than the receipt relief',
        );
        await rejectStage(
          { ...splitReview, currency: 'USD' },
          /billClaim\.entitlementUnavailable/u,
          'staged another currency',
        );
        assert.deepEqual(await settlementRows(), []);
        assert.deepEqual((await stage(splitReview)).rows, [{ staged: 2 }]);
        const movement = first.movementId;
        assert.deepEqual(
          await settlementRows(),
          ['800', '1200'].map((cost, i) => ({
            bill_line_id: parts.idsForLines[i],
            movement_id: movement,
            quantity: String(i + 2),
            clearing_minor: cost,
            line_cost_minor: cost,
            price_variance_minor: '0',
            tax_variance_minor: '0',
            currency_code: 'CAD',
          })),
          'the saved settlements differ from the two reviewed shares',
        );
        assert.deepEqual(
          (
            await db.query(
              "SELECT open_quantity=0 AS empty,open_minor FROM north_star_internal.bill_lock_receipts($1,'CAD',$2::uuid[])",
              [f.company, [movement]],
            )
          ).rows,
          [{ empty: true, open_minor: '0' }],
          'the staged bill did not consume the exact receipt',
        );
        await rejectStage(
          splitReview,
          /billClaim\.freshIssueRequired/u,
          'reused an existing issue claim',
        );
        await assert.rejects(
          db.query('SET CONSTRAINTS platform.bill_claim_posted IMMEDIATE'),
          /billClaim\.postingRequired/u,
          'committed a claim without a journal',
        );
        await db.query('ROLLBACK TO SAVEPOINT before_staging');
        assert.deepEqual(
          await settlementRows(),
          [],
          'a rolled-back issue left a split',
        );
        assert.deepEqual(
          (await readSplits(parts.bill)).rows,
          splitRows,
          'rollback lost the original receipt credit',
        );
        const prior = await db.query(
          'SELECT entry_id FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
          [tenantId, environmentId, f.company],
        );
        assert.equal(prior.rowCount, 1);
        const proposal = await issue();
        const original = checked.baseDistribution.shares[0]!;
        assert.equal(proposal.comparisonDigest, checked.comparisonDigest);
        assert.equal(proposal.day, today.day);
        assert.equal(proposal.supplierId, supplier);
        assert.equal(proposal.currency, 'CAD');
        assert.equal(proposal.minorScale, 2);
        assert.deepEqual(
          proposal.legs,
          [
            {
              side: 'D',
              accountId: original.clearingAccountId,
              amountMinor: '2000',
            },
            { side: 'C', accountId: payable, amountMinor: '2000' },
          ],
          'the issue review lost an original clearing debit or payable credit',
        );
        assert.deepEqual(
          proposal.lines,
          [
            {
              lineId,
              revision: 1,
              productId: ids.item,
              orderLineId: ids.orderLine,
              receiptLineId: ids.deliveryLine,
              quantity: checked.lines[0]!.quantity,
              amountMinor: '2000',
              movementId: original.movementId,
              clearingAccountId: original.clearingAccountId,
              originalEntryId: prior.rows[0].entry_id,
              originalLine: original.lineNumber,
            },
          ],
          'the issue review lost the original receipt line',
        );
        assert.match(proposal.reviewDigest, /^[0-9a-f]{64}$/u);
        assert.deepEqual(
          await issue(proposal.reviewDigest),
          proposal,
          'unchanged review was unstable',
        );
        await assert.rejects(
          issue(''),
          /RECEIPT_ISSUE_REVIEW_STALE/u,
          'accepted an empty review',
        );
        const second = randomUUID();
        await addPayable(second, '2001');
        await assert.rejects(
          issue(),
          /RECEIPT_ISSUE_BOOKS_UNAVAILABLE/u,
          'guessed between two payable accounts',
        );
        await db.query(
          "INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,currency_code,account_id) VALUES ($1,$2,$3,'northstar.ledger:role.payable','CAD',$4)",
          [tenantId, environmentId, f.company, second],
        );
        assert.equal((await issue()).legs[1].accountId, second);
        await assert.rejects(
          issue(proposal.reviewDigest),
          /RECEIPT_ISSUE_REVIEW_STALE/u,
          'accepted a changed payable destination',
        );
        const effects = await db.query(
          `SELECT
          (SELECT count(*)::int FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS entries,
          (SELECT count(*)::int FROM platform.bill_clearing_claims WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS claims,
          (SELECT count(*)::int FROM platform.open_item_post_dispositions WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS issues`,
          [tenantId, environmentId, f.company],
        );
        assert.deepEqual(
          effects.rows,
          [{ entries: 1, claims: 0, issues: 0 }],
          'a preview posted the bill',
        );
      } finally {
        try {
          await db.query('ROLLBACK');
        } finally {
          db.release();
        }
      }
      // Use the real staff form after releasing the fixture's draft locks.
      const ready = await visit(detail(parent));
      assert.ok(
        ready.html.includes('name="operationId" value="' + operationId + '"'),
        'missing the staff issue action',
      );
      assert.doesNotMatch(ready.html, /of receipt cost/u);
      const blocked = await attemptIssue(parts.bill);
      assert.equal(blocked.status, 422, 'expected a stock expense refusal');
      assert.match(
        blocked.html,
        /The saved 2 lines match CAD 20\.00 of receipt cost/u,
        'the refusal lost the exact saved receipt cost',
      );
      assert.match(
        blocked.html,
        /Bill remains a draft/u,
        'did not explain the blocked issue',
      );
      assert.doesNotMatch(
        blocked.html,
        /confirmationGrant|<form|openItemPost|accountId|movementId/u,
        'offered confirmation or exposed private data on a refusal',
      );
      filterReceipts = true;
      const restricted = await attemptIssue(parts.bill);
      filterReceipts = false;
      assert.equal(restricted.status, 422);
      assert.ok(
        permittedHeader,
        'did not read the visible bill through the narrowed listener',
      );
      assert.match(restricted.html, /Bill remains a draft/u);
      assert.doesNotMatch(
        restricted.html,
        /of receipt cost|confirmationGrant/u,
        'exposed a cost under live line filtering',
      );
      const invalid = await attemptIssue(swapped.bill);
      assert.equal(invalid.status, 422);
      assert.match(invalid.html, /Bill remains a draft/u);
      assert.doesNotMatch(
        invalid.html,
        /of receipt cost|confirmationGrant/u,
        'offered a cost on mismatched lines',
      );
      const posted = await pool.query(
        `SELECT
        (SELECT count(*)::int FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS entries,
        (SELECT count(*)::int FROM platform.bill_clearing_claims WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS claims,
        (SELECT count(*)::int FROM platform.open_item_post_dispositions WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS issues`,
        [tenantId, environmentId, f.company],
      );
      assert.deepEqual(
        posted.rows,
        [{ entries: 1, claims: 0, issues: 0 }],
        'a refused issue changed the ledger',
      );
      // BILL-ISSUE-APPROVED-1 boundary: the approval review itself refuses
      // the matched split bill, so no confirmation grant can be minted and no
      // approved issue, claim, settlement or journal can follow. See
      // docs/execution/audits/BILL-ISSUE-APPROVED-1-boundary.md.
      const reviewDb = await pool.connect();
      try {
        await reviewDb.query('BEGIN');
        await reviewDb.query(
          `SELECT set_config('north_star.tenant_id',$1,true),
            set_config('north_star.environment_id',$2,true),
            set_config('north_star.principal_id',$3,true)`,
          [tenantId, environmentId, actor.principalId],
        );
        await assert.rejects(
          reviewDb.query(
            'SELECT platform.open_item_issue_posting_review($1,$2,$3,$4) AS plan',
            [
              published.generation.releaseId,
              operationId,
              parts.bill,
              f.company,
            ],
          ),
          {
            message:
              'openItemPost.stockLineExpense: northstar.ledger:role.expense',
          },
          'the approval review planned a matched stock bill',
        );
      } finally {
        try {
          await reviewDb.query('ROLLBACK');
        } finally {
          reviewDb.release();
        }
      }
      assert.deepEqual(
        (
          await pool.query(
            `SELECT
            (SELECT count(*)::int FROM platform.open_item_approval_grants
              WHERE tenant_id=$1 AND environment_id=$2 AND input->>'recordId'=$3) AS grants,
            (SELECT count(*)::int FROM platform.bill_clearing_settlements
              WHERE tenant_id=$1 AND environment_id=$2) AS settlements`,
            [tenantId, environmentId, parts.bill],
          )
        ).rows,
        [{ grants: 0, settlements: 0 }],
        'a refused review minted a grant or left a settlement',
      );
      // A published bill is a design target, even while a particular
      // stock bill remains unposted. Do not create a second bill type.
      const billEntity = ns + 'entity.' + name;
      const offer = await visit(builder);
      assert.equal(offer.status, 200);
      assert.match(
        offer.html,
        /Pay supplier · Supplier bill/u,
        'no payment offered for the existing bill',
      );
      const paymentForm = new URLSearchParams({
        _csrf: csrf(handle),
        previewBase: field(offer.html, 'previewBase'),
        previewLabel: 'Outgoing funds',
        previewReceiptTarget: billEntity,
        previewReceiptPrefix: 'OUT',
        previewApplication: 'Allocate funds',
      });
      const proposal = await visit(builder, paymentForm);
      assert.equal(
        proposal.status,
        200,
        'existing bill payment preview refused',
      );
      assert.match(
        proposal.html,
        /Issuing a payment debits payables and credits cash/u,
        'wrong payment direction',
      );
      assert.match(
        proposal.html,
        /A draft bill cannot receive a payment/u,
        'missing draft bill restriction',
      );
      paymentForm.set('previewSave', field(proposal.html, 'previewSave'));
      const edited = new URLSearchParams(paymentForm);
      edited.set('previewReceiptPrefix', 'OTHER');
      assert.equal(
        (await visit(builder, edited)).status,
        409,
        'accepted different payment terms',
      );
      const paymentSaved = await visit(builder, paymentForm);
      assert.equal(paymentSaved.status, 200);
      const paymentToken = field(paymentSaved.html, 'previewReview');
      paymentForm.delete('previewSave');
      paymentForm.set('previewReview', paymentToken);
      const sent = await visit(builder, paymentForm);
      assert.equal(
        sent.status,
        200,
        'could not send the supplier payment for review',
      );
      assert.match(sent.html, /Sent for review/u);
      assert.equal(
        (await active()).release,
        published.release,
        'published a payment before review',
      );
      const paymentPatch = paymentToken.split('.')[0]!;
      const result = await pool.query(
        `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
         WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
        [tenantId, environmentId, paymentPatch],
      );
      assert.equal(result.rowCount, 1);
      const approval = result.rows[0].terms;
      assert.notEqual(
        (await review.approve(approval.preparation, actor.principalId))
          .approver,
        actor.principalId,
      );
      assert.equal((await review.activate(paymentPatch)).status, 'activated');
      const afterPayment = await active();
      assert.equal(afterPayment.release, approval.candidate);
      const revised = afterPayment.definition;
      assert.ok(revised.languageVersion === 'v6');
      assert.deepEqual(
        revised.openItems?.filter((i) => i.entityId === billEntity),
        definition.openItems?.filter((i) => i.entityId === billEntity),
        'changed the existing bill',
      );
      assert.deepEqual(
        revised.openItemPostings?.find((i) => i.openItemEntityId === billEntity)
          ?.receiptComparison,
        comparison,
        'payment changed the order comparison',
      );
      const outgoing = ns + 'entity.custom_outgoing_funds';
      const credit = revised.openItems?.find((i) => i.entityId === outgoing);
      assert.deepEqual(
        [credit?.direction, credit?.side, credit?.counterpartyRelationId],
        ['payable', 'credit', ns + 'relation.custom_outgoing_funds_supplier'],
        'published an incoming receipt for a payable',
      );
      const destination = ns + 'relation.custom_allocate_funds_bill';
      assert.equal(
        revised.openItemApplications?.find(
          (i) => i.targetRelationId === destination,
        )?.sourceRelationId,
        ns + 'relation.custom_allocate_funds_payment',
        'payment application lost its source',
      );
      assert.equal(
        revised.relations.find((r) => r.relationId === destination)
          ?.targetEntity.targetId,
        billEntity,
        'payment application lost its existing bill',
      );
      assert.equal(
        (
          await pool.query(
            'SELECT count(*)::int AS n FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3',
            [tenantId, environmentId, f.company],
          )
        ).rows[0].n,
        1,
        'publishing a payment posted money',
      );
    },
    {
      drafts: true,
      filteredListener: {
        active: () => filterReceipts,
        policy: {
          async narrow({ definition }) {
            const entityId = definition.sourceEntityId;
            if (entityId === ns + 'entity.' + name) permittedHeader = true;
            const filter = {
              schemaVersion: 'v6',
              kind: 'booleanPredicate',
              value: entityId !== ns + 'entity.custom_arrivals_lines',
            } as const;
            return {
              filter,
              filterPlan: lowerQueryPredicate(
                filter as never,
                entityId,
                { fields: [] } as never,
                { entities: [{ entityId, columns: [], indexes: [] }] } as never,
              ),
            };
          },
        },
      },
    },
  );
});
