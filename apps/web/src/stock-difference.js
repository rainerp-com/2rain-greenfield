import { postsStockDifference } from '../../../packages/canonical-model/src/stock-difference.js';
import { parsePinnedOperationCatalog, } from '../../../packages/runtime/src/semantic-operation-gateway.js';
export const postsStock = (entityId) => /:entity\.(?:inventory_transaction|stock_count)$/u.test(entityId);
/** Not a canonical ID, so no declared input can carry it. */
const COST = 'found-cost.';
export const asksOnlyFoundCosts = (action) => action.inputs.every(({ inputId }) => inputId.startsWith(COST));
/** What was typed, by line. */
export const foundCostAnswers = (inputs) => Object.fromEntries(Object.entries(inputs).flatMap(([id, value]) => id.startsWith(COST) ? [[id.slice(COST.length), value]] : []));
/** The Post step with a box for each cost it needs, or null. */
export async function offerFoundCosts(view, gateway, action, company, record) {
    const [step, ...others] = action.steps;
    if (!step || others.length || action.inputs.length || action.rows || !company)
        return null;
    const operation = parsePinnedOperationCatalog(view.projections.operation.payload).find((candidate) => candidate.operationId === step.operation.targetId);
    if (!operation || !postsStockDifference(operation))
        return null;
    const preview = await gateway
        .previewTaskStep(view, operation.operationId, {
        recordId: record.recordId,
        expectedRevision: record.revision,
        company,
    })
        // The review asks again and says why it could not be worked out.
        .catch(() => null);
    if (preview?.kind !== 'refused' || !preview.asks?.length)
        return null;
    return {
        action: {
            ...action,
            inputs: preview.asks.map(({ id, label }, index) => ({
                inputId: `${COST}${id}`,
                label,
                type: 'text',
                required: false,
                orderKey: (index + 1) * 10,
            })),
        },
        inputs: {},
    };
}
/** A refusal the stock engine wrote for the person who pressed. */
export function stockDifferenceRefusal(failure) {
    if (!(failure instanceof Error) ||
        failure.name !== 'InventoryPostingError' ||
        !('details' in failure))
        return null;
    const { sentence } = (failure.details ?? {});
    return typeof sentence === 'string' ? sentence : null;
}
