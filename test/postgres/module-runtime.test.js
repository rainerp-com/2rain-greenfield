"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-275 (estimate 102 s)
const empty_application_definition_js_1 = require("../../apps/web/scripts/empty-application-definition.js");
const verified_fixture_release_js_1 = require("../helpers/verified-fixture-release.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_crypto_1 = require("node:crypto");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const protocol_js_1 = require("../../packages/compiler/src/protocol.js");
const builder_js_1 = require("../../packages/domain/src/app/builder.js");
const index_js_3 = require("../../packages/domain/src/inventory/index.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const module_storage_materializer_js_1 = require("../../packages/postgres-provider/src/module-storage-materializer.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const record_writer_transaction_js_1 = require("../../packages/postgres-provider/src/record-writer-transaction.js");
const record_import_rehearsal_js_1 = require("../../packages/postgres-provider/src/record-import-rehearsal.js");
const postgres_trust_service_js_1 = require("../../packages/postgres-provider/src/trust/postgres-trust-service.js");
const trusted_actor_envelope_js_1 = require("../../packages/postgres-provider/src/trust/trusted-actor-envelope.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const index_js_4 = require("../../packages/runtime/src/list-behavior/index.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const v3_definition_js_1 = require("../compiler/v3-definition.js");
const definitions_js_1 = require("../fixtures/g2/module-conformance/definitions.js");
const assert_composed_inventory_js_1 = require("../helpers/assert-composed-inventory.js");
const postgres_js_1 = require("../helpers/postgres.js");
const migrations = (0, node_path_1.resolve)('db/migrations');
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
const localeProbeChild = process.env.PR1_LOCALE_PROBE_CHILD === '1';
const tenantA = 'a1000000-0000-4000-8000-000000000001';
const environmentA = 'a2000000-0000-4000-8000-000000000002';
const principalA = 'a3000000-0000-4000-8000-000000000003';
const principalASecond = 'a3000000-0000-4000-8000-000000000004';
const tenantB = 'b1000000-0000-4000-8000-000000000001';
const environmentB = 'b2000000-0000-4000-8000-000000000002';
const principalB = 'b3000000-0000-4000-8000-000000000003';
const localeOrderingFieldIds = Object.freeze({
    digit: `${definitions_js_1.FIXTURE_IDS.namespace}:field.a0`,
    punctuation: `${definitions_js_1.FIXTURE_IDS.namespace}:field.a_a`,
});
const inventoryScopeProbeIds = Object.freeze({
    itemParameter: `${builder_js_1.APPLICATION_NAMESPACE}:parameter.scope_probe_item`,
    locationParameter: `${builder_js_1.APPLICATION_NAMESPACE}:parameter.scope_probe_location`,
    query: `${builder_js_1.APPLICATION_NAMESPACE}:query.inventory_movement_scope_probe_sum`,
    selection: `${builder_js_1.APPLICATION_NAMESPACE}:selection.inventory_movement_scope_probe_sum`,
});
(0, node_test_1.default)('aggregate verification requires the exact typed omission refusal', async () => {
    const parameterizedQuery = {
        parameters: [{ parameterId: v3_definition_js_1.V3_AGGREGATE_IDS.stockParameter }],
        queryId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery,
    };
    let aggregateCalls = 0;
    const refusal = await (0, release_verification_service_js_1.executeAggregateVerificationProbe)(parameterizedQuery, async () => {
        aggregateCalls += 1;
        throw new semantic_query_gateway_js_1.MalformedSemanticQueryRequestError('aggregate query arguments do not match the declared parameters');
    });
    strict_1.default.deepEqual(refusal, {
        code: 'MALFORMED_SEMANTIC_QUERY_REQUEST',
        kind: 'aggregateParameterOmissionRefusal',
        queryId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery,
        reason: 'aggregate query arguments do not match the declared parameters',
        schemaVersion: 'northstar.release-verification-aggregate-probe/v1',
    });
    strict_1.default.equal(aggregateCalls, 1);
    const scopedRefusal = await (0, release_verification_service_js_1.executeAggregateVerificationProbe)({
        ...parameterizedQuery,
        legalEntityScope: {
            cardinality: 'exactlyOne',
            kind: 'queryLegalEntityScope',
            operand: {
                kind: 'queryParameterReference',
                parameterId: v3_definition_js_1.V3_AGGREGATE_IDS.stockParameter,
                schemaVersion: 'v4',
            },
            schemaVersion: 'v4',
        },
    }, async () => {
        throw new semantic_query_gateway_js_1.MalformedLegalEntityScopeArgumentError(v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery, 'selection-omitted');
    });
    strict_1.default.deepEqual(scopedRefusal, {
        code: 'SEMANTIC_QUERY_LEGAL_ENTITY_SCOPE_INVALID',
        kind: 'aggregateParameterOmissionRefusal',
        queryId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery,
        reason: 'selection-omitted',
        schemaVersion: 'northstar.release-verification-aggregate-probe/v1',
    });
    await strict_1.default.rejects((0, release_verification_service_js_1.executeAggregateVerificationProbe)(parameterizedQuery, async () => ({})), (error) => {
        strict_1.default.ok(error instanceof release_verification_service_js_1.ReleaseVerificationIntegrityError);
        strict_1.default.equal(error.code, 'VERIFICATION_AGGREGATE_PARAMETER_OMISSION_NOT_REFUSED');
        return true;
    });
    const wrongReason = new semantic_query_gateway_js_1.MalformedSemanticQueryRequestError('aggregate query arguments must be an object');
    await strict_1.default.rejects((0, release_verification_service_js_1.executeAggregateVerificationProbe)(parameterizedQuery, async () => {
        throw wrongReason;
    }), (error) => error === wrongReason);
});
(0, node_test_1.default)('accepted pre-PR-2 semantic metadata fails closed before module DML', () => {
    const compiled = mustCompile(moduleInput((0, definitions_js_1.ordinaryModuleV1)()));
    const storage = compiledProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const withoutArchiveBehavior = structuredClone(storage);
    delete withoutArchiveBehavior.relations[0].archiveBehavior;
    strict_1.default.throws(() => (0, module_runtime_interpreter_js_1.assertModuleSemanticStorageContract)(withoutArchiveBehavior), (error) => assertModuleError(error, 'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED', storage.relations[0].relationId));
    const withoutFieldContract = structuredClone(storage);
    delete withoutFieldContract.entities[0].columns[0].fieldContract;
    strict_1.default.throws(() => (0, module_runtime_interpreter_js_1.assertModuleSemanticStorageContract)(withoutFieldContract), (error) => {
        strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
        strict_1.default.equal(error.code, 'MODULE_SEMANTIC_CONTRACT_UNSUPPORTED');
        return true;
    });
});
(0, node_test_1.default)('release verification executes a parameterized aggregate assertion as an omission probe', async () => {
    const assertionId = `${definitions_js_1.FIXTURE_IDS.namespace}:assertion.aggregate_execution`;
    const definition = (0, v3_definition_js_1.v3AggregateModule)();
    definition.assertions.push({
        assertionId,
        evidenceKinds: ['provider'],
        expectedDiagnosticCode: null,
        expectedOutcome: 'succeeds',
        invocation: {
            kind: 'queryInvocation',
            query: {
                kind: 'queryReference',
                schemaVersion: definition.languageVersion,
                targetId: v3_definition_js_1.V3_AGGREGATE_IDS.aggregateQuery,
            },
            schemaVersion: definition.languageVersion,
        },
        kind: 'assertionDefinition',
        schemaVersion: definition.languageVersion,
    });
    const emptyDefinition_ = (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition);
    const empty = mustCompile(moduleInput(emptyDefinition_));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan;
    const aggregateScenario = plan.scenarios.find((scenario) => scenario.kind === 'declaredEvidence' &&
        scenario.assertionId === assertionId);
    strict_1.default.ok(aggregateScenario);
    const tenant = 'e1000000-0000-4000-8000-000000000001';
    const environment = 'e2000000-0000-4000-8000-000000000002';
    const principal = 'e3000000-0000-4000-8000-000000000003';
    await (0, postgres_js_1.withEphemeralPostgres)('module-aggregate-verification', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [
            [tenant, environment, 'aggregate-verification'],
        ]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 3,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = (await contextsFor([['aggregate', tenant, environment, principal]])).aggregate;
            const releases = await persistSequence(runtimePool, context, [
                [empty, emptyDefinition_],
                [compiled, definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[0]);
            await grantExecutorAuthority(pool, [[tenant, principal]]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, context, principal, releases[1]);
            await makePreparedReleaseLive(pool, context, releases[1]);
            const staged = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, async (client) => {
                const result = await client.query(`SELECT verification_evidence_id
                 FROM platform.tenant_releases
                WHERE tenant_id = $1
                  AND environment_id = $2
                  AND release_id = $3`, [tenant, environment, releases[1]]);
                const row = result.rows[0];
                strict_1.default.ok(row);
                return row;
            });
            const resultSet = await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateWithExecutor(context, {
                compiledRelease: compiled,
                evidenceId: staged.verification_evidence_id,
                releaseId: releases[1],
            }, new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer()));
            strict_1.default.equal(resultSet.results.length, plan.scenarios.length);
            strict_1.default.equal(resultSet.results.some((result) => result.scenarioId === aggregateScenario.scenarioId), true);
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
});
(0, node_test_1.default)('release verification leaves an optional self-reference unset and terminates', async () => {
    const observation = await executeSelfRelationVerification(false);
    strict_1.default.equal(observation.resultSet.results.length, observation.plan.scenarios.length, 'every declared scenario must produce an executed result');
    strict_1.default.equal(observation.relationPopulation.explicit, 0, 'verification must not invent the optional relation for any scenario');
    strict_1.default.ok(observation.relationPopulation.unset > 0, 'ordinary arrangements must persist without inventing an optional parent');
});
(0, node_test_1.default)('release verification refuses a required relation cycle by name', async () => {
    await strict_1.default.rejects(executeSelfRelationVerification(true), (error) => {
        strict_1.default.ok(error instanceof release_verification_service_js_1.ReleaseVerificationIntegrityError);
        strict_1.default.equal(error.code, 'VERIFICATION_REQUIRED_RELATION_CYCLE');
        strict_1.default.match(error.message, /required relation arrangement cycle/u);
        return true;
    });
});
(0, node_test_1.default)('release verification gives equal-depth required diamond paths distinct records', async () => {
    const observation = await executeRequiredDiamondVerification();
    strict_1.default.equal(observation.resultSet.results.length, observation.plan.scenarios.length, 'every declared scenario must produce an executed result');
    strict_1.default.ok(observation.parentPairs.length > 0, 'verification must persist at least one complete required diamond');
    for (const pair of observation.parentPairs) {
        strict_1.default.notEqual(pair.leftSharedRecordId, pair.rightSharedRecordId, `diamond root ${pair.rootRecordId} must receive two distinct shared parents`);
    }
});
(0, node_test_1.default)('the press and trust share the host transaction and preserve interactive create results', async () => {
    await withOptionalRestrictRuntime('unset', async (runtime) => {
        const { view, operations, namespace, runtimePool, interpreter } = runtime;
        const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
        const queries = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), interpreter);
        const recordId = (0, node_crypto_1.randomUUID)();
        const input = {
            recordId,
            values: masterValues(namespace, 'Transaction probe'),
        };
        const job = (0, node_crypto_1.randomUUID)();
        const key = (0, record_writer_transaction_js_1.recordWriterRequestKey)('commit', job, 1, 1, 1);
        const rehearsalKey = (0, record_writer_transaction_js_1.recordWriterRequestKey)('rehearsal', job, 1, 1, 1);
        const create = (requestKey = key) => operation(operations, view, 'master_create', input, namespace, requestKey);
        const read = () => query(queries, view, 'master_get', { recordId }, namespace);
        const receiptCount = () => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, async (client) => (await client.query('SELECT invocation_id FROM platform.semantic_operation_receipts WHERE idempotency_key=ANY($1::uuid[])', [[key, rehearsalKey]])).rowCount);
        const rehearsal = await (0, record_writer_transaction_js_1.rehearseRecordWrites)(runtimePool, context, (0, node_crypto_1.randomUUID)(), async () => {
            const result = await create(rehearsalKey);
            strict_1.default.equal(await receiptCount(), 0, 'child receipt escaped its host transaction');
            strict_1.default.equal((await read()).outcome, 'exact', 'read-back missed the uncommitted create');
            return result;
        });
        strict_1.default.equal(rehearsal.readBack?.recordId, recordId);
        strict_1.default.equal((await read()).outcome, 'not-found');
        strict_1.default.equal(await receiptCount(), 0);
        const created = await create();
        strict_1.default.equal(created.outcome, 'succeeded');
        strict_1.default.equal(created.readBack?.recordId, recordId);
        const facts = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, async (client) => (await client.query('SELECT change_document_id AS change_id, domain_event_id AS event_id, invocation_id, outbox_id FROM platform.semantic_operation_receipts WHERE idempotency_key=$1', [key])).rows[0]);
        // Wire order and field names from the interactive writer at eada00ce1.
        // Resolve the generated identities independently from its committed receipt.
        strict_1.default.equal(JSON.stringify(created), JSON.stringify({
            kind: 'semanticOperationResult',
            operationId: namespace + ':operation.master_create',
            outcome: 'succeeded',
            readBack: (await read()).records[0],
            schemaVersion: 'northstar.semantic-operation-result/v1',
            trust: {
                changeDocumentId: facts.change_id,
                domainEventId: facts.event_id,
                invocationId: facts.invocation_id,
                outboxId: facts.outbox_id,
            },
            unsupportedReason: null,
        }));
        const replay = await create();
        strict_1.default.deepEqual(replay, created);
        // A persisted receipt supplies the identical generated IDs on both paths.
        // Compare its complete wire envelope without sorting keys or masking fields.
        const joined = await (0, record_writer_transaction_js_1.commitRecordWrites)(runtimePool, context, (0, node_crypto_1.randomUUID)(), () => create());
        strict_1.default.equal(JSON.stringify(joined), JSON.stringify(replay));
        strict_1.default.equal(await receiptCount(), 1);
    });
});
(0, node_test_1.default)('three CSV creates rehearse through the press, preserve the duplicate field on row two and roll back all rows', async () => {
    await withOptionalRestrictRuntime('unset', async ({ view, namespace, operations, interpreter, runtimePool }) => {
        const number = namespace + ':field.master_number';
        const name = namespace + ':field.master_name';
        const artifact = Buffer.from('Customer Code,Trading Name\r\nC-001,"Apex, West"\r\nc-001,Apex Service\r\nC-003,North Works\r\n');
        const fields = [number, name].map((fieldId, index) => ({
            fieldId,
            label: ['Number', 'Name'][index],
            type: {
                kind: 'textFieldType',
                schemaVersion: 'v1',
                maximumLength: 240,
            },
        }));
        const policy = new AllowPolicy();
        const scope = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(policy, view, [
            (0, node_crypto_1.randomUUID)(),
        ]);
        const queries = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, interpreter);
        const mediation = operationMediationByGateway.get(operations);
        const recordIds = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
        const job = {
            attemptId: (0, node_crypto_1.randomUUID)(),
            jobId: (0, node_crypto_1.randomUUID)(),
            firstRow: 1,
            revision: 1,
            operationId: namespace + ':operation.master_create',
            recordIds,
            artifact,
            fields,
            choices: [number, name],
            provisional: [
                'changeDocumentId',
                'domainEventId',
                'invocationId',
                'outboxId',
            ].map((key) => ['trust', key]),
        };
        const rehearse = (candidate) => (0, record_import_rehearsal_js_1.rehearseScalarRecordRows)(runtimePool, operations, queries, mediation, policy, view, scope, candidate);
        const { rows: results, commitInput } = await rehearse(job);
        strict_1.default.equal(commitInput, null);
        strict_1.default.deepEqual(results.map((result) => [result.row, result.outcome]), [
            [1, 'ok'],
            [2, 'refused'],
            [3, 'ok'],
        ]);
        const second = results[1];
        strict_1.default.ok(second.outcome === 'refused');
        strict_1.default.deepEqual([second.code, second.subjectId, second.column, second.fieldAnchors], ['MODULE_UNIQUE_VIOLATION', number, 1, [number]]);
        const corrected = {
            ...job,
            revision: 2,
            artifact: Buffer.from(artifact.toString().replace('c-001', 'C-002')),
        };
        const accepted = await rehearse({
            ...corrected,
            attemptId: (0, node_crypto_1.randomUUID)(),
        });
        strict_1.default.ok(accepted.commitInput);
        strict_1.default.equal(accepted.commitInput.rowCount, 3);
        strict_1.default.equal(accepted.commitInput.artifactSha256, (0, node_crypto_1.createHash)('sha256').update(corrected.artifact).digest('hex'));
        strict_1.default.deepEqual((await rehearse({ ...corrected, attemptId: (0, node_crypto_1.randomUUID)() })).commitInput, accepted.commitInput);
        for (const recordId of recordIds)
            strict_1.default.equal((await query(queries, view, 'master_get', { recordId }, namespace))
                .outcome, 'not-found');
        const context = (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view);
        const receipts = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, (client) => client.query('SELECT invocation_id FROM platform.semantic_operation_receipts WHERE idempotency_key=ANY($1::uuid[])', [
            [1, 2].flatMap((revision) => recordIds.map((_, index) => (0, record_writer_transaction_js_1.recordWriterRequestKey)('rehearsal', job.jobId, revision, index + 1, 1))),
        ]));
        strict_1.default.equal(receipts.rowCount, 0);
    });
});
(0, node_test_1.default)('an unset optional restrict relation archives, restores, and verifies through the real operation path', async () => {
    await withOptionalRestrictRuntime('unset', async (runtime) => {
        strict_1.default.deepEqual(runtime.foreignKey, {
            deleteAction: 'r',
            deferrable: false,
            updateAction: 'r',
            validated: true,
        });
        await strict_1.default.rejects(operation(runtime.operations, runtime.view, 'master_create', {
            recordId: (0, node_crypto_1.randomUUID)(),
            relations: { [runtime.relationId]: (0, node_crypto_1.randomUUID)() },
            values: masterValues(runtime.namespace, 'Dangling target'),
        }, runtime.namespace), (error) => 
        // G16 fix round: an unknown target is refused by the link's name.
        assertModuleError(error, 'MODULE_RELATION_TARGET_NOT_FOUND', runtime.relationId));
        const recordId = (0, node_crypto_1.randomUUID)();
        const created = await operation(runtime.operations, runtime.view, 'master_create', {
            recordId,
            values: masterValues(runtime.namespace, 'Unset relation'),
        }, runtime.namespace);
        strict_1.default.equal(created.readBack?.recordId, recordId);
        strict_1.default.equal(await runtime.readRelation(recordId), null);
        const archived = await operation(runtime.operations, runtime.view, 'master_archive', { expectedRevision: 1, recordId }, runtime.namespace);
        strict_1.default.equal(archived.readBack?.archived, true);
        const restored = await operation(runtime.operations, runtime.view, 'master_restore', { expectedRevision: 2, recordId }, runtime.namespace);
        strict_1.default.equal(restored.readBack?.archived, false);
        strict_1.default.equal(await runtime.readRelation(recordId), null);
        const recoveryScenario = runtime.plan.scenarios.find((scenario) => scenario.kind === 'declaredEvidence' &&
            scenario.entityId === `${runtime.namespace}:entity.master` &&
            scenario.evidenceKind === 'recovery');
        strict_1.default.ok(recoveryScenario);
        const resultSet = await new release_verification_service_js_1.PostgresReleaseVerificationService(runtime.runtimePool).executeSemanticCandidateWithExecutor(runtime.context, {
            compiledRelease: runtime.compiled,
            evidenceId: runtime.evidenceId,
            releaseId: runtime.releaseId,
        }, runtime.interpreter);
        strict_1.default.equal(resultSet.results.some((result) => result.scenarioId === recoveryScenario.scenarioId), true, 'the generic recovery scenario must execute with the optional relation unset');
    });
});
(0, node_test_1.default)('restore still refuses when an optional restrict relation names an archived target', async () => {
    await withOptionalRestrictRuntime('archived-target', async (runtime) => {
        const targetId = (0, node_crypto_1.randomUUID)();
        await operation(runtime.operations, runtime.view, 'master_create', {
            recordId: targetId,
            values: masterValues(runtime.namespace, 'Archived target'),
        }, runtime.namespace);
        const sourceId = (0, node_crypto_1.randomUUID)();
        await operation(runtime.operations, runtime.view, 'master_create', {
            recordId: sourceId,
            relations: { [runtime.relationId]: targetId },
            values: masterValues(runtime.namespace, 'Archived source'),
        }, runtime.namespace);
        await operation(runtime.operations, runtime.view, 'master_archive', { expectedRevision: 1, recordId: sourceId }, runtime.namespace);
        await operation(runtime.operations, runtime.view, 'master_archive', { expectedRevision: 1, recordId: targetId }, runtime.namespace);
        await strict_1.default.rejects(operation(runtime.operations, runtime.view, 'master_restore', { expectedRevision: 2, recordId: sourceId }, runtime.namespace), (error) => assertModuleError(error, 'MODULE_RELATION_VIOLATION', runtime.relationId));
    });
});
(0, node_test_1.default)('definition-only module is served generically through Q0/O0, trust, RLS, and pinned coexistence', async (context) => {
    const empty = mustCompile(moduleInput((0, empty_application_definition_js_1.emptyApplicationDefinition)((0, definitions_js_1.ordinaryModuleV1)())));
    const v1 = mustCompile(moduleInput((0, definitions_js_1.ordinaryModuleV1)(), (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const v2 = mustCompile(moduleInput((0, definitions_js_1.ordinaryModuleV2)(), (0, index_js_2.expectedActiveReleaseFrom)(v1)));
    const storageV1 = compiledProjectionPayload(v1, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    await (0, postgres_js_1.withEphemeralPostgres)('module-runtime', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [
            [tenantA, environmentA, 'runtime-a'],
            [tenantB, environmentB, 'runtime-b'],
        ]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 4,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_runtime',
        });
        materializerPool.on('error', () => undefined);
        modulePool.on('error', () => undefined);
        try {
            const contexts = await contextsFor([
                ['a', tenantA, environmentA, principalA],
                ['a-second', tenantA, environmentA, principalASecond],
                ['b', tenantB, environmentB, principalB],
            ]);
            const releasesA = await persistSequence(runtimePool, contexts.a, [
                [empty, (0, empty_application_definition_js_1.emptyApplicationDefinition)((0, definitions_js_1.ordinaryModuleV1)())],
                [v1, (0, definitions_js_1.ordinaryModuleV1)()],
                [v2, (0, definitions_js_1.ordinaryModuleV2)()],
                [v1, (0, definitions_js_1.ordinaryModuleV1)()],
            ]);
            const releasesB = await persistSequence(runtimePool, contexts.b, [
                [empty, (0, empty_application_definition_js_1.emptyApplicationDefinition)((0, definitions_js_1.ordinaryModuleV1)())],
                [v1, (0, definitions_js_1.ordinaryModuleV1)()],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenantA, environmentA, releasesA[0]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenantB, environmentB, releasesB[0]);
            await grantExecutorAuthority(pool, [
                [tenantA, principalA],
                [tenantA, principalASecond],
                [tenantB, principalB],
            ]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, contexts.a, principalA, releasesA[1]);
            await prepare(materializer, contexts.a, principalA, releasesA[3]);
            await prepare(materializer, contexts.b, principalB, releasesB[1]);
            await admitCandidate(runtimePool, contexts.a, releasesA[1], v1);
            await admitCandidate(runtimePool, contexts.a, releasesA[3], v1);
            await admitCandidate(runtimePool, contexts.b, releasesB[1], v1);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenantA, environmentA, releasesA[1]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenantB, environmentB, releasesB[1]);
            const policy = new AllowPolicy();
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            const queryGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, interpreter);
            const operationGateway = operationGatewayFor(policy, interpreter);
            const entry = runtimeEntry(runtimePool, {
                a: identity(tenantA, environmentA, principalA),
                'a-second': identity(tenantA, environmentA, principalASecond),
                b: identity(tenantB, environmentB, principalB),
            });
            const viewA1 = await issuedView(entry, 'a');
            const viewASecond = await issuedView(entry, 'a-second');
            const viewB1 = await issuedView(entry, 'b');
            const candidateView = (compiled, releaseId, candidateIdentity) => issuedCandidateView(compiled, releaseId, candidateIdentity, viewA1.pointer, new AllowPolicy());
            const sameReleaseDifferentTenant = await candidateView(v1, releasesA[1], identity(tenantB, environmentA, principalB));
            const sameReleaseDifferentEnvironment = await candidateView(v1, releasesA[1], identity(tenantA, environmentB, principalA));
            const differentReleaseSameContent = await candidateView(v1, releasesA[3], identity(tenantA, environmentA, principalA));
            const sameReleaseDifferentContent = await candidateView(v2, releasesA[1], identity(tenantA, environmentA, principalA));
            const assertDimensionMiss = async (dimension, changedView, changedViewSucceeds) => {
                const observations = [];
                const cacheInterpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer(), [], undefined, (observation) => observations.push(observation));
                const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), cacheInterpreter);
                const invoke = (view) => query(gateway, view, 'master_list', { limit: 20 });
                await invoke(viewA1);
                if (changedViewSucceeds)
                    await invoke(changedView);
                else
                    await strict_1.default.rejects(invoke(changedView));
                const misses = observations.filter((observation) => observation.kind === 'cacheMiss');
                strict_1.default.equal(misses.length, 2);
                const first = misses[0].key;
                const second = misses[1].key;
                for (const key of [
                    'tenantId',
                    'environmentId',
                    'releaseId',
                    'contentHash',
                ]) {
                    if (key === dimension)
                        strict_1.default.notEqual(second[key], first[key]);
                    else
                        strict_1.default.equal(second[key], first[key]);
                }
                strict_1.default.equal(observations.filter((observation) => observation.kind === 'tenantVisibleArtifactsRead').length, 2);
            };
            await context.test('validated pinned storage cache misses for a different tenant', () => assertDimensionMiss('tenantId', sameReleaseDifferentTenant, false));
            await context.test('validated pinned storage cache misses for a different environment', () => assertDimensionMiss('environmentId', sameReleaseDifferentEnvironment, false));
            await context.test('validated pinned storage cache misses for a different release id', () => assertDimensionMiss('releaseId', differentReleaseSameContent, true));
            await context.test('validated pinned storage cache misses for a different content hash', () => assertDimensionMiss('contentHash', sameReleaseDifferentContent, false));
            await context.test('a corrupt first pinned storage load refuses and does not populate the cache', async () => {
                const observed = instrumentPinnedArtifactReads(runtimePool, (result, readCount) => readCount === 1
                    ? {
                        ...result,
                        rows: result.rows.map((row, index) => index === 0
                            ? {
                                ...row,
                                canonical_bytes: Buffer.from('corrupt-first-pinned-artifact-load'),
                            }
                            : row),
                    }
                    : result);
                const observations = [];
                const cacheInterpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(observed.pool, humanActorIssuer(), [], undefined, (observation) => observations.push(observation));
                const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), cacheInterpreter);
                const invoke = () => query(gateway, viewA1, 'master_list', { limit: 20 });
                await strict_1.default.rejects(invoke(), (error) => assertModuleError(error, 'MODULE_ARTIFACT_DIGEST_MISMATCH', null));
                strict_1.default.equal(observed.readCount(), 1);
                strict_1.default.equal(observations.some((observation) => observation.kind === 'cachePopulated'), false);
                await invoke();
                strict_1.default.equal(observed.readCount(), 2);
                strict_1.default.equal(observations.filter((observation) => observation.kind === 'cacheMiss').length, 2);
                await invoke();
                strict_1.default.equal(observed.readCount(), 2, 'the successful retry, not the refused load, populated the cache');
            });
            await context.test('pinned storage cache population follows every validation phase', async () => {
                const observations = [];
                const cacheInterpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer(), [], undefined, (observation) => observations.push(observation));
                const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), cacheInterpreter);
                await query(gateway, viewA1, 'master_list', { limit: 20 });
                strict_1.default.deepEqual(observations.map((observation) => observation.kind), [
                    'cacheMiss',
                    'tenantVisibleArtifactsRead',
                    'artifactHashesVerified',
                    'canonicalArtifactsDecoded',
                    'schemaValidated',
                    'cachePopulated',
                ]);
                await query(gateway, viewA1, 'master_list', { limit: 20 });
                strict_1.default.equal(observations.at(-1)?.kind, 'cacheHit');
            });
            await context.test('concurrent first pinned storage loads coalesce behind validation', async () => {
                let releaseRead;
                let reportReadStarted;
                let reportCoalesced;
                let reportSecondRead;
                const readReleased = new Promise((resolve) => {
                    releaseRead = resolve;
                });
                const readStarted = new Promise((resolve) => {
                    reportReadStarted = resolve;
                });
                const coalesced = new Promise((resolve) => {
                    reportCoalesced = resolve;
                });
                const secondRead = new Promise((resolve) => {
                    reportSecondRead = resolve;
                });
                const observed = instrumentPinnedArtifactReads(runtimePool, async (result, readCount) => {
                    if (readCount === 1) {
                        reportReadStarted();
                        await readReleased;
                    }
                    else
                        reportSecondRead();
                    return result;
                });
                const observations = [];
                const cacheInterpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(observed.pool, humanActorIssuer(), [], undefined, (observation) => {
                    observations.push(observation);
                    if (observation.kind === 'cacheCoalesced')
                        reportCoalesced();
                });
                const gateway = new semantic_query_gateway_js_1.SemanticQueryGateway(new AllowPolicy(), cacheInterpreter);
                const invoke = () => query(gateway, viewA1, 'master_list', { limit: 20 });
                let firstSettled = false;
                let secondSettled = false;
                const first = invoke().finally(() => {
                    firstSettled = true;
                });
                await readStarted;
                const second = invoke().finally(() => {
                    secondSettled = true;
                });
                const firstConcurrencyEvent = await Promise.race([
                    coalesced.then(() => 'coalesced'),
                    secondRead.then(() => 'secondRead'),
                ]);
                const settledBeforeRelease = { firstSettled, secondSettled };
                const populatedBeforeRelease = observations.some((observation) => observation.kind === 'cachePopulated');
                releaseRead();
                await Promise.all([first, second]);
                strict_1.default.deepEqual(settledBeforeRelease, {
                    firstSettled: false,
                    secondSettled: false,
                });
                strict_1.default.equal(populatedBeforeRelease, false);
                strict_1.default.equal(firstConcurrencyEvent, 'coalesced');
                strict_1.default.equal(observed.readCount(), 1);
                strict_1.default.deepEqual(observations.map((observation) => observation.kind), [
                    'cacheMiss',
                    'cacheCoalesced',
                    'tenantVisibleArtifactsRead',
                    'artifactHashesVerified',
                    'canonicalArtifactsDecoded',
                    'schemaValidated',
                    'cachePopulated',
                ]);
            });
            await assertRoleBridge(pool);
            const soloId = (0, node_crypto_1.randomUUID)();
            const acmeOneId = (0, node_crypto_1.randomUUID)();
            const acmeTwoId = (0, node_crypto_1.randomUUID)();
            const tenantBId = (0, node_crypto_1.randomUUID)();
            const soloKey = (0, node_crypto_1.randomUUID)();
            const soloInput = {
                recordId: soloId,
                values: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Solo',
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber]: 'A-001',
                },
            };
            const created = await operation(operationGateway, viewA1, 'master_create', soloInput, definitions_js_1.FIXTURE_IDS.namespace, soloKey);
            strict_1.default.equal(created.outcome, 'succeeded');
            strict_1.default.equal(created.readBack?.recordId, soloId);
            strict_1.default.deepEqual(created.readBack?.values, {
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Solo',
            });
            strict_1.default.ok(created.trust);
            await assertLinkedTrustFacts(pool, created, tenantA, environmentA);
            const retryFactsBefore = await trustFactCount(pool, tenantA, environmentA);
            const firstAttempt = await operation(operationGateway, viewA1, 'master_create', soloInput, definitions_js_1.FIXTURE_IDS.namespace, soloKey);
            strict_1.default.deepEqual(firstAttempt, created);
            strict_1.default.equal(await trustFactCount(pool, tenantA, environmentA), retryFactsBefore);
            const retryPersistence = await pool.query(`SELECT
             (SELECT count(*)
                FROM north_star_module.${storageV1.entities[0].physicalTableName}
               WHERE record_id = $1::uuid) AS business_rows,
             (SELECT deduplication_key
                FROM platform.trust_outbox
               WHERE outbox_id = $2) AS deduplication_key,
             (SELECT count(*)
                FROM platform.semantic_operation_receipts
               WHERE idempotency_key = $3) AS receipts`, [soloId, firstAttempt.trust.outboxId, soloKey]);
            strict_1.default.deepEqual(retryPersistence.rows[0], {
                business_rows: '1',
                deduplication_key: `${principalA}:${viewA1.release.contentHash}:${viewA1.release.releaseId}:${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create:${soloKey}`,
                receipts: '1',
            });
            await strict_1.default.rejects(operation(operationGateway, viewA1, 'master_create', {
                ...soloInput,
                values: {
                    ...soloInput.values,
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Different retry input',
                },
            }, definitions_js_1.FIXTURE_IDS.namespace, soloKey), assertIdempotencyConflict);
            strict_1.default.equal(await moduleRecordCount(pool, storageV1, soloId), 1);
            await strict_1.default.rejects(operation(operationGateway, viewASecond, 'master_create', soloInput, definitions_js_1.FIXTURE_IDS.namespace, soloKey), assertIdempotencyConflict);
            strict_1.default.equal(await moduleRecordCount(pool, storageV1, soloId), 1);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenantA, environmentA, releasesA[3]);
            const activatedReleaseView = await issuedView(entry, 'a');
            strict_1.default.notEqual(activatedReleaseView.release.releaseId, viewA1.release.releaseId);
            strict_1.default.equal(activatedReleaseView.release.contentHash, viewA1.release.contentHash);
            const activationFactsBefore = await trustFactCount(pool, tenantA, environmentA);
            const activationReplay = await operation(operationGateway, activatedReleaseView, 'master_create', soloInput, definitions_js_1.FIXTURE_IDS.namespace, soloKey);
            strict_1.default.deepEqual(activationReplay, created);
            strict_1.default.equal(await trustFactCount(pool, tenantA, environmentA), activationFactsBefore);
            strict_1.default.equal(await moduleRecordCount(pool, storageV1, soloId), 1);
            const activatedReleaseRecordId = (0, node_crypto_1.randomUUID)();
            const activatedReleaseKey = (0, node_crypto_1.randomUUID)();
            const activatedReleaseResult = await operation(operationGateway, activatedReleaseView, 'master_create', {
                recordId: activatedReleaseRecordId,
                values: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Activated release scope',
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber]: 'A-RELEASE',
                },
            }, definitions_js_1.FIXTURE_IDS.namespace, activatedReleaseKey);
            const activatedReleaseOutbox = await pool.query(`SELECT deduplication_key
             FROM platform.trust_outbox
            WHERE outbox_id = $1`, [activatedReleaseResult.trust.outboxId]);
            strict_1.default.equal(activatedReleaseOutbox.rows[0]?.deduplication_key, `${principalA}:${activatedReleaseView.release.contentHash}:${activatedReleaseView.release.releaseId}:${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create:${activatedReleaseKey}`);
            await operation(operationGateway, activatedReleaseView, 'master_archive', { expectedRevision: 1, recordId: activatedReleaseRecordId });
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenantA, environmentA, releasesA[1]);
            const reactivatedViewA1 = await issuedView(entry, 'a');
            const concurrentRecordId = (0, node_crypto_1.randomUUID)();
            const concurrentKey = (0, node_crypto_1.randomUUID)();
            const concurrentInput = {
                recordId: concurrentRecordId,
                values: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Concurrent retry',
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber]: 'A-CONCURRENT',
                },
            };
            const concurrentResults = await executeConcurrentRetryBehindBarrier(pool, operationGateway, reactivatedViewA1, concurrentInput, concurrentKey);
            strict_1.default.deepEqual(concurrentResults[1], concurrentResults[0]);
            const concurrentPersistence = await pool.query(`SELECT
             (SELECT count(*)
                FROM north_star_module.${storageV1.entities[0].physicalTableName}
               WHERE record_id = $1) AS business_rows,
             (SELECT count(*)
                FROM platform.trust_business_change_documents
               WHERE record_id = $1::text) AS business_changes,
             (SELECT count(*)
                FROM platform.semantic_operation_receipts
               WHERE tenant_id = $2
                 AND environment_id = $3
                 AND action_id = $4
                 AND idempotency_key = $5) AS receipts`, [
                concurrentRecordId,
                tenantA,
                environmentA,
                `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`,
                concurrentKey,
            ]);
            strict_1.default.deepEqual(concurrentPersistence.rows[0], {
                business_changes: '1',
                business_rows: '1',
                receipts: '1',
            });
            for (const [recordId, number] of [
                [acmeOneId, 'A-002'],
                [acmeTwoId, 'A-003'],
            ]) {
                await operation(operationGateway, reactivatedViewA1, 'master_create', {
                    recordId,
                    values: {
                        [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Acme',
                        [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber]: number,
                    },
                });
            }
            await operation(operationGateway, viewB1, 'master_create', {
                recordId: tenantBId,
                values: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Tenant B',
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber]: 'B-001',
                },
            }, definitions_js_1.FIXTURE_IDS.namespace, soloKey);
            await assertReceiptTenantIsolation(runtimePool, contexts.a, contexts.b, soloKey);
            const get = await query(queryGateway, viewA1, 'master_get', {
                recordId: soloId,
            });
            strict_1.default.equal(get.outcome, 'exact');
            strict_1.default.deepEqual(get.records[0]?.values, {
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Solo',
            });
            assertNoPhysicalDetails(get);
            const list = await query(queryGateway, viewA1, 'master_list', {
                limit: 20,
            });
            strict_1.default.equal(list.outcome, 'exact');
            strict_1.default.equal(list.records.length, 4);
            strict_1.default.equal(list.records.some((record) => record.recordId === tenantBId), false);
            const search = await query(queryGateway, viewA1, 'master_search', {
                text: 'acm',
            });
            strict_1.default.equal(search.outcome, 'exact');
            strict_1.default.equal(search.records.length, 2);
            const unusableQueryProjection = runtimeProjection(v1, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query);
            const unusableQueryPayload = structuredClone(unusableQueryProjection.payload);
            const unusableSearch = unusableQueryPayload.queries.find((candidate) => candidate.queryId ===
                `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_search`);
            strict_1.default.ok(unusableSearch?.selections[0]);
            unusableSearch.selections = [
                {
                    ...unusableSearch.selections[0],
                    fieldId: definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes,
                },
            ];
            const unusableSearchView = await issuedCandidateView(v1, releasesA[1], identity(tenantA, environmentA, principalA), viewA1.pointer, new AllowPolicy(), Object.freeze({
                ...unusableQueryProjection,
                payload: unusableQueryPayload,
            }));
            await strict_1.default.rejects(query(queryGateway, unusableSearchView, 'master_search', {
                text: 'acm',
            }), (error) => assertModuleError(error, 'MODULE_SEARCH_CAPABILITY_UNAVAILABLE', `${definitions_js_1.FIXTURE_IDS.namespace}:query.master_search`), 'a registered search with zero usable lowered columns must refuse by name instead of returning a plausible empty result');
            strict_1.default.equal((await query(queryGateway, viewA1, 'master_resolve', {
                text: 'a-001',
            })).outcome, 'exact');
            const advisorySingle = await query(queryGateway, viewA1, 'master_resolve', { text: 'Solo' });
            strict_1.default.equal(advisorySingle.outcome, 'ambiguous');
            strict_1.default.equal(advisorySingle.records.length, 1);
            const advisoryMultiple = await query(queryGateway, viewA1, 'master_resolve', { text: 'Acme' });
            strict_1.default.equal(advisoryMultiple.outcome, 'ambiguous');
            strict_1.default.equal(advisoryMultiple.records.length, 2);
            strict_1.default.equal((await query(queryGateway, viewA1, 'master_resolve', {
                text: 'Missing',
            })).outcome, 'not-found');
            strict_1.default.equal((await query(queryGateway, viewA1, 'master_resolve', {
                text: 'B-001',
            })).outcome, 'not-found');
            const updated = await operation(operationGateway, reactivatedViewA1, 'master_update', {
                expectedRevision: 1,
                patch: { [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Solo Updated' },
                recordId: soloId,
            });
            strict_1.default.equal(updated.readBack?.revision, 2);
            const archived = await operation(operationGateway, reactivatedViewA1, 'master_archive', { expectedRevision: 2, recordId: soloId });
            strict_1.default.equal(archived.readBack?.archived, true);
            strict_1.default.equal((await query(queryGateway, viewA1, 'master_get', {
                recordId: soloId,
            })).outcome, 'not-found');
            strict_1.default.equal((await query(queryGateway, viewA1, 'master_get', {
                includeArchived: true,
                recordId: soloId,
            })).outcome, 'exact');
            const restored = await operation(operationGateway, reactivatedViewA1, 'master_restore', { expectedRevision: 3, recordId: soloId });
            strict_1.default.equal(restored.readBack?.archived, false);
            const childId = (0, node_crypto_1.randomUUID)();
            const childCreated = await operation(operationGateway, reactivatedViewA1, 'master_role_create', {
                recordId: childId,
                relations: {
                    [`${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_parent`]: soloId,
                },
                values: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.childRole]: definitions_js_1.FIXTURE_IDS.optionIds.owner,
                },
            });
            strict_1.default.equal(childCreated.readBack?.revision, 1);
            strict_1.default.equal((await operation(operationGateway, reactivatedViewA1, 'master_role_update', {
                expectedRevision: 1,
                patch: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.childRole]: definitions_js_1.FIXTURE_IDS.optionIds.buyer,
                },
                recordId: childId,
            })).readBack?.revision, 2);
            strict_1.default.equal((await operation(operationGateway, reactivatedViewA1, 'master_role_archive', {
                expectedRevision: 2,
                recordId: childId,
            })).readBack?.archived, true);
            strict_1.default.equal((await operation(operationGateway, reactivatedViewA1, 'master_role_restore', {
                expectedRevision: 3,
                recordId: childId,
            })).readBack?.revision, 4);
            const factsBefore = await trustFactCount(pool, tenantA, environmentA);
            await strict_1.default.rejects(operation(operationGateway, reactivatedViewA1, 'master_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {
                    [`${definitions_js_1.FIXTURE_IDS.namespace}:relation.master_role_parent`]: tenantBId,
                },
                values: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.childRole]: definitions_js_1.FIXTURE_IDS.optionIds.owner,
                },
            }), (error) => {
                strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
                strict_1.default.equal(error.code, 'MODULE_RELATION_TARGET_NOT_FOUND');
                strict_1.default.equal(error.message, 'relation target was not found');
                return true;
            });
            strict_1.default.equal(await trustFactCount(pool, tenantA, environmentA), factsBefore + 1);
            const failedInvocation = await pool.query(`SELECT channel, outcome, count(*) AS count
             FROM platform.trust_action_invocations
            WHERE tenant_id = $1
              AND environment_id = $2
              AND failure_code = 'MODULE_RELATION_TARGET_NOT_FOUND'
            GROUP BY channel, outcome`, [tenantA, environmentA]);
            strict_1.default.deepEqual(failedInvocation.rows, [
                { channel: 'API', count: '1', outcome: 'FAILED' },
            ]);
            const deniedGateway = operationGatewayFor(new DenyPolicy(), interpreter);
            await strict_1.default.rejects(operation(deniedGateway, reactivatedViewA1, 'master_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Denied',
                    [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber]: 'A-DENIED',
                },
            }), /current policy denied operation/);
            const deniedInvocation = await pool.query(`SELECT channel, outcome, count(*) AS count
             FROM platform.trust_action_invocations
            WHERE tenant_id = $1
              AND environment_id = $2
              AND failure_code = 'SEMANTIC_OPERATION_POLICY_DENIED'
            GROUP BY channel, outcome`, [tenantA, environmentA]);
            strict_1.default.deepEqual(deniedInvocation.rows, [
                { channel: 'API', count: '1', outcome: 'DENIED' },
            ]);
            await prepare(materializer, contexts.a, principalA, releasesA[2]);
            await admitCandidate(runtimePool, contexts.a, releasesA[2], v2);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenantA, environmentA, releasesA[2]);
            const viewA2 = await issuedView(entry, 'a');
            strict_1.default.notEqual(viewA2.release.contentHash, viewA1.release.contentHash);
            const recompileFactsBefore = await trustFactCount(pool, tenantA, environmentA);
            const recompileReplay = await operation(operationGateway, viewA2, 'master_create', soloInput, definitions_js_1.FIXTURE_IDS.namespace, soloKey);
            strict_1.default.deepEqual(recompileReplay, created);
            strict_1.default.equal(await trustFactCount(pool, tenantA, environmentA), recompileFactsBefore);
            strict_1.default.equal(await moduleRecordCount(pool, storageV1, soloId), 1);
            const v2Update = await operation(operationGateway, viewA2, 'master_update', {
                expectedRevision: 4,
                patch: { [definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes]: 'served by v2' },
                recordId: soloId,
            });
            strict_1.default.equal(v2Update.readBack?.revision, 5);
            strict_1.default.deepEqual(v2Update.readBack?.values, {
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentAmount]: null,
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentLocalTime]: null,
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentName]: 'Solo Updated',
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes]: 'served by v2',
                [definitions_js_1.FIXTURE_IDS.fieldIds.parentUtcInstant]: null,
            });
            const oldPinned = await query(queryGateway, viewA1, 'master_get', {
                recordId: soloId,
            });
            const newPinned = await query(queryGateway, viewA2, 'master_get', {
                recordId: soloId,
            });
            strict_1.default.deepEqual(Object.keys(oldPinned.records[0].values), [
                definitions_js_1.FIXTURE_IDS.fieldIds.parentName,
            ]);
            strict_1.default.deepEqual(Object.keys(newPinned.records[0].values), [
                definitions_js_1.FIXTURE_IDS.fieldIds.parentName,
                definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes,
                definitions_js_1.FIXTURE_IDS.fieldIds.parentLocalTime,
                definitions_js_1.FIXTURE_IDS.fieldIds.parentUtcInstant,
                definitions_js_1.FIXTURE_IDS.fieldIds.parentAmount,
            ]);
            strict_1.default.equal(newPinned.records[0]?.values[definitions_js_1.FIXTURE_IDS.fieldIds.parentNotes], 'served by v2');
            strict_1.default.equal((await query(queryGateway, viewA2, 'master_resolve', {
                text: 'served by v2',
            })).outcome, 'not-found');
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
});
(0, node_test_1.default)('v3 inventory reads require issued legal-entity scope and preserve generic operations', async (t) => {
    const definition = inventoryApplicationDefinition();
    const emptyInventory = (0, empty_application_definition_js_1.emptyApplicationDefinition)((0, definitions_js_1.ordinaryModuleV1)());
    const empty = mustCompile(moduleInput(emptyInventory));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const storage = compiledProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    strict_1.default.equal(storage.schemaVersion, protocol_js_1.STORAGE_TARGET_PAYLOAD_V3_VERSION);
    const periodLock = storage.entities.find((entity) => entity.entityId ===
        applicationInventoryId(index_js_3.INVENTORY_IDS.entityIds.periodLock));
    strict_1.default.ok(periodLock?.periodLock);
    strict_1.default.ok(periodLock.legalEntity?.column);
    const periodLockStorage = periodLock.periodLock;
    const periodLockLegalEntityColumn = periodLock.legalEntity.column;
    const legalEntityMaster = storage.entities.find((entity) => entity.legalEntityMaster !== undefined);
    const item = storage.entities.find((entity) => entity.entityId === `${builder_js_1.APPLICATION_NAMESPACE}:entity.item`);
    const location = storage.entities.find((entity) => entity.entityId === `${builder_js_1.APPLICATION_NAMESPACE}:entity.location`);
    const movement = storage.entities.find((entity) => entity.entityId ===
        applicationInventoryId(index_js_3.INVENTORY_IDS.entityIds.movement));
    const transaction = storage.entities.find((entity) => entity.entityId ===
        applicationInventoryId(index_js_3.INVENTORY_IDS.entityIds.transaction));
    const transactionLine = storage.entities.find((entity) => entity.entityId ===
        applicationInventoryId(index_js_3.INVENTORY_IDS.entityIds.transactionLine));
    strict_1.default.ok(legalEntityMaster?.legalEntityMaster, 'compiled target has no legal-entity master');
    strict_1.default.ok(item, 'compiled target has no Item entity');
    strict_1.default.ok(location, 'compiled target has no Location entity');
    strict_1.default.equal(item.legalEntity, undefined);
    strict_1.default.equal(location.legalEntity, undefined);
    const legalEntityMasterStorage = legalEntityMaster.legalEntityMaster;
    strict_1.default.ok(movement?.legalEntity?.column);
    strict_1.default.ok(transaction?.legalEntity?.column);
    strict_1.default.ok(transactionLine?.legalEntity?.column);
    const transactionLegalEntityColumn = transaction.legalEntity.column;
    const tenant = 'd1000000-0000-4000-8000-000000000001';
    const environment = 'd2000000-0000-4000-8000-000000000002';
    const principal = 'd3000000-0000-4000-8000-000000000003';
    const closedThrough = '2026-07-28T23:59:59.999Z';
    const legalEntityId = (0, node_crypto_1.randomUUID)();
    const secondLegalEntityId = (0, node_crypto_1.randomUUID)();
    await (0, postgres_js_1.withEphemeralPostgres)('module-runtime-inventory-v3', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [[tenant, environment, 'inventory-v3']]);
        for (const [entityId, code, name] of [
            [legalEntityId, 'ENTITY-A', 'Legal entity A'],
            [secondLegalEntityId, 'ENTITY-B', 'Legal entity B'],
        ]) {
            await pool.query(`SELECT platform.provision_inventory_scope(
             $1, $2, $3, $4, $5, $6, $7, $8,
             $9::smallint, $10, $11, $12, $13, $14, $15, $16,
             $17, $18, $19, $20, $21
           )`, [
                tenant,
                environment,
                entityId,
                code,
                name,
                'America/Edmonton',
                '00:00:00',
                compiled.releaseRoot,
                1,
                'reject',
                0,
                'codeOnly',
                'codeOnly',
                'codeOnly',
                'codeOnly',
                'codeOnly',
                null,
                null,
                null,
                null,
                null,
            ]);
        }
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 3,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_runtime',
        });
        materializerPool.on('error', () => undefined);
        modulePool.on('error', () => undefined);
        try {
            const contexts = await contextsFor([
                ['inventory', tenant, environment, principal],
            ]);
            const context = contexts.inventory;
            const releases = await persistSequence(runtimePool, context, [
                [empty, emptyInventory],
                [compiled, definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[0]);
            await grantExecutorAuthority(pool, [[tenant, principal]]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, context, principal, releases[1]);
            await makePreparedReleaseLive(pool, context, releases[1]);
            for (const [entityId, code, name] of [
                [legalEntityId, 'ENTITY-A', 'Legal entity A'],
                [secondLegalEntityId, 'ENTITY-B', 'Legal entity B'],
            ]) {
                await pool.query(`INSERT INTO north_star_module.${legalEntityMaster.physicalTableName} (
               tenant_id,
               environment_id,
               ${legalEntityMaster.recordIdentity.column},
               ${legalEntityMaster.optimisticRevision.column},
               ${legalEntityMasterStorage.fieldColumns.code},
               ${legalEntityMasterStorage.fieldColumns.name},
               ${legalEntityMasterStorage.fieldColumns.status},
               ${legalEntityMasterStorage.fieldColumns.isDefault}
             ) VALUES ($1, $2, $3, 1, $4, $5, $6, false)
             ON CONFLICT (tenant_id, environment_id, ${legalEntityMaster.recordIdentity.column})
             DO NOTHING`, [
                    tenant,
                    environment,
                    entityId,
                    code,
                    name,
                    legalEntityMasterStorage.activeStatusValue,
                ]);
            }
            const provisioned = await pool.query(`SELECT ${periodLockLegalEntityColumn} AS legal_entity_id,
                  ${periodLock.recordIdentity.column} AS record_id,
                  ${periodLock.optimisticRevision.column}::text AS revision,
                  ${periodLockStorage.closedThroughColumn} AS closed_through
             FROM north_star_module.${periodLock.physicalTableName}
            WHERE tenant_id = $1 AND environment_id = $2`, [tenant, environment]);
            strict_1.default.equal(provisioned.rowCount, 2);
            const locksByLegalEntity = new Map();
            for (const row of provisioned.rows) {
                locksByLegalEntity.set(row.legal_entity_id, (locksByLegalEntity.get(row.legal_entity_id) ?? 0) + 1);
                strict_1.default.equal(row.record_id, row.legal_entity_id);
                strict_1.default.equal(row.revision, '1');
                strict_1.default.equal(row.closed_through, null);
            }
            strict_1.default.deepEqual(locksByLegalEntity, new Map([
                [legalEntityId, 1],
                [secondLegalEntityId, 1],
            ]));
            strict_1.default.equal(new Set(provisioned.rows.map((row) => row.record_id)).size, 2);
            const recordId = legalEntityId;
            const policy = new AllowPolicy();
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            const queryGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, interpreter);
            const gateway = operationGatewayFor(policy, interpreter);
            const activePointer = await pool.query(`SELECT pointer_id, fence::text
             FROM platform.active_release_pointers
            WHERE tenant_id = $1 AND environment_id = $2`, [tenant, environment]);
            strict_1.default.ok(activePointer.rows[0]);
            const view = await issuedCandidateView(compiled, releases[1], identity(tenant, environment, principal), {
                fence: Number(activePointer.rows[0].fence),
                pointerId: activePointer.rows[0].pointer_id,
            }, policy);
            const transactionAId = (0, node_crypto_1.randomUUID)();
            const transactionBId = (0, node_crypto_1.randomUUID)();
            const lineAId = (0, node_crypto_1.randomUUID)();
            const lineBId = (0, node_crypto_1.randomUUID)();
            const movementAId = (0, node_crypto_1.randomUUID)();
            const movementBId = (0, node_crypto_1.randomUUID)();
            const adversarialMovementId = (0, node_crypto_1.randomUUID)();
            const sharedItemId = (0, node_crypto_1.randomUUID)();
            const sharedLocationId = (0, node_crypto_1.randomUUID)();
            const entityAStockIdentity = Object.freeze({
                itemId: sharedItemId,
                locationId: sharedLocationId,
            });
            const entityBStockIdentity = Object.freeze({
                itemId: sharedItemId,
                locationId: sharedLocationId,
            });
            strict_1.default.deepEqual(entityAStockIdentity, entityBStockIdentity);
            await insertTenantSharedTestRecord(pool, item, tenant, environment, sharedItemId);
            await insertTenantSharedTestRecord(pool, location, tenant, environment, sharedLocationId);
            const gatewayCreateRecordId = (0, node_crypto_1.randomUUID)();
            const gatewayCreateInput = inventoryTransactionCreateInput(legalEntityId, gatewayCreateRecordId, 'DIRECT-OPERAND-GATEWAY');
            const createExecution = t.mock.method(interpreter, 'execute', {
                times: 1,
            });
            const gatewayCreated = await operation(gateway, view, 'inventory_transaction_create', gatewayCreateInput, builder_js_1.APPLICATION_NAMESPACE);
            strict_1.default.equal(gatewayCreated.outcome, 'succeeded');
            const gatewayExecution = createExecution.mock.calls[0]?.arguments[0];
            strict_1.default.ok(gatewayExecution);
            // The exact gateway-built request is accepted when handed straight to
            // the public generic executor. This is intentionally NOT a sealed
            // receipt: under the untrusted-operand ruling an internal adapter can
            // construct the same request and the provider cannot distinguish it.
            const directReplay = await interpreter.execute(Object.freeze({ ...gatewayExecution }));
            strict_1.default.equal(directReplay.outcome, 'succeeded');
            strict_1.default.deepEqual(directReplay.trust, gatewayCreated.trust);
            // A fresh direct request proves that success above is not merely the
            // idempotency receipt. Only record/idempotency identity changes to
            // avoid a primary-key collision; the legal-entity operand and business
            // values are the same, and the request never crosses the gateway.
            const directCreateRecordId = (0, node_crypto_1.randomUUID)();
            const directInput = inventoryTransactionCreateInput(legalEntityId, directCreateRecordId, 'DIRECT-OPERAND-EXECUTOR');
            const directCreated = await interpreter.execute(Object.freeze({
                ...gatewayExecution,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                input: directInput,
                inputDigest: digestTestOperationInput(directInput),
            }));
            strict_1.default.equal(directCreated.outcome, 'succeeded');
            const directlyPersisted = await pool.query(`SELECT ${transaction.recordIdentity.column}::text AS record_id,
                  ${transactionLegalEntityColumn}::text AS legal_entity_id
             FROM north_star_module.${transaction.physicalTableName}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${transaction.recordIdentity.column} = ANY($3::uuid[])
            ORDER BY ${transaction.recordIdentity.column}`, [tenant, environment, [gatewayCreateRecordId, directCreateRecordId]]);
            strict_1.default.deepEqual(directlyPersisted.rows, [
                {
                    legal_entity_id: legalEntityId,
                    record_id: gatewayCreateRecordId,
                },
                {
                    legal_entity_id: legalEntityId,
                    record_id: directCreateRecordId,
                },
            ].toSorted((left, right) => left.record_id.localeCompare(right.record_id)));
            await insertScopedTestRecord(pool, storage, transaction, tenant, environment, legalEntityId, transactionAId, {
                [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.number)]: 'ENTITY-A-TRANSACTION',
                [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.state)]: `${builder_js_1.APPLICATION_NAMESPACE}:option.inventory_transaction_state_posted`,
            }, {});
            await insertScopedTestRecord(pool, storage, transaction, tenant, environment, secondLegalEntityId, transactionBId, {
                [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.number)]: 'ENTITY-B-SECRET',
                [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.state)]: `${builder_js_1.APPLICATION_NAMESPACE}:option.inventory_transaction_state_posted`,
            }, {});
            await insertScopedTestRecord(pool, storage, transactionLine, tenant, environment, legalEntityId, lineAId, {
                [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transactionLine.itemId)]: entityAStockIdentity.itemId,
            }, { [transaction.entityId]: transactionAId });
            await insertScopedTestRecord(pool, storage, transactionLine, tenant, environment, secondLegalEntityId, lineBId, {
                [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transactionLine.itemId)]: entityBStockIdentity.itemId,
            }, { [transaction.entityId]: transactionBId });
            await insertScopedTestRecord(pool, storage, movement, tenant, environment, legalEntityId, movementAId, movementScopeProbeValues(entityAStockIdentity.itemId, entityAStockIdentity.locationId, '5'), {
                [transaction.entityId]: transactionAId,
                [transactionLine.entityId]: lineAId,
            }, '2026-07-29');
            await insertScopedTestRecord(pool, storage, movement, tenant, environment, secondLegalEntityId, movementBId, movementScopeProbeValues(entityBStockIdentity.itemId, entityBStockIdentity.locationId, '7'), {
                [transaction.entityId]: transactionBId,
                [transactionLine.entityId]: lineBId,
            }, '2026-07-29');
            const scopeA = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(policy, view, [
                legalEntityId,
            ]);
            const scopeB = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(policy, view, [
                secondLegalEntityId,
            ]);
            const consolidatedScope = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(policy, view, [legalEntityId, secondLegalEntityId]);
            await strict_1.default.rejects((0, request_runtime_view_js_1.issueLegalEntityReadScope)(policy, view, []), request_runtime_view_js_1.InvalidLegalEntityReadScopeSelectionError);
            const [allowedFirstId, deniedSecondId] = [
                legalEntityId,
                secondLegalEntityId,
            ].toSorted();
            strict_1.default.ok(allowedFirstId);
            strict_1.default.ok(deniedSecondId);
            const mixedIssuancePolicy = new SelectiveLegalEntityPolicy();
            mixedIssuancePolicy.deny(deniedSecondId);
            await strict_1.default.rejects((0, request_runtime_view_js_1.issueLegalEntityReadScope)(mixedIssuancePolicy, view, [
                deniedSecondId,
                allowedFirstId,
            ]), (error) => error instanceof request_runtime_view_js_1.LegalEntityReadScopePolicyDeniedError &&
                error.legalEntityId === deniedSecondId);
            strict_1.default.deepEqual(mixedIssuancePolicy.legalEntityAuthorizationCalls, [
                allowedFirstId,
                deniedSecondId,
            ]);
            const aggregateArguments = {
                [inventoryScopeProbeIds.itemParameter]: sharedItemId,
                [inventoryScopeProbeIds.locationParameter]: sharedLocationId,
            };
            strict_1.default.equal((await aggregateQuery(queryGateway, view, aggregateArguments, {
                legalEntityReadScope: scopeA,
            })).value.value, '5');
            strict_1.default.equal((await aggregateQuery(queryGateway, view, aggregateArguments, {
                legalEntityReadScope: scopeB,
            })).value.value, '7');
            strict_1.default.equal((await aggregateQuery(queryGateway, view, aggregateArguments, {
                legalEntityReadScope: consolidatedScope,
            })).value.value, '12');
            const memberRecheckPolicy = new SelectiveLegalEntityPolicy();
            const memberRecheckGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(memberRecheckPolicy, interpreter);
            const memberRecheckScope = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(memberRecheckPolicy, view, [deniedSecondId, allowedFirstId]);
            memberRecheckPolicy.resetLegalEntityAuthorizationCalls();
            memberRecheckPolicy.deny(deniedSecondId);
            await strict_1.default.rejects(aggregateQuery(memberRecheckGateway, view, aggregateArguments, {
                legalEntityReadScope: memberRecheckScope,
            }), semantic_query_gateway_js_1.SemanticQueryPolicyDeniedError);
            strict_1.default.deepEqual(memberRecheckPolicy.legalEntityAuthorizationCalls, [
                allowedFirstId,
                deniedSecondId,
            ]);
            const advancedPolicy = new SelectiveLegalEntityPolicy();
            const advancedPolicyGateway = new semantic_query_gateway_js_1.SemanticQueryGateway(advancedPolicy, interpreter);
            const staleScope = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(advancedPolicy, view, [legalEntityId]);
            advancedPolicy.resetLegalEntityAuthorizationCalls();
            advancedPolicy.setPolicyVersion('module-runtime-selective-policy/v2');
            await strict_1.default.rejects(aggregateQuery(advancedPolicyGateway, view, aggregateArguments, {
                legalEntityReadScope: staleScope,
            }), (error) => assertLegalEntityReadScopeIntegrityError(error, movement.entityId, 'issued legal-entity read scope policy is no longer current'));
            strict_1.default.deepEqual(advancedPolicy.legalEntityAuthorizationCalls, [
                legalEntityId,
            ]);
            const unscopedDefect = await pool.query(`SELECT COALESCE(SUM(${requiredStorageColumn(movement, index_js_3.INVENTORY_IDS.fieldIds.movement.quantityDelta).physicalName}), 0) = 12::numeric AS contains_combined_quantity
             FROM north_star_module.${movement.physicalTableName}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${requiredStorageColumn(movement, index_js_3.INVENTORY_IDS.fieldIds.movement.itemId).physicalName} = $3
              AND ${requiredStorageColumn(movement, index_js_3.INVENTORY_IDS.fieldIds.movement.locationId).physicalName} = $4`, [tenant, environment, sharedItemId, sharedLocationId]);
            strict_1.default.equal(unscopedDefect.rows[0]?.contains_combined_quantity, true);
            await strict_1.default.rejects(aggregateQuery(queryGateway, view, aggregateArguments), (error) => assertModuleError(error, 'MODULE_LEGAL_ENTITY_READ_SCOPE_REQUIRED', movement.entityId));
            const nonexistentId = (0, node_crypto_1.randomUUID)();
            const nonexistentScope = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(policy, view, [
                nonexistentId,
            ]);
            await strict_1.default.rejects(aggregateQuery(queryGateway, view, aggregateArguments, {
                legalEntityReadScope: nonexistentScope,
            }), (error) => assertModuleError(error, 'MODULE_LEGAL_ENTITY_READ_SCOPE_NOT_FOUND', nonexistentId));
            const copiedScope = Object.freeze({
                ...scopeA,
                legalEntityIds: Object.freeze([secondLegalEntityId]),
            });
            await strict_1.default.rejects(aggregateQuery(queryGateway, view, aggregateArguments, {
                legalEntityReadScope: copiedScope,
            }), (error) => assertLegalEntityReadScopeIntegrityError(error, movement.entityId, 'legal-entity read scope must be issued for this request runtime view'));
            const otherView = await issuedCandidateView(compiled, releases[1], identity(tenant, environment, principal), {
                fence: Number(activePointer.rows[0].fence),
                pointerId: activePointer.rows[0].pointer_id,
            }, policy);
            const otherViewScope = await (0, request_runtime_view_js_1.issueLegalEntityReadScope)(policy, otherView, [legalEntityId]);
            await strict_1.default.rejects(aggregateQuery(queryGateway, view, aggregateArguments, {
                legalEntityReadScope: otherViewScope,
            }), (error) => assertLegalEntityReadScopeIntegrityError(error, movement.entityId, 'legal-entity read scope must be issued for this request runtime view'));
            await strict_1.default.rejects((0, request_runtime_view_js_1.issueLegalEntityReadScope)(new DenyPolicy(), view, [legalEntityId]), (error) => error instanceof request_runtime_view_js_1.LegalEntityReadScopePolicyDeniedError &&
                error.legalEntityId === legalEntityId);
            const tenantShared = await query(queryGateway, view, 'legal_entity_list', { includeArchived: false, limit: 10 }, builder_js_1.APPLICATION_NAMESPACE);
            strict_1.default.equal(tenantShared.records.length, 2);
            const adversarialClient = await pool.connect();
            try {
                await adversarialClient.query('SET session_replication_role = replica');
                await insertScopedTestRecord(adversarialClient, storage, movement, tenant, environment, legalEntityId, adversarialMovementId, movementScopeProbeValues(sharedItemId, sharedLocationId, '0'), {
                    [transaction.entityId]: transactionBId,
                    [transactionLine.entityId]: lineAId,
                }, '2026-07-29');
            }
            finally {
                await adversarialClient.query('SET session_replication_role = origin');
                adversarialClient.release();
            }
            const movementListQueryId = `${builder_js_1.APPLICATION_NAMESPACE}:query.inventory_movement_list`;
            const queryCatalog = view.projections.query.payload;
            strict_1.default.ok(isImmutableJsonObject(queryCatalog));
            strict_1.default.ok(Array.isArray(queryCatalog.queries));
            const movementListDefinition = queryCatalog.queries.find((candidate) => isImmutableJsonObject(candidate) &&
                candidate.queryId === movementListQueryId);
            strict_1.default.ok(isImmutableJsonObject(movementListDefinition));
            const movementListScope = movementListDefinition.legalEntityScope;
            strict_1.default.ok(isImmutableJsonObject(movementListScope));
            const movementListScopeOperand = movementListScope.operand;
            strict_1.default.ok(isImmutableJsonObject(movementListScopeOperand));
            const movementListScopeParameterId = movementListScopeOperand.parameterId;
            strict_1.default.ok(typeof movementListScopeParameterId === 'string');
            const movementListArguments = {
                [movementListScopeParameterId]: legalEntityId,
                includeArchived: false,
                list: {
                    cursor: null,
                    matchMode: 'substring',
                    pageSize: 10,
                    relationLabels: [
                        {
                            fieldId: applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.number),
                            queryId: `${builder_js_1.APPLICATION_NAMESPACE}:query.inventory_transaction_list`,
                            relationId: applicationInventoryId(index_js_3.INVENTORY_IDS.relationIds.movementTransaction),
                        },
                    ],
                    schemaVersion: index_js_4.SHARED_LIST_QUERY_VERSION,
                    search: '',
                    sort: [],
                },
            };
            await strict_1.default.rejects(query(queryGateway, view, 'inventory_movement_list', movementListArguments, builder_js_1.APPLICATION_NAMESPACE, { legalEntityReadScope: scopeA }), (error) => error instanceof semantic_query_gateway_js_1.MalformedSemanticQueryRequestError &&
                error.code === 'MALFORMED_SEMANTIC_QUERY_REQUEST' &&
                error.message ===
                    'query declares a legal-entity operand and cannot also take an issued scope');
            const joined = await query(queryGateway, view, 'inventory_movement_list', movementListArguments, builder_js_1.APPLICATION_NAMESPACE);
            strict_1.default.equal(joined.records.length, 2);
            const normalJoined = joined.records.find((record) => record.recordId === movementAId);
            const adversarialJoined = joined.records.find((record) => record.recordId === adversarialMovementId);
            const relationId = applicationInventoryId(index_js_3.INVENTORY_IDS.relationIds.movementTransaction);
            strict_1.default.equal(normalJoined?.relationLabels?.[relationId]?.label, 'ENTITY-A-TRANSACTION');
            strict_1.default.equal(normalJoined?.relationLabels?.[relationId]?.recordId, transactionAId);
            strict_1.default.deepEqual(adversarialJoined?.relationLabels?.[relationId], {
                label: null,
                recordId: null,
            });
            strict_1.default.doesNotMatch(JSON.stringify(joined), /ENTITY-B-SECRET/u);
            strict_1.default.doesNotMatch(JSON.stringify(joined), new RegExp(transactionBId, 'u'));
            const result = await operation(gateway, view, 'advance_period_lock', {
                expectedRevision: 1,
                patch: {
                    [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.periodLock.closedThrough)]: closedThrough,
                },
                recordId,
            }, builder_js_1.APPLICATION_NAMESPACE);
            strict_1.default.equal(result.outcome, 'succeeded');
            strict_1.default.equal(result.readBack?.recordId, recordId);
            strict_1.default.equal(result.readBack?.revision, 2);
            strict_1.default.equal(result.readBack?.values[applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.periodLock.closedThrough)], closedThrough);
            strict_1.default.ok(result.trust);
            const persisted = await pool.query(`SELECT ${periodLock.optimisticRevision.column}::text AS revision,
                  ${periodLockStorage.closedThroughColumn} AS closed_through
             FROM north_star_module.${periodLock.physicalTableName}
            WHERE tenant_id = $1 AND environment_id = $2
              AND ${periodLock.recordIdentity.column} = $3`, [tenant, environment, recordId]);
            strict_1.default.equal(persisted.rows[0]?.revision, '2');
            strict_1.default.equal(persisted.rows[0]?.closed_through.toISOString(), closedThrough);
            const updateColumns = await pool.query(`SELECT column_name
             FROM information_schema.column_privileges
            WHERE table_schema = 'north_star_module'
              AND table_name = $1
              AND grantee = 'north_star_module_runtime'
              AND privilege_type = 'UPDATE'
            ORDER BY column_name`, [periodLock.physicalTableName]);
            strict_1.default.deepEqual(updateColumns.rows.map(({ column_name }) => column_name), [
                periodLockStorage.closedThroughColumn,
                periodLock.optimisticRevision.column,
            ].toSorted());
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
});
(0, node_test_1.default)('metamorphic random namespace executes the compiled declared-semantics contract without module code', async () => {
    const suffix = (0, node_crypto_1.randomUUID)().replaceAll('-', '').slice(0, 12);
    const namespace = `northstar.metamorphic${suffix}`;
    const definition = (0, definitions_js_1.ordinaryModuleV2ForNamespace)(namespace);
    const publicName = definition.fields.find((field) => field.fieldId === `${namespace}:field.master_name`);
    strict_1.default.ok(publicName);
    publicName.classification = 'public';
    const empty = mustCompile(moduleInput((0, empty_application_definition_js_1.emptyApplicationDefinition)(definition)));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const tenant = 'c1000000-0000-4000-8000-000000000001';
    const environment = 'c2000000-0000-4000-8000-000000000002';
    const principal = 'c3000000-0000-4000-8000-000000000003';
    await (0, postgres_js_1.withEphemeralPostgres)('module-metamorphic', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [[tenant, environment, 'metamorphic']]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 3,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = (await contextsFor([['m', tenant, environment, principal]])).m;
            const releases = await persistSequence(runtimePool, context, [
                [empty, (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition)],
                [compiled, definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[0]);
            await grantExecutorAuthority(pool, [[tenant, principal]]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, context, principal, releases[1]);
            await admitCandidate(runtimePool, context, releases[1], compiled);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[1]);
            const policy = new AllowPolicy();
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            const operations = operationGatewayFor(policy, interpreter);
            const queries = new semantic_query_gateway_js_1.SemanticQueryGateway(policy, interpreter);
            const entry = runtimeEntry(runtimePool, {
                m: identity(tenant, environment, principal),
            });
            const view = await issuedView(entry, 'm');
            const recordId = (0, node_crypto_1.randomUUID)();
            const result = await operation(operations, view, 'master_create', {
                recordId,
                values: {
                    [`${namespace}:field.master_amount`]: '123.45',
                    [`${namespace}:field.master_name`]: 'Metamorphic',
                    [`${namespace}:field.master_local_time`]: '08:15:30',
                    [`${namespace}:field.master_notes`]: 'never-search-this-secret',
                    [`${namespace}:field.master_number`]: 'M-001',
                    [`${namespace}:field.master_utc_instant`]: '2026-07-24T12:34:56.789Z',
                },
            }, namespace);
            strict_1.default.equal(result.outcome, 'succeeded');
            strict_1.default.ok(result.trust);
            const read = await query(queries, view, 'master_get', { recordId }, namespace);
            strict_1.default.equal(read.outcome, 'exact');
            strict_1.default.equal(read.records[0]?.recordId, recordId);
            assertNoPhysicalDetails(read);
            await assertLinkedTrustFacts(pool, result, tenant, environment);
            const classifiedChanges = await pool.query(`SELECT changes
             FROM platform.trust_business_change_documents
            WHERE change_document_id = $1`, [result.trust.changeDocumentId]);
            const persistedPublicName = classifiedChanges.rows[0]?.changes.find((change) => change.fieldId === `${namespace}.field.master_name`);
            strict_1.default.deepEqual(persistedPublicName, {
                classification: 'PUBLIC',
                fieldId: `${namespace}.field.master_name`,
                newState: {
                    representation: 'VALUE',
                    state: 'VALUE',
                    value: 'Metamorphic',
                },
                oldState: { state: 'ABSENT' },
            });
            strict_1.default.equal((await query(queries, view, 'master_search', { text: 'NEVER-SEARCH-THIS-SECRET' }, namespace)).records.length, 0);
            strict_1.default.equal((await query(queries, view, 'master_search', { text: 'METAMORPHIC' }, namespace)).records.length, 1);
            await strict_1.default.rejects(operation(operations, view, 'master_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [`${namespace}:field.master_name`]: 'Fold duplicate',
                    [`${namespace}:field.master_number`]: 'm-001',
                },
            }, namespace), (error) => assertModuleError(error, 'MODULE_UNIQUE_VIOLATION', `${namespace}:field.master_number`));
            for (const [number, name] of [
                ['Ｍ－１００', 'Fullwidth'],
                ['M-100', 'ASCII'],
            ]) {
                await operation(operations, view, 'master_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [`${namespace}:field.master_name`]: name,
                        [`${namespace}:field.master_number`]: number,
                    },
                }, namespace);
            }
            strict_1.default.equal((await query(queries, view, 'master_resolve', { text: 'M-001' }, namespace)).outcome, 'exact');
            await strict_1.default.rejects(operation(operations, view, 'master_update', {
                expectedRevision: 1,
                patch: {
                    [`${namespace}:field.master_tier`]: `${namespace}:option.not-declared`,
                },
                recordId,
            }, namespace), (error) => assertModuleError(error, 'MODULE_ENUM_VALUE_INVALID', `${namespace}:field.master_tier`));
            strict_1.default.equal((await operation(operations, view, 'master_update', {
                expectedRevision: 1,
                patch: {
                    [`${namespace}:field.master_tier`]: `${namespace}:option.standard`,
                },
                recordId,
            }, namespace)).readBack?.revision, 2);
            for (const [fieldId, invalidValue] of [
                [`${namespace}:field.master_local_time`, '08:15:30.000'],
                [`${namespace}:field.master_utc_instant`, '2026-07-24T12:34:56Z'],
                [`${namespace}:field.master_amount`, '12345'],
            ]) {
                await strict_1.default.rejects(operation(operations, view, 'master_update', {
                    expectedRevision: 2,
                    patch: { [fieldId]: invalidValue },
                    recordId,
                }, namespace), (error) => assertModuleError(error, 'MODULE_FIELD_VALUE_INVALID', fieldId));
            }
            await strict_1.default.rejects(operation(operations, view, 'master_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {
                    [`${namespace}:relation.master_role_parent`]: recordId,
                },
                values: {
                    [`${namespace}:field.master_role_kind`]: `${namespace}:option.not-declared`,
                },
            }, namespace), (error) => assertModuleError(error, 'MODULE_ENUM_VALUE_INVALID', `${namespace}:field.master_role_kind`));
            const childId = (0, node_crypto_1.randomUUID)();
            await operation(operations, view, 'master_role_create', {
                recordId: childId,
                relations: {
                    [`${namespace}:relation.master_role_parent`]: recordId,
                },
                values: {
                    [`${namespace}:field.master_role_kind`]: `${namespace}:option.owner`,
                },
            }, namespace);
            await strict_1.default.rejects(operation(operations, view, 'master_archive', { expectedRevision: 2, recordId }, namespace), (error) => assertModuleError(error, 'MODULE_ARCHIVE_RESTRICTED', `${namespace}:relation.master_role_parent`));
            await operation(operations, view, 'master_role_archive', { expectedRevision: 1, recordId: childId }, namespace);
            await operation(operations, view, 'master_archive', { expectedRevision: 2, recordId }, namespace);
            await strict_1.default.rejects(operation(operations, view, 'master_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                relations: {
                    [`${namespace}:relation.master_role_parent`]: recordId,
                },
                values: {
                    [`${namespace}:field.master_role_kind`]: `${namespace}:option.owner`,
                },
            }, namespace), (error) => assertModuleError(error, 'MODULE_RELATION_VIOLATION', `${namespace}:relation.master_role_parent`));
            await strict_1.default.rejects(operation(operations, view, 'master_role_restore', { expectedRevision: 2, recordId: childId }, namespace), (error) => assertModuleError(error, 'MODULE_RELATION_VIOLATION', `${namespace}:relation.master_role_parent`));
            await operation(operations, view, 'master_restore', { expectedRevision: 3, recordId }, namespace);
            await operation(operations, view, 'master_role_restore', { expectedRevision: 2, recordId: childId }, namespace);
            const verificationPlan = compiledProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan);
            strict_1.default.deepEqual(new Set(verificationPlan.scenarios.map((scenario) => scenario.kind)), new Set([
                'archiveRestrict',
                'declaredEvidence',
                'enumReject',
                'resolverAuthority',
                'searchableExclusion',
                'typedErrorSurface',
                'uniquenessFold',
            ]));
            for (const entityId of [
                `${namespace}:entity.master`,
                `${namespace}:entity.master_role`,
            ]) {
                strict_1.default.deepEqual(verificationPlan.scenarios
                    .filter((scenario) => scenario.kind === 'declaredEvidence' &&
                    scenario.entityId === entityId)
                    .map((scenario) => scenario.evidenceKind)
                    .sort(), [
                    'agent',
                    'migration',
                    'provider',
                    'recovery',
                    'structure',
                    'userInterface',
                ]);
            }
            const verificationBinding = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled);
            const results = await (0, index_js_2.executeVerificationPlan)(verificationPlan, {
                artifactClosureDigest: verificationBinding.artifactClosureDigest,
                providerRunId: 'module-metamorphic',
                releaseRoot: verificationBinding.releaseRoot,
                verificationPlanArtifactRoot: verificationBinding.verificationPlanArtifactRoot,
                verificationPlanSemanticDigest: verificationBinding.verificationPlanSemanticDigest,
            }, async (scenario) => {
                const parent = scenario.entityId === `${namespace}:entity.master`;
                const localEntity = parent ? 'master' : 'master_role';
                const scenarioRecordId = parent ? recordId : childId;
                if (scenario.kind === 'declaredEvidence') {
                    if (scenario.evidenceKind === 'recovery') {
                        const recoveryRecordId = (0, node_crypto_1.randomUUID)();
                        if (parent) {
                            await operation(operations, view, 'master_create', {
                                recordId: recoveryRecordId,
                                values: {
                                    [`${namespace}:field.master_name`]: 'Recovery probe',
                                    [`${namespace}:field.master_number`]: `R-${recoveryRecordId}`,
                                },
                            }, namespace);
                        }
                        else {
                            await operation(operations, view, 'master_role_create', {
                                recordId: recoveryRecordId,
                                relations: {
                                    [`${namespace}:relation.master_role_parent`]: recordId,
                                },
                                values: {
                                    [`${namespace}:field.master_role_kind`]: `${namespace}:option.owner`,
                                },
                            }, namespace);
                        }
                        await operation(operations, view, `${localEntity}_archive`, { expectedRevision: 1, recordId: recoveryRecordId }, namespace);
                        const restored = await operation(operations, view, `${localEntity}_restore`, { expectedRevision: 2, recordId: recoveryRecordId }, namespace);
                        strict_1.default.equal(restored.readBack?.archived, false);
                        return { positiveProbe: restored };
                    }
                    const invocation = scenario.invocation;
                    const result = await query(queries, view, invocation.query.targetId.split(':query.')[1], { recordId: scenarioRecordId }, namespace);
                    strict_1.default.equal(result.outcome, 'exact');
                    return { positiveProbe: result };
                }
                if (scenario.kind === 'searchableExclusion') {
                    const excludedValue = new Map([
                        [`${namespace}:field.master_amount`, '123.45'],
                        [`${namespace}:field.master_notes`, 'NEVER-SEARCH-THIS-SECRET'],
                        [
                            `${namespace}:field.master_tier`,
                            `${namespace}:option.standard`,
                        ],
                        [`${namespace}:field.master_local_time`, '08:15:30'],
                        [
                            `${namespace}:field.master_utc_instant`,
                            '2026-07-24T12:34:56.789Z',
                        ],
                    ]).get(scenario.subjectId);
                    strict_1.default.ok(excludedValue);
                    const excluded = await query(queries, view, `${localEntity}_search`, { text: excludedValue }, namespace);
                    strict_1.default.equal(excluded.records.length, 0);
                    const included = await query(queries, view, 'master_search', { text: 'METAMORPHIC' }, namespace);
                    strict_1.default.equal(included.records.length, 1);
                    return { negativeProbe: excluded, positiveProbe: included };
                }
                if (scenario.kind === 'enumReject') {
                    const current = await query(queries, view, `${localEntity}_get`, { recordId: scenarioRecordId }, namespace);
                    const fieldId = scenario.subjectId;
                    const invalid = await rejectedModuleError(operation(operations, view, `${localEntity}_update`, {
                        expectedRevision: current.records[0].revision,
                        patch: { [fieldId]: `${namespace}:option.not-declared` },
                        recordId: scenarioRecordId,
                    }, namespace), 'MODULE_ENUM_VALUE_INVALID', fieldId);
                    const validValue = parent
                        ? `${namespace}:option.premium`
                        : `${namespace}:option.buyer`;
                    const accepted = await operation(operations, view, `${localEntity}_update`, {
                        expectedRevision: current.records[0].revision,
                        patch: { [fieldId]: validValue },
                        recordId: scenarioRecordId,
                    }, namespace);
                    return { negativeProbe: invalid, positiveProbe: accepted };
                }
                if (scenario.kind === 'resolverAuthority') {
                    const current = await query(queries, view, `${localEntity}_get`, { recordId: scenarioRecordId }, namespace);
                    const text = parent
                        ? 'M-001'
                        : String(current.records[0]?.values[`${namespace}:field.master_role_kind`]);
                    const resolved = await query(queries, view, `${localEntity}_resolve`, { text }, namespace);
                    strict_1.default.equal(resolved.outcome, parent ? 'exact' : 'ambiguous');
                    const missing = await query(queries, view, `${localEntity}_resolve`, { text: `missing-${(0, node_crypto_1.randomUUID)()}` }, namespace);
                    strict_1.default.equal(missing.outcome, 'not-found');
                    return { negativeProbe: missing, positiveProbe: resolved };
                }
                if (scenario.kind === 'typedErrorSurface') {
                    const read = await query(queries, view, `${localEntity}_get`, { recordId: scenarioRecordId }, namespace);
                    const rejected = parent
                        ? await rejectedModuleError(operation(operations, view, 'master_create', {
                            recordId: (0, node_crypto_1.randomUUID)(),
                            values: {
                                [`${namespace}:field.master_name`]: 'Typed duplicate',
                                [`${namespace}:field.master_number`]: 'm-001',
                            },
                        }, namespace), 'MODULE_UNIQUE_VIOLATION', `${namespace}:field.master_number`)
                        : await rejectedModuleError(operation(operations, view, 'master_role_create', {
                            recordId: (0, node_crypto_1.randomUUID)(),
                            relations: {
                                [`${namespace}:relation.master_role_parent`]: (0, node_crypto_1.randomUUID)(),
                            },
                            values: {
                                [`${namespace}:field.master_role_kind`]: `${namespace}:option.owner`,
                            },
                        }, namespace), 'MODULE_RELATION_TARGET_NOT_FOUND', `${namespace}:relation.master_role_parent`);
                    return { negativeProbe: rejected, positiveProbe: read };
                }
                if (scenario.kind === 'archiveRestrict') {
                    const parentId = (0, node_crypto_1.randomUUID)();
                    const dependentId = (0, node_crypto_1.randomUUID)();
                    await operation(operations, view, 'master_create', {
                        recordId: parentId,
                        values: {
                            [`${namespace}:field.master_name`]: 'Restrict parent',
                            [`${namespace}:field.master_number`]: `R-${parentId}`,
                        },
                    }, namespace);
                    await operation(operations, view, 'master_role_create', {
                        recordId: dependentId,
                        relations: {
                            [`${namespace}:relation.master_role_parent`]: parentId,
                        },
                        values: {
                            [`${namespace}:field.master_role_kind`]: `${namespace}:option.owner`,
                        },
                    }, namespace);
                    const rejected = await rejectedModuleError(operation(operations, view, 'master_archive', { expectedRevision: 1, recordId: parentId }, namespace), 'MODULE_ARCHIVE_RESTRICTED', scenario.subjectId);
                    const accepted = await operation(operations, view, 'master_role_archive', { expectedRevision: 1, recordId: dependentId }, namespace);
                    return { negativeProbe: rejected, positiveProbe: accepted };
                }
                const uniqueId = (0, node_crypto_1.randomUUID)();
                const uniqueValue = `V-${uniqueId}`;
                const accepted = await operation(operations, view, 'master_create', {
                    recordId: uniqueId,
                    values: {
                        [`${namespace}:field.master_name`]: 'Fold probe',
                        [`${namespace}:field.master_number`]: uniqueValue,
                    },
                }, namespace);
                const rejected = await rejectedModuleError(operation(operations, view, 'master_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    values: {
                        [`${namespace}:field.master_name`]: 'Fold duplicate',
                        [`${namespace}:field.master_number`]: uniqueValue.toLowerCase(),
                    },
                }, namespace), 'MODULE_UNIQUE_VIOLATION', scenario.subjectId);
                return { negativeProbe: rejected, positiveProbe: accepted };
            });
            strict_1.default.deepEqual((0, index_js_2.validateExecutedVerificationPlan)(verificationPlan, results), { diagnostics: [], status: 'passed' });
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
});
(0, node_test_1.default)('persisted change-document ordering is byte-identical under a non-C locale', async () => {
    const baseline = await runPersistedOrderingProbe('C');
    const nonC = await runPersistedOrderingProbe('sv_SE.UTF-8');
    strict_1.default.equal(nonC.locale, 'sv-SE');
    strict_1.default.deepEqual(nonC.bytes, baseline.bytes);
    const changes = JSON.parse(nonC.bytes.toString('utf8'));
    strict_1.default.deepEqual(changes.map((change) => change.fieldId), [
        'recordLifecycle',
        'northstar.modulefixture.field.a0',
        'northstar.modulefixture.field.a_a',
    ]);
});
class AllowPolicy {
    calls = [];
    async authorize(request) {
        this.calls.push(request);
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'module-runtime-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'module-runtime-policy/v1' };
    }
}
class DenyPolicy {
    async authorize(_request) {
        void _request;
        return {
            decision: 'DENY',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'module-runtime-deny-policy/v1',
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: 'module-runtime-deny-policy/v1' };
    }
}
class SelectiveLegalEntityPolicy {
    legalEntityAuthorizationCalls = [];
    #deniedLegalEntityIds = new Set();
    #policyVersion = 'module-runtime-selective-policy/v1';
    deny(...legalEntityIds) {
        for (const legalEntityId of legalEntityIds) {
            this.#deniedLegalEntityIds.add(legalEntityId);
        }
    }
    resetLegalEntityAuthorizationCalls() {
        this.legalEntityAuthorizationCalls.length = 0;
    }
    setPolicyVersion(policyVersion) {
        this.#policyVersion = policyVersion;
    }
    async authorize(request) {
        const legalEntityId = legalEntityIdFromPolicyInput(request.decisionInput);
        if (legalEntityId) {
            this.legalEntityAuthorizationCalls.push(legalEntityId);
        }
        return {
            decision: legalEntityId && this.#deniedLegalEntityIds.has(legalEntityId)
                ? 'DENY'
                : 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: this.#policyVersion,
        };
    }
    async readCurrentVersion(_subject) {
        void _subject;
        return { policyVersion: this.#policyVersion };
    }
}
function legalEntityIdFromPolicyInput(input) {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
        return null;
    }
    const record = input;
    return record.kind === 'legalEntityReadScopePolicyInput' &&
        typeof record.legalEntityId === 'string'
        ? record.legalEntityId
        : null;
}
function isImmutableJsonObject(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
async function operation(gateway, view, localId, input, namespace = definitions_js_1.FIXTURE_IDS.namespace, idempotencyKey = (0, node_crypto_1.randomUUID)()) {
    const mediation = operationMediationByGateway.get(gateway);
    strict_1.default.ok(mediation);
    const operationId = `${namespace}:operation.${localId}`;
    const confirmationRequired = view.projections.operation.payload.operations.some((candidate) => candidate.operationId === operationId &&
        candidate.confirmation === 'humanRequired');
    return gateway.invoke(view, {
        confirmationGrant: confirmationRequired
            ? mediation.issueConfirmationGrant(view, operationId, input)
            : null,
        idempotencyKey,
        input,
        operationId,
        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
    }, mediation.issueInvocation(view, 'API'));
}
function assertIdempotencyConflict(error) {
    strict_1.default.ok(error instanceof postgres_trust_service_js_1.TrustEvidenceError);
    strict_1.default.equal(error.code, 'SEMANTIC_OPERATION_IDEMPOTENCY_CONFLICT');
    strict_1.default.equal(Object.hasOwn(error, 'mutationResult'), false);
    return true;
}
async function executeConcurrentRetryBehindBarrier(pool, gateway, view, input, idempotencyKey) {
    const operationId = `${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`;
    const lockIdentity = [
        view.tenantId.toLowerCase(),
        view.environmentId.toLowerCase(),
        operationId,
        idempotencyKey.toLowerCase(),
    ].join('\u001f');
    const blocker = await pool.connect();
    let released = false;
    let attempts;
    try {
        await blocker.query('BEGIN');
        await blocker.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [lockIdentity]);
        attempts = [
            operation(gateway, view, 'master_create', input, definitions_js_1.FIXTURE_IDS.namespace, idempotencyKey.toUpperCase()),
            operation(gateway, view, 'master_create', input, definitions_js_1.FIXTURE_IDS.namespace, idempotencyKey),
        ];
        await waitForAdvisoryWaiters(pool, 2);
        await blocker.query('COMMIT');
        released = true;
        return await Promise.all(attempts);
    }
    catch (error) {
        if (!released) {
            await blocker.query('ROLLBACK');
            released = true;
        }
        if (attempts)
            await Promise.allSettled(attempts);
        throw error;
    }
    finally {
        if (!released)
            await blocker.query('ROLLBACK');
        blocker.release();
    }
}
async function waitForAdvisoryWaiters(pool, expected) {
    const deadline = process.hrtime.bigint() + 10000000000n;
    while (process.hrtime.bigint() < deadline) {
        const waiting = await pool.query(`
      SELECT count(*) AS count
        FROM pg_catalog.pg_stat_activity
       WHERE datname = current_database()
         AND wait_event_type = 'Lock'
         AND wait_event = 'advisory'
         AND query LIKE 'SELECT pg_advisory_xact_lock(hashtextextended%'
    `);
        if (Number(waiting.rows[0]?.count ?? 0) >= expected)
            return;
        await new Promise((resolveImmediate) => setImmediate(resolveImmediate));
    }
    throw new Error(`expected ${expected} provider transactions to wait on one advisory lock`);
}
async function assertReceiptTenantIsolation(runtimePool, contextA, contextB, idempotencyKey) {
    const visibleTo = async (context) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, async (client) => {
        const result = await client.query(`SELECT tenant_id
           FROM platform.semantic_operation_receipts
          WHERE action_id = $1
            AND idempotency_key = $2
          ORDER BY tenant_id`, [`${definitions_js_1.FIXTURE_IDS.namespace}:operation.master_create`, idempotencyKey]);
        return result.rows.map(({ tenant_id }) => tenant_id);
    });
    strict_1.default.deepEqual(await visibleTo(contextA), [tenantA]);
    strict_1.default.deepEqual(await visibleTo(contextB), [tenantB]);
}
async function moduleRecordCount(pool, storage, recordId) {
    const result = await pool.query(`SELECT count(*) AS count
       FROM north_star_module.${storage.entities[0].physicalTableName}
      WHERE record_id = $1`, [recordId]);
    return Number(result.rows[0]?.count ?? 0);
}
const operationMediationByGateway = new WeakMap();
function operationGatewayFor(policy, interpreter) {
    const mediation = new semantic_operation_gateway_js_1.SemanticOperationMediationAuthority();
    const gateway = new semantic_operation_gateway_js_1.SemanticOperationGateway(policy, interpreter, mediation);
    operationMediationByGateway.set(gateway, mediation);
    return gateway;
}
function inventoryTransactionCreateInput(legalEntityId, recordId, label) {
    // The server assigns the number (INVENTORY-PARITY); the label names the
    // source instead.
    return Object.freeze({
        legalEntityId,
        recordId,
        relations: Object.freeze({}),
        values: Object.freeze({
            [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.actorId)]: 'direct-operand-control',
            [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.effectiveAt)]: '2026-08-18T12:00:00.000Z',
            [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.recordedAt)]: '2026-08-18T12:00:00.000Z',
            [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.sourceId)]: label.toLowerCase(),
            [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.sourceType)]: 'test',
            [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.state)]: `${builder_js_1.APPLICATION_NAMESPACE}:option.inventory_transaction_state_draft`,
            [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.transaction.type)]: `${builder_js_1.APPLICATION_NAMESPACE}:option.inventory_transaction_type_adjustment`,
        }),
    });
}
function digestTestOperationInput(input) {
    return (0, node_crypto_1.createHash)('sha256').update((0, index_js_1.canonicalize)(input)).digest('hex');
}
function instrumentPinnedArtifactReads(pool, transform) {
    let reads = 0;
    const instrumented = new Proxy(pool, {
        get(target, property, receiver) {
            if (property === 'connect') {
                return async () => {
                    const client = await target.connect();
                    return new Proxy(client, {
                        get(clientTarget, clientProperty, clientReceiver) {
                            if (clientProperty === 'query') {
                                return async (...arguments_) => {
                                    const result = (await Reflect.apply(clientTarget.query, clientTarget, arguments_));
                                    const statement = queryStatement(arguments_[0]);
                                    if (!statement.includes('platform.read_tenant_release_artifacts')) {
                                        return result;
                                    }
                                    reads += 1;
                                    return transform(result, reads);
                                };
                            }
                            const value = Reflect.get(clientTarget, clientProperty, clientReceiver);
                            return typeof value === 'function'
                                ? value.bind(clientTarget)
                                : value;
                        },
                    });
                };
            }
            const value = Reflect.get(target, property, receiver);
            return typeof value === 'function' ? value.bind(target) : value;
        },
    });
    return Object.freeze({ pool: instrumented, readCount: () => reads });
}
function queryStatement(argument) {
    if (typeof argument === 'string')
        return argument;
    if (typeof argument === 'object' &&
        argument !== null &&
        'text' in argument &&
        typeof argument.text === 'string') {
        return argument.text;
    }
    return '';
}
async function query(gateway, view, localId, args, namespace = definitions_js_1.FIXTURE_IDS.namespace, executionContext = Object.freeze({})) {
    return gateway.invoke(view, {
        arguments: args,
        queryId: `${namespace}:query.${localId}`,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    }, executionContext);
}
async function aggregateQuery(gateway, view, args, executionContext = Object.freeze({})) {
    return gateway.invokeAggregate(view, {
        arguments: args,
        queryId: inventoryScopeProbeIds.query,
        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
    }, executionContext);
}
function runtimeEntry(pool, identities) {
    return new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async (request) => {
        const token = request.headers?.authorization;
        return typeof token === 'string' ? (identities[token] ?? null) : null;
    }), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(pool), new AllowPolicy());
}
async function issuedView(entry, token) {
    return entry.run({ headers: { authorization: token } }, async (view) => view);
}
async function issuedCandidateView(compiled, releaseId, candidateIdentity, pointer, policy, queryProjection = runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.query)) {
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => candidateIdentity), {
        async load() {
            return {
                environmentId: candidateIdentity.environmentId,
                pointer,
                projections: {
                    agent: runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.agent),
                    catalog: runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog),
                    operation: runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.operation),
                    query: queryProjection,
                    surface: runtimeProjection(compiled, request_runtime_view_js_1.REQUEST_RUNTIME_PROJECTION_FAMILIES.surface),
                },
                release: { contentHash: compiled.releaseRoot, releaseId },
                tenantId: candidateIdentity.tenantId,
            };
        },
    }, policy);
    return entry.run({}, async (view) => view);
}
function humanActorIssuer() {
    return new trusted_actor_envelope_js_1.TrustedActorEnvelopeIssuer({
        async resolve(context) {
            return {
                approvingHumanId: null,
                delegation: null,
                executionPrincipal: {
                    kind: 'HUMAN',
                    principalId: context.principalId,
                },
                initiatingHumanId: context.principalId,
                subject: null,
            };
        },
    });
}
async function contextsFor(facts) {
    const identities = Object.fromEntries(facts.map(([token, tenantId, environmentId, principalId]) => [
        token,
        identity(tenantId, environmentId, principalId),
    ]));
    const entry = new request_context_js_2.AuthenticatedRequestEntryAdapter(async (request) => {
        const token = request.headers?.authorization;
        return typeof token === 'string' ? (identities[token] ?? null) : null;
    });
    return Object.fromEntries(await Promise.all(facts.map(async ([token]) => [
        token,
        await entry.enter({ headers: { authorization: token } }),
    ])));
}
function identity(tenantId, environmentId, principalId) {
    return { environmentId, principalId, tenantId };
}
async function migrateAndSeed(pool, scopes) {
    const client = await pool.connect();
    try {
        const loaded = await (0, migrations_js_1.loadMigrations)(migrations);
        const result = await (0, migrations_js_1.runMigrations)(client, loaded);
        strict_1.default.equal(result.applied.length, loaded.length);
        strict_1.default.equal(result.verified.length, loaded.length);
        for (const [tenantId, environmentId, slug] of scopes) {
            await client.query('INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)', [tenantId, slug]);
            await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
         VALUES ($1,$2,'production')`, [tenantId, environmentId]);
        }
    }
    finally {
        client.release();
    }
}
async function persistSequence(runtimePool, context, entries) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
    const releases = [];
    for (const [compiled, definition] of entries) {
        const revisionId = minted((0, node_crypto_1.randomUUID)());
        const releaseId = minted((0, node_crypto_1.randomUUID)());
        const bytes = definitionBytes(definition);
        await repository.storeAppPackageRevision(context, revisionCommand(context, revisionId, bytes));
        const staged = await repository.stageTenantReleaseCandidate(context, {
            appPackageRevisionId: revisionId,
            compiledRelease: compiled,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId,
            tenantId: context.tenantId,
        });
        if ((0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan.scenarios.length === 0) {
            await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateAndPersist(context, {
                compiledRelease: compiled,
                evidenceId: staged.verificationEvidenceId,
                releaseId,
            });
            await repository.registerTenantRelease(context, releaseCommand(context, releaseId, revisionId, staged.verificationEvidenceId, compiled));
        }
        releases.push(releaseId);
    }
    return releases;
}
async function admitCandidate(runtimePool, context, releaseId, compiled) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(runtimePool);
    if (await repository.getTenantRelease(context, releaseId))
        return;
    const staged = await (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, context, async (client) => {
        const result = await client.query(`SELECT app_package_revision_id, verification_evidence_id
           FROM platform.tenant_releases
          WHERE tenant_id = $1 AND environment_id = $2 AND release_id = $3`, [context.tenantId, context.environmentId, releaseId]);
        const row = result.rows[0];
        if (!row)
            throw new Error('staged module candidate is missing');
        return row;
    });
    await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateAndPersist(context, {
        compiledRelease: compiled,
        evidenceId: staged.verification_evidence_id,
        releaseId,
    });
    await repository.registerTenantRelease(context, releaseCommand(context, releaseId, staged.app_package_revision_id, staged.verification_evidence_id, compiled));
}
function revisionCommand(context, revisionId, desiredState) {
    const normalizedDefinition = (0, index_js_1.parseNormalizedApplicationPackageJson)(desiredState);
    const digest = (0, index_js_1.canonicalizeAndHash)(normalizedDefinition);
    return {
        canonicalizationProfileVersion: index_js_1.CANONICALIZATION_PROFILE_VERSION,
        contentHash: digest.contentHash,
        createdBy: context.principalId,
        desiredState,
        hashAlgorithm: index_js_1.CONTENT_HASH_ALGORITHM,
        languageVersion: normalizedDefinition.languageVersion,
        normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
        parentRevisionId: null,
        provenance: 'firstParty',
        revisionId,
        schemaVersion: normalizedDefinition.schemaVersion,
        tenantId: context.tenantId,
    };
}
function releaseCommand(context, releaseId, revisionId, verificationEvidenceId, compiledRelease) {
    return {
        appPackageRevisionId: revisionId,
        compiledRelease,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId,
        tenantId: context.tenantId,
        verificationEvidenceId,
    };
}
async function grantExecutorAuthority(pool, subjects) {
    for (const [tenantId, principalId] of subjects) {
        await pool.query('SELECT platform.set_release_executor_authority($1,$2,true,$2,$3)', [tenantId, principalId, (0, node_crypto_1.randomUUID)()]);
    }
}
async function prepare(materializer, context, principalId, releaseId) {
    const result = await materializer.prepare({
        context,
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
        generationId: (0, node_crypto_1.randomUUID)(),
        initiatedBy: principalId,
        preparationId: (0, node_crypto_1.randomUUID)(),
        targetReleaseId: releaseId,
    });
    strict_1.default.equal(result.schemaState, 'APPLIED');
}
async function makePreparedReleaseLive(pool, context, releaseId) {
    // Like the terminal-state fixture, make the prepared candidate live before
    // using the supplied candidate view or verification executor for writes.
    await pool.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER active_release_pointer_exact_swap');
    try {
        const result = await pool.query(`UPDATE platform.active_release_pointers
          SET release_id = $3, fence = fence + 1
        WHERE tenant_id = $1 AND environment_id = $2
        RETURNING fence::text, pointer_id`, [context.tenantId, context.environmentId, releaseId]);
        strict_1.default.equal(result.rowCount, 1);
        const row = result.rows[0];
        return { fence: Number(row.fence), pointerId: row.pointer_id };
    }
    finally {
        await pool.query('ALTER TABLE platform.active_release_pointers ENABLE TRIGGER active_release_pointer_exact_swap');
    }
}
async function assertRoleBridge(pool) {
    const membership = await pool.query(`SELECT membership.admin_option,
            membership.inherit_option,
            membership.set_option
       FROM pg_auth_members AS membership
       JOIN pg_roles AS granted_role ON granted_role.oid = membership.roleid
       JOIN pg_roles AS member_role ON member_role.oid = membership.member
      WHERE granted_role.rolname = 'north_star_module_runtime'
        AND member_role.rolname = 'north_star_runtime'`);
    strict_1.default.deepEqual(membership.rows, [
        { admin_option: false, inherit_option: false, set_option: true },
    ]);
    const forbidden = await pool.query(`SELECT count(*) AS count
       FROM pg_auth_members AS membership
       JOIN pg_roles AS granted_role ON granted_role.oid = membership.roleid
       JOIN pg_roles AS member_role ON member_role.oid = membership.member
      WHERE (granted_role.rolname = 'north_star_runtime'
             AND member_role.rolname = 'north_star_module_runtime')
         OR (granted_role.rolname = 'north_star_module_materializer'
             AND member_role.rolname IN (
               'north_star_runtime', 'north_star_module_runtime'
             ))`);
    strict_1.default.equal(forbidden.rows[0]?.count, '0');
    const trustPrivilege = await pool.query(`SELECT has_table_privilege(
       'north_star_module_runtime',
       'platform.trust_action_invocations',
       'INSERT'
     ) AS can_insert_trust`);
    strict_1.default.equal(trustPrivilege.rows[0]?.can_insert_trust, false);
    const roles = await pool.query(`SELECT rolname, rolsuper, rolbypassrls, rolinherit
       FROM pg_roles
      WHERE rolname IN (
        'north_star_runtime',
        'north_star_module_runtime',
        'north_star_module_materializer'
      )
      ORDER BY rolname`);
    strict_1.default.equal(roles.rows.every((role) => !role.rolsuper && !role.rolbypassrls), true);
    strict_1.default.equal(roles.rows.find((role) => role.rolname === 'north_star_runtime')
        ?.rolinherit, false);
    const ambient = new pg_1.default.Pool({
        ...pool.options,
        max: 1,
        user: 'north_star_runtime',
    });
    try {
        const privilege = await ambient.query(`SELECT has_schema_privilege(
        current_user, 'north_star_module', 'USAGE'
      ) AS module_usage`);
        strict_1.default.equal(privilege.rows[0]?.module_usage, false);
    }
    finally {
        await ambient.end();
    }
}
async function assertLinkedTrustFacts(pool, result, tenantId, environmentId) {
    strict_1.default.ok(result.trust);
    const linked = await pool.query(`SELECT count(*) AS count
       FROM platform.trust_action_invocations AS invocation
       JOIN platform.trust_business_change_documents AS change
         ON change.tenant_id = invocation.tenant_id
        AND change.environment_id = invocation.environment_id
        AND change.invocation_id = invocation.invocation_id
       JOIN platform.trust_domain_events AS event
         ON event.tenant_id = invocation.tenant_id
        AND event.environment_id = invocation.environment_id
        AND event.invocation_id = invocation.invocation_id
       JOIN platform.trust_outbox AS outbox
         ON outbox.tenant_id = invocation.tenant_id
        AND outbox.environment_id = invocation.environment_id
        AND outbox.invocation_id = invocation.invocation_id
      WHERE invocation.tenant_id = $1
        AND invocation.environment_id = $2
        AND invocation.invocation_id = $3
        AND invocation.change_document_id = $4
        AND invocation.domain_event_id = $5
        AND invocation.outbox_id = $6`, [
        tenantId,
        environmentId,
        result.trust.invocationId,
        result.trust.changeDocumentId,
        result.trust.domainEventId,
        result.trust.outboxId,
    ]);
    strict_1.default.equal(linked.rows[0]?.count, '1');
    const redacted = await pool.query(`SELECT changes
       FROM platform.trust_business_change_documents
      WHERE tenant_id = $1
        AND environment_id = $2
        AND change_document_id = $3`, [tenantId, environmentId, result.trust.changeDocumentId]);
    const serializedChanges = JSON.stringify(redacted.rows[0]?.changes);
    strict_1.default.match(serializedChanges, /INTERNAL/);
    strict_1.default.match(serializedChanges, /"representation":"VALUE"/);
    strict_1.default.doesNotMatch(serializedChanges, /SENSITIVE|REDACTED/);
}
async function trustFactCount(pool, tenantId, environmentId) {
    const result = await pool.query(`SELECT count(*) AS count
       FROM platform.trust_action_invocations
      WHERE tenant_id = $1 AND environment_id = $2`, [tenantId, environmentId]);
    return Number(result.rows[0]?.count ?? 0);
}
function assertNoPhysicalDetails(value) {
    const serialized = JSON.stringify(value);
    strict_1.default.doesNotMatch(serialized, /north_star_module|nsm_[ctik]_|storageClass/);
}
async function withOptionalRestrictRuntime(probe, run) {
    const namespace = probe === 'unset' ? 'northstar.restorenull' : 'northstar.restorearchived';
    const definition = selfRelationDefinition(namespace, false, 'restrict');
    const emptyDefinition_ = (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition);
    const empty = mustCompile(moduleInput(emptyDefinition_));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan;
    const relationId = `${namespace}:relation.master_supersedes`;
    const storage = compiledProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const relation = storage.relations.find((candidate) => candidate.relationId === relationId);
    strict_1.default.ok(relation);
    const entity = storage.entities.find((candidate) => candidate.entityId === `${namespace}:entity.master`);
    strict_1.default.ok(entity);
    const tenant = probe === 'unset'
        ? 'e4000000-0000-4000-8000-000000000001'
        : 'f1000000-0000-4000-8000-000000000001';
    const environment = probe === 'unset'
        ? 'e5000000-0000-4000-8000-000000000002'
        : 'f2000000-0000-4000-8000-000000000002';
    const principal = probe === 'unset'
        ? 'e6000000-0000-4000-8000-000000000003'
        : 'f3000000-0000-4000-8000-000000000003';
    await (0, postgres_js_1.withEphemeralPostgres)(probe === 'unset'
        ? 'optional-restrict-null-restore'
        : 'optional-restrict-archived-target', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [[tenant, environment, probe]]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 3,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = (await contextsFor([['restore', tenant, environment, principal]])).restore;
            const releases = await persistSequence(runtimePool, context, [
                [empty, emptyDefinition_],
                [compiled, definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[0]);
            await grantExecutorAuthority(pool, [[tenant, principal]]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, context, principal, releases[1]);
            const pointer = await makePreparedReleaseLive(pool, context, releases[1]);
            const staged = await pool.query(`SELECT verification_evidence_id
             FROM platform.tenant_releases
            WHERE tenant_id = $1
              AND environment_id = $2
              AND release_id = $3`, [tenant, environment, releases[1]]);
            const evidenceId = staged.rows[0]?.verification_evidence_id;
            strict_1.default.ok(evidenceId);
            const foreignKeys = await pool.query(`SELECT constraint_record.confdeltype,
                  constraint_record.condeferrable,
                  constraint_record.confupdtype,
                  constraint_record.convalidated
             FROM pg_constraint AS constraint_record
             JOIN pg_class AS relation_record
               ON relation_record.oid = constraint_record.conrelid
             JOIN pg_namespace AS namespace_record
               ON namespace_record.oid = relation_record.relnamespace
            WHERE namespace_record.nspname = 'north_star_module'
              AND relation_record.relname = $1
              AND constraint_record.conname = $2
              AND constraint_record.contype = 'f'`, [entity.physicalTableName, relation.foreignKey.physicalName]);
            strict_1.default.equal(foreignKeys.rowCount, 1);
            const foreignKey = foreignKeys.rows[0];
            const candidateIdentity = identity(tenant, environment, principal);
            const policy = new AllowPolicy();
            const view = await issuedCandidateView(compiled, releases[1], candidateIdentity, pointer, policy);
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            await run(Object.freeze({
                compiled,
                context,
                evidenceId,
                foreignKey: Object.freeze({
                    deleteAction: foreignKey.confdeltype,
                    deferrable: foreignKey.condeferrable,
                    updateAction: foreignKey.confupdtype,
                    validated: foreignKey.convalidated,
                }),
                interpreter,
                namespace,
                operations: operationGatewayFor(policy, interpreter),
                plan,
                readRelation: async (recordId) => {
                    const result = await pool.query(`SELECT ${quoteTestIdentifier(relation.relationColumn.physicalName)} AS target_id
                   FROM north_star_module.${quoteTestIdentifier(entity.physicalTableName)}
                  WHERE ${quoteTestIdentifier(entity.recordIdentity.column)} = $1`, [recordId]);
                    strict_1.default.equal(result.rowCount, 1);
                    return result.rows[0].target_id;
                },
                relationId,
                releaseId: releases[1],
                runtimePool,
                view,
            }));
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
}
function masterValues(namespace, name) {
    return Object.freeze({
        [`${namespace}:field.master_name`]: name,
        [`${namespace}:field.master_number`]: `R-${(0, node_crypto_1.randomUUID)()}`,
    });
}
async function executeSelfRelationVerification(required) {
    const namespace = required
        ? 'northstar.requiredcycle'
        : 'northstar.optionalcycle';
    const definition = selfRelationDefinition(namespace, required);
    const emptyDefinition_ = (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition);
    const empty = mustCompile(moduleInput(emptyDefinition_));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan;
    const relationId = `${namespace}:relation.master_supersedes`;
    const storage = compiledProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const relation = storage.relations.find((candidate) => candidate.relationId === relationId);
    strict_1.default.ok(relation);
    const entity = storage.entities.find((candidate) => candidate.entityId === `${namespace}:entity.master`);
    strict_1.default.ok(entity);
    const tenant = required
        ? 'd1000000-0000-4000-8000-000000000001'
        : 'c1000000-0000-4000-8000-000000000001';
    const environment = required
        ? 'd2000000-0000-4000-8000-000000000002'
        : 'c2000000-0000-4000-8000-000000000002';
    const principal = required
        ? 'd3000000-0000-4000-8000-000000000003'
        : 'c3000000-0000-4000-8000-000000000003';
    return (0, postgres_js_1.withEphemeralPostgres)(required ? 'verification-required-cycle' : 'verification-optional-cycle', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [
            [tenant, environment, required ? 'required-cycle' : 'optional-cycle'],
        ]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 3,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = (await contextsFor([['cycle', tenant, environment, principal]])).cycle;
            const releases = await persistSequence(runtimePool, context, [
                [empty, emptyDefinition_],
                [compiled, definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[0]);
            await grantExecutorAuthority(pool, [[tenant, principal]]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, context, principal, releases[1]);
            await makePreparedReleaseLive(pool, context, releases[1]);
            const staged = await pool.query(`SELECT verification_evidence_id
             FROM platform.tenant_releases
            WHERE tenant_id = $1
              AND environment_id = $2
              AND release_id = $3`, [tenant, environment, releases[1]]);
            const evidenceId = staged.rows[0]?.verification_evidence_id;
            strict_1.default.ok(evidenceId);
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            const resultSet = await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateWithExecutor(context, {
                compiledRelease: compiled,
                evidenceId,
                releaseId: releases[1],
            }, interpreter);
            const population = await pool.query(`SELECT count(*) FILTER (
                    WHERE ${quoteTestIdentifier(relation.relationColumn.physicalName)} IS NOT NULL
                  )::text AS explicit,
                  count(*) FILTER (
                    WHERE ${quoteTestIdentifier(relation.relationColumn.physicalName)} IS NULL
                  )::text AS unset
             FROM north_star_module.${quoteTestIdentifier(entity.physicalTableName)}`);
            const row = population.rows[0];
            strict_1.default.ok(row);
            return Object.freeze({
                plan,
                relationPopulation: Object.freeze({
                    explicit: Number(row.explicit),
                    unset: Number(row.unset),
                }),
                resultSet,
            });
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
}
async function executeRequiredDiamondVerification() {
    const namespace = 'northstar.requireddiamond';
    const definition = requiredDiamondDefinition(namespace);
    const emptyDefinition_ = (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition);
    const empty = mustCompile(moduleInput(emptyDefinition_));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const plan = (0, release_verification_service_js_1.releaseVerificationBinding)(compiled).plan;
    const storage = compiledProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const entity = (local) => {
        const candidate = storage.entities.find((entry) => entry.entityId === `${namespace}:entity.${local}`);
        strict_1.default.ok(candidate);
        return candidate;
    };
    const relation = (local) => {
        const candidate = storage.relations.find((entry) => entry.relationId === `${namespace}:relation.${local}`);
        strict_1.default.ok(candidate);
        return candidate;
    };
    const shared = entity('master');
    const left = entity('master_role');
    const right = entity('diamond_right');
    const root = entity('diamond_root');
    const leftShared = relation('master_role_parent');
    const rightShared = relation('diamond_right_shared');
    const rootLeft = relation('diamond_root_left');
    const rootRight = relation('diamond_root_right');
    const tenant = 'b1000000-0000-4000-8000-000000000001';
    const environment = 'b2000000-0000-4000-8000-000000000002';
    const principal = 'b3000000-0000-4000-8000-000000000003';
    return (0, postgres_js_1.withEphemeralPostgres)('verification-required-diamond', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [[tenant, environment, 'required-diamond']]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 3,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = (await contextsFor([['diamond', tenant, environment, principal]])).diamond;
            const releases = await persistSequence(runtimePool, context, [
                [empty, emptyDefinition_],
                [compiled, definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[0]);
            await grantExecutorAuthority(pool, [[tenant, principal]]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, context, principal, releases[1]);
            await makePreparedReleaseLive(pool, context, releases[1]);
            const staged = await pool.query(`SELECT verification_evidence_id
             FROM platform.tenant_releases
            WHERE tenant_id = $1
              AND environment_id = $2
              AND release_id = $3`, [tenant, environment, releases[1]]);
            const evidenceId = staged.rows[0]?.verification_evidence_id;
            strict_1.default.ok(evidenceId);
            const resultSet = await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool).executeSemanticCandidateWithExecutor(context, {
                compiledRelease: compiled,
                evidenceId,
                releaseId: releases[1],
            }, new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer()));
            const pairs = await pool.query(`SELECT root.${quoteTestIdentifier(root.recordIdentity.column)} AS root_record_id,
                  left_parent.${quoteTestIdentifier(leftShared.relationColumn.physicalName)} AS left_shared_record_id,
                  right_parent.${quoteTestIdentifier(rightShared.relationColumn.physicalName)} AS right_shared_record_id
             FROM north_star_module.${quoteTestIdentifier(root.physicalTableName)} AS root
             JOIN north_star_module.${quoteTestIdentifier(left.physicalTableName)} AS left_parent
               ON left_parent.tenant_id = root.tenant_id
              AND left_parent.environment_id = root.environment_id
              AND left_parent.${quoteTestIdentifier(left.recordIdentity.column)} =
                  root.${quoteTestIdentifier(rootLeft.relationColumn.physicalName)}
             JOIN north_star_module.${quoteTestIdentifier(right.physicalTableName)} AS right_parent
               ON right_parent.tenant_id = root.tenant_id
              AND right_parent.environment_id = root.environment_id
              AND right_parent.${quoteTestIdentifier(right.recordIdentity.column)} =
                  root.${quoteTestIdentifier(rootRight.relationColumn.physicalName)}
             JOIN north_star_module.${quoteTestIdentifier(shared.physicalTableName)} AS left_shared
               ON left_shared.tenant_id = left_parent.tenant_id
              AND left_shared.environment_id = left_parent.environment_id
              AND left_shared.${quoteTestIdentifier(shared.recordIdentity.column)} =
                  left_parent.${quoteTestIdentifier(leftShared.relationColumn.physicalName)}
             JOIN north_star_module.${quoteTestIdentifier(shared.physicalTableName)} AS right_shared
               ON right_shared.tenant_id = right_parent.tenant_id
              AND right_shared.environment_id = right_parent.environment_id
              AND right_shared.${quoteTestIdentifier(shared.recordIdentity.column)} =
                  right_parent.${quoteTestIdentifier(rightShared.relationColumn.physicalName)}
            ORDER BY root_record_id`);
            return Object.freeze({
                parentPairs: Object.freeze(pairs.rows.map((row) => Object.freeze({
                    leftSharedRecordId: row.left_shared_record_id,
                    rightSharedRecordId: row.right_shared_record_id,
                    rootRecordId: row.root_record_id,
                }))),
                plan,
                resultSet,
            });
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
}
function selfRelationDefinition(namespace, required, archiveBehavior = 'retainReference') {
    const definition = (0, definitions_js_1.ordinaryModuleV1ForNamespace)(namespace);
    const version = definition.languageVersion;
    const entityId = `${namespace}:entity.master`;
    definition.relations.push({
        archiveBehavior,
        cardinality: 'manyToOne',
        foreignKeyActions: {
            onDelete: 'restrict',
            onUpdate: 'restrict',
            schemaVersion: version,
        },
        joinEligibility: 'query',
        kind: 'relationDefinition',
        orderKey: 20,
        ownership: 'reference',
        relationId: `${namespace}:relation.master_supersedes`,
        required,
        schemaVersion: version,
        sourceEntity: {
            kind: 'entityReference',
            schemaVersion: version,
            targetId: entityId,
        },
        targetEntity: {
            kind: 'entityReference',
            schemaVersion: version,
            targetId: entityId,
        },
    });
    return definition;
}
function requiredDiamondDefinition(namespace) {
    const definition = (0, definitions_js_1.ordinaryModuleV1ForNamespace)(namespace);
    cloneFixtureEntityFamily(definition, namespace, 'master_role', 'diamond_right', 30);
    cloneFixtureEntityFamily(definition, namespace, 'master_role', 'diamond_root', 40);
    const version = definition.languageVersion;
    const relation = (local, sourceLocal, targetLocal, orderKey) => ({
        archiveBehavior: 'retainReference',
        cardinality: 'manyToOne',
        foreignKeyActions: {
            onDelete: 'restrict',
            onUpdate: 'restrict',
            schemaVersion: version,
        },
        joinEligibility: 'query',
        kind: 'relationDefinition',
        orderKey,
        ownership: 'reference',
        relationId: `${namespace}:relation.${local}`,
        required: true,
        schemaVersion: version,
        sourceEntity: {
            kind: 'entityReference',
            schemaVersion: version,
            targetId: `${namespace}:entity.${sourceLocal}`,
        },
        targetEntity: {
            kind: 'entityReference',
            schemaVersion: version,
            targetId: `${namespace}:entity.${targetLocal}`,
        },
    });
    definition.relations.push(relation('diamond_right_shared', 'diamond_right', 'master', 20), relation('diamond_root_left', 'diamond_root', 'master_role', 30), relation('diamond_root_right', 'diamond_root', 'diamond_right', 40));
    return definition;
}
function cloneFixtureEntityFamily(definition, namespace, sourceLocal, targetLocal, entityOrderKey) {
    for (const collection of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'storageMappings',
        'surfaces',
    ]) {
        const sourceEntries = definition[collection].filter((entry) => JSON.stringify(entry).includes(sourceLocal));
        for (const source of sourceEntries) {
            const clone = replaceFixtureStrings(source, [
                [sourceLocal, targetLocal],
                [
                    `${namespace}:option.owner`,
                    `${namespace}:option.${targetLocal}_owner`,
                ],
                [
                    `${namespace}:option.buyer`,
                    `${namespace}:option.${targetLocal}_buyer`,
                ],
            ]);
            if (collection === 'entities')
                clone.orderKey = entityOrderKey;
            definition[collection].push(clone);
        }
    }
}
function replaceFixtureStrings(value, replacements) {
    if (typeof value === 'string') {
        return replacements.reduce((result, [source, target]) => result.replaceAll(source, target), value);
    }
    if (Array.isArray(value)) {
        return value.map((entry) => replaceFixtureStrings(entry, replacements));
    }
    if (typeof value === 'object' && value !== null) {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceFixtureStrings(entry, replacements),
        ]));
    }
    return value;
}
function inventoryApplicationDefinition() {
    const application = (0, builder_js_1.composedApplicationDefinition)();
    // As the product mounts it: with stock documents (INVENTORY-PARITY)
    // and a company's reorder rule (CATALOG-EXTRAS).
    const inventory = (0, index_js_3.inventoryModuleDefinition)(builder_js_1.APPLICATION_NAMESPACE, {
        companyReorderRule: true,
        listPricingPolicy: true,
        documentEntry: true,
    });
    for (const collection of [
        'assertions',
        'entities',
        'fields',
        'operations',
        'permissions',
        'queries',
        'relations',
        'stateMachines',
        'storageMappings',
        'surfaces',
    ]) {
        const composed = application[collection];
        (0, assert_composed_inventory_js_1.assertComposedInventoryCollection)(collection, composed, inventory[collection], builder_js_1.APPLICATION_NAMESPACE);
    }
    application.queries.push({
        aggregate: {
            field: applicationReference('fieldReference', index_js_3.INVENTORY_IDS.fieldIds.movement.quantityDelta),
            kind: 'queryAggregateSelection',
            operator: 'sum',
            schemaVersion: nodeVersion,
            selectionId: inventoryScopeProbeIds.selection,
        },
        filter: {
            kind: 'allPredicate',
            schemaVersion: nodeVersion,
            terms: [
                {
                    field: applicationReference('fieldReference', index_js_3.INVENTORY_IDS.fieldIds.movement.itemId),
                    kind: 'fieldComparisonPredicate',
                    operator: 'equals',
                    schemaVersion: nodeVersion,
                    value: {
                        kind: 'queryParameterReference',
                        parameterId: inventoryScopeProbeIds.itemParameter,
                        schemaVersion: nodeVersion,
                    },
                },
                {
                    field: applicationReference('fieldReference', index_js_3.INVENTORY_IDS.fieldIds.movement.locationId),
                    kind: 'fieldComparisonPredicate',
                    operator: 'equals',
                    schemaVersion: nodeVersion,
                    value: {
                        kind: 'queryParameterReference',
                        parameterId: inventoryScopeProbeIds.locationParameter,
                        schemaVersion: nodeVersion,
                    },
                },
            ],
        },
        kind: 'queryDefinition',
        maximumResultCount: 1,
        module: applicationReference('moduleReference', index_js_3.INVENTORY_IDS.moduleId),
        parameters: [
            {
                kind: 'queryParameterDefinition',
                orderKey: 10,
                parameterId: inventoryScopeProbeIds.itemParameter,
                schemaVersion: nodeVersion,
            },
            {
                kind: 'queryParameterDefinition',
                orderKey: 20,
                parameterId: inventoryScopeProbeIds.locationParameter,
                schemaVersion: nodeVersion,
            },
        ],
        permission: applicationReference('permissionReference', `${index_js_3.INVENTORY_IDS.namespace}:permission.inventory_movement_read`),
        queryId: inventoryScopeProbeIds.query,
        queryType: 'aggregate',
        schemaVersion: nodeVersion,
        sourceEntity: applicationReference('entityReference', index_js_3.INVENTORY_IDS.entityIds.movement),
        tier: 'q1',
    });
    const inventoryModule = inventory.modules[0];
    strict_1.default.ok(inventoryModule);
    strict_1.default.equal(application.modules.filter((candidate) => candidate.moduleId === inventoryModule.moduleId).length, 1, 'composed application must contain the inventory module exactly once');
    return application;
}
// Version-from-artifact: nodes spliced into the composed application must
// declare that application's own version, never a literal. Inventory adoption
// moved it to v4, and a pinned 'v3' here mixes node versions.
const nodeVersion = (0, builder_js_1.composedApplicationDefinition)().languageVersion;
function applicationReference(kind, inventoryId) {
    return {
        kind,
        schemaVersion: nodeVersion,
        targetId: applicationInventoryId(inventoryId),
    };
}
function applicationInventoryId(id) {
    strict_1.default.ok(id.startsWith(`${index_js_3.INVENTORY_NAMESPACE}:`));
    return `${builder_js_1.APPLICATION_NAMESPACE}${id.slice(index_js_3.INVENTORY_NAMESPACE.length)}`;
}
function movementScopeProbeValues(itemId, locationId, quantityDelta) {
    return {
        [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.movement.itemId)]: itemId,
        [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.movement.locationId)]: locationId,
        [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.movement.quantityDelta)]: quantityDelta,
        [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.movement.postingRole)]: `${builder_js_1.APPLICATION_NAMESPACE}:option.inventory_posting_role_adjustment`,
        [applicationInventoryId(index_js_3.INVENTORY_IDS.fieldIds.movement.stockDimensionSetVersion)]: `${builder_js_1.APPLICATION_NAMESPACE}:option.stock_dimension_set_version_v1`,
    };
}
function requiredStorageColumn(entity, inventoryFieldId) {
    const column = entity.columns.find((candidate) => candidate.canonicalFieldId === applicationInventoryId(inventoryFieldId));
    strict_1.default.ok(column, `missing storage column for ${inventoryFieldId}`);
    return column;
}
async function insertScopedTestRecord(client, storage, entity, tenantId, environmentId, legalEntityId, recordId, overrides, relationTargetIds, businessPeriod = null) {
    strict_1.default.ok(entity.legalEntity);
    const relationColumns = storage.relations.filter((relation) => relation.sourceEntityId === entity.entityId &&
        relation.relationColumn.origin !== 'field');
    const businessPeriodColumn = entity.factStorage?.businessPeriod.column;
    if (businessPeriodColumn)
        strict_1.default.ok(businessPeriod);
    const columns = [
        'tenant_id',
        'environment_id',
        entity.legalEntity.column,
        ...(businessPeriodColumn ? [businessPeriodColumn] : []),
        entity.recordIdentity.column,
        ...entity.columns.map((column) => column.physicalName),
        ...relationColumns.map((relation) => relation.relationColumn.physicalName),
    ];
    const values = [
        tenantId,
        environmentId,
        legalEntityId,
        ...(businessPeriodColumn ? [businessPeriod] : []),
        recordId,
        ...entity.columns.map((column) => Object.hasOwn(overrides, column.canonicalFieldId)
            ? overrides[column.canonicalFieldId]
            : scopeProbeDefaultValue(column, recordId)),
        ...relationColumns.map((relation) => {
            const targetId = relationTargetIds[relation.targetEntityId];
            strict_1.default.ok(targetId, `missing relation target ${relation.relationId}`);
            return targetId;
        }),
    ];
    await client.query(`INSERT INTO north_star_module.${quoteTestIdentifier(entity.physicalTableName)}
       (${columns.map(quoteTestIdentifier).join(', ')})
     VALUES (${values.map((_, index) => `$${String(index + 1)}`).join(', ')})`, values);
}
async function insertTenantSharedTestRecord(client, entity, tenantId, environmentId, recordId) {
    strict_1.default.equal(entity.legalEntity, undefined);
    const columns = [
        'tenant_id',
        'environment_id',
        entity.recordIdentity.column,
        ...entity.columns.map((column) => column.physicalName),
    ];
    const values = [
        tenantId,
        environmentId,
        recordId,
        ...entity.columns.map((column) => scopeProbeDefaultValue(column, recordId)),
    ];
    await client.query(`INSERT INTO north_star_module.${quoteTestIdentifier(entity.physicalTableName)}
       (${columns.map(quoteTestIdentifier).join(', ')})
     VALUES (${values.map((_, index) => `$${String(index + 1)}`).join(', ')})`, values);
}
function scopeProbeDefaultValue(column, recordId) {
    if (!column.fieldContract.required)
        return null;
    switch (column.fieldContract.fieldKind) {
        case 'booleanFieldType':
            return false;
        case 'dateFieldType':
            return '2026-07-29';
        case 'dateTimeFieldType':
            return '2026-07-29T12:00:00.000Z';
        case 'enumFieldType':
            return (column.fieldContract.enumOptionIds.find((option) => option.endsWith('_active')) ?? column.fieldContract.enumOptionIds[0]);
        case 'exactDecimalFieldType':
        case 'moneyFieldType':
        case 'quantityFieldType':
            return '1';
        case 'integerFieldType':
            return 1;
        case 'textFieldType': {
            const maximumLength = column.fieldContract.bounds.maximumLength ?? 80;
            return `${column.physicalName}-${recordId.slice(0, 8)}`.slice(0, maximumLength);
        }
        case 'timeFieldType':
            return '00:00:00';
    }
}
function quoteTestIdentifier(identifier) {
    strict_1.default.match(identifier, /^[a-z][a-z0-9_]{0,62}$/u);
    return `"${identifier}"`;
}
function definitionBytes(definition) {
    return new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(definition)));
}
function moduleInput(definition, expectedActiveRelease = null) {
    return {
        dependencies: [],
        expectedActiveRelease,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: definitionBytes(definition),
        profile: profileForNormalizedBytes(definitionBytes(definition)),
    };
}
function mustCompile(input) {
    const result = (0, index_js_2.compileApplication)(input);
    if (result.status !== 'compiled') {
        throw new Error(JSON.stringify(result.diagnostics));
    }
    return result;
}
function compiledProjectionPayload(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    const manifestArtifact = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === reference.artifactRoot);
    strict_1.default.ok(manifestArtifact);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const chunk = compiled.bundle.artifacts.find((artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash);
    strict_1.default.ok(chunk);
    return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes));
}
function runtimeProjection(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    return Object.freeze({
        artifactRoot: reference.artifactRoot,
        familyId,
        instanceId: reference.instanceId,
        payload: compiledProjectionPayload(compiled, familyId),
        payloadSchemaVersion: reference.payloadSchemaVersion,
        semanticDigest: reference.semanticDigest,
    });
}
function assertModuleError(error, code, subjectId) {
    strict_1.default.ok(error instanceof module_runtime_interpreter_js_1.ModuleRuntimeInterpreterError);
    strict_1.default.equal(error.code, code);
    strict_1.default.equal(error.subjectId, subjectId);
    assertNoPhysicalDetails({
        code: error.code,
        message: error.message,
        subjectId: error.subjectId,
    });
    return true;
}
function assertLegalEntityReadScopeIntegrityError(error, subjectId, message) {
    strict_1.default.ok(error instanceof request_runtime_view_js_1.LegalEntityReadScopeIntegrityError);
    strict_1.default.equal(error.code, 'LEGAL_ENTITY_READ_SCOPE_INTEGRITY_INVALID');
    strict_1.default.equal(error.subjectId, subjectId);
    strict_1.default.equal(error.message, message);
    return true;
}
async function rejectedModuleError(promise, code, subjectId) {
    try {
        await promise;
    }
    catch (error) {
        assertModuleError(error, code, subjectId);
        return { code, subjectId };
    }
    strict_1.default.fail(`expected ${code}`);
}
async function runPersistedOrderingProbe(locale) {
    const probeEnvironment = { ...process.env };
    delete probeEnvironment.NODE_TEST_CONTEXT;
    const { stdout } = await execFileAsync(process.execPath, [
        '--import',
        'tsx',
        '--test',
        '--test-name-pattern=emits persisted ordering probe bytes',
        (0, node_path_1.resolve)('test/postgres/module-runtime.test.ts'),
    ], {
        cwd: process.cwd(),
        encoding: 'utf8',
        env: {
            ...probeEnvironment,
            LANG: locale,
            LC_ALL: locale,
            PR1_LOCALE_PROBE_CHILD: '1',
        },
        maxBuffer: 2 * 1024 * 1024,
        timeout: 120_000,
    });
    const match = /PR1_LOCALE_PROBE=(\{[^\n]+\})/u.exec(stdout);
    strict_1.default.ok(match?.[1], `locale probe produced no result:\n${stdout}`);
    const result = JSON.parse(match[1]);
    return { bytes: Buffer.from(result.bytes, 'base64'), locale: result.locale };
}
async function persistedLocaleOrderingChanges() {
    const definition = localeOrderingDefinition();
    const empty = mustCompile(moduleInput((0, empty_application_definition_js_1.emptyApplicationDefinition)(definition)));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const tenant = 'd1000000-0000-4000-8000-000000000001';
    const environment = 'd2000000-0000-4000-8000-000000000002';
    const principal = 'd3000000-0000-4000-8000-000000000003';
    return (0, postgres_js_1.withEphemeralPostgres)('module-locale-order', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [[tenant, environment, 'locale-order']]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 3,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = (await contextsFor([['l', tenant, environment, principal]])).l;
            const releases = await persistSequence(runtimePool, context, [
                [empty, (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition)],
                [compiled, definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[0]);
            await grantExecutorAuthority(pool, [[tenant, principal]]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, context, principal, releases[1]);
            await admitCandidate(runtimePool, context, releases[1], compiled);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[1]);
            const policy = new AllowPolicy();
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            const gateway = operationGatewayFor(policy, interpreter);
            const entry = runtimeEntry(runtimePool, {
                l: identity(tenant, environment, principal),
            });
            const view = await issuedView(entry, 'l');
            const result = await operation(gateway, view, 'master_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [localeOrderingFieldIds.punctuation]: 'punctuation',
                    [localeOrderingFieldIds.digit]: 'digit',
                },
            });
            strict_1.default.ok(result.trust);
            const persisted = await pool.query(`SELECT changes::text AS changes
             FROM platform.trust_business_change_documents
            WHERE change_document_id = $1`, [result.trust.changeDocumentId]);
            const changes = persisted.rows[0]?.changes;
            strict_1.default.ok(changes);
            return changes;
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
}
function localeOrderingDefinition() {
    return replaceDefinitionIds((0, definitions_js_1.ordinaryModuleV1)(), new Map([
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentName, localeOrderingFieldIds.punctuation],
        [definitions_js_1.FIXTURE_IDS.fieldIds.parentNumber, localeOrderingFieldIds.digit],
    ]));
}
function replaceDefinitionIds(value, replacements) {
    if (typeof value === 'string')
        return replacements.get(value) ?? value;
    if (Array.isArray(value)) {
        return value.map((entry) => replaceDefinitionIds(entry, replacements));
    }
    if (value !== null && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, entry]) => [
            key,
            replaceDefinitionIds(entry, replacements),
        ]));
    }
    return value;
}
function minted(value) {
    return value;
}
if (localeProbeChild) {
    (0, node_test_1.default)('emits persisted ordering probe bytes', async () => {
        const changes = await persistedLocaleOrderingChanges();
        process.stdout.write(`PR1_LOCALE_PROBE=${JSON.stringify({
            bytes: Buffer.from(changes, 'utf8').toString('base64'),
            locale: Intl.Collator().resolvedOptions().locale,
        })}\n`);
    });
}
/**
 * Version-from-artifact: compile a fixture at the version it declares rather
 * than at whichever version is currently adopted. A pinned profile makes every
 * control here fail the moment adoption moves, for reasons unrelated to what
 * they measure.
 */
function profileForNormalizedBytes(bytes) {
    const declared = JSON.parse(new TextDecoder().decode(bytes));
    return {
        ...index_js_2.MODULE_COMPILER_PROFILE,
        ...(declared.languageVersion === undefined
            ? {}
            : { languageVersion: declared.languageVersion }),
        ...(declared.normalizationProfileVersion === undefined
            ? {}
            : {
                normalizationProfileVersion: declared.normalizationProfileVersion,
            }),
    };
}
// ===========================================================================
// Record transitions (ADR-0050).
//
// A document with a state machine, one `transitionStateEffect` operation, and
// one materialized state field, exercised through the real compiler, the real
// materializer, the real release-verification service, the real gateway and
// the real interpreter against real PostgreSQL.
// ===========================================================================
/**
 * The fixture is authored at v3 and pinned there deliberately, so the
 * transition module re-authors it at the version that materializes state
 * fields. Node-version purity is uniform within a package revision -- a v5
 * node in a v4 package is refused and so is the reverse -- so EVERY
 * `schemaVersion` moves together, which is also the mechanism that makes
 * adoption an application-wide event rather than a per-module choice.
 */
function transitionModuleDefinition(namespace, languageVersion = 'v5') {
    const source = (0, definitions_js_1.ordinaryModuleV1ForNamespace)(namespace);
    // Every node version at once. No fixture identity contains `v3`, so this
    // also carries `northstar.normalization/v3` to its paired profile.
    const definition = replaceFixtureStrings(source, [
        ['v3', languageVersion],
    ]);
    const version = languageVersion;
    const probeReference = (kind, targetId) => ({
        kind,
        schemaVersion: version,
        targetId,
    });
    const entityId = `${namespace}:entity.master`;
    // An ORDINARY authored field, so the vertical can prove that a transition
    // still evaluates its operation precondition against the authoritative prior
    // image. It is deliberately NOT a second state field.
    const approvalFieldId = `${namespace}:field.master_approval`;
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'none',
        entity: probeReference('entityReference', entityId),
        fieldId: approvalFieldId,
        fieldType: {
            kind: 'textFieldType',
            maximumLength: 20,
            schemaVersion: version,
        },
        kind: 'fieldDefinition',
        label: 'Approval',
        orderKey: 30,
        presence: 'required',
        reportable: true,
        schemaVersion: version,
        searchable: false,
    });
    // The state machine. Under the ruling its state field is MATERIALIZED as an
    // ordinary enum field on this entity whose options are these states, so the
    // document has exactly one state.
    const machineId = `${namespace}:machine.master_lifecycle`;
    const draftStateId = `${namespace}:state.master_draft`;
    const releasedStateId = `${namespace}:state.master_released`;
    const transitionId = `${namespace}:transition.master_release`;
    const permissionId = `${namespace}:permission.master_release`;
    definition.stateMachines = [
        {
            entity: probeReference('entityReference', entityId),
            initialState: probeReference('stateReference', draftStateId),
            kind: 'stateMachineDefinition',
            machineId,
            schemaVersion: version,
            states: [
                {
                    kind: 'stateDefinition',
                    label: 'Draft',
                    orderKey: 10,
                    schemaVersion: version,
                    stateId: draftStateId,
                },
                {
                    kind: 'stateDefinition',
                    label: 'Released',
                    orderKey: 20,
                    schemaVersion: version,
                    stateId: releasedStateId,
                },
            ],
            transitions: [
                {
                    fromState: probeReference('stateReference', draftStateId),
                    kind: 'transitionDefinition',
                    label: 'Release master',
                    orderKey: 10,
                    permission: probeReference('permissionReference', permissionId),
                    schemaVersion: version,
                    toState: probeReference('stateReference', releasedStateId),
                    transitionId,
                },
            ],
        },
    ];
    // THE READ PATH -- acceptance criteria, not a follow-up. Materialization
    // puts the state field in `packageRevision.fields`, which is exactly what
    // makes this selection resolve: before the ruling the same selection failed
    // `CANON_QUERY_FIELD_LOCALITY` and `CANON_REFERENCE_UNRESOLVED`, so a
    // released document could be transitioned and then never listed by state.
    const stateFieldId = `${namespace}:derived_state_field.machine.master_lifecycle`;
    const masterQueryIds = new Set(['get', 'list', 'search', 'resolve'].map((queryType) => `${namespace}:query.master_${queryType}`));
    // Below v5 this selection cannot exist -- the field is not in
    // `packageRevision.fields`, so it fails CANON_QUERY_FIELD_LOCALITY and
    // CANON_REFERENCE_UNRESOLVED before any compiler rule is consulted. That is
    // the read-path hole ADR-0050 §6 named, and it is why the v4 control below
    // has to omit the selection to observe the compiler's refusal at all.
    for (const query of languageVersion === 'v5' ? definition.queries : []) {
        if (!masterQueryIds.has(String(query.queryId)))
            continue;
        query.selections.push({
            field: probeReference('fieldReference', stateFieldId),
            kind: 'querySelection',
            orderKey: 30,
            schemaVersion: version,
            selectionId: `${namespace}:selection.master_${String(query.queryType)}_state`,
        });
    }
    definition.permissions.push({
        action: 'transition',
        kind: 'permissionDefinition',
        label: 'master release',
        permissionId,
        resource: probeReference('entityReference', entityId),
        schemaVersion: version,
    });
    definition.operations.push({
        confirmation: 'none',
        effect: {
            kind: 'transitionStateEffect',
            schemaVersion: version,
            transition: probeReference('transitionReference', transitionId),
        },
        kind: 'operationDefinition',
        module: probeReference('moduleReference', `${namespace}:module.master`),
        operationId: `${namespace}:operation.master_release`,
        permission: probeReference('permissionReference', permissionId),
        // The transition still carries an ordinary precondition over an ordinary
        // authored field. It must be evaluated against the persisted image.
        precondition: {
            field: probeReference('fieldReference', approvalFieldId),
            kind: 'fieldComparisonPredicate',
            operator: 'equals',
            schemaVersion: version,
            value: { kind: 'textValue', schemaVersion: version, value: 'approved' },
        },
        readBack: probeReference('queryReference', `${namespace}:query.master_get`),
        schemaVersion: version,
        tier: 'o0',
    });
    return definition;
}
async function withTransitionProbeRuntime(run) {
    const namespace = 'northstar.smtransition';
    const definition = transitionModuleDefinition(namespace);
    const emptyDefinition_ = (0, empty_application_definition_js_1.emptyApplicationDefinition)(definition);
    const empty = mustCompile(moduleInput(emptyDefinition_));
    const compiled = mustCompile(moduleInput(definition, (0, index_js_2.expectedActiveReleaseFrom)(empty)));
    const storage = compiledProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.storageTarget);
    const entity = storage.entities.find((candidate) => candidate.entityId === `${namespace}:entity.master`);
    strict_1.default.ok(entity);
    const approvalFieldId = `${namespace}:field.master_approval`;
    const stateFieldId = `${namespace}:derived_state_field.machine.master_lifecycle`;
    // The ruled shape: ONE state, an ordinary column on the entity.
    const stateColumn = entity.columns.find((column) => column.canonicalFieldId === stateFieldId);
    strict_1.default.ok(stateColumn, "the machine's state field must be an ordinary column");
    const tenant = '5a000000-0000-4000-8000-000000000001';
    const environment = '5b000000-0000-4000-8000-000000000002';
    const principal = '5c000000-0000-4000-8000-000000000003';
    await (0, postgres_js_1.withEphemeralPostgres)('sm-transition-probe', async ({ connection, pool }) => {
        await migrateAndSeed(pool, [[tenant, environment, 'smtransition']]);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 3,
            user: 'north_star_runtime',
        });
        const materializerPool = new pg_1.default.Pool({
            ...connection,
            max: 2,
            user: 'north_star_module_materializer',
        });
        const modulePool = new pg_1.default.Pool({
            ...connection,
            max: 1,
            user: 'north_star_module_runtime',
        });
        try {
            const context = (await contextsFor([['transition', tenant, environment, principal]])).transition;
            const releases = await persistSequence(runtimePool, context, [
                [empty, emptyDefinition_],
                [compiled, definition],
            ]);
            await (0, verified_fixture_release_js_1.activateFixtureRelease)(pool, runtimePool, tenant, environment, releases[0]);
            await grantExecutorAuthority(pool, [[tenant, principal]]);
            const materializer = new module_storage_materializer_js_1.PostgresModuleStorageMaterializer(materializerPool, modulePool);
            await prepare(materializer, context, principal, releases[1]);
            const pointer = await makePreparedReleaseLive(pool, context, releases[1]);
            const candidateIdentity = identity(tenant, environment, principal);
            const policy = new AllowPolicy();
            const view = await issuedCandidateView(compiled, releases[1], candidateIdentity, pointer, policy);
            const interpreter = new module_runtime_interpreter_js_1.PostgresModuleRuntimeInterpreter(runtimePool, humanActorIssuer());
            const staged = await pool.query(`SELECT verification_evidence_id
           FROM platform.tenant_releases
          WHERE tenant_id = $1 AND environment_id = $2 AND release_id = $3`, [tenant, environment, releases[1]]);
            const evidenceId = staged.rows[0]?.verification_evidence_id;
            strict_1.default.ok(evidenceId);
            const verification = await new release_verification_service_js_1.PostgresReleaseVerificationService(runtimePool)
                .executeSemanticCandidateWithExecutor(context, {
                compiledRelease: compiled,
                evidenceId,
                releaseId: releases[1],
            }, interpreter)
                .then((resultSet) => `passed with ${resultSet.results.length} executed results`, (error) => `${error.name}: ${error.message}`);
            strict_1.default.match(verification, /^passed with \d+ executed results$/, `release verification must pass for a transition module, got: ${verification}`);
            await run(Object.freeze({
                approvalFieldId,
                queries: new semantic_query_gateway_js_1.SemanticQueryGateway(policy, interpreter),
                stateFieldId,
                changeDocumentStates: async (recordId) => {
                    const result = await pool.query(`SELECT changes
                 FROM platform.trust_business_change_documents
                WHERE tenant_id = $1
                  AND environment_id = $2
                  AND record_id = $3
                ORDER BY recorded_at`, [tenant, environment, recordId]);
                    const auditKey = stateFieldId.replaceAll(/[^A-Za-z0-9_.-]/g, '.');
                    return result.rows.flatMap((row) => row.changes
                        .filter((change) => change.fieldId === auditKey)
                        .map((change) => ({
                        newState: change.newState?.value ?? change.newState,
                        oldState: change.oldState?.value ?? change.oldState,
                    })));
                },
                namespace,
                operations: operationGatewayFor(policy, interpreter),
                readState: async (recordId) => {
                    const result = await pool.query(`SELECT ${quoteTestIdentifier(stateColumn.physicalName)} AS state,
                      ${quoteTestIdentifier(entity.optimisticRevision.column)} AS revision
                 FROM north_star_module.${quoteTestIdentifier(entity.physicalTableName)}
                WHERE ${quoteTestIdentifier(entity.recordIdentity.column)} = $1`, [recordId]);
                    strict_1.default.equal(result.rowCount, 1);
                    const row = result.rows[0];
                    return { revision: Number(row.revision), state: row.state };
                },
                // A document must carry exactly ONE state column. This counts the
                // physical columns whose canonical identity is a state field.
                stateColumnCount: async () => {
                    const result = await pool.query(`SELECT count(*)::text AS total
                 FROM information_schema.columns
                WHERE table_schema = 'north_star_module'
                  AND table_name = $1
                  AND column_name = ANY($2::text[])`, [
                        entity.physicalTableName,
                        [
                            stateColumn.physicalName,
                            ...entity.derivedStateFields.map((field) => field.physicalName),
                        ],
                    ]);
                    return Number(result.rows[0].total);
                },
                view,
            }));
        }
        finally {
            await Promise.all([
                runtimePool.end(),
                materializerPool.end(),
                modulePool.end(),
            ]);
        }
    });
}
(0, node_test_1.default)('a materialized state field is selectable, and only a transition writes it', async () => {
    await withTransitionProbeRuntime(async (runtime) => {
        // Exactly one state column. The machine no longer lowers a parallel
        // `derivedStateFields` entry alongside an authored one.
        strict_1.default.equal(await runtime.stateColumnCount(), 1);
        const draftStateId = `${runtime.namespace}:state.master_draft`;
        const releasedStateId = `${runtime.namespace}:state.master_released`;
        const recordId = (0, node_crypto_1.randomUUID)();
        await operation(runtime.operations, runtime.view, 'master_create', {
            recordId,
            values: {
                ...masterValues(runtime.namespace, 'Releasable'),
                [runtime.approvalFieldId]: 'approved',
            },
        }, runtime.namespace);
        strict_1.default.deepEqual(await runtime.readState(recordId), {
            revision: 1,
            state: draftStateId,
        });
        // ---- Control 1: a stale expected revision is refused. -----------------
        await strict_1.default.rejects(operation(runtime.operations, runtime.view, 'master_release', { expectedRevision: 7, recordId }, runtime.namespace), (error) => assertModuleError(error, 'MODULE_REVISION_CONFLICT', null));
        strict_1.default.deepEqual(await runtime.readState(recordId), {
            revision: 1,
            state: draftStateId,
        });
        // ---- Control 2: no caller argument can name a target state. ----------
        // The compiled contract is closed over ['expectedRevision','recordId'].
        await strict_1.default.rejects(operation(runtime.operations, runtime.view, 'master_release', {
            expectedRevision: 1,
            patch: { [`${runtime.namespace}:field.master_name`]: 'forged' },
            recordId,
        }, runtime.namespace), (error) => {
            // The GATEWAY refuses this now, not the interpreter. A transition's
            // contract is closed over ['expectedRevision','recordId'], and the
            // outer fence belongs where that contract is read; the interpreter
            // keeps its own check behind this one.
            strict_1.default.equal(error.name, 'MalformedSemanticOperationRequestError');
            return true;
        });
        // ---- Control 3: the precondition is evaluated against the persisted
        // image, not against anything the caller sent. ------------------------
        const unapprovedId = (0, node_crypto_1.randomUUID)();
        await operation(runtime.operations, runtime.view, 'master_create', {
            recordId: unapprovedId,
            values: {
                ...masterValues(runtime.namespace, 'Not approved'),
                [runtime.approvalFieldId]: 'pending',
            },
        }, runtime.namespace);
        await strict_1.default.rejects(operation(runtime.operations, runtime.view, 'master_release', { expectedRevision: 1, recordId: unapprovedId }, runtime.namespace), (error) => assertModuleError(error, 'MODULE_OPERATION_PRECONDITION_REFUSED', null));
        strict_1.default.deepEqual(await runtime.readState(unapprovedId), {
            revision: 1,
            state: draftStateId,
        });
        // ---- The transition itself: server-selected target, written once. ----
        const released = await operation(runtime.operations, runtime.view, 'master_release', { expectedRevision: 1, recordId }, runtime.namespace);
        strict_1.default.equal(released.outcome, 'succeeded');
        strict_1.default.ok(released.trust?.changeDocumentId);
        strict_1.default.deepEqual(await runtime.readState(recordId), {
            revision: 2,
            state: releasedStateId,
        });
        // ---- The read path. The operation's own read-back returns the new state
        // through an ordinary compiled query selection, so a released document can
        // be listed by state rather than only transitioned. `PUR-1` cannot ship
        // without this, and it is what materialization buys. ------------------
        strict_1.default.equal(released.readBack?.values[runtime.stateFieldId], releasedStateId);
        const listed = await query(runtime.queries, runtime.view, 'master_list', {}, runtime.namespace);
        strict_1.default.deepEqual(listed.records
            .filter((entry) => entry.recordId === recordId)
            .map((entry) => entry.values[runtime.stateFieldId]), [releasedStateId]);
        // ---- Control 4: the ADR-0034 case. `draft -> released` refuses a
        // SECOND release without refusing the first, because the guard is the
        // transition's own fromState rather than a projected-image predicate. --
        await strict_1.default.rejects(operation(runtime.operations, runtime.view, 'master_release', { expectedRevision: 2, recordId }, runtime.namespace), (error) => assertModuleError(error, 'MODULE_MUTATION_PRECONDITION_FAILED', null));
        strict_1.default.deepEqual(await runtime.readState(recordId), {
            revision: 2,
            state: releasedStateId,
        });
        // ---- The change document records the state move exactly once. --------
        strict_1.default.deepEqual(await runtime.changeDocumentStates(recordId), [
            { newState: releasedStateId, oldState: draftStateId },
        ]);
    });
});
/**
 * The gate, proved in both directions.
 *
 * Below v5 a state field is not an ordinary field: nothing writes it, no
 * predicate addresses it and no query selects it, so the effect compiles into
 * a catalog the runtime cannot admit. The recorded consequence (commit
 * `bad2d8f`) was that release verification AND every unrelated operation in
 * the release failed with an anonymous `MalformedPinnedOperationCatalogError`
 * -- an unrelated `master_create` died with it.
 *
 * That release is now unbuildable, and the refusal names its subject.
 */
/**
 * The language declares TWO permissions for a transition and execution honours
 * one. The gateway authorizes `definition.permissionId` -- the OPERATION's --
 * so a transition declaring a restricted permission under an operation
 * declaring a permissive one would execute on the permissive one, and the
 * declaration a reader trusts is the one ignored.
 *
 * BOTH halves are load-bearing. Without the second, the first is satisfiable by
 * refusing every transition, which would pass a mismatch control while
 * destroying the feature. The vertical above could not observe any of this:
 * it declares one permission id in both positions, so its policy cannot tell
 * the two declarations apart.
 */
/**
 * The state field's identity is OWNED by the machine, and this cut moved that
 * identity out of the `stateMachines` id family in `collectIds` on exactly that
 * basis. Skipping generation on a bare id match let an authored field of any
 * shape occupy the carrier: a required text field with the derived id and a
 * matching default suppresses materialization, counterfeits the column, and
 * passes every other control because the id is present.
 */
/**
 * The admission twin of the collision refusal below, and it is not optional.
 *
 * Replacing the deep comparison with "refuse ANY id collision" keeps the
 * counterfeit control green and keeps the PostgreSQL vertical green, because
 * neither fixture already contains the derived field. A refusal control alone
 * cannot tell a discriminating guard from a blanket one.
 *
 * The authored form here is the machine's own derived field, obtained by
 * round-tripping through `canonicalAuthoredProjection` rather than hand-copied
 * -- a hand-copied expectation would drift from the generator and start
 * asserting the wrong shape without failing.
 */
(0, node_test_1.default)('the machine-derived state field may be authored, and changes nothing', () => {
    const namespace = 'northstar.smstateidempotent';
    const definition = transitionModuleDefinition(namespace);
    const normalized = (0, index_js_1.normalizeApplicationPackage)(definition);
    const stateFieldId = `${namespace}:derived_state_field.machine.master_lifecycle`;
    const materialized = normalized.fields.filter((field) => field.fieldId === stateFieldId);
    strict_1.default.equal(materialized.length, 1, 'exactly one state field is generated');
    // Author it explicitly, exactly as normalization produced it.
    const authored = (0, index_js_1.canonicalAuthoredProjection)(normalized);
    const renormalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    // Admitted, not refused.
    strict_1.default.equal(renormalized.fields.filter((field) => field.fieldId === stateFieldId)
        .length, 1, 'authoring the derived field adds no second field and is not refused');
    // And byte-identical, so the collision path produces the same package the
    // generation path does.
    strict_1.default.equal((0, index_js_1.canonicalize)(renormalized), (0, index_js_1.canonicalize)(normalized));
});
(0, node_test_1.default)('an authored field wearing the derived state identity is refused', () => {
    const namespace = 'northstar.smstatecollision';
    const definition = transitionModuleDefinition(namespace);
    definition.fields.push({
        classification: 'internal',
        collation: 'binary',
        defaultSemantics: 'declaredDefault',
        defaultValue: {
            kind: 'textValue',
            schemaVersion: 'v5',
            value: `${namespace}:state.master_draft`,
        },
        entity: {
            kind: 'entityReference',
            schemaVersion: 'v5',
            targetId: `${namespace}:entity.master`,
        },
        fieldId: `${namespace}:derived_state_field.machine.master_lifecycle`,
        fieldType: {
            kind: 'textFieldType',
            maximumLength: 40,
            schemaVersion: 'v5',
        },
        kind: 'fieldDefinition',
        label: 'State',
        orderKey: 0,
        presence: 'required',
        reportable: true,
        schemaVersion: 'v5',
        searchable: false,
    });
    strict_1.default.throws(() => moduleInput(definition), (error) => {
        strict_1.default.ok(error instanceof index_js_1.CanonicalModelError);
        strict_1.default.ok(error.diagnostics.some((entry) => entry.code === 'CANON_STATE_FIELD_COLLISION'), `expected CANON_STATE_FIELD_COLLISION: ${JSON.stringify(error.diagnostics)}`);
        return true;
    });
});
(0, node_test_1.default)('a transition permission that disagrees with its operation is refused by name', () => {
    const namespace = 'northstar.smpermmismatch';
    const definition = transitionModuleDefinition(namespace);
    // A second, genuinely different permission -- the shape a real module has
    // when a release is restricted and ordinary editing is not.
    const restricted = `${namespace}:permission.master_release_restricted`;
    definition.permissions.push({
        action: 'transition',
        kind: 'permissionDefinition',
        label: 'master release restricted',
        permissionId: restricted,
        resource: {
            kind: 'entityReference',
            schemaVersion: 'v5',
            targetId: `${namespace}:entity.master`,
        },
        schemaVersion: 'v5',
    });
    const machine = definition.stateMachines[0];
    machine.transitions[0].permission = {
        kind: 'permissionReference',
        schemaVersion: 'v5',
        targetId: restricted,
    };
    const result = (0, index_js_2.compileApplication)(moduleInput(definition));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.deepEqual(result.diagnostics
        .filter((entry) => entry.code === 'COMPILER_TRANSITION_PERMISSION_MISMATCH')
        .map((entry) => ({ path: entry.path, subjectId: entry.subjectId })), [
        {
            path: '$.operations.permission',
            subjectId: `${namespace}:operation.master_release`,
        },
    ]);
});
(0, node_test_1.default)('a transition whose permissions agree still compiles', () => {
    const result = (0, index_js_2.compileApplication)(moduleInput(transitionModuleDefinition('northstar.smpermmatch')));
    strict_1.default.equal(result.status, 'compiled', `matched permissions must still compile: ${JSON.stringify(result.diagnostics)}`);
});
(0, node_test_1.default)('below v5 a record transition is refused by name, at compile time', () => {
    const definition = transitionModuleDefinition('northstar.smtransitionv4', 'v4');
    const result = (0, index_js_2.compileApplication)(moduleInput(definition));
    strict_1.default.equal(result.status, 'failed');
    strict_1.default.deepEqual(result.diagnostics
        .filter((entry) => entry.code === 'COMPILER_TRANSITION_EFFECT_UNSUPPORTED')
        .map((entry) => ({ path: entry.path, subjectId: entry.subjectId })), [
        {
            path: '$.operations.effect.kind',
            subjectId: 'northstar.smtransitionv4:operation.master_release',
        },
    ]);
});
