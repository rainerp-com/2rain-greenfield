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
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const component_registry_js_1 = require("../../apps/web/src/component-registry.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const presentation_admission_js_1 = require("../../packages/postgres-provider/src/presentation-admission.js");
const helpers_js_1 = require("../compiler/helpers.js");
const surface_presentation_js_1 = require("../../packages/canonical-model/src/surface-presentation.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const file = 'apps/web/release/app.authored.json';
const authored = JSON.parse((0, node_fs_1.readFileSync)(file, 'utf8'));
delete authored.staffRoles;
const tip = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled')).application;
const acknowledgement = (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(file, 'northstar.app:package.application');
const ns = 'northstar.app';
const patch = (input) => customization.CustomizationPatchSchema.parse(input);
function applied(source, changes) {
    const result = customization.applyCustomizationPatches(source, changes.map(patch));
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
const targetsOf = (definition) => customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(definition)).presentation;
// Three businesses, three apps with different names and IDs (rule 16).
const stockItem = {
    kind: 'addRecordType',
    label: 'Stock item',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'On hand', type: 'number' },
        { label: 'Reorder point', type: 'number' },
    ],
};
const visit = {
    kind: 'addRecordType',
    label: 'Visit',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Patient', type: 'text', required: true },
        { label: 'Outcome', type: 'choice', options: ['Seen', 'No-show'] },
    ],
};
const rental = {
    kind: 'addRecordType',
    label: 'Rental',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Contract', type: 'text', required: true },
        { label: 'Units out', type: 'number' },
        { label: 'Units returned', type: 'number' },
    ],
};
const stock = (local) => `${ns}:field.custom_stock_item_${local}`;
const stockList = `${ns}:surface.custom_stock_item_list`;
const lowStock = (extra = {}) => ({
    kind: 'addPresentationRevision',
    surface: stockList,
    tones: [
        {
            target: 'cell',
            fieldId: stock('on_hand'),
            operator: 'lessThan',
            compareTo: { fieldId: stock('reorder_point') },
            tone: 'blocked',
            reason: 'Low stock',
        },
        {
            target: 'row',
            fieldId: stock('on_hand'),
            operator: 'lessThan',
            compareTo: { fieldId: stock('reorder_point') },
            tone: 'attention',
            reason: 'Reorder',
        },
    ],
    columns: [{ fieldId: stock('name'), width: 'wide', overflow: 'truncate' }],
    density: 'comfortable',
    ...extra,
});
const base = applied(authored, [stockItem]);
const member = (definition, draft) => customization.presentationMember(targetsOf(definition), draft);
(0, node_test_1.default)('the placement model names every surface kind and a tone target set, derived from the compiled surface', () => {
    strict_1.default.deepEqual(index_js_1.PLACEMENT_KINDS, [
        'formHeader',
        'formSection',
        'field',
        'listToolbar',
        'listRow',
        'listCell',
        'lineTableToolbar',
        'lineRow',
        'lineCell',
        'boardCard',
        'metricCard',
        'homeSection',
        'button',
        'lineTable',
    ]);
    strict_1.default.ok(index_js_1.TONE_PLACEMENTS.every((k) => index_js_1.PLACEMENT_KINDS.includes(k)));
    const model = (0, index_js_1.normalizeApplicationPackage)(base);
    const list = model.surfaces.find((s) => s.surfaceId === stockList);
    const kinds = (0, index_js_1.surfacePlacements)(model, list).map((p) => p.kind);
    strict_1.default.ok(kinds.includes('listRow') && kinds.includes('listCell'));
    const detail = model.surfaces.find((s) => s.surfaceId === `${ns}:surface.custom_stock_item_detail`);
    strict_1.default.ok((0, index_js_1.surfacePlacements)(model, detail).some((p) => p.kind === 'field' && p.fieldId === stock('on_hand')));
});
(0, node_test_1.default)('a between-field condition tones the cell and the row, three-valued, and never guesses a withheld value', () => {
    const revision = member(base, lowStock());
    const defn = applied(base, [revision]);
    const model = (0, index_js_1.normalizeApplicationPackage)(defn);
    const surface = model.surfaces.find((s) => s.surfaceId === stockList);
    const compiled = (0, surface_presentation_js_1.compilePresentation)(model, surface);
    const rules = (0, index_js_1.evaluableTones)(compiled);
    const row = (values) => (0, index_js_1.presentRow)(rules, values);
    const low = row({ [stock('on_hand')]: '2', [stock('reorder_point')]: '5' });
    strict_1.default.equal(low.cells.get(stock('on_hand'))?.tone, 'blocked');
    strict_1.default.equal(low.cells.get(stock('on_hand'))?.reason, 'Low stock');
    strict_1.default.equal(low.row?.tone, 'attention');
    const fine = row({ [stock('on_hand')]: '9', [stock('reorder_point')]: '5' });
    strict_1.default.equal(fine.cells.size, 0);
    strict_1.default.equal(fine.row, null);
    const equal = row({
        [stock('on_hand')]: '5',
        [stock('reorder_point')]: '5.0',
    });
    strict_1.default.equal(equal.row, null);
    const unknown = row({
        [stock('on_hand')]: null,
        [stock('reorder_point')]: '5',
    });
    strict_1.default.equal(unknown.row, null);
    strict_1.default.deepEqual(unknown.unavailable, []);
    // A field the viewer may not read is absent from the row: no tone, and the
    // rule is reported unavailable rather than judged.
    const hidden = row({ [stock('on_hand')]: '2' });
    strict_1.default.equal(hidden.row, null);
    strict_1.default.equal(hidden.cells.size, 0);
    strict_1.default.equal(hidden.unavailable.length, 2);
});
(0, node_test_1.default)('a condition binds only values the list reads, of one type, and refuses linked records, context values and unrendered placements by name', () => {
    const model = (0, index_js_1.normalizeApplicationPackage)(base);
    const operands = targetsOf(base).find((t) => t.surfaceId === stockList).operands;
    const field = (fieldId) => ({
        schemaVersion: 'v6',
        kind: 'field',
        fieldId,
        select: 'value',
    });
    const compare = (left, right) => ({
        schemaVersion: 'v6',
        kind: 'comparison',
        operator: 'lessThan',
        left,
        right,
    });
    const refused = (when, subject) => strict_1.default.throws(() => (0, index_js_1.bindToneCondition)(operands, 'r', when), (error) => error instanceof index_js_1.PresentationProblem && error.subject === subject);
    refused(compare(field(stock('on_hand')), field(`${ns}:field.item_sku`)), `${ns}:field.item_sku`);
    refused(compare(field(stock('on_hand')), {
        schemaVersion: 'v6',
        kind: 'path',
        relationIds: [`${ns}:relation.x_y`],
        fieldId: stock('reorder_point'),
    }), 'r');
    for (const context of [
        index_js_1.CONTEXT_OPERAND_IDS.today,
        index_js_1.CONTEXT_OPERAND_IDS.currentUser,
    ])
        strict_1.default.throws(() => (0, index_js_1.bindToneCondition)(operands, 'r', compare(field(stock('on_hand')), field(context))), /cannot read a context value/u);
    refused(compare(field(stock('on_hand')), field(stock('name'))), 'r');
    // An unrendered placement is named; the stored member already accepts it.
    const revision = member(base, lowStock());
    const widened = structuredClone(revision);
    widened.toneRules[0].target = {
        schemaVersion: 'v6',
        kind: 'metricCard',
        metricId: 'open_orders',
    };
    const outcome = customization.applyCustomizationPatches(base, [widened]);
    strict_1.default.equal(outcome.status, 'refused');
    strict_1.default.match(JSON.stringify(outcome), /metricCard placement/u);
    void model;
});
(0, node_test_1.default)('the member persists choices by stable ID: a field add and a relabel keep it, a stale revision is refused, and a retired one is not validated', () => {
    const first = member(base, lowStock());
    let defn = applied(base, [first]);
    defn = applied(defn, [
        {
            kind: 'addField',
            entity: `${ns}:entity.custom_stock_item`,
            field: { label: 'Bin', type: 'text' },
            screens: 'record',
        },
        {
            kind: 'arrangeLayout',
            surface: stockList,
            relabel: [{ field: stock('on_hand'), label: 'Qty on hand' }],
        },
    ]);
    // Arranging the list keeps compiling with the rule active: hiding the
    // toned and the sized columns leaves those entries inert, by field ID.
    const arranged = applied(defn, [
        {
            kind: 'arrangeLayout',
            surface: stockList,
            hide: [stock('on_hand'), stock('name')],
        },
    ]);
    const arrangedModel = (0, index_js_1.normalizeApplicationPackage)(arranged);
    const arrangedList = arrangedModel.surfaces.find((s) => s.surfaceId === stockList);
    const hidden = (0, surface_presentation_js_1.compilePresentation)(arrangedModel, arrangedList);
    const hiddenColumns = arrangedList.list.columns.map((c) => c.field);
    if (!hiddenColumns.includes(stock('on_hand')))
        strict_1.default.ok(hidden.inert?.some((entry) => entry.subject === stock('on_hand')), JSON.stringify(hidden.inert));
    strict_1.default.ok((0, index_js_1.evaluableTones)(hidden).every((rule) => rule.target.kind !== 'listCell' ||
        hiddenColumns.includes(rule.target.fieldId)));
    const stale = structuredClone(first);
    stale.revisionId = '6b0d7a4e-6d2c-4b9e-9a51-1d3c1f7d0a11';
    const refusal = customization.applyCustomizationPatches(defn, [stale]);
    strict_1.default.equal(refusal.status, 'refused');
    strict_1.default.match(JSON.stringify(refusal), /CUSTOMIZE_PRESENTATION_CONFLICT/u);
    const retired = member(defn, {
        kind: 'addPresentationRevision',
        surface: stockList,
        retire: true,
    });
    strict_1.default.equal(retired.status, 'retired');
    defn = applied(defn, [retired]);
    // A retired revision is carried, never validated: corrupt its rule and the
    // definition still normalizes; adding a field still compiles.
    const surface = defn.surfaces.find((s) => s.surfaceId === stockList);
    surface.presentation.toneRules[0].when = {
        schemaVersion: 'v6',
        kind: 'required',
        operand: {
            schemaVersion: 'v6',
            kind: 'field',
            fieldId: `${ns}:field.gone_forever`,
            select: 'value',
        },
    };
    applied(defn, [
        {
            kind: 'addField',
            entity: `${ns}:entity.custom_stock_item`,
            field: { label: 'Aisle', type: 'text' },
            screens: 'record',
        },
    ]);
});
(0, node_test_1.default)('the same block serves a clinic and a rental firm with different names and IDs', () => {
    const clinic = applied(authored, [visit]);
    const outcome = `${ns}:field.custom_visit_outcome`;
    const noShow = member(clinic, {
        kind: 'addPresentationRevision',
        surface: `${ns}:surface.custom_visit_list`,
        tones: [
            {
                target: 'row',
                fieldId: outcome,
                operator: 'equal',
                compareTo: { value: 'No-show' },
                tone: 'attention',
                reason: 'No-show',
            },
        ],
    });
    const clinicModel = (0, index_js_1.normalizeApplicationPackage)(applied(clinic, [noShow]));
    const rules = (0, index_js_1.evaluableTones)((0, surface_presentation_js_1.compilePresentation)(clinicModel, clinicModel.surfaces.find((s) => s.surfaceId === `${ns}:surface.custom_visit_list`)));
    const optionId = noShow.toneRules[0].when.right.scalar.value;
    strict_1.default.match(optionId, /no_show/u);
    strict_1.default.equal((0, index_js_1.presentRow)(rules, { [outcome]: optionId }).row?.reason, 'No-show');
    strict_1.default.equal((0, index_js_1.presentRow)(rules, { [outcome]: 'x' }).row, null);
    const firm = applied(authored, [rental]);
    const field = (local) => `${ns}:field.custom_rental_${local}`;
    const late = member(firm, {
        kind: 'addPresentationRevision',
        surface: `${ns}:surface.custom_rental_list`,
        tones: [
            {
                target: 'cell',
                fieldId: field('units_returned'),
                operator: 'lessThan',
                compareTo: { fieldId: field('units_out') },
                tone: 'blocked',
                reason: 'Units still out',
            },
        ],
    });
    applied(firm, [late]);
});
(0, node_test_1.default)('a declared presentation compiles at reader rung 47 and admission refuses a compiled key that differs from the declaration', async () => {
    const revision = patch(member(base, lowStock()));
    const compiled = await customization.compileInSandbox({
        acknowledgement,
        // LOT-SERIAL-2: without the later rung the shipped number inputs need.
        base: (0, without_line_numbers_js_1.withoutNumberInputs)(authored),
        chain: [patch(stockItem), revision],
        tip: customization.serializeRelease(tip),
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    const floor = (index) => customization
        .parseSerializedRelease(compiled.steps[index].release)
        .compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest).requiredRuntimeCapability.minimumVersion;
    strict_1.default.ok(floor(0) < index_js_1.PRESENTATION_READER);
    strict_1.default.equal(floor(1), index_js_1.PRESENTATION_READER);
    const release = customization.parseSerializedRelease(compiled.steps[1].release);
    const manifest = (0, helpers_js_1.projectionPayload)(release.compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    const definition = JSON.parse(Buffer.from(compiled.steps[1].release.normalizedDefinitionBytesBase64, 'base64').toString('utf8'));
    strict_1.default.equal((0, presentation_admission_js_1.presentationDeclarationProblem)(definition, manifest), null);
    const surface = manifest.surfaces.find((s) => s.surfaceId === stockList);
    const presentation = surface.presentation;
    strict_1.default.ok(presentation.operands);
    const tampered = structuredClone(manifest);
    tampered.surfaces.find((s) => s.surfaceId === stockList)
        .presentation.revision.toneRules[0].tone = 'success';
    strict_1.default.match((0, presentation_admission_js_1.presentationDeclarationProblem)(definition, tampered) ?? '', /differs/u);
});
// ---- UI-CUSTOM-1 slice 1 fix round (Fable review D1-D5, R2) ----
const tonesOn = (definition, surfaceId = stockList) => {
    const model = (0, index_js_1.normalizeApplicationPackage)(definition);
    return (0, index_js_1.evaluableTones)((0, surface_presentation_js_1.compilePresentation)(model, model.surfaces.find((s) => s.surfaceId === surfaceId)));
};
const band = (reason, tone, below) => ({
    target: 'cell',
    fieldId: stock('on_hand'),
    operator: 'lessThan',
    compareTo: { value: below },
    tone,
    reason,
});
const sandboxSteps = async (chain) => {
    const compiled = await customization.compileInSandbox({
        acknowledgement,
        base: authored,
        chain: chain.map(patch),
        tip: customization.serializeRelease(tip),
    });
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled));
    return compiled.steps;
};
// The approval diff of one changed list, rendered as the Customize service
// renders it, without compiling a release for each step.
const diffLines = (from, to, subjectId = stockList) => customization
    .renderReleaseDiff({
    diff: {
        changes: [
            {
                constructKind: 'surfaceDefinition',
                changeKind: 'changed',
                subjectId,
            },
        ],
    },
    from: (0, index_js_1.normalizeApplicationPackage)(from),
    storage: [],
    to: (0, index_js_1.normalizeApplicationPackage)(to),
})
    .lines.join('\n');
const escaped = (text) => text.replaceAll(/[.*+?^${}()|[\]\\]/gu, '\\$&');
(0, node_test_1.default)('an edited rule keeps its place, so earlier rules still win, and the approval diff shows each rule in order with its condition', () => {
    const v1 = member(base, {
        kind: 'addPresentationRevision',
        surface: stockList,
        tones: [
            band('Low stock', 'blocked', '5'),
            band('Reorder soon', 'attention', '20'),
        ],
    });
    const first = applied(base, [v1]);
    const toneAt = (definition, onHand) => (0, index_js_1.presentRow)(tonesOn(definition), { [stock('on_hand')]: onHand }).cells.get(stock('on_hand'))?.reason;
    strict_1.default.equal(toneAt(first, '2'), 'Low stock');
    // Redraft only the red threshold: the rule is replaced where it stands.
    const v2 = member(first, {
        kind: 'addPresentationRevision',
        surface: stockList,
        tones: [band('Low stock', 'blocked', '6')],
    });
    strict_1.default.deepEqual(v2.toneRules.map((rule) => rule.reason.text), ['Low stock', 'Reorder soon']);
    const second = applied(first, [v2]);
    strict_1.default.equal(toneAt(second, '2'), 'Low stock');
    strict_1.default.equal(toneAt(second, '5'), 'Low stock');
    strict_1.default.equal(toneAt(second, '12'), 'Reorder soon');
    // A new rule goes last.
    const v3 = member(second, {
        kind: 'addPresentationRevision',
        surface: stockList,
        tones: [band('Out', 'blocked', '1')],
    });
    strict_1.default.deepEqual(v3.toneRules.map((rule) => rule.reason.text), ['Low stock', 'Reorder soon', 'Out']);
    // The drafter is told that earlier rules win.
    strict_1.default.match(ai_draft_kinds_js_1.DRAFTER_KINDS.addPresentationRevision.guidance, /earliest rule that holds wins/u);
    const lines = diffLines(first, second);
    strict_1.default.match(lines, /rule 1 of 2: show "Low stock" as blocked on the On hand cell when On hand is below "6"\. An earlier rule that holds wins\./u);
    strict_1.default.match(lines, /rule 2 of 2: show "Reorder soon" as attention on the On hand cell when On hand is below "20"/u);
});
(0, node_test_1.default)('the approval diff names a choice by its label and an empty field in plain words', () => {
    const clinic = applied(authored, [visit]);
    const surface = `${ns}:surface.custom_visit_list`;
    const rule = (reason, rest) => ({
        target: 'row',
        fieldId: `${ns}:field.custom_visit_outcome`,
        tone: 'attention',
        reason,
        ...rest,
    });
    const lines = diffLines(clinic, applied(clinic, [
        member(clinic, {
            kind: 'addPresentationRevision',
            surface,
            tones: [
                rule('Missed', {
                    operator: 'equal',
                    compareTo: { value: 'No-show' },
                }),
                {
                    target: 'row',
                    tone: 'attention',
                    reason: 'To fill in',
                    when: {
                        schemaVersion: 'v6',
                        kind: 'not',
                        term: {
                            schemaVersion: 'v6',
                            kind: 'required',
                            operand: {
                                schemaVersion: 'v6',
                                kind: 'field',
                                fieldId: `${ns}:field.custom_visit_outcome`,
                                select: 'value',
                            },
                        },
                    },
                },
            ],
        }),
    ]), surface);
    strict_1.default.match(lines, /when Outcome is "No-show"\./u);
    strict_1.default.match(lines, /when Outcome is empty\./u);
    strict_1.default.doesNotMatch(lines, /option\.custom_visit/u);
});
(0, node_test_1.default)('a rule removed and redrafted in one draft comes back, so a narrower band can be listed before a wider one', () => {
    const v1 = member(base, {
        kind: 'addPresentationRevision',
        surface: stockList,
        tones: [
            band('Low stock', 'blocked', '5'),
            band('Reorder soon', 'attention', '20'),
        ],
    });
    const first = applied(base, [v1]);
    const toneAt = (definition, onHand) => (0, index_js_1.presentRow)(tonesOn(definition), { [stock('on_hand')]: onHand }).cells.get(stock('on_hand'))?.reason;
    // Remove and redraft one rule: it is kept, with its new threshold, after
    // the rule the draft kept.
    const v2 = member(first, {
        kind: 'addPresentationRevision',
        surface: stockList,
        remove: ['Low stock'],
        tones: [band('Low stock', 'blocked', '6')],
    });
    strict_1.default.deepEqual(v2.toneRules.map((rule) => rule.reason.text), ['Reorder soon', 'Low stock']);
    // Insert a narrower band: remove both and relist all three, narrowest first.
    const v3 = member(first, {
        kind: 'addPresentationRevision',
        surface: stockList,
        remove: ['Low stock', 'Reorder soon'],
        tones: [
            band('Critical', 'blocked', '2'),
            band('Low stock', 'blocked', '5'),
            band('Reorder soon', 'attention', '20'),
        ],
    });
    strict_1.default.deepEqual(v3.toneRules.map((rule) => rule.reason.text), ['Critical', 'Low stock', 'Reorder soon']);
    const third = applied(first, [v3]);
    strict_1.default.equal(toneAt(third, '1'), 'Critical');
    strict_1.default.equal(toneAt(third, '3'), 'Low stock');
    strict_1.default.equal(toneAt(third, '12'), 'Reorder soon');
});
(0, node_test_1.default)('a yes/no value is only yes or no: true, yes, false and no bind, anything else is refused by name', () => {
    const clinic = applied(authored, [
        {
            kind: 'addRecordType',
            label: 'Referral',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Patient', type: 'text', required: true },
                { label: 'Urgent', type: 'yesNo' },
            ],
        },
    ]);
    const surface = `${ns}:surface.custom_referral_list`;
    const urgent = `${ns}:field.custom_referral_urgent`;
    const draft = (value) => ({
        kind: 'addPresentationRevision',
        surface,
        tones: [
            {
                target: 'row',
                fieldId: urgent,
                operator: 'equal',
                compareTo: { value },
                tone: 'attention',
                reason: 'Urgent',
            },
        ],
    });
    const bound = (value) => member(clinic, draft(value)).toneRules[0].when.right.scalar.value;
    strict_1.default.equal(bound('true'), true);
    strict_1.default.equal(bound('Yes'), true);
    strict_1.default.equal(bound('false'), false);
    strict_1.default.equal(bound('no'), false);
    for (const value of ['checked', '1', 'on'])
        strict_1.default.throws(() => member(clinic, draft(value)), new RegExp(`Give Urgent yes or no .*not "${value}"`, 'u'));
});
(0, node_test_1.default)('a retired presentation is followed by a new one, and a stale or repeated retire is refused', () => {
    const first = member(base, lowStock());
    let defn = applied(base, [first]);
    const retired = member(defn, {
        kind: 'addPresentationRevision',
        surface: stockList,
        retire: true,
    });
    defn = applied(defn, [retired]);
    strict_1.default.throws(() => member(defn, {
        kind: 'addPresentationRevision',
        surface: stockList,
        retire: true,
    }), /no presentation to retire/u);
    const again = member(defn, lowStock());
    strict_1.default.equal(again.status, 'active');
    strict_1.default.equal(again.predecessor, retired.revisionId);
    const stale = customization.applyCustomizationPatches(defn, [
        patch({ ...again, predecessor: null }),
    ]);
    strict_1.default.equal(stale.status, 'refused');
    defn = applied(defn, [again]);
    strict_1.default.equal((0, index_js_1.presentRow)(tonesOn(defn), {
        [stock('on_hand')]: '2',
        [stock('reorder_point')]: '5',
    }).row?.reason, 'Reorder');
});
(0, node_test_1.default)('after a toned or sized column is hidden, the next revision drops the entries that no longer bind and the diff names them', () => {
    const v1 = member(base, {
        kind: 'addPresentationRevision',
        surface: stockList,
        tones: [
            {
                target: 'cell',
                fieldId: stock('on_hand'),
                operator: 'lessThan',
                compareTo: { fieldId: stock('reorder_point') },
                tone: 'blocked',
                reason: 'Low stock',
            },
        ],
        columns: [{ fieldId: stock('reorder_point'), width: 'narrow' }],
    });
    const first = applied(base, [v1]);
    const density = {
        kind: 'addPresentationRevision',
        surface: stockList,
        density: 'compact',
    };
    // The toned column is hidden: the rule is dropped, the size kept.
    const hideToned = {
        kind: 'arrangeLayout',
        surface: stockList,
        hide: [stock('on_hand')],
    };
    const toned = applied(first, [hideToned]);
    const afterToned = member(toned, density);
    strict_1.default.deepEqual(afterToned.toneRules, []);
    strict_1.default.deepEqual(afterToned.sizing.map((entry) => entry.kind === 'listColumn' && entry.fieldId), [stock('reorder_point')]);
    applied(toned, [afterToned]);
    // The sized column is hidden: the size is dropped.
    const hideSized = {
        kind: 'arrangeLayout',
        surface: stockList,
        hide: [stock('reorder_point')],
    };
    const sized = applied(first, [hideSized]);
    const afterSized = member(sized, density);
    strict_1.default.deepEqual(afterSized.sizing, []);
    applied(sized, [afterSized]);
    const lines = diffLines(sized, applied(sized, [afterSized]));
    strict_1.default.match(lines, new RegExp(`stop sizing column Reorder point \\(${escaped(stock('reorder_point'))}\\)`, 'u'));
    strict_1.default.match(lines, /use compact density/u);
    const tonedLines = diffLines(toned, applied(toned, [afterToned]));
    strict_1.default.match(tonedLines, /remove the colour rule "Low stock"/u);
});
(0, node_test_1.default)('presentation applies to a protected first-party list, where layout stays refused (orchestrator ruling on R2)', () => {
    const invoices = `${ns}:surface.customer_invoice_list`;
    const target = targetsOf(authored).find((t) => t.surfaceId === invoices);
    strict_1.default.ok(target, 'the invoice list is offered for presentation');
    const column = target.columns[0].fieldId;
    const arranged = customization.applyCustomizationPatches(authored, [
        patch({
            kind: 'arrangeLayout',
            surface: invoices,
            relabel: [{ field: column, label: 'Renamed' }],
        }),
    ]);
    strict_1.default.equal(arranged.status, 'refused');
    strict_1.default.match(JSON.stringify(arranged), /CUSTOMIZE_TARGET_IN_TIER_B_DEPENDENCY_SET/u);
    const operand = target.operands.find((o) => target.columns.some((c) => c.fieldId === o.fieldId) && !o.options);
    strict_1.default.ok(operand, 'the invoice list shows a value a rule can read');
    const presented = customization.applyCustomizationPatches(authored, [
        patch(member(authored, {
            kind: 'addPresentationRevision',
            surface: invoices,
            tones: [
                {
                    target: 'row',
                    fieldId: operand.fieldId,
                    operator: 'equal',
                    compareTo: { fieldId: operand.fieldId },
                    tone: 'attention',
                    reason: 'Check',
                },
            ],
            columns: [{ fieldId: column, width: 'narrow' }],
            density: 'compact',
        })),
    ]);
    strict_1.default.equal(presented.status, 'applied', JSON.stringify(presented));
});
(0, node_test_1.default)('a clipped column clips its text, never the cell: the row and cell tone pills sit outside the clip', async () => {
    const revision = member(base, lowStock({
        columns: [
            { fieldId: stock('name'), width: 'wide', overflow: 'truncate' },
            { fieldId: stock('on_hand'), width: 'narrow', overflow: 'truncate' },
        ],
    }));
    const steps = await sandboxSteps([stockItem, revision]);
    const release = customization.parseSerializedRelease(steps.at(-1).release);
    const manifest = (0, helpers_js_1.projectionPayload)(release.compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest);
    const surface = manifest.surfaces.find((s) => s.surfaceId === stockList);
    const title = 'Hex bolt M12 x 80 zinc plated grade 8.8 box of 200';
    const html = (0, component_registry_js_1.renderDeclaredList)({
        base: new URLSearchParams(),
        presentation: surface.presentation,
        coverage: {
            schemaVersion: 'v1',
            totalCount: 1,
            returnedCount: 1,
            effectivePageSize: 25,
            pageOffset: 0,
        },
        detailHref: () => '/?surface=detail',
        exportLimit: null,
        list: surface.list,
        now: new Date('2026-11-22T12:00:00Z'),
        present: (_record, _fieldId, value) => value === null || value === undefined ? '' : String(value),
        progressWithheld: null,
        supplyWithheld: null,
        recordLabel: 'Stock item',
        records: [
            {
                recordId: '00000000-0000-4000-8000-000000000001',
                archived: false,
                values: {
                    [stock('name')]: title,
                    [stock('on_hand')]: '2',
                    [stock('reorder_point')]: '5',
                },
            },
        ],
        rowActionHref: () => null,
        selectionCell: null,
        state: {
            filterValues: {},
            includeArchived: false,
            page: 1,
            search: '',
            sort: [],
            sortIsExplicit: false,
            viewId: null,
        },
    });
    const cell = (label) => new RegExp(`<td data-column-label="${escaped(label)}"[^>]*data-column-wrap="clip"[^>]*>([\\s\\S]*?)</td>`, 'u').exec(html)?.[1];
    const titleCell = cell('Name');
    strict_1.default.ok(titleCell, html);
    // The title link sits in the clip span; the row's word follows it, outside.
    strict_1.default.match(titleCell, /^<span class="cell-clip"><a class="record-link"[^>]*>Hex bolt[^<]*<\/a><\/span> <span class="status-pill" data-status-role="attention" data-tone-rule="[^"]+">Reorder<\/span>$/u);
    const onHandCell = cell('On hand');
    strict_1.default.ok(onHandCell, html);
    strict_1.default.match(onHandCell, /^<span class="cell-clip">2<\/span> <span class="status-pill" data-status-role="blocked" data-tone-rule="[^"]+">Low stock<\/span>$/u);
});
