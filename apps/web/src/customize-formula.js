/** UNIVERSAL-CALCULATIONS-2 (b): the target choice for a new value. */
export const NEW_VALUE = '__new_value__';
/** The fields a formula on `target` may read, and the ones it may fill. */
export function formulaFields(target) {
    // PRICE-LIST-ANY-1: an amount in the currency its own record names is a number
    // a formula reads and fills too ("Amount" is quantity times price). The
    // compiler answers for two currencies in one formula.
    const known = new Set(target.fields.map(({ fieldId }) => fieldId));
    const own = [
        ...target.fields,
        ...(target.ratioOperands ?? []).filter(({ fieldId, total }) => !total && !known.has(fieldId)),
    ];
    const picker = [
        ...own.flatMap(({ fieldId, label, valueType }) => valueType.kind === 'decimal' ||
            valueType.kind === 'integer' ||
            valueType.kind === 'date'
            ? [{ fieldId, label, date: valueType.kind === 'date' }]
            : []),
        ...(target.headerFields ?? []).map(({ fieldId, label, relationId, date }) => ({
            fieldId,
            label,
            relationId,
            date: date === true,
        })),
        // UNIVERSAL-CALCULATIONS-2 (b): the record's totals by name, and the
        // numbers of its collections, totalled with sum/count/lowest/highest.
        ...(target.totals ?? []).map(({ fieldId, label }) => ({
            fieldId,
            label,
            total: true,
            date: false,
        })),
        ...(target.collections ?? []).map(({ fieldId, label, relationId, collection }) => ({
            fieldId,
            label,
            relationId,
            collection,
            date: false,
        })),
        // UNIVERSAL-CALCULATIONS-2 (a): [Link].[Field] of a linked record.
        ...(target.linkFields ?? []).map(({ fieldId, label, relationId, link, date }) => ({
            fieldId,
            label,
            relationId,
            link,
            date: date === true,
        })),
    ];
    const fillable = own.flatMap(({ fieldId, label, valueType }) => valueType.kind === 'decimal'
        ? [
            {
                fieldId,
                label,
                precision: valueType.precision,
                scale: valueType.scale,
            },
        ]
        : []);
    return { picker, fillable };
}
