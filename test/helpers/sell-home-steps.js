"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RULES = exports.SELL_STEPS = exports.stages = exports.free = exports.DEAL = void 0;
/**
 * SELL-HOME-1: the pumps of `proof-hire-stock-steps.ts`, which can also be sold
 * and written off, each only while it is free. Drafts only, no database.
 */
const booking_rules_js_1 = require("../../packages/customization/src/booking-rules.js");
const proof_hire_stock_steps_js_1 = require("./proof-hire-stock-steps.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.DEAL = 'custom_deals';
/** "Only what is free and at home", as the form of Customize drafts it. */
const free = (action, stockLeaves, otherwise, type = proof_hire_stock_steps_js_1.PUMP) => ({
    kind: 'guardMove',
    entity: (0, proof_names_js_1.entity)(type),
    action,
    requires: {
        kind: 'notBooked',
        nobodyHas: true,
        ...(stockLeaves && { stockLeaves }),
    },
    ...(otherwise && { otherwise }),
});
exports.free = free;
const moves = (from, action, operation) => ({
    kind: 'addLinkedStep',
    entity: (0, proof_names_js_1.entity)(from),
    action,
    link: (0, proof_names_js_1.relation)(`${from}_pump`),
    operation: `${proof_names_js_1.N}operation.${proof_hire_stock_steps_js_1.PUMP}_action_${operation}`,
});
exports.stages = {
    name: 'A pump can be sold, and written off from where it stands',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP),
            states: [{ label: 'Sold', role: 'success' }],
            transitions: [
                { label: 'Sell', from: 'Available', to: 'Sold' },
                { label: 'Sell from check', from: 'In check', to: 'Sold' },
                { label: 'Sell from repair', from: 'In repair', to: 'Sold' },
                { label: 'Take the sale back', from: 'Sold', to: 'Available' },
                { label: 'Scrap', from: 'Available', to: 'Written off' },
                { label: 'Scrap from check', from: 'In check', to: 'Written off' },
                { label: 'Scrap from repair', from: 'In repair', to: 'Written off' },
                { label: 'Keep it after all', from: 'Written off', to: 'Available' },
            ],
        },
        // Another record whose button also sells the pump it names, and one that
        // moves it between two stages in which it can be booked: that has nothing.
        (0, three_in_one_setup_js_1.recordType)('Deals', [{ label: 'Name', type: 'text', required: true }]),
        (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.DEAL), 'Pump', (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP), false),
        {
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)(exports.DEAL),
            initial: 'Open',
            states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
            transitions: [
                { label: 'Hand it over', from: 'Open', to: 'Done' },
                { label: 'Look at it', from: 'Open', to: 'Done' },
            ],
        },
        moves(exports.DEAL, 'Hand it over', 'sell'),
        moves(exports.DEAL, 'Look at it', 'note_a_remark'),
        // A repair that finds nothing worth mending writes its own pump off.
        {
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.REPAIR),
            states: [{ label: 'Beyond repair', role: 'blocked' }],
            transitions: [
                { label: 'Give up', from: 'Pump is in', to: 'Beyond repair' },
                { label: 'Try again', from: 'Beyond repair', to: 'Pump is in' },
            ],
        },
        moves(proof_hire_stock_steps_js_1.REPAIR, 'Give up', 'scrap_from_repair'),
        {
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.CHECK),
            states: [{ label: 'Thrown away', role: 'blocked' }],
            transitions: [
                { label: 'Throw away', from: 'Being checked', to: 'Thrown away' },
            ],
        },
        moves(proof_hire_stock_steps_js_1.CHECK, 'Throw away', 'scrap_from_check'),
    ]),
};
/** Sold, like written off, stops bookings: a step into it takes the pump. */
const answer = (type, action, keeps) => ({
    entity: (0, proof_names_js_1.entity)(type),
    action,
    link: (0, proof_names_js_1.relation)(`${type}_pump`),
    keeps,
});
const older = {
    name: 'The older list of stages is taken off',
    draft: (authored) => (0, booking_rules_js_1.draftResourceBlock)((0, booking_rules_js_1.bookingRuleTargets)(authored), {
        kind: 'declareResourceBlock',
        resourceBlock: { action: 'retire', resourceEntity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP) },
    }),
};
const soldStops = {
    name: 'A pump that is sold cannot be booked',
    draft: (authored) => {
        const machine = authored.stateMachines.find((one) => one.entity.targetId === (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP));
        return (0, booking_rules_js_1.draftResourceBlock)((0, booking_rules_js_1.bookingRuleTargets)(authored), {
            kind: 'declareResourceBlock',
            resourceBlock: {
                action: 'declare',
                resourceEntity: (0, proof_names_js_1.entity)(proof_hire_stock_steps_js_1.PUMP),
                fieldId: (0, booking_rules_js_1.lifecycleStateField)(String(machine.machineId)),
                values: [
                    'in_check',
                    'in_repair',
                    'lost',
                    'written_off',
                    'on_its_way',
                    'sold',
                ].map((state) => `${proof_names_js_1.N}state.${proof_hire_stock_steps_js_1.PUMP}_${state}`),
                later: [`${proof_names_js_1.N}state.${proof_hire_stock_steps_js_1.PUMP}_in_repair`],
                // The repair keeps the scrap, so it still has it; the check does not.
                steps: [
                    answer(proof_hire_stock_steps_js_1.REPAIR, 'Give up', true),
                    answer(proof_hire_stock_steps_js_1.CHECK, 'Throw away', false),
                ],
            },
        });
    },
};
exports.SELL_STEPS = [
    ...proof_hire_stock_steps_js_1.CHECK_STEPS,
    exports.stages,
    older,
    soldStops,
];
exports.RULES = [
    { name: 'Sold only while free', draft: () => (0, exports.free)('Sell', 'sale') },
    {
        name: 'Written off only while free',
        draft: () => (0, exports.free)('Scrap', 'adjustment'),
    },
];
