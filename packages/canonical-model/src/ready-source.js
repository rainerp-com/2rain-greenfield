/**
 * SMART-LIST-1: what is done and still to bill (SMALL-GAPS-275), as rows a
 * company lists: one row for each record in the stages its owner calls done of
 * which a button that bills lines has not billed everything, in each currency.
 * It only shows; a record is billed on its own page.
 */
import { documentGenerationsOf } from './document-generation.js';
import { registerEngineSourceProvider, } from './engine-sources.js';
import { companyListOf } from './step-deadline.js';
const P = 'northstar.ready';
export const READY_PROVIDER = P;
export const READY_SOURCE = `${P}:source.to_bill`;
/** Each is worked out as its button would bill it now, so more records with
 * something open than this are not told. */
export const READY_LIMIT = 1_000;
export const READY = {
    record: `${P}:column.record`,
    title: `${P}:column.title`,
    type: `${P}:column.type`,
    customer: `${P}:column.customer`,
    button: `${P}:column.button`,
    amount: `${P}:column.amount`,
    currency: `${P}:column.currency`,
    since: `${P}:column.done_since`,
    note: `${P}:column.note`,
};
const local = (id) => id.split(':')[1].replaceAll('.', '_');
export const readyPartId = (operationId) => `${P}:part.${local(operationId)}`;
export const readyButtonOption = (operationId) => `${P}:button.${local(operationId)}`;
export const readyButtonsIn = (generations) => generations.filter((one) => !!one.readyStateIds?.length &&
    one.target.kind === 'bill' &&
    one.target.lines.kind !== 'time');
const rowsIn = (def, key) => {
    const found = def?.[key];
    return Array.isArray(found) ? found : [];
};
const target = (reference) => String(reference?.targetId);
/** The lists that tell what the customers of these buttons are called. */
export const customersOf = (revision, relationIds) => {
    const named = new Set(relationIds);
    const types = new Set(rowsIn(revision, 'relations').flatMap(({ relationId, targetEntity }) => named.has(String(relationId)) ? [target(targetEntity)] : []));
    return [...types].map((entityId) => ({
        queryId: query(entityId, 'list'),
        fieldIds: rowsIn(revision, 'queries').flatMap((one) => one.queryType === 'resolve' && target(one.sourceEntity) === entityId
            ? (one.resolveMatchKeys ?? []).map(({ field }) => target(field))
            : []),
    }));
};
/**
 * What tells how much of a record is billed: its lines, every paper such lines
 * go on with the lines of that paper, and the slips of what was taken. Without
 * one of them nothing is told, not even which records are done: a record billed
 * in full would stand there as one that is not.
 */
function billedBy(revision, button) {
    const { relationId } = button.target.lines;
    const relations = rowsIn(revision, 'relations');
    const papers = documentGenerationsOf(revision).flatMap(({ target: to }) => to.kind === 'bill' &&
        'relationId' in to.lines &&
        to.lines.relationId === relationId
        ? [to.documentEntityId]
        : []);
    const operation = (id) => rowsIn(revision, 'operations').find((one) => one.operationId === id);
    const taken = operation(button.target.lines
        .takeOperationId)?.lineStock;
    const slip = operation(taken?.slip?.issueOperation)?.documentPosting;
    const types = [
        button.sourceEntityId,
        readyLinesOf(button),
        ...papers.flatMap((paper) => [
            paper,
            ...relations.flatMap(({ ownership, sourceEntity, targetEntity }) => ownership === 'parentScopedChild' && target(targetEntity) === paper
                ? [target(sourceEntity)]
                : []),
        ]),
        ...(slip
            ? [
                slip.header.entity,
                ...relations.flatMap(({ relationId: id, sourceEntity }) => id === slip.lines.relation ? [target(sourceEntity)] : []),
            ]
            : []),
    ];
    const there = new Set(rowsIn(revision, 'queries').flatMap(({ queryId, lifecycle }) => lifecycle === 'retired' ? [] : [String(queryId)]));
    return [...new Set(types)]
        .flatMap((type) => [query(type, 'get'), query(type, 'list')])
        .filter((id) => there.has(id));
}
/** The line table a button bills. */
export const readyLinesOf = ({ target }) => target.lines.relationId
    .replace(':relation.', ':entity.')
    .replace(/_parent$/u, '');
const query = (entityId, kind) => `${entityId.replace(':entity.', ':query.')}_${kind}`;
registerEngineSourceProvider({
    provider: P,
    sources: (revision) => {
        const buttons = readyButtonsIn(documentGenerationsOf(revision)).flatMap((button) => {
            const listId = companyListOf(revision, button.sourceEntityId);
            return listId ? [{ button, listId }] : [];
        });
        if (buttons.length === 0)
            return [];
        const labels = new Map((revision.entities ?? []).map(({ entityId, label }) => [entityId, label]));
        const types = new Map(buttons.map(({ button: { sourceEntityId } }) => [
            sourceEntityId,
            labels.get(sourceEntityId) ?? sourceEntityId,
        ]));
        const options = (of) => [...of].map(([optionId, label]) => ({ optionId, label }));
        const columns = [
            {
                columnId: READY.record,
                label: 'Opens',
                value: {
                    kind: 'record',
                    typeIds: [...types.keys()],
                    title: { columnId: READY.title },
                },
                empty: true,
            },
            {
                columnId: READY.title,
                label: 'Record',
                value: { kind: 'text' },
                empty: true,
            },
            {
                columnId: READY.type,
                label: 'Kind',
                value: { kind: 'choice', options: options(types) },
            },
            {
                columnId: READY.customer,
                label: 'Customer',
                value: { kind: 'text' },
                empty: true,
                // Its name is the customer list's to tell, not the job's.
                rests: {
                    queryIds: [],
                    fieldIds: [],
                    names: customersOf(revision, buttons.map(({ button }) => button.target.counterpartyRelationId)),
                },
            },
            {
                columnId: READY.button,
                label: 'Billed by',
                value: {
                    kind: 'choice',
                    options: buttons.map(({ button }) => ({
                        optionId: readyButtonOption(button.operationId),
                        label: button.label,
                    })),
                },
            },
            {
                columnId: READY.amount,
                label: 'Still to bill, before tax',
                value: { kind: 'money', currency: { columnId: READY.currency } },
                empty: true,
                adds: true,
            },
            {
                columnId: READY.currency,
                label: 'Currency',
                value: { kind: 'text' },
                empty: true,
            },
            {
                columnId: READY.since,
                label: 'Done since',
                value: { kind: 'instant' },
                empty: true,
            },
            {
                columnId: READY.note,
                label: 'Note',
                value: { kind: 'text' },
                empty: true,
            },
        ];
        return [
            {
                sourceId: READY_SOURCE,
                label: 'Ready to bill',
                row: 'One record that is done, and not billed or billed only in part. A draft invoice counts as billed while it stands.',
                columns,
                standsFor: { columnId: READY.record },
                parts: buttons.map(({ button, listId }) => ({
                    partId: readyPartId(button.operationId),
                    label: `${types.get(button.sourceEntityId)}: ${button.label}`,
                    rests: {
                        queryIds: [listId],
                        readQueryIds: billedBy(revision, button),
                        fieldIds: [],
                    },
                })),
                speaksOf: 'now',
                companies: 'one',
                judged: true,
                ownStep: true,
                order: [
                    { columnId: READY.since, direction: 'ascending' },
                    { columnId: READY.title, direction: 'ascending' },
                ],
                limits: { rows: READY_LIMIT },
                ready: [
                    {
                        label: 'Ready to bill',
                        views: [
                            {
                                label: 'Still to bill',
                                columns: [
                                    READY.title,
                                    READY.customer,
                                    READY.amount,
                                    READY.since,
                                    ...(buttons.length > 1 ? [READY.button] : []),
                                    READY.note,
                                ],
                                // The one that was done first on top.
                                sort: [
                                    { column: READY.since, direction: 'ascending' },
                                    { column: READY.title, direction: 'ascending' },
                                ],
                                totals: [READY.amount],
                            },
                        ],
                    },
                ],
            },
        ];
    },
});
