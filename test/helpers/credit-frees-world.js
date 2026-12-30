"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withCredits = exports.CREDIT_STEPS = exports.CREDITS = exports.CREDIT = void 0;
exports.answering = answering;
exports.crediting = crediting;
/**
 * CREDIT-FREES-1: the company of `money-asks-world.ts` with credit notes that
 * take back lines of a bill. Jobs are words of this test only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const record_members_js_1 = require("../../packages/canonical-model/src/record-members.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const money_asks_design_js_1 = require("./money-asks-design.js");
const money_asks_world_js_1 = require("./money-asks-world.js");
const proof_names_js_1 = require("./proof-names.js");
exports.CREDIT = 'custom_credits';
/** Credit notes by line, in the way Customize's own form drafts them. */
exports.CREDITS = {
    name: 'Credits',
    draft: (authored) => (0, index_js_1.draftSettlement)(authored, 'Credits', {
        target: (0, proof_names_js_1.entity)(money_asks_design_js_1.BILL),
        applicationLabel: 'Credit uses',
        prefix: 'CN',
        creditRole: record_members_js_1.CREDIT_INVOICE_LINES,
    }),
};
exports.CREDIT_STEPS = [...money_asks_design_js_1.MONEY_STEPS, exports.CREDITS];
/** Issue of a credit of this type, with what a person answers. */
function answering(runtime, type, company = agent_world_js_1.COMPANY) {
    const operationId = `${proof_names_js_1.N}operation.${type}_action_issue`;
    const review = (credit, answer) => runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => runtime.operationGateway.prepareIssueConfirmation(view, operationId, credit, company, undefined, undefined, true, undefined, answer));
    const confirm = (reviewed) => runtime.entry.run(money_asks_world_js_1.MANAGER, (view) => runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input: reviewed.review.input,
        confirmationGrant: reviewed.grant,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    /** The credit issued with this answer; its review's words. */
    const issued = async (credit, answer) => {
        const reviewed = await review(credit, answer);
        const done = await confirm(reviewed);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
        return reviewed.review.summary;
    };
    return { review, confirm, issued };
}
function crediting(w) {
    const day = new Date().toLocaleDateString('en-CA', { timeZone: proof_names_js_1.ZONE });
    /** A draft credit: so much of these lines of a bill, in their order. */
    const draft = async (bill, takes, customer = w.customer) => {
        const credit = await w.create(exports.CREDIT, { name: 'Taken back', currency: 'CAD', document_date: day }, { customer, invoice: bill });
        for (const [k, [line, amount]] of Object.entries(takes).entries())
            await w.create(`${exports.CREDIT}_lines`, { line_number: String(k + 1), amount: String(Number(amount)) }, { parent: credit, invoice_line: line });
        return credit;
    };
    const { review, confirm, issued } = answering(w.runtime, exports.CREDIT);
    /** The lines of a bill by amount, as "182.00". */
    const lines = async (bill) => Object.fromEntries((await w.linesOf(bill)).map(({ recordId, values }) => [
        Number(values[`${proof_names_js_1.N}field.${money_asks_design_js_1.BILL}_lines_amount`]).toFixed(2),
        recordId,
    ]));
    /** What one press drafts now, by amount; null: nothing new to bill. */
    const pressed = async (id, type = money_asks_design_js_1.JOB) => {
        const done = await w.bill(type, id).catch((error) => {
            if (/Nothing new to bill/u.test(`${error.message}`))
                return null;
            throw error;
        });
        return done === null
            ? null
            : { bill: done, amounts: await w.amounts(done) };
    };
    /** The void of a credit: "done", or why not as its page says it. */
    const voidCredit = async (credit) => (0, money_asks_world_js_1.said)(w.press(`${exports.CREDIT}_action_void`, await w.onRecord(exports.CREDIT, credit, { reason: 'A mistake' })));
    return { draft, review, confirm, issued, lines, pressed, voidCredit };
}
const withCredits = (slug, run) => (0, money_asks_world_js_1.withMoneyWorld)(slug, (w) => run(w, crediting(w)), exports.CREDIT_STEPS);
exports.withCredits = withCredits;
