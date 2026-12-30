"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-128 (estimate 506 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const workflow_asked_js_1 = require("../../packages/postgres-provider/src/workflow-asked.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const workflow_sources_js_1 = require("../../packages/canonical-model/src/workflow-sources.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const engine_press_js_1 = require("../helpers/engine-press.js");
const one_list_away_js_1 = require("../helpers/one-list-away.js");
const source_lists_js_1 = require("../helpers/source-lists.js");
const postgres_js_1 = require("../helpers/postgres.js");
const workflow_record_created_suite_js_1 = require("../helpers/workflow-record-created-suite.js");
(0, node_test_1.default)('recordCreated runs ask for approval in their own company, link only their trigger type and never restart themselves', { timeout: 1_500_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('workflow-record-rules', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
        const tenantSlug = 'workflow-record-rules';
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
            const service = customization.service;
            const local = (name) => `${workflow_record_created_suite_js_1.NS}:${name}`;
            const followUp = local('entity.custom_follow_up');
            const note = local('entity.custom_clinic_note');
            const followCreate = local('operation.custom_follow_up_create');
            const appointmentCreate = local('operation.custom_appointment_create');
            const followName = local('field.custom_follow_up_name');
            const noteName = local('field.custom_clinic_note_name');
            const toAppointment = local('relation.custom_follow_up_appointment');
            const toNote = local('relation.custom_follow_up_note');
            let livePatch = '';
            const activate = async (patch, digest) => {
                const draft = await service.draft(patch, digest === undefined ? 'declarativeEditor' : 'conversationalAi');
                strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
                const approval = await service.approve(draft.patchId, ...(digest === undefined ? [] : [draft.workflowReviewDigest]));
                await service.activate(draft.patchId);
                livePatch = draft.patchId;
                return approval;
            };
            const typed = (label) => ({
                kind: 'addRecordType',
                label,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            });
            const link = (label, target) => ({
                kind: 'addLink',
                entity: followUp,
                label,
                target,
                required: false,
            });
            // Links are added with their record types, in one change.
            const approval = await activate({
                kind: 'changeSet',
                patches: [
                    typed('Appointment'),
                    typed('Follow-up'),
                    typed('Clinic note'),
                    link('Appointment', workflow_record_created_suite_js_1.appointment),
                    link('Note', note),
                ],
            });
            const approver = (await pool.query(`SELECT approving_human_id FROM platform.release_approvals
                WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`, [tenantId, environmentId, approval.activationAttemptId])).rows[0].approving_human_id;
            const operator = await (0, composed_application_runtime_js_1.trustedContext)({
                tenantId,
                environmentId,
                principalId: approver,
            });
            const bindings = [
                ...['create', 'read'].flatMap((action) => [
                    'custom_follow_up',
                    'custom_appointment',
                    'custom_clinic_note',
                ].map((type) => ({
                    action,
                    permissionId: local(`permission.${type}_${action}`),
                    resourceId: local(`entity.${type}`),
                }))),
            ];
            for (const workflowId of [
                'follow-up-approval',
                'note-link',
                'rebook',
            ])
                await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, {
                    tenantId,
                    environmentId,
                    principalId: (0, workflow_admission_js_1.workflowAutomationPrincipal)(tenantId, environmentId, workflowId),
                }, bindings, `workflow-record-${workflowId}`);
            await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, bindings, 'workflow-record-approver');
            const gateways = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS);
            const view = await gateways.loadView(operator);
            const fixtureEvent = {
                type: 'recordCreated',
                eventId: (0, node_crypto_1.randomUUID)(),
                recordTypeId: workflow_record_created_suite_js_1.trigger.recordTypeId,
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
            };
            const readBack = {
                outcome: 'succeeded',
                readBack: {
                    recordId: fixtureEvent.recordId,
                    revision: 1,
                    values: {},
                },
            };
            const followInput = (recordId, relation) => ({
                recordId,
                legalEntityId: fixtureEvent.legalEntityId,
                values: { [followName]: 'Call back' },
                relations: { [relation]: fixtureEvent.recordId },
            });
            const declare = async (workflowId, operations, body, effects) => {
                const grants = { queries: [], operations };
                const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, undefined, undefined, workflow_record_created_suite_js_1.trigger);
                const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
                    body,
                    executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk).executable,
                    authoredBy: operator.principalId,
                    fixtures: [{ event: fixtureEvent, effects }],
                }));
                await activate({
                    kind: 'saveWorkflow',
                    workflow: {
                        schemaVersion: 'v6',
                        workflowId,
                        trigger: workflow_record_created_suite_js_1.trigger,
                        bodyDigest,
                        grants,
                    },
                }, '');
            };
            const followLiteral = (recordId, relation) => `{ recordId: ${recordId}, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(followName)}: 'Call back' }, relations: { ${JSON.stringify(relation)}: event.recordId } }`;
            await declare('follow-up-approval', [followCreate], `if (sdk.requestApproval('Create a follow-up', ${JSON.stringify(followCreate)}, ${followLiteral('event.recordId', toAppointment)})) sdk.operation(${JSON.stringify(followCreate)}, ${followLiteral('event.recordId', toAppointment)});`, [
                {
                    call: {
                        kind: 'requestApproval',
                        summary: 'Create a follow-up',
                        operationId: followCreate,
                        input: followInput(fixtureEvent.recordId, toAppointment),
                    },
                    result: true,
                },
                {
                    call: {
                        kind: 'operation',
                        id: followCreate,
                        input: followInput(fixtureEvent.recordId, toAppointment),
                    },
                    result: readBack,
                },
            ]);
            // SOURCES-MORE-1: the same plans as rows of a list the company makes.
            const offered = (await service.targets()).lists.find(({ surfaceId }) => surfaceId === workflow_sources_js_1.WORKFLOW_OPEN_SOURCE)?.ofSource?.ready?.[0];
            strict_1.default.ok(offered, 'Customize offers no list of waiting plans');
            await activate({ kind: 'changeSet', patches: offered.patches });
            // Links a record with the trigger's ID through a relation whose
            // target is ANOTHER type: refused even though the ID matches.
            await declare('note-link', [followCreate], `sdk.operation(${JSON.stringify(followCreate)}, ${followLiteral('event.eventId', toNote)});`, [
                {
                    call: {
                        kind: 'operation',
                        id: followCreate,
                        input: followInput(fixtureEvent.eventId, toNote),
                    },
                    result: readBack,
                },
            ]);
            // Creates a record of its own trigger type: the creation it causes
            // must not start this workflow again.
            await declare('rebook', [appointmentCreate], `sdk.operation(${JSON.stringify(appointmentCreate)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(workflow_record_created_suite_js_1.appointmentName)}: 'Rebooked' } });`, [
                {
                    call: {
                        kind: 'operation',
                        id: appointmentCreate,
                        input: {
                            recordId: fixtureEvent.eventId,
                            legalEntityId: fixtureEvent.legalEntityId,
                            values: { [workflow_record_created_suite_js_1.appointmentName]: 'Rebooked' },
                        },
                    },
                    result: readBack,
                },
            ]);
            const otherCompany = (0, node_crypto_1.randomUUID)();
            await world.invoke('legal_entity_create', {
                recordId: otherCompany,
                values: {
                    [`${workflow_record_created_suite_js_1.NS}:field.legal_entity_code`]: 'CLINIC-S',
                    [`${workflow_record_created_suite_js_1.NS}:field.legal_entity_name`]: 'South clinic',
                    [`${workflow_record_created_suite_js_1.NS}:field.legal_entity_is_default`]: false,
                    [`${workflow_record_created_suite_js_1.NS}:field.legal_entity_status`]: `${workflow_record_created_suite_js_1.NS}:option.legal_entity_status_active`,
                },
            });
            const create = async (operation, company, values, recordId = (0, node_crypto_1.randomUUID)()) => {
                const result = await world.invoke(operation, {
                    recordId,
                    legalEntityId: company,
                    values,
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return recordId;
            };
            // A clinic note and an appointment share one ID in the north clinic.
            const shared = await create('custom_clinic_note_create', agent_world_js_1.COMPANY, {
                [noteName]: 'Allergy',
            });
            const north = await create('custom_appointment_create', agent_world_js_1.COMPANY, { [workflow_record_created_suite_js_1.appointmentName]: 'North visit' }, shared);
            const south = await create('custom_appointment_create', otherCompany, {
                [workflow_record_created_suite_js_1.appointmentName]: 'South visit',
            });
            const consumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool);
            strict_1.default.equal(await consumer.claim(scope), 6);
            const execution = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, gateways);
            const runOf = async (workflowId, recordId) => (await pool.query(`SELECT r.run_id FROM platform.workflow_runs AS r
                   JOIN platform.workflow_instances AS i USING (tenant_id, environment_id, instance_id, workflow_id)
                  WHERE i.tenant_id = $1 AND i.workflow_id = $2 AND i.trigger_record_id = $3`, [tenantId, workflowId, recordId])).rows[0].run_id;
            const status = async (runId) => {
                const row = (await pool.query('SELECT status, reason FROM platform.workflow_runs WHERE run_id = $1', [runId])).rows[0];
                // The reason rides in the failure message of any status assertion.
                if (row.status === 'SUSPENDED' || row.status === 'QUARANTINED')
                    return `${row.status}:${row.reason ?? ''}`;
                return row.status;
            };
            const settle = async (runId) => {
                for (let step = 0; step < 4; step += 1) {
                    await execution.step(scope, runId);
                    if ((await status(runId)) !== 'RUNNABLE')
                        break;
                }
                return status(runId);
            };
            const created = async (type, recordId) => (await pool.query(`SELECT company_id FROM platform.record_creation_occurrences
                  WHERE tenant_id = $1 AND record_type = $2 AND record_id = $3`, [tenantId, type, recordId])).rows.map((row) => row.company_id);
            // F4: the link to the note that shares the ID is refused.
            for (const recordId of [north, south]) {
                await settle(await runOf('note-link', recordId));
            }
            strict_1.default.equal((await pool.query(`SELECT count(*)::integer AS count FROM platform.trust_action_invocations
                  WHERE tenant_id = $1 AND action_id = $2
                    AND failure_code = 'WORKFLOW_OPERATION_RECEIPT_LINK_REFUSED'`, [tenantId, followCreate])).rows[0].count, 2, 'a link through a relation to another type is refused');
            // F2: approval in the record's own company; approve and deny.
            const waiting = await runOf('follow-up-approval', south);
            strict_1.default.equal(await settle(waiting), 'WAITING');
            const plan = (await pool.query(`SELECT fence, plan_digest FROM platform.workflow_pending_approvals
                WHERE run_id = $1 AND status = 'PENDING'`, [waiting])).rows[0];
            const planned = async (company) => (await (0, source_lists_js_1.readSourceView)(runtime.queryGateway, await gateways.loadView(operator), `${workflow_record_created_suite_js_1.NS}:surface.custom_proposed_by_a_workflow_list`, 'Waiting for an answer', company)).rows.map(({ rowId, recordId, values, text }) => [
                rowId,
                recordId,
                text[workflow_sources_js_1.WORKFLOW_COLUMN.says],
                values[workflow_sources_js_1.WORKFLOW_COLUMN.workflow],
            ]);
            // It stands on the record that started it.
            strict_1.default.deepEqual(await planned(otherCompany), [
                [`${waiting}.0`, south, 'Create a follow-up', 'follow-up-approval'],
            ]);
            strict_1.default.deepEqual(await planned(agent_world_js_1.COMPANY), []);
            // The list of the company where nothing waits says that one waits
            // elsewhere, and no word more; where it waits, nothing is left out.
            const beside = async (company) => {
                let untold;
                await (0, source_lists_js_1.readSourceView)({
                    invoke: async (...asked) => {
                        const answer = await runtime.queryGateway.invoke(...asked);
                        untold = answer.listCoverage?.untold;
                        return answer;
                    },
                }, await gateways.loadView(operator), `${workflow_record_created_suite_js_1.NS}:surface.custom_proposed_by_a_workflow_list`, 'Waiting for an answer', company);
                return untold;
            };
            strict_1.default.equal(await beside(agent_world_js_1.COMPANY), `1 ${workflow_sources_js_1.WORKFLOW_ELSEWHERE.one}.`);
            strict_1.default.equal(await beside(otherCompany), undefined);
            const { asked } = await (0, one_list_away_js_1.oneListAway)({
                admin: pool,
                gateway: runtime.queryGateway,
                run: async (work) => work(await gateways.loadView(operator)),
                company: otherCompany,
                // Told and answered only by who may read all of it; below: `withheld`.
                emptied: [workflow_sources_js_1.WORKFLOW_COLUMN.says],
            });
            strict_1.default.deepEqual(asked, [workflow_sources_js_1.WORKFLOW_OPEN_SOURCE]);
            const worklist = (runId = waiting) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, async (client) => (await client.query('SELECT run_id, company_id FROM platform.workflow_approval_worklist($1)', [runId])).rows);
            const decide = (runId, fence, digest, decision) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, async (client) => (await client.query('SELECT platform.workflow_decide_approval($1, 0, $2, $3, $4) AS decided', [runId, fence, digest, decision])).rows[0].decided);
            const membership = (company) => pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                WHERE tenant_id = $1 AND environment_id = $2 AND principal_id = $3`, [tenantId, environmentId, operator.principalId, company]);
            try {
                await membership(agent_world_js_1.COMPANY);
                strict_1.default.deepEqual(await worklist(), [], 'a north approver sees nothing');
                strict_1.default.equal(await decide(waiting, plan.fence, plan.plan_digest, 'APPROVED'), false);
                await membership(otherCompany);
                strict_1.default.deepEqual(await worklist(), [
                    { run_id: waiting, company_id: otherCompany },
                ]);
                // BATCH-250A (LABOUR-COST-1 trace, workflow approval tasks): an
                // approver who may not read the record the step writes sees the
                // step, not its exact inputs, and cannot approve it; holding the
                // read again, both come back.
                const step = `${waiting}.0`;
                const stepWrites = {
                    operationId: followCreate,
                    companyId: otherCompany,
                    input: { recordId: waiting },
                };
                const asOperator = async (act) => act(runtime.workflowAnswers, await gateways.loadView(operator));
                const followRead = local('permission.custom_follow_up_read');
                const readGrant = (revoke) => pool.query(`UPDATE platform.current_policy_permission_grants g
                    SET revoked_at = CASE WHEN $4 THEN clock_timestamp() ELSE NULL END
                   FROM platform.current_policy_memberships m
                  WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                    AND (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
                    AND g.permission_id = $5`, [
                    tenantId,
                    environmentId,
                    operator.principalId,
                    revoke,
                    followRead,
                ]);
                const listed = async () => (await asOperator((answers, view) => answers.open(view))).rows.find(({ proposalId }) => proposalId === step);
                strict_1.default.ok((await readGrant(true)).rowCount > 0);
                try {
                    const hiddenStep = await listed();
                    strict_1.default.ok(hiddenStep, 'the step left the worklist');
                    // BATCH-250A fix (review M2-b, M2-d, ruling): the list asks the
                    // same read gateway as the record page, hides what the step says
                    // and its inputs where it refuses, and refuses the yes.
                    strict_1.default.equal(hiddenStep.says, null, 'an approver who may not read the record saw the workflow step summary');
                    const read = await asOperator((answers, view) => answers.read(view, step));
                    strict_1.default.equal(read?.status, 'withheld', 'an approver who may not read the record saw the workflow step inputs');
                    strict_1.default.doesNotMatch(JSON.stringify(read), /Call back/u);
                    strict_1.default.equal((await asOperator((answers, view) => answers.yes(view, step, plan.plan_digest)))?.status, 'withheld', 'an approver who may not read the record approved the workflow step');
                    strict_1.default.equal(await (0, workflow_asked_js_1.workflowStepReadState)(await gateways.loadView(operator), runtime.queryGateway, stepWrites), 'policy', 'the read gateway let an approver who may not read the record read it');
                }
                finally {
                    await readGrant(false);
                }
                strict_1.default.notEqual((await listed())?.says, null);
                strict_1.default.equal(await (0, workflow_asked_js_1.workflowStepReadState)(await gateways.loadView(operator), runtime.queryGateway, stepWrites), 'read', 'the read gateway refused an approver who may read the record');
                strict_1.default.equal(await decide(waiting, plan.fence, plan.plan_digest, 'APPROVED'), true);
                // The activation approver's grants are re-read at dispatch; the
                // company narrowing above is only for the decision.
                await membership(null);
                strict_1.default.equal(await settle(waiting), 'COMPLETED');
                strict_1.default.deepEqual(await created(followUp, south), [otherCompany]);
                const declined = await runOf('follow-up-approval', north);
                strict_1.default.equal(await settle(declined), 'WAITING');
                const northPlan = (await pool.query(`SELECT fence, plan_digest FROM platform.workflow_pending_approvals
                  WHERE run_id = $1 AND status = 'PENDING'`, [declined])).rows[0];
                await membership(agent_world_js_1.COMPANY);
                // SOURCES-MORE-1: answered beside its row in the company's list.
                const press = (0, engine_press_js_1.engineGateway)(runtime);
                const own = await gateways.loadView(operator);
                const at = async (does) => ({
                    surfaceId: `${workflow_record_created_suite_js_1.NS}:surface.custom_proposed_by_a_workflow_list`,
                    actionId: (await runtime.stepButtons.offered(own, {
                        surfaceId: `${workflow_record_created_suite_js_1.NS}:surface.custom_proposed_by_a_workflow_list`,
                        company: agent_world_js_1.COMPANY,
                        recordId: null,
                    })).find(({ label }) => label === does).actionId,
                    company: agent_world_js_1.COMPANY,
                    recordId: null,
                    rowId: `${declined}.0`,
                });
                const approving = await press.read(own, await at('Say yes'), null);
                strict_1.default.ok(approving?.kind === 'review', JSON.stringify(approving));
                const told = JSON.stringify(approving.parts);
                strict_1.default.match(told, /Create a follow-up/u);
                strict_1.default.match(told, /Call back/u);
                const back = await at('Say no');
                const reason = { reason: 'Not this week.' };
                const seen = await press.read(own, back, reason);
                strict_1.default.ok(seen?.kind === 'review', JSON.stringify(seen));
                const key = (0, node_crypto_1.randomUUID)();
                const no = await press.agree(own, back, reason, seen, key);
                strict_1.default.equal(no?.kind, 'done', JSON.stringify(no));
                const again = await press.agree(own, back, reason, seen, key);
                strict_1.default.ok(again?.kind === 'done' &&
                    /Nothing was done a second time/u.test(again.says.join(' ')), JSON.stringify(again));
                strict_1.default.equal(await decide(declined, northPlan.fence, northPlan.plan_digest, 'APPROVED'), false, 'the plan was still open');
                await membership(null);
                strict_1.default.equal(await settle(declined), 'COMPLETED');
                strict_1.default.deepEqual(await created(followUp, north), []);
            }
            finally {
                await membership(null);
            }
            // F5: the appointment a rebook run creates starts the other
            // workflows one level deeper and never the rebook workflow itself.
            const rebooks = [
                await runOf('rebook', north),
                await runOf('rebook', south),
            ];
            for (const runId of rebooks)
                strict_1.default.equal(await settle(runId), 'COMPLETED');
            strict_1.default.equal(await consumer.claim(scope), 4);
            const loops = (await pool.query(`SELECT workflow_id, reason FROM platform.workflow_record_start_skips
                WHERE tenant_id = $1 ORDER BY workflow_id`, [tenantId])).rows;
            strict_1.default.deepEqual(loops, [
                { workflow_id: 'rebook', reason: 'self-caused' },
                { workflow_id: 'rebook', reason: 'self-caused' },
            ]);
            strict_1.default.deepEqual((await pool.query(`SELECT causation_depth AS depth, count(*)::integer AS count
                   FROM platform.workflow_instances
                  WHERE tenant_id = $1 AND creation_occurrence_id IS NOT NULL
                  GROUP BY causation_depth ORDER BY causation_depth`, [tenantId])).rows, [
                { depth: 0, count: 6 },
                { depth: 1, count: 4 },
            ]);
            // F7: a creation instance a worker forges for another company has no
            // verified scope, so it can neither dispatch nor be approved.
            const forged = await (0, workflow_record_created_suite_js_1.withScopedWorker)(workerPool, scope, async (client) => {
                await client.query(`INSERT INTO platform.workflow_instances (
                 tenant_id, environment_id, instance_id, event_id, workflow_id, legal_entity_id,
                 trigger_principal_id, trigger_record_id, record_type, creation_occurrence_id)
               SELECT tenant_id, environment_id, gen_random_uuid(), event_id, 'forged', $2,
                      trigger_principal_id, trigger_record_id, record_type, creation_occurrence_id
                 FROM platform.workflow_instances
                WHERE workflow_id = 'follow-up-approval' AND trigger_record_id = $1`, [south, agent_world_js_1.COMPANY]);
                return (await client.query(`SELECT s.* FROM platform.workflow_instances AS i
                   CROSS JOIN LATERAL platform.workflow_record_trigger_scope(i.instance_id) AS s
                  WHERE i.workflow_id = 'forged'`)).rows;
            });
            strict_1.default.deepEqual(forged, []);
            // A wait the release switch suspends and staff Retry moves to the new
            // fence keeps its old-fence PENDING row beside the new one; the
            // worklist still lists the approval once, and only the fresh plan
            // decides it.
            const later = await create('custom_appointment_create', agent_world_js_1.COMPANY, {
                [workflow_record_created_suite_js_1.appointmentName]: 'Later visit',
            });
            strict_1.default.equal(await consumer.claim(scope), 3);
            const retried = await runOf('follow-up-approval', later);
            strict_1.default.equal(await settle(retried), 'WAITING');
            const pendingPlans = async () => (await pool.query(`SELECT fence, plan_digest FROM platform.workflow_pending_approvals
                  WHERE run_id = $1 AND status = 'PENDING' ORDER BY fence`, [retried])).rows;
            const [stale] = await pendingPlans();
            strict_1.default.ok(stale);
            const pinned = (await pool.query('SELECT release_id FROM platform.workflow_runs WHERE run_id = $1', [retried])).rows[0].release_id;
            strict_1.default.equal((await service.rollback()).status, 'rolledBack');
            const review = await service.reviewWorkflow(livePatch);
            await service.approve(livePatch, review.workflowReviewDigest);
            strict_1.default.equal((await service.activate(livePatch)).releaseId, pinned);
            await execution.tick(scope);
            strict_1.default.equal(await status(retried), 'SUSPENDED:stale-release-pin');
            strict_1.default.deepEqual(await execution.remedy(operator, [retried], 'retry'), [{ runId: retried, outcome: 'retried' }]);
            strict_1.default.equal(await settle(retried), 'WAITING');
            const plans = await pendingPlans();
            strict_1.default.equal(plans.length, 2, JSON.stringify(plans));
            const fresh = plans[1];
            strict_1.default.notEqual(fresh.fence, stale.fence);
            const listed = await worklist(retried);
            strict_1.default.equal(listed.length, 1, `a staff-retried waiting approval is listed exactly once: ${JSON.stringify(listed)}`);
            strict_1.default.deepEqual(listed, [{ run_id: retried, company_id: agent_world_js_1.COMPANY }]);
            strict_1.default.equal(await decide(retried, stale.fence, stale.plan_digest, 'APPROVED'), false);
            strict_1.default.equal(await decide(retried, fresh.fence, fresh.plan_digest, 'APPROVED'), true);
            strict_1.default.equal(await settle(retried), 'COMPLETED');
            strict_1.default.deepEqual(await created(followUp, later), [agent_world_js_1.COMPANY]);
        }
        finally {
            await workerPool.end();
            await runtimePool.end();
            await customization.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
