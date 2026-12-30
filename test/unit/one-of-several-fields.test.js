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
 * SMALL-GAPS-271, REPAIR S3: "at least one of these fields" over any number
 * of fields that may be empty is a rule the compiler proves: it finds a record
 * that keeps it and one that breaks it, for adding and for changing. No
 * database; `small-gaps-one-of-several` runs the same rules on one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const formula_validation_plan_js_1 = require("../../packages/compiler/src/formula-validation-plan.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const customization = __importStar(require("../../packages/customization/src/index.js"));
const render_js_1 = require("../../packages/customization/src/render.js");
const one_of_several_js_1 = require("../helpers/one-of-several.js");
const planOf = (...rules) => (0, formula_validation_plan_js_1.compileLiteralFormulaRules)((0, one_of_several_js_1.oneOfShop)(rules));
const proof = (plan) => {
    strict_1.default.equal(plan.status, 'compiled', plan.status === 'refused' ? plan.message : '');
    return plan.status === 'compiled' ? plan.payload.witnesses : [];
};
const empty = (values) => Object.values(values).every((value) => value === null);
for (const count of [2, 3, 4, 5])
    (0, node_test_1.default)(`a machine is known by one of ${String(count)} texts`, () => {
        const witnesses = proof(planOf((0, one_of_several_js_1.equipmentRule)(count)));
        strict_1.default.equal(witnesses.length, 2, 'adding and changing are both proved');
        for (const { satisfying, violating } of witnesses) {
            strict_1.default.equal(violating.length, 1);
            strict_1.default.ok(empty(violating[0].values), 'the refused one has none');
            strict_1.default.equal(Object.keys(satisfying.values).length, count);
            strict_1.default.ok(!empty(satisfying.values));
        }
    });
(0, node_test_1.default)('two such rules on one record are proved each by its own example', () => {
    const witnesses = proof(planOf((0, one_of_several_js_1.equipmentRule)(5), (0, one_of_several_js_1.contactRule)()));
    for (const { violating } of witnesses)
        strict_1.default.deepEqual(new Set(violating.map(({ message }) => message)), new Set(['Say how it is recognised.', 'Say how to reach them.']));
});
(0, node_test_1.default)('a field that is always filled is named, for the rule could refuse nothing', () => {
    const plan = planOf((0, one_of_several_js_1.equipmentRule)(3, ['name']));
    strict_1.default.equal(plan.status, 'refused');
    strict_1.default.match(plan.status === 'refused' ? plan.message : '', /^“Name” must always be filled in, so this rule would never refuse anything\. Leave it out of the rule\.$/u);
});
(0, node_test_1.default)('the form and the assistant propose the same rule, and the approver reads its fields', async () => {
    const without = (0, one_of_several_js_1.oneOfShop)([]);
    const targets = customization.customizationTargets(without);
    const target = targets.validationTargets.find(({ entityId }) => entityId === (0, one_of_several_js_1.entity)(one_of_several_js_1.MACHINE));
    const [serial, plate] = ['serial', 'plate'].map((one) => (0, one_of_several_js_1.field)(`${one_of_several_js_1.MACHINE}_${one}`));
    const message = 'Say how it is recognised.';
    const form = (ticked) => (0, customize_screen_js_1.patchFromForm)({
        kind: 'addValidation',
        entity: (0, one_of_several_js_1.entity)(one_of_several_js_1.MACHINE),
        check: 'atLeastOne',
        message,
        ...Object.fromEntries(ticked.map((id) => [`one_of:${id}`, 'on'])),
    }, target);
    strict_1.default.throws(() => form([serial]), /Choose at least two fields/u);
    const patch = form([serial, plate]);
    // Another rule may begin with the same field.
    const colour = (0, one_of_several_js_1.field)(`${one_of_several_js_1.MACHINE}_colour`);
    const ids = [patch, form([serial, colour]), form([plate, serial])].map((made) => made.rule.ruleId);
    strict_1.default.equal(new Set(ids).size, 3);
    let asked = 0;
    const answers = [
        {
            name: customization.CHOOSE_CUSTOMIZATION_KINDS_TOOL,
            input: { kinds: ['addValidation'] },
        },
        {
            name: customization.DRAFT_CUSTOMIZATION_TOOL,
            input: {
                kind: 'addValidation',
                entity: (0, one_of_several_js_1.entity)(one_of_several_js_1.MACHINE),
                validation: {
                    fieldId: serial,
                    check: 'atLeastOne',
                    fieldIds: [serial, plate],
                    message,
                },
            },
        },
    ];
    const drafted = await customization.draftPatchFromRequest({
        modelId: 'at-least-one',
        next: () => {
            const answer = answers[(asked += 1) - 1];
            return Promise.resolve({
                text: '',
                toolCalls: answer ? [{ id: `c${String(asked)}`, ...answer }] : [],
            });
        },
    }, 'A machine needs a serial or a plate', targets, { maximumRepairs: 0 });
    strict_1.default.ok('status' in drafted && drafted.status === 'parsed');
    strict_1.default.deepEqual(drafted.patch, patch);
    const { text } = (0, render_js_1.renderReleaseDiff)({
        diff: { changes: [] },
        from: without,
        to: (0, one_of_several_js_1.oneOfShop)([(0, one_of_several_js_1.equipmentRule)(2)]),
        storage: [],
    });
    strict_1.default.match(text, /At least one of these must be filled in: “Serial”, “Second serial”\./u);
});
