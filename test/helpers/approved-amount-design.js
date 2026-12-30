"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.billing = exports.LINE = exports.TIME = exports.JOB = exports.design = exports.KEPT = exports.RATE = exports.PO = exports.ORDER = exports.TRIP = exports.VISIT = exports.EST = exports.relation = exports.field = exports.entity = void 0;
exports.approvedAmountRelease = approvedAmountRelease;
/**
 * APPROVED-AMOUNT-1: one company with estimates (an amount that is typed) and
 * visits (a fee worked out as hours by a rate they link to), both approved by
 * amount: above 500.00 a lead, above 999.99 the owner too. A visit can also be
 * done by its trip, whose own action moves it. The whole design is compiled once
 * and installed as one release, so the world stands in about two minutes.
 *
 * Disclosed fixture setup: as approve-by-amount-world.ts: staff accounts are
 * rows; people get their roles by the owner's signed decision.
 */
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("./application-before-stock-count-workflow.js");
const billable_fixture_js_1 = require("./billable-fixture.js");
const customization_fixture_js_1 = require("./customization-fixture.js");
const part_for_record_designs_js_1 = require("./part-for-record-designs.js");
/** Written here: the unit test reads this file and stands up no database. */
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
exports.entity = entity;
const field = (local) => `${NS}:field.${local}`;
exports.field = field;
const relation = (local) => `${NS}:relation.${local}`;
exports.relation = relation;
const cad = { type: 'money', currency: { kind: 'fixed', code: 'CAD' } };
exports.EST = 'custom_estimate';
exports.VISIT = 'custom_visit';
exports.TRIP = 'custom_trip';
exports.ORDER = 'custom_order';
exports.PO = 'purchase_order';
exports.RATE = 'custom_rate';
exports.KEPT = 'MODULE_APPROVED_AMOUNT_KEPT';
const lead = { kind: 'role', roleKey: 'lead' };
const steps = [
    { above: '500.00', approver: lead },
    { above: '999.99', approver: { kind: 'owner' } },
];
/** Draft, Approved, Sent; Reopen leads back from Approved only. */
const lifecycle = (of) => ({
    kind: 'declareLifecycle',
    entity: (0, exports.entity)(of),
    initial: 'Draft',
    states: ['Draft', 'Approved', 'Sent'].map((label) => ({ label })),
    transitions: [
        { label: 'Approve', from: 'Draft', to: 'Approved' },
        { label: 'Reopen', from: 'Approved', to: 'Draft' },
        { label: 'Send', from: 'Approved', to: 'Sent' },
    ],
});
const sendAt = (of, asks) => ({
    kind: 'extendLifecycle',
    entity: (0, exports.entity)(of),
    states: [],
    transitions: [
        { label: 'Send at', from: 'Approved', to: 'Sent', asks: [(0, exports.field)(asks)] },
    ],
});
const recordType = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text' }, ...fields],
});
const link = (of, label, target) => ({
    kind: 'addLink',
    entity: (0, exports.entity)(of),
    label,
    target: (0, exports.entity)(target),
});
const approval = (of, amount) => ({
    kind: 'requireApproval',
    entity: (0, exports.entity)(of),
    action: 'Approve',
    ...(amount ? { amount: { fieldId: (0, exports.field)(amount) }, steps } : {}),
});
const may = (local) => `${NS}:permission.${local}`;
/** Applied in order, each as one change. */
exports.design = [
    [
        recordType('Estimate', [
            { label: 'Amount', ...cad },
            { label: 'Words', type: 'text' },
        ]),
        recordType('Rate', [{ label: 'Per hour', ...cad }]),
        recordType('Visit', [
            { label: 'Hours', type: 'decimal', scale: 2 },
            { label: 'Fee', ...cad },
            { label: 'Words', type: 'text' },
        ]),
        recordType('Trip', []),
        recordType('Order', [{ label: 'Price', ...cad }]),
        link(exports.VISIT, 'Rate', exports.RATE),
        link(exports.TRIP, 'Visit', exports.VISIT),
        link(exports.ORDER, 'Estimate', exports.EST),
        link(exports.ORDER, 'Purchase', exports.PO),
    ],
    [
        lifecycle(exports.EST),
        lifecycle(exports.VISIT),
        {
            ...lifecycle(exports.TRIP),
            states: ['Draft', 'Sent'].map((label) => ({ label })),
            transitions: [{ label: 'Finish', from: 'Draft', to: 'Sent' }],
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, exports.entity)(exports.VISIT),
            value: {
                kind: 'derived',
                fieldId: (0, exports.field)(`${exports.VISIT}_fee`),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: (0, exports.field)(`${exports.VISIT}_hours`) },
                    right: {
                        kind: 'path',
                        relationIds: [(0, exports.relation)(`${exports.VISIT}_rate`)],
                        fieldId: (0, exports.field)(`${exports.RATE}_per_hour`),
                    },
                },
            },
        },
    ],
    [
        sendAt(exports.EST, `${exports.EST}_amount`),
        sendAt(exports.VISIT, `${exports.VISIT}_hours`),
        {
            kind: 'addLinkedStep',
            entity: (0, exports.entity)(exports.TRIP),
            action: 'Finish',
            link: (0, exports.relation)(`${exports.TRIP}_visit`),
            operation: `${NS}:operation.${exports.VISIT}_action_send`,
        },
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make order',
            source: (0, exports.entity)(exports.EST),
            target: {
                kind: 'create',
                entity: (0, exports.entity)(exports.ORDER),
                backLink: (0, exports.relation)(`${exports.ORDER}_estimate`),
                header: [
                    { from: (0, exports.field)(`${exports.EST}_name`), to: (0, exports.field)(`${exports.ORDER}_name`) },
                    { from: (0, exports.field)(`${exports.EST}_amount`), to: (0, exports.field)(`${exports.ORDER}_price`) },
                ],
                repeat: 'once',
            },
        },
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Make delivery',
            source: (0, exports.entity)(exports.PO),
            target: {
                kind: 'create',
                entity: (0, exports.entity)(exports.ORDER),
                backLink: (0, exports.relation)(`${exports.ORDER}_purchase`),
                header: [
                    {
                        from: (0, exports.field)(`${exports.PO}_supplier_reference`),
                        to: (0, exports.field)(`${exports.ORDER}_name`),
                    },
                ],
                repeat: 'eachPress',
            },
        },
        approval(exports.EST),
        approval(exports.VISIT),
        { kind: 'requireApproval', entity: (0, exports.entity)(exports.PO), action: 'Release order' },
    ],
    [
        {
            kind: 'saveStaffRole',
            role: {
                roleKey: 'lead',
                label: 'Lead',
                applicationPermissions: [
                    ...[exports.EST, exports.VISIT].flatMap((of) => [
                        may(`${of}_approve_approve`),
                        may(`${of}_read`),
                    ]),
                    may('purchase_order_approve_release_order'),
                    may('purchase_order_read'),
                    may('purchase_order_line_read'),
                    may(`${exports.RATE}_read`),
                    may('legal_entity_read'),
                ],
            },
        },
    ],
    [
        approval(exports.EST, `${exports.EST}_amount`),
        approval(exports.VISIT, `${exports.VISIT}_fee`),
        {
            kind: 'requireApproval',
            entity: (0, exports.entity)(exports.PO),
            action: 'Release order',
            amount: { currencyCode: 'CAD' },
            steps,
        },
    ],
];
/** Time entries and jobs with lines, approved by amount and billed on invoices:
 * a time entry by Collect, the lines of a job by a bill button. */
exports.JOB = 'custom_job';
exports.TIME = 'custom_time_entry';
exports.LINE = `${exports.JOB}_lines`;
exports.billing = [
    ...(0, billable_fixture_js_1.billableTypes)().map(({ patches }) => patches),
    [
        {
            kind: 'addField',
            entity: billable_fixture_js_1.BILLABLE.time,
            field: { label: 'Fee', type: 'decimal', scale: 2 },
        },
        recordType('Job', [{ label: 'Currency', type: 'currency' }]),
        link(exports.JOB, 'Client', 'custom_client'),
    ],
    [
        lifecycle(exports.JOB),
        {
            kind: 'addLineTable',
            entity: (0, exports.entity)(exports.JOB),
            label: 'Lines',
            fields: [
                { label: 'Item', type: 'text' },
                { label: 'Price', ...cad, required: true },
            ],
        },
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: billable_fixture_js_1.BILLABLE.time,
            value: {
                kind: 'derived',
                fieldId: billable_fixture_js_1.BILLABLE.field('time_entry_fee'),
                expression: {
                    kind: 'arithmetic',
                    operator: 'multiply',
                    left: { kind: 'field', fieldId: billable_fixture_js_1.BILLABLE.field('time_entry_hours') },
                    right: { kind: 'field', fieldId: billable_fixture_js_1.BILLABLE.field('time_entry_rate') },
                },
            },
        },
    ],
    [
        {
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, exports.entity)(exports.JOB),
            value: {
                kind: 'total',
                label: 'Total',
                relationId: (0, exports.relation)(`${exports.LINE}_parent`),
                operator: 'sum',
                aggregandFieldId: (0, exports.field)(`${exports.LINE}_price`),
            },
        },
        (0, billable_fixture_js_1.collectBillable)(),
        {
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Bill lines',
            source: (0, exports.entity)(exports.JOB),
            target: {
                kind: 'bill',
                document: billable_fixture_js_1.BILLABLE.invoice,
                counterparty: (0, exports.relation)(`${exports.JOB}_client`),
                currency: { code: 'CAD' },
                lines: {
                    kind: 'relation',
                    relation: (0, exports.relation)(`${exports.LINE}_parent`),
                    amount: (0, exports.field)(`${exports.LINE}_price`),
                    role: { roleId: 'northstar.ledger:role.revenue' },
                },
                earned: { kind: 'pressDay' },
            },
        },
        approval(exports.JOB),
        approval(exports.TIME),
    ],
    [
        {
            kind: 'saveStaffRole',
            role: {
                roleKey: 'lead',
                label: 'Lead',
                applicationPermissions: [
                    ...[exports.JOB, exports.TIME].flatMap((of) => [
                        may(`${of}_approve_approve`),
                        may(`${of}_read`),
                    ]),
                    may(`${exports.LINE}_read`),
                    may('legal_entity_read'),
                ],
            },
        },
    ],
    [approval(exports.JOB, `${exports.JOB}_total`), approval(exports.TIME, `${exports.TIME}_fee`)],
];
/** What a change says of the order only the frozen design has. */
const ofOldOrder = (change) => /purchase_order[_"]|_purchase"/u.test(JSON.stringify(change));
const hasOldOrder = () => customization_fixture_js_1.firstPartyAuthored.entities.some(({ entityId }) => entityId === (0, exports.entity)(exports.PO));
/** A role keeps its other rights. */
const withoutOldRights = (change) => {
    const { role } = change;
    return role
        ? {
            ...change,
            role: {
                ...role,
                applicationPermissions: role.applicationPermissions.filter((right) => !right.includes(`.${exports.PO}`)),
            },
        }
        : change;
};
/** A design applied to the shipped application, as the one release installed. */
function approvedAmountRelease(asked = exports.design) {
    const changes = hasOldOrder()
        ? asked
        : asked.map((patches) => patches.map(withoutOldRights).filter((change) => !ofOldOrder(change)));
    const authored = changes.reduce((now, patches) => (0, part_for_record_designs_js_1.changed)(now, patches.length === 1 ? patches[0] : { kind: 'changeSet', patches }), customization_fixture_js_1.firstPartyAuthored);
    authored.package = customization_fixture_js_1.firstPartyAuthored.package;
    return (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored));
}
