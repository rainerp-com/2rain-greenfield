// postgres-suite: postgres-3 (estimate 49 s)
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import pg from 'pg';

import {
  COMPANY_ACCESS_INDEX_READER,
  CANONICALIZATION_PROFILE_VERSION,
  CONTENT_HASH_ALGORITHM,
  canonicalize,
  canonicalizeAndHash,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
  parseVersionedAuthoredApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import {
  calculatedDisplayDraft,
  customizationTargets,
} from '../../packages/customization/src/index.js';
import {
  HASH_ALGORITHM,
  HASH_DOMAINS,
  PROJECTION_FAMILY_IDS,
  VERIFICATION_PLAN_PAYLOAD_VERSION,
  VERIFICATION_SCENARIO_VERSION,
  compileApplication,
  executeVerificationPlan,
  validateExecutedVerificationPlan,
  type CompileSuccess,
  type ContentAddressedArtifact,
  type ProjectionManifestEnvelope,
  type ProjectionReference,
  type StorageTargetPayloadV1,
  type VerificationPlanPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  type SemanticOperationExecutionRequest,
  type SemanticOperationExecutor,
  type SemanticOperationNonAcceptedRequest,
  type SemanticOperationResultEnvelope,
} from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  MalformedPinnedQueryCatalogError,
  type SemanticQueryExecutionRequest,
  type SemanticQueryExecutor,
  type SemanticQueryResultEnvelope,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import type {
  ExecutedVerificationResultSet,
  PartitionedVerificationResultSet,
  VerificationExecutionCommand,
} from '../../packages/compiler/src/verification.js';
import type {
  MintedUuid,
  RegisterTenantReleaseCommand,
  ReleaseActivationAttemptIdentity,
  ReleaseApprovalIdentity,
  StoreAppPackageRevisionCommand,
  VerificationEvidenceIdentity,
} from '../../packages/platform-runtime/src/index.js';
import { inventoryModuleDefinition } from '../../packages/domain/src/inventory/index.js';
import {
  PostgresImmutableReleaseRepository,
  ReleasePersistenceIdentityError,
  ReleasePersistenceIntegrityError,
} from '../../packages/postgres-provider/src/release-repository.js';
import {
  PostgresReleaseVerificationFederationService,
  PostgresReleaseVerificationService,
  ReleaseVerificationIntegrityError,
  releaseVerificationBinding,
  verificationReadBackArguments,
  verificationScenarioDeriver,
  verificationEvidenceIdForCandidate,
} from '../../packages/postgres-provider/src/release-verification-service.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  AuthenticatedRequestEntryAdapter,
  type AuthenticatedIdentity,
  type TrustedRequestContext,
} from '../../packages/runtime/src/request-context.js';
import {
  compilerInput,
  fixtureBytes,
  normalizedBytes,
} from '../compiler/helpers.js';
import { compileReportFixture } from '../helpers/reports-preceding-release.js';
import { LINE_TRANSITION_OPERATION_READER } from '../../packages/canonical-model/src/line-rows.js';
import {
  LINE_LOGICAL_FIELD_READER,
  LOGICAL_FIELD_READER,
} from '../../packages/canonical-model/src/logical-field.js';
import { MEMBERSHIP_VIEW_SURFACE_READER } from '../../packages/canonical-model/src/constants.js';
import { datedPartyDefinition } from '../fixtures/g2/party/validation.js';
import { compilePartyFixture } from '../fixtures/g2/party/compiler.js';
import type { FormulaRulePayload } from '../../packages/compiler/src/formula-validation-plan.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { parseCompiledApplication as parseCompiledRelease } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  chainAuthored,
  GRAND_TOTAL,
  LINE_DISCOUNT,
  LINE_NET,
  SUBTOTAL,
} from '../helpers/derived-chains-fixture.js';
import { l, rentalApplication } from '../helpers/line-totals-fixture.js';

const checkedInMigrations = resolve('db/migrations');
const tenantA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const tenantB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const environmentA = 'a1000000-0000-4000-8000-000000000001';
const environmentAPreview = 'a2000000-0000-4000-8000-000000000002';
const environmentB = 'b1000000-0000-4000-8000-000000000001';
const principalA = 'aa000000-0000-4000-8000-000000000001';
const principalB = 'bb000000-0000-4000-8000-000000000001';

const revisionA = minted('a3000000-0000-4000-8000-000000000003');
const revisionB = minted('b3000000-0000-4000-8000-000000000003');
const verticalRevisionA = minted('a3000000-0000-4000-8000-000000000004');
const releaseA = minted('a4000000-0000-4000-8000-000000000004');
const releaseB = minted('b4000000-0000-4000-8000-000000000004');
const verticalReleaseA = minted('a4000000-0000-4000-8000-000000000005');
const identities = new Map<string, AuthenticatedIdentity>([
  [
    'session-a',
    {
      environmentId: environmentA,
      principalId: principalA,
      tenantId: tenantA,
    },
  ],
  [
    'session-a-preview',
    {
      environmentId: environmentAPreview,
      principalId: principalA,
      tenantId: tenantA,
    },
  ],
  [
    'session-b',
    {
      environmentId: environmentB,
      principalId: principalB,
      tenantId: tenantB,
    },
  ],
]);

test('verification results admit an exact executed-and-derived partition while full execution stays v1', async () => {
  const plan = partitionVerificationPlan();
  const command = partitionVerificationCommand();
  const executedScenarioIds: string[] = [];
  const partitioned = await executeVerificationPlan(
    plan,
    command,
    (scenario) => {
      executedScenarioIds.push(scenario.scenarioId);
      return {
        negativeProbe: { observed: 'negative' },
        positiveProbe: { observed: 'positive' },
      };
    },
    (scenario) => {
      if (scenario.entityId === 'fixture:entity.fact') {
        return {
          code: 'VERIFICATION_NO_GENERIC_CREATE_OPERATION' as const,
          entityId: scenario.entityId,
          message: 'append-only fact has no generic create operation',
        };
      }
      if (scenario.entityId === 'fixture:entity.transaction') {
        return {
          code: 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE' as const,
          entityId: scenario.entityId,
          message:
            'create input cannot construct required storage column legal_entity_id',
          operationId: 'fixture:operation.transaction_create',
          requiredStorageColumn: 'legal_entity_id',
        };
      }
      return null;
    },
  );

  assert.deepEqual(executedScenarioIds, [
    'fixture:verification-scenario.executable',
  ]);
  assert.equal(partitioned.results.length, 1);
  assert.equal(partitioned.derivations.length, 2);
  assert.equal(
    partitioned.results.length + partitioned.derivations.length,
    plan.scenarios.length,
  );
  assert.deepEqual(
    partitioned.derivations.map((derivation) => derivation.reason),
    [
      {
        code: 'VERIFICATION_NO_GENERIC_CREATE_OPERATION',
        entityId: 'fixture:entity.fact',
        message: 'append-only fact has no generic create operation',
      },
      {
        code: 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE',
        entityId: 'fixture:entity.transaction',
        message:
          'create input cannot construct required storage column legal_entity_id',
        operationId: 'fixture:operation.transaction_create',
        requiredStorageColumn: 'legal_entity_id',
      },
    ],
  );
  assert.deepEqual(validateExecutedVerificationPlan(plan, partitioned), {
    diagnostics: [],
    status: 'passed',
  });

  const full = await executeVerificationPlan(plan, command, (scenario) => ({
    negativeProbe: { observed: 'negative', scenarioId: scenario.scenarioId },
    positiveProbe: { observed: 'positive', scenarioId: scenario.scenarioId },
  }));
  assert.equal(full.schemaVersion, 'northstar.verification-result-set/v1');
  assert.equal(Object.hasOwn(full, 'derivations'), false);
  assert.deepEqual(validateExecutedVerificationPlan(plan, full), {
    diagnostics: [],
    status: 'passed',
  });

  const missing = resignPartitionedResultSet({
    ...partitioned,
    derivations: partitioned.derivations.slice(1),
  });
  assert.deepEqual(validateExecutedVerificationPlan(plan, missing), {
    diagnostics: [
      {
        code: 'VERIFICATION_SCENARIO_DISPOSITION_MISSING',
        scenarioId: 'fixture:verification-scenario.fact',
      },
    ],
    status: 'failed',
  });

  const factResult = full.results.find(
    (result) => result.scenarioId === 'fixture:verification-scenario.fact',
  );
  assert.ok(factResult);
  const overlap = resignPartitionedResultSet({
    ...partitioned,
    results: [...partitioned.results, factResult].toSorted((left, right) =>
      left.scenarioId.localeCompare(right.scenarioId),
    ),
  });
  assert.deepEqual(validateExecutedVerificationPlan(plan, overlap), {
    diagnostics: [
      {
        code: 'VERIFICATION_SCENARIO_DISPOSITION_OVERLAP',
        scenarioId: 'fixture:verification-scenario.fact',
      },
    ],
    status: 'failed',
  });

  const unreasoned = resignPartitionedResultSet({
    ...partitioned,
    derivations: partitioned.derivations.map((derivation) =>
      derivation.reason.code === 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE'
        ? {
            ...derivation,
            reason: {
              ...derivation.reason,
              requiredStorageColumn: '',
            },
          }
        : derivation,
    ),
  });
  assert.deepEqual(validateExecutedVerificationPlan(plan, unreasoned), {
    diagnostics: [
      {
        code: 'VERIFICATION_DERIVATION_INVALID',
        scenarioId: 'fixture:verification-scenario.transaction',
      },
    ],
    status: 'failed',
  });
});

test('verification read-back scope is limited to the exact legal entity it arranged', () => {
  const arrangedLegalEntityId = 'a5000000-0000-4000-8000-000000000501';
  const unarrangedLegalEntityId = 'a5000000-0000-4000-8000-000000000502';
  const query = {
    legalEntityScope: {
      cardinality: 'exactlyOne' as const,
      kind: 'queryLegalEntityScope' as const,
      operand: {
        kind: 'queryParameterReference' as const,
        parameterId: 'northstar.test:parameter.legal_entity',
        schemaVersion: 'v4' as const,
      },
      schemaVersion: 'v4' as const,
    },
    queryId: 'northstar.test:query.scoped_read_back',
  };
  const arranged = new Set([arrangedLegalEntityId]);

  assert.deepEqual(
    verificationReadBackArguments(
      query,
      { recordId: 'a6000000-0000-4000-8000-000000000601' },
      arrangedLegalEntityId,
      arranged,
    ),
    {
      'northstar.test:parameter.legal_entity': arrangedLegalEntityId,
      recordId: 'a6000000-0000-4000-8000-000000000601',
    },
  );
  assert.throws(
    () =>
      verificationReadBackArguments(
        query,
        { recordId: 'a6000000-0000-4000-8000-000000000602' },
        unarrangedLegalEntityId,
        arranged,
      ),
    (error: unknown) => {
      assert.ok(error instanceof ReleaseVerificationIntegrityError);
      assert.equal(error.code, 'VERIFICATION_LEGAL_ENTITY_SCOPE_NOT_ARRANGED');
      return true;
    },
  );
  assert.throws(
    () =>
      verificationReadBackArguments(
        { queryId: 'northstar.test:query.historical_read_back' },
        { recordId: 'a6000000-0000-4000-8000-000000000603' },
        unarrangedLegalEntityId,
        arranged,
      ),
    (error: unknown) => {
      assert.ok(error instanceof ReleaseVerificationIntegrityError);
      assert.equal(error.code, 'VERIFICATION_LEGAL_ENTITY_SCOPE_NOT_ARRANGED');
      return true;
    },
  );
});

test('scope omission verification runs for an empty plan and refuses malformed or missing pinned contracts', async () => {
  const revisionBytes = normalizedBytes(inventoryModuleDefinition());
  const emptyPlan = rewriteProjectionPayload(
    mustCompile(revisionBytes),
    PROJECTION_FAMILY_IDS.verificationPlan,
    (payload) => {
      payload.scenarios = [];
    },
  );
  assert.equal(releaseVerificationBinding(emptyPlan).plan.scenarios.length, 0);
  const storage = projectionPayload<StorageTargetPayloadV1>(
    emptyPlan,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  // A posting route with a missing read-back already refuses at staging.
  // Remove an independent scoped reader to exercise the verification gate.
  const readBackQueries = new Set(
    projectionPayload<{ operations: { readBackQueryId: string }[] }>(
      emptyPlan,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ).operations.map((op) => op.readBackQueryId),
  );
  const requiredScopedQueryId = storage.entities
    .filter(
      (entity) =>
        entity.lifecycle === 'active' &&
        entity.legalEntity?.familyClassification === 'entityOwned',
    )
    .flatMap((entity) => entity.consumerWriterRoots.readerQueryIds)
    .find((id) => !readBackQueries.has(id));
  assert.ok(requiredScopedQueryId);
  const malformedScope = rewriteProjectionPayload(
    emptyPlan,
    PROJECTION_FAMILY_IDS.queryCatalog,
    (payload) => {
      const queries = payload.queries as Array<Record<string, unknown>>;
      const query = queries.find(
        (candidate) => candidate.legalEntityScope !== undefined,
      );
      assert.ok(query);
      const scope = query.legalEntityScope as {
        operand: { parameterId: string };
      };
      scope.operand.parameterId =
        'northstar.bootstrap:parameter.absent_scope_contract';
    },
  );
  const missingScopedQuery = rewriteProjectionPayload(
    emptyPlan,
    PROJECTION_FAMILY_IDS.queryCatalog,
    (payload) => {
      const queries = payload.queries as Array<Record<string, unknown>>;
      const requiredQuery = queries.find(
        (query) => query.queryId === requiredScopedQueryId,
      );
      assert.ok(requiredQuery?.legalEntityScope);
      payload.queries = queries.filter(
        (query) => query.queryId !== requiredScopedQueryId,
      );
    },
  );

  await withEphemeralPostgres(
    'release-verification-scope-empty-plan',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      try {
        await runMigrations(admin, await loadMigrations(checkedInMigrations));
        await seedTenants(admin);
      } finally {
        admin.release();
      }
      const runtimePool = new pg.Pool({
        ...connection,
        max: 1,
        user: 'north_star_runtime',
      });
      try {
        const candidateRepository = new PostgresImmutableReleaseRepository(
          runtimePool,
        );
        const verification = new PostgresReleaseVerificationService(
          runtimePool,
        );
        const context = await contextFor(requestEntry(), 'session-a');
        const executor = new ScopeOmissionProbeExecutor();

        const execute = async (
          compiledRelease: CompileSuccess,
          revisionId: MintedUuid,
          releaseId: MintedUuid,
        ) => {
          await candidateRepository.storeAppPackageRevision(
            context,
            revisionCommand(context, revisionId, revisionBytes),
          );
          const staged = await candidateRepository.stageTenantReleaseCandidate(
            context,
            {
              appPackageRevisionId: revisionId,
              compiledRelease,
              createdBy: context.principalId,
              environmentId: context.environmentId,
              releaseId,
              tenantId: context.tenantId,
            },
          );
          return verification.executeSemanticCandidateWithExecutor(
            context,
            {
              compiledRelease,
              evidenceId: staged.verificationEvidenceId,
              releaseId,
            },
            executor,
          );
        };

        const result = await execute(
          emptyPlan,
          minted('a3000000-0000-4000-8000-000000000301'),
          minted('a4000000-0000-4000-8000-000000000301'),
        );
        assert.equal(result.results.length, 0);
        assert.equal(executor.calls, 0);

        await assert.rejects(
          execute(
            malformedScope,
            minted('a3000000-0000-4000-8000-000000000302'),
            minted('a4000000-0000-4000-8000-000000000302'),
          ),
          (error: unknown) => error instanceof MalformedPinnedQueryCatalogError,
        );
        assert.equal(executor.calls, 0);

        await assert.rejects(
          execute(
            missingScopedQuery,
            minted('a3000000-0000-4000-8000-000000000303'),
            minted('a4000000-0000-4000-8000-000000000303'),
          ),
          (error: unknown) => {
            assert.ok(error instanceof ReleaseVerificationIntegrityError);
            assert.equal(
              error.code,
              'VERIFICATION_LEGAL_ENTITY_SCOPE_QUERY_MISSING',
            );
            assert.equal(
              error.message,
              `entity-owned storage requires a scoped query that is absent from the compiled catalog: ${requiredScopedQueryId}`,
            );
            return true;
          },
        );
        assert.equal(
          executor.calls,
          0,
          'a storage-required query missing from the catalog refuses before scenario execution',
        );
      } finally {
        await runtimePool.end();
      }
    },
  );
});

for (const forbidden of [
  {
    key: 'skipVerification',
    label: 'skip flag',
    value: true,
  },
  {
    key: 'sampleSize',
    label: 'sampling parameter',
    value: 1,
  },
  {
    key: 'timeBoxMs',
    label: 'time-box parameter',
    value: 1,
  },
] as const) {
  test(`verification execution rejects a ${forbidden.label} before any scenario runs`, async () => {
    const plan = partitionVerificationPlan();
    let executionCount = 0;
    await assert.rejects(
      executeVerificationPlan(
        plan,
        {
          ...partitionVerificationCommand(),
          [forbidden.key]: forbidden.value,
        } as VerificationExecutionCommand,
        () => {
          executionCount += 1;
          return { positiveProbe: true };
        },
      ),
      /verification execution command is closed/,
    );
    assert.equal(executionCount, 0);
  });
}

test('migration 0018 durably admits full execution and exact executed-derived evidence only', async () => {
  await withEphemeralPostgres(
    'release-verification-derived-evidence',
    async ({ pool }) => {
      const admin = await pool.connect();
      try {
        await runMigrations(admin, await loadMigrations(checkedInMigrations));
        await seedTenants(admin);
        const insertEvidence = (
          evidenceId: string,
          evidenceVersion: string,
          executionScope: string,
          skippedScenarioIds: readonly string[],
          impactAnalysisDerivation: unknown,
        ) =>
          admin.query(
            `INSERT INTO platform.release_verification_evidence (
               tenant_id, environment_id, verification_evidence_id,
               evidence_version, release_root, artifact_closure_digest,
               verification_plan_artifact_root,
               verification_plan_semantic_digest, verification_plan_digest,
               result_set_digest, result_count, provider, provider_run_id,
               executed_tenant_id, executed_environment_id,
               executed_evidence_id, execution_scope,
               skipped_scenario_ids, impact_analysis_derivation, created_by
             ) VALUES (
               $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1,'realPostgresql',$11,
               $1,$2,$3,$12,$13::jsonb,$14::jsonb,$15
             )`,
            [
              tenantA,
              environmentA,
              evidenceId,
              evidenceVersion,
              'a'.repeat(64),
              'b'.repeat(64),
              'c'.repeat(64),
              'd'.repeat(64),
              'e'.repeat(64),
              'f'.repeat(64),
              `postgres-verification:${evidenceId}`,
              executionScope,
              JSON.stringify(skippedScenarioIds),
              impactAnalysisDerivation === null
                ? null
                : JSON.stringify(impactAnalysisDerivation),
              principalA,
            ],
          );

        const fullEvidenceId = 'a5000000-0000-4000-8000-000000000091';
        await insertEvidence(
          fullEvidenceId,
          'northstar.verification-result-set/v1',
          'FULL',
          [],
          null,
        );

        const derivedEvidenceId = 'a5000000-0000-4000-8000-000000000092';
        const impactAnalysisDerivation = {
          derivations: [
            {
              reason: {
                code: 'VERIFICATION_NO_GENERIC_CREATE_OPERATION',
                entityId: 'northstar.inventory:entity.inventory_movement',
                message: 'append-only fact has no generic create operation',
              },
              scenarioFingerprint: '1'.repeat(64),
              scenarioId: 'northstar.inventory:verification-scenario.fixture',
              schemaVersion: 'northstar.verification-derivation/v1',
            },
          ],
          schemaVersion: 'northstar.verification-impact-analysis/v1',
        };
        await insertEvidence(
          derivedEvidenceId,
          'northstar.verification-result-set/v2',
          'EXACT_PARTITION',
          [],
          impactAnalysisDerivation,
        );

        const stored = await admin.query<{
          derived_count: number;
          evidence_version: string;
          execution_scope: string;
          skipped_scenario_ids: unknown;
        }>(
          `SELECT evidence_version, execution_scope, skipped_scenario_ids,
                  jsonb_array_length(
                    impact_analysis_derivation -> 'derivations'
                  ) AS derived_count
             FROM platform.release_verification_evidence
            WHERE verification_evidence_id = $1`,
          [derivedEvidenceId],
        );
        assert.deepEqual(stored.rows[0], {
          derived_count: 1,
          evidence_version: 'northstar.verification-result-set/v2',
          execution_scope: 'EXACT_PARTITION',
          skipped_scenario_ids: [],
        });

        await assert.rejects(
          insertEvidence(
            'a5000000-0000-4000-8000-000000000093',
            'northstar.verification-result-set/v2',
            'EXACT_PARTITION',
            [],
            { ...impactAnalysisDerivation, derivations: [] },
          ),
          (error: unknown) =>
            error instanceof Error &&
            (error as Error & { code?: string }).code === '23514' &&
            /release_verification_evidence_exact_partition/u.test(
              error.message,
            ),
        );
        await assert.rejects(
          insertEvidence(
            'a5000000-0000-4000-8000-000000000094',
            'northstar.verification-result-set/v2',
            'EXACT_PARTITION',
            ['northstar.inventory:verification-scenario.silently-skipped'],
            impactAnalysisDerivation,
          ),
          (error: unknown) =>
            error instanceof Error &&
            (error as Error & { code?: string }).code === '23514' &&
            /release_verification_evidence_exact_partition/u.test(
              error.message,
            ),
        );
        // A v2 header the writer could reach only by keeping the previous
        // hardcoded FULL/'[]'/NULL literals, and every way its closed
        // impact-analysis document could be widened.
        for (const [label, rejected] of [
          [
            'v2 evidence written with the full-execution scope',
            {
              evidenceId: 'a5000000-0000-4000-8000-000000000095',
              executionScope: 'FULL',
              impactAnalysisDerivation,
              version: 'northstar.verification-result-set/v2',
            },
          ],
          [
            'v2 evidence whose derivation document carries a third key',
            {
              evidenceId: 'a5000000-0000-4000-8000-000000000097',
              executionScope: 'EXACT_PARTITION',
              impactAnalysisDerivation: {
                ...impactAnalysisDerivation,
                derivedScenarioCount: 1,
              },
              version: 'northstar.verification-result-set/v2',
            },
          ],
          [
            'v2 evidence whose derivation document is not an object',
            {
              evidenceId: 'a5000000-0000-4000-8000-000000000098',
              executionScope: 'EXACT_PARTITION',
              impactAnalysisDerivation:
                impactAnalysisDerivation.derivations as unknown,
              version: 'northstar.verification-result-set/v2',
            },
          ],
          [
            'v1 evidence written with the exact-partition scope',
            {
              evidenceId: 'a5000000-0000-4000-8000-000000000099',
              executionScope: 'EXACT_PARTITION',
              impactAnalysisDerivation: null,
              version: 'northstar.verification-result-set/v1',
            },
          ],
          [
            'v1 evidence carrying a derivation document',
            {
              evidenceId: 'a5000000-0000-4000-8000-00000000009a',
              executionScope: 'FULL',
              impactAnalysisDerivation,
              version: 'northstar.verification-result-set/v1',
            },
          ],
        ] as const) {
          await assert.rejects(
            insertEvidence(
              rejected.evidenceId,
              rejected.version,
              rejected.executionScope,
              [],
              rejected.impactAnalysisDerivation,
            ),
            (error: unknown) =>
              error instanceof Error &&
              (error as Error & { code?: string }).code === '23514' &&
              /release_verification_evidence_exact_partition/u.test(
                error.message,
              ),
            label,
          );
        }
        // A CHECK admits a NULL expression, so before migration 0019 the
        // exact-partition arm evaluated to NULL rather than FALSE when
        // impact_analysis_derivation was NULL, the v1 arm was FALSE, and
        // `FALSE OR NULL` let an EXACT_PARTITION header with no derivation
        // document store cleanly. The arm now opens with IS NOT NULL.
        await assert.rejects(
          insertEvidence(
            'a5000000-0000-4000-8000-000000000096',
            'northstar.verification-result-set/v2',
            'EXACT_PARTITION',
            [],
            null,
          ),
          (error: unknown) =>
            error instanceof Error &&
            (error as Error & { code?: string }).code === '23514' &&
            /release_verification_evidence_exact_partition/u.test(
              error.message,
            ),
          'v2 evidence carrying no derivation document at all',
        );
        const nullDocument = await admin.query<{ present: string }>(
          `SELECT count(*)::text AS present
             FROM platform.release_verification_evidence
            WHERE verification_evidence_id = $1`,
          ['a5000000-0000-4000-8000-000000000096'],
        );
        assert.deepEqual(nullDocument.rows[0], { present: '0' });
      } finally {
        admin.release();
      }
    },
  );
});

test('durable verification evidence round-trips both partitions and refuses a corrupted derivation', async (t) => {
  const bootstrapBytes = fixtureBytes('bootstrap');
  const bootstrap = mustCompile(bootstrapBytes);
  const verticalBytes = fixtureBytes('vertical-v1');
  const vertical = mustCompile(verticalBytes);
  const binding = releaseVerificationBinding(vertical);
  assert.ok(
    binding.plan.scenarios.length > 3,
    'the round-trip fixture needs an emitted plan large enough to partition',
  );
  const derivedScenarioIds = new Set(
    binding.plan.scenarios.slice(0, 3).map((scenario) => scenario.scenarioId),
  );
  const executionCommand = {
    artifactClosureDigest: binding.artifactClosureDigest,
    providerRunId: 'postgres-verification:durable-exact-partition',
    releaseRoot: binding.releaseRoot,
    verificationPlanArtifactRoot: binding.verificationPlanArtifactRoot,
    verificationPlanSemanticDigest: binding.verificationPlanSemanticDigest,
  };
  const probe = (scenario: { scenarioId: string }) => ({
    negativeProbe: { observed: 'negative', scenarioId: scenario.scenarioId },
    positiveProbe: { observed: 'positive', scenarioId: scenario.scenarioId },
  });
  const partitioned = await executeVerificationPlan(
    binding.plan,
    executionCommand,
    probe,
    (scenario) =>
      derivedScenarioIds.has(scenario.scenarioId)
        ? {
            code: 'VERIFICATION_NO_GENERIC_CREATE_OPERATION' as const,
            entityId: scenario.entityId,
            message: 'fixture entity exposes no generic create operation',
          }
        : null,
  );
  const full = await executeVerificationPlan(
    binding.plan,
    executionCommand,
    probe,
  );
  assert.equal(partitioned.derivations.length, 3);
  assert.equal(
    partitioned.results.length,
    binding.plan.scenarios.length - partitioned.derivations.length,
  );
  assert.equal(full.results.length, binding.plan.scenarios.length);
  assert.notEqual(partitioned.resultSetDigest, full.resultSetDigest);

  const revisionId = minted('a3000000-0000-4000-8000-000000000201');
  const bootstrapRevisionId = minted('a3000000-0000-4000-8000-000000000202');
  const partitionReleaseId = minted('a4000000-0000-4000-8000-000000000201');
  const federatedReleaseId = minted('a4000000-0000-4000-8000-000000000202');
  const bootstrapReleaseId = minted('a4000000-0000-4000-8000-000000000203');
  const fullEvidenceId = minted('a5000000-0000-4000-8000-000000000201');
  const droppedEvidenceId = minted('a5000000-0000-4000-8000-000000000202');
  const rewrittenEvidenceId = minted('a5000000-0000-4000-8000-000000000203');

  await withEphemeralPostgres(
    'release-verification-durable-partition',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      try {
        await runMigrations(admin, await loadMigrations(checkedInMigrations));
        await seedTenants(admin);
      } finally {
        admin.release();
      }
      const runtimePool = new pg.Pool({
        ...connection,
        max: 2,
        user: 'north_star_runtime',
      });
      try {
        const repository = new PostgresImmutableReleaseRepository(runtimePool);
        const entry = requestEntry();
        const contextA = await contextFor(entry, 'session-a');
        const contextAPreview = await contextFor(entry, 'session-a-preview');
        const verification = new PostgresReleaseVerificationService(
          runtimePool,
        );
        await repository.storeAppPackageRevision(
          contextA,
          revisionCommand(contextA, revisionId, verticalBytes),
        );
        const staged = await repository.stageTenantReleaseCandidate(contextA, {
          appPackageRevisionId: revisionId,
          compiledRelease: vertical,
          createdBy: contextA.principalId,
          environmentId: contextA.environmentId,
          releaseId: partitionReleaseId,
          tenantId: contextA.tenantId,
        });
        const federationTarget = await repository.stageTenantReleaseCandidate(
          contextAPreview,
          {
            appPackageRevisionId: revisionId,
            compiledRelease: vertical,
            createdBy: contextAPreview.principalId,
            environmentId: contextAPreview.environmentId,
            releaseId: federatedReleaseId,
            tenantId: contextAPreview.tenantId,
          },
        );
        await insertDurableResultSet(
          pool,
          contextA,
          staged.verificationEvidenceId,
          partitioned,
        );

        await t.test('v2 evidence reads back and is admitted', async () => {
          const evidence = await verification.read(
            contextA,
            staged.verificationEvidenceId,
            vertical,
          );
          assert.ok(evidence);
          assert.equal(
            evidence.schemaVersion,
            'northstar.verification-result-set/v2',
          );
          assert.ok('derivations' in evidence);
          assert.deepEqual(
            evidence.derivations,
            partitioned.derivations,
            'the reader reconstructs the derivation array exactly, in order',
          );
          assert.equal(evidence.resultSetDigest, partitioned.resultSetDigest);
          assert.equal(evidence.results.length, partitioned.results.length);
          assert.notEqual(
            evidence.results.length,
            evidence.derivations.length,
            'executed and derived counts stay distinct facts',
          );
          const admitted = await repository.registerTenantRelease(
            contextA,
            releaseCommand(
              contextA,
              partitionReleaseId,
              revisionId,
              staged.verificationEvidenceId,
              vertical,
            ),
          );
          assert.equal(admitted.release.releaseId, partitionReleaseId);
        });

        await t.test(
          'federation rewrites the exact partition through the durable writer',
          async () => {
            const federated =
              await new PostgresReleaseVerificationFederationService(
                pool,
              ).federate({
                compiledRelease: vertical,
                sourceEnvironmentId: contextA.environmentId,
                sourceEvidenceId: staged.verificationEvidenceId,
                sourceTenantId: contextA.tenantId,
                targetContext: contextAPreview,
                targetEvidenceId: federationTarget.verificationEvidenceId,
                targetReleaseId: federatedReleaseId,
              });
            assert.equal(
              federated.schemaVersion,
              'northstar.verification-result-set/v2',
            );
            assert.ok('derivations' in federated);
            assert.deepEqual(federated.derivations, partitioned.derivations);
            assert.equal(
              federated.resultSetDigest,
              partitioned.resultSetDigest,
            );
            assert.deepEqual(
              await evidenceHeader(
                pool,
                federationTarget.verificationEvidenceId,
              ),
              {
                closed_document: true,
                derived_count: partitioned.derivations.length,
                evidence_version: 'northstar.verification-result-set/v2',
                execution_scope: 'EXACT_PARTITION',
                impact_analysis_version:
                  'northstar.verification-impact-analysis/v1',
                result_count: partitioned.results.length,
                skipped_scenario_ids: [],
              },
            );
          },
        );

        await t.test(
          'full execution still writes and reads back as untouched v1 evidence',
          async () => {
            await insertDurableResultSet(pool, contextA, fullEvidenceId, full);
            const evidence = await verification.read(
              contextA,
              fullEvidenceId,
              vertical,
            );
            assert.ok(evidence);
            assert.equal(
              evidence.schemaVersion,
              'northstar.verification-result-set/v1',
            );
            assert.equal(
              Object.hasOwn(evidence, 'derivations'),
              false,
              'a fully executed set is not a partition with zero derivations',
            );
            assert.equal(evidence.resultSetDigest, full.resultSetDigest);
            assert.deepEqual(await evidenceHeader(pool, fullEvidenceId), {
              closed_document: null,
              derived_count: null,
              evidence_version: 'northstar.verification-result-set/v1',
              execution_scope: 'FULL',
              impact_analysis_version: null,
              result_count: full.results.length,
              skipped_scenario_ids: [],
            });

            await repository.storeAppPackageRevision(
              contextA,
              revisionCommand(contextA, bootstrapRevisionId, bootstrapBytes),
            );
            const bootstrapStaged =
              await repository.stageTenantReleaseCandidate(contextA, {
                appPackageRevisionId: bootstrapRevisionId,
                compiledRelease: bootstrap,
                createdBy: contextA.principalId,
                environmentId: contextA.environmentId,
                releaseId: bootstrapReleaseId,
                tenantId: contextA.tenantId,
              });
            // Use a fixed database default so the comparison includes every row column.
            const createdAt = '2026-01-01T00:00:00+00:00';
            await pool.query(`
              ALTER TABLE platform.release_verification_evidence
                ALTER COLUMN created_at SET DEFAULT '2026-01-01T00:00:00Z'::timestamptz
            `);
            try {
              const evidenceId = bootstrapStaged.verificationEvidenceId;
              const observed =
                await verification.executeSemanticCandidateAndPersist(
                  contextA,
                  {
                    compiledRelease: bootstrap,
                    evidenceId,
                    releaseId: bootstrapReleaseId,
                  },
                );
              const binding = releaseVerificationBinding(bootstrap);
              assert.equal(binding.workflows, undefined);
              const baseline = await executeVerificationPlan(
                binding.plan,
                {
                  artifactClosureDigest: binding.artifactClosureDigest,
                  providerRunId: observed.providerRunId,
                  releaseRoot: binding.releaseRoot,
                  verificationPlanArtifactRoot:
                    binding.verificationPlanArtifactRoot,
                  verificationPlanSemanticDigest:
                    binding.verificationPlanSemanticDigest,
                },
                () => {
                  throw new Error('The historical bootstrap plan is empty');
                },
              );
              const { rows } = await pool.query<{ bytes: string }>(
                `SELECT to_jsonb(e)::text AS bytes
                   FROM platform.release_verification_evidence AS e
                  WHERE (tenant_id, environment_id, verification_evidence_id) = ($1, $2, $3)`,
                [contextA.tenantId, contextA.environmentId, evidenceId],
              );
              assert.equal(rows.length, 1);
              // The persisted v1 column layout and fixed inputs are those of
              // the workflow-free writer at 840c1b48.
              assert.equal(
                canonicalize(JSON.parse(rows[0]!.bytes)),
                canonicalize({
                  tenant_id: contextA.tenantId,
                  environment_id: contextA.environmentId,
                  verification_evidence_id: evidenceId,
                  evidence_version: 'northstar.verification-result-set/v1',
                  release_root: baseline.releaseRoot,
                  artifact_closure_digest: baseline.artifactClosureDigest,
                  verification_plan_artifact_root:
                    baseline.verificationPlanArtifactRoot,
                  verification_plan_semantic_digest:
                    baseline.verificationPlanSemanticDigest,
                  verification_plan_digest: baseline.verificationPlanDigest,
                  result_set_digest: baseline.resultSetDigest,
                  result_count: 0,
                  provider: 'realPostgresql',
                  provider_run_id: baseline.providerRunId,
                  executed_tenant_id: contextA.tenantId,
                  executed_environment_id: contextA.environmentId,
                  executed_evidence_id: evidenceId,
                  execution_scope: 'FULL',
                  skipped_scenario_ids: [],
                  impact_analysis_derivation: null,
                  created_by: contextA.principalId,
                  created_at: createdAt,
                }),
                'persisted workflow-free verification evidence bytes changed',
              );
            } finally {
              await pool.query(`
                ALTER TABLE platform.release_verification_evidence
                  ALTER COLUMN created_at SET DEFAULT transaction_timestamp()
              `);
            }
          },
        );

        await t.test(
          'a corrupted derivation document fails conformance instead of admitting',
          async () => {
            await insertDurableResultSet(
              pool,
              contextAPreview,
              droppedEvidenceId,
              partitioned,
              {
                derivations: partitioned.derivations.slice(1),
                schemaVersion: 'northstar.verification-impact-analysis/v1',
              },
            );
            await assert.rejects(
              verification.read(contextAPreview, droppedEvidenceId, vertical),
              (error: unknown) => {
                assert.ok(error instanceof ReleaseVerificationIntegrityError);
                assert.equal(
                  error.code,
                  'VERIFICATION_EVIDENCE_CONFORMANCE_FAILED',
                );
                assert.match(
                  error.message,
                  /VERIFICATION_SCENARIO_DISPOSITION_MISSING/u,
                );
                return true;
              },
            );
            await insertDurableResultSet(
              pool,
              contextAPreview,
              rewrittenEvidenceId,
              partitioned,
              {
                derivations: partitioned.derivations.map((derivation, index) =>
                  index === 0
                    ? {
                        ...derivation,
                        reason: {
                          ...derivation.reason,
                          message: 'rewritten after execution',
                        },
                      }
                    : derivation,
                ),
                schemaVersion: 'northstar.verification-impact-analysis/v1',
              },
            );
            await assert.rejects(
              verification.read(contextAPreview, rewrittenEvidenceId, vertical),
              (error: unknown) => {
                assert.ok(error instanceof ReleaseVerificationIntegrityError);
                assert.equal(
                  error.code,
                  'VERIFICATION_EVIDENCE_CONFORMANCE_FAILED',
                );
                assert.match(error.message, /VERIFICATION_RESULT_SET_INVALID/u);
                return true;
              },
            );
          },
        );
      } finally {
        await runtimePool.end();
      }
    },
  );
});

async function insertDurableResultSet(
  pool: pg.Pool,
  context: TrustedRequestContext,
  evidenceId: MintedUuid,
  resultSet: ExecutedVerificationResultSet,
  impactAnalysisDerivation?: unknown,
): Promise<void> {
  const partitioned =
    resultSet.schemaVersion === 'northstar.verification-result-set/v2';
  const document =
    impactAnalysisDerivation ??
    (partitioned
      ? {
          derivations: resultSet.derivations,
          schemaVersion: 'northstar.verification-impact-analysis/v1',
        }
      : null);
  await pool.query(
    `INSERT INTO platform.release_verification_evidence (
       tenant_id, environment_id, verification_evidence_id, evidence_version,
       release_root, artifact_closure_digest,
       verification_plan_artifact_root, verification_plan_semantic_digest,
       verification_plan_digest, result_set_digest, result_count, provider,
       provider_run_id, executed_tenant_id, executed_environment_id,
       executed_evidence_id, execution_scope, skipped_scenario_ids,
       impact_analysis_derivation, created_by
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'realPostgresql',$12,$1,$2,$3,
       $13,'[]'::jsonb,$14::jsonb,$15
     )`,
    [
      context.tenantId,
      context.environmentId,
      evidenceId,
      resultSet.schemaVersion,
      resultSet.releaseRoot,
      resultSet.artifactClosureDigest,
      resultSet.verificationPlanArtifactRoot,
      resultSet.verificationPlanSemanticDigest,
      resultSet.verificationPlanDigest,
      resultSet.resultSetDigest,
      resultSet.results.length,
      resultSet.providerRunId,
      partitioned ? 'EXACT_PARTITION' : 'FULL',
      document === null ? null : JSON.stringify(document),
      context.principalId,
    ],
  );
  for (const result of resultSet.results) {
    await pool.query(
      `INSERT INTO platform.release_verification_results (
         tenant_id, environment_id, verification_evidence_id, scenario_id,
         scenario_fingerprint, result_version, positive_probe_digest,
         negative_probe_digest, provider, provider_run_id
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
      [
        context.tenantId,
        context.environmentId,
        evidenceId,
        result.scenarioId,
        result.scenarioFingerprint,
        result.schemaVersion,
        result.positiveProbeDigest,
        result.negativeProbeDigest,
        result.provider,
        result.providerRunId,
      ],
    );
  }
}

async function evidenceHeader(
  pool: pg.Pool,
  evidenceId: MintedUuid,
): Promise<Record<string, unknown> | undefined> {
  const result = await pool.query<Record<string, unknown>>(
    `SELECT evidence_version, execution_scope, skipped_scenario_ids,
            result_count,
            impact_analysis_derivation ->> 'schemaVersion'
              AS impact_analysis_version,
            jsonb_array_length(
              impact_analysis_derivation -> 'derivations'
            ) AS derived_count,
            impact_analysis_derivation - 'schemaVersion' - 'derivations'
              = '{}'::jsonb AS closed_document
       FROM platform.release_verification_evidence
      WHERE verification_evidence_id = $1`,
    [evidenceId],
  );
  return result.rows[0];
}

test('release admission rejects a staged candidate with missing executed results', async () => {
  const bootstrapBytes = fixtureBytes('bootstrap');
  const bootstrap = mustCompile(bootstrapBytes);

  await withEphemeralPostgres(
    'release-verification-missing-results-red',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      try {
        await runMigrations(admin, await loadMigrations(checkedInMigrations));
        await seedTenants(admin);
      } finally {
        admin.release();
      }

      const runtimePool = new pg.Pool({
        ...connection,
        max: 1,
        user: 'north_star_runtime',
      });
      try {
        const repository = new PostgresImmutableReleaseRepository(runtimePool);
        const context = await contextFor(requestEntry(), 'session-a');
        const revisionId = minted('a3000000-0000-4000-8000-000000000097');
        const releaseId = minted('a4000000-0000-4000-8000-000000000097');
        await repository.storeAppPackageRevision(
          context,
          revisionCommand(context, revisionId, bootstrapBytes),
        );
        const staged = await repository.stageTenantReleaseCandidate(context, {
          appPackageRevisionId: revisionId,
          compiledRelease: bootstrap,
          createdBy: context.principalId,
          environmentId: context.environmentId,
          releaseId,
          tenantId: context.tenantId,
        });

        await assert.rejects(
          repository.registerTenantRelease(
            context,
            releaseCommand(
              context,
              releaseId,
              revisionId,
              staged.verificationEvidenceId,
              bootstrap,
            ),
          ),
          (error: unknown) => {
            assert.ok(error instanceof ReleasePersistenceIntegrityError);
            assert.equal(error.code, 'VERIFICATION_EVIDENCE_NOT_FOUND');
            return true;
          },
        );

        const verification = new PostgresReleaseVerificationService(
          runtimePool,
        );
        assert.equal(
          (
            verification as unknown as {
              executeAndPersist?: unknown;
            }
          ).executeAndPersist,
          undefined,
          'raw callback persistence is not a public runtime surface',
        );
        const exactCommand = {
          compiledRelease: bootstrap,
          evidenceId: staged.verificationEvidenceId,
          releaseId,
        };
        const callerLabeledCommand = {
          ...exactCommand,
          providerRunId: 'caller-invented-run',
        };
        await assert.rejects(
          verification.executeSemanticCandidateAndPersist(
            context,
            callerLabeledCommand,
          ),
          /command is closed/,
        );
        await assert.rejects(
          verification.executeSemanticCandidateAndPersist(context, {
            ...exactCommand,
            compiledRelease:
              doctoredRuntimeProjectionWithoutChangingContentAddress(bootstrap),
          }),
          (error: unknown) => {
            assert.ok(error instanceof ReleaseVerificationIntegrityError);
            assert.equal(
              error.code,
              'VERIFICATION_CANDIDATE_ARTIFACT_MISMATCH',
            );
            return true;
          },
        );
        const transient =
          await verification.executeSemanticCandidateWithExecutor(
            context,
            exactCommand,
            {} as Parameters<
              typeof verification.executeSemanticCandidateWithExecutor
            >[2],
          );
        assert.equal(transient.results.length, 0);
        const persisted = await pool.query<{
          admissions: string;
          evidence: string;
        }>(
          `SELECT
             (SELECT count(*) FROM platform.release_verification_evidence)::text
               AS evidence,
             (SELECT count(*) FROM platform.tenant_release_admissions)::text
               AS admissions`,
        );
        assert.deepEqual(persisted.rows[0], {
          admissions: '0',
          evidence: '0',
        });
        await assert.rejects(
          repository.registerTenantRelease(
            context,
            releaseCommand(
              context,
              releaseId,
              revisionId,
              staged.verificationEvidenceId,
              bootstrap,
            ),
          ),
          (error: unknown) => {
            assert.ok(error instanceof ReleasePersistenceIntegrityError);
            assert.equal(error.code, 'VERIFICATION_EVIDENCE_NOT_FOUND');
            return true;
          },
        );
      } finally {
        await runtimePool.end();
      }
    },
  );
});

test('release admission rejects a fabricated verification evidence identity', async () => {
  const bootstrapBytes = fixtureBytes('bootstrap');
  const bootstrap = mustCompile(bootstrapBytes);

  await withEphemeralPostgres(
    'release-verification-fabricated-red',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      try {
        await runMigrations(admin, await loadMigrations(checkedInMigrations));
        await seedTenants(admin);
      } finally {
        admin.release();
      }

      const runtimePool = new pg.Pool({
        ...connection,
        max: 1,
        user: 'north_star_runtime',
      });
      try {
        const repository = new PostgresImmutableReleaseRepository(runtimePool);
        const context = await contextFor(requestEntry(), 'session-a');
        const revisionId = minted('a3000000-0000-4000-8000-000000000098');
        const releaseId = minted('a4000000-0000-4000-8000-000000000098');
        const fabricatedEvidenceId = minted(
          'a5000000-0000-4000-8000-000000000098',
        );
        await repository.storeAppPackageRevision(
          context,
          revisionCommand(context, revisionId, bootstrapBytes),
        );

        await assert.rejects(
          repository.registerTenantRelease(
            context,
            releaseCommand(
              context,
              releaseId,
              revisionId,
              fabricatedEvidenceId,
              bootstrap,
            ),
          ),
          (error: unknown) => {
            assert.ok(error instanceof ReleasePersistenceIntegrityError);
            assert.equal(error.code, 'VERIFICATION_EVIDENCE_NOT_FOUND');
            return true;
          },
        );
      } finally {
        await runtimePool.end();
      }
    },
  );
});

test('immutable release persistence verifies bytes, identities, links, RLS, and deduplication', async (t) => {
  const bootstrapBytes = fixtureBytes('bootstrap');
  const verticalBytes = emptyRevisionBytes(bootstrapBytes, '1.0.1');
  const bootstrap = mustCompile(bootstrapBytes);
  const vertical = mustCompile(verticalBytes);
  const evidenceA = verificationEvidenceIdForCandidate(
    { environmentId: environmentA, tenantId: tenantA },
    releaseA,
    bootstrap.releaseRoot,
  );
  const evidenceB = verificationEvidenceIdForCandidate(
    { environmentId: environmentB, tenantId: tenantB },
    releaseB,
    bootstrap.releaseRoot,
  );
  const verticalEvidenceA = verificationEvidenceIdForCandidate(
    { environmentId: environmentA, tenantId: tenantA },
    verticalReleaseA,
    vertical.releaseRoot,
  );

  await withEphemeralPostgres(
    'release-persistence',
    async ({ connection, pool }) => {
      const admin = await pool.connect();
      try {
        await runMigrations(admin, await loadMigrations(checkedInMigrations));
        await seedTenants(admin);
      } finally {
        admin.release();
      }

      const runtimePool = new pg.Pool({
        ...connection,
        max: 1,
        user: 'north_star_runtime',
      });
      try {
        const repository = new PostgresImmutableReleaseRepository(runtimePool);
        const entry = requestEntry();
        const contextA = await contextFor(entry, 'session-a');
        const contextAPreview = await contextFor(entry, 'session-a-preview');
        const contextB = await contextFor(entry, 'session-b');

        await t.test(
          'round trips bootstrap and vertical bytes exactly',
          async () => {
            await repository.storeAppPackageRevision(
              contextA,
              revisionCommand(contextA, revisionA, bootstrapBytes),
            );
            await repository.storeAppPackageRevision(
              contextB,
              revisionCommand(contextB, revisionB, bootstrapBytes),
            );
            await repository.storeAppPackageRevision(
              contextA,
              revisionCommand(contextA, verticalRevisionA, verticalBytes),
            );

            const storedA = await admitEmptyRelease(
              runtimePool,
              repository,
              contextA,
              releaseCommand(
                contextA,
                releaseA,
                revisionA,
                evidenceA,
                bootstrap,
              ),
            );
            const storedB = await admitEmptyRelease(
              runtimePool,
              repository,
              contextB,
              releaseCommand(
                contextB,
                releaseB,
                revisionB,
                evidenceB,
                bootstrap,
              ),
            );
            const storedVertical = await admitEmptyRelease(
              runtimePool,
              repository,
              contextA,
              releaseCommand(
                contextA,
                verticalReleaseA,
                verticalRevisionA,
                verticalEvidenceA,
                vertical,
              ),
            );

            assertReleaseBytes(storedA.artifacts, bootstrap);
            assertReleaseBytes(storedB.artifacts, bootstrap);
            assertReleaseBytes(storedVertical.artifacts, vertical);
            assert.equal(storedA.release.contentHash, bootstrap.releaseRoot);
            assert.equal(
              storedVertical.release.contentHash,
              vertical.releaseRoot,
            );
            assert.equal(
              storedA.release.compilerAttestationDigest,
              bootstrap.attestation.attestationDigest,
            );
            assert.deepEqual(
              [
                ...(await repository.getAppPackageRevision(
                  contextA,
                  revisionA,
                ))!.desiredState,
              ],
              [...bootstrapBytes],
            );
          },
        );

        await t.test(
          'two-tenant collision matrix mints identities and shares only policy-free blobs',
          async () => {
            assert.notEqual(revisionA, revisionB);
            assert.notEqual(releaseA, releaseB);
            assert.notEqual(evidenceA, evidenceB);
            assert.notEqual(releaseA, bootstrap.releaseRoot);
            assert.notEqual(releaseB, bootstrap.releaseRoot);
            assert.equal(releaseA.length, 36);
            assert.equal(bootstrap.releaseRoot.length, 64);

            const approvalA: ReleaseApprovalIdentity = {
              approvalId: minted('a6000000-0000-4000-8000-000000000006'),
              environmentId: environmentA,
              releaseId: releaseA,
              tenantId: tenantA,
              verificationEvidenceId: evidenceA,
            };
            const approvalB: ReleaseApprovalIdentity = {
              approvalId: minted('b6000000-0000-4000-8000-000000000006'),
              environmentId: environmentB,
              releaseId: releaseB,
              tenantId: tenantB,
              verificationEvidenceId: evidenceB,
            };
            const attemptA: ReleaseActivationAttemptIdentity = {
              activationAttemptId: minted(
                'a7000000-0000-4000-8000-000000000007',
              ),
              approvalId: approvalA.approvalId,
              environmentId: environmentA,
              tenantId: tenantA,
            };
            const verificationA: VerificationEvidenceIdentity = {
              environmentId: environmentA,
              releaseId: releaseA,
              tenantId: tenantA,
              verificationEvidenceId: evidenceA,
            };
            assert.notEqual(approvalA.approvalId, approvalB.approvalId);
            assert.notEqual(attemptA.activationAttemptId, approvalA.approvalId);
            assert.equal(verificationA.verificationEvidenceId, evidenceA);

            await assert.rejects(
              repository.storeAppPackageRevision(
                contextB,
                revisionCommand(contextB, revisionA, bootstrapBytes),
              ),
              /duplicate key/,
            );
            await assert.rejects(
              repository.registerTenantRelease(
                contextB,
                releaseCommand(
                  contextB,
                  releaseA,
                  revisionB,
                  minted('b5000000-0000-4000-8000-000000000099'),
                  bootstrap,
                ),
              ),
              /duplicate key/,
            );

            const admin = await pool.connect();
            try {
              const physical = await admin.query<{ count: string }>(
                'SELECT count(*) FROM platform.release_artifact_blobs',
              );
              const expected = new Set(
                [
                  ...bootstrap.bundle.artifacts,
                  ...vertical.bundle.artifacts,
                ].map((artifact) => artifact.contentHash),
              );
              assert.equal(physical.rows[0]?.count, String(expected.size));
              const tenantColumns = await admin.query<{ count: string }>(`
              SELECT count(*)
                FROM information_schema.columns
               WHERE table_schema = 'platform'
                 AND table_name = 'release_artifact_blobs'
                 AND column_name IN (
                   'tenant_id',
                   'environment_id',
                   'principal_id',
                   'coordinator_id'
                 )
            `);
              assert.equal(tenantColumns.rows[0]?.count, '0');
            } finally {
              admin.release();
            }
          },
        );

        await t.test(
          'tenant and environment reads fail closed on one reused connection',
          async () => {
            assert.equal(
              await repository.getAppPackageRevision(contextA, revisionB),
              null,
            );
            assert.equal(
              await repository.getTenantRelease(contextA, releaseB),
              null,
            );
            assert.equal(
              await repository.getTenantRelease(contextB, releaseA),
              null,
            );
            assert.equal(
              await repository.getTenantRelease(contextAPreview, releaseA),
              null,
            );

            const backendA = await backendPid(runtimePool, contextA);
            const backendB = await backendPid(runtimePool, contextB);
            assert.equal(backendA, backendB);

            const noContext = await runtimePool.connect();
            try {
              const settings = await noContext.query<{
                environment_id: string | null;
                principal_id: string | null;
                tenant_id: string | null;
              }>(`
              SELECT nullif(current_setting('north_star.tenant_id', true), '') AS tenant_id,
                     nullif(current_setting('north_star.environment_id', true), '') AS environment_id,
                     nullif(current_setting('north_star.principal_id', true), '') AS principal_id
            `);
              assert.deepEqual(settings.rows[0], {
                environment_id: null,
                principal_id: null,
                tenant_id: null,
              });
              const hidden = await noContext.query<{ count: string }>(
                'SELECT count(*) FROM platform.tenant_releases',
              );
              assert.equal(hidden.rows[0]?.count, '0');
              await assert.rejects(
                noContext.query(
                  'SELECT count(*) FROM platform.release_artifact_blobs',
                ),
                /permission denied/,
              );
            } finally {
              noContext.release();
            }
          },
        );

        await t.test(
          'corrupt, missing, mislinked, unsupported frozen, attestation, and scope inputs register no root',
          async () => {
            const initialRoots = await releaseCount(pool);
            const cases: Array<{ code: string; compiled: CompileSuccess }> = [
              {
                code: 'ARTIFACT_CONTENT_HASH_MISMATCH',
                compiled: corruptArtifactByte(bootstrap),
              },
              {
                code: 'PROJECTION_CHUNK_MISSING',
                compiled: removeArtifact(bootstrap),
              },
              {
                code: 'PROJECTION_MANIFEST_MISSING',
                compiled: wrongProjectionLink(bootstrap),
              },
              {
                code: 'ARTIFACT_CONTENT_HASH_MISMATCH',
                compiled: wrongArtifactDomain(bootstrap),
              },
              {
                code: 'ARTIFACT_CLOSURE_MISMATCH',
                compiled: wrongArtifactClosure(bootstrap),
              },
              {
                code: 'COMPILER_ATTESTATION_MISMATCH',
                compiled: wrongAttestation(bootstrap),
              },
              {
                code: 'RELEASE_MANIFEST_ENVELOPE_MISMATCH',
                compiled: wrongReleaseManifestIdentity(
                  bootstrap,
                  'manifestVersion',
                ),
              },
              {
                code: 'RELEASE_MANIFEST_ENVELOPE_MISMATCH',
                compiled: wrongReleaseManifestIdentity(
                  bootstrap,
                  'policyModelVersion',
                ),
              },
              {
                code: 'RELEASE_MANIFEST_ENVELOPE_MISMATCH',
                compiled: missingReleaseManifestEnvelopeFields(bootstrap),
              },
              {
                code: 'PROJECTION_MANIFEST_LINK_MISMATCH',
                compiled: wrongProjectionVersion(
                  bootstrap,
                  'chunkingSchemeVersion',
                ),
              },
              {
                code: 'PROJECTION_MANIFEST_LINK_MISMATCH',
                compiled: wrongProjectionVersion(bootstrap, 'manifestVersion'),
              },
              {
                code: 'PROJECTION_MANIFEST_LINK_MISMATCH',
                compiled: wrongProjectionVersion(
                  bootstrap,
                  'outputProtocolVersion',
                ),
              },
              {
                code: 'PROJECTION_MANIFEST_LINK_MISMATCH',
                compiled: wrongProjectionReaderProtocolVersion(bootstrap),
              },
              {
                code: 'PROJECTION_MANIFEST_LINK_MISMATCH',
                compiled: wrongProjectionSemanticDigest(bootstrap),
              },
              {
                code: 'PROJECTION_CHUNK_LINK_MISMATCH',
                compiled: wrongChunkDescriptorVersion(bootstrap),
              },
              {
                code: 'COMPILER_ATTESTATION_MISMATCH',
                compiled: wrongAttestationIdentity(bootstrap, 'compileMode'),
              },
              {
                code: 'COMPILER_ATTESTATION_MISMATCH',
                compiled: wrongAttestationIdentity(
                  bootstrap,
                  'incrementalEquivalenceInvariant',
                ),
              },
              {
                code: 'COMPILE_RESULT_NOT_SUCCESSFUL',
                compiled: wrongCompiledBundleKind(bootstrap),
              },
              {
                code: 'COMPILE_RESULT_NOT_SUCCESSFUL',
                compiled: wrongSuccessfulDiagnostics(bootstrap),
              },
            ];

            for (const [index, fixture] of cases.entries()) {
              await assert.rejects(
                repository.registerTenantRelease(
                  contextA,
                  releaseCommand(
                    contextA,
                    minted(
                      `c4000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
                    ),
                    revisionA,
                    minted(
                      `c5000000-0000-4000-8000-${String(index + 1).padStart(12, '0')}`,
                    ),
                    fixture.compiled,
                  ),
                ),
                (error: unknown) =>
                  error instanceof ReleasePersistenceIntegrityError &&
                  error.code === fixture.code,
              );
              assert.equal(await releaseCount(pool), initialRoots);
            }

            await assert.rejects(
              repository.registerTenantRelease(contextA, {
                ...releaseCommand(
                  contextA,
                  minted('c4000000-0000-4000-8000-000000000010'),
                  revisionA,
                  minted('c5000000-0000-4000-8000-000000000010'),
                  bootstrap,
                ),
                environmentId: environmentAPreview,
              }),
              ReleasePersistenceIdentityError,
            );
            await assert.rejects(
              repository.registerTenantRelease(
                contextA,
                releaseCommand(
                  contextA,
                  minted('c4000000-0000-4000-8000-000000000011'),
                  revisionB,
                  minted('c5000000-0000-4000-8000-000000000011'),
                  bootstrap,
                ),
              ),
              (error: unknown) =>
                error instanceof ReleasePersistenceIntegrityError &&
                error.code === 'REVISION_NOT_FOUND',
            );
            assert.equal(await releaseCount(pool), initialRoots);
          },
        );

        await t.test(
          'database privileges and rules deny mutation and hash-oracle reads',
          async () => {
            await assert.rejects(
              withTrustedRequestTransaction(
                runtimePool,
                contextA,
                async (client) =>
                  client.query(
                    `UPDATE platform.tenant_releases
                      SET compiler_version = 'changed'
                    WHERE release_id = $1`,
                    [releaseA],
                  ),
              ),
              /permission denied/,
            );
            await assert.rejects(
              withTrustedRequestTransaction(
                runtimePool,
                contextA,
                async (client) =>
                  client.query(
                    'DELETE FROM platform.tenant_releases WHERE release_id = $1',
                    [releaseA],
                  ),
              ),
              /permission denied/,
            );

            const admin = await pool.connect();
            try {
              const privileges = await admin.query<{
                blob_select: boolean;
                release_delete: boolean;
                release_insert: boolean;
                release_select: boolean;
                release_update: boolean;
              }>(`
              SELECT has_table_privilege(
                       'north_star_runtime',
                       'platform.release_artifact_blobs',
                       'SELECT'
                     ) AS blob_select,
                     has_table_privilege(
                       'north_star_runtime',
                       'platform.tenant_releases',
                       'SELECT'
                     ) AS release_select,
                     has_table_privilege(
                       'north_star_runtime',
                       'platform.tenant_releases',
                       'INSERT'
                     ) AS release_insert,
                     has_table_privilege(
                       'north_star_runtime',
                       'platform.tenant_releases',
                       'UPDATE'
                     ) AS release_update,
                     has_table_privilege(
                       'north_star_runtime',
                       'platform.tenant_releases',
                       'DELETE'
                     ) AS release_delete
            `);
              assert.deepEqual(privileges.rows[0], {
                blob_select: false,
                release_delete: false,
                release_insert: true,
                release_select: true,
                release_update: false,
              });
              const policyCommands = await admin.query<{
                command: string;
              }>(`
              SELECT cmd AS command
                FROM pg_catalog.pg_policies
               WHERE schemaname = 'platform'
                 AND tablename IN (
                   'app_package_revisions',
                   'tenant_releases',
                   'tenant_release_artifact_links',
                   'tenant_release_projection_links',
                   'tenant_release_chunk_links'
                 )
               ORDER BY tablename, policyname
            `);
              assert.deepEqual(
                policyCommands.rows.map(({ command }) => command),
                [
                  'INSERT',
                  'SELECT',
                  'INSERT',
                  'SELECT',
                  'INSERT',
                  'SELECT',
                  'INSERT',
                  'SELECT',
                  'INSERT',
                  'SELECT',
                ],
              );

              for (const statement of [
                `UPDATE platform.app_package_revisions
                  SET provenance = 'changed'
                WHERE revision_id = '${revisionA}'`,
                `DELETE FROM platform.tenant_releases
                WHERE release_id = '${releaseA}'`,
                `UPDATE platform.release_artifact_blobs
                  SET domain_tag = 'changed'
                WHERE content_hash = '${bootstrap.releaseRoot}'`,
                `DELETE FROM platform.tenant_release_artifact_links
                WHERE release_id = '${releaseA}'`,
              ]) {
                await assert.rejects(
                  admin.query(statement),
                  /immutable_release_write_guard_reject|violates check constraint/,
                );
              }
              const rules = await admin.query<{ count: string }>(`
              SELECT count(*)
                FROM pg_catalog.pg_rewrite rewrite
                JOIN pg_catalog.pg_class relation
                  ON relation.oid = rewrite.ev_class
                JOIN pg_catalog.pg_namespace namespace
                  ON namespace.oid = relation.relnamespace
               WHERE namespace.nspname = 'platform'
                 AND rewrite.rulename ~ '_reject_(update|delete)$'
                 AND relation.relname IN (
                   'app_package_revisions',
                   'release_artifact_blobs',
                   'tenant_releases',
                   'tenant_release_artifact_links',
                   'tenant_release_projection_links',
                   'tenant_release_chunk_links'
                 )
            `);
              assert.equal(rules.rows[0]?.count, '12');
            } finally {
              admin.release();
            }
          },
        );

        await t.test(
          'database collision guard compares bytes and metadata',
          async () => {
            const artifact = bootstrap.bundle.artifacts[0];
            assert.ok(artifact);
            await assert.rejects(
              withTrustedRequestTransaction(
                runtimePool,
                contextA,
                async (client) =>
                  client.query(
                    'SELECT platform.stage_release_artifact($1, $2, $3, $4, $5)',
                    [
                      artifact.contentHash,
                      artifact.artifactKind,
                      artifact.domainTag,
                      artifact.mediaType,
                      Buffer.from([...artifact.canonicalBytes, 0]),
                    ],
                  ),
              ),
              /content-address collision/,
            );
          },
        );
      } finally {
        await runtimePool.end();
      }
    },
  );
});

test('release admission refuses a company access index whose release understates its reader floor', async (t) => {
  const { compiled: candidate, normalizedDefinitionBytes: bytes } =
    await compileReportFixture([
      {
        kind: 'addRecordType',
        label: 'Inspection',
        companyOwnership: 'entityOwned',
        companyAccessIndex: 'scopeRecordId/v1',
        fields: [{ label: 'Name', type: 'text' }],
      },
    ]);
  const understated = rewriteProjectionPayload(
    candidate,
    PROJECTION_FAMILY_IDS.surfaceManifest,
    () => {},
    COMPANY_ACCESS_INDEX_READER - 1,
  );
  const context = await contextFor(requestEntry(), 'session-a');
  const pool = new pg.Pool();
  t.after(() => pool.end());
  t.mock.method(pool, 'connect', () => {
    throw new Error('Understated candidate reached the staging transaction');
  });
  const repository = new PostgresImmutableReleaseRepository(pool);
  t.mock.method(repository, 'getAppPackageRevision', async () => ({
    ...revisionCommand(context, revisionA, bytes),
    createdAt: '2026-11-20T00:00:00.000Z',
  }));
  await assert.rejects(
    repository.stageTenantReleaseCandidate(context, {
      appPackageRevisionId: revisionA,
      compiledRelease: understated,
      createdBy: context.principalId,
      environmentId: context.environmentId,
      releaseId: releaseA,
      tenantId: context.tenantId,
    }),
    { code: 'REPORT_INDEX_READER_MISMATCH' },
  );
});

test('release admission refuses logical field bindings or a reader floor that disagree with the declaration', async (t) => {
  const shipment = {
    kind: 'addRecordType',
    label: 'Shipment',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Rate', type: 'decimal', scale: 4 },
    ],
  };
  const declaring = await compileReportFixture([shipment as never]);
  const plain = await compileReportFixture([
    { ...shipment, fields: [{ label: 'Name', type: 'text' }] } as never,
  ]);
  const surface = PROJECTION_FAMILY_IDS.surfaceManifest;
  const floorOf = (compiled: CompileSuccess) =>
    compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) => familyId === surface,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(floorOf(declaring.compiled), LOGICAL_FIELD_READER);
  const context = await contextFor(requestEntry(), 'session-a');
  const pool = new pg.Pool();
  t.after(() => pool.end());
  t.mock.method(pool, 'connect', () => {
    throw new Error('A disagreeing candidate reached the staging transaction');
  });
  const repository = new PostgresImmutableReleaseRepository(pool);
  for (const [reason, candidate, bytes, code] of [
    [
      'a widened scale',
      rewriteProjectionPayload(declaring.compiled, surface, (payload) => {
        (payload.logicalFieldBindings as { scale?: number }[])[0]!.scale = 2;
      }),
      declaring.normalizedDefinitionBytes,
      'LOGICAL_FIELD_PROJECTION_CONTRACT_MISMATCH',
    ],
    [
      'an understated floor',
      rewriteProjectionPayload(
        declaring.compiled,
        surface,
        () => {},
        floorOf(plain.compiled),
      ),
      declaring.normalizedDefinitionBytes,
      'LOGICAL_FIELD_READER_MISMATCH',
    ],
    [
      'the rung without a declaration',
      rewriteProjectionPayload(
        plain.compiled,
        surface,
        () => {},
        LOGICAL_FIELD_READER,
      ),
      plain.normalizedDefinitionBytes,
      'LOGICAL_FIELD_READER_MISMATCH',
    ],
  ] as const) {
    const stored = t.mock.method(
      repository,
      'getAppPackageRevision',
      async () => ({
        ...revisionCommand(context, revisionA, bytes),
        createdAt: '2026-11-23T00:00:00.000Z',
      }),
    );
    await assert.rejects(
      repository.stageTenantReleaseCandidate(context, {
        appPackageRevisionId: revisionA,
        compiledRelease: candidate,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId: releaseA,
        tenantId: context.tenantId,
      }),
      { code },
      reason,
    );
    stored.mock.restore();
  }
});

test('release admission refuses a line logical release below the line rung, and the line rung without one', async (t) => {
  // CUSTOMIZE-6 slice 2: logical fields on a line table (and a line amount
  // read from the header currency) need the line rung at activation too.
  const order = {
    kind: 'addRecordType',
    label: 'Work order',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text' },
      { label: 'Currency', type: 'currency' },
    ],
  };
  const lines = {
    kind: 'addLineTable',
    entity: 'northstar.app:entity.custom_work_order',
    label: 'Lines',
    fields: [
      { label: 'Task', type: 'text' },
      {
        label: 'Rate',
        type: 'money',
        currency: { kind: 'stored', fieldLabel: 'Currency' },
      },
    ],
  };
  const lined = await compileReportFixture([
    { kind: 'changeSet', patches: [order, lines] },
  ] as never);
  const header = await compileReportFixture([order] as never);
  const surface = PROJECTION_FAMILY_IDS.surfaceManifest;
  const floorOf = (compiled: CompileSuccess) =>
    compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) => familyId === surface,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(floorOf(lined.compiled), LINE_LOGICAL_FIELD_READER);
  assert.equal(floorOf(header.compiled), LOGICAL_FIELD_READER);
  const context = await contextFor(requestEntry(), 'session-a');
  const pool = new pg.Pool();
  t.after(() => pool.end());
  t.mock.method(pool, 'connect', () => {
    throw new Error('A disagreeing candidate reached the staging transaction');
  });
  const repository = new PostgresImmutableReleaseRepository(pool);
  for (const [reason, candidate, bytes] of [
    [
      'a line release below the line rung',
      rewriteProjectionPayload(
        lined.compiled,
        surface,
        () => {},
        LOGICAL_FIELD_READER,
      ),
      lined.normalizedDefinitionBytes,
    ],
    [
      'the line rung without line fields',
      rewriteProjectionPayload(
        header.compiled,
        surface,
        () => {},
        LINE_LOGICAL_FIELD_READER,
      ),
      header.normalizedDefinitionBytes,
    ],
  ] as const) {
    const stored = t.mock.method(
      repository,
      'getAppPackageRevision',
      async () => ({
        ...revisionCommand(context, revisionA, bytes),
        createdAt: '2026-11-25T00:00:00.000Z',
      }),
    );
    await assert.rejects(
      repository.stageTenantReleaseCandidate(context, {
        appPackageRevisionId: revisionA,
        compiledRelease: candidate,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId: releaseA,
        tenantId: context.tenantId,
      }),
      { code: 'LOGICAL_FIELD_READER_MISMATCH' },
      reason,
    );
    stored.mock.restore();
  }
});

test('release admission refuses a booked-on view below the membership rung, and the membership rung without one', async (t) => {
  // X17-DISPATCH-S2: a saved view that keeps only the viewer's booked jobs
  // needs a surface reader that applies membership; the rung alone is refused.
  const { dispatchRelease, myJobsDefinition, id } =
    await import('../helpers/dispatch-definition.js');
  const { parseSerializedRelease } =
    await import('../../packages/customization/src/release-envelope.js');
  const compile = (withView: boolean) => {
    const definition = myJobsDefinition();
    if (!withView)
      for (const surface of definition.authored.surfaces as {
        surfaceId: string;
        list?: { views: { viewId: string }[] };
      }[])
        if (surface.surfaceId === id('surface', definition.job + '_list'))
          surface.list!.views = surface.list!.views.filter(
            (view) => view.viewId !== definition.mine,
          );
    const { applications } = dispatchRelease(definition.authored) as {
      applications: unknown[];
    };
    return parseSerializedRelease(applications.at(-1) as never);
  };
  const booked = compile(true);
  const plain = compile(false);
  const surface = PROJECTION_FAMILY_IDS.surfaceManifest;
  const floorOf = (compiled: CompileSuccess) =>
    compiled.bundle.releaseManifest.projections.find(
      ({ familyId }) => familyId === surface,
    )!.requiredRuntimeCapability.minimumVersion;
  assert.equal(floorOf(booked.compiled), MEMBERSHIP_VIEW_SURFACE_READER);
  assert.ok(floorOf(plain.compiled) < MEMBERSHIP_VIEW_SURFACE_READER);
  const context = await contextFor(requestEntry(), 'session-a');
  const pool = new pg.Pool();
  t.after(() => pool.end());
  t.mock.method(pool, 'connect', () => {
    throw new Error('A disagreeing candidate reached the staging transaction');
  });
  const repository = new PostgresImmutableReleaseRepository(pool);
  for (const [reason, candidate, bytes] of [
    [
      'a booked-on view below the membership rung',
      rewriteProjectionPayload(
        booked.compiled,
        surface,
        () => {},
        floorOf(plain.compiled),
      ),
      booked.normalizedDefinitionBytes,
    ],
    [
      'the membership rung without a booked-on view',
      rewriteProjectionPayload(
        plain.compiled,
        surface,
        () => {},
        MEMBERSHIP_VIEW_SURFACE_READER,
      ),
      plain.normalizedDefinitionBytes,
    ],
  ] as const) {
    const stored = t.mock.method(
      repository,
      'getAppPackageRevision',
      async () => ({
        ...revisionCommand(context, revisionA, bytes),
        createdAt: '2026-12-06T00:00:00.000Z',
      }),
    );
    await assert.rejects(
      repository.stageTenantReleaseCandidate(context, {
        appPackageRevisionId: revisionA,
        compiledRelease: candidate,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId: releaseA,
        tenantId: context.tenantId,
      }),
      { code: 'MEMBERSHIP_VIEW_READER_MISMATCH' },
      reason,
    );
    stored.mock.restore();
  }
});

test('release admission binds every line transition header guard to the stored definition', async (t) => {
  // LINE-ROWS-1 (guard review Q3): a line move's compiled parentStates is
  // the one the stored definition derives. Forged bytes that widen the
  // header states, name another header field, or drop the guard are refused
  // by name; the floor stays 12, so only this binding can refuse them.
  const ns = 'northstar.app';
  const fixture = await compileReportFixture([
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addRecordType',
          label: 'Job',
          companyOwnership: 'entityOwned',
          fields: [{ label: 'Name', type: 'text', required: true }],
        },
        {
          kind: 'addLineTable',
          entity: `${ns}:entity.custom_job`,
          label: 'Tasks',
          fields: [{ label: 'Description', type: 'text' }],
        },
        {
          kind: 'declareLifecycle',
          entity: `${ns}:entity.custom_job`,
          initial: 'Planned',
          states: [
            { label: 'Planned' },
            { label: 'Active' },
            { label: 'Closed' },
          ],
          transitions: [
            { label: 'Start', from: 'Planned', to: 'Active' },
            { label: 'Close', from: 'Active', to: 'Closed' },
          ],
        },
        {
          kind: 'declareLifecycle',
          entity: `${ns}:entity.custom_job_lines`,
          initial: 'Booked',
          states: [{ label: 'Booked' }, { label: 'Out' }],
          transitions: [{ label: 'Deliver', from: 'Booked', to: 'Out' }],
        },
      ],
    },
  ] as never);
  const catalogFamily = PROJECTION_FAMILY_IDS.operationCatalog;
  const reference = fixture.compiled.bundle.releaseManifest.projections.find(
    ({ familyId }) => familyId === catalogFamily,
  )!;
  assert.equal(
    reference.requiredRuntimeCapability.minimumVersion,
    LINE_TRANSITION_OPERATION_READER,
  );
  const definition = parseNormalizedApplicationPackageJson(
    fixture.normalizedDefinitionBytes,
  );
  const closed = definition.stateMachines
    .find(({ entity }) => entity.targetId === `${ns}:entity.custom_job`)!
    .states.map(({ stateId }) => stateId)
    .find((stateId) => stateId.endsWith('closed'))!;
  assert.ok(closed);
  type Guarded = {
    parentStates?: { stateFieldId: string; stateIds: string[] };
  };
  const forge = (mutate: (guarded: Guarded) => void) =>
    rewriteProjectionPayload(fixture.compiled, catalogFamily, (payload) => {
      const guarded = (payload.operations as Guarded[]).filter((operation) =>
        Object.hasOwn(operation, 'parentStates'),
      );
      assert.equal(guarded.length, 1);
      mutate(guarded[0]!);
    });
  const context = await contextFor(requestEntry(), 'session-a');
  const pool = new pg.Pool();
  t.after(() => pool.end());
  const reached = 'A candidate reached the staging transaction';
  t.mock.method(pool, 'connect', () => {
    throw new Error(reached);
  });
  const repository = new PostgresImmutableReleaseRepository(pool);
  t.mock.method(repository, 'getAppPackageRevision', async () => ({
    ...revisionCommand(context, revisionA, fixture.normalizedDefinitionBytes),
    createdAt: '2026-11-28T00:00:00.000Z',
  }));
  const stage = (candidate: CompileSuccess) =>
    repository.stageTenantReleaseCandidate(context, {
      appPackageRevisionId: revisionA,
      compiledRelease: candidate,
      createdBy: context.principalId,
      environmentId: context.environmentId,
      releaseId: releaseA,
      tenantId: context.tenantId,
    });
  // The honest catalog passes admission and reaches the transaction.
  await assert.rejects(stage(fixture.compiled), { message: reached });
  for (const [reason, candidate] of [
    [
      'a closed header state added',
      forge((guarded) => {
        guarded.parentStates!.stateIds = [
          ...guarded.parentStates!.stateIds,
          closed,
        ].sort();
      }),
    ],
    [
      'another header field named',
      forge((guarded) => {
        guarded.parentStates!.stateFieldId = `${ns}:field.custom_job_name`;
      }),
    ],
    [
      'the guard dropped',
      forge((guarded) => {
        delete guarded.parentStates;
      }),
    ],
  ] as const) {
    await assert.rejects(
      stage(candidate),
      { code: 'LINE_TRANSITION_PROJECTION_CONTRACT_MISMATCH' },
      `a forged parentStates was admitted: ${reason}`,
    );
  }
});

test('X12 fix round 2: release admission binds every pinned derived value and derived total to the stored definition, both ways', async (t) => {
  // X12-check B4: a hash-consistent catalog cannot default an absent subtotal,
  // substitute an operand, drop an absence default, reorder a chain, or drop
  // or add a pin. The floors stay as declared, so only this binding refuses.
  const fixture = parseCompiledRelease(
    rentalApplication(chainAuthored()),
  ).application;
  type Pinned = {
    readonly fieldId: string;
    expression: Record<string, unknown>;
    absentAs?: Record<string, string>;
  };
  type Query = { queryId: string; queryType: string; derivedTotals?: Pinned[] };
  type Operation = { inputContract?: { derivedFields?: Pinned[] } };
  const forgeQueries = (mutate: (queries: Query[]) => void) =>
    rewriteProjectionPayload(
      fixture.compiled,
      PROJECTION_FAMILY_IDS.queryCatalog,
      (payload) => mutate(payload.queries as Query[]),
    );
  const forgeOperations = (mutate: (pinned: Operation[]) => void) =>
    rewriteProjectionPayload(
      fixture.compiled,
      PROJECTION_FAMILY_IDS.operationCatalog,
      (payload) =>
        mutate(
          (payload.operations as Operation[]).filter(
            (operation) => operation.inputContract?.derivedFields,
          ),
        ),
    );
  const totalled = (queries: Query[]) => {
    const found = queries.filter((query) => query.derivedTotals);
    assert.ok(found.length > 0, 'the fixture pins a derived total');
    return found;
  };
  const grandTotal = (query: Query) =>
    query.derivedTotals!.find(({ fieldId }) => fieldId === GRAND_TOTAL)!;
  const context = await contextFor(requestEntry(), 'session-a');
  const pool = new pg.Pool();
  t.after(() => pool.end());
  const reached = 'A candidate reached the staging transaction';
  t.mock.method(pool, 'connect', () => {
    throw new Error(reached);
  });
  const repository = new PostgresImmutableReleaseRepository(pool);
  t.mock.method(repository, 'getAppPackageRevision', async () => ({
    ...revisionCommand(context, revisionA, fixture.normalizedDefinitionBytes),
    createdAt: '2026-11-29T00:00:00.000Z',
  }));
  const stage = (candidate: CompileSuccess) =>
    repository.stageTenantReleaseCandidate(context, {
      appPackageRevisionId: revisionA,
      compiledRelease: candidate,
      createdBy: context.principalId,
      environmentId: context.environmentId,
      releaseId: releaseA,
      tenantId: context.tenantId,
    });
  // The honest catalogs pass admission and reach the transaction.
  await assert.rejects(stage(fixture.compiled), { message: reached });
  for (const [reason, candidate] of [
    [
      'an absent subtotal defaulted to zero',
      forgeQueries((queries) => {
        for (const query of totalled(queries)) {
          const entry = grandTotal(query);
          entry.absentAs = { ...entry.absentAs, [SUBTOTAL]: '0' };
        }
      }),
    ],
    [
      'the derived totals dropped from a get',
      forgeQueries((queries) => {
        delete totalled(queries)[0]!.derivedTotals;
      }),
    ],
    [
      'a derived total pinned on a get that reads no totals',
      forgeQueries((queries) => {
        const pinned = totalled(queries)[0]!.derivedTotals!;
        const bare = queries.find(
          (query) => !query.derivedTotals && query.queryType === 'list',
        );
        assert.ok(bare);
        bare.derivedTotals = pinned;
      }),
    ],
    [
      'an operand substituted in a stored derived value',
      forgeOperations((operations) => {
        assert.ok(operations.length > 0, 'the fixture pins derived values');
        for (const operation of operations) {
          const net = operation.inputContract!.derivedFields!.find(
            ({ fieldId }) => fieldId === LINE_NET,
          )!;
          net.expression = {
            ...net.expression,
            right: { kind: 'field', fieldId: l('daily_rate') },
          };
        }
      }),
    ],
    [
      'an absence default dropped from a stored derived value',
      forgeOperations((operations) => {
        for (const operation of operations) {
          const allowance = operation.inputContract!.derivedFields!.find(
            ({ fieldId }) => fieldId === LINE_DISCOUNT,
          )!;
          assert.ok(allowance.absentAs);
          delete allowance.absentAs;
        }
      }),
    ],
    [
      'the stored derived values dropped from a write',
      forgeOperations((operations) => {
        delete operations[0]!.inputContract!.derivedFields;
      }),
    ],
  ] as const) {
    await assert.rejects(
      stage(candidate),
      { code: 'DERIVED_VALUE_PROJECTION_CONTRACT_MISMATCH' },
      `a forged derived pin was admitted: ${reason}`,
    );
  }
});

test('release admission refuses a write contract whose allowed values disagree with the declaration', async (t) => {
  // CUSTOMIZE-6 slice 2 (slice-1 follow-up): activation compares every write
  // contract's allowedTexts with the field's declared allowed values.
  const declaring = await compileReportFixture([
    {
      kind: 'addRecordType',
      label: 'Work order',
      companyOwnership: 'entityOwned',
      fields: [
        { label: 'Name', type: 'text' },
        { label: 'Currency', type: 'currency' },
      ],
    },
  ] as never);
  const currency = 'northstar.app:field.custom_work_order_currency';
  const candidate = rewriteProjectionPayload(
    declaring.compiled,
    PROJECTION_FAMILY_IDS.operationCatalog,
    (payload) => {
      let widened = 0;
      for (const operation of payload.operations as {
        inputContract?: { fields?: Record<string, unknown>[] };
      }[])
        for (const field of operation.inputContract?.fields ?? [])
          if (field.fieldId === currency) {
            field.allowedTexts = ['CAD', 'USD', 'GBP'];
            widened += 1;
          }
      assert.ok(widened > 0, 'no write contract carries the currency');
    },
  );
  const context = await contextFor(requestEntry(), 'session-a');
  const pool = new pg.Pool();
  t.after(() => pool.end());
  t.mock.method(pool, 'connect', () => {
    throw new Error('A widened contract reached the staging transaction');
  });
  const repository = new PostgresImmutableReleaseRepository(pool);
  t.mock.method(repository, 'getAppPackageRevision', async () => ({
    ...revisionCommand(context, revisionA, declaring.normalizedDefinitionBytes),
    createdAt: '2026-11-25T00:00:00.000Z',
  }));
  await assert.rejects(
    repository.stageTenantReleaseCandidate(context, {
      appPackageRevisionId: revisionA,
      compiledRelease: candidate,
      createdBy: context.principalId,
      environmentId: context.environmentId,
      releaseId: releaseA,
      tenantId: context.tenantId,
    }),
    { code: 'LOGICAL_FIELD_PROJECTION_CONTRACT_MISMATCH' },
    'a widened write contract was admitted',
  );
});

test('release admission requires the formula projection and its mandatory reader only on a declaring revision', async (t) => {
  const authored = parseVersionedAuthoredApplicationPackageJson(
    readFileSync('apps/web/release/app.authored.json'),
  );
  assert.equal(authored.languageVersion, 'v6');
  const base = normalizeApplicationPackage(authored);
  const target = customizationTargets(base).calculatedDisplayTargets?.find(
    ({ recordSurfaceId }) =>
      recordSurfaceId === 'northstar.app:surface.item_detail',
  );
  assert.ok(target);
  const patch = calculatedDisplayDraft(target, {
    label: 'Margin CAD',
    operator: 'subtract',
    leftFieldId: 'northstar.app:field.item_price_cad',
    rightFieldId: 'northstar.app:field.item_standard_cost_cad',
    listSurfaceId: 'northstar.app:surface.item_list',
  });
  const plainBytes = canonicalizeAndHash(base).bytes;
  const declaringBytes = canonicalizeAndHash(
    normalizeApplicationPackage({
      ...authored,
      calculatedDisplayFields: [patch.field],
    }),
  ).bytes;
  const declaring = mustCompile(declaringBytes);
  const formula = declaring.bundle.releaseManifest.projections.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.formulaRule,
  );
  assert.ok(formula);
  const undeclared = mustCompile(plainBytes);
  undeclared.bundle.releaseManifest.projections.push(formula);
  const missingProjection = structuredClone(declaring);
  missingProjection.bundle.releaseManifest.projections =
    missingProjection.bundle.releaseManifest.projections.filter(
      ({ familyId }) => familyId !== PROJECTION_FAMILY_IDS.formulaRule,
    );
  const missingConsumer = structuredClone(declaring);
  const query = missingConsumer.bundle.releaseManifest.projections.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.queryCatalog,
  );
  assert.ok(query);
  query.requiredRuntimeCapability.minimumVersion = 3;

  const context = await contextFor(requestEntry(), 'session-a');
  const pool = new pg.Pool();
  t.after(() => pool.end());
  const repository = new PostgresImmutableReleaseRepository(pool);
  for (const [reason, candidate, revision] of [
    ['undeclared projection', undeclared, plainBytes],
    ['missing projection', missingProjection, declaringBytes],
    ['missing consumer floor', missingConsumer, declaringBytes],
  ] as const) {
    const stored = t.mock.method(
      repository,
      'getAppPackageRevision',
      async () => ({
        ...revisionCommand(context, revisionA, revision),
        createdAt: '2026-11-19T00:00:00.000Z',
      }),
    );
    await assert.rejects(
      repository.stageTenantReleaseCandidate(context, {
        appPackageRevisionId: revisionA,
        compiledRelease: rebuildReleaseRoot(candidate),
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId: releaseA,
        tenantId: context.tenantId,
      }),
      { code: 'FORMULA_PROJECTION_CONTRACT_MISMATCH' },
      reason,
    );
    stored.mock.restore();
  }
});

function partitionVerificationPlan(): VerificationPlanPayloadV1 {
  return Object.freeze({
    kind: 'verificationPlanPayload',
    scenarios: Object.freeze([
      Object.freeze({
        entityId: 'fixture:entity.executable',
        kind: 'searchableExclusion' as const,
        probePolarity: 'positiveAndNegative' as const,
        provider: 'realPostgresql' as const,
        scenarioFingerprint: 'a'.repeat(64),
        scenarioId: 'fixture:verification-scenario.executable',
        schemaVersion: VERIFICATION_SCENARIO_VERSION,
        subjectId: 'fixture:field.executable_notes',
      }),
      Object.freeze({
        entityId: 'fixture:entity.fact',
        kind: 'searchableExclusion' as const,
        probePolarity: 'positiveAndNegative' as const,
        provider: 'realPostgresql' as const,
        scenarioFingerprint: 'b'.repeat(64),
        scenarioId: 'fixture:verification-scenario.fact',
        schemaVersion: VERIFICATION_SCENARIO_VERSION,
        subjectId: 'fixture:field.fact_recorded_at',
      }),
      Object.freeze({
        entityId: 'fixture:entity.transaction',
        kind: 'searchableExclusion' as const,
        probePolarity: 'positiveAndNegative' as const,
        provider: 'realPostgresql' as const,
        scenarioFingerprint: 'c'.repeat(64),
        scenarioId: 'fixture:verification-scenario.transaction',
        schemaVersion: VERIFICATION_SCENARIO_VERSION,
        subjectId: 'fixture:field.transaction_legal_entity',
      }),
    ]),
    schemaVersion: VERIFICATION_PLAN_PAYLOAD_VERSION,
  });
}

class ScopeOmissionProbeExecutor
  implements SemanticOperationExecutor, SemanticQueryExecutor
{
  calls = 0;

  execute(
    request: SemanticQueryExecutionRequest,
  ): Promise<SemanticQueryResultEnvelope>;
  execute(
    request: SemanticOperationExecutionRequest,
  ): Promise<SemanticOperationResultEnvelope>;
  execute(
    _request: SemanticOperationExecutionRequest | SemanticQueryExecutionRequest,
  ): Promise<never> {
    void _request;
    this.calls += 1;
    return Promise.reject(
      new Error('scope omission reached the semantic executor'),
    );
  }

  recordNonAccepted(
    _request: SemanticOperationNonAcceptedRequest,
  ): Promise<void> {
    void _request;
    return Promise.resolve();
  }
}

function partitionVerificationCommand(): VerificationExecutionCommand {
  return Object.freeze({
    artifactClosureDigest: 'd'.repeat(64),
    providerRunId: 'postgres-verification:partition-control',
    releaseRoot: 'e'.repeat(64),
    verificationPlanArtifactRoot: 'f'.repeat(64),
    verificationPlanSemanticDigest: '1'.repeat(64),
  });
}

function resignPartitionedResultSet(
  value: PartitionedVerificationResultSet,
): PartitionedVerificationResultSet {
  const { resultSetDigest: priorDigest, ...payload } = value;
  void priorDigest;
  const resultSetDigest = createHash('sha256')
    .update(payload.schemaVersion, 'utf8')
    .update(Uint8Array.of(0))
    .update(canonicalize(payload), 'utf8')
    .digest('hex');
  return Object.freeze({ ...payload, resultSetDigest });
}

function requestEntry(): AuthenticatedRequestEntryAdapter {
  return new AuthenticatedRequestEntryAdapter(async (request) => {
    const authorization = request.headers?.authorization;
    return typeof authorization === 'string'
      ? (identities.get(authorization) ?? null)
      : null;
  });
}

async function contextFor(
  entry: AuthenticatedRequestEntryAdapter,
  session: string,
): Promise<TrustedRequestContext> {
  return entry.enter({ headers: { authorization: session } });
}

function revisionCommand(
  context: TrustedRequestContext,
  revisionId: MintedUuid,
  desiredState: Uint8Array,
): StoreAppPackageRevisionCommand {
  const normalizedDefinition =
    parseNormalizedApplicationPackageJson(desiredState);
  const normalized = canonicalizeAndHash(normalizedDefinition);
  return {
    canonicalizationProfileVersion: CANONICALIZATION_PROFILE_VERSION,
    contentHash: normalized.contentHash,
    createdBy: context.principalId,
    desiredState,
    hashAlgorithm: CONTENT_HASH_ALGORITHM,
    languageVersion: normalizedDefinition.languageVersion,
    normalizationProfileVersion:
      normalizedDefinition.normalizationProfileVersion,
    parentRevisionId: null,
    provenance: 'firstParty',
    revisionId,
    schemaVersion: normalizedDefinition.schemaVersion,
    tenantId: context.tenantId,
  };
}

function releaseCommand(
  context: TrustedRequestContext,
  releaseId: MintedUuid,
  appPackageRevisionId: MintedUuid,
  verificationEvidenceId: MintedUuid,
  compiledRelease: CompileSuccess,
): RegisterTenantReleaseCommand<CompileSuccess> {
  return {
    appPackageRevisionId,
    compiledRelease,
    createdBy: context.principalId,
    environmentId: context.environmentId,
    releaseId,
    tenantId: context.tenantId,
    verificationEvidenceId,
  };
}

function mustCompile(bytes: Uint8Array): CompileSuccess {
  const compiled = compileApplication(compilerInput(bytes));
  if (compiled.status !== 'compiled') {
    throw new Error(JSON.stringify(compiled.diagnostics));
  }
  return compiled;
}

async function admitEmptyRelease(
  pool: pg.Pool,
  repository: PostgresImmutableReleaseRepository,
  context: TrustedRequestContext,
  command: RegisterTenantReleaseCommand<CompileSuccess>,
) {
  const staged = await repository.stageTenantReleaseCandidate(context, {
    appPackageRevisionId: command.appPackageRevisionId,
    compiledRelease: command.compiledRelease,
    createdBy: command.createdBy,
    environmentId: command.environmentId,
    releaseId: command.releaseId,
    tenantId: command.tenantId,
  });
  assert.equal(staged.verificationEvidenceId, command.verificationEvidenceId);
  await new PostgresReleaseVerificationService(
    pool,
  ).executeSemanticCandidateAndPersist(context, {
    compiledRelease: command.compiledRelease,
    evidenceId: staged.verificationEvidenceId,
    releaseId: command.releaseId,
  });
  return repository.registerTenantRelease(context, command);
}

function emptyRevisionBytes(
  bootstrapBytes: Uint8Array,
  version: string,
): Uint8Array {
  const definition = JSON.parse(
    new TextDecoder().decode(bootstrapBytes),
  ) as Record<string, unknown>;
  assert.ok(
    typeof definition.package === 'object' && definition.package !== null,
  );
  (definition.package as Record<string, unknown>).version = version;
  return new TextEncoder().encode(canonicalize(definition));
}

function assertReleaseBytes(
  stored: readonly {
    artifactKind: string;
    canonicalBytes: Uint8Array;
    contentHash: string;
    domainTag: string;
    mediaType: string;
  }[],
  compiled: CompileSuccess,
): void {
  const summary = (
    artifacts: readonly {
      artifactKind: string;
      canonicalBytes: Uint8Array;
      contentHash: string;
      domainTag: string;
      mediaType: string;
    }[],
  ) =>
    artifacts
      .map((artifact) => ({
        artifactKind: artifact.artifactKind,
        canonicalBytes: [...artifact.canonicalBytes],
        contentHash: artifact.contentHash,
        domainTag: artifact.domainTag,
        mediaType: artifact.mediaType,
      }))
      .toSorted((left, right) =>
        left.contentHash.localeCompare(right.contentHash),
      );
  assert.deepEqual(summary(stored), summary(compiled.bundle.artifacts));
}

function corruptArtifactByte(compiled: CompileSuccess): CompileSuccess {
  const clone = structuredClone(compiled);
  const artifact = clone.bundle.artifacts.find(
    (candidate) => candidate.artifactKind === 'projectionChunk',
  );
  assert.ok(artifact);
  artifact.canonicalBytes[0] = (artifact.canonicalBytes[0] ?? 0) ^ 1;
  return clone;
}

function removeArtifact(compiled: CompileSuccess): CompileSuccess {
  const clone = structuredClone(compiled);
  const removed = clone.bundle.artifacts.find(
    (artifact) => artifact.artifactKind === 'projectionChunk',
  );
  assert.ok(removed);
  clone.bundle.artifacts = clone.bundle.artifacts.filter(
    (artifact) => artifact.contentHash !== removed.contentHash,
  );
  clone.stagedArtifacts = clone.stagedArtifacts.filter(
    (artifact) => artifact.contentHash !== removed.contentHash,
  );
  return clone;
}

function wrongProjectionLink(compiled: CompileSuccess): CompileSuccess {
  const clone = structuredClone(compiled);
  const projection = clone.bundle.releaseManifest.projections[0];
  assert.ok(projection);
  projection.artifactRoot = '0'.repeat(64);
  return rebuildReleaseRoot(clone);
}

function rewriteProjectionPayload(
  compiled: CompileSuccess,
  familyId: string,
  mutate: (payload: Record<string, unknown>) => void,
  minimumVersion?: number,
): CompileSuccess {
  const clone = structuredClone(compiled);
  const reference = clone.bundle.releaseManifest.projections.find(
    (candidate) => candidate.familyId === familyId,
  );
  assert.ok(reference);
  const priorManifestRoot = reference.artifactRoot;
  const manifestArtifact = clone.bundle.artifacts.find(
    (candidate) => candidate.contentHash === priorManifestRoot,
  );
  assert.ok(manifestArtifact);
  const manifest = JSON.parse(
    new TextDecoder().decode(manifestArtifact.canonicalBytes),
  ) as ProjectionManifestEnvelope;
  if (minimumVersion !== undefined) {
    reference.requiredRuntimeCapability.minimumVersion = minimumVersion;
    manifest.requiredRuntimeCapability.minimumVersion = minimumVersion;
  }
  const descriptor = manifest.chunks[0];
  assert.ok(descriptor);
  const priorChunkRoot = descriptor.contentHash;
  const chunkArtifact = clone.bundle.artifacts.find(
    (candidate) => candidate.contentHash === priorChunkRoot,
  );
  assert.ok(chunkArtifact);
  const payload = JSON.parse(
    new TextDecoder().decode(chunkArtifact.canonicalBytes),
  ) as Record<string, unknown>;
  mutate(payload);
  const payloadBytes = new TextEncoder().encode(canonicalize(payload));
  const semanticDigest = hashBytes(
    `${HASH_DOMAINS.projectionSemantic}/${familyId}`,
    payloadBytes,
  );
  const chunkReplacement: ContentAddressedArtifact = {
    ...chunkArtifact,
    canonicalBytes: payloadBytes,
    contentHash: hashBytes(
      `${HASH_DOMAINS.projectionChunk}/${familyId}`,
      payloadBytes,
    ),
  };
  descriptor.byteLength = payloadBytes.byteLength;
  descriptor.contentHash = chunkReplacement.contentHash;
  manifest.semanticDigest = semanticDigest;
  const manifestBytes = new TextEncoder().encode(canonicalize(manifest));
  const manifestReplacement: ContentAddressedArtifact = {
    ...manifestArtifact,
    canonicalBytes: manifestBytes,
    contentHash: hashBytes(
      `${HASH_DOMAINS.projectionManifest}/${familyId}`,
      manifestBytes,
    ),
  };
  reference.artifactRoot = manifestReplacement.contentHash;
  reference.semanticDigest = semanticDigest;
  clone.bundle.releaseManifest.artifactClosure =
    clone.bundle.releaseManifest.artifactClosure
      .map((contentHash) =>
        contentHash === priorChunkRoot
          ? chunkReplacement.contentHash
          : contentHash === priorManifestRoot
            ? manifestReplacement.contentHash
            : contentHash,
      )
      .toSorted();
  clone.bundle.artifacts = replaceArtifact(
    replaceArtifact(clone.bundle.artifacts, priorChunkRoot, chunkReplacement),
    priorManifestRoot,
    manifestReplacement,
  );
  clone.stagedArtifacts = replaceArtifact(
    replaceArtifact(clone.stagedArtifacts, priorChunkRoot, chunkReplacement),
    priorManifestRoot,
    manifestReplacement,
  );
  const node = clone.bundle.nodeContracts.find(
    (candidate) => candidate.stableNodeId === `${reference.instanceId}.node`,
  );
  assert.ok(node);
  node.outputFingerprint = hashBytes(
    HASH_DOMAINS.nodeOutput,
    new TextEncoder().encode(
      canonicalize({
        artifactRoot: reference.artifactRoot,
        semanticDigest,
      }),
    ),
  );
  return rebuildReleaseRoot(clone);
}

function projectionPayload<T>(compiled: CompileSuccess, familyId: string): T {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (candidate) => candidate.familyId === familyId,
  );
  assert.ok(reference);
  const manifestArtifact = compiled.bundle.artifacts.find(
    (candidate) => candidate.contentHash === reference.artifactRoot,
  );
  assert.ok(manifestArtifact);
  const manifest = JSON.parse(
    new TextDecoder().decode(manifestArtifact.canonicalBytes),
  ) as ProjectionManifestEnvelope;
  const descriptor = manifest.chunks[0];
  assert.ok(descriptor);
  const chunkArtifact = compiled.bundle.artifacts.find(
    (candidate) => candidate.contentHash === descriptor.contentHash,
  );
  assert.ok(chunkArtifact);
  return JSON.parse(
    new TextDecoder().decode(chunkArtifact.canonicalBytes),
  ) as T;
}

function wrongArtifactDomain(compiled: CompileSuccess): CompileSuccess {
  const clone = structuredClone(compiled);
  const artifact = clone.bundle.artifacts.find(
    (candidate) => candidate.artifactKind === 'projectionManifest',
  );
  assert.ok(artifact);
  artifact.domainTag = HASH_DOMAINS.projectionChunk;
  return clone;
}

function wrongArtifactClosure(compiled: CompileSuccess): CompileSuccess {
  const clone = structuredClone(compiled);
  clone.bundle.releaseManifest.artifactClosure.pop();
  return rebuildReleaseRoot(clone);
}

function wrongAttestation(compiled: CompileSuccess): CompileSuccess {
  const clone = structuredClone(compiled);
  clone.attestation.inputDefinitionDigest = '0'.repeat(64);
  return clone;
}

function wrongReleaseManifestIdentity(
  compiled: CompileSuccess,
  field: 'manifestVersion' | 'policyModelVersion',
): CompileSuccess {
  const clone = structuredClone(compiled);
  const manifest = clone.bundle.releaseManifest as unknown as Record<
    string,
    unknown
  >;
  manifest[field] = `northstar.unsupported/${field}`;
  return rebuildReleaseRoot(clone);
}

function missingReleaseManifestEnvelopeFields(
  compiled: CompileSuccess,
): CompileSuccess {
  const clone = structuredClone(compiled);
  const manifest = clone.bundle.releaseManifest as unknown as Record<
    string,
    unknown
  >;
  delete manifest.capabilityFacts;
  delete manifest.semanticProfileDigest;
  return rebuildReleaseRoot(clone);
}

function wrongProjectionVersion(
  compiled: CompileSuccess,
  field: 'chunkingSchemeVersion' | 'manifestVersion' | 'outputProtocolVersion',
): CompileSuccess {
  return rebuildProjectionManifest(compiled, (reference, manifest) => {
    const mutableReference = reference as unknown as Record<string, unknown>;
    const mutableManifest = manifest as unknown as Record<string, unknown>;
    const unsupported = `northstar.unsupported/${field}`;
    mutableReference[field] = unsupported;
    mutableManifest[field] = unsupported;
  });
}

function wrongProjectionReaderProtocolVersion(
  compiled: CompileSuccess,
): CompileSuccess {
  return rebuildProjectionManifest(compiled, (reference, manifest) => {
    const referenceCompatibility = reference.compatibility as unknown as Record<
      string,
      unknown
    >;
    const manifestCompatibility = manifest.compatibility as unknown as Record<
      string,
      unknown
    >;
    const unsupported = 'northstar.unsupported/minimumReaderProtocolVersion';
    referenceCompatibility.minimumReaderProtocolVersion = unsupported;
    manifestCompatibility.minimumReaderProtocolVersion = unsupported;
  });
}

function wrongProjectionSemanticDigest(
  compiled: CompileSuccess,
): CompileSuccess {
  return rebuildProjectionManifest(compiled, (reference, manifest) => {
    const incorrectDigest = '0'.repeat(64);
    reference.semanticDigest = incorrectDigest;
    manifest.semanticDigest = incorrectDigest;
  });
}

function wrongChunkDescriptorVersion(compiled: CompileSuccess): CompileSuccess {
  return rebuildProjectionManifest(compiled, (_reference, manifest) => {
    const descriptor = manifest.chunks[0];
    assert.ok(descriptor);
    const mutableDescriptor = descriptor as unknown as Record<string, unknown>;
    mutableDescriptor.chunkDescriptorVersion =
      'northstar.unsupported/chunkDescriptorVersion';
  });
}

function rebuildProjectionManifest(
  compiled: CompileSuccess,
  mutate: (
    reference: ProjectionReference,
    manifest: ProjectionManifestEnvelope,
  ) => void,
): CompileSuccess {
  const clone = structuredClone(compiled);
  const reference = clone.bundle.releaseManifest.projections[0];
  assert.ok(reference);
  const priorRoot = reference.artifactRoot;
  const artifact = clone.bundle.artifacts.find(
    (candidate) => candidate.contentHash === priorRoot,
  );
  assert.ok(artifact);
  assert.equal(artifact.artifactKind, 'projectionManifest');
  const manifest = JSON.parse(
    new TextDecoder().decode(artifact.canonicalBytes),
  ) as ProjectionManifestEnvelope;
  mutate(reference, manifest);
  const bytes = new TextEncoder().encode(canonicalize(manifest));
  const replacement: ContentAddressedArtifact = {
    ...artifact,
    canonicalBytes: bytes,
    contentHash: hashBytes(artifact.domainTag, bytes),
  };
  reference.artifactRoot = replacement.contentHash;
  clone.bundle.releaseManifest.artifactClosure =
    clone.bundle.releaseManifest.artifactClosure
      .map((contentHash) =>
        contentHash === priorRoot ? replacement.contentHash : contentHash,
      )
      .toSorted();
  clone.bundle.artifacts = replaceArtifact(
    clone.bundle.artifacts,
    priorRoot,
    replacement,
  );
  clone.stagedArtifacts = replaceArtifact(
    clone.stagedArtifacts,
    priorRoot,
    replacement,
  );
  return rebuildReleaseRoot(clone);
}

function wrongAttestationIdentity(
  compiled: CompileSuccess,
  field: 'compileMode' | 'incrementalEquivalenceInvariant',
): CompileSuccess {
  const clone = structuredClone(compiled);
  const attestation = clone.attestation as unknown as Record<string, unknown>;
  attestation[field] = `northstar.unsupported/${field}`;
  return rehashAttestation(clone);
}

function wrongCompiledBundleKind(compiled: CompileSuccess): CompileSuccess {
  const clone = structuredClone(compiled);
  const bundle = clone.bundle as unknown as Record<string, unknown>;
  bundle.kind = 'unsupportedCompiledReleaseBundle';
  return clone;
}

function wrongSuccessfulDiagnostics(compiled: CompileSuccess): CompileSuccess {
  const clone = structuredClone(compiled);
  const success = clone as unknown as { diagnostics: unknown[] };
  success.diagnostics = [{ code: 'unexpected-success-diagnostic' }];
  return clone;
}

function doctoredRuntimeProjectionWithoutChangingContentAddress(
  compiled: CompileSuccess,
): CompileSuccess {
  const clone = structuredClone(compiled);
  const reference = clone.bundle.releaseManifest.projections.find(
    (projection) => projection.familyId === PROJECTION_FAMILY_IDS.queryCatalog,
  );
  assert.ok(reference);
  const manifestArtifact = clone.bundle.artifacts.find(
    (artifact) => artifact.contentHash === reference.artifactRoot,
  );
  assert.ok(manifestArtifact);
  const manifest = JSON.parse(
    new TextDecoder().decode(manifestArtifact.canonicalBytes),
  ) as ProjectionManifestEnvelope;
  const chunkHash = manifest.chunks[0]?.contentHash;
  assert.ok(chunkHash);
  const chunk = clone.bundle.artifacts.find(
    (artifact) => artifact.contentHash === chunkHash,
  );
  const stagedChunk = clone.stagedArtifacts.find(
    (artifact) => artifact.contentHash === chunkHash,
  );
  assert.ok(chunk);
  assert.ok(stagedChunk);
  const payload = JSON.parse(
    new TextDecoder().decode(chunk.canonicalBytes),
  ) as Record<string, unknown>;
  const doctoredBytes = new TextEncoder().encode(
    canonicalize({ ...payload, doctoredAfterStaging: true }),
  );
  chunk.canonicalBytes = doctoredBytes;
  stagedChunk.canonicalBytes = doctoredBytes;
  return clone;
}

function rebuildReleaseRoot(compiled: CompileSuccess): CompileSuccess {
  const bytes = new TextEncoder().encode(
    canonicalize(compiled.bundle.releaseManifest),
  );
  const root = hashBytes(HASH_DOMAINS.releaseManifest, bytes);
  const replacement: ContentAddressedArtifact = {
    artifactKind: 'releaseManifest',
    canonicalBytes: bytes,
    contentHash: root,
    domainTag: HASH_DOMAINS.releaseManifest,
    kind: 'contentAddressedArtifact',
    mediaType: 'application/vnd.northstar.canonical+json',
  };
  compiled.bundle.releaseManifestBytes = bytes;
  compiled.releaseRoot = root;
  compiled.bundle.artifacts = replaceRootArtifact(
    compiled.bundle.artifacts,
    replacement,
  );
  compiled.stagedArtifacts = replaceRootArtifact(
    compiled.stagedArtifacts,
    replacement,
  );
  compiled.attestation.releaseRoot = root;
  return rehashAttestation(compiled);
}

function rehashAttestation(compiled: CompileSuccess): CompileSuccess {
  const attestationBody: Record<string, unknown> = {
    ...compiled.attestation,
  };
  delete attestationBody.attestationDigest;
  compiled.attestation.attestationDigest = hashBytes(
    HASH_DOMAINS.compilerAttestation,
    new TextEncoder().encode(canonicalize(attestationBody)),
  );
  return compiled;
}

function replaceArtifact(
  artifacts: ContentAddressedArtifact[],
  priorHash: string,
  replacement: ContentAddressedArtifact,
): ContentAddressedArtifact[] {
  return artifacts.map((artifact) =>
    artifact.contentHash === priorHash ? replacement : artifact,
  );
}

function replaceRootArtifact(
  artifacts: ContentAddressedArtifact[],
  replacement: ContentAddressedArtifact,
): ContentAddressedArtifact[] {
  return artifacts.map((artifact) =>
    artifact.artifactKind === 'releaseManifest' ? replacement : artifact,
  );
}

function hashBytes(domain: string, bytes: Uint8Array): string {
  return createHash(HASH_ALGORITHM)
    .update(domain, 'utf8')
    .update(Uint8Array.of(0))
    .update(bytes)
    .digest('hex');
}

async function backendPid(
  pool: pg.Pool,
  context: TrustedRequestContext,
): Promise<number> {
  return withTrustedRequestTransaction(pool, context, async (client) => {
    const result = await client.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid',
    );
    return result.rows[0]!.pid;
  });
}

async function releaseCount(pool: pg.Pool): Promise<string> {
  const result = await pool.query<{ count: string }>(
    'SELECT count(*) FROM platform.tenant_releases',
  );
  return result.rows[0]!.count;
}

async function seedTenants(client: pg.PoolClient): Promise<void> {
  await client.query(
    `INSERT INTO platform.tenants (id, slug)
     VALUES ($1, 'tenant-a'), ($2, 'tenant-b')`,
    [tenantA, tenantB],
  );
  await client.query(
    `INSERT INTO platform.environments (tenant_id, id, slug)
     VALUES ($1, $2, 'production'),
            ($1, $3, 'preview'),
            ($4, $5, 'production')`,
    [tenantA, environmentA, environmentAPreview, tenantB, environmentB],
  );
}

function minted(value: string): MintedUuid {
  return value as MintedUuid;
}

test('verification requires the projected operation example and a matching refusal for each rule', () => {
  const { compiled } = compilePartyFixture(datedPartyDefinition());
  for (const omission of ['operation', 'refusal', 'message'] as const) {
    const damaged = rewriteProjectionPayload(
      compiled,
      PROJECTION_FAMILY_IDS.verificationPlan,
      (plan) => {
        const scenarios = plan.scenarios as Array<{
          kind: string;
          formulaWitnesses?: FormulaRulePayload['witnesses'][number];
        }>;
        const index = scenarios.findIndex(
          (s) => s.kind === 'formulaValidation',
        );
        assert.ok(index >= 0);
        if (omission === 'operation') scenarios.splice(index, 1);
        else {
          const proof = scenarios[index]!.formulaWitnesses!;
          scenarios[index]!.formulaWitnesses = {
            ...proof,
            violating:
              omission === 'refusal'
                ? []
                : proof.violating.map((w) => ({
                    ...w,
                    message: 'Different refusal',
                  })),
          };
        }
      },
    );
    assert.throws(
      () => releaseVerificationBinding(damaged),
      { code: 'VERIFICATION_FORMULA_RULE_MISMATCH' },
      omission,
    );
  }
});

test('an unconstructible sibling create cannot derive formula evidence', async () => {
  const { compiled } = compilePartyFixture(datedPartyDefinition());
  const binding = releaseVerificationBinding(compiled);
  const formula = binding.plan.scenarios.find(
    (s) => s.kind === 'formulaValidation',
  )!;
  const finding = {
    code: 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE' as const,
    entityId: formula.entityId,
    message: 'Required column has no input',
    operationId: 'fixture:operation.sibling',
    requiredStorageColumn: 'required_value',
  };
  const derive = verificationScenarioDeriver(compiled, {
    ...binding,
    findings: [finding],
  });
  assert.ok(derive);
  assert.equal(await derive(formula), null);
  const plan = { ...binding.plan, scenarios: [formula] };
  const stale = await executeVerificationPlan(
    plan,
    partitionVerificationCommand(),
    () => assert.fail('fixture is derived'),
    () => finding,
  );
  assert.equal(validateExecutedVerificationPlan(plan, stale).status, 'failed');
});
