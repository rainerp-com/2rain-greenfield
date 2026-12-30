"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const change_title_js_1 = require("../../packages/postgres-provider/src/change-title.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
// OWNER-JOURNEYS-5 review round (ruling 4, F3): a saved design is named by the
// record type and what changes, the same on Customize (the owner's or the
// assistant's request line) and on Decisions (the owner's or a second
// approver's row), from the change's own payload.
const design = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Outgoing funds',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text', required: true }],
        },
        { kind: 'addLink', entity: 'e', target: 't', label: 'Supplier' },
        { kind: 'addLineTable', entity: 'e', label: 'Allocate funds', fields: [] },
    ],
};
(0, node_test_1.default)('a design is named by its record type and "new record type", and counts the rest', () => {
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)(design), 'Outgoing funds: new record type and 2 more changes');
    // Whatever order its members come in.
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({ ...design, patches: [...design.patches].reverse() }), 'Outgoing funds: new record type and 2 more changes');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({ kind: 'changeSet', patches: [design.patches[0]] }), 'Outgoing funds: new record type');
});
// BATCH-250B (review R7): every record type a set creates is named (the
// first three, then "and N more"), and a staff role or any other change in
// the same set is counted, never hidden under the first record type's name.
(0, node_test_1.default)('a set creating several record types names each of them', () => {
    const type = (label) => ({ kind: 'addRecordType', label });
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({
        kind: 'changeSet',
        patches: [
            type('Dispatch orders'),
            { kind: 'addLink', label: 'Customer' },
            type('Customer bill'),
        ],
    }), 'Dispatch orders and Customer bill: new record types and 1 more change');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({
        kind: 'changeSet',
        patches: [type('A'), type('B'), type('C')],
    }), 'A, B and C: new record types');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({
        kind: 'changeSet',
        patches: [
            type('A'),
            type('B'),
            type('C'),
            type('D'),
            { kind: 'saveStaffRole', role: { label: 'Picker' } },
        ],
    }), 'A and 3 more: new record types and 1 more change');
});
(0, node_test_1.default)('Customize and Decisions say the same words for the same change', () => {
    const payload = Buffer.from(JSON.stringify(design));
    // Decisions: the terms the person's review shows (one patch, its change).
    const terms = {
        targets: [
            {
                diff: 'Entries of "Outgoing funds" count toward …',
                patches: [{ patch: 'p', change: design }],
            },
        ],
    };
    strict_1.default.equal((0, staff_identity_js_1.customizeDecisionTitle)(terms), (0, change_title_js_1.customizeChangeTitleFromPayload)(payload));
    strict_1.default.equal((0, staff_identity_js_1.customizeDecisionTitle)(terms), 'Outgoing funds: new record type and 2 more changes');
    // An upgrade's several patches read as one change set.
    strict_1.default.equal((0, staff_identity_js_1.customizeDecisionTitle)({
        targets: [
            {
                patches: [
                    { change: design.patches[1] },
                    { change: design.patches[0] },
                ],
            },
        ],
    }), 'Outgoing funds: new record type and 1 more change');
    // Terms naming no patch leave the database's label in place.
    strict_1.default.equal((0, staff_identity_js_1.customizeDecisionTitle)({ targets: [{ diff: 'x' }] }), undefined);
});
(0, node_test_1.default)('single changes keep their words; nothing reads "Linked change"', () => {
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({ kind: 'addField', field: { label: 'Dock <note>' } }), 'New field Dock <note>');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({ kind: 'saveStaffRole', role: { label: 'Picker' } }), 'Staff role Picker');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({ kind: 'addLink', label: 'Supplier' }), 'Supplier: new link');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({
        kind: 'changeSet',
        patches: [
            { kind: 'addLink', label: 'Supplier' },
            { kind: 'addLineTable', label: 'Entries' },
        ],
    }), 'Supplier: new link and 1 more change');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({
        kind: 'changeSet',
        patches: [{ kind: 'narrowPermission' }],
    }), '1 change together');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({ kind: 'narrowPermission' }), 'A change to the application');
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitleFromPayload)('not json'), 'A change to the application');
    // A label is one line of at most 80 characters.
    strict_1.default.equal((0, change_title_js_1.customizeChangeTitle)({
        kind: 'addRecordType',
        label: 'A\n' + 'b'.repeat(100),
    }), ('A ' + 'b'.repeat(100)).slice(0, 80) + ': new record type');
});
