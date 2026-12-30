/**
 * TICK-ACT-1: the reminders of unpaid documents that are due (SEND-MAIL-1), as
 * rows a company lists: one document a row, on the day one of the chosen days
 * has come. The row stands for the document, so "Send a reminder" is a button
 * over its ticked rows like any other.
 */
import { registerEngineSourceProvider, } from './engine-sources.js';
import { openDocumentTypes, } from './open-document-source.js';
import { reminderTypes } from './reminder-emails.js';
const P = 'northstar.reminders';
export const REMINDERS_PROVIDER = P;
export const REMINDERS_SOURCE = `${P}:source.due`;
export const REMINDERS_LIMIT = 5_000;
export const REMINDER = {
    record: `${P}:column.document`,
    title: `${P}:column.name`,
    number: `${P}:column.number`,
    type: `${P}:column.kind`,
    party: `${P}:column.party_record`,
    partyName: `${P}:column.party`,
    due: `${P}:column.due`,
    late: `${P}:column.days_late`,
    days: `${P}:column.reminder`,
    left: `${P}:column.left`,
    currency: `${P}:column.currency`,
    address: `${P}:column.address`,
    last: `${P}:column.last_reminder`,
};
export function reminderDueTypes(def) {
    const emails = new Map(reminderTypes(def).map(({ entityId, email }) => [entityId, email]));
    if (!emails.size)
        return [];
    return openDocumentTypes(def).flatMap((one) => {
        const email = emails.get(one.entityId);
        return email
            ? [
                {
                    ...one,
                    partId: one.partId.replace(/^[^:]+:/u, `${P}:`),
                    gateOperationId: email.operationId,
                    addressFieldId: email.addressFieldId ?? null,
                },
            ]
            : [];
    });
}
const text = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'text' },
    empty: true,
});
const days = (columnId, label) => ({
    columnId,
    label,
    value: { kind: 'count', unit: 'days' },
});
registerEngineSourceProvider({
    provider: P,
    sources: (revision) => {
        const types = reminderDueTypes(revision);
        if (!types.length)
            return [];
        return [
            {
                sourceId: REMINDERS_SOURCE,
                label: 'Reminders that are due',
                row: 'One unpaid document a reminder is due for.',
                columns: [
                    {
                        columnId: REMINDER.record,
                        label: 'Opens',
                        value: {
                            kind: 'record',
                            typeIds: types.map(({ entityId }) => entityId),
                            title: { columnId: REMINDER.title },
                        },
                    },
                    text(REMINDER.title, 'Document'),
                    text(REMINDER.number, 'Number'),
                    {
                        columnId: REMINDER.type,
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
                        columnId: REMINDER.party,
                        label: 'Customer (record)',
                        value: {
                            kind: 'record',
                            typeIds: [...new Set(types.map((one) => one.partyEntityId))],
                            title: { columnId: REMINDER.partyName },
                        },
                        empty: true,
                    },
                    text(REMINDER.partyName, 'Customer'),
                    { columnId: REMINDER.due, label: 'Due', value: { kind: 'date' } },
                    days(REMINDER.late, 'Days late'),
                    days(REMINDER.days, 'Reminder after'),
                    {
                        columnId: REMINDER.left,
                        label: 'Still to pay',
                        value: {
                            kind: 'money',
                            currency: { columnId: REMINDER.currency },
                        },
                        adds: true,
                    },
                    text(REMINDER.currency, 'Currency'),
                    text(REMINDER.address, 'Email address'),
                    text(REMINDER.last, 'The last one'),
                ],
                standsFor: { columnId: REMINDER.record },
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
                            one.balanceFieldId,
                            one.stateFieldId,
                            one.partyRelationId,
                            ...(one.dueFieldId ? [one.dueFieldId] : []),
                        ],
                        nameFieldIds: [
                            ...(one.nameFieldId ? [one.nameFieldId] : []),
                            one.partyNameFieldId,
                            ...(one.addressFieldId ? [one.addressFieldId] : []),
                        ],
                    },
                })),
                speaksOf: 'now',
                companies: 'one',
                narrowedBy: [REMINDER.record, REMINDER.party],
                order: [
                    { columnId: REMINDER.late, direction: 'descending' },
                    { columnId: REMINDER.number, direction: 'ascending' },
                ],
                limits: { rows: REMINDERS_LIMIT },
                ready: [
                    {
                        label: 'Reminders to send',
                        views: [
                            {
                                label: 'Due now',
                                columns: [
                                    REMINDER.title,
                                    REMINDER.partyName,
                                    REMINDER.number,
                                    ...(types.length > 1 ? [REMINDER.type] : []),
                                    REMINDER.left,
                                    REMINDER.due,
                                    REMINDER.late,
                                    REMINDER.days,
                                    REMINDER.address,
                                    REMINDER.last,
                                ],
                                sort: [{ column: REMINDER.late, direction: 'descending' }],
                            },
                        ],
                        // One email for each document, each named if it does not go.
                        buttons: [
                            {
                                label: 'Send a reminder',
                                does: 'sendReminder',
                                together: 'each',
                                asksInRow: ['ask.address'],
                            },
                        ],
                    },
                ],
            },
        ];
    },
});
