"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BATCH-263: STEPS-2 beside what joined with it. Taking off a step that posts
 * or sets a field is never read as taking off an opened record; no field that
 * says what a quantity or an amount means is offered to a step; and what a
 * list issues is refused in words of its own for the newer reasons.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const step_actions_js_1 = require("../../apps/web/src/step-actions.js");
const linked_step_js_1 = require("../../packages/canonical-model/src/linked-step.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const ai_draft_js_1 = require("../../packages/customization/src/ai-draft.js");
const linked_step_js_2 = require("../../packages/customization/src/linked-step.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const approval_linked_step_js_1 = require("../../packages/postgres-provider/src/approval-linked-step.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const helpers_js_1 = require("../compiler/helpers.js");
const open_item_capability_executor_js_1 = require("../../packages/postgres-provider/src/open-item-capability-executor.js");
const step_posting_fixture_js_1 = require("../helpers/step-posting-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const line_host_fixture_js_1 = require("../helpers/line-host-fixture.js");
(0, node_test_1.default)('every step of a list that posts can be taken off as the assistant names it', () => {
    const before = (0, step_posting_fixture_js_1.postingBefore)();
    const chain = [...(0, step_posting_fixture_js_1.postingSteps)(before), (0, step_posting_fixture_js_1.dateInvoice)(before)].filter((patch) => patch.action === 'Finish');
    const applied = (patches) => {
        const result = (0, index_js_1.applyCustomizationPatches)(before, patches);
        strict_1.default.equal(result.status, 'applied', JSON.stringify(result));
        return result.authored;
    };
    const stepsOf = (design) => (0, linked_step_js_2.linkedStepRemovals)(design).filter(({ entityId, action }) => entityId === step_posting_fixture_js_1.ORDER && action === 'Finish');
    const all = stepsOf(applied(chain));
    strict_1.default.equal(all.length, chain.length);
    for (const step of all) {
        const { operation, link, madeBy, fieldId } = step;
        const patch = (0, ai_draft_js_1.draftStepOff)({ linkedStepRemovals: all }, {
            kind: 'addLinkedStep',
            entity: step_posting_fixture_js_1.ORDER,
            action: 'Finish',
            remove: true,
            operation,
            ...(link && { link }),
            ...(madeBy && { madeBy }),
            ...(fieldId && { fieldId }),
        });
        // What another step still posts stays until that step is off.
        const makes = all.some((one) => one.madeBy === operation && !madeBy);
        const result = (0, index_js_1.applyCustomizationPatches)(before, [
            ...chain,
            patch,
        ]);
        strict_1.default.equal(result.status === 'applied', !makes, `${step.operationLabel}: ${JSON.stringify(result).slice(0, 300)}`);
        if (!makes)
            strict_1.default.equal(stepsOf(result.authored).length, all.length - 1, `${step.operationLabel} was not taken off`);
    }
});
(0, node_test_1.default)('a step is offered no unit, lot, currency, tax code or price terms of any line', () => {
    const { authored, failed } = (0, three_in_one_setup_js_1.tryStepsOn)(JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8')));
    strict_1.default.deepEqual(failed, []);
    for (const design of [authored, (0, line_host_fixture_js_1.lineHostAuthored)()]) {
        const offered = design.entities.flatMap(({ entityId }) => (0, linked_step_js_1.settableFields)(design, String(entityId)));
        strict_1.default.ok(offered.length > 3);
        strict_1.default.deepEqual(offered.flatMap(({ fieldId, kind }) => ['date', 'yesNo', 'choice', 'text'].includes(kind) &&
            // Customize offers a step the fields of its own types only (below);
            // of a supplier's bill the unit is a word beside an amount.
            (!fieldId.includes(':field.custom_') ||
                fieldId.endsWith('supplier_bills_lines_unit') ||
                !/unit$|lot_or_serial$|currency$|tax_code$|billing_proposal$|quantity$/u.test(fieldId))
            ? []
            : [fieldId]), [], 'a step may write what a quantity or an amount means');
    }
});
(0, node_test_1.default)('inside a list Issue is refused in its own words also for goods that came back and lines credited', () => {
    const said = (message) => (0, step_actions_js_1.stepActionRefusal)(Object.assign(new Error(message), {
        code: 'SEMANTIC_OPERATION_INPUT_INVALID',
    }), {
        kind: 'issueBill',
        step: 'Issue',
        typeLabel: 'Invoice',
        inList: { maker: 'Bill work order', dated: true },
        press: { action: 'Finish', record: 'work order', instead: [] },
    });
    const general = said('openItem.neverHeardOf');
    strict_1.default.match(general, /do the steps one by one/u);
    const credit = [
        'openItemPost.creditOverLine: CAD 5.00 6.00',
        'openItemPost.creditOverInvoice: CAD 5.00 6.00',
        'openItemPost.creditOverQuantity: 1 2',
        'openItemPost.creditInvoiceUnavailable',
    ].map((key) => (0, open_item_capability_executor_js_1.creditLineRefusal)(new Error(key)) ?? key);
    const keys = ['openItem.supplyOverTaken', ...credit];
    strict_1.default.equal(said('openItem.supplyOverTaken'), 'Nothing was done. Some of what the draft invoice charges for has come back to stock. Press “Bill work order” on this work order, which brings the draft up to date, then press “Finish” again.');
    for (const key of keys) {
        strict_1.default.match(said(key), /^Nothing was done\. \S/u, key);
        strict_1.default.notEqual(said(key), general, `${key} has no words of its own`);
        strict_1.default.doesNotMatch(said(key), /openItem(?:Post)?\./u, key);
    }
});
(0, node_test_1.default)('an approval binds a step on what the list has yet to make as it is designed, and looks for no record of it', async () => {
    const { application } = (0, composed_application_runtime_js_1.parseCompiledApplication)((0, step_posting_fixture_js_1.postingRelease)());
    const payload = (0, helpers_js_1.projectionPayload)(application.compiled, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog);
    const definition = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(payload).find(({ operationId }) => operationId === 'northstar.app:operation.custom_work_order_action_take');
    strict_1.default.ok(definition?.effect.kind === 'transitionStateEffect');
    const posting = definition.effect.linkedSteps?.filter((one) => one.madeBy);
    strict_1.default.equal(posting?.length, 1);
    strict_1.default.deepEqual(await (0, approval_linked_step_js_1.boundSteps)({
        query: () => strict_1.default.fail('a record that is not made yet was asked for'),
    }, { entities: [], relations: [] }, { projections: { operation: { payload } } }, {
        ...definition,
        effect: { ...definition.effect, linkedSteps: posting },
    }, '00000000-0000-4000-8000-000000000001').catch(({ message }) => message), posting, 'the step on what is not made yet stops the approval');
});
