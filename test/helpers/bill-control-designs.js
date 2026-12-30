"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.controlled = exports.billControl = exports.limits = exports.roles = exports.plainApproval = exports.OWNER = exports.CHECKER = exports.role = exports.checks = exports.COUNTED_IN = exports.units = exports.NAMES_AGREED = exports.agreements = exports.right = exports.relation = exports.field = exports.LOOM = exports.BILL_LINES = exports.BILL = void 0;
exports.changed = changed;
/**
 * BILL-CONTROL-1: a company's own agreements, its own supplier bills
 * whose lines name one, and the approval of their Issue. Every record
 * type here is made in Customize and named nowhere in the code.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
exports.BILL = `${monthly_books_designs_js_1.NS}:entity.custom_office_bill`;
exports.BILL_LINES = `${exports.BILL}_lines`;
exports.LOOM = `${monthly_books_designs_js_1.NS}:entity.custom_loom_agreement`;
const field = (local) => `${monthly_books_designs_js_1.NS}:field.${local}`;
exports.field = field;
const relation = (local) => `${monthly_books_designs_js_1.NS}:relation.${local}`;
exports.relation = relation;
const right = (local) => `${monthly_books_designs_js_1.NS}:permission.${local}`;
exports.right = right;
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const quantity = { type: 'decimal', scale: 3 };
/** The agreements, and what a line of a bill says of them. */
const agreements = () => [
    {
        kind: 'addRecordType',
        label: 'Loom agreement',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Agreed price', ...money },
            { label: 'Came', ...quantity },
        ],
    },
    {
        kind: 'addField',
        entity: exports.BILL_LINES,
        field: { label: 'Unit price', ...money },
    },
    {
        kind: 'addField',
        entity: exports.BILL_LINES,
        field: { label: 'Quantity', ...quantity },
    },
    {
        kind: 'addLink',
        entity: exports.BILL_LINES,
        label: 'Agreement',
        target: exports.LOOM,
        required: false,
    },
];
exports.agreements = agreements;
exports.NAMES_AGREED = (0, exports.relation)('custom_office_bill_lines_agreement');
/** A unit on each side, in a text the company made itself. */
const units = () => [exports.BILL_LINES, exports.LOOM].map((entity) => ({
    kind: 'addField',
    entity,
    field: { label: 'Counted in', type: 'text' },
}));
exports.units = units;
exports.COUNTED_IN = {
    unitFieldId: (0, exports.field)('custom_office_bill_lines_counted_in'),
    againstUnitFieldId: (0, exports.field)('custom_loom_agreement_counted_in'),
};
/** Price at most 5 % or 0.50 above; quantity never above what came. */
const checks = () => [
    {
        fieldId: (0, exports.field)('custom_office_bill_lines_unit_price'),
        through: [exports.NAMES_AGREED],
        againstFieldId: (0, exports.field)('custom_loom_agreement_agreed_price'),
        percent: '5',
        amount: '0.5',
    },
    {
        fieldId: (0, exports.field)('custom_office_bill_lines_quantity'),
        through: [exports.NAMES_AGREED],
        againstFieldId: (0, exports.field)('custom_loom_agreement_came'),
        percent: '0',
        together: true,
    },
];
exports.checks = checks;
const role = (roleKey, label, permissions) => ({
    kind: 'saveStaffRole',
    role: { roleKey, label, applicationPermissions: permissions.map(exports.right) },
});
exports.role = role;
const reads = [
    'legal_entity_read',
    'party_read',
    'custom_office_bill_read',
    'custom_office_bill_lines_read',
    'custom_loom_agreement_read',
];
exports.CHECKER = { kind: 'role', roleKey: 'checker' };
exports.OWNER = { kind: 'owner' };
const plainApproval = () => ({
    kind: 'requireApproval',
    entity: exports.BILL,
    action: 'Issue',
});
exports.plainApproval = plainApproval;
const roles = () => [
    (0, exports.role)('checker', 'Checker', [...reads, 'custom_office_bill_approve_issue']),
    (0, exports.role)('head', 'Head', [...reads, 'custom_office_bill_approve_issue']),
];
exports.roles = roles;
/** Lines by a checker; above 1,000.00 the head, above 5,000.00 the owner. */
const limits = (more = {}) => ({
    kind: 'requireApproval',
    entity: exports.BILL,
    action: 'Issue',
    amount: {
        fieldId: (0, exports.field)('custom_office_bill_subtotal'),
        currencyCode: 'CAD',
    },
    steps: [
        { above: '1000.00', approver: { kind: 'role', roleKey: 'head' } },
        { above: '5000.00', approver: exports.OWNER },
    ],
    lines: {
        relationId: (0, exports.relation)('custom_office_bill_lines_parent'),
        checks: (0, exports.checks)(),
        approver: exports.CHECKER,
    },
    ...more,
});
exports.limits = limits;
const billControl = () => [
    (0, monthly_books_designs_js_1.supplierTypes)(),
    ...(0, exports.agreements)(),
    (0, exports.plainApproval)(),
    ...(0, exports.roles)(),
    (0, exports.limits)(),
];
exports.billControl = billControl;
const controlled = (chain = (0, exports.billControl)()) => (0, monthly_books_designs_js_1.booksAuthored)(chain);
exports.controlled = controlled;
/** One more change on a design, or why it cannot be. */
function changed(authored, patch) {
    const parsed = (0, index_js_1.parseCustomizationPatch)(patch);
    return parsed.status === 'parsed'
        ? (0, index_js_1.applyCustomizationPatches)(authored, [parsed.patch])
        : parsed;
}
