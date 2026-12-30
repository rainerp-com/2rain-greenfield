import { registerEngineSourceProvider, } from './engine-sources.js';
import { active, rows, target } from './record-fact.js';
import { companyListOf } from './step-deadline.js';
const P = 'northstar.documents';
export const OPEN_DOCUMENTS_PROVIDER = P;
export const OPEN_DOCUMENTS_SOURCE = `${P}:source.open`;
export const OPEN_DOCUMENTS_LIMIT = 50_000;
export const OPEN_DOCUMENT = {
    record: `${P}:column.document`,
    title: `${P}:column.name`,
    number: `${P}:column.number`,
    type: `${P}:column.kind`,
    what: `${P}:column.what`,
    party: `${P}:column.party_record`,
    partyName: `${P}:column.party`,
    date: `${P}:column.date`,
    due: `${P}:column.due`,
    late: `${P}:column.days_late`,
    total: `${P}:column.total`,
    left: `${P}:column.left`,
    currency: `${P}:column.currency`,
};
/** What an open document is to the company. */
export const OPEN_DOCUMENT_WHAT = {
    owe: `${P}:what.we_owe`,
    owed: `${P}:what.owed_to_us`,
    paid: `${P}:what.paid_not_used`,
    received: `${P}:what.received_not_used`,
};
const WHAT_LABELS = {
    [OPEN_DOCUMENT_WHAT.owe]: 'We owe it',
    [OPEN_DOCUMENT_WHAT.owed]: 'Owed to us',
    [OPEN_DOCUMENT_WHAT.paid]: 'Paid out or credited to us, not used yet',
    [OPEN_DOCUMENT_WHAT.received]: 'Received or credited by us, not used yet',
};
/** Every type of open document that has its own list in a company, and whose
 * party has a name to show. One walk of the design. */
export function openDocumentTypes(def) {
    const items = rows(def, 'openItems');
    if (!items.length)
        return [];
    const by = (key, id) => new Map(rows(def, key).map((one) => [String(one[id]), one]));
    const [entities, relations] = [
        by('entities', 'entityId'),
        by('relations', 'relationId'),
    ];
    const texts = Map.groupBy(rows(def, 'fields').filter((field) => active(field) &&
        field.presence === 'required' &&
        field.fieldType?.kind === 'textFieldType'), (field) => target(field.entity));
    /** The name a record is known by: a name before a code. */
    const nameOf = (entityId) => {
        const own = texts.get(entityId) ?? [];
        const named = own.find((field) => String(field.fieldId).endsWith('_name')) ?? own[0];
        return named ? String(named.fieldId) : null;
    };
    const lists = new Map();
    const listOf = (entityId) => {
        if (!lists.has(entityId))
            lists.set(entityId, companyListOf(def, entityId) ?? null);
        return lists.get(entityId);
    };
    /** A party may belong to every company: then any plain list of it. */
    const partyListOf = (entityId) => listOf(entityId) ??
        rows(def, 'queries')
            .filter((query) => active(query) &&
            query.queryType === 'list' &&
            !query.readModel &&
            target(query.sourceEntity) === entityId)
            .map((query) => String(query.queryId))
            .find((id) => id === `${entityId.replace(':entity.', ':query.')}_list`) ??
        null;
    return items.flatMap((item) => {
        const entityId = String(item.entityId);
        const states = item.states;
        const relation = relations.get(String(item.counterpartyRelationId));
        const partyEntityId = target(relation?.targetEntity);
        const listQueryId = listOf(entityId);
        const partyListQueryId = partyListOf(partyEntityId);
        const partyNameFieldId = nameOf(partyEntityId);
        const [namespace, machine] = String(states.machineId).split(':');
        if (!active(entities.get(entityId)) ||
            !active(relation) ||
            !listQueryId ||
            !partyListQueryId ||
            !partyNameFieldId)
            return [];
        const own = item.side === 'debit';
        return [
            {
                entityId,
                label: String(entities.get(entityId).label ?? entityId),
                what: item.direction === 'payable'
                    ? own
                        ? OPEN_DOCUMENT_WHAT.owe
                        : OPEN_DOCUMENT_WHAT.paid
                    : own
                        ? OPEN_DOCUMENT_WHAT.owed
                        : OPEN_DOCUMENT_WHAT.received,
                partId: `${P}:part.${entityId.split(':')[1].replaceAll('.', '_')}`,
                listQueryId,
                nameFieldId: nameOf(entityId),
                numberFieldId: String(item.numberFieldId),
                currencyFieldId: String(item.currencyFieldId),
                totalFieldId: String(item.totalFieldId),
                balanceFieldId: String(item.balanceFieldId),
                stateFieldId: `${namespace}:derived_state_field.${machine}`,
                openStateIds: [String(states.open), String(states.partiallySettled)],
                dateFieldId: item.documentDateFieldId === undefined
                    ? null
                    : String(item.documentDateFieldId),
                dueFieldId: item.dueDateFieldId === undefined
                    ? null
                    : String(item.dueDateFieldId),
                partyRelationId: String(item.counterpartyRelationId),
                partyEntityId,
                partyListQueryId,
                partyShared: listOf(partyEntityId) === null,
                partyNameFieldId,
            },
        ];
    });
}
const text = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'text' },
    empty: true,
});
const day = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'date' },
    empty: true,
});
const money = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'money', currency: { columnId: OPEN_DOCUMENT.currency } },
    adds: true,
});
/** The rows of one kind, those due first on top. */
const ready = (label, view, what, several, buttons) => ({
    label,
    ...(buttons && { buttons }),
    views: [
        {
            label: view,
            columns: [
                OPEN_DOCUMENT.title,
                OPEN_DOCUMENT.partyName,
                OPEN_DOCUMENT.number,
                ...(several ? [OPEN_DOCUMENT.type] : []),
                OPEN_DOCUMENT.date,
                OPEN_DOCUMENT.due,
                OPEN_DOCUMENT.total,
                OPEN_DOCUMENT.left,
            ],
            sort: [
                { column: OPEN_DOCUMENT.due, direction: 'ascending' },
                { column: OPEN_DOCUMENT.date, direction: 'ascending' },
            ],
            conditions: {
                kind: 'comparison',
                schemaVersion: 'v6',
                operator: 'equal',
                left: {
                    kind: 'engine',
                    schemaVersion: 'v6',
                    valueId: OPEN_DOCUMENT.what,
                },
                right: {
                    kind: 'literal',
                    schemaVersion: 'v6',
                    scalar: { kind: 'text', value: what },
                },
            },
            totals: [OPEN_DOCUMENT.left],
        },
    ],
});
registerEngineSourceProvider({
    provider: P,
    sources: (revision) => {
        const types = openDocumentTypes(revision);
        if (!types.length)
            return [];
        const parties = [...new Set(types.map((one) => one.partyEntityId))];
        const whats = [...new Set(types.map((one) => one.what))].sort();
        const of = (what) => types.filter((one) => one.what === what);
        return [
            {
                sourceId: OPEN_DOCUMENTS_SOURCE,
                label: 'Open documents',
                row: 'One issued document of which something is left to pay or to use.',
                columns: [
                    {
                        columnId: OPEN_DOCUMENT.record,
                        label: 'Opens',
                        value: {
                            kind: 'record',
                            typeIds: types.map((one) => one.entityId),
                            title: { columnId: OPEN_DOCUMENT.title },
                        },
                    },
                    text(OPEN_DOCUMENT.title, 'Document'),
                    text(OPEN_DOCUMENT.number, 'Number'),
                    {
                        columnId: OPEN_DOCUMENT.type,
                        label: 'Kind',
                        value: {
                            kind: 'choice',
                            options: types.map(({ entityId, label }) => ({
                                optionId: entityId,
                                label,
                            })),
                        },
                    },
                    {
                        columnId: OPEN_DOCUMENT.what,
                        label: 'What it is to us',
                        value: {
                            kind: 'choice',
                            options: whats.map((optionId) => ({
                                optionId,
                                label: WHAT_LABELS[optionId],
                            })),
                        },
                    },
                    {
                        columnId: OPEN_DOCUMENT.party,
                        label: 'With whom (record)',
                        value: {
                            kind: 'record',
                            typeIds: parties,
                            title: { columnId: OPEN_DOCUMENT.partyName },
                        },
                        empty: true,
                    },
                    text(OPEN_DOCUMENT.partyName, 'With whom'),
                    day(OPEN_DOCUMENT.date, 'Dated'),
                    day(OPEN_DOCUMENT.due, 'Due'),
                    {
                        columnId: OPEN_DOCUMENT.late,
                        label: 'Days late',
                        value: { kind: 'count', unit: 'days' },
                        empty: true,
                    },
                    money(OPEN_DOCUMENT.total, 'Total'),
                    money(OPEN_DOCUMENT.left, 'Left'),
                    text(OPEN_DOCUMENT.currency, 'Currency'),
                ],
                standsFor: { columnId: OPEN_DOCUMENT.record },
                parts: types.map((one) => ({
                    partId: one.partId,
                    label: one.label,
                    rests: {
                        queryIds: [
                            one.listQueryId,
                            ...(one.partyShared ? [] : [one.partyListQueryId]),
                        ],
                        ...(one.partyShared && { readQueryIds: [one.partyListQueryId] }),
                        fieldIds: [
                            one.numberFieldId,
                            one.currencyFieldId,
                            one.totalFieldId,
                            one.balanceFieldId,
                            one.stateFieldId,
                            one.partyRelationId,
                            ...(one.dateFieldId ? [one.dateFieldId] : []),
                            ...(one.dueFieldId ? [one.dueFieldId] : []),
                        ],
                        nameFieldIds: [
                            ...(one.nameFieldId ? [one.nameFieldId] : []),
                            one.partyNameFieldId,
                        ],
                    },
                })),
                speaksOf: 'now',
                companies: 'one',
                narrowedBy: [OPEN_DOCUMENT.record, OPEN_DOCUMENT.party],
                order: [
                    { columnId: OPEN_DOCUMENT.due, direction: 'ascending' },
                    { columnId: OPEN_DOCUMENT.date, direction: 'ascending' },
                    { columnId: OPEN_DOCUMENT.number, direction: 'ascending' },
                ],
                limits: { rows: OPEN_DOCUMENTS_LIMIT },
                ready: [
                    ...(of(OPEN_DOCUMENT_WHAT.owe).length
                        ? [
                            ready('Bills to pay', 'To pay', OPEN_DOCUMENT_WHAT.owe, of(OPEN_DOCUMENT_WHAT.owe).length > 1, 
                            // One payment for each supplier and currency, and one yes.
                            [{ label: 'Pay', does: 'settle', together: 'all' }]),
                        ]
                        : []),
                    ...(of(OPEN_DOCUMENT_WHAT.owed).length
                        ? [
                            ready('Not paid to us yet', 'Not paid yet', OPEN_DOCUMENT_WHAT.owed, of(OPEN_DOCUMENT_WHAT.owed).length > 1),
                        ]
                        : []),
                ],
            },
        ];
    },
});
