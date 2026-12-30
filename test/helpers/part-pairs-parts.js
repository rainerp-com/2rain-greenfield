"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.NO_PART = exports.PARTS = void 0;
/**
 * PAIRS-1: the parts an owner adds through Customize, one entry for each
 * change kind and for each option of one that changes what happens. A part is
 * drafted by the product's own drafting function where there is one, so a
 * choice the form would not offer is seen as such.
 *
 * `slot`: parts with one slot are choices of the same thing (a booking that is
 * tracked, or only scheduled). `needs` names slots: the pair's other part
 * fills one when it can, the slot's first part fills it otherwise. A need
 * with a dot names one part, where only that choice will do.
 */
const structure_fixture_js_1 = require("./structure-fixture.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const calculated_display_draft_js_1 = require("../../packages/customization/src/calculated-display-draft.js");
const collect_draft_js_1 = require("../../packages/customization/src/collect-draft.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const booking_class_js_1 = require("../../packages/customization/src/booking-class.js");
const report_revision_js_1 = require("../../packages/customization/src/report-revision.js");
const return_credit_draft_js_1 = require("../../packages/customization/src/return-credit-draft.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const logic_block_fixture_js_1 = require("./logic-block-fixture.js");
const part_pairs_company_js_1 = require("./part-pairs-company.js");
const v = 'v6';
const LINES = `${part_pairs_company_js_1.ORDER}_lines`;
const TASKS = `${part_pairs_company_js_1.JOB}_lines`;
const DELIVERY = 'custom_deliveries';
const ROLE = 'second-person';
const normal = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
const rowsOf = (authored, key) => (authored[key] ?? []);
const targetOf = (value) => String(value.targetId);
const only = (found, what) => {
    if (found.length < 1)
        throw new Error(`NOT OFFERED: ${what}`);
    return found[0];
};
const action = (type, name) => (0, part_pairs_company_js_1.operation)(`${type}_action_${name}`);
const stateField = (authored, type) => (0, booking_rules_js_1.lifecycleStateField)(String(only(rowsOf(authored, 'stateMachines').filter((m) => targetOf(m.entity) === (0, part_pairs_company_js_1.entity)(type)), `the stages of ${type}`).machineId));
const role = (name) => `northstar.ledger:role.${name}`;
/** The package after more changes, for a drafting function's next step. */
const after = (chain, changes) => {
    const result = (0, index_js_2.applyCustomizationPatches)((0, part_pairs_company_js_1.companyAuthored)(), [
        ...chain,
        ...changes.map((one) => (0, index_js_2.preparePatchForRecording)(index_js_2.CustomizationPatchSchema.parse(one))),
    ]);
    if (result.status !== 'applied')
        throw new Error(result.message);
    return result.authored;
};
/** A bill of a supplier for freight, posted to an expense account. */
function supplierBill() {
    const own = 'custom_supplier_bills';
    return [
        (0, part_pairs_company_js_1.recordType)('Supplier bills', [
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Number', type: 'text' },
            { label: 'Document date', type: 'date' },
            (0, part_pairs_company_js_1.money)('Asked', true),
            ...['Subtotal', 'Total', 'Applied', 'Balance'].map((one) => (0, part_pairs_company_js_1.money)(one)),
        ]),
        (0, part_pairs_company_js_1.link)(own, 'Supplier', part_pairs_company_js_1.PARTY, true),
        {
            kind: 'declareLifecycle',
            entity: (0, part_pairs_company_js_1.entity)(own),
            initial: 'Draft',
            states: ['Draft', 'Open', 'Partially settled', 'Settled', 'Void'].map((label) => ({ label })),
            transitions: [
                { label: 'Issue', from: 'Draft', to: 'Open' },
                { label: 'Void', from: 'Open', to: 'Void' },
            ],
        },
        {
            kind: 'declareOpenItem',
            entity: (0, part_pairs_company_js_1.entity)(own),
            direction: 'payable',
            side: 'debit',
            counterparty: (0, part_pairs_company_js_1.relation)(`${own}_supplier`),
            currencyField: (0, part_pairs_company_js_1.field)(`${own}_currency`),
            numberField: (0, part_pairs_company_js_1.field)(`${own}_number`),
            documentDateField: (0, part_pairs_company_js_1.field)(`${own}_document_date`),
            subtotalField: (0, part_pairs_company_js_1.field)(`${own}_subtotal`),
            totalField: (0, part_pairs_company_js_1.field)(`${own}_total`),
            appliedField: (0, part_pairs_company_js_1.field)(`${own}_applied`),
            balanceField: (0, part_pairs_company_js_1.field)(`${own}_balance`),
            amountField: (0, part_pairs_company_js_1.field)(`${own}_asked`),
            states: {
                draft: (0, part_pairs_company_js_1.state)(`${own}_draft`),
                open: (0, part_pairs_company_js_1.state)(`${own}_open`),
                partiallySettled: (0, part_pairs_company_js_1.state)(`${own}_partially_settled`),
                settled: (0, part_pairs_company_js_1.state)(`${own}_settled`),
                void: (0, part_pairs_company_js_1.state)(`${own}_void`),
            },
            issue: (0, part_pairs_company_js_1.transition)(`${own}_issue`),
            void: (0, part_pairs_company_js_1.transition)(`${own}_void`),
            numbering: { prefix: 'SB' },
        },
        {
            kind: 'declareOpenItemPosting',
            entity: (0, part_pairs_company_js_1.entity)(own),
            defaultRoleId: role('expense'),
            allowedRoleIds: [role('expense')],
        },
    ];
}
const parts = [];
const part = (id, label, kinds, draft, more = {}) => parts.push({
    id,
    label,
    block: id.split('.')[0],
    kinds: typeof kinds === 'string' ? [kinds] : kinds,
    draft: typeof draft === 'function' ? draft : () => draft,
    ...more,
});
// ---- Stages of the order: one choice, made when the stages are made -------
const orderStages = (more = {}, agreed = {}) => ({
    kind: 'declareLifecycle',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    initial: 'Draft',
    states: [
        { label: 'Draft' },
        { label: 'Agreed', role: 'inProgress', ...agreed },
        { label: 'Done', role: 'success' },
        { label: 'Cancelled', role: 'blocked' },
    ],
    transitions: [
        { label: 'Agree', from: 'Draft', to: 'Agreed' },
        { label: 'Finish', from: 'Agreed', to: 'Done' },
        { label: 'Reopen', from: 'Agreed', to: 'Draft' },
        { label: 'Cancel', from: 'Draft', to: 'Cancelled', cancels: true },
    ],
    ...more,
});
part('stage.plain', 'Stages on orders', 'declareLifecycle', orderStages(), {
    slot: 'stages',
});
part('stage.locked', 'Stages on orders, not edited once agreed', 'declareLifecycle', orderStages({}, { locked: true }), { slot: 'stages' });
// ---- Records, fields, links -----------------------------------------------
part('record.field', 'One more field on orders', 'addField', {
    kind: 'addField',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    field: { label: 'Reference', type: 'text' },
});
part('record.lineField', 'One more amount on order lines', 'addField', {
    kind: 'addField',
    entity: (0, part_pairs_company_js_1.entity)(LINES),
    field: { label: 'Surcharge', type: 'decimal', scale: 2 },
});
part('record.billField', 'One more field on bills', 'addField', {
    kind: 'addField',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
    field: { label: 'Reference', type: 'text' },
});
part('record.itemField', 'One more field on items', 'addField', {
    kind: 'addField',
    entity: part_pairs_company_js_1.ITEM,
    field: { label: 'Brand', type: 'text' },
});
part('record.choice', 'One more choice', 'addChoice', {
    kind: 'addChoice',
    enumField: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_priority`),
    option: 'Low',
});
part('record.moment', 'A date and time on jobs', 'addDateTimeField', {
    kind: 'addDateTimeField',
    schemaVersion: 'northstar.date-time-field/v1',
    target: { kind: 'tenantRecordType', recordTypeId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB) },
    fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_expected_at`),
    label: 'Expected at',
    required: false,
    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
});
part('record.address', 'An address on orders', 'addAddressField', {
    kind: 'addAddressField',
    schemaVersion: v,
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_site`),
    label: 'Site',
    required: false,
}, { slot: 'address' });
part('link.later', 'A link from orders to a unit', 'addLink', (0, part_pairs_company_js_1.link)(part_pairs_company_js_1.ORDER, 'Unit wanted', (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT)));
part('link.line', 'A link from order lines to a unit', 'addLink', (0, part_pairs_company_js_1.link)(LINES, 'For unit', (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT)));
part('line.second', 'A second list of lines on orders', 'addLineTable', {
    kind: 'addLineTable',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    label: 'Extras',
    fields: [
        { label: 'What', type: 'text', required: true },
        { label: 'Charge', type: 'decimal', scale: 2 },
    ],
});
part('line.fill', 'Job tasks filled from the order', 'declareLineFill', {
    kind: 'declareLineFill',
    schemaVersion: v,
    recordType: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    lines: (0, part_pairs_company_js_1.relation)(`${TASKS}_parent`),
    sourceLink: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    sourceLines: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`),
    quantity: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_count`),
    map: [
        {
            from: (0, part_pairs_company_js_1.field)(`${LINES}_description`),
            to: (0, part_pairs_company_js_1.field)(`${TASKS}_what`),
            scaled: false,
        },
        {
            from: (0, part_pairs_company_js_1.field)(`${LINES}_quantity`),
            to: (0, part_pairs_company_js_1.field)(`${TASKS}_hours`),
            scaled: true,
        },
    ],
    states: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_open`)],
});
part('line.structure', 'An order line can be another order', ['addLink', 'declareStructure'], (0, part_pairs_company_js_1.set)([
    (0, part_pairs_company_js_1.link)(LINES, 'Inner order', (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER)),
    {
        kind: 'declareStructure',
        schemaVersion: v,
        recordType: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
        lines: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`),
        child: (0, part_pairs_company_js_1.relation)(`${LINES}_inner_order`),
        quantity: (0, part_pairs_company_js_1.field)(`${LINES}_quantity`),
        item: (0, part_pairs_company_js_1.relation)(`${LINES}_product`),
    },
]));
// ---- Stages changed later --------------------------------------------------
part('stage.more', 'A further stage on orders', 'extendLifecycle', {
    kind: 'extendLifecycle',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    states: [{ label: 'Paused' }],
    transitions: [
        { label: 'Pause', from: 'Agreed', to: 'Paused' },
        { label: 'Resume', from: 'Paused', to: 'Agreed' },
    ],
}, { needs: ['stages'] });
part('stage.second', 'A second action that agrees an order', 'extendLifecycle', {
    kind: 'extendLifecycle',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    states: [],
    transitions: [{ label: 'Agree by phone', from: 'Draft', to: 'Agreed' }],
}, { needs: ['stages'] });
part('stage.cancels', 'An action means cancelling (jobs: Put back)', 'extendLifecycle', {
    kind: 'extendLifecycle',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    states: [{ label: 'Dropped', role: 'blocked' }],
    transitions: [
        { label: 'Drop', from: 'Under way', to: 'Dropped', cancels: true },
    ],
});
const editable = (type, stage) => (authored) => (0, index_js_2.draftEditStages)((0, index_js_2.editStageTargets)(normal(authored)), (0, part_pairs_company_js_1.entity)(type), [stage]);
part('stage.editable', 'Orders can be edited once agreed', 'extendLifecycle', editable(part_pairs_company_js_1.ORDER, 'Agreed'), { needs: ['stages'] });
part('stage.editableJob', 'Jobs can be edited while under way', 'extendLifecycle', editable(part_pairs_company_js_1.JOB, 'Under way'));
part('stage.lines', 'Stages on each task', 'declareLifecycle', {
    kind: 'declareLifecycle',
    entity: (0, part_pairs_company_js_1.entity)(TASKS),
    initial: 'To do',
    states: [{ label: 'To do' }, { label: 'Ready', role: 'success' }],
    transitions: [
        { label: 'Mark ready', from: 'To do', to: 'Ready' },
        { label: 'Not ready', from: 'Ready', to: 'To do' },
    ],
}, { slot: 'taskStages' });
// ---- Rules -----------------------------------------------------------------
part('rule.value', 'A job without a note is refused', 'addValidation', {
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: v,
        ruleId: `${part_pairs_company_js_1.NS}:rule.custom_jobs_note`,
        targetId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
        boundOperationIds: [action(part_pairs_company_js_1.JOB, 'start')],
        trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: v },
        absence: { kind: 'validationThreeValued', schemaVersion: v },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'Write a note before the job starts.',
        fieldAnchors: [(0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_note`)],
        predicate: {
            schemaVersion: v,
            kind: 'required',
            operand: {
                schemaVersion: v,
                kind: 'field',
                fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_note`),
                select: 'value',
            },
        },
    },
});
const waits = (type, move, requires, more = {}) => ({
    kind: 'guardMove',
    entity: (0, part_pairs_company_js_1.entity)(type),
    action: move,
    requires,
    ...more,
});
part('rule.linked', 'A job starts only when its order is agreed', 'guardMove', waits(part_pairs_company_js_1.JOB, 'Start', {
    kind: 'linkedIn',
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    states: ['Agreed'],
}), { needs: ['stages'] });
part('rule.linkedWarns', 'Starting a job warns when its unit is in repair', 'guardMove', waits(part_pairs_company_js_1.JOB, 'Start', {
    kind: 'linkedIn',
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`),
    states: ['Available'],
    whenEmpty: 'allow',
}, { otherwise: 'warn' }));
part('rule.notBooked', 'A booked unit is not sent to repair', 'guardMove', waits(part_pairs_company_js_1.UNIT, 'Send to repair', { kind: 'notBooked' }), { needs: ['booking'] });
part('rule.lineAnswers', 'A job finishes when its tasks are good', 'guardMove', waits(part_pairs_company_js_1.JOB, 'Finish', {
    kind: 'linesIn',
    lines: (0, part_pairs_company_js_1.relation)(`${TASKS}_parent`),
    field: (0, part_pairs_company_js_1.field)(`${TASKS}_result`),
    answers: ['Good'],
}));
part('rule.partsTaken', 'An order finishes when everything was taken', 'guardMove', waits(part_pairs_company_js_1.ORDER, 'Finish', { kind: 'partsTaken' }), { needs: ['stages', 'stock'] });
part('rule.partsBack', 'An order is cancelled when nothing taken is still out', 'guardMove', waits(part_pairs_company_js_1.ORDER, 'Cancel', { kind: 'partsBack' }), { needs: ['stages', 'stock'] });
part('rule.partsBilled', 'An order finishes when what was taken is billed', 'guardMove', waits(part_pairs_company_js_1.ORDER, 'Finish', { kind: 'partsBilled' }), { needs: ['stages', 'raise.billTaken'] });
part('rule.billsPaid', 'An order finishes, and lets go of what it books, when its bills are paid', 'guardMove', waits(part_pairs_company_js_1.ORDER, 'Finish', { kind: 'billsPaid', atOut: true }), { needs: ['stages', 'raise.billTaken', 'books.bill'] });
part('rule.creditLimit', "An order is agreed only within its customer's credit limit", 'guardMove', waits(part_pairs_company_js_1.ORDER, 'Agree', {
    kind: 'creditLimit',
    customer: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`),
    limit: (0, part_pairs_company_js_1.field)('party_credit_limit'),
    amount: {
        field: (0, part_pairs_company_js_1.field)(`${LINES}_amount`),
        lines: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`),
    },
    agreed: ['Agreed'],
}), { needs: ['stages'] });
part('kept.while', 'A started job stays as it is while its order is agreed', 'declareKeptWhile', {
    kind: 'declareKeptWhile',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    linkedStates: [`${part_pairs_company_js_1.NS}:state.${part_pairs_company_js_1.ORDER}_agreed`],
    states: ['under_way', 'finished'].map((one) => `${part_pairs_company_js_1.NS}:state.${part_pairs_company_js_1.JOB}_${one}`),
    actions: ['start', 'put_back'].map((one) => `${part_pairs_company_js_1.NS}:transition.${part_pairs_company_js_1.JOB}_${one}`),
}, { needs: ['stages'] });
part('kept.links', 'A job can be archived while bills name it', 'declareKeptLinks', {
    kind: 'declareKeptLinks',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    links: [(0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.BILL}_lines_job`)],
});
part('link.changes', 'The customer of a job may be changed later', 'declareLinkLater', {
    kind: 'declareLinkLater',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    links: [(0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_customer`)],
    change: 'yes',
});
part('rule.clocksStopped', 'A job finishes when nobody is clocked in', 'guardMove', waits(part_pairs_company_js_1.JOB, 'Finish', { kind: 'clocksStopped' }), { needs: ['clock'] });
part('rule.linkedHere', 'An order finishes when its jobs are finished', 'guardMove', waits(part_pairs_company_js_1.ORDER, 'Finish', {
    kind: 'linkedHereIn',
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    states: ['Finished'],
    whenNone: 'allow',
}), { needs: ['stages'] });
part('rule.counted', 'An order finishes when all is delivered', 'guardMove', (authored) => waits(part_pairs_company_js_1.ORDER, 'Finish', {
    kind: 'countedInFull',
    count: String(only(rowsOf(authored, 'progressMeasures').filter((m) => m.sourceLineType === (0, part_pairs_company_js_1.entity)(LINES)), 'a count of the order lines').id),
}), { needs: ['stages', 'count'] });
part('rule.signed', 'An order is agreed when the customer signed', 'guardMove', waits(part_pairs_company_js_1.ORDER, 'Agree', {
    kind: 'signed',
    field: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_signature`),
}), { needs: ['stages', 'signature'] });
// ---- Approvals -------------------------------------------------------------
const approve = (type, move, more = {}) => ({
    kind: 'requireApproval',
    entity: (0, part_pairs_company_js_1.entity)(type),
    action: move,
    ...more,
});
part('approval.order', 'Agreeing an order needs approval', 'requireApproval', approve(part_pairs_company_js_1.ORDER, 'Agree'), { needs: ['stages'], slot: 'approval' });
part('approval.role', 'The same, by a named role', 'requireApproval', approve(part_pairs_company_js_1.ORDER, 'Agree', { approver: { kind: 'role', roleKey: ROLE } }), { needs: ['stages', 'role'], slot: 'approvalRole' });
part('approval.values', 'The approver sees values entered for it', 'requireApproval', approve(part_pairs_company_js_1.ORDER, 'Agree', { argumentFields: [(0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_note`)] }), { needs: ['stages'], slot: 'approval' });
part('approval.edits', 'Edits of an agreed order need approval', 'requireApproval', {
    kind: 'requireApproval',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    changes: true,
    whileIn: ['Agreed'],
}, { needs: ['stages'] });
part('approval.job', 'Finishing a job needs approval', 'requireApproval', approve(part_pairs_company_js_1.JOB, 'Finish'));
part('approval.unit', 'Sending a unit to repair needs approval', 'requireApproval', approve(part_pairs_company_js_1.UNIT, 'Send to repair'));
part('approval.lines', 'Marking a task ready needs approval', 'requireApproval', approve(TASKS, 'Mark ready'), { needs: ['taskStages'] });
// ---- Bookings ---------------------------------------------------------------
const books = (owner, name, label, more = {
    fulfilment: 'tracked',
    maxBackdateDays: 31,
}) => (authored) => {
    const resources = (0, index_js_2.bookableResourceTargets)(authored);
    const bookable = rowsOf(authored, 'operations').some((op) => op.booking?.resourceEntity === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT) &&
        op.lifecycle !== 'retired');
    const resource = bookable
        ? []
        : [
            (0, index_js_2.draftBookableResource)(resources, {
                kind: 'declareBookableResource',
                bookableResource: { action: 'declare', entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT) },
            }),
        ];
    const slot = (0, index_js_2.draftBookingSlot)(resources, (0, index_js_2.bookingOwnerTargets)(authored), {
        kind: 'declareBookingSlot',
        bookingSlot: {
            action: 'declare',
            ownerEntityId: (0, part_pairs_company_js_1.entity)(owner),
            resourceEntityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT),
            role: name,
            roleLabel: label,
            // Where a type has more than one right to change it, the form asks.
            writePermission: `${part_pairs_company_js_1.NS}:permission.${owner}_update`,
            ...more,
        },
    }, resource);
    return resource.length ? (0, part_pairs_company_js_1.set)([...resource, slot]) : slot;
};
const BOOKING = ['declareBookableResource', 'declareBookingSlot'];
part('booking.tracked', 'An order books a unit, handed over and returned', BOOKING, books(part_pairs_company_js_1.ORDER, 'unit', 'Unit'), { slot: 'booking' });
part('booking.scheduled', 'An order books a unit, hours only', BOOKING, books(part_pairs_company_js_1.ORDER, 'unit', 'Unit', { fulfilment: 'scheduled' }), { slot: 'booking' });
part('booking.line', 'A task books a unit', BOOKING, books(TASKS, 'tool', 'Tool', {
    fulfilment: 'tracked',
    maxBackdateDays: 31,
}));
part('booking.job', 'A job books a unit, hours only', BOOKING, books(part_pairs_company_js_1.JOB, 'helper', 'Helper', { fulfilment: 'scheduled' }));
const slotOf = (targets) => only(targets.filter((t) => t.slotId.includes(`${part_pairs_company_js_1.ORDER}_unit`)), 'the booking of a unit on orders');
part('booking.stages', 'A unit is booked only on an agreed order', 'limitBookingStates', (authored) => {
    const targets = (0, index_js_2.bookingStatesTargets)(authored);
    return (0, index_js_2.draftBookingStates)(targets, {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: slotOf(targets).slotId,
            states: ['Agreed'],
            release: true,
        },
    })[0];
}, { needs: ['stages', 'booking'] });
part('booking.stock', 'Hand over and Return move the unit in stock', 'addBookingSlotTasks', (authored) => {
    const targets = (0, index_js_2.slotStockTargets)(authored);
    return (0, index_js_2.draftSlotStock)(targets, {
        action: 'linkStock',
        slotId: slotOf(targets).slotId,
        item: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.UNIT}_stock_item`),
        location: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.UNIT}_kept_at`),
        outLocation: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.UNIT}_out_at`),
    })[0];
}, { needs: ['booking'] });
part('booking.exchange', 'The booked unit can be exchanged', 'addBookingSlotTasks', (authored) => {
    const targets = (0, index_js_2.slotExchangeTargets)(authored);
    return (0, index_js_2.draftSlotExchange)(targets, {
        action: 'allowExchange',
        slotId: slotOf(targets).slotId,
    });
}, { needs: ['booking'] });
part('booking.dates', 'The dates of the booking can be changed', 'addBookingSlotTasks', (authored) => {
    const targets = (0, index_js_2.slotDatesTargets)(authored);
    return (0, index_js_2.draftSlotDates)(targets, {
        action: 'allowDates',
        slotId: slotOf(targets).slotId,
    });
}, { needs: ['booking'] });
part('booking.late', 'The booked unit goes out after its booked end, with a new end', 'addBookingSlotTasks', (authored) => {
    const targets = (0, index_js_2.slotLateTargets)(authored);
    return (0, index_js_2.draftSlotLate)(targets, {
        action: 'allowLate',
        slotId: slotOf(targets).slotId,
    });
}, { needs: ['booking.dates'] });
part('booking.period', 'The booking takes the dates of the order', 'addBookingSlotTasks', (authored) => {
    const targets = (0, index_js_2.slotPeriodTargets)(authored);
    return (0, index_js_2.draftSlotPeriod)(targets, {
        action: 'takePeriod',
        slotId: slotOf(targets).slotId,
        start: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_starts_at`),
        end: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_ends_at`),
    });
}, { needs: ['booking'] });
part('booking.blocked', 'A unit in repair cannot be booked', 'declareResourceBlock', (authored) => (0, part_pairs_company_js_1.set)((0, index_js_2.draftResourceStatusChange)((0, booking_rules_js_1.bookingRuleTargets)(authored), (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT), {
    fieldId: stateField(authored, part_pairs_company_js_1.UNIT),
    values: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.UNIT}_in_repair`)],
})), { needs: ['booking'] });
part('booking.capacity', 'A unit holds several bookings at once', 'declareResourceBlock', (authored) => (0, part_pairs_company_js_1.set)((0, booking_rules_js_1.draftResourcePlanChange)((0, booking_rules_js_1.bookingRuleTargets)(authored), (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT), { capacityFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.UNIT}_places`) })), { needs: ['booking'] });
part('booking.hours', 'Units are booked in working hours only', 'declareResourceBlock', (authored) => (0, part_pairs_company_js_1.set)((0, booking_rules_js_1.draftResourcePlanChange)((0, booking_rules_js_1.bookingRuleTargets)(authored), (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT), { calendar: { days: [1, 2, 3, 4, 5], from: '08:00', to: '17:00' } })), { needs: ['booking'] });
part('booking.eligible', 'Only a unit that fits may be booked', 'declareResourceEligibility', (authored) => {
    const offers = (0, booking_rules_js_1.bookingRuleTargets)(authored);
    const hold = only(offers.eligibility.filter((t) => t.anchors.some((a) => a.ownerEntity === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER))), 'a rule for who may be booked on orders');
    return (0, index_js_2.draftResourceEligibility)(offers, {
        kind: 'declareResourceEligibility',
        eligibility: {
            action: 'declare',
            holdOperationId: hold.holdOperationId,
            condition: {
                source: 'candidate',
                required: true,
                workFields: [(0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_note`)],
                fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.UNIT}_name`),
            },
        },
    });
}, { needs: ['booking'] });
part('booking.set', 'Two bookings of an order are made together', [
    'declareBookingSlot',
    'addCalendarResourceRowsRevision',
    'declareBookingSet',
], (authored, chain) => {
    const second = books(part_pairs_company_js_1.ORDER, 'spare', 'Spare', { fulfilment: 'scheduled' })(authored);
    const slots = [`${part_pairs_company_js_1.NS}:slot.${part_pairs_company_js_1.ORDER}_unit`, `${part_pairs_company_js_1.NS}:slot.${part_pairs_company_js_1.ORDER}_spare`];
    const rows = (0, index_js_2.draftResourceRowsRevision)(after(chain, [second]), {
        kind: 'addCalendarResourceRowsRevision',
        label: 'Both units',
        entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
        slotIds: slots,
    });
    const both = (0, index_js_2.draftBookingSet)(after(chain, [second, rows]), {
        kind: 'declareBookingSet',
        bookingSet: {
            action: 'declare',
            ownerEntityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
            setKey: 'pair',
            setLabel: 'Both',
            slotIds: slots,
        },
    });
    return (0, part_pairs_company_js_1.set)([second, rows, both]);
}, { needs: ['booking.scheduled'] });
part('booking.class', 'Units are booked as a pool', 'declareBookingClass', (authored) => (0, index_js_2.draftBookingClass)((0, booking_class_js_1.bookingClassTargets)(authored), {
    kind: 'declareBookingClass',
    bookingClass: {
        action: 'declare',
        resource: { entityId: part_pairs_company_js_1.ITEM },
        member: { entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT) },
        owner: {
            entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
            writePermission: `${part_pairs_company_js_1.NS}:permission.${part_pairs_company_js_1.ORDER}_update`,
        },
    },
}));
// ---- Stock by lines ---------------------------------------------------------
const takes = (more = {}) => ({
    kind: 'declareLineStock',
    schemaVersion: v,
    recordType: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    lines: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`),
    noun: 'goods',
    item: (0, part_pairs_company_js_1.relation)(`${LINES}_product`),
    quantity: (0, part_pairs_company_js_1.field)(`${LINES}_quantity`),
    unit: (0, part_pairs_company_js_1.field)(`${LINES}_unit`),
    location: { on: 'line', link: (0, part_pairs_company_js_1.relation)(`${LINES}_take_from`) },
    take: { when: 'button' },
    costing: 'quantityOnly',
    ...more,
});
part('stock.lines', 'Order lines take stock', 'declareLineStock', takes(), {
    slot: 'stock',
});
part('stock.cost', 'Order lines take stock at cost, on the order', 'declareLineStock', takes({ costing: 'withCost', costObjectLink: 'record' }), { slot: 'stock', needs: ['orderCost'] });
part('stock.hold', 'Agreeing an order holds its stock', 'declareLineStock', takes({
    hold: {
        on: [action(part_pairs_company_js_1.ORDER, 'agree')],
        releaseOn: [
            action(part_pairs_company_js_1.ORDER, 'reopen'),
            action(part_pairs_company_js_1.ORDER, 'finish'),
            action(part_pairs_company_js_1.ORDER, 'cancel'),
        ],
    },
}), { slot: 'stock', needs: ['stages'] });
part('stock.stage', 'Stock is taken only once the order is agreed', 'declareLineStock', takes({ take: { when: 'button', inStates: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.ORDER}_agreed`)] } }), { slot: 'stock', needs: ['stages'] });
part('stock.partBack', 'A part of what was taken can come back', 'declareLineStock', takes({ partReturns: true, costing: 'withCost' }), { slot: 'stock' });
const flow = (direction, more = {}) => ({
    kind: 'declareItemFlow',
    schemaVersion: v,
    label: 'Orders',
    direction,
    recordType: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    lines: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`),
    item: (0, part_pairs_company_js_1.relation)(`${LINES}_product`),
    quantity: (0, part_pairs_company_js_1.field)(`${LINES}_quantity`),
    settled: { kind: 'none' },
    states: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.ORDER}_agreed`)],
    ...more,
});
part('stock.planned', 'Order lines count as planned demand', 'declareItemFlow', flow('demand'), { needs: ['stages'], slot: 'flow' });
part('stock.plannedLeft', 'Only what was not yet taken counts as demand', 'declareItemFlow', flow('demand', { settled: { kind: 'lineStock' } }), { needs: ['stages', 'stock'], slot: 'flow' });
// BUY-FROM-LIST-1: orders to a supplier as the Builder's form makes them, whose
// lines count as on order, and the buying list that orders into them.
part('stock.bought', 'Purchases, drafted from the buying list', ['declareBuyingOrders', 'addRecordType', 'declareItemFlow'], (authored) => {
    const own = 'custom_purchases';
    const made = (0, index_js_2.draftLinkedDocument)(authored, (0, part_pairs_company_js_1.entity)('location'), 'Purchases', 'exactDecimal', {
        linesLabel: 'Entries',
        valueLabel: 'Requested',
        columns: [
            { label: 'Unit', format: 'shortCode' },
            { label: 'Unit rate', format: 'exactDecimal' },
            { label: 'Amount', format: 'money' },
        ],
        headerReference: { label: 'Supplier', target: part_pairs_company_js_1.PARTY },
        reference: { label: 'Product', target: part_pairs_company_js_1.ITEM },
        stock: 'supply',
    });
    return (0, part_pairs_company_js_1.set)([
        ...made.patches,
        {
            kind: 'declareBuyingOrders',
            entity: (0, part_pairs_company_js_1.entity)(own),
            ordering: 'fromList',
            supplier: (0, part_pairs_company_js_1.relation)(`${own}_supplier`),
            price: (0, part_pairs_company_js_1.field)(`${own}_lines_unit_rate`),
            lineAmount: (0, part_pairs_company_js_1.field)(`${own}_lines_amount`),
        },
    ]);
});
// MADE-PLAN-1: a record that makes an item from its parts at cost, and keeps
// what they were planned to cost; then the plan that drafts it.
const KITS = 'custom_kit_builds';
part('stock.costPlan', 'Kits keep what their parts were planned to cost', ['declareCostPlan', 'addRecordType', 'declareLineStock', 'declareItemFlow'], (authored) => {
    const made = (0, index_js_2.draftLinkedDocument)(authored, (0, part_pairs_company_js_1.entity)('location'), 'Kit builds', 'exactDecimal', {
        linesLabel: 'Contents',
        valueLabel: 'Count',
        reference: { label: 'Product', target: part_pairs_company_js_1.ITEM },
        stock: 'demandAndTakeWithCost',
        recordCost: true,
    });
    return (0, part_pairs_company_js_1.set)([
        ...made.patches,
        (0, part_pairs_company_js_1.link)(KITS, 'Kit', part_pairs_company_js_1.ITEM),
        {
            kind: 'addField',
            entity: (0, part_pairs_company_js_1.entity)(KITS),
            field: { label: 'Sets', type: 'number' },
        },
        {
            kind: 'declareCostPlan',
            entity: (0, part_pairs_company_js_1.entity)(KITS),
            keeping: 'whenOpened',
            stage: `${part_pairs_company_js_1.NS}:state.${KITS}_open`,
        },
    ]);
});
part('stock.madePlan', 'Kits and purchases, drafted from what open orders need', ['declareMadePlan', 'addRecordType', 'declareStructure'], (0, part_pairs_company_js_1.set)([
    ...(0, structure_fixture_js_1.listChange)().patches,
    (0, structure_fixture_js_1.structureMember)(),
    {
        kind: 'declareMadePlan',
        entity: (0, part_pairs_company_js_1.entity)(KITS),
        planning: 'fromOrders',
        makes: (0, part_pairs_company_js_1.relation)(`${KITS}_kit`),
        quantity: (0, part_pairs_company_js_1.field)(`${KITS}_sets`),
    },
]), { needs: ['stock.bought', 'stock.costPlan'] });
// ---- Counting ----------------------------------------------------------------
part('count.delivered', 'Deliveries count what was ordered', ['addRecordType', 'addLink', 'addLineTable', 'declareLifecycle'], (0, part_pairs_company_js_1.set)([
    (0, part_pairs_company_js_1.recordType)('Deliveries', []),
    (0, part_pairs_company_js_1.link)(DELIVERY, 'Order', (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER)),
    {
        kind: 'addLineTable',
        entity: (0, part_pairs_company_js_1.entity)(DELIVERY),
        label: 'Lines',
        fields: [
            {
                label: 'Delivered',
                type: 'exactDecimal',
                precision: 29,
                scale: 9,
                required: true,
            },
            { label: 'Unit', type: 'text', required: true },
        ],
    },
    (0, part_pairs_company_js_1.link)(`${DELIVERY}_lines`, 'Ordered', (0, part_pairs_company_js_1.entity)(LINES), true),
    {
        kind: 'declareLifecycle',
        entity: (0, part_pairs_company_js_1.entity)(DELIVERY),
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Counted' }],
        transitions: [
            { label: 'Confirm', from: 'Draft', to: 'Counted' },
            { label: 'Take back', from: 'Counted', to: 'Draft' },
        ],
        progress: {
            sourceLink: (0, part_pairs_company_js_1.relation)(`${DELIVERY}_lines_ordered`),
            quantity: (0, part_pairs_company_js_1.field)(`${DELIVERY}_lines_delivered`),
            unit: (0, part_pairs_company_js_1.field)(`${DELIVERY}_lines_unit`),
            apply: 'Confirm',
            undo: 'Take back',
            cap: {
                kind: 'stored',
                quantity: (0, part_pairs_company_js_1.field)(`${LINES}_quantity`),
                unit: (0, part_pairs_company_js_1.field)(`${LINES}_unit`),
            },
        },
    },
]), { slot: 'count' });
// ---- Clocked time, work log ---------------------------------------------------
const clock = (type) => (authored, chain) => (0, index_js_2.timeEntriesChange)(authored, { entityId: (0, part_pairs_company_js_1.entity)(type) }, chain);
const TIME = ['addTimeEntries', 'setTimeClockRules'];
part('time.job', 'People clock in on jobs', TIME, clock(part_pairs_company_js_1.JOB), {
    slot: 'clock',
});
part('time.jobStages', 'People clock in on a job only while it is under way', 'declareClockStages', {
    kind: 'declareClockStages',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    of: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    states: [`${part_pairs_company_js_1.NS}:state.${part_pairs_company_js_1.JOB}_under_way`],
}, { needs: ['clock', 'stages'] });
part('time.jobCorrect', 'Named people correct the time of a job', 'declareTimeCorrections', { kind: 'declareTimeCorrections', entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB) }, { needs: ['clock'] });
part('time.day', 'People clock their whole day, beside the time on jobs', 'declareDayClock', (0, part_pairs_company_js_1.set)([
    (0, part_pairs_company_js_1.recordType)('Work days', []),
    { kind: 'declareDayClock', entity: (0, part_pairs_company_js_1.entity)('custom_work_days') },
]), { needs: ['clock'] });
part('time.dayStart', 'The day starts with the first clock on a job', 'declareClockStart', {
    kind: 'declareClockStart',
    entity: (0, part_pairs_company_js_1.entity)('custom_work_days'),
    wordsField: (0, part_pairs_company_js_1.field)('custom_work_days_name'),
    jobAtEnd: 'asks',
}, { needs: ['time.day'] });
part('time.asks', 'The clock asks, takes a break off and wants a reason', 'declareClockAsks', {
    kind: 'declareClockAsks',
    entity: (0, part_pairs_company_js_1.entity)('custom_work_days'),
    atEnd: [(0, part_pairs_company_js_1.field)('custom_work_days_name')],
    breakPressed: 'yes',
    breakAfter: '5.00',
    breakOff: '0.50',
    lateAfter: '07:00',
}, { needs: ['time.day'] });
part('time.order', 'People clock in on orders', TIME, clock(part_pairs_company_js_1.ORDER));
part('time.task', 'People clock in on a task', TIME, clock(TASKS));
part('time.taskNamed', 'A person names a task while clocking in on the job', 'declareClockStart', {
    kind: 'declareClockStart',
    entity: (0, part_pairs_company_js_1.entity)(TASKS),
    wordsField: (0, part_pairs_company_js_1.field)(`${TASKS}_what`),
}, { needs: ['time.task'] });
part('time.log', 'A work log on orders', 'addWorkLog', (authored, chain) => (0, index_js_2.draftWorkLog)(authored, { entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER), categories: null, writers: 'permitted' }, chain));
// ---- Buttons that make or bill a record ----------------------------------------
const makesJob = (more = {}) => ({
    kind: 'declareDocumentGeneration',
    schemaVersion: v,
    label: 'Make job',
    source: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    target: {
        kind: 'create',
        entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
        backLink: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
        header: [
            { from: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_name`), to: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_name`) },
            { from: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_currency`), to: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_currency`) },
            { from: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`), to: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_customer`) },
        ],
        repeat: 'once',
        ...more,
    },
});
part('raise.once', 'An order makes one job', 'declareDocumentGeneration', makesJob(), { slot: 'makesJob' });
part('raise.lines', 'An order makes a job with its lines, each press', 'declareDocumentGeneration', makesJob({
    repeat: 'eachPress',
    lines: {
        from: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`),
        to: (0, part_pairs_company_js_1.relation)(`${TASKS}_parent`),
        map: [
            { from: (0, part_pairs_company_js_1.field)(`${LINES}_description`), to: (0, part_pairs_company_js_1.field)(`${TASKS}_what`) },
            { from: (0, part_pairs_company_js_1.field)(`${LINES}_amount`), to: (0, part_pairs_company_js_1.field)(`${TASKS}_amount`) },
        ],
    },
}), { slot: 'makesJob' });
part('raise.perLine', 'An order makes one job for each line', 'declareDocumentGeneration', makesJob({ perLine: { relation: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`) } }), { slot: 'makesJob' });
/** The form asks for the account only where the lines of a bill choose it. */
const accountOf = (offer) => offer.roles?.find((r) => r.id.endsWith('other_income'))?.id;
part('raise.bill', 'An order bills its lines', 'declareDocumentGeneration', (authored) => {
    const offers = (0, index_js_2.lineBillingTargets)(authored).filter((t) => t.source === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER) &&
        t.document === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL) &&
        t.amount === (0, part_pairs_company_js_1.field)(`${LINES}_amount`));
    return (0, index_js_2.draftLineBilling)(offers, (0, index_js_2.lineBillingKey)(only(offers, 'billing the lines of an order')), 'Bill lines', {}, undefined, undefined, undefined, accountOf(offers[0])).member;
}, { needs: ['posting'], slot: 'billsLines' });
part('raise.billTaken', 'An order bills what was taken from stock', 'declareDocumentGeneration', (authored) => {
    const offers = (0, index_js_2.takenBillingTargets)(authored).filter((t) => t.source === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER) && t.document === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL));
    return (0, index_js_2.draftLineBilling)(offers, (0, index_js_2.lineBillingKey)(only(offers, 'billing what an order took')), 'Bill what was taken', {}, (0, part_pairs_company_js_1.field)(`${LINES}_amount`), undefined, undefined, accountOf(offers[0])).member;
}, { needs: ['posting', 'stock'], slot: 'billsLines' });
part('raise.billTime', 'A job bills its clocked time', 'declareDocumentGeneration', (authored) => {
    const offers = (0, index_js_2.timeBillingTargets)(authored).filter((t) => t.mapping.startsWith(`["${(0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB)}","${(0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL)}"`));
    const offer = only(offers, 'billing the time of a job');
    return (0, index_js_2.draftTimeBilling)(offers, 'Bill time', {
        mapping: offer.mapping,
        rate: only(offer.rates.filter((r) => r.id.includes((0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_rate`))), 'the rate of the job').id,
        rounding: 'exact',
        detail: 'entry',
        ...(offer.roles && {
            roleId: offer.roles.find((r) => r.id.endsWith('other_income')).id,
        }),
    });
}, { needs: ['posting', 'clock'] });
part('raise.collect', 'A bill collects finished jobs', 'declareDocumentGeneration', (authored) => (0, collect_draft_js_1.draftCollect)((0, collect_draft_js_1.collectTargets)(authored), 'Collect jobs', {
    invoice: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
    period: {
        from: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.BILL}_period_from`),
        to: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.BILL}_period_to`),
    },
    sources: [
        {
            entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
            counterparty: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_customer`),
            currency: { fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_currency`) },
            states: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_finished`)],
            earned: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_day`),
            quantity: { fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_count`) },
            price: { fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_rate`) },
            ...((0, collect_draft_js_1.collectTargets)(authored).find((t) => t.invoice === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL))
                ?.roles && { roleId: role('other_income') }),
        },
    ],
}), { needs: ['posting'] });
part('raise.credit', 'A credit note for what came back', ['addField', 'declareDocumentGeneration'], (authored) => {
    const members = (0, return_credit_draft_js_1.returnCreditMembers)(normal(authored), (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER));
    if (!members?.length)
        throw new Error('NOT OFFERED: crediting what came back');
    return (0, part_pairs_company_js_1.set)(members);
}, {
    needs: [
        'stages',
        'posting',
        'stock.partBack',
        'raise.billTaken',
        'owed.credit',
    ],
});
// ---- Price rules ----------------------------------------------------------------
/** As the form does: one entry for each account a bill line may choose. */
const accountAsked = (authored) => {
    const roleId = (0, index_js_2.priceRuleTargets)(authored, new Set(rowsOf(authored, 'entities').map((e) => String(e.entityId))))
        .find((t) => t.record === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER))
        ?.invoices.find((i) => i.target === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL) && i.roleId?.endsWith('other_income'))?.roleId;
    return roleId === undefined ? {} : { roleId };
};
const priced = (name, unit, more = {}, slot = false) => (authored) => (0, index_js_2.draftPriceRule)(authored, {
    record: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    name,
    unit,
    schedule: 'end',
    currency: 'CAD',
    customer: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`),
    currencyField: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_currency`),
    start: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_starts_at`),
    end: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_ends_at`),
    zone: 'America/Edmonton',
    ...(slot && { slot: slotOf((0, index_js_2.slotStockTargets)(authored)).slotId }),
    invoice: {
        target: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
        ...accountAsked(authored),
    },
    ...more,
});
const PRICE = ['addRatePlanVersion', 'bindRatePlan'];
part('price.day', 'A price per day, by the agreed dates', PRICE, priced('Daily rate', 'day'), { needs: ['posting'], slot: 'timePrice' });
part('price.booked', 'A price per day, week and month, by the booking', PRICE, priced('Time rates', 'day', { also: ['week', 'month'], early: 'actualEnd' }, true), { needs: ['posting', 'booking'], slot: 'timePrice' });
part('price.once', 'A fee charged once at the start', PRICE, priced('Delivery fee', 'atStart'), { needs: ['posting'] });
part('price.prepared', 'Drafts of the invoices of an order are prepared when they are due', 'declarePreparedBills', {
    kind: 'declarePreparedBills',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    prepare: 'whenDue',
}, { needs: ['timePrice'] });
// ---- Money owed, books, tax -------------------------------------------------------
const posts = (more = {}, roles = ['revenue']) => ({
    kind: 'declareOpenItemPosting',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
    defaultRoleId: role(roles[0]),
    allowedRoleIds: roles.map(role),
    ...more,
});
part('books.bill', 'Bills are posted to revenue', 'declareOpenItemPosting', posts(), { slot: 'posting' });
part('books.lineAccount', 'Each bill line chooses its account', 'declareOpenItemPosting', posts({ lineChoosesAccount: true }, ['revenue', 'other_income']), { slot: 'posting' });
part('books.overTime', 'Bill lines are recognized over months', 'declareOpenItemPosting', posts({ recognizeOverTime: 'periods' }), { slot: 'posting' });
part('books.lineJob', 'Bill lines name the job they belong to', 'declareOpenItemPosting', posts({ costObjectLink: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.BILL}_lines_job`) }), { slot: 'posting', needs: ['jobCost'] });
part('books.tax', 'Sales tax on bills', 'declareDocumentTax', {
    kind: 'declareDocumentTax',
    schemaVersion: v,
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
}, { needs: ['posting'] });
part('books.handTax', 'Journal lines name their sales tax', 'declareJournalTax', { kind: 'declareJournalTax', entity: (0, part_pairs_company_js_1.entity)('bookkeeping_draft') });
// SHOP-RESULT-1A: any list of the company can hold what income is kept apart by.
part('books.resultMark', 'Income and costs are kept apart by a list', 'declareResultMark', {
    kind: 'declareResultMark',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    name: 'Team',
    sources: [(0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.BILL}_lines_job`), (0, part_pairs_company_js_1.entity)('bookkeeping_draft')],
}, { needs: ['posting'] });
const orderPosts = {
    kind: 'addPostingRule',
    schemaVersion: v,
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    postStep: (0, part_pairs_company_js_1.transition)(`${part_pairs_company_js_1.ORDER}_agree`),
    reverseStep: (0, part_pairs_company_js_1.transition)(`${part_pairs_company_js_1.ORDER}_reopen`),
    dateField: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_day`),
    currencyField: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_currency`),
    legs: [
        ['fee_out', 'debit', 'expense'],
        ['fee_in', 'credit', 'prepaid_expense'],
    ].map(([legId, side, to]) => ({
        legId,
        side,
        roleId: role(to),
        scope: 'header',
        amount: { kind: 'field', fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_fee`) },
    })),
};
part('books.order', 'Agreeing an order posts its fee', 'addPostingRule', orderPosts, { needs: ['stages'], slot: 'orderPosting' });
part('books.orderEnds', 'Orders stop posting', 'endPostingRule', { kind: 'endPostingRule', schemaVersion: v, entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER) }, { needs: ['orderPosting'] });
part('owed.carryIn', 'Old open bills are brought in', 'declareOpenItemCarryIn', {
    kind: 'declareOpenItemCarryIn',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
    dueDateField: 'new',
}, { needs: ['posting'] });
part('owed.ownCompanies', 'A bill to one of our own companies is made there', 'declareOwnCompanyBills', {
    kind: 'changeSet',
    patches: [
        ...((0, index_js_2.draftSupplierSettlement)((0, part_pairs_company_js_1.companyAuthored)(), 'Office bill', {
            target: part_pairs_company_js_1.PARTY,
            prefix: 'OB',
            paymentLabel: 'Office payment',
            paymentPrefix: 'OP',
            applicationLabel: 'Office payment use',
        })?.patches ?? []),
        {
            kind: 'declareOwnCompanyBills',
            invoice: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
            bill: (0, part_pairs_company_js_1.entity)('custom_office_bill'),
            cells: [],
            show: true,
        },
    ],
}, { needs: ['posting'] });
part('owed.days', 'Bills are due after the days agreed', 'declareDueTerms', { kind: 'declareDueTerms', entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL), companyDays: '30' }, { needs: ['posting'] });
const settles = (label, more) => (authored) => {
    const change = (0, index_js_2.draftSettlement)(authored, label, {
        target: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
        ...more,
    });
    // The form offers other accounts, and says why its lines are no choice.
    if (!change)
        throw new Error(more.creditRole === record_members_js_1.CREDIT_INVOICE_LINES
            ? index_js_2.LINE_CREDIT_LEFT_OUT
            : `NOT OFFERED: ${label} for bills`);
    return change;
};
const SETTLE = [
    'addRecordType',
    'declareOpenItem',
    'declareOpenItemApplication',
    'declareOpenItemPosting',
];
part('owed.payment', 'Payments on bills', SETTLE, settles('Payments', { applicationLabel: 'Payment uses', prefix: 'PM' }), { needs: ['posting'], slot: 'payment' });
part('owed.credit', 'Credit notes on bills', SETTLE, settles('Credit notes', {
    applicationLabel: 'Credit uses',
    prefix: 'CN',
    creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
}), { needs: ['posting'], slot: 'creditNote' });
part('owed.held', 'Money held for an order', SETTLE, (authored) => {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, 'Deposits held', {
        credit: (0, part_pairs_company_js_1.entity)('custom_payments'),
        applicationLabel: 'Deposit uses',
        prefix: 'DH',
        heldFor: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    });
    if (drafted.status !== 'drafted')
        throw new Error(JSON.stringify(drafted));
    return drafted.change;
}, { needs: ['payment'] });
part('owed.heldPrice', 'Money held for an order is a part of its price', 'declareHeldMoney', {
    kind: 'declareHeldMoney',
    entity: (0, part_pairs_company_js_1.entity)('custom_deposits_held'),
    partOfPrice: true,
}, { needs: ['owed.held'] });
// ---- Costs ----------------------------------------------------------------------
const collects = (type) => ({
    kind: 'declareJournalCostObject',
    entityId: (0, part_pairs_company_js_1.entity)(type),
});
part('cost.order', 'Orders collect costs', 'declareJournalCostObject', collects(part_pairs_company_js_1.ORDER), { slot: 'orderCost' });
part('cost.job', 'Jobs collect costs', 'declareJournalCostObject', collects(part_pairs_company_js_1.JOB), { slot: 'jobCost' });
part('cost.unit', 'Units collect costs', 'declareJournalCostObject', collects(part_pairs_company_js_1.UNIT));
part('cost.labour', 'Clocked time is valued at pay rates', 'declareLabourCost', {
    kind: 'declareLabourCost',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    worker: part_pairs_company_js_1.PARTY,
}, { needs: ['clock', 'jobCost'] });
part('cost.freight', 'A supplier bill adds its cost to stock', [
    ...SETTLE.filter((kind) => kind !== 'declareOpenItemApplication'),
    'declareStockCosts',
], () => (0, part_pairs_company_js_1.set)([
    ...supplierBill(),
    {
        kind: 'declareStockCosts',
        entity: (0, part_pairs_company_js_1.entity)('custom_supplier_bills'),
    },
]));
// ---- Papers, signatures, customer links --------------------------------------------
const TEMPLATE = {
    templateId: `${part_pairs_company_js_1.NS}:template.custom_order_paper`,
    revisionId: `${part_pairs_company_js_1.NS}:revision.custom_order_paper_1`,
};
part('paper.files', 'Files on orders', ['addDocumentField', 'addUploadCategory'], (0, part_pairs_company_js_1.set)([
    {
        kind: 'addDocumentField',
        schemaVersion: 'northstar.document-field/v1',
        type: 'files',
        entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
        fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_photos`),
        label: 'Photos',
        maxCount: 10,
        required: false,
        allowedCategoryIds: [`${part_pairs_company_js_1.NS}:category.custom_order_photo`],
    },
    {
        kind: 'addUploadCategory',
        schemaVersion: 'northstar.document-category/v1',
        categoryId: `${part_pairs_company_js_1.NS}:category.custom_order_photo`,
        entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
        fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_photos`),
        label: 'Photo',
        contentTypes: ['image/jpeg'],
        maxBytes: 5000000,
        maxCount: 5,
        required: false,
        retentionClass: `${part_pairs_company_js_1.NS}:retention.standard`,
        visibility: 'customer',
        documentExpiryDate: null,
    },
]), { slot: 'files' });
part('paper.template', 'A printed paper of an order', 'addDocumentTemplateRevision', {
    kind: 'addDocumentTemplateRevision',
    schemaVersion: 'northstar.document-template-revision/v1',
    ...TEMPLATE,
    previousRevisionId: null,
    entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    label: 'Order paper',
    documentKind: 'quote',
    headerQueryId: `${part_pairs_company_js_1.NS}:query.${part_pairs_company_js_1.ORDER}_get`,
    identityFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_name`),
    currencyFieldId: null,
    format: {
        locale: 'en-CA',
        timeZone: 'America/Edmonton',
        currency: 'CAD',
        dateStyle: 'medium',
        numberGrouping: true,
        pageSize: 'LETTER',
    },
    layout: [
        { kind: 'heading', text: 'Order' },
        { kind: 'field', label: 'Name', fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_name`) },
    ],
    pageNumbers: true,
}, { slot: 'paper' });
// SEND-MAIL-1: a person reads the email and says yes; nothing goes by itself.
part('paper.email', 'An agreed order is sent to its customer by email', 'declareDocumentEmail', {
    kind: 'declareDocumentEmail',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    template: TEMPLATE.templateId,
    customer: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`),
    finalAction: action(part_pairs_company_js_1.ORDER, 'agree'),
    stages: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.ORDER}_agreed`)],
    subject: 'Order {number}',
    words: 'Hello {customer}, your order {number} is attached.',
}, { needs: ['stages', 'paper'] });
part('paper.signature', 'The customer signs an order', 'addDocumentField', {
    kind: 'addDocumentField',
    schemaVersion: 'northstar.document-field/v1',
    type: 'signature',
    entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_signature`),
    label: 'Customer signature',
    source: { kind: 'template', templateId: TEMPLATE.templateId },
    order: 'sequential',
    completion: { kind: 'none' },
    signers: [
        {
            position: 1,
            roleId: `${part_pairs_company_js_1.NS}:signer.custom_orders`,
            label: 'Customer',
            party: { kind: 'contact', relationId: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`) },
            capacityLabel: 'Authorized representative',
        },
    ],
    consent: {
        consentId: `${part_pairs_company_js_1.NS}:consent.custom_orders`,
        revision: 1,
        locale: 'en-CA',
        title: 'Agreement to sign electronically',
        text: 'By typing my name and pressing Sign I agree to the attached order.',
    },
}, { slot: 'signature', needs: ['paper'] });
const shares = (local, purpose) => ({
    kind: 'declareCustomerLink',
    schemaVersion: 'northstar.customer-link/v1',
    definitionId: `${part_pairs_company_js_1.NS}:customer_link.custom_${local}`,
    label: 'Order for the customer',
    entityId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    contactRelationId: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.ORDER}_customer`),
    maximumLifetimeHours: 24,
    purpose: {
        ...TEMPLATE,
        disclosedFieldIds: [(0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_name`)],
        includeCompanyName: true,
        ...purpose,
    },
});
part('paper.retired', 'The printed paper is taken away', 'retireDocumentTemplate', {
    kind: 'retireDocumentTemplate',
    schemaVersion: 'northstar.document-template-retire/v1',
    templateId: TEMPLATE.templateId,
    previousRevisionId: TEMPLATE.revisionId,
}, { needs: ['paper'] });
part('paper.signatureEnds', 'The customer no longer signs', 'retireSignatureSlot', {
    kind: 'retireSignatureSlot',
    schemaVersion: 'northstar.signature-slot-retire/v1',
    fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_signature`),
}, { needs: ['signature'] });
part('paper.consent', 'The words the customer agrees to change', 'amendSignatureConsent', {
    kind: 'amendSignatureConsent',
    schemaVersion: 'northstar.signature-consent-amend/v1',
    fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_signature`),
    fromRevision: 1,
    revision: 2,
    locale: 'en-CA',
    title: 'Agreement to sign electronically',
    text: 'By typing my name and pressing Sign I agree to this order as printed.',
}, { needs: ['signature'] });
part('paper.view', 'The customer reads the order by a link', 'declareCustomerLink', shares('order_view', { kind: 'view' }), { needs: ['paper'] });
part('paper.decide', 'The customer says yes or no by a link', 'declareCustomerLink', shares('order_decide', {
    kind: 'decide',
    approveOperationId: action(part_pairs_company_js_1.ORDER, 'agree'),
    declineOperationId: action(part_pairs_company_js_1.ORDER, 'cancel'),
}), { needs: ['stages', 'paper'] });
part('paper.decideDays', 'The customer has days to say yes or no by a link', 'declareCustomerLink', {
    ...shares('order_decide_days', {
        kind: 'decide',
        approveOperationId: action(part_pairs_company_js_1.ORDER, 'agree'),
        declineOperationId: action(part_pairs_company_js_1.ORDER, 'cancel'),
    }),
    maximumLifetimeHours: 336,
}, { needs: ['stages', 'paper'] });
part('paper.readDays', 'The customer can read a paper for 90 days by a link', 'declareCustomerLink', { ...shares('order_read_days', { kind: 'view' }), readableDays: 90 }, { needs: ['paper'] });
part('paper.sign', 'The customer signs by a link', 'declareCustomerLink', shares('order_sign', {
    kind: 'sign',
    fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_signature`),
    position: 1,
}), { needs: ['paper', 'signature'] });
// ---- Automations --------------------------------------------------------------------
const starts = (id, trigger) => ({
    kind: 'saveWorkflow',
    workflow: {
        schemaVersion: v,
        workflowId: id,
        trigger,
        bodyDigest: 'a'.repeat(64),
        grants: { operations: [(0, part_pairs_company_js_1.operation)(`${part_pairs_company_js_1.JOB}_create`)], queries: [] },
    },
});
part('auto.created', 'A new order makes a job by itself', 'saveWorkflow', starts('order-created', {
    kind: 'recordCreated',
    triggerVersion: 'v1',
    recordTypeId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
}));
part('auto.moved', 'An agreed order makes a job by itself', 'saveWorkflow', starts('order-agreed', {
    kind: 'recordTransitioned',
    triggerVersion: 'v1',
    recordTypeId: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    toStateId: (0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.ORDER}_agreed`),
}), { needs: ['stages'] });
// ---- Calculations -------------------------------------------------------------------
const derives = (type, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: v,
    entity: (0, part_pairs_company_js_1.entity)(type),
    value,
});
const times = (left, right) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left: { kind: 'field', fieldId: (0, part_pairs_company_js_1.field)(left) },
    right: { kind: 'field', fieldId: (0, part_pairs_company_js_1.field)(right) },
});
part('calc.total', 'An order totals its lines', 'addDerivedValue', derives(part_pairs_company_js_1.ORDER, {
    kind: 'total',
    label: 'Lines total',
    showOn: ['page', 'list'],
    relationId: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`),
    operator: 'sum',
    aggregandFieldId: (0, part_pairs_company_js_1.field)(`${LINES}_amount`),
}), { needs: ['amount'] });
part('calc.totalPlain', 'An order adds up the quantities of its lines', 'addDerivedValue', derives(part_pairs_company_js_1.ORDER, {
    kind: 'total',
    label: 'Quantity in all',
    showOn: ['page'],
    relationId: (0, part_pairs_company_js_1.relation)(`${LINES}_parent`),
    operator: 'sum',
    aggregandFieldId: (0, part_pairs_company_js_1.field)(`${LINES}_quantity`),
}));
part('calc.totalLinked', 'An order totals the counts of its jobs', 'addDerivedValue', derives(part_pairs_company_js_1.ORDER, {
    kind: 'total',
    label: 'Counted on jobs',
    showOn: ['page'],
    relationId: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    operator: 'sum',
    aggregandFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_count`),
}), { needs: ['jobCount'] });
part('calc.totalTime', 'A job totals its clocked hours', 'addDerivedValue', derives(part_pairs_company_js_1.JOB, {
    kind: 'total',
    label: 'Clocked hours',
    showOn: ['page'],
    source: { kind: 'timeEntries' },
}), { needs: ['clock'] });
part('calc.amount', 'The amount of a line is worked out', 'addDerivedValue', derives(LINES, {
    kind: 'derived',
    fieldId: (0, part_pairs_company_js_1.field)(`${LINES}_amount`),
    expression: times(`${LINES}_quantity`, `${LINES}_price`),
}), { slot: 'amount' });
part('calc.jobCount', 'The count of a job is worked out', 'addDerivedValue', derives(part_pairs_company_js_1.JOB, {
    kind: 'derived',
    fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_count`),
    expression: times(`${part_pairs_company_js_1.JOB}_rate`, `${part_pairs_company_js_1.JOB}_reading`),
}), { slot: 'jobCount' });
part('calc.display', 'A page shows price times quantity', 'addCalculatedDisplayField', (authored) => (0, calculated_display_draft_js_1.calculatedDisplayDraft)(only(((0, index_js_2.customizationTargets)(normal(authored))
    .calculatedDisplayTargets ?? []).filter((t) => t.entityId === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB)), 'a calculated figure on jobs'), {
    label: 'Shown sum',
    operator: 'add',
    leftFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_rate`),
    rightFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_reading`),
    listSurfaceId: '',
}));
part('calc.block', 'A calculation of the owner', 'saveLogicBlock', {
    kind: 'saveLogicBlock',
    block: logic_block_fixture_js_1.RENTAL_CHARGE,
});
// ---- Due again ------------------------------------------------------------------------
part('due.reading', 'A job reads the meter of its unit', 'addMeterReading', {
    kind: 'addMeterReading',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    meter: 'Hours',
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`),
    dayField: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_day`),
    readingField: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_reading`),
    reasonField: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_reason`),
}, { slot: 'reading' });
const due = (more) => ({
    kind: 'declareDue',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT),
    followUp: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`),
    doneStates: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_finished`)],
    doneDay: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_day`),
    ...more,
});
part('due.time', 'A unit is due again after a year', 'declareDue', due({ label: 'Yearly check', every: '12', unit: 'month', soonDays: '30' }));
part('due.use', 'A unit is due again after an amount of use', 'declareDue', due({ label: 'Use check', meter: 'Hours', useAmount: '250' }), { needs: ['reading'] });
// ---- A record that follows ------------------------------------------------
part('step.follows', 'An agreed order has one job that follows it', 'declareFollower', {
    kind: 'declareFollower',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
    madeBy: `northstar.app:operation.${part_pairs_company_js_1.ORDER}_${part_pairs_company_js_1.JOB.replace('custom_', '')}_generate`,
    stages: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.ORDER}_agreed`)],
}, { needs: ['raise.once', 'stages'] });
// ---- Numbers ------------------------------------------------------------------------------
part('number.new', 'Units number themselves, old ones too', 'declareNumbering', {
    kind: 'declareNumbering',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT),
    label: 'Unit number',
    prefix: 'U',
    start: '0101',
    earlier: 'inOrder',
});
part('number.name', 'Jobs are called by a number of their own', 'declareNumbering', {
    kind: 'declareNumbering',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    label: 'Job number',
    prefix: 'J',
    start: '0101',
    earlier: 'inOrder',
    name: 'yes',
});
// ---- Roles --------------------------------------------------------------------------------
part('role.new', 'A staff role that may approve orders', 'saveStaffRole', (authored) => {
    const definition = normal(authored);
    const all = new Set(definition.permissions.map((p) => String(p.permissionId)));
    const composed = (0, index_js_2.composeStaffRole)(definition, all, {
        label: 'Second person',
        permissionIds: [
            `${part_pairs_company_js_1.NS}:permission.${part_pairs_company_js_1.ORDER}_read`,
            `${part_pairs_company_js_1.NS}:permission.legal_entity_read`,
            ...[...all].filter((id) => id === `${part_pairs_company_js_1.NS}:permission.${part_pairs_company_js_1.ORDER}_approve_agree`),
        ].filter((id) => all.has(id)),
    });
    strict_1.default.equal(composed.status, 'proposed', JSON.stringify(composed));
    return composed.change;
}, { slot: 'role', needs: ['approval'] });
// ROLE-CHOICES-1: with every box ticked, over a type the owner built.
part('role.ticks', 'A staff role with every box of what it may see and do', 'saveStaffRole', (authored) => {
    const definition = normal(authored);
    const composed = (0, index_js_2.composeStaffRole)(definition, new Set(definition.permissions.map((p) => String(p.permissionId))), {
        label: 'Counter',
        permissionIds: [
            `${part_pairs_company_js_1.NS}:permission.${part_pairs_company_js_1.JOB}_read`,
            `${part_pairs_company_js_1.NS}:permission.legal_entity_read`,
        ],
        ticks: index_js_1.ROLE_CHOICES,
    });
    strict_1.default.equal(composed.status, 'proposed', JSON.stringify(composed));
    return composed.change;
}, { slot: 'role' });
part('role.byName', 'Orders are seen by name only', 'declarePermissionByName', {
    kind: 'declarePermissionByName',
    permission: `${part_pairs_company_js_1.NS}:permission.${part_pairs_company_js_1.ORDER}_read`,
    mark: 'byName',
});
// READ-SCOPE-1: of a role the shipped application has.
part('role.hides', 'A role does not see when a unit was built', 'declareRoleReads', {
    kind: 'declareRoleReads',
    roleKey: 'mechanic-driver',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT),
    hiddenFields: [(0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.UNIT}_built_on`)],
});
part('role.own', 'A role sees only its own jobs', 'declareRoleReads', {
    kind: 'declareRoleReads',
    roleKey: 'mechanic-driver',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    hiddenFields: [],
    ownBy: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_worker`),
});
part('role.narrow', 'One role loses an action', 'narrowPermission', {
    kind: 'narrowPermission',
    roleKey: 'local-demo-full-release',
    target: { kind: 'operation', id: action(part_pairs_company_js_1.JOB, 'finish') },
});
part('role.firstPage', 'A role has a first page of its own', 'declareFirstPage', {
    kind: 'declareFirstPage',
    roleKey: 'mechanic-driver',
    parts: [
        `card ${part_pairs_company_js_1.NS}:surface.${part_pairs_company_js_1.JOB}_list`,
        `list ${part_pairs_company_js_1.NS}:surface.${part_pairs_company_js_1.JOB}_list`,
        `create ${part_pairs_company_js_1.NS}:surface.${part_pairs_company_js_1.JOB}_form`,
    ],
});
part('stage.late', 'A job under way is late after two working days', 'declareStepDeadline', {
    kind: 'declareStepDeadline',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    state: `${part_pairs_company_js_1.NS}:state.${part_pairs_company_js_1.JOB}_under_way`,
    days: '2',
    weekdays: ['1', '2', '3', '4', '5'],
}, { needs: ['stages'] });
// ---- Views ------------------------------------------------------------------------------------
part('view.board', 'A board of orders', 'addBoardViewRevision', (authored) => {
    const offer = only((0, index_js_2.boardTargets)(normal(authored)).filter((t) => t.frame.entityId === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER)), 'a board of orders');
    return (0, index_js_2.draftBoardRevision)(offer, 'Order board', {
        stateIds: offer.stages.map((s) => s.stateId),
        operationIds: offer.moves.map((m) => m.operationId),
        factFieldIds: offer.defaultFacts,
    });
}, { needs: ['stages'] });
part('view.calendar', 'A calendar of orders', 'addCalendarViewRevision', (authored) => (0, index_js_2.draftCalendarRevision)(only((0, index_js_2.calendarTargets)(normal(authored)).filter((t) => t.frame.entityId === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER)), 'a calendar of orders'), 'Order calendar', {
    startFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_starts_at`),
    axis: { kind: 'companyBusinessCalendar' },
    factFieldIds: [],
}));
part('view.rows', 'A calendar with a row for each unit', 'addCalendarResourceRowsRevision', (authored) => (0, index_js_2.draftResourceRowsRevision)(authored, {
    kind: 'addCalendarResourceRowsRevision',
    label: 'Units day by day',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER),
}), { needs: ['booking'] });
part('view.timeline', 'A timeline of bills by customer', 'addTimelineViewRevision', (authored) => (0, index_js_2.draftTimelineViewFromInput)(normal(authored), {
    kind: 'addTimelineViewRevision',
    label: 'Bills by customer',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.BILL),
    relationId: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.BILL}_customer`),
    startFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.BILL}_period_from`),
    endFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.BILL}_period_to`),
}));
part('view.map', 'A map of orders', 'addMapViewRevision', (authored) => {
    const target = only((0, index_js_2.mapTargets)(normal(authored)).filter((t) => t.frame.listSurfaceId === (0, part_pairs_company_js_1.listOf)(part_pairs_company_js_1.ORDER)), 'a map of orders');
    return (0, index_js_2.draftMapRevision)(target, {
        kind: 'addMapViewRevision',
        surface: (0, part_pairs_company_js_1.listOf)(part_pairs_company_js_1.ORDER),
        label: 'Order map',
        addressFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_site`),
        orderFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_name`),
        direction: 'asc',
    });
}, { needs: ['address'] });
// SHOP-PLAN-1: jobs on the unit they name, in the unit's working hours.
part('view.plan', 'Jobs are planned day by day on their unit', 'addWorkPlan', (authored) => (0, index_js_2.draftWorkPlan)((0, index_js_2.workPlanOffers)(authored), {
    kind: 'addWorkPlan',
    label: 'Job plan',
    entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
    relationId: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`),
    neededFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_rate`),
    dueFieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_day`),
    stages: {
        agreed: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_open`)],
        started: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_under_way`)],
        done: [(0, part_pairs_company_js_1.state)(`${part_pairs_company_js_1.JOB}_finished`)],
    },
}), { needs: ['booking.hours'] });
const reporting = (authored) => only((0, report_revision_js_1.reportTargets)(normal(authored)).filter((t) => t.source.listSurfaceId === (0, part_pairs_company_js_1.listOf)(part_pairs_company_js_1.ORDER)), 'a report on orders');
part('view.report', 'A report of orders by priority', 'addReportRevision', (authored) => (0, index_js_2.draftReport)(reporting(authored), 'Orders by priority', {
    dimensions: [{ kind: 'direct', fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_priority`) }],
    filters: [],
    measures: [
        {
            kind: 'inline',
            measureId: `${part_pairs_company_js_1.NS}:measure.custom_count`,
            label: 'Count',
            operator: { kind: 'count' },
        },
    ],
    outputs: [{ kind: 'table' }, { kind: 'csv' }],
}));
part('view.measure', 'A named figure for reports', 'addMeasureRevision', (authored) => (0, index_js_2.draftMeasure)(reporting(authored), 'Fees', 'trial', {
    kind: 'count',
}));
part('view.list', 'A saved list of high priority orders', 'saveListView', {
    kind: 'saveListView',
    surface: (0, part_pairs_company_js_1.listOf)(part_pairs_company_js_1.ORDER),
    label: 'High priority',
    columns: [`${part_pairs_company_js_1.NS}:list_column.${part_pairs_company_js_1.ORDER}_list_name`],
    sort: [],
    filters: [
        {
            field: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_priority`),
            value: `${part_pairs_company_js_1.NS}:option.${part_pairs_company_js_1.ORDER}_priority_high`,
        },
    ],
});
part('view.charge', 'A list shows the charge so far', 'saveListView', {
    kind: 'saveListView',
    surface: (0, part_pairs_company_js_1.listOf)(part_pairs_company_js_1.ORDER),
    label: 'Charges',
    columns: [`${part_pairs_company_js_1.NS}:list_column.${part_pairs_company_js_1.ORDER}_list_name`],
    sort: [],
    filters: [],
    chargeSoFar: true,
}, { needs: ['timePrice'] });
part('view.metric', 'A figure above the list', 'addMetricCard', {
    kind: 'addMetricCard',
    surface: (0, part_pairs_company_js_1.listOf)(part_pairs_company_js_1.ORDER),
    label: 'Orders',
});
part('view.changes', 'An order’s page lists its changes', 'declareChangeHistory', { kind: 'declareChangeHistory', entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER), show: true });
part('form.farDates', 'A date on an order says so when it is far away', 'declareFarDates', { kind: 'declareFarDates', entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER), days: '90' });
part('view.fileImport', 'The list of places takes a file', 'declareFileImport', {
    kind: 'declareFileImport',
    entity: 'northstar.app:entity.location',
    take: true,
});
part('record.codes', 'A place has codes to scan', 'declareRecordCodes', {
    kind: 'declareRecordCodes',
    entity: 'northstar.app:entity.location',
    codes: 'addAndMake',
});
// BUDGET-CHARTS-1: the budget is a type of its own, named in the same set.
part('view.budget', 'The income statement shows a budget', ['addRecordType', 'declareBudget'], {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Budget row',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Account', type: 'text', required: true },
                { label: 'Month', type: 'date', required: true },
                {
                    label: 'Amount',
                    type: 'money',
                    currency: { kind: 'fixed', code: 'CAD' },
                    required: true,
                },
            ],
        },
        {
            kind: 'declareBudget',
            entity: (0, part_pairs_company_js_1.entity)('custom_budget_row'),
            account: 'northstar.app:field.custom_budget_row_account',
            month: 'northstar.app:field.custom_budget_row_month',
            amountField: 'northstar.app:field.custom_budget_row_amount',
        },
    ],
});
part('view.books', 'A journal can repeat each month', 'declareMonthlyBooks', {
    kind: 'declareMonthlyBooks',
    part: 'repeatingJournal',
    entity: `${part_pairs_company_js_1.NS}:entity.bookkeeping_draft`,
    show: true,
});
part('view.arrange', 'The order list is arranged', 'arrangeLayout', {
    kind: 'arrangeLayout',
    surface: (0, part_pairs_company_js_1.listOf)(part_pairs_company_js_1.ORDER),
    relabel: [{ field: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_name`), label: 'Order' }],
});
// ---- Linked steps: what else an action does ----------------------------------------------------
const step = (type, move, given) => (authored) => (0, index_js_2.draftLinkedStep)((0, index_js_2.linkedStepTargets)(authored), {
    kind: 'addLinkedStep',
    entity: (0, part_pairs_company_js_1.entity)(type),
    action: move,
    ...(typeof given === 'function' ? given(authored) : given),
});
const STEP = 'addLinkedStep';
const operationWhere = (authored, what, is) => String(only(rowsOf(authored, 'operations').filter((op) => op.lifecycle !== 'retired' && is(op)), what).operationId);
const bookingOp = (authored, verb) => {
    // The form lists no such step and says why, for a unit that is only planned.
    const why = (0, index_js_2.linkedStepTargets)(authored)
        .find((t) => t.entityId === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB))
        ?.leftOut?.find((one) => one.booking)?.why;
    if (why)
        throw new Error(why);
    return operationWhere(authored, `${verb} of the unit`, (op) => {
        const b = op.booking;
        return b?.operation === verb && b.ownerEntity === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER);
    });
};
const clockOp = (authored, verb) => operationWhere(authored, `${verb} on jobs`, (op) => {
    const c = op.timeClock;
    return c?.operation === verb && c.entityId === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB);
});
const buttonOp = (authored, label) => operationWhere(authored, label, (op) => op.label === label);
part('step.unit', 'Starting a job sends its unit to repair', STEP, step(part_pairs_company_js_1.JOB, 'Start', {
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`),
    operation: action(part_pairs_company_js_1.UNIT, 'send_to_repair'),
}), { slot: 'unitStep' });
part('step.unitIfItCan', 'The same, and the job starts anyway', STEP, step(part_pairs_company_js_1.JOB, 'Start', {
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`),
    operation: action(part_pairs_company_js_1.UNIT, 'send_to_repair'),
    whenRefused: 'goOn',
}), { slot: 'unitStep' });
part('step.order', 'Finishing a job finishes its order', STEP, step(part_pairs_company_js_1.JOB, 'Finish', {
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    operation: action(part_pairs_company_js_1.ORDER, 'finish'),
}), { needs: ['stages'] });
part('step.agree', 'Starting a job agrees its order', STEP, step(part_pairs_company_js_1.JOB, 'Start', {
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    operation: action(part_pairs_company_js_1.ORDER, 'agree'),
}), { needs: ['stages'] });
part('step.field', 'Starting a job writes a note on its order', STEP, step(part_pairs_company_js_1.JOB, 'Start', {
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    operation: (0, part_pairs_company_js_1.operation)(`${part_pairs_company_js_1.ORDER}_update`),
    setField: {
        fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_note`),
        value: { kind: 'fixed', value: 'Work has started' },
    },
}));
part('step.ownField', 'Agreeing an order dates it', STEP, step(part_pairs_company_js_1.ORDER, 'Agree', {
    operation: (0, part_pairs_company_js_1.operation)(`${part_pairs_company_js_1.ORDER}_update`),
    setField: { fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.ORDER}_day`), value: { kind: 'today' } },
}), { needs: ['stages'] });
part('step.handOver', 'Starting a job hands the unit over', STEP, step(part_pairs_company_js_1.JOB, 'Start', (authored) => ({
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    operation: bookingOp(authored, 'start'),
})), { needs: ['booking'] });
part('step.return', 'Finishing a job returns the unit', STEP, step(part_pairs_company_js_1.JOB, 'Finish', (authored) => ({
    link: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_order`),
    operation: bookingOp(authored, 'return'),
})), { needs: ['booking'] });
part('step.clock', 'Starting a job clocks the person in', STEP, step(part_pairs_company_js_1.JOB, 'Start', (authored) => ({
    operation: clockOp(authored, 'clockIn'),
})), { needs: ['clock'] });
part('step.makes', 'Agreeing an order makes its job', STEP, step(part_pairs_company_js_1.ORDER, 'Agree', (authored) => ({
    operation: buttonOp(authored, 'Make job'),
})), { needs: ['stages', 'makesJob'] });
part('step.bills', 'Finishing an order bills its lines', STEP, step(part_pairs_company_js_1.ORDER, 'Finish', (authored) => ({
    operation: operationWhere(authored, 'the billing button', (op) => /^Bill (?:lines|what)/u.test(String(op.label))),
})), { needs: ['stages', 'billsLines'] });
part('step.takes', 'Agreeing an order prepares its slip', STEP, step(part_pairs_company_js_1.ORDER, 'Agree', (authored) => ({
    operation: operationWhere(authored, 'taking stock', (op) => 
    // Of the orders: kits take their parts from stock too.
    String(op.operationId).includes(`:operation.${part_pairs_company_js_1.ORDER}_`) &&
        String(op.operationId).endsWith('_stock_draft_take')),
})), { needs: ['stages', 'stock'] });
part('step.opens', 'Finishing an order opens a job', STEP, (authored) => {
    const targets = (0, index_js_2.openedRecordTargets)(normal(authored));
    const target = only(targets.filter((t) => t.entityId === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.ORDER) &&
        t.opens.id === (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB) &&
        t.action === 'Finish'), 'opening a job when an order finishes');
    return (0, index_js_2.draftOpenedRecord)(targets, target.operation, {
        record: target.opens.id,
        link: target.links[0].id,
        copies: target.header.flatMap((fill) => {
            const from = fill.from.find((one) => one.label === fill.label);
            return from ? [{ to: fill.id, from: from.id }] : [];
        }),
    });
}, { needs: ['stages'] });
// LOOKUP-KEEP-1: a job's rate is a plain number, as is an item's lead time.
part('record.starts', 'A rate of a job starts at the rate of its unit', ['addField', 'declareStartingValue'], (0, part_pairs_company_js_1.set)([
    {
        kind: 'addField',
        entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT),
        field: { label: 'Usual rate', type: 'decimal', scale: 2 },
    },
    {
        kind: 'declareStartingValue',
        entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
        fieldId: (0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.JOB}_rate`),
        from: `${(0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`)} ${(0, part_pairs_company_js_1.field)(`${part_pairs_company_js_1.UNIT}_usual_rate`)}`,
    },
]));
// LINK-START-1: a job's supervisor, a link that is only a name.
part('record.links', 'A supervisor of a job starts as the one of its unit', ['addLink', 'declareStartingValue'], (0, part_pairs_company_js_1.set)([
    {
        kind: 'addLink',
        entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.UNIT),
        target: (0, part_pairs_company_js_1.entity)('party'),
        label: 'Supervisor',
        required: false,
    },
    {
        kind: 'addLink',
        entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
        target: (0, part_pairs_company_js_1.entity)('party'),
        label: 'Supervisor',
        required: false,
    },
    {
        kind: 'declareStartingValue',
        entity: (0, part_pairs_company_js_1.entity)(part_pairs_company_js_1.JOB),
        fieldId: (0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_supervisor`),
        from: `${(0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.JOB}_unit`)} ${(0, part_pairs_company_js_1.relation)(`${part_pairs_company_js_1.UNIT}_supervisor`)}`,
    },
]));
exports.PARTS = parts;
/** Change kinds that are no part here, and why. */
exports.NO_PART = {
    changeSet: 'carries other changes',
    addMapPlacement: 'shows the address of a record; view.map stands for it',
    addLayoutRevision: 'arranges a page; view.arrange stands for it',
    addPopupActionRevision: 'a button of a page for an existing action',
    addPresentationRevision: 'colours and widths of a list',
    addRecordTemplateBindingRevision: 'suggested values of a form',
    declareCompanyLook: 'colours, corners and rows; it names no other part',
    unNarrowPermission: 'takes role.narrow off',
    removeCompanyRule: 'takes a company rule off, which no owner puts on: only our own setup does',
    declareCostLines: 'needs a type that puts what it makes into stock, which no part here is; it stops nothing; tried in made-cost.test.ts',
    declareDocumentMatch: 'needs an order, a delivery and a supplier bill of its own; not tried here',
    declareOrderedCost: 'needs an order and a supplier bill that name each other and the record; it shows a figure and stops nothing; not tried here',
};
