"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * APPROVED-AMOUNT-1 without a database: who is told the figure of a refusal,
 * how it reads on the page, and what the approval of a record says once its
 * amount is another one.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const surface_composition_js_1 = require("../../apps/web/src/surface-composition.js");
const approval_amount_js_1 = require("../../packages/canonical-model/src/approval-amount.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const approved_amount_js_1 = require("../../packages/postgres-provider/src/approved-amount.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const approved_amount_design_js_1 = require("../helpers/approved-amount-design.js");
const RECORD = '71000000-0000-4000-8000-000000000077';
const PLAIN = 'Approved by Priya Holt. Take the approval back.';
const TOLD = 'Approved at 980.00 by Priya Holt. Take the approval back.';
(0, node_test_1.default)('the figure is told only where the person’s own read shows the amount', async () => {
    const view = viewOf((0, approved_amount_design_js_1.approvedAmountRelease)());
    const said = async (invoke) => {
        const error = await (0, approved_amount_js_1.tellingApprovedAmount)({ invoke }, view, new module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError(approved_amount_js_1.APPROVED_AMOUNT_KEPT, PLAIN, `northstar.app:operation.${approved_amount_design_js_1.EST}_action_approve`, { told: TOLD, recordId: RECORD, companyId: RECORD }));
        strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
        // The figure travels no further than the sentence.
        strict_1.default.deepEqual({ ...error.details }, {});
        return error.message;
    };
    const record = (more) => async () => ({
        outcome: 'exact',
        records: [{ recordId: RECORD, revision: 1, ...more }],
    });
    const amount = (0, approved_amount_design_js_1.field)(`${approved_amount_design_js_1.EST}_amount`);
    strict_1.default.equal(await said(record({ values: { [amount]: '980' } })), TOLD);
    for (const read of [
        record({ values: { [amount]: null }, withheldFieldIds: [amount] }),
        record({ values: {} }),
        async () => ({ outcome: 'notFound', records: [] }),
        async () => {
            throw new Error('denied');
        },
    ])
        strict_1.default.equal(await said(read), PLAIN, 'APPROVED-AMOUNT-1 told: a person who may not read the amount was told it');
    const other = new Error('something else');
    strict_1.default.equal(await (0, approved_amount_js_1.tellingApprovedAmount)({}, view, other), other);
});
(0, node_test_1.default)('an order’s total is inside what was approved only at or below it, in the same currency', () => {
    const at = (amount, currency = 'CAD') => ({
        amount,
        currency,
    });
    const inside = (now, kind = 'orderTotal') => (0, approval_amount_js_1.insideApproved)(kind, at('900.00'), now);
    strict_1.default.equal(inside(at('540.00')), true);
    strict_1.default.equal(inside(at('900')), true);
    strict_1.default.equal(inside(at('900.01')), false, 'APPROVED-AMOUNT-1 bound: 900.01 passed for an approved 900.00');
    strict_1.default.equal(inside(at('540.00', 'USD')), false, 'APPROVED-AMOUNT-1 currency: 540.00 USD passed for an approved 900.00 CAD');
    strict_1.default.equal(inside(at(null)), false);
    // A record's own amount or total was approved as it is, down as well as up.
    for (const kind of ['field', 'total'])
        strict_1.default.equal(inside(at('540.00'), kind), false);
});
(0, node_test_1.default)('the refusal reaches the page in its own words', () => {
    strict_1.default.equal((0, plain_refusals_js_1.plainRefusalSentence)(new module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError(approved_amount_js_1.APPROVED_AMOUNT_KEPT, TOLD)), TOLD);
    strict_1.default.equal((0, approved_amount_js_1.approvedFigure)('1020.0000'), '1,020.00');
    strict_1.default.equal((0, approved_amount_js_1.approvedFigure)('-1234567.125'), '-1,234,567.125');
});
(0, node_test_1.default)('an amount that was changed before says what was approved and what it is now', () => {
    const request = {
        approvalId: RECORD,
        kind: 'move',
        recordId: RECORD,
        input: null,
        requestedBy: 'Nora',
        status: 'CONSUMED',
        amountStep: { step: 1, of: 1, amount: '980', currency: 'CAD' },
    };
    strict_1.default.match((0, surface_composition_js_1.recordApprovalFacts)({ ...request, amountNow: { amount: '1020' } }, new Map()), /Approved at 980\.00, now 1,020\.00\. Ask for the approval again/u);
    strict_1.default.doesNotMatch((0, surface_composition_js_1.recordApprovalFacts)(request, new Map()), /now/u);
});
/** A view that carries the pinned catalogs of a compiled release. */
function viewOf(release) {
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
    const of = (familyId) => ({
        ...(0, serving_gateways_js_1.projectionBinding)(compiled, familyId),
        familyId,
        payloadSchemaVersion: 'northstar.query-catalog-payload/v0-provisional',
    });
    return {
        projections: {
            operation: of(index_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
            query: of(index_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
        },
    };
}
