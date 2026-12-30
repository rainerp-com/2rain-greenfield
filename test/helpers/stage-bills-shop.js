"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.COSTS = void 0;
exports.billing = billing;
/**
 * STAGE-BILLS-1: the days of the repair shop of `stage-bills-steps.ts`, over
 * the workshop of PROOF-2. A press is reviewed first, as the page does it, and
 * exactly what was read is confirmed. Every figure is worked out by hand.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const plain_refusals_js_1 = require("../../apps/web/src/plain-refusals.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const proof_jobs_js_1 = require("./proof-jobs.js");
const proof_names_js_1 = require("./proof-names.js");
const proof2_repair_stock_steps_js_1 = require("./proof2-repair-stock-steps.js");
const stage_bills_steps_js_1 = require("./stage-bills-steps.js");
const as = (actor) => ({
    headers: { cookie: `northstar-demo-actor=${actor}` },
});
exports.COSTS = `${proof_jobs_js_1.JOB}_job_invoice_from_jobs_other_costs_generate`;
function billing(w) {
    const { runtime } = w.app;
    const review = (type, id, action, actor = 'manager') => runtime.entry.run(as(actor), (view) => runtime.operationGateway.prepareMoveReview(view, runtime.operationMediation.issueInvocation(view, 'UI'), `${proof_names_js_1.N}operation.${type}_action_${action}`, id, w.company));
    /** Every word of a review, its refusals included. */
    const words = (reviewed) => [
        ...(reviewed.review.actionLines ?? []).flatMap((line) => [
            ...(line.notes ?? []),
            line.outcome === 'run'
                ? ''
                : `${line.outcome}: ${(0, plain_refusals_js_1.plainRefusalSentence)(line.refusal) ?? String(line.refusal?.message)}`,
        ]),
        String(reviewed.review.stopped?.message ?? ''),
    ]
        .filter(Boolean)
        .join('\n');
    const confirm = (type, action, reviewed, key = (0, node_crypto_1.randomUUID)(), actor = 'manager') => runtime.entry.run(as(actor), (view) => runtime.operationGateway.invoke(view, {
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId: `${proof_names_js_1.N}operation.${type}_action_${action}`,
        input: reviewed.input ?? null,
        idempotencyKey: key,
        confirmationGrant: reviewed.grant ?? null,
    }, runtime.operationMediation.issueInvocation(view, 'UI')));
    /** Read, then confirmed: what the review said. */
    const press = async (type, id, action) => {
        const reviewed = await review(type, id, action);
        strict_1.default.ok(reviewed.grant, words(reviewed));
        const done = await confirm(type, action, reviewed);
        strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done).slice(0, 600));
        return words(reviewed);
    };
    const complete = (id) => press(proof_jobs_js_1.JOB, id, 'complete');
    const undone = (id) => press(proof_jobs_js_1.JOB, id, 'undo_complete');
    const reopen = (id) => w.move(proof_jobs_js_1.JOB, id, 'reopen');
    let lines = 0;
    /** A line of the other costs: its price, and what it is. */
    const cost = (job, name, price, is, more = {}) => w.create(proof2_repair_stock_steps_js_1.COST, {
        line_number: String((lines += 1)),
        cost: name,
        paid: '0',
        ...(price !== null && { sold_at: price }),
        ...(is && { kind: (0, stage_bills_steps_js_1.kind)(is) }),
        ...more,
    }, { parent: job });
    /** The live bills of the shop, each with its lines, those known left out. */
    const known = new Set();
    const bills = async () => {
        const found = [];
        for (const { recordId, values } of await w.all(proof_jobs_js_1.BILL)) {
            if (known.has(recordId))
                continue;
            const of = await w.linesOf(`${proof_jobs_js_1.BILL}_lines`, recordId);
            found.push({
                id: recordId,
                state: String(values[`${proof_names_js_1.N}derived_state_field.machine.${proof_jobs_js_1.BILL}`]).split(`state.${proof_jobs_js_1.BILL}_`)[1],
                lines: of
                    .map(({ values: line }) => ({
                    amount: Number(line[(0, proof_names_js_1.field)(`${proof_jobs_js_1.BILL}_lines_amount`)]).toFixed(2),
                    text: Object.values(line).filter((one) => typeof one === 'string' && /[a-z],? /iu.test(one)),
                }))
                    .sort((a, b) => Number(b.amount) - Number(a.amount)),
            });
        }
        // The largest first: a list has no order of its own.
        const sum = (bill) => bill.lines.reduce((all, { amount }) => all + Number(amount), 0);
        return found.sort((a, b) => sum(b) - sum(a));
    };
    /** The amounts on the bills made since `fresh`, one list for each bill. */
    const amounts = async () => (await bills()).map(({ lines: of }) => of.map(({ amount }) => amount));
    const fresh = async () => {
        for (const { recordId } of await w.all(proof_jobs_js_1.BILL))
            known.add(recordId);
    };
    /** 3 filters at 18.00 taken and two hours at 64.00: 54.00 + 128.00. */
    const pump = async (name) => {
        await fresh();
        const filter = await w.item(`Filter ${name}`);
        await w.buy(filter, '20', '7.5');
        const { id } = await w.job(name, [{ item: filter, needed: '3', price: '18' }], { values: { typed_rate: '64' } });
        await w.take(id);
        await w.clocked(id, 120);
        return id;
    };
    return {
        review,
        words,
        confirm,
        press,
        complete,
        undone,
        reopen,
        cost,
        bills,
        amounts,
        fresh,
        pump,
    };
}
