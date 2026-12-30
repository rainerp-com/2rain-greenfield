"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.aheadBy = exports.AHEAD_FIELD = exports.HOURS = exports.readyWhen = exports.TRADES = exports.TASK = exports.BILL = exports.SECTION = exports.ORDER = void 0;
/**
 * SMALL-GAPS-275: what is done and not billed, in two trades. An installer
 * bills the lines of an Order whole; a fabricator bills the lines of a Section
 * in shares. And an Order says when its hours run ahead of its tasks: the
 * share is the company's own. Test words only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/customization/src/index.js");
const index_js_2 = require("../../packages/canonical-model/src/index.js");
const presentation_revision_js_1 = require("../../packages/customization/src/presentation-revision.js");
const linked_document_draft_js_1 = require("../../packages/customization/src/linked-document-draft.js");
const ready_to_bill_draft_js_1 = require("../../packages/customization/src/ready-to-bill-draft.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.ORDER = 'custom_orders';
exports.SECTION = 'custom_sections';
exports.BILL = 'custom_bill';
exports.TASK = `${exports.ORDER}_tasks`;
const name = { label: 'Name', type: 'text', required: true };
const stored = { kind: 'stored', fieldLabel: 'Currency' };
const work = (label, type) => [
    (0, three_in_one_setup_js_1.recordType)(label, [
        name,
        { label: 'Currency', type: 'currency', required: true },
    ]),
    (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(type), 'Customer', (0, proof_names_js_1.entity)('party')),
    {
        kind: 'addLineTable',
        entity: (0, proof_names_js_1.entity)(type),
        label: 'Work',
        fields: [
            { label: 'What', type: 'text' },
            { label: 'Agreed', type: 'money', currency: stored, required: true },
        ],
    },
    {
        kind: 'declareLifecycle',
        entity: (0, proof_names_js_1.entity)(type),
        initial: 'Planned',
        // No stage carries a mark: which one is done, only its owner says.
        states: ['Planned', 'In work', 'Done', 'Closed'].map((one) => ({
            label: one,
        })),
        transitions: [
            ['Start', 'Planned', 'In work'],
            ['Finish', 'In work', 'Done'],
            ['Work again', 'Done', 'In work'],
            ['Close', 'Done', 'Closed'],
        ].map(([action, from, to]) => ({ label: action, from, to })),
    },
    {
        kind: 'extendLifecycle',
        entity: (0, proof_names_js_1.entity)(type),
        states: [],
        transitions: [],
        editableIn: ['Planned', 'In work', 'Done'],
    },
];
exports.TRADES = [
    {
        name: 'Orders and sections',
        draft: () => (0, three_in_one_setup_js_1.set)([...work('Orders', exports.ORDER), ...work('Sections', exports.SECTION)]),
    },
    {
        name: 'Bills',
        draft: () => (0, three_in_one_setup_js_1.set)((0, linked_document_draft_js_1.openDocument)((0, proof_names_js_1.entity)(exports.BILL), 'Bill', (0, proof_names_js_1.entity)('party'), 'B')),
    },
    ...[
        ['Bill the work', exports.ORDER, index_js_1.lineBillingTargets],
        ['Bill up to', exports.SECTION, index_js_1.shareBillingTargets],
    ].map(([label, type, targets]) => ({
        name: label,
        draft: (authored) => {
            const offers = targets(authored).filter((one) => one.source === (0, proof_names_js_1.entity)(type) && one.document === (0, proof_names_js_1.entity)(exports.BILL));
            strict_1.default.equal(offers.length, 1, `one way to bill ${type}`);
            return (0, index_js_1.draftLineBilling)(offers, (0, index_js_1.lineBillingKey)(offers[0]), label).member;
        },
    })),
];
/** As the form sends it: a button, and the ticked stages by their labels. */
const readyWhen = (type, ...labels) => ({
    name: `${type} is ready to bill when it is ${labels.join(' or ')}`,
    draft: (authored) => {
        const buttons = (0, ready_to_bill_draft_js_1.readyButtons)(authored);
        const button = buttons.find((one) => one.source === (0, proof_names_js_1.entity)(type));
        return (0, ready_to_bill_draft_js_1.draftReadyStages)(buttons, {
            button: button.button,
            states: labels.map((label) => button.stages.find((one) => one.label === label).id),
        });
    },
});
exports.readyWhen = readyWhen;
const value = (label) => ({ kind: 'value', label });
const literal = (amount) => ({ kind: 'decimalLiteral', value: amount });
const math = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const add = (type, one) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: (0, proof_names_js_1.entity)(type),
    value: one,
});
const total = (label, more) => add(exports.ORDER, {
    kind: 'total',
    label,
    relationId: (0, proof_names_js_1.relation)(`${exports.TASK}_parent`),
    ...more,
});
const share = (label, over, under) => add(exports.ORDER, {
    kind: 'derivedTotal',
    label,
    scale: 2,
    expression: math('multiply', {
        kind: 'arithmetic',
        operator: 'divide',
        left: value(over),
        right: value(under),
        scale: 4,
    }, literal('100')),
});
/** Hours used of the hours planned, tasks done of all tasks, and by how much
 * the first runs ahead: worked out by the forms for totals. */
exports.HOURS = [
    {
        name: 'Tasks of an order, with their planned hours',
        draft: () => ({
            kind: 'addLineTable',
            entity: (0, proof_names_js_1.entity)(exports.ORDER),
            label: 'Tasks',
            fields: [
                { label: 'Task', type: 'text', required: true },
                { label: 'Planned', type: 'decimal', scale: 2, required: true },
                { label: 'Finished', type: 'yesNo' },
            ],
        }),
    },
    {
        name: 'People clock in on an order',
        draft: (authored) => (0, index_js_1.timeEntriesChange)(authored, { entityId: (0, proof_names_js_1.entity)(exports.ORDER) }),
    },
    {
        name: 'How far an order is',
        draft: () => (0, three_in_one_setup_js_1.set)([
            add(exports.ORDER, {
                kind: 'total',
                label: 'Hours used',
                source: { kind: 'timeEntries' },
                operator: 'sum',
                scale: 2,
            }),
            total('Hours planned', {
                operator: 'sum',
                aggregandFieldId: (0, proof_names_js_1.field)(`${exports.TASK}_planned`),
            }),
            total('Tasks', { operator: 'count' }),
            total('Tasks done', {
                operator: 'count',
                where: [
                    {
                        fieldId: (0, proof_names_js_1.field)(`${exports.TASK}_finished`),
                        operator: 'equal',
                        value: 'true',
                    },
                ],
            }),
            share('Percent of hours', 'Hours used', 'Hours planned'),
            share('Percent of tasks', 'Tasks done', 'Tasks'),
            add(exports.ORDER, {
                kind: 'derivedTotal',
                label: 'Hours ahead',
                scale: 2,
                expression: math('subtract', value('Percent of hours'), value('Percent of tasks')),
                showOn: ['page', 'list'],
            }),
        ]),
    },
];
exports.AHEAD_FIELD = `${proof_names_js_1.N}field.${exports.ORDER}_hours_ahead`;
/** The form's rule: more than so many percent points ahead, the share this
 * company sets. */
const aheadBy = (points) => ({
    name: `Hours run ahead by more than ${points} points`,
    draft: (authored) => (0, presentation_revision_js_1.presentationMember)((0, presentation_revision_js_1.presentationTargets)((0, index_js_2.normalizeApplicationPackage)(authored)), {
        kind: 'addPresentationRevision',
        surface: `${proof_names_js_1.N}surface.${exports.ORDER}_list`,
        tones: [
            {
                target: 'row',
                fieldId: exports.AHEAD_FIELD,
                operator: 'greaterThan',
                compareTo: { value: points },
                tone: 'attention',
                reason: 'Hours run ahead of the work',
            },
        ],
    }),
});
exports.aheadBy = aheadBy;
