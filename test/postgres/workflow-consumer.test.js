"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-79 (estimate 599 s)
require("../helpers/use-orders-design.js");
require("../helpers/orders-design-assistant.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const workflow_sdk_version_js_1 = require("../../packages/postgres-provider/src/workflow-sdk-version.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const promises_1 = require("node:timers/promises");
const canonical_model_1 = require("@north-star/canonical-model");
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const retired_order_bindings_js_1 = require("../../packages/domain/src/retired-order-bindings.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const workflow_verification_js_1 = require("../../packages/postgres-provider/src/workflow-verification.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const index_js_1 = require("../../packages/operations-agent/src/index.js");
const workflow_start_limits_js_1 = require("../helpers/workflow-start-limits.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const staff_decision_checks_js_1 = require("../helpers/staff-decision-checks.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const reference_scripts_js_1 = require("../agent/reference-scripts.js");
const tasks_js_1 = require("../agent/tasks.js");
const postgres_js_1 = require("../helpers/postgres.js");
const operation = 'northstar.app:operation.custom_receipt_review_create';
const entity = 'northstar.app:entity.custom_receipt_review';
const reviewName = 'northstar.app:field.custom_receipt_review_name';
const contextName = 'northstar.app:field.custom_review_context_name';
const contextRead = 'northstar.app:permission.custom_review_context_read';
const contextEntity = 'northstar.app:entity.custom_review_context';
const contextLink = 'northstar.app:relation.custom_receipt_review_context';
const companyReview = 'northstar.app:operation.custom_company_review_update';
const companyName = 'northstar.app:field.custom_company_review_name';
const excludedRole = 'workflow-receipt-excluded';
(0, node_test_1.default)('verified activation and restart-safe receipt consumption with same-pin remedy', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-receipt', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
        const tenantSlug = 'workflow-receipt';
        const seeded = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            tenantSlug,
            port: 0,
            seedProfile: 'distributor',
        });
        await seeded.close();
        const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)({
            databaseUrl,
            tenantSlug,
        });
        const customization = await (0, composition_root_js_1.openCustomizeService)({
            databaseUrl,
            tenantSlug,
        });
        const workerPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 2);
        const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 4);
        try {
            const { tenantId, environmentId } = runtime.identity;
            const scope = { tenant_id: tenantId, environment_id: environmentId };
            const world = (0, agent_world_js_1.worldOver)(runtime, 'postgres');
            await postReceipt(world);
            const prior = await latestReceipt(pool, tenantId);
            const consumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool);
            strict_1.default.deepEqual(await consumer.scopes(), [scope]);
            strict_1.default.equal(await consumer.claim(scope), 0, 'a fence with no watermark starts nothing');
            await assertNoWorkflowActivationOverhead(pool, tenantId);
            const service = customization.service;
            const recordsDraft = await service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Review Context',
                        fields: [{ label: 'Name', type: 'text' }],
                    },
                    {
                        kind: 'addRecordType',
                        label: 'Receipt Review',
                        fields: [
                            { label: 'Name', type: 'text' },
                            { label: 'Receipt Reference', type: 'text' },
                        ],
                    },
                    {
                        kind: 'addLink',
                        entity,
                        label: 'Context',
                        target: contextEntity,
                    },
                    {
                        kind: 'addRecordType',
                        label: 'Company Review',
                        companyOwnership: 'entityOwned',
                        fields: [{ label: 'Name', type: 'text' }],
                    },
                ],
            }, 'declarativeEditor');
            strict_1.default.ok(recordsDraft.status === 'drafted', JSON.stringify(recordsDraft));
            await service.approve(recordsDraft.patchId);
            await service.activate(recordsDraft.patchId);
            const validationTarget = (await service.targets()).validationTargets?.find((target) => target.entityId === entity);
            strict_1.default.ok(validationTarget);
            const validationDraft = await service.draft((0, validation_draft_js_1.fieldComparisonValidationDraft)(validationTarget, {
                fieldId: reviewName,
                operator: 'notEqual',
                otherFieldId: contextName,
                relationId: contextLink,
                message: 'The review needs a different name from its context.',
            }), 'declarativeEditor');
            strict_1.default.ok(validationDraft.status === 'drafted', JSON.stringify(validationDraft));
            await service.approve(validationDraft.patchId);
            await service.activate(validationDraft.patchId);
            const foreignCompany = (0, node_crypto_1.randomUUID)();
            await world.invoke('legal_entity_create', {
                recordId: foreignCompany,
                values: {
                    'northstar.app:field.legal_entity_code': 'WORKFLOW-B',
                    'northstar.app:field.legal_entity_name': 'Workflow review company',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                },
            });
            const foreignRecord = (0, node_crypto_1.randomUUID)();
            await world.invoke('custom_company_review_create', {
                legalEntityId: foreignCompany,
                recordId: foreignRecord,
                values: { [companyName]: 'Foreign review' },
            });
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, { tenantId, environmentId, principalId: (0, node_crypto_1.randomUUID)() }, [], excludedRole);
            const draft = await service.draft({
                kind: 'narrowPermission',
                roleKey: excludedRole,
                target: { kind: 'operation', id: operation },
            }, 'declarativeEditor');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            const approval = await service.approve(draft.patchId);
            const enrolled = await service.activate(draft.patchId);
            const approver = (await pool.query(`SELECT approving_human_id FROM platform.release_approvals
          WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`, [tenantId, environmentId, approval.activationAttemptId])).rows[0].approving_human_id;
            const automation = {
                tenantId,
                environmentId,
                principalId: (0, node_crypto_1.randomUUID)(),
            };
            const operator = await (0, composed_application_runtime_js_1.trustedContext)({
                tenantId,
                environmentId,
                principalId: approver,
            });
            const bindings = [
                ...['create', 'read'].map((action) => ({
                    action,
                    permissionId: `northstar.app:permission.custom_receipt_review_${action}`,
                    resourceId: entity,
                })),
                {
                    action: 'read',
                    permissionId: contextRead,
                    resourceId: contextEntity,
                },
                {
                    action: 'update',
                    permissionId: 'northstar.app:permission.custom_company_review_update',
                    resourceId: 'northstar.app:entity.custom_company_review',
                },
            ];
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, automation, bindings, 'workflow-receipt-automation');
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, bindings, 'workflow-receipt-approver');
            const gateways = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS);
            // The policy and audit probes below need a declared query so they
            // reach the live policy and company checks.
            const queryId = 'northstar.app:query.purchase_order_list';
            const grants = {
                queries: [queryId],
                operations: [operation, companyReview].sort(),
            };
            const view = await gateways.loadView(automation);
            const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants);
            const receivingReadModel = 'northstar.app:query.receiving_receipt_lines';
            const registeredReadModel = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, receivingReadModel);
            strict_1.default.ok(registeredReadModel &&
                'readModel' in registeredReadModel &&
                registeredReadModel.readModel);
            strict_1.default.throws(() => (0, workflow_sdk_js_1.generateWorkflowSdk)(view, {
                queries: [receivingReadModel],
                operations: [],
            }), /Workflow query grant does not resolve/);
            const createReviewInput = `{ recordId: event.receiptId, values: {
        'northstar.app:field.custom_receipt_review_name': 'Pending',
        'northstar.app:field.custom_receipt_review_receipt_reference': event.receiptId
      }}`;
            const body = `sdk.operation('${operation}', ${createReviewInput});`;
            const compiled = (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk);
            // Fixture admission uses privileged storage until the verifier slice.
            strict_1.default.equal(await consumer.claim(scope), 0);
            await service.rollback();
            const bundle = JSON.stringify({ body, fixtures: [] });
            await pool.query(`INSERT INTO platform.workflow_body_blobs VALUES ($1, $2, $3, $4)`, [tenantId, environmentId, (0, workflow_execution_js_1.sha256)(bundle), Buffer.from(bundle)]);
            await pool.query(`
        INSERT INTO platform.workflow_definitions (
          tenant_id, environment_id, release_id, workflow_id, event_type, body_digest, executable,
          executable_digest, sdk_digest, engine_build, host_version, sdk_version,
          automation_principal_id, authored_by, grants
        ) VALUES ($1, $2, $3, 'receipt-review', $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      `, [
                tenantId,
                environmentId,
                enrolled.releaseId,
                workflow_consumer_js_1.RECEIPT_POSTED_TYPE,
                (0, workflow_execution_js_1.sha256)(bundle),
                Buffer.from(compiled.executable),
                (0, workflow_execution_js_1.sha256)(compiled.executable),
                (0, workflow_execution_js_1.sha256)(sdk.declarations),
                workflow_execution_js_1.WORKFLOW_ENGINE_BUILD,
                workflow_execution_js_1.WORKFLOW_HOST_VERSION,
                workflow_execution_js_1.WORKFLOW_SDK_VERSION,
                automation.principalId,
                approver,
                JSON.stringify(grants),
            ]);
            const release = await new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool).getTenantRelease(operator, enrolled.releaseId);
            strict_1.default.ok(release);
            const verify = async (id, asRuntime = false) => {
                const definition = (await pool.query(`SELECT platform.workflow_definition_digest(d) AS digest FROM platform.workflow_definitions AS d
                  WHERE release_id = $1 AND workflow_id = $2`, [enrolled.releaseId, id])).rows[0];
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SELECT set_config('north_star.tenant_id', $1, true), set_config('north_star.environment_id', $2, true)", [tenantId, environmentId]);
                    await client.query(asRuntime
                        ? 'SET LOCAL ROLE north_star_runtime'
                        : 'SET LOCAL ROLE north_star_workflow_verifier');
                    await (0, workflow_verification_js_1.recordVerifiedWorkflow)(client, release, { id, digest: definition.digest, grants }, Buffer.from('{}'));
                    await client.query('COMMIT');
                }
                catch (error) {
                    await client.query('ROLLBACK');
                    throw error;
                }
                finally {
                    client.release();
                }
            };
            await verify('receipt-review');
            await service.approve(draft.patchId);
            await cloneDefinition(pool, enrolled.releaseId, 'late-verified-definition', undefined, 'northstar.app:event.test_only');
            await strict_1.default.rejects(verify('late-verified-definition', true), {
                code: '42501',
            });
            await verify('late-verified-definition');
            await service.activate(draft.patchId);
            strict_1.default.deepEqual((await pool.query(`SELECT jsonb_object_keys(w.definition_bindings) AS workflow_id
                 FROM platform.workflow_activation_watermarks AS w
                 JOIN platform.active_release_pointers AS p USING (tenant_id, environment_id, pointer_id, fence, release_id)
                WHERE w.tenant_id = $1 AND w.environment_id = $2`, [tenantId, environmentId])).rows, [{ workflow_id: 'receipt-review' }], 'verification after approval cannot change the approved set');
            await t.test('Customize lists only source bound to the live approval', async () => {
                strict_1.default.deepEqual(await service.workflows(operator), [
                    {
                        workflowId: 'receipt-review',
                        body,
                        grants,
                        trigger: 'A goods receipt is posted',
                    },
                ]);
                strict_1.default.deepEqual(await service.workflows(await (0, composed_application_runtime_js_1.trustedContext)(automation)), []);
            });
            await cloneDefinition(pool, enrolled.releaseId, 'late-definition');
            strict_1.default.equal((await pool.query('SELECT disposition FROM platform.workflow_event_occurrences WHERE outbox_id = $1', [prior.outbox_id])).rows[0]?.disposition, 'PRE_ACTIVATION');
            await postReceipt(world);
            const first = await latestReceipt(pool, tenantId);
            await pool.query(`INSERT INTO platform.workflow_receipt_scan_positions
             SELECT tenant_id, environment_id, pointer_id, fence, 'ffffffff-ffff-ffff-ffff-ffffffffffff'
               FROM platform.active_release_pointers
              WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId]);
            strict_1.default.equal(await new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool).claim(scope), 0, 'fresh worker resumes the persisted scan position');
            strict_1.default.equal(await new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool).claim(scope), 1, 'wrap catches the earlier receipt and excludes definitions appended after activation');
            strict_1.default.equal(await new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool).claim(scope), 0);
            const firstRun = await runFor(pool, first.outbox_id);
            await new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, gateways).step(scope, firstRun);
            strict_1.default.equal(await journalCount(pool, firstRun, 'REQUEST'), 1);
            strict_1.default.equal(await journalCount(pool, firstRun, 'RESULT'), 0);
            const interrupted = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, gateways, async () => {
                throw new Error('simulated worker crash after operation commit');
            });
            await strict_1.default.rejects(interrupted.step(scope, firstRun), /simulated worker crash/);
            strict_1.default.equal(await journalCount(pool, firstRun, 'RESULT'), 0);
            const restarted = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, gateways);
            await restarted.step(scope, firstRun);
            await restarted.step(scope, firstRun);
            strict_1.default.equal(await runStatus(pool, firstRun), 'COMPLETED');
            strict_1.default.equal(await journalCount(pool, firstRun, 'RESULT'), 1);
            const records = await pool.query(`SELECT record_id, execution_principal_kind FROM platform.trust_business_change_documents
          WHERE tenant_id = $1 AND action_id = $2 AND execution_principal_id = $3`, [tenantId, operation, automation.principalId]);
            strict_1.default.deepEqual(records.rows, [
                {
                    record_id: first.receipt_id,
                    execution_principal_kind: 'AUTOMATION',
                },
            ]);
            const created = await runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => runtime.queryGateway.invoke(view, {
                schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: 'northstar.app:query.custom_receipt_review_get',
                arguments: { recordId: first.receipt_id },
            }));
            strict_1.default.equal(created.records[0]?.values['northstar.app:field.custom_receipt_review_receipt_reference'], first.receipt_id);
            await t.test('dispatch derives company and receipt from the source event', async () => {
                await postReceipt(world);
                const source = await latestReceipt(pool, tenantId);
                const runId = await stageReceiptRun(workerPool, scope, source.outbox_id, 'receipt-review', {
                    companyId: (0, node_crypto_1.randomUUID)(),
                    receiptId: prior.receipt_id,
                });
                let dispatchScope;
                const execution = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, wrapGateway(gateways, {
                    async dispatch(pin, call, key) {
                        dispatchScope = {
                            companyId: pin.legal_entity_id,
                            receiptId: pin.trigger_record_id,
                        };
                        return gateways.dispatch(pin, call, key);
                    },
                }));
                await execution.step(scope, runId);
                await execution.step(scope, runId);
                const { rows } = await pool.query(`SELECT d.record_id FROM platform.workflow_effect_outbox AS e
                JOIN platform.semantic_operation_receipts AS r USING (tenant_id, environment_id, idempotency_key)
                JOIN platform.trust_business_change_documents AS d USING (tenant_id, environment_id, change_document_id)
               WHERE e.run_id = $1`, [runId]);
                strict_1.default.deepEqual({ dispatchScope, records: rows }, {
                    dispatchScope: {
                        companyId: agent_world_js_1.COMPANY,
                        receiptId: source.receipt_id,
                    },
                    records: [{ record_id: source.receipt_id }],
                }, 'worker instance operands must not change the dispatched company or written receipt');
            });
            await assertBoundedPoll(pool, scope, first.outbox_id);
            await postReceipt(world);
            const second = await latestReceipt(pool, tenantId);
            strict_1.default.equal(await consumer.claim(scope), 1);
            const secondRun = await runFor(pool, second.outbox_id);
            await restarted.step(scope, secondRun);
            await postReceipt(world);
            const pendingAtRollback = await latestReceipt(pool, tenantId);
            const replayEntered = Promise.withResolvers();
            const resumeReplay = Promise.withResolvers();
            const delayedReplay = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, wrapGateway(gateways, {
                async loadView(context) {
                    replayEntered.resolve();
                    await resumeReplay.promise;
                    return gateways.loadView(context);
                },
            })).step(scope, secondRun);
            await t.test('R4 activation and rollback finish while workflow replay is stalled', async () => {
                try {
                    await Promise.race([
                        replayEntered.promise,
                        delayedReplay.then(() => {
                            throw new Error('replay did not reach the runtime load');
                        }),
                    ]);
                    const switchRelease = (async () => {
                        const rollback = await service.rollback();
                        strict_1.default.equal(rollback.status, 'rolledBack');
                        strict_1.default.equal(await consumer.claim(scope), 0);
                        strict_1.default.equal((await pool.query('SELECT disposition FROM platform.workflow_event_occurrences WHERE outbox_id = $1', [pendingAtRollback.outbox_id])).rows[0]?.disposition, 'PRE_ACTIVATION');
                        await restarted.step(scope, secondRun);
                        strict_1.default.equal(await runStatus(pool, secondRun), 'SUSPENDED');
                        strict_1.default.deepEqual(await restarted.remedy(operator, [secondRun], 'retry'), [{ runId: secondRun, outcome: 'ineligible' }]);
                        await service.approve(draft.patchId);
                        const activation = await service.activate(draft.patchId);
                        strict_1.default.equal(activation.releaseId, enrolled.releaseId);
                        return true;
                    })();
                    try {
                        strict_1.default.equal(await Promise.race([
                            switchRelease,
                            (0, promises_1.setTimeout)(20_000, false, { ref: false }),
                        ]), true, 'activation and rollback must complete before workflow replay resumes');
                    }
                    finally {
                        resumeReplay.resolve();
                        await switchRelease;
                    }
                }
                finally {
                    resumeReplay.resolve();
                    await delayedReplay;
                }
            });
            await t.test('only a recorded human Retry can advance the run fence', async () => {
                const { rows } = await pool.query(`SELECT r.execution_fence AS old_fence, p.fence AS new_fence
                 FROM platform.workflow_runs AS r
                 JOIN platform.active_release_pointers AS p USING (tenant_id, environment_id, pointer_id)
                WHERE r.run_id = $1`, [secondRun]);
                const { old_fence: oldFence, new_fence: newFence } = rows[0];
                const advance = `UPDATE platform.workflow_runs
                SET execution_fence = $2, status = 'RUNNABLE', reason = NULL WHERE run_id = $1`;
                try {
                    await strict_1.default.rejects((0, workflow_consumer_js_1.withWorkflowTransaction)(workerPool, scope, (client) => client.query(advance, [secondRun, newFence])), { code: '42501' }, 'worker can update the run fence and status directly');
                    // Simulate a legacy row advanced before the database grant was revoked.
                    await pool.query(advance, [secondRun, newFence]);
                    await restarted.step(scope, secondRun);
                    strict_1.default.equal(await operationReceiptCount(pool, secondRun), 0, 'replay dispatched without a human Retry decision');
                    strict_1.default.equal(await runStatus(pool, secondRun), 'SUSPENDED', 'replay did not refuse a fence without a human Retry decision');
                    const { rows: refusal } = await pool.query('SELECT reason FROM platform.workflow_runs WHERE run_id = $1', [secondRun]);
                    strict_1.default.equal(refusal[0]?.reason, 'retry-decision-missing');
                }
                finally {
                    await pool.query(`UPDATE platform.workflow_runs
                    SET execution_fence = $2, status = 'SUSPENDED', reason = 'stale-release-pin'
                  WHERE run_id = $1`, [secondRun, oldFence]);
                }
            });
            await t.test('staff Retry proof binds the suspended occurrence and restored fence', async (staff) => {
                const principal = (0, node_crypto_1.randomUUID)();
                await pool.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [tenantId, principal, operator.principalId, (0, node_crypto_1.randomUUID)()]);
                await (0, staff_decision_checks_js_1.checkRetryDecision)(staff, pool, connection, { tenantId, environmentId, principal, company: agent_world_js_1.COMPANY }, secondRun, foreignCompany);
            });
            strict_1.default.equal(await runStatus(pool, secondRun), 'RUNNABLE');
            await restarted.step(scope, secondRun);
            await restarted.step(scope, secondRun);
            strict_1.default.equal(await runStatus(pool, secondRun), 'COMPLETED');
            const newRun = async () => {
                await postReceipt(world);
                const receipt = await latestReceipt(pool, tenantId);
                strict_1.default.equal(await consumer.claim(scope), 1);
                const run = await runFor(pool, receipt.outbox_id);
                await restarted.step(scope, run);
                return run;
            };
            await t.test('the pinned role restriction applies to both workflow principals', async () => {
                for (const [principal, originalRole] of [
                    [automation, 'workflow-receipt-automation'],
                    [operator, 'workflow-receipt-approver'],
                ]) {
                    const runId = await newRun();
                    await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, principal, bindings, excludedRole);
                    try {
                        await restarted.step(scope, runId);
                        strict_1.default.equal(await operationReceiptCount(pool, runId), 0, 'the excluded role authorized a workflow write');
                        strict_1.default.equal(await runStatus(pool, runId), 'SUSPENDED');
                    }
                    finally {
                        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, principal, bindings, originalRole);
                    }
                }
            });
            await t.test('a role gained after activation cannot widen a workflow grant', async () => {
                const allowedRole = 'workflow-receipt-approver';
                await service.rollback();
                await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, bindings, excludedRole);
                await service.approve(draft.patchId);
                await service.activate(draft.patchId);
                await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, bindings, allowedRole);
                try {
                    const runId = await newRun();
                    await restarted.step(scope, runId);
                    strict_1.default.equal(await operationReceiptCount(pool, runId), 0, 'a newly allowed role widened the activation grant');
                    strict_1.default.equal(await runStatus(pool, runId), 'SUSPENDED');
                }
                finally {
                    await service.rollback();
                    await service.approve(draft.patchId);
                    await service.activate(draft.patchId);
                }
            });
            await t.test('R1 a create with unknown dependencies cannot write without approval', async () => {
                const runId = await newRun();
                const missingProof = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, wrapGateway(gateways, {
                    dispatch(pin, call, key) {
                        return gateways.dispatch({ ...pin, unattended_operations: {} }, call, key);
                    },
                }));
                try {
                    await missingProof.step(scope, runId);
                    strict_1.default.equal(await operationReceiptCount(pool, runId), 0, 'a proof-free create must leave no committed operation receipt');
                    strict_1.default.equal(await runStatus(pool, runId), 'SUSPENDED');
                }
                finally {
                    if ((await runStatus(pool, runId)) === 'RUNNABLE')
                        await restarted.step(scope, runId);
                }
            });
            const cancelledRun = await newRun();
            const dispatchEntered = Promise.withResolvers();
            const resumeDispatch = Promise.withResolvers();
            let dispatchPin;
            const delayedDispatch = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, wrapGateway(gateways, {
                async dispatch(...args) {
                    dispatchPin = args[0];
                    dispatchEntered.resolve();
                    await resumeDispatch.promise;
                    return gateways.dispatch(...args);
                },
            })).step(scope, cancelledRun);
            await Promise.race([
                dispatchEntered.promise,
                delayedDispatch.then(() => {
                    throw new Error('effect did not reach dispatch');
                }),
            ]);
            try {
                await new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, wrapGateway(gateways, {
                    async dispatch() {
                        throw new workflow_execution_js_1.WorkflowEffectRefusal('confirmation-required');
                    },
                })).step(scope, cancelledRun);
                strict_1.default.deepEqual(await restarted.remedy(operator, [cancelledRun], 'cancel'), [{ runId: cancelledRun, outcome: 'cancelled' }]);
            }
            finally {
                resumeDispatch.resolve();
                await delayedDispatch;
            }
            strict_1.default.equal(await operationReceiptCount(pool, cancelledRun), 0, 'late dispatch cannot commit after cancellation');
            strict_1.default.ok(dispatchPin);
            const companyParameter = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, queryId)?.legalEntityScope?.operand.parameterId;
            strict_1.default.ok(companyParameter);
            await strict_1.default.rejects(gateways.dispatch(dispatchPin, {
                kind: 'query',
                id: queryId,
                input: { [companyParameter]: dispatchPin.legal_entity_id },
            }, (0, node_crypto_1.randomUUID)()), /current-policy-refused/);
            strict_1.default.equal((await pool.query(`SELECT 1 FROM platform.trust_action_invocations WHERE action_id = $1
              AND execution_principal_id = $2 AND outcome = 'DENIED' AND channel = 'WORKFLOW'`, [queryId, automation.principalId])).rowCount, 1);
            await strict_1.default.rejects(gateways.dispatch(dispatchPin, {
                kind: 'query',
                id: queryId,
                input: { [companyParameter]: (0, node_crypto_1.randomUUID)() },
            }, (0, node_crypto_1.randomUUID)()), /query-company-scope-refused/);
            strict_1.default.equal((await pool.query(`SELECT 1 FROM platform.trust_action_invocations WHERE action_id = $1
                AND execution_principal_id = $2 AND outcome = 'DENIED' AND channel = 'WORKFLOW'`, [queryId, automation.principalId])).rowCount, 2, 'cross-company refusal commits audit evidence before returning');
            const duplicate = await newRun();
            const duplicateReceipt = await latestReceipt(pool, tenantId);
            await world.invoke('custom_receipt_review_create', {
                recordId: duplicateReceipt.receipt_id,
                values: {
                    'northstar.app:field.custom_receipt_review_name': 'Already recorded',
                    'northstar.app:field.custom_receipt_review_receipt_reference': duplicateReceipt.receipt_id,
                },
            });
            await restarted.step(scope, duplicate);
            strict_1.default.equal(await runStatus(pool, duplicate), 'QUARANTINED');
            strict_1.default.equal(await operationReceiptCount(pool, duplicate), 0);
            const oversized = await newRun();
            await stageOversizedReceipt(pool, oversized);
            await restarted.step(scope, oversized);
            strict_1.default.equal(await runStatus(pool, oversized), 'SUSPENDED');
            strict_1.default.equal(await journalCount(pool, oversized, 'RESULT'), 0);
            strict_1.default.equal((await pool.query(`SELECT 1 FROM platform.workflow_journal
              WHERE run_id = $1 AND kind = 'CONTROL'
                AND convert_from(canonical_bytes, 'UTF8')::jsonb->'receipt'->>'idempotencyKey' IS NOT NULL`, [oversized])).rowCount, 1);
            await pool.query('UPDATE north_star_internal.workflow_start_limits SET starts_per_hour=1');
            await postReceipt(world);
            strict_1.default.equal(await consumer.claim(scope), 0);
            const queuedBeforeRollback = await (0, workflow_consumer_js_1.withWorkflowTransaction)(workerPool, scope, (client) => client.query('SELECT instance_id FROM platform.workflow_waiting_starts()'));
            strict_1.default.equal(queuedBeforeRollback.rows.length, 1);
            await service.rollback();
            await pool.query('UPDATE north_star_internal.workflow_start_limits SET starts_per_hour=600');
            strict_1.default.equal(await consumer.claim(scope), 0);
            const discarded = await pool.query(`SELECT q.disposition,q.discarded_at_fence=p.fence AS at_activation
            FROM platform.workflow_deferred_starts q JOIN platform.active_release_pointers p USING (tenant_id,environment_id,pointer_id)
            WHERE q.instance_id=$1`, [queuedBeforeRollback.rows[0].instance_id]);
            strict_1.default.deepEqual(discarded.rows, [
                { disposition: 'activation-discarded', at_activation: true },
            ]);
            await (0, workflow_consumer_js_1.withWorkflowTransaction)(workerPool, scope, async (client) => {
                const { rows } = await client.query('SELECT count(*)::int AS count FROM platform.trust_outbox WHERE event_type = $1', [workflow_consumer_js_1.RECEIPT_POSTED_TYPE]);
                strict_1.default.equal(rows[0]?.count, 0, 'a historical subscription gives no source access after rollback');
            });
            await cloneDefinition(pool, enrolled.releaseId, 'permanent-guest-error', (0, workflow_compile_js_1.compileWorkflowBody)("throw new Error('permanent guest failure');", sdk).executable);
            await verify('permanent-guest-error');
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
            await postReceipt(world);
            const batchReceipt = await latestReceipt(pool, tenantId);
            // The first workflow still has capacity on this event. The other
            // exhausted its rolling allowance in the earlier receipt journey.
            await pool.query('UPDATE north_star_internal.workflow_start_limits SET workflow_per_hour=1');
            strict_1.default.equal(await consumer.claim(scope), 1);
            const waiting = await (0, workflow_consumer_js_1.withWorkflowTransaction)(workerPool, scope, (client) => client.query('SELECT * FROM platform.workflow_waiting_starts()'));
            strict_1.default.equal(waiting.rows.length, 1);
            strict_1.default.equal(waiting.rows[0].workflow_id, 'receipt-review');
            strict_1.default.equal(waiting.rows[0].disposition, 'deferred');
            await pool.query('UPDATE north_star_internal.workflow_start_limits SET workflow_per_hour=120');
            strict_1.default.equal((await pool.query('SELECT north_star_internal.workflow_manage_start($1,$2,$3,$4) ok', [
                tenantId,
                environmentId,
                waiting.rows[0].instance_id,
                'release',
            ])).rows[0].ok, true);
            const freshConsumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool);
            strict_1.default.equal(await freshConsumer.claim(scope), 1, 'a restart admits the waiting pair once');
            strict_1.default.equal(await freshConsumer.claim(scope), 0);
            await t.test('a 5000-event import, sleeping runs and rolling-hour admission', () => (0, workflow_start_limits_js_1.checkWorkflowStartLimits)(pool, scope, batchReceipt.outbox_id));
            const batch = await pool.query(`SELECT r.run_id, r.workflow_id FROM platform.workflow_runs AS r
              JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id)
             WHERE i.outbox_id = $1`, [batchReceipt.outbox_id]);
            const bad = batch.rows.find((entry) => entry.workflow_id === 'permanent-guest-error').run_id;
            const good = batch.rows.find((entry) => entry.workflow_id === 'receipt-review').run_id;
            await pool.query("UPDATE platform.workflow_runs SET created_at = '2000-01-01' WHERE run_id = $1", [bad]);
            let firstView = true;
            await strict_1.default.rejects(new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, wrapGateway(gateways, {
                async loadView(context) {
                    if (firstView) {
                        firstView = false;
                        throw new Error('temporary runtime pool failure');
                    }
                    return gateways.loadView(context);
                },
            })).tick(scope), /run batch failed/);
            strict_1.default.equal(await journalCount(pool, good, 'REQUEST'), 1, 'later run progressed despite earlier failure');
            await restarted.tick(scope);
            strict_1.default.equal(await runStatus(pool, bad), 'QUARANTINED');
            await restarted.tick(scope);
            strict_1.default.equal(await runStatus(pool, good), 'COMPLETED');
            await postReceipt(world);
            const refused = await latestReceipt(pool, tenantId);
            strict_1.default.equal(await consumer.claim(scope), 2);
            const refusedRun = await runFor(pool, refused.outbox_id);
            await t.test('R3 a workflow write cannot outlive the automation actor’s grants', async () => {
                await restarted.step(scope, refusedRun);
                await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at = clock_timestamp()
                  WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3`, [tenantId, environmentId, automation.principalId]);
                try {
                    await restarted.step(scope, refusedRun);
                    strict_1.default.equal(await operationReceiptCount(pool, refusedRun), 0, 'an actor without a current grant must leave no committed operation receipt');
                    strict_1.default.equal(await runStatus(pool, refusedRun), 'SUSPENDED');
                    strict_1.default.equal(await journalCount(pool, refusedRun, 'RESULT'), 0);
                    strict_1.default.deepEqual(await restarted.remedy(operator, [refusedRun, firstRun], 'cancel'), [
                        { runId: refusedRun, outcome: 'cancelled' },
                        { runId: firstRun, outcome: 'ineligible' },
                    ]);
                    strict_1.default.equal(await runStatus(pool, refusedRun), 'CANCELLED');
                }
                finally {
                    await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, automation, bindings, 'workflow-receipt-automation');
                }
            });
            const scheduled = await (0, composition_root_js_1.startComposedApplication)({
                databaseUrl,
                tenantSlug,
                port: 0,
                seedProfile: 'distributor',
                workflowScheduler: {
                    workerDatabaseUrl: databaseUrl.replace('postgres@', 'north_star_workflow_worker@'),
                    runtimeDatabaseUrl: databaseUrl.replace('postgres@', 'north_star_runtime@'),
                },
            });
            try {
                const manager = await scheduled.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => view.principalId);
                strict_1.default.equal((await pool.query(`SELECT eligible FROM platform.release_approver_eligibility_events
                  WHERE tenant_id = $1 AND principal_id = $2
                  ORDER BY policy_version DESC LIMIT 1`, [tenantId, manager])).rows[0]?.eligible, true, 'the opt-in Manager can decide workflow plans within current operation grants');
                // The page of approvals is gone; lists and parts of pages ask this.
                const told = () => scheduled.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, async (view) => ({
                    mayStop: await scheduled.runtime.workflowAnswers.mayStop(view),
                    runs: (await scheduled.runtime.workflowAnswers.runs(view))
                        .runs,
                }));
                strict_1.default.equal((await told()).mayStop, true);
                const { rows } = await pool.query(`SELECT r.run_id FROM platform.workflow_runs AS r
                JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id)
               WHERE i.outbox_id = $1 AND r.workflow_id = 'permanent-guest-error'`, [refused.outbox_id]);
                const runId = rows[0].run_id;
                const start = performance.now();
                while ((await runStatus(pool, runId)) === 'RUNNABLE' &&
                    performance.now() - start < 10_000) {
                    await (0, promises_1.setTimeout)(50);
                }
                strict_1.default.equal(await runStatus(pool, runId), 'QUARANTINED', 'the composed server polls workflow runs');
                // A run that a posted receipt started is told by that receipt.
                const failed = (await told()).runs.find((run) => run.runId === runId);
                strict_1.default.deepEqual([failed?.workflowId, failed?.status, failed?.record.recordTypeId], [
                    'permanent-guest-error',
                    'QUARANTINED',
                    'northstar.app:entity.goods_receipt',
                ]);
            }
            finally {
                await scheduled.close();
            }
            await service.rollback();
            await cloneDefinition(pool, enrolled.releaseId, 'human-approval', (0, workflow_compile_js_1.compileWorkflowBody)(`if (sdk.requestApproval('Escalate', '${operation}', ${createReviewInput})) { ${body} }`, sdk).executable);
            await verify('human-approval');
            const foreignWorkflow = 'approval-for-foreign-record';
            await cloneDefinition(pool, enrolled.releaseId, foreignWorkflow, (0, workflow_compile_js_1.compileWorkflowBody)(`sdk.requestApproval('Update company review', '${companyReview}', ${JSON.stringify({
                recordId: foreignRecord,
                expectedRevision: 1,
                patch: { [companyName]: 'Review escalated' },
            })});`, sdk).executable);
            await verify(foreignWorkflow);
            const validatedWorkflow = 'review-with-context';
            await cloneDefinition(pool, enrolled.releaseId, validatedWorkflow, (0, workflow_compile_js_1.compileWorkflowBody)(`sdk.operation('${operation}', {
                ...${createReviewInput}, relations: { '${contextLink}': event.receiptId }
              });`, sdk).executable);
            await verify(validatedWorkflow);
            await service.approve(draft.patchId);
            await service.activate(draft.patchId);
            const startRun = async (workflowId) => {
                await postReceipt(world);
                const receipt = await latestReceipt(pool, tenantId);
                strict_1.default.equal(await consumer.claim(scope), 5);
                const runId = await runFor(pool, receipt.outbox_id, workflowId);
                return { runId, receiptId: receipt.receipt_id };
            };
            const startApproval = async (workflowId = 'human-approval') => {
                const { runId } = await startRun(workflowId);
                await restarted.step(scope, runId);
                strict_1.default.equal(await runStatus(pool, runId), 'WAITING');
                return runId;
            };
            await t.test('a workflow create uses intersected authority for validation reads', async () => {
                const createLinked = async (contextLabel) => {
                    const { runId, receiptId } = await startRun(validatedWorkflow);
                    // Use the receipt ID to correlate the shared validation operand.
                    await world.invoke('custom_review_context_create', {
                        recordId: receiptId,
                        values: { [contextName]: contextLabel },
                    });
                    await restarted.step(scope, runId);
                    await restarted.step(scope, runId);
                    return runId;
                };
                const valid = await createLinked('Ready for review');
                strict_1.default.equal(await operationReceiptCount(pool, valid), 1, 'a valid workflow create could not read its validation operand');
                const invalid = await createLinked('Pending');
                strict_1.default.equal(await operationReceiptCount(pool, invalid), 0);
                strict_1.default.equal(await runStatus(pool, invalid), 'QUARANTINED');
                await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, automation, bindings.filter(({ permissionId }) => permissionId !== contextRead), 'workflow-without-context-read');
                try {
                    const denied = await createLinked('Ready for review');
                    strict_1.default.equal(await operationReceiptCount(pool, denied), 0);
                    strict_1.default.equal(await runStatus(pool, denied), 'QUARANTINED');
                }
                finally {
                    await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, automation, bindings, 'workflow-receipt-automation');
                }
            });
            const forged = await startApproval();
            await writeAdversarialApprovalResult(workerPool, scope, forged, true);
            // Corrupt the run as an administrator to exercise replay's independent check.
            await pool.query("UPDATE platform.workflow_runs SET status = 'RUNNABLE' WHERE run_id = $1", [forged]);
            await restarted.step(scope, forged);
            strict_1.default.equal(await runStatus(pool, forged), 'QUARANTINED');
            strict_1.default.equal(await journalCount(pool, forged, 'REQUEST'), 1);
            const declined = await startApproval();
            await writeAdversarialApprovalResult(workerPool, scope, declined, true);
            await assertApprovalBoundary(pool, workerPool, runtimePool, operator, declined, 'DECLINED');
            await restarted.step(scope, declined);
            strict_1.default.equal(await runStatus(pool, declined), 'COMPLETED');
            strict_1.default.equal(await journalCount(pool, declined, 'REQUEST'), 1);
            const accepted = await startApproval();
            await writeAdversarialApprovalResult(workerPool, scope, accepted, false);
            await assertApprovalBoundary(pool, workerPool, runtimePool, operator, accepted, 'APPROVED');
            await restarted.step(scope, accepted);
            strict_1.default.equal(await journalCount(pool, accepted, 'REQUEST'), 2);
            const ordinary = await startApproval();
            await assertApprovalBoundary(pool, workerPool, runtimePool, operator, ordinary, 'APPROVED');
            strict_1.default.equal(await journalCount(pool, ordinary, 'RESULT'), 1);
            await restarted.step(scope, ordinary);
            strict_1.default.equal(await journalCount(pool, ordinary, 'REQUEST'), 2);
            await t.test('same-pin Retry asks for fresh approval before an uncommitted effect', async () => {
                const runId = await startApproval();
                const previous = await pendingApproval(pool, runId);
                strict_1.default.equal(await decideApproval(runtimePool, operator, runId, previous.plan_digest, previous.fence, 'APPROVED'), true);
                await restarted.step(scope, runId);
                strict_1.default.equal(await journalCount(pool, runId, 'REQUEST'), 2);
                await service.rollback();
                await restarted.step(scope, runId);
                strict_1.default.equal(await runStatus(pool, runId), 'SUSPENDED');
                await service.approve(draft.patchId);
                await service.activate(draft.patchId);
                strict_1.default.deepEqual(await restarted.remedy(operator, [runId], 'retry'), [{ runId, outcome: 'retried' }]);
                await restarted.step(scope, runId);
                strict_1.default.equal(await runStatus(pool, runId), 'WAITING', 'retry quarantined historical approval instead of requesting a fresh decision');
                strict_1.default.equal(await operationReceiptCount(pool, runId), 0);
                const fresh = await pendingApproval(pool, runId);
                strict_1.default.notEqual(fresh.fence, previous.fence);
                strict_1.default.notEqual(fresh.plan_digest, previous.plan_digest);
                strict_1.default.equal(await decideApproval(runtimePool, operator, runId, previous.plan_digest, previous.fence, 'APPROVED'), false);
                strict_1.default.equal(await decideApproval(runtimePool, operator, runId, fresh.plan_digest, fresh.fence, 'APPROVED'), true);
                await restarted.step(scope, runId);
                strict_1.default.equal(await operationReceiptCount(pool, runId), 1);
                strict_1.default.equal(await journalCount(pool, runId, 'RESULT'), 2);
            });
            await t.test('a shared approval needs a global grant for the exact action', async () => {
                const authorityProbe = await startApproval();
                const plan = await pendingApproval(pool, authorityProbe);
                const decide = () => decideApproval(runtimePool, operator, authorityProbe, plan.plan_digest, plan.fence, 'APPROVED');
                const list = () => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, async (client) => (await client.query('SELECT run_id FROM platform.workflow_approval_worklist($1)', [authorityProbe])).rows);
                const setCompany = (company) => pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3`, [tenantId, environmentId, operator.principalId, company]);
                const setCreateGrant = (revoked) => pool.query(`UPDATE platform.current_policy_permission_grants AS grant_row
                  SET revoked_at = CASE WHEN $5 THEN clock_timestamp() ELSE NULL END
                 FROM platform.current_policy_memberships AS membership
                WHERE (grant_row.tenant_id, grant_row.environment_id, grant_row.role_id) =
                      (membership.tenant_id, membership.environment_id, membership.role_id)
                  AND membership.tenant_id = $1 AND membership.environment_id = $2
                  AND membership.principal_id = $3 AND grant_row.permission_id = $4`, [
                    tenantId,
                    environmentId,
                    operator.principalId,
                    bindings[0].permissionId,
                    revoked,
                ]);
                try {
                    await setCompany(agent_world_js_1.COMPANY);
                    strict_1.default.equal(await decide(), false, 'a company-scoped release approver decided a shared plan');
                    strict_1.default.deepEqual(await list(), []);
                    await setCompany(null);
                    await setCreateGrant(true);
                    strict_1.default.equal(await decide(), false, 'a release approver without the exact action grant recorded a decision');
                    strict_1.default.deepEqual(await list(), []);
                    strict_1.default.equal(await journalCount(pool, authorityProbe, 'RESULT'), 0);
                    strict_1.default.equal(await runStatus(pool, authorityProbe), 'WAITING');
                    await setCreateGrant(false);
                    strict_1.default.deepEqual(await list(), [{ run_id: authorityProbe }]);
                }
                finally {
                    await setCreateGrant(false);
                    await setCompany(null);
                }
            });
            await t.test('the worklist and decision use the target record’s stored owner', async () => {
                const runId = await startApproval(foreignWorkflow);
                const plan = await pendingApproval(pool, runId);
                const decide = () => decideApproval(runtimePool, operator, runId, plan.plan_digest, plan.fence, 'APPROVED');
                const list = () => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, async (client) => (await client.query('SELECT run_id FROM platform.workflow_approval_worklist($1)', [runId])).rows);
                const setCompany = (company) => pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                  WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3`, [tenantId, environmentId, operator.principalId, company]);
                try {
                    await setCompany(agent_world_js_1.COMPANY);
                    strict_1.default.equal(await decide(), false, 'the receipt company authorized a foreign target');
                    strict_1.default.deepEqual(await list(), []);
                    strict_1.default.equal(await journalCount(pool, runId, 'RESULT'), 0);
                    await setCompany(foreignCompany);
                    strict_1.default.deepEqual(await list(), [{ run_id: runId }]);
                    strict_1.default.equal(await decide(), true);
                    strict_1.default.equal(await journalCount(pool, runId, 'RESULT'), 1);
                }
                finally {
                    await setCompany(null);
                }
                await world.invoke('custom_company_review_create', {
                    legalEntityId: agent_world_js_1.COMPANY,
                    recordId: foreignRecord,
                    values: { [companyName]: 'Review with the same ID' },
                });
                const ambiguous = await startApproval(foreignWorkflow);
                const ambiguousPlan = await pendingApproval(pool, ambiguous);
                strict_1.default.equal(await decideApproval(runtimePool, operator, ambiguous, ambiguousPlan.plan_digest, ambiguousPlan.fence, 'APPROVED'), false, 'a plan with an ambiguous record ID recorded a decision');
                strict_1.default.equal(await journalCount(pool, ambiguous, 'RESULT'), 0);
            });
            await t.test('R2 a definition verified after approval cannot enter replay', async () => {
                const id = 'late-approved-probe';
                await cloneDefinition(pool, enrolled.releaseId, id);
                await verify(id);
                await postReceipt(world);
                const source = await latestReceipt(pool, tenantId);
                const runId = await stageReceiptRun(workerPool, scope, source.outbox_id, id);
                const execution = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, wrapGateway(gateways, {
                    async loadView() {
                        throw new Error('a definition verified after approval reached replay');
                    },
                }));
                await execution.step(scope, runId);
                strict_1.default.equal(await runStatus(pool, runId), 'SUSPENDED');
                strict_1.default.equal(await journalCount(pool, runId, 'REQUEST'), 0);
            });
            await t.test('two CPU overruns quarantine without an effect, and a v1 event wait still suspends', async () => {
                const legacy = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, workflow_sdk_version_js_1.LEGACY_WORKFLOW_SDK_VERSION);
                await service.rollback();
                await cloneDefinition(pool, enrolled.releaseId, 'over-budget', (0, workflow_compile_js_1.compileWorkflowBody)('while(true) {}', sdk).executable);
                await cloneDefinition(pool, enrolled.releaseId, 'legacy-wait', (0, workflow_compile_js_1.compileWorkflowBody)("sdk.waitForEvent('goodsReceiptPosted',1);", legacy).executable, undefined, legacy);
                await verify('over-budget');
                await verify('legacy-wait');
                await service.approve(draft.patchId);
                await service.activate(draft.patchId);
                await postReceipt(world);
                const receipt = await latestReceipt(pool, tenantId);
                await consumer.claim(scope);
                for (const [id, status, reason] of [
                    ['over-budget', 'QUARANTINED', 'cpu-limit-exceeded'],
                    ['legacy-wait', 'SUSPENDED', 'durable-call-unavailable'],
                ]) {
                    const runId = await runFor(pool, receipt.outbox_id, id);
                    await restarted.step(scope, runId);
                    const run = await pool.query('SELECT status,reason FROM platform.workflow_runs WHERE run_id=$1', [runId]);
                    strict_1.default.deepEqual(run.rows[0], { status, reason });
                    strict_1.default.equal(await journalCount(pool, runId, 'REQUEST'), 0);
                    if (id === 'over-budget') {
                        const evidence = await pool.query("SELECT convert_from(canonical_bytes,'UTF8')::jsonb->>'reason' AS reason FROM platform.workflow_journal WHERE run_id=$1 AND kind='CONTROL'", [runId]);
                        for (const attempt of [1, 2])
                            strict_1.default.ok(evidence.rows.some((row) => row.reason === `attempt-${attempt}-cpu-limit`));
                    }
                }
            });
            await t.test('a restarted worker wakes a durable timer once at its business deadline', async () => {
                const workflowId = 'receipt-timer';
                const startMs = Date.now();
                const start = new Date(startMs).toISOString();
                const due = new Date(startMs + 172_800_000).toISOString();
                let instant = new Date(start);
                const worker = () => new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, gateways, undefined, () => instant);
                await service.rollback();
                await cloneDefinition(pool, enrolled.releaseId, workflowId, (0, workflow_compile_js_1.compileWorkflowBody)(`if (sdk.now() !== '${start}') throw new Error('clock changed');
                 sdk.sleep(172_800_000);`, sdk).executable);
                await verify(workflowId);
                await service.approve(draft.patchId);
                await service.activate(draft.patchId);
                await postReceipt(world);
                const receipt = await latestReceipt(pool, tenantId);
                strict_1.default.ok(await consumer.claim(scope));
                const run = await runFor(pool, receipt.outbox_id, workflowId);
                const original = worker();
                await original.step(scope, run);
                await original.step(scope, run);
                strict_1.default.equal(await runStatus(pool, run), 'WAITING');
                strict_1.default.equal((await pool.query('SELECT due_at FROM platform.workflow_timers WHERE run_id = $1 AND cursor = 1', [run])).rows[0]?.due_at.toISOString(), due);
                const rebooted = worker();
                instant = new Date(startMs + 172_800_000 - 1);
                await rebooted.tick(scope);
                strict_1.default.equal(await journalCount(pool, run, 'RESULT'), 1);
                strict_1.default.equal(await runStatus(pool, run), 'WAITING');
                instant = new Date(due);
                await Promise.all([rebooted.tick(scope), worker().tick(scope)]);
                await rebooted.step(scope, run);
                strict_1.default.equal(await journalCount(pool, run, 'RESULT'), 2);
                await rebooted.step(scope, run);
                strict_1.default.equal(await runStatus(pool, run), 'COMPLETED');
                strict_1.default.equal(await journalCount(pool, run, 'REQUEST'), 2);
                instant = new Date(start);
                await postReceipt(world);
                const outgoing = await latestReceipt(pool, tenantId);
                strict_1.default.ok(await consumer.claim(scope));
                const stale = await runFor(pool, outgoing.outbox_id, workflowId);
                await rebooted.step(scope, stale);
                await rebooted.step(scope, stale);
                strict_1.default.equal(await runStatus(pool, stale), 'WAITING');
                await service.rollback();
                instant = new Date(due);
                await worker().tick(scope);
                strict_1.default.equal(await runStatus(pool, stale), 'SUSPENDED');
                strict_1.default.equal(await journalCount(pool, stale, 'RESULT'), 1);
            });
            const fixtureGrants = { queries: [], operations: [] };
            const fixtureBody = 'sdk.sleep(10);';
            const fixtureDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
                body: fixtureBody,
                executable: (0, workflow_compile_js_1.compileWorkflowBody)(fixtureBody, (0, workflow_sdk_js_1.generateWorkflowSdk)(view, fixtureGrants)).executable,
                authoredBy: operator.principalId,
                fixtures: [
                    {
                        event: {
                            type: 'goodsReceiptPosted',
                            eventId: (0, node_crypto_1.randomUUID)(),
                            receiptId: (0, node_crypto_1.randomUUID)(),
                            legalEntityId: agent_world_js_1.COMPANY,
                        },
                        effects: [
                            {
                                call: { kind: 'sleep', milliseconds: 10 },
                                result: null,
                            },
                        ],
                    },
                ],
            }));
            const workflowPatch = (workflowId) => ({
                kind: 'saveWorkflow',
                workflow: {
                    schemaVersion: 'v6',
                    workflowId,
                    trigger: 'goodsReceiptPosted',
                    bodyDigest: fixtureDigest,
                    grants: fixtureGrants,
                },
            });
            await t.test('candidate admission independently refuses a stored body that diverges from its fixture', async () => {
                const body = 'sdk.sleep(11);';
                const digest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
                    body,
                    authoredBy: operator.principalId,
                    executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, (0, workflow_sdk_js_1.generateWorkflowSdk)(view, fixtureGrants)).executable,
                    fixtures: [
                        {
                            event: {
                                type: 'goodsReceiptPosted',
                                eventId: (0, node_crypto_1.randomUUID)(),
                                receiptId: (0, node_crypto_1.randomUUID)(),
                                legalEntityId: agent_world_js_1.COMPANY,
                            },
                            effects: [
                                {
                                    call: { kind: 'sleep', milliseconds: 10 },
                                    result: null,
                                },
                            ],
                        },
                    ],
                }));
                await strict_1.default.rejects((0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_admission_js_1.verifyWorkflowDefinitions)(client, operator, view, [
                    {
                        ...workflowPatch('divergent-replay').workflow,
                        bodyDigest: digest,
                        sdkDigest: (0, workflow_execution_js_1.sha256)(sdk.declarations),
                    },
                ])), /unmocked call/u);
            });
            await t.test('candidate admission refuses incomplete workflow evidence', async () => {
                const complete = await service.draft(workflowPatch('complete-evidence'), 'conversationalAi');
                strict_1.default.ok(complete.status === 'drafted', JSON.stringify(complete));
                await strict_1.default.rejects(service.approve(complete.patchId, '0'.repeat(64)), /Review the workflow source/);
                await service.approve(complete.patchId, complete.workflowReviewDigest);
                await service.activate(complete.patchId);
                const candidate = await service.draft(workflowPatch('missing-evidence'), 'conversationalAi');
                strict_1.default.ok(candidate.status === 'drafted', JSON.stringify(candidate));
                await pool.query(`
              CREATE FUNCTION platform.test_skip_workflow_evidence() RETURNS trigger
              LANGUAGE plpgsql AS $test$
              BEGIN
                IF NEW.workflow_id = 'missing-evidence' THEN RETURN NULL; END IF;
                RETURN NEW;
              END
              $test$;
              CREATE TRIGGER test_skip_workflow_evidence
                BEFORE INSERT ON platform.workflow_verification_evidence
                FOR EACH ROW EXECUTE FUNCTION platform.test_skip_workflow_evidence();
            `);
                try {
                    await strict_1.default.rejects(service.approve(candidate.patchId, candidate.workflowReviewDigest), /Workflow verification evidence is incomplete or does not match the candidate/u, 'candidate was admitted with one declared workflow missing evidence');
                    const { rows } = await pool.query(`SELECT array_agg(w.workflow_id ORDER BY w.workflow_id) AS workflow_ids
                   FROM platform.tenant_releases AS r
                   JOIN platform.release_verification_evidence AS e
                     USING (tenant_id, environment_id, verification_evidence_id)
                   JOIN platform.workflow_verification_evidence AS w
                     USING (tenant_id, environment_id, verification_evidence_id)
                  WHERE r.release_id = $1
                  GROUP BY e.verification_evidence_id`, [candidate.releaseId]);
                    strict_1.default.deepEqual(rows, [
                        { workflow_ids: ['complete-evidence'] },
                    ]);
                }
                finally {
                    await pool.query(`
                DROP TRIGGER test_skip_workflow_evidence ON platform.workflow_verification_evidence;
                DROP FUNCTION platform.test_skip_workflow_evidence();
              `);
                    await service.rollback();
                }
            });
            const revokeDuringBulk = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, wrapGateway(gateways, {
                async withRemedyAuthority(operator, work) {
                    const result = await gateways.withRemedyAuthority(operator, work);
                    await pool.query('SELECT platform.set_release_approver_eligibility($1, $2, false, $2, $3)', [tenantId, operator.principalId, (0, node_crypto_1.randomUUID)()]);
                    return result;
                },
            }));
            strict_1.default.deepEqual(await revokeDuringBulk.remedy(operator, [refusedRun, firstRun], 'cancel'), [
                { runId: refusedRun, outcome: 'ineligible' },
                { runId: firstRun, outcome: 'refused' },
            ]);
        }
        finally {
            await workerPool.end();
            await runtimePool.end();
            await customization.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
async function postReceipt(world) {
    const task = tasks_js_1.TASKS.find(({ id }) => id === 5);
    const context = await task.arrange(world);
    const session = new index_js_1.OperationsAgentSession({
        immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
        approve: () => Promise.resolve(true),
        companyId: agent_world_js_1.COMPANY,
        personHeaders: { cookie: 'northstar-demo-actor=buyer' },
        runtime: world.runtime,
    });
    const run = await (0, index_js_1.runOperationsAgent)({
        meter: new index_js_1.SpendMeter(null, 1),
        model: (0, index_js_1.scriptedModel)((0, reference_scripts_js_1.referenceScript)(5, context)),
        request: task.request(context),
        session,
    });
    strict_1.default.equal(run.stop, 'answered', run.answer + ' ' + (run.error ?? ''));
    strict_1.default.ok(session.toolCalls.every((call) => !call.isError), run.answer);
}
async function stageReceiptRun(workerPool, scope, outboxId, workflowId, substitute) {
    const instanceId = (0, node_crypto_1.randomUUID)();
    const runId = (0, node_crypto_1.randomUUID)();
    await (0, workflow_consumer_js_1.withWorkflowTransaction)(workerPool, scope, async (client) => {
        const binding = await client.query(`
      SELECT p.pointer_id, p.fence, p.release_id, w.release_root
        FROM platform.workflow_read_pointer() AS p
        JOIN platform.workflow_activation_watermarks AS w USING (pointer_id, fence, release_id)
    `);
        const pin = binding.rows[0];
        await client.query(`INSERT INTO platform.workflow_event_occurrences (tenant_id, environment_id, outbox_id, pointer_id, fence, disposition)
       VALUES ($1, $2, $3, $4, $5, 'CLAIMED')`, [
            scope.tenant_id,
            scope.environment_id,
            outboxId,
            pin.pointer_id,
            pin.fence,
        ]);
        const instance = await client.query(`INSERT INTO platform.workflow_instances (
         tenant_id, environment_id, instance_id, outbox_id, event_id, workflow_id,
         legal_entity_id, receipt_id, trigger_principal_id
       )
       SELECT e.tenant_id, e.environment_id, $4, e.outbox_id, e.domain_event_id, $5,
              COALESCE($6::uuid, (e.payload #>> '{legalEntityId,value}')::uuid),
              COALESCE($7::uuid, d.record_id::uuid), d.execution_principal_id
         FROM platform.trust_domain_events AS e
         JOIN platform.trust_business_change_documents AS d USING (tenant_id, environment_id, change_document_id)
        WHERE e.tenant_id = $1 AND e.environment_id = $2 AND e.outbox_id = $3`, [
            scope.tenant_id,
            scope.environment_id,
            outboxId,
            instanceId,
            workflowId,
            substitute?.companyId ?? null,
            substitute?.receiptId ?? null,
        ]);
        strict_1.default.equal(instance.rowCount, 1);
        await client.query(`INSERT INTO platform.workflow_runs (
         tenant_id, environment_id, run_id, instance_id, workflow_id, pointer_id,
         release_id, release_root, initial_fence, execution_fence
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $9)`, [
            scope.tenant_id,
            scope.environment_id,
            runId,
            instanceId,
            workflowId,
            pin.pointer_id,
            pin.release_id,
            pin.release_root,
            pin.fence,
        ]);
    });
    return runId;
}
async function latestReceipt(pool, tenantId) {
    const result = await pool.query(`SELECT o.outbox_id, d.record_id AS receipt_id
       FROM platform.trust_outbox AS o
       JOIN platform.trust_business_change_documents AS d USING (tenant_id, environment_id, change_document_id)
      WHERE o.tenant_id = $1 AND o.event_type = $2 ORDER BY o.recorded_at DESC LIMIT 1`, [tenantId, workflow_consumer_js_1.RECEIPT_POSTED_TYPE]);
    strict_1.default.ok(result.rows[0]);
    return result.rows[0];
}
async function runFor(pool, outbox, id = 'receipt-review') {
    const result = await pool.query(`SELECT r.run_id FROM platform.workflow_runs AS r
      JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id)
     WHERE i.outbox_id = $1 AND r.workflow_id = $2`, [outbox, id]);
    strict_1.default.equal(result.rowCount, 1);
    return result.rows[0].run_id;
}
async function runStatus(pool, run) {
    return (await pool.query('SELECT status FROM platform.workflow_runs WHERE run_id = $1', [run])).rows[0].status;
}
async function journalCount(pool, run, kind) {
    return (await pool.query('SELECT count(*)::int AS count FROM platform.workflow_journal WHERE run_id = $1 AND kind = $2', [run, kind])).rows[0].count;
}
async function assertBoundedPoll(pool, scope, sample) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // Synthetic history is rolled back before its deferred trust FKs fire.
        await client.query(`
      WITH extra AS (
        INSERT INTO platform.trust_outbox (
          tenant_id, environment_id, outbox_id, outbox_version, invocation_id, change_document_id,
          domain_event_id, request_id, action_id, correlation_id, release_id, release_content_hash,
          event_type, event_schema_version, deduplication_key
        )
        SELECT tenant_id, environment_id, gen_random_uuid(), outbox_version, gen_random_uuid(),
               gen_random_uuid(), gen_random_uuid(), request_id, action_id, correlation_id,
               release_id, release_content_hash,
               CASE WHEN ordinal % 4 = 0 THEN event_type ELSE 'other' END,
               event_schema_version, gen_random_uuid()::text
          FROM platform.trust_outbox CROSS JOIN generate_series(1, 20000) AS ordinal
         WHERE outbox_id = $1
        RETURNING tenant_id, environment_id, outbox_id, event_type
      )
      INSERT INTO platform.workflow_event_occurrences (tenant_id, environment_id, outbox_id, pointer_id, fence, disposition)
      SELECT extra.tenant_id, extra.environment_id, extra.outbox_id, occurrence.pointer_id,
             occurrence.fence, 'PRE_ACTIVATION'
        FROM extra CROSS JOIN platform.workflow_event_occurrences AS occurrence
       WHERE occurrence.outbox_id = $1 AND extra.event_type = 'northstar.purchasing:event.receipt_posted'
         ORDER BY extra.outbox_id OFFSET 80
    `, [sample]);
        strict_1.default.equal((await client.query('SELECT count(*)::int AS count FROM platform.workflow_event_sources WHERE event_type = $1 AND NOT resolved', [workflow_consumer_js_1.RECEIPT_POSTED_TYPE])).rows[0]?.count, 80);
        await client.query('ANALYZE platform.workflow_event_sources');
        await client.query('ANALYZE platform.trust_outbox');
        await client.query('ANALYZE platform.workflow_event_occurrences');
        await client.query('SET LOCAL ROLE north_star_workflow_worker');
        await client.query(`SELECT set_config('north_star.tenant_id', $1, true),
      set_config('north_star.environment_id', $2, true)`, [scope.tenant_id, scope.environment_id]);
        const plan = (await client.query(`EXPLAIN (ANALYZE, FORMAT JSON) ${workflow_consumer_js_1.WORKFLOW_RECEIPT_PAGE_SQL}`, [
            scope.tenant_id,
            scope.environment_id,
            '00000000-0000-0000-0000-000000000000',
            workflow_consumer_js_1.WORKFLOW_POLL_BATCH_SIZE + 1,
            retired_order_bindings_js_1.RECEIPT_POSTED_EVENT.postingAction,
            retired_order_bindings_js_1.RECEIPT_POSTED_EVENT.schemaVersion,
            retired_order_bindings_js_1.RECEIPT_POSTED_EVENT.recordType,
            workflow_consumer_js_1.RECEIPT_POSTED_TYPE,
        ])).rows[0]['QUERY PLAN'][0].Plan;
        const flatten = (node) => [
            node,
            ...(node.Plans ?? []).flatMap(flatten),
        ];
        const nodes = flatten(plan);
        strict_1.default.ok(nodes.some((node) => node['Index Name'] === 'workflow_event_sources_pending_idx'), JSON.stringify(plan));
        const scan = nodes.find((node) => node['Node Type'] === 'CTE Scan');
        strict_1.default.ok(scan, JSON.stringify(plan));
        strict_1.default.equal(scan['Actual Rows'], workflow_consumer_js_1.WORKFLOW_POLL_BATCH_SIZE + 1);
        strict_1.default.ok(nodes.every((node) => node['Actual Rows'] * node['Actual Loops'] <= 80), JSON.stringify(plan));
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
}
async function assertNoWorkflowActivationOverhead(pool, tenantId) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`
      CREATE TEMP TABLE control_receipt (LIKE platform.release_activation_verification_receipts);
      CREATE TEMP TABLE hooked_receipt (LIKE platform.release_activation_verification_receipts);
      CREATE TRIGGER test_workflow_watermark
        AFTER INSERT ON hooked_receipt
        FOR EACH ROW WHEN (NEW.status = 'SWAPPED_VERIFIED')
        EXECUTE FUNCTION platform.workflow_capture_watermark()
    `);
        const samples = {
            control_receipt: [],
            hooked_receipt: [],
        };
        for (let repeat = 0; repeat < 15; repeat++) {
            for (const table of ['control_receipt', 'hooked_receipt']) {
                const observed = await client.query(`EXPLAIN (ANALYZE, FORMAT JSON)
           INSERT INTO ${table}
           SELECT * FROM platform.release_activation_verification_receipts
           WHERE tenant_id = $1 AND status = 'SWAPPED_VERIFIED' LIMIT 1`, [tenantId]);
                samples[table].push(observed.rows[0]['QUERY PLAN'][0]['Execution Time']);
            }
        }
        const bytes = await client.query(`
      SELECT (SELECT array_agg(record_send(c)) FROM control_receipt c) =
             (SELECT array_agg(record_send(h)) FROM hooked_receipt h) AS equal,
             (SELECT count(*)::int FROM platform.workflow_activation_watermarks) AS workflow_rows
    `);
        strict_1.default.deepEqual(bytes.rows[0], { equal: true, workflow_rows: 0 });
        const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
        strict_1.default.ok(median(samples.hooked_receipt) <= median(samples.control_receipt) + 1, JSON.stringify(samples));
    }
    finally {
        await client.query('ROLLBACK');
        client.release();
    }
}
function wrapGateway(gateway, overrides) {
    return {
        loadView: gateway.loadView.bind(gateway),
        dispatch: gateway.dispatch.bind(gateway),
        withRemedyAuthority: gateway.withRemedyAuthority.bind(gateway),
        ...overrides,
    };
}
async function cloneDefinition(pool, releaseId, id, executable, eventType, sdk) {
    await pool.query(`INSERT INTO platform.workflow_definitions
     SELECT tenant_id, environment_id, release_id, $2, COALESCE($5, event_type), body_digest,
            COALESCE($3, executable), COALESCE($4, executable_digest),
            COALESCE($6, sdk_digest), engine_build, host_version, COALESCE($7,sdk_version),
            automation_principal_id, authored_by, grants
       FROM platform.workflow_definitions WHERE release_id = $1 AND workflow_id = 'receipt-review'`, [
        releaseId,
        id,
        executable === undefined ? null : Buffer.from(executable),
        executable === undefined ? null : (0, workflow_execution_js_1.sha256)(executable),
        eventType ?? null,
        sdk ? (0, workflow_execution_js_1.sha256)(sdk.declarations) : null,
        sdk?.version ?? null,
    ]);
}
async function operationReceiptCount(pool, runId) {
    return (await pool.query(`SELECT count(*)::int AS count
       FROM platform.semantic_operation_receipts AS r
       JOIN platform.workflow_effect_outbox AS e USING (tenant_id, environment_id, idempotency_key)
      WHERE e.run_id = $1`, [runId])).rows[0].count;
}
async function stageOversizedReceipt(pool, runId) {
    const { rows } = await pool.query(`SELECT j.canonical_bytes, e.idempotency_key FROM platform.workflow_effect_outbox AS e
       JOIN platform.workflow_journal AS j
         ON (j.tenant_id, j.environment_id, j.run_id, j.journal_id) =
            (e.tenant_id, e.environment_id, e.run_id, e.request_journal_id)
      WHERE e.run_id = $1`, [runId]);
    const request = JSON.parse(rows[0].canonical_bytes.toString());
    const result = await pool.query(`INSERT INTO platform.semantic_operation_receipts
     SELECT receipt.tenant_id, receipt.environment_id, receipt.principal_id, receipt.release_id,
            receipt.release_content_hash, receipt.action_id, $2, $3,
            jsonb_build_object('large', repeat('x', 17000)), receipt.invocation_id,
            receipt.correlation_id, receipt.change_document_id, receipt.domain_event_id,
            receipt.outbox_id, receipt.recorded_at
       FROM platform.workflow_runs AS r
       JOIN platform.workflow_definitions AS d USING (tenant_id, environment_id, release_id, workflow_id)
       JOIN platform.semantic_operation_receipts AS receipt
         ON (receipt.tenant_id, receipt.environment_id, receipt.release_id,
             receipt.release_content_hash, receipt.principal_id) =
            (r.tenant_id, r.environment_id, r.release_id, r.release_root, d.automation_principal_id)
      WHERE r.run_id = $4 AND receipt.action_id = $1
      ORDER BY receipt.recorded_at LIMIT 1`, [
        operation,
        rows[0].idempotency_key,
        (0, workflow_execution_js_1.sha256)((0, canonical_model_1.canonicalize)(request.input)),
        runId,
    ]);
    strict_1.default.equal(result.rowCount, 1);
}
async function writeAdversarialApprovalResult(workerPool, scope, runId, result) {
    await (0, workflow_consumer_js_1.withWorkflowTransaction)(workerPool, scope, async (client) => {
        await client.query(`INSERT INTO platform.workflow_journal (tenant_id, environment_id, run_id, cursor, kind, canonical_bytes)
        VALUES ($1, $2, $3, 0, 'RESULT', convert_to($4, 'UTF8'))`, [scope.tenant_id, scope.environment_id, runId, String(result)]);
    });
}
async function assertApprovalBoundary(pool, workerPool, runtimePool, operator, runId, decision) {
    const scope = {
        tenant_id: operator.tenantId,
        environment_id: operator.environmentId,
    };
    const { fence, plan_digest: digest } = await pendingApproval(pool, runId);
    await (0, workflow_consumer_js_1.withWorkflowTransaction)(workerPool, scope, async (client) => {
        const { rows } = await client.query(`
      SELECT has_column_privilege('platform.workflow_pending_approvals', 'status', 'INSERT') AS insert_status,
             has_column_privilege('platform.workflow_pending_approvals', 'decided_by', 'UPDATE') AS update_decision,
             has_column_privilege('platform.trust_business_change_documents', 'changes', 'SELECT') AS read_changes
    `);
        strict_1.default.deepEqual(rows[0], {
            insert_status: false,
            update_decision: false,
            read_changes: false,
        });
    });
    const decide = (planDigest, activeFence) => decideApproval(runtimePool, operator, runId, planDigest, activeFence, decision);
    strict_1.default.equal(await decide((0, workflow_execution_js_1.sha256)('{}'), fence), false);
    strict_1.default.equal(await decide(digest, String(Number(fence) - 1)), false);
    strict_1.default.equal(await decide(digest, fence), true);
    strict_1.default.equal(await decide(digest, fence), false);
    strict_1.default.equal((await pool.query('SELECT decided_by FROM platform.workflow_pending_approvals WHERE run_id = $1', [runId])).rows[0]?.decided_by, operator.principalId);
}
async function pendingApproval(pool, runId) {
    const result = await pool.query(`SELECT fence, plan_digest FROM platform.workflow_pending_approvals
      WHERE run_id = $1 AND status = 'PENDING'`, [runId]);
    strict_1.default.equal(result.rows.length, 1);
    return result.rows[0];
}
async function decideApproval(runtimePool, operator, runId, digest, fence, decision) {
    return (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, async (client) => (await client.query('SELECT platform.workflow_decide_approval($1, 0, $2, $3, $4) AS decided', [runId, fence, digest, decision])).rows[0].decided);
}
