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
 * MADE-PLAN-1, part 2: "keep the planned cost when it is opened": the
 * declaration, its refusals, its sentences, and the form and the drafter.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const line_stock_js_1 = require("../../packages/canonical-model/src/line-stock.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const declare_cost_plan_js_1 = require("../../packages/customization/src/apply/declare-cost-plan.js");
const index_js_2 = require("../../packages/customization/src/change-kinds/index.js");
const build_eval_cases_js_1 = require("../agent/build-eval-cases.js");
const made_plan_js_1 = require("../helpers/made-plan.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const plain = (0, made_plan_js_1.withoutPlan)();
const kept = (0, part_for_record_designs_js_1.changed)(plain, made_plan_js_1.KEEPING);
const refused = (authored, patch) => {
    const applied = customization.applyCustomizationPatches(authored, [customization.CustomizationPatchSchema.parse(patch)], undefined, true);
    strict_1.default.equal(applied.status, 'refused');
    strict_1.default.equal(applied.code, 'CUSTOMIZE_COST_PLAN_INVALID');
    return applied.message;
};
(0, node_test_1.default)('one key on the lines that take stock, and nothing without it', () => {
    strict_1.default.equal((0, line_stock_js_1.hasCostPlan)(plain), false);
    const definition = (0, index_js_1.normalizeApplicationPackage)(kept);
    strict_1.default.equal((0, line_stock_js_1.hasCostPlan)(definition), true);
    const host = (0, line_stock_js_1.lineStockBindings)(definition).find(({ binding }) => binding.host.entity === (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB)).binding.host;
    strict_1.default.deepEqual(host.costPlan, {
        state: `${part_for_record_designs_js_1.ns}derived_state_field.machine.${part_for_record_designs_js_1.JOB}`,
        states: [made_plan_js_1.KEEPING.stage],
    });
    strict_1.default.deepEqual((0, part_for_record_designs_js_1.changed)(kept, {
        kind: made_plan_js_1.KEEPING.kind,
        entity: made_plan_js_1.KEEPING.entity,
        keeping: 'no',
    }), plain);
    for (const key of ['permissions', 'surfaces', 'relations'])
        strict_1.default.deepEqual(kept[key], plain[key]);
});
(0, node_test_1.default)('what it refuses, each in words', () => {
    strict_1.default.match(refused(plain, { ...made_plan_js_1.KEEPING, entity: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ORDER) }), /whose lines take stock and put its cost on the record/u);
    strict_1.default.match(refused(plain, { ...made_plan_js_1.KEEPING, stage: `${part_for_record_designs_js_1.ns}state.${part_for_record_designs_js_1.JOB}_draft` }), /not the one a new record starts in/u);
    strict_1.default.match(refused(kept, made_plan_js_1.KEEPING), /kept at that stage already/u);
    strict_1.default.match(refused(plain, { ...made_plan_js_1.KEEPING, keeping: 'no' }), /No plan of the cost is kept/u);
});
(0, node_test_1.default)('the approver reads what is kept, who sees it, and what it leaves out', () => {
    const said = (0, declare_cost_plan_js_1.costPlanSentences)(plain, kept).join(' ');
    strict_1.default.match(said, /When a “Jobs” moves to “Open”/u);
    strict_1.default.match(said, /only to people who may see what items cost/u);
    strict_1.default.match(said, /Hours and overhead are in neither figure/u);
    strict_1.default.match(said, /no permission is added/u);
    strict_1.default.deepEqual((0, declare_cost_plan_js_1.costPlanSentences)(kept, kept), []);
    strict_1.default.match((0, declare_cost_plan_js_1.costPlanSentences)(kept, plain)[0], /no longer keeps/u);
});
(0, node_test_1.default)('the form and the drafter propose the same change', async () => {
    const targets = customization.customizationTargets((0, index_js_1.normalizeApplicationPackage)(plain));
    const offers = customization.changeKindOffers(index_js_2.costPlanKind, targets);
    strict_1.default.deepEqual(offers.map((o) => o.label), ['Jobs']);
    const { keeping, stage } = made_plan_js_1.KEEPING;
    const input = customization.changeKindFormInput(index_js_2.costPlanKind, offers[0], {
        keeping,
        stage,
    });
    strict_1.default.deepEqual(input, made_plan_js_1.KEEPING);
    const [built] = customization.changeKindMembers(index_js_2.costPlanKind, input, targets);
    const scored = build_eval_cases_js_1.BUILD_CASES.find((c) => c.id === 'CP01');
    let step = 0;
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['declareCostPlan'] },
        },
        { name: customization.DRAFT_CUSTOMIZATION_TOOL, input },
    ];
    const model = {
        modelId: 'scripted',
        next() {
            const answer = answers[step++];
            return Promise.resolve({
                text: answer ? '' : 'no tool',
                toolCalls: answer ? [{ id: `c${String(step)}`, ...answer }] : [],
            });
        },
    };
    const result = await customization.draftPatchFromRequest(model, scored.request, targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in result && result.status === 'parsed', JSON.stringify(result).slice(0, 400));
    strict_1.default.deepEqual(result.patch, built);
    strict_1.default.ok(scored.expect.outcome === 'costPlan');
    strict_1.default.equal((0, build_eval_cases_js_1.dueDraftProblem)(scored.expect, result.patch), null);
});
