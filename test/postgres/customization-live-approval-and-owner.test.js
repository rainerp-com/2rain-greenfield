"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-142 (estimate 481 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const postgres_js_1 = require("../helpers/postgres.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
(0, node_test_1.default)('an approved change goes live in a running runtime, rolls back keeping its rows, and returns', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('customize-live', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const liveTenant = 'customize-live';
        let runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, liveTenant);
        const opened = await (0, customization_service_js_1.openCustomizationService)({
            acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(customization_fixture_js_1.authoredPath, 'northstar.app:package.application'),
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ],
            compiledApplication: customization_fixture_js_1.compiledApplication,
            databaseUrl,
            firstPartyAuthored: customization_fixture_js_1.firstPartyAuthored,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug: liveTenant,
        });
        try {
            const firstPartyRelease = runtime.activeReleaseId;
            const drafted = await opened.service.draft(customization_fixture_js_1.equipment, 'declarativeEditor');
            strict_1.default.equal(drafted.status, 'drafted');
            if (drafted.status !== 'drafted')
                return;
            await strict_1.default.rejects((0, customization_fixture_js_1.listEquipment)(runtime), semantic_query_gateway_js_1.NoSuchRegisteredQueryError, 'a drafted change is not served');
            await strict_1.default.rejects(opened.service.activate(drafted.patchId), /CUSTOMIZE_NOT_APPROVED|no current approval/u);
            const approved = await opened.service.approve(drafted.patchId);
            strict_1.default.equal(approved.renderedDiff, drafted.renderedDiff);
            const preparation = await pool.query(`SELECT preparation.canonical_diff_digest,
                    preparation.rendered_diff_evidence_digest,
                    preparation.transition_plan_digest
               FROM platform.release_approvals AS approval
               JOIN platform.release_activation_preparations AS preparation
                 ON preparation.preparation_id = approval.preparation_id
              WHERE approval.activation_attempt_id = $1`, [approved.activationAttemptId]);
            strict_1.default.equal(preparation.rows[0].canonical_diff_digest.toString('hex'), drafted.canonicalDiffDigest, 'the approval binds the canonical diff the approver was shown');
            strict_1.default.equal(preparation.rows[0].rendered_diff_evidence_digest.toString('hex'), (0, index_js_1.renderedDiffDigest)(approved.renderedDiff), 'the approval binds the plain-language text the approver read');
            strict_1.default.notEqual(preparation.rows[0].transition_plan_digest, null);
            const activated = await opened.service.activate(drafted.patchId);
            strict_1.default.equal(activated.status, 'activated');
            strict_1.default.equal(activated.releaseId, drafted.releaseId);
            // A second process opening the same database -- the agent
            // terminal -- serves the live customization too and moves nothing.
            const fenceBefore = await (0, customization_fixture_js_1.pointerFence)(pool, runtime.identity.tenantId);
            const terminal = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, liveTenant);
            try {
                strict_1.default.equal(terminal.releaseRoot, drafted.releaseRoot);
            }
            finally {
                await terminal.close();
            }
            strict_1.default.equal(await (0, customization_fixture_js_1.pointerFence)(pool, runtime.identity.tenantId), fenceBefore, 'opening another runtime does not switch the active release');
            // The SAME runtime, never restarted, now serves Equipment.
            const recordId = (0, node_crypto_1.randomUUID)();
            const created = await (0, customization_fixture_js_1.createEquipment)(runtime, recordId);
            strict_1.default.equal(created.outcome, 'succeeded');
            strict_1.default.deepEqual((await (0, customization_fixture_js_1.listEquipment)(runtime)).records.map((record) => record.recordId), [recordId]);
            const rolledBack = await opened.service.rollback();
            strict_1.default.equal(rolledBack.status, 'rolledBack');
            strict_1.default.equal(rolledBack.releaseId, firstPartyRelease);
            await strict_1.default.rejects((0, customization_fixture_js_1.listEquipment)(runtime), semantic_query_gateway_js_1.NoSuchRegisteredQueryError, 'a rolled-back change is hidden');
            await strict_1.default.rejects(opened.service.rollback(), /nothing|no customization/u);
            await opened.service.approve(drafted.patchId);
            await opened.service.activate(drafted.patchId);
            strict_1.default.deepEqual((await (0, customization_fixture_js_1.listEquipment)(runtime)).records.map((record) => record.recordId), [recordId], 're-activation shows the rows kept through the rollback');
            // Review F5: base -> A -> B, then roll back twice. The first goes
            // to A (the change B was built on, not whatever the last swap came
            // from). The second is refused by the reverse-transition policy,
            // which reverses only the activation that made the current release
            // live -- here B's rollback (filed).
            const choice = await opened.service.draft({
                enumField: customization_fixture_js_1.EQUIPMENT.status,
                kind: 'addChoice',
                option: 'Lost',
            }, 'declarativeEditor');
            strict_1.default.equal(choice.status, 'drafted');
            if (choice.status !== 'drafted')
                return;
            await opened.service.approve(choice.patchId);
            await opened.service.activate(choice.patchId);
            const back = await opened.service.rollback();
            strict_1.default.equal(back.releaseId, drafted.releaseId);
            await strict_1.default.rejects(opened.service.rollback(), /CUSTOMIZE_ROLLBACK_NOT_REVERSIBLE|rolling back past it is not supported/u);
            strict_1.default.deepEqual((await (0, customization_fixture_js_1.listEquipment)(runtime)).records.map((record) => record.recordId), [recordId]);
            await runtime.close();
            runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, liveTenant);
            strict_1.default.equal(runtime.releaseRoot, drafted.releaseRoot, 'a restart serves the live customization');
            strict_1.default.deepEqual((await (0, customization_fixture_js_1.listEquipment)(runtime)).records.map((record) => record.recordId), [recordId]);
        }
        finally {
            await opened.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
(0, node_test_1.default)('company-owned tenant record mutations follow the stored owner', { timeout: 600_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('custom-company', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'custom-company',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        try {
            const type = 'custom_review';
            const field = `northstar.app:field.${type}_name`;
            const ordinaryField = `northstar.app:field.${type}_external_legal_entity_id`;
            const draft = await opened.service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addRecordType',
                        label: 'Review',
                        companyOwnership: 'entityOwned',
                        fields: [
                            { label: 'Name', type: 'text' },
                            { label: 'External legal entity ID', type: 'text' },
                        ],
                    },
                    {
                        kind: 'declareLifecycle',
                        entity: `northstar.app:entity.${type}`,
                        initial: 'Pending',
                        states: [{ label: 'Pending' }, { label: 'Passed' }],
                        transitions: [
                            { label: 'Pass', from: 'Pending', to: 'Passed' },
                        ],
                    },
                ],
            }, 'visualBuilder');
            strict_1.default.ok(draft.status === 'drafted', JSON.stringify(draft));
            await opened.service.approve(draft.patchId);
            await opened.service.activate(draft.patchId);
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            const foreignCompany = (0, node_crypto_1.randomUUID)();
            await world.invoke('legal_entity_create', {
                recordId: foreignCompany,
                values: {
                    'northstar.app:field.legal_entity_code': 'REVIEW-B',
                    'northstar.app:field.legal_entity_name': 'Review B',
                    'northstar.app:field.legal_entity_is_default': false,
                    'northstar.app:field.legal_entity_status': 'northstar.app:option.legal_entity_status_active',
                },
            });
            const foreign = (0, node_crypto_1.randomUUID)();
            await world.invoke(`${type}_create`, {
                legalEntityId: foreignCompany,
                recordId: foreign,
                values: { [field]: 'Foreign review' },
            });
            const local = await world.create(type, { name: 'Local review' });
            const buyer = { actor: 'buyer' };
            const { tenantId, environmentId, principalId } = app.runtime.identity;
            const setBuyerCompany = (company) => pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE tenant_id=$1 AND environment_id=$2 AND principal_id=$3 AND revoked_at IS NULL', [tenantId, environmentId, principalId, company]);
            strict_1.default.ok((await setBuyerCompany(agent_world_js_1.COMPANY)).rowCount);
            const foreignInput = { recordId: foreign, expectedRevision: 1 };
            const denied = { name: 'SemanticOperationPolicyDeniedError' };
            const scopedExecution = t.mock.method(module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter.prototype, 'executeWithRecordCompany', { times: 1 });
            await strict_1.default.rejects(world.invoke(`${type}_update`, {
                ...foreignInput,
                patch: { [ordinaryField]: agent_world_js_1.COMPANY },
            }, buyer), denied);
            await t.test('plain executor requires stored-owner authorization', async () => {
                // Use the exact request the gateway just declined for this buyer.
                const call = scopedExecution.mock.calls[0];
                strict_1.default.ok(call.this instanceof module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter);
                await strict_1.default.rejects(call.this.execute(call.arguments[0]), {
                    code: 'MODULE_RECORD_COMPANY_AUTHORIZATION_REQUIRED',
                });
            });
            for (const effect of ['action_pass', 'archive', 'restore']) {
                await strict_1.default.rejects(world.invoke(`${type}_${effect}`, foreignInput, buyer), denied);
            }
            // A globally granted actor also cannot reassign ownership.
            await strict_1.default.rejects(world.invoke(`${type}_update`, {
                recordId: local.recordId,
                expectedRevision: 1,
                legalEntityId: foreignCompany,
                patch: { [field]: 'Moved review' },
            }), { code: 'MODULE_INPUT_MALFORMED' });
            const idempotencyKey = (0, node_crypto_1.randomUUID)();
            const updateLocal = () => world.invoke(`${type}_update`, {
                recordId: local.recordId,
                expectedRevision: 1,
                patch: { [field]: 'Edited review' },
            }, { ...buyer, idempotencyKey });
            const updated = await updateLocal();
            strict_1.default.equal(updated.readBack?.revision, 2);
            strict_1.default.deepEqual((await updateLocal()).trust, updated.trust);
            for (const [index, effect] of [
                'action_pass',
                'archive',
                'restore',
            ].entries()) {
                const result = await world.invoke(`${type}_${effect}`, {
                    recordId: local.recordId,
                    expectedRevision: index + 2,
                }, buyer);
                strict_1.default.equal(result.readBack?.revision, index + 3);
            }
            await setBuyerCompany(foreignCompany);
            await strict_1.default.rejects(updateLocal(), denied, 'a replay also requires the stored company grant');
            // Revision one is still current after every refused foreign write.
            strict_1.default.equal((await world.invoke(`${type}_update`, {
                ...foreignInput,
                patch: { [field]: 'Manager edit' },
            })).readBack?.revision, 2);
        }
        finally {
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
