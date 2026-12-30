import { canonicalize } from './canonicalize.js';
export const PROGRESS_QUERY_READER = 18;
export const PROGRESS_REMAINING_CAPABILITY = 'northstar.progress:capability.remaining';
const object = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
function readers(catalog) {
    const queries = object(catalog) && Array.isArray(catalog.queries)
        ? catalog.queries.filter(object)
        : [];
    return queries.filter((q) => object(q.readModel) &&
        object(q.readModel.capability) &&
        q.readModel.capability.targetId === PROGRESS_REMAINING_CAPABILITY);
}
export function declaresProgressReader(catalog) {
    return readers(catalog).length > 0;
}
// The measure selects every contributor, including types with no allocations.
// A query cannot substitute a cheaper permission or a filtered view of a type.
export function progressReaderProblem(revision) {
    for (const q of revision.queries) {
        const model = 'readModel' in q ? q.readModel : undefined;
        if (model?.capability.targetId !== PROGRESS_REMAINING_CAPABILITY)
            continue;
        if (revision.languageVersion !== 'v6')
            return q.queryId;
        const measure = revision.progressMeasures?.find((m) => m.id === model.binding);
        const parent = revision.relations.find((r) => r.relationId === measure?.sourceParentRelation);
        // P2P-2: a chained cap reads the named links' lines as well, and those of
        // every reduce link on a measure a named link consumes (a reversal is
        // netted with the receipts it reverses).
        const named = measure?.cap.kind === 'link'
            ? [...measure.cap.linkIds, ...(measure.cap.reduceLinkIds ?? [])]
            : [];
        const fedMeasures = new Set(revision.progressLinks
            ?.filter((l) => named.includes(l.id))
            .map((l) => l.measureId));
        const links = revision.progressLinks?.filter((l) => l.measureId === model.binding ||
            named.includes(l.id) ||
            (l.kind === 'reduce' && fedMeasures.has(l.measureId)));
        if (!measure ||
            !parent ||
            !links?.length ||
            q.sourceEntity.targetId !== measure.sourceLineType ||
            q.lifecycle !== 'active' ||
            q.queryType !== 'get' ||
            q.tier !== 'q2' ||
            q.legalEntityScope?.cardinality !== 'exactlyOne' ||
            q.filter.kind !== 'booleanPredicate' ||
            !q.filter.value ||
            !model.resultFields.progress ||
            Object.keys(model.resultFields).length !== 1 ||
            !revision.capabilityRequirements.some((c) => c.capabilityId === PROGRESS_REMAINING_CAPABILITY &&
                c.lifecycle === 'active' &&
                c.supportStatus === 'supported' &&
                c.capabilityVersion === 1))
            return q.queryId;
        const fields = new Map([
            [parent.targetEntity.targetId, []],
            [
                measure.sourceLineType,
                measure.cap.kind === 'storedField'
                    ? [measure.unitField, measure.cap.fieldId]
                    : [measure.unitField],
            ],
        ]);
        for (const link of links) {
            if (!fields.has(link.targetHeaderType))
                fields.set(link.targetHeaderType, []);
            fields.set(link.targetLineType, [
                ...(fields.get(link.targetLineType) ?? []),
                link.unitField,
                link.quantityField,
            ]);
        }
        if (Object.keys(model.queries).length !== fields.size)
            return q.queryId;
        for (const [type, required] of fields) {
            const ref = model.queries[type];
            const dep = revision.queries.find((d) => d.queryId === ref?.targetId);
            if (!ref ||
                ref.required === false ||
                !dep ||
                dep.lifecycle !== 'active' ||
                dep.queryType !== 'get' ||
                dep.tier !== 'q0' ||
                dep.readModel ||
                dep.sourceEntity.targetId !== type ||
                dep.legalEntityScope?.cardinality !== 'exactlyOne' ||
                dep.filter.kind !== 'booleanPredicate' ||
                !dep.filter.value ||
                !required.every((id) => dep.selections.some((s) => s.field.targetId === id)) ||
                (type === measure.sourceLineType &&
                    dep.permission.targetId !== q.permission.targetId) ||
                !revision.permissions.some((p) => p.permissionId === dep.permission.targetId &&
                    p.resource.targetId === type &&
                    p.lifecycle === 'active' &&
                    p.action === 'read'))
                return q.queryId;
        }
    }
    return undefined;
}
// Compare all read authority that the SQL routine consumes with the signed
// declaration, including the grants and selections of its dependent queries.
function catalogTerms(catalog) {
    const queries = object(catalog) && Array.isArray(catalog.queries)
        ? catalog.queries.filter(object)
        : [];
    const terms = (q) => [
        q.queryId,
        q.lifecycle,
        q.tier,
        q.queryType,
        q.filter,
        q.legalEntityScope ?? null,
        object(q.permission) ? q.permission.targetId : q.permissionId,
        object(q.sourceEntity) ? q.sourceEntity.targetId : q.sourceEntityId,
        q.readModel ?? null,
        Array.isArray(q.selections)
            ? q.selections
                .filter(object)
                .map((s) => (object(s.field) ? s.field.targetId : s.fieldId))
            : null,
    ];
    return readers(catalog).map((q) => {
        const refs = object(q.readModel) && object(q.readModel.queries)
            ? q.readModel.queries
            : {};
        return [
            terms(q),
            Object.keys(refs)
                .sort()
                .map((k) => {
                const ref = refs[k];
                const d = object(ref) && queries.find((v) => v.queryId === ref.targetId);
                return d ? terms(d) : null;
            }),
        ];
    });
}
export function progressReaderCatalogMatches(revision, catalog) {
    return (!progressReaderProblem(revision) &&
        canonicalize(catalogTerms(revision)) === canonicalize(catalogTerms(catalog)));
}
