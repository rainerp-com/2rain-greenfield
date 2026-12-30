"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X7 through the Customize member `addDerivedValue` (rule 12): the drafter is
 * offered the date-maths terms inside the member's own schema and guidance,
 * a scripted (fake) model drafts them from plain English, the member places
 * them, and the placed declarations bind to exactly the hand-written fixture.
 * The approver reads each duration's unit, ends and rounding.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const date_maths_fixture_js_1 = require("../helpers/date-maths-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
function scripted(toolInput, seen) {
    let index = 0;
    return {
        modelId: 'scripted',
        next(request) {
            // The whole tool list: the member's guidance is its description.
            seen.push(request.system + JSON.stringify(request.tools));
            // DRAFT-BUDGET-1: the first stage chooses the kinds the draft uses.
            if ((0, drafting_kind_choice_js_1.choosesKinds)(request))
                return Promise.resolve((0, drafting_kind_choice_js_1.kindChoice)([toolInput]));
            index += 1;
            return Promise.resolve({
                text: '',
                toolCalls: index === 1
                    ? [
                        {
                            id: 'call-1',
                            input: toolInput,
                            name: index_js_2.DRAFT_CUSTOMIZATION_TOOL,
                        },
                    ]
                    : [],
            });
        },
    };
}
(0, node_test_1.default)('X7 drafter: the member offers durations and shifts, and plain English drafts them as one change set', async () => {
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)((0, date_maths_fixture_js_1.dateMathsPatchedAuthored)()));
    const seen = [];
    const result = await (0, index_js_2.draftPatchFromRequest)(scripted(date_maths_fixture_js_1.DRAFTED_DATE_MATHS, seen), 'On rental lines, work out the hours between out and back, the days charged (a part day counts as a whole day), the charge as hours times the hourly rate, the warranty end as the sold date plus the warranty days, and the due-back time two days after out.', targets);
    // DRAFT-BUDGET-1: the catalog stage's one line names the date maths, so a
    // date-only request still chooses the member.
    strict_1.default.ok(seen[0].includes('- addDerivedValue: A value the system computes: a number, a total, a date moved by days, or the time between two dates.'), 'the catalog line does not offer date maths');
    // The guidance and the member's schema (a JSON string in the tool list).
    for (const phrase of [
        'counts a part day as a whole',
        'warranty end = sold + 365 days',
        '\\"ceiling\\"',
    ])
        strict_1.default.ok(seen.some((text) => text.includes(phrase)), `the drafter is not told ${phrase}`);
    strict_1.default.ok(result.status === 'parsed' && result.patch.kind === 'changeSet', JSON.stringify(result));
});
(0, node_test_1.default)('X7 member: the placed date maths binds to exactly the fixture, and the approver reads each unit and rounding', () => {
    const patch = index_js_2.CustomizationPatchSchema.parse(date_maths_fixture_js_1.DRAFTED_DATE_MATHS);
    const applied = (0, index_js_2.applyCustomizationPatches)((0, date_maths_fixture_js_1.dateMathsPatchedAuthored)(), [
        patch,
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    const placed = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
    const fixture = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)((0, date_maths_fixture_js_1.dateMathsAuthored)({ validation: false })));
    strict_1.default.ok(placed.status === 'bound', JSON.stringify(placed));
    strict_1.default.ok(fixture.status === 'bound');
    strict_1.default.deepEqual([...placed.binding.derived.get(line_totals_fixture_js_1.LINES)], [...fixture.binding.derived.get(line_totals_fixture_js_1.LINES)], 'the member placed different date maths');
    const text = JSON.stringify((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, date_maths_fixture_js_1.dateMathsPatchedAuthored)(),
        storage: [],
        to: authored,
    }));
    for (const phrase of [
        'the hours from “Out” to “Back”, rounded half away from zero to 2 decimal places',
        'the days from “Out” to “Back”, rounded up to 0 decimal places, counted on the calendar',
        '(“Sold” + “Warranty days” calendar days)',
        'a missing date or time leaves it blank',
    ])
        strict_1.default.ok(text.includes(phrase), `the diff does not say ${phrase}`);
    // A malformed term never reaches the binder.
    strict_1.default.equal(index_js_2.CustomizationPatchSchema.safeParse({
        ...date_maths_fixture_js_1.DRAFTED_DATE_MATHS,
        patches: [
            {
                kind: 'addDerivedValue',
                schemaVersion: 'v6',
                entity: line_totals_fixture_js_1.LINES,
                value: {
                    kind: 'derived',
                    fieldId: line_totals_fixture_js_1.LINES,
                    expression: {
                        kind: 'duration',
                        unit: 'weeks',
                        from: { kind: 'field', fieldId: line_totals_fixture_js_1.LINES },
                        to: { kind: 'field', fieldId: line_totals_fixture_js_1.LINES },
                        scale: 0,
                        rounding: 'ceiling',
                    },
                },
            },
        ],
    }).success, false);
});
