"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// ROLE-SHARED-2: "is this name there already?" is one more edit of a form's
// layout, made and taken off by the screen and the drafter with one command.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const layout_admission_js_1 = require("../../packages/postgres-provider/src/layout-admission.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const open_item_fixture_js_1 = require("../helpers/open-item-fixture.js");
const role_shared_design_js_1 = require("../helpers/role-shared-design.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const without_line_numbers_js_1 = require("../helpers/without-line-numbers.js");
const plain = (0, fill_form_fixture_js_1.fillFormApplication)(() => []);
const asks = (0, fill_form_fixture_js_1.fillFormApplication)((authored) => [
    (0, index_js_2.layoutCommand)((0, fill_form_fixture_js_1.layoutOf)(authored, fill_form_fixture_js_1.NOTE_FORM, 'create'), {
        action: 'askSameName',
    }),
]);
(0, node_test_1.default)('asking and not asking round-trips to the same form', () => {
    const before = (0, fill_form_fixture_js_1.layoutOf)(plain.authored, fill_form_fixture_js_1.NOTE_FORM, 'create');
    const now = (0, fill_form_fixture_js_1.layoutOf)(asks.authored, fill_form_fixture_js_1.NOTE_FORM, 'create');
    strict_1.default.equal(now.body.sameName, true);
    const off = (0, index_js_2.layoutCommand)(now, { action: 'skipSameName' });
    strict_1.default.equal(off.resultLayoutDigest, (0, index_js_1.layoutDigest)(before.body));
    strict_1.default.throws(() => (0, index_js_2.layoutCommand)(now, { action: 'askSameName' }), /asked on this form already/u);
    strict_1.default.throws(() => (0, index_js_2.layoutCommand)((0, fill_form_fixture_js_1.layoutOf)(plain.authored, 'northstar.app:surface.custom_call_note_detail', 'detail'), { action: 'askSameName' }), /Only a form/u);
});
(0, node_test_1.default)('it is offered only where a name can be asked about', () => {
    const { authored } = (0, open_item_fixture_js_1.openItemAuthored)({ extraPatches: role_shared_design_js_1.sharedDesign });
    const formOf = (type) => (0, fill_form_fixture_js_1.layoutOf)(authored, `northstar.app:surface.${type}_form`, 'create');
    strict_1.default.equal(formOf('custom_insurer').asksName, true);
    strict_1.default.equal(formOf('party').asksName, true);
    // Saved step by step with its lines: that form is not asked when it is saved.
    const withLines = formOf('custom_underwriter');
    strict_1.default.equal(withLines.asksName, undefined);
    strict_1.default.throws(() => (0, index_js_2.layoutCommand)(withLines, { action: 'askSameName' }), /nothing to ask/u);
});
(0, node_test_1.default)('the drafter may ask for exactly what the screen offers', () => {
    for (const action of ['askSameName', 'skipSameName'])
        strict_1.default.ok(ai_draft_kinds_js_1.DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
            kind: 'addLayoutRevision',
            surface: fill_form_fixture_js_1.NOTE_FORM,
            mode: 'create',
            layoutEdit: { action },
        }).success);
});
(0, node_test_1.default)('only a reader that knows the question serves a form that asks it', () => {
    const floorOf = (built) => {
        const authored = (0, without_line_numbers_js_1.withoutNumberInputs)(built.authored);
        return (0, composed_application_runtime_js_1.parseCompiledApplication)((0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_2.customPermissionBindings)(authored))).application.compiled.bundle.releaseManifest.projections.find(({ familyId }) => familyId === 'northstar.compiler:projection-family.surface-manifest').requiredRuntimeCapability.minimumVersion;
    };
    strict_1.default.equal(floorOf(asks), index_js_1.LAYOUT_SAME_NAME_SURFACE_READER);
    strict_1.default.ok(floorOf(plain) < index_js_1.LAYOUT_SAME_NAME_SURFACE_READER);
    strict_1.default.match((0, layout_admission_js_1.layoutBindingsProblem)({ surfaces: asks.authored.surfaces }, index_js_1.LAYOUT_SAME_NAME_SURFACE_READER - 1, {}, {}), /reader floor/u);
});
