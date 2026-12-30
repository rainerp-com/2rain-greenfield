"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.tripSteps = exports.BY_WISH = exports.BY_ERRAND = exports.tripRules = exports.TRIP_BEFORE = exports.FIXED = exports.CHARGE = exports.GIVEN = exports.BILL = exports.BACK = exports.NOTE = exports.WISH = exports.REQUEST = exports.ERRAND = exports.TRIP = void 0;
/**
 * LAST-RULES-1: a company nobody has heard of. It leads expeditions; what an
 * expedition needs is written down as errands, some of them are asked of
 * suppliers as wishes on a request, and the client is billed for the errands.
 * Every type is made here by the forms of Customize; no code knows a word of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const ready_to_bill_draft_js_1 = require("../../packages/customization/src/ready-to-bill-draft.js");
const lines_move_change_js_1 = require("./lines-move-change.js");
const proof_names_js_1 = require("./proof-names.js");
const stage_bills_steps_js_1 = require("./stage-bills-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.TRIP = 'custom_expeditions';
/** The first list of a type is its lines, whatever its owner calls it. */
exports.ERRAND = `${exports.TRIP}_lines`;
exports.REQUEST = 'custom_requests';
exports.WISH = `${exports.REQUEST}_lines`;
exports.NOTE = 'custom_outfitter_notes';
exports.BACK = 'custom_outfitter_credits';
exports.BILL = 'custom_client_bills';
exports.GIVEN = 'custom_client_credits';
exports.CHARGE = 'Charge errands';
exports.FIXED = `${proof_names_js_1.N}option.${exports.ERRAND}_sort_fixed_sum`;
const named = { label: 'Name', type: 'text', required: true };
const money = (label) => ({
    label,
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
});
const counted = [
    { label: 'Count', type: 'decimal', scale: 3 },
    { label: 'Measure', type: 'text' },
];
const stages = (type, labels, moves) => ({
    kind: 'declareLifecycle',
    entity: (0, proof_names_js_1.entity)(type),
    initial: labels[0][0],
    states: labels.map(([label, role]) => ({ label, ...(role && { role }) })),
    transitions: moves.map(([label, from, to]) => ({ label, from, to })),
});
/** A supplier's paper whose lines cost an expedition and name something. */
const paper = (type, label, side, more) => ({
    name: label,
    draft: () => {
        const patches = [
            ...(0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(type), label, (0, proof_names_js_1.entity)('party'), side === 'debit' ? 'ON' : 'OC', side, 'payable', ...(side === 'credit'
                ? ['northstar.ledger:role.expense']
                : [])),
        ];
        const posting = patches.pop();
        return (0, three_in_one_setup_js_1.set)([
            ...patches,
            ...counted.map((one) => ({
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(`${type}_lines`),
                field: one,
            })),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${type}_lines`), 'Expedition', (0, proof_names_js_1.entity)(exports.TRIP), false),
            ...more.map(([name, target]) => (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(`${type}_lines`), name, (0, proof_names_js_1.entity)(target), false)),
            { ...posting, costObjectLink: (0, proof_names_js_1.relation)(`${type}_lines_expedition`) },
        ]);
    },
});
exports.TRIP_BEFORE = [
    {
        name: 'Expeditions and their errands',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Expeditions', [
                named,
                { label: 'Currency', type: 'currency', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.TRIP), 'Client', (0, proof_names_js_1.entity)('party')),
            { kind: 'declareJournalCostObject', entityId: (0, proof_names_js_1.entity)(exports.TRIP) },
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.TRIP),
                label: 'Errands',
                fields: [
                    { label: 'Errand', type: 'text', required: true },
                    {
                        label: 'Sort',
                        type: 'choice',
                        options: ['Plain', 'Fixed sum'],
                    },
                    money('Guessed'),
                    money('Turned out'),
                    money('Charged'),
                ],
            },
            stages(exports.TRIP, [
                ['Under way', 'inProgress'],
                ['Home', 'success'],
            ], [
                ['Come home', 'Under way', 'Home'],
                ['Go again', 'Home', 'Under way'],
            ]),
        ]),
    },
    {
        name: 'Requests and their wishes',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Requests', [
                named,
                { label: 'Currency', type: 'currency', required: true },
            ]),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.REQUEST),
                label: 'Wishes',
                fields: [
                    { label: 'Wish', type: 'text', required: true },
                    ...counted,
                    { label: 'Worth', type: 'decimal', scale: 2 },
                ],
            },
            stages(exports.REQUEST, [
                ['Sent', 'inProgress'],
                ['Ended', 'success'],
            ], [
                ['End', 'Sent', 'Ended'],
                ['Send again', 'Ended', 'Sent'],
            ]),
        ]),
    },
    {
        name: 'Which wish is for which errand',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WISH), 'For the trip', (0, proof_names_js_1.entity)(exports.TRIP), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.WISH), 'For the errand', (0, proof_names_js_1.entity)(exports.ERRAND), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.ERRAND), 'Asked for as', (0, proof_names_js_1.entity)(exports.WISH), false),
        ]),
    },
    paper(exports.NOTE, 'Outfitter notes', 'debit', [['Wish', exports.WISH]]),
    paper(exports.BACK, 'Outfitter credits', 'credit', [['Note line', `${exports.NOTE}_lines`]]),
    {
        name: 'Client bills',
        draft: () => (0, three_in_one_setup_js_1.set)((0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.BILL), 'Client bills', (0, proof_names_js_1.entity)('party'), 'CB')),
    },
    {
        name: 'What is wished for a trip counts until its note comes',
        draft: () => ({
            kind: 'declareOrderedCost',
            entity: (0, proof_names_js_1.entity)(exports.TRIP),
            link: (0, proof_names_js_1.relation)(`${exports.WISH}_for_the_trip`),
            amountField: (0, proof_names_js_1.field)(`${exports.WISH}_worth`),
            stages: [`${proof_names_js_1.N}state.${exports.REQUEST}_sent`],
            quantityField: (0, proof_names_js_1.field)(`${exports.WISH}_count`),
            unitField: (0, proof_names_js_1.field)(`${exports.WISH}_measure`),
            billedQuantities: [
                (0, proof_names_js_1.field)(`${exports.NOTE}_lines_count`),
                (0, proof_names_js_1.field)(`${exports.BACK}_lines_count`),
            ],
            billedUnits: [
                (0, proof_names_js_1.field)(`${exports.NOTE}_lines_measure`),
                (0, proof_names_js_1.field)(`${exports.BACK}_lines_measure`),
            ],
        }),
    },
    {
        name: 'Errands are billed to the client',
        draft: (authored) => {
            const offers = (0, index_js_1.lineBillingTargets)(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(exports.TRIP) &&
                one.document === (0, proof_names_js_1.entity)(exports.BILL) &&
                one.amount === (0, proof_names_js_1.field)(`${exports.ERRAND}_charged`));
            strict_1.default.ok(offers.length, 'no way to bill an errand');
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), exports.CHARGE)
                .member;
        },
    },
];
/** What the lines are: the figure of a person, and with it the supplier's. */
const tripRules = (by) => ({
    marks: { fieldId: (0, proof_names_js_1.field)(`${exports.ERRAND}_sort`), agreed: [exports.FIXED] },
    difference: {
        expectedFieldId: (0, proof_names_js_1.field)(`${exports.ERRAND}_guessed`),
        actualFieldId: (0, proof_names_js_1.field)(`${exports.ERRAND}_turned_out`),
        ...(by && { bought: { relationId: (0, proof_names_js_1.relation)(by) } }),
        percent: '20',
    },
});
exports.tripRules = tripRules;
exports.BY_ERRAND = `${exports.ERRAND}_asked_for_as`;
exports.BY_WISH = `${exports.WISH}_for_the_errand`;
const tripSteps = (by) => [
    ...exports.TRIP_BEFORE,
    (0, stage_bills_steps_js_1.rulesOf)(exports.CHARGE, (0, exports.tripRules)(by)),
    {
        name: 'What a client gets back, line by line',
        draft: (authored) => {
            const made = (0, index_js_1.draftSettlement)(authored, 'Client credits', {
                target: (0, proof_names_js_1.entity)(exports.BILL),
                applicationLabel: 'Client credit uses',
                prefix: 'CC',
                creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
            });
            strict_1.default.ok(made, 'the form refused these choices');
            return made;
        },
    },
    {
        name: 'A trip that is home is ready to bill',
        draft: (authored) => {
            const buttons = (0, ready_to_bill_draft_js_1.readyButtons)(authored);
            return (0, ready_to_bill_draft_js_1.draftReadyStages)(buttons, {
                button: buttons.find(({ label }) => label === exports.CHARGE).button,
                states: [`${proof_names_js_1.N}state.${exports.TRIP}_home`],
            });
        },
    },
    (0, stage_bills_steps_js_1.whenReached)(exports.TRIP, 'Come home'),
    {
        name: 'Errands go to another trip under way',
        draft: (authored) => (0, lines_move_change_js_1.moveChange)(authored, (0, proof_names_js_1.entity)(exports.TRIP), (0, proof_names_js_1.relation)(`${exports.ERRAND}_parent`), [
            'under_way',
        ]),
    },
];
exports.tripSteps = tripSteps;
