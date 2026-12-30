"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCheck = exports.rentalWithBoard = exports.rentalEntity = exports.opportunity = exports.wrongLeave = exports.leave = exports.leaveFields = exports.draft = exports.byId = exports.NS = void 0;
exports.receiptWorkflow = receiptWorkflow;
const node_crypto_1 = require("node:crypto");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
exports.NS = 'northstar.app';
const byId = (id) => {
    const found = build_eval_cases_js_1.BUILD_CASES.find((c) => c.id === id);
    if (!found)
        throw new Error(`no case ${id}`);
    return found;
};
exports.byId = byId;
const draft = (input) => () => ({
    toolCalls: [{ name: index_js_1.DRAFT_CUSTOMIZATION_TOOL, input }],
});
exports.draft = draft;
exports.leaveFields = [
    { label: 'Employee name', type: 'text' },
    {
        label: 'Leave type',
        type: 'choice',
        options: ['Vacation', 'Sick', 'Unpaid'],
    },
    { label: 'Start date', type: 'date' },
    { label: 'End date', type: 'date' },
    { label: 'Number of days', type: 'number' },
];
exports.leave = {
    kind: 'changeSet',
    patches: [
        { kind: 'addRecordType', label: 'Leave request', fields: exports.leaveFields },
        {
            kind: 'declareLifecycle',
            entity: `${exports.NS}:entity.custom_leave_request`,
            initial: 'Requested',
            states: [
                { label: 'Requested', role: 'inProgress' },
                { label: 'Approved', role: 'success' },
                { label: 'Rejected', role: 'blocked' },
            ],
            transitions: [
                { from: 'Requested', to: 'Approved', label: 'Approve' },
                { from: 'Requested', to: 'Rejected', label: 'Reject' },
            ],
        },
    ],
};
exports.wrongLeave = {
    kind: 'addRecordType',
    label: 'Leave request',
    fields: exports.leaveFields.filter((field) => field.label !== 'End date'),
};
const opportunity = (lostLabels) => {
    const entity = `${exports.NS}:entity.custom_opportunity`;
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Opportunity',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text' },
                    { label: 'Estimated value', type: 'number' },
                    { label: 'Expected close date', type: 'date' },
                ],
            },
            {
                kind: 'addLink',
                entity,
                label: 'Customer',
                target: `${exports.NS}:entity.party`,
            },
            {
                kind: 'declareLifecycle',
                entity,
                initial: 'Lead',
                states: [
                    { label: 'Lead', role: 'inProgress' },
                    { label: 'Qualified', role: 'inProgress' },
                    { label: 'Proposal', role: 'inProgress' },
                    { label: 'Won', role: 'success' },
                    { label: 'Lost', role: 'blocked' },
                ],
                transitions: [
                    { from: 'Lead', to: 'Qualified', label: 'Qualify' },
                    { from: 'Qualified', to: 'Proposal', label: 'Send proposal' },
                    { from: 'Proposal', to: 'Won', label: 'Mark won' },
                    ...['Lead', 'Qualified', 'Proposal'].map((from, index) => ({
                        from,
                        to: 'Lost',
                        label: lostLabels[index],
                    })),
                ],
            },
        ],
    };
};
exports.opportunity = opportunity;
exports.rentalEntity = `${exports.NS}:entity.custom_rental_contract`;
exports.rentalWithBoard = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Rental contract',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Contract number', type: 'text' },
                { label: 'Start date', type: 'date' },
            ],
        },
        {
            kind: 'addLineTable',
            entity: exports.rentalEntity,
            label: 'Contract lines',
            fields: [
                { label: 'Equipment', type: 'text' },
                { label: 'Daily rate', type: 'number' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: exports.rentalEntity,
            initial: 'Quote',
            states: [
                { label: 'Quote', role: 'inProgress' },
                { label: 'On rent', role: 'inProgress' },
                { label: 'Closed', role: 'success' },
            ],
            transitions: [
                { from: 'Quote', to: 'On rent', label: 'Start rental' },
                { from: 'On rent', to: 'Closed', label: 'Close' },
            ],
        },
        {
            kind: 'addBoardViewRevision',
            entity: exports.rentalEntity,
            label: 'Contracts board',
        },
    ],
};
exports.createCheck = `${exports.NS}:operation.custom_receipt_check_create`;
const GOODS_RECEIPT = `${exports.NS}:entity.custom_goods_receipt`;
/** Starts when one of the company's own goods receipts is received. */
function receiptWorkflow() {
    const event = {
        type: 'recordTransitioned',
        eventId: (0, node_crypto_1.randomUUID)(),
        recordTypeId: GOODS_RECEIPT,
        recordId: (0, node_crypto_1.randomUUID)(),
        fromStateId: `${exports.NS}:state.custom_goods_receipt_expected`,
        toStateId: `${exports.NS}:state.custom_goods_receipt_received`,
        legalEntityId: agent_world_js_1.COMPANY,
    };
    const input = {
        recordId: event.eventId,
        legalEntityId: event.legalEntityId,
        values: { [`${exports.NS}:field.custom_receipt_check_name`]: 'Receipt check' },
        relations: {
            [`${exports.NS}:relation.custom_receipt_check_goods_receipt`]: event.recordId,
        },
    };
    return {
        kind: 'saveWorkflow',
        workflow: {
            schemaVersion: 'v6',
            workflowId: 'receipt-check',
            trigger: {
                kind: 'recordTransitioned',
                triggerVersion: 'v1',
                recordTypeId: GOODS_RECEIPT,
                toStateId: event.toStateId,
            },
            grants: { operations: [exports.createCheck], queries: [] },
        },
        body: `sdk.operation('${exports.createCheck}', { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { '${exports.NS}:field.custom_receipt_check_name': 'Receipt check' }, relations: { '${exports.NS}:relation.custom_receipt_check_goods_receipt': event.recordId } });`,
        fixtures: [
            {
                event,
                effects: [
                    {
                        call: { kind: 'operation', id: exports.createCheck, input },
                        result: {
                            outcome: 'succeeded',
                            readBack: { recordId: event.eventId, revision: 1, values: {} },
                        },
                    },
                ],
            },
        ],
    };
}
