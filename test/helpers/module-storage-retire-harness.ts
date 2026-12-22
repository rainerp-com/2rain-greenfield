// STORAGE-RETIRE-1/2: the shared harness for retired-generation storage tests:
// one tenant, a materializer, staging, preparation and the approved attempt.
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

import pg from 'pg';

import {
  CANONICALIZATION_PROFILE_VERSION,
  CONTENT_HASH_ALGORITHM,
  canonicalize,
  canonicalizeAndHash,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import {
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
  compileApplication,
  expectedActiveReleaseFrom,
  type CompileSuccess,
  type CompilerInput,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import {
  COMPILER_TRANSITION_FACTS_VERSION,
  EXECUTOR_APPLIED_STATE_EVIDENCE_V2_VERSION,
  RELEASE_DIFF_BINDING_VERSION,
  TRANSITION_COMPATIBILITY_POLICY_V2_VERSION,
  TRANSITION_PREPARATION_RECEIPT_V2_VERSION,
  type MintedUuid,
} from '../../packages/platform-runtime/src/index.js';
import { PostgresReleaseApprovalService } from '../../packages/postgres-provider/src/release-approval-service.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import {
  ModuleStorageMaterializationError,
  PostgresModuleStorageMaterializer,
} from '../../packages/postgres-provider/src/module-storage-materializer.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { PostgresImmutableReleaseRepository } from '../../packages/postgres-provider/src/release-repository.js';
import { PostgresReleaseVerificationService } from '../../packages/postgres-provider/src/release-verification-service.js';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '../../packages/runtime/src/request-context.js';
import {
  FIXTURE_IDS,
  FIXTURE_LANGUAGE_VERSION,
  ordinaryModuleV1,
} from '../fixtures/g2/module-conformance/definitions.js';
import {
  type EphemeralPostgres,
  type EphemeralPostgresOptions,
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from './postgres.js';
import { activateFixtureRelease } from './verified-fixture-release.js';

export const migrations = resolve('db/migrations');
export const tenantA = 'a1000000-0000-4000-8000-0000000000e1';
export const environmentA = 'a2000000-0000-4000-8000-0000000000e2';
export const principalA = 'a3000000-0000-4000-8000-0000000000e3';
export const approverA = 'a4000000-0000-4000-8000-0000000000e4';
/** Review F1: a second company on the same shared tables. */
export const tenantB = 'b1000000-0000-4000-8000-0000000000f1';
export const environmentB = 'b2000000-0000-4000-8000-0000000000f2';
export const principalB = 'b3000000-0000-4000-8000-0000000000f3';
export const approverB = 'b4000000-0000-4000-8000-0000000000f4';

export type FieldType = Record<string, unknown>;
export const textType = (maximumLength: number): FieldType => ({
  kind: 'textFieldType',
  maximumLength,
  schemaVersion: FIXTURE_LANGUAGE_VERSION,
});
export const decimalType: FieldType = {
  kind: 'exactDecimalFieldType',
  precision: 9,
  representation: 'canonicalString',
  scale: 2,
  schemaVersion: FIXTURE_LANGUAGE_VERSION,
};

/** `ordinaryModuleV1` plus optional fields on the master record type, as
 *  Customize adds them: the field ID is the label's, so the same label is the
 *  same ID (and the same physical column). */
export function withFields(
  base: Record<string, unknown>,
  fields: ReadonlyArray<{
    local: string;
    label: string;
    type: FieldType;
    required?: boolean;
  }>,
): Record<string, unknown> {
  const definition = structuredClone(base) as {
    fields: Array<Record<string, unknown>>;
  } & Record<string, unknown>;
  const first = definition.fields.length;
  for (const [index, field] of fields.entries()) {
    definition.fields.push({
      classification: 'internal',
      collation: 'binary',
      defaultSemantics: field.required === true ? 'none' : 'nullable',
      entity: {
        kind: 'entityReference',
        schemaVersion: FIXTURE_LANGUAGE_VERSION,
        targetId: FIXTURE_IDS.entityIds.parent,
      },
      fieldId: `${FIXTURE_IDS.namespace}:field.master_${field.local}`,
      fieldType: field.type,
      kind: 'fieldDefinition',
      label: field.label,
      orderKey: 100 + first + index,
      presence: field.required === true ? 'required' : 'optional',
      reportable: true,
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
      searchable: false,
    });
  }
  return definition;
}

/** The required choice field on the role record type with extra options,
 *  as Customize adds them (option IDs are the labels'). */
export function withRoleOptions(
  base: Record<string, unknown>,
  labels: readonly string[],
): Record<string, unknown> {
  const definition = structuredClone(base) as {
    fields: Array<{
      fieldId: string;
      fieldType: { options: Array<Record<string, unknown>> };
    }>;
  } & Record<string, unknown>;
  const role = definition.fields.find(
    (field) => field.fieldId === FIXTURE_IDS.fieldIds.childRole,
  )!;
  for (const [index, label] of labels.entries()) {
    role.fieldType.options.push({
      kind: 'enumOption',
      label,
      optionId: roleOptionId(label),
      orderKey: 100 + index,
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
    });
  }
  return definition;
}

export function roleOptionId(label: string): string {
  return `${FIXTURE_IDS.namespace}:option.${label.toLowerCase().replaceAll(' ', '_')}`;
}

export function emptyModuleDefinition(): Record<string, unknown> {
  const definition = ordinaryModuleV1();
  for (const family of [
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
    definition[family] = [];
  }
  return definition;
}

export interface Harness {
  admin: pg.Pool;
  approver: TrustedRequestContext;
  context: TrustedRequestContext;
  materializer: PostgresModuleStorageMaterializer;
  /** The module runtime login, for writing rows the way the application's
   *  compiled operations do (only the live release's columns). */
  moduleWriter: pg.Pool;
  runtime: pg.Pool;
  /** The same pools in a second company's scope (review F1). */
  otherCompany?: Harness;
  /** BATCH-250C fix round 1: the materializer's fault hooks, set by a test
   *  (shared by both companies; read when each hook would run). */
  faults: {
    afterBackfillCheckpointCommitted?: () => Promise<void> | void;
    /** STORAGE-ON-1: between two steps of an attempt. */
    afterStepCommitted?: () => Promise<void> | void;
  };
}

export interface Staged {
  compiled: CompileSuccess;
  definition: Record<string, unknown>;
  release: MintedUuid;
  revision: MintedUuid;
  evidence: MintedUuid;
}

/** `withHarness` for a test that installs the first-party application and many
 *  more releases of it: they fill the default 256 MB volume (53100). */
export async function withLineageHarness(
  name: string,
  body: (harness: Harness) => Promise<void>,
): Promise<void> {
  await withHarness(name, body, LINEAGE_INSTALL_VOLUME);
}

export async function withHarness(
  name: string,
  body: (harness: Harness) => Promise<void>,
  volume?: Readonly<EphemeralPostgresOptions>,
): Promise<void> {
  const withDatabase = (run: (database: EphemeralPostgres) => Promise<void>) =>
    withEphemeralPostgres(name, run, volume);
  await withDatabase(async ({ connection, pool }) => {
    const client = await pool.connect();
    try {
      const loaded = await loadMigrations(migrations);
      await runMigrations(client, loaded);
      for (const [tenant, environment, principal, approver, slug] of [
        [tenantA, environmentA, principalA, approverA, 'retired-a'],
        [tenantB, environmentB, principalB, approverB, 'retired-b'],
      ] as const) {
        await client.query(
          `INSERT INTO platform.tenants (id, slug) VALUES ($1,$2)`,
          [tenant, slug],
        );
        await client.query(
          `INSERT INTO platform.environments (tenant_id, id, slug)
           VALUES ($1,$2,'production')`,
          [tenant, environment],
        );
        await client.query(
          `SELECT platform.set_release_executor_authority($1,$2,true,$2,$3),
                  platform.set_release_approver_eligibility($1,$4,true,$4,$5)`,
          [tenant, principal, randomUUID(), approver, randomUUID()],
        );
      }
    } finally {
      client.release();
    }
    const runtime = new pg.Pool({
      ...connection,
      max: 2,
      user: 'north_star_runtime',
    });
    const materializerPool = new pg.Pool({
      ...connection,
      max: 2,
      user: 'north_star_module_materializer',
    });
    const moduleRuntimePool = new pg.Pool({
      ...connection,
      max: 1,
      user: 'north_star_module_runtime',
    });
    const moduleWriter = new pg.Pool({
      ...connection,
      max: 1,
      user: 'north_star_module_runtime',
    });
    materializerPool.on('error', () => undefined);
    moduleRuntimePool.on('error', () => undefined);
    moduleWriter.on('error', () => undefined);
    try {
      const faults: Harness['faults'] = {};
      const materializer = new PostgresModuleStorageMaterializer(
        materializerPool,
        moduleRuntimePool,
        {
          afterBackfillCheckpointCommitted: () =>
            faults.afterBackfillCheckpointCommitted?.(),
          afterStepCommitted: () => faults.afterStepCommitted?.(),
        },
      );
      const scoped = async (
        tenantId: string,
        environmentId: string,
        principalId: string,
        approverId: string,
      ): Promise<Harness> => {
        const entry = new AuthenticatedRequestEntryAdapter(async (request) => ({
          environmentId,
          principalId:
            request.headers?.authorization === 'approver'
              ? approverId
              : principalId,
          tenantId,
        }));
        return {
          admin: pool,
          approver: await entry.enter({
            headers: { authorization: 'approver' },
          }),
          context: await entry.enter({ headers: { authorization: 'a' } }),
          faults,
          materializer,
          moduleWriter,
          runtime,
        };
      };
      await body({
        ...(await scoped(tenantA, environmentA, principalA, approverA)),
        otherCompany: await scoped(
          tenantB,
          environmentB,
          principalB,
          approverB,
        ),
      });
    } finally {
      await moduleWriter.end();
      await moduleRuntimePool.end();
      await materializerPool.end();
      await runtime.end();
    }
  });
}

export function compile(
  definition: Record<string, unknown>,
  parent: CompileSuccess | null,
): CompileSuccess {
  const bytes = definitionBytes(definition);
  const input: CompilerInput = {
    dependencies: [],
    expectedActiveRelease: parent ? expectedActiveReleaseFrom(parent) : null,
    kind: 'compilerInput',
    limits: { ...DEFAULT_COMPILER_LIMITS },
    normalizedDefinitionBytes: bytes,
    profile: profileFor(bytes),
  };
  const result = compileApplication(input);
  if (result.status !== 'compiled')
    throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

export async function stage(
  harness: Harness,
  definition: Record<string, unknown>,
  parent: CompileSuccess | null,
): Promise<Staged> {
  const compiled = compile(definition, parent);
  const repository = new PostgresImmutableReleaseRepository(harness.runtime);
  const revision = randomUUID() as MintedUuid;
  const release = randomUUID() as MintedUuid;
  await repository.storeAppPackageRevision(
    harness.context,
    revisionCommand(harness.context, revision, definitionBytes(definition)),
  );
  const staged = await repository.stageTenantReleaseCandidate(harness.context, {
    appPackageRevisionId: revision,
    compiledRelease: compiled,
    createdBy: harness.context.principalId,
    environmentId: harness.context.environmentId,
    releaseId: release,
    tenantId: harness.context.tenantId,
  });
  return {
    compiled,
    definition,
    evidence: staged.verificationEvidenceId,
    release,
    revision,
  };
}

/** Verify, register and point the scope at a staged release. */
export async function goLive(
  harness: Harness,
  staged: Staged,
  verification: PostgresReleaseVerificationService = new PostgresReleaseVerificationService(
    harness.runtime,
  ),
): Promise<void> {
  const repository = new PostgresImmutableReleaseRepository(harness.runtime);
  if (!(await repository.getTenantRelease(harness.context, staged.release))) {
    await verification.executeSemanticCandidateAndPersist(harness.context, {
      compiledRelease: staged.compiled,
      evidenceId: staged.evidence,
      releaseId: staged.release,
    });
    await repository.registerTenantRelease(harness.context, {
      appPackageRevisionId: staged.revision,
      compiledRelease: staged.compiled,
      createdBy: harness.context.principalId,
      environmentId: harness.context.environmentId,
      releaseId: staged.release,
      tenantId: harness.context.tenantId,
      verificationEvidenceId: staged.evidence,
    });
  }
  await activateFixtureRelease(
    harness.admin,
    harness.runtime,
    harness.context.tenantId,
    harness.context.environmentId,
    staged.release,
  );
}

export interface StagedPreparation {
  generationId: string;
  preparationId: string;
  prepared: Awaited<ReturnType<PostgresModuleStorageMaterializer['prepare']>>;
}

/** Review F1: the storage of a review staged and not yet recorded as a
 *  preparation (the window between a worker's staging and its row). */
export async function prepareForAttempt(
  harness: Harness,
  staged: Staged,
): Promise<StagedPreparation> {
  const generationId = randomUUID();
  const preparationId = randomUUID();
  const prepared = await harness.materializer.prepare({
    context: harness.context,
    expiresAt: new Date(Date.now() + 600_000).toISOString(),
    generationId,
    initiatedBy: harness.context.principalId,
    preparationId,
    targetReleaseId: staged.release,
  });
  return { generationId, preparationId, prepared };
}

/** The real path: prepare, record the preparation, approve it, run the
 *  approved attempt (which runs the in-attempt DDL and verifies the catalog
 *  beside every retired plan), then swap the pointer. */
export async function goLiveThroughAttempt(
  harness: Harness,
  staged: Staged,
  alreadyPrepared?: StagedPreparation,
  /** BATCH-250C: the attempt runs its storage, then the go-live fails
   *  before its swap (the pointer never moves). */
  options: {
    readonly failBeforeSwap?: boolean;
    /** STORAGE-ON-1: `recordPreparation` already ran for this one. */
    readonly recorded?: boolean;
  } = {},
): Promise<{ generationId: string }> {
  const ready = alreadyPrepared ?? (await prepareForAttempt(harness, staged));
  const { generationId, preparationId } = ready;
  if (!options.recorded) await recordPreparation(harness, staged, ready);
  const activationAttemptId = randomUUID() as MintedUuid;
  await new PostgresReleaseApprovalService(harness.runtime).createApproval(
    harness.approver,
    {
      activationAttemptId,
      approvalId: randomUUID() as MintedUuid,
      approvingHumanId: harness.approver.principalId as MintedUuid,
      initiatingHumanId: harness.context.principalId as MintedUuid,
      issuingActorId: harness.approver.principalId as MintedUuid,
      preparationId: preparationId as MintedUuid,
      targetReleaseId: staged.release,
    },
  );
  const executed = await harness.materializer.executeApprovedAttempt({
    activationAttemptId,
    context: harness.context,
    coordinatorId: randomUUID(),
    generationId,
  });
  assert.equal(executed.disposition, 'READY_TO_SWAP');
  if (!options.failBeforeSwap) await goLive(harness, staged);
  return { generationId };
}

/** The review's preparation row: from here on the release is a live root,
 *  whether or not anybody ever decides it. */
export async function recordPreparation(
  harness: Harness,
  staged: Staged,
  { generationId, preparationId, prepared }: StagedPreparation,
): Promise<void> {
  const pointer = await harness.admin.query<{
    fence: string;
    pointer_id: MintedUuid;
    release_id: MintedUuid;
  }>(
    `SELECT fence, pointer_id, release_id FROM platform.active_release_pointers
      WHERE tenant_id = $1 AND environment_id = $2`,
    [harness.context.tenantId, harness.context.environmentId],
  );
  const live = pointer.rows[0]!;
  const receiptId = randomUUID();
  const digest = (label: string) => createHash('sha256').update(label).digest();
  await withTrustedRequestTransaction(
    harness.runtime,
    harness.context,
    async (client) => {
      await client.query(
        `INSERT INTO platform.transition_preparation_receipts (
         tenant_id, environment_id, receipt_id, receipt_version,
         source_release_id, source_manifest_root, target_release_id,
         target_manifest_root, transition_scope, storage_domain_id,
         schema_generation, compiler_facts_version, compiler_facts_digest,
         compiler_transition_class, compiler_static_compatibility,
         compiler_exact_pair, executor_evidence_version,
         executor_evidence_digest, executor_applied_state, executor_exact_pair,
         compatibility_policy_version, compatibility_policy_verdict,
         recovery_mode, generation_id, prepared_subset_digest,
         remaining_plan_digest, executor_schema_state, executor_data_state
       ) VALUES (
         $1,$2,$3,$4,$5,$6,$7,$8,'sharedDatabase','north_star_module',$9,
         $10,$11,'REVERSIBLE','SATISFIED',true,$12,$13,'APPLIED',true,
         $14,'ALLOW','REVERSIBLE',$15,$16,$17,'APPLIED',$18
       )`,
        [
          harness.context.tenantId,
          harness.context.environmentId,
          receiptId,
          TRANSITION_PREPARATION_RECEIPT_V2_VERSION,
          live.release_id,
          Buffer.from(prepared.sourceManifestRoot),
          staged.release,
          Buffer.from(prepared.targetManifestRoot),
          prepared.generationNumber,
          COMPILER_TRANSITION_FACTS_VERSION,
          digest('compiler-facts'),
          EXECUTOR_APPLIED_STATE_EVIDENCE_V2_VERSION,
          digest('executor-evidence'),
          TRANSITION_COMPATIBILITY_POLICY_V2_VERSION,
          generationId,
          Buffer.from(prepared.preparedSubsetDigest),
          Buffer.from(prepared.remainingPlanDigest),
          prepared.dataState,
        ],
      );
      await client.query(
        `INSERT INTO platform.release_activation_preparations (
         tenant_id, environment_id, preparation_id, preparation_version,
         expected_pointer_id, expected_release_id, expected_fence,
         source_manifest_root, target_release_id, target_manifest_root,
         diff_binding_kind, diff_binding_version, release_diff_version,
         release_diff_algorithm_version, canonical_diff_digest,
         transition_plan_digest, compiler_attestation_digest, compiler_version,
         compiler_semantic_profile_version, compiler_output_protocol_version,
         verification_evidence_id, verification_evidence_version,
         verification_evidence_digest, capability_support_version,
         capability_support_digest, capability_support_result, renderer_version,
         view_schema_version, rendered_diff_evidence_digest,
         transition_preparation_receipt_id
       ) VALUES (
         $1,$2,$3,'northstar.release-activation-preparation/v1',$4,$5,$6,$7,$8,$9,
         'RELEASE_DIFF',$10,'northstar.release-diff/v0-experimental',
         'northstar.release-diff-algorithm/v1',$11,$12,$13,$14,$15,$16,$17,
         'northstar.verification-evidence/v1',$18,
         'northstar.capability-support/v1',$19,'SUPPORTED',
         'northstar.release-diff-renderer/v1','northstar.release-diff-view/v1',$20,$21
       )`,
        [
          harness.context.tenantId,
          harness.context.environmentId,
          preparationId,
          live.pointer_id,
          live.release_id,
          live.fence,
          Buffer.from(prepared.sourceManifestRoot),
          staged.release,
          Buffer.from(prepared.targetManifestRoot),
          RELEASE_DIFF_BINDING_VERSION,
          digest('canonical-diff'),
          Buffer.from(prepared.transitionPlanDigest),
          Buffer.from(staged.compiled.attestation.attestationDigest, 'hex'),
          staged.compiled.bundle.releaseManifest.compilerVersion,
          staged.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
          staged.compiled.bundle.releaseManifest.outputProtocolVersion,
          staged.evidence,
          digest('verification-evidence'),
          digest('capability-support'),
          digest('rendered-diff'),
          receiptId,
        ],
      );
    },
  );
}

/** Prepare a staged release's storage: the generation row and its inert DDL
 *  commit together. Nothing else is recorded, so unless the release then goes
 *  live, the generation is exactly what a refused, lapsed or killed review
 *  leaves behind. */
export async function prepare(
  harness: Harness,
  staged: Staged,
): Promise<string> {
  const generationId = randomUUID();
  await harness.materializer.prepare({
    context: harness.context,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    generationId,
    initiatedBy: harness.context.principalId,
    preparationId: randomUUID(),
    targetReleaseId: staged.release,
  });
  return generationId;
}

export async function expire(
  harness: Harness,
  generationId: string,
): Promise<void> {
  await harness.admin.query(
    `UPDATE north_star_internal.module_storage_generations
        SET state = 'EXPIRED' WHERE generation_id = $1`,
    [generationId],
  );
}

/** The outcome the activation service records at the switch: a past go-live is
 *  then no live root, as in a deployment. */
export async function recordSwitched(
  harness: Harness,
  generationId: string,
): Promise<void> {
  const client = await harness.admin.connect();
  try {
    await client.query('BEGIN');
    await client.query("SET LOCAL session_replication_role = 'replica'");
    await client.query(
      `INSERT INTO platform.release_activation_attempt_outcomes (
         tenant_id, environment_id, activation_attempt_id, outcome_id,
         outcome_version, outcome_code, pointer_outcome, verification_outcome,
         workflow_disposition, workflow_status, terminal, outcome_digest)
       SELECT approval.tenant_id, approval.environment_id,
              approval.activation_attempt_id, gen_random_uuid(),
              'northstar.release-activation-outcome/v1', 'SWAPPED',
              'SWAPPED', 'NOT_RUN', 'CONSUMED', 'RUNNING', false,
              sha256('switched')
         FROM platform.release_approvals AS approval
         JOIN north_star_internal.module_storage_generations AS generation
           ON generation.preparation_id = approval.preparation_id
        WHERE generation.generation_id = $1`,
      [generationId],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

/** ROLLBACK-DRIFT-1: a design goes live, then "Roll back" makes its parent
 *  live again: no storage step runs and nothing is dropped. */
export async function liveThenRolledBack(
  harness: Harness,
  definition: Record<string, unknown>,
  parent: Staged,
): Promise<Staged> {
  const staged = await stage(harness, definition, parent.compiled);
  const { generationId } = await goLiveThroughAttempt(harness, staged);
  await recordSwitched(harness, generationId);
  await goLive(harness, parent);
  return staged;
}

/** The go-live's outcome is recorded: it failed, nothing was swapped (the
 *  preparation is then no root, 0218), and the worker expires it. */
export async function failedForGood(
  harness: Harness,
  generationId: string,
): Promise<void> {
  await harness.admin.query(
    `INSERT INTO platform.release_activation_attempt_outcomes (
       tenant_id, environment_id, activation_attempt_id, outcome_id,
       outcome_version, outcome_code, pointer_outcome, verification_outcome,
       workflow_disposition, workflow_status, terminal, outcome_digest)
     SELECT approval.tenant_id, approval.environment_id,
            approval.activation_attempt_id, gen_random_uuid(),
            'northstar.release-activation-outcome/v1',
            'DEFINITIVE_BLOCKING_FAILURE', 'NOT_SWAPPED', 'NOT_RUN',
            'CONSUMED', 'FAILED', true, sha256('failed before its swap')
       FROM platform.release_approvals AS approval
       JOIN north_star_internal.module_storage_generations AS generation
         ON generation.preparation_id = approval.preparation_id
      WHERE generation.generation_id = $1`,
    [generationId],
  );
  await expire(harness, generationId);
}

export async function refusal(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ModuleStorageMaterializationError)
      return `${error.code}: ${error.message}`;
    throw error;
  }
  return 'ACCEPTED';
}

/** An empty release goes live first (initial activation has no storage
 *  transition), then the module's record types are prepared and go live. */
export async function liveV1(harness: Harness): Promise<Staged> {
  const empty = await stage(harness, emptyModuleDefinition(), null);
  await goLive(harness, empty);
  const v1 = await stage(harness, ordinaryModuleV1(), empty.compiled);
  await prepare(harness, v1);
  await goLive(harness, v1);
  return v1;
}

export function masterTarget(staged: Staged) {
  const target = projectionPayload<StorageTargetPayloadV1>(
    staged.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  return target.entities.find(
    (entity) => entity.entityId === FIXTURE_IDS.entityIds.parent,
  )!;
}

export function columnOf(staged: Staged, local: string): string {
  return masterTarget(staged).columns.find(
    (column) =>
      column.canonicalFieldId ===
      `${FIXTURE_IDS.namespace}:field.master_${local}`,
  )!.physicalName;
}

export async function columnType(
  harness: Harness,
  table: string,
  column: string,
): Promise<string | undefined> {
  return (
    await harness.admin.query<{ data_type: string }>(
      `SELECT data_type FROM information_schema.columns
        WHERE table_schema = 'north_star_module'
          AND table_name = $1 AND column_name = $2`,
      [table, column],
    )
  ).rows[0]?.data_type;
}

export function projectionPayload<T>(
  compiled: CompileSuccess,
  familyId: string,
): T {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  );
  assert.ok(reference, familyId);
  const manifest = compiled.bundle.artifacts.find(
    (artifact) => artifact.contentHash === reference.artifactRoot,
  );
  assert.ok(manifest);
  const decoded = JSON.parse(
    new TextDecoder().decode(manifest.canonicalBytes),
  ) as {
    chunks: Array<{ contentHash: string }>;
  };
  const chunk = compiled.bundle.artifacts.find(
    (artifact) => artifact.contentHash === decoded.chunks[0]!.contentHash,
  );
  assert.ok(chunk);
  return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes)) as T;
}

export function definitionBytes(definition: unknown): Uint8Array {
  return new TextEncoder().encode(
    canonicalize(normalizeApplicationPackage(definition)),
  );
}

export function revisionCommand(
  context: TrustedRequestContext,
  revisionId: MintedUuid,
  desiredState: Uint8Array,
) {
  const normalizedDefinition =
    parseNormalizedApplicationPackageJson(desiredState);
  const digest = canonicalizeAndHash(normalizedDefinition);
  return {
    canonicalizationProfileVersion: CANONICALIZATION_PROFILE_VERSION,
    contentHash: digest.contentHash,
    createdBy: context.principalId,
    desiredState,
    hashAlgorithm: CONTENT_HASH_ALGORITHM,
    languageVersion: normalizedDefinition.languageVersion,
    normalizationProfileVersion:
      normalizedDefinition.normalizationProfileVersion,
    parentRevisionId: null,
    provenance: 'firstParty' as const,
    revisionId,
    schemaVersion: normalizedDefinition.schemaVersion,
    tenantId: context.tenantId,
  };
}

export function profileFor(bytes: Uint8Array): typeof MODULE_COMPILER_PROFILE {
  const declared = JSON.parse(new TextDecoder().decode(bytes)) as {
    languageVersion?: (typeof MODULE_COMPILER_PROFILE)['languageVersion'];
    normalizationProfileVersion?: (typeof MODULE_COMPILER_PROFILE)['normalizationProfileVersion'];
  };
  return {
    ...MODULE_COMPILER_PROFILE,
    ...(declared.languageVersion === undefined
      ? {}
      : { languageVersion: declared.languageVersion }),
    ...(declared.normalizationProfileVersion === undefined
      ? {}
      : { normalizationProfileVersion: declared.normalizationProfileVersion }),
  };
}
