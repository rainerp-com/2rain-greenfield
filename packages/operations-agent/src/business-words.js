import { effectKind, localName } from './catalog.js';
const cache = new WeakMap();
export function businessWords(view, catalog) {
    const payload = view.projections.surface.payload;
    const cached = cache.get(payload);
    if (cached)
        return cached;
    const surfaces = payload.surfaces ?? [];
    const options = new Map();
    const types = new Map();
    const collect = (value) => {
        if (Array.isArray(value))
            value.forEach(collect);
        else if (typeof value === 'object' && value !== null) {
            const entry = value;
            if (typeof entry.optionId === 'string' &&
                typeof entry.label === 'string' &&
                !options.has(entry.optionId))
                options.set(entry.optionId, entry.label);
            Object.values(value).forEach(collect);
        }
    };
    for (const surface of surfaces) {
        collect(surface.fields ?? []);
        const entity = surface.dataSourceQueryId
            ? catalog.query(surface.dataSourceQueryId)?.sourceEntityId
            : undefined;
        if (entity &&
            surface.archetype === 'record' &&
            surface.label &&
            surface.surfaceId &&
            localName(surface.surfaceId) === `${localName(entity)}_detail`)
            types.set(entity, surface.label.replace(/\s+detail$/iu, ''));
    }
    const roles = new Map();
    const parents = new Map();
    for (const operation of catalog.operations) {
        if (effectKind(operation) !== 'createRecordEffect')
            continue;
        const child = catalog.operationEntity(operation);
        if (!localName(child).endsWith('_role'))
            continue;
        const kind = (operation.inputContract?.fields ?? []).find((field) => localName(field.fieldId).endsWith('_kind') &&
            field.enumOptionIds.length > 0);
        const relation = (operation.inputContract?.relationInputs ?? []).find((input) => input.required &&
            input.targetEntityId &&
            localName(child) === `${localName(input.targetEntityId)}_role`);
        if (!kind || !relation?.targetEntityId)
            continue;
        const list = catalog.queries.find((query) => query.sourceEntityId === child &&
            query.queryType === 'list' &&
            localName(query.queryId) === `${localName(child)}_list`);
        roles.set(relation.targetEntityId, {
            childEntity: child,
            relationId: relation.relationId,
            kindFieldId: kind.fieldId,
            listQueryId: list?.queryId ?? null,
        });
        parents.set(child, relation.targetEntityId);
    }
    const words = {
        optionLabel: (optionId) => options.get(optionId),
        typeLabel: (entityId) => (types.get(entityId) ?? localName(entityId).replaceAll('_', ' ')).toLowerCase(),
        roleOf: (entityId) => roles.get(entityId),
        roleParent: (entityId) => parents.get(entityId),
    };
    cache.set(payload, words);
    return words;
}
/** Roles as the person reads them: "customer", "customer and supplier". */
export function roleNoun(words, kinds) {
    const labels = [
        ...new Set(kinds
            .filter((kind) => typeof kind === 'string')
            .map((kind) => (words.optionLabel(kind) ?? localName(kind).replaceAll('_', ' ')).toLowerCase())),
    ];
    return labels.length > 0 ? labels.join(' and ') : null;
}
/**
 * What a step does, in the business's words, for the plan card. `noun` is
 * the record as the person knows it ("customer"); null when the release
 * gives it no business word, and then "record". The model's contract keeps
 * its own wording (`describeEffect`).
 */
export function businessEffect(words, operation, entity, noun, values = {}) {
    const effect = operation
        .effect;
    const it = noun ?? 'record';
    if ('booking' in operation &&
        operation.booking?.bindingVersion === 'booking.exactSet/v1') {
        const verb = { hold: 'holds', confirm: 'confirms', cancel: 'cancels' }[operation.booking.operation];
        return `${verb} all ${operation.booking.slots.length} resource positions for this ${it}`;
    }
    const parent = words.roleParent(entity);
    if (parent && effect?.kind === 'createRecordEffect') {
        const kind = words.roleOf(parent)?.kindFieldId;
        const role = kind ? roleNoun(words, [values[kind]]) : null;
        return role ? `makes it a ${role}` : 'adds a role';
    }
    const state = (id) => (words.optionLabel(String(id)) ??
        localName(String(id)).replaceAll('_', ' ')).toLowerCase();
    switch (effect?.kind) {
        case 'createRecordEffect':
            return `adds a new ${it}`;
        case 'updateRecordEffect':
            return `changes this ${it}`;
        case 'archiveRecordEffect':
            return `archives this ${it} (it leaves the lists; nothing is deleted)`;
        case 'restoreRecordEffect':
            return `brings back this archived ${it}`;
        case 'transitionStateEffect':
            return `moves this ${it} from ${state(effect.fromStateId)} to ${state(effect.toStateId)}`;
        case 'registeredCapabilityEffect':
            return `carries out this ${it}; it may move stock or money, and it checks stock and status itself`;
        default:
            return `acts on this ${it}`;
    }
}
