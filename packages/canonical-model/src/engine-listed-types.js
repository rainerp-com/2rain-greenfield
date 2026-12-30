import { companyListOf, titlesOf } from './step-deadline.js';
export const designRows = (def, key) => {
    const found = def?.[key];
    return Array.isArray(found) ? found : [];
};
export const designTarget = (value) => String(value?.targetId);
/** The types of these that belong to a company and have a list, in the order of
 * their IDs. A type that every company shares has no company's list. */
export const listedTypes = (revision, entityIds) => [...new Set(entityIds)].sort().flatMap((entityId) => {
    const queryId = companyListOf(revision, entityId, true);
    if (queryId === undefined)
        return [];
    const entity = designRows(revision, 'entities').find((one) => one.entityId === entityId);
    return [
        {
            entityId,
            label: String(entity?.label ?? entityId),
            queryId,
            titleFieldIds: titlesOf(revision, entityId, queryId),
        },
    ];
});
/** A type as the end of an ID. */
export const localType = (entityId) => entityId.split(':entity.')[1] ?? 'type';
/** What every row that stands on a record of these types says of it. */
export const recordColumns = (types, ids) => [
    {
        columnId: ids.record,
        label: 'Opens',
        value: {
            kind: 'record',
            typeIds: types.map(({ entityId }) => entityId),
            title: { columnId: ids.title },
        },
    },
    {
        columnId: ids.title,
        label: 'Record',
        value: { kind: 'text' },
        empty: true,
    },
    {
        columnId: ids.type,
        label: 'Kind',
        value: {
            kind: 'choice',
            options: types.map(({ entityId, label }) => ({
                optionId: entityId,
                label,
            })),
        },
    },
];
/** One part for each type: its own list, and what more its rows rest on. */
export const typeParts = (provider, types, more = () => ({})) => types.map((type) => ({
    partId: typePartId(provider, type.entityId),
    label: type.label,
    rests: {
        queryIds: [type.queryId],
        fieldIds: [],
        nameFieldIds: type.titleFieldIds,
        ...more(type),
    },
}));
export const typePartId = (provider, entityId) => `${provider}:part.${localType(entityId)}`;
