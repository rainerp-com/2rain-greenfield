"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LOST-UNIT-1B without a database: the owner composes “Report lost” from the
 * form's own choices, the application compiles, and what does not hold together
 * is refused in words while it is being saved.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const move_questions_js_1 = require("../../apps/web/src/move-questions.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const charge_stages_js_1 = require("../../packages/canonical-model/src/charge-stages.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const merged_steps_js_1 = require("../../packages/canonical-model/src/merged-steps.js");
const lost_unit_compiled_js_1 = require("../helpers/lost-unit-compiled.js");
const lost_unit_design_js_1 = require("../helpers/lost-unit-design.js");
const lost_of_several_steps_js_1 = require("../helpers/lost-of-several-steps.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const NS = 'northstar.app';
const { lists, company } = (0, lost_unit_compiled_js_1.compileLost)();
const steps = (design, action) => design.stateMachines
    .flatMap((machine) => machine.transitions)
    .find(({ label }) => label === action).linkedSteps;
const problem = (change) => {
    const design = structuredClone(company.authored);
    change(design);
    return (0, linked_step_js_1.compiledLinkedSteps)((0, merged_steps_js_1.mergedSteps)(design)).problem?.rule;
};
(0, node_test_1.default)('“Report lost” is composed in Customize from listed steps, and compiles', () => {
    strict_1.default.deepEqual(lists['Report lost'], [
        'endLost',
        'moveBooked',
        'addLine',
        'makeSlip',
        'takeStock',
        'billTime',
        'billLines',
        'setField',
        'issueBill',
    ]);
    strict_1.default.deepEqual(lists['Undo report lost'], ['takeBack']);
    strict_1.default.equal(problem(() => undefined), undefined);
});
(0, node_test_1.default)('a list that does not hold together is refused in words', () => {
    const report = (design) => steps(design, 'Report lost');
    strict_1.default.match(problem((design) => {
        delete report(design)[0].onDay;
    }), /names the date of the record that says when/u);
    strict_1.default.match(problem((design) => {
        report(design)[0].onDay = `${NS}:field.${three_in_one_setup_js_1.TYPES.rental}_name`;
    }), /a date of the record that the action asks for/u);
    strict_1.default.match(problem((design) => {
        report(design)[1].whenNothing = 'goOn';
    }), /may find nothing to do/u);
    strict_1.default.match(problem((design) => {
        delete report(design)[2].addLine.currency;
    }), /which currency that price is in/u);
    strict_1.default.match(problem((design) => {
        const undo = steps(design, 'Undo report lost');
        undo.push({ ...report(design)[5], stepId: `${NS}:linkedstep.more` });
    }), /does nothing else/u);
});
(0, node_test_1.default)('no new right: a loss and its undo ask the right to return, and nothing else is granted', () => {
    const operations = company.authored.operations;
    const right = (id) => operations.find(({ operationId }) => operationId === `${NS}:${id}`)
        .permission.targetId;
    const back = right(`operation.${three_in_one_setup_js_1.TYPES.rental}_unit_return`);
    for (const id of [
        `${three_in_one_setup_js_1.TYPES.rental}_unit_lost`,
        `${three_in_one_setup_js_1.TYPES.rental}_unit_lost_undone`,
        `${three_in_one_setup_js_1.TYPES.rental}_action_report_lost`,
        `${three_in_one_setup_js_1.TYPES.rental}_action_undo_report_lost`,
    ])
        strict_1.default.equal(right(`operation.${id}`), back, id);
    strict_1.default.ok(!company.authored.permissions.some(({ permissionId }) => /lost/u.test(String(permissionId))));
    strict_1.default.equal((0, index_js_1.slotLossesTargets)(company.authored).length, 1);
});
(0, node_test_1.default)('the stage an action that bills the time leads to is billed, until the step is taken off', () => {
    const stages = (design) => (0, charge_stages_js_1.chargeStagesOf)(design.operations.find(({ operationId }) => operationId === `${NS}:operation.${three_in_one_setup_js_1.TYPES.rental}_billing_generate`).precondition).states.map((id) => id.slice(id.lastIndexOf('_') + 1));
    strict_1.default.deepEqual(stages(company.authored).sort(), [
        'agreed',
        'closed',
        'lost',
    ]);
    const generate = steps(company.authored, 'Report lost')[5];
    const off = (0, index_js_1.applyCustomizationPatches)(company.authored, [
        {
            kind: 'addLinkedStep',
            entity: `${NS}:entity.${three_in_one_setup_js_1.TYPES.rental}`,
            action: 'Report lost',
            operation: String(generate.operationId),
            remove: true,
        },
    ]);
    strict_1.default.equal(off.status, 'applied', JSON.stringify(off).slice(0, 600));
    strict_1.default.deepEqual(stages(off.authored).sort(), ['agreed', 'closed']);
});
(0, node_test_1.default)('the page asks what an action asks, keeps what was typed, and sends a blank as nothing', () => {
    const view = {
        projections: {
            surface: {
                payload: {
                    surfaces: [
                        {
                            fields: [
                                {
                                    fieldId: 'a:field.why',
                                    options: [{ optionId: 'a:option.storm', label: 'Storm' }],
                                },
                            ],
                        },
                    ],
                },
            },
        },
    };
    const asked = (0, move_questions_js_1.askedFields)(view, [
        { fieldId: 'a:field.day', kind: 'dateFieldType' },
        { fieldId: 'a:field.sure', kind: 'booleanFieldType' },
        { fieldId: 'a:field.why', kind: 'enumFieldType' },
    ], (id) => id.split('.')[1]);
    strict_1.default.equal((0, move_questions_js_1.wasAsked)(asked, { recordId: 'r' }), false);
    const typed = {
        recordId: 'r"',
        expectedRevision: '3',
        idempotencyKey: 'k',
        'value:a:field.day': '2026-01-02',
        'value:a:field.sure': 'false',
        'value:a:field.why': '',
    };
    strict_1.default.equal((0, move_questions_js_1.wasAsked)(asked, typed), true);
    strict_1.default.deepEqual((0, move_questions_js_1.askedArguments)(asked, typed), {
        'a:field.day': '2026-01-02',
        'a:field.sure': false,
    });
    const html = (0, surface_runtime_js_1.moveQuestions)(asked, { operationId: 'op', label: 'Report lost' }, typed, '/?a=1&b=2');
    strict_1.default.match(html, /type="date" value="2026-01-02"/u);
    strict_1.default.match(html, /<option value="a:option\.storm">Storm<\/option>/u);
    strict_1.default.match(html, /value="r&quot;"/u);
    strict_1.default.match(html, /action="\/\?a=1&amp;b=2"/u);
    // A kind it cannot show leaves the page as it was.
    strict_1.default.equal((0, move_questions_js_1.askedFields)(view, [{ fieldId: 'a:field.total', kind: 'moneyFieldType' }], String), null);
});
(0, node_test_1.default)('one unit of several: a line does the steps of its loss on the order it belongs to, and no other step reaches there', () => {
    const several = (0, lost_unit_design_js_1.composeLost)(lost_of_several_steps_js_1.LOST_OF_SEVERAL);
    const list = steps(several.authored, 'Report lost');
    const above = `${NS}:relation.${several_units_steps_js_1.UNIT}_parent`;
    strict_1.default.deepEqual(list.map(({ relationId }) => (relationId === above ? 'order' : relationId)), [
        undefined,
        undefined,
        'order',
        'order',
        undefined,
        'order',
        'order',
        undefined,
        undefined,
    ], 'the added line, the slip, the charges and the bill are the order’s');
    const stages = (design) => design.billingPlans[0].bindings.drafts.within.stages.states.map((id) => id.slice(id.lastIndexOf('_') + 1));
    // Its rent up to the loss is billed in the stage the loss leads to.
    strict_1.default.deepEqual(stages(several.authored).sort(), [
        'agreed',
        'closed',
        'lost',
    ]);
    const off = (0, index_js_1.applyCustomizationPatches)(several.authored, [
        {
            kind: 'addLinkedStep',
            entity: `${NS}:entity.${several_units_steps_js_1.UNIT}`,
            action: 'Report lost',
            link: above,
            operation: String(list[5].operationId),
            remove: true,
        },
    ]);
    strict_1.default.equal(off.status, 'applied', JSON.stringify(off).slice(0, 600));
    strict_1.default.deepEqual(stages(off.authored).sort(), ['agreed', 'closed']);
    const wrong = (change) => {
        const design = structuredClone(several.authored);
        change(steps(design, 'Report lost'));
        return (0, linked_step_js_1.compiledLinkedSteps)((0, merged_steps_js_1.mergedSteps)(design)).problem?.rule;
    };
    // Its own fields, its stage and what it books are not a line's to change.
    strict_1.default.match(wrong((list) => {
        const { addLine, ...step } = list.find(({ relationId }) => relationId);
        strict_1.default.ok(addLine);
        list.splice(0, list.length, {
            ...step,
            operationId: `${NS}:operation.${several_units_steps_js_1.ORDER}_update`,
            setField: {
                fieldId: `${NS}:field.${several_units_steps_js_1.ORDER}_name`,
                value: { kind: 'fixed', value: 'x' },
            },
        });
    }), /On the record it belongs to, a line only adds a line, makes a slip, bills lines or generates charges/u);
    strict_1.default.match(wrong((list) => {
        list[0].relationId = above;
    }), /says that one, a day, a line or an action to take back/u);
});
