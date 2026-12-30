"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.JOINED_STEPS = exports.BILL = exports.STEP = exports.BENCH = exports.WISH_PRICE = exports.WISH = void 0;
/**
 * LAST-RULES-1: a workshop for puppets, by the forms of Customize alone. A wish
 * (what a customer agrees to pay for) has a price of its own; its steps are
 * typed once, on a bench that names the wish, and each step names it too. Once
 * the wish is agreed, “Move chosen lines” takes its steps to a bench that is
 * open already. No code knows a word of it, and nothing here is new.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const line_move_draft_js_1 = require("../../packages/customization/src/line-move-draft.js");
const customize_line_move_form_js_1 = require("../../apps/web/src/customize-line-move-form.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.WISH = 'custom_puppet_wishes';
exports.WISH_PRICE = `${exports.WISH}_lines`;
exports.BENCH = 'custom_benches';
exports.STEP = `${exports.BENCH}_lines`;
exports.BILL = 'custom_puppet_bills';
const named = { label: 'Name', type: 'text', required: true };
const stages = (type, labels, moves, editableIn) => [
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(type),
        initial: labels[0][0],
        states: labels.map(([label, role]) => ({ label, ...(role && { role }) })),
        transitions: moves.map(([label, from, to]) => ({ label, from, to })),
    },
    {
        kind: 'extendLifecycle',
        entity: (0, proof_names_js_1.entity)(type),
        states: [],
        transitions: [],
        editableIn,
    },
];
const total = (label, of) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(exports.WISH),
    value: {
        kind: 'total',
        label,
        relationId: (0, proof_names_js_1.relation)(`${exports.STEP}_for_the_wish`),
        operator: 'sum',
        aggregandFieldId: of,
        showOn: ['page'],
    },
});
const waits = (type, action, requires) => ({
    name: `${action} waits`,
    draft: () => ({
        kind: 'guardMove',
        entity: (0, proof_names_js_1.entity)(type),
        action,
        requires,
    }),
});
const stateOf = (type, one) => `${proof_names_js_1.N}state.${type}_${one.toLowerCase().replaceAll(' ', '_')}`;
exports.JOINED_STEPS = [
    {
        name: 'Wishes with a price of their own',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Puppet wishes', [
                named,
                { label: 'Currency', type: 'currency', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WISH), 'Customer', (0, proof_names_js_1.entity)('party')),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.WISH),
                label: 'Price',
                fields: [
                    { label: 'What', type: 'text' },
                    {
                        label: 'Agreed',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Currency' },
                        required: true,
                    },
                ],
            },
            ...stages(exports.WISH, [
                ['Asked', 'attention'],
                ['Agreed', 'success'],
                ['In hand', 'inProgress'],
                ['Refused', 'blocked'],
            ], [
                ['Agree', 'Asked', 'Agreed'],
                ['Refuse', 'Asked', 'Refused'],
                ['Take in hand', 'Agreed', 'In hand'],
            ], ['Asked', 'Agreed']),
        ]),
    },
    {
        name: 'Benches and their steps',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Benches', [named]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.BENCH), 'Customer', (0, proof_names_js_1.entity)('party')),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.BENCH), 'Wish', (0, proof_names_js_1.entity)(exports.WISH), false),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.BENCH),
                label: 'Steps',
                fields: [
                    { label: 'Step', type: 'text', required: true },
                    { label: 'Planned', type: 'decimal', scale: 2, required: true },
                ],
            },
            ...stages(exports.BENCH, [
                ['Waiting', 'attention'],
                ['Open', 'inProgress'],
                ['Joined', 'success'],
            ], [
                ['Open the bench', 'Waiting', 'Open'],
                ['Close as joined', 'Open', 'Joined'],
                ['Open it again', 'Joined', 'Open'],
            ], ['Waiting', 'Open']),
        ]),
    },
    {
        name: 'Each step names its wish',
        draft: () => (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.STEP), 'For the wish', (0, proof_names_js_1.entity)(exports.WISH), false),
    },
    {
        name: 'People clock in on a step',
        draft: (authored) => (0, index_js_1.timeEntriesChange)(authored, { entityId: (0, proof_names_js_1.entity)(exports.STEP) }),
    },
    {
        name: 'A bench shows the hours of its steps',
        draft: (authored) => (0, index_js_1.draftLineHours)((0, index_js_1.clockedLines)(authored).find((one) => one.entityId === (0, proof_names_js_1.entity)(exports.STEP)), 'Hours so far', { showOn: ['page'] }),
    },
    {
        name: 'A wish shows its hours: planned, used and left',
        draft: (authored) => (0, three_in_one_setup_js_1.set)([
            total('Hours planned', (0, proof_names_js_1.field)(`${exports.STEP}_planned`)),
            total('Hours used', (0, index_js_1.clockedLines)(authored).find((one) => one.entityId === (0, proof_names_js_1.entity)(exports.STEP)).hoursFieldId),
        ]),
    },
    {
        name: 'What is left',
        draft: () => ({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(exports.WISH),
            value: {
                kind: 'derivedTotal',
                label: 'Hours left',
                expression: {
                    kind: 'arithmetic',
                    operator: 'subtract',
                    left: { kind: 'value', label: 'Hours planned' },
                    right: { kind: 'value', label: 'Hours used' },
                },
                scale: 2,
                showOn: ['page'],
            },
        }),
    },
    waits(exports.BENCH, 'Open the bench', {
        kind: 'linkedIn',
        link: (0, proof_names_js_1.relation)(`${exports.BENCH}_wish`),
        states: ['Agreed', 'In hand'],
    }),
    waits(exports.WISH, 'Take in hand', {
        kind: 'linkedHereIn',
        link: (0, proof_names_js_1.relation)(`${exports.BENCH}_wish`),
        states: ['Joined'],
    }),
    // The emptied bench is closed, then its wish is taken in hand, and only then
    // it can be billed. No action leads back out of there, and the bench opens
    // again only before it: so nothing is taken back once it can be billed.
    waits(exports.BENCH, 'Open it again', {
        kind: 'linkedIn',
        link: (0, proof_names_js_1.relation)(`${exports.BENCH}_wish`),
        states: ['Agreed'],
    }),
    {
        name: 'Puppet bills',
        draft: () => (0, three_in_one_setup_js_1.set)((0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.BILL), 'Puppet bills', (0, proof_names_js_1.entity)('party'), 'PB')),
    },
    {
        name: 'A wish in hand is billed at its own price',
        draft: (authored) => {
            const offers = (0, index_js_1.shareBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.WISH) &&
                one.document === (0, proof_names_js_1.entity)(exports.BILL) &&
                !one.share?.deposit);
            strict_1.default.equal(offers.length, 1);
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), 'Bill the wish', {}, undefined, [stateOf(exports.WISH, 'In hand')]).member;
        },
    },
    {
        name: 'Chosen steps go to another open bench',
        draft: (authored) => {
            const targets = (0, line_move_draft_js_1.lineMoveTargets)((0, three_in_one_setup_js_1.normalized)(authored));
            const steps = targets.find((one) => one.entity === (0, proof_names_js_1.entity)(exports.BENCH));
            strict_1.default.ok(steps, 'the form is not offered');
            // As the form sends it: only while both are Open.
            return (0, line_move_draft_js_1.draftLineMove)(targets, 'Join an open bench', (0, customize_line_move_form_js_1.lineMoveSubmission)({
                moveLines: steps.lines,
                [`moveIn:${stateOf(exports.BENCH, 'Open')}`]: '1',
            }));
        },
    },
];
