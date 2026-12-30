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
exports.HEADER_WRITERS = exports.MEMBERS = exports.headerPath = exports.derived = exports.PARENT = exports.LINES = exports.CONTRACT = exports.PLANNED_REQUIRED = exports.REQUIRED = exports.QUANTITY_PER = exports.COST_RATE = exports.PLANNED = exports.QUANTITY = void 0;
exports.linkedReadsPatched = linkedReadsPatched;
exports.applyMembers = applyMembers;
exports.linkedReadsAuthored = linkedReadsAuthored;
exports.linkedReadsWithWriters = linkedReadsWithWriters;
exports.linkedReadsWithApprovedChanges = linkedReadsWithApprovedChanges;
/**
 * G16-LINKED-READS-S2: a line's stored value reads a number of its own
 * header, one hop through the line table's parent link, and is re-derived
 * on every live line when the header changes (MFG C05: quantity required =
 * quantity per x the work order quantity).
 *
 *   header planned        = quantity x 2                (stored, the header's own)
 *   line required         = quantity per x header quantity   (one hop)
 *   line planned required = quantity per x header planned    (one hop, reads H2)
 *
 * Built from the LINE-TOTALS rental fixture's two Customize patches, the
 * values declared through `addDerivedValue`; rental is a test case only,
 * every block is general (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
Object.defineProperty(exports, "CONTRACT", { enumerable: true, get: function () { return line_totals_fixture_js_1.CONTRACT; } });
Object.defineProperty(exports, "LINES", { enumerable: true, get: function () { return line_totals_fixture_js_1.LINES; } });
Object.defineProperty(exports, "PARENT", { enumerable: true, get: function () { return line_totals_fixture_js_1.PARENT; } });
const without_capability_moves_js_1 = require("./without-capability-moves.js");
const without_document_posting_js_1 = require("./without-document-posting.js");
const without_stated_total_js_1 = require("./without-stated-total.js");
exports.QUANTITY = (0, line_totals_fixture_js_1.h)('quantity');
exports.PLANNED = (0, line_totals_fixture_js_1.h)('planned');
exports.COST_RATE = (0, line_totals_fixture_js_1.h)('cost_rate');
exports.QUANTITY_PER = (0, line_totals_fixture_js_1.l)('quantity_per');
exports.REQUIRED = (0, line_totals_fixture_js_1.l)('required');
exports.PLANNED_REQUIRED = (0, line_totals_fixture_js_1.l)('planned_required');
const f = (fieldId) => ({ kind: 'field', fieldId });
const path = (fieldId, relationId = line_totals_fixture_js_1.PARENT) => ({
    kind: 'path',
    relationIds: [relationId],
    fieldId,
});
const times = (left, right) => ({
    kind: 'arithmetic',
    operator: 'multiply',
    left,
    right,
});
const derived = (entity, fieldId, expression) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value: { kind: 'derived', fieldId, expression },
});
exports.derived = derived;
exports.headerPath = path;
/** H2 = f(H1) on the header; two line values that read H1 and H2. */
exports.MEMBERS = [
    (0, exports.derived)(line_totals_fixture_js_1.CONTRACT, exports.PLANNED, times(f(exports.QUANTITY), { kind: 'decimalLiteral', value: '2' })),
    (0, exports.derived)(line_totals_fixture_js_1.LINES, exports.REQUIRED, times(f(exports.QUANTITY_PER), path(exports.QUANTITY))),
    (0, exports.derived)(line_totals_fixture_js_1.LINES, exports.PLANNED_REQUIRED, times(f(exports.QUANTITY_PER), path(exports.PLANNED))),
];
/**
 * Fix round (finding 3): the header's other writer, a move that carries a
 * reviewed argument (the quantity). An approved change never writes a header
 * with lines: its edit holds only in the first state, where no change
 * approval may be declared (unit test, fix round 3).
 */
exports.HEADER_WRITERS = [
    {
        kind: 'declareLifecycle',
        entity: line_totals_fixture_js_1.CONTRACT,
        initial: 'Draft',
        states: [{ label: 'Draft' }, { label: 'Released' }],
        transitions: [{ label: 'Release', from: 'Draft', to: 'Released' }],
    },
    {
        kind: 'requireApproval',
        entity: line_totals_fixture_js_1.CONTRACT,
        action: 'Release',
        argumentFields: [exports.QUANTITY],
        requesterMayDecide: true,
    },
];
let cached;
/** The two patches with the extra header and line numbers, no values yet. */
function linkedReadsPatched() {
    if (!cached) {
        (0, line_totals_fixture_js_1.patchedAuthored)();
        const base = (0, without_capability_moves_js_1.withoutCapabilityMoves)((0, without_stated_total_js_1.withoutCommerceReaders)((0, without_document_posting_js_1.withoutDocumentPosting)(JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.resolve)('apps/web/release/app.authored.json'), 'utf8')))));
        const result = customization.applyCustomizationPatches(base, [
            {
                ...line_totals_fixture_js_1.contractType,
                fields: [
                    ...line_totals_fixture_js_1.contractType.fields,
                    { label: 'Quantity', type: 'decimal', scale: 2 },
                    { label: 'Planned', type: 'decimal', scale: 2 },
                    {
                        label: 'Cost rate',
                        type: 'money',
                        currency: { kind: 'stored', fieldLabel: 'Currency' },
                    },
                ],
            },
            {
                ...line_totals_fixture_js_1.lineTable,
                fields: [
                    ...line_totals_fixture_js_1.lineTable.fields,
                    { label: 'Quantity per', type: 'decimal', scale: 2 },
                    { label: 'Required', type: 'decimal', scale: 2 },
                    { label: 'Planned required', type: 'decimal', scale: 2 },
                ],
            },
        ].map((patch) => customization.CustomizationPatchSchema.parse(patch)));
        strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
        cached = result.authored;
    }
    return structuredClone(cached);
}
/** Apply members on the patched base; the outcome, applied or refused. */
function applyMembers(members, authored = linkedReadsPatched()) {
    return customization.applyCustomizationPatches(authored, members.map((member) => customization.CustomizationPatchSchema.parse(member)));
}
/** The fixture: the header's planned value and the two header reads. */
function linkedReadsAuthored(members = exports.MEMBERS) {
    const result = applyMembers(members);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
/** Fix round (finding 3): the fixture with the header's move and approvals. */
function linkedReadsWithWriters() {
    const authored = linkedReadsAuthored([...exports.HEADER_WRITERS, ...exports.MEMBERS]);
    return {
        authored,
        permissionBindings: customization.customPermissionBindings(authored),
    };
}
/**
 * Fix round 2 (item 4): the writers' fixture, plus an approval of the
 * header's edits while Released, decided by its requester, on a header whose
 * edit holds in every state. Customize cannot make it: it puts a header's edit
 * in its first state only, where no change approval may be declared. Since
 * GREEN-TAG-1 the compiler refuses it too, with its sentence (unit test,
 * BATCH-262); it is here to be refused.
 */
function linkedReadsWithApprovedChanges() {
    const authored = linkedReadsAuthored([
        ...exports.HEADER_WRITERS,
        {
            kind: 'requireApproval',
            entity: line_totals_fixture_js_1.CONTRACT,
            changes: true,
            whileIn: ['Released'],
            requesterMayDecide: true,
        },
        ...exports.MEMBERS,
    ]);
    const update = authored.operations.find((operation) => operation.operationId ===
        `${line_totals_fixture_js_1.CONTRACT.replace(':entity.', ':operation.')}_update`);
    strict_1.default.ok(update?.precondition, 'the header edit has no state precondition');
    delete update.precondition;
    return {
        authored,
        permissionBindings: customization.customPermissionBindings(authored),
    };
}
