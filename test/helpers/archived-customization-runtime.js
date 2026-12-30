"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withArchivedCustomizationRuntime = exports.archivedServingRead = exports.archivedServingQuery = exports.archivedRuntimeRead = void 0;
exports.assertArchivedTenantEnvelope = assertArchivedTenantEnvelope;
exports.assertArchivedTenantEnvelopeForChange = assertArchivedTenantEnvelopeForChange;
exports.compileHistoricalTenantEnvelope = compileHistoricalTenantEnvelope;
const strict_1 = __importDefault(require("node:assert/strict"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/customization/src/index.js");
const archived_runtime_process_js_1 = require("./archived-runtime-process.js");
var archived_runtime_process_js_2 = require("./archived-runtime-process.js");
Object.defineProperty(exports, "archivedRuntimeRead", { enumerable: true, get: function () { return archived_runtime_process_js_2.archivedRuntimeRead; } });
Object.defineProperty(exports, "archivedServingQuery", { enumerable: true, get: function () { return archived_runtime_process_js_2.archivedServingQuery; } });
Object.defineProperty(exports, "archivedServingRead", { enumerable: true, get: function () { return archived_runtime_process_js_2.archivedServingRead; } });
Object.defineProperty(exports, "withArchivedCustomizationRuntime", { enumerable: true, get: function () { return archived_runtime_process_js_2.withArchivedCustomizationRuntime; } });
async function assertArchivedTenantEnvelope(run, entity = 'northstar.app:entity.item') {
    await assertArchivedTenantEnvelopeForChange(run, {
        kind: 'addField',
        entity,
        field: { label: 'Inspection notes', type: 'text' },
    });
}
async function assertArchivedTenantEnvelopeForChange(run, change) {
    const patch = (0, index_js_2.parseCustomizationPatch)(change);
    strict_1.default.ok(patch.status === 'parsed');
    // The historical runner supplies both compilers with the same base, policy,
    // and parent bytes independently of changes to the current lineage.
    const { request, release: historical } = (await run(`
import { readFile } from 'node:fs/promises';
import { readUnboundPermissionAcknowledgementFor } from './apps/web/scripts/unbound-permission-acknowledgement.ts';
import { parseCompiledApplication } from './packages/postgres-provider/src/composed-application-runtime.ts';
import { compileInSandbox } from './packages/customization/src/sandbox.ts';
import { serializeRelease } from './packages/customization/src/release-envelope.ts';
const path = 'apps/web/release/app.authored.json';
const compiled = parseCompiledApplication(JSON.parse(await readFile('apps/web/release/app.compiled.json', 'utf8')));
const request = {
  acknowledgement: readUnboundPermissionAcknowledgementFor(path, 'northstar.app:package.application'),
  base: JSON.parse(await readFile(path, 'utf8')),
  chain: [JSON.parse(await readFile(process.argv[2], 'utf8'))],
  tip: serializeRelease(compiled.applications.at(-1) ?? compiled.bootstrap),
};
const result = await compileInSandbox(request);
if (result.status !== 'compiled') throw new Error(JSON.stringify(result));
console.log(JSON.stringify({ request, release: result.steps[0].release }));
`, patch.patch));
    const current = await compileHistoricalTenantEnvelope(request);
    strict_1.default.ok(current.status === 'compiled', JSON.stringify(current));
    const envelope = current.steps[0]?.release;
    strict_1.default.ok(envelope);
    const compiled = (0, index_js_2.parseSerializedRelease)(envelope);
    strict_1.default.equal((0, index_js_1.parseNormalizedApplicationPackageJson)(compiled.normalizedDefinitionBytes)
        .package.provenance, 'tenantAuthored');
    strict_1.default.equal((0, index_js_1.canonicalize)(envelope), (0, index_js_1.canonicalize)(historical), 'both tenant runners reproduce the entire v6 envelope');
    return historical;
}
async function compileHistoricalTenantEnvelope(request) {
    const hasRetiredStorage = request.base.entities?.some(({ entityId }) => entityId === 'northstar.app:entity.purchase_order_amendment');
    return hasRetiredStorage
        ? await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(archived_runtime_process_js_1.beforePurchaseApprovalBaseline, async (compare) => (await compare(`
import { readFile } from 'node:fs/promises';
import { compileInSandbox } from './packages/customization/src/sandbox.ts';
const request = JSON.parse(await readFile(process.argv[2], 'utf8'));
console.log(JSON.stringify(await compileInSandbox(request)));
`, request)))
        : (0, index_js_2.compileInSandbox)(request);
}
