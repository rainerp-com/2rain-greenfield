"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-549 (estimate 234 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const workflow_trigger_reader_js_1 = require("../helpers/workflow-trigger-reader.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const postgres_js_1 = require("../helpers/postgres.js");
const workflow_record_created_suite_js_1 = require("../helpers/workflow-record-created-suite.js");
(0, node_test_1.default)('a tenant record type starts one pinned run per created record, in its own company', { timeout: 1_500_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-record', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
        const tenantSlug = 'workflow-record';
        // Keep the reader boundary on a synthetic base after the ADR-0066 reset.
        const compiledApplication = (0, application_before_stock_count_workflow_js_1.applicationBeforeStockCountWorkflow)().release;
        const seeded = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            tenantSlug,
            compiledApplication,
            port: 0,
            seedProfile: 'distributor',
        });
        await seeded.close();
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            databaseUrl,
            tenantSlug,
            compiledApplication,
        });
        const customization = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl,
            tenantSlug,
            compiledApplication,
        });
        const workerPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 2);
        const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 4);
        try {
            const { tenantId, environmentId } = runtime.identity;
            const scope = { tenant_id: tenantId, environment_id: environmentId };
            const world = (0, agent_world_js_1.worldOver)(runtime, 'postgres');
            const service = customization.service;
            const appointmentType = {
                kind: 'addRecordType',
                label: 'Appointment',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            };
            const typeDraft = await service.draft(appointmentType, 'declarativeEditor');
            strict_1.default.ok(typeDraft.status === 'drafted', JSON.stringify(typeDraft));
            const approval = await service.approve(typeDraft.patchId);
            const compatible = await service.activate(typeDraft.patchId);
            const approver = (await pool.query(`SELECT approving_human_id FROM platform.release_approvals
                WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`, [tenantId, environmentId, approval.activationAttemptId])).rows[0].approving_human_id;
            const operator = await (0, composed_application_runtime_js_1.trustedContext)({
                tenantId,
                environmentId,
                principalId: approver,
            });
            // A second company in the SAME tenant: its record's run must act
            // in that company, so the company is never taken from the default.
            const otherCompany = (0, node_crypto_1.randomUUID)();
            await world.invoke('legal_entity_create', {
                recordId: otherCompany,
                values: {
                    [`${workflow_record_created_suite_js_1.NS}:field.legal_entity_code`]: 'CLINIC-B',
                    [`${workflow_record_created_suite_js_1.NS}:field.legal_entity_name`]: 'Second clinic',
                    [`${workflow_record_created_suite_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${workflow_record_created_suite_js_1.NS}:field.legal_entity_status`]: `${workflow_record_created_suite_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            const book = async (company, name) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const result = await world.invoke('custom_appointment_create', {
                    recordId,
                    legalEntityId: company,
                    values: { [workflow_record_created_suite_js_1.appointmentName]: name },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return recordId;
            };
            // Committed before any workflow subscribes: never fires later.
            const early = await book(agent_world_js_1.COMPANY, 'Booked before the workflow');
            const gateways = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS);
            const view = await gateways.loadView(operator);
            const grants = { queries: [], operations: [] };
            const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, undefined, undefined, workflow_record_created_suite_js_1.trigger);
            strict_1.default.match(sdk.declarations, /type TriggerEvent = /u);
            strict_1.default.doesNotMatch(sdk.declarations, /ReceiptEvent|receiptId/u);
            const body = 'if (event.recordTypeId === ' +
                JSON.stringify(workflow_record_created_suite_js_1.appointment) +
                ' && event.recordId.length === 36) sdk.sleep(10);';
            const fixtureEvent = {
                type: 'recordCreated',
                eventId: (0, node_crypto_1.randomUUID)(),
                recordTypeId: workflow_record_created_suite_js_1.trigger.recordTypeId,
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
            };
            const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
                body,
                executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk).executable,
                authoredBy: operator.principalId,
                fixtures: [
                    {
                        event: fixtureEvent,
                        effects: [
                            {
                                call: { kind: 'sleep', milliseconds: 10 },
                                result: null,
                            },
                        ],
                    },
                ],
            }));
            // Rule 13: the preceding serving binary answers a query on the
            // Appointment release, then refuses the workflow release by name.
            await (0, workflow_trigger_reader_js_1.exerciseWorkflowTriggerReader)({
                databaseUrl,
                identity: runtime.identity,
                compatibleId: compatible.releaseId,
                queryId: `${workflow_record_created_suite_js_1.NS}:query.custom_appointment_get`,
                args: {
                    recordId: early,
                    [`${workflow_record_created_suite_js_1.NS}:parameter.custom_appointment_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                },
                recordId: early,
                declare: async () => {
                    const workflowDraft = await service.draft({
                        kind: 'saveWorkflow',
                        workflow: {
                            schemaVersion: 'v6',
                            workflowId: 'appointment-follow-up',
                            trigger: workflow_record_created_suite_js_1.trigger,
                            bodyDigest,
                            grants,
                        },
                    }, 'conversationalAi');
                    strict_1.default.ok(workflowDraft.status === 'drafted', JSON.stringify(workflowDraft));
                    await service.approve(workflowDraft.patchId, workflowDraft.workflowReviewDigest);
                    return (await service.activate(workflowDraft.patchId)).releaseId;
                },
            });
            strict_1.default.deepEqual((await pool.query(`SELECT w.definition_bindings->'appointment-follow-up'->'recordType' AS binding
                   FROM platform.workflow_activation_watermarks AS w
                   JOIN platform.active_release_pointers AS p USING (tenant_id, environment_id, pointer_id, fence, release_id)
                  WHERE w.tenant_id = $1 AND w.environment_id = $2`, [tenantId, environmentId])).rows, [{ binding: workflow_record_created_suite_js_1.appointment }]);
            // WORKFLOW-3 s1 B4: a recordCreated binding gains no key.
            strict_1.default.deepEqual((await pool.query(`SELECT array_agg(k ORDER BY k) AS keys
                   FROM platform.workflow_activation_watermarks AS w
                   JOIN platform.active_release_pointers AS p USING (tenant_id, environment_id, pointer_id, fence, release_id)
                   CROSS JOIN LATERAL jsonb_object_keys(w.definition_bindings->'appointment-follow-up') AS k
                  WHERE w.tenant_id = $1 AND w.environment_id = $2`, [tenantId, environmentId])).rows, [
                {
                    keys: [
                        'digest',
                        'eventType',
                        'recordType',
                        'unattendedOperations',
                    ],
                },
            ], 'a recordCreated approval binding keeps exactly its keys');
            strict_1.default.deepEqual(await (0, workflow_record_created_suite_js_1.occurrenceDispositions)(pool, tenantId, [early]), [[early, 'PRE_ACTIVATION']], 'a creation before activation is sealed out at the watermark');
            const home = await book(agent_world_js_1.COMPANY, 'Check-up');
            const away = await book(otherCompany, 'Follow-up visit');
            const consumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool);
            strict_1.default.equal(await consumer.claim(scope), 2);
            strict_1.default.equal(await consumer.claim(scope), 0, 'a repeated poll starts no second run');
            const instances = (await pool.query(`SELECT i.trigger_record_id, i.legal_entity_id, i.record_type, i.outbox_id,
                      i.receipt_id, i.causation_depth, r.run_id
                 FROM platform.workflow_instances AS i
                 JOIN platform.workflow_runs AS r USING (tenant_id, environment_id, instance_id, workflow_id)
                WHERE i.tenant_id = $1 ORDER BY i.trigger_record_id`, [tenantId])).rows;
            strict_1.default.deepEqual(instances.map((i) => [
                i.trigger_record_id,
                i.legal_entity_id,
                i.record_type,
                i.outbox_id,
                i.receipt_id,
                i.causation_depth,
            ]), [
                [home, agent_world_js_1.COMPANY, workflow_record_created_suite_js_1.appointment, null, null, 0],
                [away, otherCompany, workflow_record_created_suite_js_1.appointment, null, null, 0],
            ].sort((a, b) => String(a[0]).localeCompare(String(b[0]))));
            // The run re-derives its scope from the occurrence chain and the
            // body sees the generated event: it sleeps only for its own type.
            const execution = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, gateways);
            for (const { run_id } of instances) {
                await execution.step(scope, run_id);
                const status = (await pool.query('SELECT status, reason FROM platform.workflow_runs WHERE run_id = $1', [run_id])).rows[0];
                strict_1.default.equal(status.status, 'WAITING', JSON.stringify(status));
            }
            // Removing the occurrence chain leaves the run without a verified
            // source: the scope function, not the instance row, is authority.
            const scoped = await (0, workflow_record_created_suite_js_1.withScopedWorker)(workerPool, scope, (client) => client.query(`SELECT s.trigger_record_id FROM platform.workflow_instances AS i
                 CROSS JOIN LATERAL platform.workflow_record_trigger_scope(i.instance_id) AS s
                WHERE i.trigger_record_id = $1`, [home]));
            strict_1.default.deepEqual(scoped.rows, [{ trigger_record_id: home }]);
        }
        finally {
            await workerPool.end();
            await runtimePool.end();
            await customization.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('the start key is the occurrence, so N records from one command cannot collapse into one run', { timeout: 300_000 }, async () => {
    // Before this slice the key was (event, workflow): a second record of the
    // same command collapsed into the first one's run.
    await (0, workflow_record_created_suite_js_1.withMigrated)('workflow-start-key', async (client) => {
        const indexes = (await client.query(`SELECT indexdef FROM pg_indexes
            WHERE schemaname = 'platform' AND tablename = 'workflow_instances'
              AND indexdef LIKE 'CREATE UNIQUE INDEX%' ORDER BY indexname`)).rows.map((r) => r.indexdef);
        strict_1.default.ok(indexes.some((d) => /\(tenant_id, environment_id, creation_occurrence_id, workflow_id\) WHERE \(creation_occurrence_id IS NOT NULL\)/u.test(d)), JSON.stringify(indexes));
        strict_1.default.ok(!indexes.some((d) => /\(tenant_id, environment_id, event_id, workflow_id\)$/u.test(d)), 'no unconditional (event, workflow) key collapses a multi-record command');
    });
});
(0, node_test_1.default)('a recordCreated definition digest covers its record type; a receipt keeps its bytes', { timeout: 300_000 }, async () => {
    await (0, workflow_record_created_suite_js_1.withMigrated)('workflow-digest', async (client) => {
        const definition = (recordType) => JSON.stringify({
            tenant_id: (0, node_crypto_1.randomUUID)(),
            environment_id: (0, node_crypto_1.randomUUID)(),
            release_id: (0, node_crypto_1.randomUUID)(),
            workflow_id: 'probe',
            event_type: recordType
                ? 'northstar.runtime:event.record-created'
                : 'northstar.purchasing:event.receipt_posted',
            body_digest: 'b'.repeat(64),
            executable_digest: 'c'.repeat(64),
            sdk_digest: 'd'.repeat(64),
            engine_build: 'engine',
            host_version: 'host',
            sdk_version: 'sdk',
            automation_principal_id: (0, node_crypto_1.randomUUID)(),
            authored_by: (0, node_crypto_1.randomUUID)(),
            grants: { queries: [], operations: [] },
            record_type: recordType,
        });
        const digest = async (recordType) => (await client.query(`SELECT platform.workflow_definition_digest(d) AS digest,
                    encode(sha256(convert_to(jsonb_build_array(
                      d.tenant_id, d.environment_id, d.release_id, d.workflow_id, d.event_type,
                      d.body_digest, d.executable_digest, d.sdk_digest, d.engine_build,
                      d.host_version, d.sdk_version, d.automation_principal_id, d.authored_by,
                      d.grants)::text, 'UTF8')), 'hex') AS legacy
               FROM jsonb_populate_record(NULL::platform.workflow_definitions, $1::jsonb) AS d`, [definition(recordType)])).rows[0];
        const receipt = await digest(null);
        strict_1.default.equal(receipt.digest, receipt.legacy);
        const general = await digest('northstar.app:entity.custom_appointment');
        strict_1.default.notEqual(general.digest, general.legacy);
    });
});
(0, node_test_1.default)('one command creating N records seals N occurrences into one batch on its one event', { timeout: 300_000 }, async () => {
    await (0, workflow_record_created_suite_js_1.withMigrated)('workflow-seal', async (client) => {
        const tenant = await (0, workflow_record_created_suite_js_1.governed)(client, workflow_record_created_suite_js_1.probeAction);
        const company = (0, node_crypto_1.randomUUID)();
        const ids = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        await (0, workflow_record_created_suite_js_1.store)(client, tenant, company, ids);
        await (0, workflow_record_created_suite_js_1.claim)(client, company, ids);
        const event = (0, node_crypto_1.randomUUID)();
        // A synthetic outbox row for this command; its trust FKs are deferred
        // and the transaction rolls back before they would fire.
        await client.query(`INSERT INTO platform.trust_outbox (
           tenant_id, environment_id, outbox_id, outbox_version, invocation_id, change_document_id,
           domain_event_id, request_id, action_id, correlation_id, release_id, release_content_hash,
           event_type, event_schema_version, deduplication_key)
         VALUES ($1, $1, gen_random_uuid(), 'northstar.trust-outbox/v1', gen_random_uuid(), gen_random_uuid(), $2,
           current_setting('north_star.request_id')::uuid, $3, gen_random_uuid(), gen_random_uuid(),
           repeat('a', 64), 'northstar.test:event.probe_created', 'v1', gen_random_uuid()::text)`, [tenant, event, workflow_record_created_suite_js_1.probeAction]);
        const batches = (await client.query(`SELECT b.domain_event_id, b.record_count::text
             FROM platform.record_creation_batches AS b WHERE b.tenant_id = $1`, [tenant])).rows;
        strict_1.default.deepEqual(batches, [
            { domain_event_id: event, record_count: '3' },
        ]);
        const linked = (await client.query(`SELECT count(*)::integer AS count
             FROM platform.record_creation_occurrences AS c
             JOIN platform.record_creation_batches AS b
               USING (tenant_id, environment_id, writer_xid, request_id, action_id)
            WHERE c.tenant_id = $1 AND b.domain_event_id = $2`, [tenant, event])).rows[0].count;
        strict_1.default.equal(linked, 3, 'each record is its own occurrence of the one event');
        // A creation after the seal would never reach a subscriber.
        await strict_1.default.rejects((0, workflow_record_created_suite_js_1.claim)(client, company, [(0, node_crypto_1.randomUUID)()]), /after its command was sealed/u);
        await client.query('ROLLBACK');
    });
});
(0, node_test_1.default)('an unsealed occurrence cannot commit', { timeout: 300_000 }, async () => {
    await (0, workflow_record_created_suite_js_1.withMigrated)('workflow-unsealed', async (client) => {
        const tenant = await (0, workflow_record_created_suite_js_1.governed)(client, workflow_record_created_suite_js_1.probeAction);
        const company = (0, node_crypto_1.randomUUID)();
        const ids = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        await (0, workflow_record_created_suite_js_1.store)(client, tenant, company, ids);
        await (0, workflow_record_created_suite_js_1.claim)(client, company, ids);
        strict_1.default.equal((await (0, workflow_record_created_suite_js_1.occurrences)(client, tenant)).length, 2);
        await strict_1.default.rejects(client.query('COMMIT'), { code: '23503' });
    });
});
(0, node_test_1.default)('a creation is matched in its own company and refused outside a governed write', { timeout: 300_000 }, async () => {
    await (0, workflow_record_created_suite_js_1.withMigrated)('workflow-company', async (client) => {
        const tenant = await (0, workflow_record_created_suite_js_1.governed)(client, workflow_record_created_suite_js_1.probeAction);
        const [north, south] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        const shared = (0, node_crypto_1.randomUUID)();
        // North already stores the ID; South creates the same ID.
        await (0, workflow_record_created_suite_js_1.store)(client, tenant, north, [shared]);
        await (0, workflow_record_created_suite_js_1.store)(client, tenant, south, [shared]);
        await (0, workflow_record_created_suite_js_1.claim)(client, south, [shared]);
        strict_1.default.deepEqual(await (0, workflow_record_created_suite_js_1.occurrences)(client, tenant), [
            { record_id: shared, company_id: south },
        ]);
        // A record this company does not store is refused, never recorded.
        await strict_1.default.rejects((0, workflow_record_created_suite_js_1.claim)(client, south, [(0, node_crypto_1.randomUUID)()]), /not stored in this scope/u);
        await client.query('ROLLBACK');
        await (0, workflow_record_created_suite_js_1.governed)(client, null);
        await (0, workflow_record_created_suite_js_1.store)(client, tenant, north, [(0, node_crypto_1.randomUUID)()]);
        await strict_1.default.rejects((0, workflow_record_created_suite_js_1.claim)(client, north, [shared]), /outside a governed write/u);
        await client.query('ROLLBACK');
    });
});
