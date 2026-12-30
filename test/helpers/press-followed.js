"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.pressFollowed = void 0;
/**
 * RECORD-FOLLOWS-1: a press as its page does it, on any world: what follows is
 * read first, and the yes is given to exactly that.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const MANAGER = { headers: { cookie: 'northstar-demo-actor=manager' } };
/** What the person read before the yes. */
const pressFollowed = (runtime, operationId, input) => runtime.entry.run(MANAGER, async (view) => {
    const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((one) => one.operationId === operationId);
    const request = () => ({
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
        operationId,
        input,
        confirmationGrant: operation?.confirmation === 'humanRequired'
            ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
            : null,
        idempotencyKey: (0, node_crypto_1.randomUUID)(),
    });
    const ui = (follows) => runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY, undefined, follows);
    const read = await runtime.operationGateway.previewFollows(view, request(), ui());
    const done = await runtime.operationGateway.invoke(view, request(), ui(read?.digest));
    strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
    return read?.sentences ?? [];
});
exports.pressFollowed = pressFollowed;
