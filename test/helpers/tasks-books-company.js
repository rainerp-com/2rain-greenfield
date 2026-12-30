"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ROLE_STEPS = exports.PRIYA = exports.OMAR = exports.THEO = exports.ILSE = exports.OFFICE_STEPS = exports.readyMade = exports.SIX_KINDS = exports.JOB = exports.BUDGET = exports.CREDIT_REFUND = exports.CREDIT = exports.REFUND = exports.PAID = exports.BILL = exports.RECEIPT = exports.INVOICE = exports.SALE = exports.GOODS_PAID = exports.GOODS_BILL = exports.ARRIVAL = exports.ORDER = void 0;
/**
 * TASKS-BOOKS: the company of the ten shared tasks, set up from blank by the
 * drafts of Customize's own forms: the six steps of the ready-made company, one
 * change each, and what the office needs beside them. No database here. Names
 * and amounts are test cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/domain/src/starters/index.js");
const proof_names_js_1 = require("./proof-names.js");
const starter_rounds_js_1 = require("./starter-rounds.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.ORDER = 'custom_purchase_orders';
exports.ARRIVAL = 'custom_goods_receipts';
exports.GOODS_BILL = 'custom_supplier_bills';
exports.GOODS_PAID = 'custom_supplier_payments';
exports.SALE = 'custom_sales_orders';
exports.INVOICE = 'custom_customer_invoices';
exports.RECEIPT = 'custom_customer_payments';
/** A bill for anything but goods, and its payment. */
exports.BILL = 'custom_office_bill';
exports.PAID = 'custom_office_payment';
exports.REFUND = 'custom_money_back';
exports.CREDIT = 'custom_credit_notes';
exports.CREDIT_REFUND = 'custom_credit_paid_back';
exports.BUDGET = 'custom_budget_row';
/** The repair shop's own record, as its form makes it: parts and a clock. */
exports.JOB = 'custom_jobs';
exports.SIX_KINDS = [
    exports.ORDER,
    exports.ARRIVAL,
    exports.GOODS_BILL,
    exports.GOODS_PAID,
    exports.SALE,
    exports.INVOICE,
    exports.RECEIPT,
];
/** The six steps the task names, as the page of the ready-made company offers
 * them: what is open together is ticked, and one change with one approval. */
const SIX = new Set(index_js_2.DISTRIBUTION_STARTER.steps.slice(0, 6).map(({ id }) => id));
const readyMade = () => {
    const shop = (0, starter_rounds_js_1.company)(index_js_2.DISTRIBUTION_STARTER);
    const later = index_js_2.DISTRIBUTION_STARTER.steps
        .map(({ id }) => id)
        .filter((id) => !SIX.has(id));
    const rounds = [];
    for (let open = shop.ticked(later); open.length; open = shop.ticked(later)) {
        const drafted = shop.draft(open.map((step) => ({ step: step.id, ...step.names })));
        strict_1.default.ok(!('refusal' in drafted), JSON.stringify(drafted));
        shop.put(drafted.change);
        rounds.push({
            name: `The ready-made company: ${open.map(({ id }) => id).join(', ')}`,
            draft: () => drafted.change,
        });
    }
    return rounds;
};
exports.readyMade = readyMade;
const role = (name) => `northstar.ledger:role.${name}`;
const paidBack = (authored, label, uses, prefix, credit) => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, label, {
        credit: (0, proof_names_js_1.entity)(credit),
        applicationLabel: uses,
        prefix,
    });
    strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
    return drafted.change;
};
exports.OFFICE_STEPS = [
    {
        name: 'Customers and suppliers from a file',
        draft: () => ({
            kind: 'declareFileImport',
            entity: (0, proof_names_js_1.entity)('party'),
            take: true,
        }),
    },
    {
        name: 'A bill may say another price than the goods came in at',
        draft: () => ({
            kind: 'declareStockCosts',
            entity: (0, proof_names_js_1.entity)(exports.GOODS_BILL),
            billPrice: true,
        }),
    },
    {
        // Rent, insurance, machines: each line says its account, and a cost may be
        // paid for several months.
        name: 'Bills for anything but goods',
        draft: (authored) => {
            const made = (0, index_js_1.draftSupplierSettlement)(authored, 'Office bill', {
                target: (0, proof_names_js_1.entity)('party'),
                prefix: 'OB',
                paymentLabel: 'Office payment',
                paymentPrefix: 'OP',
                applicationLabel: 'Office allocation',
            });
            strict_1.default.ok(made);
            return (0, three_in_one_setup_js_1.set)(made.patches.map((one) => {
                const posting = one;
                return posting.kind === 'declareOpenItemPosting' &&
                    posting.entity === (0, proof_names_js_1.entity)(exports.BILL)
                    ? {
                        ...posting,
                        allowedRoleIds: [role('expense'), role('fixed_asset')],
                        lineChoosesAccount: true,
                        spreadCosts: role('prepaid_expense'),
                        // BILL-ACCOUNT-1: which account of its kind, by its number.
                        lineAccounts: true,
                    }
                    : one;
            }));
        },
    },
    {
        name: 'Money given back from a payment',
        draft: (authored) => paidBack(authored, 'Money back', 'Money back uses', 'MB', exports.RECEIPT),
    },
    {
        name: 'Credit notes',
        draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Credit notes', {
            target: (0, proof_names_js_1.entity)(exports.INVOICE),
            applicationLabel: 'Credit uses',
            prefix: 'CN',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        }),
    },
    {
        name: 'A credit note paid back',
        draft: (authored) => paidBack(authored, 'Credit paid back', 'Paid back uses', 'CB', exports.CREDIT),
    },
    {
        name: 'A budget by account and month',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Budget row', [
                { label: 'Account', type: 'text', required: true },
                { label: 'Month', type: 'date', required: true },
                {
                    label: 'Amount',
                    type: 'money',
                    currency: { kind: 'fixed', code: 'CAD' },
                    required: true,
                },
            ]),
            {
                kind: 'declareBudget',
                entity: (0, proof_names_js_1.entity)(exports.BUDGET),
                account: (0, proof_names_js_1.field)(`${exports.BUDGET}_account`),
                month: (0, proof_names_js_1.field)(`${exports.BUDGET}_month`),
                amountField: (0, proof_names_js_1.field)(`${exports.BUDGET}_amount`),
            },
        ]),
    },
    three_in_one_setup_js_1.STEPS.find(({ name }) => name === 'Jobs'),
];
/** The roles of task 3, by the permissions the role screen offers. */
const may = (type, ...what) => what.map((one) => `northstar.app:permission.${type}_${one}`);
const NAMES = ['legal_entity', 'party', 'item', 'location'].flatMap((one) => may(one, 'read'));
const written = ['read', 'create', 'update'];
const document = (type) => [
    ...may(type, ...written, 'action_issue', 'action_void'),
    ...may(`${type}_lines`, ...written),
];
const COST_READS = ['goods_receipt', 'purchase_order', 'vendor_bill'].flatMap((one) => [one, `${one}_line`]);
exports.ILSE = {
    name: 'Technician',
    permissions: [
        ...NAMES,
        ...may(exports.JOB, 'read', 'clock', 'time_entries'),
        ...may(`${exports.JOB}_lines`, 'read', 'stock_draft', 'stock_slip_take'),
        ...may(`${exports.JOB}_lines_stock_slip`, 'read'),
        ...may(`${exports.JOB}_lines_stock_slip_lines`, 'read'),
    ],
};
exports.THEO = {
    name: 'Desk',
    ticks: ['customers', 'items'],
    permissions: [
        ...NAMES,
        ...may('party', 'create', 'update'),
        ...document(exports.INVOICE),
        ...may(exports.RECEIPT, ...written, 'action_issue'),
        ...may('custom_customer_payment_uses', ...written),
    ],
};
exports.OMAR = {
    name: 'Shop floor',
    ticks: ['items', 'locations'],
    permissions: [
        ...NAMES,
        ...may(exports.ORDER, ...written, 'action_open'),
        ...may(`${exports.ORDER}_lines`, ...written),
        ...may('stock_count', ...written, 'start', 'review'),
        ...may('stock_count_line', ...written),
        ...may('inventory_movement', 'read'),
    ],
};
exports.PRIYA = {
    name: 'Office',
    ticks: ['customers', 'items', 'locations'],
    permissions: [
        ...NAMES,
        ...may('party', 'create', 'update', 'archive'),
        ...may(exports.ORDER, ...written, 'action_open'),
        ...may(`${exports.ORDER}_lines`, ...written),
        ...may(exports.ARRIVAL, ...written, 'action_mark_ready', 'action_receive_stock'),
        ...may(`${exports.ARRIVAL}_lines`, ...written),
        ...document(exports.GOODS_BILL),
        ...may(exports.GOODS_BILL, 'stock_cost_add'),
        // Who books a cost reads what goods cost: the program asks for these.
        ...COST_READS.flatMap((one) => may(one, 'read')),
        ...document(exports.BILL),
        ...may(exports.PAID, ...written, 'action_issue', 'action_void'),
        ...may('custom_office_allocation', ...written, 'archive'),
        ...may('bookkeeping', 'recognition_run', 'report_read'),
        ...may('inventory_movement', 'read'),
    ],
};
/** Each as the role form makes it. Who only reads has its box "Sees the names
 * of items, contacts and locations shared by every company"; who writes a
 * document has the ticks for those lists, because with the names alone its form
 * offers no place ("Access denied"). */
exports.ROLE_STEPS = [
    {
        name: 'Staff role Technician',
        draft: (authored) => {
            const change = (0, three_in_one_setup_js_1.role)(exports.ILSE).draft(authored);
            return { ...change, role: { ...change.role, sharedNames: true } };
        },
    },
    ...[exports.THEO, exports.OMAR, exports.PRIYA].map(three_in_one_setup_js_1.role),
];
