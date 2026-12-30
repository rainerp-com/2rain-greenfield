"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * G13 through the Customize members (rule 12): `addDerivedValue` offers the
 * count, min, max, `where` and `window` of a total inside its own schema and
 * guidance; a scripted (fake) model drafts them from plain English; the
 * member places them and they bind to exactly the hand-written fixture; the
 * approver reads the operator, the records counted, the filter and the
 * window. `addValidation` lists a record's totals and compares a field with
 * one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const formula_validation_bindings_js_1 = require("../../packages/canonical-model/src/formula-validation-bindings.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const filtered_aggregates_fixture_js_1 = require("../helpers/filtered-aggregates-fixture.js");
const DRAFTED = { kind: 'changeSet', patches: filtered_aggregates_fixture_js_1.aggregatePatches };
function scripted(toolInput, seen) {
    let index = 0;
    return {
        modelId: 'scripted',
        next(request) {
            seen.push(JSON.stringify(request));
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
(0, node_test_1.default)('G13 drafter: the member offers count, where and window, and plain English drafts three totals as one change set', async () => {
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)((0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ aggregates: false })));
    const seen = [];
    const result = await (0, index_js_2.draftPatchFromRequest)(scripted(DRAFTED, seen), 'On work orders, show how many linked visits are not Done, the hours of the visits in the 7 days before the start, and the longest visit.', targets);
    for (const phrase of [
        '(no aggregandFieldId)',
        'of the records linking to it (relationId is their link)',
        'last 30 days = from start shift -30 days',
        'operator present/absent need no value',
    ])
        strict_1.default.ok(seen.some((text) => text.includes(phrase)), `the drafter is not told ${phrase}`);
    strict_1.default.ok(result.status === 'parsed' && result.patch.kind === 'changeSet', JSON.stringify(result));
});
(0, node_test_1.default)('G13 member: the placed totals bind to the fixture, and the approver reads the operator, the records, the filter and the window', () => {
    const base = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)({ aggregates: false });
    const applied = (0, index_js_2.applyCustomizationPatches)(base, [
        index_js_2.CustomizationPatchSchema.parse(DRAFTED),
    ]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    const placed = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
    const fixture = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)((0, filtered_aggregates_fixture_js_1.workOrderAuthored)()));
    strict_1.default.ok(placed.status === 'bound' && fixture.status === 'bound');
    strict_1.default.deepEqual([...placed.binding.rollups.get(filtered_aggregates_fixture_js_1.ORDER)], [...fixture.binding.rollups.get(filtered_aggregates_fixture_js_1.ORDER)]);
    const text = JSON.stringify((0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: base,
        storage: [],
        to: authored,
    }));
    for (const phrase of [
        'as the count of the live Visit records that link to it, counting only those where “Status” is not “Done”',
        'as the sum of “Hours” over the live Visit records that link to it, counting only those whose “Visit date” is from “Start” − 7 days (included) to “Start” (not included)',
        'as the largest “Hours” over the live Visit records that link to it',
    ])
        strict_1.default.ok(text.includes(phrase), `the diff does not say ${phrase}`);
});
(0, node_test_1.default)('G13 addValidation: a record lists its totals, and a scripted model compares a field with one; the drafted rule binds', async () => {
    const authored = (0, filtered_aggregates_fixture_js_1.workOrderAuthored)();
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)(authored));
    const target = targets.validationTargets?.find(({ entityId }) => entityId === filtered_aggregates_fixture_js_1.ORDER);
    strict_1.default.ok(target?.totals?.some(({ fieldId }) => fieldId === filtered_aggregates_fixture_js_1.RECENT_HOURS), 'the totals are not offered to the validation drafter');
    const seen = [];
    const result = await (0, index_js_2.draftPatchFromRequest)(scripted({
        kind: 'addValidation',
        entity: filtered_aggregates_fixture_js_1.ORDER,
        validation: {
            fieldId: (0, filtered_aggregates_fixture_js_1.o)('hour_limit'),
            check: 'compareFields',
            operator: 'greaterThanOrEqual',
            otherFieldId: filtered_aggregates_fixture_js_1.RECENT_HOURS,
            message: 'The hour limit is below the recent hours.',
        },
    }, seen), 'A work order hour limit can never be below its recent hours.', targets);
    strict_1.default.ok(seen.some((text) => /Totals [^\n]*custom_work_order_recent_hours/u.test(text)), 'the prompt does not list the totals');
    strict_1.default.ok(result.status === 'parsed', JSON.stringify(result));
    const applied = (0, index_js_2.applyCustomizationPatches)(authored, [result.patch]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const normalized = (0, index_js_1.normalizeApplicationPackage)(applied.authored);
    const rule = normalized.formulaRules.at(-1);
    const bound = (0, formula_validation_bindings_js_1.bindLiteralValidation)(rule, normalized);
    strict_1.default.ok(bound.status === 'bound', JSON.stringify(bound));
    strict_1.default.equal(bound.binding.aggregates?.[0]?.fieldId, filtered_aggregates_fixture_js_1.RECENT_HOURS);
});
