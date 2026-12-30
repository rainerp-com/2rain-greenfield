"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DESK_ROLE = exports.DESK = exports.RENTAL_STEPS = exports.READY = exports.billedBy = exports.BOOKED_REPORT = exports.stateReport = exports.REPORT = exports.EXPENSE = exports.EQUIPMENT = exports.YARD_RENT = exports.FEE = exports.RENT = exports.YARD_PDF = exports.SLOT = exports.INVOICE_STATE = exports.YARD = exports.JOB = exports.REFUND = exports.HELD = exports.PAYMENT = exports.BILL_PAYMENT = exports.BILL = exports.YARD_INVOICE = exports.INVOICE = exports.MACHINE = exports.HIRE = void 0;
/**
 * TASKS-RENTAL: the company of the ten rental tasks (FORTY-TASKS.md), as its
 * owner sets it up from blank. Drafts only, by the functions of Customize's
 * own forms; no database. Machines, hires and yard places are the text's own
 * words and a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const prepared_source_js_1 = require("../../packages/canonical-model/src/prepared-source.js");
const booking_slot_pause_js_1 = require("../../packages/customization/src/booking-slot-pause.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const customize_report_js_1 = require("../../apps/web/src/customize-report.js");
const link_later_change_js_1 = require("./link-later-change.js");
const proof_names_js_1 = require("./proof-names.js");
const source_lists_js_1 = require("./source-lists.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
const N = 'northstar.app:';
exports.HIRE = 'custom_hires';
exports.MACHINE = 'custom_machines';
exports.INVOICE = 'custom_hire_invoice';
/** The yard's own invoice, so that hire income is a list of its own. */
exports.YARD_INVOICE = 'custom_yard_invoice';
exports.BILL = 'custom_supplier_bills';
exports.BILL_PAYMENT = 'custom_supplier_payments';
exports.PAYMENT = 'custom_customer_payments';
exports.HELD = 'custom_deposits_held';
exports.REFUND = 'custom_money_given_back';
exports.JOB = 'custom_delivery_jobs';
exports.YARD = 'custom_yard_places';
exports.INVOICE_STATE = `${N}derived_state_field.machine.${exports.INVOICE}`;
exports.SLOT = `${N}slot.${exports.HIRE}_machines`;
exports.YARD_PDF = `${N}template.custom_yard_invoice_pdf`;
exports.RENT = 'Hire price';
exports.FEE = 'Hire fee';
exports.YARD_RENT = 'Yard rent';
exports.EQUIPMENT = 'northstar.ledger:role.fixed_asset';
exports.EXPENSE = 'northstar.ledger:role.expense';
const drafted = (value, what) => {
    strict_1.default.ok(value, `${what}: the form refused these choices`);
    return value;
};
/** Task 5: a bill whose lines choose between a cost and equipment. */
const bills = [
    {
        name: 'Supplier bills',
        draft: () => {
            const made = (0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.BILL), 'Supplier bills', (0, proof_names_js_1.entity)('party'), 'SB', 'debit', 'payable');
            return (0, three_in_one_setup_js_1.set)([
                ...made.slice(0, -1),
                {
                    ...made.at(-1),
                    allowedRoleIds: [exports.EXPENSE, exports.EQUIPMENT],
                    lineChoosesAccount: true,
                },
            ]);
        },
    },
    {
        name: 'Supplier payments',
        draft: (authored) => drafted((0, index_js_1.draftSettlement)(authored, 'Supplier payments', {
            target: (0, proof_names_js_1.entity)(exports.BILL),
            applicationLabel: 'Bills paid',
            prefix: 'SP',
        }), 'Supplier payments'),
    },
];
/** Task 6: the machines, the hire with its stages, approval and contract. */
const hires = [
    {
        name: 'Machines and hires',
        draft: (authored) => (0, index_js_1.draftBookedRecord)(authored, {
            label: 'Hires',
            customer: { target: (0, proof_names_js_1.entity)('party'), label: 'Customer' },
            booked: { newLabel: 'Machines' },
            stages: true,
            approval: {},
            // What was agreed, typed by the desk and printed on the contract.
            amounts: ['Agreed price'],
            contract: {
                title: 'Hire contract',
                text: 'We hire out the machine named here at the prices named here.',
                fields: [
                    'Name',
                    'Starts at',
                    'Ends at',
                    'Agreed price',
                    'Currency',
                ],
                number: null,
                signsAs: 'Customer',
                consentTitle: 'Hire contract consent',
                consentText: 'I agree to the terms of this hire contract.',
                slotName: 'Customer signature',
                action: 'Contract',
            },
            exchange: true,
            corrections: true,
        }, 1),
    },
    {
        name: 'A machine that is down is written on the hire',
        draft: () => (0, booking_slot_pause_js_1.slotPauseMember)(exports.SLOT, true),
    },
    {
        name: 'The customer of a hire may be changed later',
        draft: () => (0, link_later_change_js_1.mayChange)(exports.HIRE, ['customer']),
    },
];
const priced = (type, name, more) => ({
    name,
    draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
        record: (0, proof_names_js_1.entity)(type),
        name,
        currency: 'CAD',
        customer: (0, proof_names_js_1.relation)(`${type}_customer`),
        currencyField: (0, proof_names_js_1.field)(`${type}_currency`),
        start: (0, proof_names_js_1.field)(`${type}_starts_at`),
        end: (0, proof_names_js_1.field)(`${type}_ends_at`),
        zone: proof_names_js_1.ZONE,
        invoice: { target: (0, proof_names_js_1.entity)(exports.INVOICE) },
        ...more,
    }),
});
const prices = [
    priced(exports.HIRE, exports.RENT, {
        unit: 'day',
        also: ['week', 'fourWeek'],
        schedule: 'days28Reached',
        slot: exports.SLOT,
        early: 'actualEnd',
        invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
    }),
    // 30.00 once for each hire, on the first bill of its rent (FEE-AT-28-1).
    priced(exports.HIRE, exports.FEE, {
        unit: 'atStart',
        schedule: 'withTime',
        slot: exports.SLOT,
        early: 'actualEnd',
    }),
];
/** Tasks 10 and 14: money of a customer, held against a hire and given back. */
const moneyOut = (label, applicationLabel, prefix, heldFor) => ({
    name: label,
    draft: (authored) => {
        const made = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, label, {
            credit: (0, proof_names_js_1.entity)(exports.PAYMENT),
            applicationLabel,
            prefix,
            ...(heldFor && { heldFor }),
        });
        strict_1.default.equal(made.status, 'drafted', JSON.stringify(made));
        return made.change;
    },
});
const money = [
    {
        name: 'Customer payments',
        draft: (authored) => drafted((0, index_js_1.draftSettlement)(authored, 'Customer payments', {
            target: (0, proof_names_js_1.entity)(exports.INVOICE),
            applicationLabel: 'Payment uses',
            prefix: 'CP',
        }), 'Customer payments'),
    },
    moneyOut('Deposits held', 'Deposit uses', 'DH', (0, proof_names_js_1.entity)(exports.HIRE)),
    moneyOut('Money given back', 'Refund uses', 'RF'),
];
/** Task 18: the driver's job hands the machine of its hire over. */
const deliveries = [
    {
        name: 'Delivery jobs',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Delivery jobs', [
                { label: 'Name', type: 'text', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Hire', (0, proof_names_js_1.entity)(exports.HIRE)),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.JOB),
                initial: 'To do',
                states: [
                    { label: 'To do' },
                    { label: 'Done', role: 'success' },
                    { label: 'Cancelled', role: 'blocked' },
                ],
                transitions: [
                    { label: 'Delivered', from: 'To do', to: 'Done' },
                    {
                        label: 'Call off',
                        from: 'To do',
                        to: 'Cancelled',
                        cancels: true,
                    },
                ],
            },
        ]),
    },
    {
        name: 'Delivered hands the machine over',
        draft: (authored) => (0, index_js_1.draftLinkedStep)((0, index_js_1.linkedStepTargets)(authored), {
            kind: 'addLinkedStep',
            entity: (0, proof_names_js_1.entity)(exports.JOB),
            action: 'Delivered',
            link: (0, proof_names_js_1.relation)(`${exports.JOB}_hire`),
            operation: `${N}operation.${exports.HIRE}_machines_start`,
        }),
    },
];
/** Task 31: a place in the yard at a fixed amount each month. */
const yard = [
    {
        name: 'Yard places',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Yard places', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.YARD), 'Customer', (0, proof_names_js_1.entity)('party')),
            ...['Starts at', 'Ends at'].map((label) => ({
                kind: 'addDateTimeField',
                schemaVersion: 'northstar.date-time-field/v1',
                target: { kind: 'tenantRecordType', recordTypeId: (0, proof_names_js_1.entity)(exports.YARD) },
                fieldId: (0, proof_names_js_1.field)(`${exports.YARD}_${label.toLowerCase().replace(' ', '_')}`),
                label,
                required: true,
                zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
            })),
        ]),
    },
    priced(exports.YARD, exports.YARD_RENT, {
        unit: 'eachMonth',
        schedule: 'month',
        prepared: true,
        invoice: { newLabel: 'Yard invoice', prefix: 'YI' },
    }),
];
const email = [
    {
        name: 'A customer has an email address',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)('party'),
            field: { label: 'Email', type: 'text' },
        }),
    },
    {
        name: 'A yard invoice on paper',
        draft: () => ({
            kind: 'addDocumentTemplateRevision',
            schemaVersion: 'northstar.document-template-revision/v1',
            templateId: exports.YARD_PDF,
            revisionId: `${N}revision.custom_yard_invoice_pdf_1`,
            previousRevisionId: null,
            entityId: (0, proof_names_js_1.entity)(exports.YARD_INVOICE),
            label: 'Invoice PDF',
            documentKind: 'invoice',
            headerQueryId: `${N}query.${exports.YARD_INVOICE}_get`,
            identityFieldId: (0, proof_names_js_1.field)(`${exports.YARD_INVOICE}_number`),
            currencyFieldId: null,
            format: {
                locale: 'en-CA',
                timeZone: proof_names_js_1.ZONE,
                currency: 'CAD',
                dateStyle: 'medium',
                numberGrouping: true,
                pageSize: 'LETTER',
            },
            layout: [
                { kind: 'heading', text: 'Invoice' },
                {
                    kind: 'field',
                    label: 'Total',
                    fieldId: (0, proof_names_js_1.field)(`${exports.YARD_INVOICE}_total`),
                },
            ],
            pageNumbers: true,
        }),
    },
    {
        name: 'A yard invoice goes by email',
        draft: () => ({
            kind: 'declareDocumentEmail',
            entity: (0, proof_names_js_1.entity)(exports.YARD_INVOICE),
            template: exports.YARD_PDF,
            customer: (0, proof_names_js_1.relation)(`${exports.YARD_INVOICE}_customer`),
            address: (0, proof_names_js_1.field)('custom_party_email'),
            subject: 'Invoice {number}',
            words: 'Hello {customer},\n\nInvoice {number} is attached. The total is {total}.',
        }),
    },
];
/**
 * Task 37: the desk types the machine on the draft invoice, and Nora's report
 * adds the invoices of a month up by it, with bars: what is paid and what is
 * still owed. A figure opens the invoices behind it.
 */
exports.REPORT = 'Hire income by machine';
const PAID = `${N}measure.custom_hire_paid`;
const sum = (measureId, label, name) => ({
    kind: 'inline',
    measureId,
    label,
    operator: { kind: 'sum', fieldId: (0, proof_names_js_1.field)(`${exports.INVOICE}_${name}`) },
});
const reportOn = (definition, filters = []) => {
    const target = (0, report_revision_js_1.reportTargets)(definition).find((one) => one.source.entityId === (0, proof_names_js_1.entity)(exports.INVOICE));
    strict_1.default.ok(target, 'no report is offered on the hire invoices');
    return (0, report_revision_js_1.draftReport)(target, exports.REPORT, {
        dimensions: [{ kind: 'direct', fieldId: (0, proof_names_js_1.field)(`${exports.INVOICE}_machine`) }],
        filters: [
            { kind: 'dateRange', fieldId: (0, proof_names_js_1.field)(`${exports.INVOICE}_document_date`) },
            ...filters,
        ],
        measures: [
            sum(PAID, 'Paid', 'applied'),
            sum(`${N}measure.custom_hire_owed`, 'Still owed', 'balance'),
        ],
        outputs: [
            { kind: 'table' },
            { kind: 'chart', shape: 'bars', measureId: PAID },
        ],
    });
};
/** The same report over the issued invoices only, as its form offers it. */
const stateReport = (definition) => reportOn(definition, [{ kind: 'membership', fieldId: exports.INVOICE_STATE }]);
exports.stateReport = stateReport;
/** The same income by the machine that was booked, which nobody types: bars of
 * what was billed, and a figure opens its invoices (REPORT-OPENS-1). */
exports.BOOKED_REPORT = 'Hire income by booked machine';
const billedBy = (name, group) => ({
    name,
    draft: (authored) => {
        const target = (0, report_revision_js_1.reportTargets)((0, document_generation_draft_js_1.catalogDefinition)(authored)).find((one) => one.source.entityId === (0, proof_names_js_1.entity)(exports.INVOICE));
        strict_1.default.ok(target, 'no report is offered on the hire invoices');
        const pick = (all, label) => drafted(all.find((one) => one.label === label) ?? null, `${label}, of ${all.map((one) => one.label).join(', ')}`);
        const total = pick((0, customize_report_js_1.measureChoices)(target), 'Sum Total').value;
        return (0, report_revision_js_1.draftReport)(target, name, {
            dimensions: [pick((0, customize_report_js_1.dimensionChoices)(target, ''), group).value],
            filters: [
                { kind: 'dateRange', fieldId: (0, proof_names_js_1.field)(`${exports.INVOICE}_document_date`) },
            ],
            measures: [total],
            outputs: [
                { kind: 'table' },
                {
                    kind: 'chart',
                    shape: 'bars',
                    measureId: total.measureId,
                },
            ],
        });
    },
});
exports.billedBy = billedBy;
const earned = [
    {
        name: 'An invoice says which machine it is for',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(exports.INVOICE),
            field: { label: 'Machine', type: 'text' },
        }),
    },
    { name: exports.REPORT, draft: (authored) => reportOn((0, document_generation_draft_js_1.catalogDefinition)(authored)) },
    (0, exports.billedBy)(exports.BOOKED_REPORT, 'Raised from Hires › Machines (booked) (linked record)'),
];
/** Task 31: what was prepared by itself waits in a list the company adds: its
 * own “Ready to check”, over every invoice type it prepares. */
exports.READY = 'Ready to check';
const ready = [
    { name: exports.READY, draft: (0, source_lists_js_1.readyList)(prepared_source_js_1.PREPARED_DRAFTS_SOURCE) },
];
exports.RENTAL_STEPS = [
    ...bills,
    ...hires,
    ...prices,
    ...money,
    ...deliveries,
    ...yard,
    ...email,
    ...earned,
    ...ready,
];
/** Theo runs the hire desk: he quotes, books, bills and takes money. He does
 * not approve, buy, set a price or read the books. */
const may = (type, ...what) => what.map((one) => `${N}permission.${type}_${one}`);
const document = (type) => may(type, 'read', 'create', 'update', 'action_issue', 'action_void');
exports.DESK = {
    name: 'Hire desk',
    /** He is shown customers and suppliers (ROLE-CHOICES-1), makes the papers of
     * what he reads whole (ROLE-PDF-1) and sends them (ROLE-SEND-1). */
    ticks: ['customers', 'makePapers', 'sendPapers'],
    permissions: [
        ...may('legal_entity', 'read'),
        ...may('party', 'read', 'create'),
        ...may(exports.MACHINE, 'read', 'availability'),
        ...may(exports.HIRE, 'read', 'create', 'update', 'bookings', 'action_revise'),
        ...may(exports.HIRE, 'action_approve', 'action_contract', 'action_close'),
        ...may(exports.HIRE, 'action_cancel_quote', 'action_cancel_contract'),
        ...may(exports.HIRE, 'action_change_the_contract', 'machines_exchange'),
        ...may(exports.HIRE, 'hire_price_billing_quote', 'hire_fee_billing_quote'),
        ...may(exports.HIRE, 'billing_generate', 'booking_steward'),
        ...document(exports.INVOICE),
        ...may(`${exports.INVOICE}_lines`, 'read', 'create', 'update'),
        ...document(exports.YARD_INVOICE),
        ...may(`${exports.YARD_INVOICE}_lines`, 'read', 'create', 'update'),
        ...document(exports.PAYMENT),
        ...document(exports.HELD),
        ...document(exports.REFUND),
        ...['payment', 'deposit', 'refund'].flatMap((uses) => may(`custom_${uses}_uses`, 'read', 'create', 'update', 'archive')),
        ...may(exports.JOB, 'read', 'create', 'action_delivered', 'action_call_off'),
        ...may(exports.YARD, 'read', 'create', 'yard_rent_billing_quote'),
        ...may(exports.YARD, 'billing_generate'),
    ],
};
/** Taken by the form of a role, as Nora makes it. */
exports.DESK_ROLE = (0, three_in_one_setup_js_1.role)(exports.DESK);
