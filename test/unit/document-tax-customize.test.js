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
/**
 * TAX-2 slice 2 (MIGRATION-RULE rule 12): the declareDocumentTax Customize
 * member. Applied to the open-item fixture's fee note it adds the fields the
 * tax block names and the `documentTaxes` entry, and the patched package
 * compiles with the fee note's issue binding carrying `tax`. Each refusal is
 * by name. The drafter emits it from listed taxable document types, and the
 * dated eval cases are scored here with a scripted (fake) model.
 */
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const parse = (input) => customization.CustomizationPatchSchema.parse(input);
const declare = (entity, extra = {}) => ({
    kind: 'declareDocumentTax',
    schemaVersion: 'v6',
    entity,
    ...extra,
});
/** The fixture with the fee note's document date declared (the tax point's fallback). */
function taxable() {
    const fixture = (0, open_item_fixture_js_1.openItemAuthored)();
    fixture.authored.openItems.find((item) => item.entityId === open_item_fixture_js_1.NOTE).documentDateFieldId = (0, open_item_fixture_js_1.note)('document_date');
    return fixture;
}
function apply(authored, change) {
    return customization.applyCustomizationPatches(authored, [parse(change)]);
}
function applied(authored, change) {
    const result = apply(authored, change);
    strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
    return result.authored;
}
function operationCatalog(compiled) {
    strict_1.default.ok(compiled.status === 'compiled', JSON.stringify(compiled.status === 'compiled' ? [] : compiled.diagnostics));
    const reference = compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const artifact = (hash) => compiled.bundle.artifacts.find((a) => a.contentHash === hash);
    const decode = (bytes) => JSON.parse(new TextDecoder().decode(bytes));
    const root = decode(artifact(reference.artifactRoot).canonicalBytes);
    return root.chunks.flatMap(({ contentHash }) => (decode(artifact(contentHash).canonicalBytes).operations ??
        []));
}
(0, node_test_1.default)('declareDocumentTax on the fee note compiles and its issue carries the tax block', () => {
    const { authored, bindings } = taxable();
    const patched = applied(authored, declare(open_item_fixture_js_1.NOTE, { taxPoint: true, lineExemptions: true }));
    const expected = {
        schemaVersion: 'v6',
        entityId: open_item_fixture_js_1.NOTE,
        lineTaxCodeFieldId: (0, open_item_fixture_js_1.line)('tax_code'),
        lineExemptionReasonFieldId: (0, open_item_fixture_js_1.line)('exemption_reason'),
        lineExemptComponentsFieldId: (0, open_item_fixture_js_1.line)('exempt_components'),
        taxPointFieldId: (0, open_item_fixture_js_1.note)('tax_point'),
        taxTotalFieldId: (0, open_item_fixture_js_1.note)('tax'),
    };
    strict_1.default.deepEqual(patched.documentTaxes, [expected]);
    const field = (fieldId) => patched.fields.find((f) => f.fieldId === fieldId);
    // SALES-TAX-T3A: a live type takes it, and Issue stops at a line without one.
    strict_1.default.equal(field((0, open_item_fixture_js_1.line)('tax_code')).presence, 'optional');
    strict_1.default.equal(field((0, open_item_fixture_js_1.note)('tax')).presence, 'optional');
    strict_1.default.deepEqual(field((0, open_item_fixture_js_1.note)('tax')).fieldType, field((0, open_item_fixture_js_1.note)('total')).fieldType);
    // The tax total is core-written: no editor offers it; the line fields are offered.
    const editor = patched.surfaces.find((s) => s.surfaceId === 'northstar.app:surface.custom_fee_note_form').documentEditor;
    strict_1.default.ok(!JSON.stringify(editor.headerFields).includes((0, open_item_fixture_js_1.note)('tax') + '"'), 'the tax total is an editor input');
    strict_1.default.ok(editor.headerFields.some((f) => f.fieldId === (0, open_item_fixture_js_1.note)('tax_point')));
    for (const local of ['tax_code', 'exemption_reason', 'exempt_components'])
        strict_1.default.ok(editor.lineFields.some((f) => f.fieldId === (0, open_item_fixture_js_1.line)(local)), local);
    const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(patched));
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    const issue = bound.binding.operations.get(open_item_fixture_js_1.ISSUE_NOTE);
    strict_1.default.ok(issue?.bindingVersion === 'openItem.issue/v1');
    strict_1.default.equal(issue.tax?.taxTotalFieldId, (0, open_item_fixture_js_1.note)('tax'));
    const compiled = operationCatalog((0, open_item_fixture_js_1.compileOpenItems)(patched, bindings));
    const compiledIssue = compiled.find((o) => o.operationId === open_item_fixture_js_1.ISSUE_NOTE);
    strict_1.default.deepEqual(compiledIssue?.openItem?.tax, {
        bindingVersion: 'documentTax/v1',
        direction: 'output',
        effect: 'charge',
        documentDateFieldId: (0, open_item_fixture_js_1.note)('document_date'),
        taxPointFieldId: (0, open_item_fixture_js_1.note)('tax_point'),
        taxTotalFieldId: (0, open_item_fixture_js_1.note)('tax'),
        lineTaxCodeFieldId: (0, open_item_fixture_js_1.line)('tax_code'),
        lineExemptionReasonFieldId: (0, open_item_fixture_js_1.line)('exemption_reason'),
        lineExemptComponentsFieldId: (0, open_item_fixture_js_1.line)('exempt_components'),
    });
});
(0, node_test_1.default)('declareDocumentTax without options adds only the tax code and the tax total', () => {
    const { authored, bindings } = taxable();
    const patched = applied(authored, declare(open_item_fixture_js_1.NOTE));
    strict_1.default.deepEqual(patched.documentTaxes, [
        {
            schemaVersion: 'v6',
            entityId: open_item_fixture_js_1.NOTE,
            lineTaxCodeFieldId: (0, open_item_fixture_js_1.line)('tax_code'),
            taxTotalFieldId: (0, open_item_fixture_js_1.note)('tax'),
        },
    ]);
    strict_1.default.equal(patched.fields.some((f) => f.fieldId === (0, open_item_fixture_js_1.note)('tax_point')), false);
    const compiled = operationCatalog((0, open_item_fixture_js_1.compileOpenItems)(patched, bindings));
    strict_1.default.equal(compiled.find((o) => o.operationId === open_item_fixture_js_1.ISSUE_NOTE)?.openItem?.tax
        ?.taxTotalFieldId, (0, open_item_fixture_js_1.note)('tax'));
});
(0, node_test_1.default)('declareDocumentTax refuses by name what the tax block could not keep safe', () => {
    const { authored } = taxable();
    const refusal = (entity, extra = {}, source = authored) => {
        const result = apply(source, declare(entity, extra));
        strict_1.default.notEqual(result.status, 'applied', entity);
        return result;
    };
    // No issuing role at all, and an issuing role without lines.
    for (const entity of [open_item_fixture_js_1.ACCOUNT, open_item_fixture_js_1.RECEIPT])
        strict_1.default.equal(refusal(entity).missingCapability, 'document tax on a document type without an issuing role with lines');
    // An issuing role with lines but no document date (the credit note).
    strict_1.default.equal(refusal(open_item_fixture_js_1.CREDIT, { taxPoint: true })
        .missingCapability, 'document tax without a document date');
    // A credit without its tax point (once it has a document date). The
    // fixture's credit note carries a Document date field (G12); bind it.
    const dated = structuredClone(authored);
    dated.openItems.find((item) => item.entityId === open_item_fixture_js_1.CREDIT).documentDateFieldId =
        `northstar.app:field.custom_credit_note_document_date`;
    strict_1.default.equal(refusal(open_item_fixture_js_1.CREDIT, {}, dated)
        .missingCapability, customization.DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY);
    // With its tax point, the credit binds as a credit.
    const credit = applied(dated, declare(open_item_fixture_js_1.CREDIT, { taxPoint: true }));
    const bound = (0, index_js_1.bindOpenItems)((0, index_js_1.normalizeApplicationPackage)(credit));
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    // Already taxed.
    const taxed = applied(authored, declare(open_item_fixture_js_1.NOTE));
    const twice = refusal(open_item_fixture_js_1.NOTE, {}, taxed);
    strict_1.default.equal(twice.status, 'refused');
    strict_1.default.match(twice.message, /already declares tax/u);
    // A generated label already in use.
    const clash = applied(authored, {
        kind: 'addField',
        entity: open_item_fixture_js_1.NOTE,
        field: { label: 'Tax', type: 'text' },
    });
    const duplicate = refusal(open_item_fixture_js_1.NOTE, {}, clash);
    strict_1.default.ok(duplicate.status === 'refused' &&
        duplicate.code === 'CUSTOMIZE_DUPLICATE_LABEL', JSON.stringify(duplicate));
    // The credit-side refusal is a draft mistake, so the drafter repairs it.
    strict_1.default.ok(customization.DRAFT_SHAPE_CAPABILITIES.includes(customization.DOCUMENT_TAX_CREDIT_TAX_POINT_CAPABILITY));
});
(0, node_test_1.default)('the drafter lists taxable document types and describes the member from its schema', () => {
    const { authored } = taxable();
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(authored));
    strict_1.default.deepEqual(targets.documentTaxTargets, [
        {
            entityId: open_item_fixture_js_1.NOTE,
            label: 'Fee note',
            side: 'debit',
            direction: 'receivable',
        },
    ]);
    const system = customization.draftingSystemPrompt(targets);
    strict_1.default.match(system, /Taxable document types/u);
    strict_1.default.ok(system.includes(`- ${open_item_fixture_js_1.NOTE} — Fee note (a charge; output tax)`));
    const line = customization.describeDrafterKind('declareDocumentTax');
    strict_1.default.match(line, /entity: ID, taxPoint\?: true\|false/u);
    strict_1.default.ok(customization.DRAFTING_TOOL.description.includes(line));
    // A taxed type is no longer offered.
    const taxed = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(applied(authored, declare(open_item_fixture_js_1.NOTE))));
    strict_1.default.deepEqual(taxed.documentTaxTargets ?? [], []);
});
function scripted(inputs) {
    let turn = 0;
    return {
        modelId: 'scripted',
        next(request) {
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)(inputs.slice(Math.min(turn, inputs.length - 1))));
            const input = inputs[Math.min(turn, inputs.length - 1)];
            turn += 1;
            return Promise.resolve({
                text: '',
                toolCalls: [
                    {
                        id: `call-${String(turn)}`,
                        name: customization.DRAFT_CUSTOMIZATION_TOOL,
                        input,
                    },
                ],
            });
        },
    };
}
(0, node_test_1.default)('the dated document-tax eval cases score a scripted model', async () => {
    strict_1.default.ok('declareDocumentTax' in build_eval_cases_js_1.EVAL_CASE_EXCEPTIONS, 'the kind names where its cases are');
    const { authored } = taxable();
    const definition = (0, index_js_1.normalizeApplicationPackage)(authored);
    const targets = customization.customizationTargets(definition);
    const answers = {
        DT01: declare(open_item_fixture_js_1.NOTE, { taxPoint: true }),
        DT02: {
            kind: 'unsupported',
            missingCapability: 'tax on a document type that is not issued with lines',
        },
    };
    strict_1.default.deepEqual(Object.keys(answers).sort(), build_eval_cases_js_1.DOCUMENT_TAX_CASES.map((c) => c.id).sort());
    for (const c of build_eval_cases_js_1.DOCUMENT_TAX_CASES) {
        const drafted = await customization.draftPatchFromRequest(scripted([answers[c.id]]), c.request, targets, { definition });
        if (c.expect.outcome === 'documentTax') {
            strict_1.default.equal(drafted.status, 'parsed', JSON.stringify(drafted));
            if (drafted.status !== 'parsed')
                continue;
            const result = customization.applyCustomizationPatches(authored, [
                drafted.patch,
            ]);
            strict_1.default.ok(result.status === 'applied', JSON.stringify(result));
            strict_1.default.deepEqual((0, build_eval_cases_js_1.documentTaxMisses)(c.expect, result.authored), [], c.id);
            // The scorer fails a draft that misses what was asked.
            const plain = customization.applyCustomizationPatches(authored, [
                parse(declare(open_item_fixture_js_1.NOTE)),
            ]);
            strict_1.default.ok(plain.status === 'applied');
            strict_1.default.notDeepEqual((0, build_eval_cases_js_1.documentTaxMisses)(c.expect, plain.authored), []);
        }
        else {
            strict_1.default.equal(c.expect.outcome, 'unsupported');
            strict_1.default.equal(drafted.status, 'unsupported', JSON.stringify(drafted));
            if (c.expect.outcome !== 'unsupported' ||
                drafted.status !== 'unsupported')
                continue;
            const text = `${drafted.missingCapability ?? ''} ${drafted.message}`;
            strict_1.default.ok(c.expect.capabilities.some((bucket) => build_eval_cases_js_1.CAPABILITY_BUCKETS[bucket].test(text)), text);
        }
    }
});
