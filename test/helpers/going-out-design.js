"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.alsoLetsGo = exports.GOING_STEPS = exports.STAGES = exports.paidRule = exports.UNPAID = void 0;
/**
 * GOING-OUT-1: a job that books a tent, whose company lets it go only when it
 * is paid, and an extra that goes when half of it is. The rules are the changes
 * Customize's own form sends. Jobs, tents and extras are words of these tests
 * only (rule 17). It starts nothing, so a unit test can read it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const guard_move_js_1 = require("../../packages/customization/src/guard-move.js");
const booking_slot_exchange_js_1 = require("../../packages/customization/src/booking-slot-exchange.js");
const bills_paid_form_js_1 = require("../../apps/web/src/bills-paid-form.js");
const money_asks_design_js_1 = require("./money-asks-design.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.UNPAID = (0, proof_names_js_1.field)(`${money_asks_design_js_1.JOB}_why_unpaid`);
/** The rule as the form posts it for the action of that name. */
const paidRule = (type, action, chosen = {}) => ({
    name: `${action} on ${type} waits for the money`,
    draft: (authored) => {
        const offer = (0, guard_move_js_1.guardMoveTargets)(authored).find((one) => one.entityId === (0, proof_names_js_1.entity)(type));
        const id = (label) => offer?.moves.find((move) => move.label === label)?.operationId ?? '';
        strict_1.default.ok(offer && id(action), `${action} on ${type} is not offered`);
        const requires = (0, bills_paid_form_js_1.billsPaidSubmission)(offer, {
            requires: 'billsPaid',
            share: chosen.share ?? '',
            ...(chosen.atOut === false ? {} : { atOut: 'yes' }),
            letThrough: id(chosen.through),
            reason: exports.UNPAID,
            ...Object.fromEntries((chosen.held ?? []).map((kind) => [bills_paid_form_js_1.HELD_TICK + kind, 'yes'])),
        });
        strict_1.default.ok(requires, 'the form offers no such rule');
        return { kind: 'guardMove', entity: (0, proof_names_js_1.entity)(type), action, requires };
    },
});
exports.paidRule = paidRule;
exports.STAGES = {
    name: 'The stages of a job and of an extra',
    draft: () => (0, three_in_one_setup_js_1.set)([
        {
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB),
            field: { label: 'Why unpaid', type: 'text' },
        },
        {
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB),
            initial: 'Draft',
            states: [
                'Draft',
                'Ready',
                'Let go',
                'Closed',
                'On site',
                'Settled',
            ].map((label) => ({ label })),
            transitions: [
                { label: 'Make ready', from: 'Draft', to: 'Ready' },
                { label: 'Take back', from: 'Ready', to: 'Draft' },
                { label: 'Let go unpaid', from: 'Draft', to: 'Let go' },
                { label: 'Ask again', from: 'Let go', to: 'Draft' },
                { label: 'Close', from: 'Ready', to: 'Closed' },
                { label: 'Go on site', from: 'Ready', to: 'On site' },
                { label: 'Send unpaid', from: 'Draft', to: 'On site' },
                { label: 'Settle', from: 'Draft', to: 'Settled' },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.EXTRA),
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Going' }, { label: 'Along' }],
            transitions: [
                { label: 'Go', from: 'Draft', to: 'Going' },
                { label: 'Back', from: 'Going', to: 'Draft' },
                { label: 'Take along', from: 'Draft', to: 'Along' },
            ],
        },
    ]),
};
/** An extra that leaves takes the tent of its job along. */
const TAKES_ALONG = {
    name: 'An extra takes the tent of its job along',
    draft: (authored) => {
        const out = authored.operations.find((one) => {
            const booking = one.booking;
            return (booking?.operation === 'start' && booking.ownerEntity === (0, proof_names_js_1.entity)(money_asks_design_js_1.JOB));
        });
        strict_1.default.ok(out, 'no hand-over of a tent');
        return {
            kind: 'addLinkedStep',
            entity: (0, proof_names_js_1.entity)(money_asks_design_js_1.EXTRA),
            action: 'Take along',
            link: (0, proof_names_js_1.relation)(`${money_asks_design_js_1.EXTRA}_job`),
            operation: out.operationId,
        };
    },
};
exports.GOING_STEPS = [
    ...money_asks_design_js_1.HIRE_STEPS,
    exports.STAGES,
    (0, exports.paidRule)(money_asks_design_js_1.JOB, 'Make ready', {
        through: 'Let go unpaid',
        held: [(0, proof_names_js_1.entity)(money_asks_design_js_1.HELD)],
    }),
    // The deposit held for a job is not ticked here.
    (0, exports.paidRule)(money_asks_design_js_1.JOB, 'Settle', { atOut: false }),
    {
        name: 'The tent of a job can be exchanged',
        draft: (authored) => {
            const offers = (0, booking_slot_exchange_js_1.slotExchangeTargets)(authored);
            return (0, booking_slot_exchange_js_1.draftSlotExchange)(offers, {
                action: 'allowExchange',
                slotId: offers.find((one) => one.slotId.includes(money_asks_design_js_1.JOB)).slotId,
            });
        },
    },
    (0, exports.paidRule)(money_asks_design_js_1.EXTRA, 'Go', { share: '50' }),
    TAKES_ALONG,
];
/**
 * An action that lets one go into a stage to which an everyday action leads
 * too. Customize refuses that in words, whichever comes last, so a design says
 * it here by hand: what is asked at the hand-over has to hold without the form.
 */
const alsoLetsGo = (type, action) => (authored) => {
    const move = authored.stateMachines
        .filter((one) => one.entity.targetId === (0, proof_names_js_1.entity)(type))
        .flatMap((one) => one.transitions)
        .find((one) => one.label === action);
    strict_1.default.ok(move, `${action} on ${type}`);
    move.conditions = [
        ...(move.conditions ?? []),
        { kind: 'billsPaid', otherwise: 'warn' },
    ];
};
exports.alsoLetsGo = alsoLetsGo;
