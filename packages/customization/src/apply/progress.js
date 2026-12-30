/**
 * A new lifecycle on a tenant header can count its lines against the lines
 * they reference. Each consuming header owns one measure. Selecting another
 * header for a cap or a correction resolves its consuming link here, so the
 * caller cannot bind an arbitrary measure, query or permission. bindProgress
 * and progressReaderProblem remain the authority at compilation.
 */
import { PROGRESS_REMAINING_CAPABILITY, } from '@north-star/canonical-model';
import { unsupported } from '../patch.js';
import { isTenantId, list, localOf, namespaceOf, version, } from './shared.js';
import { statePrecondition } from './editor.js';
const target = (reference) => String(reference?.targetId ?? '');
const invalid = (message) => unsupported('this line progress rule', message);
export function countLifecycleLines(authored, header, machine, choice) {
    const ns = namespaceOf(authored);
    const key = localOf(header);
    const id = (kind) => ns + ':' + kind + '.' + key;
    const transitions = machine.transitions;
    // A generated ID slug can discard punctuation, truncate text or reduce
    // unrelated non-Latin labels to the same fallback. Match the full choice.
    const fullName = (label) => label.normalize('NFC').trim().replace(/\s+/gu, ' ');
    const action = (name) => transitions.find((t) => fullName(String(t.label)) === fullName(name));
    const apply = action(choice.apply), undo = action(choice.undo);
    const draft = target(machine.initialState);
    if (!apply ||
        !undo ||
        target(apply.fromState) !== draft ||
        target(apply.toState) !== target(undo.fromState) ||
        target(undo.toState) !== draft)
        return invalid('Choose an action from the initial state and the action that takes it back.');
    const relations = list(authored, 'relations');
    const reference = relations.find((r) => r.relationId === choice.sourceLink &&
        r.ownership === 'reference' &&
        r.required &&
        r.lifecycle !== 'retired');
    const line = target(reference?.sourceEntity);
    const source = target(reference?.targetEntity);
    const parent = (type) => relations.find((r) => target(r.sourceEntity) === type &&
        r.ownership === 'parentScopedChild' &&
        r.required &&
        r.lifecycle !== 'retired');
    const lineParent = parent(line);
    const sourceParent = parent(source);
    const origin = target(sourceParent?.targetEntity);
    const companyType = (type) => isTenantId(type) &&
        list(authored, 'entities').some((e) => e.entityId === type &&
            e.companyOwnership === 'entityOwned' &&
            e.lifecycle !== 'retired');
    if (!lineParent ||
        target(lineParent.targetEntity) !== header ||
        !sourceParent ||
        origin === header ||
        ![header, line, source, origin].every(companyType))
        return invalid('Choose a required link from these lines to the lines of another company-owned record type you built.');
    const field = (type, fieldId, kind) => list(authored, 'fields').some((f) => target(f.entity) === type &&
        f.fieldId === fieldId &&
        f.lifecycle !== 'retired' &&
        f.fieldType.kind === kind) &&
        !(authored.logicalFields ?? []).some((f) => f.fieldId === fieldId && f.logicalType !== 'decimal');
    const numbers = (type, quantity, unit) => field(type, quantity, 'exactDecimalFieldType') &&
        field(type, unit, 'textFieldType');
    const cap = choice.cap;
    if (!numbers(line, choice.quantity, choice.unit) ||
        (cap.kind === 'stored' && !numbers(source, cap.quantity, cap.unit)))
        return invalid('Choose a decimal quantity and a text unit on the corresponding line table.');
    const measures = (authored.progressMeasures ??= []);
    const links = (authored.progressLinks ??= []);
    const consumer = (type) => links.find((l) => l.targetHeaderType === type &&
        !l.kind &&
        l.id === ns + ':link.' + localOf(type) &&
        measures.some((m) => m.id === l.measureId &&
            m.sourceLineType === source &&
            m.sourceParentRelation === sourceParent.relationId));
    if (links.some((l) => l.targetHeaderType === header || l.id === id('link')) ||
        measures.some((m) => m.id === id('measure')))
        return invalid('Choose a record type that does not count lines yet.');
    const base = {
        id: id('measure'),
        sourceLineType: source,
        sourceParentRelation: String(sourceParent.relationId),
    };
    let measure;
    if (cap.kind === 'stored') {
        measure = {
            ...base,
            unitField: cap.unit,
            cap: { kind: 'storedField', fieldId: cap.quantity },
        };
    }
    else {
        const fed = consumer(cap.kind === 'net' ? cap.from : cap.of);
        if (!fed)
            return invalid('Choose an earlier record type that counts this same source line.');
        const prior = measures.find((m) => m.id === fed.measureId);
        if (cap.kind !== 'net')
            measure = prior;
        else {
            const minus = cap.minus && consumer(cap.minus);
            if (cap.minus &&
                (!minus ||
                    minus.id === fed.id ||
                    !measures.some((m) => m.id === minus.measureId && m.unitField === prior.unitField)))
                return invalid('Subtract another record type that counts this same source line in the same unit.');
            measure = {
                ...base,
                unitField: prior.unitField,
                cap: {
                    kind: 'link',
                    linkIds: [fed.id],
                    ...(minus && { reduceLinkIds: [minus.id] }),
                },
            };
        }
    }
    const shared = cap.kind === 'reduce' || cap.kind === 'again';
    if (!shared)
        measures.push(measure);
    links.push({
        id: id('link'),
        measureId: measure.id,
        targetHeaderType: header,
        targetLineType: line,
        lineParentRelation: String(lineParent.relationId),
        sourceRelation: choice.sourceLink,
        ...(choice.referenceMatch && { referenceMatch: choice.referenceMatch }),
        quantityField: choice.quantity,
        unitField: choice.unit,
        applyTransition: String(apply.transitionId),
        undoTransition: String(undo.transitionId),
        ...(cap.kind === 'reduce' && { kind: 'reduce' }),
    });
    // The interpreter checks the header update guard for each line write.
    // A counted header must not be archived or restored behind its allocation.
    for (const op of list(authored, 'operations')) {
        const effect = op.effect;
        if (target(effect.entity) !== header ||
            ![
                'updateRecordEffect',
                'archiveRecordEffect',
                'restoreRecordEffect',
            ].includes(String(effect.kind)))
            continue;
        const stateField = ns + ':derived_state_field.' + String(machine.machineId).split(':')[1];
        op.precondition = statePrecondition(stateField, draft);
    }
    const queries = list(authored, 'queries');
    const get = (type) => queries.find((q) => q.queryType === 'get' &&
        q.tier === 'q0' &&
        !q.readModel &&
        q.lifecycle !== 'retired' &&
        target(q.sourceEntity) === type &&
        q.queryId === ns + ':query.' + localOf(type) + '_get');
    const queryRef = (type) => ({
        kind: 'queryReference',
        schemaVersion: version,
        targetId: get(type)?.queryId,
    });
    if (shared) {
        // A later credit changes the read authority of this measure and every
        // measure whose cap reads it. Keep all previous dependencies.
        const related = new Set(links.filter((l) => l.measureId === measure.id).map((l) => l.id));
        for (const m of measures) {
            if (m.id !== measure.id &&
                !(m.cap.kind === 'link' &&
                    [...m.cap.linkIds, ...(m.cap.reduceLinkIds ?? [])].some((l) => related.has(l))))
                continue;
            for (const q of queries) {
                const model = q.readModel;
                if (model?.binding !== m.id ||
                    target(model.capability) !== PROGRESS_REMAINING_CAPABILITY)
                    continue;
                Object.assign(model.queries, {
                    [header]: queryRef(header),
                    [line]: queryRef(line),
                });
            }
        }
        return null;
    }
    const detail = get(source);
    if (!detail)
        return invalid('The source lines need their own record query.');
    const contributors = new Set([origin, source, header, line]);
    if (measure.cap.kind === 'link') {
        const ids = [...measure.cap.linkIds, ...(measure.cap.reduceLinkIds ?? [])];
        const feeds = new Set(links.filter((l) => ids.includes(l.id)).map((l) => l.measureId));
        for (const l of links)
            if (feeds.has(l.measureId)) {
                contributors.add(l.targetHeaderType);
                contributors.add(l.targetLineType);
            }
    }
    const requirements = list(authored, 'capabilityRequirements');
    if (!requirements.some((c) => c.capabilityId === PROGRESS_REMAINING_CAPABILITY))
        requirements.push({
            kind: 'capabilityRequirement',
            capabilityId: PROGRESS_REMAINING_CAPABILITY,
            capabilityVersion: 1,
            declaredEffects: ['read'],
            requiredProjections: ['query'],
            schemaVersion: version,
            supportStatus: 'supported',
        });
    const scopeId = id('parameter') + '_remaining_legal_entity_scope';
    const scope = detail.legalEntityScope;
    queries.push({
        ...structuredClone(detail),
        queryId: id('query') + '_remaining',
        tier: 'q2',
        parameters: detail.parameters.map((p) => ({
            ...p,
            parameterId: scopeId,
        })),
        legalEntityScope: {
            ...scope,
            operand: { ...scope.operand, parameterId: scopeId },
        },
        selections: detail.selections.map((s, i) => ({
            ...s,
            selectionId: id('selection') + '_remaining_' + String(i),
        })),
        readModel: {
            capability: {
                kind: 'capabilityReference',
                schemaVersion: version,
                targetId: PROGRESS_REMAINING_CAPABILITY,
            },
            binding: measure.id,
            queries: Object.fromEntries([...contributors].map((type) => [type, queryRef(type)])),
            resultFields: { progress: id('field') + '_remaining' },
        },
    });
    return null;
}
