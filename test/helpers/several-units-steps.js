"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sections = exports.PART = exports.NO_STOCK_STEPS = exports.kinds = exports.KIND = exports.AHEAD_STEPS = exports.deposit = exports.DEPOSIT = exports.OPEN_STEPS = exports.UNIT_STEPS = exports.bound = exports.plan = exports.price = exports.priceOf = exports.RULE = exports.SLOT = exports.INVOICE = exports.UNIT = exports.ORDER = exports.PUMP = void 0;
/**
 * SEVERAL-UNITS-1: one order whose LINES each book a unit of stock, with dates,
 * a stage and a price of their own. Drafts only, by the functions of
 * Customize's forms; no database, so a unit test may use it. Orders and pumps
 * are a test case only (rule 17).
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const unused_time_draft_js_1 = require("../../packages/customization/src/unused-time-draft.js");
const booking_class_js_1 = require("../../packages/customization/src/booking-class.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const booking_slot_period_js_1 = require("../../packages/customization/src/booking-slot-period.js");
const credit_ahead_plan_js_1 = require("./credit-ahead-plan.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.PUMP = 'custom_pumps';
exports.ORDER = 'custom_orders';
exports.UNIT = `${exports.ORDER}_lines`;
exports.INVOICE = 'custom_order_invoice';
exports.SLOT = `${proof_names_js_1.N}slot.${exports.UNIT}_pump`;
exports.RULE = 'Unit rate';
const named = { label: 'Name', type: 'text', required: true };
const pumps = {
    name: 'Pumps',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Pumps', [named]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PUMP), 'Stock item', (0, proof_names_js_1.entity)('item')),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PUMP), 'Kept at', (0, proof_names_js_1.entity)('location')),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PUMP), 'Out at', (0, proof_names_js_1.entity)('location')),
    ]),
};
const orders = {
    name: 'Orders, with a line for each unit',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Orders', [
            named,
            { label: 'Currency', type: 'currency', required: true },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.ORDER), 'Customer', (0, proof_names_js_1.entity)('party')),
        {
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(exports.ORDER),
            label: 'Units',
            fields: [{ label: 'What', type: 'text', required: true }],
        },
    ]),
};
const dates = {
    name: 'Each unit has its own dates',
    draft: () => (0, three_in_one_setup_js_1.set)(['Starts at', 'Ends at'].map((label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: (0, proof_names_js_1.entity)(exports.UNIT) },
        fieldId: (0, proof_names_js_1.field)(`${exports.UNIT}_${label.toLowerCase().replace(' ', '_')}`),
        label,
        required: true,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    }))),
};
const stages = (type) => ({
    name: `Stages of ${type}`,
    draft: () => ({
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(type),
        initial: 'Draft',
        states: [
            { label: 'Draft' },
            { label: 'Agreed', role: 'inProgress' },
            { label: 'Closed', role: 'success' },
        ],
        transitions: [
            { label: 'Agree', from: 'Draft', to: 'Agreed' },
            { label: 'Close', from: 'Agreed', to: 'Closed' },
        ],
    }),
});
const booking = {
    name: 'Each unit books one pump, handed over and returned',
    draft: (authored) => {
        const resources = (0, index_js_1.bookableResourceTargets)(authored);
        const resource = (0, index_js_1.draftBookableResource)(resources, {
            kind: 'declareBookableResource',
            bookableResource: { action: 'declare', entityId: (0, proof_names_js_1.entity)(exports.PUMP) },
        });
        return (0, three_in_one_setup_js_1.set)([
            resource,
            (0, index_js_1.draftBookingSlot)(resources, (0, index_js_1.bookingOwnerTargets)(authored), {
                kind: 'declareBookingSlot',
                bookingSlot: {
                    action: 'declare',
                    ownerEntityId: (0, proof_names_js_1.entity)(exports.UNIT),
                    resourceEntityId: (0, proof_names_js_1.entity)(exports.PUMP),
                    role: 'pump',
                    roleLabel: 'Pump',
                    fulfilment: 'tracked',
                    maxBackdateDays: 31,
                },
            }, [resource]),
        ]);
    },
};
const itsDates = {
    name: 'Hold takes its hours from the dates of the unit',
    draft: (authored) => (0, booking_slot_period_js_1.draftSlotPeriod)((0, booking_slot_period_js_1.slotPeriodTargets)(authored), {
        action: 'takePeriod',
        slotId: exports.SLOT,
        start: (0, proof_names_js_1.field)(`${exports.UNIT}_starts_at`),
        end: (0, proof_names_js_1.field)(`${exports.UNIT}_ends_at`),
    }),
};
const stock = {
    name: 'Hand over, Return and Exchange move the pump in stock',
    draft: (authored) => (0, index_js_1.draftSlotStock)((0, index_js_1.slotStockTargets)(authored), {
        action: 'linkStock',
        slotId: exports.SLOT,
        item: (0, proof_names_js_1.relation)(`${exports.PUMP}_stock_item`),
        location: (0, proof_names_js_1.relation)(`${exports.PUMP}_kept_at`),
        outLocation: (0, proof_names_js_1.relation)(`${exports.PUMP}_out_at`),
    })[0],
};
const exchange = {
    name: 'The pump of a unit can be exchanged',
    draft: (authored) => (0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)(authored), {
        action: 'allowExchange',
        slotId: exports.SLOT,
    }),
};
const onlyAgreed = {
    name: 'Only an agreed unit books',
    draft: (authored) => (0, index_js_1.draftBookingStates)((0, index_js_1.bookingStatesTargets)(authored), {
        kind: 'limitBookingStates',
        bookingStates: {
            action: 'limit',
            slotId: exports.SLOT,
            states: ['Agreed'],
            release: true,
        },
    })[0],
};
/** The price of a unit: customer and currency are its order's. */
const priceOf = (more = {}) => ({
    record: (0, proof_names_js_1.entity)(exports.UNIT),
    name: exports.RULE,
    unit: 'day',
    also: ['week', 'fourWeek'],
    schedule: 'end',
    currency: 'CAD',
    customer: (0, proof_names_js_1.relation)(`${exports.ORDER}_customer`),
    currencyField: (0, proof_names_js_1.field)(`${exports.ORDER}_currency`),
    start: (0, proof_names_js_1.field)(`${exports.UNIT}_starts_at`),
    end: (0, proof_names_js_1.field)(`${exports.UNIT}_ends_at`),
    zone: proof_names_js_1.ZONE,
    slot: exports.SLOT,
    early: 'actualEnd',
    invoice: { newLabel: 'Order invoice', prefix: 'OI' },
    ...more,
});
exports.priceOf = priceOf;
exports.price = {
    name: 'The price rule of a unit',
    draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, exports.priceOf)()),
};
/** The same prices as a rate plan and its binding, without a form. */
exports.plan = {
    name: 'A rate plan',
    draft: () => ({
        kind: 'addRatePlanVersion',
        schemaVersion: 'v6',
        ratePlan: JSON.parse(JSON.stringify((0, index_js_1.pricePlan)({
            name: exports.RULE,
            unit: 'day',
            also: ['week', 'fourWeek'],
            schedule: 'end',
            currency: 'CAD',
        }))),
    }),
};
exports.bound = {
    name: 'The rate plan bills a unit',
    draft: () => ({
        kind: 'bindRatePlan',
        schemaVersion: 'v6',
        plan: { id: exports.RULE, version: '1' },
        billedType: (0, proof_names_js_1.entity)(exports.UNIT),
        within: { record: (0, proof_names_js_1.entity)(exports.ORDER), relation: (0, proof_names_js_1.relation)(`${exports.UNIT}_parent`) },
        roles: {
            customer: (0, proof_names_js_1.relation)(`${exports.ORDER}_customer`),
            currency: (0, proof_names_js_1.field)(`${exports.ORDER}_currency`),
            start: (0, proof_names_js_1.field)(`${exports.UNIT}_starts_at`),
            end: (0, proof_names_js_1.field)(`${exports.UNIT}_ends_at`),
            zone: proof_names_js_1.ZONE,
        },
        source: {
            kind: 'bookingPossession',
            slotId: exports.SLOT,
            earlyReturn: { bill: 'actualEnd' },
        },
    }),
};
/** All that works today: the units of one order in stock and booked. */
exports.UNIT_STEPS = [
    pumps,
    orders,
    dates,
    stages(exports.ORDER),
    stages(exports.UNIT),
    booking,
    itsDates,
    stock,
    exchange,
    onlyAgreed,
];
const corrections = {
    name: 'A hand-over or a return can be put right',
    draft: (authored) => (0, booking_slot_corrections_js_1.draftSlotCorrections)((0, booking_slot_corrections_js_1.slotCorrectionsTargets)(authored), {
        action: 'allowCorrections',
        slotId: exports.SLOT,
    }),
};
const orderDates = {
    name: 'The order has dates of its own',
    draft: () => (0, three_in_one_setup_js_1.set)(['From', 'Until'].map((label) => ({
        kind: 'addDateTimeField',
        schemaVersion: 'northstar.date-time-field/v1',
        target: { kind: 'tenantRecordType', recordTypeId: (0, proof_names_js_1.entity)(exports.ORDER) },
        fieldId: (0, proof_names_js_1.field)(`${exports.ORDER}_${label.toLowerCase()}`),
        label,
        required: false,
        zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
    }))),
};
/** The same order without stages, so that it can still be changed: billed as
 * soon as 28 days cost what they cost, prepared by the daily run. */
exports.OPEN_STEPS = [
    pumps,
    orders,
    orderDates,
    dates,
    booking,
    itsDates,
    stock,
    exchange,
    corrections,
    {
        name: 'Each unit has an amount',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(exports.UNIT),
            field: {
                label: 'Amount',
                type: 'money',
                currency: { kind: 'fixed', code: 'CAD' },
                required: true,
            },
        }),
    },
    {
        name: 'The order adds them up, so whoever edits a unit locks both',
        draft: () => ({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(exports.ORDER),
            value: {
                kind: 'total',
                label: 'Amounts',
                relationId: (0, proof_names_js_1.relation)(`${exports.UNIT}_parent`),
                operator: 'sum',
                aggregandFieldId: (0, proof_names_js_1.field)(`${exports.UNIT}_amount`),
            },
        }),
    },
    {
        name: 'The price rule of a unit, every 28 days',
        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, exports.priceOf)({ schedule: 'days28', prepared: true })),
    },
];
/** A deposit of the order itself, charged once, at its start. */
exports.DEPOSIT = 'Deposit';
const depositChoice = {
    record: (0, proof_names_js_1.entity)(exports.ORDER),
    name: exports.DEPOSIT,
    unit: 'atStart',
    schedule: 'days28',
    currency: 'CAD',
    customer: (0, proof_names_js_1.relation)(`${exports.ORDER}_customer`),
    currencyField: (0, proof_names_js_1.field)(`${exports.ORDER}_currency`),
    start: (0, proof_names_js_1.field)(`${exports.ORDER}_from`),
    end: (0, proof_names_js_1.field)(`${exports.ORDER}_until`),
    zone: proof_names_js_1.ZONE,
    invoice: { target: (0, proof_names_js_1.entity)(exports.INVOICE) },
};
exports.deposit = {
    name: 'A deposit of the order',
    draft: (authored) => (0, index_js_1.draftPriceRule)(authored, depositChoice),
};
/** Units billed 28 days ahead, whose unused time a button gives back. No stock:
 * that takes no return written down later by a clock that is set forward. */
exports.AHEAD_STEPS = [
    pumps,
    orders,
    orderDates,
    dates,
    booking,
    itsDates,
    {
        name: 'A deposit of the order, on a new invoice',
        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
            ...depositChoice,
            invoice: { newLabel: 'Order invoice', prefix: 'OI' },
        }),
    },
    {
        name: 'A credit note that takes invoice lines back',
        draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Order credit', {
            target: (0, proof_names_js_1.entity)(exports.INVOICE),
            applicationLabel: 'Use order credit',
            prefix: 'OC',
            creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
        }),
    },
    {
        name: 'A rate plan for 28 days ahead',
        draft: () => ({
            kind: 'addRatePlanVersion',
            schemaVersion: 'v6',
            ratePlan: (0, credit_ahead_plan_js_1.aheadPlan)({ bound: false }),
        }),
    },
    {
        name: 'It bills a unit, and gives back what was not used',
        draft: (authored) => {
            const targets = (0, index_js_1.ratePlanBindingTargets)(authored);
            const invoice = targets.invoices.find((one) => one.entityId === (0, proof_names_js_1.entity)(exports.INVOICE));
            return (0, three_in_one_setup_js_1.set)((0, unused_time_draft_js_1.withUnusedTimeCredit)(targets, (0, index_js_1.draftRatePlanBinding)(targets, {
                kind: 'bindRatePlan',
                plan: { id: credit_ahead_plan_js_1.AHEAD_PLAN, version: '1' },
                billedType: (0, proof_names_js_1.entity)(exports.UNIT),
                roles: {
                    customer: (0, proof_names_js_1.relation)(`${exports.ORDER}_customer`),
                    currency: (0, proof_names_js_1.field)(`${exports.ORDER}_currency`),
                    start: (0, proof_names_js_1.field)(`${exports.UNIT}_starts_at`),
                    end: (0, proof_names_js_1.field)(`${exports.UNIT}_ends_at`),
                    zone: proof_names_js_1.ZONE,
                },
                source: {
                    kind: 'bookingPossession',
                    slotId: exports.SLOT,
                    earlyReturn: { bill: 'actualEnd' },
                },
                timing: {
                    time: { when: 'advance', earlyEnd: 'prorateAndRefund' },
                },
                drafts: {
                    documentType: (0, proof_names_js_1.entity)(exports.INVOICE),
                    wordsField: invoice.lineTexts[0].id,
                },
            })));
        },
    },
];
/** A kind of pump, reserved by number on a unit's line; pumps are its members. */
exports.KIND = 'custom_kinds';
exports.kinds = [
    {
        name: 'Kinds',
        draft: () => (0, three_in_one_setup_js_1.recordType)('Kinds', [named]),
    },
    {
        name: 'A unit may ask for a kind',
        draft: (authored) => (0, booking_class_js_1.draftBookingClass)((0, booking_class_js_1.bookingClassTargets)(authored), {
            kind: 'declareBookingClass',
            bookingClass: {
                action: 'declare',
                resource: { entityId: (0, proof_names_js_1.entity)(exports.KIND) },
                member: { entityId: (0, proof_names_js_1.entity)(exports.PUMP) },
                owner: { entityId: (0, proof_names_js_1.entity)(exports.UNIT) },
            },
        }),
    },
];
/** The same units, whose pumps are not stock. */
exports.NO_STOCK_STEPS = exports.UNIT_STEPS.filter((step) => step !== stock);
/** Agreed parts of the same order beside its units, billed in shares onto the
 * same kind of invoice (BATCH-273). */
exports.PART = `${exports.ORDER}_parts`;
exports.sections = [
    {
        name: 'Agreed parts of the order',
        draft: () => ({
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(exports.ORDER),
            label: 'Parts',
            fields: [
                { label: 'Part', type: 'text', required: true },
                ...['Agreed', 'Paid ahead'].map((label) => ({
                    label,
                    type: 'money',
                    currency: { kind: 'fixed', code: 'CAD' },
                })),
            ],
        }),
    },
    {
        name: 'They are billed in shares',
        draft: () => ({
            kind: 'declareDocumentGeneration',
            schemaVersion: 'v6',
            label: 'Bill parts',
            source: (0, proof_names_js_1.entity)(exports.ORDER),
            target: {
                kind: 'bill',
                document: (0, proof_names_js_1.entity)(exports.INVOICE),
                counterparty: (0, proof_names_js_1.relation)(`${exports.ORDER}_customer`),
                currency: { code: 'CAD' },
                lines: {
                    kind: 'relation',
                    relation: (0, proof_names_js_1.relation)(`${exports.PART}_parent`),
                    amount: (0, proof_names_js_1.field)(`${exports.PART}_agreed`),
                    share: {
                        deposit: (0, proof_names_js_1.field)(`${exports.PART}_paid_ahead`),
                        describe: (0, proof_names_js_1.field)(`${exports.INVOICE}_lines_item`),
                    },
                },
                earned: { kind: 'pressDay' },
            },
        }),
    },
];
