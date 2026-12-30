/**
 * TICK-ACT-1: what REPEAT-BILL-1 lets a company list: the draft invoices that
 * were prepared and wait for a person, the records nothing could be prepared
 * for, and the days the daily run looked. Checking, dating and issuing are
 * ordinary buttons over the ticked rows of such a list.
 */
import { registerEngineSourceProvider, } from './engine-sources.js';
import { preparedPresses } from './rate-plans-of.js';
import { rows, target } from './record-fact.js';
import { customersOf } from './ready-source.js';
import { recordReadQuery } from './record-read-query.js';
import { companyListOf } from './step-deadline.js';
const P = 'northstar.prepared';
export const PREPARED_PROVIDER = P;
export const PREPARED_DRAFTS_SOURCE = `${P}:source.drafts`;
export const PREPARED_LEFT_SOURCE = `${P}:source.not_prepared`;
export const PREPARED_RUNS_SOURCE = `${P}:source.daily_runs`;
/** More drafts than this waiting in one company are not told in part. */
export const PREPARED_LIMIT = 1_000;
export const PREPARED = {
    document: `${P}:column.document`,
    customer: `${P}:column.customer`,
    record: `${P}:column.for_record`,
    recordName: `${P}:column.for_name`,
    period: `${P}:column.period`,
    from: `${P}:column.period_from`,
    amount: `${P}:column.amount`,
    currency: `${P}:column.currency`,
    why: `${P}:column.why`,
    note: `${P}:column.note`,
    dated: `${P}:column.dated`,
    made: `${P}:column.made`,
    can: `${P}:column.can_issue`,
};
export const PREPARED_LEFT = {
    record: `${P}:column.record`,
    name: `${P}:column.name`,
    what: `${P}:column.what`,
    byHand: `${P}:column.by_hand`,
    day: `${P}:column.day`,
    credit: `${P}:column.credit_record`,
    creditName: `${P}:column.credit`,
};
export const PREPARED_RUN = {
    day: `${P}:column.run_day`,
    type: `${P}:column.run_for`,
    said: `${P}:column.run_said`,
    holder: `${P}:column.run_holder`,
    stopped: `${P}:column.run_stopped`,
};
export const preparedPartId = (generateOperationId) => `${P}:part.${generateOperationId.split(':')[1].replaceAll('.', '_')}`;
const text = (columnId, label, shown = false) => ({
    columnId,
    label,
    value: { kind: 'text' },
    empty: true,
    ...(shown && { known: 'shown' }),
});
const record = (columnId, label, typeIds, title) => ({
    columnId,
    label,
    value: {
        kind: 'record',
        typeIds: [...new Set(typeIds)],
        title: { columnId: title },
    },
    empty: true,
});
registerEngineSourceProvider({
    provider: P,
    sources: (revision) => {
        const presses = preparedPresses(revision).flatMap((press) => {
            const listId = companyListOf(revision, press.documentEntityId);
            return listId ? [{ ...press, listId }] : [];
        });
        if (!presses.length)
            return [];
        const labels = new Map(rows(revision, 'entities').map((one) => [
            String(one.entityId),
            String(one.label ?? one.entityId),
        ]));
        const read = (entityId) => {
            const query = recordReadQuery(revision, entityId);
            return query ? [query.queryId] : [];
        };
        const items = rows(revision, 'openItems');
        /** The type of the lines of an invoice, by their link to it. */
        const linesOf = (documentEntityId) => {
            const links = items.flatMap((item) => {
                const lines = item.lines;
                return item.entityId === documentEntityId && lines?.relationId
                    ? [lines.relationId]
                    : [];
            });
            return rows(revision, 'relations').flatMap((relation) => links.includes(String(relation.relationId))
                ? [target(relation.sourceEntity)]
                : []);
        };
        // Every invoice counts: who is kept to their own is told nothing. The reader
        // asks the prices themselves, as the draft was made with them.
        const rests = ({ listId, billedEntityId, documentEntityId, }) => ({
            queryIds: [listId],
            wholeQueryIds: [listId],
            readQueryIds: [
                ...read(billedEntityId),
                ...read(documentEntityId),
                ...linesOf(documentEntityId).flatMap(read),
            ],
            fieldIds: [],
        });
        const parts = presses.map((press) => ({
            partId: preparedPartId(press.generateOperationId),
            label: labels.get(press.billedEntityId) ?? press.billedEntityId,
            rests: rests(press),
        }));
        const documents = presses.map((one) => one.documentEntityId);
        const billed = presses.map((one) => one.billedEntityId);
        const dates = [
            ...new Set(items.flatMap((item) => documents.includes(String(item.entityId)) && item.documentDateFieldId
                ? [String(item.documentDateFieldId)]
                : [])),
        ];
        const credits = items.flatMap((item) => item.credits ? [String(item.entityId)] : []);
        const common = {
            parts,
            speaksOf: 'now',
            companies: 'one',
            judged: true,
            ownStep: true,
            limits: { rows: PREPARED_LIMIT },
        };
        const shown = [
            PREPARED.customer,
            PREPARED.recordName,
            PREPARED.period,
            PREPARED.amount,
            PREPARED.why,
            PREPARED.note,
            PREPARED.dated,
            PREPARED.made,
        ];
        return [
            {
                ...common,
                sourceId: PREPARED_DRAFTS_SOURCE,
                label: 'Prepared invoices',
                row: 'One draft invoice that was prepared because it was due, and that nobody has issued yet.',
                columns: [
                    record(PREPARED.document, 'Opens', documents, PREPARED.customer),
                    {
                        ...text(PREPARED.customer, 'Customer', true),
                        rests: {
                            queryIds: [],
                            fieldIds: [],
                            names: customersOf(revision, items.flatMap((item) => documents.includes(String(item.entityId))
                                ? [String(item.counterpartyRelationId)]
                                : [])),
                        },
                    },
                    record(PREPARED.record, 'For (record)', billed, PREPARED.recordName),
                    text(PREPARED.recordName, 'For', true),
                    text(PREPARED.period, 'Period'),
                    {
                        columnId: PREPARED.from,
                        label: 'Period begins',
                        value: { kind: 'instant' },
                    },
                    {
                        columnId: PREPARED.amount,
                        label: 'Amount before tax',
                        value: { kind: 'money', currency: { columnId: PREPARED.currency } },
                        adds: true,
                    },
                    text(PREPARED.currency, 'Currency'),
                    text(PREPARED.why, 'Why now'),
                    text(PREPARED.note, 'Read this first', true),
                    {
                        columnId: PREPARED.dated,
                        label: 'Dated',
                        value: { kind: 'date' },
                        empty: true,
                        known: 'shown',
                    },
                    text(PREPARED.made, 'Prepared'),
                    {
                        columnId: PREPARED.can,
                        label: 'Can be issued now',
                        value: { kind: 'yesNo' },
                        known: 'shown',
                    },
                ],
                standsFor: { columnId: PREPARED.document },
                actsWhen: { columnId: PREPARED.can },
                // Of one record the oldest period goes first, and nothing overtakes it.
                inTurn: { columnId: PREPARED.record },
                order: [{ columnId: PREPARED.from, direction: 'ascending' }],
                ready: [
                    {
                        label: 'Ready to check',
                        views: [
                            { label: 'To check', columns: shown, totals: [PREPARED.amount] },
                        ],
                        buttons: [
                            { label: 'Prepare what is due', does: 'prepareDue' },
                            { label: 'Issue', does: 'issueBill', together: 'each' },
                            {
                                label: 'Give them a date',
                                does: 'setField',
                                together: 'each',
                                asksOnce: dates,
                            },
                        ],
                    },
                ],
            },
            {
                ...common,
                sourceId: PREPARED_LEFT_SOURCE,
                label: 'Not prepared',
                row: 'One record of which something is due and no draft invoice could be prepared, or that a person has to do by hand.',
                columns: [
                    record(PREPARED_LEFT.record, 'Opens', billed, PREPARED_LEFT.name),
                    text(PREPARED_LEFT.name, 'Record', true),
                    text(PREPARED_LEFT.what, 'Why, or what to do'),
                    {
                        columnId: PREPARED_LEFT.byHand,
                        label: 'A person does it',
                        value: { kind: 'yesNo' },
                    },
                    {
                        columnId: PREPARED_LEFT.day,
                        label: 'Tried on',
                        value: { kind: 'date' },
                    },
                    // One row for each credit that is drafted for it and not issued yet.
                    ...(credits.length
                        ? [
                            record(PREPARED_LEFT.credit, 'Drafted credit (record)', credits, PREPARED_LEFT.creditName),
                            text(PREPARED_LEFT.creditName, 'Drafted credit'),
                        ]
                        : []),
                ],
                standsFor: { columnId: PREPARED_LEFT.record },
                order: [
                    { columnId: PREPARED_LEFT.byHand, direction: 'descending' },
                    { columnId: PREPARED_LEFT.day, direction: 'descending' },
                ],
                ready: [
                    {
                        label: 'Not prepared',
                        views: [
                            {
                                label: 'All',
                                columns: [
                                    PREPARED_LEFT.name,
                                    PREPARED_LEFT.what,
                                    PREPARED_LEFT.byHand,
                                    PREPARED_LEFT.day,
                                    ...(credits.length ? [PREPARED_LEFT.creditName] : []),
                                ],
                            },
                        ],
                    },
                ],
            },
            {
                ...common,
                sourceId: PREPARED_RUNS_SOURCE,
                label: 'Days of the daily run',
                row: 'One day the daily run prepared invoices, or why it did not.',
                columns: [
                    text(PREPARED_RUN.said, 'What happened'),
                    {
                        columnId: PREPARED_RUN.day,
                        label: 'Day',
                        value: { kind: 'text' },
                    },
                    {
                        columnId: PREPARED_RUN.type,
                        label: 'For',
                        value: {
                            kind: 'choice',
                            options: [...new Set(billed)].map((optionId) => ({
                                optionId,
                                label: labels.get(optionId) ?? optionId,
                            })),
                        },
                    },
                    text(PREPARED_RUN.holder, 'In the name of'),
                    text(PREPARED_RUN.stopped, 'Why it does not run now'),
                ],
                order: [{ columnId: PREPARED_RUN.day, direction: 'descending' }],
                ready: [
                    {
                        label: 'Daily run',
                        views: [
                            {
                                label: 'Its last days',
                                columns: [
                                    PREPARED_RUN.said,
                                    PREPARED_RUN.day,
                                    PREPARED_RUN.type,
                                    PREPARED_RUN.holder,
                                    PREPARED_RUN.stopped,
                                ],
                            },
                        ],
                    },
                ],
            },
        ];
    },
});
