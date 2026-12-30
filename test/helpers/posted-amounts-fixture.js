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
exports.postedFormulasApplication = exports.POSTED_FORMULAS = void 0;
exports.postedBlockApplication = postedBlockApplication;
/**
 * UNIVERSAL-CALCULATIONS-2 fix (S4): the open-item fixture (a fee note with
 * lines, its role declared by the Customize members) plus stored formulas on
 * the fee note and on its lines, drafted as the editor drafts them. Test
 * cases only; every block is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const logic_block_compile_js_1 = require("../../packages/postgres-provider/src/logic-block-compile.js");
const open_item_fixture_js_1 = require("./open-item-fixture.js");
const formula = (entity, fieldId, text, picker) => {
    const parsed = customization.parseFormula(text, picker);
    strict_1.default.equal(parsed.status, 'parsed', `${text}: ${JSON.stringify(parsed)}`);
    return {
        kind: 'addDerivedValue',
        schemaVersion: 'v6',
        entity,
        value: {
            kind: 'derived',
            fieldId,
            expression: parsed.term,
        },
    };
};
exports.POSTED_FORMULAS = [
    {
        kind: 'addField',
        entity: open_item_fixture_js_1.NOTE,
        field: { label: 'Hours', type: 'decimal', scale: 2 },
    },
    {
        kind: 'addField',
        entity: open_item_fixture_js_1.NOTE,
        field: { label: 'Hour rate', type: 'decimal', scale: 2 },
    },
    {
        kind: 'addField',
        entity: open_item_fixture_js_1.NOTE,
        field: { label: 'Labour', type: 'decimal', scale: 2 },
    },
    {
        kind: 'addField',
        entity: open_item_fixture_js_1.NOTE_LINES,
        field: { label: 'Units', type: 'decimal', scale: 2 },
    },
    {
        kind: 'addField',
        entity: open_item_fixture_js_1.NOTE_LINES,
        field: { label: 'Double units', type: 'decimal', scale: 2 },
    },
    formula(open_item_fixture_js_1.NOTE, (0, open_item_fixture_js_1.note)('labour'), '[Hours] * [Hour rate]', [
        { label: 'Hours', fieldId: (0, open_item_fixture_js_1.note)('hours') },
        { label: 'Hour rate', fieldId: (0, open_item_fixture_js_1.note)('hour_rate') },
    ]),
    formula(open_item_fixture_js_1.NOTE_LINES, (0, open_item_fixture_js_1.line)('double_units'), '[Units] * 2', [
        { label: 'Units', fieldId: (0, open_item_fixture_js_1.line)('units') },
    ]),
];
/** The installable release: open items with stored formulas. */
const postedFormulasApplication = () => (0, open_item_fixture_js_1.openItemApplication)({ customize: exports.POSTED_FORMULAS });
exports.postedFormulasApplication = postedFormulasApplication;
/** CALCULATIONS-JOINT-1 (M4a): Hour rate 10, or 8 from three visits. */
const VISIT_RATE = index_js_1.LogicBlockDefinitionSchema.parse({
    logicBlockId: 'visit-hour-rate',
    label: 'Visit hour rate',
    description: 'The hour rate is 8 from three visits, otherwise 10.',
    inputs: [{ key: 'visits', label: 'Visits', type: 'integer' }],
    outputs: [{ key: 'rate', label: 'Hour rate', type: 'integer' }],
    body: 'return { rate: input.visits >= 3 ? 8 : 10 };',
    examples: [
        { label: 'One visit', input: { visits: 1 }, output: { rate: 10 } },
        { label: 'Three visits', input: { visits: 3 }, output: { rate: 8 } },
    ],
    uses: [
        {
            entityId: open_item_fixture_js_1.NOTE,
            inputs: [{ port: 'visits', fieldId: (0, open_item_fixture_js_1.note)('visits') }],
            sets: [{ port: 'rate', fieldId: (0, open_item_fixture_js_1.note)('hour_rate'), when: 'always' }],
            guards: [],
        },
    ],
});
/** The same release with an approved calculation setting the Hour rate. */
function postedBlockApplication() {
    const { authored, bindings } = (0, open_item_fixture_js_1.openItemCustomized)([
        ...exports.POSTED_FORMULAS,
        {
            kind: 'addField',
            entity: open_item_fixture_js_1.NOTE,
            field: { label: 'Visits', type: 'decimal', scale: 0 },
        },
    ]);
    authored.logicBlocks = [
        { ...VISIT_RATE, compiled: (0, logic_block_compile_js_1.compileLogicBlock)(VISIT_RATE) },
    ];
    return (0, open_item_fixture_js_1.applicationFromFixture)({ authored, bindings });
}
