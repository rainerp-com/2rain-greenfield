import { evaluateRegisteredOperationPrecondition } from '../../../packages/runtime/src/semantic-operation-gateway.js';
/** The one field that stops it: with another choice in it alone the rule
 * would hold. None where the rule holds, or where it takes more than one. */
function stoppingField({ precondition, values }, fields) {
    if (!precondition || !values)
        return undefined;
    const holds = (image) => evaluateRegisteredOperationPrecondition(precondition, image).outcome ===
        'holds';
    if (holds(values))
        return undefined;
    const compared = new Set([...JSON.stringify(precondition).matchAll(/"targetId":"([^"]+)"/gu)].map(([, id]) => id));
    const found = [...compared].filter((id) => fields
        .get(id)
        ?.options?.some(({ optionId }) => holds({ ...values, [id]: optionId })));
    return found.length === 1 ? found[0] : undefined;
}
/** `header`: the record a line belongs to, where that is what stops it. */
export function stageStopWords(press, stopped, fields, header) {
    const cannot = `“${press}” cannot be done`;
    const whose = header
        ? `the record this belongs to${header.name ? `, ${header.name},` : ''}`
        : 'this';
    if (header?.archived)
        return `${cannot}: ${whose} is archived. Nothing was changed.`;
    const field = stopped.stageFieldId ?? stoppingField(stopped, fields);
    const value = field && stopped.values?.[field];
    const stage = field &&
        fields.get(field)?.options?.find(({ optionId }) => optionId === value)
            ?.label;
    return stage
        ? `${cannot} while ${whose} is “${stage}”. Nothing was changed.`
        : `${cannot} with ${whose} as it stands now. Nothing was changed.`;
}
