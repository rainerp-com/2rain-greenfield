"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RULE_STEPS = exports.CHECK_STEPS = exports.STOCK_STEPS = exports.guard = exports.deliveredHandsOver = exports.rule = exports.required = exports.SLOT = exports.INVOICE = exports.JOB = exports.REPAIR = exports.CHECK = exports.HIRE = exports.PUMP = void 0;
/**
 * PROOF-1, SCENARIOS-HIRE.md: the company whose pumps are stock. A pump has
 * stages of its own, a return opens a check, a check opens a repair, and a
 * hire has a delivery and a collection job. Drafts only, by the functions of
 * Customize's forms; `proof-world.ts` makes them live, and `proof-hire-stock.ts`
 * puts the pumps in stock. No database is reached from here, so a unit test may
 * use it.
 */
const index_js_1 = require("../../packages/customization/src/index.js");
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const booking_slot_period_js_1 = require("../../packages/customization/src/booking-slot-period.js");
const proof_names_js_1 = require("./proof-names.js");
const returned_unit_setup_js_1 = require("./returned-unit-setup.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.PUMP = 'custom_pumps';
exports.HIRE = 'custom_hires';
exports.CHECK = 'custom_checks';
exports.REPAIR = 'custom_repairs';
exports.JOB = 'custom_delivery_jobs';
exports.INVOICE = 'custom_hire_invoice';
exports.SLOT = `${proof_names_js_1.N}slot.${exports.HIRE}_pump`;
const op = (local) => `${proof_names_js_1.N}operation.${local}`;
const named = { label: 'Name', type: 'text', required: true };
const lifecycle = (type, states, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    initial: states[0][0],
    states: states.map(([label, role]) => ({ label, ...(role && { role }) })),
    transitions: moves.map(([label, from, to, cancels]) => ({
        label,
        from,
        to,
        ...(cancels && { cancels }),
    })),
});
const alsoMoves = (from, action, to, operation) => ({
    kind: 'addLinkedStep',
    entity: (0, proof_names_js_1.entity)(from),
    action,
    link: (0, proof_names_js_1.relation)(`${from}_${to}`),
    operation: op(operation),
});
const pumps = {
    name: 'Pumps, with their stages',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Pumps', [named]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PUMP), 'Stock item', (0, proof_names_js_1.entity)('item')),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PUMP), 'Kept at', (0, proof_names_js_1.entity)('location')),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.PUMP), 'Out at', (0, proof_names_js_1.entity)('location')),
        lifecycle(exports.PUMP, [
            ['Available', 'success'],
            ['In check', 'attention'],
            ['In repair', 'blocked'],
            ['Small remark', 'attention'],
            ['Lost', 'blocked'],
            ['Written off', 'blocked'],
            ['On its way', 'inProgress'],
        ], [
            ['Take to check', 'Available', 'In check'],
            ['Release', 'In check', 'Available'],
            ['Check to repair', 'In check', 'In repair'],
            ['Send to repair', 'Available', 'In repair'],
            ['Back in service', 'In repair', 'Available'],
            ['Note a remark', 'Available', 'Small remark'],
            ['Clear the remark', 'Small remark', 'Available'],
            ['Report lost', 'Available', 'Lost'],
            ['Found again', 'Lost', 'Available'],
            ['Write off', 'Lost', 'Written off'],
            ['Move to another depot', 'Available', 'On its way'],
            ['Arrive', 'On its way', 'Available'],
        ]),
    ]),
};
const hires = {
    name: 'Hires',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Hires', [
            named,
            { label: 'Currency', type: 'currency', required: true },
            { label: 'Meter reading', type: 'decimal', scale: 1 },
            { label: 'Fuel level', type: 'decimal', scale: 0 },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.HIRE), 'Customer', (0, proof_names_js_1.entity)('party')),
        ...['Starts at', 'Ends at'].map((label) => ({
            kind: 'addDateTimeField',
            schemaVersion: 'northstar.date-time-field/v1',
            target: { kind: 'tenantRecordType', recordTypeId: (0, proof_names_js_1.entity)(exports.HIRE) },
            fieldId: (0, proof_names_js_1.field)(`${exports.HIRE}_${label.toLowerCase().replace(' ', '_')}`),
            label,
            required: true,
            zoneSource: { kind: 'companyBusinessCalendar', version: 'v1' },
        })),
        lifecycle(exports.HIRE, [
            ['Draft'],
            ['Agreed', 'inProgress'],
            ['Closed', 'success'],
            ['Called off', 'blocked'],
        ], [
            ['Agree', 'Draft', 'Agreed'],
            ['Back to draft', 'Agreed', 'Draft'],
            ['Close', 'Agreed', 'Closed'],
            ['Reopen', 'Closed', 'Agreed'],
            ['Call off', 'Draft', 'Called off', true],
        ]),
    ]),
};
const booking = {
    name: 'A hire books one pump, which is handed over and returned',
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
                    ownerEntityId: (0, proof_names_js_1.entity)(exports.HIRE),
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
    name: 'The pump of a hire can be exchanged',
    draft: (authored) => (0, booking_slot_exchange_js_1.draftSlotExchange)((0, booking_slot_exchange_js_1.slotExchangeTargets)(authored), {
        action: 'allowExchange',
        slotId: exports.SLOT,
    }),
};
const blocked = {
    name: 'Stages in which a pump cannot be booked',
    draft: (authored) => {
        const machine = authored.stateMachines.find((m) => m.entity.targetId === (0, proof_names_js_1.entity)(exports.PUMP));
        return (0, booking_rules_js_1.draftResourceBlock)((0, booking_rules_js_1.bookingRuleTargets)(authored), {
            kind: 'declareResourceBlock',
            resourceBlock: {
                action: 'declare',
                resourceEntity: (0, proof_names_js_1.entity)(exports.PUMP),
                fieldId: (0, booking_rules_js_1.lifecycleStateField)(String(machine.machineId)),
                values: [
                    'in_check',
                    'in_repair',
                    'lost',
                    'written_off',
                    'on_its_way',
                ].map((state) => `${proof_names_js_1.N}state.${exports.PUMP}_${state}`),
                // HIRE-RIGHT-1: a repair ends; what is lost may stay lost.
                later: [`${proof_names_js_1.N}state.${exports.PUMP}_in_repair`],
            },
        });
    },
};
/** HIRE-RIGHT-1: the hire's two dates are the hours it books. */
const itsDates = {
    name: 'Hold takes its hours from the dates of the hire',
    draft: (authored) => (0, booking_slot_period_js_1.draftSlotPeriod)((0, booking_slot_period_js_1.slotPeriodTargets)(authored), {
        action: 'takePeriod',
        slotId: exports.SLOT,
        start: (0, proof_names_js_1.field)(`${exports.HIRE}_starts_at`),
        end: (0, proof_names_js_1.field)(`${exports.HIRE}_ends_at`),
    }),
};
const onlyAgreed = {
    name: 'Only an agreed hire books',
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
const repairs = {
    name: 'Repairs',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Repairs', [named]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.REPAIR), 'Pump', (0, proof_names_js_1.entity)(exports.PUMP), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.REPAIR), 'Hire', (0, proof_names_js_1.entity)(exports.HIRE), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.REPAIR), 'Check', (0, proof_names_js_1.entity)(exports.CHECK), false),
        {
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(exports.REPAIR),
            label: 'Findings',
            fields: [{ label: 'Finding', type: 'text', required: true }],
        },
        lifecycle(exports.REPAIR, [['New'], ['Pump is in', 'inProgress'], ['Finished', 'success']], [
            ['Take the pump in', 'New', 'Pump is in'],
            ['Take from check', 'New', 'Pump is in'],
            ['Finish', 'Pump is in', 'Finished'],
        ]),
        alsoMoves(exports.REPAIR, 'Take the pump in', 'pump', `${exports.PUMP}_action_send_to_repair`),
        alsoMoves(exports.REPAIR, 'Finish', 'pump', `${exports.PUMP}_action_back_in_service`),
    ]),
};
const checks = {
    name: 'Checks',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Checks', [
            named,
            { label: 'Hours on the meter', type: 'decimal', scale: 1 },
            { label: 'Why no meter reading', type: 'text' },
            { label: 'Fuel', type: 'decimal', scale: 0 },
            { label: 'Damage', type: 'yesNo' },
            { label: 'Note', type: 'text' },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CHECK), 'Pump', (0, proof_names_js_1.entity)(exports.PUMP), false),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.CHECK), 'Hire', (0, proof_names_js_1.entity)(exports.HIRE), false),
        {
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(exports.CHECK),
            label: 'Points',
            fields: [{ label: 'Point', type: 'text', required: true }],
        },
        lifecycle(`${exports.CHECK}_lines`, [['Open'], ['Good', 'success'], ['Failed', 'blocked']], [
            ['Good', 'Open', 'Good'],
            ['Failed', 'Open', 'Failed'],
            ['Good after all', 'Failed', 'Good'],
            ['Failed after all', 'Good', 'Failed'],
        ]),
        lifecycle(exports.CHECK, [
            ['New'],
            ['Being checked', 'inProgress'],
            ['In order', 'success'],
            ['Damaged', 'blocked'],
        ], [
            ['Start check', 'New', 'Being checked'],
            ['In order', 'Being checked', 'In order'],
            ['Damaged', 'Being checked', 'Damaged'],
        ]),
        // What is found is written down while the check goes on.
        {
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.CHECK),
            states: [],
            transitions: [],
            editableIn: ['Being checked'],
        },
        alsoMoves(exports.CHECK, 'Start check', 'pump', `${exports.PUMP}_action_take_to_check`),
        alsoMoves(exports.CHECK, 'In order', 'pump', `${exports.PUMP}_action_release`),
    ]),
};
const jobs = {
    name: 'Delivery and collection jobs',
    draft: () => (0, three_in_one_setup_js_1.set)([
        (0, three_in_one_setup_js_1.recordType)('Delivery jobs', [
            named,
            { label: 'Hours worked', type: 'decimal', scale: 2 },
        ]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Hire', (0, proof_names_js_1.entity)(exports.HIRE), false),
        lifecycle(exports.JOB, [['Planned'], ['Done', 'success'], ['Called off', 'blocked']], [
            ['Delivered', 'Planned', 'Done'],
            ['Call off', 'Planned', 'Called off', true],
        ]),
    ]),
};
const V = 'v6';
const stored = (fieldId) => ({
    schemaVersion: V,
    kind: 'field',
    fieldId,
    select: 'value',
});
const required = (fieldId) => ({
    schemaVersion: V,
    kind: 'required',
    operand: stored(fieldId),
});
exports.required = required;
/** A rule of the owner's: what must be true, and the sentence otherwise. */
const rule = (name, type, operations, anchor, message, predicate) => ({
    name: `Rule: ${message}`,
    draft: () => ({
        kind: 'addValidation',
        rule: {
            kind: 'validationRule',
            schemaVersion: V,
            ruleId: `${proof_names_js_1.N}rule.custom_${name}`,
            targetId: (0, proof_names_js_1.entity)(type),
            boundOperationIds: operations.map((local) => op(`${type}_${local}`)),
            trigger: { kind: 'afterDefaultsOrChangedFields', schemaVersion: V },
            absence: { kind: 'validationThreeValued', schemaVersion: V },
            effect: 'refuse',
            existingRecords: 'grandfather',
            message,
            fieldAnchors: [(0, proof_names_js_1.field)(`${type}_${anchor}`)],
            predicate,
        },
    }),
});
exports.rule = rule;
/** What a return, an exchange, a check and an agreed hire lead to. */
const circle = [
    ...[/^Return/u, /^Exchange/u].map((action) => (0, returned_unit_setup_js_1.opening)({
        from: exports.HIRE,
        action,
        opens: exports.CHECK,
        copies: { Name: 'Name' },
        moves: ['Start check'],
    })),
    (0, returned_unit_setup_js_1.opening)({
        from: exports.CHECK,
        action: 'Damaged',
        opens: exports.REPAIR,
        copies: { Name: 'Name', Pump: 'Pump' },
        lines: {
            table: /^Points/u,
            copies: { Finding: 'Point' },
            only: ['Stage', 'Failed'],
        },
        moves: ['Take from check'],
    }),
];
/** S21: since DELIVER-UNIT-1 also for a pump that is stock. */
exports.deliveredHandsOver = {
    name: 'Delivered hands the pump over',
    draft: () => ({
        kind: 'addLinkedStep',
        entity: (0, proof_names_js_1.entity)(exports.JOB),
        action: 'Delivered',
        link: (0, proof_names_js_1.relation)(`${exports.JOB}_hire`),
        operation: op(`${exports.HIRE}_pump_start`),
    }),
};
const both = (...terms) => ({
    schemaVersion: V,
    kind: 'all',
    terms,
});
const meterOrWhy = {
    schemaVersion: V,
    kind: 'any',
    terms: [
        (0, exports.required)((0, proof_names_js_1.field)(`${exports.CHECK}_hours_on_the_meter`)),
        (0, exports.required)((0, proof_names_js_1.field)(`${exports.CHECK}_why_no_meter_reading`)),
    ],
};
const onHold = {
    schemaVersion: V,
    kind: 'path',
    relationIds: [(0, proof_names_js_1.relation)(`${exports.HIRE}_customer`)],
    fieldId: (0, proof_names_js_1.field)('custom_party_on_hold'),
};
const rules = [
    {
        name: 'A customer can be on hold',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)('party'),
            field: { label: 'On hold', type: 'yesNo' },
        }),
    },
    (0, exports.rule)('hire_ends_after_start', exports.HIRE, ['create', 'update'], 'ends_at', 'A hire ends after it starts.', {
        schemaVersion: V,
        kind: 'comparison',
        operator: 'greaterThan',
        left: stored((0, proof_names_js_1.field)(`${exports.HIRE}_ends_at`)),
        right: stored((0, proof_names_js_1.field)(`${exports.HIRE}_starts_at`)),
    }),
    (0, exports.rule)('check_damaged', exports.CHECK, ['action_damaged'], 'note', 'Write down what is damaged, and the hours on the meter or why there are none.', both((0, exports.required)((0, proof_names_js_1.field)(`${exports.CHECK}_note`)), meterOrWhy)),
    (0, exports.rule)('check_in_order', exports.CHECK, ['action_in_order'], 'hours_on_the_meter', 'Type the hours on the meter, or why there are none.', meterOrWhy),
    (0, exports.rule)('hire_close_readings', exports.HIRE, ['action_close'], 'meter_reading', 'Type the meter reading and the fuel level before closing.', both((0, exports.required)((0, proof_names_js_1.field)(`${exports.HIRE}_meter_reading`)), (0, exports.required)((0, proof_names_js_1.field)(`${exports.HIRE}_fuel_level`)))),
    (0, exports.rule)('hire_customer_on_hold', exports.HIRE, ['action_agree', 'action_reopen'], 'name', 'This customer is on hold.', both((0, exports.required)((0, proof_names_js_1.field)(`${exports.HIRE}_name`)), {
        schemaVersion: V,
        // HIRE-RIGHT-1: a box nobody answered counts as no.
        kind: 'comparison',
        operator: 'equal',
        left: onHold,
        right: {
            schemaVersion: V,
            kind: 'literal',
            scalar: { kind: 'boolean', value: false },
        },
    })),
];
const guard = (type, action, requires, otherwise) => ({
    name: `${type} ${action} waits: ${String(requires.kind)}`,
    draft: () => ({
        kind: 'guardMove',
        entity: (0, proof_names_js_1.entity)(type),
        action,
        requires,
        ...(otherwise && { otherwise }),
    }),
});
exports.guard = guard;
const price = {
    name: 'The price rule',
    draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
        record: (0, proof_names_js_1.entity)(exports.HIRE),
        name: 'Hire rate',
        unit: 'day',
        also: ['week', 'fourWeek'],
        schedule: 'end',
        currency: 'CAD',
        customer: (0, proof_names_js_1.relation)(`${exports.HIRE}_customer`),
        currencyField: (0, proof_names_js_1.field)(`${exports.HIRE}_currency`),
        start: (0, proof_names_js_1.field)(`${exports.HIRE}_starts_at`),
        end: (0, proof_names_js_1.field)(`${exports.HIRE}_ends_at`),
        zone: proof_names_js_1.ZONE,
        slot: exports.SLOT,
        early: 'actualEnd',
        invoice: { newLabel: 'Hire invoice', prefix: 'HI' },
    }),
};
exports.STOCK_STEPS = [
    pumps,
    hires,
    booking,
    itsDates,
    stock,
    exchange,
    blocked,
    onlyAgreed,
    checks,
    repairs,
    jobs,
    price,
];
exports.CHECK_STEPS = [...exports.STOCK_STEPS, ...circle];
/** The same with the owner's rules of what must be true. */
exports.RULE_STEPS = [...exports.CHECK_STEPS, ...rules];
