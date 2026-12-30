"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.fill = exports.relation = exports.field = exports.id = void 0;
exports.fillHostPatches = fillHostPatches;
exports.fillFixture = fillFixture;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/customization/src/index.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
const id = (kind, local) => line_totals_fixture_js_1.NS + ':' + kind + '.custom_' + local;
exports.id = id;
const field = (local) => (0, exports.id)('field', local);
exports.field = field;
const relation = (local) => (0, exports.id)('relation', local);
exports.relation = relation;
exports.fill = {
    id: (0, exports.id)('operation', 'sheet_fill'),
    targetEntity: (0, exports.id)('entity', 'sheet'),
    targetLines: (0, exports.relation)('sheet_lines_parent'),
    sourceLink: (0, exports.relation)('sheet_pattern'),
    sourceLines: (0, exports.relation)('pattern_lines_parent'),
    scale: {
        targetQuantityField: (0, exports.field)('sheet_ordered'),
        sourceBatchField: (0, exports.field)('pattern_batch'),
    },
    map: [
        {
            from: (0, exports.field)('pattern_lines_line_number'),
            to: (0, exports.field)('sheet_lines_line_number'),
            scaled: false,
        },
        {
            from: (0, exports.field)('pattern_lines_note'),
            to: (0, exports.field)('sheet_lines_note'),
            scaled: false,
        },
        {
            from: (0, exports.field)('pattern_lines_amount'),
            to: (0, exports.field)('sheet_lines_amount'),
            scaled: true,
        },
    ],
    allowedStates: [(0, exports.id)('state', 'sheet_draft')],
};
/** The Pattern (source) and Sheet (target) record types, built through Customize. */
function fillHostPatches(shared = false, units = {}, extraPatches = []) {
    const record = (label, qty, ownership, unit) => ({
        kind: 'addRecordType',
        label,
        companyOwnership: ownership,
        fields: [
            { label: 'Name', type: 'text', required: true },
            {
                label: qty,
                scale: 2,
                ...(unit ? { type: 'quantity', unit } : { type: 'decimal' }),
            },
        ],
    });
    const lines = (entity) => ({
        kind: 'addLineTable',
        entity: (0, exports.id)('entity', entity),
        label: 'Lines',
        fields: [
            { label: 'Note', type: 'text' },
            { label: 'Amount', type: 'decimal', scale: 2 },
        ],
    });
    const patches = [
        record('Pattern', 'Batch', shared ? 'tenantShared' : 'entityOwned', units.batch),
        lines('pattern'),
        record('Sheet', 'Ordered', 'entityOwned', units.target),
        {
            kind: 'addLink',
            entity: exports.fill.targetEntity,
            label: 'Pattern',
            target: (0, exports.id)('entity', 'pattern'),
        },
        {
            kind: 'declareLifecycle',
            entity: exports.fill.targetEntity,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Closed' }],
            transitions: [{ label: 'Close', from: 'Draft', to: 'Closed' }],
        },
        lines('sheet'),
        ...extraPatches,
    ];
    return patches;
}
function fillFixture(shared = false, units = {}, extraPatches = []) {
    const patches = fillHostPatches(shared, units, extraPatches);
    const result = (0, index_js_1.applyCustomizationPatches)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'))), patches.map((p) => index_js_1.CustomizationPatchSchema.parse(p)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    const authored = {
        ...result.authored,
        lineFills: [structuredClone(exports.fill)],
    };
    return { authored, bindings: result.permissionBindings };
}
