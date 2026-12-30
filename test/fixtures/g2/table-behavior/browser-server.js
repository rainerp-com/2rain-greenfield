"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const app_server_js_1 = require("../../../../apps/web/src/app-server.js");
const close_server_js_1 = require("../../../../apps/web/test/browser/close-server.js");
const definition_js_1 = require("../party/definition.js");
const runtime_harness_js_1 = require("../party/runtime-harness.js");
const targetId = 'f0000000-0000-4000-8000-000000000001';
void main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
});
async function main() {
    await (0, runtime_harness_js_1.withRealPartyRuntime)('table-behavior-browser', async (runtime) => {
        await Promise.all(Array.from({ length: 100 }, (_, index) => (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: fillerId(index + 1),
            values: partyValues(`P-FILLER-${String(index + 1).padStart(3, '0')}`, `Page filler ${String(index + 1).padStart(3, '0')}`),
        })));
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: targetId,
            values: partyValues('P-TARGET', 'Page Two Needle'),
        });
        const archivedId = 'e0000000-0000-4000-8000-000000000001';
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: archivedId,
            values: partyValues('P-ARCHIVED', 'Archived Needle'),
        });
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_archive', {
            expectedRevision: 1,
            recordId: archivedId,
        });
        const rolePartyId = 'd0000000-0000-4000-8000-000000000001';
        await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_create', {
            recordId: rolePartyId,
            values: partyValues('P-ROLE-PARENT', 'Role Parent'),
        });
        for (const [index, roleKind] of ['supplier', 'customer'].entries()) {
            await (0, runtime_harness_js_1.invokePartyOperation)(runtime, runtime.views.a, 'party_role_create', {
                recordId: `c0000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
                relations: { [definition_js_1.PARTY_IDS.relationIds.roleParty]: rolePartyId },
                values: {
                    [definition_js_1.PARTY_IDS.fieldIds.roleKind]: `${definition_js_1.PARTY_IDS.namespace}:option.${roleKind}`,
                    [definition_js_1.PARTY_IDS.fieldIds.roleStatus]: `${definition_js_1.PARTY_IDS.namespace}:option.active`,
                },
            });
        }
        const server = (0, app_server_js_1.createSurfaceRuntimeServer)(runtime.entry, {
            operationGateway: runtime.operationGateway,
            operationMediation: runtime.operationMediation,
            queryGateway: runtime.queryGateway,
        });
        const baseUrl = await listen(server);
        process.stdout.write(`TABLE_BEHAVIOR_BROWSER_READY ${JSON.stringify({ baseUrl })}\n`);
        await shutdownSignal();
        await (0, close_server_js_1.closeServer)(server);
    });
}
function fillerId(index) {
    return `10000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
}
function partyValues(number, name) {
    return {
        [definition_js_1.PARTY_IDS.fieldIds.contactSummary]: `${number.toLowerCase()}@example.test`,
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
