import { stockDocumentOf } from '../../canonical-model/src/stock-document.js';
import { trustedContextForRequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog, SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION, SEMANTIC_OPERATION_REQUEST_VERSION, } from '../../runtime/src/semantic-operation-gateway.js';
import { uuidV5 } from './linked-step-runner.js';
import { withRecordWriterChildRequest } from './record-writer-transaction.js';
/** The release's own operations on a stock document, or null without them. */
export const stockAdjustmentDocuments = (view) => {
    const catalog = parsePinnedOperationCatalog(view.projections.operation.payload);
    const live = new Map(catalog.flatMap((op) => op.lifecycle === 'active' ? [[op.operationId, op]] : []));
    const found = stockDocumentOf([...live.keys()].map((id) => id.split(':')[0]), (id) => live.get(id));
    return (found && {
        ns: found.namespace,
        post: found.post,
        create: found.create,
        createLine: found.createLine,
        entity: found.entityId,
    });
};
/**
 * INTERCO-STOCK-1, MADE-COST-1: an act that moves goods writes the same stock
 * document a person would, and posts it through the one stock kernel, in the
 * transaction of its caller, which holds the stock keys.
 */
export function stockAdjustmentPress(ports, view, docs) {
    const field = (name) => `${docs.ns}:field.${name}`;
    const option = (name) => `${docs.ns}:option.${name}`;
    const create = (operationId, { company, press }, recordId, input) => withRecordWriterChildRequest(view, async (child) => {
        const made = await ports.operationGateway.invoke(child, {
            schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: uuidV5(recordId, `${press}|make`),
            confirmationGrant: null,
        }, ports.mediation.issueInvocation(child, 'UI', company));
        if (made.outcome !== 'succeeded')
            throw ports.refused();
    });
    return {
        async draft(one) {
            const { company, document, at, reason } = one;
            await create(docs.create, one, document, {
                recordId: document,
                legalEntityId: company,
                relations: {},
                values: {
                    [field('inventory_transaction_type')]: option('inventory_transaction_type_adjustment'),
                    [field('inventory_transaction_state')]: option('inventory_transaction_state_draft'),
                    [field('inventory_transaction_reason_code')]: reason.code,
                    [field('inventory_transaction_reason_narrative')]: reason.narrative,
                    [field('inventory_transaction_effective_at')]: at,
                    [field('inventory_transaction_recorded_at')]: at,
                    [field('inventory_transaction_actor_id')]: view.principalId,
                    [field('inventory_transaction_source_type')]: 'inventoryTransaction',
                    [field('inventory_transaction_source_id')]: document,
                },
            });
            for (const l of one.lines)
                await create(docs.createLine, one, l.recordId, {
                    recordId: l.recordId,
                    legalEntityId: company,
                    relations: {
                        [`${docs.ns}:relation.inventory_transaction_line_transaction`]: document,
                    },
                    values: {
                        [field('inventory_transaction_line_line_number')]: l.line,
                        [field('inventory_transaction_line_item_id')]: l.itemId,
                        [field(`inventory_transaction_line_${l.quantity.startsWith('-') ? 'from' : 'to'}_location_id`)]: l.locationId,
                        [field('inventory_transaction_line_quantity')]: l.quantity,
                        [field('inventory_transaction_line_unit_id')]: l.unitId,
                        ...(l.number !== null && {
                            [field('inventory_transaction_line_tracking_number')]: l.number,
                        }),
                    },
                });
        },
        /** `books`: who attests it, where the company keeps stock in its books. */
        async post(kernel, one, hosted, books, host) {
            const { document, press } = one;
            const grantId = uuidV5(document, `${press}|${crypto.randomUUID()}`);
            await withRecordWriterChildRequest(view, async (child) => {
                const own = trustedContextForRequestRuntimeView(child);
                const actor = await ports.actorIssuer.issue(own);
                if (actor.actor.executionPrincipal.kind !== 'HUMAN')
                    throw ports.refused();
                await kernel.postCompanyMoveHalf(own, actor, {
                    authorization: {
                        decision: 'ALLOW',
                        policyVersion: view.entryPolicyVersion,
                        evaluatorVersion: SEMANTIC_OPERATION_POLICY_EVALUATOR_VERSION,
                    },
                    channel: 'UI',
                    effectiveAt: one.at,
                    idempotencyKey: uuidV5(document, `${press}|post`),
                    legalEntityId: one.company,
                    lines: one.lines.map((l) => ({
                        itemId: l.itemId,
                        locationId: l.locationId,
                        quantityDelta: l.quantity,
                        sourceLine: l.line,
                        transactionLineId: l.recordId,
                        unitId: l.unitId,
                        ...(l.number !== null && { trackingNumber: l.number }),
                    })),
                    reason: one.reason,
                    sourceId: document,
                    sourceRevision: 1,
                    sourceType: 'inventoryTransaction',
                    stockDimensionSetVersion: 'v1',
                    transactionId: document,
                }, view.pointer, books
                    ? {
                        lineSetDigest: undefined,
                        grantId,
                        ...books,
                        operationId: docs.post.operationId,
                        fence: view.pointer.fence,
                        binding: {
                            bindingVersion: 'stockAccounting/v1',
                            familyId: docs.entity,
                            effect: 'adjustment',
                            assetRole: 'northstar.ledger:role.inventory_asset',
                            // Never read: the act names the other side itself.
                            counterRole: 'northstar.ledger:role.inventory_asset',
                        },
                    }
                    : undefined, hosted, host);
            });
        },
    };
}
