"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-437 (estimate 130 s)
/**
 * NUMBER-OWN-1 on PostgreSQL: a record an automation makes gets the next
 * number of its company, once. A visit is saved; the owner's automation then
 * makes a job by the same Create a person presses, with nobody present; the
 * automation cannot give a number itself, and stepping it again makes nothing.
 *
 * Jobs and visits are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const schemas_js_1 = require("../../packages/canonical-model/src/schemas.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const NUMBER = (0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_job_number`);
const TITLE = (0, proof_names_js_1.field)(`${own_numbering_fixture_js_1.JOBS}_title`);
const CREATE = `${proof_names_js_1.N}operation.${own_numbering_fixture_js_1.JOBS}_create`;
const WORKFLOW = 'job-for-a-visit';
(0, node_test_1.default)('a record an automation makes is numbered', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-numbering-automation', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const options = {
            databaseUrl,
            tenantSlug: 'own-numbering-automation',
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)([...own_numbering_fixture_js_1.NUMBER_SETUP, own_numbering_fixture_js_1.NUMBERED.jobs]).changes.map(({ patch }) => patch)),
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const { service, close } = await (0, composition_root_js_1.openCustomizeService)(options);
        const workerPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 2);
        const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 4);
        try {
            const { tenantId, environmentId } = app.runtime.identity;
            const scope = { tenant_id: tenantId, environment_id: environmentId };
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const first = await world.create(own_numbering_fixture_js_1.JOBS, { title: 'By hand' });
            const bindings = [own_numbering_fixture_js_1.VISITS, own_numbering_fixture_js_1.JOBS].flatMap((type) => ['create', 'read'].map((action) => ({
                action,
                permissionId: `${proof_names_js_1.N}permission.${type}_${action}`,
                resourceId: `${proof_names_js_1.N}entity.${type}`,
            })));
            const owner = await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve((0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view).principalId));
            const author = await (0, composed_application_runtime_js_1.trustedContext)({
                tenantId,
                environmentId,
                principalId: owner,
            });
            const allow = (principalId) => (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, { tenantId, environmentId, principalId }, bindings, `own-numbering-${principalId.slice(0, 8)}`);
            await allow((0, workflow_admission_js_1.workflowAutomationPrincipal)(tenantId, environmentId, WORKFLOW));
            const gateways = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS);
            const trigger = schemas_js_1.RecordCreatedTriggerSchema.parse({
                kind: 'recordCreated',
                triggerVersion: 'v1',
                recordTypeId: `${proof_names_js_1.N}entity.${own_numbering_fixture_js_1.VISITS}`,
            });
            const grants = { queries: [], operations: [CREATE] };
            const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(await gateways.loadView(author), grants, undefined, undefined, trigger);
            strict_1.default.ok(!JSON.stringify(sdk).includes(NUMBER), 'an automation is offered the number to fill');
            const event = {
                type: 'recordCreated',
                eventId: (0, node_crypto_1.randomUUID)(),
                recordTypeId: trigger.recordTypeId,
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
            };
            const body = `sdk.operation(${JSON.stringify(CREATE)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(TITLE)}: 'By itself' } });`;
            const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, author, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, author, {
                body,
                executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk).executable,
                authoredBy: author.principalId,
                fixtures: [
                    {
                        event,
                        effects: [
                            {
                                call: {
                                    kind: 'operation',
                                    id: CREATE,
                                    input: {
                                        recordId: event.eventId,
                                        legalEntityId: agent_world_js_1.COMPANY,
                                        values: { [TITLE]: 'By itself' },
                                    },
                                },
                                result: {
                                    outcome: 'succeeded',
                                    readBack: {
                                        recordId: event.eventId,
                                        revision: 1,
                                        values: {},
                                    },
                                },
                            },
                        ],
                    },
                ],
            }));
            const draft = await service.draft({
                kind: 'saveWorkflow',
                workflow: {
                    schemaVersion: 'v6',
                    workflowId: WORKFLOW,
                    trigger,
                    bodyDigest,
                    grants,
                },
            }, 'conversationalAi');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            const { activationAttemptId } = await service.approve(draft.patchId, draft.workflowReviewDigest);
            // It may do what both it and whoever approved it may do, read when
            // the change goes live.
            const { rows: approvals } = await pool.query(`SELECT approving_human_id AS id FROM platform.release_approvals
              WHERE activation_attempt_id = $1`, [activationAttemptId]);
            await allow(approvals[0].id);
            await service.activate(draft.patchId);
            const visit = await world.create(own_numbering_fixture_js_1.VISITS, { name: 'Monday' });
            strict_1.default.equal(await new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool).claim(scope), 1);
            const execution = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, gateways);
            const run = async () => (await pool.query(`SELECT r.run_id, r.status, r.reason FROM platform.workflow_runs AS r
                   JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
                  WHERE i.workflow_id = $1 AND i.trigger_record_id = $2`, [WORKFLOW, visit.recordId])).rows[0];
            for (let step = 0; step < 5; step += 1)
                if ((await run()).status === 'RUNNABLE')
                    await execution.step(scope, (await run()).run_id);
            strict_1.default.equal((await run()).status, 'COMPLETED', JSON.stringify(await run()));
            const jobs = async () => (await world.list(`${proof_names_js_1.N}query.${own_numbering_fixture_js_1.JOBS}_list`))
                .map((r) => [r.values[TITLE], r.values[NUMBER]])
                .toSorted();
            const made = [
                ['By hand', 'J-0101'],
                ['By itself', 'J-0102'],
            ];
            strict_1.default.deepEqual(await jobs(), made);
            await execution.step(scope, (await run()).run_id).catch(() => null);
            strict_1.default.deepEqual(await jobs(), made, 'made twice');
            strict_1.default.ok(first.recordId);
            // STARTER-2: a live workflow whose stored body is damaged does not
            // take the Customize page away, nor the way back on it.
            const page = async () => {
                const shown = await (0, customize_screen_js_1.renderCustomizeScreen)(service, '/?customize', null);
                strict_1.default.equal(shown.statusCode, 200, shown.html.slice(0, 2000));
                strict_1.default.match(shown.html, /Live workflows/u);
                strict_1.default.match(shown.html, /Roll back the latest change/u);
                return shown.html;
            };
            strict_1.default.match(await page(), /data-starter-id="distribution"/u);
            // The store holds body and digest together; here it no longer does.
            await pool.query('ALTER TABLE platform.workflow_body_blobs DROP CONSTRAINT workflow_body_blobs_check');
            for (const [damaged, code] of [
                ['{"body":"sdk.changed();"}', /sdk\.changed/u],
                ['not a workflow', /stored code of this workflow cannot be read/u],
            ]) {
                const client = await pool.connect();
                try {
                    await client.query('SET session_replication_role = replica');
                    const { rowCount } = await client.query('UPDATE platform.workflow_body_blobs SET bundle=$1 WHERE body_digest=$2', [Buffer.from(damaged), bodyDigest]);
                    strict_1.default.equal(rowCount, 1);
                }
                finally {
                    await client.query('SET session_replication_role = origin');
                    client.release();
                }
                const html = await page();
                strict_1.default.match(html, code);
                strict_1.default.match(html, /data-starter-unreadable/u);
                strict_1.default.doesNotMatch(html, /data-starter-id/u);
                const step = await service.draftStarter('distribution', [
                    { step: 'purchase-orders', name: 'Purchase orders' },
                ]);
                strict_1.default.ok(step.outcome.status === 'refused');
                strict_1.default.match(step.outcome.message, /cannot be read now/u);
            }
        }
        finally {
            await workerPool.end();
            await runtimePool.end();
            await close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
