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
exports.layoutOf = exports.NOTE_FORM = exports.REFUSED_NOTES = exports.visitPatches = exports.visitField = exports.VISIT = void 0;
exports.fillFormApplication = fillFormApplication;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const popup_actions_js_1 = require("../../packages/canonical-model/src/popup-actions.js");
const popup_revision_js_1 = require("../../packages/customization/src/popup-revision.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const line_totals_fixture_js_1 = require("./line-totals-fixture.js");
/**
 * FILL-FROM-FILE-2: one owner-built record type, made only with Customize
 * changes, with every field kind its form can be filled with, a long list of
 * choices, and a bank field that must never be filled.
 */
const local = (kind) => `northstar.app:${kind}.custom_site_visit`;
exports.VISIT = local('entity');
const visitField = (name) => `${local('field')}_${name}`;
exports.visitField = visitField;
exports.visitPatches = [
    {
        kind: 'addRecordType',
        label: 'Site visit',
        companyOwnership: 'entityOwned',
        fields: [
            { label: 'Name', type: 'text', required: true },
            { label: 'Visit date', type: 'date' },
            { label: 'Fee', type: 'decimal', scale: 2 },
            {
                label: 'Deposit',
                type: 'money',
                currency: { kind: 'fixed', code: 'CAD' },
            },
            { label: 'Weight', type: 'quantity', scale: 2, unit: 'kg' },
            { label: 'Notes', type: 'text' },
            { label: 'Bank account', type: 'text' },
            {
                label: 'Kind',
                type: 'choice',
                options: ['Survey', 'Repair', 'Delivery', 'Pickup', 'Audit', 'Demo'],
            },
        ],
    },
    // Its create form hides "Fill from file" in Customize; its edit form does not.
    {
        kind: 'addRecordType',
        label: 'Call note',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
];
/** Notes the owner's own rule refuses, so a save comes back with its values. */
exports.REFUSED_NOTES = 'Not these notes';
const v = 'v6';
const notesRule = {
    kind: 'addValidation',
    rule: {
        kind: 'validationRule',
        schemaVersion: v,
        ruleId: `${local('rule')}_notes_allowed`,
        targetId: exports.VISIT,
        boundOperationIds: [
            `${local('operation')}_create`,
            `${local('operation')}_update`,
        ],
        trigger: { schemaVersion: v, kind: 'afterDefaultsOrChangedFields' },
        absence: { schemaVersion: v, kind: 'validationThreeValued' },
        effect: 'refuse',
        existingRecords: 'grandfather',
        message: 'Choose other notes.',
        fieldAnchors: [(0, exports.visitField)('notes')],
        predicate: {
            schemaVersion: v,
            kind: 'not',
            term: {
                schemaVersion: v,
                kind: 'comparison',
                operator: 'equal',
                left: {
                    schemaVersion: v,
                    kind: 'field',
                    fieldId: (0, exports.visitField)('notes'),
                    select: 'value',
                },
                right: {
                    schemaVersion: v,
                    kind: 'literal',
                    scalar: { kind: 'text', value: exports.REFUSED_NOTES },
                },
            },
        },
    },
};
exports.NOTE_FORM = 'northstar.app:surface.custom_call_note_form';
const layoutOf = (authored, surfaceId, mode) => {
    const def = authored;
    const target = customization.currentLayout(def, def.surfaces.find((surface) => surface.surfaceId === surfaceId), mode);
    strict_1.default.ok(target, `${surfaceId} has no ${mode} layout`);
    return target;
};
exports.layoutOf = layoutOf;
const applied = (base, patches) => {
    const result = customization.applyCustomizationPatches(base, patches.map((patch) => customization.CustomizationPatchSchema.parse(patch)));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result;
};
/**
 * A record button that asks for the notes and a bank account, and fixes the
 * name itself: the person types two inputs, and a file may fill one of them.
 */
const notePopup = (authored) => {
    const model = (0, index_js_1.normalizeApplicationPackage)(authored);
    const options = (0, popup_actions_js_1.popupOptions)(model, model.surfaces.find((surface) => surface.surfaceId === local('surface') + '_detail'));
    const option = options.find((candidate) => candidate.target.kind === 'update');
    strict_1.default.ok(option, 'the record page offers no update button');
    return (0, popup_revision_js_1.popupCommand)([option], {
        option: (0, popup_revision_js_1.popupOptionId)(option),
        label: 'Note from file',
        inputs: [
            { binding: (0, exports.visitField)('notes'), source: 'entry' },
            { binding: (0, exports.visitField)('bank_account'), source: 'entry' },
            { binding: (0, exports.visitField)('name'), source: 'constant', value: 'Fixed name' },
        ],
    });
};
/** The owner's design; `extra` changes are made on top of what it shows. */
function fillFormApplication(extra = (authored) => [
    customization.layoutCommand((0, exports.layoutOf)(authored, exports.NOTE_FORM, 'create'), {
        action: 'hideFill',
    }),
    notePopup(authored),
    notesRule,
]) {
    const base = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const first = applied(base, exports.visitPatches);
    const result = applied(base, [...exports.visitPatches, ...extra(first.authored)]);
    const authored = result.authored;
    return {
        authored,
        compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, result.permissionBindings),
    };
}
