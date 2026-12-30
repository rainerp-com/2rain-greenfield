"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WHEN_THEN_STEPS = exports.BUTTON_STEPS = exports.RULE_STEPS = exports.RECORD_STEPS = exports.before = exports.rule = exports.JOB = exports.VISIT = exports.QUOTE = void 0;
/**
 * FACTS-OF-DATES-1: "When …, then …" in two trades. An office's quotes are for
 * a customer or for ourselves; a workshop's visits are for a job in the right
 * stage, or for none. Drafts only, by the functions of Customize's forms; test
 * cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const button_condition_draft_js_1 = require("../../packages/customization/src/button-condition-draft.js");
const document_generation_draft_js_1 = require("../../packages/customization/src/document-generation-draft.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.QUOTE = 'custom_quotes';
exports.VISIT = 'custom_visits';
exports.JOB = 'custom_works';
/** The lines a person picks from the two lists, by the words shown there. */
const picked = (lines, words) => {
    const fact = (0, index_js_1.factOfLines)(words.map((one) => {
        const line = lines.find(({ label }) => label === one);
        strict_1.default.ok(line, `${one} is not offered: ${lines.map((l) => l.label).join(' | ')}`);
        return line.value;
    }));
    strict_1.default.ok(fact, words.join(' + '));
    return fact;
};
/** One rule before a save, drafted as the form drafts it. */
const rule = (local, then, when = [], message) => ({
    name: `${local}: when ${when.join(' or ') || 'always'}, then ${then.join(' or ')}`,
    draft: (authored) => {
        const target = (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(authored)).validationTargets.find(({ entityId }) => entityId === (0, proof_names_js_1.entity)(local));
        const lines = (0, index_js_1.factLines)(target.facts, 'save');
        return (0, validation_draft_js_1.whenThenValidationDraft)(target, {
            rule: {
                ...(when.length ? { when: picked(lines, when) } : {}),
                then: picked(lines, then),
            },
            ...(message ? { message } : {}),
        });
    },
});
exports.rule = rule;
/** The same before an action, by its label. */
const before = (local, action, then, when = []) => ({
    name: `${action} on ${local} waits`,
    draft: (authored) => {
        const target = (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(authored)).guardMoves.find(({ entityId }) => entityId === (0, proof_names_js_1.entity)(local));
        const lines = (0, index_js_1.factLines)(target.facts, 'action');
        return {
            kind: 'guardMove',
            entity: (0, proof_names_js_1.entity)(local),
            action,
            requires: {
                kind: 'whenThen',
                ...(when.length ? { when: picked(lines, when) } : {}),
                then: picked(lines, then),
            },
        };
    },
});
exports.before = before;
const stages = (local, states, transitions) => ({
    name: `Stages of ${local}`,
    draft: () => ({
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(local),
        initial: states[0],
        states: states.map((label) => ({ label })),
        transitions,
    }),
});
exports.RECORD_STEPS = [
    {
        name: 'Quotes, visits and works',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Quotes', [
                { label: 'Name', type: 'text', required: true },
                { label: 'For', type: 'choice', options: ['Customer', 'Ourselves'] },
                { label: 'Reason', type: 'text' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.QUOTE), 'Customer', (0, proof_names_js_1.entity)('party'), false),
            (0, three_in_one_setup_js_1.recordType)('Works', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Checked', type: 'yesNo' },
            ]),
            (0, three_in_one_setup_js_1.recordType)('Visits', [
                { label: 'Name', type: 'text', required: true },
                {
                    label: 'Kind',
                    type: 'choice',
                    options: ['Repair', 'Advice', 'Test'],
                },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.VISIT), 'Work', (0, proof_names_js_1.entity)(exports.JOB), false),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.JOB), 'Quote', (0, proof_names_js_1.entity)(exports.QUOTE), false),
        ]),
    },
    stages(exports.JOB, ['Asked', 'Open', 'Done'], [
        { label: 'Agree', from: 'Asked', to: 'Open' },
        { label: 'Finish', from: 'Open', to: 'Done' },
    ]),
    stages(exports.QUOTE, ['Draft', 'Sent'], [{ label: 'Send', from: 'Draft', to: 'Sent' }]),
    stages(exports.VISIT, ['Planned', 'Gone'], [{ label: 'Go', from: 'Planned', to: 'Gone' }]),
];
exports.RULE_STEPS = [
    (0, exports.rule)(exports.QUOTE, ['“Customer” is filled in'], ['“For” is “Customer”']),
    (0, exports.rule)(exports.QUOTE, ['“Customer” is empty'], ['“For” is “Ourselves”']),
    (0, exports.rule)(exports.QUOTE, ['“Reason” is filled in'], ['“For” is “Ourselves”']),
    (0, exports.rule)(exports.VISIT, ['the record behind “Work” is in “Open”'], ['“Kind” is “Repair”', '“Kind” is “Test”']),
    (0, exports.before)(exports.QUOTE, 'Send', ['“For” is “Customer”', '“For” is “Ourselves”']),
    (0, exports.before)(exports.VISIT, 'Go', ['“Checked” is yes on the record behind “Work”'], ['“Work” is filled in']),
];
/** A button that makes a work of a quote, there only for a named customer. */
exports.BUTTON_STEPS = [
    {
        name: 'Make work',
        draft: (authored) => (0, document_generation_draft_js_1.draftDocumentGenerationFromInput)((0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(authored)), {
            kind: 'declareDocumentGeneration',
            label: 'Make work',
            raiseFrom: (0, proof_names_js_1.entity)(exports.QUOTE),
            creates: (0, proof_names_js_1.entity)(exports.JOB),
            backLink: (0, proof_names_js_1.relation)(`${exports.JOB}_quote`),
            copy: [{ from: (0, proof_names_js_1.field)(`${exports.QUOTE}_name`), to: (0, proof_names_js_1.field)(`${exports.JOB}_name`) }],
            repeat: 'eachPress',
        }),
    },
    {
        name: 'Make work is there only for a customer who is named',
        draft: (authored) => {
            const buttons = (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(authored)).conditionButtons;
            const [button] = buttons;
            const lines = (0, index_js_1.factLines)(button.facts, 'action');
            return (0, button_condition_draft_js_1.draftButtonCondition)(buttons, {
                button: button.button,
                facts: [
                    picked(lines, ['“For” is “Customer”']),
                    picked(lines, ['“Customer” is filled in']),
                ],
            });
        },
    },
];
exports.WHEN_THEN_STEPS = [
    ...exports.RECORD_STEPS,
    ...exports.RULE_STEPS,
    ...exports.BUTTON_STEPS,
];
