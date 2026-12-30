"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.flowDesk = flowDesk;
/**
 * CODE-FLOW-1 on PostgreSQL: one company with both made-up trades, a workflow
 * made live through Customize as any is, the worker with a clock of its own,
 * and the people who answer what it proposes.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const engine_sources_js_1 = require("../../packages/canonical-model/src/engine-sources.js");
const workflow_engine_reads_js_1 = require("../../packages/postgres-provider/src/workflow-engine-reads.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const workflow_flow_world_js_1 = require("./workflow-flow-world.js");
/** Types of ours that these tests need a right on, beside the company's own. */
const OURS = new Set(['party', 'inventory_movement']);
const rightOf = (type, action, on = type) => ({
    action,
    permissionId: `northstar.app:permission.${OURS.has(type) ? '' : 'custom_'}${type}_${action}`,
    resourceId: OURS.has(on) ? `northstar.app:entity.${on}` : (0, workflow_flow_world_js_1.entity)(on),
});
async function flowDesk(connection, pool, tenantSlug, types, 
/** What this company has besides: its own roles, and what is kept from them. */
more = []) {
    const { user, host, port, database } = connection;
    const databaseUrl = `postgresql://${String(user)}@${String(host)}:${String(port)}/${String(database)}`;
    const installed = {
        compiledApplication: (0, workflow_flow_world_js_1.flowRelease)(more).compiled,
        databaseUrl,
        tenantSlug,
    };
    const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(installed);
    const customization = await (0, composition_root_js_1.openCustomizeService)(installed);
    const worker = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 3);
    const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 6);
    const { tenantId, environmentId } = runtime.identity;
    const scope = { tenant_id: tenantId, environment_id: environmentId };
    const world = (0, agent_world_js_1.worldOver)(runtime, String(database), databaseUrl, tenantSlug);
    const service = customization.service;
    const approver = async () => (0, composed_application_runtime_js_1.trustedContext)({
        tenantId,
        environmentId,
        principalId: (await pool.query('SELECT approving_human_id AS id FROM platform.release_approvals WHERE tenant_id=$1 AND approving_human_id IS NOT NULL LIMIT 1', [tenantId])).rows[0].id,
    });
    // The robot and its approver may read these types and make a probe.
    const bindings = types.flatMap((type) => ['create', 'read'].map((action) => rightOf(type, action)));
    const gateway = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS, undefined, 
    // As the local demo says: a company's own programs may run beside it.
    true);
    /** Saved, verified, approved and made live. Returns what was read. */
    const automate = async (made, before = []) => {
        const operator = await approver();
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, bindings, 'flow-approver');
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, {
            tenantId,
            environmentId,
            principalId: (0, workflow_admission_js_1.workflowAutomationPrincipal)(tenantId, environmentId, made.workflowId),
        }, bindings, `flow-${made.workflowId}`);
        const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(await gateway.loadView(operator), made.grants, undefined, undefined, made.trigger, 
        // As Customize hands it in: the live design reads none of them yet.
        (0, workflow_engine_reads_js_1.catalogueReads)((0, engine_sources_js_1.engineCatalogue)((0, workflow_flow_world_js_1.flowRelease)([...more, ...before]).authored)));
        const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
            body: made.body,
            executable: (0, workflow_compile_js_1.compileWorkflowBody)(made.body, sdk).executable,
            authoredBy: operator.principalId,
            fixtures: made.fixtures,
        }));
        const draft = await service.draft({
            kind: 'saveWorkflow',
            workflow: {
                schemaVersion: 'v6',
                workflowId: made.workflowId,
                trigger: made.trigger,
                bodyDigest,
                grants: made.grants,
            },
        }, 'conversationalAi');
        strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft).slice(0, 3000));
        await service.approve(draft.patchId, draft.workflowReviewDigest);
        const live = await service.activate(draft.patchId);
        strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
        return draft;
    };
    /** Any other change of the design, live as an owner makes it. */
    const publish = async (change) => {
        const draft = await service.draft(change, 'visualBuilder');
        strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft).slice(0, 3000));
        await service.approve(draft.patchId, draft.workflowReviewDigest);
        const live = await service.activate(draft.patchId);
        strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
    };
    let now = new Date();
    const consumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(worker);
    const execution = new workflow_execution_js_1.PostgresWorkflowExecution(worker, runtimePool, gateway, undefined, () => now);
    /** Passes of the worker until nothing is left to do. */
    const work = async () => {
        await consumer.claim(scope);
        for (let pass = 0; pass < 24; pass += 1) {
            await execution.tick(scope);
            const { rows } = await pool.query("SELECT 1 FROM platform.workflow_runs WHERE tenant_id=$1 AND status='RUNNABLE' LIMIT 1", [tenantId]);
            if (!rows.length)
                return;
        }
        strict_1.default.fail('the worker never came to rest');
    };
    /** One request of a signed-in person of the demo. */
    const as = (actor, act) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, (view) => act(runtime.workflowAnswers, view));
    return {
        world,
        pool,
        runtimePool,
        worker,
        scope,
        tenantId,
        environmentId,
        service,
        execution,
        automate,
        publish,
        work,
        as,
        engines: runtime.engines,
        /** Somebody with exactly these rights, in this company. */
        async person(name, 
        /** `on`: the type the right is about, where it is another one. */
        rights, 
        /** The company's own role they hold; without one, no role of its. */
        staffRole) {
            const principalId = (0, node_crypto_1.randomUUID)();
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, { tenantId, environmentId, principalId }, rights.map(([type, action, on]) => rightOf(type, action, on)), staffRole
                ? `staff-business:${staffRole}:${(0, node_crypto_1.randomUUID)()}`
                : `flow-person-${name}`);
            return async (act) => act(runtime.workflowAnswers, await gateway.loadView({ tenantId, environmentId, principalId }));
        },
        /** As who approves releases, through the same views as anybody. */
        async approver(act) {
            return act(runtime.workflowAnswers, await gateway.loadView(await approver()));
        },
        /** One yes-or-no question of the database, as who approves releases. */
        async asApprover(ask) {
            return (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, await approver(), async (client) => (await ask(client)).rows[0].ok, 'read committed');
        },
        /** As whoever approved the release: the one who may stop a run. */
        async stopAsApprover(runId) {
            return (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, await approver(), async (client) => (await client.query('SELECT platform.workflow_stop_run($1) AS stopped', [runId])).rows[0].stopped, 'read committed');
        },
        /** One transaction on the application's own login, for the walls. */
        async asDatabase(who, act) {
            const principalId = who === 'robot'
                ? (await pool.query('SELECT automation_principal_id AS id FROM platform.workflow_definitions WHERE tenant_id=$1 LIMIT 1', [tenantId])).rows[0].id
                : await runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${who}` } }, async (view) => view.principalId);
            return (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, await (0, composed_application_runtime_js_1.trustedContext)({ tenantId, environmentId, principalId }), act, 'read committed');
        },
        /** The worker's own clock, moved on. */
        later(milliseconds) {
            now = new Date(now.getTime() + milliseconds);
        },
        /** The runs a record started, with what each call gave. */
        async runs(recordId, workflowId) {
            const { rows } = await pool.query(`SELECT r.run_id, r.status, r.reason, coalesce((SELECT jsonb_agg(jsonb_build_object(
                  'call',convert_from(q.canonical_bytes,'UTF8')::jsonb,'result',convert_from(a.canonical_bytes,'UTF8')::jsonb) ORDER BY q.cursor)
                FROM platform.workflow_journal q JOIN platform.workflow_journal a USING (tenant_id,environment_id,run_id,cursor)
               WHERE q.run_id=r.run_id AND q.kind='REQUEST' AND a.kind='RESULT'),'[]'::jsonb) AS journal
           FROM platform.workflow_runs r JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id,workflow_id)
          WHERE r.tenant_id=$1 AND ($3::text IS NULL OR r.workflow_id=$3) AND (SELECT s.trigger_record_id FROM platform.record_creation_occurrences o,
                  LATERAL (SELECT o.record_id AS trigger_record_id) s
                 WHERE o.occurrence_id=i.creation_occurrence_id)=$2::uuid
          ORDER BY r.created_at`, [tenantId, recordId, workflowId ?? null]);
            return rows;
        },
        async close() {
            await Promise.all([worker.end(), runtimePool.end()]);
            await customization.close();
            await runtime.close();
        },
    };
}
