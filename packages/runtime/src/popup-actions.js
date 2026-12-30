import { popupOperationId, } from '../../canonical-model/src/popup-actions.js';
export { CompiledPopupSchema } from '../../canonical-model/src/schemas.js';
import { evaluateRegisteredOperationPrecondition, parsePinnedOperationCatalog, } from './semantic-operation-gateway.js';
export async function availablePopups(view, declarations, record, scope, gateway, 
/**
 * BOOKING-SLOT-UI §3.7 (Finding 5): a condition whose value is a declared
 * read rather than a record field -- a booking slot's live state -- is
 * resolved by the composition's own resolver, read once per record render.
 * Without a resolver, or when it cannot resolve (an unreadable bookings
 * read), the condition fails closed, as before.
 */
resolve, 
/** ROLE-SHARED-2: the actions a tick of the person's role opens, asked by the
 * page of every one of its Tasks alike. */
byTick) {
    if (record.archived)
        return [];
    const operations = parsePinnedOperationCatalog(view.projections.operation.payload);
    const results = await Promise.all(declarations.map(async (p) => {
        const op = operations.find((o) => o.operationId === popupOperationId(p.revision));
        if (!p.task ||
            p.revision.status !== 'active' ||
            !op ||
            op.lifecycle !== 'active' ||
            evaluateRegisteredOperationPrecondition(op.precondition, record.values)
                .outcome !== 'holds')
            return [];
        for (const binding of p.task.steps[0].bindings) {
            if (binding.value.source === 'record' &&
                !['recordId', 'revision'].includes(binding.value.field) &&
                !Object.hasOwn(record.values, binding.value.field))
                return [];
        }
        for (const c of p.task.conditions) {
            let value;
            if (c.value.source === 'record') {
                if (!Object.hasOwn(record.values, c.value.field))
                    return [];
                value = record.values[c.value.field];
            }
            else if (c.value.source === 'booking' && resolve) {
                try {
                    value = resolve(c.value);
                }
                catch {
                    return [];
                }
            }
            else
                return [];
            if (c.operator === 'positive'
                ? typeof value !== 'string' ||
                    !/^(?:[1-9]\d*(?:\.\d+)?|0\.\d*[1-9]\d*)$/u.test(value)
                : c.operator === 'equals'
                    ? value !== c.compare
                    : value === c.compare)
                return [];
        }
        return byTick?.has(p.revision.actionId) ||
            (await gateway
                .previewTaskEligibility(view, [op.operationId], scope)
                .catch(() => 'ineligible')) === 'eligible'
            ? [p]
            : [];
    }));
    return results.flat();
}
