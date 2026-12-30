"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-27 (estimate 770 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const visible_text_js_1 = require("../helpers/visible-text.js");
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const node_test_1 = __importDefault(require("node:test"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const receipt_issue_review_js_1 = require("../../packages/postgres-provider/src/receipt-issue-review.js");
const receipt_issue_stage_js_1 = require("../../packages/postgres-provider/src/receipt-issue-stage.js");
const stored_charge_preview_js_1 = require("../../packages/postgres-provider/src/stored-charge-preview.js");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const predicate_lowering_js_1 = require("../../packages/compiler/src/predicate-lowering.js");
const posted_delivery_js_1 = require("../../packages/canonical-model/src/posted-delivery.js");
const staff_fresh_inflow_js_1 = require("../helpers/staff-fresh-inflow.js");
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const record_merge_owed_js_1 = require("../../packages/postgres-provider/src/record-merge-owed.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
const staff_stored_receipt_js_1 = require("../helpers/staff-stored-receipt.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const staff_issued_invoice_js_1 = require("../helpers/staff-issued-invoice.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_receipt_payment_js_1 = require("../helpers/staff-receipt-payment.js");
(0, node_test_1.default)('a signed-in owner publishes a payable against an existing priced receipt', async () => {
    const ns = 'northstar.app:';
    const name = 'custom_supplier_bill';
    const comparison = {
        orderAccountRelationId: ns + 'relation.custom_source_requests_supplier',
        orderUnitPriceFieldId: ns + 'field.custom_source_requests_lines_unit_rate',
    };
    const selection = comparison.orderAccountRelationId + '|' + comparison.orderUnitPriceFieldId;
    const account = ns + 'entity.party';
    const product = ns + 'entity.item';
    let filterReceipts = false;
    let permittedHeader = false;
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        await (0, staff_planning_session_js_1.assertEnrolledAuthor)(session);
        const { grant: authorize } = await (0, staff_fresh_inflow_js_1.publishInflowDesign)(f, session, 'booked', true);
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
        const { builder, handle, active, visit, review, actor, pool, tenantId, environmentId, } = session;
        const before = await active();
        const path = (0, posted_delivery_js_1.postedDeliveryPath)(before.definition, ns + 'entity.custom_arrivals_lines');
        strict_1.default.ok(path);
        const supplier = await (await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle)).create('party', { number: 'S-04', name: 'Supplier D' });
        // The owner starts the books and creates the stock accounts through
        // the signed-in bookkeeping operations (see storePostedReceipt).
        const ids = await (0, staff_stored_receipt_js_1.storePostedReceipt)(f, handle, supplier, actor.principalId);
        const opened = await visit(builder);
        strict_1.default.equal(opened.status, 200);
        strict_1.default.match(opened.html, /name="chargePrefix"/u, 'no signed-in receipt bill choice');
        strict_1.default.ok(opened.html.includes('value="' + selection + '"'), 'missing the request source option');
        const form = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(opened.html, 'previewBase'),
            previewLabel: 'Supplier bill',
            chargeTarget: path.deliveryLineEntityId,
            chargeAccount: account,
            chargeProduct: product,
            chargePrefix: 'SB',
            chargeComparison: selection,
        });
        const altered = (key, value) => {
            const other = new URLSearchParams(form);
            if (value)
                other.set(key, value);
            else
                other.delete(key);
            return visit(builder, other);
        };
        strict_1.default.equal((await altered('chargeAccount', product)).status, 422, 'accepted an unrelated supplier type');
        strict_1.default.equal((await altered('chargeComparison', comparison.orderAccountRelationId +
            '|' +
            ns +
            'field.custom_arrivals_lines_unit_cost')).status, 422, 'offered a price from another document');
        const preview = await visit(builder, form);
        strict_1.default.equal(preview.status, 200, 'receipt bill preview refused');
        strict_1.default.match(preview.html, /Companies using stock accounting cannot post these lines to Expense/u);
        strict_1.default.equal((0, staff_preview_client_js_1.field)(preview.html, 'chargeComparison'), selection, 'lost sources after preview');
        form.set('previewSave', (0, staff_preview_client_js_1.field)(preview.html, 'previewSave'));
        strict_1.default.equal((await altered('chargeComparison', '')).status, 409, 'removed sources after preview');
        strict_1.default.equal((await altered('chargePrefix', 'AB')).status, 409, 'changed prefix after preview');
        const saved = await visit(builder, form);
        strict_1.default.equal(saved.status, 200, 'receipt bill save refused');
        const token = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
        form.delete('previewSave');
        form.set('previewReview', token);
        strict_1.default.equal((0, staff_preview_client_js_1.field)(saved.html, 'chargeComparison'), selection, 'lost sources after save');
        strict_1.default.equal((await altered('chargeComparison', '')).status, 409, 'removed sources after save');
        const ordinary = new URLSearchParams(form);
        ordinary.delete('chargePrefix');
        ordinary.delete('chargeComparison');
        strict_1.default.equal((await visit(builder, ordinary)).status, 409, 'changed payable into an editable charge');
        const submitted = await visit(builder, form);
        strict_1.default.equal(submitted.status, 200, 'receipt bill submission refused');
        strict_1.default.match(submitted.html, /Sent for review/u);
        strict_1.default.equal((await active()).release, before.release, 'published without approval');
        const patchId = token.split('.')[0];
        const pending = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patchId]);
        strict_1.default.equal(pending.rowCount, 1);
        const terms = pending.rows[0].terms;
        strict_1.default.match(terms.diff, /Companies using stock accounting cannot post stock lines to Expense/u, 'approval lost the stock posting limit');
        strict_1.default.match(terms.diff, /uses "Product" for the product, "Delivery" for the receipt and "Billed" for the quantity/u);
        strict_1.default.match(terms.diff, /supplier link "Supplier" and unit price "Unit rate"/iu, 'approval lost the selected comparison');
        const decision = await review.approve(terms.preparation, actor.principalId);
        strict_1.default.notEqual(decision.approver, actor.principalId);
        // Only the signed-in reader observes the pointer between approval,
        // storage preparation and the separate verifier's activation.
        const current = async () => (await (0, serving_gateways_js_1.readVerifiedServing)(review.runtime, actor))?.releaseId;
        const verify = () => (0, staff_decisions_js_1.runDecisionVerifier)(review.verifier, f.realm, decision.attempt);
        strict_1.default.equal(await current(), before.release);
        strict_1.default.deepEqual(await verify(), [
            { attempt: decision.attempt, status: 'STORAGE_NOT_READY' },
        ]);
        await strict_1.default.rejects(review.materializeAttempt((0, node_crypto_1.randomUUID)(), terms.preparation), { code: 'ATTEMPT_NOT_AUTHORIZED' });
        const { generation, result: preparedStorage } = await review.materializeAttempt(decision.attempt, terms.preparation);
        strict_1.default.notEqual(generation.state, 'READY_TO_SWAP');
        strict_1.default.equal(preparedStorage.disposition, 'READY_TO_SWAP');
        const receipt = preparedStorage.receipt;
        strict_1.default.ok(receipt?.catalogVerified);
        strict_1.default.equal(receipt.generationId, generation.generation_id);
        strict_1.default.equal(receipt.state, 'READY_TO_SWAP');
        strict_1.default.equal(receipt.tenantId, tenantId);
        strict_1.default.equal(receipt.environmentId, environmentId);
        strict_1.default.equal(receipt.sourceReleaseId, before.release);
        strict_1.default.equal(receipt.targetReleaseId, terms.candidate);
        strict_1.default.equal(await current(), before.release);
        strict_1.default.deepEqual(await verify(), [
            { attempt: decision.attempt, status: 'SWAPPED_VERIFIED' },
        ]);
        strict_1.default.equal(await current(), terms.candidate);
        const published = await active();
        strict_1.default.equal(published.release, terms.candidate);
        strict_1.default.notEqual(published.release, before.release);
        const { definition } = published;
        strict_1.default.ok(definition.languageVersion === 'v6');
        strict_1.default.equal(definition.openItems?.find((i) => i.entityId === ns + 'entity.' + name)
            ?.direction, 'payable', 'published a plain draft instead of a payable');
        strict_1.default.deepEqual(definition.openItemPostings?.find((o) => o.openItemEntityId === ns + 'entity.' + name)?.receiptComparison, comparison, 'released different sources');
        const grant = (0, staff_planning_session_js_1.planGrant)(f, published.permissions);
        for (const suffix of ['read', 'create', 'lines_read', 'lines_create'])
            await grant(ns + 'permission.' + name + '_' + suffix);
        const { create } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle);
        const { rows: [today], } = await pool.query('SELECT (current_timestamp AT TIME ZONE $1)::date::text AS day', [composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE.timeZone]);
        strict_1.default.ok(today);
        // MERGE-RECORDS-1: what came in and is on no issued bill keeps its
        // item where it is, though the receipt is posted and in its last stage.
        for (const type of ['party', 'item'])
            for (const action of ['archive', 'update'])
                await grant(ns + 'permission.' + type + '_' + action);
        const spare = await create('item', {
            sku: 'SPARE',
            name: 'Spare',
            base_unit: 'EA',
        });
        const receiptInTheWay = async () => {
            const seen = await (0, staff_document_stock_js_1.mergeRead)(f, handle, {
                entityId: ns + 'entity.item',
                duplicateId: ids.item,
                keepId: spare,
            });
            // Something is in the way of it, whatever it is.
            strict_1.default.ok(seen.kind === 'preview' && seen.confirmation === null, JSON.stringify(seen));
            return JSON.stringify(seen).includes(ids.delivery);
        };
        strict_1.default.ok(await receiptInTheWay(), 'an unbilled receipt was not named');
        // Only the order names the supplier: it is asked for its receipts too.
        const storage = (await pool.query(`SELECT convert_from(blob.canonical_bytes,'UTF8')::jsonb AS plan
             FROM platform.tenant_release_projection_links l
             JOIN platform.tenant_release_chunk_links c USING (tenant_id,environment_id,release_id,projection_instance_id)
             JOIN platform.release_artifact_blobs blob ON blob.content_hash=c.chunk_hash AND blob.artifact_kind='projectionChunk'
            WHERE l.release_id=$1 AND l.projection_family_id='northstar.compiler:projection-family.storage-target'`, [published.release])).rows[0].plan;
        const orderOwes = async (db = pool) => {
            const order = storage.entities.find((e) => e.entityId === ns + 'entity.custom_source_requests');
            const values = [ids.order];
            const terms = (0, record_merge_owed_js_1.owedTerms)({ definition, storage }, order, 'o', (value) => '$' + String(values.push(value)));
            const { rows } = await db.query(`SELECT ${terms.join(' OR ')} AS owed FROM ${(0, fulfillment_js_1.fulfillmentTable)(order)} o WHERE o.record_id=$1`, values);
            return rows[0].owed;
        };
        strict_1.default.equal(await orderOwes(), true, 'its supplier could merge away');
        const parent = await create(name, { name: 'First batch', currency: 'CAD', document_date: today.day }, { supplier });
        const lineId = await create(name + '_lines', { line_number: '1', billed: '5', unit: 'EA', price: '4', amount: '20' }, {
            parent,
            request: ids.orderLine,
            delivery: ids.deliveryLine,
            product: ids.item,
        });
        const detail = (record) => '/?' +
            new URLSearchParams({
                surface: ns + 'surface.' + name + '_detail',
                record,
                [ns + 'parameter.' + name + '_get_legal_entity_scope']: f.company,
            });
        const page = await visit(detail(parent));
        strict_1.default.equal(page.status, 200, 'could not open the saved bill');
        strict_1.default.match(page.html, /Compare saved prices/u, 'the saved payable omitted the source comparison');
        strict_1.default.match(page.html, /Receipt<\/th><td>5(?:\.0+)? EA<\/td><td>CAD 4(?:\.0+)?<\/td>/u, 'wrong receipt price on the saved payable');
        const splitBill = async (amounts) => {
            const bill = await create(name, {
                name: 'Split ' + amounts.join(' and '),
                currency: 'CAD',
                document_date: today.day,
            }, { supplier });
            const idsForLines = [];
            for (const [i, amount] of amounts.entries()) {
                idsForLines.push(await create(name + '_lines', {
                    line_number: String(i + 1),
                    billed: String(i + 2),
                    unit: 'EA',
                    price: '4',
                    amount,
                }, {
                    parent: bill,
                    request: ids.orderLine,
                    delivery: ids.deliveryLine,
                    product: ids.item,
                }));
            }
            return { bill, idsForLines };
        };
        const parts = await splitBill(['8', '12']);
        const swapped = await splitBill(['12', '8']);
        const operationId = ns + 'operation.' + name + '_action_issue';
        const attemptIssue = (recordId) => visit(detail(recordId), new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            operationId,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            recordId,
            expectedRevision: '1',
        }));
        const denied = await attemptIssue(parts.bill);
        strict_1.default.doesNotMatch(denied.html, /of receipt cost|confirmationGrant/u, 'showed the cost without issue permission');
        strict_1.default.ok(denied.status >= 400);
        // Only the published choices supply the source roles. The private
        // review is independent of the page and cannot issue the bill.
        const db = await pool.connect();
        try {
            await db.query('BEGIN');
            await db.query(`SELECT set_config('north_star.tenant_id',$1,true),
            set_config('north_star.environment_id',$2,true),
            set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, actor.principalId]);
            const checked = await (0, stored_charge_preview_js_1.recheckStoredPayable)(db, {
                ...published.generation,
                companyId: f.company,
                recordId: parent,
                expectedRevision: 1,
                payable: {
                    entityId: ns + 'entity.' + name,
                },
            });
            strict_1.default.ok(checked.ok && checked.outcome === 'within', 'published bill could not match its receipt');
            strict_1.default.equal(checked.baseDistribution.currency, 'CAD');
            strict_1.default.equal(checked.chargedTotalMinor, 2000n);
            strict_1.default.equal(checked.expectedTotalMinor, 2000n);
            strict_1.default.deepEqual(checked.baseDistribution.shares.map((s) => [
                s.lineId,
                s.clearingMinor,
            ]), [[lineId, 2000n]], 'published bill lost its original receipt credit');
            const target = {
                ...published.generation,
                companyId: f.company,
                entityId: ns + 'entity.' + name,
                operationId: ns + 'operation.' + name + '_action_issue',
                recordId: parent,
                expectedRevision: 1,
            };
            const issue = (expectedReviewDigest) => (0, receipt_issue_review_js_1.reviewReceiptIssue)(db, {
                ...target,
                ...(expectedReviewDigest !== undefined && { expectedReviewDigest }),
            });
            // OWNER-SEAT-1: the seat holds the issue from the verified design;
            // unseat it so the review is observed before the grant below.
            await (0, staff_books_start_js_1.unseatOwner)(pool, f.realm, ns + 'permission.' + name + '_action_issue');
            await strict_1.default.rejects(issue(), /RECEIPT_ISSUE_UNAVAILABLE/u, 'reviewed a bill before the issue grant');
            const summary = async (id, revision = 1, fence = published.generation.fence) => (await db.query('SELECT platform.open_item_receipt_cost($1,$2,$3,$4,$5,$6,$7) AS detail', [
                published.generation.pointerId,
                published.generation.releaseId,
                fence,
                operationId,
                f.company,
                id,
                revision,
            ])).rows[0].detail;
            await db.query('SAVEPOINT before_issue_permission');
            strict_1.default.equal(await summary(parent), null, 'a bill reader obtained cost without issue permission');
            await db.query('ROLLBACK TO SAVEPOINT before_issue_permission');
            await grant(ns + 'permission.' + name + '_action_issue');
            // Exercise the same private access predicate with the released
            // catalog and isolated authorization changes, without editing a release.
            const access = await db.query(`WITH live AS (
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
          FROM live`, [
                published.generation.releaseId,
                operationId,
                f.company,
                ns + 'entity.custom_arrivals_lines',
                ns + 'field.custom_arrivals_lines_unit_cost',
            ]);
            strict_1.default.equal(access.rowCount, 1);
            strict_1.default.equal(access.rows[0].allowed, true, 'denied the authorized cost predicate');
            strict_1.default.equal(access.rows[0].excluded, false, 'allowed a role excluded from the issue');
            strict_1.default.equal(access.rows[0].other, false, 'accepted a different header readback');
            strict_1.default.equal(access.rows[0].disabled, false, 'accepted a disabled receipt line read');
            strict_1.default.equal(access.rows[0].shared, false, 'accepted a receipt read restricted to an operation');
            strict_1.default.equal(access.rows[0].unpriced, false, 'accepted a missing actual cost route');
            const hidden = access.rows[0].hidden;
            strict_1.default.equal(Object.keys(hidden).length, 3);
            strict_1.default.equal(hidden[ns + 'field.custom_arrivals_lines_unit_cost'], false, 'revealed a receipt price hidden by selections');
            strict_1.default.ok(Object.values(hidden).every((x) => x === false), 'revealed a bill field hidden by selections');
            strict_1.default.equal(await summary(parent, 1, published.generation.fence + 1), null, 'a different release generation received a cost');
            strict_1.default.equal(await summary(parent, 2), null, 'a different draft revision received a cost');
            strict_1.default.deepEqual(await summary(parts.bill), { currency: 'CAD', minorUnit: 2, amount: '2000', lines: 2 }, 'staff cost exposed more than the checked total and count');
            // A concurrent policy writer must wait for the authorized read.
            const writer = await pool.connect();
            try {
                await strict_1.default.rejects(writer.query('SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1 AND environment_id=$2 FOR UPDATE NOWAIT', [tenantId, environmentId]), { code: '55P03' }, 'the cost read released its policy lock before the transaction ended');
            }
            finally {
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
                const changed = await db.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
             WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL`, [tenantId, environmentId, permission]);
                strict_1.default.ok(changed.rowCount, 'missing test permission ' + permission);
                strict_1.default.equal(await summary(parts.bill), null, 'disclosed receipt cost without ' + permission);
                await db.query('ROLLBACK TO SAVEPOINT without_access');
            }
            strict_1.default.equal(await summary(swapped.bill), null, 'a mismatched bill showed a receipt cost');
            await strict_1.default.rejects(issue(), /RECEIPT_ISSUE_BOOKS_UNAVAILABLE/u, 'accepted a missing payable account');
            const payable = (0, node_crypto_1.randomUUID)();
            const addPayable = (id, code) => db.query("SELECT north_star_internal.ledger_put_account($1,$2,$3,'northstar.ledger:role.payable',$3,true)", [f.company, id, code]);
            await addPayable(payable, '2000');
            const splitSql = 'SELECT * FROM north_star_internal.bill_draft_splits($1,$2,$3,$4,$5)';
            const readSplits = (bill, revision = 1) => db.query(splitSql, [
                published.generation.releaseId,
                target.operationId,
                f.company,
                bill,
                revision,
            ]);
            const rejectSplits = async (bill, revision, reason, message) => {
                await db.query('SAVEPOINT before_split');
                try {
                    await strict_1.default.rejects(readSplits(bill, revision), reason, message);
                }
                finally {
                    await db.query('ROLLBACK TO SAVEPOINT before_split');
                }
            };
            strict_1.default.deepEqual((await db.query(`SELECT rolname FROM pg_roles
          WHERE rolname IN ('north_star_runtime','north_star_module_runtime')
            AND has_function_privilege(oid,'north_star_internal.bill_draft_splits(uuid,text,uuid,uuid,bigint)','EXECUTE')`)).rows, [], 'a runtime role could call the private split reader');
            await rejectSplits(parts.bill, 2, /billClaim\.draftChanged/u, 'accepted a stale bill revision');
            await rejectSplits(swapped.bill, 1, /billClaim\.exactCostRequired/u, 'accepted offsetting differences in saved amounts');
            const splitRows = (await readSplits(parts.bill)).rows;
            strict_1.default.deepEqual(splitRows
                .map((r) => [r.bill_line_id, r.quantity, r.clearing_minor])
                .sort(), [
                [parts.idsForLines[0], '2', '800'],
                [parts.idsForLines[1], '3', '1200'],
            ].sort(), 'saved quantities did not split one original receipt');
            const splitReview = await (0, receipt_issue_review_js_1.reviewReceiptIssue)(db, {
                ...target,
                recordId: parts.bill,
            });
            strict_1.default.equal(splitReview.lines.length, 2);
            strict_1.default.equal(splitReview.legs[0].amountMinor, '2000');
            // The stock receipt predates the bill release. Preserve its binding
            // across publication, then substitute a different price in memory.
            const origin = await db.query(`WITH live AS (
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
            AND a.consumed_at IS NOT NULL`, [
                tenantId,
                environmentId,
                target.releaseId,
                f.company,
                splitReview.lines[0].movementId,
                ns + 'entity.custom_arrivals_lines',
            ]);
            strict_1.default.deepEqual(origin.rows, [{ earlier: true, unchanged: true, repriced: false, missing: false }], 'accepted a different receipt price field across releases');
            // Exercise the private issue step inside a rollback boundary. The
            // test grants no writer authority and the database must refuse commit.
            await db.query('SAVEPOINT before_staging');
            const claim = (0, node_crypto_1.randomUUID)();
            await db.query(`INSERT INTO platform.bill_clearing_claims
            (tenant_id,environment_id,company_id,claim_id,entity_id,record_id,
             reason_code,grant_id,release_id,inputs_digest)
           VALUES ($1,$2,$3,$4,$5,$6,'openItem.issue',gen_random_uuid(),$7,$8)`, [
                tenantId,
                environmentId,
                f.company,
                claim,
                target.entityId,
                parts.bill,
                target.releaseId,
                splitReview.reviewDigest,
            ]);
            const stage = (candidate) => db.query('SELECT north_star_internal.bill_stage_issue_splits($1,$2,$3) AS staged', [f.company, claim, candidate]);
            const rejectStage = async (candidate, reason, message) => {
                await db.query('SAVEPOINT invalid_stage');
                try {
                    await strict_1.default.rejects(stage(candidate), reason, message);
                }
                finally {
                    await db.query('ROLLBACK TO SAVEPOINT invalid_stage');
                }
            };
            const settlementRows = async () => (await db.query(`SELECT bill_line_id,movement_id,quantity::text,clearing_minor,line_cost_minor,
              price_variance_minor,tax_variance_minor,currency_code
             FROM platform.bill_clearing_settlements
             WHERE (tenant_id,environment_id,company_id,claim_id)=($1,$2,$3,$4)
             ORDER BY quantity`, [tenantId, environmentId, f.company, claim])).rows;
            strict_1.default.deepEqual((await db.query(`SELECT rolname FROM pg_roles WHERE rolname IN ('north_star_runtime','north_star_module_runtime')
             AND has_function_privilege(oid,'north_star_internal.bill_stage_issue_splits(uuid,uuid,jsonb)','EXECUTE')`)).rows, [], 'runtime gained access to private settlement staging');
            // BILL-ISSUE-RECHECK-LIVE-1: the real provider helper against the
            // fixture claim. The fixture models a preexisting claim inserted in
            // this transaction; it proves no real approval grant or journal.
            const fixtureGrant = (await db.query(`SELECT grant_id::text FROM platform.bill_clearing_claims
             WHERE (tenant_id,environment_id,company_id,claim_id)=($1,$2,$3,$4)`, [tenantId, environmentId, f.company, claim])).rows[0].grant_id;
            const live = {
                ...target,
                recordId: parts.bill,
                expectedReviewDigest: splitReview.reviewDigest,
                claimId: claim,
                grantId: fixtureGrant,
            };
            const rejectLive = async (candidate, reason, message) => {
                await db.query('SAVEPOINT invalid_live_stage');
                try {
                    await strict_1.default.rejects((0, receipt_issue_stage_js_1.stageReceiptIssue)(db, candidate), reason, message);
                    strict_1.default.deepEqual(await settlementRows(), [], message);
                }
                finally {
                    await db.query('ROLLBACK TO SAVEPOINT invalid_live_stage');
                }
            };
            await rejectLive({ ...live, expectedReviewDigest: '' }, /RECEIPT_ISSUE_REVIEW_REQUIRED/u, 'the live helper staged without a review digest');
            await rejectLive({
                ...live,
                expectedReviewDigest: splitReview.reviewDigest.replace(/^./u, (c) => (c === '0' ? '1' : '0')),
            }, /RECEIPT_ISSUE_REVIEW_STALE/u, 'the live helper staged a changed review digest');
            await rejectLive({ ...live, grantId: (0, node_crypto_1.randomUUID)() }, /RECEIPT_ISSUE_CLAIM_APPROVAL/u, 'the live helper staged under another approval');
            // A valid review of the parent bill must still not use this claim.
            await db.query('SAVEPOINT parent_review');
            const parentDigest = (await (0, receipt_issue_review_js_1.reviewReceiptIssue)(db, target))
                .reviewDigest;
            await db.query('ROLLBACK TO SAVEPOINT parent_review');
            await rejectLive({ ...live, recordId: parent, expectedReviewDigest: parentDigest }, /RECEIPT_ISSUE_CLAIM_DRAFT/u, 'the live helper staged a claim for another bill');
            await db.query('SAVEPOINT live_stage');
            const liveStaged = await (0, receipt_issue_stage_js_1.stageReceiptIssue)(db, live);
            strict_1.default.equal(liveStaged.staged, 2);
            strict_1.default.equal(liveStaged.reviewDigest, splitReview.reviewDigest);
            strict_1.default.deepEqual(await settlementRows(), ['800', '1200'].map((cost, i) => ({
                bill_line_id: parts.idsForLines[i],
                movement_id: splitReview.lines[0].movementId,
                quantity: String(i + 2),
                clearing_minor: cost,
                line_cost_minor: cost,
                price_variance_minor: '0',
                tax_variance_minor: '0',
                currency_code: 'CAD',
            })), 'the live helper did not stage the two reviewed shares');
            // A repeat is refused by the locked review first: the staged shares
            // already consume the receipt, so the claim check is never reached.
            await db.query('SAVEPOINT repeat_live_stage');
            await strict_1.default.rejects((0, receipt_issue_stage_js_1.stageReceiptIssue)(db, live), /RECEIPT_ISSUE_UNAVAILABLE/u, 'the live helper staged one claim twice');
            await db.query('ROLLBACK TO SAVEPOINT repeat_live_stage');
            strict_1.default.equal((await settlementRows()).length, 2, 'the live helper staged one claim twice');
            await db.query('ROLLBACK TO SAVEPOINT live_stage');
            strict_1.default.deepEqual(await settlementRows(), [], 'the live helper left a split after rollback');
            const [debit, credit] = splitReview.legs;
            const [first, secondLine] = splitReview.lines;
            strict_1.default.ok(first && secondLine);
            await rejectStage({ ...splitReview, recordId: parent }, /billClaim\.issueIdentityChanged/u, 'staged a different bill');
            await rejectStage({ ...splitReview, expectedRevision: 2 }, /billClaim\.draftChanged/u, 'staged a stale revision');
            await rejectStage({
                ...splitReview,
                lines: [
                    { ...first, amountMinor: secondLine.amountMinor },
                    { ...secondLine, amountMinor: first.amountMinor },
                ],
            }, /billClaim\.reviewLineChanged/u, 'staged a swapped allocation');
            await rejectStage({ ...splitReview, lines: [first, { ...secondLine, quantity: '4' }] }, /billClaim\.reviewLineChanged/u, 'staged a different reviewed quantity');
            await rejectStage({
                ...splitReview,
                lines: [first, { ...secondLine, movementId: (0, node_crypto_1.randomUUID)() }],
            }, /billClaim\.reviewLineChanged/u, 'staged a different reviewed movement');
            await rejectStage({
                ...splitReview,
                lines: [first, { ...secondLine, originalEntryId: (0, node_crypto_1.randomUUID)() }],
            }, /billClaim\.reviewLineChanged/u, 'staged a different original journal');
            await rejectStage({ ...splitReview, lines: [first, secondLine, first] }, /billClaim\.reviewCountChanged/u, 'staged an extra reviewed line');
            await rejectStage({
                ...splitReview,
                legs: [{ ...debit, accountId: credit.accountId }, credit],
            }, /billClaim\.debitAccountChanged/u, 'staged a different clearing account');
            await rejectStage({ ...splitReview, legs: [{ ...debit, side: 'C' }, credit] }, /billClaim\.debitChanged/u, 'staged a credit as receipt relief');
            await rejectStage({ ...splitReview, legs: [{ ...debit, amountMinor: '1999' }, credit] }, /billClaim\.debitChanged/u, 'staged less than the receipt relief');
            await rejectStage({ ...splitReview, currency: 'USD' }, /billClaim\.entitlementUnavailable/u, 'staged another currency');
            strict_1.default.deepEqual(await settlementRows(), []);
            strict_1.default.deepEqual((await stage(splitReview)).rows, [{ staged: 2 }]);
            const movement = first.movementId;
            strict_1.default.deepEqual(await settlementRows(), ['800', '1200'].map((cost, i) => ({
                bill_line_id: parts.idsForLines[i],
                movement_id: movement,
                quantity: String(i + 2),
                clearing_minor: cost,
                line_cost_minor: cost,
                price_variance_minor: '0',
                tax_variance_minor: '0',
                currency_code: 'CAD',
            })), 'the saved settlements differ from the two reviewed shares');
            strict_1.default.deepEqual((await db.query("SELECT open_quantity=0 AS empty,open_minor FROM north_star_internal.bill_lock_receipts($1,'CAD',$2::uuid[])", [f.company, [movement]])).rows, [{ empty: true, open_minor: '0' }], 'the staged bill did not consume the exact receipt');
            await rejectStage(splitReview, /billClaim\.freshIssueRequired/u, 'reused an existing issue claim');
            await strict_1.default.rejects(db.query('SET CONSTRAINTS platform.bill_claim_posted IMMEDIATE'), /billClaim\.postingRequired/u, 'committed a claim without a journal');
            await db.query('ROLLBACK TO SAVEPOINT before_staging');
            strict_1.default.deepEqual(await settlementRows(), [], 'a rolled-back issue left a split');
            strict_1.default.deepEqual((await readSplits(parts.bill)).rows, splitRows, 'rollback lost the original receipt credit');
            const prior = await db.query('SELECT entry_id FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3', [tenantId, environmentId, f.company]);
            strict_1.default.equal(prior.rowCount, 1);
            const proposal = await issue();
            const original = checked.baseDistribution.shares[0];
            strict_1.default.equal(proposal.comparisonDigest, checked.comparisonDigest);
            strict_1.default.equal(proposal.day, today.day);
            strict_1.default.equal(proposal.supplierId, supplier);
            strict_1.default.equal(proposal.currency, 'CAD');
            strict_1.default.equal(proposal.minorScale, 2);
            strict_1.default.deepEqual(proposal.legs, [
                {
                    side: 'D',
                    accountId: original.clearingAccountId,
                    amountMinor: '2000',
                },
                { side: 'C', accountId: payable, amountMinor: '2000' },
            ], 'the issue review lost an original clearing debit or payable credit');
            strict_1.default.deepEqual(proposal.lines, [
                {
                    lineId,
                    revision: 1,
                    productId: ids.item,
                    orderLineId: ids.orderLine,
                    receiptLineId: ids.deliveryLine,
                    quantity: checked.lines[0].quantity,
                    amountMinor: '2000',
                    movementId: original.movementId,
                    clearingAccountId: original.clearingAccountId,
                    originalEntryId: prior.rows[0].entry_id,
                    originalLine: original.lineNumber,
                },
            ], 'the issue review lost the original receipt line');
            strict_1.default.match(proposal.reviewDigest, /^[0-9a-f]{64}$/u);
            strict_1.default.deepEqual(await issue(proposal.reviewDigest), proposal, 'unchanged review was unstable');
            await strict_1.default.rejects(issue(''), /RECEIPT_ISSUE_REVIEW_STALE/u, 'accepted an empty review');
            const second = (0, node_crypto_1.randomUUID)();
            await addPayable(second, '2001');
            await strict_1.default.rejects(issue(), /RECEIPT_ISSUE_BOOKS_UNAVAILABLE/u, 'guessed between two payable accounts');
            await db.query("INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,currency_code,account_id) VALUES ($1,$2,$3,'northstar.ledger:role.payable','CAD',$4)", [tenantId, environmentId, f.company, second]);
            strict_1.default.equal((await issue()).legs[1].accountId, second);
            await strict_1.default.rejects(issue(proposal.reviewDigest), /RECEIPT_ISSUE_REVIEW_STALE/u, 'accepted a changed payable destination');
            const effects = await db.query(`SELECT
          (SELECT count(*)::int FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS entries,
          (SELECT count(*)::int FROM platform.bill_clearing_claims WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS claims,
          (SELECT count(*)::int FROM platform.open_item_post_dispositions WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS issues`, [tenantId, environmentId, f.company]);
            strict_1.default.deepEqual(effects.rows, [{ entries: 1, claims: 0, issues: 0 }], 'a preview posted the bill');
        }
        finally {
            try {
                await db.query('ROLLBACK');
            }
            finally {
                db.release();
            }
        }
        // Use the real staff form after releasing the fixture's draft locks.
        const ready = await visit(detail(parent));
        strict_1.default.ok(ready.html.includes('name="operationId" value="' + operationId + '"'), 'missing the staff issue action');
        strict_1.default.doesNotMatch(ready.html, /of receipt cost/u);
        // BILL-CLAIM-ISSUE-EXACT-1. The old stock expense controls now run on
        // an explicitly ineligible bill: two of the five received units at
        // their exact cost (partial quantity). It still reads its receipt cost.
        const partial = await splitBill(['8']);
        // Two more ineligible bills: two units at the full receipt cost (the
        // quantity alone differs), and the full receipt billed by another
        // supplier of the same company.
        const quantityOnly = {
            bill: await create(name, {
                name: 'Two units at full cost',
                currency: 'CAD',
                document_date: today.day,
            }, { supplier }),
        };
        await create(name + '_lines', {
            line_number: '1',
            billed: '2',
            unit: 'EA',
            price: '10',
            amount: '20',
        }, {
            parent: quantityOnly.bill,
            request: ids.orderLine,
            delivery: ids.deliveryLine,
            product: ids.item,
        });
        const otherSupplier = await (await (0, staff_priced_receipt_js_1.staffStockCommands)(f, handle)).create('party', { number: 'S-05', name: 'Supplier E' });
        const wrongSupplier = {
            bill: await create(name, {
                name: 'Another supplier',
                currency: 'CAD',
                document_date: today.day,
            }, { supplier: otherSupplier }),
        };
        await create(name + '_lines', { line_number: '1', billed: '5', unit: 'EA', price: '4', amount: '20' }, {
            parent: wrongSupplier.bill,
            request: ids.orderLine,
            delivery: ids.deliveryLine,
            product: ids.item,
        });
        // The full receipt quantity and saved amount, so the cost shares are
        // equal, but the unit price differs: 5 EA at 9 against a saved CAD 20
        // (the amount is not quantity x price), and 5 EA at 4.0009, whose
        // amount rounds once to CAD 20 at the currency scale but whose price is
        // not the receipt's unit cost of 4.
        const pricedBill = async (title, price) => {
            const bill = await create(name, { name: title, currency: 'CAD', document_date: today.day }, { supplier });
            await create(name + '_lines', { line_number: '1', billed: '5', unit: 'EA', price, amount: '20' }, {
                parent: bill,
                request: ids.orderLine,
                delivery: ids.deliveryLine,
                product: ids.item,
            });
            return { bill };
        };
        const overpriced = await pricedBill('Five at nine', '9');
        const nearPrice = await pricedBill('Five near four', '4.0009');
        const blocked = await attemptIssue(partial.bill);
        strict_1.default.equal(blocked.status, 422, 'expected a stock expense refusal');
        strict_1.default.match(blocked.html, /The saved line matches CAD 8\.00 of receipt cost/u, 'the refusal lost the exact saved receipt cost');
        strict_1.default.match(blocked.html, /Bill remains a draft/u, 'did not explain the blocked issue');
        // OWNER-PURCHASE-2: why, and the way back to the bill's own page.
        strict_1.default.match(blocked.html, /only for all of an arrival that is not billed yet, at the quantity and price received/u, 'did not say what a bill must match');
        strict_1.default.ok(blocked.html.includes('record=' + partial.bill), 'the refusal has no way back to the bill');
        strict_1.default.match((await visit(detail(partial.bill))).html, /This charge leaves 3 EA of this receipt line unbilled\./u, 'the bill page does not say what is left unbilled');
        strict_1.default.doesNotMatch(blocked.html, /confirmationGrant|<form|openItemPost|accountId|movementId/u, 'offered confirmation or exposed private data on a refusal');
        filterReceipts = true;
        const restricted = await attemptIssue(partial.bill);
        filterReceipts = false;
        strict_1.default.equal(restricted.status, 422);
        strict_1.default.ok(permittedHeader, 'did not read the visible bill through the narrowed listener');
        strict_1.default.match(restricted.html, /Bill remains a draft/u);
        strict_1.default.doesNotMatch(restricted.html, /of receipt cost|confirmationGrant/u, 'exposed a cost under live line filtering');
        const invalid = await attemptIssue(swapped.bill);
        strict_1.default.equal(invalid.status, 422, 'offered to issue mismatched lines');
        strict_1.default.match(invalid.html, /Bill remains a draft/u);
        strict_1.default.doesNotMatch(invalid.html, /of receipt cost|confirmationGrant/u, 'offered a cost on mismatched lines');
        const counts = async () => (await pool.query(`SELECT
            (SELECT count(*)::int FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS entries,
            (SELECT count(*)::int FROM platform.bill_clearing_claims WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS claims,
            (SELECT count(*)::int FROM platform.bill_clearing_settlements WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS settlements,
            (SELECT count(*)::int FROM platform.open_item_post_dispositions WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3) AS issues`, [tenantId, environmentId, f.company])).rows[0];
        strict_1.default.deepEqual(await counts(), { entries: 1, claims: 0, settlements: 0, issues: 0 }, 'a refused issue changed the ledger');
        // Chart setup: only now, after the refusals above, the owner adds the
        // company's payable account through the signed-in account put, under
        // the books grant of the install seat (OWNER-SEAT-1; no fixture role).
        // Only the receipt journal exists so far, and no expense account.
        await (0, staff_books_start_js_1.assertSeatedBookkeeper)(pool, f.realm, actor.principalId, f.company);
        const payableAccount = await (0, staff_books_start_js_1.staffPutAccounts)(f, handle, actor.principalId, f.company, [{ code: '2000', kind: 'payable', label: 'Payables' }], 'form');
        strict_1.default.ok(payableAccount.payable);
        // The approval review: the matched split bill plans its receipt
        // clearing; the ineligible bills keep the stock expense refusal.
        const reviewDb = await pool.connect();
        let voidOperation;
        let compared;
        let clearing;
        try {
            await reviewDb.query('BEGIN');
            await reviewDb.query(`SELECT set_config('north_star.tenant_id',$1,true),
            set_config('north_star.environment_id',$2,true),
            set_config('north_star.principal_id',$3,true)`, [tenantId, environmentId, actor.principalId]);
            const reviewOf = (recordId) => reviewDb.query('SELECT platform.open_item_issue_posting_review($1,$2,$3,$4) AS plan', [published.generation.releaseId, operationId, recordId, f.company]);
            // The owner's view of the internal comparison: the first guard that
            // refuses, or the claims the posting digest binds.
            const internalOf = async (recordId) => (await reviewDb.query(`SELECT north_star_internal.bill_issue_exact_review(b,s,$3,$4,
                   north_star_internal.open_item_post_facts(b,s,$3,$4)) AS review,
                 north_star_internal.bill_issue_exact_terms(b,s) AS terms
               FROM (SELECT north_star_internal.open_item_post_binding($1,$2,
                   'northstar.openitem:capability.open_item_issue') AS b,
                 north_star_internal.ledger_release_projection($1,
                   'northstar.compiler:projection-family.storage-target') AS s) x`, [
                published.generation.releaseId,
                operationId,
                recordId,
                f.company,
            ])).rows[0];
            const credits = (await reviewDb.query(`SELECT movement_id::text,clearing_account_id::text,original_entry_id::text,original_line_number
             FROM platform.stock_clearing_entitlements
             WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3`, [tenantId, environmentId, f.company])).rows;
            strict_1.default.equal(credits.length, 1, 'expected the one booked receipt');
            clearing = credits[0];
            const { plan } = (await reviewOf(parts.bill)).rows[0];
            strict_1.default.deepEqual(plan.legs.map((l) => [l.roleId, l.side, l.amount]), [
                ['northstar.ledger:role.accrued_liability', 'D', '2000'],
                ['northstar.ledger:role.payable', 'C', '2000'],
            ], 'the review did not clear the receipt into the payable');
            // The runtime review has no receipt-cost read: it shows ledger legs,
            // never the receipt, movement, split or open balance behind them.
            const shown = JSON.stringify(plan);
            strict_1.default.ok(!('claims' in plan) &&
                ![
                    clearing.movement_id,
                    clearing.original_entry_id,
                    ids.deliveryLine,
                    ids.order,
                    'openMinor',
                    'openQuantity',
                    'billClaims',
                ].some((hidden) => shown.includes(hidden)), 'the runtime review exposed the receipt claims: ' + shown);
            const exact = await internalOf(parts.bill);
            strict_1.default.ok(exact.terms, 'the installed receipt comparison is undeclared');
            compared = { ...exact.terms, order: ids.order };
            strict_1.default.deepEqual(exact.review, {
                claims: [0, 1]
                    .map((i) => ({
                    lineId: parts.idsForLines[i],
                    movementId: clearing.movement_id,
                    quantity: ['2', '3'][i],
                    clearingMinor: ['800', '1200'][i],
                    clearingAccountId: clearing.clearing_account_id,
                    originalEntryId: clearing.original_entry_id,
                    originalLine: clearing.original_line_number,
                    openQuantity: '5',
                    openMinor: '2000',
                    supplierId: supplier,
                    orderId: ids.order,
                    orderLineId: ids.orderLine,
                    receiptLineId: ids.deliveryLine,
                    unit: 'EA',
                }))
                    .sort((a, b) => (a.lineId < b.lineId ? -1 : 1)),
            }, 'the confirmed terms lost the receipt, split or open balance');
            // The approver's digest covers those claims, though it shows none.
            const preview = (await reviewDb.query('SELECT platform.open_item_post_preview($1,$2,$3,$4) AS plan', [
                published.generation.releaseId,
                operationId,
                parts.bill,
                f.company,
            ])).rows[0].plan;
            strict_1.default.equal(preview.postingDigest, plan.postingDigest);
            strict_1.default.equal((await reviewDb.query(`SELECT encode(sha256(convert_to((($1::jsonb-'postingDigest')
                 || jsonb_build_object('claims',$2::jsonb))::text,'UTF8')),'hex') AS digest`, [JSON.stringify(preview), JSON.stringify(exact.review.claims)])).rows[0].digest, plan.postingDigest, 'the posting digest does not bind the claims');
            // Each ineligible bill is refused by its own guard.
            strict_1.default.equal((await internalOf(partial.bill)).review.refused, 'billClaim.partialQuantity', 'the full-quantity guard did not refuse a partial quantity');
            strict_1.default.equal((await internalOf(quantityOnly.bill)).review.refused, 'billClaim.partialQuantity', 'the full-quantity guard did not refuse a partial quantity');
            strict_1.default.equal((await internalOf(swapped.bill)).review.refused, 'billClaim.lineShare', 'the share guard did not refuse swapped lines');
            strict_1.default.equal((await internalOf(wrongSupplier.bill)).review.refused, 'billClaim.supplierMismatch', "issued a bill against another supplier's receipt");
            strict_1.default.equal((await internalOf(overpriced.bill)).review.refused, 'billClaim.amountMismatch', 'the amount guard did not refuse an amount that is not quantity x price');
            strict_1.default.equal((await internalOf(nearPrice.bill)).review.refused, 'billClaim.priceVariance', "the price guard did not refuse a price off the receipt's unit cost");
            // A USD order behind a CAD bill and CAD receipt, inside a savepoint.
            await reviewDb.query('SAVEPOINT order_currency');
            await reviewDb.query(`UPDATE north_star_module."${exact.terms.orderTable}" SET "${exact.terms.orderCurrency}"='USD'
           WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [tenantId, environmentId, ids.order]);
            strict_1.default.equal((await internalOf(parts.bill)).review.refused, 'billClaim.currencyMismatch', 'the currency guard did not refuse a USD order');
            await reviewDb.query('ROLLBACK TO SAVEPOINT order_currency');
            // The installed matcher agrees on each ineligible bill.
            for (const recordId of [
                wrongSupplier.bill,
                overpriced.bill,
                nearPrice.bill,
            ]) {
                await reviewDb.query('SAVEPOINT matcher');
                const outcome = await (0, stored_charge_preview_js_1.recheckStoredPayable)(reviewDb, {
                    ...published.generation,
                    companyId: f.company,
                    recordId,
                    expectedRevision: 1,
                    payable: { entityId: ns + 'entity.' + name },
                }).then((r) => (r.ok ? r.outcome : 'refused'), (e) => e.message);
                await reviewDb.query('ROLLBACK TO SAVEPOINT matcher');
                strict_1.default.notEqual(outcome, 'within', 'the installed matcher passed ' + recordId);
            }
            for (const recordId of [
                partial.bill,
                quantityOnly.bill,
                swapped.bill,
                wrongSupplier.bill,
                overpriced.bill,
                nearPrice.bill,
            ]) {
                await reviewDb.query('SAVEPOINT ineligible_review');
                await strict_1.default.rejects(reviewOf(recordId), {
                    message: 'openItemPost.stockLineExpense: northstar.ledger:role.expense',
                }, 'the approval review planned an ineligible stock bill');
                await reviewDb.query('ROLLBACK TO SAVEPOINT ineligible_review');
            }
            // The released void of this bill, exercised after the issue below.
            const voids = (await reviewDb.query(`SELECT o->>'operationId' AS operation,o->>'permissionId' AS permission
             FROM jsonb_array_elements(north_star_internal.ledger_release_projection(
               $1,'northstar.compiler:projection-family.operation-catalog')->'operations') o
             WHERE o#>>'{effect,capability,targetId}'='northstar.openitem:capability.open_item_void'
               AND o#>>'{openItem,item,entityId}'=$2 AND o->>'lifecycle'='active'`, [published.generation.releaseId, ns + 'entity.' + name])).rows;
            strict_1.default.equal(voids.length, 1, 'expected the one released void');
            voidOperation = voids[0];
        }
        finally {
            try {
                await reviewDb.query('ROLLBACK');
            }
            finally {
                reviewDb.release();
            }
        }
        strict_1.default.deepEqual((await pool.query(`SELECT
            (SELECT count(*)::int FROM platform.open_item_approval_grants
              WHERE tenant_id=$1 AND environment_id=$2 AND input->>'recordId'=$3) AS grants,
            (SELECT count(*)::int FROM platform.bill_clearing_settlements
              WHERE tenant_id=$1 AND environment_id=$2) AS settlements`, [tenantId, environmentId, parts.bill])).rows, [{ grants: 0, settlements: 0 }], 'a review minted a grant or left a settlement');
        // The real approved issue, through the staff form.
        const confirmationOf = (html) => {
            const confirmationGrant = /name="confirmationGrant" value="([^"]+)"/u.exec(html)?.[1];
            const idempotencyKey = /name="idempotencyKey" value="([^"]+)"/u.exec(html)?.[1];
            strict_1.default.ok(confirmationGrant && idempotencyKey, html.slice(0, 1500));
            return { confirmationGrant, idempotencyKey };
        };
        const legsShown = (html) => [
            ...(/<tbody[^>]*>(.*?)<\/tbody>/su.exec(html)?.[1] ?? '').matchAll(/<tr[^>]*>(.*?)<\/tr>/gsu),
        ].map((row) => [...row[1].matchAll(/<td[^>]*>(.*?)<\/td>/gsu)]
            .map((c) => c[1])
            .slice(1));
        const confirmIssue = (recordId, terms) => visit(detail(recordId), new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            operationId,
            recordId,
            expectedRevision: '1',
            ...terms,
        }));
        // The test server alternates its two pilot instances on every page
        // request, and each signs confirmations with its own key. One page in
        // between sends the confirmation to the instance that issued it, and
        // each confirmation below asserts that it did.
        const alignTo = async (recordId, page) => {
            const between = await visit(detail(recordId));
            strict_1.default.equal(between.status, 200, 'the detail page did not load');
            strict_1.default.notEqual(between.instance, page.instance, 'the test server did not alternate its instances');
        };
        const messageOf = (html) => /data-message="([^"]+)"/u.exec(html)?.[1] ?? null;
        // The bill's own state and the grants of its issue, with the books.
        const effects = async (recordId) => {
            const db = await pool.connect();
            try {
                await db.query('BEGIN');
                await db.query(`SELECT set_config('north_star.tenant_id',$1,true),
              set_config('north_star.environment_id',$2,true)`, [tenantId, environmentId]);
                const meta = (await db.query(`SELECT north_star_internal.open_item_post_binding($1,$2,'northstar.openitem:capability.open_item_issue')->'item' AS item,
                 north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.storage-target') AS storage`, [published.generation.releaseId, operationId])).rows[0];
                const entity = meta.storage.entities.find((e) => e.entityId === meta.item.entityId && e.legalEntity);
                const state = entity.columns.find((c) => c.canonicalFieldId === meta.item.stateFieldId).physicalName;
                const bill = (await db.query(`SELECT revision::int,"${state}"::text=$4 AS draft
               FROM north_star_module."${entity.physicalTableName}"
               WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [tenantId, environmentId, recordId, meta.item.states.draft])).rows[0];
                const consumed = (await db.query(`SELECT count(*) FILTER (WHERE consumed_xact IS NOT NULL)::int AS n
               FROM platform.open_item_approval_grants
               WHERE tenant_id=$1 AND environment_id=$2 AND input->>'recordId'=$3`, [tenantId, environmentId, recordId])).rows[0].n;
                return { ...bill, consumed, ...(await counts()) };
            }
            finally {
                try {
                    await db.query('ROLLBACK');
                }
                finally {
                    db.release();
                }
            }
        };
        const untouched = {
            revision: 1,
            draft: true,
            consumed: 0,
            entries: 1,
            claims: 0,
            settlements: 0,
            issues: 0,
        };
        // Another supplier's bill, an amount that is not quantity x price, and
        // a price off the receipt's unit cost are each not offered.
        for (const [recordId, message] of [
            [
                wrongSupplier.bill,
                "issued a bill against another supplier's receipt",
            ],
            [
                overpriced.bill,
                'the amount guard did not refuse an amount that is not quantity x price',
            ],
            [
                nearPrice.bill,
                "the price guard did not refuse a price off the receipt's unit cost",
            ],
        ]) {
            const page = await attemptIssue(recordId);
            strict_1.default.equal(page.status, 422, message);
            strict_1.default.doesNotMatch(page.html, /confirmationGrant/u);
        }
        const setOrder = (column, value) => pool.query(`UPDATE north_star_module."${compared.orderTable}" SET "${column}"=$4
           WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [tenantId, environmentId, compared.order, value]);
        // A USD order behind the CAD bill and CAD receipt is not offered.
        await setOrder(compared.orderCurrency, 'USD');
        try {
            const page = await attemptIssue(parts.bill);
            strict_1.default.equal(page.status, 422, 'the currency guard did not refuse a USD order');
            strict_1.default.doesNotMatch(page.html, /confirmationGrant/u);
        }
        finally {
            await setOrder(compared.orderCurrency, 'CAD');
        }
        // Changes after approval: the order moves to another supplier, or to
        // USD, between the confirmation page and its confirmation, which is sent
        // to the instance that signed it. It is refused and nothing is written.
        // No test-only trigger is used: the server's schema drift guard refuses
        // every request once test DDL touches a checked schema.
        for (const [column, value, restore, message] of [
            [
                compared.orderParty,
                otherSupplier,
                supplier,
                "issued a bill against another supplier's receipt",
            ],
            [
                compared.orderCurrency,
                'USD',
                'CAD',
                'the currency guard did not refuse a USD order',
            ],
        ]) {
            const approved = await attemptIssue(parts.bill);
            strict_1.default.equal(approved.status, 200, approved.html.slice(0, 1500));
            await alignTo(parts.bill, approved);
            await setOrder(column, value);
            try {
                const changed = await confirmIssue(parts.bill, confirmationOf(approved.html));
                strict_1.default.equal(changed.instance, approved.instance);
                strict_1.default.deepEqual([changed.status, messageOf(changed.html)], [422, 'OPERATION_UNAVAILABLE'], message);
                strict_1.default.doesNotMatch(changed.html, /confirmationGrant/u);
            }
            finally {
                await setOrder(column, restore);
            }
            strict_1.default.deepEqual(await effects(parts.bill), untouched, 'a refused confirmation after a change wrote something');
        }
        // BILL-CLAIM-ISSUE-CUT-1: the real approved issuer, paused inside its
        // own trusted transaction by a lock this test holds (row lock, LOCK
        // TABLE, DML and pg_cancel_backend only: no DDL, flag, hook or grant).
        // The pilot serves the request; the test sees the waiting backend
        // through pg_stat_activity and pg_locks. Limits: the cut lands before
        // the deferred commit-time checks run; the recheck shows a changed-
        // preview refusal from the post, not which of its rechecks raised it;
        // the retry is a new confirmation, not the cut one's key.
        const grantOf = (terms) => JSON.parse(Buffer.from(terms.confirmationGrant.split('.')[0], 'base64url').toString('utf8')).grantId;
        const grantRow = async (grantId) => (await pool.query(`SELECT consumed_xact IS NOT NULL AS consumed
             FROM platform.open_item_approval_grants
             WHERE tenant_id=$1 AND environment_id=$2 AND grant_id=$3`, [tenantId, environmentId, grantId])).rows;
        // The one backend waiting on the holder, once it waits in `statement`.
        const blockedBehind = async (holderPid, statement, pending) => {
            let answered;
            void pending.then((page) => (answered = page)).catch(() => { });
            for (let tries = 0; tries < 3000; tries++) {
                const { rows } = await pool.query(`SELECT pid, query FROM pg_stat_activity
             WHERE $1 = ANY(pg_blocking_pids(pid))`, [holderPid]);
                const hit = rows.filter((row) => statement.test(row.query));
                if (hit.length > 1)
                    strict_1.default.fail('more than one writer waited');
                if (hit[0])
                    return hit[0];
                if (answered)
                    strict_1.default.fail('the issuer answered before waiting: ' +
                        String(answered.status) +
                        ' ' +
                        String(messageOf(answered.html)));
                await new Promise((done) => setTimeout(done, 10));
            }
            return strict_1.default.fail('the issuer never reached ' + String(statement));
        };
        const holder = await pool.connect();
        try {
            const holderPid = (await holder.query('SELECT pg_backend_pid() AS pid')).rows[0].pid;
            // The post's own recheck under its locks. The order row is held while
            // the confirmation passes its confirm-time review and reaches the
            // post; the order then moves to USD and commits. The post's lock
            // returns the new row, its fresh review no longer offers the claims,
            // and the whole transaction rolls back.
            const approved = await attemptIssue(parts.bill);
            strict_1.default.equal(approved.status, 200, 'missing recheck preview');
            const recheckTerms = confirmationOf(approved.html);
            await alignTo(parts.bill, approved);
            await holder.query('BEGIN');
            await holder.query(`SELECT 1 FROM north_star_module."${compared.orderTable}"
           WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 FOR UPDATE`, [tenantId, environmentId, compared.order]);
            const rechecked = confirmIssue(parts.bill, recheckTerms);
            try {
                const waiting = await blockedBehind(holderPid, /platform\.open_item_post\(/u, rechecked);
                strict_1.default.match(waiting.query, /open_item_post/u);
                await holder.query(`UPDATE north_star_module."${compared.orderTable}" SET "${compared.orderCurrency}"='USD'
             WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [tenantId, environmentId, compared.order]);
                await holder.query('COMMIT');
            }
            catch (error) {
                await holder.query('ROLLBACK');
                throw error;
            }
            try {
                const refused = await rechecked;
                strict_1.default.equal(refused.instance, approved.instance);
                // Only a changed-preview refusal from the post (previewChanged and
                // its kin) makes the page re-review the bill, which now meets the
                // USD order and keeps it a draft.
                strict_1.default.equal(refused.status, 422, 'the post did not recheck the order under its lock');
                strict_1.default.match(refused.html, /Bill remains a draft/u, 'the post did not recheck the order under its lock');
                strict_1.default.doesNotMatch(refused.html, /confirmationGrant/u);
            }
            finally {
                await setOrder(compared.orderCurrency, 'CAD');
            }
            // The executor reached the post (its grant is attested) and nothing
            // it wrote survived, the grant's consumption included.
            strict_1.default.deepEqual(await grantRow(grantOf(recheckTerms)), [{ consumed: false }], 'the recheck refusal did not reach the post, or kept its grant');
            strict_1.default.deepEqual(await effects(parts.bill), untouched, 'the refused post under its lock wrote something');
            // The cut. The receipts table is held in SHARE mode, so the issuer
            // runs its whole post (claim, journal, issue, settlements, transition,
            // evidence) and waits on its last statement, the idempotency receipt,
            // before COMMIT. Its locks show what that transaction has written; the
            // test then cancels the statement, as a failure before COMMIT.
            const cutOffer = await attemptIssue(parts.bill);
            strict_1.default.equal(cutOffer.status, 200, 'missing rollback preview');
            const cutTerms = confirmationOf(cutOffer.html);
            await alignTo(parts.bill, cutOffer);
            await holder.query('BEGIN');
            await holder.query('LOCK TABLE platform.semantic_operation_receipts IN SHARE MODE');
            const inserted = async () => (await pool.query(`SELECT pg_stat_clear_snapshot(),
                 pg_stat_get_tuples_inserted('platform.bill_clearing_claims'::regclass)::int AS claims,
                 pg_stat_get_tuples_inserted('platform.bill_clearing_settlements'::regclass)::int AS settlements`)).rows[0];
            const insertedBefore = await inserted();
            const cut = confirmIssue(parts.bill, cutTerms);
            let failed;
            try {
                const waiting = await blockedBehind(holderPid, /INSERT INTO platform\.semantic_operation_receipts/u, cut);
                const written = (await pool.query(`SELECT relation::regclass::text AS rel FROM pg_locks
               WHERE pid=$1 AND granted AND mode='RowExclusiveLock'
                 AND relation = ANY(ARRAY[
                   'platform.bill_clearing_claims','platform.bill_clearing_settlements',
                   'platform.ledger_entries','platform.open_item_post_dispositions',
                   'platform.record_creation_occurrences']::regclass[])
               ORDER BY 1`, [waiting.pid])).rows.map((row) => row.rel);
                strict_1.default.deepEqual(written, [
                    'platform.bill_clearing_claims',
                    'platform.bill_clearing_settlements',
                    'platform.ledger_entries',
                    'platform.open_item_post_dispositions',
                    'platform.record_creation_occurrences',
                ].sort(), 'the issuer had not posted, claimed and settled before its receipt');
                strict_1.default.deepEqual((await pool.query('SELECT pg_cancel_backend($1) AS cancelled', [waiting.pid])).rows, [{ cancelled: true }]);
                // The issuer's answer arrives while the receipts are still held, so
                // its last insert never completed and it never reached COMMIT.
                let timer;
                try {
                    failed = await Promise.race([
                        cut,
                        new Promise((_, fail) => {
                            timer = setTimeout(() => fail(new Error('the cut never answered')), 60_000);
                        }),
                    ]);
                }
                finally {
                    clearTimeout(timer);
                }
            }
            finally {
                await holder.query('ROLLBACK');
            }
            strict_1.default.equal(failed.instance, cutOffer.instance);
            strict_1.default.deepEqual([failed.status, messageOf(failed.html)], [422, 'OPERATION_UNAVAILABLE'], 'a cancelled issue reported success');
            strict_1.default.doesNotMatch(failed.html, /Bill remains a draft/u);
            // Statistics count rows the transaction inserted, rolled back or not:
            // one claim and two settlements were stored before the cut.
            let insertedAfter = await inserted();
            for (let tries = 0; tries < 600 &&
                insertedAfter.settlements - insertedBefore.settlements < 2; tries++) {
                await new Promise((done) => setTimeout(done, 100));
                insertedAfter = await inserted();
            }
            strict_1.default.deepEqual({
                claims: insertedAfter.claims - insertedBefore.claims,
                settlements: insertedAfter.settlements - insertedBefore.settlements,
            }, { claims: 1, settlements: 2 }, 'the cut transaction did not store one claim and two settlements');
            strict_1.default.deepEqual(await grantRow(grantOf(cutTerms)), [{ consumed: false }], 'the cut kept its grant consumed');
            strict_1.default.deepEqual(await effects(parts.bill), untouched, 'the cut left a claim, settlement, issue or journal');
            strict_1.default.deepEqual((await pool.query(`SELECT
               (SELECT count(*)::int FROM platform.semantic_operation_receipts
                 WHERE tenant_id=$1 AND environment_id=$2 AND idempotency_key=$3) AS receipts,
               (SELECT count(*)::int FROM platform.record_creation_occurrences
                 WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$4
                   AND kind='transitioned') AS transitions`, [tenantId, environmentId, cutTerms.idempotencyKey, parts.bill])).rows, [{ receipts: 0, transitions: 0 }], 'the cut left its receipt or transition');
        }
        finally {
            holder.release();
        }
        // The fresh retry is the approved issue below: a new confirmation of
        // the same bill, which posts exactly once.
        const offered = await attemptIssue(parts.bill);
        strict_1.default.equal(offered.status, 200, offered.html.slice(0, 1500));
        strict_1.default.deepEqual(legsShown(offered.html), [
            ['accrued liability', '', '20.00', ''],
            ['payable', '', '', '20.00'],
        ], 'the confirmation did not show the receipt clearing');
        const issueTerms = confirmationOf(offered.html);
        // A second full bill for the same receipt is offered the same terms.
        const rival = await attemptIssue(parent);
        strict_1.default.equal(rival.status, 200, rival.html.slice(0, 1500));
        const rivalTerms = confirmationOf(rival.html);
        strict_1.default.deepEqual(await counts(), { entries: 1, claims: 0, settlements: 0, issues: 0 }, 'a confirmation page posted');
        const issued = await confirmIssue(parts.bill, issueTerms);
        strict_1.default.equal(issued.instance, offered.instance);
        strict_1.default.ok(issued.status < 400, 'the fresh approval did not post');
        strict_1.default.deepEqual(await counts(), { entries: 2, claims: 1, settlements: 2, issues: 1 }, 'the approved issue did not post exactly one claimed entry');
        strict_1.default.equal(await receiptInTheWay(), false);
        strict_1.default.equal(await orderOwes(), false);
        // What went back to the supplier is not owed a bill: of 5 received one
        // went back, and 4 are billed; with 3 billed, one is still owed. No
        // action of this release sends such goods back, so the movement a later
        // one writes is stored here and taken away again.
        const trial = await pool.connect();
        try {
            await trial.query('BEGIN');
            await trial.query("SET LOCAL session_replication_role='replica'");
            const of = (id) => storage.entities.find((e) => e.entityId === ns + 'entity.' + id);
            const columnOf = (id, fieldId) => '"' +
                of(id).columns.find((c) => c.canonicalFieldId === ns + 'field.' + fieldId).physicalName +
                '"';
            const billed = columnOf(name + '_lines', name + '_lines_billed');
            const oneLess = () => trial.query(`UPDATE ${(0, fulfillment_js_1.fulfillmentTable)(of(name + '_lines'))} SET ${billed}=${billed}-1 WHERE record_id=$1`, [parts.idsForLines[1]]);
            const moved = (field) => columnOf('inventory_movement', 'inventory_movement_' + field);
            await oneLess();
            strict_1.default.equal(await orderOwes(trial), true, 'one of five has no bill');
            const { rows: columns } = await trial.query(`SELECT quote_ident(attname) AS name FROM pg_attribute
            WHERE attrelid=$1::regclass AND attnum>0 AND NOT attisdropped AND attgenerated=''`, [(0, fulfillment_js_1.fulfillmentTable)(of('inventory_movement'))]);
            const bare = (quotedName) => quotedName.replaceAll('"', '');
            const replaced = new Map([
                ['record_id', 'gen_random_uuid()'],
                [bare(moved('quantity_delta')), '-1'],
                [bare(moved('source_id')), 'gen_random_uuid()'],
                [bare(moved('source_line')), 'gen_random_uuid()'],
                [bare(moved('reversal_of_movement_id')), 'g.record_id'],
            ]);
            const back = await trial.query(`INSERT INTO ${(0, fulfillment_js_1.fulfillmentTable)(of('inventory_movement'))} (${columns.map((c) => c.name).join()})
           SELECT ${columns.map((c) => replaced.get(bare(c.name)) ?? 'g.' + c.name).join()}
             FROM ${(0, fulfillment_js_1.fulfillmentTable)(of('inventory_movement'))} g WHERE g.${moved('source_line')}::text=$1`, [ids.deliveryLine]);
            strict_1.default.equal(back.rowCount, 1);
            strict_1.default.equal(await orderOwes(trial), false, 'goods that went back were still owed a bill');
            await oneLess();
            strict_1.default.equal(await orderOwes(trial), true, 'one kept piece has no bill');
        }
        finally {
            await trial.query('ROLLBACK');
            trial.release();
        }
        const stored = (await pool.query(`SELECT g.grant_id::text, g.consumed_xact IS NOT NULL AS consumed,
             c.inputs_digest=e.inputs_digest AS digest_matches, c.release_id::text,
             c.claimed_xact=g.consumed_xact AS one_transaction, e.entry_id::text
           FROM platform.bill_clearing_claims c
           JOIN platform.open_item_approval_grants g USING (tenant_id,environment_id,grant_id)
           JOIN platform.open_item_post_dispositions d
             USING (tenant_id,environment_id,company_id,entity_id,record_id,reason_code,grant_id)
           JOIN platform.ledger_entries e USING (tenant_id,environment_id,company_id,entry_id)
           WHERE c.tenant_id=$1 AND c.environment_id=$2 AND c.record_id=$3`, [tenantId, environmentId, parts.bill])).rows;
        strict_1.default.equal(stored.length, 1, 'no claim tied to the posted entry');
        strict_1.default.equal(stored[0].grant_id, JSON.parse(Buffer.from(issueTerms.confirmationGrant.split('.')[0], 'base64url').toString('utf8')).grantId, 'the claim is not the confirmed grant');
        strict_1.default.deepEqual([
            stored[0].consumed,
            stored[0].digest_matches,
            stored[0].one_transaction,
            stored[0].release_id,
        ], [true, true, true, published.generation.releaseId], 'the claim is not the consumed grant and entry of one transaction');
        strict_1.default.deepEqual((await pool.query(`SELECT l.account_id::text,a.kind_role_id,l.side,l.amount::text
             FROM platform.ledger_lines l JOIN platform.ledger_accounts a
               USING (tenant_id,environment_id,company_id,account_id)
             WHERE l.tenant_id=$1 AND l.environment_id=$2 AND l.entry_id=$3 ORDER BY l.side DESC`, [tenantId, environmentId, stored[0].entry_id])).rows.map((r) => [r.kind_role_id, r.account_id, r.side, r.amount]), [
            [
                'northstar.ledger:role.accrued_liability',
                clearing.clearing_account_id,
                'D',
                '2000',
            ],
            [
                'northstar.ledger:role.payable',
                payableAccount.payable,
                'C',
                '2000',
            ],
        ], 'the journal did not debit the stored clearing account to the payable');
        strict_1.default.deepEqual((await pool.query(`SELECT bill_line_id::text,movement_id::text,quantity::text,clearing_minor::text,
               line_cost_minor::text,price_variance_minor::text,tax_variance_minor::text,currency_code
             FROM platform.bill_clearing_settlements
             WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3 ORDER BY quantity`, [tenantId, environmentId, f.company])).rows.map(Object.values), [0, 1].map((i) => [
            parts.idsForLines[i],
            clearing.movement_id,
            ['2', '3'][i],
            ['800', '1200'][i],
            ['800', '1200'][i],
            '0',
            '0',
            'CAD',
        ]), 'the settlements are not the reviewed splits');
        const ledgerDb = await pool.connect();
        try {
            await ledgerDb.query('BEGIN');
            await ledgerDb.query(`SELECT set_config('north_star.tenant_id',$1,true),
            set_config('north_star.environment_id',$2,true)`, [tenantId, environmentId]);
            const meta = (await ledgerDb.query(`SELECT north_star_internal.open_item_post_binding($1,$2,'northstar.openitem:capability.open_item_issue')->'item' AS item,
               north_star_internal.ledger_release_projection($1,'northstar.compiler:projection-family.storage-target') AS storage`, [published.generation.releaseId, operationId])).rows[0];
            const entity = meta.storage.entities.find((e) => e.entityId === meta.item.entityId && e.legalEntity);
            const column = (fieldId) => '"' +
                entity.columns.find((c) => c.canonicalFieldId === fieldId).physicalName +
                '"';
            strict_1.default.deepEqual((await pool.query(`SELECT revision::int,${column(meta.item.stateFieldId)}::text AS state,
                 trim_scale(${column(meta.item.totalFieldId)}::numeric)::text AS total,
                 trim_scale(${column(meta.item.balanceFieldId)}::numeric)::text AS balance
               FROM north_star_module."${entity.physicalTableName}"
               WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3`, [tenantId, environmentId, parts.bill])).rows, [
                {
                    revision: 2,
                    state: meta.item.states.open,
                    total: '20',
                    balance: '20',
                },
            ], 'the bill is not open for CAD 20');
            const reconciled = (await ledgerDb.query(`SELECT ledger_minor::text AS ledger,billed_minor::text AS billed,settled_minor::text AS settled,unbilled_minor::text AS unbilled,difference::text,unmatched_count::text
             FROM north_star_internal.bill_clearing_reconcile($1) WHERE account_id=$2 AND currency_code='CAD'`, [f.company, clearing.clearing_account_id])).rows;
            strict_1.default.equal(reconciled.length, 1, JSON.stringify(reconciled));
            strict_1.default.deepEqual(reconciled[0], {
                ledger: '0',
                billed: '-2000',
                settled: '2000',
                unbilled: '0',
                difference: '0',
                unmatched_count: '0',
            }, 'the clearing account does not reconcile to zero: ' +
                JSON.stringify(reconciled));
        }
        finally {
            try {
                await ledgerDb.query('ROLLBACK');
            }
            finally {
                ledgerDb.release();
            }
        }
        // Another pilot instance cannot verify this confirmation. A retry
        // on the issuing instance must return the one accepted result.
        const replay = await confirmIssue(parts.bill, issueTerms);
        strict_1.default.notEqual(replay.instance, offered.instance);
        strict_1.default.match(replay.html, 
        // TASKS-SURVIVE-1: another pilot answers that the review expired.
        /data-diagnostic-code="OPERATION_REVIEW_EXPIRED"/u, 'another pilot accepted this confirmation');
        const retriedIssue = await confirmIssue(parts.bill, issueTerms);
        strict_1.default.equal(retriedIssue.instance, offered.instance);
        strict_1.default.equal(retriedIssue.status, issued.status, 'same-instance issue replay failed: ' +
            String(messageOf(retriedIssue.html)));
        const again = await attemptIssue(parts.bill);
        strict_1.default.ok(again.status >= 400, 'offered to issue an open bill');
        // The rival's confirmed terms named the receipt's open balance, which
        // is now billed: its confirmation refuses and rolls back whole.
        await alignTo(parent, rival);
        const stale = await confirmIssue(parent, rivalTerms);
        strict_1.default.equal(stale.instance, rival.instance);
        strict_1.default.equal(stale.status, 422, 'billed one receipt twice');
        strict_1.default.doesNotMatch(stale.html, /confirmationGrant/u);
        strict_1.default.deepEqual(await counts(), { entries: 2, claims: 1, settlements: 2, issues: 1 }, 'a replay, retry or stale confirmation changed the books');
        strict_1.default.deepEqual((await pool.query(`SELECT count(*) FILTER (WHERE consumed_xact IS NOT NULL)::int AS consumed
             FROM platform.open_item_approval_grants
             WHERE tenant_id=$1 AND environment_id=$2 AND input->>'recordId'=$3`, [tenantId, environmentId, parent])).rows, [{ consumed: 0 }], 'a refused confirmation kept its grant');
        // Confirm the published void using the actual signed-in form.
        await grant(voidOperation.permission);
        const voidOf = (extra = {}) => visit(detail(parts.bill), new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            operationId: voidOperation.operation,
            recordId: parts.bill,
            expectedRevision: '2',
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            ...extra,
        }));
        // MONEY-ASKS-1: a void asks why first; no yes is offered before that.
        const question = await voidOf();
        strict_1.default.equal(question.status, 200, 'the void did not ask why');
        strict_1.default.match(question.html, /name="voidReason"/u);
        strict_1.default.doesNotMatch(question.html, /name="confirmationGrant"/u);
        const voided = await voidOf({ voidReason: 'Entered by mistake' });
        strict_1.default.equal(voided.status, 200, 'the void did not offer confirmation');
        // Submit the confirmation form exactly as rendered.
        const voidForm = /<form[^>]*>(?:(?!<\/form>).)*name="confirmationGrant"(?:(?!<\/form>).)*<\/form>/su.exec(voided.html)?.[0];
        strict_1.default.ok(voidForm, 'missing void confirmation form');
        const fields = new URLSearchParams();
        for (const input of voidForm.matchAll(/<input[^>]*>/gu)) {
            const field = /name="([^"]+)"/u.exec(input[0])?.[1];
            const value = /value="([^"]*)"/u.exec(input[0])?.[1];
            if (field !== undefined && value !== undefined)
                fields.set(field, (0, visible_text_js_1.decodeEntities)(value));
        }
        strict_1.default.equal(fields.get('recordId'), parts.bill);
        strict_1.default.equal(fields.get('expectedRevision'), '2');
        const alteredVoid = new URLSearchParams(fields);
        alteredVoid.set('expectedRevision', '1');
        await alignTo(parts.bill, voided);
        const staleVoid = await visit(detail(parts.bill), alteredVoid);
        strict_1.default.equal(staleVoid.instance, voided.instance);
        strict_1.default.equal(staleVoid.status, 422, 'the changed void was accepted');
        strict_1.default.match(staleVoid.html, /data-diagnostic-code="OPERATION_CONFIRMATION_STALE"/u);
        const gateway = await (0, staff_issued_invoice_js_1.staffBillingCommands)(f, handle);
        const voidRequest = (expectedRevision) => gateway.request(name + '_action_void', {
            recordId: parts.bill,
            expectedRevision,
            arguments: {},
        });
        // A void approved against an earlier revision refuses whole.
        await strict_1.default.rejects(async () => gateway.invoke(await voidRequest(1)), /openItem\.recordChanged/u, 'voided a bill from a stale revision');
        strict_1.default.deepEqual(await counts(), { entries: 2, claims: 1, settlements: 2, issues: 1 }, 'a stale void changed the books');
        await alignTo(parts.bill, voided);
        const sentVoid = await visit(detail(parts.bill), fields);
        strict_1.default.equal(sentVoid.instance, voided.instance);
        strict_1.default.ok(sentVoid.status < 400, 'the unchanged void form failed: ' +
            (sentVoid.html.match(/data-diagnostic-code="([^"]+)"/u)?.[1] ??
                sentVoid.status));
        const voidBooks = {
            entries: 3,
            claims: 2,
            settlements: 4,
            issues: 2,
        };
        strict_1.default.deepEqual(await counts(), voidBooks, 'the void did not post once');
        // The void entry mirrors every issue line on the same account.
        const journal = async (reason) => (await pool.query(`SELECT x.entry_id::text AS entry,l.line_number::int AS n,l.account_id::text AS account,
               l.role_id AS role,l.side,l.amount::text AS amount
             FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
             WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id,x.reason_code)=($1,$2,$3,$4,$5)
             ORDER BY l.line_number`, [tenantId, environmentId, f.company, parts.bill, reason])).rows;
        const issueLines = await journal('openItem.issue');
        const reversed = await journal('openItem.void');
        strict_1.default.equal(issueLines.length, 2);
        strict_1.default.deepEqual(reversed.map((l) => [l.n, l.account, l.role, l.side, l.amount]), issueLines.map((l) => [
            l.n,
            l.account,
            l.role,
            l.side === 'D' ? 'C' : 'D',
            l.amount,
        ]), 'the void is not the exact mirror of the issue entry');
        strict_1.default.ok(reversed.some((l) => l.account === clearing.clearing_account_id &&
            l.side === 'C' &&
            l.amount === '2000'), 'the void did not restore the receipt clearing credit');
        // Each issue allocation is negated once, under the void's own claim.
        const allocations = (await pool.query(`SELECT c.reason_code AS reason,c.original_entry_id::text AS original,s.settlement_id::text AS id,
             s.reversal_of::text AS undoes,s.bill_line_id::text AS line,s.movement_id::text AS movement,
             s.quantity::text,s.clearing_minor::text AS clearing,s.line_cost_minor::text AS cost,
             s.price_variance_minor::text AS price,s.tax_variance_minor::text AS tax
           FROM platform.bill_clearing_settlements s JOIN platform.bill_clearing_claims c
             USING (tenant_id,environment_id,company_id,claim_id)
           WHERE (s.tenant_id,s.environment_id,s.company_id)=($1,$2,$3)
           ORDER BY c.reason_code,s.bill_line_id`, [tenantId, environmentId, f.company])).rows;
        const issueRows = allocations.filter((a) => a.reason === 'openItem.issue');
        const voidRows = allocations.filter((a) => a.reason === 'openItem.void');
        strict_1.default.deepEqual(voidRows.map((a) => [
            a.original,
            a.undoes,
            a.line,
            a.movement,
            a.quantity,
            a.clearing,
            a.cost,
            a.price,
            a.tax,
        ]), issueRows.map((a) => [
            issueLines[0].entry,
            a.id,
            a.line,
            a.movement,
            '-' + a.quantity,
            '-' + a.clearing,
            '-' + a.cost,
            '0',
            '0',
        ]), 'the void did not negate each issue allocation exactly once');
        const byLine = (a, b) => (a[0] < b[0] ? -1 : 1);
        strict_1.default.deepEqual(issueRows.map((a) => [a.line, a.quantity, a.clearing]).sort(byLine), [0, 1]
            .map((i) => [
            parts.idsForLines[i],
            ['2', '3'][i],
            ['800', '1200'][i],
        ])
            .sort(byLine), 'the void changed the original allocations');
        const voidDb = await pool.connect();
        try {
            await voidDb.query('BEGIN');
            await voidDb.query(`SELECT set_config('north_star.tenant_id',$1,true),
            set_config('north_star.environment_id',$2,true)`, [tenantId, environmentId]);
            // The receipt is open for billing again, in full.
            strict_1.default.deepEqual((await voidDb.query(`SELECT trim_scale(open_quantity)::text AS units,open_minor::text AS cents
               FROM north_star_internal.bill_lock_receipts($1,'CAD',ARRAY[$2::uuid])`, [f.company, clearing.movement_id])).rows, [{ units: '5', cents: '2000' }], 'the void did not release the receipt');
            // Each journal line is explained once: the payable and clearing
            // reconcile and nothing is netted twice.
            strict_1.default.deepEqual((await voidDb.query(`SELECT ledger_minor::text AS ledger,billed_minor::text AS billed,netted_minor::text AS netted,
                 settled_minor::text AS settled,unbilled_minor::text AS unbilled,difference::text,
                 unmatched_count::text AS unmatched
               FROM north_star_internal.bill_clearing_reconcile($1) WHERE account_id=$2 AND currency_code='CAD'`, [f.company, clearing.clearing_account_id])).rows, [
                {
                    ledger: '2000',
                    billed: '0',
                    netted: '0',
                    settled: '0',
                    unbilled: '2000',
                    difference: '0',
                    unmatched: '0',
                },
            ], 'the voided bill does not reconcile');
        }
        finally {
            try {
                await voidDb.query('ROLLBACK');
            }
            finally {
                voidDb.release();
            }
        }
        // The payable is void with nothing owed; its original records remain.
        strict_1.default.deepEqual((await pool.query(`SELECT sum(CASE l.side WHEN 'C' THEN l.amount ELSE -l.amount END)::text AS owed
             FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
             WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4)
               AND l.role_id='northstar.ledger:role.payable'`, [tenantId, environmentId, f.company, parts.bill])).rows, [{ owed: '0' }], 'the void left a payable balance');
        // Retry through the same signed-in form that issued the approval.
        // A new request for the voided bill must still refuse.
        const voidReceipts = async () => (await pool.query(`SELECT invocation_id::text FROM platform.semantic_operation_receipts
           WHERE tenant_id=$1 AND environment_id=$2 AND action_id=$3 AND idempotency_key=$4
             AND mutation_result->>'recordId'=$5`, [
            tenantId,
            environmentId,
            voidOperation.operation,
            fields.get('idempotencyKey'),
            parts.bill,
        ])).rows;
        const acceptedVoid = await voidReceipts();
        strict_1.default.equal(acceptedVoid.length, 1, 'missing accepted void receipt');
        await alignTo(parts.bill, voided);
        const replayed = await visit(detail(parts.bill), fields);
        strict_1.default.equal(replayed.instance, voided.instance);
        strict_1.default.deepEqual(await voidReceipts(), acceptedVoid, 'void retry replaced its receipt');
        strict_1.default.equal(replayed.status, sentVoid.status, 'a retried void did not replay its result: ' +
            (replayed.html.match(/data-diagnostic-code="([^"]+)"/u)?.[1] ??
                replayed.status));
        await strict_1.default.rejects(async () => gateway.invoke(await voidRequest(3)), /openItem\.notOpen/u, 'voided the bill twice');
        strict_1.default.deepEqual(await counts(), voidBooks, 'a repeated void changed the books');
        // A published bill is a design target, even while a particular
        // stock bill remains unposted. Do not create a second bill type.
        const billEntity = ns + 'entity.' + name;
        const offer = await visit(builder);
        strict_1.default.equal(offer.status, 200);
        strict_1.default.match(offer.html, /Pay supplier · Supplier bill/u, 'no payment offered for the existing bill');
        const paymentForm = new URLSearchParams({
            _csrf: (0, staff_protocol_js_1.csrf)(handle),
            previewBase: (0, staff_preview_client_js_1.field)(offer.html, 'previewBase'),
            previewLabel: 'Outgoing funds',
            previewReceiptTarget: billEntity,
            previewReceiptPrefix: 'OUT',
            previewApplication: 'Allocate funds',
        });
        const proposal = await visit(builder, paymentForm);
        strict_1.default.equal(proposal.status, 200, 'existing bill payment preview refused');
        strict_1.default.match(proposal.html, /Issuing a payment debits payables and credits cash/u, 'wrong payment direction');
        strict_1.default.match(proposal.html, /A draft bill cannot receive a payment/u, 'missing draft bill restriction');
        paymentForm.set('previewSave', (0, staff_preview_client_js_1.field)(proposal.html, 'previewSave'));
        const edited = new URLSearchParams(paymentForm);
        edited.set('previewReceiptPrefix', 'OTHER');
        strict_1.default.equal((await visit(builder, edited)).status, 409, 'accepted different payment terms');
        const paymentSaved = await visit(builder, paymentForm);
        strict_1.default.equal(paymentSaved.status, 200);
        const paymentToken = (0, staff_preview_client_js_1.field)(paymentSaved.html, 'previewReview');
        paymentForm.delete('previewSave');
        paymentForm.set('previewReview', paymentToken);
        const sent = await visit(builder, paymentForm);
        strict_1.default.equal(sent.status, 200, 'could not send the supplier payment for review');
        strict_1.default.match(sent.html, /Sent for review/u);
        strict_1.default.equal((await active()).release, published.release, 'published a payment before review');
        const paymentPatch = paymentToken.split('.')[0];
        const result = await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
         FROM platform.release_activation_preparations
         WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, paymentPatch]);
        strict_1.default.equal(result.rowCount, 1);
        const approval = result.rows[0].terms;
        strict_1.default.notEqual((await review.approve(approval.preparation, actor.principalId))
            .approver, actor.principalId);
        strict_1.default.equal((await review.activate(paymentPatch)).status, 'activated');
        const afterPayment = await active();
        strict_1.default.equal(afterPayment.release, approval.candidate);
        const revised = afterPayment.definition;
        strict_1.default.ok(revised.languageVersion === 'v6');
        strict_1.default.deepEqual(revised.openItems?.filter((i) => i.entityId === billEntity), definition.openItems?.filter((i) => i.entityId === billEntity), 'changed the existing bill');
        strict_1.default.deepEqual(revised.openItemPostings?.find((i) => i.openItemEntityId === billEntity)
            ?.receiptComparison, comparison, 'payment changed the order comparison');
        const outgoing = ns + 'entity.custom_outgoing_funds';
        const credit = revised.openItems?.find((i) => i.entityId === outgoing);
        strict_1.default.deepEqual([credit?.direction, credit?.side, credit?.counterpartyRelationId], ['payable', 'credit', ns + 'relation.custom_outgoing_funds_supplier'], 'published an incoming receipt for a payable');
        const destination = ns + 'relation.custom_allocate_funds_bill';
        strict_1.default.equal(revised.openItemApplications?.find((i) => i.targetRelationId === destination)?.sourceRelationId, ns + 'relation.custom_allocate_funds_payment', 'payment application lost its source');
        strict_1.default.equal(revised.relations.find((r) => r.relationId === destination)
            ?.targetEntity.targetId, billEntity, 'payment application lost its existing bill');
        strict_1.default.equal((await pool.query('SELECT count(*)::int AS n FROM platform.ledger_entries WHERE tenant_id=$1 AND environment_id=$2 AND company_id=$3', [tenantId, environmentId, f.company])).rows[0].n, 3, 'publishing a payment posted money');
        await (0, staff_receipt_payment_js_1.staffReceiptPayment)(f, session, supplier, parent, payableAccount.payable);
        await (0, staff_passkey_review_js_1.assertReviewerApprovals)(f, session.actor.principalId, 4);
    }, {
        drafts: true,
        filteredListener: {
            active: () => filterReceipts,
            policy: {
                async narrow({ definition }) {
                    const entityId = definition.sourceEntityId;
                    if (entityId === ns + 'entity.' + name)
                        permittedHeader = true;
                    const filter = {
                        schemaVersion: 'v6',
                        kind: 'booleanPredicate',
                        value: entityId !== ns + 'entity.custom_arrivals_lines',
                    };
                    return {
                        filter,
                        filterPlan: (0, predicate_lowering_js_1.lowerQueryPredicate)(filter, entityId, { fields: [] }, { entities: [{ entityId, columns: [], indexes: [] }] }),
                    };
                },
            },
        },
    });
});
