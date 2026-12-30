"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.inspectionChange = exports.inspectionFields = exports.inspectionTransitions = exports.inspectionStates = exports.inspectionLinks = exports.inspectionEntity = exports.inspection = void 0;
exports.inspection = 'custom_goods_receipt_inspection';
exports.inspectionEntity = `northstar.app:entity.${exports.inspection}`;
exports.inspectionLinks = [
    { label: 'Goods receipt', target: 'goods_receipt', local: 'goods_receipt' },
    { label: 'Supplier', target: 'party', local: 'supplier' },
    { label: 'Item', target: 'item', local: 'item' },
    { label: 'Location', target: 'location', local: 'location' },
];
exports.inspectionStates = [
    { label: 'Pending', role: 'inProgress' },
    { label: 'Passed', role: 'success' },
    { label: 'Failed', role: 'blocked' },
    { label: 'Conditional', role: 'attention' },
    { label: 'Quarantined', role: 'blocked' },
    { label: 'Released', role: 'success' },
];
exports.inspectionTransitions = [
    { label: 'Pass', from: 'Pending', to: 'Passed' },
    { label: 'Fail', from: 'Pending', to: 'Failed' },
    { label: 'Pass conditionally', from: 'Pending', to: 'Conditional' },
    { label: 'Quarantine', from: 'Pending', to: 'Quarantined' },
    { label: 'Release', from: 'Quarantined', to: 'Released' },
];
exports.inspectionFields = [
    { label: 'Characteristic', type: 'text', required: true },
    { label: 'Measured value', type: 'number' },
    { label: 'Pass', type: 'yesNo' },
];
exports.inspectionChange = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Goods Receipt Inspection',
            companyOwnership: 'entityOwned',
            fields: [{ label: 'Name', type: 'text' }],
        },
        ...exports.inspectionLinks.map(({ label, target }) => ({
            kind: 'addLink',
            entity: exports.inspectionEntity,
            label,
            target: `northstar.app:entity.${target}`,
        })),
        {
            kind: 'addLineTable',
            entity: exports.inspectionEntity,
            label: 'Inspection results',
            fields: exports.inspectionFields,
        },
        {
            kind: 'declareLifecycle',
            entity: exports.inspectionEntity,
            initial: 'Pending',
            states: exports.inspectionStates,
            transitions: exports.inspectionTransitions,
        },
    ],
};
