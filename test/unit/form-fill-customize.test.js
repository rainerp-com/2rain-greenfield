"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// FILL-FROM-FILE-2: hiding and showing "Fill from file" is one more edit of the
// existing layout change; the screen and the drafter build it with one command.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const layout_admission_js_1 = require("../../packages/postgres-provider/src/layout-admission.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const index_js_3 = require("../../packages/customization/src/index.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const plain = (0, fill_form_fixture_js_1.fillFormApplication)(() => []);
const hidden = (0, fill_form_fixture_js_1.fillFormApplication)();
const manifest = (built) => {
    // The shipped Tasks ask for lots and serials, a later reader (154).
    const authored = (0, without_line_numbers_js_1.withoutNumberInputs)(built.authored);
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_3.customPermissionBindings)(authored))).application;
    const family = 'northstar.compiler:projection-family.surface-manifest';
    return {
        minimumVersion: compiled.bundle.releaseManifest.projections.find((projection) => projection.familyId === family).requiredRuntimeCapability.minimumVersion,
        payload: { surfaces: built.authored.surfaces },
    };
};
(0, node_test_1.default)('hiding and showing the button round-trips to the same layout', () => {
    const before = (0, fill_form_fixture_js_1.layoutOf)(plain.authored, fill_form_fixture_js_1.NOTE_FORM, 'create');
    const now = (0, fill_form_fixture_js_1.layoutOf)(hidden.authored, fill_form_fixture_js_1.NOTE_FORM, 'create');
    strict_1.default.equal(now.body.fillFromFile, false);
    const shown = (0, index_js_2.layoutCommand)(now, { action: 'showFill' });
    strict_1.default.equal(shown.resultLayoutDigest, (0, index_js_1.layoutDigest)(before.body));
    strict_1.default.throws(() => (0, index_js_2.layoutCommand)(now, { action: 'hideFill' }), /already hidden/u);
    strict_1.default.throws(() => (0, index_js_2.layoutCommand)((0, fill_form_fixture_js_1.layoutOf)(plain.authored, 'northstar.app:surface.custom_call_note_detail', 'detail'), { action: 'hideFill' }), /Only a form/u);
});
(0, node_test_1.default)('the drafter may ask for exactly what the screen offers', () => {
    for (const action of ['hideFill', 'showFill'])
        strict_1.default.ok(ai_draft_kinds_js_1.DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
            kind: 'addLayoutRevision',
            surface: fill_form_fixture_js_1.NOTE_FORM,
            mode: 'create',
            layoutEdit: { action },
        }).success);
});
(0, node_test_1.default)('a stale edit is refused', () => {
    const target = (0, fill_form_fixture_js_1.layoutOf)(plain.authored, fill_form_fixture_js_1.NOTE_FORM, 'create');
    const patch = (0, index_js_2.draftLayoutRevision)(target, [
        {
            kind: 'fillFromFile',
            schemaVersion: 'v6',
            id: target.body.slotId,
            parent: target.body.slotId,
            shown: false,
        },
    ]);
    strict_1.default.ok(index_js_2.CustomizationPatchSchema.safeParse(patch).success);
    strict_1.default.throws(() => (0, fill_form_fixture_js_1.fillFormApplication)(() => [
        patch,
        { ...patch, revisionId: '3c02d328-d170-471c-923d-9606f802a5f9' },
    ]), /predecessor/u);
});
(0, node_test_1.default)('only a reader that knows the choice may serve a form that hides the button', () => {
    const { minimumVersion, payload } = manifest(hidden);
    strict_1.default.equal(minimumVersion, index_js_1.LAYOUT_FILL_SURFACE_READER);
    strict_1.default.ok(manifest(plain).minimumVersion < index_js_1.LAYOUT_FILL_SURFACE_READER);
    strict_1.default.match((0, layout_admission_js_1.layoutBindingsProblem)(payload, minimumVersion - 1, {}, {}), /reader floor/u, 'a reader that would show the hidden button may serve the release');
});
