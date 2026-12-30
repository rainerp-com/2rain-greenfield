"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.CURRENCY_CREATE_ONLY = exports.HEADER_LIFECYCLE = exports.formulaMembers = exports.field = exports.pickerOf = exports.FORMULAS = exports.LINE_PICKER = exports.HEADER_PICKER = exports.LINE_FIELDS = exports.HEADER_FIELDS = exports.l = exports.h = exports.PARENT = exports.LINES = exports.CONTRACT = void 0;
exports.formulaMember = formulaMember;
exports.calculationsPatched = calculationsPatched;
exports.applyCalculations = applyCalculations;
exports.calculationsAuthored = calculationsAuthored;
/**
 * UNIVERSAL-CALCULATIONS-1: three owner formulas on one owner-built line
 * table, each typed in Customize's formula editor syntax and placed through
 * `addDerivedValue` (the change kind the AI drafter proposes too). Built from
 * the LINE-TOTALS rental fixture's two Customize patches; the line table and
 * its numbers are test cases only, every block is general (rule 17).
 *
 *   weekend rental:  weekend days, billable weekdays with a minimum duration,
 *                    gross, the header's customer discount, net (half even)
 *   commission:      margin = revenue - cost; commission = margin x rate when
 *                    the margin is positive, else 0 (half even)
 *   labour:          regular = min(hours, 8); overtime = max(hours - 8, 0);
 *                    labour = regular x rate + overtime x 1.5 x rate
 *   split (fix round): a quotient rounded half even / down, once
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
Object.defineProperty(exports, "CONTRACT", { enumerable: true, get: function () { return line_totals_fixture_js_1.CONTRACT; } });
Object.defineProperty(exports, "h", { enumerable: true, get: function () { return line_totals_fixture_js_1.h; } });
Object.defineProperty(exports, "l", { enumerable: true, get: function () { return line_totals_fixture_js_1.l; } });
Object.defineProperty(exports, "LINES", { enumerable: true, get: function () { return line_totals_fixture_js_1.LINES; } });
Object.defineProperty(exports, "PARENT", { enumerable: true, get: function () { return line_totals_fixture_js_1.PARENT; } });
const without_capability_moves_js_1 = require("./without-capability-moves.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const without_stated_total_js_1 = require("./without-stated-total.js");
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const whole = { type: 'decimal', scale: 0 };
exports.HEADER_FIELDS = [
    { label: 'Customer discount', type: 'decimal', scale: 2 },
    { label: 'Revenue', ...money },
    { label: 'Cost', ...money },
    { label: 'Commission rate', type: 'decimal', scale: 4 },
    { label: 'Margin', ...money },
    { label: 'Commission', ...money },
    { label: 'Hours', type: 'decimal', scale: 2 },
    { label: 'Labour rate', ...money },
    { label: 'Overtime rate', ...money },
    { label: 'Regular hours', type: 'decimal', scale: 2 },
    { label: 'Overtime hours', type: 'decimal', scale: 2 },
    { label: 'Labour', ...money },
    { label: 'Split amount', ...money },
    { label: 'Eighth share', ...money },
    { label: 'Third share', ...money },
    // UNIVERSAL-CALCULATIONS-2: read from the linked client record.
    { label: 'Linked discount', type: 'decimal', scale: 2 },
    { label: 'Client rebate', ...money },
];
exports.LINE_FIELDS = [
    { label: 'Start', type: 'date' },
    { label: 'End', type: 'date' },
    { label: 'Minimum days', ...whole },
    { label: 'Weekday rate', ...money },
    { label: 'Weekend rate', ...money },
    { label: 'Weekend days', ...whole },
    { label: 'Billable weekdays', ...whole },
    { label: 'Rental gross', ...money },
    { label: 'Discount share', type: 'decimal', scale: 4 },
    { label: 'Rental net', ...money },
];
const slug = (label) => label.toLowerCase().replaceAll(' ', '_');
/** The editor's field picker on the header: its own fields. */
exports.HEADER_PICKER = exports.HEADER_FIELDS.map(({ label }) => ({ label, fieldId: (0, line_totals_fixture_js_1.h)(slug(label)) }));
/** The editor's field picker on a line: its fields and the header numbers. */
exports.LINE_PICKER = [
    ...exports.LINE_FIELDS.map(({ label }) => ({ label, fieldId: (0, line_totals_fixture_js_1.l)(slug(label)) })),
    {
        label: 'Customer discount',
        fieldId: (0, line_totals_fixture_js_1.h)('customer_discount'),
        relationId: line_totals_fixture_js_1.PARENT,
    },
];
/** The owner's formulas, in evaluation order, as typed in the editor. */
exports.FORMULAS = [
    [line_totals_fixture_js_1.LINES, 'Weekend days', 'weekend_days([Start], [End])'],
    [
        line_totals_fixture_js_1.LINES,
        'Billable weekdays',
        'max(weekdays([Start], [End]), [Minimum days] - [Weekend days])',
    ],
    [
        line_totals_fixture_js_1.LINES,
        'Rental gross',
        '[Billable weekdays] * [Weekday rate] + [Weekend days] * [Weekend rate]',
    ],
    [line_totals_fixture_js_1.LINES, 'Discount share', 'header[Customer discount] / 100'],
    [
        line_totals_fixture_js_1.LINES,
        'Rental net',
        'round([Rental gross] - [Rental gross] * [Discount share], 2, half_even)',
    ],
    [line_totals_fixture_js_1.CONTRACT, 'Margin', '[Revenue] - [Cost]'],
    [
        line_totals_fixture_js_1.CONTRACT,
        'Commission',
        'round(if([Margin] > 0, [Margin] * [Commission rate], 0), 2, half_even)',
    ],
    [line_totals_fixture_js_1.CONTRACT, 'Regular hours', 'min([Hours], 8)'],
    [line_totals_fixture_js_1.CONTRACT, 'Overtime hours', 'max([Hours] - 8, 0)'],
    [line_totals_fixture_js_1.CONTRACT, 'Overtime rate', '[Labour rate] * 1.5'],
    [
        line_totals_fixture_js_1.CONTRACT,
        'Labour',
        'round([Regular hours] * [Labour rate] + [Overtime hours] * [Overtime rate], 2, half_even)',
    ],
    // Fix round (S1): a quotient rounded by the owner's mode, once.
    [line_totals_fixture_js_1.CONTRACT, 'Eighth share', 'round([Split amount] / 8, 2, half_even)'],
    [line_totals_fixture_js_1.CONTRACT, 'Third share', 'round([Split amount] / 3, 2, down)'],
];
const pickerOf = (entity) => entity === line_totals_fixture_js_1.LINES ? exports.LINE_PICKER : exports.HEADER_PICKER;
exports.pickerOf = pickerOf;
const field = (entity, label) => (0, exports.pickerOf)(entity).find((entry) => entry.label === label && !entry.relationId)
    .fieldId;
exports.field = field;
/** The `addDerivedValue` member the editor drafts from one formula. */
function formulaMember([entity, target, text]) {
    const parsed = customization.parseFormula(text, (0, exports.pickerOf)(entity));
    strict_1.default.equal(parsed.status, 'parsed', `${target}: ${JSON.stringify(parsed)}`);
    return {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity,
        value: {
            kind: 'derived',
            fieldId: (0, exports.field)(entity, target),
            expression: parsed.term,
        },
    };
}
const formulaMembers = (formulas = exports.FORMULAS) => formulas.map(formulaMember);
exports.formulaMembers = formulaMembers;
let cached;
/** The rental fixture with the extra header and line fields, no formulas. */
function calculationsPatched() {
    if (!cached) {
        (0, line_totals_fixture_js_1.patchedAuthored)();
        const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')))));
        const result = customization.applyCustomizationPatches(base, [
            { ...line_totals_fixture_js_1.contractType, fields: [...line_totals_fixture_js_1.contractType.fields, ...exports.HEADER_FIELDS] },
            { ...line_totals_fixture_js_1.lineTable, fields: [...line_totals_fixture_js_1.lineTable.fields, ...exports.LINE_FIELDS] },
        ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        cached = result.authored;
    }
    return structuredClone(cached);
}
/** Apply members on the patched base; the outcome, applied or refused. */
function applyCalculations(members, authored = calculationsPatched()) {
    return customization.applyCustomizationPatches(authored, members.map((member) => customization.CustomizationPatchSchema.parse(member)));
}
/**
 * The header's lifecycle: a contract is Draft, then Released (its amounts
 * final). Customize holds a header's edit to its first state.
 */
exports.HEADER_LIFECYCLE = {
    kind: 'declareLifecycle',
    entity: line_totals_fixture_js_1.CONTRACT,
    initial: 'Draft',
    states: [{ label: 'Draft' }, { label: 'Released' }],
    transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
};
/** Money a value computes reads its currency, fixed when created. */
exports.CURRENCY_CREATE_ONLY = {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: line_totals_fixture_js_1.CONTRACT,
    value: { kind: 'createOnly', fieldId: (0, line_totals_fixture_js_1.h)('currency') },
};
/** The fixture: the lifecycle and every formula. */
function calculationsAuthored() {
    const result = applyCalculations([
        exports.HEADER_LIFECYCLE,
        exports.CURRENCY_CREATE_ONLY,
        ...(0, exports.formulaMembers)(),
    ]);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
