"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.VISIT_CONTRACT = exports.DATE_STEPS = exports.ALLOWANCE = exports.VISIT_LINES = exports.CONTRACT = exports.VISIT = exports.HIRE_SLOT = exports.HIRE = void 0;
/**
 * FACTS-OF-DATES-1: the designs of the date half. A generator on hire with an
 * allowance of hours worked out of the time it was really out; and a workshop
 * that services machines under a contract, whose visits count from dates of
 * the visit, of its contract and, on its lines, of the visit itself. Drafts
 * only, by the functions of Customize's forms; test cases only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const booked_time_draft_js_1 = require("../../packages/customization/src/booked-time-draft.js");
const booking_slot_corrections_js_1 = require("../../packages/customization/src/booking-slot-corrections.js");
const customize_formula_js_1 = require("../../apps/web/src/customize-formula.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_hire_designs_js_1 = require("./proof-hire-designs.js");
const proof_names_js_1 = require("./proof-names.js");
const three_in_one_setup_js_1 = require("./three-in-one-setup.js");
exports.HIRE = (0, proof_hire_designs_js_1.hireType)('Hires');
exports.HIRE_SLOT = `${proof_names_js_1.N}slot.${exports.HIRE.local}_pumps`;
exports.VISIT = 'custom_visits';
exports.CONTRACT = 'custom_contracts';
exports.VISIT_LINES = `${exports.VISIT}_lines`;
/** A number field, added and then worked out by a formula typed as an owner
 * types it, over the names the formula form offers. */
const worked = (local, label, text) => [
    {
        name: `${label}: the field`,
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(local),
            field: { label, type: 'decimal', scale: 0 },
        }),
    },
    {
        name: `${label} = ${text}`,
        draft: (authored) => {
            const target = (0, index_js_1.customizationTargets)((0, three_in_one_setup_js_1.normalized)(authored)).validationTargets.find(({ entityId }) => entityId === (0, proof_names_js_1.entity)(local));
            const { picker, fillable } = (0, customize_formula_js_1.formulaFields)(target);
            const parsed = (0, index_js_1.parseFormula)(text, picker);
            strict_1.default.ok(parsed.status === 'parsed', `${text}: ${JSON.stringify(parsed)}`);
            return {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: (0, proof_names_js_1.entity)(local),
                value: {
                    kind: 'derived',
                    fieldId: fillable.find((one) => one.label === label).fieldId,
                    expression: parsed.term,
                },
            };
        },
    },
];
exports.ALLOWANCE = 'months([Out], [Back]) * 160 + then_weeks([Out], [Back]) * 40 + then_days([Out], [Back]) * 8';
exports.DATE_STEPS = [
    ...(0, proof_hire_designs_js_1.hireSteps)([exports.HIRE]),
    {
        name: 'A hand-over or a return can be corrected',
        draft: (authored) => (0, booking_slot_corrections_js_1.draftSlotCorrections)((0, booking_slot_corrections_js_1.slotCorrectionsTargets)(authored), {
            action: 'allowCorrections',
            slotId: exports.HIRE_SLOT,
        }),
    },
    {
        name: 'Hours used',
        draft: () => ({
            kind: 'addField',
            entity: (0, proof_names_js_1.entity)(exports.HIRE.local),
            field: { label: 'Hours used', type: 'decimal', scale: 1 },
        }),
    },
    {
        name: 'The time it was out, and what that allows',
        draft: (authored) => {
            const change = (0, booked_time_draft_js_1.draftBookedTime)((0, booked_time_draft_js_1.bookedTimeOffers)(authored), {
                entityId: (0, proof_names_js_1.entity)(exports.HIRE.local),
                slotId: exports.HIRE_SLOT,
                labels: { months: 'Months out', weeks: 'Weeks out', days: 'Days out' },
                allowance: {
                    label: 'Hours allowed',
                    months: '160',
                    weeks: '40',
                    days: '8',
                },
            });
            strict_1.default.ok(change, 'the form refused these choices');
            return change;
        },
    },
    {
        name: 'Hours over',
        draft: () => ({
            kind: 'addDerivedValue',
            schemaVersion: 'v6',
            entity: (0, proof_names_js_1.entity)(exports.HIRE.local),
            value: {
                kind: 'derivedTotal',
                label: 'Hours over',
                scale: 1,
                expression: {
                    kind: 'greatest',
                    left: {
                        kind: 'arithmetic',
                        operator: 'subtract',
                        left: { kind: 'field', fieldId: (0, proof_names_js_1.field)(`${exports.HIRE.local}_hours_used`) },
                        right: { kind: 'value', label: 'Hours allowed' },
                    },
                    right: { kind: 'decimalLiteral', value: '0' },
                },
                showOn: ['page', 'list'],
            },
        }),
    },
    {
        name: 'Contracts and visits',
        draft: () => (0, three_in_one_setup_js_1.set)([
            (0, three_in_one_setup_js_1.recordType)('Contracts', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Began', type: 'date' },
            ]),
            (0, three_in_one_setup_js_1.recordType)('Visits', [
                { label: 'Name', type: 'text', required: true },
                { label: 'Out', type: 'date' },
                { label: 'Back', type: 'date' },
            ]),
            (0, three_in_one_setup_js_1.link)((0, proof_names_js_1.entity)(exports.VISIT), 'Contract', (0, proof_names_js_1.entity)(exports.CONTRACT), false),
            {
                kind: 'addLineTable',
                entity: (0, proof_names_js_1.entity)(exports.VISIT),
                label: 'Machines',
                fields: [
                    { label: 'Machine', type: 'text', required: true },
                    { label: 'Checked', type: 'date' },
                ],
            },
        ]),
    },
    ...worked(exports.VISIT, 'Hours allowed', exports.ALLOWANCE),
    ...worked(exports.VISIT, 'Contract months', 'months([Contract].[Began], [Back])'),
    ...worked(exports.VISIT_LINES, 'Weeks before the check', 'then_weeks(header[Out], [Checked])'),
];
exports.VISIT_CONTRACT = (0, proof_names_js_1.relation)(`${exports.VISIT}_contract`);
