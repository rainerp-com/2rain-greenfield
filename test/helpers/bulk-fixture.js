"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.bulkRelease = exports.boxField = exports.BOX_OPENS = exports.BOX_AT = exports.CLAIM = exports.BOX = void 0;
/**
 * BULK-1: the release its tests run on: record types a company made itself,
 * one of them with a field of every kind. No runtime code knows these words.
 */
const line_host_fixture_js_1 = require("./line-host-fixture.js");
const ticked_buttons_js_1 = require("./ticked-buttons.js");
const role_reads_fixture_js_1 = require("./role-reads-fixture.js");
const view_condition_fixture_js_1 = require("./view-condition-fixture.js");
exports.BOX = 'custom_sample_box';
exports.CLAIM = 'custom_claim';
exports.BOX_AT = (0, view_condition_fixture_js_1.at)(`field.${exports.BOX}_at`);
exports.BOX_OPENS = (0, view_condition_fixture_js_1.at)(`field.${exports.BOX}_opens`);
const boxField = (field) => (0, view_condition_fixture_js_1.fieldOf)(exports.BOX, field);
exports.boxField = boxField;
const moment = (fieldId, label, kind) => (0, line_host_fixture_js_1.patch)({
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: (0, view_condition_fixture_js_1.entityOf)(exports.BOX) },
    fieldId,
    label,
    required: false,
    zoneSource: { kind, version: 'v1' },
});
/** `more`: changes of a test's own, behind these. */
const bulkRelease = (more = []) => (0, role_reads_fixture_js_1.roleReadsRelease)(...view_condition_fixture_js_1.types, role_reads_fixture_js_1.ownJobs, (0, role_reads_fixture_js_1.hide)(view_condition_fixture_js_1.BILL, view_condition_fixture_js_1.LEFT), (0, line_host_fixture_js_1.patch)({
    kind: 'addRecordType',
    label: 'Sample box',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Count', type: 'decimal', scale: 0 },
        { label: 'Weight', type: 'quantity', scale: 2, unit: 'kg' },
        { label: 'Size', type: 'decimal', scale: 3 },
        {
            label: 'Price',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
        },
        { label: 'Kept', type: 'yesNo' },
        { label: 'Kind', type: 'choice', options: ['Wood', 'Steel'] },
        { label: 'Day', type: 'date' },
    ],
}), (0, line_host_fixture_js_1.patch)({
    kind: 'addRecordType',
    label: 'Claim',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
}), (0, line_host_fixture_js_1.patch)({
    kind: 'addLineTable',
    entity: (0, view_condition_fixture_js_1.entityOf)(exports.CLAIM),
    label: 'Parts',
    fields: [
        { label: 'What', type: 'text' },
        {
            label: 'Amount',
            type: 'money',
            currency: { kind: 'fixed', code: 'CAD' },
            required: true,
        },
    ],
}), (0, line_host_fixture_js_1.patch)({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, view_condition_fixture_js_1.entityOf)(exports.CLAIM),
    value: {
        kind: 'total',
        label: 'Total',
        relationId: (0, view_condition_fixture_js_1.at)(`relation.${exports.CLAIM}_lines_parent`),
        operator: 'sum',
        aggregandFieldId: (0, view_condition_fixture_js_1.fieldOf)(`${exports.CLAIM}_lines`, 'amount'),
    },
}), (0, line_host_fixture_js_1.patch)({
    kind: 'declareLifecycle',
    entity: (0, view_condition_fixture_js_1.entityOf)(exports.CLAIM),
    initial: 'Open',
    states: [{ label: 'Open' }, { label: 'Agreed' }],
    transitions: [{ label: 'Agree', from: 'Open', to: 'Agreed' }],
}), 
// It says itself what amount it is about.
(0, line_host_fixture_js_1.patch)({
    kind: 'requireApproval',
    entity: (0, view_condition_fixture_js_1.entityOf)(exports.CLAIM),
    action: 'Agree',
    amount: { fieldId: (0, view_condition_fixture_js_1.fieldOf)(exports.CLAIM, 'total') },
    steps: [{ above: '1000.00', approver: { kind: 'owner' } }],
}), moment(exports.BOX_AT, 'At', 'perRecordIana'), moment(exports.BOX_OPENS, 'Opens', 'companyBusinessCalendar'), 
// The company's own button over its list, made as Customize makes it.
(authored) => (0, line_host_fixture_js_1.patch)({
    ...(0, ticked_buttons_js_1.tickedButton)(authored, {
        list: (0, view_condition_fixture_js_1.at)(`surface.${exports.BOX}_list`),
        label: 'Reprice',
        action: (0, view_condition_fixture_js_1.at)(`operation.${exports.BOX}_update`),
        together: 'each',
        askOnce: [(0, exports.boxField)('price'), (0, exports.boxField)('day')],
    }),
    // The same release each time it is made.
    actionId: (0, view_condition_fixture_js_1.at)('action.custom_reprice'),
    revisionId: 'b0ca0000-0000-4000-8000-000000000002',
}), ...more.map((one) => (0, line_host_fixture_js_1.patch)(one)));
exports.bulkRelease = bulkRelease;
