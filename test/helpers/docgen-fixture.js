"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOCGEN_PO = exports.DOCGEN_TICKET = exports.DOCGEN_BILL = exports.DOCGEN_JOB = exports.DOCGEN = void 0;
exports.docgenTypes = docgenTypes;
exports.raiseRepairOrder = raiseRepairOrder;
exports.docgenJobTypes = docgenJobTypes;
exports.raiseJob = raiseJob;
exports.docgenBillTypes = docgenBillTypes;
exports.docgenBillPosting = docgenBillPosting;
exports.billWorkOrder = billWorkOrder;
exports.docgenServiceCallType = docgenServiceCallType;
exports.billServiceCall = billServiceCall;
exports.docgenTicketTypes = docgenTicketTypes;
exports.raiseTicketPerFinding = raiseTicketPerFinding;
exports.docgenPoTypes = docgenPoTypes;
exports.raisePurchaseOrder = raisePurchaseOrder;
/**
 * X5-DOCGEN slice 1 test fixture: an inspection with findings raises a repair
 * order with lines (rule 17: a test case only, no business word in code). The
 * repair order's line Amount is a calculated value (Hours x Rate), and the
 * repair order has NO record template binding (N1: lines run through the
 * shared line-insert function, not templateLines).
 */
const NS = 'northstar.app:';
exports.DOCGEN = {
    inspection: `${NS}entity.custom_inspection`,
    findings: `${NS}entity.custom_inspection_lines`,
    findingsParent: `${NS}relation.custom_inspection_lines_parent`,
    repair: `${NS}entity.custom_repair_order`,
    repairLines: `${NS}entity.custom_repair_order_lines`,
    repairLinesParent: `${NS}relation.custom_repair_order_lines_parent`,
    backLink: `${NS}relation.custom_repair_order_inspection`,
    field: (local) => `${NS}field.custom_${local}`,
    operation: `${NS}operation.custom_inspection_repair_order_generate`,
    permission: `${NS}permission.custom_inspection_repair_order_generate`,
    action: `${NS}action.custom_inspection_repair_order_generate`,
};
/** The two record types, their line tables, the back link and Amount. */
function docgenTypes() {
    const f = exports.DOCGEN.field;
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Inspection',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Notes', type: 'text' },
                ],
            },
            {
                kind: 'addLineTable',
                entity: exports.DOCGEN.inspection,
                label: 'Findings',
                fields: [
                    { label: 'Part', type: 'text' },
                    { label: 'Hours', type: 'decimal', scale: 2 },
                    { label: 'Rate', type: 'decimal', scale: 2 },
                ],
            },
            {
                kind: 'addRecordType',
                label: 'Repair order',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Notes', type: 'text' },
                ],
            },
            {
                kind: 'addLink',
                entity: exports.DOCGEN.repair,
                label: 'Inspection',
                target: exports.DOCGEN.inspection,
                required: false,
            },
            {
                kind: 'addLineTable',
                entity: exports.DOCGEN.repair,
                label: 'Lines',
                fields: [
                    { label: 'Part', type: 'text' },
                    { label: 'Hours', type: 'decimal', scale: 2 },
                    { label: 'Rate', type: 'decimal', scale: 2 },
                    { label: 'Amount', type: 'decimal', scale: 2 },
                ],
            },
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: exports.DOCGEN.repairLines,
                value: {
                    kind: 'derived',
                    fieldId: f('repair_order_lines_amount'),
                    expression: {
                        kind: 'arithmetic',
                        operator: 'multiply',
                        left: { kind: 'field', fieldId: f('repair_order_lines_hours') },
                        right: { kind: 'field', fieldId: f('repair_order_lines_rate') },
                    },
                },
            },
        ],
    };
}
/** "Raise repair order" on an inspection, copying its name and findings. */
function raiseRepairOrder(overrides = {}) {
    const f = exports.DOCGEN.field;
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Raise repair order',
        source: exports.DOCGEN.inspection,
        target: {
            kind: 'create',
            entity: exports.DOCGEN.repair,
            backLink: exports.DOCGEN.backLink,
            header: [{ from: f('inspection_name'), to: f('repair_order_name') }],
            lines: {
                from: exports.DOCGEN.findingsParent,
                to: exports.DOCGEN.repairLinesParent,
                map: [
                    {
                        from: f('inspection_lines_part'),
                        to: f('repair_order_lines_part'),
                    },
                    {
                        from: f('inspection_lines_hours'),
                        to: f('repair_order_lines_hours'),
                    },
                    {
                        from: f('inspection_lines_rate'),
                        to: f('repair_order_lines_rate'),
                    },
                ],
            },
            repeat: 'once',
        },
        ...overrides,
    };
}
/**
 * X5-DOCGEN-1 fix round 1: a second pair that copies links (header and line),
 * a quantity and a stored-currency amount, raised on every press (rule 17: a
 * test case only). Survey and Job each have a "Machine" link to Equipment;
 * their Items lines each have an "Equipment" link and a Qty in h. The Job
 * Items also hold Minutes (min), a plain Hours decimal and two fixed-currency
 * fees, so the binder's unit and currency refusals can be named.
 */
exports.DOCGEN_JOB = {
    equipment: `${NS}entity.custom_equipment`,
    survey: `${NS}entity.custom_survey`,
    surveyLines: `${NS}entity.custom_survey_lines`,
    surveyLinesParent: `${NS}relation.custom_survey_lines_parent`,
    surveyMachine: `${NS}relation.custom_survey_machine`,
    surveyLinesEquipment: `${NS}relation.custom_survey_lines_equipment`,
    job: `${NS}entity.custom_job`,
    jobLines: `${NS}entity.custom_job_lines`,
    jobLinesParent: `${NS}relation.custom_job_lines_parent`,
    jobBackLink: `${NS}relation.custom_job_survey`,
    jobMachine: `${NS}relation.custom_job_machine`,
    jobLinesEquipment: `${NS}relation.custom_job_lines_equipment`,
    operation: `${NS}operation.custom_survey_job_generate`,
};
function docgenJobTypes() {
    const J = exports.DOCGEN_JOB;
    const header = (label) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Currency', type: 'currency' },
            {
                label: 'Budget',
                type: 'money',
                currency: { kind: 'stored', fieldLabel: 'Currency' },
            },
        ],
    });
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Equipment',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            header('Survey'),
            {
                kind: 'addLink',
                entity: J.survey,
                label: 'Machine',
                target: J.equipment,
            },
            {
                kind: 'addLineTable',
                entity: J.survey,
                label: 'Items',
                fields: [
                    { label: 'Note', type: 'text' },
                    { label: 'Qty', type: 'quantity', scale: 2, unit: 'h' },
                    {
                        label: 'Fee',
                        type: 'money',
                        currency: { kind: 'fixed', code: 'CAD' },
                    },
                ],
            },
            {
                kind: 'addLink',
                entity: J.surveyLines,
                label: 'Equipment',
                target: J.equipment,
            },
            header('Job'),
            { kind: 'addLink', entity: J.job, label: 'Survey', target: J.survey },
            { kind: 'addLink', entity: J.job, label: 'Machine', target: J.equipment },
            {
                kind: 'addLineTable',
                entity: J.job,
                label: 'Items',
                fields: [
                    { label: 'Note', type: 'text' },
                    { label: 'Qty', type: 'quantity', scale: 2, unit: 'h' },
                    { label: 'Minutes', type: 'quantity', scale: 2, unit: 'min' },
                    { label: 'Hours', type: 'decimal', scale: 2 },
                    {
                        label: 'Fee',
                        type: 'money',
                        currency: { kind: 'fixed', code: 'CAD' },
                    },
                    {
                        label: 'Fee USD',
                        type: 'money',
                        currency: { kind: 'fixed', code: 'USD' },
                    },
                ],
            },
            {
                kind: 'addLink',
                entity: J.jobLines,
                label: 'Equipment',
                target: J.equipment,
            },
        ],
    };
}
/** "Raise job" on a survey, every press: name, Machine, Budget with its Currency, and Items. */
function raiseJob(target = {}) {
    const f = exports.DOCGEN.field;
    const J = exports.DOCGEN_JOB;
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Raise job',
        source: J.survey,
        target: {
            kind: 'create',
            entity: J.job,
            backLink: J.jobBackLink,
            header: [
                { from: f('survey_name'), to: f('job_name') },
                { from: J.surveyMachine, to: J.jobMachine },
                { from: f('survey_currency'), to: f('job_currency') },
                { from: f('survey_budget'), to: f('job_budget') },
            ],
            lines: {
                from: J.surveyLinesParent,
                to: J.jobLinesParent,
                map: [
                    { from: f('survey_lines_note'), to: f('job_lines_note') },
                    { from: f('survey_lines_qty'), to: f('job_lines_qty') },
                    { from: f('survey_lines_fee'), to: f('job_lines_fee') },
                    { from: J.surveyLinesEquipment, to: J.jobLinesEquipment },
                ],
            },
            repeat: 'eachPress',
            ...target,
        },
    };
}
/**
 * X5-DOCGEN slice 2 test fixture (rule 17: a test case only): a client's
 * work order with Lines (Part, Kind = Parts or Labour, Amount in the work
 * order's Currency, Done on) billed onto a taxed invoice whose lines choose
 * their account. Labour is a host line like parts (§9.2 route 1): its rate is
 * a field the business keeps, copied onto the line, so the line's Amount is
 * what is billed.
 */
exports.DOCGEN_BILL = {
    client: `${NS}entity.custom_client`,
    order: `${NS}entity.custom_work_order`,
    orderLines: `${NS}entity.custom_work_order_lines`,
    orderLinesParent: `${NS}relation.custom_work_order_lines_parent`,
    orderClient: `${NS}relation.custom_work_order_client`,
    invoice: `${NS}entity.custom_invoice`,
    invoiceLines: `${NS}entity.custom_invoice_lines`,
    invoiceLinesParent: `${NS}relation.custom_invoice_lines_parent`,
    invoiceClient: `${NS}relation.custom_invoice_client`,
    field: (local) => `${NS}field.custom_${local}`,
    state: (local) => `${NS}state.custom_${local}`,
    operation: `${NS}operation.custom_work_order_invoice_generate`,
    permission: `${NS}permission.custom_work_order_invoice_generate`,
    call: `${NS}entity.custom_service_call`,
    callLines: `${NS}entity.custom_service_call_lines`,
    callLinesParent: `${NS}relation.custom_service_call_lines_parent`,
    callClient: `${NS}relation.custom_service_call_client`,
};
/** The client, the invoice (an open item with lines) and the work order. */
function docgenBillTypes() {
    const b = exports.DOCGEN_BILL;
    const f = b.field;
    const stored = { kind: 'stored', fieldLabel: 'Currency' };
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Client',
                companyOwnership: 'tenantShared',
                fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
                kind: 'addRecordType',
                label: 'Invoice',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                    { label: 'Number', type: 'text' },
                    { label: 'Document date', type: 'date' },
                    { label: 'Subtotal', type: 'money', currency: stored },
                    { label: 'Total', type: 'money', currency: stored },
                    { label: 'Applied', type: 'money', currency: stored },
                    { label: 'Balance', type: 'money', currency: stored },
                ],
            },
            {
                kind: 'declareLifecycle',
                entity: b.invoice,
                initial: 'Draft',
                states: [
                    { label: 'Draft' },
                    { label: 'Open' },
                    { label: 'Partially settled' },
                    { label: 'Settled' },
                    { label: 'Void' },
                ],
                transitions: [
                    { label: 'Issue', from: 'Draft', to: 'Open' },
                    { label: 'Void', from: 'Open', to: 'Void' },
                ],
            },
            {
                kind: 'addLineTable',
                entity: b.invoice,
                label: 'Lines',
                fields: [
                    { label: 'Item', type: 'text' },
                    { label: 'Amount', type: 'money', currency: stored },
                ],
            },
            {
                kind: 'addLink',
                entity: b.invoice,
                label: 'Client',
                target: b.client,
                required: true,
            },
            {
                kind: 'declareOpenItem',
                entity: b.invoice,
                direction: 'receivable',
                side: 'debit',
                counterparty: b.invoiceClient,
                currencyField: f('invoice_currency'),
                numberField: f('invoice_number'),
                documentDateField: f('invoice_document_date'),
                subtotalField: f('invoice_subtotal'),
                totalField: f('invoice_total'),
                appliedField: f('invoice_applied'),
                balanceField: f('invoice_balance'),
                lines: {
                    relation: b.invoiceLinesParent,
                    amountField: f('invoice_lines_amount'),
                },
                states: {
                    draft: b.state('invoice_draft'),
                    open: b.state('invoice_open'),
                    partiallySettled: b.state('invoice_partially_settled'),
                    settled: b.state('invoice_settled'),
                    void: b.state('invoice_void'),
                },
                issue: `${NS}transition.custom_invoice_issue`,
                void: `${NS}transition.custom_invoice_void`,
                numbering: { prefix: 'FN' },
            },
            {
                kind: 'addRecordType',
                label: 'Work order',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                    { label: 'PO number', type: 'text' },
                    { label: 'Notes', type: 'text' },
                    { label: 'Tax code', type: 'text' },
                ],
            },
            {
                kind: 'addLink',
                entity: b.order,
                label: 'Client',
                target: b.client,
                required: true,
            },
            {
                kind: 'declareLifecycle',
                entity: b.order,
                initial: 'Open',
                states: [
                    { label: 'Open' },
                    { label: 'Done' },
                    { label: 'Closed' },
                    { label: 'Cancelled' },
                ],
                transitions: [
                    { label: 'Finish', from: 'Open', to: 'Done' },
                    { label: 'Close', from: 'Done', to: 'Closed' },
                    { label: 'Cancel', from: 'Done', to: 'Cancelled' },
                ],
            },
            {
                kind: 'addLineTable',
                entity: b.order,
                label: 'Lines',
                fields: [
                    { label: 'Part', type: 'text' },
                    { label: 'Kind', type: 'choice', options: ['Parts', 'Labour'] },
                    { label: 'Amount', type: 'money', currency: stored },
                    { label: 'Done on', type: 'date' },
                ],
            },
        ],
    };
}
/** The invoice's posting (lines choose revenue or other income) and tax. */
function docgenBillPosting() {
    return [
        {
            kind: 'declareOpenItemPosting',
            entity: exports.DOCGEN_BILL.invoice,
            defaultRoleId: 'northstar.ledger:role.revenue',
            allowedRoleIds: [
                'northstar.ledger:role.revenue',
                'northstar.ledger:role.other_income',
            ],
            lineChoosesAccount: true,
        },
        {
            kind: 'declareDocumentTax',
            schemaVersion: 'v6',
            entity: exports.DOCGEN_BILL.invoice,
        },
    ];
}
/** "Bill work order" (D6: one press, two roles, one tax code). */
function billWorkOrder(overrides = {}) {
    const b = exports.DOCGEN_BILL;
    const f = b.field;
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Bill work order',
        source: b.order,
        gate: {
            states: [b.state('work_order_open'), b.state('work_order_done')],
        },
        target: {
            kind: 'bill',
            document: b.invoice,
            counterparty: b.orderClient,
            currency: { fieldId: f('work_order_currency') },
            lines: {
                kind: 'relation',
                relation: b.orderLinesParent,
                amount: f('work_order_lines_amount'),
                role: {
                    fieldId: f('work_order_lines_kind'),
                    map: [
                        { value: 'Parts', roleId: 'northstar.ledger:role.revenue' },
                        { value: 'Labour', roleId: 'northstar.ledger:role.other_income' },
                    ],
                },
                taxCode: { code: 'TEST-GST' },
                copy: [
                    { from: f('work_order_lines_part'), to: f('invoice_lines_item') },
                ],
                lock: 'notIssued',
            },
            earned: { kind: 'field', fieldId: f('work_order_lines_done_on') },
            fence: [f('work_order_po_number')],
            holdStates: [
                b.state('work_order_open'),
                b.state('work_order_done'),
                b.state('work_order_closed'),
            ],
        },
        ...overrides,
    };
}
/**
 * A second billed type for the `notOnInvoice` lock (fix round 1): a service
 * call with no lifecycle, whose Lines (Part, Amount) bill onto the same
 * invoice under one role, and cannot be changed while on any invoice.
 */
function docgenServiceCallType() {
    const b = exports.DOCGEN_BILL;
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Service call',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                ],
            },
            {
                kind: 'addLink',
                entity: b.call,
                label: 'Client',
                target: b.client,
                required: true,
            },
            {
                kind: 'addLineTable',
                entity: b.call,
                label: 'Lines',
                fields: [
                    { label: 'Part', type: 'text' },
                    {
                        label: 'Amount',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Currency' },
                    },
                ],
            },
        ],
    };
}
/** "Bill service call": one role, the press day, `notOnInvoice`. */
function billServiceCall() {
    const b = exports.DOCGEN_BILL;
    const f = b.field;
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Bill service call',
        source: b.call,
        target: {
            kind: 'bill',
            document: b.invoice,
            counterparty: b.callClient,
            currency: { fieldId: f('service_call_currency') },
            lines: {
                kind: 'relation',
                relation: b.callLinesParent,
                amount: f('service_call_lines_amount'),
                role: { roleId: 'northstar.ledger:role.revenue' },
                taxCode: { code: 'TEST-GST' },
                copy: [
                    { from: f('service_call_lines_part'), to: f('invoice_lines_item') },
                ],
                lock: 'notOnInvoice',
            },
            earned: { kind: 'pressDay' },
        },
    };
}
/**
 * X5-DOCGEN-3a (per-line Raise, rule 17: a test case only): an inspection
 * raises one work ticket per finding, copying the finding's Part into the
 * ticket's Name, its Hours, and the inspection's name into Notes.
 */
exports.DOCGEN_TICKET = {
    ticket: `${NS}entity.custom_work_ticket`,
    backLink: `${NS}relation.custom_work_ticket_inspection`,
    operation: `${NS}operation.custom_inspection_work_ticket_generate`,
    permission: `${NS}permission.custom_inspection_work_ticket_generate`,
};
function docgenTicketTypes() {
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Work ticket',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Notes', type: 'text' },
                    { label: 'Hours', type: 'decimal', scale: 2 },
                ],
            },
            {
                kind: 'addLink',
                entity: exports.DOCGEN_TICKET.ticket,
                label: 'Inspection',
                target: exports.DOCGEN.inspection,
                required: false,
            },
        ],
    };
}
/** "Raise work tickets": one work ticket per live finding of an inspection. */
function raiseTicketPerFinding(overrides = {}) {
    const f = exports.DOCGEN.field;
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Raise work tickets',
        source: exports.DOCGEN.inspection,
        target: {
            kind: 'create',
            entity: exports.DOCGEN_TICKET.ticket,
            backLink: exports.DOCGEN_TICKET.backLink,
            header: [
                { from: f('inspection_lines_part'), to: f('work_ticket_name') },
                { from: f('inspection_lines_hours'), to: f('work_ticket_hours') },
                { from: f('inspection_name'), to: f('work_ticket_notes') },
            ],
            perLine: { relation: exports.DOCGEN.findingsParent },
            repeat: 'once',
        },
        ...overrides,
    };
}
/**
 * X5-DOCGEN-3b (built-in target, rule 17: a test case only): a material
 * request with lines raises a draft purchase order through the purchase
 * order's own create; the purchasing module admits the target by declaring
 * `generationTarget` on its create.
 */
exports.DOCGEN_PO = {
    request: `${NS}entity.custom_material_request`,
    requestLines: `${NS}entity.custom_material_request_lines`,
    requestLinesParent: `${NS}relation.custom_material_request_lines_parent`,
    order: `${NS}entity.purchase_order`,
    orderLines: `${NS}entity.purchase_order_line`,
    orderLinesParent: `${NS}relation.purchase_order_line_order`,
    operation: `${NS}operation.custom_material_request_purchase_order_generate`,
    permission: `${NS}permission.custom_material_request_purchase_order_generate`,
    createPermission: `${NS}permission.purchase_order_create`,
    lineCreatePermission: `${NS}permission.purchase_order_line_create`,
    field: (id) => `${NS}field.${id}`,
};
function docgenPoTypes() {
    return {
        kind: 'changeSet',
        patches: [
            {
                kind: 'addRecordType',
                label: 'Material request',
                companyOwnership: 'entityOwned',
                fields: [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Supplier id', type: 'text', required: true },
                    { label: 'Currency code', type: 'text', required: true },
                    { label: 'Unit cost', type: 'decimal', scale: 2 },
                ],
            },
            {
                kind: 'addLineTable',
                entity: exports.DOCGEN_PO.request,
                label: 'Lines',
                fields: [
                    { label: 'Item', type: 'text' },
                    { label: 'Qty', type: 'decimal', scale: 2 },
                    { label: 'Cost', type: 'decimal', scale: 2 },
                ],
            },
        ],
    };
}
/** "Raise purchase order": a draft PO with the request's supplier and lines. */
function raisePurchaseOrder(target = {}) {
    const f = exports.DOCGEN.field;
    const p = exports.DOCGEN_PO.field;
    return {
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: 'Raise purchase order',
        source: exports.DOCGEN_PO.request,
        target: {
            kind: 'create',
            entity: exports.DOCGEN_PO.order,
            header: [
                {
                    from: f('material_request_supplier_id'),
                    to: p('purchase_order_supplier_party_id'),
                },
                {
                    from: f('material_request_currency_code'),
                    to: p('purchase_order_currency'),
                },
                { from: f('material_request_name'), to: p('purchase_order_notes') },
            ],
            lines: {
                from: exports.DOCGEN_PO.requestLinesParent,
                to: exports.DOCGEN_PO.orderLinesParent,
                map: [
                    {
                        from: f('material_request_lines_item'),
                        to: p('purchase_order_line_item_id'),
                    },
                    {
                        from: f('material_request_lines_qty'),
                        to: p('purchase_order_line_ordered_quantity'),
                    },
                ],
            },
            repeat: 'once',
            ...target,
        },
    };
}
