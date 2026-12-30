"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sendingChange = exports.DUE = exports.VISIT = exports.WORK_PDF = exports.work = exports.WORK = exports.ADDRESS = exports.PARTY = exports.N = void 0;
exports.sendingApplication = sendingApplication;
/**
 * ROLE-SEND-1: the application of its email tests. A fee note with an Issue
 * and reminders, and a job sheet that prints a total made of a rate; both go
 * to a customer whose email address stands in a field the company added, so no
 * role is shown it. Names and amounts are test data only.
 */
const document_email_fixture_js_1 = require("./document-email-fixture.js");
const document_email_changes_js_1 = require("./document-email-changes.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
exports.N = 'northstar.app:';
exports.PARTY = `${exports.N}entity.party`;
exports.ADDRESS = `${exports.N}field.custom_party_email`;
exports.WORK = `${exports.N}entity.custom_work`;
const work = (local) => `${exports.N}field.custom_work_${local}`;
exports.work = work;
exports.WORK_PDF = `${exports.N}template.custom_work_pdf`;
exports.VISIT = `${exports.N}entity.custom_visit`;
exports.DUE = (0, open_item_fixture_js_1.note)('due_date');
const role = (roleKey, label, of) => ({
    kind: 'saveStaffRole',
    role: {
        roleKey,
        label,
        applicationPermissions: [`${exports.N}permission.custom_${of}_read`],
    },
});
/** The counter does not see the rate; a technician sees only own visits. */
const sendingRoles = [
    role('counter', 'Counter', 'work'),
    role('technician', 'Technician', 'visit'),
    {
        kind: 'declareRoleReads',
        roleKey: 'counter',
        entity: exports.WORK,
        hiddenFields: [(0, exports.work)('rate')],
    },
    {
        kind: 'declareRoleReads',
        roleKey: 'technician',
        entity: exports.VISIT,
        hiddenFields: [],
        ownBy: `${exports.N}relation.custom_visit_technician`,
    },
];
function sendingApplication() {
    const fixture = (0, open_item_fixture_js_1.openItemAuthored)({
        counterparty: exports.PARTY,
        extraPatches: [
            {
                kind: 'addField',
                entity: open_item_fixture_js_1.NOTE,
                field: { label: 'Due date', type: 'date' },
            },
            {
                kind: 'addField',
                entity: exports.PARTY,
                field: { label: 'Email', type: 'text' },
            },
            {
                kind: 'addRecordType',
                label: 'Work',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Rate', type: 'decimal', scale: 2 },
                    { label: 'Total', type: 'decimal', scale: 2 },
                ],
            },
            {
                kind: 'addLink',
                entity: exports.WORK,
                label: 'Customer',
                target: exports.PARTY,
                required: false,
            },
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: exports.WORK,
                value: {
                    kind: 'derived',
                    fieldId: (0, exports.work)('total'),
                    expression: {
                        kind: 'arithmetic',
                        operator: 'multiply',
                        left: { kind: 'field', fieldId: (0, exports.work)('rate') },
                        right: { kind: 'decimalLiteral', value: '3' },
                    },
                },
            },
            {
                kind: 'declareLifecycle',
                entity: exports.WORK,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Done' }],
                transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
            },
            {
                kind: 'addRecordType',
                label: 'Visit',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            ...['Customer', 'Technician'].map((label) => ({
                kind: 'addLink',
                entity: exports.VISIT,
                label,
                target: exports.PARTY,
                required: false,
            })),
            {
                kind: 'declareLifecycle',
                entity: exports.VISIT,
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Done' }],
                transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
            },
            ...sendingRoles,
        ],
    });
    const def = fixture.authored;
    const charge = def.openItems.find((i) => i.entityId === open_item_fixture_js_1.NOTE);
    charge.documentDateFieldId = (0, open_item_fixture_js_1.note)('document_date');
    charge.dueDateFieldId = exports.DUE;
    return fixture;
}
exports.sendingChange = {
    kind: 'changeSet',
    patches: [
        (0, document_email_changes_js_1.pdfLayout)('custom_fee_note', 'custom_fee_note_pdf', 'Fee note PDF', 'invoice', [
            { fieldId: (0, open_item_fixture_js_1.note)('name'), label: 'For' },
            { fieldId: (0, open_item_fixture_js_1.note)('total'), label: 'Total' },
        ], 'custom_fee_note_number'),
        // Prints the total and not the rate it is made of.
        (0, document_email_changes_js_1.pdfLayout)('custom_work', 'custom_work_pdf', 'Work sheet', 'quote', [{ fieldId: (0, exports.work)('total'), label: 'Total' }], 'custom_work_name'),
        (0, document_email_fixture_js_1.noteEmail)({
            address: exports.ADDRESS,
            template: document_email_fixture_js_1.NOTE_PDF,
            remindDays: '7, 14',
            remindSubject: 'Reminder: {number}',
            remindWords: 'Hello {customer},\n\n{owed} of {number} is still open. It was due on {due}.',
        }),
        (0, document_email_changes_js_1.pdfLayout)('custom_visit', 'custom_visit_pdf', 'Visit sheet', 'quote', [{ fieldId: `${exports.N}field.custom_visit_name`, label: 'Visit' }], 'custom_visit_name'),
        {
            kind: 'declareDocumentEmail',
            entity: exports.VISIT,
            template: `${exports.N}template.custom_visit_pdf`,
            customer: `${exports.N}relation.custom_visit_customer`,
            address: exports.ADDRESS,
            finalAction: `${exports.N}operation.custom_visit_action_finish`,
            stages: [`${exports.N}state.custom_visit_done`],
            subject: 'Visit {number}',
            words: 'Hello {customer},\n\nThe sheet of {number} is attached.',
        },
        {
            kind: 'declareDocumentEmail',
            entity: exports.WORK,
            template: exports.WORK_PDF,
            customer: `${exports.N}relation.custom_work_customer`,
            address: exports.ADDRESS,
            finalAction: `${exports.N}operation.custom_work_action_finish`,
            stages: [`${exports.N}state.custom_work_done`],
            subject: 'Work {number}',
            words: 'Hello {customer},\n\nThe sheet of {number} is attached.',
        },
    ],
};
