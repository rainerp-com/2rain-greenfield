"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const booking_js_1 = require("../../packages/canonical-model/src/booking.js");
const index_js_1 = require("../../packages/compiler/src/index.js");
const catalog_js_1 = require("../../packages/operations-agent/src/catalog.js");
const index_js_2 = require("../../packages/domain/src/catalog/index.js");
const compiler_js_1 = require("../fixtures/g2/catalog/compiler.js");
(0, node_test_1.default)('Catalog agent discovery is compiler data over the same Q0/O0 item DTO', () => {
    const { compiled } = (0, compiler_js_1.compileCatalogFixture)();
    const agent = (0, compiler_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery);
    strict_1.default.equal(agent.kind, 'agentDiscoveryPayload');
    strict_1.default.deepEqual(agent.queries.map((query) => query.queryId), ['item_get', 'item_list', 'item_resolve', 'item_search'].map((local) => `${index_js_2.CATALOG_IDS.namespace}:query.${local}`));
    strict_1.default.equal(agent.operations.length, 4);
    strict_1.default.equal(agent.surfaces.length, 3);
    strict_1.default.equal(agent.operations.every((operation) => operation.readBackQueryId === `${index_js_2.CATALOG_IDS.namespace}:query.item_get`), true);
    strict_1.default.equal(agent.operations.some((operation) => /delete|purge|destroy/i.test(operation.operationId)), false);
    strict_1.default.ok(agent.toolIds.length > 0, 'agent discovery emitted no tools');
});
// BOOKING-2: the agent reads availability through the same declared query;
// the contract it is shown names the window argument.
const catalog = { preset: () => undefined };
const entry = (readModel) => ({
    queryId: 'example.app:query.resource_free',
    queryType: 'get',
    sourceEntityId: 'example.app:entity.resource',
    lifecycle: 'active',
    selections: [{ fieldId: 'example.app:field.name' }],
    ...(readModel ? { readModel } : {}),
});
(0, node_test_1.default)('an availability get tells the model to send a window and candidates', () => {
    const query = entry({
        capability: { targetId: booking_js_1.BOOKING_AVAILABILITY_CAPABILITY },
    });
    strict_1.default.equal((0, catalog_js_1.isAvailabilityQuery)(query), true);
    const contract = (0, catalog_js_1.queryContract)(catalog, query);
    strict_1.default.match(String(contract.arguments), /"availability": \{"from"/u);
    strict_1.default.match(String(contract.arguments), /"among"/u);
    strict_1.default.match(String(contract.arguments), /"work"\?: \{"operationId"/u);
    strict_1.default.match(String(contract.arguments), /not a promise/u);
});
(0, node_test_1.default)('an ordinary get and another read model keep the record-only contract', () => {
    for (const query of [
        entry(),
        entry({
            capability: { targetId: 'northstar.booking:capability.owner_usage' },
        }),
    ]) {
        strict_1.default.equal((0, catalog_js_1.isAvailabilityQuery)(query), false);
        strict_1.default.equal((0, catalog_js_1.queryContract)(catalog, query).arguments, '{"recordId": "<uuid>"}');
    }
});
