"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.priceDemoNotebook = priceDemoNotebook;
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
/** The fresh demo notebook needs a reference price before a sale can quote CAD 12.50. */
async function priceDemoNotebook(runtime) {
    await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => {
        const updated = await runtime.operationGateway.invoke(view, {
            schemaVersion: 'northstar.semantic-operation-request/v1',
            operationId: 'northstar.app:operation.item_update',
            confirmationGrant: null,
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            input: {
                recordId: '71000000-0000-4000-8000-000000000011',
                expectedRevision: 1,
                patch: { 'northstar.app:field.item_price_cad': '10' },
            },
        }, runtime.operationMediation.issueInvocation(view, 'UI'));
        strict_1.default.equal(updated.outcome, 'succeeded');
    });
}
