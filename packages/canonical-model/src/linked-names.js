import { inspectPredicateForExecution } from './predicate-kernel.js';
/** An older reader would print the field of the wrong record, or nothing. */
export const LINKED_NAME_SURFACE_READER = 257;
export const isLinkedPlace = (place) => place.via !== undefined;
export const isOwnPlace = (place) => place.via === undefined;
/**
 * One place by its links and its field: what a form, the drafter and the list
 * of parts left out call it. No ID holds the sign between them.
 */
export const placeToken = ({ via, fieldId }) => [...(via ?? []).map(({ relationId }) => relationId), fieldId].join('>');
export const printsLinkedNames = (revision) => revision.layout.some((block) => block.kind === 'field'
    ? isLinkedPlace(block)
    : block.kind === 'table'
        ? block.columns.some(isLinkedPlace)
        : block.kind === 'linkedTable' &&
            [...block.columns, ...(block.lines?.columns ?? [])].some(isLinkedPlace));
/** What says who or what a record is. A number with decimals may be money. */
const PRINTED_KINDS = new Set([
    'textFieldType',
    'addressFieldType',
    'integerFieldType',
    'enumFieldType',
    'booleanFieldType',
    'dateFieldType',
    'dateTimeFieldType',
]);
const numbersOf = new WeakMap();
/**
 * The text fields that hold another record's own number, as the pages say it:
 * each stands there with the list its name is read from (`reference`). Printed,
 * such a field would say 36 signs that mean nothing to anybody. The shipped
 * types hold some that no page names (an item's preferred supplier, who counted
 * the stock): there every text field called `..._id` is one, a unit's code apart.
 * A field an owner added is `custom_...` and is never taken for one by its name.
 */
export function recordNumberFieldIds(definition) {
    const known = numbersOf.get(definition);
    if (known)
        return known;
    const found = new Set(definition.fields
        .filter(({ fieldId, fieldType }) => fieldType.kind === 'textFieldType' &&
        /:field\.(?!custom_)[a-z0-9_]+(?<!_unit)_id$/u.test(fieldId))
        .map(({ fieldId }) => fieldId));
    const walk = (node) => {
        if (Array.isArray(node))
            return node.forEach(walk);
        if (typeof node !== 'object' || node === null)
            return;
        const row = node;
        const id = row.field ?? row.fieldId;
        if (typeof row.reference === 'object' && typeof id === 'string')
            found.add(id);
        // A form names its fields apart, each with the list to choose from.
        if (Array.isArray(row.references))
            for (const one of row.references)
                if (typeof one.field === 'string')
                    found.add(one.field);
        Object.values(row).forEach(walk);
    };
    walk(definition.surfaces);
    numbersOf.set(definition, found);
    return found;
}
/** Why this field of a linked record cannot be printed, or null. */
export function linkedFieldRefusal(definition, field) {
    if (!field ||
        field.lifecycle !== 'active' ||
        (field.classification !== 'public' && field.classification !== 'internal'))
        return 'choose a field that the list of the linked records shows.';
    if (recordNumberFieldIds(definition).has(field.fieldId))
        return 'it holds the number of another record, not its name.';
    return PRINTED_KINDS.has(field.fieldType.kind)
        ? null
        : 'an amount of a linked record is not printed: it can be a cost, a price or a pay rate.';
}
/** The list a linked record is read by: whole, unfiltered, one page a hundred. */
export function linkedList(definition, queryId) {
    const query = definition.queries.find((one) => one.queryId === queryId);
    return query && plainList(query) ? query : undefined;
}
const plainList = (query) => 'selections' in query &&
    query.queryType === 'list' &&
    query.tier === 'q0' &&
    query.lifecycle === 'active' &&
    !query.readModel &&
    inspectPredicateForExecution(query.filter).outcome === 'accepted' &&
    query.parameters.length === (query.legalEntityScope ? 1 : 0);
/**
 * The lists of one record type that a paper may read it by. A type that every
 * company shares may also have lists about one company (stock by item): those
 * answer a role of that company with the whole record, so none of them serves
 * here. The type's own right decides, or the names a role may see.
 */
function listsOfType(definition, entityId) {
    const lists = definition.queries.flatMap((query) => query.sourceEntity.targetId === entityId && plainList(query) ? [query] : []);
    const shared = lists.filter((query) => !query.legalEntityScope);
    return shared.length ? shared : lists;
}
/** The links a paper can follow from a record type: the first a plain link,
 * the second also the one from a line to its own record. */
export const linksFrom = (definition, entityId, hop) => definition.relations.filter((relation) => relation.lifecycle === 'active' &&
    relation.sourceEntity.targetId === entityId &&
    (relation.ownership === 'reference' ||
        (hop > 0 && relation.ownership === 'parentScopedChild')));
/** Why this place cannot be printed beside a record of `entityId`, or null. */
export function linkedPlaceRefusal(definition, entityId, 
/** The printed record belongs to one company. */
company, { via, fieldId }) {
    let at = entityId;
    let shows = new Set();
    for (const [hop, { relationId, queryId }] of via.entries()) {
        const relation = linksFrom(definition, at, hop).find((one) => one.relationId === relationId);
        const query = relation &&
            listsOfType(definition, relation.targetEntity.targetId).find((one) => one.queryId === queryId);
        if (!query || (query.legalEntityScope && !company))
            return 'choose a link of this record and the list that shows the linked records.';
        at = relation.targetEntity.targetId;
        shows = new Set(query.selections.map(({ field }) => field.targetId));
    }
    return linkedFieldRefusal(definition, definition.fields.find((field) => field.fieldId === fieldId &&
        field.entity.targetId === at &&
        shows.has(fieldId)));
}
/**
 * Every place that can be printed beside a record of `entityId`: the fields of
 * each record it links to, then of those these link to.
 */
export function linkedChoices(definition, entityId, company, linkLabel) {
    // The type's own list, else the one that shows most of its records.
    const listFor = (target) => {
        const own = `${target.replace(':entity.', ':query.')}_list`;
        const rank = (query) => query.queryId === own ? Infinity : query.selections.length;
        return [...listsOfType(definition, target)]
            .filter((query) => company || !query.legalEntityScope)
            .sort((a, b) => (rank(b) > rank(a) ? 1 : rank(b) < rank(a) ? -1 : 0))[0];
    };
    const fields = new Map(definition.fields.map((one) => [one.fieldId, one]));
    const from = (source, via, names) => linksFrom(definition, source, via.length).flatMap((relation) => {
        const target = relation.targetEntity.targetId;
        const list = listFor(target);
        if (!list)
            return [];
        const here = [
            ...via,
            { relationId: relation.relationId, queryId: list.queryId },
        ];
        const said = [...names, linkLabel(relation.relationId)];
        return [
            ...list.selections.flatMap(({ field }) => {
                const one = fields.get(field.targetId);
                return one && linkedFieldRefusal(definition, one) === null
                    ? [
                        {
                            via: here,
                            fieldId: one.fieldId,
                            label: [...said, one.label].join(' · '),
                            kind: one.fieldType.kind,
                        },
                    ]
                    : [];
            }),
            ...(here.length < 2 ? from(target, here, said) : []),
        ];
    });
    return from(entityId, [], []);
}
/**
 * How the paper calls a field it prints of linked records: whose name it is,
 * where the field alone says “Name”, each place by its own words. Undefined for
 * a field that stands on it as the record's own only.
 */
export function linkedLabelOf(revision, fieldId) {
    const places = revision.layout.flatMap((block) => block.kind === 'field'
        ? [block]
        : block.kind === 'table'
            ? block.columns
            : block.kind === 'linkedTable'
                ? [...block.columns, ...(block.lines?.columns ?? [])]
                : []);
    const named = places.filter((one) => one.fieldId === fieldId);
    return named.some(isLinkedPlace)
        ? [...new Set(named.map(({ label }) => label))].join(', ')
        : undefined;
}
