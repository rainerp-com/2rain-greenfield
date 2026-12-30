"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.TAX_STEPS = exports.LIMIT_STEPS = exports.OUR_OWN = exports.AFTER_INSPECTION = exports.INSPECTION = exports.VISIT = void 0;
/**
 * STAGE-BILLS-1: the repair shop of `stage-bills-steps.ts` with the rules that
 * read what a job is worth: a credit limit of its customer, and an action that
 * waits until everything taken is billed. And the same shop with sales tax.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const document_tax_js_1 = require("../../packages/customization/src/apply/document-tax.js");
const ready_to_bill_draft_js_1 = require("../../packages/customization/src/ready-to-bill-draft.js");
const lost_unit_design_js_1 = require("./lost-unit-design.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
const stage_bills_steps_js_1 = require("./stage-bills-steps.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.VISIT = 'custom_visits';
exports.INSPECTION = 'custom_inspections';
exports.AFTER_INSPECTION = `${proof_names_js_1.N}option.${proof_jobs_js_1.PART_LINE}_billed_after_the_inspection`;
exports.OUR_OWN = `${proof_names_js_1.N}option.${proof_jobs_js_1.PART_LINE}_billed_our_own`;
const waits = (action, requires) => ({
    name: `${action} waits`,
    draft: () => ({
        kind: 'guardMove',
        entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
        action,
        requires,
    }),
});
const LIMIT = waits('Open', {
    kind: 'creditLimit',
    customer: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_customer`),
    limit: (0, proof_names_js_1.field)('party_credit_limit'),
    amount: {
        field: (0, proof_names_js_1.field)(`${proof2_repair_stock_steps_js_1.COST}_sold_at`),
        lines: (0, proof_names_js_1.relation)(`${proof2_repair_stock_steps_js_1.COST}_parent`),
    },
    agreed: ['Open', 'Completed'],
});
const onVisit = (0, lost_unit_design_js_1.doesOn)((0, proof_names_js_1.entity)(exports.VISIT));
exports.LIMIT_STEPS = [
    ...stage_bills_steps_js_1.SHOP,
    {
        name: 'A completed job is filed',
        draft: () => ({
            kind: 'extendLifecycle',
            entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB),
            states: [{ label: 'Filed', role: 'success' }],
            transitions: [{ label: 'File', from: 'Completed', to: 'Filed' }],
        }),
    },
    waits('File', { kind: 'partsBilled' }),
    LIMIT,
    {
        name: 'A job is inspected, and a part may wait for it',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Inspections', [
                { label: 'Name', type: 'text', required: true },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(proof_jobs_js_1.JOB), 'Inspection', (0, proof_names_js_1.entity)(exports.INSPECTION), false),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.INSPECTION),
                initial: 'Open',
                states: [{ label: 'Open' }, { label: 'Done', role: 'success' }],
                transitions: [{ label: 'Finish', from: 'Open', to: 'Done' }],
            },
            {
                kind: 'addField',
                entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.PART_LINE),
                field: {
                    label: 'Billed',
                    type: 'choice',
                    options: ['Ordinary', 'After the inspection', 'Our own'],
                },
            },
        ]),
    },
    (0, stage_bills_steps_js_1.rulesOf)('Bill what was taken', {
        marks: {
            fieldId: (0, proof_names_js_1.field)(`${proof_jobs_js_1.PART_LINE}_billed`),
            never: [exports.OUR_OWN],
            waits: [
                {
                    optionId: exports.AFTER_INSPECTION,
                    until: {
                        kind: 'linked',
                        relationId: (0, proof_names_js_1.relation)(`${proof_jobs_js_1.JOB}_inspection`),
                        stateIds: [`${proof_names_js_1.N}state.${exports.INSPECTION}_done`],
                    },
                },
            ],
        },
    }),
    {
        name: 'A visit belongs to a job',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Visits', [{ label: 'Name', type: 'text', required: true }]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.VISIT), 'Job', (0, proof_names_js_1.entity)(proof_jobs_js_1.JOB)),
            {
                kind: 'declareLifecycle',
                entity: (0, proof_names_js_1.entity)(exports.VISIT),
                initial: 'Planned',
                states: [{ label: 'Planned' }, { label: 'Done', role: 'success' }],
                transitions: [
                    { label: 'Finish visit', from: 'Planned', to: 'Done' },
                    { label: 'Undo finish visit', from: 'Done', to: 'Planned' },
                ],
            },
        ]),
    },
    onVisit('Finish visit', 'Bill costs'),
    onVisit('Undo finish visit', 'Take back Finish visit'),
    {
        name: 'A closed job is ready to bill',
        draft: (authored) => {
            const buttons = (0, ready_to_bill_draft_js_1.readyButtons)(authored);
            const button = buttons.find(({ label }) => label === 'Bill what was taken');
            return (0, ready_to_bill_draft_js_1.draftReadyStages)(buttons, {
                button: button.button,
                states: [`${proof_names_js_1.N}state.${proof_jobs_js_1.JOB}_closed`],
            });
        },
    },
];
exports.TAX_STEPS = [
    ...stage_bills_steps_js_1.SHOP,
    {
        name: 'Sales tax on job invoices and credit notes',
        draft: (authored) => {
            const makers = (0, document_tax_js_1.documentTaxLineMakers)(authored, (0, proof_names_js_1.entity)(proof_jobs_js_1.BILL));
            const costs = makers.find(({ label }) => /Bill costs/u.test(label));
            strict_1.default.ok(costs, makers.map(({ label }) => label).join(' | '));
            return (0, three_in_one_setup_js_1.set)([
                {
                    kind: 'declareDocumentTax',
                    schemaVersion: 'v6',
                    entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.BILL),
                    lineCodes: [{ maker: costs.maker, code: 'ZERO' }],
                },
                {
                    kind: 'declareDocumentTax',
                    schemaVersion: 'v6',
                    entity: (0, proof_names_js_1.entity)(proof_jobs_js_1.CREDIT),
                },
            ]);
        },
    },
];
