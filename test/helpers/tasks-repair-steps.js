"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.RATE = exports.JOB = exports.CREDIT = exports.BILL = exports.ROLES = exports.OFFICE = exports.TECHNICIAN = exports.SHOP_STEPS = exports.READY_MADE = exports.FREE_UP_TO = exports.SUPPLIER_PAYMENT = exports.SUPPLIER_BILL = exports.SENT = exports.ARRIVAL = exports.ORDER = exports.PAYMENT = exports.BACK = exports.CASE = exports.ESTIMATE = exports.SERVICE = exports.READING = exports.MACHINE = void 0;
/**
 * TASKS-REPAIR: the repair shop of the forty everyday tasks. Buying comes from
 * the ready-made company's own steps; jobs, estimates, machines and cases are
 * drafted by the functions of Customize's forms. Drafts only, no database.
 * Every word and figure is a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const field_member_draft_js_1 = require("../../packages/customization/src/field-member-draft.js");
const move_approval_draft_js_1 = require("../../packages/customization/src/move-approval-draft.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
Object.defineProperty(exports, "BILL", { enumerable: true, get: function () { return proof_jobs_js_1.BILL; } });
Object.defineProperty(exports, "CREDIT", { enumerable: true, get: function () { return proof_jobs_js_1.CREDIT; } });
Object.defineProperty(exports, "JOB", { enumerable: true, get: function () { return proof_jobs_js_1.JOB; } });
Object.defineProperty(exports, "RATE", { enumerable: true, get: function () { return proof_jobs_js_1.RATE; } });
const proof_names_js_1 = require("./proof-names.js");
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.MACHINE = 'custom_machines';
exports.READING = 'custom_readings';
exports.SERVICE = 'custom_services';
exports.ESTIMATE = 'custom_estimates';
exports.CASE = 'custom_cases';
exports.BACK = 'custom_credit_refunds';
exports.PAYMENT = 'custom_job_payments';
exports.ORDER = 'custom_purchase_orders';
exports.ARRIVAL = 'custom_goods_receipts';
exports.SENT = 'custom_returned_to_supplier';
exports.SUPPLIER_BILL = 'custom_supplier_bills';
exports.SUPPLIER_PAYMENT = 'custom_supplier_payments';
/** 1,000.00 or more needs Nora: the form's limit is what is still free. */
exports.FREE_UP_TO = '999.99';
const named = { label: 'Name', type: 'text', required: true };
const text = (label) => ({ label, type: 'text' });
const day = (label) => ({ label, type: 'date' });
const hours = { label: 'Hours', type: 'decimal', scale: 1 };
const step = (name) => {
    const found = proof_jobs_js_1.JOB_STEPS.find((one) => one.name === name);
    strict_1.default.ok(found, name);
    return found;
};
const reading = (type, on) => ({
    kind: 'addMeterReading',
    entity: (0, proof_names_js_1.entity)(type),
    meter: 'Hours',
    link: (0, proof_names_js_1.relation)(`${type}_machine`),
    dayField: (0, proof_names_js_1.field)(`${type}_${on}`),
    readingField: (0, proof_names_js_1.field)(`${type}_hours`),
    reasonField: (0, proof_names_js_1.field)(`${type}_reason`),
});
/** Task 2, the short way: the ready-made company's own buying steps, there
 * when the company opens. Orders and arrivals, bills and payments. */
exports.READY_MADE = [
    ...three_in_one_setup_js_1.STEPS.slice(0, 4),
    {
        name: 'Goods can go back to the supplier, as the ready-made company says',
        draft: (authored) => {
            const made = (0, index_js_1.draftRecordAdditions)(authored, (0, proof_names_js_1.entity)(exports.ARRIVAL), {
                goodsBack: {
                    label: 'Returned to supplier',
                    againLabel: 'Return taken back',
                },
            });
            strict_1.default.ok(made, 'goods back is not offered');
            return made;
        },
    },
];
/** What the owner drafts, saves, has approved and makes live, as one change. */
exports.SHOP_STEPS = [
    step('Jobs'),
    {
        name: 'A job is changed while it is open',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            states: [],
            transitions: [],
            editableIn: ['Open'],
        }),
    },
    proof2_repair_stock_steps_js_1.ordered,
    step('What an hour of each person is sold at'),
    step('Bill time'),
    step('Payments'),
    step('Credit notes, line by line'),
    {
        name: 'Money given back from a credit',
        draft: (authored) => {
            const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, 'Credit refunds', {
                credit: (0, proof_names_js_1.entity)(proof_jobs_js_1.CREDIT),
                applicationLabel: 'Credit refund uses',
                prefix: 'CR',
            });
            strict_1.default.equal(made.status, 'drafted', JSON.stringify(made));
            return made.change;
        },
    },
    {
        name: 'Time entered or corrected by hand, with a credit for it',
        draft: () => ({
            kind: 'declareTimeCorrections',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            credit: (0, proof_names_js_1.entity)(proof_jobs_js_1.CREDIT),
        }),
    },
    {
        name: 'Machines, their meter and their service each 250 hours',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Machines', [
                named,
                day('Last service'),
                { ...hours, label: 'Hours at last service' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.MACHINE), 'Customer', (0, proof_names_js_1.entity)('party'), false),
            (0, three_in_one_setup_js_1.recordType)('Readings', [named, day('Read on'), hours, text('Reason')]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.READING), 'Machine', (0, proof_names_js_1.entity)(exports.MACHINE)),
            (0, three_in_one_setup_js_1.recordType)('Services', [named, day('Done on'), hours, text('Reason')]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.SERVICE), 'Machine', (0, proof_names_js_1.entity)(exports.MACHINE)),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.SERVICE),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
                transitions: [
                    { label: 'Finish', from: 'Open', to: 'Done' },
                    { label: 'Reopen', from: 'Done', to: 'Open' },
                ],
            },
            reading(exports.READING, 'read_on'),
            reading(exports.SERVICE, 'done_on'),
            {
                kind: 'declareDue',
                entity: (0, proof_names_js_1.entity)(exports.MACHINE),
                followUp: (0, proof_names_js_1.relation)(`${exports.SERVICE}_machine`),
                label: 'Service',
                meter: 'Hours',
                useAmount: '250',
                useSoon: '10',
                doneStates: [`${proof_names_js_1.N}state.${exports.SERVICE}_done`],
                doneDay: (0, proof_names_js_1.field)(`${exports.SERVICE}_done_on`),
                startDay: (0, proof_names_js_1.field)(`${exports.MACHINE}_last_service`),
                startReading: (0, proof_names_js_1.field)(`${exports.MACHINE}_hours_at_last_service`),
            },
        ]),
    },
    {
        name: 'A job tells its story, names the unit and has photos',
        draft: () => (0, three_in_one_setup_js_1.set)([
            { kind: 'addField', entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), field: text('Story') },
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), 'Unit', (0, proof_names_js_1.entity)(exports.MACHINE), false),
            ...(0, field_member_draft_js_1.documentFieldMembers)((0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), 'Photos', {
                maxCount: 4,
                accepted: 'images',
            }),
        ]),
    },
    {
        name: 'Estimates',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Estimates', [named]),
            // With lines, an estimate is edited in its first stage only.
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.ESTIMATE),
                label: 'Lines',
                fields: [
                    { label: 'Work', type: 'text', required: true },
                    {
                        label: 'Amount',
                        type: 'money',
                        currency: { kind: 'fixed', code: 'CAD' },
                        required: true,
                    },
                ],
            },
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: (0, proof_names_js_1.entity)(exports.ESTIMATE),
                value: {
                    kind: 'total',
                    label: 'Total',
                    relationId: (0, proof_names_js_1.relation)(`${exports.ESTIMATE}_lines_parent`),
                    operator: 'sum',
                    aggregandFieldId: (0, proof_names_js_1.field)(`${exports.ESTIMATE}_lines_amount`),
                },
            },
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.ESTIMATE), 'Customer', (0, proof_names_js_1.entity)('party')),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.ESTIMATE),
                initial: 'Draft',
                states: [{ label: 'Draft' }, { label: 'Approved', role: 'success' }],
                transitions: [
                    { label: 'Approve', from: 'Draft', to: 'Approved' },
                    { label: 'Take back', from: 'Approved', to: 'Draft' },
                ],
            },
        ]),
    },
    {
        name: 'Cases',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Cases', [named, text('Story')]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CASE), 'Customer', (0, proof_names_js_1.entity)('party')),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CASE), 'Job', (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), false),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.CASE),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Closed', role: 'success' }],
                transitions: [
                    { label: 'Close', from: 'Open', to: 'Closed' },
                    { label: 'Open again', from: 'Closed', to: 'Open' },
                ],
            },
        ]),
    },
    {
        name: 'From 1,000.00 an estimate needs the owner',
        draft: (authored) => {
            const made = (0, move_approval_draft_js_1.composeMoveApproval)((0, three_in_one_setup_js_1.normalized)(authored), authored, {
                entity: (0, proof_names_js_1.entity)(exports.ESTIMATE),
                action: 'Approve',
                required: true,
                requesterMayDecide: false,
                byAmount: {
                    of: (0, proof_names_js_1.entity)(exports.ESTIMATE),
                    fieldId: (0, proof_names_js_1.field)(`${exports.ESTIMATE}_total`),
                    steps: [{ above: exports.FREE_UP_TO, approver: { kind: 'owner' } }],
                },
            });
            strict_1.default.equal(made.status, 'proposed', JSON.stringify(made));
            return made.change;
        },
    },
];
const may = (type, ...what) => what.map((one) => `${proof_names_js_1.N}permission.${type}_${one}`);
const writes = (...types) => types.flatMap((type) => may(type, 'read', 'create', 'update'));
const issues = (...types) => types.flatMap((type) => may(type, 'action_issue', 'action_void'));
const SLIP = `${proof_jobs_js_1.JOB}_lines_stock_slip`;
const RETURN = `${proof_jobs_js_1.JOB}_lines_stock_return`;
/** Ilse: jobs, their time, parts and photos; no invoice (task 3). */
exports.TECHNICIAN = {
    name: 'Technician',
    permissions: [
        ...may('legal_entity', 'read'),
        ...may('inventory_movement', 'read'),
        ...writes(proof_jobs_js_1.JOB, exports.READING, exports.SERVICE),
        ...may(proof_jobs_js_1.JOB, 'action_open', 'action_cancel', 'clock', 'time_entries'),
        ...may(`${proof_jobs_js_1.JOB}_lines`, 'read', 'stock_draft'),
        ...may(SLIP, 'read', 'take'),
        ...may(`${SLIP}_lines`, 'read'),
        ...may(RETURN, 'read', 'put_back'),
        ...may(`${RETURN}_lines`, 'read'),
        ...may(exports.MACHINE, 'read'),
        ...may(exports.SERVICE, 'action_finish'),
    ],
    ticks: [
        'customers',
        'items',
        'locations',
        'takeStock',
        'openFiles',
        'addFiles',
    ],
};
/** Priya: buying, billing, estimates and cases. */
exports.OFFICE = {
    name: 'Office',
    permissions: [
        ...may('legal_entity', 'read'),
        ...may('inventory_movement', 'read'),
        ...writes(proof_jobs_js_1.JOB, `${proof_jobs_js_1.JOB}_lines`, exports.ESTIMATE, `${exports.ESTIMATE}_lines`, exports.CASE),
        ...may(proof_jobs_js_1.JOB, 'action_open', 'time_entries', 'correct_time'),
        ...may(proof_jobs_js_1.JOB, 'job_invoice_generate', 'job_invoice_time_generate'),
        ...may(proof_jobs_js_1.JOB, 'time_back_generate'),
        ...[SLIP, `${SLIP}_lines`, RETURN, `${RETURN}_lines`].flatMap((type) => may(type, 'read')),
        ...may(exports.ESTIMATE, 'action_approve', 'action_take_back'),
        ...may(exports.CASE, 'action_close', 'action_open_again'),
        ...may(proof_jobs_js_1.RATE, 'read'),
        ...writes(exports.ORDER, `${exports.ORDER}_lines`, exports.ARRIVAL, `${exports.ARRIVAL}_lines`),
        ...may(exports.ORDER, 'action_open', 'action_close'),
        ...may(exports.ARRIVAL, 'action_mark_ready', 'action_receive_stock'),
        ...writes(exports.SENT, `${exports.SENT}_lines`),
        ...may(exports.SENT, 'action_mark_ready', 'action_move_goods'),
        ...may(exports.ARRIVAL, 'returned_to_supplier_generate'),
        // Who receives at cost reads what a cost can come from, the built-in
        // orders, receipts and bills too.
        ...['purchase_order', 'goods_receipt', 'vendor_bill'].flatMap((type) => [
            ...may(type, 'read'),
            ...may(`${type}_line`, 'read'),
        ]),
        ...writes(exports.SUPPLIER_BILL, `${exports.SUPPLIER_BILL}_lines`, exports.SUPPLIER_PAYMENT),
        ...writes('custom_supplier_payment_uses'),
        ...writes(proof_jobs_js_1.BILL, `${proof_jobs_js_1.BILL}_lines`, exports.PAYMENT, 'custom_job_payment_uses'),
        ...writes(proof_jobs_js_1.CREDIT, `${proof_jobs_js_1.CREDIT}_lines`, 'custom_credit_uses'),
        ...writes(exports.BACK, 'custom_credit_refund_uses'),
        // To take money or a credit off a bill again.
        ...['supplier_payment', 'job_payment', 'credit', 'credit_refund'].flatMap((one) => may(`custom_${one}_uses`, 'archive')),
        ...issues(exports.SUPPLIER_BILL, exports.SUPPLIER_PAYMENT, proof_jobs_js_1.BILL, exports.PAYMENT, proof_jobs_js_1.CREDIT, exports.BACK),
    ],
    ticks: ['customers', 'items', 'locations', 'openFiles'],
};
exports.ROLES = [(0, three_in_one_setup_js_1.role)(exports.TECHNICIAN), (0, three_in_one_setup_js_1.role)(exports.OFFICE)];
