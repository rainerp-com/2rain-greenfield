import { PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION, PREDICATE_LOWERING_PLAN_VERSION, PREDICATE_POSITION_PROFILE_VERSION, PredicateExpressionSchema, QUERY_AGGREGATE_LOWERING_PLAN_VERSION, VersionedPredicateExpressionSchema, canonicalizeAndHash, } from '@north-star/canonical-model';
/**
 * Closed, versioned admission table. Order is semantic: indexed
 * specializations precede their deny-by-default bounded-scan fallbacks.
 */
export const PREDICATE_LOWERING_TABLE = Object.freeze([
    Object.freeze({
        costClass: 'indexedFoldedEquality',
        loweringRowId: 'northstar.predicate-lowering/folded-equality-v1',
        match: 'foldedEqualityWithDeclaredIndex',
        providerProbeId: 'Q1-P1/indexed-folded-equality',
    }),
    Object.freeze({
        costClass: 'tenantBoundedScan',
        loweringRowId: 'northstar.predicate-lowering/tenant-scan-comparison-v1',
        match: 'remainingComparison',
        providerProbeId: 'Q1-P1/tenant-bounded-scan',
    }),
    Object.freeze({
        costClass: 'tenantBoundedScan',
        loweringRowId: 'northstar.predicate-lowering/parameterized-comparison-v1',
        match: 'parameterizedComparison',
        providerProbeId: 'Q1-P3b/parameterized-comparison-tenant-bounded-scan',
    }),
    Object.freeze({
        costClass: 'tenantBoundedScan',
        loweringRowId: 'northstar.query-aggregate-lowering/required-sum-v1',
        match: 'requiredSum',
        providerProbeId: 'Q1-P3b/required-sum-tenant-bounded-scan',
    }),
]);
/**
 * v3 admits additional canonical spellings before their SQL lowering lands.
 * Keep the Q1-P1 lowering surface closed to the already-probed operators and
 * scalar operands while allowing those same shapes to retain v3 node stamps.
 */
export function isPredicateLoweringAdmitted(predicate) {
    return PredicateExpressionSchema.safeParse(predicate).success;
}
export function lowerQueryPredicate(predicate, sourceEntityId, packageRevision, storage) {
    const fields = new Map(packageRevision.fields.map((field) => [field.fieldId, field]));
    const entity = storage.entities.find((candidate) => candidate.entityId === sourceEntityId);
    if (!entity) {
        throw new Error('query predicate source entity has no storage target');
    }
    const root = lowerVersionedNode(predicate, fields, entity, false);
    return Object.freeze({
        costClass: costClassFor(root),
        kind: 'predicateLoweringPlan',
        positionProfileVersion: PREDICATE_POSITION_PROFILE_VERSION,
        predicateDigest: canonicalizeAndHash(predicate).contentHash,
        root,
        schemaVersion: PREDICATE_LOWERING_PLAN_VERSION,
    });
}
export function lowerQueryAggregate(query, packageRevision, storage) {
    const fields = new Map(packageRevision.fields.map((field) => [field.fieldId, field]));
    const entity = storage.entities.find((candidate) => candidate.entityId === query.sourceEntity.targetId);
    if (!entity) {
        throw new Error('aggregate query source entity has no storage target');
    }
    if (!VersionedPredicateExpressionSchema.safeParse(query.filter).success) {
        throw new Error('aggregate query filter is outside the lowering table');
    }
    const root = lowerVersionedNode(query.filter, fields, entity, true);
    const row = PREDICATE_LOWERING_TABLE.find((candidate) => candidate.match === 'requiredSum');
    if (!row)
        throw new Error('aggregate lowering table row is missing');
    const aggregateField = fields.get(query.aggregate.field.targetId);
    if (!aggregateField) {
        throw new Error('aggregate source field has no canonical definition');
    }
    return Object.freeze({
        aggregatePlan: Object.freeze({
            costClass: 'tenantBoundedScan',
            kind: 'queryAggregateLoweringPlan',
            loweringRowId: row.loweringRowId,
            providerProbeId: row.providerProbeId,
            schemaVersion: QUERY_AGGREGATE_LOWERING_PLAN_VERSION,
            sourceFieldType: Object.freeze(structuredClone(aggregateField.fieldType)),
        }),
        filterPlan: Object.freeze({
            costClass: costClassFor(root),
            kind: 'predicateLoweringPlan',
            positionProfileVersion: PREDICATE_POSITION_PROFILE_VERSION,
            predicateDigest: canonicalizeAndHash(query.filter).contentHash,
            root,
            schemaVersion: PARAMETERIZED_PREDICATE_LOWERING_PLAN_VERSION,
        }),
    });
}
function lowerVersionedNode(predicate, fields, entity, parameterized) {
    switch (predicate.kind) {
        case 'booleanPredicate':
            return Object.freeze({ kind: predicate.kind, value: predicate.value });
        case 'fieldComparisonPredicate': {
            const field = fields.get(predicate.field.targetId);
            const column = entity.columns.find((candidate) => candidate.canonicalFieldId === predicate.field.targetId);
            if (!field || !column) {
                throw new Error('query predicate field has no storage column');
            }
            const comparisonMode = field.fieldType.kind === 'textFieldType' &&
                field.collation === 'unicodeCaseInsensitive'
                ? 'unicodeCaseFold'
                : 'binary';
            const indexedFoldedEquality = predicate.operator === 'equals' &&
                comparisonMode === 'unicodeCaseFold' &&
                hasFoldedEqualityIndex(entity, column.physicalName, field.fieldId);
            const parameterizedComparison = parameterized &&
                (predicate.value.kind === 'queryParameterReference' ||
                    predicate.operator === 'greaterThanOrEqual' ||
                    predicate.operator === 'lessThanOrEqual');
            const row = PREDICATE_LOWERING_TABLE[indexedFoldedEquality ? 0 : parameterizedComparison ? 2 : 1];
            return Object.freeze({
                comparisonMode,
                costClass: row.costClass,
                fieldId: field.fieldId,
                kind: predicate.kind,
                loweringRowId: row.loweringRowId,
                operator: predicate.operator,
                ...(parameterized
                    ? {
                        sourceFieldType: Object.freeze(structuredClone(field.fieldType)),
                    }
                    : {}),
                value: Object.freeze(structuredClone(predicate.value)),
            });
        }
        case 'notPredicate':
            return Object.freeze({
                kind: predicate.kind,
                term: lowerVersionedNode(predicate.term, fields, entity, parameterized),
            });
        case 'allPredicate':
        case 'anyPredicate':
            return Object.freeze({
                kind: predicate.kind,
                terms: Object.freeze(predicate.terms.map((term) => lowerVersionedNode(term, fields, entity, parameterized))),
            });
    }
}
function hasFoldedEqualityIndex(entity, sourceColumn, fieldId) {
    const folded = entity.foldedColumns.find((candidate) => candidate.canonicalFieldId === fieldId);
    if (!folded || folded.sourceColumn !== sourceColumn)
        return false;
    return entity.indexes.some((index) => (index.indexKind === 'foldedAccess' &&
        index.columnNames.includes(folded.physicalName)) ||
        (index.indexKind === 'caseInsensitiveUnique' &&
            index.columnNames.includes(sourceColumn)));
}
function costClassFor(root) {
    return root.kind === 'fieldComparisonPredicate' &&
        root.costClass === 'indexedFoldedEquality'
        ? 'indexedFoldedEquality'
        : 'tenantBoundedScan';
}
