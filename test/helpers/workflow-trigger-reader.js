"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.workflowTriggerPredecessor = void 0;
exports.exerciseWorkflowTriggerReader = exerciseWorkflowTriggerReader;
/**
 * Rule 13 for the recordCreated member (ADR-0073 A1, rung 50). The preceding
 * serving binary is run from its own unmodified tree. It must answer a query on
 * a release it supports, and then refuse a release carrying a general workflow
 * trigger by name, through its own production loader.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const logical_field_js_1 = require("../../packages/canonical-model/src/logical-field.js");
const workflows_js_1 = require("../../packages/canonical-model/src/workflows.js");
const archived_customization_runtime_js_1 = require("./archived-customization-runtime.js");
// The preceding main tip when the slice merged (TRAIN-Q, e112d58f, reader 49).
exports.workflowTriggerPredecessor = 'e112d58ff799912d7b743d5eb7fbd79f796c5318';
/** The preceding binary's request path, issuing one governed query. */
const probe = `
import { readFile } from 'node:fs/promises';
import { ObservabilityMetrics } from './packages/observability/src/index.ts';
import { rolePool, trustedContext } from './packages/postgres-provider/src/composed-application-runtime.ts';
import { PostgresRequestRuntimeViewService } from './packages/postgres-provider/src/request-runtime-view-service.ts';
import { composeServingGateways, readVerifiedServing, loadServingRelease } from './packages/postgres-provider/src/serving-gateways.ts';
import { AuthenticatedRequestRuntimeEntryAdapter } from './packages/runtime/src/request-runtime-view.ts';
import { AuthenticatedRequestEntryAdapter } from './packages/runtime/src/request-context.ts';
import { SEMANTIC_QUERY_REQUEST_VERSION } from './packages/runtime/src/semantic-query-gateway.ts';
const i = JSON.parse(await readFile(process.argv[2], 'utf8'));
const pool = rolePool(i.databaseUrl, 'north_star_runtime', 2);
const ctx = await trustedContext(i.identity);
try {
  const pointer = await readVerifiedServing(pool, ctx);
  try {
    const serving = await loadServingRelease(pool, ctx, pointer.releaseId);
    const gates = composeServingGateways(pool, pool, ctx, serving, new ObservabilityMetrics(), { providerErrorMappings: [], writeInvariants: [] });
    const entry = new AuthenticatedRequestRuntimeEntryAdapter(
      new AuthenticatedRequestEntryAdapter(async () => i.identity),
      new PostgresRequestRuntimeViewService(pool),
      gates.policy,
    );
    const result = await entry.run({ headers: {} }, (v) => gates.queryGateway.invoke(v, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION, queryId: i.queryId, arguments: i.args,
    }));
    console.log(JSON.stringify({ outcome: 'served', releaseId: pointer.releaseId, records: result.records.map((r) => r.recordId) }));
  } catch (error) {
    // The loader names the refusal; read it from the production loader itself.
    let loader;
    try { await new PostgresRequestRuntimeViewService(pool).load(ctx); } catch (e) { loader = { code: e.code, message: e.message }; }
    console.log(JSON.stringify({ outcome: 'refused', releaseId: pointer.releaseId, code: error.code, message: error.message, loader }));
  }
} finally {
  await pool.end();
}
`;
async function exerciseWorkflowTriggerReader(input) {
    await (0, archived_customization_runtime_js_1.withArchivedCustomizationRuntime)(exports.workflowTriggerPredecessor, async (run) => {
        const request = {
            databaseUrl: input.databaseUrl,
            identity: input.identity,
            queryId: input.queryId,
            args: input.args,
        };
        const served = (await run(probe, request));
        strict_1.default.deepEqual(served, {
            outcome: 'served',
            releaseId: input.compatibleId,
            records: [input.recordId],
        }, 'the preceding binary answers a query on the release it supports');
        const activated = await input.declare();
        const refused = (await run(probe, request));
        strict_1.default.equal(refused.outcome, 'refused', JSON.stringify(refused));
        strict_1.default.equal(refused.releaseId, activated);
        const named = 'runtime capability northstar.runtime:capability.surface-manifest requires version ' +
            String(workflows_js_1.RECORD_CREATED_TRIGGER_READER) +
            ' and this runtime supports ' +
            String(logical_field_js_1.LOGICAL_FIELD_READER);
        strict_1.default.equal(refused.loader?.code, 'UNSUPPORTED_RUNTIME_CAPABILITY');
        strict_1.default.ok(refused.loader.message.includes(named), JSON.stringify(refused.loader));
    });
}
