"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const definition_js_1 = require("../fixtures/g2/party/definition.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
(0, node_test_1.default)('Party agent discovery is compiler data over the same Q0/O0 DTO contracts', () => {
    const { compiled } = (0, compiler_js_1.compilePartyFixture)();
    const agent = (0, compiler_js_1.projectionPayload)(compiled, index_js_1.PROJECTION_FAMILY_IDS.agentDiscovery);
    strict_1.default.equal(agent.kind, 'agentDiscoveryPayload');
    strict_1.default.deepEqual(agent.queries
        .filter((query) => query.queryId.includes(':query.party_'))
        .map((query) => query.queryId), [
        'party_get',
        'party_list',
        'party_resolve',
        'party_role_get',
        'party_role_list',
        'party_role_resolve',
        'party_role_search',
        'party_search',
    ].map((local) => `${definition_js_1.PARTY_IDS.namespace}:query.${local}`));
    strict_1.default.equal(agent.operations.length, 8);
    strict_1.default.equal(agent.surfaces.length, 6);
    strict_1.default.equal(agent.operations.every((operation) => operation.readBackQueryId.endsWith('_get')), true);
    strict_1.default.equal(agent.operations.some((operation) => /delete|purge|destroy/i.test(operation.operationId)), false);
    strict_1.default.equal(agent.toolIds.length > 0, true);
});
