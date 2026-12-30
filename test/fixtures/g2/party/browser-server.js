"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const app_server_js_1 = require("../../../../apps/web/src/app-server.js");
const close_server_js_1 = require("../../../../apps/web/test/browser/close-server.js");
const definition_js_1 = require("./definition.js");
const runtime_harness_js_1 = require("./runtime-harness.js");
const resolver_harness_js_1 = require("./resolver-harness.js");
void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
async function main() {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('party-browser', async (runtime) => {
        const partyId = (0, node_crypto_1.randomUUID)();
        const created = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: partyId,
            values: partyValues('P-WEB-001', 'Browser Party'),
        });
        strict_1.default.ok(created.trust);
        const rolePartyId = (0, node_crypto_1.randomUUID)();
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: rolePartyId,
            values: partyValues('P-WEB-ROLES', 'Browser Role Parent'),
        });
        for (const localRole of ['supplier', 'customer']) {
            const role = await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: rolePartyId },
                values: {
                    [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.${localRole}`,
                    [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                },
            });
            strict_1.default.ok(role.trust);
        }
        for (const number of ['P-WEB-002', 'P-WEB-003']) {
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: partyValues(number, 'Browser Duplicate'),
            });
        }
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            values: partyValues('P-WEB-005', 'P-WEB-002'),
        });
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'P-WEB-001')).outcome, 'exact');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Browser Party'))
            .outcome, 'ambiguous');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Browser Duplicate'))
            .outcome, 'ambiguous');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'P-WEB-002')).outcome, 'ambiguous');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'Browser Duplicte'))
            .outcome, 'ambiguous');
        strict_1.default.equal((await (0, resolver_harness_js_1.resolvePartyName)(runtime, runtime.views.a, 'No such party'))
            .outcome, 'not-found');
        const queryDto = (await (0, runtime_harness_js_1.invokePartyQuery)(runtime, runtime.views.a, 'party_get', {
            recordId: partyId,
        })).records[0];
        const agentQueryId = runtime.views.a.projections.agent.payload.queries.find((query) => query.queryId === `${definition_js_1.PARTY_IDS.namespace}:query.party_get`)?.queryId;
        strict_1.default.ok(agentQueryId);
        const agentDto = (await runtime.queryGateway.invoke(runtime.views.a, {
            arguments: { recordId: partyId },
            queryId: agentQueryId,
            schemaVersion: 'northstar.semantic-query-request/v1',
        })).records[0];
        strict_1.default.deepEqual(agentDto, queryDto);
        const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
            operationGateway: runtime.operationGateway,
            operationMediation: runtime.operationMediation,
            queryGateway: runtime.queryGateway,
        });
        const baseUrl = await listen(server);
        process.stdout.write(`PARTY_BROWSER_READY ${JSON.stringify({ baseUrl, partyId })}\n`);
        await shutdownSignal();
        await (0, close_server_js_1.closeServer)(server);
    });
}
function partyValues(number, name) {
    return {
        [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: 'browser@example.test',
        [definition_js_1.PARTY_IDS.fieldIds.name]: name,
        [definition_js_1.PARTY_IDS.fieldIds.number]: number,
    };
}
async function listen(server) {
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });
    const address = server.address();
    strict_1.default.ok(address && typeof address === 'object');
    return `http://127.0.0.1:${address.port}`;
}
async function shutdownSignal() {
    await new Promise((resolve) => {
        process.once('SIGINT', resolve);
        process.once('SIGTERM', resolve);
    });
}
