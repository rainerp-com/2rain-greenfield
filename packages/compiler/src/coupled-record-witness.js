import { quantityEntries, quantityOutputs, } from '../../canonical-model/src/quantity-entry.js';
/** All domain decisions, including the shape of the negative examples, are
 * made here. The verifier only arranges named records and compares observations. */
export function coupledRecordWitness(b) {
    const u = b.unit, c = b.conversion, o = b.owner;
    const unit = (alias, fixed) => ({
        entityId: u.entityId,
        alias,
        values: { [u.placesId]: '0', ...(fixed ? { [u.codeId]: fixed } : {}) },
        relations: {},
        ...(fixed ? { shared: JSON.stringify([u.entityId, u.codeId, fixed]) } : {}),
    });
    const base = unit('a', b.fixed?.code);
    const alt = unit('b');
    const baseCode = { alias: base.alias, fieldId: u.codeId };
    const altCode = { alias: alt.alias, fieldId: u.codeId };
    const owner = o
        ? [
            {
                entityId: o.entityId,
                alias: 'c',
                values: { [o.baseCodeId]: baseCode },
                relations: {},
            },
        ]
        : [];
    const relations = o ? { [o.relationId]: 'c' } : {};
    const baseInput = {
        values: { [b.fieldId]: '3' },
        relations,
        omit: [b.enteredFieldId, b.enteredCodeId],
    };
    const entered = {
        values: { [b.enteredFieldId]: '2', [b.enteredCodeId]: altCode },
        relations,
        omit: [b.fieldId],
    };
    return {
        observedFields: [
            b.fieldId,
            b.enteredFieldId,
            b.enteredCodeId,
            ...quantityOutputs(b),
        ],
        defaults: [
            { entityId: b.entityId, arrange: [base, ...owner], input: baseInput },
            ...(o
                ? [
                    {
                        entityId: o.entityId,
                        arrange: [base],
                        input: { values: { [o.baseCodeId]: baseCode }, relations: {} },
                    },
                ]
                : []),
            {
                entityId: u.entityId,
                arrange: [],
                input: { values: { [u.placesId]: '0' }, relations: {} },
            },
            {
                entityId: c.entityId,
                arrange: [],
                input: {
                    values: { [c.numeratorId]: '3', [c.denominatorId]: '2' },
                    relations: {},
                },
            },
        ],
        prerequisites: [base, alt, ...owner],
        prerequisite: {
            alias: 'd',
            entityId: c.entityId,
            values: { [c.numeratorId]: '3', [c.denominatorId]: '2' },
            relations: {
                [c.fromRelationId]: alt.alias,
                [c.toRelationId]: base.alias,
                ...(c.ownerRelationId ? { [c.ownerRelationId]: 'c' } : {}),
            },
        },
        entered,
        base: baseInput,
        invalid: {
            ...entered,
            values: { ...entered.values, [b.enteredFieldId]: '1' },
        },
        clear: {
            values: {
                [b.enteredFieldId]: null,
                [b.enteredCodeId]: null,
                [b.fieldId]: '3',
            },
            relations: {},
        },
        expected: {
            [b.enteredFieldId]: '2',
            [b.enteredCodeId]: altCode,
            [b.baseCodeId]: baseCode,
            [b.evidence.numerator]: '3',
            [b.evidence.denominator]: '2',
            [b.evidence.direction]: 'direct',
        },
        product: { fieldId: b.fieldId, operands: ['2', '3', '2'] },
        missingCode: 'UNIT_CONVERSION_UNAVAILABLE',
        invalidCode: 'UNIT_CONVERSION_NOT_EXACT',
    };
}
export function coupledScenarios(revision) {
    return quantityEntries(revision).map((b) => ({
        entityId: b.entityId,
        subjectId: b.fieldId,
        kind: 'coupledRecord',
        probePolarity: 'positiveAndNegative',
        provider: 'realPostgresql',
        witness: coupledRecordWitness(b),
    }));
}
/** Older artifacts lack source bytes. A coupled operation still needs its source witness. */
export function hasCoupledOperation(payload) {
    const ops = payload?.operations;
    return (Array.isArray(ops) &&
        ops.some((op) => op.inputContract && Object.hasOwn(op.inputContract, 'quantityEntries')));
}
