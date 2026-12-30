import { SUPPORTED_LANGUAGE_VERSIONS, STRUCTURAL_LIMITS_V0, } from './constants.js';
import { CanonicalReferenceSchema, VersionedCanonicalScalarSchema, } from './schemas.js';
export const PREDICATE_KERNEL_RECEIPT_VERSION = 'northstar.predicate-kernel-receipt/v1';
export const PREDICATE_POSITION_PROFILE_VERSION = 'northstar.predicate-position-profile/v1';
export const PREDICATE_LOWERING_PLAN_VERSION = 'northstar.predicate-lowering-plan/postgres-row-v1';
export const PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION = 'northstar.predicate-lowering-plan/postgres-parameterized-v1';
export const QUERY_AGGREGATE_LOWERING_PLAN_VERSION = 'northstar.query-aggregate-lowering-plan/postgres-v1';
/**
 * F1 is deliberately explicit per binding position. The comparison rule is
 * shared, while each position owns the meaning of a total `false` result.
 */
export const PREDICATE_POSITION_PROFILES = Object.freeze({
    derivation: profile('derivation', 'derive-false'),
    guard: profile('guard', 'disable-guarded-path'),
    operationPrecondition: profile('operationPrecondition', 'reject-operation'),
    queryFilter: profile('queryFilter', 'exclude-row'),
    validation: profile('validation', 'reject-value'),
    visibilityCondition: profile('visibilityCondition', 'hide-content'),
});
/**
 * The strict wire-shaped kernel entry point. With one argument it preserves the
 * v0 runtime fence and admits only exact literal `true`. With an evaluation
 * request it executes the version-dispatched structural algebra while leaving
 * present scalar comparison to the selected target. Neither mode trusts current
 * authoring types as proof that pinned wire JSON is safe.
 */
export const inspectPredicateForExecution = (value, evaluation) => {
    if (evaluation !== undefined) {
        const parsed = parsePredicate(value, 1);
        if (parsed.outcome === 'rejected')
            return parsed;
        return evaluatePredicate(parsed.predicate, evaluation);
    }
    if (!isRecord(value)) {
        return rejected(null, 'invalid-node-shape');
    }
    const nodeSchemaVersion = typeof value.schemaVersion === 'string' ? value.schemaVersion : null;
    if (value.kind !== 'booleanPredicate') {
        return rejected(nodeSchemaVersion, 'unsupported-node-kind');
    }
    if (!hasExactKeys(value, ['kind', 'schemaVersion', 'value'])) {
        return rejected(nodeSchemaVersion, 'invalid-node-shape');
    }
    // Derived from the supported list rather than enumerated. An enumeration
    // here goes stale on every cut and fails OPEN in the direction that matters
    // least visibly: the node is merely "unsupported", so an operation whose
    // precondition is the DEFAULT `true` is declined as
    // `operation-precondition-unsupported` and every create in the release stops
    // -- which is how a v5 cut was caught. The admitted set is still closed; it
    // is now closed over the same list the schemas are.
    const version = supportedNodeVersion(value.schemaVersion);
    return version === null
        ? rejected(nodeSchemaVersion, 'unsupported-node-version')
        : inspectLiteralForVersion(value, version);
};
/**
 * Structural admission without evaluation.
 *
 * A caller that will evaluate a predicate LATER, against a record image it does
 * not hold yet, still has to refuse an unreadable predicate BEFORE anything
 * runs. That is this entry point: it answers "is this a predicate this platform
 * can execute at all", and nothing about whether it holds.
 *
 * It is deliberately NOT a third truth value. `admitted` is not `accepted` —
 * `accepted` means the v0 literal-`true` fence was satisfied and no evaluation
 * is owed. Every existing caller tests `outcome !== 'accepted'` and therefore
 * treats an admitted receipt as a refusal, which is the fail-closed direction:
 * opening the fence requires opting in, and forgetting to opt in refuses.
 */
export function admitPredicateForExecution(value, bindingPosition) {
    const parsed = parsePredicate(value, 1);
    if (parsed.outcome === 'rejected')
        return parsed;
    if (!Object.hasOwn(PREDICATE_POSITION_PROFILES, bindingPosition)) {
        return rejected(parsed.predicate.schemaVersion, 'invalid-binding-position');
    }
    const profile = PREDICATE_POSITION_PROFILES[bindingPosition];
    return Object.freeze({
        kind: 'predicateKernelReceipt',
        outcome: 'admitted',
        position: profile.position,
        positionProfileVersion: profile.schemaVersion,
        reason: 'parsed-expression',
        schemaVersion: PREDICATE_KERNEL_RECEIPT_VERSION,
    });
}
function parsePredicate(value, depth) {
    if (depth > STRUCTURAL_LIMITS_V0.maximumExpressionDepth) {
        return rejected(nodeVersion(value), 'expression-depth-exceeded');
    }
    if (!isRecord(value))
        return rejected(null, 'invalid-node-shape');
    const version = supportedNodeVersion(value.schemaVersion);
    if (version === null) {
        return rejected(nodeVersion(value), 'unsupported-node-version');
    }
    switch (value.kind) {
        case 'booleanPredicate':
            if (!hasExactKeys(value, ['kind', 'schemaVersion', 'value']) ||
                typeof value.value !== 'boolean') {
                return rejected(version, 'invalid-node-shape');
            }
            return parsed(Object.freeze({
                kind: 'booleanPredicate',
                schemaVersion: version,
                value: value.value,
            }));
        case 'fieldComparisonPredicate': {
            if (!hasExactKeys(value, [
                'field',
                'kind',
                'operator',
                'schemaVersion',
                'value',
            ]) ||
                !isComparisonOperator(value.operator)) {
                return rejected(version, 'invalid-node-shape');
            }
            const field = CanonicalReferenceSchema.safeParse(value.field);
            const scalar = VersionedCanonicalScalarSchema.safeParse(value.value);
            if (!field.success ||
                field.data.kind !== 'fieldReference' ||
                !scalar.success) {
                return rejected(version, 'invalid-node-shape');
            }
            return parsed(Object.freeze({
                field: Object.freeze(field.data),
                kind: 'fieldComparisonPredicate',
                operator: value.operator,
                schemaVersion: version,
                value: Object.freeze(scalar.data),
            }));
        }
        case 'notPredicate': {
            if (!hasExactKeys(value, ['kind', 'schemaVersion', 'term'])) {
                return rejected(version, 'invalid-node-shape');
            }
            const term = parsePredicate(value.term, depth + 1);
            if (term.outcome === 'rejected')
                return term;
            return parsed(Object.freeze({
                kind: 'notPredicate',
                schemaVersion: version,
                term: term.predicate,
            }));
        }
        case 'allPredicate':
        case 'anyPredicate': {
            if (!hasExactKeys(value, ['kind', 'schemaVersion', 'terms']) ||
                !Array.isArray(value.terms)) {
                return rejected(version, 'invalid-node-shape');
            }
            const terms = [];
            for (const candidate of value.terms) {
                const term = parsePredicate(candidate, depth + 1);
                if (term.outcome === 'rejected')
                    return term;
                terms.push(term.predicate);
            }
            return parsed(Object.freeze({
                kind: value.kind,
                schemaVersion: version,
                terms: Object.freeze(terms),
            }));
        }
        default:
            return rejected(version, 'unsupported-node-kind');
    }
}
function evaluatePredicate(predicate, evaluation) {
    if (!Object.hasOwn(PREDICATE_POSITION_PROFILES, evaluation.bindingPosition)) {
        return rejected(predicate.schemaVersion, 'invalid-binding-position');
    }
    const profile = PREDICATE_POSITION_PROFILES[evaluation.bindingPosition];
    const result = evaluateNode(predicate, evaluation.resolveComparison);
    if (result === null) {
        return rejected(predicate.schemaVersion, 'invalid-comparison-resolution');
    }
    return Object.freeze({
        falseDisposition: profile.falseDisposition,
        kind: 'predicateKernelReceipt',
        outcome: 'evaluated',
        position: profile.position,
        positionProfileVersion: profile.schemaVersion,
        reason: 'evaluated-expression',
        result,
        schemaVersion: PREDICATE_KERNEL_RECEIPT_VERSION,
    });
}
function evaluateNode(predicate, resolveComparison) {
    switch (predicate.kind) {
        case 'booleanPredicate':
            return predicate.value;
        case 'fieldComparisonPredicate': {
            let resolution;
            try {
                resolution = resolveComparison(predicate);
            }
            catch {
                return null;
            }
            if (!isComparisonResolution(resolution))
                return null;
            return resolution.presence === 'absent' ? false : resolution.result;
        }
        case 'notPredicate': {
            const result = evaluateNode(predicate.term, resolveComparison);
            return result === null ? null : !result;
        }
        case 'allPredicate':
        case 'anyPredicate': {
            // Evaluate every term: canonical term ordering may not conceal errors or
            // side effects behind short-circuit behavior.
            const results = predicate.terms.map((term) => evaluateNode(term, resolveComparison));
            if (results.some((result) => result === null))
                return null;
            return predicate.kind === 'allPredicate'
                ? results.every((result) => result === true)
                : results.some((result) => result === true);
        }
    }
}
function parsed(predicate) {
    return Object.freeze({ outcome: 'parsed', predicate });
}
function supportedNodeVersion(value) {
    return (SUPPORTED_LANGUAGE_VERSIONS.find((candidate) => candidate === value) ?? null);
}
function nodeVersion(value) {
    return isRecord(value) && typeof value.schemaVersion === 'string'
        ? value.schemaVersion
        : null;
}
function isComparisonOperator(value) {
    return (value === 'equals' ||
        value === 'notEquals' ||
        value === 'lessThan' ||
        value === 'greaterThan');
}
function isComparisonResolution(value) {
    if (!isRecord(value))
        return false;
    if (value.presence === 'absent') {
        return hasExactKeys(value, ['presence']);
    }
    return (value.presence === 'present' &&
        typeof value.result === 'boolean' &&
        hasExactKeys(value, ['presence', 'result']));
}
function profile(position, falseDisposition) {
    return Object.freeze({
        absentComparison: 'false',
        errorBehavior: 'reject-expression',
        falseDisposition,
        position,
        resultType: 'boolean',
        schemaVersion: PREDICATE_POSITION_PROFILE_VERSION,
    });
}
function inspectLiteralForVersion(value, schemaVersion) {
    if (value.value !== true) {
        return rejected(schemaVersion, 'unsupported-literal');
    }
    return Object.freeze({
        kind: 'predicateKernelReceipt',
        outcome: 'accepted',
        predicate: Object.freeze({
            kind: 'booleanPredicate',
            schemaVersion,
            value: true,
        }),
        reason: 'literal-true',
        schemaVersion: PREDICATE_KERNEL_RECEIPT_VERSION,
    });
}
function rejected(nodeSchemaVersion, reason) {
    return Object.freeze({
        kind: 'predicateKernelReceipt',
        nodeSchemaVersion,
        outcome: 'rejected',
        reason,
        schemaVersion: PREDICATE_KERNEL_RECEIPT_VERSION,
    });
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function hasExactKeys(value, expected) {
    const actual = Object.keys(value).sort();
    return (actual.length === expected.length &&
        [...expected].sort().every((key, index) => actual[index] === key));
}
/**
 * BOOKING-SLOT-UI-3: the shape of a state limit, read where every other
 * predicate dispatch lives. `null` for the literal `true`; `{fieldId, values}`
 * for an any-of (one term or more) of `equals` comparisons of one field with
 * distinct text values; `undefined` for any other shape.
 */
export function anyOfTextEqualities(predicate) {
    const node = (value) => typeof value === 'object' && value !== null && !Array.isArray(value)
        ? value
        : undefined;
    const root = node(predicate);
    if (!root)
        return undefined;
    if (root.kind === 'booleanPredicate')
        return root.value === true ? null : undefined;
    if (root.kind !== 'anyPredicate' ||
        !Array.isArray(root.terms) ||
        root.terms.length === 0)
        return undefined;
    let fieldId;
    const values = [];
    for (const raw of root.terms) {
        const term = node(raw);
        const field = node(term?.field);
        const value = node(term?.value);
        if (term?.kind !== 'fieldComparisonPredicate' ||
            term.operator !== 'equals' ||
            field?.kind !== 'fieldReference' ||
            typeof field.targetId !== 'string' ||
            value?.kind !== 'textValue' ||
            typeof value.value !== 'string' ||
            (fieldId !== undefined && fieldId !== field.targetId))
            return undefined;
        fieldId = field.targetId;
        values.push(value.value);
    }
    if (fieldId === undefined || new Set(values).size !== values.length)
        return undefined;
    return { fieldId, values };
}
