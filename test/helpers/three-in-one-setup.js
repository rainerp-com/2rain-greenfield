"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.companyInitial = exports.composeCompany = exports.COST_STEPS = exports.LINE_STEPS = exports.STEPS = exports.role = exports.link = exports.recordType = exports.normalized = exports.set = exports.CLERK_ROLE = exports.APPROVER_ROLE = exports.TECHNICIAN_ROLE = exports.TYPES = exports.field = exports.relation = exports.entity = void 0;
exports.composeSteps = composeSteps;
exports.tryStepsOn = tryStepsOn;
exports.composeThreeInOne = composeThreeInOne;
exports.threeInOneInitial = threeInOneInitial;
exports.initialOf = initialOf;
/**
 * THREE-IN-ONE-1: one company that sells from stock, repairs and rents, set up
 * by us as design data. Most changes below are drafted by the function the
 * Builder's own form or the assistant calls, over existing change kinds; five
 * are change data written by hand (the record names them). All go through the
 * same parser and apply path. Goods, jobs and rentals are words of this test only:
 * no runtime code knows them.
 *
 * One item master (Items), one stock, one set of books, ONE customer invoice
 * and ONE customer payment type for all three businesses.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const customer_credit_refund_js_1 = require("../../packages/customization/src/customer-credit-refund.js");
const index_js_3 = require("../../packages/domain/src/starters/index.js");
const canonical_model_1 = require("@north-star/canonical-model");
const document_stock_dependencies_js_1 = require("../../packages/compiler/src/document-stock-dependencies.js");
const combined_business_js_1 = require("./combined-business.js");
const NS = 'northstar.app';
const entity = (local) => `${NS}:entity.${local}`;
exports.entity = entity;
const relation = (local) => `${NS}:relation.${local}`;
exports.relation = relation;
const field = (local) => `${NS}:field.${local}`;
exports.field = field;
/** The record types people use, by the name shown in the menu. */
exports.TYPES = {
    invoice: 'custom_customer_invoices',
    payment: 'custom_customer_payments',
    refund: 'custom_customer_refunds',
    credit: 'custom_credit_notes',
    creditRefund: 'custom_credit_refunds',
    deposit: 'custom_deposits_held',
    order: 'custom_sales_orders',
    job: 'custom_jobs',
    unit: 'custom_fleet_units',
    rental: 'custom_rental_orders',
    billingRate: 'custom_billing_rates',
};
/** The people's roles, by the words the role screen shows. */
exports.TECHNICIAN_ROLE = {
    name: 'Technician',
    permissions: [
        'Jobs read',
        'Work lines read',
        'Clock in on Jobs',
        'See Jobs time',
        'Take work lines from stock on Jobs',
        'Take and put back work lines on Jobs',
        'Jobs work lines slip read',
        'Lines read (Jobs work lines slip)',
        'legal_entity read',
        'item read',
        'location read',
        'inventory_movement read',
        'goods_receipt read',
        'goods_receipt_line read',
        'purchase_order read',
        'purchase_order_line read',
        'vendor_bill read',
        'vendor_bill_line read',
    ],
};
exports.APPROVER_ROLE = {
    name: 'Rental approver',
    permissions: [
        // By its ID: its words change with whether the built-in orders are there.
        `${NS}:permission.custom_rental_orders_read`,
        'legal_entity read',
        'Approve Agree',
    ],
};
/** The same rights as the approver, but not the role the approval names. */
exports.CLERK_ROLE = {
    name: 'Rental clerk',
    permissions: exports.APPROVER_ROLE.permissions,
};
const set = (patches) => ({
    kind: 'changeSet',
    patches,
});
exports.set = set;
const normalized = (authored) => (0, index_js_1.normalizeApplicationPackage)(structuredClone(authored));
exports.normalized = normalized;
/** Purchases and sales: the shipped starter, step by step. */
function goodsSteps() {
    const live = new Map();
    const starter = (0, index_js_2.builderStarter)(index_js_3.DISTRIBUTION_STARTER).steps.map((step) => ({
        name: step.name,
        draft(authored) {
            const choice = (0, index_js_2.starterChoices)(NS, step, (0, index_js_2.starterNames)(step), live);
            strict_1.default.ok(choice, step.id);
            const { document, charge, receipt } = choice;
            const change = receipt
                ? (0, index_js_2.draftSettlement)(authored, choice.label, receipt)
                : charge
                    ? (0, index_js_2.draftReceiptPayable)(authored, choice.label, {
                        ...charge,
                        prefix: charge.prefix,
                        product: charge.product,
                    })
                    : (0, index_js_2.draftLinkedDocument)(authored, (0, exports.entity)('location'), choice.label, choice.fieldType, document);
            live.set(step.id, (0, index_js_2.createdRecordTypes)(NS, change).map((one) => one.entityId));
            return change;
        },
    }));
    return [
        ...starter,
        {
            name: 'Customer refunds',
            draft: (authored) => creditUse(authored, 'Customer refunds', 'Refund uses', 'RF'),
        },
        // CREDIT-PART-1: a credit takes back chosen lines of one invoice, and
        // what a paid invoice no longer owes is paid back from it.
        {
            name: 'Credit notes',
            draft: (authored) => (0, index_js_2.draftSettlement)(authored, 'Credit notes', {
                target: (0, exports.entity)(exports.TYPES.invoice),
                applicationLabel: 'Credit uses',
                prefix: 'CN',
                creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
            }),
        },
        {
            name: 'Credit refunds',
            draft: (authored) => creditUse(authored, 'Credit refunds', 'Credit refund uses', 'CRF', undefined, exports.TYPES.credit),
        },
    ];
}
function creditUse(authored, label, applicationLabel, prefix, heldFor, credit = exports.TYPES.payment) {
    const drafted = (0, customer_credit_refund_js_1.draftCustomerCreditRefund)(authored, label, {
        credit: (0, exports.entity)(credit),
        applicationLabel,
        prefix,
        ...(heldFor && { heldFor }),
    });
    strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
    return drafted.change;
}
const recordType = (label, fields) => ({
    kind: 'addRecordType',
    label,
    companyOwnership: 'entityOwned',
    companyAccessIndex: canonical_model_1.COMPANY_ACCESS_INDEX,
    fields,
});
exports.recordType = recordType;
const link = (from, label, target, required = true) => ({
    kind: 'addLink',
    entity: from,
    label,
    target,
    required,
});
exports.link = link;
/** The fleet: each unit is a record, is stock from the start, and says
 * whether it is available or in repair. */
const fleetStep = {
    name: 'Fleet units',
    draft: () => (0, exports.set)([
        (0, exports.recordType)('Fleet units', [
            { label: 'Name', type: 'text', required: true },
        ]),
        (0, exports.link)((0, exports.entity)(exports.TYPES.unit), 'Stock item', (0, exports.entity)('item')),
        (0, exports.link)((0, exports.entity)(exports.TYPES.unit), 'Kept at', (0, exports.entity)('location')),
        (0, exports.link)((0, exports.entity)(exports.TYPES.unit), 'Out at', (0, exports.entity)('location')),
        {
            kind: 'declareLifecycle',
            entity: (0, exports.entity)(exports.TYPES.unit),
            initial: 'Available',
            states: [
                { label: 'Available', role: 'success' },
                { label: 'In repair', role: 'blocked' },
            ],
            transitions: [
                { label: 'Send to repair', from: 'Available', to: 'In repair' },
                { label: 'Back in service', from: 'In repair', to: 'Available' },
            ],
        },
    ]),
};
/** Repair: the job, its parts at cost, its clocked time at pay rates, billed
 * onto the same customer invoice as a sale. */
const repairSteps = [
    {
        name: 'Jobs',
        draft: (authored) => (0, index_js_2.draftLinkedDocument)(authored, (0, exports.entity)('location'), 'Jobs', 'exactDecimal', {
            linesLabel: 'Work lines',
            valueLabel: 'Quantity',
            columns: [{ label: 'Charge', format: 'money' }],
            headerReference: { target: (0, exports.entity)('party'), label: 'Customer' },
            reference: { target: (0, exports.entity)('item'), label: 'Product' },
            stock: 'demandAndTakeWithCost',
            recordCost: true,
            timeEntries: true,
        }),
    },
    {
        name: 'Jobs bill onto the customer invoice',
        draft: (authored) => {
            const offers = (0, index_js_2.lineBillingTargets)(authored).filter((t) => t.source === (0, exports.entity)(exports.TYPES.job) &&
                t.document === (0, exports.entity)(exports.TYPES.invoice));
            strict_1.default.equal(offers.length, 1, 'one way to bill a job');
            return (0, index_js_2.draftLineBilling)(offers, (0, index_js_2.lineBillingKey)(offers[0]), 'Bill lines')
                .member;
        },
    },
    {
        name: 'Pay rates on Jobs',
        draft: () => ({
            kind: 'declareLabourCost',
            entity: (0, exports.entity)(exports.TYPES.job),
            worker: (0, exports.entity)('party'),
        }),
    },
    {
        // What an hour of each person is sold at; the pay rate stays apart.
        name: 'Billing rates per person',
        draft: () => (0, exports.set)([
            (0, exports.recordType)('Billing rates', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Rate per hour', type: 'decimal', scale: 2, required: true },
            ]),
            (0, exports.link)((0, exports.entity)(exports.TYPES.billingRate), 'Person', (0, exports.entity)('party')),
        ]),
    },
    {
        name: 'Jobs bill their clocked time',
        draft: (authored) => {
            const offers = (0, index_js_2.timeBillingTargets)(authored);
            strict_1.default.equal(offers.length, 1, 'one way to bill the time of a job');
            const rate = offers[0].rates.filter(({ id }) => JSON.parse(id).person ===
                (0, exports.relation)(`${exports.TYPES.billingRate}_person`));
            strict_1.default.equal(rate.length, 1);
            return (0, index_js_2.draftTimeBilling)(offers, 'Bill time', {
                mapping: offers[0].mapping,
                rate: rate[0].id,
                rounding: 'quarterHourUp',
                detail: 'entry',
            });
        },
    },
    {
        // A job on one of our own units: two more moves beside Open and Close,
        // which a job without a unit keeps using.
        name: 'A job may take a fleet unit out of service',
        draft: () => (0, exports.set)([
            (0, exports.link)((0, exports.entity)(exports.TYPES.job), 'Fleet unit', (0, exports.entity)(exports.TYPES.unit), false),
            {
                kind: 'extendLifecycle',
                entity: (0, exports.entity)(exports.TYPES.job),
                states: [{ label: 'Unit in repair', role: 'inProgress' }],
                transitions: [
                    {
                        label: 'Take unit in',
                        from: 'Open',
                        to: 'Unit in repair',
                    },
                    {
                        label: 'Return unit to service',
                        from: 'Unit in repair',
                        to: 'Closed',
                    },
                ],
            },
        ]),
    },
    ...[
        ['Take unit in', 'send_to_repair'],
        ['Return unit to service', 'back_in_service'],
    ].map(([action, move]) => ({
        name: `${action} moves the unit too`,
        draft: (authored) => (0, index_js_2.draftLinkedStep)((0, index_js_2.linkedStepTargets)(authored), {
            kind: 'addLinkedStep',
            entity: (0, exports.entity)(exports.TYPES.job),
            action,
            link: (0, exports.relation)(`${exports.TYPES.job}_fleet_unit`),
            operation: `${NS}:operation.${exports.TYPES.unit}_action_${move}`,
        }),
    })),
];
/** Rental: a quote a named role approves, then a unit booked, out and back. */
const rentalSteps = [
    {
        name: 'Rental orders',
        draft: () => {
            const order = (0, exports.entity)(exports.TYPES.rental);
            return (0, exports.set)([
                (0, exports.recordType)('Rental orders', [
                    { label: 'Name', type: 'text', required: true },
                    { label: 'Currency', type: 'currency', required: true },
                ]),
                (0, exports.link)(order, 'Customer', (0, exports.entity)('party')),
                ...['Starts at', 'Ends at'].map((label) => ({
                    kind: 'addDateTimeField',
                    schemaVersion: 'northstar.date-time-field/v1',
                    target: { kind: 'tenantRecordType', recordTypeId: order },
                    fieldId: (0, exports.field)(`${exports.TYPES.rental}_${label.toLowerCase().replace(' ', '_')}`),
                    label,
                    required: true,
                    zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
                })),
                {
                    kind: 'declareLifecycle',
                    entity: order,
                    initial: 'Quote',
                    states: [
                        { label: 'Quote' },
                        { label: 'Agreed', role: 'inProgress' },
                        { label: 'Closed', role: 'success' },
                        { label: 'Cancelled', role: 'blocked' },
                    ],
                    transitions: [
                        { label: 'Agree', from: 'Quote', to: 'Agreed' },
                        { label: 'Close', from: 'Agreed', to: 'Closed' },
                        { label: 'Cancel', from: 'Quote', to: 'Cancelled', cancels: true },
                    ],
                },
                { kind: 'requireApproval', entity: order, action: 'Agree' },
            ]);
        },
    },
    {
        name: 'A rental order books a fleet unit',
        draft: (authored) => {
            const resources = (0, index_js_2.bookableResourceTargets)(authored);
            const resource = (0, index_js_2.draftBookableResource)(resources, {
                kind: 'declareBookableResource',
                bookableResource: { action: 'declare', entityId: (0, exports.entity)(exports.TYPES.unit) },
            });
            return (0, exports.set)([
                resource,
                (0, index_js_2.draftBookingSlot)(resources, (0, index_js_2.bookingOwnerTargets)(authored), {
                    kind: 'declareBookingSlot',
                    bookingSlot: {
                        action: 'declare',
                        ownerEntityId: (0, exports.entity)(exports.TYPES.rental),
                        resourceEntityId: (0, exports.entity)(exports.TYPES.unit),
                        role: 'unit',
                        roleLabel: 'Fleet unit',
                        fulfilment: 'tracked',
                        maxBackdateDays: 31,
                    },
                }, [resource]),
            ]);
        },
    },
    {
        name: 'Hand over and Return move the unit in stock',
        draft: (authored) => {
            const targets = (0, index_js_2.slotStockTargets)(authored);
            strict_1.default.equal(targets.length, 1);
            const [member] = (0, index_js_2.draftSlotStock)(targets, {
                action: 'linkStock',
                slotId: targets[0].slotId,
                item: (0, exports.relation)(`${exports.TYPES.unit}_stock_item`),
                location: (0, exports.relation)(`${exports.TYPES.unit}_kept_at`),
                outLocation: (0, exports.relation)(`${exports.TYPES.unit}_out_at`),
            });
            return member;
        },
    },
    {
        // BOOKING-EDGES-1 (N3): the hours come from the order's own dates.
        name: 'Hold takes the hours of the rental order',
        draft: (authored) => {
            const targets = (0, index_js_2.slotPeriodTargets)(authored);
            strict_1.default.equal(targets.length, 1);
            return (0, index_js_2.draftSlotPeriod)(targets, {
                action: 'takePeriod',
                slotId: targets[0].slotId,
                start: (0, exports.field)(`${exports.TYPES.rental}_starts_at`),
                end: (0, exports.field)(`${exports.TYPES.rental}_ends_at`),
            });
        },
    },
    {
        name: 'A unit in repair cannot be booked',
        draft: (authored) => {
            const machine = authored.stateMachines.find((m) => m.entity.targetId === (0, exports.entity)(exports.TYPES.unit));
            return (0, index_js_2.draftResourceBlock)((0, booking_rules_js_1.bookingRuleTargets)(authored), {
                kind: 'declareResourceBlock',
                resourceBlock: {
                    action: 'declare',
                    resourceEntity: (0, exports.entity)(exports.TYPES.unit),
                    fieldId: (0, booking_rules_js_1.lifecycleStateField)(String(machine.machineId)),
                    values: [`${NS}:state.${exports.TYPES.unit}_in_repair`],
                },
            });
        },
    },
    {
        name: 'Only an agreed rental books',
        draft: (authored) => {
            const targets = (0, index_js_2.bookingStatesTargets)(authored);
            strict_1.default.equal(targets.length, 1);
            const [member] = (0, index_js_2.draftBookingStates)(targets, {
                kind: 'limitBookingStates',
                bookingStates: {
                    action: 'limit',
                    slotId: targets[0].slotId,
                    states: ['Agreed'],
                    release: true,
                },
            });
            return member;
        },
    },
    ...[
        // Four time prices in one rule: the cheapest combination is charged.
        ['Time rates', 'hour', ['day', 'week', 'month']],
        ['Delivery fee', 'atStart', []],
    ].map(([name, unit, also]) => ({
        name,
        draft: (authored) => (0, index_js_2.draftPriceRule)(authored, {
            record: (0, exports.entity)(exports.TYPES.rental),
            name,
            unit,
            ...(also.length && { also }),
            schedule: 'end',
            currency: 'CAD',
            customer: (0, exports.relation)(`${exports.TYPES.rental}_customer`),
            currencyField: (0, exports.field)(`${exports.TYPES.rental}_currency`),
            start: (0, exports.field)(`${exports.TYPES.rental}_starts_at`),
            end: (0, exports.field)(`${exports.TYPES.rental}_ends_at`),
            zone: 'America/Edmonton',
            slot: (0, index_js_2.slotStockTargets)(authored)[0].slotId,
            early: 'actualEnd',
            invoice: {
                target: (0, exports.entity)(exports.TYPES.invoice),
            },
        }),
    })),
    {
        name: 'Deposits held',
        draft: (authored) => creditUse(authored, 'Deposits held', 'Deposit uses', 'DEP', (0, exports.entity)(exports.TYPES.rental)),
    },
];
/** BOOKING-EDGES-1 (N8): what is looked at before a unit goes to repair, and
 * before a job that has one closes. */
const ruleSteps = [
    {
        name: 'Sending a booked unit to repair warns',
        draft: () => ({
            kind: 'guardMove',
            entity: (0, exports.entity)(exports.TYPES.unit),
            action: 'Send to repair',
            requires: { kind: 'notBooked' },
            otherwise: 'warn',
        }),
    },
    {
        name: 'A job does not close while its unit is in repair',
        draft: () => ({
            kind: 'guardMove',
            entity: (0, exports.entity)(exports.TYPES.job),
            action: 'Close',
            requires: {
                kind: 'linkedIn',
                link: (0, exports.relation)(`${exports.TYPES.job}_fleet_unit`),
                states: ['Available'],
                whenEmpty: 'allow',
            },
        }),
    },
];
const BUILT_IN_COSTS = /(?:^|\.)(?:goods_receipt|purchase_order|vendor_bill)(?:_line)?[ _]read$/u;
const role = (given) => ({
    name: `Staff role ${given.name}`,
    draft: (authored) => {
        const definition = (0, exports.normalized)(authored);
        const all = new Set(definition.permissions.map((p) => String(p.permissionId)));
        const offered = (0, index_js_2.staffRoleChoices)(definition, all);
        // COST-HOME-1: who takes parts at cost reads what brought them in. Without
        // the built-in receipts, bills and orders those are the owner's own.
        const own = (0, document_stock_dependencies_js_1.ownCostSources)(definition);
        const permissions = own
            ? [
                ...given.permissions.filter((label) => !BUILT_IN_COSTS.test(label)),
                ...(given.permissions.some((label) => BUILT_IN_COSTS.test(label))
                    ? own.map((read) => read.permissionId)
                    : []),
            ]
            : given.permissions;
        const named = permissions.map((label) => {
            const found = offered.filter((one) => one.label === label || one.permissionId === label);
            strict_1.default.equal(found.length, 1, `${given.name}: ${label}; near: ${offered
                .filter((o) => o.label.includes(label.split(' ')[0]))
                .map((o) => o.label)
                .join(' | ')}`);
            return found[0].permissionId;
        });
        // A role may name one of the owner's own reads itself.
        const permissionIds = [...new Set(named)];
        const composed = (0, index_js_2.composeStaffRole)(definition, all, {
            label: given.name,
            permissionIds,
            ...(given.ticks && { ticks: given.ticks }),
            ...(given.sharedNames && { sharedNames: true }),
        });
        strict_1.default.equal(composed.status, 'proposed', JSON.stringify(composed));
        return composed.change;
    },
});
exports.role = role;
const APPROVER_STEP = 'The named role approves a rental quote';
exports.STEPS = [
    ...goodsSteps(),
    fleetStep,
    ...repairSteps,
    ...rentalSteps,
    ...ruleSteps,
    (0, exports.role)(exports.TECHNICIAN_ROLE),
    (0, exports.role)(exports.APPROVER_ROLE),
    (0, exports.role)(exports.CLERK_ROLE),
    {
        name: APPROVER_STEP,
        draft: () => ({
            kind: 'requireApproval',
            entity: (0, exports.entity)(exports.TYPES.rental),
            action: 'Agree',
            approver: { kind: 'role', roleKey: 'rental-approver' },
        }),
    },
];
/**
 * LINE-HOST-1, the steps above and, before the roles, what a crew needs to
 * work on one line of a job: a clock on the work lines (which take stock and
 * stand beside the job's own clock), a fleet unit booked on a line, and the
 * hours of the lines on the job. The technician may clock there and see it.
 */
const workLines = (0, exports.entity)(`${exports.TYPES.job}_lines`);
const LINE_TECHNICIAN = {
    name: exports.TECHNICIAN_ROLE.name,
    permissions: [
        ...exports.TECHNICIAN_ROLE.permissions,
        'Clock in on Work lines',
        'See Work lines time',
    ],
};
const lineSteps = [
    {
        name: 'People clock in on a work line',
        draft: (authored) => (0, index_js_2.timeEntriesChange)(authored, { entityId: workLines }),
    },
    {
        name: 'A job shows the hours of its work lines',
        draft: (authored) => (0, index_js_2.draftLineHours)((0, index_js_2.clockedLines)(authored).find((l) => l.entityId === workLines), 'Hours on work lines', { showOn: ['page'] }),
    },
    {
        name: 'A work line books a fleet unit',
        draft: (authored) => (0, index_js_2.draftBookingSlot)((0, index_js_2.bookableResourceTargets)(authored), (0, index_js_2.bookingOwnerTargets)(authored), {
            kind: 'declareBookingSlot',
            bookingSlot: {
                action: 'declare',
                ownerEntityId: workLines,
                resourceEntityId: (0, exports.entity)(exports.TYPES.unit),
                role: 'spare',
                roleLabel: 'Spare unit',
                fulfilment: 'scheduled',
                writePermission: `${NS}:permission.${exports.TYPES.job}_lines_update`,
            },
        }),
    },
];
const technicianAt = exports.STEPS.findIndex((step) => step.name === `Staff role ${exports.TECHNICIAN_ROLE.name}`);
exports.LINE_STEPS = [
    ...exports.STEPS.slice(0, technicianAt),
    ...lineSteps,
    (0, exports.role)(LINE_TECHNICIAN),
    ...exports.STEPS.slice(technicianAt + 1),
];
/**
 * COST-MANY-1, the steps above and one more, only where a journey asks for
 * it: rentals and units collect cost beside the jobs. A rental takes supplies
 * from stock at cost and names the unit it is for. That link is required, so
 * no rental is missing from its unit's figures; a required link can only come
 * with the type itself. The quote's approval, which `three-in-one-rental`
 * proves, is left out with the two roles that need it: the owner agrees.
 * BATCH-256: so are billed time and credit notes, which no such journey
 * presses, because each step makes the install longer.
 */
const supplies = `${exports.TYPES.rental}_lines`;
exports.COST_STEPS = [
    ...exports.STEPS.filter((step) => ![
        `Staff role ${exports.APPROVER_ROLE.name}`,
        `Staff role ${exports.CLERK_ROLE.name}`,
        APPROVER_STEP,
        'Billing rates per person',
        'Jobs bill their clocked time',
        'Credit notes',
        'Credit refunds',
    ].includes(step.name)).map((step) => step.name === 'Rental orders'
        ? {
            name: step.name,
            draft: (authored) => {
                const made = step.draft(authored);
                return (0, exports.set)([
                    ...made.patches.filter((p) => p.kind !== 'requireApproval'),
                    (0, exports.link)((0, exports.entity)(exports.TYPES.rental), 'Rented unit', (0, exports.entity)(exports.TYPES.unit)),
                ]);
            },
        }
        : step),
    {
        name: 'Rentals and units collect cost too',
        draft: () => (0, exports.set)([
            {
                kind: 'addLineTable',
                entity: (0, exports.entity)(exports.TYPES.rental),
                label: 'Supplies',
                fields: [
                    {
                        label: 'Quantity',
                        type: 'exactDecimal',
                        precision: 20,
                        scale: 2,
                        required: true,
                    },
                    { label: 'Unit', type: 'text', required: true },
                ],
            },
            (0, exports.link)((0, exports.entity)(supplies), 'Product', (0, exports.entity)('item')),
            (0, exports.link)((0, exports.entity)(supplies), 'Location', (0, exports.entity)('location')),
            ...[exports.TYPES.rental, exports.TYPES.unit].map((type) => ({
                kind: 'declareJournalCostObject',
                entityId: (0, exports.entity)(type),
            })),
            {
                kind: 'declareLineStock',
                schemaVersion: 'v6',
                recordType: (0, exports.entity)(exports.TYPES.rental),
                lines: (0, exports.relation)(`${supplies}_parent`),
                item: (0, exports.relation)(`${supplies}_product`),
                quantity: (0, exports.field)(`${supplies}_quantity`),
                unit: (0, exports.field)(`${supplies}_unit`),
                location: { on: 'line', link: (0, exports.relation)(`${supplies}_location`) },
                take: {
                    when: 'button',
                    inStates: [`${NS}:state.${exports.TYPES.rental}_agreed`],
                },
                costing: 'withCost',
                costObjectLink: 'record',
            },
        ]),
    },
];
/** Draft, parse and apply one step after the changes made so far. */
function applyStep(base, authored, chain, step, applier) {
    const parsed = (0, index_js_2.parseCustomizationPatch)(step.draft(authored));
    strict_1.default.equal(parsed.status, 'parsed', `${step.name}: ${JSON.stringify(parsed).slice(0, 1200)}`);
    const attempt = (patch) => {
        const result = (0, index_js_2.applyCustomizationPatches)(base, [...chain, patch], undefined, true, undefined, applier);
        strict_1.default.equal(result.status, 'applied', `${step.name}: ${JSON.stringify(result).slice(0, 1200)}`);
        return result.authored;
    };
    const recorded = (0, index_js_2.preparePatchForRecording)(parsed.patch);
    const members = recorded.kind === 'changeSet' ? recorded.patches : [recorded];
    // As Save does: a posting is pinned to the application it was reviewed on.
    const patch = members.some((m) => m.kind === 'declareOpenItemPosting')
        ? (0, index_js_2.pinCompiledPostings)(recorded, (0, exports.normalized)(attempt(recorded)))
        : recorded;
    strict_1.default.ok(patch, `${step.name}: posting not pinned`);
    const next = attempt(patch);
    // And the buttons an engine brings are written into the change.
    const written = (0, index_js_2.withEngineButtons)(patch, authored, next);
    return written === patch
        ? { authored: next, patch }
        : { authored: attempt(written), patch: written };
}
/** The shipped application with each step drafted and applied in turn. */
function composeSteps(steps) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const applier = (0, index_js_2.createChainApplier)();
    let authored = base;
    const changes = [];
    for (const step of steps) {
        const next = applyStep(base, authored, changes.map((c) => c.patch), step, applier);
        authored = next.authored;
        changes.push({ name: step.name, patch: next.patch });
    }
    authored.package = base.package;
    return { base, authored, changes };
}
/**
 * HOLDS-HOME-1: the same steps on another application, each one tried. A step
 * the application cannot take is named with what the platform said, and the
 * next is tried without it.
 */
function tryStepsOn(base, steps = exports.STEPS) {
    const applier = (0, index_js_2.createChainApplier)();
    const changes = [];
    const failed = [];
    let authored = base;
    for (const step of steps)
        try {
            const next = applyStep(base, authored, changes.map((c) => c.patch), step, applier);
            authored = next.authored;
            changes.push({ name: step.name, patch: next.patch });
        }
        catch (error) {
            failed.push({ name: step.name, why: error.message });
        }
    return { base, authored, changes, failed };
}
const composed = new Map();
function composeThreeInOne(steps = exports.STEPS) {
    const ready = composed.get(steps);
    if (ready)
        return ready;
    const made = composeSteps(steps);
    composed.set(steps, made);
    return made;
}
/** The compiled application, for `withStaffBrowser({ initial })`. */
function threeInOneInitial(steps = exports.STEPS, place) {
    const made = composeThreeInOne(steps);
    if (!place)
        return initialOf(made);
    const authored = structuredClone(made.authored);
    place(authored);
    return initialOf({ ...made, authored }, place);
}
function initialOf({ authored, changes }, place) {
    return {
        authored,
        compiled: (0, combined_business_js_1.installableRelease)(changes.map((change) => change.patch), place),
    };
}
/** The names FACTS-1 uses for the same two steps. */
exports.composeCompany = composeSteps;
const companyInitial = (company) => initialOf(company);
exports.companyInitial = companyInitial;
