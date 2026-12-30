import { REVERSIBILITY_DECLARATION_VERSION } from '../../canonical-model/src/reversibility.js';
export { REVERSIBILITY_AGENT_READER, } from '../../canonical-model/src/reversibility.js';
/** Every field id a predicate (or any declared tree) reads. */
function fieldsRead(tree, into) {
    if (Array.isArray(tree))
        for (const item of tree)
            fieldsRead(item, into);
    else if (tree && typeof tree === 'object') {
        const node = tree;
        if (node.kind === 'fieldReference' && typeof node.targetId === 'string')
            into.add(node.targetId);
        for (const value of Object.values(node))
            fieldsRead(value, into);
    }
    return into;
}
const REDACTED_CLASSIFICATIONS = new Set(['confidential', 'restricted']);
/**
 * Release members that define, store, show or verify a record but never act
 * on a value they read. Every member not listed counts as a consumer (fail
 * closed), so a member a later language adds makes the fields it names ask
 * until it is reviewed into this list. `operations` is read separately: a
 * precondition that reads a field makes it a gate.
 */
export const PASSIVE_RELEASE_MEMBERS = new Set([
    'assertions',
    'canonicalizationProfileVersion',
    'capabilityRequirements',
    'dateTimeFields',
    'entities',
    'fields',
    'hashAlgorithm',
    'impactAnalyses',
    'kind',
    'languageVersion',
    'mapPlacements',
    'modules',
    'normalizationProfileVersion',
    'operations',
    'package',
    'permissions',
    'queries',
    'relations',
    'schemaVersion',
    'stateMachines',
    'storageMappings',
    'surfaces',
]);
export function deriveReversibility(catalogOperations, release, confirmationRequiredFor) {
    const active = (items) => items.filter((item) => item.lifecycle === undefined || item.lifecycle === 'active');
    const fields = new Map(active(release.fields).map((field) => [field.fieldId, field]));
    const entityOf = (operation) => operation.effect.entity?.targetId;
    const byEntityAndKind = new Map();
    for (const operation of catalogOperations) {
        const key = `${entityOf(operation) ?? ''}/${operation.effect.kind}`;
        byEntityAndKind.set(key, [...(byEntityAndKind.get(key) ?? []), operation]);
    }
    const firstOf = (entity, kind) => byEntityAndKind.get(`${entity}/${kind}`)?.[0];
    // A field another operation's precondition reads is a gate: changing it
    // changes what other actions may do, so its reach is internal.
    const gates = new Set();
    for (const operation of catalogOperations)
        fieldsRead(operation.precondition, gates);
    // A consumer may name a field as a reference node or as a plain id (a
    // workflow's bindings), so any string equal to a field id counts.
    // A consumer may also name a query it is granted (a workflow reads through
    // its granted queries, a billing plan binds one): every field that query
    // names (selects, filters, sorts or reads) counts as read by the consumer.
    const queries = new Map((Array.isArray(release.queries)
        ? release.queries
        : []).flatMap((query) => typeof query.queryId === 'string'
        ? [[query.queryId, query]]
        : []));
    const consumed = new Set();
    const namedFields = (tree) => {
        if (typeof tree === 'string') {
            if (fields.has(tree))
                consumed.add(tree);
        }
        else if (Array.isArray(tree))
            for (const item of tree)
                namedFields(item);
        else if (tree && typeof tree === 'object')
            for (const value of Object.values(tree))
                namedFields(value);
    };
    const expanded = new Set();
    const collect = (tree) => {
        if (typeof tree === 'string') {
            if (fields.has(tree))
                consumed.add(tree);
            else if (queries.has(tree) && !expanded.has(tree)) {
                expanded.add(tree);
                namedFields(queries.get(tree));
            }
        }
        else if (Array.isArray(tree))
            for (const item of tree)
                collect(item);
        else if (tree && typeof tree === 'object')
            for (const value of Object.values(tree))
                collect(value);
    };
    for (const [member, value] of Object.entries(release)) {
        // A resolved value binds its queries to storage entities. Its declaration
        // names every field the resolver uses, independently of the query projection.
        // The prices of the catalog do the same; the names they list customers and
        // items by are only shown, so no price follows from them.
        if (member === 'resolvedValues')
            namedFields(value);
        else if (member === 'catalogPricing')
            namedFields(JSON.parse(JSON.stringify(value, (key, part) => key === 'labelFieldIds' ? undefined : part)));
        else if (!PASSIVE_RELEASE_MEMBERS.has(member))
            collect(value);
    }
    // A field another operation of the record type writes only with a yes (or
    // at a higher tier) is guarded: changing it, or putting it back, needs that
    // yes too.
    const confirmedWrites = new Map();
    for (const operation of catalogOperations)
        if (operation.confirmation !== 'none' || operation.tier !== 'o0') {
            const entity = entityOf(operation);
            if (!entity)
                continue;
            const written = confirmedWrites.get(entity) ?? new Set();
            for (const field of operation.inputContract?.writableFieldIds ?? [])
                written.add(field);
            confirmedWrites.set(entity, written);
        }
    const machines = new Map(active(release.stateMachines).map((machine) => [
        machine.entity.targetId,
        machine,
    ]));
    /** A record type's lifecycle: its state machine, else an enum gate its own update reads. */
    const lifecycle = (entity) => {
        const machine = machines.get(entity);
        if (machine?.stateField) {
            const initial = machine.states.find((state) => state.stateId === machine.initialState.targetId);
            return initial
                ? {
                    stateFieldId: machine.stateField.fieldId,
                    stateIds: [initial.stateId],
                    stateLabels: [initial.label],
                }
                : undefined;
        }
        const update = firstOf(entity, 'updateRecordEffect');
        if (!update)
            return undefined;
        // The lifecycle is the enum of this record type that the update's
        // precondition compares most directly: a term of its top-level
        // conjunction (negated or not) outranks one nested under a disjunction.
        // Two at the same depth are ambiguous, and an ambiguous lifecycle holds
        // in no state (the reader asks).
        const candidates = new Map();
        const visit = (node, depth) => {
            if (!node || typeof node !== 'object')
                return;
            const predicate = node;
            if (predicate.kind === 'allPredicate')
                for (const term of predicate.terms ?? [])
                    visit(term, depth);
            else if (predicate.kind === 'notPredicate')
                visit(predicate.term, depth);
            else if (predicate.kind === 'anyPredicate')
                for (const term of predicate.terms ?? [])
                    visit(term, depth + 1);
            else if (predicate.field?.kind === 'fieldReference' &&
                typeof predicate.field.targetId === 'string') {
                const fieldId = predicate.field.targetId;
                const field = fields.get(fieldId);
                if (field?.entity.targetId === entity &&
                    field.fieldType.kind === 'enumFieldType' &&
                    field.fieldType.options?.length)
                    candidates.set(fieldId, Math.min(candidates.get(fieldId) ?? Infinity, depth));
            }
        };
        visit(update.precondition, 0);
        const shallowest = Math.min(...candidates.values());
        const chosen = [...candidates].filter(([, depth]) => depth === shallowest);
        if (chosen.length === 1) {
            const fieldId = chosen[0][0];
            // An enum lifecycle without a machine starts at its first declared option.
            const first = [...fields.get(fieldId).fieldType.options].sort((a, b) => a.orderKey - b.orderKey)[0];
            return {
                stateFieldId: fieldId,
                stateIds: [first.optionId],
                stateLabels: [first.label],
            };
        }
        if (chosen.length > 1)
            return { stateFieldId: chosen[0][0], stateIds: [], stateLabels: [] };
        return undefined;
    };
    const parentsOf = (entity) => active(release.relations)
        .filter((relation) => relation.ownership === 'parentScopedChild' &&
        relation.sourceEntity.targetId === entity)
        .flatMap((relation) => {
        const parent = relation.targetEntity.targetId;
        const condition = lifecycle(parent);
        const query = firstOf(parent, 'updateRecordEffect')?.readBackQueryId ??
            firstOf(parent, 'createRecordEffect')?.readBackQueryId;
        if (!condition)
            return [];
        // A parent with a lifecycle but no read-back query cannot be read, so
        // the class holds in no parent state (the reader asks).
        return [
            query
                ? { ...condition, relationId: relation.relationId, queryId: query }
                : {
                    ...condition,
                    stateIds: [],
                    stateLabels: [],
                    relationId: relation.relationId,
                },
        ];
    })
        .sort((a, b) => a.relationId < b.relationId ? -1 : a.relationId > b.relationId ? 1 : 0);
    const cls = (undo, inverse, reach, because, basis = 'derived') => ({ undo, inverse, reach, basis, because });
    const inverseOf = (entity, kind) => {
        const operation = entity ? firstOf(entity, kind) : undefined;
        return operation ? { operationId: operation.operationId } : undefined;
    };
    const operations = catalogOperations.map((operation) => {
        const entity = entityOf(operation);
        const elevated = [
            ...(operation.tier !== 'o0' ? ['movesStockOrMoney'] : []),
            ...(operation.confirmation !== 'none'
                ? ['confirmationRequired']
                : []),
        ];
        switch (operation.effect.kind) {
            case 'updateRecordEffect': {
                const contract = operation.inputContract;
                const revisionChecked = contract !== undefined &&
                    contract.closedArgumentKeys.includes('patch') &&
                    contract.closedArgumentKeys.includes('expectedRevision') &&
                    operation.infrastructure?.optimisticRevision ===
                        'compareAndIncrement';
                const base = revisionChecked
                    ? cls('exact', 'restorePriorValues', elevated.length ? 'internal' : 'record', ['revisionCheckedPatch', ...elevated])
                    : cls('none', 'none', 'internal', [
                        contract ? 'notRevisionChecked' : 'notInputContract',
                        ...elevated,
                    ]);
                const entityDeclared = entity !== undefined && confirmationRequiredFor.has(entity);
                const fieldClasses = [...(contract?.writableFieldIds ?? [])]
                    .sort()
                    .map((fieldId) => {
                    const field = fields.get(fieldId);
                    const because = [];
                    let undo = base.undo;
                    let reach = base.reach;
                    let basis = 'derived';
                    if (field?.classification &&
                        REDACTED_CLASSIFICATIONS.has(field.classification)) {
                        undo = 'none';
                        because.push('oldValueRedacted');
                    }
                    else if (field?.numbering !== undefined && undo === 'exact') {
                        undo = 'residue';
                        because.push('numbered');
                    }
                    if (gates.has(fieldId)) {
                        reach = reach === 'outward' ? reach : 'internal';
                        because.push('readAsGate');
                    }
                    if (consumed.has(fieldId)) {
                        reach = reach === 'outward' ? reach : 'internal';
                        because.push('readByConsumer');
                    }
                    if (entity &&
                        operation.confirmation === 'none' &&
                        confirmedWrites.get(entity)?.has(fieldId)) {
                        reach = reach === 'outward' ? reach : 'internal';
                        because.push('confirmedWriter');
                    }
                    if (entityDeclared || confirmationRequiredFor.has(fieldId)) {
                        reach = reach === 'outward' ? reach : 'internal';
                        basis = 'declared';
                        because.push('declaredConfirmation');
                    }
                    return {
                        fieldId,
                        undo,
                        inverse: undo === 'none' ? 'none' : base.inverse,
                        reach,
                        basis,
                        because,
                    };
                });
                const state = entity ? lifecycle(entity) : undefined;
                const parents = entity ? parentsOf(entity) : [];
                return {
                    operationId: operation.operationId,
                    ...base,
                    fields: fieldClasses,
                    ...(state || parents.length
                        ? {
                            holdsWhile: {
                                ...(state ? { state } : {}),
                                ...(parents.length ? { parents } : {}),
                            },
                        }
                        : {}),
                };
            }
            case 'createRecordEffect': {
                const archive = inverseOf(entity, 'archiveRecordEffect');
                return {
                    operationId: operation.operationId,
                    ...(archive
                        ? cls('residue', archive, elevated.length ? 'internal' : 'record', ['archiveInverse', ...elevated])
                        : cls('none', 'none', 'internal', ['noArchive', ...elevated])),
                };
            }
            case 'archiveRecordEffect':
            case 'restoreRecordEffect': {
                const archive = operation.effect.kind === 'archiveRecordEffect';
                const inverse = inverseOf(entity, archive ? 'restoreRecordEffect' : 'archiveRecordEffect');
                return {
                    operationId: operation.operationId,
                    ...(inverse
                        ? cls('exact', inverse, elevated.length ? 'internal' : 'record', [
                            archive ? 'restoreInverse' : 'archiveInverse',
                            ...elevated,
                        ])
                        : cls('none', 'none', 'internal', [...elevated])),
                };
            }
            case 'transitionStateEffect': {
                const transitionId = operation.effect.transition?.targetId;
                const machine = [...machines.values()].find((candidate) => candidate.transitions.some((transition) => transition.transitionId === transitionId));
                const transition = machine?.transitions.find((candidate) => candidate.transitionId === transitionId);
                const reverse = machine?.transitions.find((candidate) => transition !== undefined &&
                    candidate.fromState.targetId === transition.toState.targetId &&
                    candidate.toState.targetId === transition.fromState.targetId);
                const reverseOperation = reverse
                    ? catalogOperations.find((candidate) => candidate.effect.kind === 'transitionStateEffect' &&
                        candidate.effect.transition?.targetId ===
                            reverse.transitionId)
                    : undefined;
                // A state is a gate other actions read, so its reach is internal.
                return {
                    operationId: operation.operationId,
                    ...(reverseOperation
                        ? cls('exact', { operationId: reverseOperation.operationId }, 'internal', ['reverseTransition', ...elevated])
                        : cls('none', 'none', 'internal', [
                            'noReverseTransition',
                            ...elevated,
                        ])),
                };
            }
            case 'registeredCapabilityEffect':
                // A capability must declare its own inverse; until it does, the worst case.
                return {
                    operationId: operation.operationId,
                    ...cls('none', 'none', 'outward', [
                        'capabilityUndeclared',
                        ...elevated,
                    ]),
                };
            case 'purgeRecordEffect':
            case 'destroyRecordEffect':
                return {
                    operationId: operation.operationId,
                    ...cls('none', 'none', 'internal', ['removesRecord', ...elevated]),
                };
            default:
                return {
                    operationId: operation.operationId,
                    ...cls('none', 'none', 'outward', ['unknownEffect', ...elevated]),
                };
        }
    });
    return {
        schemaVersion: REVERSIBILITY_DECLARATION_VERSION,
        operations: [...operations].sort((a, b) => a.operationId < b.operationId
            ? -1
            : a.operationId > b.operationId
                ? 1
                : 0),
    };
}
