"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-814 (estimate 200 s)
/**
 * ROLE-LINE-1: an automation that writes a record whose rule reads a shared
 * record is held to its own role: the tick of the list lets the rule read, no
 * tick stops the run, and a tick in another company is none.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const validation_draft_js_1 = require("../../packages/customization/src/validation-draft.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const workflow_admission_js_1 = require("../../packages/postgres-provider/src/workflow-admission.js");
const workflow_compile_js_1 = require("../../packages/postgres-provider/src/workflow-compile.js");
const workflow_consumer_js_1 = require("../../packages/postgres-provider/src/workflow-consumer.js");
const workflow_execution_js_1 = require("../../packages/postgres-provider/src/workflow-execution.js");
const workflow_gateway_js_1 = require("../../packages/postgres-provider/src/workflow-gateway.js");
const workflow_bundle_js_1 = require("../../packages/postgres-provider/src/workflow-bundle.js");
const workflow_sdk_js_1 = require("../../packages/postgres-provider/src/workflow-sdk.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const role_choices_js_1 = require("../../packages/canonical-model/src/role-choices.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const workflow_record_created_suite_js_1 = require("../helpers/workflow-record-created-suite.js");
const id = (name) => `${workflow_record_created_suite_js_1.NS}:${name}`;
const OFFER = id('entity.custom_offer');
const CREATE = id('operation.custom_offer_create');
const NAME = id('field.custom_offer_name');
const SAID = id('field.custom_offer_item_said');
const ITEM = id('entity.item');
(0, node_test_1.default)('an automation reads for a rule what the tick of its role shows, in its company', { timeout: 900_000 }, () => (0, postgres_js_1.withEphemeralPostgres)('role-line-automation', async ({ connection, pool }) => {
    const databaseUrl = `postgresql://postgres@${String(connection.host)}:${String(connection.port)}/postgres`;
    const tenantSlug = 'role-line-automation';
    const seeded = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl,
        tenantSlug,
        port: 0,
        seedProfile: 'distributor',
    });
    await seeded.close();
    const options = { databaseUrl, tenantSlug };
    const runtime = await (0, composition_root_js_1.openComposedApplicationRuntime)(options);
    const customization = await (0, composition_root_js_1.openCustomizeService)(options);
    const workerPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_workflow_worker', 2);
    const runtimePool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 4);
    try {
        const { tenantId, environmentId } = runtime.identity;
        const at = [tenantId, environmentId];
        const world = (0, agent_world_js_1.worldOver)(runtime, 'postgres');
        const { service } = customization;
        const activate = async (patch, digest) => {
            const draft = await service.draft(patch, digest === undefined ? 'declarativeEditor' : 'conversationalAi');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            const approval = await service.approve(draft.patchId, ...(digest === undefined ? [] : [draft.workflowReviewDigest]));
            await service.activate(draft.patchId);
            return approval;
        };
        const typed = (label, ...more) => ({
            kind: 'addRecordType',
            label,
            companyOwnership: 'entityOwned',
            fields: ['Name', ...more].map((one) => ({
                label: one,
                type: 'text',
            })),
        });
        const approval = await activate({
            kind: 'changeSet',
            patches: [
                typed('Appointment'),
                typed('Offer', 'Item said'),
                {
                    kind: 'addLink',
                    entity: OFFER,
                    label: 'Product',
                    target: ITEM,
                    required: false,
                },
            ],
        });
        const target = (await service.targets()).validationTargets?.find((one) => one.entityId === OFFER);
        strict_1.default.ok(target);
        await activate((0, validation_draft_js_1.fieldComparisonValidationDraft)(target, {
            fieldId: SAID,
            operator: 'equal',
            relationId: id('relation.custom_offer_product'),
            otherFieldId: id('field.item_name'),
            message: 'That is not the name of this product.',
        }));
        const operator = await (0, composed_application_runtime_js_1.trustedContext)({
            tenantId,
            environmentId,
            principalId: (await pool.query(`SELECT approving_human_id AS id FROM platform.release_approvals
                  WHERE tenant_id = $1 AND environment_id = $2 AND activation_attempt_id = $3`, [...at, approval.activationAttemptId])).rows[0].id,
        });
        const automation = (0, workflow_admission_js_1.workflowAutomationPrincipal)(tenantId, environmentId, 'offer-again');
        const bindings = ['custom_offer', 'custom_appointment'].flatMap((type) => ['create', 'read'].map((action) => ({
            action,
            permissionId: id(`permission.${type}_${action}`),
            resourceId: id(`entity.${type}`),
        })));
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, { tenantId, environmentId, principalId: automation }, bindings, 'role-line-automation');
        // Whoever approves it may read items; the automation is one company's.
        await (0, composed_application_runtime_js_1.provisionLocalDemoAuthorization)(pool, operator, [
            ...bindings,
            {
                action: 'read',
                permissionId: id('permission.item_read'),
                resourceId: ITEM,
            },
        ], 'role-line-approver');
        const role = (await pool.query(`UPDATE platform.current_policy_memberships SET legal_entity_id = $4
                WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) RETURNING role_id AS role`, [...at, automation, agent_world_js_1.COMPANY])).rows[0].role;
        const gateways = new workflow_gateway_js_1.PostgresWorkflowGateway(runtimePool, inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS);
        const view = await gateways.loadView(operator);
        const event = {
            type: 'recordCreated',
            eventId: (0, node_crypto_1.randomUUID)(),
            recordTypeId: workflow_record_created_suite_js_1.trigger.recordTypeId,
            recordId: (0, node_crypto_1.randomUUID)(),
            legalEntityId: agent_world_js_1.COMPANY,
        };
        const grants = { queries: [], operations: [CREATE] };
        const sdk = (0, workflow_sdk_js_1.generateWorkflowSdk)(view, grants, undefined, undefined, workflow_record_created_suite_js_1.trigger);
        const body = `sdk.operation(${JSON.stringify(CREATE)}, { recordId: event.eventId, legalEntityId: event.legalEntityId, values: { ${JSON.stringify(NAME)}: 'Again', ${JSON.stringify(SAID)}: 'Fuel pump' } });`;
        const bodyDigest = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, operator, (client) => (0, workflow_bundle_js_1.storeWorkflowBundle)(client, operator, {
            body,
            executable: (0, workflow_compile_js_1.compileWorkflowBody)(body, sdk).executable,
            authoredBy: operator.principalId,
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
                                    values: { [NAME]: 'Again', [SAID]: 'Fuel pump' },
                                },
                            },
                            result: {
                                outcome: 'succeeded',
                                readBack: {
                                    recordId: event.recordId,
                                    revision: 1,
                                    values: {},
                                },
                            },
                        },
                    ],
                },
            ],
        }));
        await activate({
            kind: 'saveWorkflow',
            workflow: {
                schemaVersion: 'v6',
                workflowId: 'offer-again',
                trigger: workflow_record_created_suite_js_1.trigger,
                bodyDigest,
                grants,
            },
        }, '');
        const scope = { tenant_id: tenantId, environment_id: environmentId };
        const consumer = new workflow_consumer_js_1.PostgresWorkflowConsumer(workerPool);
        const execution = new workflow_execution_js_1.PostgresWorkflowExecution(workerPool, runtimePool, gateways);
        /** One appointment, and how the run it starts ends. */
        const run = async () => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const made = await world.invoke('custom_appointment_create', {
                recordId,
                legalEntityId: agent_world_js_1.COMPANY,
                values: { [workflow_record_created_suite_js_1.appointmentName]: 'Visit' },
            });
            strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
            strict_1.default.equal(await consumer.claim(scope), 1);
            const read = async () => (await pool.query(`SELECT r.run_id, r.status, r.reason FROM platform.workflow_runs r
                     JOIN platform.workflow_instances i USING (tenant_id, environment_id, instance_id, workflow_id)
                    WHERE i.tenant_id = $1 AND i.trigger_record_id = $2`, [tenantId, recordId])).rows[0];
            for (let step = 0; step < 4; step += 1) {
                const { run_id: runId, status } = await read();
                if (status !== 'RUNNABLE')
                    break;
                await execution.step(scope, runId);
            }
            const { status, reason } = await read();
            return reason ? `${status}:${reason}` : status;
        };
        const tick = (to) => pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
               VALUES ($1, $2, $3, $4, $5)`, [...at, to, (0, role_choices_js_1.sharedRecordPermissionId)(ITEM), ITEM]);
        const stopped = 'QUARANTINED:MODULE_VALIDATION_OPERAND_UNREADABLE';
        strict_1.default.equal(await run(), stopped, 'no tick');
        const elsewhere = (0, node_crypto_1.randomUUID)();
        await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
             VALUES ($1, $2, $3, 'elsewhere')`, [...at, elsewhere]);
        await tick(elsewhere);
        await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
             VALUES ($1, $2, gen_random_uuid(), $3, $4, gen_random_uuid())`, [...at, automation, elsewhere]);
        strict_1.default.equal(await run(), stopped, 'a tick in another company');
        await tick(role);
        strict_1.default.equal(await run(), 'COMPLETED', 'the tick of its own role');
        // Both sides: whoever approved it may not read items any more.
        await pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = now()
               FROM platform.current_policy_memberships m
              WHERE (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
                AND (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
                AND g.permission_id = $4 AND g.revoked_at IS NULL`, [...at, operator.principalId, id('permission.item_read')]);
        strict_1.default.equal(await run(), stopped, 'not the approver');
    }
    finally {
        await customization.close();
        await runtime.close();
        await workerPool.end();
        await runtimePool.end();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
