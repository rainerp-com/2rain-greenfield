"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SCREENS-UPGRADE-1: a form field that shows only for some answers of another:
 * one more edit of the existing layout change, offered alike by the screen and
 * the drafter. It arranges a form; it never becomes a check.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const ai_draft_kinds_js_1 = require("../../packages/customization/src/ai-draft-kinds.js");
const layout_admission_js_1 = require("../../packages/postgres-provider/src/layout-admission.js");
const fill_form_fixture_js_1 = require("../helpers/fill-form-fixture.js");
const FORM = 'northstar.app:surface.custom_site_visit_form';
const KIND = (0, fill_form_fixture_js_1.visitField)('kind');
const NOTES = (0, fill_form_fixture_js_1.visitField)('notes');
const plain = (0, fill_form_fixture_js_1.fillFormApplication)(() => []);
const target = () => (0, fill_form_fixture_js_1.layoutOf)(plain.authored, FORM, 'create');
const answer = (label) => target()
    .answers.find((one) => one.field === KIND)
    .values.find((value) => value.label === label).value;
const wait = (member, on, ...values) => ({
    action: 'showWhen',
    member,
    when: on === undefined ? null : (0, index_js_1.showWhenCondition)(on, values, false),
});
const waiting = (0, fill_form_fixture_js_1.fillFormApplication)((authored) => [
    (0, index_js_2.layoutCommand)((0, fill_form_fixture_js_1.layoutOf)(authored, FORM, 'create'), wait(NOTES, KIND, answer('Repair'), answer('Audit'))),
]);
(0, node_test_1.default)('the form keeps the choice, and showing it always gives the same layout back', () => {
    const now = (0, fill_form_fixture_js_1.layoutOf)(waiting.authored, FORM, 'create');
    strict_1.default.deepEqual(now.body.showWhen, [
        {
            field: NOTES,
            when: (0, index_js_1.showWhenCondition)(KIND, [answer('Repair'), answer('Audit')], false),
        },
    ]);
    strict_1.default.deepEqual((0, index_js_1.showWhenAnswers)(now.body.showWhen[0]), {
        on: KIND,
        values: [answer('Repair'), answer('Audit')],
    });
    const always = (0, index_js_2.layoutCommand)(now, wait(NOTES, undefined));
    strict_1.default.equal(always.resultLayoutDigest, (0, index_js_1.layoutDigest)(target().body));
    strict_1.default.throws(() => (0, index_js_2.layoutCommand)(target(), wait(NOTES, undefined)), /always shows already/u);
});
(0, node_test_1.default)('what would hide something needed is refused by name', () => {
    const refused = (...command) => {
        let said = '';
        try {
            (0, fill_form_fixture_js_1.fillFormApplication)((authored) => [
                (0, index_js_2.layoutCommand)((0, fill_form_fixture_js_1.layoutOf)(authored, FORM, 'create'), wait(...command)),
            ]);
        }
        catch (error) {
            said = String(error.message);
        }
        return said;
    };
    strict_1.default.match(refused((0, fill_form_fixture_js_1.visitField)('name'), KIND, answer('Repair')), /must be filled in/u);
    strict_1.default.match(refused(NOTES, (0, fill_form_fixture_js_1.visitField)('fee'), '1'), /no list of choices/u);
    strict_1.default.match(refused(KIND, KIND, answer('Repair')), /only sometimes/u);
    strict_1.default.match(refused(NOTES, KIND, 'nowhere'), /listed answer/u);
    // What the form cannot follow while somebody fills it in is refused.
    const field = {
        schemaVersion: 'v6',
        kind: 'field',
        fieldId: KIND,
        select: 'value',
    };
    strict_1.default.throws(() => (0, fill_form_fixture_js_1.fillFormApplication)((authored) => [
        (0, index_js_2.layoutCommand)((0, fill_form_fixture_js_1.layoutOf)(authored, FORM, 'create'), {
            action: 'showWhen',
            member: NOTES,
            when: { schemaVersion: 'v6', kind: 'required', operand: field },
        }),
    ]), /several answers of one other field/u);
    // A record page has nothing to answer.
    const page = (0, fill_form_fixture_js_1.layoutOf)(plain.authored, FORM.replace(/_form$/u, '_detail'), 'detail');
    strict_1.default.equal(page.answers, undefined);
});
(0, node_test_1.default)('an older reader refuses the layout instead of showing every field', () => {
    const surfaces = waiting.authored
        .surfaces;
    const problem = (floor) => (0, layout_admission_js_1.layoutBindingsProblem)({ surfaces }, floor, {}, {});
    strict_1.default.match(problem(index_js_1.LAYOUT_SHOW_WHEN_SURFACE_READER - 1) ?? '', /reader floor/u);
    strict_1.default.doesNotMatch(problem(index_js_1.LAYOUT_SHOW_WHEN_SURFACE_READER) ?? '', /reader floor/u);
});
(0, node_test_1.default)('a saved change that holds the first writing is still read, and goes live as it was approved', () => {
    const layout = target();
    const made = (0, index_js_2.layoutCommand)(layout, wait(NOTES, KIND, answer('Repair'), answer('Audit')));
    const { when, ...edit } = made.edits[0];
    strict_1.default.ok(when);
    const values = [answer('Repair'), answer('Audit')];
    const body = {
        ...layout.body,
        showWhen: [{ field: NOTES, on: KIND, values }],
    };
    const old = index_js_2.LayoutRevisionSchema.parse({
        ...made,
        edits: [{ ...edit, on: KIND, values }],
        resultLayoutDigest: (0, index_js_1.layoutDigest)(body),
    });
    const now = (0, fill_form_fixture_js_1.layoutOf)((0, fill_form_fixture_js_1.fillFormApplication)(() => [old]).authored, FORM, 'create');
    strict_1.default.deepEqual(now.body.showWhen, body.showWhen);
    strict_1.default.equal((0, index_js_2.layoutCommand)(now, wait(NOTES, undefined)).resultLayoutDigest, (0, index_js_1.layoutDigest)(layout.body));
    // Both writings at once, or neither, is no change.
    for (const both of [{ ...edit, on: KIND, values, when: null }, edit])
        strict_1.default.equal(index_js_2.LayoutRevisionSchema.safeParse({ ...made, edits: [both] }).success, false);
});
(0, node_test_1.default)('the drafter may ask for exactly what the screen offers', () => {
    strict_1.default.ok(ai_draft_kinds_js_1.DRAFTER_SELECTION_SCHEMAS.addLayoutRevision.safeParse({
        kind: 'addLayoutRevision',
        surface: FORM,
        mode: 'create',
        layoutEdit: wait(NOTES, KIND, answer('Repair')),
    }).success);
});
