import { aggregateScalarOverNoChildren, BUSINESS_DATE_FIELD_ID, isDerivedStateField, } from '../../canonical-model/src/formula-validation-bindings.js';
import { inspectValidation, UNANSWERED, sameValidationValue, } from '../../canonical-model/src/formula-validation.js';
// The projection stores typed values. Lower each fixture separately to operation
// inputs, preserving explicit nulls and exact decimal and integer strings.
function formulaFixtureOverrides(witness) {
    const inputValues = (values) => Object.fromEntries(Object.entries(values).map(([id, scalar]) => [id, scalar?.value ?? null]));
    return {
        invocation: witness.invocation,
        values: inputValues(witness.values),
        previousValues: inputValues(witness.previousValues ?? {}),
        relatedMoves: witness.relatedMoves ?? {},
        relatedValues: Object.fromEntries(Object.entries(witness.relatedValues ?? {}).map(([id, row]) => [
            id,
            // A stage is never typed in: `relatedMoves` leads there.
            row &&
                inputValues(Object.fromEntries(Object.entries(row).filter(([fieldId]) => !isDerivedStateField(fieldId)))),
        ])),
    };
}
export function lowerFormulaVerificationFixtures(proof) {
    return {
        satisfying: formulaFixtureOverrides(proof.satisfying),
        linked: (proof.linked ?? []).map(formulaFixtureOverrides),
        violating: proof.violating.map((example) => ({
            ...formulaFixtureOverrides(example),
            ruleId: example.ruleId,
            message: example.message,
            refusalCode: example.refusalCode,
        })),
    };
}
function readWitnessOperand(witness, operand, binding) {
    // G13: a witness record has no children, so a total it reads takes its
    // value over none (a count or sum is zero, a min or max absent); the
    // verifier writes exactly such a record, and the runtime computes the same.
    const aggregate = operand.kind === 'field'
        ? binding?.aggregates?.find(({ fieldId }) => fieldId === operand.fieldId)
        : undefined;
    if (aggregate) {
        const scalar = aggregateScalarOverNoChildren(aggregate);
        return scalar ? { status: 'present', scalar } : { status: 'absent' };
    }
    if (operand.kind === 'link') {
        const row = witness.relatedValues?.[operand.relationId];
        return row === undefined
            ? { status: 'refused', code: 'VALIDATION_OPERAND_UNREADABLE' }
            : row === null
                ? { status: 'absent' }
                : { status: 'present', scalar: { kind: 'boolean', value: true } };
    }
    if (operand.kind === 'path') {
        const [relationId] = operand.relationIds;
        const row = relationId && witness.relatedValues?.[relationId];
        if (row === null)
            return { status: 'absent' };
        if (!row || !Object.hasOwn(row, operand.fieldId))
            return { status: 'refused', code: 'VALIDATION_OPERAND_UNREADABLE' };
        const value = row[operand.fieldId];
        if (value)
            return { status: 'present', scalar: value };
        const type = binding?.paths?.find((path) => path.relationId === relationId && path.fieldId === operand.fieldId)?.fieldType;
        return type?.kind === 'boolean' ? UNANSWERED : { status: 'absent' };
    }
    if (operand.fieldId === BUSINESS_DATE_FIELD_ID) {
        return {
            status: 'present',
            scalar: { kind: 'date', value: witness.invocation.businessDate },
        };
    }
    const scalar = witness.values[operand.fieldId];
    if (scalar)
        return { status: 'present', scalar };
    // HIRE-RIGHT-1: an unanswered yes/no is "not yes", as the runtime reads it.
    return binding?.watchedFields[operand.fieldId]?.kind === 'boolean'
        ? UNANSWERED
        : { status: 'absent' };
}
/**
 * FACTS-OF-DATES-1: a rule about links alone is never run by an edit, which
 * changes no link: its own operation is the create and the change of the link.
 */
export const runsOnEdit = (binding) => Object.keys(binding.watchedFields).length > 0;
/** Whether an example that breaks the rule is owed. The stages an example can
 * be brought into may all be the ones a rule wants, so then it may have none. */
export const owesViolation = (binding, kind) => !binding.linkedStageRelationIds && (kind === 'create' || runsOnEdit(binding));
function changesWatchedField(binding, witness) {
    if (witness.invocation.kind === 'create')
        return true;
    if (!witness.previousValues)
        return false;
    return Object.keys(binding.watchedFields).some((fieldId) => !sameValidationValue(witness.previousValues?.[fieldId] ?? null, witness.values[fieldId] ?? null));
}
/**
 * BUILTIN-LINKS-2: whether one synthesized record passes every rule bound to
 * the operation (unknown admits, as the runtime does), read with its own
 * linked records; a prior record of an update example must.
 */
export function satisfiesValidations(invocation, bindings, input) {
    const witness = { ...input, invocation };
    return bindings
        .filter((binding) => binding.rule.boundOperationIds.includes(invocation.operationId))
        .every((binding) => {
        const result = inspectValidation(binding.rule.predicate, (operand) => readWitnessOperand(witness, operand, binding));
        return result.status === 'evaluated' && result.value !== 'false';
    });
}
/** Select exact witnesses from compiler-synthesized, base-valid inputs. */
export function proveJointValidationWitnesses(invocation, bindings, inputs) {
    const applicable = bindings.filter((binding) => binding.rule.boundOperationIds.includes(invocation.operationId));
    let satisfying;
    const violations = new Map();
    for (const input of inputs) {
        const witness = { ...input, invocation };
        const results = applicable.map((binding) => inspectValidation(binding.rule.predicate, (operand) => readWitnessOperand(witness, operand, binding)));
        if (results.some((result) => result.status === 'refused'))
            continue;
        const falseBindings = applicable.filter((_, index) => results[index]?.status === 'evaluated' &&
            results[index].value === 'false');
        if (!satisfying &&
            falseBindings.length === 0 &&
            applicable.every((binding) => (invocation.kind === 'update' && !runsOnEdit(binding)) ||
                changesWatchedField(binding, witness)))
            satisfying = witness;
        const onlyFailure = falseBindings.length === 1 ? falseBindings[0] : undefined;
        if (onlyFailure &&
            !violations.has(onlyFailure.rule.ruleId) &&
            changesWatchedField(onlyFailure, witness)) {
            violations.set(onlyFailure.rule.ruleId, {
                ...witness,
                ruleId: onlyFailure.rule.ruleId,
                refusalCode: 'MODULE_VALIDATION_REFUSED',
                message: onlyFailure.rule.message,
            });
        }
        if (satisfying && violations.size === applicable.length) {
            return {
                status: 'proved',
                satisfying,
                violating: [...violations.values()],
            };
        }
    }
    const missing = applicable
        .filter((binding) => !satisfying ||
        (owesViolation(binding, invocation.kind) &&
            !violations.has(binding.rule.ruleId)))
        .map(({ rule }) => rule.ruleId);
    return satisfying && !missing.length
        ? { status: 'proved', satisfying, violating: [...violations.values()] }
        : { status: 'unproved', ruleIds: missing };
}
