"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-276, START-UNDO-1 beside LOST-UNIT-2: an action may add a line to the
 * record it is pressed on. The undo of a press takes back records, not that
 * line, and the next press would add it a second time: so an action that adds
 * one has no undo, and a change that gives an action with an undo such a step
 * is refused by the compiler.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const press_undo_draft_js_1 = require("../../packages/customization/src/press-undo-draft.js");
const document_generation_js_1 = require("../../packages/canonical-model/src/document-generation.js");
const lost_unit_design_js_1 = require("../helpers/lost-unit-design.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const N = 'northstar.app:';
const ORDER = three_in_one_setup_js_1.TYPES.rental;
const VISIT = 'custom_visit_notes';
const PLAN = `${N}operation.${ORDER}_visit_notes_generate`;
const BEGIN = `${N}operation.${ORDER}_action_begin`;
/** "Begin" on an order plans a visit, and leads back. */
const begins = [
    {
        name: 'Begin plans a visit',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Visit notes', [
                { label: 'Name', type: 'text', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, three_in_one_setup_js_1.entity)(VISIT), 'Order', (0, three_in_one_setup_js_1.entity)(ORDER), false),
            {
                kind: 'declareLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)(VISIT),
                initial: 'Planned',
                states: [{ label: 'Planned' }, { label: 'Dropped', role: 'blocked' }],
                transitions: [
                    { label: 'Drop', from: 'Planned', to: 'Dropped', cancels: true },
                ],
            },
            {
                kind: 'extendLifecycle',
                entity: (0, three_in_one_setup_js_1.entity)(ORDER),
                states: [{ label: 'Begun', role: 'inProgress' }],
                transitions: [
                    { label: 'Begin', from: 'Agreed', to: 'Begun' },
                    { label: 'Step back', from: 'Begun', to: 'Agreed' },
                ],
            },
            {
                kind: 'declareDocumentGeneration',
                schemaVersion: 'v6',
                label: 'Plan a visit',
                source: (0, three_in_one_setup_js_1.entity)(ORDER),
                target: {
                    kind: 'create',
                    entity: (0, three_in_one_setup_js_1.entity)(VISIT),
                    backLink: (0, three_in_one_setup_js_1.relation)(`${VISIT}_order`),
                    header: [
                        { from: (0, three_in_one_setup_js_1.field)(`${ORDER}_name`), to: (0, three_in_one_setup_js_1.field)(`${VISIT}_name`) },
                    ],
                    repeat: 'once',
                },
            },
        ]),
    },
    {
        name: 'Begin: plan a visit',
        draft: () => ({
            kind: 'addLinkedStep',
            entity: (0, three_in_one_setup_js_1.entity)(ORDER),
            action: 'Begin',
            operation: PLAN,
        }),
    },
];
const undo = {
    name: 'The undo of Begin',
    draft: (authored) => (0, press_undo_draft_js_1.draftPressUndo)((0, press_undo_draft_js_1.pressUndoTargets)(authored), 'Undo this start', {
        press: BEGIN,
    }),
};
const adds = (0, lost_unit_design_js_1.does)('Begin', 'Add a line to Losses, charged at Replacement price');
const company = [...lost_unit_design_js_1.LOST_BASE, ...lost_unit_design_js_1.lossSetup, ...begins];
/** The presses that can have an undo, and why a declared one does not hold. */
const asked = (steps) => {
    const { authored } = (0, three_in_one_setup_js_1.composeSteps)(steps);
    return {
        offered: (0, press_undo_draft_js_1.pressUndoTargets)(authored).map(({ press }) => press),
        problems: (0, document_generation_js_1.documentGenerationProblems)((0, three_in_one_setup_js_1.normalized)(authored)),
    };
};
(0, node_test_1.default)('an action that only makes records has an undo', () => {
    const { offered, problems } = asked([...company, undo]);
    strict_1.default.ok(offered.includes(BEGIN), 'the undo is not offered');
    strict_1.default.deepEqual(problems, []);
});
(0, node_test_1.default)('with a line added to its own record it has none, and one that was there stops the change before it goes live', () => {
    const { offered, problems } = asked([...company, undo, adds]);
    strict_1.default.ok(!offered.includes(BEGIN), 'it is offered');
    strict_1.default.match(JSON.stringify(problems), /“Begin” does more than make records: “.+” cannot be taken back with them/u);
});
