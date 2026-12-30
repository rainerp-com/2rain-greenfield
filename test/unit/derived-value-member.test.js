"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * X12 Customize member `addDerivedValue` (rule 12): the drafter emits a whole
 * chain from plain English through a scripted (fake) model, the member
 * places each declaration, and the placed chain binds to exactly what the
 * hand-written fixture declares. The member never invents an ID: a total's
 * ID comes from its label, and an expression names a total by label.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_totals_js_1 = require("../../packages/canonical-model/src/line-totals.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const derived_chains_fixture_js_1 = require("../helpers/derived-chains-fixture.js");
const drafting_kind_choice_js_1 = require("../helpers/drafting-kind-choice.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const f = (fieldId) => ({ kind: 'field', fieldId });
const op = (operator, left, right) => ({
    kind: 'arithmetic',
    operator,
    left,
    right,
});
const member = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value,
});
function scripted(toolInput, seen) {
    let index = 0;
    return {
        modelId: 'scripted',
        next(request) {
            seen.push(request.system +
                JSON.stringify(request.tools.map((tool) => tool.inputSchema ?? tool)));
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
(0, node_test_1.default)('X12 drafter: plain English drafts the whole chain as one change set the patch parser reads', async () => {
    const targets = (0, index_js_2.customizationTargets)((0, index_js_1.normalizeApplicationPackage)((0, derived_chains_fixture_js_1.chainPatchedAuthored)()));
    const seen = [];
    const result = await (0, index_js_2.draftPatchFromRequest)(scripted(derived_chains_fixture_js_1.DRAFTED_CHAIN, seen), 'On rental contracts, compute each line amount as days times daily rate, the allowance as the discount percent of it, the net as amount less allowance, a subtotal of line nets, and a grand total of subtotal plus freight.', targets);
    strict_1.default.ok(seen.some((text) => text.includes('addDerivedValue')), 'the drafter does not offer the member');
    // DRAFT-BUDGET-1: the catalog stage lists the member in one line; its
    // schema is offered only once chosen.
    strict_1.default.ok(seen[0].includes('- addDerivedValue: '), 'the catalog does not list the member');
    strict_1.default.ok(!seen[0].includes('"derivedTotal"') && seen[1].includes('"derivedTotal"'), "the member's schema is offered before it is chosen");
    strict_1.default.ok(result.status === 'parsed' && result.patch.kind === 'changeSet', JSON.stringify(result));
});
(0, node_test_1.default)('X12 member: the placed chain binds to exactly the fixture declarations, the total named by its label', () => {
    const patch = index_js_2.CustomizationPatchSchema.parse(derived_chains_fixture_js_1.DRAFTED_CHAIN);
    const applied = (0, index_js_2.applyCustomizationPatches)((0, derived_chains_fixture_js_1.chainPatchedAuthored)(), [patch]);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = applied.authored;
    const placed = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)(authored));
    const fixture = (0, line_totals_js_1.bindLineTotals)((0, index_js_1.normalizeApplicationPackage)((0, derived_chains_fixture_js_1.chainAuthored)({ validations: false })));
    strict_1.default.ok(placed.status === 'bound' && fixture.status === 'bound');
    strict_1.default.deepEqual([...placed.binding.derived.get(line_totals_fixture_js_1.LINES)], [...fixture.binding.derived.get(line_totals_fixture_js_1.LINES)], 'the member placed a different chain');
    strict_1.default.deepEqual(placed.binding.rollups.get(line_totals_fixture_js_1.CONTRACT).map((r) => r.fieldId), [derived_chains_fixture_js_1.SUBTOTAL]);
    const total = placed.binding.derivedTotals.get(line_totals_fixture_js_1.CONTRACT);
    strict_1.default.deepEqual(total.map((t) => t.expression), [op('add', f(derived_chains_fixture_js_1.SUBTOTAL), f(derived_chains_fixture_js_1.FREIGHT))], 'the derived total did not resolve its total by label');
    strict_1.default.equal(total[0].fieldId, (0, line_totals_fixture_js_1.h)('grand_total'));
    strict_1.default.equal(derived_chains_fixture_js_1.GRAND_TOTAL, (0, line_totals_fixture_js_1.h)('grand_total'));
    // Compiles as a tenant would get it, with the chain's floors.
    strict_1.default.equal((0, line_totals_fixture_js_1.compileRental)(authored).status, 'compiled');
    // The approver reads each computation in plain language.
    const diff = (0, index_js_2.renderReleaseDiff)({
        diff: { changes: [] },
        from: (0, derived_chains_fixture_js_1.chainPatchedAuthored)(),
        storage: [],
        to: authored,
    });
    const text = JSON.stringify(diff);
    for (const phrase of [
        'Computes “Net”',
        'as the sum of “Net” over its live lines',
        'Shows “Grand total”',
        'Fixes “Currency”',
        // X12 fix round: every absence default is shown to the approver.
        'A missing “Discount” counts as 0.',
        'A missing “Freight” counts as 0.',
    ])
        strict_1.default.ok(text.includes(phrase), `the diff does not say ${phrase}`);
});
(0, node_test_1.default)('X12 member: a value named by an unknown label, a field that is not the tenant’s, and a repeated total refuse', () => {
    const unknown = index_js_2.CustomizationPatchSchema.parse(member(line_totals_fixture_js_1.CONTRACT, {
        kind: 'derivedTotal',
        label: 'Total',
        expression: op('add', { kind: 'value', label: 'Missing' }, f(derived_chains_fixture_js_1.FREIGHT)),
        scale: 2,
    }));
    const refused = (0, index_js_2.applyCustomizationPatches)((0, derived_chains_fixture_js_1.chainPatchedAuthored)(), [unknown]);
    strict_1.default.ok(refused.status === 'refused' &&
        refused.message ===
            'No total or derived total of this record is named Missing.', JSON.stringify(refused));
    const firstParty = (0, index_js_2.applyCustomizationPatches)((0, derived_chains_fixture_js_1.chainPatchedAuthored)(), [
        index_js_2.CustomizationPatchSchema.parse(member(line_totals_fixture_js_1.CONTRACT, {
            kind: 'createOnly',
            fieldId: 'northstar.app:field.party_name',
        })),
    ]);
    strict_1.default.equal(firstParty.status, 'refused');
    const twice = index_js_2.CustomizationPatchSchema.parse(derived_chains_fixture_js_1.DRAFTED_CHAIN.patches[4]);
    const repeated = (0, index_js_2.applyCustomizationPatches)((0, derived_chains_fixture_js_1.chainPatchedAuthored)(), [
        twice,
        twice,
    ]);
    strict_1.default.equal(repeated.status, 'refused');
    strict_1.default.equal((0, index_js_2.parseCustomizationPatch)({ ...derived_chains_fixture_js_1.DRAFTED_CHAIN.patches[1], extra: 1 }).status, 'invalid');
});
