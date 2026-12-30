import { decimalDisplayCoefficient, decimalDisplayText, evaluateDisplayArithmetic, } from '../../canonical-model/src/calculated-display.js';
import { parseCalculatedDisplayProjection, } from '../../canonical-model/src/calculated-display-projection.js';
import { guardedFieldIds } from './agreed-prices.js';
const byProjection = new WeakMap();
export function calculatedDisplaysForQuery(view, queryId) {
    const payload = view.projections.formulaRule?.payload;
    if (typeof payload !== 'object' ||
        payload === null ||
        !Object.hasOwn(payload, 'calculatedFields'))
        return [];
    let index = byProjection.get(payload);
    if (!index) {
        const byQuery = new Map();
        for (const entry of parseCalculatedDisplayProjection(payload)) {
            for (const query of new Set(entry.readSinks.map(({ queryId }) => queryId))) {
                const fields = byQuery.get(query) ?? [];
                fields.push(entry);
                byQuery.set(query, fields);
            }
        }
        index = byQuery;
        byProjection.set(payload, index);
    }
    return index.get(queryId) ?? [];
}
export class CalculatedDisplayReadError extends Error {
    code = 'CALCULATED_DISPLAY_INPUT_INVALID';
}
export function withCalculatedDisplay(view, definition, record) {
    const fields = calculatedDisplaysForQuery(view, definition.queryId);
    if (!fields.length)
        return record;
    const selected = new Set(definition.selections.map(({ fieldId }) => fieldId));
    const read = (binding) => {
        const { operand, valueType } = binding;
        if (operand.kind === 'field' &&
            (!selected.has(operand.fieldId) ||
                !Object.hasOwn(record.values, operand.fieldId))) {
            throw new CalculatedDisplayReadError('A field used in a calculation is outside the authorized read.');
        }
        const value = operand.kind === 'field' ? record.values[operand.fieldId] : operand.value;
        if (value === null || value === undefined)
            return null;
        const decimal = typeof value === 'number' && Number.isSafeInteger(value)
            ? String(value)
            : value;
        const coefficient = typeof decimal === 'string'
            ? decimalDisplayCoefficient(decimal, valueType)
            : null;
        if (coefficient === null)
            throw new CalculatedDisplayReadError('A field used in a calculation has an invalid exact decimal value.');
        return coefficient;
    };
    // COST-HIDDEN-1: the gateway took a cost this one is worked out from out of
    // the query, so it is not worked out; the answer names it as withheld.
    const costs = guardedFieldIds(view);
    const takenOut = ({ operand }) => operand.kind === 'field' &&
        costs.has(operand.fieldId) &&
        !selected.has(operand.fieldId);
    const values = { ...record.values };
    for (const { declaration, left, right, readSinks } of fields) {
        if (takenOut(left) || takenOut(right))
            continue;
        if (declaration.entityId !== record.entityId ||
            !readSinks.some(({ queryId, permissionId }) => queryId === definition.queryId &&
                permissionId === definition.permissionId)) {
            throw new CalculatedDisplayReadError('A calculated field is outside the authorized read.');
        }
        const a = read(left);
        const b = read(right);
        values[declaration.fieldId] =
            a === null || b === null
                ? null
                : decimalDisplayText(evaluateDisplayArithmetic(declaration.expression.operator, a, left.valueType.scale, b, right.valueType.scale), declaration.resultType.scale);
    }
    return Object.freeze({ ...record, values: Object.freeze(values) });
}
