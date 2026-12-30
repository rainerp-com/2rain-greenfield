"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const index_js_2 = require("../../packages/domain/src/location/index.js");
const compiler_js_1 = require("../fixtures/g2/location/compiler.js");
(0, node_test_1.default)('Location agent discovery is compiler data over the same Q0/O0 location DTO', () => {
    const { compiled } = (0, compiler_js_1.compileLocationFixture)();
    const agent = (0, compiler_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery);
    strict_1.default.equal(agent.kind, 'agentDiscoveryPayload');
    strict_1.default.deepEqual(agent.queries.map((query) => query.queryId), [
        'location_get',
        'location_list',
        'location_resolve',
        'location_search',
    ].map((local) => `${index_js_2.LOCATION_IDS.namespace}:query.${local}`));
    strict_1.default.equal(agent.operations.length, 4);
    strict_1.default.equal(agent.surfaces.length, 3);
    strict_1.default.equal(agent.operations.every((operation) => operation.readBackQueryId ===
        `${index_js_2.LOCATION_IDS.namespace}:query.location_get`), true);
    strict_1.default.equal(agent.operations.some((operation) => /delete|purge|destroy/i.test(operation.operationId)), false);
    strict_1.default.ok(agent.toolIds.length > 0, 'agent discovery emitted no tools');
});
