"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAYMENT_TYPE = exports.BILL = exports.bankControl = exports.payer = exports.accounts = exports.bankFile = exports.FILE_VIEW = exports.PAYMENTS = exports.PAY_TO = exports.PARTY_ACCOUNT = exports.PARTY = void 0;
/**
 * BILL-CONTROL-1, point 4: a company writes its suppliers' account numbers down
 * itself, a payment starts with the one of its supplier, and one saved view of
 * its payments is the file its bank reads. A role that pays sees no account.
 */
const bill_control_designs_js_1 = require("./bill-control-designs.js");
Object.defineProperty(exports, "BILL", { enumerable: true, get: function () { return bill_control_designs_js_1.BILL; } });
const monthly_books_designs_js_1 = require("./monthly-books-designs.js");
Object.defineProperty(exports, "PAYMENT_TYPE", { enumerable: true, get: function () { return monthly_books_designs_js_1.PAYMENT_TYPE; } });
exports.PARTY = `${monthly_books_designs_js_1.NS}:entity.party`;
exports.PARTY_ACCOUNT = (0, bill_control_designs_js_1.field)('custom_party_bank_account');
exports.PAY_TO = (0, bill_control_designs_js_1.field)('custom_office_payment_pay_to_account');
exports.PAYMENTS = `${monthly_books_designs_js_1.NS}:surface.custom_office_payment_list`;
const column = (local) => `${monthly_books_designs_js_1.NS}:list_column.custom_office_payment_list_${local}`;
exports.FILE_VIEW = `${monthly_books_designs_js_1.NS}:list_view.custom_custom_office_payment_list_for_the_bank`;
/** The columns in the order of the company's bank, days as it writes them. */
const bankFile = (fileDates = 'DD.MM.YYYY') => ({
    kind: 'saveListView',
    surface: exports.PAYMENTS,
    label: 'For the bank',
    columns: [
        column('pay_to_account'),
        column('amount'),
        column('currency'),
        column('document_date'),
        column('name'),
    ],
    sort: [{ column: column('amount'), direction: 'descending' }],
    filters: [],
    fileDates,
});
exports.bankFile = bankFile;
const accounts = () => [
    {
        kind: 'addField',
        entity: exports.PARTY,
        field: { label: 'Bank account', type: 'text' },
    },
    {
        kind: 'addField',
        entity: monthly_books_designs_js_1.PAYMENT_TYPE,
        field: { label: 'Pay to account', type: 'text' },
    },
    {
        kind: 'declareStartingValue',
        entity: monthly_books_designs_js_1.PAYMENT_TYPE,
        fieldId: exports.PAY_TO,
        from: `${(0, bill_control_designs_js_1.relation)('custom_office_payment_supplier')} ${exports.PARTY_ACCOUNT}`,
    },
    {
        kind: 'arrangeLayout',
        surface: exports.PAYMENTS,
        order: [exports.PAY_TO],
    },
];
exports.accounts = accounts;
/** May issue a bill and pay it; may not approve, and reads neither an account
 * number nor what was agreed. */
const payer = () => [
    (0, bill_control_designs_js_1.role)('payer', 'Payer', [
        'legal_entity_read',
        'party_read',
        'custom_office_bill_read',
        'custom_office_bill_lines_read',
        'custom_office_bill_action_issue',
        'custom_office_payment_read',
        'custom_office_payment_create',
        'custom_office_payment_action_issue',
        'custom_office_allocation_read',
        'custom_office_allocation_create',
    ]),
    {
        kind: 'declareRoleReads',
        roleKey: 'payer',
        entity: exports.PARTY,
        hiddenFields: [exports.PARTY_ACCOUNT],
    },
];
exports.payer = payer;
const bankControl = () => [
    ...(0, bill_control_designs_js_1.billControl)(),
    ...(0, exports.accounts)(),
    (0, exports.bankFile)(),
    ...(0, exports.payer)(),
    (0, monthly_books_designs_js_1.ticksToPay)(),
];
exports.bankControl = bankControl;
