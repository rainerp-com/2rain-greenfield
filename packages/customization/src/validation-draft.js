import { createHash } from 'node:crypto';
import { BUSINESS_DATE_FIELD_ID, } from '../../canonical-model/src/formula-validation-bindings.js';
import { VALIDATION_NODE_VERSION as schemaVersion, } from '../../canonical-model/src/formula-validation.js';
import { factAnchor, whenThenPredicate, whenThenRefusal, whenThenWords, } from './when-then.js';
/** HIRE-RIGHT-1: said wherever an owner's rule reads a yes/no. */
export const UNANSWERED_COUNTS_AS_NO = 'A yes/no that is not answered counts as no.';
export const VALIDATION_COMPARISONS = [
    ['lessThanOrEqual', 'At most'],
    ['lessThan', 'Less than'],
    ['greaterThanOrEqual', 'At least'],
    ['greaterThan', 'Greater than'],
    ['equal', 'Equal to'],
    ['notEqual', 'Different from'],
];
export function literalValidationDraft(target, input) {
    const field = target.fields.find(({ fieldId }) => fieldId === input.fieldId);
    if (!field)
        throw new Error('Choose a field on this record type.');
    const left = {
        schemaVersion,
        kind: 'field',
        fieldId: field.fieldId,
        select: input.check === 'maximumLength' ? 'textLength' : 'value',
    };
    let predicate;
    switch (input.check) {
        case 'required':
            predicate = { schemaVersion, kind: 'required', operand: left };
            break;
        case 'notBeforeToday':
            if (field.valueType.kind !== 'date')
                throw new Error('Choose a date field.');
            predicate = {
                schemaVersion,
                kind: 'comparison',
                left,
                operator: 'greaterThanOrEqual',
                right: {
                    schemaVersion,
                    kind: 'field',
                    fieldId: BUSINESS_DATE_FIELD_ID,
                    select: 'value',
                },
            };
            break;
        case 'minimum':
        case 'maximum':
        case 'maximumLength': {
            const value = input.limit.trim();
            const type = field.valueType;
            let right;
            if (input.check === 'maximumLength') {
                if (type.kind !== 'text')
                    throw new Error('Choose a text field.');
                right = {
                    schemaVersion,
                    kind: 'literal',
                    scalar: { kind: 'integer', value },
                };
            }
            else if (type.kind === 'decimal' || type.kind === 'integer') {
                right = {
                    schemaVersion,
                    kind: 'literal',
                    scalar: type.kind === 'decimal'
                        ? { ...type, value }
                        : { kind: 'integer', value },
                };
            }
            else {
                throw new Error('Choose a number field.');
            }
            predicate = {
                schemaVersion,
                kind: 'comparison',
                operator: input.check === 'minimum' ? 'greaterThanOrEqual' : 'lessThanOrEqual',
                left,
                right,
            };
            break;
        }
        default:
            throw new Error('Choose a validation rule.');
    }
    return validationPatch(target, field.fieldId, input.check.toLowerCase(), input.message, predicate);
}
/** SMALL-GAPS-271: at least one of these fields must be filled in. */
export function oneOfSeveralValidationDraft(target, input) {
    const fieldIds = [...new Set(input.fieldIds)];
    // An unanswered yes/no reads as no, so it is never the one that is missing.
    const known = target.fields.filter(({ valueType }) => valueType.kind !== 'boolean');
    if (fieldIds.length < 2 ||
        fieldIds.some((id) => !known.some(({ fieldId }) => fieldId === id)))
        throw new Error('Choose at least two fields of this record type.');
    // Two rules that begin with the same field are two rules.
    const these = createHash('sha256')
        .update([...fieldIds].sort().join('|'))
        .digest('hex')
        .slice(0, 12);
    const suffix = `atleastone_${these}`;
    return validationPatch(target, fieldIds[0], suffix, input.message, {
        schemaVersion,
        kind: 'any',
        terms: fieldIds.map((fieldId) => ({
            schemaVersion,
            kind: 'required',
            operand: { schemaVersion, kind: 'field', fieldId, select: 'value' },
        })),
    });
}
/** FACTS-OF-DATES-1: "When “For” is “Customer”, “Customer” must be filled in." */
export function whenThenValidationDraft(target, input) {
    const { facts } = target;
    if (!facts)
        throw new Error('Choose a record type of your own.');
    const refused = whenThenRefusal(facts, input.rule, 'save');
    if (refused)
        throw new Error(refused);
    const words = input.message?.trim() || whenThenWords(facts, input.rule);
    if (words.length > 240)
        throw new Error('Write your own shorter sentence: the names are too long for this one.');
    const predicate = whenThenPredicate(facts, input.rule);
    const anchor = factAnchor(input.rule.then);
    const these = createHash('sha256')
        .update(JSON.stringify(predicate))
        .digest('hex')
        .slice(0, 12);
    return {
        ...validationPatch(target, anchor, `when_${these}`, words, predicate),
        whenThen: true,
    };
}
export function fieldComparisonValidationDraft(target, input) {
    const operator = VALIDATION_COMPARISONS.find(([choice]) => choice === input.operator)?.[0];
    if (!operator)
        throw new Error('Choose how to compare the fields.');
    if (!target.fields.some(({ fieldId }) => fieldId === input.fieldId))
        throw new Error('Choose a field on this record type.');
    const right = input.relationId
        ? {
            schemaVersion,
            kind: 'path',
            relationIds: [input.relationId],
            fieldId: input.otherFieldId,
        }
        : {
            schemaVersion,
            kind: 'field',
            fieldId: input.otherFieldId,
            select: 'value',
        };
    const otherField = input.relationId
        ? target.relatedFields?.some(({ relationId, fieldId }) => relationId === input.relationId && fieldId === input.otherFieldId)
        : input.otherFieldId !== input.fieldId &&
            [...target.fields, ...(target.totals ?? [])].some(({ fieldId }) => fieldId === input.otherFieldId);
    if (!otherField)
        throw new Error('Choose another field to compare.');
    const [, relatedName = ''] = input.otherFieldId.split(':field.');
    const [, relationName = ''] = input.relationId?.split(':relation.') ?? [];
    return validationPatch(target, input.fieldId, [operator.toLowerCase(), relationName, relatedName]
        .filter(Boolean)
        .join('_'), input.message, {
        schemaVersion,
        kind: 'comparison',
        left: {
            schemaVersion,
            kind: 'field',
            fieldId: input.fieldId,
            select: 'value',
        },
        right,
        operator,
    });
}
function validationPatch(target, fieldId, idSuffix, message, predicate) {
    const [namespace = '', localField = ''] = fieldId.split(/:(?:field|relation)\./u);
    return {
        kind: 'addValidation',
        rule: {
            kind: 'validationRule',
            schemaVersion,
            ruleId: `${namespace}:rule.custom_${localField}_${idSuffix}`,
            targetId: target.entityId,
            boundOperationIds: [...target.operationIds],
            trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion },
            absence: { kind: 'validationThreeValued', schemaVersion },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message: message.trim(),
            fieldAnchors: [fieldId],
            predicate,
        },
    };
}
