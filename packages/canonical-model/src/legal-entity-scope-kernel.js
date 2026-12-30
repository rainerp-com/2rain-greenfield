export const LEGAL_ENTITY_SCOPE_PROFILE_VERSION = 'northstar.query-legal-entity-scope-profile/v1';
export const LEGAL_ENTITY_SCOPE_KERNEL_RECEIPT_VERSION = 'northstar.query-legal-entity-scope-kernel-receipt/v1';
/**
 * The wire contract for the v4 legal-entity query operand. Every clause is a
 * refusal rather than a repair: an operand this kernel cannot read never
 * becomes a narrower scope, a wider scope, or tenant-wide execution.
 */
export const LEGAL_ENTITY_SCOPE_CONTRACT_V1 = Object.freeze({
    admittedCardinalities: Object.freeze(['exactlyOne', 'nonEmptySet']),
    duplicateMembers: 'rejected',
    emptySelection: 'rejected',
    maximumMembers: 64,
    // Lowercase only. A case-insensitive reader would admit two spellings of one
    // entity, and the duplicate rule would then pass a two-member set that names
    // one company — the same class of wrong answer this operand exists to stop.
    memberForm: 'lowercaseCanonicalUuid',
    omittedSelection: 'rejected',
    resultOrdering: 'ascendingCodeUnit',
    schemaVersion: LEGAL_ENTITY_SCOPE_PROFILE_VERSION,
    scalarForm: 'exactlyOneOnly',
    setForm: 'nonEmptySetOnly',
});
const lowercaseUuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/**
 * Pure reference evaluator for the v4 legal-entity operand, in the same class
 * as `inspectPredicateForExecution` and `evaluateQueryAggregateSemantics`: one
 * authority for what a selection means, which every execution target proves
 * parity against instead of re-deciding. It authorizes nothing — issuing a
 * capability from an accepted receipt is the runtime's separate decision.
 */
export function evaluateLegalEntityScopeSelection(value) {
    if (!isRecord(value) ||
        !hasExactKeys(value, ['cardinality', 'profileVersion', 'selection'])) {
        return rejected('invalid-request-shape');
    }
    if (value.profileVersion !== LEGAL_ENTITY_SCOPE_PROFILE_VERSION) {
        return rejected('unsupported-profile-version');
    }
    const cardinality = value.cardinality;
    if (cardinality !== 'exactlyOne' && cardinality !== 'nonEmptySet') {
        return rejected('unsupported-cardinality');
    }
    const { selection } = value;
    // Omission is never "all". It is not even a narrower scope; it is a refusal.
    if (selection === undefined || selection === null) {
        return rejected('selection-omitted');
    }
    if (cardinality === 'exactlyOne') {
        if (Array.isArray(selection)) {
            return rejected('set-selection-for-exactly-one');
        }
        if (!isAdmittedMember(selection))
            return rejected('invalid-member');
        return accepted(cardinality, [selection]);
    }
    if (!Array.isArray(selection)) {
        return rejected('scalar-selection-for-non-empty-set');
    }
    if (selection.length === 0)
        return rejected('empty-selection');
    if (selection.length > LEGAL_ENTITY_SCOPE_CONTRACT_V1.maximumMembers) {
        return rejected('selection-limit-exceeded');
    }
    const seen = new Set();
    for (const member of selection) {
        if (!isAdmittedMember(member))
            return rejected('invalid-member');
        // Collapsing a duplicate would silently rewrite the caller's request into
        // a different one; refusing keeps the asked question and the answered
        // question identical.
        if (seen.has(member))
            return rejected('duplicate-member');
        seen.add(member);
    }
    return accepted(cardinality, [...seen]);
}
function isAdmittedMember(value) {
    return typeof value === 'string' && lowercaseUuidPattern.test(value);
}
function accepted(cardinality, members) {
    return Object.freeze({
        cardinality,
        kind: 'legalEntityScopeSelectionReceipt',
        members: Object.freeze([...members].sort(compareCodeUnits)),
        outcome: 'accepted',
        schemaVersion: LEGAL_ENTITY_SCOPE_KERNEL_RECEIPT_VERSION,
    });
}
function compareCodeUnits(left, right) {
    return left < right ? -1 : left > right ? 1 : 0;
}
function rejected(reason) {
    return Object.freeze({
        kind: 'legalEntityScopeSelectionReceipt',
        outcome: 'rejected',
        reason,
        schemaVersion: LEGAL_ENTITY_SCOPE_KERNEL_RECEIPT_VERSION,
    });
}
function hasExactKeys(value, expected) {
    const actual = Object.keys(value).sort();
    const sortedExpected = [...expected].sort();
    return (actual.length === expected.length &&
        actual.every((key, index) => key === sortedExpected[index]));
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
