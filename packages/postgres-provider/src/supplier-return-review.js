import { laterCostStays } from '../../canonical-model/src/stock-cost.js';
import { registeredSemanticQueryFromPinnedView, SEMANTIC_QUERY_REQUEST_VERSION, SemanticQueryPolicyDeniedError, } from '../../runtime/src/semantic-query-gateway.js';
import { requireSharedListResult, SHARED_LIST_QUERY_VERSION, } from '../../runtime/src/list-behavior/index.js';
import { SUPPLIER_RETURN_CAPABILITY_ID } from './goods-receipt.js';
import { itemValueQuery, unstatedByReturn, } from './inventory-valuation-read-model.js';
/** The sentence for one item the return leaves without a value. */
export function unstatedReturnSentence({ name, currency, leaving, held, }) {
    const figures = currency
        ? `these goods leave at ${currency} ${leaving}, the cost they were received at, while the stock on hand is valued at ${currency} ${held}`
        : `${leaving} received without a cost go back, while only ${held} on hand are without a cost`;
    return `${name}: ${figures}. After this return the value of this item can no longer be stated: it reads "Unstated", and later stock slips of it get no cost.`;
}
/**
 * SUPPLIER-RETURN-1: the review before goods go back to the supplier. The
 * person types how many go back; the line is written as a minus, as a
 * correction or reversal is, so no list or total counts it as goods in. And
 * a return that would leave an item without a value says so, with both
 * figures, before it is confirmed. It never refuses for that.
 */
export function supplierReturnReview(pool, gateway) {
    const returns = (view, operationId) => {
        const payload = view.projections.operation.payload;
        return (payload?.operations?.find((op) => op.operationId === operationId)?.effect
            ?.capability?.targetId === SUPPLIER_RETURN_CAPABILITY_ID);
    };
    const notice = async (view, company, lines) => {
        try {
            const found = await unstatedByReturn(pool, view, gateway, company, lines);
            return (found
                .map((one) => 'later' in one
                ? `${one.name}: after this return ${laterCostStays(one.later, one.units)}.`
                : unstatedReturnSentence(one))
                .join(' ') || undefined);
        }
        catch (error) {
            return error instanceof SemanticQueryPolicyDeniedError
                ? 'You may not read stock values, so this page cannot say whether this return leaves a product without a value.'
                : 'Whether this return leaves a product without a value could not be checked just now.';
        }
    };
    return {
        suggestions: () => Promise.resolve(null),
        async review(view, action, _recordId, _inputs, context) {
            const post = action.steps.find((step) => returns(view, step.operation.targetId));
            if (!post)
                return null;
            const ns = post.operation.targetId.split(':')[0];
            // The step that writes a line: the one that binds a line's quantity.
            const value = (step, local) => step.bindings.find((binding) => binding.path[0] === 'values' &&
                binding.path[1] === `${ns}:field.goods_receipt_line_${local}`)?.value;
            const line = action.steps.find((step) => value(step, 'quantity'));
            const bound = (local) => line && value(line, local);
            const input = bound('quantity')?.inputId;
            if (!context?.company || !context.rows.length || !input)
                return {
                    kind: 'refused',
                    message: 'The lines to send back could not be reviewed. Try again.',
                };
            const rowInputs = {};
            const lines = [];
            for (const row of context.rows) {
                const stated = (local) => {
                    const field = bound(local)?.field;
                    return field === undefined ? '' : String(row.values[field] ?? '');
                };
                const quantity = row.inputs[input] ?? '';
                rowInputs[row.rowId] = { [input]: `-${quantity}` };
                lines.push({
                    item: stated('item_id'),
                    unit: stated('unit_id'),
                    movement: stated('reversal_of_movement_id'),
                    quantity,
                });
            }
            const said = await notice(view, context.company, lines);
            return {
                kind: 'reviewed',
                inputs: {},
                shown: {},
                rowInputs,
                ...(said ? { notice: said } : {}),
            };
        },
        /** The same notice for a drafted return posted from its own page. */
        async operationNotice(view, operationId, recordId, company) {
            if (!returns(view, operationId))
                return undefined;
            const ns = operationId.split(':')[0];
            // The receipt line list the value page itself reads.
            const list = itemValueQuery(view)?.readModel?.queries['goods_receipt_line']
                ?.targetId;
            if (!list)
                return undefined;
            const query = registeredSemanticQueryFromPinnedView(view, list);
            const records = [];
            try {
                if (!query?.legalEntityScope)
                    throw new Error('No receipt line list');
                let cursor = null;
                do {
                    const page = requireSharedListResult(await gateway.invoke(view, {
                        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: query.queryId,
                        arguments: {
                            includeArchived: false,
                            [query.legalEntityScope.operand.parameterId]: company,
                            list: {
                                schemaVersion: SHARED_LIST_QUERY_VERSION,
                                cursor,
                                matchMode: 'substring',
                                pageSize: 100,
                                search: '',
                                sort: [],
                                relationLabels: [],
                                parentScope: {
                                    relationId: `${ns}:relation.goods_receipt_line_receipt`,
                                    recordId,
                                },
                            },
                        },
                    }));
                    records.push(...page.records);
                    cursor = page.listCoverage.nextCursor;
                } while (cursor !== null);
            }
            catch {
                return 'Whether this return leaves a product without a value could not be checked just now.';
            }
            const lines = records.flatMap(({ values }) => {
                const value = (local) => String(values[`${ns}:field.goods_receipt_line_${local}`] ?? '');
                const quantity = value('quantity');
                // Anything but a minus naming its movement is refused at the post.
                return quantity.startsWith('-') && value('reversal_of_movement_id')
                    ? [
                        {
                            item: value('item_id'),
                            unit: value('unit_id'),
                            movement: value('reversal_of_movement_id'),
                            quantity: quantity.slice(1),
                        },
                    ]
                    : [];
            });
            return lines.length ? notice(view, company, lines) : undefined;
        },
    };
}
