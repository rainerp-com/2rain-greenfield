"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.linesMover = linesMover;
/** LINES-MOVE-1: the button that moves lines, pressed as its page does in any
 * test world: what it offers, what a choice would do, the yes to exactly that. */
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
function linesMover(runtime, operationId, revision) {
    const as = (actor) => ({
        headers: { cookie: `northstar-demo-actor=${actor}` },
    });
    const answers = ({ lines, into, name }) => ({
        lines: lines.join(','),
        into,
        ...(name !== undefined && { name }),
    });
    const review = async (recordId, choice, actor = 'manager', company = agent_world_js_1.COMPANY) => {
        const expectedRevision = await revision(recordId);
        return runtime.entry.run(as(actor), (view) => runtime.operationGateway.previewTaskStep(view, operationId, {
            recordId,
            expectedRevision,
            company,
            ...(choice && { answers: answers(choice) }),
        }));
    };
    const confirm = async (recordId, choice, read, { actor = 'manager', at = undefined, } = {}) => {
        const input = {
            recordId,
            expectedRevision: at ?? (await revision(recordId)),
            arguments: answers(choice),
            read,
        };
        return runtime.entry
            .run(as(actor), (view) => runtime.operationGateway.invoke(view, {
            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
            operationId,
            input,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            confirmationGrant: runtime.operationMediation.issueOrdinaryGrant(view, operationId, input),
        }, runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY)))
            .then((done) => done.outcome === 'succeeded'
            ? (done.capabilityResult.notes ?? []).join(' ')
            : JSON.stringify(done), (error) => process.env.MOVE_DEBUG
            ? `${error.message} | ${String(error.cause?.stack ?? error.stack)}`
            : (error.cause?.message ?? error.message));
    };
    /** Read, then yes; a refusal is its sentence. */
    const move = async (recordId, choice, actor = 'manager') => {
        const shown = await review(recordId, choice, actor);
        return shown?.kind === 'preview'
            ? confirm(recordId, choice, String(shown.carries?.read), { actor })
            : (shown?.message ?? 'nothing shown');
    };
    return { review, confirm, move };
}
