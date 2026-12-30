import { createHash } from 'node:crypto';
import { editableChargeTerms, receiptPayableTerms, } from '@north-star/customization';
import { holdBusinessWriteFence, } from './write-fence.js';
import { canonicalize, previewPostedCharge, } from '@north-star/canonical-model';
import { OpenItemStorage } from './open-item-capability-executor.js';
import { recordMatchPreview, recheckMatchedPayable, } from './match-evaluation.js';
function ref(row, key) {
    const value = row.values[key];
    if (!value)
        throw new Error('MATCH_REFERENCE_REQUIRED');
    return value;
}
/**
 * Internal preview for an authorized draft in one trusted request transaction.
 * The match declaration is proposed, so it can never authorize issue. Read
 * all cells and relationships from the installed definitions, including both
 * sides of the original receipt. No business amounts come from the request.
 */
export async function recordStoredChargePreview(client, target) {
    return evaluateStoredCharge(client, target, 'preview');
}
/** Private pre-tax comparison for a draft payable, within the caller's scoped
 * READ COMMITTED transaction. The caller cannot supply a match rule or tolerance.
 * A held comparison stays held. This writes no evaluation, claim or journal
 * and authorizes neither issue nor payment. */
export async function recheckStoredPayable(client, target) {
    const result = await evaluateStoredCharge(client, target, 'recheck');
    if (!result.ok)
        return result;
    if (!('comparisonDigest' in result))
        throw new Error('MATCH_LOCK_REQUIRED');
    if (target.expectedComparisonDigest !== undefined &&
        target.expectedComparisonDigest !== result.comparisonDigest)
        throw new Error('MATCH_COMPARISON_STALE');
    return result;
}
function resolveComparison(definition, target, mode) {
    if (mode === 'recheck') {
        // The locked path never accepts the caller's proposed declaration.
        return 'payable' in target
            ? receiptPayableTerms(definition, target.payable)
            : null;
    }
    if ('payable' in target)
        return null;
    if ('editable' in target)
        return editableChargeTerms(definition, target.editable);
    return previewPostedCharge(definition, target.rule, target.deliveryRelationId, target.measureId, target.orderAccountRelationId);
}
async function evaluateStoredCharge(client, target, mode) {
    const { companyId, releaseId, recordId, expectedRevision } = target;
    if (!(await holdBusinessWriteFence(client, target)))
        throw new Error('MATCH_DEFINITION_UNAVAILABLE');
    const active = await client.query(`SELECT r.tenant_id AS tenant, r.environment_id AS environment,
       convert_from(v.desired_state,'UTF8')::jsonb AS definition,
       north_star_internal.ledger_release_projection(r.release_id,
         'northstar.compiler:projection-family.storage-target') AS storage
     FROM platform.tenant_releases r
     JOIN platform.app_package_revisions v ON
       (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
     WHERE r.tenant_id=north_star_internal.trusted_tenant_id()
       AND r.environment_id=north_star_internal.trusted_environment_id()
       AND r.release_id=$1 AND north_star_internal.document_tolerance_member($2,false)`, [releaseId, companyId]);
    const installed = active.rows[0];
    if (!installed ||
        installed.definition.languageVersion !== 'v6' ||
        !installed.storage)
        throw new Error('MATCH_DEFINITION_UNAVAILABLE');
    const { definition } = installed;
    const preview = resolveComparison(definition, target, mode);
    if (!preview)
        throw new Error('MATCH_RULE_INVALID');
    const { rule, link, source } = preview;
    const account = 'account' in preview ? preview.account : undefined;
    const product = 'productRelationId' in preview ? preview.productRelationId : undefined;
    if (mode === 'recheck' && ('editable' in target || !account || !product))
        throw new Error('MATCH_PAYABLE_BINDING_REQUIRED');
    const item = definition.openItems?.find((i) => i.entityId === rule.entityId);
    if (!item && !('editable' in target))
        throw new Error('MATCH_RULE_INVALID');
    const state = item &&
        definition.stateMachines.find((m) => m.machineId === item.states.machineId)
            .stateField.fieldId;
    const storage = new OpenItemStorage(installed.storage);
    // The header lock conflicts with the share lock taken by line writers.
    // Lock the complete child set before following its source references.
    const records = async (entityId, ids, fields, parent) => {
        const entity = storage.entity(entityId);
        const keys = [
            ...new Set(fields.filter((f) => f !== undefined)),
        ];
        const columns = keys.map((key) => storage.cell(entity, key) + '::text');
        const selector = parent ? storage.relation(entity, parent) : 'record_id';
        const lock = entityId === rule.entityId ? 'UPDATE' : 'SHARE';
        const { rows } = await client.query(`SELECT record_id,revision,${storage.company(entity)} AS company,
         ARRAY[${columns.join(',')}] AS data FROM ${storage.table(entity)}
       WHERE tenant_id=north_star_internal.trusted_tenant_id()
         AND environment_id=north_star_internal.trusted_environment_id()
         AND ${selector}=ANY($1::uuid[]) AND archived_at IS NULL
       ORDER BY record_id FOR ${lock}`, [ids]);
        if (!rows.length ||
            (!parent && rows.length !== new Set(ids).size) ||
            rows.some((row) => row.company !== companyId))
            throw new Error('MATCH_RECORD_UNAVAILABLE');
        return rows.map((row) => ({
            entityId,
            recordId: row.record_id,
            revision: Number(row.revision),
            values: Object.fromEntries(keys.map((key, i) => [key, row.data[i]])),
        }));
    };
    const charge = (await records(rule.entityId, [recordId], [state, preview.currencyFieldId, account?.charge]))[0];
    if (item && (!state || charge.values[state] !== item.states.draft))
        throw new Error('MATCH_DRAFT_REQUIRED');
    if (charge.revision !== expectedRevision)
        throw new Error('MATCH_DRAFT_STALE');
    const lines = await records(link.targetLineType, [charge.recordId], [
        link.lineParentRelation,
        link.sourceRelation,
        product,
        rule.order.relationId,
        link.quantityField,
        link.unitField,
        rule.line.unitPriceFieldId,
        rule.line.discountFieldId,
        preview.amountFieldId,
    ], link.lineParentRelation);
    const orderLines = await records(source.orderLineEntityId, lines.map((l) => ref(l, rule.order.relationId)), [
        source.orderParentRelationId,
        source.orderItemRelationId,
        source.orderQuantityFieldId,
        source.orderUnitFieldId,
        rule.order.unitPriceFieldId,
        rule.order.discountFieldId,
    ]);
    const orders = await records(source.orderEntityId, orderLines.map((row) => ref(row, source.orderParentRelationId)), [rule.order.currencyFieldId, account?.order]);
    if (account) {
        const expected = ref(charge, account.charge);
        if (orders.some((order) => ref(order, account.order) !== expected))
            throw new Error('MATCH_ACCOUNT_MISMATCH');
    }
    const receipts = await records(source.deliveryLineEntityId, lines.map((l) => ref(l, link.sourceRelation)), [
        source.deliveryParentRelationId,
        source.deliveryItemRelationId,
        source.originRelationId,
    ]);
    const byId = new Map(orderLines.map((row) => [row.recordId, row]));
    const deliveries = receipts.map((row) => {
        const orderLineId = ref(row, source.originRelationId);
        const order = byId.get(orderLineId);
        const itemId = ref(row, source.deliveryItemRelationId);
        if (!order || ref(order, source.orderItemRelationId) !== itemId)
            throw new Error('MATCH_RECEIPT_SOURCE_MISMATCH');
        return {
            deliveryId: ref(row, source.deliveryParentRelationId),
            deliveryLineId: row.recordId,
            orderId: ref(order, source.orderParentRelationId),
            orderLineId,
            itemId,
        };
    });
    if (product) {
        const products = new Map(deliveries.map((d) => [d.deliveryLineId, d.itemId]));
        for (const line of lines)
            if (ref(line, product) !== products.get(ref(line, link.sourceRelation)))
                throw new Error('MATCH_PRODUCT_MISMATCH');
    }
    const compare = mode === 'recheck' ? recheckMatchedPayable : recordMatchPreview;
    const result = await compare(client, preview, {
        companyId,
        releaseId,
        pointerId: target.pointerId,
        fence: target.fence,
        recordRevision: charge.revision,
        charge,
        lines,
        orderLines,
        orders,
        deliveries,
    });
    if (!result.ok || !('lockedCredits' in result))
        return result;
    const { lockedCredits, ...checked } = result;
    // The variance decision covers prices and allocations. A settlement
    // review must also go stale on a different draft, supplier, product,
    // original book credit or available balance, even at identical prices.
    // records() returns each set in record_id order. Lock order is separate.
    const comparisonDigest = receiptComparisonDigest({
        tenant: installed.tenant,
        environment: installed.environment,
        companyId,
        releaseId,
        pointerId: target.pointerId,
        fence: target.fence,
        charge,
        lines,
        orders,
        orderLines,
        receipts,
        varianceDigest: checked.varianceDigest,
        outcome: checked.outcome,
        currency: checked.baseDistribution.currency,
        minorScale: checked.baseDistribution.minorScale,
        credits: lockedCredits,
        shares: checked.baseDistribution.shares,
    });
    if (!account || !product || !('issueOperationId' in preview))
        throw new Error('MATCH_PAYABLE_BINDING_REQUIRED');
    return {
        ...checked,
        comparisonDigest,
        issueOperationId: preview.issueOperationId,
        supplierId: ref(charge, account.charge),
        sourceLines: lines.map((line) => ({
            lineId: line.recordId,
            revision: line.revision,
            productId: ref(line, product),
            orderLineId: ref(line, rule.order.relationId),
            receiptLineId: ref(line, link.sourceRelation),
        })),
    };
}
// The matching engine already orders shares by bill line. The receipt
// locks can arrive in a different order, independent of the bill order.
export function receiptComparisonDigest(input) {
    const { credits, shares, ...scope } = input;
    return createHash('sha256')
        .update(canonicalize({
        digestVersion: 'receiptComparison/v1',
        ...scope,
        credits: [...credits].sort((a, b) => a.movement_id < b.movement_id
            ? -1
            : a.movement_id > b.movement_id
                ? 1
                : 0),
        shares: shares.map((s) => [
            s.lineId,
            s.movementId,
            s.entryId,
            s.lineNumber,
            s.clearingAccountId,
            String(s.clearingMinor),
            String(s.priceVarianceMinor),
        ]),
    }))
        .digest('hex');
}
