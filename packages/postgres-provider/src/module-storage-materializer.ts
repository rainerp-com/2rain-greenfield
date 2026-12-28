import {
  SEARCH_KEY_FUNCTION_NAME,
  searchKeyExpressionSql,
  searchKeyFunctionSource,
  searchVocabularySegments,
} from '../../canonical-model/src/search-key.js';
import { reportIndexCeilingProblem } from './report-index-build.js';
import { reportIndexReady } from './grouped-report.js';
import { createHash, randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

import {
  UNICODE_CASE_FOLD_EXPANSIONS,
  UNICODE_CASE_FOLD_SIMPLE_SOURCES,
  UNICODE_CASE_FOLD_SIMPLE_TARGETS,
  canonicalize,
} from '@north-star/canonical-model';
import {
  HASH_DOMAINS,
  PROJECTION_FAMILY_IDS,
  STORAGE_RENDERER_POLICY_VERSION,
  STORAGE_TARGET_PAYLOAD_VERSION,
  STORAGE_TRANSITION_ENVELOPE_VERSION,
  relaxesColumnRequiredness,
  relaxesRelationRequiredness,
  enumColumnTransition,
  widensEnumDomain,
  type StorageRendererStatement,
  type StorageTargetPayloadV1,
  type StorageTransitionElement,
  type StorageTransitionEnvelope,
  validateStorageRendererStatements,
} from '@north-star/compiler';
import {
  MODULE_STORAGE_CATALOG_RECEIPT_VERSION,
  MODULE_STORAGE_MIGRATION_LOCK,
  MODULE_STORAGE_RENDERED_DIFF_VERSION,
  type ModuleDataState,
  type ModuleStorageCatalogReceipt,
  type RenderedModuleTransitionDiff,
  digestModuleTransitionElements,
} from '@north-star/platform-runtime';
import {
  assertTrustedRequestContext,
  type TrustedRequestContext,
} from '@north-star/runtime';
import type { Pool, PoolClient, QueryResultRow } from 'pg';

import { aggregateGenerationLockKey } from './module-runtime-interpreter.js';
import { rebuildReceivedQuantitiesOnClient } from './received-quantity-projection.js';
import { rebuildFulfillmentProjectionsOnClient } from './fulfillment-projections.js';

const sha256Pattern = /^[0-9a-f]{64}$/;
const identifierPattern = /^[a-z][a-z0-9_]{0,62}$/;
const storageTargetPayloadV2Version: Exclude<
  StorageTargetPayloadV1['schemaVersion'],
  typeof STORAGE_TARGET_PAYLOAD_VERSION
> = 'northstar.storage-target-payload/v2';
const storageTargetPayloadV3Version: Exclude<
  StorageTargetPayloadV1['schemaVersion'],
  typeof STORAGE_TARGET_PAYLOAD_VERSION
> = 'northstar.storage-target-payload/v3';
const unicodeCaseFoldFunctionName = 'nsm_unicode_case_fold_v1';
const searchKeyFunctionName = SEARCH_KEY_FUNCTION_NAME;
/** Pooled rows (all tenants) above which a key rebuild is refused. Slice 0 M5c: about 10,000 rows at 2,000 ms with the fast path. */
const SEARCH_KEY_REBUILD_ROW_CEILING = 10_000;
/**
 * A preparation and every step of a go-live wait at most this long for any table
 * lock, then end with 55P03, which every caller reads as "try again later". The
 * preparation holds the one storage lock of all companies meanwhile, so it may
 * not wait without limit behind somebody's long read or open save.
 */
const TABLE_LOCK_TIMEOUT = '5s';
/**
 * ROLLBACK-DRIFT-1: a go-live's step that met a busy table lets go of the
 * storage lock, pauses and is tried again this often. Only then does the
 * attempt end as "try again later": the change stays approved and the staff
 * worker's next pass goes on where it stopped (ROLLBACK-DRIFT-2: never counted
 * as one of a go-live's failures).
 */
const BUSY_STEP_TRIES = 4;
const BUSY_STEP_PAUSE_MILLISECONDS = 1_000;
const postedStockBalanceFunctionName = 'nsm_posted_stock_balance_v1';
const allowedTypes = [
  /^boolean$/,
  /^date$/,
  /^integer$/,
  /^numeric$/,
  /^numeric\([1-9][0-9]*,[0-9]+\)$/,
  /^text$/,
  /^time\([03]\) without time zone$/,
  /^timestamp\([03]\) with time zone$/,
  /^timestamp\([03]\) without time zone$/,
  /^uuid$/,
  /^varchar\([1-9][0-9]*\)$/,
];
const catalogVerifiedObjectKinds = new Set([
  'column',
  'composite_relation',
  'constraint:check',
  'constraint:exclusion',
  'constraint:foreign_key',
  'constraint:not_null',
  'constraint:primary_key',
  'constraint:trigger',
  'constraint:unique',
  'default',
  'foreign_table',
  'function',
  'index',
  'materialized_view',
  'partitioned_index',
  'partitioned_table',
  'policy',
  'procedure',
  'rule',
  'sequence',
  'standalone_type',
  'table',
  'trigger',
  'view',
]);

export class ModuleStorageMaterializationError extends Error {
  override readonly name = 'ModuleStorageMaterializationError';

  constructor(
    readonly code: string,
    message: string,
    readonly reportIndex?: string,
  ) {
    super(message);
  }
}

export interface PrepareModuleStorageTransitionCommand {
  readonly context: TrustedRequestContext;
  readonly expiresAt: string;
  readonly generationId: string;
  readonly initiatedBy: string;
  readonly preparationId: string;
  readonly targetReleaseId: string;
}

export interface PreparedModuleStorageTransition {
  readonly dataState: ModuleDataState;
  readonly diff: RenderedModuleTransitionDiff;
  readonly generationId: string;
  readonly generationNumber: number;
  readonly preparedSubsetDigest: Uint8Array;
  readonly receipt: ModuleStorageCatalogReceipt;
  readonly remainingPlanDigest: Uint8Array;
  readonly schemaState: 'APPLIED';
  readonly sourceManifestRoot: Uint8Array;
  readonly sourceReleaseId: string;
  readonly targetManifestRoot: Uint8Array;
  readonly targetReleaseId: string;
  readonly transitionPlanDigest: Uint8Array;
}

export interface ExecuteModuleStorageAttemptCommand {
  readonly activationAttemptId: string;
  readonly context: TrustedRequestContext;
  readonly coordinatorId: string;
  readonly generationId: string;
}

export interface ModuleStorageAttemptResult {
  readonly deferredOnlineFamilyElementsProcessed: number | null;
  readonly disposition: 'READY_TO_SWAP' | 'RECONCILING';
  readonly receipt: ModuleStorageCatalogReceipt | null;
}

export interface PostedStockBalanceRebuildResult {
  readonly movementCount: number;
  readonly rowCount: number;
}

export interface ModuleStorageMaterializerFaultHooks {
  readonly afterBackfillCheckpointCommitted?: (facts: {
    readonly elementId: string;
    readonly rowsApplied: number;
  }) => Promise<void> | void;
  readonly afterClaimCommitted?: () => Promise<void> | void;
  /** after each step of an attempt is committed: the storage lock is free */
  readonly afterStepCommitted?: () => Promise<void> | void;
}

interface ArtifactRow {
  artifact_kind: string;
  canonical_bytes: Uint8Array;
  content_hash: string;
  domain_tag: string;
  release_content_hash: string;
}

interface VerifiedReleaseStorage {
  manifestRoot: string;
  storageTargetArtifactRoot: string;
  storageTargetSemanticDigest: string;
  target: StorageTargetPayloadV1;
  transition: StorageTransitionEnvelope | null;
  transitionArtifactRoot: string | null;
  transitionSemanticDigest: string | null;
}

interface GenerationRow {
  environment_id: string;
  generation_id: string;
  generation_number: string | number;
  preparation_id: string;
  prepared_subset_digest: Uint8Array;
  remaining_plan_digest: Uint8Array;
  source_manifest_root: Uint8Array;
  source_release_id: string;
  state: string;
  target_manifest_root: Uint8Array;
  target_release_id: string;
  tenant_id: string;
}

interface CatalogReceiptRow {
  catalog_digest: Uint8Array;
  catalog_verified: boolean;
  environment_id: string;
  generation_id: string;
  prepared_subset_digest: Uint8Array;
  receipt_id: string;
  receipt_state: 'READY_TO_SWAP';
  receipt_version: string;
  recorded_at: Date | string;
  remaining_plan_digest: Uint8Array;
  source_manifest_root: Uint8Array;
  source_release_id: string;
  target_manifest_root: Uint8Array;
  target_release_id: string;
  tenant_id: string;
}

interface ActualIndexShape {
  columns: string[];
  constraintName: string | null;
  definition: string;
  name: string;
  owner: string;
  predicate: string | null;
  primary: boolean;
  ready: boolean;
  tableName: string;
  unique: boolean;
  valid: boolean;
}

interface CatalogVerification {
  digest: Uint8Array;
  drift: readonly string[];
}

/**
 * STORAGE-ON-1 (BATCH-250C review N1): a live root and what its own plan has
 * not applied yet. A prepared review is a root before its go-live runs its
 * checks, foreign keys, indexes, folded columns and search-key rebuild; until
 * then those are optional for every company's check, not only while that one
 * change is being prepared.
 */
interface AccountedRoot {
  readonly pending: PendingRootObjects;
  readonly target: StorageTargetPayloadV1;
}

interface PendingRootObjects {
  /** physical names of the choice checks whose options this root's own
   *  go-live has not added; the check itself may be there already, from
   *  another company's design with fewer options */
  readonly choiceOptions: ReadonlySet<string>;
  /** `table.column` of each folded column */
  readonly columns: ReadonlySet<string>;
  /** physical names of checks and foreign keys */
  readonly constraints: ReadonlySet<string>;
  /** `table.index` */
  readonly indexes: ReadonlySet<string>;
  /** `table.column` of each search key a rebuild will grow */
  readonly searchKeys: ReadonlySet<string>;
}

const NOTHING_PENDING: PendingRootObjects = Object.freeze({
  choiceOptions: new Set<string>(),
  columns: new Set<string>(),
  constraints: new Set<string>(),
  indexes: new Set<string>(),
  searchKeys: new Set<string>(),
});

type StorageEntityTarget = StorageTargetPayloadV1['entities'][number];
type StorageDateTimeCaptureCheck = NonNullable<
  StorageEntityTarget['dateTimeCaptureChecks']
>[number];

/**
 * ADR-0087 A4. Deploy policy, outside every authored revision and release
 * byte: the most rows an existing table may hold for a dateTime field's window
 * index to be built by the locking path in the approved attempt. A
 * conservative proxy for the 2,000 ms writer-blocking trigger
 * (docs/operations/runtime-slos.md); above it the field waits for the online
 * index family. A deployment may lower it, never raise it.
 */
export const DATE_TIME_WINDOW_ROW_CEILING = 10_000;
export interface ModuleStorageDeployPolicy {
  readonly dateTimeWindowRowCeiling?: number;
}

/**
 * The sole compiled-DDL authority. The first pool must authenticate directly
 * as north_star_module_materializer; it is intentionally unrelated to every
 * runtime/query/operation pool. The optional second pool authenticates as the
 * DML-only north_star_module_runtime for in-attempt backfills.
 */
export class PostgresModuleStorageMaterializer {
  constructor(
    private readonly materializerPool: Pool,
    private readonly moduleRuntimePool?: Pool,
    private readonly faultHooks: ModuleStorageMaterializerFaultHooks = {},
    private readonly policy: ModuleStorageDeployPolicy = {},
  ) {}

  async prepare(
    command: PrepareModuleStorageTransitionCommand,
  ): Promise<PreparedModuleStorageTransition> {
    validateCommandIdentity(command.context, command.initiatedBy);
    assertUuid(command.generationId, 'generationId');
    assertUuid(command.preparationId, 'preparationId');
    assertUuid(command.targetReleaseId, 'targetReleaseId');
    const expiresAt = new Date(command.expiresAt);
    if (
      !Number.isFinite(expiresAt.getTime()) ||
      expiresAt.getTime() <= Date.now()
    ) {
      throw failure(
        'RETENTION_INVALID',
        'prepared candidate expiry must be in the future',
      );
    }

    const client = await this.materializerPool.connect();
    try {
      await assertMaterializerSession(client);
      await beginLocked(client);
      // STORAGE-ON-1 (step 4): every lock this preparation takes.
      await client.query("SELECT set_config('lock_timeout', $1, true)", [
        TABLE_LOCK_TIMEOUT,
      ]);
      await setMaterializerScope(client, command.context);
      const authority = await loadPreparationAuthority(client, command);
      if (!authority.authorized || authority.denied || authority.paused) {
        throw failure(
          'PREPARATION_AUTHORITY_DENIED',
          'preparation requires current 0005 executor authority and non-denied control',
        );
      }
      const pointer = await requiredOne<{
        fence: string | number;
        release_id: string | null;
      }>(
        client,
        `SELECT fence, release_id
           FROM north_star_internal.module_storage_read_active_release_pointer($1, $2)`,
        [command.context.tenantId, command.context.environmentId],
        'active release pointer',
      );
      if (!pointer.release_id) {
        throw failure(
          'INITIAL_ACTIVATION_UNSUPPORTED',
          'P2b materializes compiled transitions between two persisted roots only',
        );
      }

      const [source, target] = await Promise.all([
        loadVerifiedReleaseStorage(
          client,
          command.context.tenantId,
          command.context.environmentId,
          pointer.release_id,
        ),
        loadVerifiedReleaseStorage(
          client,
          command.context.tenantId,
          command.context.environmentId,
          command.targetReleaseId,
        ),
      ]);
      const transition = requiredTransition(source, target);
      assertTransitionPair(transition, source, target);
      assertBackfillAdmissibility(target.target, transition);
      assertNonDestructiveStorageStatements(
        renderedStorageStatements(target.target, transition.elements),
      );
      if (
        source.target.entities.length > 0 ||
        target.target.entities.length > 0
      ) {
        await ensureUnicodeCaseFoldFunction(client);
        await ensureSearchKeyFunction(client);
      }

      const prepared = transition.elements.filter(
        (element) =>
          element.classification.preparationValidity === 'preApprovalInert',
      );
      const remaining = transition.elements.filter(
        (element) =>
          element.classification.preparationValidity !== 'preApprovalInert',
      );
      const rendered = renderDiff(transition.elements, 'preparation');
      const preparedSubsetDigest = digestModuleTransitionElements(
        rendered.elements.filter(
          (element) => element.disposition === 'APPLIED',
        ),
      );
      const remainingPlanDigest = digestModuleTransitionElements(
        rendered.elements.filter(
          (element) => element.disposition !== 'APPLIED',
        ),
      );
      const transitionPlanDigest = hexDigest(target.transitionSemanticDigest);
      const generationNumber = await nextGenerationNumber(
        client,
        command.context,
      );

      await client.query(
        `INSERT INTO north_star_internal.module_storage_generations (
           tenant_id, environment_id, generation_id, generation_number,
           source_release_id, source_manifest_root, target_release_id,
           target_manifest_root, preparation_id, prepared_subset_digest,
           remaining_plan_digest, transition_plan_digest, transition_artifact_root,
           target_artifact_root, state, expires_at
         ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,'PREPARING',$15)`,
        [
          command.context.tenantId,
          command.context.environmentId,
          command.generationId,
          generationNumber,
          pointer.release_id,
          Buffer.from(source.manifestRoot, 'hex'),
          command.targetReleaseId,
          Buffer.from(target.manifestRoot, 'hex'),
          command.preparationId,
          Buffer.from(preparedSubsetDigest),
          Buffer.from(remainingPlanDigest),
          Buffer.from(transitionPlanDigest),
          target.transitionArtifactRoot,
          target.storageTargetArtifactRoot,
          command.expiresAt,
        ],
      );

      for (const element of transition.elements) {
        await registerElement(client, command, element);
      }
      // Read before any DDL: what a refused change left behind decides how
      // this one is applied (STORAGE-RETIRE-2). The live roots are read
      // unmerged here; their merge (and its conflicts) runs where it did.
      const accountedBeforeTarget = await loadAccountedLiveTargets(
        client,
        command.context,
        [source.target],
      );
      const retired = await loadRetiredStorage(
        client,
        command.context,
        new Set([pointer.release_id, command.targetReleaseId]),
      );
      assertNoFailedBackfillReused(
        source.target,
        target.target,
        retired.backfilledColumns,
      );
      const liveNames = physicalNames(accountedBeforeTarget);
      const onceLive = await loadOnceLiveStorage(
        client,
        command.context,
        new Set([pointer.release_id, command.targetReleaseId]),
        liveNames,
      );
      const inertPreparation = await planInertPreparation(
        client,
        target.target,
        prepared,
        accountedBeforeTarget,
        retired,
        prepared.some((element) => element.kind === 'widenEnumDomain')
          ? await onceLiveEnumOptions(
              client,
              command.context,
              new Set([pointer.release_id, command.targetReleaseId]),
              target.target,
              liveNames,
            )
          : new Map(),
      );
      for (const element of prepared) {
        try {
          await applyDdlElement(
            client,
            target.target,
            element,
            undefined,
            inertPreparation,
          );
        } catch (error) {
          throw onceLiveRefusal(
            notConvergedRefusal(error, element, inertPreparation, onceLive),
            element,
            onceLive,
            liveNames,
          );
        }
        await appendApplication(client, command, element, 'APPLIED', null);
      }
      await ensurePostedStockBalanceProjection(
        client,
        target.target,
        command.context,
      );
      // The live set must agree with itself before this target joins it.
      mergeExpectedTables(accountedBeforeTarget);
      await persistRootMembership(
        client,
        command,
        pointer.release_id,
        target,
        transition,
      );
      const verification = await verifyCatalogWithHistory(
        client,
        command.context,
        await loadAccountedRoots(client, command.context, [
          { pending: NOTHING_PENDING, target: source.target },
          {
            pending: await pendingRootObjects(
              client,
              command.targetReleaseId,
              target,
            ),
            target: target.target,
          },
        ]),
        retired,
        new Set([pointer.release_id, command.targetReleaseId]),
        liveNames,
      );
      const reused = reusesOnceLive(
        verification.drift,
        onceLive,
        accountedBeforeTarget,
      );
      if (
        reused.length > 0 &&
        verification.drift.every(
          (entry) =>
            reused.includes(entry) || / objects may be left by /u.test(entry),
        )
      ) {
        throw failure(
          'INERT_STORAGE_CONFLICT',
          `a design that was live before and is no longer (rolled back, for example) already stored this name with another shape, and what it stored is kept; give the new field or record type another label (${verification.drift.join('; ')})`,
        );
      }
      const collisions = verification.drift.filter((entry) =>
        entry.startsWith(INERT_STORAGE_CONFLICT_DRIFT),
      );
      if (collisions.length > 0) {
        throw failure(
          'INERT_STORAGE_CONFLICT',
          `a change that never went live already stored this name with another shape; give the new field or record type another label (${collisions.join('; ')})`,
        );
      }
      const taken = rulesOnlyThisDesignNames(
        verification.drift,
        retired.inFlight ?? [],
        retired.failedAttemptObjects ?? new Set(),
        accountedBeforeTarget,
      );
      if (
        taken.length > 0 &&
        verification.drift.every(
          (entry) =>
            taken.includes(entry) || / objects may be left by /u.test(entry),
        )
      ) {
        throw failure(
          'INERT_STORAGE_CONFLICT',
          `a change that failed during its go-live left its own rules on this field's column, and this design declares others; give the field another label (${verification.drift.join('; ')})`,
        );
      }
      const stuck = [...inertPreparation.notConverged].filter(([table]) =>
        verification.drift.some((entry) => entry.includes(table)),
      );
      if (stuck.length > 0) {
        throw failure(
          'INERT_STORAGE_CONFLICT',
          `${whoStored(onceLive, stuck[0]![0])} already stored this record type and it cannot be brought up to date (${stuck.map(([, reason]) => reason).join('; ')}); give the record type, or the field whose kind changed, another label (${verification.drift.join('; ')})`,
        );
      }
      if (verification.drift.length > 0) {
        throw failure(
          'CATALOG_DRIFT',
          `managed catalog is not attributable: ${verification.drift.join('; ')}`,
        );
      }
      const receipt = await appendCatalogReceipt(
        client,
        command.context,
        command.generationId,
        pointer.release_id,
        source.manifestRoot,
        command.targetReleaseId,
        target.manifestRoot,
        preparedSubsetDigest,
        remainingPlanDigest,
        verification.digest,
        'PREPARED',
      );
      await client.query(
        `UPDATE north_star_internal.module_storage_generations
            SET state = 'PREPARED'
          WHERE generation_id = $1 AND state = 'PREPARING'`,
        [command.generationId],
      );
      await client.query('COMMIT');
      return Object.freeze({
        dataState: remaining.some((element) =>
          executesInApprovedAttempt(element),
        )
          ? 'PENDING_IN_ATTEMPT'
          : 'NOT_REQUIRED',
        diff: rendered,
        generationId: command.generationId,
        generationNumber,
        preparedSubsetDigest,
        receipt,
        remainingPlanDigest,
        schemaState: 'APPLIED',
        sourceManifestRoot: Buffer.from(source.manifestRoot, 'hex'),
        sourceReleaseId: pointer.release_id,
        targetManifestRoot: Buffer.from(target.manifestRoot, 'hex'),
        targetReleaseId: command.targetReleaseId,
        transitionPlanDigest,
      });
    } catch (error) {
      await rollbackQuietly(client);
      throw withPlainNextStep(error);
    } finally {
      client.release();
    }
  }

  async executeApprovedAttempt(
    command: ExecuteModuleStorageAttemptCommand,
  ): Promise<ModuleStorageAttemptResult> {
    assertUuid(command.context.tenantId, 'tenantId');
    assertUuid(command.context.environmentId, 'environmentId');
    assertUuid(command.context.principalId, 'principalId');
    assertUuid(command.activationAttemptId, 'activationAttemptId');
    assertUuid(command.coordinatorId, 'coordinatorId');
    assertUuid(command.generationId, 'generationId');
    const client = await this.materializerPool.connect();
    let generationLockHeld = false;
    let deferredOnlineFamilyElementsProcessed: number | null = null;
    try {
      await assertMaterializerSession(client);
      await acquireGenerationSessionLock(client, command.generationId);
      generationLockHeld = true;
      await beginAttemptStep(client);
      await setMaterializerScope(client, command.context);
      const generation = await loadGeneration(client, command);
      const [source, target] = await Promise.all([
        loadVerifiedReleaseStorage(
          client,
          command.context.tenantId,
          command.context.environmentId,
          generation.source_release_id,
        ),
        loadVerifiedReleaseStorage(
          client,
          command.context.tenantId,
          command.context.environmentId,
          generation.target_release_id,
        ),
      ]);
      const transition = requiredTransition(source, target);
      assertTransitionPair(transition, source, target);
      deferredOnlineFamilyElementsProcessed = transition.elements.filter(
        (element) =>
          element.classification.preparationValidity === 'deferredOnlineFamily',
      ).length;
      const completed = await loadCompletedAttemptReceipt(
        client,
        command,
        generation,
      );
      if (completed) {
        await client.query('COMMIT');
        return {
          deferredOnlineFamilyElementsProcessed,
          disposition: 'READY_TO_SWAP',
          receipt: completed,
        };
      }
      if (generation.state === 'READY_TO_SWAP') {
        throw failure(
          'ATTEMPT_READY_EVIDENCE_MISSING',
          "this change's storage was already finished under an earlier approval, and only that approval can still make it live: approving it again does not help. Send another change; once that is live, this one is closed and can be prepared again",
        );
      }
      await assertApprovedAttempt(client, command, generation.preparation_id);
      if (
        source.target.entities.length > 0 ||
        target.target.entities.length > 0
      ) {
        await ensureUnicodeCaseFoldFunction(client);
        await ensureSearchKeyFunction(client);
      }
      const claim = await client.query<{
        coordinator_id: string;
        generation_id: string;
      }>(
        `INSERT INTO north_star_internal.module_storage_attempt_claims (
           tenant_id, environment_id, generation_id, activation_attempt_id,
           coordinator_id, claim_state
         ) VALUES ($1,$2,$3,$4,$5,'CLAIMED')
         ON CONFLICT (tenant_id, environment_id, activation_attempt_id)
         DO UPDATE SET coordinator_id = EXCLUDED.coordinator_id,
                       claim_state = 'CLAIMED',
                       updated_at = transaction_timestamp()
          WHERE module_storage_attempt_claims.generation_id = EXCLUDED.generation_id
            AND module_storage_attempt_claims.claim_state IN ('CLAIMED', 'RECONCILING')
         RETURNING coordinator_id, generation_id`,
        [
          command.context.tenantId,
          command.context.environmentId,
          command.generationId,
          command.activationAttemptId,
          command.coordinatorId,
        ],
      );
      if (claim.rowCount !== 1) {
        throw failure(
          'ATTEMPT_CLAIM_MISMATCH',
          'attempt claim is terminal or belongs to a different generation',
        );
      }
      await client.query(
        `UPDATE north_star_internal.module_storage_generations
            SET state = 'IN_ATTEMPT'
          WHERE generation_id = $1
            AND state IN ('PREPARED', 'IN_ATTEMPT', 'RECONCILING')`,
        [command.generationId],
      );
      await client.query('COMMIT');
      await this.faultHooks.afterClaimCommitted?.();

      for (const element of transition.elements.filter((candidate) =>
        executesInApprovedAttempt(candidate),
      )) {
        await retryWhileBusy(client, () =>
          this.runAttemptStep(
            command,
            generation,
            source,
            target,
            element,
            client,
          ),
        );
        await this.faultHooks.afterStepCommitted?.();
      }

      await beginAttemptStep(client);
      await setMaterializerScope(client, command.context);
      await assertApprovedAttempt(client, command, generation.preparation_id);
      const past = new Set([
        generation.source_release_id,
        generation.target_release_id,
      ]);
      const verification = await verifyCatalogWithHistory(
        client,
        command.context,
        // The release going live is complete by now: nothing of its own is
        // optional, whatever its step rows say.
        await loadAccountedRoots(client, command.context, [
          { pending: NOTHING_PENDING, target: source.target },
          { pending: NOTHING_PENDING, target: target.target },
        ]),
        await loadRetiredStorage(client, command.context, past),
        past,
      );
      if (verification.drift.length > 0) {
        throw failure('CATALOG_DRIFT', verification.drift.join('; '));
      }
      await assertApprovedAttempt(client, command, generation.preparation_id);
      const receipt = await appendCatalogReceipt(
        client,
        command.context,
        command.generationId,
        generation.source_release_id,
        Buffer.from(generation.source_manifest_root).toString('hex'),
        generation.target_release_id,
        Buffer.from(generation.target_manifest_root).toString('hex'),
        new Uint8Array(generation.prepared_subset_digest),
        new Uint8Array(generation.remaining_plan_digest),
        verification.digest,
        'READY_TO_SWAP',
      );
      const completedClaim = await client.query(
        `UPDATE north_star_internal.module_storage_attempt_claims
            SET claim_state = 'COMPLETED', updated_at = transaction_timestamp()
          WHERE tenant_id = $1 AND environment_id = $2
            AND generation_id = $3 AND activation_attempt_id = $4
            AND coordinator_id = $5 AND claim_state = 'CLAIMED'`,
        [
          command.context.tenantId,
          command.context.environmentId,
          command.generationId,
          command.activationAttemptId,
          command.coordinatorId,
        ],
      );
      if (completedClaim.rowCount !== 1) {
        throw failure(
          'ATTEMPT_CLAIM_COMPLETION_MISMATCH',
          'READY evidence requires the currently claimed generation and coordinator',
        );
      }
      const readyGeneration = await client.query(
        `UPDATE north_star_internal.module_storage_generations
            SET state = 'READY_TO_SWAP'
          WHERE generation_id = $1 AND state IN ('IN_ATTEMPT', 'RECONCILING')`,
        [command.generationId],
      );
      if (readyGeneration.rowCount !== 1) {
        throw failure(
          'GENERATION_READY_STATE_MISMATCH',
          'READY evidence requires an executable durable generation state',
        );
      }
      await client.query('COMMIT');
      return {
        deferredOnlineFamilyElementsProcessed,
        disposition: 'READY_TO_SWAP',
        receipt,
      };
    } catch (error) {
      await rollbackQuietly(client);
      if (isAmbiguousModuleStorageDatabaseError(error)) {
        try {
          await recordReconciling(this.materializerPool, command);
        } catch {
          /* unavailable databases retain the durable claim/checkpoint for retry */
        }
        return {
          deferredOnlineFamilyElementsProcessed: null,
          disposition: 'RECONCILING',
          receipt: null,
        };
      }
      throw error;
    } finally {
      if (generationLockHeld) {
        await releaseGenerationSessionLockQuietly(client, command.generationId);
      }
      client.release();
    }
  }

  /** One step of an approved attempt, committed with its step row; run again
   *  after a busy table, it starts from what was committed. */
  private async runAttemptStep(
    command: ExecuteModuleStorageAttemptCommand,
    generation: GenerationRow,
    source: VerifiedReleaseStorage,
    target: VerifiedReleaseStorage,
    element: StorageTransitionElement,
    client: PoolClient,
  ): Promise<void> {
    if (element.kind === 'backfill') {
      await this.applyBackfill(
        command,
        generation.preparation_id,
        target.target,
        element,
        client,
      );
    }
    await beginAttemptStep(
      client,
      element.kind === 'createIndex'
        ? 'BEGIN ISOLATION LEVEL READ COMMITTED'
        : 'BEGIN',
    );
    await setMaterializerScope(client, command.context);
    await assertApprovedAttempt(client, command, generation.preparation_id);
    if (!(await hasAppliedAttemptElement(client, command, element))) {
      if (element.kind !== 'backfill') {
        await appendApplication(
          client,
          command,
          element,
          'STARTED',
          command.activationAttemptId,
        );
        const searchKey = locateSearchKey(target.target, element);
        if (searchKey) {
          // The key column is shared by every tenant on the table, so it
          // is built from the union over every live root, never from the
          // activating tenant's layout alone. Loaded again for each key:
          // the storage lock is free between two steps, so another company
          // may have gone live with a field this key must find.
          const liveTables = mergeExpectedTables(
            await loadAccountedLiveTargets(client, command.context, [
              source.target,
              target.target,
            ]),
          );
          await rebuildSearchKey(
            client,
            searchKey.entity,
            liveSearchKey(liveTables, searchKey.entity.physicalTableName),
          );
        } else {
          await applyDdlElement(
            client,
            target.target,
            element,
            this.policy.dateTimeWindowRowCeiling,
            element.kind === 'addNotValidConstraint'
              ? {
                  ...NO_INERT_PREPARATION,
                  abandonedEnumOptions: await pastEnumOptions(
                    client,
                    command.context,
                    generation,
                    source.target,
                    target.target,
                  ),
                }
              : undefined,
          );
        }
      }
      await appendApplication(
        client,
        command,
        element,
        'APPLIED',
        command.activationAttemptId,
      );
    }
    await client.query('COMMIT');
  }

  async verifyLiveCatalog(
    context: TrustedRequestContext,
  ): Promise<CatalogVerification> {
    const client = await this.materializerPool.connect();
    try {
      await assertMaterializerSession(client);
      // Under the storage lock, as every change to the catalog is: otherwise a
      // preparation committed between two reads here looks like a surplus column.
      await beginLocked(client);
      await setMaterializerScope(client, context);
      const roots = await loadLiveRoots(client, context);
      const accounted = await accountedRootsOf(client, context, roots);
      const result = await verifyCatalogWithHistory(
        client,
        context,
        await loadAccountedRoots(client, context, accounted),
        await loadRetiredStorage(client, context, new Set(roots)),
        new Set(roots),
      );
      if (result.drift.length > 0) {
        throw failure('CATALOG_DRIFT', result.drift.join('; '));
      }
      await reconcileReferenceCounts(client, context, roots);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await rollbackQuietly(client);
      throw error;
    } finally {
      client.release();
    }
  }

  /**
   * Rebuilds only the derived posted-stock rows for the trusted tenant and
   * environment. The movement ledger remains untouched. The same advisory
   * generation lock used by posting and aggregate reads pins the ledger while
   * the projection is replaced.
   */
  async rebuildPostedStockBalances(
    context: TrustedRequestContext,
  ): Promise<PostedStockBalanceRebuildResult> {
    const client = await this.materializerPool.connect();
    try {
      assertTrustedRequestContext(context);
      await assertMaterializerSession(client);
      await beginLocked(client);
      await setMaterializerScope(client, context);
      const pointer = await requiredOne<{ release_id: string | null }>(
        client,
        `SELECT release_id
           FROM north_star_internal.module_storage_read_active_release_pointer($1, $2)`,
        [context.tenantId, context.environmentId],
        'active release pointer',
      );
      if (!pointer.release_id) {
        throw failure(
          'POSTED_STOCK_BALANCE_RELEASE_MISSING',
          'posted-stock rebuild requires an active release',
        );
      }
      const release = await loadVerifiedReleaseStorage(
        client,
        context.tenantId,
        context.environmentId,
        pointer.release_id,
      );
      const result = await rebuildPostedStockBalanceOnClient(
        client,
        release.target,
        context,
      );
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await rollbackQuietly(client);
      throw error;
    } finally {
      client.release();
    }
  }

  async rebuildReceivedQuantities(
    context: TrustedRequestContext,
  ): Promise<number> {
    const client = await this.materializerPool.connect();
    try {
      assertTrustedRequestContext(context);
      await assertMaterializerSession(client);
      await beginLocked(client);
      await setMaterializerScope(client, context);
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [aggregateGenerationLockKey(context.tenantId, context.environmentId)],
      );
      const pointer = await requiredOne<{ release_id: string | null }>(
        client,
        'SELECT release_id FROM north_star_internal.module_storage_read_active_release_pointer($1,$2)',
        [context.tenantId, context.environmentId],
        'active release pointer',
      );
      if (!pointer.release_id)
        throw failure(
          'POSTED_STOCK_BALANCE_RELEASE_MISSING',
          'Received rebuild requires an active release',
        );
      const release = await loadVerifiedReleaseStorage(
        client,
        context.tenantId,
        context.environmentId,
        pointer.release_id,
      );
      const count = await rebuildReceivedQuantitiesOnClient(
        client,
        release.target,
        context,
      );
      await client.query('COMMIT');
      return count;
    } catch (error) {
      await rollbackQuietly(client);
      throw error;
    } finally {
      client.release();
    }
  }

  async rebuildFulfillmentProjections(
    context: TrustedRequestContext,
  ): Promise<number> {
    const client = await this.materializerPool.connect();
    try {
      assertTrustedRequestContext(context);
      await assertMaterializerSession(client);
      await beginLocked(client);
      await setMaterializerScope(client, context);
      await client.query(
        'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
        [aggregateGenerationLockKey(context.tenantId, context.environmentId)],
      );
      const pointer = await requiredOne<{ release_id: string | null }>(
        client,
        'SELECT release_id FROM north_star_internal.module_storage_read_active_release_pointer($1,$2)',
        [context.tenantId, context.environmentId],
        'active release pointer',
      );
      if (!pointer.release_id)
        throw failure(
          'POSTED_STOCK_BALANCE_RELEASE_MISSING',
          'Fulfillment rebuild requires an active release',
        );
      const release = await loadVerifiedReleaseStorage(
        client,
        context.tenantId,
        context.environmentId,
        pointer.release_id,
      );
      const count = await rebuildFulfillmentProjectionsOnClient(
        client,
        release.target,
        context,
      );
      await client.query('COMMIT');
      return count;
    } catch (error) {
      await rollbackQuietly(client);
      throw error;
    } finally {
      client.release();
    }
  }

  private async applyBackfill(
    command: ExecuteModuleStorageAttemptCommand,
    preparationId: string,
    target: StorageTargetPayloadV1,
    element: StorageTransitionElement,
    controlClient: PoolClient,
  ): Promise<void> {
    if (!this.moduleRuntimePool) {
      throw failure(
        'MODULE_RUNTIME_POOL_REQUIRED',
        'backfill requires the DML-only module runtime pool',
      );
    }
    const located = locateColumn(target, element);
    if (
      located.column.defaultSemantics !== 'declaredDefault' &&
      located.column.defaultSemantics !== 'coalesceAtRead'
    ) {
      throw failure(
        'BACKFILL_NOT_ADMISSIBLE',
        'v1 accepts only residual-row-correct declared-default/coalesce transitions',
      );
    }
    const client = await this.moduleRuntimePool.connect();
    try {
      const role = await client.query<{ current_user: string }>(
        'SELECT current_user',
      );
      if (role.rows[0]?.current_user !== 'north_star_module_runtime') {
        throw failure(
          'MODULE_RUNTIME_ROLE_INVALID',
          'backfill pool must authenticate as north_star_module_runtime',
        );
      }
      let complete = false;
      while (!complete) {
        await beginAttemptStep(controlClient);
        await setMaterializerScope(controlClient, command.context);
        await client.query('BEGIN');
        await boundLockWaits(client);
        await client.query(
          `SELECT set_config('north_star.tenant_id', $1, true),
                  set_config('north_star.environment_id', $2, true)`,
          [command.context.tenantId, command.context.environmentId],
        );
        const authorized = await client.query<{ authorized: boolean }>(
          `SELECT authorized
             FROM north_star_internal.module_storage_lock_backfill_attempt(
               $1, $2, $3, $4
             )`,
          [
            command.context.tenantId,
            command.context.environmentId,
            command.activationAttemptId,
            preparationId,
          ],
        );
        if (authorized.rowCount !== 1 || !authorized.rows[0]?.authorized) {
          throw failure(
            'ATTEMPT_NOT_AUTHORIZED',
            'backfill mutation requires a current unconsumed approved attempt',
          );
        }
        const checkpoint = await client.query<{
          activation_attempt_id: string;
          complete: boolean;
          last_record_id: string | null;
        }>(
          `SELECT activation_attempt_id, complete, last_record_id
             FROM north_star_internal.module_storage_backfill_checkpoints
            WHERE tenant_id = $1 AND environment_id = $2
              AND generation_id = $3 AND element_id = $4
            FOR UPDATE`,
          [
            command.context.tenantId,
            command.context.environmentId,
            command.generationId,
            element.elementId,
          ],
        );
        const prior = checkpoint.rows[0];
        if (
          prior &&
          prior.activation_attempt_id !== command.activationAttemptId
        ) {
          throw failure(
            'BACKFILL_ATTEMPT_MISMATCH',
            'durable checkpoint belongs to a different activation attempt',
          );
        }
        if (prior?.complete) {
          await client.query('COMMIT');
          await controlClient.query('COMMIT');
          return;
        }
        const last = prior?.last_record_id ?? null;
        const updated = await client.query<{ record_id: string }>(
          `WITH batch AS (
             SELECT record_id
               FROM north_star_module.${quoted(located.entity.physicalTableName)}
              WHERE tenant_id = $1 AND environment_id = $2
                AND ${quoted(located.column.physicalName)} IS NULL
                AND ($3::uuid IS NULL OR record_id > $3)
              ORDER BY record_id LIMIT 100 FOR UPDATE
           )
           UPDATE north_star_module.${quoted(located.entity.physicalTableName)} AS target
              SET ${quoted(located.column.physicalName)} = $4
             FROM batch WHERE target.tenant_id = $1 AND target.environment_id = $2
               AND target.record_id = batch.record_id
           RETURNING target.record_id`,
          [
            command.context.tenantId,
            command.context.environmentId,
            last,
            databaseDefaultValue(located.column.defaultValue),
          ],
        );
        const updatedCount = updated.rowCount ?? 0;
        complete = updatedCount < 100;
        const next =
          updated.rows
            .map((row) => row.record_id)
            .toSorted()
            .at(-1) ?? last;
        await client.query(
          `INSERT INTO north_star_internal.module_storage_backfill_checkpoints (
             tenant_id, environment_id, generation_id, element_id,
             activation_attempt_id, last_record_id, rows_applied, complete
           ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT (tenant_id, environment_id, generation_id, element_id)
           DO UPDATE SET last_record_id = EXCLUDED.last_record_id,
             rows_applied = module_storage_backfill_checkpoints.rows_applied + EXCLUDED.rows_applied,
             complete = EXCLUDED.complete, updated_at = transaction_timestamp()
           WHERE module_storage_backfill_checkpoints.activation_attempt_id =
                 EXCLUDED.activation_attempt_id`,
          [
            command.context.tenantId,
            command.context.environmentId,
            command.generationId,
            element.elementId,
            command.activationAttemptId,
            next,
            updatedCount,
            complete,
          ],
        );
        const stillAuthorized = await client.query<{ authorized: boolean }>(
          `SELECT authorized
             FROM north_star_internal.module_storage_lock_backfill_attempt(
               $1, $2, $3, $4
             )`,
          [
            command.context.tenantId,
            command.context.environmentId,
            command.activationAttemptId,
            preparationId,
          ],
        );
        if (
          stillAuthorized.rowCount !== 1 ||
          !stillAuthorized.rows[0]?.authorized
        ) {
          throw failure(
            'ATTEMPT_NOT_AUTHORIZED',
            'backfill mutation lost approval before its durable checkpoint',
          );
        }
        await client.query('COMMIT');
        await controlClient.query('COMMIT');
        await this.faultHooks.afterBackfillCheckpointCommitted?.({
          elementId: element.elementId,
          rowsApplied: updatedCount,
        });
      }
    } catch (error) {
      await rollbackQuietly(client);
      throw error;
    } finally {
      client.release();
    }
  }
}

export function assertNonDestructiveStorageStatements(
  statements: readonly StorageRendererStatement[],
): void {
  const diagnostics = validateStorageRendererStatements(statements);
  if (diagnostics.length > 0) {
    throw failure(
      'DESTRUCTIVE_STORAGE_DDL_REJECTED',
      `destructive storage operation rejected: ${diagnostics.map((item) => item.subjectId).join(', ')}`,
    );
  }
}

async function loadVerifiedReleaseStorage(
  client: PoolClient,
  tenantId: string,
  environmentId: string,
  releaseId: string,
): Promise<VerifiedReleaseStorage> {
  const artifacts = await client.query<ArtifactRow>(
    `SELECT release_content_hash, artifact_kind, canonical_bytes, content_hash, domain_tag
       FROM north_star_internal.module_storage_read_release_artifacts($1, $2, $3)`,
    [tenantId, environmentId, releaseId],
  );
  const releaseContentHash = artifacts.rows[0]?.release_content_hash;
  if (!releaseContentHash) {
    throw failure('RECORD_NOT_FOUND', 'persisted release root is unavailable');
  }
  if (
    artifacts.rows.some(
      (row) => row.release_content_hash !== releaseContentHash,
    )
  ) {
    throw failure(
      'RELEASE_SCOPE_MISMATCH',
      'release artifact reader returned more than one scoped release root',
    );
  }
  const byHash = new Map(artifacts.rows.map((row) => [row.content_hash, row]));
  for (const row of artifacts.rows) verifyArtifact(row);
  const manifestRow = byHash.get(releaseContentHash);
  if (!manifestRow || manifestRow.artifact_kind !== 'releaseManifest') {
    throw failure(
      'RELEASE_MANIFEST_MISSING',
      'persisted release root is unavailable',
    );
  }
  const manifest = decodeCanonical(manifestRow.canonical_bytes) as {
    projections: Array<{
      artifactRoot: string;
      familyId: string;
      semanticDigest: string;
    }>;
  };
  const projection = (familyId: string) => {
    const reference = manifest.projections.find(
      (item) => item.familyId === familyId,
    );
    if (!reference) return null;
    const manifestArtifact = byHash.get(reference.artifactRoot);
    if (!manifestArtifact)
      throw failure('PROJECTION_MANIFEST_MISSING', familyId);
    const projectionManifest = decodeCanonical(
      manifestArtifact.canonical_bytes,
    ) as {
      chunks: Array<{ contentHash: string }>;
      semanticDigest: string;
    };
    if (
      projectionManifest.chunks.length !== 1 ||
      projectionManifest.semanticDigest !== reference.semanticDigest
    ) {
      throw failure('PROJECTION_LINK_MISMATCH', familyId);
    }
    const chunk = byHash.get(projectionManifest.chunks[0]!.contentHash);
    if (!chunk) throw failure('PROJECTION_CHUNK_MISSING', familyId);
    return {
      artifactRoot: reference.artifactRoot,
      payload: decodeCanonical(chunk.canonical_bytes),
      semanticDigest: reference.semanticDigest,
    };
  };
  const targetProjection = projection(PROJECTION_FAMILY_IDS.storageTarget);
  if (!targetProjection)
    throw failure('STORAGE_TARGET_MISSING', 'release lacks storage target');
  const target = targetProjection.payload as unknown as StorageTargetPayloadV1;
  const hasInventoryFactTarget =
    Array.isArray(target.entities) &&
    target.entities.some((entity) => entity.factStorage !== undefined);
  const hasEntityOwnedTarget =
    Array.isArray(target.entities) &&
    target.entities.some((entity) => entity.legalEntity !== undefined);
  const expectedStorageTargetPayloadVersion = hasInventoryFactTarget
    ? storageTargetPayloadV3Version
    : hasEntityOwnedTarget
      ? storageTargetPayloadV2Version
      : STORAGE_TARGET_PAYLOAD_VERSION;
  if (
    target.kind !== 'storageTargetPayload' ||
    !Array.isArray(target.entities) ||
    target.schemaVersion !== expectedStorageTargetPayloadVersion ||
    target.rendererPolicyVersion !== STORAGE_RENDERER_POLICY_VERSION ||
    target.providerAbi.managedSchema !== 'north_star_module' ||
    target.providerAbi.materializerRole !== 'north_star_module_materializer' ||
    target.providerAbi.runtimeRole !== 'north_star_module_runtime' ||
    target.backfillInvariant.completenessLoadBearing !== false
  ) {
    throw failure(
      'STORAGE_TARGET_ABI_MISMATCH',
      'storage target does not bind the P2a provider ABI',
    );
  }
  const transitionProjection = projection(
    PROJECTION_FAMILY_IDS.storageTransition,
  );
  const transition = transitionProjection?.payload as
    StorageTransitionEnvelope | undefined;
  if (
    transition &&
    (transition.kind !== 'storageTransitionEnvelope' ||
      transition.schemaVersion !== STORAGE_TRANSITION_ENVELOPE_VERSION)
  ) {
    throw failure(
      'STORAGE_TRANSITION_VERSION_MISMATCH',
      'unsupported transition envelope',
    );
  }
  return {
    manifestRoot: releaseContentHash,
    storageTargetArtifactRoot: targetProjection.artifactRoot,
    storageTargetSemanticDigest: targetProjection.semanticDigest,
    target,
    transition: transition ?? null,
    transitionArtifactRoot: transitionProjection?.artifactRoot ?? null,
    transitionSemanticDigest: transitionProjection?.semanticDigest ?? null,
  };
}

function verifyArtifact(row: ArtifactRow): void {
  if (
    !sha256Pattern.test(row.content_hash) ||
    hash(row.domain_tag, row.canonical_bytes) !== row.content_hash
  ) {
    throw failure(
      'ARTIFACT_CONTENT_HASH_MISMATCH',
      'persisted artifact bytes failed content-hash verification',
    );
  }
  decodeCanonical(row.canonical_bytes);
}

function decodeCanonical(bytes: Uint8Array): Record<string, unknown> {
  try {
    const text = new TextDecoder().decode(bytes);
    const value: unknown = JSON.parse(text);
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      canonicalize(value) !== text
    ) {
      throw new Error('non-canonical');
    }
    return value as Record<string, unknown>;
  } catch {
    throw failure('ARTIFACT_NOT_CANONICAL', 'artifact is not canonical JSON');
  }
}

function requiredTransition(
  source: VerifiedReleaseStorage,
  target: VerifiedReleaseStorage,
): StorageTransitionEnvelope {
  if (
    !target.transition ||
    !target.transitionArtifactRoot ||
    !target.transitionSemanticDigest
  ) {
    throw failure(
      'TRANSITION_REQUIRED',
      'P2b requires the exact compiled storage transition projection',
    );
  }
  if (target.transition.elements.length === 0) {
    throw failure(
      'NO_STORAGE_TRANSITION',
      'v1 no-transition activation remains on the unchanged kernel path',
    );
  }
  return target.transition;
}

function assertTransitionPair(
  transition: StorageTransitionEnvelope,
  source: VerifiedReleaseStorage,
  target: VerifiedReleaseStorage,
): void {
  if (
    transition.fromReleaseRoot !== source.manifestRoot ||
    transition.fromStorageTargetArtifactRoot !==
      source.storageTargetArtifactRoot ||
    transition.fromStorageTargetSemanticDigest !==
      source.storageTargetSemanticDigest ||
    transition.toStorageTargetArtifactRoot !==
      target.storageTargetArtifactRoot ||
    transition.toStorageTargetSemanticDigest !==
      target.storageTargetSemanticDigest ||
    transition.totalOrdering !== 'declaredDependenciesThenElementIdCodeUnits'
  ) {
    throw failure(
      'TRANSITION_EXACT_PAIR_MISMATCH',
      'transition does not bind the exact persisted source/target pair',
    );
  }
}

function assertBackfillAdmissibility(
  target: StorageTargetPayloadV1,
  transition: StorageTransitionEnvelope,
): void {
  if (
    target.backfillInvariant.completenessLoadBearing !== false ||
    target.backfillInvariant.residualRowsRequire !==
      'declaredDefaultOrCoalesceAtRead'
  ) {
    throw failure(
      'BACKFILL_INVARIANT_MISMATCH',
      'backfill completeness may not be load-bearing',
    );
  }
  for (const element of transition.elements.filter(
    (item) => item.kind === 'backfill',
  )) {
    const { column } = locateColumn(target, element);
    if (
      column.defaultSemantics !== 'declaredDefault' &&
      column.defaultSemantics !== 'coalesceAtRead'
    ) {
      throw failure('BACKFILL_NOT_ADMISSIBLE', element.elementId);
    }
  }
}

async function applyDdlElement(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
  dateTimeWindowRowCeiling: number = DATE_TIME_WINDOW_ROW_CEILING,
  inert: InertPreparation = NO_INERT_PREPARATION,
): Promise<void> {
  switch (element.kind) {
    case 'createTable': {
      const entity = target.entities.find(
        (item) => item.physicalTableName === element.physicalObjectName,
      );
      if (!entity) throw failure('ELEMENT_TARGET_MISSING', element.elementId);
      await createManagedTable(client, target, entity, inert);
      return;
    }
    case 'createPartition': {
      const located = locateFactPartition(target, element);
      await client.query(
        `CREATE TABLE IF NOT EXISTS north_star_module.${quoted(located.partition.physicalTableName)}
           PARTITION OF north_star_module.${quoted(located.entity.physicalTableName)}
           FOR VALUES WITH (
             MODULUS ${String(located.partition.modulus)},
             REMAINDER ${String(located.partition.remainder)}
           )`,
      );
      return;
    }
    case 'createCompanionTable': {
      const entity = target.entities.find(
        (candidate) =>
          candidate.factStorage?.companion.physicalTableName ===
          element.physicalObjectName,
      );
      if (!entity?.factStorage) {
        throw failure('ELEMENT_TARGET_MISSING', element.elementId);
      }
      await createFactCompanionTable(client, entity);
      return;
    }
    case 'createRejectMutationTrigger': {
      const located = locateRejectMutationTrigger(target, element);
      await ensureRejectMutationTrigger(
        client,
        located,
        element.physicalObjectName,
      );
      return;
    }
    case 'addAbiFunctionCheck': {
      await ensureAbiFunctionCheck(client, target, element);
      return;
    }
    case 'addColumn': {
      if (locateSearchKey(target, element)) {
        // Only the approved attempt rebuilds a key, from the live union.
        throw failure(
          'SEARCH_KEY_REBUILD_OUTSIDE_ATTEMPT',
          `${element.elementId} rebuilds a shared search key and runs only in the approved attempt`,
        );
      }
      const folded = locateFoldedColumn(target, element);
      if (folded) {
        await client.query(
          `ALTER TABLE north_star_module.${quoted(folded.entity.physicalTableName)}
             ADD COLUMN IF NOT EXISTS ${quoted(folded.column.physicalName)} text COLLATE "C"
             GENERATED ALWAYS AS (${unicodeCaseFoldSql(quoted(folded.column.sourceColumn))}) STORED`,
        );
        return;
      }
      const { column, entity } = locateColumn(target, element);
      if (!column.nullable)
        throw failure('NON_INERT_ADD_COLUMN', element.elementId);
      await client.query(
        `ALTER TABLE north_star_module.${quoted(entity.physicalTableName)}
           ADD COLUMN IF NOT EXISTS ${quoted(column.physicalName)} ${safeType(column.postgresqlType)}${defaultSql(column.defaultSemantics, column.defaultValue, column.postgresqlType)}`,
      );
      // A company-scoped table grants UPDATE per column at creation, so a
      // column added later carries the same grant or the runtime cannot write
      // it and the catalog drifts from the expected column grants.
      if (
        entity.legalEntity &&
        !entity.factStorage &&
        !entity.periodLock &&
        entityOwnedMutableColumnNames(target, entity).includes(
          column.physicalName,
        )
      ) {
        await client.query(
          `GRANT UPDATE (${quoted(column.physicalName)})
             ON north_star_module.${quoted(entity.physicalTableName)}
             TO north_star_module_runtime`,
        );
      }
      return;
    }
    case 'createIndex': {
      const located = locateIndex(target, element);
      const reportIndex =
        located.index.indexKind === 'reportAccess'
          ? {
              table: located.entity.physicalTableName,
              index: located.index.physicalName,
              keys: [...located.index.columnNames],
            }
          : undefined;
      if (
        reportIndex &&
        element.classification.preparationValidity === 'deferredOnlineFamily'
      ) {
        await client.query(
          'LOCK TABLE north_star_module.' +
            quoted(reportIndex.table) +
            ' IN SHARE MODE',
        );
        const problem = await reportIndexCeilingProblem(
          client,
          reportIndex,
          located.entity.entityId,
        );
        if (problem)
          throw new ModuleStorageMaterializationError(
            'REPORT_INDEX_UNAVAILABLE',
            problem,
            reportIndex.index,
          );
      }
      if (
        located.index.indexKind === 'dateTimeWindow' &&
        element.classification.preparationValidity === 'deferredOnlineFamily'
      ) {
        await probeDateTimeWindowCeiling(
          client,
          located.entity,
          element,
          dateTimeWindowRowCeiling,
        );
      }
      const columns = indexColumnExpressions(located.entity, located.index);
      const predicate = indexPredicateSql(located.entity, located.index);
      await client.query(
        `CREATE ${isUniqueStorageIndex(located.index) ? 'UNIQUE ' : ''}INDEX IF NOT EXISTS ${quoted(located.index.physicalName)}
           ON north_star_module.${quoted(located.entity.physicalTableName)}
           (${columns.join(', ')})${predicate ? ` WHERE ${predicate}` : ''}`,
      );
      if (
        reportIndex &&
        !(await reportIndexReady(
          client,
          reportIndex.table,
          reportIndex.index,
          reportIndex.keys,
        ))
      )
        throw new ModuleStorageMaterializationError(
          'REPORT_INDEX_UNAVAILABLE',
          located.entity.entityId +
            ' needs a ready index on ' +
            reportIndex.keys.join(', '),
          reportIndex.index,
        );
      return;
    }
    case 'addForeignKey': {
      const relation = target.relations.find(
        (item) => item.foreignKey.physicalName === element.physicalObjectName,
      );
      if (
        !relation ||
        relation.foreignKey.onDelete !== 'restrict' ||
        relation.foreignKey.onUpdate !== 'restrict'
      ) {
        throw failure('DESTRUCTIVE_FOREIGN_KEY_REJECTED', element.elementId);
      }
      const source = requiredEntity(target, relation.sourceEntityId);
      const targetEntity = requiredEntity(target, relation.targetEntityId);
      const exists = await client.query<{ present: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM pg_constraint AS constraint_record
           JOIN pg_class AS relation_record
             ON relation_record.oid = constraint_record.conrelid
           JOIN pg_namespace AS namespace_record
             ON namespace_record.oid = relation_record.relnamespace
          WHERE namespace_record.nspname = 'north_star_module'
            AND relation_record.relname = $1
            AND constraint_record.conname = $2
         ) AS present`,
        [source.physicalTableName, relation.foreignKey.physicalName],
      );
      if (exists.rows[0]?.present) return;
      await withMaterializerGrant(
        client,
        'REFERENCES',
        targetEntity.physicalTableName,
        // The order ALTER TABLE takes them in: the source, then the target.
        [source.physicalTableName, targetEntity.physicalTableName],
        () => {
          const add = () =>
            client.query(
              `ALTER TABLE north_star_module.${quoted(source.physicalTableName)}
             ADD CONSTRAINT ${quoted(relation.foreignKey.physicalName)}
             FOREIGN KEY (${relation.foreignKey.sourceColumns.map(quoted).join(', ')})
             REFERENCES north_star_module.${quoted(targetEntity.physicalTableName)}
             (${relation.foreignKey.targetColumns.map(quoted).join(', ')})
             ON DELETE RESTRICT ON UPDATE RESTRICT`,
            );
          return readByMaterializer(source) && !readByMaterializer(targetEntity)
            ? withLinksProbed(
                client,
                [source.physicalTableName, relation.foreignKey.sourceColumns],
                [
                  targetEntity.physicalTableName,
                  relation.foreignKey.targetColumns,
                ],
                relation.relationColumn.physicalName,
                add,
              )
            : add();
        },
      );
      return;
    }
    case 'relaxNotNull': {
      if (element.fieldId !== null) {
        // BILLING-BINDINGS-1B (S22): a released required FIELD made optional.
        // The same guard as the relation path: the target must itself say the
        // column is optional, or the plan and the payload disagree.
        const owner = requiredEntity(target, element.subjectId);
        const fieldColumns = owner.columns.filter(
          (item) =>
            item.canonicalFieldId === element.fieldId &&
            item.physicalName === element.physicalObjectName,
        );
        const column = fieldColumns.length === 1 ? fieldColumns[0] : undefined;
        if (!column) throw failure('ELEMENT_TARGET_MISSING', element.elementId);
        if (!column.nullable || column.fieldContract?.required !== false) {
          throw failure('NON_WIDENING_RELAX_NOT_NULL', element.elementId);
        }
        await client.query(
          `ALTER TABLE north_star_module.${quoted(owner.physicalTableName)}
             ALTER COLUMN ${quoted(column.physicalName)} DROP NOT NULL`,
        );
        return;
      }
      const matches = target.relations.filter(
        (item) =>
          item.relationColumn.physicalName === element.physicalObjectName &&
          item.relationColumn.origin !== 'field',
      );
      const relation = matches.length === 1 ? matches[0] : undefined;
      if (!relation) throw failure('ELEMENT_TARGET_MISSING', element.elementId);
      // The mirror of `addColumn`'s NON_INERT_ADD_COLUMN guard. The target this
      // element is executed against must itself say the column is optional; if
      // it does not, the plan and the payload disagree and the safe move is to
      // refuse rather than to drop a constraint the target still asserts.
      if (!relation.relationColumn.nullable) {
        throw failure('NON_WIDENING_RELAX_NOT_NULL', element.elementId);
      }
      const source = requiredEntity(target, relation.sourceEntityId);
      // `DROP NOT NULL` on an already-nullable column succeeds and changes
      // nothing, so preparation may be replayed without a guard query.
      await client.query(
        `ALTER TABLE north_star_module.${quoted(source.physicalTableName)}
           ALTER COLUMN ${quoted(relation.relationColumn.physicalName)} DROP NOT NULL`,
      );
      return;
    }
    case 'backfill':
      throw failure('BACKFILL_REQUIRES_DML_ROLE', element.elementId);
    case 'addNotValidConstraint':
      {
        const capture = locateDateTimeCaptureCheck(target, element);
        if (capture) {
          await ensureDateTimeCaptureCheck(
            client,
            capture.entity,
            capture.check,
          );
          return;
        }
        const located = locateCheckConstraint(target, element);
        await ensureEnumCheckConstraint(client, located.entity, located.check);
        // STORAGE-ON-1: another company's design with fewer of these options
        // may have gone live between this change's review and its go-live. Its
        // check is then on the shared table already, and only widened.
        await widenNarrowerEnumCheck(
          client,
          located.entity,
          located.check,
          inert.abandonedEnumOptions.get(
            `${located.entity.physicalTableName}.${located.check.physicalName}`,
          ),
        );
      }
      return;
    case 'widenEnumDomain':
      {
        const located = locateCheckConstraint(target, element);
        await widenEnumDomainCheck(
          client,
          located.entity,
          located.check,
          inert.abandonedEnumOptions.get(
            `${located.entity.physicalTableName}.${located.check.physicalName}`,
          ),
        );
      }
      return;
    case 'duplicateScan':
    case 'tightenNotNull':
    case 'validateConstraint':
      return;
  }
}

function confirmedFactTriggers(tableName: string) {
  const table = 'north_star_module.' + quoted(tableName);
  return [
    {
      name: 'confirmed_fact_insert',
      tableName,
      definition: `CREATE TRIGGER confirmed_fact_insert BEFORE INSERT ON ${table} FOR EACH ROW EXECUTE FUNCTION north_star_internal.verify_confirmed_fact()`,
    },
    {
      name: 'confirmed_fact_immutable',
      tableName,
      definition: `CREATE TRIGGER confirmed_fact_immutable BEFORE DELETE OR UPDATE OR TRUNCATE ON ${table} FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.custody_immutable()`,
    },
  ];
}

/**
 * STORAGE-RETIRE-2. What a refused change left behind that decides how the
 * next change is applied at preparation:
 *
 * - `abandonedEnumOptions`: per enum-domain check, the options only retired
 *   plans name. A widening keeps them (the union), never drops them.
 * - `convergeTables`: tables this target creates that already exist because a
 *   refused change staged them. They are converged (missing columns and the
 *   target's search key added, requiredness aligned, leftovers made optional)
 *   only while provably never live and empty: no accounted root claims the
 *   table, a retired plan explains it with the same table class, no column
 *   changed its type, and the heap has never held a row (`pg_relation_size`
 *   is zero, which row-level security cannot hide). Otherwise the table is
 *   left as it is and the catalog check refuses with `notConverged`'s reason.
 */
interface InertPreparation {
  readonly abandonedEnumOptions: ReadonlyMap<string, ReadonlySet<string>>;
  readonly convergeTables: ReadonlySet<string>;
  readonly notConverged: ReadonlyMap<string, string>;
}

const NO_INERT_PREPARATION: InertPreparation = Object.freeze({
  abandonedEnumOptions: new Map<string, ReadonlySet<string>>(),
  convergeTables: new Set<string>(),
  notConverged: new Map<string, string>(),
});

/**
 * BATCH-250C: a refused change's table that is not converged (it held rows,
 * the staff worker's admission probes among them, or it has another layout)
 * keeps its stored columns, so the target's grants or indexes can name a
 * column it lacks. That is the planned refusal with its plain next step, not
 * a database error the worker would retry and finally refuse as INTERNAL.
 */
function notConvergedRefusal(
  error: unknown,
  element: StorageTransitionElement,
  inert: InertPreparation,
  onceLive: OnceLiveStorage,
): unknown {
  const reason = inert.notConverged.get(element.physicalObjectName);
  const code = (error as { code?: unknown } | null)?.code;
  if (reason === undefined || (code !== '42703' && code !== '42804'))
    return error;
  return failure(
    'INERT_STORAGE_CONFLICT',
    `${whoStored(onceLive, element.physicalObjectName)} already stored this record type and it cannot be brought up to date (${reason}); give the record type another label`,
  );
}

/** Who left a table no live design names, in words. */
function whoStored(onceLive: OnceLiveStorage, table: string): string {
  return onceLive.plans.some(({ names }) => names.has(table))
    ? 'a design that was live before and is no longer (rolled back, for example)'
    : 'a change that never went live';
}

/**
 * ROLLBACK-DRIFT-1: a choice field a rolled back design left keeps its stored
 * check, and a record type its stored columns; a new design that names one with
 * other options or fields is refused in words, never narrowed or converged.
 */
function onceLiveRefusal(
  error: unknown,
  element: StorageTransitionElement,
  onceLive: OnceLiveStorage,
  liveNames: ReadonlySet<string>,
): unknown {
  const name = element.physicalObjectName;
  if (
    liveNames.has(name) ||
    !onceLive.plans.some(({ names }) => names.has(name))
  )
    return error;
  const code = (error as { code?: unknown } | null)?.code;
  if (code === '42703' || code === '42804')
    return failure(
      'INERT_STORAGE_CONFLICT',
      `${whoStored(onceLive, name)} already stored this record type with other fields, and what it stored is kept; give the record type another label`,
    );
  if (code !== 'ENUM_DOMAIN_NARROWING_REJECTED') return error;
  return failure(
    'INERT_STORAGE_CONFLICT',
    `${whoStored(onceLive, name)} already stored this choice field with other options, and what it stored is kept; give the field another label (${(error as Error).message})`,
  );
}

async function planInertPreparation(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  prepared: readonly StorageTransitionElement[],
  accountedRoots: readonly StorageTargetPayloadV1[],
  retiredStorage: Pick<
    RetiredStorage,
    'inFlight' | 'inFlightTables' | 'inFlightUnreadable' | 'settled' | 'targets'
  >,
  onceLiveOptions: ReadonlyMap<string, ReadonlySet<string>>,
): Promise<InertPreparation> {
  const retired = retiredStorage.targets;
  if (retired.length === 0 && onceLiveOptions.size === 0)
    return NO_INERT_PREPARATION;
  // Review F1: only a plan every generation of which is EXPIRED is acted on.
  // A PREPARED one may be another company's design between staging and its
  // preparation row; it is accepted as it is, never converged over, and its
  // options are not abandoned.
  const settledPlans = new Set(retiredStorage.settled);
  // BATCH-250C (J3): an in-flight plan counts as unsettled.
  const unsettled = [
    ...retired.filter((plan) => !settledPlans.has(plan)),
    ...(retiredStorage.inFlight ?? []),
  ];
  const liveBeforeTarget = new Set(
    accountedRoots.flatMap((root) =>
      root.entities.map((entity) => entity.physicalTableName),
    ),
  );
  // Abandoned means named only by settled retired plans: an option any
  // accounted root or any unsettled retired plan admits is kept out, and a
  // target without it narrows (refused).
  // ROLLBACK-DRIFT-2: or by a release that was live and no longer is.
  const abandonedEnumOptions = withOptions(
    abandonedEnumOptionsOf(retiredStorage.settled),
    onceLiveOptions,
  );
  for (const [key, options] of abandonedEnumOptionsOf([
    ...accountedRoots,
    ...unsettled,
  ])) {
    for (const option of options) abandonedEnumOptions.get(key)?.delete(option);
  }
  // Fix round 1 (review S4): an in-flight plan that cannot be read gives no
  // options and only the tables its generation created (not the live tables
  // it altered), so while one exists no option is treated as abandoned.
  if (retiredStorage.inFlightUnreadable === true) abandonedEnumOptions.clear();
  const unsettledTables = new Set([
    ...unsettled.flatMap((plan) =>
      plan.entities.map((entity) => entity.physicalTableName),
    ),
    ...(retiredStorage.inFlightTables ?? []),
  ]);
  const retiredEntities = new Map<string, StorageEntityTarget[]>();
  for (const plan of retired) {
    for (const entity of plan.entities) {
      retiredEntities.set(entity.physicalTableName, [
        ...(retiredEntities.get(entity.physicalTableName) ?? []),
        entity,
      ]);
    }
  }
  const convergeTables = new Set<string>();
  const notConverged = new Map<string, string>();
  for (const element of prepared) {
    if (element.kind !== 'createTable') continue;
    const entity = target.entities.find(
      (item) => item.physicalTableName === element.physicalObjectName,
    );
    if (!entity) continue;
    const table = entity.physicalTableName;
    const existing = await client.query<{
      kind: string;
    }>(
      `SELECT relation.relkind AS kind
         FROM pg_class AS relation
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname = 'north_star_module' AND relation.relname = $1`,
      [table],
    );
    const found = existing.rows[0];
    if (!found) continue;
    const plans = retiredEntities.get(table) ?? [];
    const reason = liveBeforeTarget.has(table)
      ? 'a live release already stores this record type with another layout'
      : plans.length === 0
        ? 'no refused change explains the stored table'
        : unsettledTables.has(table)
          ? 'another change to this record type is still being prepared for review'
          : plans.some(
                (plan) =>
                  canonicalize(nonAdditiveEntityShape(plan)) !==
                  canonicalize(nonAdditiveEntityShape(entity)),
              )
            ? 'a refused change stored this record type as another kind of record'
            : found.kind !== 'r'
              ? 'the stored table is partitioned or not a plain table'
              : !(await heapNeverHeldRow(client, table))
                ? 'the stored table is not empty'
                : await changedColumnType(client, entity);
    if (reason === null) convergeTables.add(table);
    else notConverged.set(table, reason);
  }
  return { abandonedEnumOptions, convergeTables, notConverged };
}

/** The heap of a managed table has never held a tuple since its last
 *  truncate: deleted-but-unvacuumed and rolled-back rows still count, and
 *  row-level security cannot hide it. */
async function heapNeverHeldRow(
  client: PoolClient,
  table: string,
): Promise<boolean> {
  const result = await client.query<{ empty: boolean }>(
    `SELECT pg_relation_size($1::regclass) = 0 AS empty`,
    [`north_star_module.${quoted(table)}`],
  );
  return result.rows[0]?.empty === true;
}

/** Per enum-domain check (`table.check`), every option a retired plan names. */
function abandonedEnumOptionsOf(
  retired: readonly StorageTargetPayloadV1[],
): Map<string, Set<string>> {
  const result = new Map<string, Set<string>>();
  for (const plan of retired) {
    for (const entity of plan.entities) {
      for (const check of entity.checkConstraints ?? []) {
        if (check.checkKind !== 'enumDomain') continue;
        const key = `${entity.physicalTableName}.${check.physicalName}`;
        const options = result.get(key) ?? new Set<string>();
        for (const option of check.enumOptionIds) options.add(option);
        result.set(key, options);
      }
    }
  }
  return result;
}

/** `into` with the options of `more` added, check by check. */
function withOptions(
  into: Map<string, Set<string>>,
  more: ReadonlyMap<string, ReadonlySet<string>>,
): Map<string, Set<string>> {
  for (const [key, options] of more)
    into.set(key, new Set([...(into.get(key) ?? []), ...options]));
  return into;
}

/** A column of the target whose stored type differs (the same field with
 *  another kind): convergence never retypes, so it is left to the check. */
async function changedColumnType(
  client: PoolClient,
  entity: StorageEntityTarget,
): Promise<string | null> {
  const stored = await managedColumnShapes(client, entity.physicalTableName);
  for (const column of entity.columns) {
    const actual = stored.get(column.physicalName);
    if (actual && actual.type !== catalogType(column.postgresqlType)) {
      return `the field ${column.canonicalFieldId} was stored with another type by a refused change`;
    }
  }
  return null;
}

async function managedColumnShapes(
  client: PoolClient,
  table: string,
): Promise<Map<string, { notNull: boolean; type: string }>> {
  const result = await client.query<{
    name: string;
    not_null: boolean;
    type: string;
  }>(
    `SELECT attribute.attname AS name,
            format_type(attribute.atttypid, attribute.atttypmod) AS type,
            attribute.attnotnull AS not_null
       FROM pg_attribute AS attribute
      WHERE attribute.attrelid = $1::regclass
        AND attribute.attnum > 0 AND NOT attribute.attisdropped`,
    [`north_star_module.${quoted(table)}`],
  );
  return new Map(
    result.rows.map((row) => [
      row.name,
      { notNull: row.not_null, type: row.type },
    ]),
  );
}

/**
 * Converge a never-live, empty table a refused change staged to this target's
 * layout, additively: missing columns are added (required ones NOT NULL, which
 * an empty table admits), a column's requiredness follows the target, and a
 * leftover column the target does not name is made optional so the
 * application's writes, which never name it, are not refused. Checks,
 * indexes, policies, triggers and grants are then ensured by the caller and
 * by their own elements, all idempotent. Nothing is dropped or retyped.
 */
async function convergeInertTable(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  entity: StorageEntityTarget,
): Promise<void> {
  const table = `north_star_module.${quoted(entity.physicalTableName)}`;
  // Review F1: emptiness is read again under a table lock that no writer can
  // pass, before any ALTER. BATCH-250C (J1): its wait is bounded by the lock
  // timeout the preparation set at its start (STORAGE-ON-1).
  await client.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
  if (!(await heapNeverHeldRow(client, entity.physicalTableName))) {
    throw failure(
      'INERT_STORAGE_CONFLICT',
      `a change that never went live already stored this record type and it cannot be brought up to date (the stored table is not empty); give the record type another label`,
    );
  }
  const stored = await managedColumnShapes(client, entity.physicalTableName);
  const relationColumns = target.relations
    .filter(
      (relation) =>
        relation.sourceEntityId === entity.entityId &&
        relation.relationColumn.origin !== 'field',
    )
    .map((relation) => relation.relationColumn);
  const wanted = new Map<string, { definition: string; nullable: boolean }>();
  for (const column of entity.columns) {
    wanted.set(column.physicalName, {
      definition: `${safeType(column.postgresqlType)}${column.nullable ? '' : ' NOT NULL'}${defaultSql(column.defaultSemantics, column.defaultValue, column.postgresqlType)}`,
      nullable: column.nullable,
    });
  }
  for (const column of relationColumns) {
    wanted.set(column.physicalName, {
      definition: `${safeType(column.postgresqlType)}${column.nullable ? '' : ' NOT NULL'}`,
      nullable: column.nullable,
    });
  }
  for (const column of entity.derivedStateFields) {
    wanted.set(column.physicalName, { definition: 'text', nullable: true });
  }
  for (const [name, column] of wanted) {
    const actual = stored.get(name);
    if (!actual) {
      await client.query(
        `ALTER TABLE ${table} ADD COLUMN ${quoted(name)} ${column.definition}`,
      );
    } else if (actual.notNull === column.nullable) {
      await client.query(
        `ALTER TABLE ${table} ALTER COLUMN ${quoted(name)} ${column.nullable ? 'DROP' : 'SET'} NOT NULL`,
      );
    }
  }
  for (const column of entity.foldedColumns ?? []) {
    await client.query(
      `ALTER TABLE ${table}
         ADD COLUMN IF NOT EXISTS ${quoted(column.physicalName)} text COLLATE "C"
         GENERATED ALWAYS AS (${unicodeCaseFoldSql(quoted(column.sourceColumn))}) STORED`,
    );
  }
  const base = new Set([
    'tenant_id',
    'environment_id',
    entity.recordIdentity.column,
    entity.optimisticRevision.column,
    entity.archive.archivedAtColumn,
    ...(entity.legalEntity ? [entity.legalEntity.column] : []),
    ...(entity.factStorage ? [entity.factStorage.businessPeriod.column] : []),
    ...(entity.searchKey ? [entity.searchKey.physicalName] : []),
    ...(entity.foldedColumns ?? []).map((column) => column.physicalName),
  ]);
  for (const [name, actual] of stored) {
    if (base.has(name) || wanted.has(name) || !actual.notNull) continue;
    await client.query(
      `ALTER TABLE ${table} ALTER COLUMN ${quoted(name)} DROP NOT NULL`,
    );
  }
  if (entity.searchKey) {
    // The key over this target's columns; on an empty table the rebuild
    // rewrites nothing.
    await rebuildSearchKey(client, entity, entity.searchKey);
  }
}

/**
 * STORAGE-DEADLOCK-1: the only way this file lends the storage login a right
 * on a table that may be live. A GRANT rewrites the table's catalog row but
 * does not lock the table; the statement that needs the right locks it one
 * step later. Autovacuum takes the two in the other order (the table, then
 * its catalog row), so each could wait for the other and PostgreSQL cancelled
 * the change ("deadlock detected"). Locking first, in the mode the foreign
 * key or trigger takes anyway, leaves one order.
 *
 * `lockFirst` names the tables to lock, in the order the statement takes
 * them; 'held' says this transaction already holds the table's lock (it
 * created or altered the table), and the caller says why.
 * test/architecture/storage-grant-lock-order.test.ts refuses such a GRANT
 * anywhere else in the provider.
 */
async function withMaterializerGrant(
  client: PoolClient,
  privilege: 'REFERENCES' | 'TRIGGER',
  tableName: string,
  lockFirst: readonly string[] | 'held',
  run: () => Promise<unknown>,
): Promise<void> {
  if (lockFirst !== 'held') {
    await client.query(
      `LOCK TABLE ${lockFirst.map((name) => `north_star_module.${quoted(name)}`).join(', ')}
         IN SHARE ROW EXCLUSIVE MODE`,
    );
  }
  await client.query(
    `GRANT ${privilege} ON north_star_module.${quoted(tableName)}
       TO north_star_module_materializer`,
  );
  await run();
  await client.query(
    `REVOKE ${privilege} ON north_star_module.${quoted(tableName)}
       FROM north_star_module_materializer`,
  );
}

async function createManagedTable(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  entity: StorageEntityTarget,
  inert: InertPreparation = NO_INERT_PREPARATION,
): Promise<void> {
  const postedStockProjection = isPostedStockBalanceEntity(entity);
  const receivedProjection = entity.entityId.endsWith(
    ':entity.purchase_order_received',
  );
  const shippedProjection =
    entity.entityId.endsWith(':entity.sales_order_shipped') ||
    entity.entityId.endsWith(':entity.reservation_balance');
  const mutationFence = postedStockProjection
    ? ' AND pg_trigger_depth() > 0'
    : receivedProjection
      ? " AND CURRENT_USER = 'north_star_receipt_projection_writer'::name"
      : shippedProjection
        ? " AND CURRENT_USER = 'north_star_fulfillment_projection_writer'::name"
        : '';
  const relationColumns = target.relations
    .filter(
      (relation) =>
        relation.sourceEntityId === entity.entityId &&
        relation.relationColumn.origin !== 'field',
    )
    .map((relation) => relation.relationColumn);
  const columns = [
    'tenant_id uuid NOT NULL',
    'environment_id uuid NOT NULL',
    ...(entity.legalEntity
      ? [`${quoted(entity.legalEntity.column)} uuid NOT NULL`]
      : []),
    ...(entity.factStorage
      ? [
          `${quoted(entity.factStorage.businessPeriod.column)} ${safeType(entity.factStorage.businessPeriod.postgresqlType)} NOT NULL`,
        ]
      : []),
    `${quoted(entity.recordIdentity.column)} uuid NOT NULL`,
    `${quoted(entity.optimisticRevision.column)} bigint NOT NULL DEFAULT 1`,
    `${quoted(entity.archive.archivedAtColumn)} timestamp with time zone`,
    ...entity.columns.map(
      (column) =>
        `${quoted(column.physicalName)} ${safeType(column.postgresqlType)}${column.nullable ? '' : ' NOT NULL'}${defaultSql(column.defaultSemantics, column.defaultValue, column.postgresqlType)}`,
    ),
    ...(entity.foldedColumns ?? []).map(
      (column) =>
        `${quoted(column.physicalName)} text COLLATE "C" GENERATED ALWAYS AS (${unicodeCaseFoldSql(quoted(column.sourceColumn))}) STORED`,
    ),
    ...(entity.searchKey
      ? [
          `${quoted(entity.searchKey.physicalName)} text COLLATE "C" GENERATED ALWAYS AS (${searchKeyColumnSql(entity.searchKey)}) STORED`,
        ]
      : []),
    ...relationColumns.map(
      (column) =>
        `${quoted(column.physicalName)} ${safeType(column.postgresqlType)}${column.nullable ? '' : ' NOT NULL'}`,
    ),
    ...entity.derivedStateFields.map(
      (column) => `${quoted(column.physicalName)} text`,
    ),
    ...(entity.legalEntity
      ? [
          `CONSTRAINT ${quoted(legalEntityForeignKeyName(entity))}
             FOREIGN KEY (tenant_id, environment_id, ${quoted(entity.legalEntity.column)})
             REFERENCES north_star_module.${quoted(requiredLegalEntityMaster(target).physicalTableName)}
               (tenant_id, environment_id, record_id)
             ON DELETE RESTRICT ON UPDATE RESTRICT`,
        ]
      : []),
    ...(entity.factStorage
      ? [
          `CONSTRAINT ${quoted(entity.factStorage.effectIdentityUnique.physicalName)}
             UNIQUE (${entity.factStorage.effectIdentityUnique.columns.map(quoted).join(', ')})`,
          ...entity.factStorage.stockIdentityV1MemberChecks.map(
            (check) =>
              `CONSTRAINT ${quoted(check.physicalName)}
                 CHECK (btrim(${quoted(check.column)}::text) <> ''
                   AND ${quoted(check.column)}::text <> ${sqlTextLiteral(check.rejectedSentinel)})`,
          ),
        ]
      : []),
  ];
  const legalEntityMaster = entity.legalEntity
    ? requiredLegalEntityMaster(target)
    : null;
  const createTable = () =>
    client.query(
      `CREATE TABLE IF NOT EXISTS north_star_module.${quoted(entity.physicalTableName)} (
       ${columns.join(',\n')},
       CONSTRAINT ${quoted(entity.primaryKey.physicalName)} PRIMARY KEY
         (${entity.primaryKey.columns.map(quoted).join(', ')})
    )${entity.factStorage ? ` PARTITION BY HASH (${entity.factStorage.partitioning.keyColumns.map(quoted).join(', ')})` : ''}`,
    );
  if (legalEntityMaster) {
    await withMaterializerGrant(
      client,
      'REFERENCES',
      legalEntityMaster.physicalTableName,
      [legalEntityMaster.physicalTableName],
      createTable,
    );
  } else {
    await createTable();
  }
  if (inert.convergeTables.has(entity.physicalTableName)) {
    await convergeInertTable(client, target, entity);
  }
  // A table a release before compiler profile v4 created (and a rollback left
  // behind) has no key column; the keyed release that re-introduces it builds
  // it, under the rebuild's lock, timeout and row ceiling.
  if (
    entity.searchKey &&
    !(await managedColumnExists(
      client,
      entity.physicalTableName,
      entity.searchKey.physicalName,
    ))
  ) {
    await rebuildSearchKey(client, entity, entity.searchKey);
  } else if (entity.searchKey) {
    await ensureSearchVocabularyTriggers(client, entity, entity.searchKey, {
      replace: false,
    });
  }
  for (const check of entity.checkConstraints ?? []) {
    await ensureEnumCheckConstraint(client, entity, check);
    if (inert.convergeTables.has(entity.physicalTableName)) {
      // A refused change's check on this inert table: the union, as on a
      // live table (widenEnumDomainCheck refuses an option it cannot explain).
      await widenEnumDomainCheck(
        client,
        entity,
        check,
        inert.abandonedEnumOptions.get(
          `${entity.physicalTableName}.${check.physicalName}`,
        ),
      );
    }
  }
  for (const check of entity.dateTimeCaptureChecks ?? []) {
    await ensureDateTimeCaptureCheck(client, entity, check);
  }
  for (const unique of entity.uniqueKeys) {
    const columns = uniqueKeyColumnExpressions(entity, unique);
    const predicate = uniqueKeyPredicateSql(entity, unique);
    await client.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS ${quoted(unique.physicalName)}
         ON north_star_module.${quoted(entity.physicalTableName)}
         (${columns.join(', ')}) WHERE ${predicate}`,
    );
  }
  // Row-level security is a property of the table, not of the tenant that
  // created it. The first tenant to materialize this table seeds it before
  // ENABLE ROW LEVEL SECURITY below, so its seeds slip through unguarded; every
  // later tenant seeds a table on which RLS is already enabled and forced. The
  // seed INSERT policy therefore has to exist before the seeds run, and it is
  // granted only to the two table classes that are seeded at all.
  if (entity.legalEntityMaster || entity.periodLock) {
    await ensureMaterializerSeedInsertPolicy(client, entity.physicalTableName);
  }
  if (entity.legalEntityMaster) {
    await provisionDefaultLegalEntity(client, entity);
  }
  if (entity.periodLock) {
    await provisionPeriodLockRows(client, target, entity);
    await ensurePeriodLockProvisioningTrigger(client, target, entity);
  }
  await client.query(
    `ALTER TABLE north_star_module.${quoted(entity.physicalTableName)} ENABLE ROW LEVEL SECURITY`,
  );
  await client.query(
    `ALTER TABLE north_star_module.${quoted(entity.physicalTableName)} FORCE ROW LEVEL SECURITY`,
  );
  const predicate = `tenant_id = north_star_internal.trusted_tenant_id()
    AND environment_id = north_star_internal.trusted_environment_id()`;
  if (entity.confirmedFact) {
    const table = 'north_star_module.' + quoted(entity.physicalTableName);
    await withMaterializerGrant(
      client,
      'TRIGGER',
      entity.physicalTableName,
      // The ALTER TABLE just above locked it.
      'held',
      async () => {
        for (const trigger of confirmedFactTriggers(entity.physicalTableName)) {
          const exists = await client.query(
            'SELECT 1 FROM pg_trigger WHERE tgrelid=$1::regclass AND tgname=$2 AND NOT tgisinternal',
            [table, trigger.name],
          );
          if (!exists.rowCount) await client.query(trigger.definition);
        }
      },
    );
  }
  const policyCommands = entity.confirmedFact
    ? (['SELECT'] as const)
    : entity.factStorage
      ? (['SELECT', 'INSERT'] as const)
      : entity.periodLock
        ? (['SELECT', 'UPDATE'] as const)
        : (['SELECT', 'INSERT', 'UPDATE'] as const);
  for (const command of policyCommands) {
    const policy = managedPolicyName(entity.physicalTableName, command);
    const exists = await client.query<{ present: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_policies
        WHERE schemaname = 'north_star_module' AND tablename = $1 AND policyname = $2) AS present`,
      [entity.physicalTableName, policy],
    );
    if (!exists.rows[0]?.present) {
      const clause =
        command === 'SELECT'
          ? `USING (${predicate})`
          : command === 'INSERT'
            ? `WITH CHECK (${predicate}${mutationFence})`
            : `USING (${predicate}${mutationFence}) WITH CHECK (${predicate}${mutationFence})`;
      await client.query(
        `CREATE POLICY ${quoted(policy)} ON north_star_module.${quoted(entity.physicalTableName)}
           FOR ${command} TO north_star_module_runtime ${clause}`,
      );
    }
  }
  if (readByMaterializer(entity)) {
    await ensureMaterializerSelectPolicy(client, entity.physicalTableName);
  }
  if (postedStockProjection || receivedProjection || shippedProjection) {
    await ensureMaterializerProjectionMutationPolicies(
      client,
      entity.physicalTableName,
    );
  }
  await client.query(
    `REVOKE ALL ON north_star_module.${quoted(entity.physicalTableName)} FROM PUBLIC`,
  );
  if (entity.factStorage) {
    await client.query(
      `GRANT SELECT, INSERT ON north_star_module.${quoted(entity.physicalTableName)} TO north_star_module_runtime`,
    );
    await client.query(
      `REVOKE UPDATE ON north_star_module.${quoted(entity.physicalTableName)} FROM north_star_module_runtime`,
    );
  } else if (entity.periodLock) {
    await client.query(
      `GRANT SELECT ON north_star_module.${quoted(entity.physicalTableName)} TO north_star_module_runtime`,
    );
    await client.query(
      `REVOKE INSERT, UPDATE ON north_star_module.${quoted(entity.physicalTableName)} FROM north_star_module_runtime`,
    );
    await client.query(
      `GRANT UPDATE (${[
        entity.periodLock.closedThroughColumn,
        entity.optimisticRevision.column,
      ]
        .map(quoted)
        .join(', ')})
         ON north_star_module.${quoted(entity.physicalTableName)}
         TO north_star_module_runtime`,
    );
  } else if (entity.legalEntity) {
    await client.query(
      `GRANT SELECT, INSERT ON north_star_module.${quoted(entity.physicalTableName)} TO north_star_module_runtime`,
    );
    // Revoking UPDATE on a table also revokes it from every column. Tables are
    // shared by tenants, and another tenant may already serve a later release
    // whose added columns hold their own UPDATE grants, so the revoke runs only
    // when there is a table-level grant to remove.
    const tableLevel = await client.query<{ granted: boolean }>(
      `SELECT has_table_privilege('north_star_module_runtime', $1, 'UPDATE') AS granted`,
      [`north_star_module.${quoted(entity.physicalTableName)}`],
    );
    if (tableLevel.rows[0]?.granted === true)
      await client.query(
        `REVOKE UPDATE ON north_star_module.${quoted(entity.physicalTableName)} FROM north_star_module_runtime`,
      );
    const mutableColumns = entityOwnedMutableColumnNames(target, entity);
    if (mutableColumns.length > 0) {
      await client.query(
        `GRANT UPDATE (${mutableColumns.map(quoted).join(', ')})
           ON north_star_module.${quoted(entity.physicalTableName)}
           TO north_star_module_runtime`,
      );
    }
  } else {
    await client.query(
      `GRANT SELECT, INSERT, UPDATE ON north_star_module.${quoted(entity.physicalTableName)} TO north_star_module_runtime`,
    );
  }
  await client.query(
    `REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON north_star_module.${quoted(entity.physicalTableName)} FROM north_star_module_runtime`,
  );
  await client.query(
    `REVOKE DELETE, TRUNCATE, REFERENCES, TRIGGER ON north_star_module.${quoted(entity.physicalTableName)} FROM north_star_module_materializer`,
  );
}

async function provisionPeriodLockRows(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  entity: StorageEntityTarget,
): Promise<void> {
  const periodLock = entity.periodLock;
  if (!periodLock) return;
  const master = requiredLegalEntityMaster(target);
  await client.query(
    `INSERT INTO north_star_module.${quoted(entity.physicalTableName)} (
       tenant_id,
       environment_id,
       legal_entity_id,
       record_id,
       ${quoted(periodLock.closedThroughColumn)}
     )
     SELECT tenant_id, environment_id, record_id, record_id, NULL
       FROM north_star_module.${quoted(master.physicalTableName)}
      WHERE tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
        AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
     ON CONFLICT DO NOTHING`,
  );
}

async function ensurePeriodLockProvisioningTrigger(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  entity: StorageEntityTarget,
): Promise<void> {
  const periodLock = entity.periodLock;
  if (!periodLock) return;
  const master = requiredLegalEntityMaster(target);
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_trigger AS trigger_record
       JOIN pg_class AS relation ON relation.oid = trigger_record.tgrelid
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relname = $1
        AND trigger_record.tgname = $2
        AND NOT trigger_record.tgisinternal
     ) AS present`,
    [master.physicalTableName, periodLock.provisioningTriggerName],
  );
  if (exists.rows[0]?.present) return;
  await withMaterializerGrant(
    client,
    'TRIGGER',
    master.physicalTableName,
    [master.physicalTableName],
    async () => {
      await client.query(
        `CREATE TRIGGER ${quoted(periodLock.provisioningTriggerName)}
       AFTER INSERT ON north_star_module.${quoted(master.physicalTableName)}
       FOR EACH ROW EXECUTE FUNCTION north_star_internal.provision_inventory_period_lock(
         'north_star_module.${entity.physicalTableName}'
       )`,
      );
    },
  );
}

function locateFactPartition(
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
) {
  for (const entity of target.entities) {
    const partition = entity.factStorage?.partitioning.partitions.find(
      (candidate) => candidate.physicalTableName === element.physicalObjectName,
    );
    if (partition) return { entity, partition };
  }
  throw failure('ELEMENT_TARGET_MISSING', element.elementId);
}

function locateRejectMutationTrigger(
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
): { companion: boolean; tableName: string } {
  for (const entity of target.entities) {
    if (
      entity.factStorage?.rejectMutationTriggerName ===
      element.physicalObjectName
    ) {
      return { companion: false, tableName: entity.physicalTableName };
    }
    if (
      entity.factStorage?.companion.rejectMutationTriggerName ===
      element.physicalObjectName
    ) {
      return {
        companion: true,
        tableName: entity.factStorage.companion.physicalTableName,
      };
    }
  }
  throw failure('ELEMENT_TARGET_MISSING', element.elementId);
}

async function createFactCompanionTable(
  client: PoolClient,
  entity: StorageEntityTarget,
): Promise<void> {
  const fact = entity.factStorage;
  if (!fact) throw failure('FACT_STORAGE_TARGET_MISSING', entity.entityId);
  const companion = fact.companion;
  await withMaterializerGrant(
    client,
    'REFERENCES',
    entity.physicalTableName,
    [entity.physicalTableName],
    () =>
      client.query(
        `CREATE TABLE IF NOT EXISTS north_star_module.${quoted(companion.physicalTableName)} (
       ${companion.columns
         .map(
           (column) =>
             `${quoted(column.name)} ${safeType(column.postgresqlType)} NOT NULL`,
         )
         .join(',\n')},
       CONSTRAINT ${quoted(companion.primaryKey.physicalName)}
         PRIMARY KEY (${companion.primaryKey.columns.map(quoted).join(', ')}),
       CONSTRAINT ${quoted(companion.movementUnique.physicalName)}
         UNIQUE (${companion.movementUnique.columns.map(quoted).join(', ')}),
       CONSTRAINT ${quoted(companion.movementForeignKey.physicalName)}
         FOREIGN KEY (${companion.movementForeignKey.sourceColumns.map(quoted).join(', ')})
         REFERENCES north_star_module.${quoted(entity.physicalTableName)}
           (${companion.movementForeignKey.targetColumns.map(quoted).join(', ')})
         ON DELETE RESTRICT ON UPDATE RESTRICT
     )`,
      ),
  );
  await ensureFactReservationTrigger(
    client,
    entity.physicalTableName,
    companion.physicalTableName,
    companion.reservationTriggerName,
  );
  await client.query(
    `ALTER TABLE north_star_module.${quoted(companion.physicalTableName)} ENABLE ROW LEVEL SECURITY`,
  );
  await client.query(
    `ALTER TABLE north_star_module.${quoted(companion.physicalTableName)} FORCE ROW LEVEL SECURITY`,
  );
  const predicate = `tenant_id = north_star_internal.trusted_tenant_id()
    AND environment_id = north_star_internal.trusted_environment_id()`;
  for (const command of ['SELECT', 'INSERT'] as const) {
    const policy = managedPolicyName(companion.physicalTableName, command);
    const exists = await client.query<{ present: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_policies
        WHERE schemaname = 'north_star_module' AND tablename = $1 AND policyname = $2) AS present`,
      [companion.physicalTableName, policy],
    );
    if (!exists.rows[0]?.present) {
      const clause =
        command === 'SELECT'
          ? `USING (${predicate})`
          : `WITH CHECK (${predicate})`;
      await client.query(
        `CREATE POLICY ${quoted(policy)} ON north_star_module.${quoted(companion.physicalTableName)}
           FOR ${command} TO north_star_module_runtime ${clause}`,
      );
    }
  }
  await ensureMaterializerSelectPolicy(client, companion.physicalTableName);
  await client.query(
    `REVOKE ALL ON north_star_module.${quoted(companion.physicalTableName)} FROM PUBLIC`,
  );
  await client.query(
    `GRANT SELECT, INSERT ON north_star_module.${quoted(companion.physicalTableName)} TO north_star_module_runtime`,
  );
  await client.query(
    `REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
       ON north_star_module.${quoted(companion.physicalTableName)}
       FROM north_star_module_runtime`,
  );
  await client.query(
    `REVOKE UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
       ON north_star_module.${quoted(companion.physicalTableName)}
       FROM north_star_module_materializer`,
  );
}

async function ensureFactReservationTrigger(
  client: PoolClient,
  movementTableName: string,
  companionTableName: string,
  triggerName: string,
): Promise<void> {
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_trigger AS trigger_record
       JOIN pg_class AS relation ON relation.oid = trigger_record.tgrelid
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relname = $1
        AND trigger_record.tgname = $2
        AND NOT trigger_record.tgisinternal
     ) AS present`,
    [movementTableName, triggerName],
  );
  if (exists.rows[0]?.present) return;
  await withMaterializerGrant(
    client,
    'TRIGGER',
    movementTableName,
    [movementTableName],
    async () => {
      await client.query(
        `CREATE TRIGGER ${quoted(triggerName)}
       AFTER INSERT ON north_star_module.${quoted(movementTableName)}
       FOR EACH ROW EXECUTE FUNCTION north_star_internal.reserve_inventory_movement_effect(
         'north_star_module.${companionTableName}'
       )`,
      );
      await client.query(
        `CREATE CONSTRAINT TRIGGER stock_movement_complete AFTER INSERT ON north_star_module.${quoted(movementTableName)}
       DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_movement_complete()`,
      );
    },
  );
}

/** Whether the storage login reads this table's rows, of the tenant in scope. */
const readByMaterializer = (entity: StorageEntityTarget): boolean =>
  Boolean(entity.factStorage || entity.legalEntity || entity.legalEntityMaster);

/**
 * MAKE-STOCK-1: a link added later from a type kept per company to one that is
 * not. PostgreSQL checks the stored rows as the storage login, which reads the
 * first table and nothing of the second, so any stored link looked broken and
 * the change could not go live. The definer probe asks the same question of
 * every row, under the locks the caller holds, and refuses as PostgreSQL does;
 * then the tenant scope is off for this one statement. Without a stored link
 * there is nothing to mistake, and the statement runs as it always did.
 */
async function withLinksProbed(
  client: PoolClient,
  source: readonly [table: string, columns: readonly string[]],
  target: readonly [table: string, columns: readonly string[]],
  link: string,
  add: () => Promise<unknown>,
): Promise<void> {
  const stored = await client.query<{ any: boolean }>(
    `SELECT EXISTS (SELECT FROM north_star_module.${quoted(source[0])} WHERE ${quoted(link)} IS NOT NULL) AS any`,
  );
  if (stored.rows[0]?.any === false) {
    await add();
    return;
  }
  const probe = await client.query<{ unmatched: boolean }>(
    'SELECT north_star_internal.module_links_unmatched($1,$2,$3,$4) AS unmatched',
    [...source, ...target],
  );
  if (probe.rows[0]?.unmatched !== false)
    throw failure(
      'LINK_TARGET_MISSING',
      `a stored link of ${source[0]} names a record that ${target[0]} does not hold`,
    );
  const scope = await client.query<{ tenant: string; environment: string }>(
    `SELECT current_setting('north_star.tenant_id', true) AS tenant,
            current_setting('north_star.environment_id', true) AS environment`,
  );
  const { tenant, environment } = scope.rows[0]!;
  const scoped = (values: readonly string[]) =>
    client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [...values],
    );
  await scoped(['', '']);
  await add();
  await scoped([tenant, environment]);
}

async function ensureMaterializerSelectPolicy(
  client: PoolClient,
  tableName: string,
): Promise<void> {
  const policyName = managedMaterializerPolicyName(tableName);
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM pg_policies
      WHERE schemaname = 'north_star_module'
        AND tablename = $1
        AND policyname = $2) AS present`,
    [tableName, policyName],
  );
  if (exists.rows[0]?.present) return;
  await client.query(
    `CREATE POLICY ${quoted(policyName)} ON north_star_module.${quoted(tableName)}
       FOR SELECT TO north_star_module_materializer
       USING (
         tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
         AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
       )`,
  );
}

/**
 * Seeding companion to {@link ensureMaterializerSelectPolicy}, and just as
 * narrow. Only the legal-entity master and the period-lock table are seeded by
 * the materializer, so only those two receive it; the materializer never gains
 * blanket INSERT on module tables. The predicate is the same trusted
 * tenant/environment pair the runtime policies bind to, inlined for the same
 * reason the SELECT policy inlines it: `north_star_internal.trusted_tenant_id`
 * is executable by `north_star_module_runtime` only.
 */
async function ensureMaterializerSeedInsertPolicy(
  client: PoolClient,
  tableName: string,
): Promise<void> {
  const policyName = managedMaterializerSeedInsertPolicyName(tableName);
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (SELECT 1 FROM pg_policies
      WHERE schemaname = 'north_star_module'
        AND tablename = $1
        AND policyname = $2) AS present`,
    [tableName, policyName],
  );
  if (exists.rows[0]?.present) return;
  await client.query(
    `CREATE POLICY ${quoted(policyName)} ON north_star_module.${quoted(tableName)}
       FOR INSERT TO north_star_module_materializer
       WITH CHECK (
         tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
         AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
       )`,
  );
}

async function ensureMaterializerProjectionMutationPolicies(
  client: PoolClient,
  tableName: string,
): Promise<void> {
  const predicate = `tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
    AND environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid`;
  for (const command of ['INSERT', 'UPDATE'] as const) {
    const policyName = managedMaterializerProjectionPolicyName(
      tableName,
      command,
    );
    const exists = await client.query<{ present: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM pg_policies
        WHERE schemaname = 'north_star_module'
          AND tablename = $1
          AND policyname = $2) AS present`,
      [tableName, policyName],
    );
    if (exists.rows[0]?.present) continue;
    const clause =
      command === 'INSERT'
        ? `WITH CHECK (${predicate})`
        : `USING (${predicate}) WITH CHECK (${predicate})`;
    await client.query(
      `CREATE POLICY ${quoted(policyName)} ON north_star_module.${quoted(tableName)}
         FOR ${command} TO north_star_module_materializer ${clause}`,
    );
  }
}

interface PostedStockBalanceProjectionBinding {
  readonly balance: StorageEntityTarget;
  readonly balanceArchiveColumn: string;
  readonly balanceItemColumn: string;
  readonly balanceLegalEntityColumn: string;
  readonly balanceLocationColumn: string;
  readonly balanceQuantityColumn: string;
  readonly balanceRecordIdColumn: string;
  readonly balanceRevisionColumn: string;
  readonly balanceUnitColumn: string;
  readonly movement: StorageEntityTarget;
  readonly movementArchiveColumn: string;
  readonly movementItemColumn: string;
  readonly movementLegalEntityColumn: string;
  readonly movementLocationColumn: string;
  readonly movementQuantityColumn: string;
  readonly movementUnitColumn: string;
  readonly triggerName: string;
}

interface MaterializerScope {
  readonly environmentId: string;
  readonly tenantId: string;
}

function isPostedStockBalanceEntity(entity: StorageEntityTarget): boolean {
  return entity.entityId.endsWith(':entity.posted_stock_balance');
}

function postedStockBalanceProjection(
  target: StorageTargetPayloadV1,
): PostedStockBalanceProjectionBinding | null {
  return postedStockBalanceProjectionFromEntities(target.entities);
}

function postedStockBalanceProjectionFromEntities(
  entities: readonly StorageEntityTarget[],
): PostedStockBalanceProjectionBinding | null {
  const balances = entities.filter(isPostedStockBalanceEntity);
  if (balances.length === 0) return null;
  const movements = entities.filter((entity) =>
    entity.entityId.endsWith(':entity.inventory_movement'),
  );
  if (balances.length !== 1 || movements.length !== 1) {
    throw failure(
      'POSTED_STOCK_BALANCE_STORAGE_INVALID',
      `posted-stock projection requires one balance and one movement entity; received ${String(balances.length)} and ${String(movements.length)}`,
    );
  }
  const balance = balances[0]!;
  const movement = movements[0]!;
  if (!balance.legalEntity || !movement.legalEntity || !movement.factStorage) {
    throw failure(
      'POSTED_STOCK_BALANCE_STORAGE_INVALID',
      'posted-stock projection requires legal-entity-owned balance and append-only movement storage',
    );
  }
  return Object.freeze({
    balance,
    balanceArchiveColumn: balance.archive.archivedAtColumn,
    balanceItemColumn: requiredLocalStorageColumn(
      balance,
      'posted_stock_balance_item_id',
    ),
    balanceLegalEntityColumn: balance.legalEntity.column,
    balanceLocationColumn: requiredLocalStorageColumn(
      balance,
      'posted_stock_balance_location_id',
    ),
    balanceQuantityColumn: requiredLocalStorageColumn(
      balance,
      'posted_stock_balance_posted_quantity',
    ),
    balanceRecordIdColumn: balance.recordIdentity.column,
    balanceRevisionColumn: balance.optimisticRevision.column,
    balanceUnitColumn: requiredLocalStorageColumn(
      balance,
      'posted_stock_balance_unit_id',
    ),
    movement,
    movementArchiveColumn: movement.archive.archivedAtColumn,
    movementItemColumn: requiredLocalStorageColumn(
      movement,
      'inventory_movement_item_id',
    ),
    movementLegalEntityColumn: movement.legalEntity.column,
    movementLocationColumn: requiredLocalStorageColumn(
      movement,
      'inventory_movement_location_id',
    ),
    movementQuantityColumn: requiredLocalStorageColumn(
      movement,
      'inventory_movement_quantity_delta',
    ),
    movementUnitColumn: requiredLocalStorageColumn(
      movement,
      'inventory_movement_unit_id',
    ),
    triggerName: postedStockBalanceTriggerName(balance),
  });
}

function requiredPostedStockBalanceProjection(
  target: StorageTargetPayloadV1,
): PostedStockBalanceProjectionBinding {
  const projection = postedStockBalanceProjection(target);
  if (!projection) {
    throw failure(
      'POSTED_STOCK_BALANCE_STORAGE_INVALID',
      'active release does not contain the posted-stock projection',
    );
  }
  return projection;
}

function requiredLocalStorageColumn(
  entity: StorageEntityTarget,
  localId: string,
): string {
  const matches = entity.columns.filter(
    (column) => column.canonicalFieldId.split(':field.').at(-1) === localId,
  );
  if (matches.length !== 1) {
    throw failure(
      'POSTED_STOCK_BALANCE_STORAGE_INVALID',
      `${entity.entityId} requires exactly one ${localId} field`,
    );
  }
  return matches[0]!.physicalName;
}

function postedStockBalanceTriggerName(entity: StorageEntityTarget): string {
  const match = /^nsm_t_([a-z2-7]{52})$/u.exec(entity.physicalTableName);
  if (!match?.[1]) {
    throw failure(
      'PHYSICAL_TABLE_NAME_INVALID',
      `posted-stock balance table has invalid name ${entity.physicalTableName}`,
    );
  }
  // PostgreSQL fires same-event triggers in name order. `nsm_z_` sorts after
  // the existing `nsm_g_` reservation/generation trigger, so the balance never
  // advances before the posting-linked generation has advanced.
  return `nsm_z_${match[1]}`;
}

async function ensurePostedStockBalanceProjection(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  scope: MaterializerScope,
): Promise<void> {
  if (!postedStockBalanceProjection(target)) return;
  // DDL elements are content-address sorted, not entity-order sorted. Wire the
  // cross-table projection only after every prepared table exists.
  await ensurePostedStockBalanceFunction(client);
  await rebuildPostedStockBalanceOnClient(client, target, scope);
  await rebuildReceivedQuantitiesOnClient(client, target, scope);
  await rebuildFulfillmentProjectionsOnClient(client, target, scope);
  await ensurePostedStockBalanceTrigger(client, target);
}

async function ensurePostedStockBalanceFunction(
  client: PoolClient,
): Promise<void> {
  const expectedSource = postedStockBalanceFunctionSource();
  const existing = await client.query<{ source: string }>(
    `SELECT routine.prosrc AS source
       FROM pg_proc AS routine
       JOIN pg_namespace AS namespace ON namespace.oid = routine.pronamespace
      WHERE namespace.nspname = 'north_star_module'
        AND routine.proname = $1
        AND pg_get_function_identity_arguments(routine.oid) = ''`,
    [postedStockBalanceFunctionName],
  );
  if (existing.rows.length > 1) {
    throw failure(
      'POSTED_STOCK_BALANCE_FUNCTION_AMBIGUOUS',
      `${postedStockBalanceFunctionName}() resolved to ${String(existing.rows.length)} catalog entries`,
    );
  }
  if (existing.rows[0]?.source !== undefined) {
    if (existing.rows[0].source !== expectedSource) {
      throw failure(
        'POSTED_STOCK_BALANCE_FUNCTION_MISMATCH',
        `${postedStockBalanceFunctionName}() exists with a different body`,
      );
    }
    return;
  }
  await client.query(
    `CREATE FUNCTION north_star_module.${postedStockBalanceFunctionName}()
       RETURNS trigger
       LANGUAGE plpgsql
       SET search_path = pg_catalog, north_star_internal
       AS $posted_stock_balance$${expectedSource}$posted_stock_balance$;
     REVOKE ALL ON FUNCTION north_star_module.${postedStockBalanceFunctionName}() FROM PUBLIC`,
  );
}

function postedStockBalanceFunctionSource(): string {
  return `
DECLARE
  affected_rows bigint;
  balance_relation regclass;
BEGIN
  IF TG_NARGS <> 14 THEN
    RAISE EXCEPTION 'POSTED_STOCK_BALANCE_TRIGGER_ARGUMENTS_INVALID'
      USING ERRCODE = 'P0001';
  END IF;
  balance_relation := TG_ARGV[0]::regclass;
  PERFORM 1
    FROM north_star_internal.semantic_aggregate_generations
   WHERE tenant_id = NEW.tenant_id
     AND environment_id = NEW.environment_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'POSTED_STOCK_BALANCE_GENERATION_MISSING'
      USING ERRCODE = 'P0001';
  END IF;
  EXECUTE format(
    'INSERT INTO %s AS balance (
       tenant_id, environment_id, %I, %I, %I, %I, %I, %I, %I, %I
     ) VALUES (
       $1.tenant_id, $1.environment_id, $1.%I,
       overlay(
         overlay(
           md5(jsonb_build_array(
             ''northstar.posted-stock-balance-row/v1'',
             $1.tenant_id::text, $1.environment_id::text,
             $1.%I::text, $1.%I::text, $1.%I::text
           )::text)
           placing ''4'' from 13 for 1
         )
         placing ''8'' from 17 for 1
       )::uuid,
       1, NULL, $1.%I, $1.%I, $1.%I, $1.%I
     )
     ON CONFLICT (tenant_id, environment_id, %I, %I) DO UPDATE
       SET %I = balance.%I + EXCLUDED.%I,
           %I = balance.%I + 1
     WHERE balance.%I = EXCLUDED.%I
       AND balance.%I = EXCLUDED.%I
       AND balance.%I = EXCLUDED.%I
       AND balance.%I = EXCLUDED.%I
       AND balance.%I IS NULL',
    balance_relation,
    TG_ARGV[6], TG_ARGV[11], TG_ARGV[12], TG_ARGV[13],
    TG_ARGV[7], TG_ARGV[8], TG_ARGV[9], TG_ARGV[10],
    TG_ARGV[1], TG_ARGV[1], TG_ARGV[2], TG_ARGV[3],
    TG_ARGV[2], TG_ARGV[3], TG_ARGV[4], TG_ARGV[5],
    TG_ARGV[6], TG_ARGV[11],
    TG_ARGV[9], TG_ARGV[9], TG_ARGV[9],
    TG_ARGV[12], TG_ARGV[12],
    TG_ARGV[6], TG_ARGV[6],
    TG_ARGV[7], TG_ARGV[7],
    TG_ARGV[8], TG_ARGV[8],
    TG_ARGV[10], TG_ARGV[10],
    TG_ARGV[13]
  ) USING NEW;
  GET DIAGNOSTICS affected_rows = ROW_COUNT;
  IF affected_rows <> 1 THEN
    RAISE EXCEPTION 'POSTED_STOCK_BALANCE_IDENTITY_COLLISION'
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END
`;
}

function postedStockBalanceTriggerArguments(
  projection: PostedStockBalanceProjectionBinding,
): readonly string[] {
  return Object.freeze([
    `north_star_module.${projection.balance.physicalTableName}`,
    projection.movementLegalEntityColumn,
    projection.movementItemColumn,
    projection.movementLocationColumn,
    projection.movementQuantityColumn,
    projection.movementUnitColumn,
    projection.balanceLegalEntityColumn,
    projection.balanceItemColumn,
    projection.balanceLocationColumn,
    projection.balanceQuantityColumn,
    projection.balanceUnitColumn,
    projection.balanceRecordIdColumn,
    projection.balanceRevisionColumn,
    projection.balanceArchiveColumn,
  ]);
}

async function ensurePostedStockBalanceTrigger(
  client: PoolClient,
  target: StorageTargetPayloadV1,
): Promise<void> {
  const projection = requiredPostedStockBalanceProjection(target);
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_trigger AS trigger_record
       JOIN pg_class AS relation ON relation.oid = trigger_record.tgrelid
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relname = $1
        AND trigger_record.tgname = $2
        AND NOT trigger_record.tgisinternal
     ) AS present`,
    [projection.movement.physicalTableName, projection.triggerName],
  );
  if (exists.rows[0]?.present) return;
  await withMaterializerGrant(
    client,
    'TRIGGER',
    projection.movement.physicalTableName,
    [projection.movement.physicalTableName],
    async () => {
      await client.query(
        `CREATE TRIGGER ${quoted(projection.triggerName)}
       AFTER INSERT ON north_star_module.${quoted(projection.movement.physicalTableName)}
       FOR EACH ROW EXECUTE FUNCTION north_star_module.${postedStockBalanceFunctionName}(
         ${postedStockBalanceTriggerArguments(projection).map(triggerArgumentLiteral).join(', ')}
       )`,
      );
    },
  );
}

async function rebuildPostedStockBalanceOnClient(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  scope: MaterializerScope,
): Promise<PostedStockBalanceRebuildResult> {
  const projection = requiredPostedStockBalanceProjection(target);
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    aggregateGenerationLockKey(scope.tenantId, scope.environmentId),
  ]);
  const mixedUnit = await client.query<{
    itemId: string;
    legalEntityId: string;
    locationId: string;
  }>(
    `SELECT ${quoted(projection.movementLegalEntityColumn)}::text AS "legalEntityId",
            ${quoted(projection.movementItemColumn)}::text AS "itemId",
            ${quoted(projection.movementLocationColumn)}::text AS "locationId"
       FROM north_star_module.${quoted(projection.movement.physicalTableName)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(projection.movementArchiveColumn)} IS NULL
      GROUP BY ${quoted(projection.movementLegalEntityColumn)},
               ${quoted(projection.movementItemColumn)},
               ${quoted(projection.movementLocationColumn)}
     HAVING count(DISTINCT ${quoted(projection.movementUnitColumn)}) <> 1
      LIMIT 1`,
    [scope.tenantId, scope.environmentId],
  );
  if (mixedUnit.rows[0]) {
    const row = mixedUnit.rows[0];
    throw failure(
      'POSTED_STOCK_BALANCE_UNIT_DIVERGED',
      `stock identity ${row.legalEntityId}/${row.itemId}/${row.locationId} carries multiple units`,
    );
  }
  const movementCountResult = await client.query<{ count: string }>(
    `SELECT count(*)::text AS count
       FROM north_star_module.${quoted(projection.movement.physicalTableName)}
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(projection.movementArchiveColumn)} IS NULL`,
    [scope.tenantId, scope.environmentId],
  );
  const movementCount = Number(movementCountResult.rows[0]?.count ?? '0');
  if (!Number.isSafeInteger(movementCount) || movementCount < 0) {
    throw failure(
      'POSTED_STOCK_BALANCE_MOVEMENT_COUNT_INVALID',
      'movement count exceeds the provider rebuild contract',
    );
  }
  const identityCountResult = await client.query<{ count: string }>(
    `SELECT count(*)::text AS count
       FROM (
         SELECT 1
           FROM north_star_module.${quoted(projection.movement.physicalTableName)}
          WHERE tenant_id = $1 AND environment_id = $2
            AND ${quoted(projection.movementArchiveColumn)} IS NULL
          GROUP BY ${quoted(projection.movementLegalEntityColumn)},
                   ${quoted(projection.movementItemColumn)},
                   ${quoted(projection.movementLocationColumn)}
       ) AS stock_identity`,
    [scope.tenantId, scope.environmentId],
  );
  const identityCount = Number(identityCountResult.rows[0]?.count ?? '0');
  if (!Number.isSafeInteger(identityCount) || identityCount < 0) {
    throw failure(
      'POSTED_STOCK_BALANCE_IDENTITY_COUNT_INVALID',
      'stock identity count exceeds the provider rebuild contract',
    );
  }
  // Capture before soft retirement or any overwrite. Both missing and extra
  // identities matter: comparing only an inner join would hide lost rows.
  await client.query(
    `WITH ledger AS (
       SELECT ${quoted(projection.movementLegalEntityColumn)} AS legal_entity_id,
              ${quoted(projection.movementItemColumn)}::text AS item_id,
              ${quoted(projection.movementLocationColumn)}::text AS location_id,
              sum(${quoted(projection.movementQuantityColumn)})::numeric(38,18) AS quantity,
              min(${quoted(projection.movementUnitColumn)}) AS unit_id
         FROM north_star_module.${quoted(projection.movement.physicalTableName)}
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoted(projection.movementArchiveColumn)} IS NULL
        GROUP BY 1, 2, 3
     ), stored AS (
       SELECT ${quoted(projection.balanceLegalEntityColumn)} AS legal_entity_id,
              ${quoted(projection.balanceItemColumn)}::text AS item_id,
              ${quoted(projection.balanceLocationColumn)}::text AS location_id,
              ${quoted(projection.balanceQuantityColumn)} AS quantity,
              ${quoted(projection.balanceUnitColumn)} AS unit_id,
              to_jsonb(balance) AS row
         FROM north_star_module.${quoted(projection.balance.physicalTableName)} balance
        WHERE tenant_id = $1 AND environment_id = $2
          AND ${quoted(projection.balanceArchiveColumn)} IS NULL
     )
     INSERT INTO north_star_internal.inventory_projection_discrepancies
       (tenant_id, environment_id, projection_entity_id, subject_identity, stored_row, recomputed_row)
     SELECT $1, $2, $3,
            jsonb_build_array(coalesce(s.legal_entity_id, l.legal_entity_id),
                              coalesce(s.item_id, l.item_id), coalesce(s.location_id, l.location_id)),
            s.row, to_jsonb(l)
       FROM stored s FULL JOIN ledger l USING (legal_entity_id, item_id, location_id)
      WHERE s.quantity IS DISTINCT FROM l.quantity OR s.unit_id IS DISTINCT FROM l.unit_id`,
    [scope.tenantId, scope.environmentId, projection.balance.entityId],
  );
  await client.query(
    `UPDATE north_star_module.${quoted(projection.balance.physicalTableName)}
        SET ${quoted(projection.balanceArchiveColumn)} = statement_timestamp(),
            ${quoted(projection.balanceRevisionColumn)} = ${quoted(projection.balanceRevisionColumn)} + 1
      WHERE tenant_id = $1 AND environment_id = $2
        AND ${quoted(projection.balanceArchiveColumn)} IS NULL`,
    [scope.tenantId, scope.environmentId],
  );
  const inserted = await client.query(
    `INSERT INTO north_star_module.${quoted(projection.balance.physicalTableName)} AS balance (
       tenant_id,
       environment_id,
       ${quoted(projection.balanceLegalEntityColumn)},
       ${quoted(projection.balanceRecordIdColumn)},
       ${quoted(projection.balanceRevisionColumn)},
       ${quoted(projection.balanceArchiveColumn)},
       ${quoted(projection.balanceItemColumn)},
       ${quoted(projection.balanceLocationColumn)},
       ${quoted(projection.balanceQuantityColumn)},
       ${quoted(projection.balanceUnitColumn)}
     )
     SELECT $1::uuid,
            $2::uuid,
            movement.${quoted(projection.movementLegalEntityColumn)},
            overlay(
              overlay(
                md5(jsonb_build_array(
                  'northstar.posted-stock-balance-row/v1',
                  $1::text,
                  $2::text,
                  movement.${quoted(projection.movementLegalEntityColumn)}::text,
                  movement.${quoted(projection.movementItemColumn)}::text,
                  movement.${quoted(projection.movementLocationColumn)}::text
                )::text)
                placing '4' from 13 for 1
              )
              placing '8' from 17 for 1
            )::uuid,
            1,
            NULL,
            movement.${quoted(projection.movementItemColumn)},
            movement.${quoted(projection.movementLocationColumn)},
            SUM(movement.${quoted(projection.movementQuantityColumn)})::numeric(38,18),
            MIN(movement.${quoted(projection.movementUnitColumn)})
       FROM north_star_module.${quoted(projection.movement.physicalTableName)} AS movement
      WHERE movement.tenant_id = $1 AND movement.environment_id = $2
        AND movement.${quoted(projection.movementArchiveColumn)} IS NULL
      GROUP BY movement.${quoted(projection.movementLegalEntityColumn)},
               movement.${quoted(projection.movementItemColumn)},
               movement.${quoted(projection.movementLocationColumn)}
      ORDER BY movement.${quoted(projection.movementLegalEntityColumn)},
               movement.${quoted(projection.movementItemColumn)},
               movement.${quoted(projection.movementLocationColumn)}
     ON CONFLICT (tenant_id, environment_id,
                  ${quoted(projection.balanceLegalEntityColumn)},
                  ${quoted(projection.balanceRecordIdColumn)}) DO UPDATE
       SET ${quoted(projection.balanceRevisionColumn)} = balance.${quoted(projection.balanceRevisionColumn)} + 1,
           ${quoted(projection.balanceArchiveColumn)} = NULL,
           ${quoted(projection.balanceItemColumn)} = EXCLUDED.${quoted(projection.balanceItemColumn)},
           ${quoted(projection.balanceLocationColumn)} = EXCLUDED.${quoted(projection.balanceLocationColumn)},
           ${quoted(projection.balanceQuantityColumn)} = EXCLUDED.${quoted(projection.balanceQuantityColumn)},
           ${quoted(projection.balanceUnitColumn)} = EXCLUDED.${quoted(projection.balanceUnitColumn)}
     WHERE balance.${quoted(projection.balanceLegalEntityColumn)} = EXCLUDED.${quoted(projection.balanceLegalEntityColumn)}
       AND balance.${quoted(projection.balanceItemColumn)} = EXCLUDED.${quoted(projection.balanceItemColumn)}
       AND balance.${quoted(projection.balanceLocationColumn)} = EXCLUDED.${quoted(projection.balanceLocationColumn)}
       AND balance.${quoted(projection.balanceUnitColumn)} = EXCLUDED.${quoted(projection.balanceUnitColumn)}`,
    [scope.tenantId, scope.environmentId],
  );
  if (inserted.rowCount !== identityCount) {
    throw failure(
      'POSTED_STOCK_BALANCE_IDENTITY_COLLISION',
      `rebuild applied ${String(inserted.rowCount ?? 0)} of ${String(identityCount)} stock identities`,
    );
  }
  return Object.freeze({
    movementCount,
    rowCount: identityCount,
  });
}

function triggerArgumentLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'`;
}

async function ensureRejectMutationTrigger(
  client: PoolClient,
  { companion, tableName }: { companion: boolean; tableName: string },
  triggerName: string,
): Promise<void> {
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_trigger AS trigger_record
       JOIN pg_class AS relation ON relation.oid = trigger_record.tgrelid
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relname = $1
        AND trigger_record.tgname = $2
        AND NOT trigger_record.tgisinternal
     ) AS present`,
    [tableName, triggerName],
  );
  if (exists.rows[0]?.present) return;
  await withMaterializerGrant(
    client,
    'TRIGGER',
    tableName,
    // The storage login may not lock a companion table (it gave up UPDATE on
    // it), and need not: one without its trigger was created in this same
    // transaction, which holds its lock.
    companion ? 'held' : [tableName],
    async () => {
      await client.query(
        `CREATE TRIGGER ${quoted(triggerName)}
       BEFORE UPDATE OR DELETE ON north_star_module.${quoted(tableName)}
       FOR EACH ROW EXECUTE FUNCTION north_star_internal.reject_inventory_fact_mutation()`,
      );
    },
  );
}

async function ensureAbiFunctionCheck(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
): Promise<void> {
  for (const entity of target.entities) {
    if (
      entity.factStorage?.businessPeriod.checkConstraintName ===
      element.physicalObjectName
    ) {
      const check = entity.factStorage.businessPeriod;
      await ensureNamedCheckConstraint(
        client,
        entity.physicalTableName,
        check.checkConstraintName,
        `${quoted(check.column)} = north_star_internal.inventory_business_period(tenant_id, ${quoted(check.effectiveAtColumn)})`,
      );
      return;
    }
    const check = entity.abiFunctionChecks?.find(
      (candidate) => candidate.physicalName === element.physicalObjectName,
    );
    if (!check) continue;
    await ensureNamedCheckConstraint(
      client,
      entity.physicalTableName,
      check.physicalName,
      `north_star_internal.inventory_base_unit_change_allowed(
         tenant_id,
         environment_id,
         ${quoted(check.itemIdColumn)},
         ${quoted(check.unitIdColumn)}::text,
         ${sqlTextLiteral(`north_star_module.${check.movementTableName}`)}::regclass,
         ${sqlTextLiteral(check.movementItemIdColumn)}::name,
         ${sqlTextLiteral(check.movementUnitIdColumn)}::name,
         ${sqlTextLiteral(check.movementRecordedAtColumn)}::name,
         ${sqlTextLiteral(check.movementRecordIdColumn)}::name
       )`,
    );
    return;
  }
  throw failure('ELEMENT_TARGET_MISSING', element.elementId);
}

async function ensureNamedCheckConstraint(
  client: PoolClient,
  tableName: string,
  constraintName: string,
  expression: string,
): Promise<void> {
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1 FROM pg_constraint AS constraint_record
       JOIN pg_class AS relation ON relation.oid = constraint_record.conrelid
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relname = $1
        AND constraint_record.conname = $2
     ) AS present`,
    [tableName, constraintName],
  );
  if (exists.rows[0]?.present) return;
  await client.query(
    `ALTER TABLE north_star_module.${quoted(tableName)}
       ADD CONSTRAINT ${quoted(constraintName)} CHECK (${expression})`,
  );
}

async function ensureEnumCheckConstraint(
  client: PoolClient,
  entity: StorageEntityTarget,
  check: StorageEntityTarget['checkConstraints'][number],
): Promise<void> {
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1
         FROM pg_constraint AS constraint_record
         JOIN pg_class AS relation_record
           ON relation_record.oid = constraint_record.conrelid
         JOIN pg_namespace AS namespace_record
           ON namespace_record.oid = relation_record.relnamespace
        WHERE namespace_record.nspname = 'north_star_module'
          AND relation_record.relname = $1
          AND constraint_record.conname = $2
     ) AS present`,
    [entity.physicalTableName, check.physicalName],
  );
  if (exists.rows[0]?.present) return;
  await client.query(
    `ALTER TABLE north_star_module.${quoted(entity.physicalTableName)}
       ADD CONSTRAINT ${quoted(check.physicalName)}
       CHECK (${enumCheckExpression(entity, check)}) NOT VALID`,
  );
}

/** Widens a stored choice check that lacks one of these options, keeping what
 *  it admits. One with an option neither this design nor a plan that
 *  never went live (`abandoned`) names is left to the catalog check. */
async function widenNarrowerEnumCheck(
  client: PoolClient,
  entity: StorageEntityTarget,
  check: StorageEntityTarget['checkConstraints'][number],
  abandoned: ReadonlySet<string> = new Set(),
): Promise<void> {
  const stored = await client.query<{ definition: string }>(
    `SELECT pg_get_expr(constraint_record.conbin, constraint_record.conrelid, true) AS definition
       FROM pg_constraint AS constraint_record
      WHERE constraint_record.conrelid = $1::regclass
        AND constraint_record.conname = $2
        AND constraint_record.contype = 'c'`,
    [
      `north_star_module.${quoted(entity.physicalTableName)}`,
      check.physicalName,
    ],
  );
  const options = enumOptionLiterals(stored.rows[0]?.definition ?? '');
  if (
    options.length === 0 ||
    check.enumOptionIds.every((option) => options.includes(option)) ||
    !options.every(
      (option) => check.enumOptionIds.includes(option) || abandoned.has(option),
    )
  )
    return;
  await widenEnumDomainCheck(client, entity, check, abandoned);
}

/**
 * Per choice check, the options plans that never went live name, and of a live
 * design's check those of plans that were live before: a go-live keeps them
 * when it widens the shared check, as a preparation does, and they are the
 * ones the final catalog check accepts beside the live designs'.
 */
async function pastEnumOptions(
  client: PoolClient,
  context: TrustedRequestContext,
  generation: GenerationRow,
  source: StorageTargetPayloadV1,
  target: StorageTargetPayloadV1,
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
  const past = new Set([
    generation.source_release_id,
    generation.target_release_id,
  ]);
  const retired = await loadRetiredStorage(client, context, past);
  return withOptions(
    abandonedEnumOptionsOf([...retired.targets, ...(retired.inFlight ?? [])]),
    await onceLiveEnumOptions(
      client,
      context,
      past,
      target,
      physicalNames(await loadAccountedLiveTargets(client, context, [source])),
    ),
  );
}

/**
 * ROLLBACK-DRIFT-2: per choice check of this target that a live design had
 * already (`liveNames`), the options releases that were live before gave it. A
 * choice or a stage that was taken back stays in the shared rule. A field only
 * a rolled back design had is not among them: it is another field's rule, and
 * a new design that names it with other options is refused in words.
 */
async function onceLiveEnumOptions(
  client: PoolClient,
  context: TrustedRequestContext,
  accountedReleaseIds: ReadonlySet<string>,
  target: StorageTargetPayloadV1,
  liveNames: ReadonlySet<string>,
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
  const checks = target.entities.flatMap((entity) =>
    (entity.checkConstraints ?? []).filter(
      (check) =>
        check.checkKind === 'enumDomain' && liveNames.has(check.physicalName),
    ),
  );
  if (checks.length === 0) return new Map();
  const { plans } = await loadOnceLiveStorage(
    client,
    context,
    accountedReleaseIds,
    liveNames,
    null,
  );
  return liveCheckOptions(plans, liveNames);
}

/** The options of these plans, only of checks a live design has. */
function liveCheckOptions(
  plans: OnceLiveStorage['plans'],
  liveNames: ReadonlySet<string>,
): ReadonlyMap<string, ReadonlySet<string>> {
  return new Map(
    [...abandonedEnumOptionsOf(plans.map((plan) => plan.target))].filter(
      ([key]) => liveNames.has(lastSegment(key)),
    ),
  );
}

/** The compiler's option order. */
const compareCodePoints = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

/** The option IDs a stored choice check names. */
function enumOptionLiterals(definition: string): string[] {
  return [...definition.matchAll(/'((?:[^']|'')*)'::text/gu)].map((match) =>
    match[1]!.replaceAll("''", "'"),
  );
}

/**
 * Replace the enum-domain CHECK with a superset of itself, in ONE statement.
 *
 * `ALTER TABLE ... DROP CONSTRAINT k, ADD CONSTRAINT k CHECK (...) NOT VALID`
 * is a single ALTER TABLE, so the two sub-commands commit together with the
 * enclosing prepare transaction or not at all. Measured against a 200k-row
 * table: 6 ms, ACCESS EXCLUSIVE for the transaction's remaining life, no row
 * scan (NOT VALID before and after), concurrent writers of old AND new values
 * block on the relation lock and then succeed, a lock-free catalog read from a
 * third session sees exactly one constraint throughout, and a backend killed
 * mid-transaction leaves the old constraint with its old OID. There is no
 * interval in which the table carries no membership constraint.
 *
 * Three dispositions, decided against the LIVE definition rather than against
 * the source root, because the managed tables are tenant-shared and another
 * tenant may already have widened further:
 *   - absent               -> REFUSED (catalog drift; adding it would tighten);
 *   - target ⊆ live        -> nothing to do (replay, or a wider sibling root);
 *   - live ⊂ target        -> replaced;
 *   - anything else        -> refused. This element never narrows.
 *
 * The live option set is read back from `pg_get_expr` by extracting the text
 * literals this materializer itself renders, and the extraction is checked by
 * ROUND TRIP: re-rendering the extracted set must reproduce the live
 * definition exactly, or the definition is not of a shape this code renders
 * and it refuses rather than guesses. The round trip proves the SHAPE, not
 * authorship: a definition written by someone else that deparses to the same
 * expression is accepted, and that is correct, because it is the expression
 * that constrains the rows.
 */
async function widenEnumDomainCheck(
  client: PoolClient,
  entity: StorageEntityTarget,
  check: StorageEntityTarget['checkConstraints'][number],
  abandoned: ReadonlySet<string> = new Set(),
): Promise<void> {
  // The live definition is read UNDER a lock that excludes concurrent DDL on
  // the table (SHARE UPDATE EXCLUSIVE conflicts with every ALTER TABLE and
  // with itself, not with DML), so the decision below and the ALTER that acts
  // on it see one catalog. The replacing ALTER escalates to ACCESS EXCLUSIVE.
  await client.query(
    `LOCK TABLE north_star_module.${quoted(entity.physicalTableName)} IN SHARE UPDATE EXCLUSIVE MODE`,
  );
  const live = await client.query<{ definition: string; validated: boolean }>(
    `SELECT pg_get_expr(
              constraint_record.conbin,
              constraint_record.conrelid,
              true
            ) AS definition,
            constraint_record.convalidated AS validated
       FROM pg_constraint AS constraint_record
       JOIN pg_class AS relation_record
         ON relation_record.oid = constraint_record.conrelid
       JOIN pg_namespace AS namespace_record
         ON namespace_record.oid = relation_record.relnamespace
      WHERE namespace_record.nspname = 'north_star_module'
        AND relation_record.relname = $1
        AND constraint_record.conname = $2
        AND constraint_record.contype = 'c'`,
    [entity.physicalTableName, check.physicalName],
  );
  const current = live.rows[0];
  if (!current) {
    // Round-1 finding. Adding the target CHECK here is NOT a widening: the
    // live table admitted everything while the constraint was absent, so a
    // NOT VALID add is a pre-approval TIGHTENING that can newly refuse an
    // update to a drifted row. An absent released constraint is catalog
    // drift, and this element refuses rather than repairs it -- repairing
    // before catalog verification runs is exactly the subject-repaired-before-
    // measured vector. Every path this element executes is therefore inert.
    throw failure(
      'ENUM_DOMAIN_CHECK_MISSING',
      `${entity.physicalTableName}.${check.physicalName} is absent from the live catalog; widenEnumDomain only widens an existing constraint`,
    );
  }
  const liveDefinition = normalizeSqlExpressionRequired(current.definition);
  const liveOptionIds = enumOptionLiterals(current.definition);
  const roundTrip = normalizeSqlExpressionRequired(
    enumCheckExpression(entity, { ...check, enumOptionIds: liveOptionIds }),
  );
  if (roundTrip !== liveDefinition) {
    throw failure(
      'ENUM_DOMAIN_DEFINITION_UNRECOGNIZED',
      `${entity.physicalTableName}.${check.physicalName} does not carry a definition of the shape this materializer renders: ${current.definition}`,
    );
  }
  const liveSet = new Set(liveOptionIds);
  const targetSet = new Set(check.enumOptionIds);
  const targetWithinLive = [...targetSet].every((optionId) =>
    liveSet.has(optionId),
  );
  if (targetWithinLive) return;
  // STORAGE-RETIRE-2: an option only a refused change's plan names (a
  // retired generation, never live) stays in the database check, so the
  // replacement is the union of the live check and the target. Nothing the
  // live check admits is ever dropped; the released application alone decides
  // which options a person may choose. An option no retired plan explains is
  // still a divergence and is refused below.
  const liveWithinTarget = [...liveSet].every(
    (optionId) => targetSet.has(optionId) || abandoned.has(optionId),
  );
  if (!liveWithinTarget) {
    throw failure(
      'ENUM_DOMAIN_NARROWING_REJECTED',
      `${entity.physicalTableName}.${check.physicalName} admits options the target does not; this element only widens`,
    );
  }
  // The compiler's option order (code point), so the union renders exactly
  // as a compiled check with the same options would.
  check = {
    ...check,
    enumOptionIds: [...new Set([...liveSet, ...targetSet])].toSorted(
      (left, right) => (left < right ? -1 : left > right ? 1 : 0),
    ),
  };
  await client.query(
    `ALTER TABLE north_star_module.${quoted(entity.physicalTableName)}
       DROP CONSTRAINT ${quoted(check.physicalName)},
       ADD CONSTRAINT ${quoted(check.physicalName)}
       CHECK (${enumCheckExpression(entity, check)}) NOT VALID`,
  );
}

async function provisionDefaultLegalEntity(
  client: PoolClient,
  entity: StorageEntityTarget,
): Promise<void> {
  const master = entity.legalEntityMaster;
  if (!master) return;
  await client.query(
    `INSERT INTO north_star_module.${quoted(entity.physicalTableName)} (
       tenant_id,
       environment_id,
       ${quoted(entity.recordIdentity.column)},
       ${quoted(entity.optimisticRevision.column)},
       ${quoted(master.fieldColumns.code)},
       ${quoted(master.fieldColumns.name)},
       ${quoted(master.fieldColumns.status)},
       ${quoted(master.fieldColumns.isDefault)}
     ) SELECT
       nullif(current_setting('north_star.tenant_id', true), '')::uuid,
       nullif(current_setting('north_star.environment_id', true), '')::uuid,
       north_star_internal.inventory_provisioned_legal_entity_id(
         nullif(current_setting('north_star.tenant_id', true), '')::uuid,
         nullif(current_setting('north_star.environment_id', true), '')::uuid
       ),
       1,
       'DEFAULT',
       'Default legal entity',
       ${sqlTextLiteral(master.activeStatusValue)},
       true
     ON CONFLICT (tenant_id, environment_id, ${quoted(entity.recordIdentity.column)})
       DO NOTHING`,
  );
}

/**
 * ADR-0087: the whole capture for the declared zone source, or every column
 * null; finite values; and civil time minus offset equal to the instant in
 * UTC, independent of the session zone and of any tz database. Rendered in
 * PostgreSQL's own deparsed form so the catalog verifier compares it exactly.
 */
function dateTimeCaptureExpression(check: StorageDateTimeCaptureCheck): string {
  const c = check.columns;
  const all = [
    c.instant,
    c.civil,
    c.offsetSeconds,
    c.zone,
    c.tzdbVersion,
    c.zoneSource,
    c.companyId,
    c.calendarId,
    c.dayBoundary,
  ].map(quoted);
  const company = check.zoneSource === 'companyBusinessCalendar';
  const present = [
    ...all.slice(0, 6).map((column) => `${column} IS NOT NULL`),
    ...all
      .slice(6)
      .map((column) => `${column} IS ${company ? 'NOT ' : ''}NULL`),
  ];
  const [instant, civil, offset, , , source] = all;
  return [
    all.map((column) => `${column} IS NULL`).join(' AND '),
    [
      ...present,
      `${source}::text = ${sqlTextLiteral(check.zoneSource)}`,
      `isfinite(${instant})`,
      `isfinite(${civil})`,
      `${offset} >= '-64800'::integer`,
      `${offset} <= 64800`,
      `(${civil} - make_interval(secs => ${offset}::double precision)) = (${instant} AT TIME ZONE 'UTC'::text)`,
    ].join(' AND '),
  ].join(' OR ');
}

function dateTimeCaptureColumns(check: StorageDateTimeCaptureCheck): string[] {
  return Object.values(check.columns).toSorted();
}

async function ensureDateTimeCaptureCheck(
  client: PoolClient,
  entity: StorageEntityTarget,
  check: StorageDateTimeCaptureCheck,
): Promise<void> {
  const exists = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1
         FROM pg_constraint AS constraint_record
         JOIN pg_class AS relation_record
           ON relation_record.oid = constraint_record.conrelid
         JOIN pg_namespace AS namespace_record
           ON namespace_record.oid = relation_record.relnamespace
        WHERE namespace_record.nspname = 'north_star_module'
          AND relation_record.relname = $1
          AND constraint_record.conname = $2
     ) AS present`,
    [entity.physicalTableName, check.physicalName],
  );
  if (exists.rows[0]?.present) return;
  await client.query(
    `ALTER TABLE north_star_module.${quoted(entity.physicalTableName)}
       ADD CONSTRAINT ${quoted(check.physicalName)}
       CHECK (${dateTimeCaptureExpression(check)}) NOT VALID`,
  );
}

/**
 * ADR-0087 A4: before the locking build, count the physical table -- every
 * tenant's rows, through the definer probe -- to the ceiling plus one row,
 * under the SHARE lock the build itself takes, and refuse by name above it.
 */
async function probeDateTimeWindowCeiling(
  client: PoolClient,
  entity: StorageEntityTarget,
  element: StorageTransitionElement,
  ceiling: number,
): Promise<void> {
  if (
    !Number.isInteger(ceiling) ||
    ceiling < 0 ||
    ceiling > DATE_TIME_WINDOW_ROW_CEILING
  ) {
    throw failure(
      'DATE_TIME_WINDOW_CEILING_INVALID',
      `the dateTime window row ceiling must be an integer from 0 to ${String(DATE_TIME_WINDOW_ROW_CEILING)}`,
    );
  }
  await client.query(
    `LOCK TABLE north_star_module.${quoted(entity.physicalTableName)} IN SHARE MODE`,
  );
  const probe = await client.query<{ exceeds: boolean }>(
    'SELECT north_star_internal.module_table_exceeds($1, $2) AS exceeds',
    [entity.physicalTableName, ceiling],
  );
  if (probe.rows[0]?.exceeds !== false) {
    throw failure(
      'DATE_TIME_WINDOW_CEILING_EXCEEDED',
      `record type ${entity.entityId} holds more than ${String(ceiling)} rows, so date-time field ${element.fieldId ?? element.subjectId} cannot build its window index in this attempt; it waits for the online index family`,
    );
  }
}

function enumCheckExpression(
  entity: StorageEntityTarget,
  check: StorageEntityTarget['checkConstraints'][number],
): string {
  const column = requiredStorageColumn(entity, check.canonicalFieldId);
  return `${quoted(column.physicalName)} = ANY (ARRAY[${check.enumOptionIds
    .map(sqlTextLiteral)
    .join(', ')}])`;
}

function requiredStorageColumn(
  entity: StorageEntityTarget,
  canonicalFieldId: string,
): StorageEntityTarget['columns'][number] {
  const column = entity.columns.find(
    (candidate) => candidate.canonicalFieldId === canonicalFieldId,
  );
  if (!column) throw failure('FIELD_TARGET_MISSING', canonicalFieldId);
  return column;
}

async function verifyCatalogOnClient(
  client: PoolClient,
  roots: readonly AccountedRoot[],
  retired: RetiredStorage = { drift: [], settled: [], targets: [] },
): Promise<CatalogVerification> {
  const targets = roots.map((root) => root.target);
  const optional = optionalCatalogObjects(roots);
  const expectedTables = mergeExpectedTables(targets);
  const expectedRelations = mergeExpectedRelations(targets);
  const drift: string[] = [...retired.drift];
  const inert = buildInertCatalog(
    targets,
    expectedTables,
    expectedRelations,
    retired.targets,
    drift,
    retired.settled,
    retired.inFlightTables,
    retired.failedAttemptObjects,
    retired.inFlight,
    retired.onceLive,
  );
  // Every readable plan that never went live, a failed go-live's included.
  const neverLive = [...retired.targets, ...(retired.inFlight ?? [])];
  // ROLLBACK-DRIFT-1/2: and every plan that was live and no longer is. What
  // such a plan left stays: its search segments in the key, its date-time
  // checks (listed in the database's own column order).
  const everyPastPlan = [
    ...neverLive,
    ...(retired.onceLive?.plans.map((plan) => plan.target) ?? []),
  ];

  const registry = await loadObjectOwnershipRegistry(client);
  for (const object of registry) {
    const recognized = catalogVerifiedObjectKinds.has(object.object_kind);
    const verifierCount =
      Number(
        recognized &&
          (object.schema_name === 'platform' ||
            object.schema_name === 'north_star_internal'),
      ) + Number(recognized && object.schema_name === 'north_star_module');
    if (verifierCount !== 1) {
      drift.push(
        `object ${object.schema_name}.${object.object_name} (${object.object_kind}) has ${verifierCount} verifiers`,
      );
    }
    if (!recognized) {
      drift.push(
        `unknown or uninspected object kind ${object.object_kind} for ${object.schema_name}.${object.object_name}`,
      );
    }
  }

  const schema = await requiredOne<{
    owner: string;
    schema_name: string;
  }>(
    client,
    `SELECT namespace.nspname AS schema_name,
            pg_get_userbyid(namespace.nspowner) AS owner
       FROM pg_namespace AS namespace
      WHERE namespace.nspname = 'north_star_module'`,
    [],
    'managed module schema',
  );
  compareCatalogCollection(
    drift,
    'schema',
    [
      {
        owner: 'north_star_module_materializer',
        schemaName: 'north_star_module',
      },
    ],
    [{ owner: schema.owner, schemaName: schema.schema_name }],
    (value) => value.schemaName,
  );

  const schemaGrants = await client.query<{
    grantee: string;
    is_grantable: boolean;
    privilege_type: string;
  }>(
    `SELECT COALESCE(grantee.rolname, 'PUBLIC') AS grantee,
            privilege.privilege_type,
            privilege.is_grantable
       FROM pg_namespace AS namespace
       CROSS JOIN LATERAL aclexplode(
         COALESCE(namespace.nspacl, acldefault('n', namespace.nspowner))
       ) AS privilege
       LEFT JOIN pg_roles AS grantee ON grantee.oid = privilege.grantee
      WHERE namespace.nspname = 'north_star_module'
      ORDER BY grantee, privilege.privilege_type`,
  );
  compareCatalogCollection(
    drift,
    'schema grant',
    [
      {
        grantee: 'north_star_module_materializer',
        isGrantable: false,
        privilegeType: 'CREATE',
      },
      {
        grantee: 'north_star_module_materializer',
        isGrantable: false,
        privilegeType: 'USAGE',
      },
      {
        grantee: 'north_star_module_runtime',
        isGrantable: false,
        privilegeType: 'USAGE',
      },
    ],
    schemaGrants.rows.map((grant) => ({
      grantee: grant.grantee,
      isGrantable: grant.is_grantable,
      privilegeType: grant.privilege_type,
    })),
    (value) => `${value.grantee}:${value.privilegeType}`,
  );

  const relations = await client.query<{
    force_row_level_security: boolean;
    is_partition: boolean;
    owner: string;
    relkind: string;
    relname: string;
    row_level_security: boolean;
  }>(
    `SELECT relation.relname, relation.relkind,
            pg_get_userbyid(relation.relowner) AS owner,
            relation.relrowsecurity AS row_level_security,
            relation.relforcerowsecurity AS force_row_level_security,
            relation.relispartition AS is_partition
      FROM pg_class AS relation
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relkind NOT IN ('i','I','c')
      ORDER BY relation.relkind, relation.relname`,
  );
  compareCatalogCollection(
    drift,
    'managed relation',
    buildExpectedManagedRelations(expectedTables),
    relations.rows.map((relation) => ({
      forceRowLevelSecurity: relation.force_row_level_security,
      isPartition: relation.is_partition,
      kind: relation.relkind,
      name: relation.relname,
      owner: relation.owner,
      rowLevelSecurity: relation.row_level_security,
    })),
    (value) => value.name,
    undefined,
    undefined,
    inert.get('managed relation'),
  );

  const partitionBounds = await client.query<{
    bound: string;
    parent_name: string;
    partition_name: string;
  }>(
    `SELECT partition.relname AS partition_name,
            parent.relname AS parent_name,
            pg_get_expr(partition.relpartbound, partition.oid, true) AS bound
       FROM pg_inherits AS inheritance
       JOIN pg_class AS partition ON partition.oid = inheritance.inhrelid
       JOIN pg_class AS parent ON parent.oid = inheritance.inhparent
       JOIN pg_namespace AS namespace ON namespace.oid = partition.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND partition.relispartition
        AND partition.relkind = 'r'
        AND parent.relkind = 'p'
      ORDER BY parent.relname, partition.relname`,
  );
  compareCatalogCollection(
    drift,
    'managed partition bound',
    buildExpectedPartitionBounds(expectedTables),
    partitionBounds.rows.map((partition) => ({
      bound: normalizeSqlExpressionRequired(partition.bound),
      parentName: partition.parent_name,
      partitionName: partition.partition_name,
    })),
    (value) => value.partitionName,
    undefined,
    undefined,
    inert.get('managed partition bound'),
  );

  const columns = await client.query<{
    collation_name: string | null;
    column_default: string | null;
    generated_kind: string;
    identity_kind: string;
    is_nullable: boolean;
    name: string;
    postgresql_type: string;
    table_name: string;
  }>(
    `SELECT relation.relname AS table_name,
            attribute.attname AS name,
            format_type(attribute.atttypid, attribute.atttypmod) AS postgresql_type,
            NOT attribute.attnotnull AS is_nullable,
            pg_get_expr(default_value.adbin, default_value.adrelid, true) AS column_default,
            attribute.attidentity AS identity_kind,
            attribute.attgenerated AS generated_kind,
            CASE WHEN attribute.attgenerated = 's'
              THEN collation_record.collname ELSE NULL
            END AS collation_name
       FROM pg_class AS relation
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
       JOIN pg_attribute AS attribute ON attribute.attrelid = relation.oid
       LEFT JOIN pg_attrdef AS default_value
         ON default_value.adrelid = relation.oid
        AND default_value.adnum = attribute.attnum
      LEFT JOIN pg_collation AS collation_record
        ON collation_record.oid = attribute.attcollation
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relkind IN ('r','p','v','m','c','f')
        AND NOT relation.relispartition
        AND attribute.attnum > 0 AND NOT attribute.attisdropped
      ORDER BY relation.relname, attribute.attname`,
  );
  const expectedColumns = buildExpectedColumns(
    expectedTables,
    expectedRelations,
  );
  compareCatalogCollection(
    drift,
    'managed column',
    expectedColumns,
    columns.rows.map((column) => ({
      collation: column.collation_name,
      defaultExpression: isSearchKeyExpression(column.column_default)
        ? normalizeSearchKeyDeparse(column.column_default)
        : normalizeSqlExpression(column.column_default),
      generatedKind: column.generated_kind,
      identityKind: column.identity_kind,
      name: column.name,
      nullable: column.is_nullable,
      postgresqlType: column.postgresql_type,
      tableName: column.table_name,
    })),
    (value) => `${value.tableName}.${value.name}`,
    optional.columns,
    searchKeyAcceptance(roots, everyPastPlan, expectedColumns),
    inert.get('managed column'),
  );

  const constraints = await client.query<{
    columns: string[];
    deferred: boolean;
    deferrable: boolean;
    definition: string;
    delete_action: string;
    name: string;
    referenced_columns: string[] | null;
    referenced_schema: string | null;
    referenced_table: string | null;
    table_name: string;
    type: string;
    update_action: string;
    validated: boolean;
  }>(
    `SELECT source.relname AS table_name,
            constraint_record.conname AS name,
            constraint_record.contype AS type,
            pg_get_expr(
              constraint_record.conbin,
              constraint_record.conrelid,
              true
            ) AS definition,
            ARRAY(
              SELECT attribute.attname
                FROM unnest(constraint_record.conkey) WITH ORDINALITY AS key(attnum, ordinal)
                JOIN pg_attribute AS attribute
                  ON attribute.attrelid = source.oid
                 AND attribute.attnum = key.attnum
               ORDER BY key.ordinal
            )::text[] AS columns,
            target_namespace.nspname AS referenced_schema,
            target.relname AS referenced_table,
            CASE WHEN constraint_record.confkey IS NULL THEN NULL ELSE ARRAY(
              SELECT attribute.attname
                FROM unnest(constraint_record.confkey) WITH ORDINALITY AS key(attnum, ordinal)
                JOIN pg_attribute AS attribute
                  ON attribute.attrelid = target.oid
                 AND attribute.attnum = key.attnum
               ORDER BY key.ordinal
            )::text[] END AS referenced_columns,
            constraint_record.confupdtype AS update_action,
            constraint_record.confdeltype AS delete_action,
            constraint_record.convalidated AS validated,
            constraint_record.condeferrable AS deferrable,
            constraint_record.condeferred AS deferred
       FROM pg_constraint AS constraint_record
       JOIN pg_class AS source ON source.oid = constraint_record.conrelid
       JOIN pg_namespace AS source_namespace
         ON source_namespace.oid = source.relnamespace
       LEFT JOIN pg_class AS target ON target.oid = constraint_record.confrelid
       LEFT JOIN pg_namespace AS target_namespace
         ON target_namespace.oid = target.relnamespace
      WHERE source_namespace.nspname = 'north_star_module'
        AND NOT source.relispartition
        AND constraint_record.conparentid = 0
      ORDER BY source.relname, constraint_record.conname`,
  );
  const expectedConstraints = buildExpectedConstraints(
    expectedTables,
    expectedRelations,
  );
  // A multi-column dateTime capture check lists its columns by attribute
  // number, which depends on the order they were added; it is compared as a
  // set. Every other constraint keeps its exact, ordered comparison.
  const captureCheckNames = new Set(
    [
      ...expectedTables.values(),
      ...everyPastPlan.flatMap((target) => target.entities),
    ].flatMap((entity) =>
      (entity.dateTimeCaptureChecks ?? []).map(
        (check) => `${entity.physicalTableName}.${check.physicalName}`,
      ),
    ),
  );
  const actualConstraints = constraints.rows.map((constraint) => ({
    columns:
      constraint.type === 'c' &&
      captureCheckNames.has(`${constraint.table_name}.${constraint.name}`)
        ? constraint.columns.toSorted()
        : constraint.columns,
    deferred: constraint.deferred,
    deferrable: constraint.deferrable,
    definition:
      constraint.type === 'c'
        ? normalizeSqlExpressionRequired(constraint.definition)
        : null,
    deleteAction: constraint.delete_action,
    name: constraint.name,
    referencedColumns: constraint.referenced_columns,
    referencedSchema: constraint.referenced_schema,
    referencedTable: constraint.referenced_table,
    tableName: constraint.table_name,
    type: constraint.type,
    updateAction: constraint.update_action,
    validated: constraint.validated,
  }));
  // STORAGE-RETIRE-2: an enum-domain check may hold the union of what the
  // accounted roots admit and options only retired plans name (a refused
  // change's widening is never undone; ROLLBACK-DRIFT-2: nor is that of a
  // release that was live and rolled back). Accepted only when every expected
  // option is present, every extra one is named by a retired plan, and the
  // definition is exactly the one this materializer renders for that union.
  const abandonedOptions = withOptions(
    abandonedEnumOptionsOf(neverLive),
    retired.onceLive
      ? liveCheckOptions(retired.onceLive.plans, retired.onceLive.liveNames)
      : new Map(),
  );
  const expectedConstraintByKey = new Map(
    expectedConstraints.map((value) => [
      `${value.tableName}.${value.name}`,
      value,
    ]),
  );
  const rawConstraintDefinition = new Map(
    constraints.rows.map((row) => [
      `${row.table_name}.${row.name}`,
      row.definition,
    ]),
  );
  const acceptsAbandonedOptions = (
    key: string,
    actual: (typeof actualConstraints)[number],
  ): boolean => {
    const abandoned = abandonedOptions.get(key) ?? new Set<string>();
    const least = optional.enumOptions.get(key) ?? [];
    const expected = expectedConstraintByKey.get(key);
    const entity = expectedTables.get(actual.tableName);
    const check = entity?.checkConstraints?.find(
      (candidate) =>
        candidate.physicalName === actual.name &&
        candidate.checkKind === 'enumDomain',
    );
    const raw = rawConstraintDefinition.get(key);
    if (!expected || !entity || !check || !raw) return false;
    const options = new Set(enumOptionLiterals(raw));
    // STORAGE-ON-1: an option only a root that has not run its go-live adds
    // may still be missing; every option an applied root declares may not.
    if (!least.some((ids) => ids.every((option) => options.has(option))))
      return false;
    if (
      ![...options].every(
        (option) =>
          check.enumOptionIds.includes(option) || abandoned.has(option),
      )
    )
      return false;
    const union = {
      ...expected,
      definition: normalizeSqlExpressionRequired(
        enumCheckExpression(entity, {
          ...check,
          enumOptionIds: [...options].toSorted((left, right) =>
            left < right ? -1 : left > right ? 1 : 0,
          ),
        }),
      ),
    };
    return canonicalize(union) === canonicalize(actual);
  };
  // ROLLBACK-DRIFT-2: a list whose choices came and went, and then the whole
  // field: its rule holds the choices of several past plans, which none of
  // them declares alone. Explained where a past plan's own rule is (`accepted`),
  // with every choice of that plan and only choices past plans name.
  const pastOptions = abandonedEnumOptionsOf(everyPastPlan);
  const leftOfSeveralPlans = (
    actual: (typeof actualConstraints)[number],
  ): boolean => {
    const key = `${actual.tableName}.${actual.name}`;
    const named = pastOptions.get(key);
    const raw = rawConstraintDefinition.get(key);
    if (expectedConstraintByKey.has(key) || !named || !raw) return false;
    const options = new Set(enumOptionLiterals(raw));
    if (![...options].every((option) => named.has(option))) return false;
    const accepted = inert.get('managed constraint')?.accepted.get(key);
    return everyPastPlan.some((plan) =>
      plan.entities
        .filter((entity) => entity.physicalTableName === actual.tableName)
        .some((entity) =>
          (entity.checkConstraints ?? []).some((check) => {
            if (
              check.physicalName !== actual.name ||
              check.checkKind !== 'enumDomain' ||
              !check.enumOptionIds.every((option) => options.has(option))
            )
              return false;
            const rendered = (enumOptionIds: readonly string[]) =>
              canonicalize({
                ...actual,
                definition: normalizeSqlExpressionRequired(
                  enumCheckExpression(entity, {
                    ...check,
                    enumOptionIds: [...enumOptionIds],
                  }),
                ),
              });
            return (
              accepted?.has(rendered(check.enumOptionIds)) === true &&
              rendered([...options].toSorted(compareCodePoints)) ===
                canonicalize(actual)
            );
          }),
        ),
    );
  };
  compareCatalogCollection(
    drift,
    'managed constraint',
    expectedConstraints,
    actualConstraints.filter((actual) => !leftOfSeveralPlans(actual)),
    (value) => `${value.tableName}.${value.name}`,
    optional.constraints,
    acceptsAbandonedOptions,
    inert.get('managed constraint'),
  );
  for (const constraint of actualConstraints) {
    if (
      constraint.type === 'f' &&
      (constraint.deleteAction !== 'r' || constraint.updateAction !== 'r')
    ) {
      drift.push(
        `destructive foreign key ${constraint.tableName}.${constraint.name}`,
      );
    }
  }

  const indexes = await client.query<{
    columns: string[];
    constraint_name: string | null;
    definition: string;
    is_primary: boolean;
    is_ready: boolean;
    is_unique: boolean;
    is_valid: boolean;
    name: string;
    owner: string;
    predicate: string | null;
    table_name: string;
  }>(
    `SELECT source.relname AS table_name,
            index_relation.relname AS name,
            pg_get_userbyid(index_relation.relowner) AS owner,
            index_record.indisunique AS is_unique,
            index_record.indisprimary AS is_primary,
            index_record.indisvalid AS is_valid,
            index_record.indisready AS is_ready,
            pg_get_indexdef(index_record.indexrelid, 0, true) AS definition,
            ARRAY(
              SELECT pg_get_indexdef(index_record.indexrelid, ordinal, true)
                FROM generate_series(1, index_record.indnkeyatts) AS ordinal
               ORDER BY ordinal
            ) AS columns,
            pg_get_expr(index_record.indpred, index_record.indrelid, true) AS predicate,
            constraint_record.conname AS constraint_name
       FROM pg_index AS index_record
       JOIN pg_class AS source ON source.oid = index_record.indrelid
       JOIN pg_namespace AS namespace ON namespace.oid = source.relnamespace
       JOIN pg_class AS index_relation
         ON index_relation.oid = index_record.indexrelid
       LEFT JOIN pg_constraint AS constraint_record
         ON constraint_record.conindid = index_record.indexrelid
        AND constraint_record.contype IN ('p','u','x')
      WHERE namespace.nspname = 'north_star_module'
        AND NOT source.relispartition
      ORDER BY source.relname, index_relation.relname`,
  );
  const actualIndexes: ActualIndexShape[] = indexes.rows.map((index) => ({
    columns: index.columns.map(normalizeSqlExpressionRequired),
    constraintName: index.constraint_name,
    definition: normalizeSqlExpressionRequired(index.definition),
    name: index.name,
    owner: index.owner,
    predicate: normalizeSqlExpression(index.predicate),
    primary: index.is_primary,
    ready: index.is_ready,
    tableName: index.table_name,
    unique: index.is_unique,
    valid: index.is_valid,
  }));
  compareCatalogCollection(
    drift,
    'managed index',
    buildExpectedIndexes(expectedTables),
    actualIndexes,
    (value) => `${value.tableName}.${value.name}`,
    optional.indexes,
    undefined,
    inert.get('managed index'),
  );

  const policies = await client.query<{
    cmd: string;
    permissive: boolean;
    policyname: string;
    qual: string | null;
    roles: string[];
    tablename: string;
    with_check: string | null;
  }>(
    `SELECT relation.relname AS tablename,
            policy.polname AS policyname,
            policy.polpermissive AS permissive,
            ARRAY(
              SELECT role.rolname
                FROM unnest(policy.polroles) AS role_oid
                JOIN pg_roles AS role ON role.oid = role_oid
               ORDER BY role.rolname
            )::text[] AS roles,
            CASE policy.polcmd
              WHEN 'r' THEN 'SELECT'
              WHEN 'a' THEN 'INSERT'
              WHEN 'w' THEN 'UPDATE'
              WHEN 'd' THEN 'DELETE'
              ELSE 'ALL'
            END AS cmd,
            pg_get_expr(policy.polqual, policy.polrelid, true) AS qual,
            pg_get_expr(policy.polwithcheck, policy.polrelid, true) AS with_check
       FROM pg_policy AS policy
       JOIN pg_class AS relation ON relation.oid = policy.polrelid
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND NOT relation.relispartition
      ORDER BY relation.relname, policy.polname`,
  );
  const actualPolicies = policies.rows.map((policy) => ({
    command: policy.cmd,
    name: policy.policyname,
    permissive: policy.permissive,
    qual: normalizePolicyExpression(policy.qual),
    roles: policy.roles,
    tableName: policy.tablename,
    withCheck: normalizePolicyExpression(policy.with_check),
  }));
  const expectedPolicies = buildExpectedPolicies(expectedTables);
  compareCatalogCollection(
    drift,
    'managed policy',
    expectedPolicies,
    actualPolicies,
    (value) => `${value.tableName}.${value.name}`,
    undefined,
    undefined,
    inert.get('managed policy'),
  );
  for (const policy of actualPolicies) {
    if (!['SELECT', 'INSERT', 'UPDATE'].includes(policy.command)) {
      drift.push(`delete-capable policy ${policy.tableName}.${policy.name}`);
    }
  }

  const tableGrants = await client.query<{
    grantee: string;
    is_grantable: boolean;
    privilege_type: string;
    table_name: string;
  }>(
    `SELECT relation.relname AS table_name,
            COALESCE(grantee.rolname, 'PUBLIC') AS grantee,
            privilege.privilege_type,
            privilege.is_grantable
       FROM pg_class AS relation
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
       CROSS JOIN LATERAL aclexplode(
         COALESCE(relation.relacl, acldefault('r', relation.relowner))
       ) AS privilege
       LEFT JOIN pg_roles AS grantee ON grantee.oid = privilege.grantee
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relkind IN ('r','p')
        AND NOT relation.relispartition
      ORDER BY relation.relname, grantee, privilege.privilege_type`,
  );
  const actualTableGrants = tableGrants.rows.map((grant) => ({
    grantee: grant.grantee,
    isGrantable: grant.is_grantable,
    privilegeType: grant.privilege_type,
    tableName: grant.table_name,
  }));
  compareCatalogCollection(
    drift,
    'managed table grant',
    buildExpectedTableGrants(expectedTables),
    actualTableGrants,
    (value) => `${value.tableName}.${value.grantee}.${value.privilegeType}`,
    undefined,
    undefined,
    inert.get('managed table grant'),
  );
  for (const grant of actualTableGrants) {
    if (
      ['DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER'].includes(
        grant.privilegeType,
      )
    ) {
      drift.push(
        `destructive table privilege ${grant.privilegeType} on ${grant.tableName} to ${grant.grantee}`,
      );
    }
  }

  const columnGrants = await client.query<{
    column_name: string;
    grantee: string;
    is_grantable: boolean;
    privilege_type: string;
    table_name: string;
  }>(
    `SELECT relation.relname AS table_name,
            attribute.attname AS column_name,
            COALESCE(grantee.rolname, 'PUBLIC') AS grantee,
            privilege.privilege_type,
            privilege.is_grantable
       FROM pg_attribute AS attribute
       JOIN pg_class AS relation ON relation.oid = attribute.attrelid
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
       CROSS JOIN LATERAL aclexplode(attribute.attacl) AS privilege
       LEFT JOIN pg_roles AS grantee ON grantee.oid = privilege.grantee
      WHERE namespace.nspname = 'north_star_module'
        AND relation.relkind IN ('r','p')
        AND NOT relation.relispartition
        AND attribute.attnum > 0 AND NOT attribute.attisdropped
      ORDER BY relation.relname, attribute.attname, grantee,
               privilege.privilege_type`,
  );
  const actualColumnGrants = columnGrants.rows.map((grant) => ({
    columnName: grant.column_name,
    grantee: grant.grantee,
    isGrantable: grant.is_grantable,
    privilegeType: grant.privilege_type,
    tableName: grant.table_name,
  }));
  compareCatalogCollection(
    drift,
    'managed column grant',
    buildExpectedColumnGrants(expectedTables, expectedRelations),
    actualColumnGrants,
    (value) =>
      `${value.tableName}.${value.columnName}.${value.grantee}.${value.privilegeType}`,
    undefined,
    undefined,
    inert.get('managed column grant'),
  );

  const functions = await client.query<{
    arguments: string;
    configuration: string[] | null;
    kind: string;
    language: string;
    name: string;
    owner: string;
    parallel_safety: string;
    result_type: string;
    security_definer: boolean;
    strict: boolean;
    volatility: string;
  }>(
    `SELECT routine.proname AS name,
            pg_get_function_identity_arguments(routine.oid) AS arguments,
            routine.prokind AS kind,
            pg_get_userbyid(routine.proowner) AS owner,
            language.lanname AS language,
            pg_get_function_result(routine.oid) AS result_type,
            routine.provolatile AS volatility,
            routine.proisstrict AS strict,
            routine.prosecdef AS security_definer,
            routine.proparallel AS parallel_safety,
            routine.proconfig AS configuration
       FROM pg_proc AS routine
       JOIN pg_namespace AS namespace ON namespace.oid = routine.pronamespace
       JOIN pg_language AS language ON language.oid = routine.prolang
      WHERE namespace.nspname = 'north_star_module'
      ORDER BY routine.proname, arguments`,
  );
  compareCatalogCollection(
    drift,
    'managed function',
    buildExpectedFunctions(expectedTables),
    functions.rows,
    (value) => `${value.name}(${value.arguments})`,
    undefined,
    undefined,
    inert.get('managed function'),
  );

  const functionGrants = await client.query<{
    arguments: string;
    grantee: string;
    is_grantable: boolean;
    name: string;
    privilege_type: string;
  }>(
    `SELECT routine.proname AS name,
            pg_get_function_identity_arguments(routine.oid) AS arguments,
            COALESCE(grantee.rolname, 'PUBLIC') AS grantee,
            privilege.privilege_type,
            privilege.is_grantable
       FROM pg_proc AS routine
       JOIN pg_namespace AS namespace ON namespace.oid = routine.pronamespace
       CROSS JOIN LATERAL aclexplode(
         COALESCE(routine.proacl, acldefault('f', routine.proowner))
       ) AS privilege
       LEFT JOIN pg_roles AS grantee ON grantee.oid = privilege.grantee
      WHERE namespace.nspname = 'north_star_module'
      ORDER BY routine.proname, arguments, grantee, privilege.privilege_type`,
  );
  compareCatalogCollection(
    drift,
    'managed function grant',
    buildExpectedFunctionGrants(expectedTables),
    functionGrants.rows,
    (value) =>
      `${value.name}(${value.arguments}).${value.grantee}.${value.privilege_type}`,
    undefined,
    undefined,
    inert.get('managed function grant'),
  );

  const triggers = await client.query<{
    definition: string;
    name: string;
    table_name: string;
    enabled: string;
  }>(
    `SELECT relation.relname AS table_name,
            trigger_record.tgname AS name,
            trigger_record.tgenabled AS enabled,
            pg_get_triggerdef(trigger_record.oid, true) AS definition
       FROM pg_trigger AS trigger_record
       JOIN pg_class AS relation ON relation.oid = trigger_record.tgrelid
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
        AND NOT relation.relispartition
        AND NOT trigger_record.tgisinternal
      ORDER BY relation.relname, trigger_record.tgname`,
  );
  const actualTriggers = triggers.rows.map((trigger) => ({
    definition: normalizeSqlExpressionRequired(trigger.definition),
    name: trigger.name,
    tableName: trigger.table_name,
  }));
  // Verified activation enrolls only declared hosted receipt tables. Enrollment
  // survives a pointer rollback while those drafts and settlements still exist.
  const fundedTables = registry.some(
    (object) =>
      object.schema_name === 'north_star_internal' &&
      object.object_name === 'card_guard_registry',
  )
    ? (
        await client.query<{ table_name: string }>(
          'SELECT north_star_internal.card_guard_tables() AS table_name',
        )
      ).rows
    : [];
  const expectedFundingGuards = fundedTables.map(({ table_name }) => ({
    tableName: table_name,
    name: 'card_funded_receipt',
    definition: normalizeSqlExpressionRequired(
      'CREATE TRIGGER card_funded_receipt BEFORE DELETE OR UPDATE ON north_star_module.' +
        table_name +
        ' FOR EACH ROW EXECUTE FUNCTION north_star_internal.card_guard_row()',
    ),
  }));
  for (const trigger of triggers.rows) {
    if (trigger.name === 'card_funded_receipt' && trigger.enabled !== 'O')
      drift.push('funded receipt guard disabled on ' + trigger.table_name);
  }
  // A search key a pending rebuild still grows (optional until its root's
  // go-live) builds its vocabulary log triggers with it: until then they may
  // be absent or the previous key's.
  const pendingVocabularyTriggers = new Set(
    [...expectedTables.values()].flatMap((entity) =>
      entity.searchKey &&
      optional.columns.has(
        `${entity.physicalTableName}.${entity.searchKey.physicalName}`,
      )
        ? searchVocabularyTriggers(entity, entity.searchKey).map(
            (trigger) => `${trigger.tableName}.${trigger.name}`,
          )
        : [],
    ),
  );
  // A vocabulary log trigger is built beside its key from the same segments,
  // so it is accepted exactly when built from segments the key itself would
  // be accepted with (searchKeySegmentResolver).
  const searchKeySegmentsFor = searchKeySegmentResolver(roots, neverLive);
  const vocabularyTriggerAccepted = (
    key: string,
    actual: { definition: string; name: string; tableName: string },
  ): boolean => {
    if (pendingVocabularyTriggers.has(key)) return true;
    if (!actual.name.startsWith(SEARCH_VOCABULARY_TRIGGER_PREFIX)) return false;
    const entity = expectedTables.get(actual.tableName);
    if (!entity?.searchKey) return false;
    const segments = searchKeySegmentsFor(
      `${entity.physicalTableName}.${entity.searchKey.physicalName}`,
      actual.definition,
    );
    return (
      segments !== undefined &&
      searchVocabularyTriggers(entity, { ...entity.searchKey, segments }).some(
        (trigger) =>
          trigger.name === actual.name &&
          normalizeSqlExpressionRequired(trigger.definition) ===
            actual.definition,
      )
    );
  };
  compareCatalogCollection(
    drift,
    'managed trigger',
    [...buildExpectedTriggers(expectedTables), ...expectedFundingGuards],
    actualTriggers,
    (value) => `${value.tableName}.${value.name}`,
    pendingVocabularyTriggers,
    vocabularyTriggerAccepted,
    inert.get('managed trigger'),
  );

  const rules = await client.query<{
    definition: string;
    name: string;
    table_name: string;
  }>(
    `SELECT relation.relname AS table_name,
            rule.rulename AS name,
            pg_get_ruledef(rule.oid, true) AS definition
       FROM pg_rewrite AS rule
       JOIN pg_class AS relation ON relation.oid = rule.ev_class
       JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
      WHERE namespace.nspname = 'north_star_module'
      ORDER BY relation.relname, rule.rulename`,
  );
  compareCatalogCollection(
    drift,
    'managed rule',
    [],
    rules.rows,
    (value) => `${value.table_name}.${value.name}`,
  );
  for (const rule of rules.rows) {
    drift.push(`delete-capable rule seam ${rule.table_name}.${rule.name}`);
  }

  const types = await client.query<{
    kind: string;
    name: string;
    owner: string;
  }>(
    `SELECT type_record.typname AS name,
            type_record.typtype AS kind,
            pg_get_userbyid(type_record.typowner) AS owner
       FROM pg_type AS type_record
       JOIN pg_namespace AS namespace ON namespace.oid = type_record.typnamespace
       LEFT JOIN pg_class AS relation ON relation.oid = type_record.typrelid
      WHERE namespace.nspname = 'north_star_module'
        AND type_record.typelem = 0
        AND (type_record.typrelid = 0 OR relation.relkind = 'c')
      ORDER BY type_record.typname`,
  );
  compareCatalogCollection(
    drift,
    'managed standalone type',
    [],
    types.rows,
    (value) => value.name,
  );

  const digest = new Uint8Array(
    createHash('sha256')
      .update('northstar.module-storage-live-catalog/v1')
      .update('\0')
      .update(
        canonicalize({
          columns: columns.rows,
          columnGrants: actualColumnGrants,
          constraints: actualConstraints,
          functions: functions.rows,
          indexes: actualIndexes,
          partitionBounds: partitionBounds.rows,
          relations: relations.rows,
          registry,
          drift,
          policies: actualPolicies,
          rules: rules.rows,
          schema,
          schemaGrants: schemaGrants.rows,
          tableGrants: actualTableGrants,
          triggers: actualTriggers,
          types: types.rows,
        }),
      )
      .digest(),
  );
  const left = retired.unreadableObjects && {
    ...retired.unreadableObjects,
    failedAttemptObjects: retired.failedAttemptObjects ?? new Set<string>(),
  };
  if (left) {
    for (let index = drift.length - 1; index >= 0; index -= 1)
      if (leftByUnreadablePlan(drift[index]!, left)) drift.splice(index, 1);
  }
  // Round 2 (review section 3): one a failed go-live altered, not only one it
  // added, is refused with the same plain sentence.
  const leftKind = ['surplus', 'altered'].find((kind) =>
    drift.some((entry) => entry.startsWith(`${kind} `)),
  );
  if ((retired.unreadable?.length ?? 0) > 0 && leftKind !== undefined) {
    drift.push(
      `${leftKind} objects may be left by ${retired.unreadable!.join('; ')}`,
    );
  }
  return Object.freeze({ digest, drift: Object.freeze(drift.toSorted()) });
}

/**
 * STORAGE-RETIRE-1 (ADR-0011, amended). Preparing a change commits its inert
 * DDL with the generation row; the materializer never drops it. A generation
 * that then never goes live (refused, abandoned, lapsed, its worker killed)
 * leaves those objects behind. They are accounted, never removed, and only
 * from the retired generation's own stored, digest-bound plan:
 *
 * - retired: state PREPARED or EXPIRED (so no attempt ever ran: only the
 *   plan's preApprovalInert elements can have been applied), its target is no
 *   accounted root of its scope, and no generation for the same target ever
 *   entered an attempt (so none of it was ever live);
 * - its target is loaded through the same verified reader as every live root,
 *   and its manifest root must equal the root the generation recorded;
 * - an inert object is optional (absent is fine) and, when present, must equal
 *   the shape that plan gives it, merged with the accounted roots exactly as
 *   two live roots merge (so a relaxed column or a widened enum check that the
 *   plan applied to a live table is the merged shape, nothing looser);
 * - where the plan conflicts with an accounted root (the same name with
 *   another shape), the accounted root wins; the plan explains only names no
 *   accounted root claims, and a collision is reported as its own drift.
 *
 * STORAGE-ON-1: a plan that did enter an attempt and never switched (failed, or
 * still able to try again) explains, the same way, the plain and generated
 * columns it added, its indexes that are not unique (`plainIndexes`) and those
 * of its rules that stand only on columns no live design names
 * (`rulesOnUnnamedColumns`). Its rules on live columns and the
 * columns its backfill wrote stay unaccounted and refuse, by name. It is never
 * acted on.
 *
 * Nothing that no stored plan explains is accepted; the surplus check is not
 * turned off, and nothing is matched by name pattern.
 */
interface RetiredStorage {
  readonly drift: readonly string[];
  readonly targets: readonly StorageTargetPayloadV1[];
  /**
   * Review F1: the retired plans every generation of which is EXPIRED. Only
   * these are acted on (converged over, options treated as abandoned): an
   * EXPIRED generation can never enter an attempt (`loadGeneration`), while a
   * PREPARED one may be another company's design between staging and its
   * preparation row, which is still on its way to an approver. The others are
   * accepted as they are, never acted on.
   */
  readonly settled: readonly StorageTargetPayloadV1[];
  /**
   * BATCH-250C (review J3): tables a never-live generation that is not a
   * root names while it is IN_ATTEMPT, RECONCILING or READY_TO_SWAP, or that
   * entered an attempt and was then expired. Such a target may still swap
   * (an upgrade's preparation admits another approval) or has changed stored
   * tables inside its attempt, so nothing is converged over these tables and
   * no option they admit is abandoned.
   */
  readonly inFlightTables?: ReadonlySet<string>;
  /** the plans behind `inFlightTables` that could be read */
  readonly inFlight?: readonly StorageTargetPayloadV1[];
  /** Fix round 1 (review S4): one of those plans could not be read */
  readonly inFlightUnreadable?: boolean;
  /**
   * Fix round 2 (review D1): the exact physical names of what a release that
   * never went live (and is no root) applied inside an attempt other than a
   * generated column, and of every column its backfill wrote. No retired plan
   * explains one of these, whichever release names it: a plan that never
   * entered go-live cannot have added it. STORAGE-ON-1: the failed release's
   * own plan does, for a rule on columns no live design names and for an
   * index that is not unique.
   */
  readonly failedAttemptObjects?: ReadonlySet<string>;
  /** Fix round 2 (review D5): this company's columns among them that hold
   *  values a failed go-live's backfill wrote. */
  readonly backfilledColumns?: ReadonlySet<string>;
  /** ROLLBACK-DRIFT-1: plans that were live and no longer are. */
  readonly onceLive?: OnceLiveStorage;
  /** retired plans that could not be read; named only when something they
   *  may have left is unaccounted */
  readonly unreadable?: readonly string[];
  /**
   * Review F5: what the unreadable plans' own generations recorded as
   * APPLIED, by exact physical name: tables they created and the other
   * objects they added. A surplus object so named is theirs; it refuses
   * nothing but a change that names it (it is then expected and compared).
   */
  readonly unreadableObjects?: {
    readonly names: ReadonlySet<string>;
    readonly tables: ReadonlySet<string>;
  };
}

interface InertCatalogCollection {
  /** key -> canonical shapes a retired plan explains for that object */
  readonly accepted: ReadonlyMap<string, ReadonlySet<string>>;
  /** key -> canonical shapes a retired plan gives a name an accounted root
   *  claims with another shape */
  readonly conflicting: ReadonlyMap<string, ReadonlySet<string>>;
  /** the same, for a plan that was live and no longer is */
  readonly onceLiveConflicting: ReadonlyMap<string, ReadonlySet<string>>;
}

const INERT_STORAGE_CONFLICT_DRIFT = 'inert storage conflict';
const ONCE_LIVE_CONFLICT_DRIFT = 'rolled back storage conflict';

const RETIRED_GENERATION_STATES = ['PREPARED', 'EXPIRED'] as const;

/**
 * BATCH-250C (review item 7/8): every refused, lapsed or withdrawn storage
 * review stays an abandoned change for good, and each costs every storage
 * check about 9 ms under the one storage lock (warm; more after a restart),
 * besides the columns it leaves (PostgreSQL's 1600-column table limit). Past
 * this many, the process logs once so an operator plans a re-baseline
 * (ADR-0066) before the lock time is felt. No limit is enforced.
 */
export const ABANDONED_CHANGES_NOTICE_AT = 200;
let abandonedChangesNoticed = false;
function noticeAbandonedChanges(count: number): void {
  if (abandonedChangesNoticed || count <= ABANDONED_CHANGES_NOTICE_AT) return;
  abandonedChangesNoticed = true;
  console.warn('MODULE_STORAGE_ABANDONED_CHANGES_HIGH', {
    count,
    noticeAt: ABANDONED_CHANGES_NOTICE_AT,
    next: 'every storage check reads each abandoned change under the storage lock; plan a lineage re-baseline before the first tenant (ADR-0066), or an operator review of the leftovers after it',
  });
}

async function loadRetiredStorage(
  client: PoolClient,
  restoreContext: TrustedRequestContext,
  accountedReleaseIds: ReadonlySet<string>,
): Promise<RetiredStorage> {
  const generations = await client.query<{
    attempted: boolean;
    environment_id: string;
    generation_id: string;
    settled: boolean;
    target_manifest_root: Buffer;
    target_release_id: string;
    tenant_id: string;
  }>(
    `SELECT generation.tenant_id, generation.environment_id,
            generation.generation_id, generation.target_release_id,
            generation.target_manifest_root,
            NOT EXISTS (
              SELECT 1
                FROM north_star_internal.module_storage_generations AS other
               WHERE other.tenant_id = generation.tenant_id
                 AND other.environment_id = generation.environment_id
                 AND other.target_release_id = generation.target_release_id
                 AND other.state <> 'EXPIRED'
            ) AS settled,
            -- BATCH-250C (item 3): an in-attempt step other than a generated
            -- column (search key, folded column: additive, never refuses a
            -- write) may have tightened or rewritten a live table. Fix round
            -- 1 (review S1): decided per target release, since a plan is
            -- accounted per release; a sibling generation of the same release
            -- that never entered go-live does not account it.
            EXISTS (
              SELECT 1
                FROM north_star_internal.module_storage_generations AS attempt_generation
                JOIN north_star_internal.module_storage_element_applications AS step
                  ON step.tenant_id = attempt_generation.tenant_id
                 AND step.environment_id = attempt_generation.environment_id
                 AND step.generation_id = attempt_generation.generation_id
                JOIN north_star_internal.module_storage_elements AS element
                  ON element.element_id = step.element_id
               WHERE attempt_generation.tenant_id = generation.tenant_id
                 AND attempt_generation.environment_id = generation.environment_id
                 AND attempt_generation.target_release_id = generation.target_release_id
                 AND step.attempt_id IS NOT NULL
                 AND element.element_kind <> 'addColumn'
            ) AS attempted
       FROM north_star_internal.module_storage_generations AS generation
      WHERE generation.state = ANY($1::text[])
        AND EXISTS (
          SELECT 1
            FROM north_star_internal.module_storage_element_applications AS application
           WHERE application.tenant_id = generation.tenant_id
             AND application.environment_id = generation.environment_id
             AND application.generation_id = generation.generation_id
             AND application.application_state = 'APPLIED'
        )
        AND NOT EXISTS (
          SELECT 1
            FROM north_star_internal.module_storage_generations AS sibling
           WHERE sibling.tenant_id = generation.tenant_id
             AND sibling.environment_id = generation.environment_id
             AND sibling.target_release_id = generation.target_release_id
             AND NOT (sibling.state = ANY($1::text[]))
        )
      ORDER BY generation.tenant_id, generation.environment_id,
               generation.target_release_id, generation.generation_number`,
    [[...RETIRED_GENERATION_STATES]],
  );
  const drift: string[] = [];
  const unreadable: string[] = [];
  const unreadableTables = new Set<string>();
  const unreadableNames = new Set<string>();
  const targets: StorageTargetPayloadV1[] = [];
  const settled: StorageTargetPayloadV1[] = [];
  const inFlight: StorageTargetPayloadV1[] = [];
  const inFlightTables = new Set<string>();
  let inFlightUnreadable = false;
  let failedAttempts: FailedAttemptStorage;
  const byScope = new Map<string, typeof generations.rows>();
  for (const row of generations.rows) {
    if (accountedReleaseIds.has(row.target_release_id)) continue;
    const scope = `${row.tenant_id}/${row.environment_id}`;
    byScope.set(scope, [...(byScope.get(scope) ?? []), row]);
  }
  noticeAbandonedChanges(generations.rows.length);
  try {
    for (const rows of byScope.values()) {
      const { environment_id: environmentId, tenant_id: tenantId } = rows[0]!;
      await client.query(
        `SELECT set_config('north_star.tenant_id', $1, true),
                set_config('north_star.environment_id', $2, true)`,
        [tenantId, environmentId],
      );
      const roots = new Set(
        (
          await client.query<{ release_id: string }>(
            `SELECT release_id
               FROM north_star_internal.module_storage_read_kernel_live_roots($1, $2)`,
            [tenantId, environmentId],
          )
        ).rows.map((root) => root.release_id),
      );
      // Review L6: a target the activation history shows was ever swapped in
      // (or may have been) was live, whatever its generation's state says.
      const everActive = new Set(
        (
          await client.query<{ release_id: string }>(
            `SELECT release_id
               FROM north_star_internal.module_storage_read_ever_active_releases($1, $2)`,
            [tenantId, environmentId],
          )
        ).rows.map((release) => release.release_id),
      );
      // Fix round 1 (review S2): a backfill records no step row until it
      // finished, only its committed batches' checkpoint (scoped to this
      // company, so read here, after the scope is set). Any checkpoint of a
      // target release means that go-live wrote into live rows.
      const backfilled = new Set(
        (
          await client.query<{ release_id: string }>(
            `SELECT DISTINCT generation.target_release_id AS release_id
               FROM north_star_internal.module_storage_backfill_checkpoints AS checkpoint
               JOIN north_star_internal.module_storage_generations AS generation
                 ON generation.tenant_id = checkpoint.tenant_id
                AND generation.environment_id = checkpoint.environment_id
                AND generation.generation_id = checkpoint.generation_id
              WHERE checkpoint.tenant_id = $1
                AND checkpoint.environment_id = $2`,
            [tenantId, environmentId],
          )
        ).rows.map((release) => release.release_id),
      );
      const loaded = new Map<string, string>();
      const namedAttempts = new Set<string>();
      // Review F8: another company's generation is never named.
      const own =
        tenantId === restoreContext.tenantId &&
        environmentId === restoreContext.environmentId;
      for (const row of rows) {
        const named = own
          ? `retired generation ${row.generation_id}`
          : 'a retired generation of another company';
        if (roots.has(row.target_release_id)) continue;
        if (everActive.has(row.target_release_id)) continue;
        const recordedRoot = Buffer.from(row.target_manifest_root).toString(
          'hex',
        );
        if (row.attempted || backfilled.has(row.target_release_id)) {
          // BATCH-250C (item 3): the staff worker expires a review whose
          // go-live failed for good. A release one of whose generations ran a
          // step other than a generated column inside its attempt (a
          // tightening, a backfill or an index on a live table) explains
          // nothing: its leftovers stay unaccounted and it is named, once.
          if (!namedAttempts.has(row.target_release_id))
            unreadable.push(
              `${own ? `release ${row.target_release_id}` : 'a retired release of another company'}, which entered go-live and changed stored tables before it failed (an operator compares those tables with the design or, before the first tenant, re-baselines the lineage)`,
            );
          namedAttempts.add(row.target_release_id);
          if (
            !(await collectInFlight(
              client,
              tenantId,
              environmentId,
              row.target_release_id,
              recordedRoot,
              row.generation_id,
              inFlight,
              inFlightTables,
            ))
          )
            inFlightUnreadable = true;
          continue;
        }
        const seen = loaded.get(row.target_release_id);
        if (seen === recordedRoot) continue;
        let storage: VerifiedReleaseStorage;
        try {
          storage = await loadRetiredReleaseStorage(
            client,
            tenantId,
            environmentId,
            row.target_release_id,
            recordedRoot,
          );
        } catch (error) {
          // Review L2: a retired plan this code can no longer read (a renderer
          // or payload version bump, damaged bytes) explains nothing, so its
          // leftovers stay unaccounted and are reported as surplus, but it no
          // longer aborts every other scope's check.
          if (!(error instanceof ModuleStorageMaterializationError))
            throw error;
          unreadable.push(
            `${named}, whose plan cannot be read (${error.code}; an operator restores a reader for it or, before the first tenant, re-baselines the lineage)`,
          );
          const applied = await client.query<{
            kind: string;
            name: string;
          }>(
            `SELECT element.element_kind AS kind,
                    element.physical_object_name AS name
               FROM north_star_internal.module_storage_element_applications AS application
               JOIN north_star_internal.module_storage_elements AS element
                 ON element.element_id = application.element_id
              WHERE application.tenant_id = $1
                AND application.environment_id = $2
                AND application.generation_id = $3
                AND application.application_state = 'APPLIED'`,
            [tenantId, environmentId, row.generation_id],
          );
          for (const object of applied.rows) {
            if (object.kind === 'createTable')
              unreadableTables.add(object.name);
            else unreadableNames.add(object.name);
          }
          loaded.set(row.target_release_id, recordedRoot);
          continue;
        }
        if (storage.manifestRoot !== recordedRoot) {
          drift.push(`${named} does not match its stored plan`);
          continue;
        }
        if (seen === undefined) {
          targets.push(storage.target);
          if (row.settled) settled.push(storage.target);
        }
        loaded.set(row.target_release_id, recordedRoot);
      }
    }
    if (
      !(await loadInFlightTables(
        client,
        accountedReleaseIds,
        inFlight,
        inFlightTables,
      ))
    )
      inFlightUnreadable = true;
    failedAttempts = await loadFailedAttemptObjects(
      client,
      restoreContext,
      accountedReleaseIds,
    );
  } finally {
    retiredStorageCache.trim();
    await setMaterializerScope(client, restoreContext);
  }
  // Review M1 item 4: a generation that entered an attempt and then failed
  // may have applied in-attempt DDL (tightenings among it) to live tables, and
  // the materializer cannot read the attempt outcome that would prove it was
  // never live. Its leftovers stay unaccounted; they are named so the refusal
  // says what to do.
  const failed = await client.query<{ generation_id: string }>(
    `SELECT generation.generation_id
       FROM north_star_internal.module_storage_generations AS generation
      WHERE generation.state IN ('IN_ATTEMPT', 'RECONCILING')
        AND generation.tenant_id = $1 AND generation.environment_id = $2
        AND NOT (generation.target_release_id = ANY($3::uuid[]))
      ORDER BY generation.generation_number`,
    [
      restoreContext.tenantId,
      restoreContext.environmentId,
      [...accountedReleaseIds],
    ],
  );
  for (const row of failed.rows) {
    unreadable.push(
      `generation ${row.generation_id}, which entered go-live and did not finish (an operator retries that change's go-live or, before the first tenant, re-baselines the lineage)`,
    );
  }
  return {
    backfilledColumns: failedAttempts.backfilledColumns,
    drift,
    failedAttemptObjects: failedAttempts.objects,
    inFlight,
    inFlightTables,
    inFlightUnreadable,
    settled,
    targets,
    unreadable,
    unreadableObjects: { names: unreadableNames, tables: unreadableTables },
  };
}

/** ROLLBACK-DRIFT-1: the plans of releases that were live and no longer are. */
interface OnceLiveStorage {
  /** every physical name an accounted design had before this change */
  readonly liveNames: ReadonlySet<string>;
  readonly plans: readonly {
    /** the release in words; another company's is never named */
    readonly label: string;
    /** what its own go-live applied, by physical name */
    readonly names: ReadonlySet<string>;
    readonly target: StorageTargetPayloadV1;
  }[];
  /** releases whose plan cannot be read: they explain nothing */
  readonly unreadable: readonly {
    readonly label: string;
    readonly names: ReadonlySet<string>;
  }[];
}

/** Every table, column, index, check and foreign key name of these designs. */
function physicalNames(
  targets: readonly StorageTargetPayloadV1[],
): Set<string> {
  const names = new Set<string>();
  for (const target of targets) {
    for (const entity of target.entities) {
      names.add(entity.physicalTableName);
      for (const item of [
        ...entity.columns,
        ...(entity.foldedColumns ?? []),
        ...(entity.searchKey ? [entity.searchKey] : []),
        ...entity.indexes,
        ...(entity.abiFunctionChecks ?? []),
        ...(entity.checkConstraints ?? []),
        ...(entity.dateTimeCaptureChecks ?? []),
      ])
        names.add(item.physicalName);
    }
    for (const relation of target.relations) {
      names.add(relation.relationColumn.physicalName);
      names.add(relation.foreignKey.physicalName);
    }
  }
  return names;
}

/**
 * ROLLBACK-DRIFT-1: every company's releases that were live, no longer are and
 * are no accounted root (after "Roll back the latest change", for one). Their
 * storage stays: nothing is dropped. With `known`, only releases whose go-live
 * applied an object under a name not in it are read, so the many past go-lives
 * whose fields the live design still has cost one query and no plan; without
 * it, all are read. A plan must be the one its generation recorded.
 */
async function loadOnceLiveStorage(
  client: PoolClient,
  restoreContext: TrustedRequestContext,
  accountedReleaseIds: ReadonlySet<string>,
  liveNames: ReadonlySet<string>,
  known: ReadonlySet<string> | null = liveNames,
): Promise<OnceLiveStorage> {
  const generations = await client.query<{
    environment_id: string;
    names: string[];
    release_id: string;
    root: Buffer;
    tenant_id: string;
  }>(
    `SELECT generation.tenant_id, generation.environment_id,
            generation.target_release_id AS release_id,
            generation.target_manifest_root AS root,
            array_agg(DISTINCT element.physical_object_name) AS names
       FROM north_star_internal.module_storage_generations AS generation
       JOIN north_star_internal.module_storage_element_applications AS step
         ON step.tenant_id = generation.tenant_id
        AND step.environment_id = generation.environment_id
        AND step.generation_id = generation.generation_id
        AND step.application_state = 'APPLIED'
       JOIN north_star_internal.module_storage_elements AS element
         ON element.element_id = step.element_id
       LEFT JOIN unnest($1::text[]) AS known (name)
         ON known.name = element.physical_object_name
      GROUP BY 1, 2, 3, 4
     HAVING $1::text[] IS NULL OR bool_or(known.name IS NULL)
      ORDER BY 1, 2, 3, 4`,
    [known === null ? null : [...known]],
  );
  const plans: OnceLiveStorage['plans'][number][] = [];
  const unreadable: OnceLiveStorage['unreadable'][number][] = [];
  const byScope = new Map<string, typeof generations.rows>();
  for (const row of generations.rows) {
    if (accountedReleaseIds.has(row.release_id)) continue;
    const scope = `${row.tenant_id}/${row.environment_id}`;
    byScope.set(scope, [...(byScope.get(scope) ?? []), row]);
  }
  try {
    for (const rows of byScope.values()) {
      const { environment_id: environmentId, tenant_id: tenantId } = rows[0]!;
      await setMaterializerScope(client, { environmentId, tenantId });
      const { rows: past } = await client.query<{ release_id: string }>(
        `SELECT release_id
           FROM north_star_internal.module_storage_read_ever_active_releases($1, $2)
         EXCEPT
         SELECT release_id
           FROM north_star_internal.module_storage_read_kernel_live_roots($1, $2)`,
        [tenantId, environmentId],
      );
      const pastReleases = new Set(past.map((release) => release.release_id));
      const own =
        tenantId === restoreContext.tenantId &&
        environmentId === restoreContext.environmentId;
      for (const row of rows) {
        if (!pastReleases.has(row.release_id)) continue;
        const label = own
          ? `release ${row.release_id}, which was live before`
          : 'a release of another company that was live before';
        const names = new Set(row.names);
        const recordedRoot = Buffer.from(row.root).toString('hex');
        try {
          const storage = await loadRetiredReleaseStorage(
            client,
            tenantId,
            environmentId,
            row.release_id,
            recordedRoot,
          );
          if (storage.manifestRoot === recordedRoot) {
            plans.push({ label, names, target: storage.target });
            continue;
          }
        } catch (error) {
          if (!(error instanceof ModuleStorageMaterializationError))
            throw error;
        }
        unreadable.push({
          label: `${label} and whose plan cannot be read`,
          names,
        });
      }
    }
  } finally {
    retiredStorageCache.trim();
    await setMaterializerScope(client, restoreContext);
  }
  return { liveNames, plans, unreadable };
}

/**
 * The catalog check beside what releases that were live left. First only the
 * ones that left a name no accounted design has; when something is still
 * unexplained (a rolled back design made a live field searchable: no new
 * name), all of them. What stays unexplained names the releases that touched it.
 */
async function verifyCatalogWithHistory(
  client: PoolClient,
  context: TrustedRequestContext,
  roots: readonly AccountedRoot[],
  retired: RetiredStorage,
  accountedReleaseIds: ReadonlySet<string>,
  liveNames: ReadonlySet<string> = physicalNames(
    roots.map((root) => root.target),
  ),
): Promise<CatalogVerification> {
  let verification: CatalogVerification | undefined;
  let onceLive: OnceLiveStorage | undefined;
  for (const known of [liveNames, null]) {
    const loaded = await loadOnceLiveStorage(
      client,
      context,
      accountedReleaseIds,
      liveNames,
      known,
    );
    if (onceLive && loaded.plans.length === onceLive.plans.length) break;
    onceLive = loaded;
    verification = await verifyCatalogOnClient(client, roots, {
      ...retired,
      onceLive,
    });
    if (verification.drift.length === 0) return verification;
  }
  const changed = verification!.drift.filter((entry) =>
    /^(?:surplus|altered) /u.test(entry),
  );
  const left = [...onceLive!.plans, ...onceLive!.unreadable].filter(
    ({ names }) =>
      changed.some((entry) =>
        [...names].some((name) =>
          // A live table's own name is no trace of the release that made it.
          entry.includes(liveNames.has(name) ? `.${name}` : name),
        ),
      ),
  );
  if (left.length === 0) return verification!;
  return Object.freeze({
    digest: verification!.digest,
    drift: Object.freeze(
      [
        ...verification!.drift,
        `changed objects may be left by ${[...new Set(left.map(({ label }) => label))].join('; ')}`,
      ].toSorted(),
    ),
  });
}

interface FailedAttemptStorage {
  readonly backfilledColumns: ReadonlySet<string>;
  readonly objects: ReadonlySet<string>;
}

/**
 * Fix round 2 (review D1, D5): what every company's never-live, non-root
 * releases changed inside an attempt, by exact physical name (a name is the
 * digest of a field's ID, so it is the same object in every draft and every
 * company). Decided by object, not by release: another release that names the
 * same field must not explain what a failed go-live left on a live table.
 */
async function loadFailedAttemptObjects(
  client: PoolClient,
  restoreContext: TrustedRequestContext,
  accountedReleaseIds: ReadonlySet<string>,
): Promise<FailedAttemptStorage> {
  const objects = new Set<string>();
  const backfilledColumns = new Set<string>();
  const applied = await client.query<{
    environment_id: string;
    name: string;
    release_id: string;
    tenant_id: string;
  }>(
    `SELECT DISTINCT generation.tenant_id, generation.environment_id,
            generation.target_release_id AS release_id,
            element.physical_object_name AS name
       FROM north_star_internal.module_storage_element_applications AS step
       JOIN north_star_internal.module_storage_elements AS element
         ON element.element_id = step.element_id
       JOIN north_star_internal.module_storage_generations AS generation
         ON generation.tenant_id = step.tenant_id
        AND generation.environment_id = step.environment_id
        AND generation.generation_id = step.generation_id
      WHERE step.attempt_id IS NOT NULL
        AND element.element_kind <> 'addColumn'`,
  );
  const scopes = await client.query<{
    environment_id: string;
    tenant_id: string;
  }>(
    `SELECT DISTINCT tenant_id, environment_id
       FROM north_star_internal.module_storage_generations`,
  );
  for (const {
    environment_id: environmentId,
    tenant_id: tenantId,
  } of scopes.rows) {
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [tenantId, environmentId],
    );
    // The checkpoints are scoped to the company, so read once it is set.
    const written = await client.query<{ name: string; release_id: string }>(
      `SELECT DISTINCT generation.target_release_id AS release_id,
              element.physical_object_name AS name
         FROM north_star_internal.module_storage_backfill_checkpoints AS checkpoint
         JOIN north_star_internal.module_storage_elements AS element
           ON element.element_id = checkpoint.element_id
         JOIN north_star_internal.module_storage_generations AS generation
           ON generation.tenant_id = checkpoint.tenant_id
          AND generation.environment_id = checkpoint.environment_id
          AND generation.generation_id = checkpoint.generation_id
        WHERE checkpoint.tenant_id = $1 AND checkpoint.environment_id = $2`,
      [tenantId, environmentId],
    );
    const steps = applied.rows.filter(
      (row) =>
        row.tenant_id === tenantId && row.environment_id === environmentId,
    );
    if (steps.length === 0 && written.rows.length === 0) continue;
    const live = new Set(
      (
        await client.query<{ release_id: string }>(
          `SELECT release_id
             FROM north_star_internal.module_storage_read_kernel_live_roots($1, $2)
           UNION
           SELECT release_id
             FROM north_star_internal.module_storage_read_ever_active_releases($1, $2)`,
          [tenantId, environmentId],
        )
      ).rows.map((release) => release.release_id),
    );
    const failed = (row: { release_id: string }) =>
      !live.has(row.release_id) && !accountedReleaseIds.has(row.release_id);
    for (const row of steps.filter(failed)) objects.add(row.name);
    for (const row of written.rows.filter(failed)) {
      objects.add(row.name);
      if (
        tenantId === restoreContext.tenantId &&
        environmentId === restoreContext.environmentId
      )
        backfilledColumns.add(row.name);
    }
  }
  return { backfilledColumns, objects };
}

/**
 * Fix round 2 (review D5): a backfill that a failed go-live committed wrote
 * its default into this company's records. A later design with the same field
 * would show those values as if a person had entered them, so it is refused
 * unless the live release already has the column.
 */
function assertNoFailedBackfillReused(
  source: StorageTargetPayloadV1,
  target: StorageTargetPayloadV1,
  backfilledColumns: ReadonlySet<string> = new Set(),
): void {
  if (backfilledColumns.size === 0) return;
  const columns = (payload: StorageTargetPayloadV1) =>
    payload.entities.flatMap((entity) =>
      entity.columns.map((column) => column.physicalName),
    );
  const live = new Set(columns(source));
  const reused = columns(target).filter(
    (name) => backfilledColumns.has(name) && !live.has(name),
  );
  if (reused.length > 0)
    throw failure(
      'INERT_STORAGE_CONFLICT',
      `a change that failed during its go-live already wrote its default value into this field's records. Another label does not help: until an operator has cleared that column, no storage change of any kind can be prepared (${reused.join(', ')})`,
    );
}

/**
 * BATCH-250C (review J3): every company's never-live generation that is not
 * a root and is IN_ATTEMPT, RECONCILING or READY_TO_SWAP. A failed upgrade's
 * target can be approved again and resume the same generation (one that is
 * READY_TO_SWAP only under the approval that finished it), so its tables must
 * not be
 * converged over by a third design. Another company's generation is never
 * named; only its tables are used.
 */
async function loadInFlightTables(
  client: PoolClient,
  accountedReleaseIds: ReadonlySet<string>,
  inFlight: StorageTargetPayloadV1[],
  inFlightTables: Set<string>,
): Promise<boolean> {
  let readable = true;
  const rows = await client.query<{
    environment_id: string;
    generation_id: string;
    target_manifest_root: Buffer;
    target_release_id: string;
    tenant_id: string;
  }>(
    `SELECT generation.tenant_id, generation.environment_id,
            generation.generation_id, generation.target_release_id,
            generation.target_manifest_root
       FROM north_star_internal.module_storage_generations AS generation
      WHERE generation.state IN ('IN_ATTEMPT', 'RECONCILING', 'READY_TO_SWAP')
      ORDER BY generation.tenant_id, generation.environment_id,
               generation.generation_number`,
  );
  const byScope = new Map<string, typeof rows.rows>();
  for (const row of rows.rows) {
    if (accountedReleaseIds.has(row.target_release_id)) continue;
    const scope = `${row.tenant_id}/${row.environment_id}`;
    byScope.set(scope, [...(byScope.get(scope) ?? []), row]);
  }
  for (const scoped of byScope.values()) {
    const { environment_id: environmentId, tenant_id: tenantId } = scoped[0]!;
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [tenantId, environmentId],
    );
    const settledAway = new Set(
      (
        await client.query<{ release_id: string }>(
          `SELECT release_id
             FROM north_star_internal.module_storage_read_kernel_live_roots($1, $2)
           UNION
           SELECT release_id
             FROM north_star_internal.module_storage_read_ever_active_releases($1, $2)`,
          [tenantId, environmentId],
        )
      ).rows.map((release) => release.release_id),
    );
    for (const row of scoped) {
      if (settledAway.has(row.target_release_id)) continue;
      if (
        !(await collectInFlight(
          client,
          tenantId,
          environmentId,
          row.target_release_id,
          Buffer.from(row.target_manifest_root).toString('hex'),
          row.generation_id,
          inFlight,
          inFlightTables,
        ))
      )
        readable = false;
    }
  }
  return readable;
}

/** One in-flight plan's tables; an unreadable plan gives the tables its own
 *  generation recorded as created. True when the plan was read. */
async function collectInFlight(
  client: PoolClient,
  tenantId: string,
  environmentId: string,
  releaseId: string,
  recordedRoot: string,
  generationId: string,
  inFlight: StorageTargetPayloadV1[],
  inFlightTables: Set<string>,
): Promise<boolean> {
  try {
    const storage = await loadRetiredReleaseStorage(
      client,
      tenantId,
      environmentId,
      releaseId,
      recordedRoot,
    );
    if (storage.manifestRoot === recordedRoot) {
      if (!inFlight.includes(storage.target)) inFlight.push(storage.target);
      for (const entity of storage.target.entities)
        inFlightTables.add(entity.physicalTableName);
      return true;
    }
  } catch (error) {
    if (!(error instanceof ModuleStorageMaterializationError)) throw error;
  }
  const created = await client.query<{ name: string }>(
    `SELECT element.physical_object_name AS name
       FROM north_star_internal.module_storage_element_applications AS application
       JOIN north_star_internal.module_storage_elements AS element
         ON element.element_id = application.element_id
      WHERE application.tenant_id = $1
        AND application.environment_id = $2
        AND application.generation_id = $3
        AND element.element_kind = 'createTable'`,
    [tenantId, environmentId, generationId],
  );
  for (const table of created.rows) inFlightTables.add(table.name);
  return false;
}

/** The object's own name in a `table.name` catalog key. */
function lastSegment(key: string): string {
  return key.slice(key.lastIndexOf('.') + 1);
}

/** Review F5: a surplus entry for an object an unreadable plan's own
 *  generation recorded, by exact physical name. */
function leftByUnreadablePlan(
  entry: string,
  left: NonNullable<RetiredStorage['unreadableObjects']> & {
    readonly failedAttemptObjects: ReadonlySet<string>;
  },
): boolean {
  if (!entry.startsWith('surplus ')) return false;
  // Fix round 2 (review D1): never what a failed go-live left on that table.
  if (left.failedAttemptObjects.has(lastSegment(entry))) return false;
  for (const table of left.tables)
    if (entry.endsWith(` ${table}`) || entry.includes(` ${table}.`))
      return true;
  for (const name of left.names)
    if (entry.endsWith(`.${name}`) || entry.endsWith(` ${name}`)) return true;
  return false;
}

/**
 * STORAGE-RETIRE-2 (review M2): a retired plan is read once per process. The
 * key is the scope, the release and the manifest root the generation
 * recorded; an entry is stored only after the reader verified every artifact
 * and found exactly that root. The release tree is content-addressed under
 * that root, so the cached plan is the plan the root names: a generation whose
 * recorded root changes misses the cache and is read (and refused) again.
 */
const RETIRED_STORAGE_CACHE_LIMIT = 512;

/**
 * Review F4: least recently used, with a bound on its entries. A hit moves
 * its entry to the newest end; nothing is evicted while one check walks the
 * retired plans (they are walked in one stable order, so evicting mid-walk
 * would miss on every lookup once there are more plans than the bound); the
 * check trims the oldest entries back to the bound when it ends.
 */
export class RetiredPlanCache<V> {
  readonly #entries = new Map<string, V>();
  constructor(readonly limit: number) {}
  get size(): number {
    return this.#entries.size;
  }
  get(key: string): V | undefined {
    const value = this.#entries.get(key);
    if (value !== undefined) {
      this.#entries.delete(key);
      this.#entries.set(key, value);
    }
    return value;
  }
  set(key: string, value: V): void {
    this.#entries.delete(key);
    this.#entries.set(key, value);
  }
  trim(): void {
    for (const key of this.#entries.keys()) {
      if (this.#entries.size <= this.limit) return;
      this.#entries.delete(key);
    }
  }
  clear(): void {
    this.#entries.clear();
  }
}

const retiredStorageCache = new RetiredPlanCache<VerifiedReleaseStorage>(
  RETIRED_STORAGE_CACHE_LIMIT,
);

/** The retired-plan cache as a restarted process has it (empty). The cost
 *  test measures the first, uncached check with it. */
export function clearRetiredStorageCache(): void {
  retiredStorageCache.clear();
}

/** Entries held and the bound (review F4). */
export function retiredStorageCacheSize(): {
  readonly entries: number;
  readonly limit: number;
} {
  return {
    entries: retiredStorageCache.size,
    limit: retiredStorageCache.limit,
  };
}

async function loadRetiredReleaseStorage(
  client: PoolClient,
  tenantId: string,
  environmentId: string,
  releaseId: string,
  recordedRoot: string,
): Promise<VerifiedReleaseStorage> {
  const key = `${tenantId}/${environmentId}/${releaseId}/${recordedRoot}`;
  const cached = retiredStorageCache.get(key);
  if (cached) return cached;
  const storage = await loadVerifiedReleaseStorage(
    client,
    tenantId,
    environmentId,
    releaseId,
  );
  if (storage.manifestRoot === recordedRoot)
    retiredStorageCache.set(key, storage);
  return storage;
}

/** Canonical form of an entity, computed once per object (retired plans are
 *  cached objects, so across checks too). */
const canonicalEntities = new WeakMap<StorageEntityTarget, string>();
function canonicalEntity(entity: StorageEntityTarget): string {
  let value = canonicalEntities.get(entity);
  if (value === undefined) {
    value = canonicalize(entity);
    canonicalEntities.set(entity, value);
  }
  return value;
}

function isLiveSetShapeConflict(error: unknown): boolean {
  return (
    error instanceof ModuleStorageMaterializationError &&
    (error.code === 'LIVE_SET_SHAPE_CONFLICT' ||
      error.code === 'ENTITY_TARGET_MISSING')
  );
}

/** The expected collections a table and relation set gives, keyed exactly as
 *  verifyCatalogOnClient compares them. */
function expectedCatalogCollections(
  tables: ReadonlyMap<string, StorageEntityTarget>,
  relations: ReadonlyMap<string, StorageRelationTarget>,
): Map<string, Map<string, string>> {
  const keyed = <T>(
    values: readonly T[],
    keyOf: (value: T) => string,
  ): Map<string, string> =>
    new Map(values.map((value) => [keyOf(value), canonicalize(value)]));
  const tableKey = (value: { name: string; tableName: string }) =>
    `${value.tableName}.${value.name}`;
  return new Map<string, Map<string, string>>([
    [
      'managed relation',
      keyed(buildExpectedManagedRelations(tables), (value) => value.name),
    ],
    [
      'managed partition bound',
      keyed(
        buildExpectedPartitionBounds(tables),
        (value) => value.partitionName,
      ),
    ],
    [
      'managed column',
      keyed(buildExpectedColumns(tables, relations), tableKey),
    ],
    [
      'managed constraint',
      keyed(buildExpectedConstraints(tables, relations), tableKey),
    ],
    ['managed index', keyed(buildExpectedIndexes(tables), tableKey)],
    ['managed policy', keyed(buildExpectedPolicies(tables), tableKey)],
    [
      'managed table grant',
      keyed(
        buildExpectedTableGrants(tables),
        (value) => `${value.tableName}.${value.grantee}.${value.privilegeType}`,
      ),
    ],
    [
      'managed column grant',
      keyed(
        buildExpectedColumnGrants(tables, relations),
        (value) =>
          `${value.tableName}.${value.columnName}.${value.grantee}.${value.privilegeType}`,
      ),
    ],
    [
      'managed function',
      keyed(
        buildExpectedFunctions(tables),
        (value) => `${value.name}(${value.arguments})`,
      ),
    ],
    [
      'managed function grant',
      keyed(
        buildExpectedFunctionGrants(tables),
        (value) =>
          `${value.name}(${value.arguments}).${value.grantee}.${value.privilege_type}`,
      ),
    ],
    ['managed trigger', keyed(buildExpectedTriggers(tables), tableKey)],
  ]);
}

function buildInertCatalog(
  accounted: readonly StorageTargetPayloadV1[],
  accountedTables: ReadonlyMap<string, StorageEntityTarget>,
  accountedRelations: ReadonlyMap<string, StorageRelationTarget>,
  retired: readonly StorageTargetPayloadV1[],
  drift: string[],
  settled: readonly StorageTargetPayloadV1[] = [],
  inFlightTables: ReadonlySet<string> = new Set(),
  failedAttemptObjects: ReadonlySet<string> = new Set(),
  leftBehind: readonly StorageTargetPayloadV1[] = [],
  onceLive?: OnceLiveStorage,
): Map<string, InertCatalogCollection> {
  const accepted = new Map<string, Map<string, Set<string>>>();
  const conflicting = new Map<string, Map<string, Set<string>>>();
  const onceLiveConflicting = new Map<string, Map<string, Set<string>>>();
  const past = onceLive?.plans.map((plan) => plan.target) ?? [];
  if (retired.length + leftBehind.length + past.length === 0) return new Map();
  const live = expectedCatalogCollections(accountedTables, accountedRelations);
  const liveColumns = live.get('managed column') ?? new Map<string, string>();
  /** the current plan's own leftovers that can refuse no live write */
  let harmless: ReadonlySet<string> = new Set();
  /** ROLLBACK-DRIFT-1: the current plan was live and no longer is */
  let wasLive = false;
  const add = (
    into: Map<string, Map<string, Set<string>>>,
    label: string,
    key: string,
    shape: string,
  ) => {
    if (wasLive && into === accepted) {
      if (
        !onceLiveMayExplain(label, key, shape, live, harmless, accountedTables)
      )
        return;
    } else if (
      wasLive &&
      // A live design's own object is never "another label": it is refused as
      // changed (`altered`), and named.
      onceLive?.liveNames.has(lastSegment(key))
    )
      return;
    // Fix round 2 (review D1): what a failed go-live left is explained by no
    // retired plan. A name an accounted root claims is compared with that root
    // as before. STORAGE-ON-1: the failed go-live's own plan explains it while
    // no live design names a column it is on.
    if (
      into === accepted &&
      failedAttemptObjects.has(lastSegment(key)) &&
      !harmless.has(key) &&
      !live.get(label)?.has(key)
    )
      return;
    const named = wasLive && into === conflicting ? onceLiveConflicting : into;
    const byKey = named.get(label) ?? new Map<string, Set<string>>();
    named.set(label, byKey);
    const shapes = byKey.get(key) ?? new Set<string>();
    byKey.set(key, shapes);
    shapes.add(shape);
  };
  const refusedPlans = new Set(retired);
  for (const target of [...retired, ...leftBehind, ...past]) {
    wasLive = past.includes(target);
    harmless = refusedPlans.has(target)
      ? new Set()
      : new Set([
          ...rulesOnUnnamedColumns(target, liveColumns),
          ...plainIndexes(target),
        ]);
    // Merged table by table, as live roots merge; a table the plan gives a
    // shape that conflicts with an accounted root keeps the accounted shape.
    const tables = new Map(accountedTables);
    const conflicted = new Map<string, StorageEntityTarget>();
    for (const entity of target.entities) {
      const prior = tables.get(entity.physicalTableName);
      if (!prior) {
        tables.set(entity.physicalTableName, entity);
        continue;
      }
      // The plan's unchanged tables merge to the accounted entity itself.
      if (canonicalEntity(prior) === canonicalEntity(entity)) continue;
      try {
        tables.set(
          entity.physicalTableName,
          mergeCompatibleEntity(prior, entity),
        );
      } catch (error) {
        if (!isLiveSetShapeConflict(error)) throw error;
        conflicted.set(entity.physicalTableName, entity);
      }
    }
    let relations: Map<string, StorageRelationTarget>;
    try {
      relations = mergeExpectedRelations([...accounted, target]);
    } catch (error) {
      if (!isLiveSetShapeConflict(error)) throw error;
      relations = new Map(accountedRelations);
    }
    try {
      for (const [label, items] of retiredPlanAdditions(
        accountedTables,
        accountedRelations,
        tables,
        relations,
      )) {
        for (const [key, shape] of items) add(accepted, label, key, shape);
      }
    } catch (error) {
      if (!isLiveSetShapeConflict(error)) throw error;
      // A failed go-live's plan that cannot be placed explains nothing: what it
      // left stays unaccounted and is named.
      if (refusedPlans.has(target))
        drift.push(
          `retired storage plan cannot be accounted: ${(error as Error).message}`,
        );
      continue;
    }
    if (conflicted.size === 0) continue;
    // The conflicting tables as the plan alone shapes them: a name no
    // accounted root claims is explained; a claimed name is a collision.
    const alone = new Map(tables);
    for (const [name, entity] of conflicted) alone.set(name, entity);
    let planned: Map<string, Map<string, string>>;
    try {
      planned = expectedCatalogCollections(alone, relations);
    } catch (error) {
      if (!isLiveSetShapeConflict(error)) throw error;
      continue;
    }
    for (const [label, items] of planned) {
      for (const [key, shape] of items) {
        const claimed = live.get(label)?.get(key);
        if (claimed === undefined) add(accepted, label, key, shape);
        else if (claimed !== shape) add(conflicting, label, key, shape);
      }
    }
  }
  // A column only retired plans name (no accounted root claims it) is
  // read and written by nothing live; convergence makes a required one
  // optional so the application's writes are not refused. That relaxed shape
  // is the plan's shape with the NOT NULL dropped, and nothing else. Review
  // F1/F7: only on a table convergence may touch, one that settled plans
  // (every generation EXPIRED) name and no other retired plan names.
  const convergible = settledOnlyTables(retired, settled);
  for (const table of inFlightTables) convergible.delete(table);
  const claimedColumns = live.get('managed column') ?? new Map();
  const acceptedColumns = accepted.get('managed column');
  for (const [key, shapes] of acceptedColumns ?? []) {
    if (claimedColumns.has(key)) continue;
    if (!convergible.has(key.slice(0, key.indexOf('.')))) continue;
    for (const shape of [...shapes]) {
      const column = JSON.parse(shape) as { nullable: boolean };
      if (!column.nullable)
        shapes.add(canonicalize({ ...column, nullable: true }));
    }
  }
  const labels = new Set([
    ...accepted.keys(),
    ...conflicting.keys(),
    ...onceLiveConflicting.keys(),
  ]);
  return new Map(
    [...labels].map((label) => [
      label,
      {
        accepted: accepted.get(label) ?? new Map(),
        conflicting: conflicting.get(label) ?? new Map(),
        onceLiveConflicting: onceLiveConflicting.get(label) ?? new Map(),
      },
    ]),
  );
}

/**
 * ROLLBACK-DRIFT-1: what a plan that was live and no longer is may explain. It
 * ran its whole go-live, so, unlike a plan that never did, it may have
 * tightened a live table; and people wrote records with it, so nothing it left
 * is converged over or dropped. Of a live design's own objects it explains one
 * thing: a required column it made optional (binding a rate plan does), which
 * refuses no live write. Otherwise only an object no accounted design names:
 * - on a table no accounted design names: every object of the plan's own shape
 *   (nothing live reads or writes that table);
 * - on a live table: a column every live write may leave empty (optional, or
 *   generated) with its grants, and the indexes and rules that admit an empty
 *   value (`harmless`).
 * A required column, any other rule, policy or trigger on a live table, and
 * every other change to a live design's own object stay unexplained.
 */
function onceLiveMayExplain(
  label: string,
  key: string,
  shape: string,
  live: ReadonlyMap<string, ReadonlyMap<string, string>>,
  harmless: ReadonlySet<string>,
  liveTables: ReadonlyMap<string, StorageEntityTarget>,
): boolean {
  const claimed = live.get(label)?.get(key);
  if (claimed !== undefined)
    return (
      label === 'managed column' &&
      shape ===
        canonicalize({
          ...(JSON.parse(claimed) as Record<string, string | null>),
          nullable: true,
        })
    );
  switch (label) {
    // A whole table, its partitions and the functions of its rules.
    case 'managed relation':
    case 'managed partition bound':
    case 'managed function':
    case 'managed function grant':
      return true;
    default:
  }
  const [table, column] = key.split('.');
  if (!liveTables.has(table!)) return true;
  switch (label) {
    case 'managed column': {
      const { generatedKind, nullable } = JSON.parse(shape) as {
        generatedKind: string;
        nullable: boolean;
      };
      return nullable || generatedKind !== '';
    }
    case 'managed column grant':
      return !live.get('managed column')?.has(`${table!}.${column!}`);
    case 'managed constraint':
    case 'managed index':
      return harmless.has(key);
    default:
      return false;
  }
}

/**
 * STORAGE-ON-1: the checks, foreign keys and indexes of a plan (`table.name`)
 * that refuse no live write because of a column no live design names. Every
 * live write leaves such a column empty, and each kind listed here admits an
 * empty value: a choice check and a capture check compare it, a foreign key
 * with an empty column is not followed, a unique index never finds two rows
 * equal when one of its columns is empty (so one such column is enough: a field
 * unique within its parent also stands on the live parent link). Any other kind
 * is not listed. A folded column counts as the column it is made from.
 */
function rulesOnUnnamedColumns(
  plan: StorageTargetPayloadV1,
  liveColumns: { has(key: string): boolean },
): Set<string> {
  const result = new Set<string>();
  const tables = new Map(plan.entities.map((item) => [item.entityId, item]));
  for (const entity of plan.entities) {
    const table = entity.physicalTableName;
    const source = new Map(
      (entity.foldedColumns ?? []).map((column) => [
        column.physicalName,
        column.sourceColumn,
      ]),
    );
    const own = new Set(entity.columns.map((column) => column.physicalName));
    for (const relation of plan.relations)
      if (relation.sourceEntityId === entity.entityId)
        own.add(relation.relationColumn.physicalName);
    /** a field's column no live design names: every live write leaves it empty */
    const unnamed = (name: string) =>
      [source.get(name) ?? name].every(
        (column) => own.has(column) && !liveColumns.has(`${table}.${column}`),
      );
    for (const check of entity.checkConstraints ?? [])
      if (
        check.checkKind === 'enumDomain' &&
        unnamed(
          requiredStorageColumn(entity, check.canonicalFieldId).physicalName,
        )
      )
        result.add(`${table}.${check.physicalName}`);
    for (const check of entity.dateTimeCaptureChecks ?? [])
      if (dateTimeCaptureColumns(check).every(unnamed))
        result.add(`${table}.${check.physicalName}`);
    for (const index of entity.indexes)
      if (index.columnNames.some(unnamed))
        result.add(`${table}.${index.physicalName}`);
  }
  for (const relation of plan.relations) {
    const entity = tables.get(relation.sourceEntityId);
    const column = relation.relationColumn.physicalName;
    if (!entity || !relation.foreignKey.sourceColumns.includes(column))
      continue;
    const table = entity.physicalTableName;
    if (!liveColumns.has(`${table}.${column}`))
      result.add(`${table}.${relation.foreignKey.physicalName}`);
  }
  return result;
}

/**
 * The indexes of a plan (`table.name`) that enforce nothing: a date-time
 * field's window, a report's, a search's. They refuse no write on any column,
 * so a failed go-live may leave one over a live column too (its shape is still
 * compared). A date-time or report index always ends in the record ID.
 */
function plainIndexes(plan: StorageTargetPayloadV1): string[] {
  return plan.entities.flatMap((entity) =>
    entity.indexes
      .filter((index) => !isUniqueStorageIndex(index))
      .map((index) => `${entity.physicalTableName}.${index.physicalName}`),
  );
}

/** The drift entries of a preparation that are rules of these plans (a failed
 *  go-live's, which must be `among` what it applied, or a rolled back
 *  design's) on a column only this design names: it declares other rules. */
function rulesOnlyThisDesignNames(
  drift: readonly string[],
  plans: readonly StorageTargetPayloadV1[],
  among: ReadonlySet<string> | null,
  liveBefore: readonly StorageTargetPayloadV1[],
): string[] {
  if (plans.length === 0 || among?.size === 0) return [];
  const liveColumns = new Set(
    buildExpectedColumns(
      mergeExpectedTables(liveBefore),
      mergeExpectedRelations(liveBefore),
    ).map((column) => `${column.tableName}.${column.name}`),
  );
  const rules = new Set(
    plans.flatMap((plan) => [...rulesOnUnnamedColumns(plan, liveColumns)]),
  );
  return drift.filter((entry) => {
    const key =
      /^(?:surplus|altered) managed (?:constraint|index) ([^\s:]+)/u.exec(
        entry,
      )?.[1];
    return (
      key !== undefined &&
      (among?.has(lastSegment(key)) ?? true) &&
      rules.has(key)
    );
  });
}

/** ROLLBACK-DRIFT-1: the drift entries of a preparation that are this design
 *  giving another shape to a name only a rolled back design stored: the name
 *  itself, a rule on its column, or anything of its table. */
function reusesOnceLive(
  drift: readonly string[],
  onceLive: OnceLiveStorage,
  liveBefore: readonly StorageTargetPayloadV1[],
): string[] {
  const rules = rulesOnlyThisDesignNames(
    drift,
    onceLive.plans.map((plan) => plan.target),
    null,
    liveBefore,
  );
  return drift.filter((entry) => {
    if (entry.startsWith(ONCE_LIVE_CONFLICT_DRIFT) || rules.includes(entry))
      return true;
    const table =
      /^(?:surplus|altered|missing) managed [a-z ]+ ([^\s.:]+)/u.exec(
        entry,
      )?.[1];
    return (
      table !== undefined &&
      !onceLive.liveNames.has(table) &&
      onceLive.plans.some(({ names }) => names.has(table))
    );
  });
}

type StorageRelationTarget = StorageTargetPayloadV1['relations'][number];

/** Review F1: tables some settled retired plan names and no unsettled one
 *  does; only these may be converged or have a leftover column relaxed. */
function settledOnlyTables(
  retired: readonly StorageTargetPayloadV1[],
  settled: readonly StorageTargetPayloadV1[],
): Set<string> {
  const settledPlans = new Set(settled);
  const result = new Set<string>();
  for (const plan of settled)
    for (const entity of plan.entities) result.add(entity.physicalTableName);
  for (const plan of retired) {
    if (settledPlans.has(plan)) continue;
    for (const entity of plan.entities) result.delete(entity.physicalTableName);
  }
  return result;
}

/**
 * STORAGE-RETIRE-2 (review M2): what one retired plan adds to the accepted
 * catalog, computed only over the tables it changes. The full computation
 * (every expected object of the whole merged schema, once per retired plan)
 * made each check cost (abandoned changes) x (all managed objects).
 *
 * A table's expected objects depend only on its own entity, the relations
 * that start or end at it, and the engine tables a few builders look up (the
 * legal-entity master and the posted-stock pair).
 * So the plan's additions are the objects of the merged subset (changed
 * tables, their relation neighbours and those engine tables) that the same
 * subset without the plan does not already expect with the same shape. That
 * is exactly the difference the full computation contributed: an unchanged
 * table yields the same objects either way. Any doubt (a builder refusing the
 * subset) falls back to the full computation, so nothing is accepted that the
 * full computation would not accept.
 */
function retiredPlanAdditions(
  accountedTables: ReadonlyMap<string, StorageEntityTarget>,
  accountedRelations: ReadonlyMap<string, StorageRelationTarget>,
  mergedTables: ReadonlyMap<string, StorageEntityTarget>,
  mergedRelations: ReadonlyMap<string, StorageRelationTarget>,
): Map<string, Map<string, string>> {
  const entityTable = new Map(
    [...mergedTables.values()].map((entity) => [
      entity.entityId,
      entity.physicalTableName,
    ]),
  );
  const touched = new Set<string>();
  for (const [name, entity] of mergedTables) {
    const prior = accountedTables.get(name);
    if (!prior || canonicalEntity(prior) !== canonicalEntity(entity))
      touched.add(name);
  }
  for (const [key, relation] of mergedRelations) {
    const prior = accountedRelations.get(key);
    if (prior && canonicalize(prior) === canonicalize(relation)) continue;
    for (const id of [relation.sourceEntityId, relation.targetEntityId]) {
      const table = entityTable.get(id);
      if (table) touched.add(table);
    }
  }
  if (touched.size === 0) return new Map();
  const subset = new Set(touched);
  for (const relation of mergedRelations.values()) {
    const ends = [relation.sourceEntityId, relation.targetEntityId].map((id) =>
      entityTable.get(id),
    );
    if (ends.some((table) => table !== undefined && touched.has(table))) {
      for (const table of ends) if (table) subset.add(table);
    }
  }
  // The engine tables a builder looks up for a table in the subset: the
  // legal-entity master (company-owned and period-lock tables) and the
  // posted-stock pair (either member). A builder missing one refuses, and the
  // full computation runs instead.
  const inSubset = () =>
    [...subset].flatMap((name) => mergedTables.get(name) ?? []);
  const stockPair = (entity: StorageEntityTarget) =>
    isPostedStockBalanceEntity(entity) ||
    entity.entityId.endsWith(':entity.inventory_movement');
  if (inSubset().some(stockPair)) {
    for (const entity of mergedTables.values())
      if (stockPair(entity)) subset.add(entity.physicalTableName);
  }
  if (
    inSubset().some(
      (entity) =>
        entity.legalEntity || entity.periodLock || entity.legalEntityMaster,
    )
  ) {
    for (const entity of mergedTables.values())
      if (entity.legalEntityMaster) subset.add(entity.physicalTableName);
  }
  const pick = (
    tables: ReadonlyMap<string, StorageEntityTarget>,
    relations: ReadonlyMap<string, StorageRelationTarget>,
  ): {
    relations: Map<string, StorageRelationTarget>;
    tables: Map<string, StorageEntityTarget>;
  } => {
    const ids = new Set(
      [...subset]
        .map((name) => tables.get(name)?.entityId)
        .filter((id): id is string => id !== undefined),
    );
    return {
      relations: new Map(
        [...relations].filter(
          ([, relation]) =>
            ids.has(relation.sourceEntityId) &&
            ids.has(relation.targetEntityId),
        ),
      ),
      tables: new Map([...tables].filter(([name]) => subset.has(name))),
    };
  };
  let plan: Map<string, Map<string, string>>;
  let without: Map<string, Map<string, string>>;
  try {
    const merged = pick(mergedTables, mergedRelations);
    const prior = pick(accountedTables, accountedRelations);
    plan = expectedCatalogCollections(merged.tables, merged.relations);
    without = expectedCatalogCollections(prior.tables, prior.relations);
  } catch (error) {
    if (isLiveSetShapeConflict(error)) throw error;
    return expectedCatalogCollections(mergedTables, mergedRelations);
  }
  const result = new Map<string, Map<string, string>>();
  for (const [label, items] of plan) {
    const known = without.get(label);
    const added = new Map(
      [...items].filter(([key, shape]) => known?.get(key) !== shape),
    );
    if (added.size > 0) result.set(label, added);
  }
  return result;
}

interface ExpectedColumnShape {
  collation: string | null;
  defaultExpression: string | null;
  generatedKind: string;
  identityKind: string;
  name: string;
  nullable: boolean;
  postgresqlType: string;
  tableName: string;
}

interface ExpectedConstraintShape {
  columns: string[];
  deferred: boolean;
  deferrable: boolean;
  definition: string | null;
  deleteAction: string;
  name: string;
  referencedColumns: string[] | null;
  referencedSchema: string | null;
  referencedTable: string | null;
  tableName: string;
  type: string;
  updateAction: string;
  validated: boolean;
}

interface ExpectedIndexShape {
  columns: string[];
  constraintName: string | null;
  definition: string;
  name: string;
  owner: string;
  predicate: string | null;
  primary: boolean;
  ready: boolean;
  tableName: string;
  unique: boolean;
  valid: boolean;
}

async function loadObjectOwnershipRegistry(
  client: PoolClient,
): Promise<
  Array<{ object_kind: string; object_name: string; schema_name: string }>
> {
  const result = await client.query<{
    object_kind: string;
    object_name: string;
    schema_name: string;
  }>(
    `WITH btree_gist_members AS MATERIALIZED (
       SELECT d.classid, d.objid FROM pg_catalog.pg_depend d
       JOIN pg_catalog.pg_extension x ON x.oid=d.refobjid
       WHERE d.refclassid='pg_catalog.pg_extension'::regclass AND d.deptype='e'
         AND d.objsubid=0 AND x.extname='btree_gist'
     ), registry AS (
       SELECT namespace.nspname AS schema_name,
              relation.relname AS object_name,
              CASE relation.relkind
                WHEN 'r' THEN 'table'
                WHEN 'p' THEN 'partitioned_table'
                WHEN 'i' THEN 'index'
                WHEN 'I' THEN 'partitioned_index'
                WHEN 'S' THEN 'sequence'
                WHEN 'v' THEN 'view'
                WHEN 'm' THEN 'materialized_view'
                WHEN 'c' THEN 'composite_relation'
                WHEN 'f' THEN 'foreign_table'
                ELSE 'unknown:relation:' || relation.relkind::text
              END AS object_kind
         FROM pg_class AS relation
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname,
              relation.relname || '.' || attribute.attname,
              'column'
         FROM pg_attribute AS attribute
         JOIN pg_class AS relation ON relation.oid = attribute.attrelid
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
          AND relation.relkind IN ('r','p','v','m','f')
          AND attribute.attnum > 0 AND NOT attribute.attisdropped
       UNION ALL
       SELECT namespace.nspname,
              relation.relname || '.' || attribute.attname,
              'default'
         FROM pg_attrdef AS default_value
         JOIN pg_class AS relation ON relation.oid = default_value.adrelid
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
         JOIN pg_attribute AS attribute
           ON attribute.attrelid = relation.oid
          AND attribute.attnum = default_value.adnum
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname,
              relation.relname || '.' || constraint_record.conname,
              CASE constraint_record.contype
                WHEN 'c' THEN 'constraint:check'
                WHEN 'f' THEN 'constraint:foreign_key'
                WHEN 'n' THEN 'constraint:not_null'
                WHEN 'p' THEN 'constraint:primary_key'
                WHEN 'u' THEN 'constraint:unique'
                WHEN 'x' THEN 'constraint:exclusion'
                WHEN 't' THEN 'constraint:trigger'
                ELSE 'unknown:constraint:' || constraint_record.contype::text
              END
         FROM pg_constraint AS constraint_record
         JOIN pg_class AS relation ON relation.oid = constraint_record.conrelid
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname,
              relation.relname || '.' || policy.polname,
              'policy'
         FROM pg_policy AS policy
         JOIN pg_class AS relation ON relation.oid = policy.polrelid
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname,
              routine.proname || '(' || pg_get_function_identity_arguments(routine.oid) || ')',
              CASE routine.prokind
                WHEN 'f' THEN 'function'
                WHEN 'p' THEN 'procedure'
                ELSE 'unknown:routine:' || routine.prokind::text
              END
         FROM pg_proc AS routine
         JOIN pg_namespace AS namespace ON namespace.oid = routine.pronamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
          AND NOT EXISTS (SELECT FROM btree_gist_members m
            WHERE m.classid='pg_catalog.pg_proc'::regclass AND m.objid=routine.oid)
       UNION ALL
       SELECT namespace.nspname,
              relation.relname || '.' || trigger_record.tgname,
              'trigger'
         FROM pg_trigger AS trigger_record
         JOIN pg_class AS relation ON relation.oid = trigger_record.tgrelid
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
          AND NOT trigger_record.tgisinternal
       UNION ALL
       SELECT namespace.nspname,
              relation.relname || '.' || rule.rulename,
              'rule'
         FROM pg_rewrite AS rule
         JOIN pg_class AS relation ON relation.oid = rule.ev_class
         JOIN pg_namespace AS namespace ON namespace.oid = relation.relnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname,
              type_record.typname,
              'standalone_type'
         FROM pg_type AS type_record
         JOIN pg_namespace AS namespace ON namespace.oid = type_record.typnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
          AND type_record.typrelid = 0
          AND type_record.typelem = 0
          AND type_record.typtype IN ('c','d','e','m','r')
       UNION ALL
       SELECT namespace.nspname, collation_record.collname, 'unknown:collation'
         FROM pg_collation AS collation_record
         JOIN pg_namespace AS namespace ON namespace.oid = collation_record.collnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname, conversion_record.conname, 'unknown:conversion'
         FROM pg_conversion AS conversion_record
         JOIN pg_namespace AS namespace ON namespace.oid = conversion_record.connamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname,
              operator_record.oprname || '(' ||
                pg_get_userbyid(operator_record.oprowner) || ')',
              'unknown:operator'
         FROM pg_operator AS operator_record
         JOIN pg_namespace AS namespace ON namespace.oid = operator_record.oprnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
          AND NOT EXISTS (SELECT FROM btree_gist_members m
            WHERE m.classid='pg_catalog.pg_operator'::regclass AND m.objid=operator_record.oid)
       UNION ALL
       SELECT namespace.nspname, operator_class.opcname, 'unknown:operator_class'
         FROM pg_opclass AS operator_class
         JOIN pg_namespace AS namespace ON namespace.oid = operator_class.opcnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
          AND NOT EXISTS (SELECT FROM btree_gist_members m
            WHERE m.classid='pg_catalog.pg_opclass'::regclass AND m.objid=operator_class.oid)
       UNION ALL
       SELECT namespace.nspname, operator_family.opfname, 'unknown:operator_family'
         FROM pg_opfamily AS operator_family
         JOIN pg_namespace AS namespace ON namespace.oid = operator_family.opfnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
          AND NOT EXISTS (SELECT FROM btree_gist_members m
            WHERE m.classid='pg_catalog.pg_opfamily'::regclass AND m.objid=operator_family.oid)
       UNION ALL
       SELECT namespace.nspname, statistics_record.stxname, 'unknown:statistics'
         FROM pg_statistic_ext AS statistics_record
         JOIN pg_namespace AS namespace ON namespace.oid = statistics_record.stxnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname, configuration.cfgname,
              'unknown:text_search_configuration'
         FROM pg_ts_config AS configuration
         JOIN pg_namespace AS namespace ON namespace.oid = configuration.cfgnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname, dictionary.dictname,
              'unknown:text_search_dictionary'
         FROM pg_ts_dict AS dictionary
         JOIN pg_namespace AS namespace ON namespace.oid = dictionary.dictnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname, parser.prsname, 'unknown:text_search_parser'
         FROM pg_ts_parser AS parser
         JOIN pg_namespace AS namespace ON namespace.oid = parser.prsnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
       UNION ALL
       SELECT namespace.nspname, template.tmplname,
              'unknown:text_search_template'
         FROM pg_ts_template AS template
         JOIN pg_namespace AS namespace ON namespace.oid = template.tmplnamespace
        WHERE namespace.nspname !~ '^pg_'
          AND namespace.nspname <> 'information_schema'
     )
     SELECT schema_name, object_name, object_kind
       FROM registry
      ORDER BY schema_name, object_kind, object_name`,
  );
  return result.rows;
}

function compareCatalogCollection<T>(
  drift: string[],
  label: string,
  expected: readonly T[],
  actual: readonly T[],
  keyOf: (value: T) => string,
  allowedMissingKeys: ReadonlySet<string> = new Set(),
  acceptAltered: (key: string, actual: T) => boolean = () => false,
  inert?: InertCatalogCollection,
): void {
  const expectedByKey = uniqueCatalogMap(
    drift,
    `expected ${label}`,
    expected,
    keyOf,
  );
  const actualByKey = uniqueCatalogMap(drift, `actual ${label}`, actual, keyOf);
  for (const [key, expectedValue] of expectedByKey) {
    const actualValue = actualByKey.get(key);
    if (!actualValue) {
      if (!allowedMissingKeys.has(key)) {
        drift.push(`missing ${label} ${key}`);
      }
    } else if (
      canonicalize(expectedValue) !== canonicalize(actualValue) &&
      !acceptAltered(key, actualValue) &&
      !inert?.accepted.get(key)?.has(canonicalize(actualValue))
    ) {
      drift.push(
        inert?.conflicting.get(key)?.has(canonicalize(actualValue))
          ? `${INERT_STORAGE_CONFLICT_DRIFT} ${label} ${key}: a change that never went live left it as ${canonicalize(actualValue)}, expected ${canonicalize(expectedValue)}`
          : inert?.onceLiveConflicting.get(key)?.has(canonicalize(actualValue))
            ? `${ONCE_LIVE_CONFLICT_DRIFT} ${label} ${key}: a design that was live before left it as ${canonicalize(actualValue)}, expected ${canonicalize(expectedValue)}`
            : `altered ${label} ${key}: expected ${canonicalize(expectedValue)}, actual ${canonicalize(actualValue)}`,
      );
    }
  }
  for (const [key, actualValue] of actualByKey) {
    if (
      !expectedByKey.has(key) &&
      !inert?.accepted.get(key)?.has(canonicalize(actualValue))
    )
      drift.push(`surplus ${label} ${key}`);
  }
}

function uniqueCatalogMap<T>(
  drift: string[],
  label: string,
  values: readonly T[],
  keyOf: (value: T) => string,
): Map<string, T> {
  const result = new Map<string, T>();
  for (const value of values) {
    const key = keyOf(value);
    if (result.has(key)) drift.push(`multiply owned ${label} ${key}`);
    else result.set(key, value);
  }
  return result;
}

function mergeExpectedRelations(
  targets: readonly StorageTargetPayloadV1[],
): Map<string, StorageRelationTarget> {
  const result = new Map<string, StorageRelationTarget>();
  const physicalShape = (value: StorageRelationTarget) => {
    const { archiveBehavior: _archiveBehavior, ...shape } = value;
    void _archiveBehavior;
    return shape;
  };
  // Requiredness relaxation is the one shape difference two live roots may
  // legitimately hold at once. During PREPARE both the source and the target
  // root are accounted live against ONE physical column, and the widening DDL
  // has already run, so the column is nullable and the old root's `NOT NULL`
  // is no longer a claim it can enforce. Merging to the relaxed value is
  // therefore reading the physical truth rather than forgiving a conflict.
  //
  // The predicate is the COMPILER'S, imported rather than restated. A local
  // copy of this rule already drifted from the compiler's once: the copy here
  // was corrected to reject a differing `archiveBehavior` while the planner's
  // was not, so the compiler emitted a release that this function then refused
  // with `LIVE_SET_SHAPE_CONFLICT`. Two encodings of one rule is the defect;
  // one authority is the fix.
  const relaxes = relaxesRelationRequiredness;
  for (const relation of targets.flatMap((target) => target.relations)) {
    const key = relation.foreignKey.physicalName;
    const existing = result.get(key);
    const widening =
      existing !== undefined &&
      (relaxes(existing, relation) || relaxes(relation, existing));
    if (
      existing &&
      !widening &&
      (canonicalize(physicalShape(existing)) !==
        canonicalize(physicalShape(relation)) ||
        (Object.hasOwn(existing, 'archiveBehavior') &&
          Object.hasOwn(relation, 'archiveBehavior') &&
          existing.archiveBehavior !== relation.archiveBehavior))
    ) {
      throw failure(
        'LIVE_SET_SHAPE_CONFLICT',
        `conflicting live roots claim managed relation ${key}`,
      );
    }
    if (widening) {
      // Keep the relaxed member, and keep the `archiveBehavior` rule above:
      // a root that declares one outranks a legacy root that omits it.
      const optional = existing.relationColumn.nullable ? existing : relation;
      const declared = Object.hasOwn(relation, 'archiveBehavior')
        ? relation
        : existing;
      result.set(key, {
        ...optional,
        ...(Object.hasOwn(declared, 'archiveBehavior')
          ? { archiveBehavior: declared.archiveBehavior }
          : {}),
      });
      continue;
    }
    result.set(
      key,
      Object.hasOwn(relation, 'archiveBehavior') || !existing
        ? relation
        : existing,
    );
  }
  return result;
}

function buildExpectedManagedRelations(
  tables: ReadonlyMap<string, StorageEntityTarget>,
) {
  return [...tables.values()]
    .flatMap((entity) => [
      {
        forceRowLevelSecurity: true,
        isPartition: false,
        kind: entity.factStorage ? 'p' : 'r',
        name: entity.physicalTableName,
        owner: 'north_star_module_materializer',
        rowLevelSecurity: true,
      },
      ...(entity.factStorage
        ? [
            ...entity.factStorage.partitioning.partitions.map((partition) => ({
              forceRowLevelSecurity: false,
              isPartition: true,
              kind: 'r',
              name: partition.physicalTableName,
              owner: 'north_star_module_materializer',
              rowLevelSecurity: false,
            })),
            {
              forceRowLevelSecurity: true,
              isPartition: false,
              kind: 'r',
              name: entity.factStorage.companion.physicalTableName,
              owner: 'north_star_module_materializer',
              rowLevelSecurity: true,
            },
          ]
        : []),
    ])
    .toSorted((left, right) => left.name.localeCompare(right.name));
}

function buildExpectedPartitionBounds(
  tables: ReadonlyMap<string, StorageEntityTarget>,
) {
  return [...tables.values()]
    .flatMap((entity) =>
      (entity.factStorage?.partitioning.partitions ?? []).map((partition) => ({
        bound: normalizeSqlExpressionRequired(
          `FOR VALUES WITH (modulus ${String(partition.modulus)}, remainder ${String(partition.remainder)})`,
        ),
        parentName: entity.physicalTableName,
        partitionName: partition.physicalTableName,
      })),
    )
    .toSorted((left, right) =>
      left.partitionName.localeCompare(right.partitionName),
    );
}

function buildExpectedColumns(
  tables: ReadonlyMap<string, StorageEntityTarget>,
  relations: ReadonlyMap<string, StorageRelationTarget>,
): ExpectedColumnShape[] {
  const result = new Map<string, ExpectedColumnShape>();
  const entityById = new Map(
    [...tables.values()].map((entity) => [entity.entityId, entity]),
  );
  const add = (shape: ExpectedColumnShape) => {
    const key = `${shape.tableName}.${shape.name}`;
    const prior = result.get(key);
    if (prior && canonicalize(prior) !== canonicalize(shape)) {
      throw failure('LIVE_SET_SHAPE_CONFLICT', `conflicting column ${key}`);
    }
    result.set(key, shape);
  };
  for (const entity of tables.values()) {
    const base = (
      name: string,
      postgresqlType: string,
      nullable: boolean,
      defaultExpression: string | null = null,
    ) =>
      add({
        collation: null,
        defaultExpression,
        generatedKind: '',
        identityKind: '',
        name,
        nullable,
        postgresqlType: catalogType(postgresqlType),
        tableName: entity.physicalTableName,
      });
    base('tenant_id', 'uuid', false);
    base('environment_id', 'uuid', false);
    if (entity.legalEntity) {
      base(
        entity.legalEntity.column,
        entity.legalEntity.postgresqlType,
        entity.legalEntity.nullable,
      );
    }
    if (entity.factStorage) {
      base(
        entity.factStorage.businessPeriod.column,
        entity.factStorage.businessPeriod.postgresqlType,
        false,
      );
    }
    base(
      entity.recordIdentity.column,
      entity.recordIdentity.postgresqlType,
      false,
    );
    base(
      entity.optimisticRevision.column,
      entity.optimisticRevision.postgresqlType,
      false,
      normalizeSqlExpressionRequired(entity.optimisticRevision.initialValue),
    );
    base(entity.archive.archivedAtColumn, 'timestamp with time zone', true);
    for (const column of entity.columns) {
      base(
        column.physicalName,
        column.postgresqlType,
        column.nullable,
        expectedDefaultExpression(
          column.defaultSemantics,
          column.defaultValue,
          column.postgresqlType,
        ),
      );
    }
    for (const column of entity.foldedColumns ?? []) {
      const sourceColumn = entity.columns.find(
        (candidate) => candidate.physicalName === column.sourceColumn,
      );
      if (!sourceColumn) {
        throw failure(
          'CASE_FOLD_CONTRACT_MISSING',
          `stored folded column ${column.physicalName} lacks source ${column.sourceColumn}`,
        );
      }
      add({
        collation: column.collation,
        defaultExpression: normalizeSqlExpressionRequired(
          `north_star_module.${unicodeCaseFoldFunctionName}(${quoted(column.sourceColumn)}${sourceColumn.postgresqlType === 'text' ? '' : '::text'})`,
        ),
        generatedKind: 's',
        identityKind: '',
        name: column.physicalName,
        nullable: true,
        postgresqlType: column.postgresqlType,
        tableName: entity.physicalTableName,
      });
    }
    if (entity.searchKey) {
      add({
        collation: entity.searchKey.collation,
        defaultExpression: normalizeSearchKeyDeparse(
          searchKeyColumnSql(entity.searchKey),
        ),
        generatedKind: 's',
        identityKind: '',
        name: entity.searchKey.physicalName,
        nullable: true,
        postgresqlType: entity.searchKey.postgresqlType,
        tableName: entity.physicalTableName,
      });
    }
    for (const column of entity.derivedStateFields) {
      base(column.physicalName, column.postgresqlType, true);
    }
    if (entity.factStorage) {
      for (const column of entity.factStorage.companion.columns) {
        add({
          collation: null,
          defaultExpression: null,
          generatedKind: '',
          identityKind: '',
          name: column.name,
          nullable: false,
          postgresqlType: catalogType(column.postgresqlType),
          tableName: entity.factStorage.companion.physicalTableName,
        });
      }
    }
  }
  for (const relation of relations.values()) {
    if (relation.relationColumn.origin === 'field') continue;
    const entity = entityById.get(relation.sourceEntityId);
    if (!entity) {
      throw failure('ENTITY_TARGET_MISSING', relation.sourceEntityId);
    }
    add({
      collation: null,
      defaultExpression: null,
      generatedKind: '',
      identityKind: '',
      name: relation.relationColumn.physicalName,
      nullable: relation.relationColumn.nullable,
      postgresqlType: catalogType(relation.relationColumn.postgresqlType),
      tableName: entity.physicalTableName,
    });
  }
  return [...result.values()].toSorted((left, right) =>
    `${left.tableName}.${left.name}`.localeCompare(
      `${right.tableName}.${right.name}`,
    ),
  );
}

/** Every column the check expects of one record type's table, for whoever has
 * to know before a change is saved whether a table that is there is the same. */
export function expectedColumnsOf(
  target: StorageTargetPayloadV1,
  entityId: string,
): readonly ExpectedColumnShape[] {
  const entity = target.entities.find((one) => one.entityId === entityId);
  if (!entity) return [];
  return buildExpectedColumns(
    new Map([[entity.physicalTableName, entity]]),
    new Map(
      target.relations
        .filter((relation) => relation.sourceEntityId === entityId)
        .map((relation) => [relation.foreignKey.physicalName, relation]),
    ),
  ).filter((column) => column.tableName === entity.physicalTableName);
}

function buildExpectedConstraints(
  tables: ReadonlyMap<string, StorageEntityTarget>,
  relations: ReadonlyMap<string, StorageRelationTarget>,
): ExpectedConstraintShape[] {
  const entityById = new Map(
    [...tables.values()].map((entity) => [entity.entityId, entity]),
  );
  const legalEntityMaster = [...tables.values()].find(
    (entity) => entity.legalEntityMaster !== undefined,
  );
  const result: ExpectedConstraintShape[] = [...tables.values()].map(
    (entity) => ({
      columns: [...entity.primaryKey.columns],
      deferred: false,
      deferrable: false,
      definition: null,
      deleteAction: ' ',
      name: entity.primaryKey.physicalName,
      referencedColumns: null,
      referencedSchema: null,
      referencedTable: null,
      tableName: entity.physicalTableName,
      type: 'p',
      updateAction: ' ',
      validated: true,
    }),
  );
  for (const entity of tables.values()) {
    if (entity.legalEntity) {
      if (!legalEntityMaster) {
        throw failure('LEGAL_ENTITY_MASTER_TARGET_INVALID', entity.entityId);
      }
      result.push({
        columns: ['tenant_id', 'environment_id', entity.legalEntity.column],
        deferred: false,
        deferrable: false,
        definition: null,
        deleteAction: 'r',
        name: legalEntityForeignKeyName(entity),
        referencedColumns: ['tenant_id', 'environment_id', 'record_id'],
        referencedSchema: 'north_star_module',
        referencedTable: legalEntityMaster.physicalTableName,
        tableName: entity.physicalTableName,
        type: 'f',
        updateAction: 'r',
        validated: true,
      });
    }
    if (entity.factStorage) {
      result.push({
        columns: [...entity.factStorage.effectIdentityUnique.columns],
        deferred: false,
        deferrable: false,
        definition: null,
        deleteAction: ' ',
        name: entity.factStorage.effectIdentityUnique.physicalName,
        referencedColumns: null,
        referencedSchema: null,
        referencedTable: null,
        tableName: entity.physicalTableName,
        type: 'u',
        updateAction: ' ',
        validated: true,
      });
      result.push({
        columns: [
          entity.factStorage.businessPeriod.column,
          'tenant_id',
          entity.factStorage.businessPeriod.effectiveAtColumn,
        ],
        deferred: false,
        deferrable: false,
        definition: normalizeSqlExpressionRequired(
          `${entity.factStorage.businessPeriod.column} = north_star_internal.inventory_business_period(tenant_id, ${entity.factStorage.businessPeriod.effectiveAtColumn})`,
        ),
        deleteAction: ' ',
        name: entity.factStorage.businessPeriod.checkConstraintName,
        referencedColumns: null,
        referencedSchema: null,
        referencedTable: null,
        tableName: entity.physicalTableName,
        type: 'c',
        updateAction: ' ',
        validated: true,
      });
      result.push({
        columns: [],
        deferred: true,
        deferrable: true,
        definition: null,
        deleteAction: ' ',
        name: 'stock_movement_complete',
        referencedColumns: null,
        referencedSchema: null,
        referencedTable: null,
        tableName: entity.physicalTableName,
        type: 't',
        updateAction: ' ',
        validated: true,
      });
      const companion = entity.factStorage.companion;
      result.push(
        {
          columns: [...companion.primaryKey.columns],
          deferred: false,
          deferrable: false,
          definition: null,
          deleteAction: ' ',
          name: companion.primaryKey.physicalName,
          referencedColumns: null,
          referencedSchema: null,
          referencedTable: null,
          tableName: companion.physicalTableName,
          type: 'p',
          updateAction: ' ',
          validated: true,
        },
        {
          columns: [...companion.movementUnique.columns],
          deferred: false,
          deferrable: false,
          definition: null,
          deleteAction: ' ',
          name: companion.movementUnique.physicalName,
          referencedColumns: null,
          referencedSchema: null,
          referencedTable: null,
          tableName: companion.physicalTableName,
          type: 'u',
          updateAction: ' ',
          validated: true,
        },
        {
          columns: [...companion.movementForeignKey.sourceColumns],
          deferred: false,
          deferrable: false,
          definition: null,
          deleteAction: 'r',
          name: companion.movementForeignKey.physicalName,
          referencedColumns: [...companion.movementForeignKey.targetColumns],
          referencedSchema: 'north_star_module',
          referencedTable: entity.physicalTableName,
          tableName: companion.physicalTableName,
          type: 'f',
          updateAction: 'r',
          validated: true,
        },
      );
      for (const check of entity.factStorage.stockIdentityV1MemberChecks) {
        result.push({
          columns: [check.column],
          deferred: false,
          deferrable: false,
          definition: normalizeSqlExpressionRequired(
            `btrim(${check.column}::text) <> ${sqlTextLiteral('')} AND ${check.column}::text <> ${sqlTextLiteral(check.rejectedSentinel)}`,
          ),
          deleteAction: ' ',
          name: check.physicalName,
          referencedColumns: null,
          referencedSchema: null,
          referencedTable: null,
          tableName: entity.physicalTableName,
          type: 'c',
          updateAction: ' ',
          validated: true,
        });
      }
    }
    for (const check of entity.abiFunctionChecks ?? []) {
      result.push({
        columns: [
          'tenant_id',
          'environment_id',
          check.itemIdColumn,
          check.unitIdColumn,
        ],
        deferred: false,
        deferrable: false,
        definition: normalizeSqlExpressionRequired(
          `north_star_internal.inventory_base_unit_change_allowed(tenant_id, environment_id, ${check.itemIdColumn}, ${check.unitIdColumn}::text, ${sqlTextLiteral(`north_star_module.${check.movementTableName}`)}::regclass, ${sqlTextLiteral(check.movementItemIdColumn)}::name, ${sqlTextLiteral(check.movementUnitIdColumn)}::name, ${sqlTextLiteral(check.movementRecordedAtColumn)}::name, ${sqlTextLiteral(check.movementRecordIdColumn)}::name)`,
        ),
        deleteAction: ' ',
        name: check.physicalName,
        referencedColumns: null,
        referencedSchema: null,
        referencedTable: null,
        tableName: entity.physicalTableName,
        type: 'c',
        updateAction: ' ',
        validated: true,
      });
    }
  }
  for (const relation of relations.values()) {
    const source = entityById.get(relation.sourceEntityId);
    const target = entityById.get(relation.targetEntityId);
    if (!source || !target) {
      throw failure('ENTITY_TARGET_MISSING', relation.relationId);
    }
    result.push({
      columns: [...relation.foreignKey.sourceColumns],
      deferred: false,
      deferrable: false,
      definition: null,
      deleteAction: 'r',
      name: relation.foreignKey.physicalName,
      referencedColumns: [...relation.foreignKey.targetColumns],
      referencedSchema: 'north_star_module',
      referencedTable: target.physicalTableName,
      tableName: source.physicalTableName,
      type: 'f',
      updateAction: 'r',
      validated: true,
    });
  }
  for (const entity of tables.values()) {
    for (const check of entity.dateTimeCaptureChecks ?? []) {
      result.push({
        columns: dateTimeCaptureColumns(check),
        deferred: false,
        deferrable: false,
        definition: normalizeSqlExpressionRequired(
          dateTimeCaptureExpression(check),
        ),
        deleteAction: ' ',
        name: check.physicalName,
        referencedColumns: null,
        referencedSchema: null,
        referencedTable: null,
        tableName: entity.physicalTableName,
        type: 'c',
        updateAction: ' ',
        validated: false,
      });
    }
    for (const check of entity.checkConstraints ?? []) {
      result.push({
        columns: [
          requiredStorageColumn(entity, check.canonicalFieldId).physicalName,
        ],
        deferred: false,
        deferrable: false,
        definition: normalizeSqlExpressionRequired(
          enumCheckExpression(entity, check),
        ),
        deleteAction: ' ',
        name: check.physicalName,
        referencedColumns: null,
        referencedSchema: null,
        referencedTable: null,
        tableName: entity.physicalTableName,
        type: 'c',
        updateAction: ' ',
        validated: false,
      });
    }
  }
  return result.toSorted((left, right) =>
    `${left.tableName}.${left.name}`.localeCompare(
      `${right.tableName}.${right.name}`,
    ),
  );
}

function buildExpectedIndexes(
  tables: ReadonlyMap<string, StorageEntityTarget>,
): ExpectedIndexShape[] {
  const result: ExpectedIndexShape[] = [];
  for (const entity of tables.values()) {
    result.push({
      columns: [...entity.primaryKey.columns],
      constraintName: entity.primaryKey.physicalName,
      definition: expectedIndexDefinition(
        entity.physicalTableName,
        entity.primaryKey.physicalName,
        entity.primaryKey.columns,
        true,
        null,
        entity.factStorage !== undefined,
      ),
      name: entity.primaryKey.physicalName,
      owner: 'north_star_module_materializer',
      predicate: null,
      primary: true,
      ready: true,
      tableName: entity.physicalTableName,
      unique: true,
      valid: true,
    });
    if (entity.factStorage) {
      const effectUnique = entity.factStorage.effectIdentityUnique;
      result.push({
        columns: [...effectUnique.columns],
        constraintName: effectUnique.physicalName,
        definition: expectedIndexDefinition(
          entity.physicalTableName,
          effectUnique.physicalName,
          effectUnique.columns,
          true,
          null,
          true,
        ),
        name: effectUnique.physicalName,
        owner: 'north_star_module_materializer',
        predicate: null,
        primary: false,
        ready: true,
        tableName: entity.physicalTableName,
        unique: true,
        valid: true,
      });
      for (const constraint of [
        entity.factStorage.companion.primaryKey,
        entity.factStorage.companion.movementUnique,
      ]) {
        result.push({
          columns: [...constraint.columns],
          constraintName: constraint.physicalName,
          definition: expectedIndexDefinition(
            entity.factStorage.companion.physicalTableName,
            constraint.physicalName,
            constraint.columns,
            true,
          ),
          name: constraint.physicalName,
          owner: 'north_star_module_materializer',
          predicate: null,
          primary:
            constraint.physicalName ===
            entity.factStorage.companion.primaryKey.physicalName,
          ready: true,
          tableName: entity.factStorage.companion.physicalTableName,
          unique: true,
          valid: true,
        });
      }
    }
    for (const unique of entity.uniqueKeys) {
      const columns = uniqueKeyColumnExpressions(entity, unique);
      const predicate = uniqueKeyPredicateSql(entity, unique);
      result.push({
        columns: columns.map(normalizeSqlExpressionRequired),
        constraintName: null,
        definition: expectedIndexDefinition(
          entity.physicalTableName,
          unique.physicalName,
          columns,
          true,
          predicate,
          entity.factStorage !== undefined,
        ),
        name: unique.physicalName,
        owner: 'north_star_module_materializer',
        predicate: normalizeSqlExpressionRequired(predicate),
        primary: false,
        ready: true,
        tableName: entity.physicalTableName,
        unique: true,
        valid: true,
      });
    }
    for (const index of entity.indexes) {
      const columns = indexColumnExpressions(entity, index);
      const predicate = indexPredicateSql(entity, index);
      result.push({
        columns: columns.map(normalizeSqlExpressionRequired),
        constraintName: null,
        definition: expectedIndexDefinition(
          entity.physicalTableName,
          index.physicalName,
          columns,
          isUniqueStorageIndex(index),
          predicate,
          entity.factStorage !== undefined,
        ),
        name: index.physicalName,
        owner: 'north_star_module_materializer',
        predicate: normalizeSqlExpression(predicate),
        primary: false,
        ready: true,
        tableName: entity.physicalTableName,
        unique: isUniqueStorageIndex(index),
        valid: true,
      });
    }
  }
  return result.toSorted((left, right) =>
    `${left.tableName}.${left.name}`.localeCompare(
      `${right.tableName}.${right.name}`,
    ),
  );
}

function expectedIndexDefinition(
  tableName: string,
  indexName: string,
  columns: readonly string[],
  unique: boolean,
  predicate: string | null = null,
  only = false,
): string {
  return normalizeSqlExpressionRequired(
    `CREATE ${unique ? 'UNIQUE ' : ''}INDEX ${indexName}
       ON ${only ? 'ONLY ' : ''}north_star_module.${tableName} USING btree (${columns.join(', ')})${predicate ? ` WHERE ${predicate}` : ''}`,
  );
}

function indexColumnExpressions(
  entity: StorageEntityTarget,
  index: StorageEntityTarget['indexes'][number],
): string[] {
  if (index.indexKind !== 'caseInsensitiveUnique') {
    return index.columnNames.map(quoted);
  }
  const unique = entity.uniqueKeys.find(
    (candidate) =>
      candidate.columns.length === index.columnNames.length &&
      candidate.columns.every(
        (column, position) => column === index.columnNames[position],
      ),
  );
  if (!unique) {
    throw failure(
      'CASE_FOLD_CONTRACT_MISSING',
      `case-insensitive index ${index.physicalName} lacks its unicodeCaseFold unique contract`,
    );
  }
  return uniqueKeyColumnExpressions(entity, unique);
}

function uniqueKeyColumnExpressions(
  entity: StorageEntityTarget,
  unique: StorageEntityTarget['uniqueKeys'][number],
): string[] {
  if (
    unique.collation !== 'unicodeCaseInsensitive' ||
    unique.normalization !== 'unicodeCaseFold'
  ) {
    throw failure(
      'CASE_FOLD_CONTRACT_UNSUPPORTED',
      `unique key ${unique.physicalName} has an unsupported normalization contract`,
    );
  }
  const scopeColumns = new Set(
    entity.businessKeyScopeColumns ?? entity.scopeKeyColumns,
  );
  return unique.columns.map((column) =>
    scopeColumns.has(column as (typeof entity.scopeKeyColumns)[number])
      ? quoted(column)
      : foldedColumnExpression(entity, column),
  );
}

function uniqueKeyPredicateSql(
  entity: StorageEntityTarget,
  unique: StorageEntityTarget['uniqueKeys'][number],
): string {
  return archiveExcludingPredicateSql(entity, unique.predicate);
}

function indexPredicateSql(
  entity: StorageEntityTarget,
  index: StorageEntityTarget['indexes'][number],
): string | null {
  if (
    index.indexKind === 'caseInsensitiveUnique' ||
    index.indexKind === 'scopedUnique'
  ) {
    return archiveExcludingPredicateSql(entity, index.predicate);
  }
  if (index.indexKind === 'legalEntityDefaultUnique') {
    const master = entity.legalEntityMaster;
    const expected = master?.defaultUniqueIndex;
    if (
      !master ||
      !expected ||
      index.physicalName !== expected.physicalName ||
      index.predicate !== expected.predicate
    ) {
      throw failure(
        'LEGAL_ENTITY_DEFAULT_INDEX_INVALID',
        `legal-entity default index ${index.physicalName} does not match its pinned target`,
      );
    }
    return `${quoted(master.fieldColumns.isDefault)} IS TRUE AND ${quoted(entity.archive.archivedAtColumn)} IS NULL`;
  }
  if (index.predicate !== null && index.predicate !== undefined) {
    throw failure(
      'INDEX_PREDICATE_UNSUPPORTED',
      `non-unique index ${index.physicalName} declares an unsupported predicate`,
    );
  }
  return null;
}

function isUniqueStorageIndex(
  index: StorageEntityTarget['indexes'][number],
): boolean {
  return (
    index.indexKind === 'caseInsensitiveUnique' ||
    index.indexKind === 'scopedUnique' ||
    index.indexKind === 'legalEntityDefaultUnique' ||
    index.indexKind === 'periodLockScopeUnique'
  );
}

function archiveExcludingPredicateSql(
  entity: StorageEntityTarget,
  declaredPredicate: string | null | undefined,
): string {
  const expected = `${entity.archive.archivedAtColumn} IS NULL`;
  if (declaredPredicate !== undefined && declaredPredicate !== expected) {
    throw failure(
      'INDEX_PREDICATE_UNSUPPORTED',
      `unique index predicate must be ${expected}`,
    );
  }
  return `${quoted(entity.archive.archivedAtColumn)} IS NULL`;
}

function foldedColumnExpression(
  entity: StorageEntityTarget,
  sourceColumn: string,
): string {
  const foldedColumn = (entity.foldedColumns ?? []).find(
    (candidate) => candidate.sourceColumn === sourceColumn,
  );
  if (foldedColumn) return quoted(foldedColumn.physicalName);
  if (!Object.hasOwn(entity, 'foldedColumns')) {
    return unicodeCaseFoldSql(quoted(sourceColumn));
  }
  throw failure(
    'CASE_FOLD_CONTRACT_MISSING',
    `source column ${sourceColumn} lacks its stored folded companion`,
  );
}

function unicodeCaseFoldSql(valueExpression: string): string {
  return `north_star_module.${unicodeCaseFoldFunctionName}(${valueExpression}::text)`;
}

async function ensureUnicodeCaseFoldFunction(
  client: PoolClient,
): Promise<void> {
  const expectedSource = unicodeCaseFoldFunctionSource();
  const existing = await client.query<{ source: string }>(
    `SELECT routine.prosrc AS source
       FROM pg_proc AS routine
       JOIN pg_namespace AS namespace ON namespace.oid = routine.pronamespace
      WHERE namespace.nspname = 'north_star_module'
        AND routine.proname = $1
        AND pg_get_function_identity_arguments(routine.oid) = 'value text'`,
    [unicodeCaseFoldFunctionName],
  );
  if (existing.rows.length > 1) {
    throw failure(
      'CASE_FOLD_FUNCTION_IDENTITY_AMBIGUOUS',
      `${unicodeCaseFoldFunctionName}(value text) resolved to ${String(existing.rows.length)} catalog entries`,
    );
  }
  const source = existing.rows[0]?.source;
  if (source !== undefined) {
    if (source !== expectedSource) {
      throw failure(
        'CASE_FOLD_FUNCTION_DEFINITION_MISMATCH',
        `${unicodeCaseFoldFunctionName}(value text) exists with a different body; versioned fold functions are immutable`,
      );
    }
    return;
  }
  await client.query(
    `CREATE FUNCTION north_star_module.${unicodeCaseFoldFunctionName}(value text)
       RETURNS text
       LANGUAGE sql
       IMMUTABLE STRICT PARALLEL SAFE
       SET search_path = pg_catalog
       AS $case_fold$${expectedSource}$case_fold$;
     REVOKE ALL ON FUNCTION north_star_module.${unicodeCaseFoldFunctionName}(text) FROM PUBLIC;
     GRANT EXECUTE ON FUNCTION north_star_module.${unicodeCaseFoldFunctionName}(text)
       TO north_star_module_runtime`,
  );
}

/**
 * LIST-SEARCH: `nsm_search_key_v1` is created once and refused on a different
 * body, like the fold function. Any change to what counts as the same text is
 * `nsm_search_key_v2` and an accounted rewrite, never an edit of v1.
 */
async function ensureSearchKeyFunction(client: PoolClient): Promise<void> {
  const expectedSource = searchKeyFunctionSource(
    unicodeCaseFoldImplementationSql,
  );
  const existing = await client.query<{ source: string }>(
    `SELECT routine.prosrc AS source
       FROM pg_proc AS routine
       JOIN pg_namespace AS namespace ON namespace.oid = routine.pronamespace
      WHERE namespace.nspname = 'north_star_module'
        AND routine.proname = $1
        AND pg_get_function_identity_arguments(routine.oid) = 'value text'`,
    [searchKeyFunctionName],
  );
  if (existing.rows.length > 1) {
    throw failure(
      'SEARCH_KEY_FUNCTION_IDENTITY_AMBIGUOUS',
      `${searchKeyFunctionName}(value text) resolved to ${String(existing.rows.length)} catalog entries`,
    );
  }
  const source = existing.rows[0]?.source;
  if (source !== undefined) {
    if (source !== expectedSource) {
      throw failure(
        'SEARCH_KEY_FUNCTION_DEFINITION_MISMATCH',
        `${searchKeyFunctionName}(value text) exists with a different body; versioned search-key functions are immutable`,
      );
    }
    return;
  }
  await client.query(
    `CREATE FUNCTION north_star_module.${searchKeyFunctionName}(value text)
       RETURNS text
       LANGUAGE sql
       IMMUTABLE STRICT PARALLEL SAFE
       SET search_path = pg_catalog
       AS $search_key$${expectedSource}$search_key$;
     REVOKE ALL ON FUNCTION north_star_module.${searchKeyFunctionName}(text) FROM PUBLIC;
     GRANT EXECUTE ON FUNCTION north_star_module.${searchKeyFunctionName}(text)
       TO north_star_module_runtime`,
  );
}

function searchKeyColumnSql(
  key: NonNullable<StorageEntityTarget['searchKey']>,
): string {
  return searchKeyExpressionSql(key.segments, quoted);
}

function unicodeCaseFoldFunctionSource(): string {
  return `
         SELECT ${unicodeCaseFoldImplementationSql('value')}
       `;
}

function unicodeCaseFoldImplementationSql(valueExpression: string): string {
  let folded = `translate(${valueExpression}, ${sqlTextLiteral(UNICODE_CASE_FOLD_SIMPLE_SOURCES)}, ${sqlTextLiteral(UNICODE_CASE_FOLD_SIMPLE_TARGETS)})`;
  for (const [source, target] of UNICODE_CASE_FOLD_EXPANSIONS) {
    folded = `replace(${folded}, ${sqlTextLiteral(source)}, ${sqlTextLiteral(target)})`;
  }
  return folded;
}

function sqlTextLiteral(value: string): string {
  return `'${value.replaceAll("'", "''")}'::text`;
}

function buildExpectedFunctions(
  tables: ReadonlyMap<string, StorageEntityTarget>,
) {
  if (tables.size === 0) return [];
  return [
    ...[unicodeCaseFoldFunctionName, searchKeyFunctionName].map((name) => ({
      arguments: 'value text',
      configuration: ['search_path=pg_catalog'],
      kind: 'f',
      language: 'sql',
      name,
      owner: 'north_star_module_materializer',
      parallel_safety: 's',
      result_type: 'text',
      security_definer: false,
      strict: true,
      volatility: 'i',
    })),
    ...(postedStockBalanceProjectionFromEntities([...tables.values()])
      ? [
          {
            arguments: '',
            configuration: ['search_path=pg_catalog, north_star_internal'],
            kind: 'f',
            language: 'plpgsql',
            name: postedStockBalanceFunctionName,
            owner: 'north_star_module_materializer',
            parallel_safety: 'u',
            result_type: 'trigger',
            security_definer: false,
            strict: false,
            volatility: 'v',
          },
        ]
      : []),
  ];
}

function buildExpectedFunctionGrants(
  tables: ReadonlyMap<string, StorageEntityTarget>,
) {
  if (tables.size === 0) return [];
  return [
    ...[unicodeCaseFoldFunctionName, searchKeyFunctionName].flatMap((name) =>
      ['north_star_module_materializer', 'north_star_module_runtime'].map(
        (grantee) => ({
          arguments: 'value text',
          grantee,
          is_grantable: false,
          name,
          privilege_type: 'EXECUTE',
        }),
      ),
    ),
    ...(postedStockBalanceProjectionFromEntities([...tables.values()])
      ? [
          {
            arguments: '',
            grantee: 'north_star_module_materializer',
            is_grantable: false,
            name: postedStockBalanceFunctionName,
            privilege_type: 'EXECUTE',
          },
        ]
      : []),
  ];
}

function buildExpectedTriggers(
  tables: ReadonlyMap<string, StorageEntityTarget>,
) {
  const legalEntityMaster = [...tables.values()].find(
    (entity) => entity.legalEntityMaster !== undefined,
  );
  const postedStockProjection = postedStockBalanceProjectionFromEntities([
    ...tables.values(),
  ]);
  const triggers = [...tables.values()].flatMap((entity) => {
    const triggers: Array<{
      definition?: string;
      name: string;
      tableName: string;
    }> = entity.confirmedFact
      ? confirmedFactTriggers(entity.physicalTableName)
      : [];
    if (entity.factStorage) {
      triggers.push(
        {
          definition: `CREATE CONSTRAINT TRIGGER stock_movement_complete AFTER INSERT ON north_star_module.${entity.physicalTableName} DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION north_star_internal.stock_movement_complete()`,
          name: 'stock_movement_complete',
          tableName: entity.physicalTableName,
        },
        {
          definition: `CREATE TRIGGER ${entity.factStorage.companion.reservationTriggerName} AFTER INSERT ON north_star_module.${entity.physicalTableName} FOR EACH ROW EXECUTE FUNCTION north_star_internal.reserve_inventory_movement_effect('north_star_module.${entity.factStorage.companion.physicalTableName}')`,
          name: entity.factStorage.companion.reservationTriggerName,
          tableName: entity.physicalTableName,
        },
        {
          name: entity.factStorage.rejectMutationTriggerName,
          tableName: entity.physicalTableName,
        },
        {
          name: entity.factStorage.companion.rejectMutationTriggerName,
          tableName: entity.factStorage.companion.physicalTableName,
        },
      );
    }
    if (entity.periodLock) {
      if (!legalEntityMaster) {
        throw failure(
          'LEGAL_ENTITY_MASTER_TARGET_INVALID',
          'period-lock provisioning requires a legal-entity master',
        );
      }
      triggers.push({
        definition: `CREATE TRIGGER ${entity.periodLock.provisioningTriggerName} AFTER INSERT ON north_star_module.${legalEntityMaster.physicalTableName} FOR EACH ROW EXECUTE FUNCTION north_star_internal.provision_inventory_period_lock('north_star_module.${entity.physicalTableName}')`,
        name: entity.periodLock.provisioningTriggerName,
        tableName: legalEntityMaster.physicalTableName,
      });
    }
    if (entity.searchKey)
      triggers.push(...searchVocabularyTriggers(entity, entity.searchKey));
    return triggers.map((trigger) => ({
      definition: normalizeSqlExpressionRequired(
        trigger.definition !== undefined
          ? trigger.definition
          : `CREATE TRIGGER ${trigger.name} BEFORE DELETE OR UPDATE ON north_star_module.${trigger.tableName} FOR EACH ROW EXECUTE FUNCTION north_star_internal.reject_inventory_fact_mutation()`,
      ),
      name: trigger.name,
      tableName: trigger.tableName,
    }));
  });
  if (postedStockProjection) {
    triggers.push({
      definition: normalizeSqlExpressionRequired(
        `CREATE TRIGGER ${postedStockProjection.triggerName} AFTER INSERT ON north_star_module.${postedStockProjection.movement.physicalTableName} FOR EACH ROW EXECUTE FUNCTION north_star_module.${postedStockBalanceFunctionName}(${postedStockBalanceTriggerArguments(postedStockProjection).map(triggerArgumentLiteral).join(', ')})`,
      ),
      name: postedStockProjection.triggerName,
      tableName: postedStockProjection.movement.physicalTableName,
    });
  }
  return triggers.toSorted((left, right) =>
    `${left.tableName}.${left.name}`.localeCompare(
      `${right.tableName}.${right.name}`,
    ),
  );
}

function buildExpectedPolicies(
  tables: ReadonlyMap<string, StorageEntityTarget>,
) {
  const predicate = normalizePolicyExpression(
    `tenant_id = north_star_internal.trusted_tenant_id()
     AND environment_id = north_star_internal.trusted_environment_id()`,
  );
  const materializerPredicate = normalizePolicyExpression(
    `tenant_id = NULLIF(current_setting('north_star.tenant_id'::text, true), ''::text)::uuid
     AND environment_id = NULLIF(current_setting('north_star.environment_id'::text, true), ''::text)::uuid`,
  );
  return [...tables.values()].flatMap((entity) => {
    const postedStockProjection = isPostedStockBalanceEntity(entity);
    const receivedProjection = entity.entityId.endsWith(
      ':entity.purchase_order_received',
    );
    const shippedProjection =
      entity.entityId.endsWith(':entity.sales_order_shipped') ||
      entity.entityId.endsWith(':entity.reservation_balance');
    const receiptMutationPredicate = normalizePolicyExpression(
      `tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id() AND CURRENT_USER = 'north_star_receipt_projection_writer'::name`,
    );
    const fulfillmentMutationPredicate = normalizePolicyExpression(
      `tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id() AND CURRENT_USER = 'north_star_fulfillment_projection_writer'::name`,
    );
    const triggerMutationPredicate = normalizePolicyExpression(
      `tenant_id = north_star_internal.trusted_tenant_id()
       AND environment_id = north_star_internal.trusted_environment_id()
       AND pg_trigger_depth() > 0`,
    );
    const tablePolicies = [
      {
        commands: entity.confirmedFact
          ? (['SELECT'] as const)
          : entity.factStorage
            ? (['SELECT', 'INSERT'] as const)
            : entity.periodLock
              ? (['SELECT', 'UPDATE'] as const)
              : (['SELECT', 'INSERT', 'UPDATE'] as const),
        tableName: entity.physicalTableName,
      },
      ...(entity.factStorage
        ? [
            {
              commands: ['SELECT', 'INSERT'] as const,
              tableName: entity.factStorage.companion.physicalTableName,
            },
          ]
        : []),
    ];
    return [
      ...tablePolicies.flatMap(({ commands, tableName }) =>
        commands.map((command) => {
          const effectivePredicate =
            postedStockProjection &&
            tableName === entity.physicalTableName &&
            command !== 'SELECT'
              ? triggerMutationPredicate
              : receivedProjection &&
                  tableName === entity.physicalTableName &&
                  command !== 'SELECT'
                ? receiptMutationPredicate
                : shippedProjection &&
                    tableName === entity.physicalTableName &&
                    command !== 'SELECT'
                  ? fulfillmentMutationPredicate
                  : predicate;
          return {
            command,
            name: managedPolicyName(tableName, command),
            permissive: true,
            qual: command === 'INSERT' ? null : effectivePredicate,
            roles: ['north_star_module_runtime'],
            tableName,
            withCheck: command === 'SELECT' ? null : effectivePredicate,
          };
        }),
      ),
      ...(entity.factStorage || entity.legalEntity || entity.legalEntityMaster
        ? tablePolicies
        : []
      ).map(({ tableName }) => ({
        command: 'SELECT' as const,
        name: managedMaterializerPolicyName(tableName),
        permissive: true,
        qual: materializerPredicate,
        roles: ['north_star_module_materializer'],
        tableName,
        withCheck: null,
      })),
      // Seeding is confined to the legal-entity master and the period-lock
      // table, so only those two carry a materializer INSERT policy.
      ...(entity.legalEntityMaster || entity.periodLock
        ? [
            {
              command: 'INSERT' as const,
              name: managedMaterializerSeedInsertPolicyName(
                entity.physicalTableName,
              ),
              permissive: true,
              qual: null,
              roles: ['north_star_module_materializer'],
              tableName: entity.physicalTableName,
              withCheck: materializerPredicate,
            },
          ]
        : []),
      ...(postedStockProjection || receivedProjection || shippedProjection
        ? (['INSERT', 'UPDATE'] as const).map((command) => ({
            command,
            name: managedMaterializerProjectionPolicyName(
              entity.physicalTableName,
              command,
            ),
            permissive: true,
            qual: command === 'INSERT' ? null : materializerPredicate,
            roles: ['north_star_module_materializer'],
            tableName: entity.physicalTableName,
            withCheck: materializerPredicate,
          }))
        : []),
    ];
  });
}

function buildExpectedTableGrants(
  tables: ReadonlyMap<string, StorageEntityTarget>,
) {
  return [...tables.values()].flatMap((entity) =>
    [
      entity.physicalTableName,
      ...(entity.factStorage
        ? [entity.factStorage.companion.physicalTableName]
        : []),
    ].flatMap((tableName) =>
      ['north_star_module_materializer', 'north_star_module_runtime'].flatMap(
        (grantee) => {
          const companion =
            entity.factStorage?.companion.physicalTableName === tableName;
          const createOnly = companion
            ? true
            : grantee === 'north_star_module_runtime' &&
              (entity.factStorage !== undefined ||
                entity.legalEntity !== undefined);
          const privilegeTypes =
            grantee === 'north_star_module_runtime' && entity.periodLock
              ? ['SELECT']
              : createOnly
                ? ['INSERT', 'SELECT']
                : ['INSERT', 'SELECT', 'UPDATE'];
          return privilegeTypes.map((privilegeType) => ({
            grantee,
            isGrantable: false,
            privilegeType,
            tableName,
          }));
        },
      ),
    ),
  );
}

function buildExpectedColumnGrants(
  tables: ReadonlyMap<string, StorageEntityTarget>,
  relations: ReadonlyMap<string, StorageRelationTarget>,
) {
  return [...tables.values()].flatMap((entity) =>
    entity.periodLock
      ? [
          entity.periodLock.closedThroughColumn,
          entity.optimisticRevision.column,
        ].map((columnName) => ({
          columnName,
          grantee: 'north_star_module_runtime',
          isGrantable: false,
          privilegeType: 'UPDATE',
          tableName: entity.physicalTableName,
        }))
      : entity.legalEntity && !entity.factStorage
        ? entityOwnedMutableColumnNamesFromRelations(entity, relations).map(
            (columnName) => ({
              columnName,
              grantee: 'north_star_module_runtime',
              isGrantable: false,
              privilegeType: 'UPDATE',
              tableName: entity.physicalTableName,
            }),
          )
        : [],
  );
}

function legalEntityForeignKeyName(entity: StorageEntityTarget): string {
  return managedEntityConstraintName(entity, 'e');
}

function managedEntityConstraintName(
  entity: StorageEntityTarget,
  prefix: 'e',
): string {
  const match = /^nsm_t_([a-z2-7]{52})$/u.exec(entity.physicalTableName);
  if (!match?.[1]) {
    throw failure(
      'PHYSICAL_TABLE_NAME_INVALID',
      `managed entity table has invalid name ${entity.physicalTableName}`,
    );
  }
  return `nsm_${prefix}_${match[1]}`;
}

function requiredLegalEntityMaster(
  target: StorageTargetPayloadV1,
): StorageEntityTarget {
  const masters = target.entities.filter(
    (entity) => entity.legalEntityMaster !== undefined,
  );
  if (masters.length !== 1) {
    throw failure(
      'LEGAL_ENTITY_MASTER_TARGET_INVALID',
      `expected one compiled legal-entity master, received ${String(masters.length)}`,
    );
  }
  return masters[0]!;
}

function entityOwnedMutableColumnNames(
  target: StorageTargetPayloadV1,
  entity: StorageEntityTarget,
): string[] {
  return entityOwnedMutableColumnNamesFromRelations(
    entity,
    new Map(
      target.relations.map((relation) => [
        relation.foreignKey.physicalName,
        relation,
      ]),
    ),
  );
}

function entityOwnedMutableColumnNamesFromRelations(
  entity: StorageEntityTarget,
  relations: ReadonlyMap<string, StorageRelationTarget>,
): string[] {
  return [
    ...new Set([
      entity.optimisticRevision.column,
      entity.archive.archivedAtColumn,
      ...entity.columns.map((column) => column.physicalName),
      ...[...relations.values()]
        .filter((relation) => relation.sourceEntityId === entity.entityId)
        .map((relation) => relation.relationColumn.physicalName),
      ...entity.derivedStateFields.map((column) => column.physicalName),
    ]),
  ].toSorted((left, right) => (left < right ? -1 : left > right ? 1 : 0));
}

function managedPolicyName(
  tableName: string,
  command: 'INSERT' | 'SELECT' | 'UPDATE',
): string {
  return `nsm_p_${createHash('sha256')
    .update(tableName)
    .update('\0')
    .update(command)
    .digest('hex')
    .slice(0, 32)}`;
}

function managedMaterializerPolicyName(tableName: string): string {
  return `nsm_p_${createHash('sha256')
    .update(tableName)
    .update('\0')
    .update('MATERIALIZER_SELECT')
    .digest('hex')
    .slice(0, 32)}`;
}

function managedMaterializerSeedInsertPolicyName(tableName: string): string {
  return `nsm_p_${createHash('sha256')
    .update(tableName)
    .update('\0')
    .update('MATERIALIZER_SEED_INSERT')
    .digest('hex')
    .slice(0, 32)}`;
}

function managedMaterializerProjectionPolicyName(
  tableName: string,
  command: 'INSERT' | 'UPDATE',
): string {
  return `nsm_p_${createHash('sha256')
    .update(tableName)
    .update('\0')
    .update(`MATERIALIZER_POSTED_STOCK_${command}`)
    .digest('hex')
    .slice(0, 32)}`;
}

/** The compiled plan's type in PostgreSQL's catalog spelling (`format_type`).
 * FIELD-ID-CHOICE-1 (review F1): the one normaliser; the label-key rule
 * compares with it too. */
export function catalogType(postgresqlType: string): string {
  return postgresqlType.replace(/^varchar\(/, 'character varying(');
}

function expectedDefaultExpression(
  semantics: string,
  value: unknown,
  postgresqlType: string,
): string | null {
  if (semantics !== 'declaredDefault') return null;
  const scalar = databaseDefaultValue(value);
  if (typeof scalar === 'string') {
    const castType = catalogType(postgresqlType).replace(/\([0-9,]+\)$/, '');
    return normalizeSqlExpressionRequired(
      `'${scalar.replaceAll("'", "''")}'::${castType}`,
    );
  }
  if (typeof scalar === 'boolean') {
    return scalar ? 'true' : 'false';
  }
  if (typeof scalar === 'number' && Number.isFinite(scalar)) {
    return String(scalar);
  }
  throw failure('DECLARED_DEFAULT_REJECTED', 'default is not a closed scalar');
}

function isSearchKeyExpression(value: string | null): value is string {
  return value !== null && value.includes(`${searchKeyFunctionName}(`);
}

/**
 * PostgreSQL deparses a generated expression with explicit casts, upper-case
 * function names and left-nested parentheses. The pin compares segment order,
 * column names, tags and the function name, which survive that, and nothing
 * else (the concatenation is associative, so grouping carries no meaning).
 */
function normalizeSearchKeyDeparse(value: string): string {
  return normalizeSqlExpressionRequired(value)
    .replaceAll('::text', '')
    .replaceAll(/[()\s]/gu, '')
    .toLowerCase();
}

function normalizeSqlExpression(value: string | null): string | null {
  return value === null ? null : normalizeSqlExpressionRequired(value);
}

function normalizeSqlExpressionRequired(value: string): string {
  return value.trim().replace(/\s+/g, ' ').replaceAll('"', '');
}

function normalizePolicyExpression(value: string | null): string | null {
  return value === null
    ? null
    : normalizeSqlExpressionRequired(value).replace(/[()\s]/g, '');
}

async function loadAccountedLiveTargets(
  client: PoolClient,
  restoreContext: TrustedRequestContext,
  initial: readonly StorageTargetPayloadV1[],
): Promise<StorageTargetPayloadV1[]> {
  const roots = await loadAccountedRoots(
    client,
    restoreContext,
    initial.map((target) => ({ pending: NOTHING_PENDING, target })),
  );
  return roots.map((root) => root.target);
}

/** Every company's live roots, each with what its plan has not applied. */
async function loadAccountedRoots(
  client: PoolClient,
  restoreContext: TrustedRequestContext,
  initial: readonly AccountedRoot[],
): Promise<AccountedRoot[]> {
  const scopes = await client.query<{
    environment_id: string;
    tenant_id: string;
  }>(
    `SELECT DISTINCT tenant_id, environment_id
       FROM north_star_internal.module_storage_generations`,
  );
  const accounted = [...initial];
  try {
    for (const scope of scopes.rows) {
      const context = {
        environmentId: scope.environment_id,
        tenantId: scope.tenant_id,
      };
      await setMaterializerScope(client, context);
      accounted.push(
        ...(await accountedRootsOf(
          client,
          context,
          await loadLiveRoots(client, context),
        )),
      );
    }
  } finally {
    await setMaterializerScope(client, restoreContext);
  }
  return accounted;
}

type StorageScope = Pick<TrustedRequestContext, 'environmentId' | 'tenantId'>;

/** The given roots of the company whose scope is set. */
async function accountedRootsOf(
  client: PoolClient,
  scope: StorageScope,
  releaseIds: readonly string[],
): Promise<AccountedRoot[]> {
  // A release that is or ever was live ran its whole plan: nothing of it is
  // optional.
  const live = new Set(
    (
      await client.query<{ release_id: string }>(
        `SELECT release_id
           FROM north_star_internal.module_storage_read_active_release_pointer($1, $2)
         UNION
         SELECT release_id
           FROM north_star_internal.module_storage_read_ever_active_releases($1, $2)`,
        [scope.tenantId, scope.environmentId],
      )
    ).rows.map((row) => row.release_id),
  );
  const accounted: AccountedRoot[] = [];
  for (const releaseId of releaseIds) {
    const storage = await loadVerifiedReleaseStorage(
      client,
      scope.tenantId,
      scope.environmentId,
      releaseId,
    );
    accounted.push({
      pending: live.has(releaseId)
        ? NOTHING_PENDING
        : await pendingRootObjects(client, releaseId, storage),
      target: storage.target,
    });
  }
  return accounted;
}

/**
 * What a root's own plan leaves to its go-live and has not applied, read from
 * the step rows (each written in the transaction of its DDL). An object any
 * release's step applied is never pending: nothing drops one, so one that is
 * gone is drift. The search key and a choice check's options are the
 * exception: another release's step builds the same object from its own design,
 * so only this root's own unexpired go-live shows that this root's segments and
 * options are in it.
 */
async function pendingRootObjects(
  client: PoolClient,
  releaseId: string,
  storage: VerifiedReleaseStorage,
): Promise<PendingRootObjects> {
  const later = (storage.transition?.elements ?? []).filter((element) =>
    executesInApprovedAttempt(element),
  );
  if (later.length === 0) return NOTHING_PENDING;
  const applied = await client.query<{ element_id: string; own: boolean }>(
    `SELECT step.element_id,
            bool_or(generation.target_release_id = $2
              AND generation.state <> 'EXPIRED') AS own
       FROM north_star_internal.module_storage_element_applications AS step
       JOIN north_star_internal.module_storage_generations AS generation
         ON generation.tenant_id = step.tenant_id
        AND generation.environment_id = step.environment_id
        AND generation.generation_id = step.generation_id
      WHERE step.element_id = ANY($1::text[])
        AND step.application_state = 'APPLIED'
      GROUP BY step.element_id`,
    [later.map((element) => element.elementId), releaseId],
  );
  const own = new Map(applied.rows.map((row) => [row.element_id, row.own]));
  const { target } = storage;
  const choiceOptions = new Set<string>();
  const columns = new Set<string>();
  const constraints = new Set<string>();
  const indexes = new Set<string>();
  const searchKeys = new Set<string>();
  for (const element of later) {
    const searchKey =
      element.kind === 'addColumn' ? locateSearchKey(target, element) : null;
    if (searchKey) {
      if (own.get(element.elementId) !== true)
        searchKeys.add(
          `${searchKey.entity.physicalTableName}.${searchKey.key.physicalName}`,
        );
      continue;
    }
    if (
      element.kind === 'addNotValidConstraint' &&
      own.get(element.elementId) !== true
    )
      choiceOptions.add(element.physicalObjectName);
    if (own.has(element.elementId)) continue;
    if (element.classification.preparationValidity === 'inAttemptOnly') {
      constraints.add(element.physicalObjectName);
      continue;
    }
    if (element.kind === 'addColumn') {
      const folded = locateFoldedColumn(target, element);
      if (!folded) {
        throw failure(
          'DEFERRED_ONLINE_KIND_UNSUPPORTED',
          `deferred addColumn ${element.elementId} is not a generated fold`,
        );
      }
      columns.add(
        `${folded.entity.physicalTableName}.${folded.column.physicalName}`,
      );
      continue;
    }
    if (element.kind === 'createIndex') {
      const located = locateIndex(target, element);
      indexes.add(
        `${located.entity.physicalTableName}.${located.index.physicalName}`,
      );
      continue;
    }
    throw failure(
      'DEFERRED_ONLINE_KIND_UNSUPPORTED',
      `${element.kind} cannot execute in the locking DDL family`,
    );
  }
  return { choiceOptions, columns, constraints, indexes, searchKeys };
}

interface OptionalCatalogObjects {
  readonly columns: ReadonlySet<string>;
  /** `table.constraint` */
  readonly constraints: ReadonlySet<string>;
  /**
   * Per choice check (`table.check`), the option lists one of which must all
   * be admitted: the union the applied roots declare, or, while no applied
   * root declares the check, each pending root's own list.
   */
  readonly enumOptions: ReadonlyMap<string, readonly (readonly string[])[]>;
  readonly indexes: ReadonlySet<string>;
}

/** What may be missing: what some root leaves pending and no root that has
 *  applied it (or never had to) declares. One that is there is compared. */
function optionalCatalogObjects(
  roots: readonly AccountedRoot[],
): OptionalCatalogObjects {
  const pendingColumns = new Set<string>();
  const pendingConstraints = new Set<string>();
  const pendingIndexes = new Set<string>();
  const declared = new Set<string>();
  const appliedOptions = new Map<string, Set<string>>();
  const pendingOptions = new Map<string, (readonly string[])[]>();
  const sort = (isPending: boolean, into: Set<string>, key: string) => {
    if (isPending) into.add(key);
    else declared.add(key);
  };
  for (const { pending, target } of roots) {
    const tables = new Map(
      target.entities.map((entity) => [
        entity.entityId,
        entity.physicalTableName,
      ]),
    );
    for (const entity of target.entities) {
      const table = entity.physicalTableName;
      for (const check of [
        ...(entity.abiFunctionChecks ?? []),
        ...(entity.checkConstraints ?? []),
        ...(entity.dateTimeCaptureChecks ?? []),
      ])
        sort(
          pending.constraints.has(check.physicalName),
          pendingConstraints,
          `${table}.${check.physicalName}`,
        );
      for (const check of entity.checkConstraints ?? []) {
        if (check.checkKind !== 'enumDomain') continue;
        const key = `${table}.${check.physicalName}`;
        if (pending.choiceOptions.has(check.physicalName)) {
          pendingOptions.set(key, [
            ...(pendingOptions.get(key) ?? []),
            check.enumOptionIds,
          ]);
          continue;
        }
        const options = appliedOptions.get(key) ?? new Set<string>();
        for (const option of check.enumOptionIds) options.add(option);
        appliedOptions.set(key, options);
      }
      for (const index of entity.indexes) {
        const key = `${table}.${index.physicalName}`;
        sort(pending.indexes.has(key), pendingIndexes, key);
      }
      for (const column of entity.foldedColumns ?? []) {
        const key = `${table}.${column.physicalName}`;
        sort(pending.columns.has(key), pendingColumns, key);
      }
      if (entity.searchKey) {
        const key = `${table}.${entity.searchKey.physicalName}`;
        sort(pending.searchKeys.has(key), pendingColumns, key);
      }
    }
    for (const relation of target.relations) {
      const name = relation.foreignKey.physicalName;
      const table = tables.get(relation.sourceEntityId);
      if (table !== undefined)
        sort(
          pending.constraints.has(name),
          pendingConstraints,
          `${table}.${name}`,
        );
    }
  }
  const undeclared = (keys: ReadonlySet<string>) =>
    new Set([...keys].filter((key) => !declared.has(key)));
  const enumOptions = new Map<string, readonly (readonly string[])[]>(
    pendingOptions,
  );
  for (const [key, options] of appliedOptions)
    enumOptions.set(key, [[...options]]);
  return {
    columns: undeclared(pendingColumns),
    constraints: undeclared(pendingConstraints),
    enumOptions,
    indexes: undeclared(pendingIndexes),
  };
}

/**
 * A search key is accepted when it is exactly the expression this
 * materializer builds from every segment an applied root needs plus segments
 * another accounted or never-live plan names: a rebuild takes the roots of its
 * moment, some of which were later refused, and some of today's came after it.
 * A segment no plan names, or a missing segment a live design searches by, is
 * still drift.
 */
function searchKeyAcceptance(
  roots: readonly AccountedRoot[],
  neverLive: readonly StorageTargetPayloadV1[],
  expected: readonly ExpectedColumnShape[],
): (key: string, actual: ExpectedColumnShape) => boolean {
  const segmentsFor = searchKeySegmentResolver(roots, neverLive);
  const expectedByKey = new Map(
    expected.map((column) => [`${column.tableName}.${column.name}`, column]),
  );
  return (key, actual) => {
    const shape = expectedByKey.get(key);
    const built = actual.defaultExpression;
    if (!shape || built === null) return false;
    const segments = segmentsFor(key, built);
    if (segments === undefined) return false;
    return (
      canonicalize({
        ...shape,
        defaultExpression: normalizeSearchKeyDeparse(
          searchKeyExpressionSql(segments, quoted),
        ),
      }) === canonicalize(actual)
    );
  };
}

type SearchKeySegment = NonNullable<
  StorageEntityTarget['searchKey']
>['segments'][number];

/**
 * The segments a search key `table.column` may be built from, given the text
 * that was built (the key's expression or its vocabulary log trigger): every
 * segment an applied root needs, plus the segments another accounted or
 * never-live plan names that the built text carries. Undefined when no plan
 * names the key. The column and its log triggers share this, so a key rebuilt
 * for a later-refused plan is accepted with the triggers built beside it.
 */
function searchKeySegmentResolver(
  roots: readonly AccountedRoot[],
  neverLive: readonly StorageTargetPayloadV1[],
): (key: string, built: string) => SearchKeySegment[] | undefined {
  type SearchKey = NonNullable<StorageEntityTarget['searchKey']>;
  type Segment = SearchKeySegment;
  const needed = new Map<string, Map<string, Segment>>();
  const allowed = new Map<string, Map<string, Segment>>();
  const collect = (
    into: Map<string, Map<string, Segment>>,
    key: string,
    searchKey: SearchKey,
  ) => {
    const segments = into.get(key) ?? new Map<string, Segment>();
    for (const segment of searchKey.segments)
      segments.set(segment.sourceColumn, segment);
    into.set(key, segments);
  };
  for (const [target, pending] of [
    ...roots.map((root) => [root.target, root.pending] as const),
    ...neverLive.map((plan) => [plan, null] as const),
  ]) {
    for (const entity of target.entities) {
      if (!entity.searchKey) continue;
      const key = `${entity.physicalTableName}.${entity.searchKey.physicalName}`;
      collect(
        pending !== null && !pending.searchKeys.has(key) ? needed : allowed,
        key,
        entity.searchKey,
      );
    }
  }
  return (key, built) => {
    if (!(needed.has(key) || allowed.has(key))) return undefined;
    const segments = new Map(
      [...(allowed.get(key) ?? [])].filter(([column]) =>
        built.includes(column),
      ),
    );
    for (const [column, segment] of needed.get(key) ?? [])
      segments.set(column, segment);
    return [...segments.values()];
  };
}

export function mergeExpectedTables(
  targets: readonly StorageTargetPayloadV1[],
): Map<string, StorageEntityTarget> {
  const result = new Map<string, StorageEntityTarget>();
  for (const target of targets) {
    for (const entity of target.entities) {
      const prior = result.get(entity.physicalTableName);
      result.set(
        entity.physicalTableName,
        prior ? mergeCompatibleEntity(prior, entity) : entity,
      );
    }
  }
  return result;
}

function withoutQuantityDeltaName(
  factStorage: NonNullable<StorageEntityTarget['factStorage']>,
): NonNullable<StorageEntityTarget['factStorage']> {
  const { quantityDelta: _quantityDelta, ...fieldColumns } =
    factStorage.fieldColumns;
  void _quantityDelta;
  return { ...factStorage, fieldColumns };
}

function mergeSearchKey(
  prior: StorageEntityTarget['searchKey'],
  next: StorageEntityTarget['searchKey'],
): { searchKey?: NonNullable<StorageEntityTarget['searchKey']> } {
  const base = prior ?? next;
  if (!base) return {};
  const byColumn = new Map(
    (prior?.segments ?? []).map((segment) => [segment.sourceColumn, segment]),
  );
  for (const segment of next?.segments ?? []) {
    const existing = byColumn.get(segment.sourceColumn);
    if (existing && canonicalize(existing) !== canonicalize(segment))
      throw failure(
        'LIVE_SET_SHAPE_CONFLICT',
        `conflicting search-key segment ${segment.sourceColumn}`,
      );
    byColumn.set(segment.sourceColumn, segment);
  }
  const segments = [...byColumn.values()].sort((left, right) =>
    left.sourceColumn < right.sourceColumn
      ? -1
      : left.sourceColumn > right.sourceColumn
        ? 1
        : 0,
  );
  return { searchKey: { ...base, segments } };
}

/** An entity's shape without the members two roots may add to (columns,
 *  checks, indexes, ...): two plans for one table must agree on this. */
function nonAdditiveEntityShape(entity: StorageEntityTarget) {
  const {
    abiFunctionChecks: _abiFunctionChecks,
    columns: _columns,
    checkConstraints: _checkConstraints,
    dateTimeCaptureChecks: _dateTimeCaptureChecks,
    consumerWriterRoots: _consumerWriterRoots,
    derivedStateFields: _derivedStateFields,
    foldedColumns: _foldedColumns,
    searchKey: _searchKey,
    indexes: _indexes,
    uniqueKeys: _uniqueKeys,
    ...base
  } = entity;
  void _abiFunctionChecks;
  void _columns;
  void _checkConstraints;
  void _dateTimeCaptureChecks;
  void _consumerWriterRoots;
  void _derivedStateFields;
  void _foldedColumns;
  void _searchKey;
  void _indexes;
  void _uniqueKeys;
  return base.factStorage
    ? { ...base, factStorage: withoutQuantityDeltaName(base.factStorage) }
    : base;
}

function mergeCompatibleEntity(
  prior: StorageEntityTarget,
  next: StorageEntityTarget,
): StorageEntityTarget {
  const withoutAdditive = nonAdditiveEntityShape;
  // PARTS-FROM-STOCK: a release that declares its first stock document names
  // the movement's existing quantity column for the document posting
  // (`factStorage.fieldColumns.quantityDelta`). Naming a column that is
  // already there changes no table, so it is additive, like a new column;
  // two names for it still conflict.
  const priorDelta = prior.factStorage?.fieldColumns.quantityDelta;
  const nextDelta = next.factStorage?.fieldColumns.quantityDelta;
  if (
    priorDelta !== undefined &&
    nextDelta !== undefined &&
    priorDelta !== nextDelta
  )
    throw failure(
      'LIVE_SET_SHAPE_CONFLICT',
      `conflicting live roots claim ${next.physicalTableName}.${nextDelta}`,
    );
  if (
    canonicalize(withoutAdditive(prior)) !== canonicalize(withoutAdditive(next))
  ) {
    throw failure(
      'LIVE_SET_SHAPE_CONFLICT',
      `conflicting live roots claim ${next.physicalTableName}`,
    );
  }
  const mergeNamed = <T>(
    left: readonly T[],
    right: readonly T[],
    name: (value: T) => string,
  ): T[] => {
    const values = new Map(left.map((value) => [name(value), value]));
    for (const value of right) {
      const key = name(value);
      const existing = values.get(key);
      if (existing && canonicalize(existing) !== canonicalize(value)) {
        throw failure(
          'LIVE_SET_SHAPE_CONFLICT',
          `conflicting live roots claim ${next.physicalTableName}.${key}`,
        );
      }
      values.set(key, value);
    }
    return [...values.values()].toSorted((leftValue, rightValue) =>
      name(leftValue).localeCompare(name(rightValue)),
    );
  };
  // Two accounted live roots may disagree about ONE enum-domain CHECK's option
  // list, and only by a widening. The physical constraint is the wider one --
  // the widening DDL has already run against the shared table -- so the
  // expected shape is the superset, and every other divergence still
  // conflicts. The rule is the compiler's, imported rather than restated.
  const mergeCheckConstraints = (): StorageEntityTarget['checkConstraints'] => {
    const values = new Map(
      (prior.checkConstraints ?? []).map((check) => [
        check.physicalName,
        check,
      ]),
    );
    for (const check of next.checkConstraints ?? []) {
      const existing = values.get(check.physicalName);
      if (!existing || canonicalize(existing) === canonicalize(check)) {
        values.set(check.physicalName, check);
        continue;
      }
      if (widensEnumDomain(existing, check)) {
        values.set(check.physicalName, check);
        continue;
      }
      if (widensEnumDomain(check, existing)) continue;
      throw failure(
        'LIVE_SET_SHAPE_CONFLICT',
        `conflicting live roots claim ${next.physicalTableName}.${check.physicalName}`,
      );
    }
    return [...values.values()].toSorted((left, right) =>
      left.physicalName.localeCompare(right.physicalName),
    );
  };
  const mergeColumns = (): StorageEntityTarget['columns'] => {
    const values = new Map(
      prior.columns.map((column) => [column.physicalName, column]),
    );
    for (const column of next.columns) {
      const existing = values.get(column.physicalName);
      if (!existing) {
        values.set(column.physicalName, column);
        continue;
      }
      const withoutContract = (
        value: StorageEntityTarget['columns'][number],
      ) => {
        const { fieldContract: _fieldContract, ...shape } = value;
        void _fieldContract;
        return shape;
      };
      const withoutSearchMetadata = (
        value: StorageEntityTarget['columns'][number],
      ) => {
        const {
          fieldContract: _fieldContract,
          searchMapping: _searchMapping,
          shapeFingerprint: _shapeFingerprint,
          ...shape
        } = value;
        void _fieldContract;
        void _searchMapping;
        void _shapeFingerprint;
        return shape;
      };
      const searchMappingPairIsAdditive =
        new Set([existing.searchMapping, column.searchMapping]).size === 2 &&
        new Set([existing.searchMapping, column.searchMapping]).has('none') &&
        new Set([existing.searchMapping, column.searchMapping]).has(
          'normalizedTextIndex',
        );
      const contractsMatch =
        !Object.hasOwn(existing, 'fieldContract') ||
        !Object.hasOwn(column, 'fieldContract') ||
        canonicalize(existing.fieldContract) ===
          canonicalize(column.fieldContract);
      const additiveSearchMappingIsCompatible =
        searchMappingPairIsAdditive &&
        contractsMatch &&
        canonicalize(withoutSearchMetadata(existing)) ===
          canonicalize(withoutSearchMetadata(column));
      // A relaxation the planner admitted (one root required, the other
      // optional, nothing else moved): the DROP NOT NULL has already run, so
      // the optional member is the physical truth. The rule is the
      // compiler's, imported rather than restated.
      if (relaxesColumnRequiredness(existing, column)) {
        values.set(column.physicalName, column);
        continue;
      }
      if (relaxesColumnRequiredness(column, existing)) continue;
      const enumTransition = enumColumnTransition(existing, column);
      const keepExistingEnum =
        enumTransition === 'sameDomain'
          ? existing.shapeFingerprint <= column.shapeFingerprint
          : !enumTransition &&
            enumColumnTransition(column, existing) === 'widening';
      if (keepExistingEnum) continue;
      if (
        !additiveSearchMappingIsCompatible &&
        !enumTransition &&
        (canonicalize(withoutContract(existing)) !==
          canonicalize(withoutContract(column)) ||
          !contractsMatch)
      ) {
        throw failure(
          'LIVE_SET_SHAPE_CONFLICT',
          `conflicting live roots claim ${next.physicalTableName}.${column.physicalName}`,
        );
      }
      if (
        Object.hasOwn(column, 'fieldContract') &&
        (column.searchMapping === 'normalizedTextIndex' ||
          existing.searchMapping !== 'normalizedTextIndex')
      ) {
        values.set(column.physicalName, column);
      }
    }
    return [...values.values()].toSorted((left, right) =>
      left.physicalName < right.physicalName
        ? -1
        : left.physicalName > right.physicalName
          ? 1
          : 0,
    );
  };
  const mergeIndexes = (): StorageEntityTarget['indexes'] => {
    const values = new Map(
      prior.indexes.map((index) => [index.physicalName, index]),
    );
    for (const index of next.indexes) {
      const existing = values.get(index.physicalName);
      if (!existing) {
        values.set(index.physicalName, index);
        continue;
      }
      const effective = (value: typeof index) => ({
        ...value,
        predicate:
          value.indexKind === 'caseInsensitiveUnique'
            ? (value.predicate ?? `${next.archive.archivedAtColumn} IS NULL`)
            : (value.predicate ?? null),
      });
      if (
        canonicalize(effective(existing)) !== canonicalize(effective(index))
      ) {
        throw failure(
          'LIVE_SET_SHAPE_CONFLICT',
          `conflicting live roots claim ${next.physicalTableName}.${index.physicalName}`,
        );
      }
      if (Object.hasOwn(index, 'predicate'))
        values.set(index.physicalName, index);
    }
    return [...values.values()].toSorted((left, right) =>
      left.physicalName.localeCompare(right.physicalName),
    );
  };
  const mergeUniqueKeys = (): StorageEntityTarget['uniqueKeys'] => {
    const values = new Map(
      prior.uniqueKeys.map((unique) => [unique.physicalName, unique]),
    );
    for (const unique of next.uniqueKeys) {
      const existing = values.get(unique.physicalName);
      if (!existing) {
        values.set(unique.physicalName, unique);
        continue;
      }
      const effective = (value: typeof unique) => ({
        ...value,
        predicate:
          value.predicate ?? `${next.archive.archivedAtColumn} IS NULL`,
      });
      if (
        canonicalize(effective(existing)) !== canonicalize(effective(unique))
      ) {
        throw failure(
          'LIVE_SET_SHAPE_CONFLICT',
          `conflicting live roots claim ${next.physicalTableName}.${unique.physicalName}`,
        );
      }
      if (Object.hasOwn(unique, 'predicate')) {
        values.set(unique.physicalName, unique);
      }
    }
    return [...values.values()].toSorted((left, right) =>
      left.physicalName.localeCompare(right.physicalName),
    );
  };
  return {
    ...next,
    ...(next.factStorage && nextDelta === undefined && priorDelta !== undefined
      ? {
          factStorage: {
            ...next.factStorage,
            fieldColumns: {
              ...next.factStorage.fieldColumns,
              quantityDelta: priorDelta,
            },
          },
        }
      : {}),
    abiFunctionChecks: mergeNamed(
      prior.abiFunctionChecks ?? [],
      next.abiFunctionChecks ?? [],
      (value) => value.physicalName,
    ),
    checkConstraints: mergeCheckConstraints(),
    ...(prior.dateTimeCaptureChecks || next.dateTimeCaptureChecks
      ? {
          dateTimeCaptureChecks: mergeNamed(
            prior.dateTimeCaptureChecks ?? [],
            next.dateTimeCaptureChecks ?? [],
            (value) => value.physicalName,
          ),
        }
      : {}),
    columns: mergeColumns(),
    derivedStateFields: mergeNamed(
      prior.derivedStateFields,
      next.derivedStateFields,
      (value) => value.physicalName,
    ),
    foldedColumns: mergeNamed(
      prior.foldedColumns ?? [],
      next.foldedColumns ?? [],
      (value) => value.physicalName,
    ),
    // The shared table carries one key whose layout is the set union of every
    // live root's segments, ordered by physical column name (N1).
    ...mergeSearchKey(prior.searchKey, next.searchKey),
    indexes: mergeIndexes(),
    uniqueKeys: mergeUniqueKeys(),
  };
}

async function registerElement(
  client: PoolClient,
  command: PrepareModuleStorageTransitionCommand,
  element: StorageTransitionElement,
): Promise<void> {
  const shape = hash(
    HASH_DOMAINS.storageTransitionElement,
    new TextEncoder().encode(canonicalize(element)),
  );
  await client.query(
    `INSERT INTO north_star_internal.module_storage_elements (
       element_id, element_kind, physical_object_name, shape_fingerprint, first_generation_id
     ) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (element_id) DO NOTHING`,
    [
      element.elementId,
      element.kind,
      element.physicalObjectName,
      shape,
      command.generationId,
    ],
  );
  const result = await client.query<{ shape_fingerprint: string }>(
    `SELECT shape_fingerprint
       FROM north_star_internal.module_storage_elements
      WHERE element_id = $1`,
    [element.elementId],
  );
  if (result.rows[0]?.shape_fingerprint !== shape) {
    throw failure(
      'ELEMENT_SHAPE_CONFLICT',
      `element identity ${element.elementId} has conflicting bytes`,
    );
  }
}

async function appendApplication(
  client: PoolClient,
  command: { context: TrustedRequestContext; generationId: string },
  element: StorageTransitionElement,
  state: 'APPLIED' | 'FAILED' | 'RECONCILING' | 'STARTED' | 'VERIFIED',
  attemptId: string | null,
): Promise<void> {
  const digest = digestModuleTransitionElements([
    {
      disposition: 'APPLIED',
      elementId: element.elementId,
      kind: element.kind,
      physicalObjectName: element.physicalObjectName,
    },
  ]);
  await client.query(
    `INSERT INTO north_star_internal.module_storage_element_applications (
       application_id, tenant_id, environment_id, generation_id, element_id,
       attempt_id, application_state, application_digest, detail_code
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'COMPILED_ELEMENT')`,
    [
      randomUUID(),
      command.context.tenantId,
      command.context.environmentId,
      command.generationId,
      element.elementId,
      attemptId,
      state,
      Buffer.from(digest),
    ],
  );
}

async function persistRootMembership(
  client: PoolClient,
  command: PrepareModuleStorageTransitionCommand,
  sourceReleaseId: string,
  target: VerifiedReleaseStorage,
  transition: StorageTransitionEnvelope,
): Promise<void> {
  await client.query(
    `INSERT INTO north_star_internal.module_storage_root_membership (
       tenant_id, environment_id, release_id, release_root, generation_id,
       element_id, provenance_artifact_root
     )
     SELECT tenant_id, environment_id, $3, $4, $5, element_id, provenance_artifact_root
       FROM north_star_internal.module_storage_root_membership
      WHERE tenant_id = $1 AND environment_id = $2 AND release_id = $6
     ON CONFLICT DO NOTHING`,
    [
      command.context.tenantId,
      command.context.environmentId,
      command.targetReleaseId,
      target.manifestRoot,
      command.generationId,
      sourceReleaseId,
    ],
  );
  for (const element of transition.elements) {
    await client.query(
      `INSERT INTO north_star_internal.module_storage_root_membership (
         tenant_id, environment_id, release_id, release_root, generation_id,
         element_id, provenance_artifact_root
       ) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,
      [
        command.context.tenantId,
        command.context.environmentId,
        command.targetReleaseId,
        target.manifestRoot,
        command.generationId,
        element.elementId,
        target.transitionArtifactRoot,
      ],
    );
  }
  const roots = await loadLiveRoots(client, command.context);
  await reconcileReferenceCounts(
    client,
    command.context,
    roots,
    command.generationId,
  );
}

async function reconcileReferenceCounts(
  client: PoolClient,
  context: TrustedRequestContext,
  liveRoots: readonly string[],
  generationId?: string,
): Promise<void> {
  const generations = generationId
    ? [generationId]
    : (
        await client.query<{ generation_id: string }>(
          `SELECT generation_id FROM north_star_internal.module_storage_generations
          WHERE tenant_id = $1 AND environment_id = $2`,
          [context.tenantId, context.environmentId],
        )
      ).rows.map((row) => row.generation_id);
  for (const generation of generations) {
    await client.query(
      `UPDATE north_star_internal.module_storage_reference_counts
          SET live_root_count = 0,
              last_full_reconciliation_at = transaction_timestamp(),
              updated_at = transaction_timestamp()
        WHERE tenant_id = $1 AND environment_id = $2 AND generation_id = $3`,
      [context.tenantId, context.environmentId, generation],
    );
    await client.query(
      `INSERT INTO north_star_internal.module_storage_reference_counts (
         tenant_id, environment_id, generation_id, element_id, live_root_count,
         last_full_reconciliation_at
       )
       SELECT $1,$2,$3,membership.element_id,
              count(DISTINCT membership.release_id), transaction_timestamp()
         FROM north_star_internal.module_storage_root_membership AS membership
        WHERE membership.tenant_id = $1 AND membership.environment_id = $2
          AND membership.release_id = ANY($4::uuid[])
        GROUP BY membership.element_id
       ON CONFLICT (tenant_id, environment_id, generation_id, element_id)
       DO UPDATE SET live_root_count = EXCLUDED.live_root_count,
         last_full_reconciliation_at = transaction_timestamp(),
         updated_at = transaction_timestamp()`,
      [context.tenantId, context.environmentId, generation, liveRoots],
    );
  }
}

async function loadLiveRoots(
  client: PoolClient,
  context: StorageScope,
): Promise<string[]> {
  const result = await client.query<{ release_id: string }>(
    `SELECT release_id
       FROM north_star_internal.module_storage_read_kernel_live_roots($1, $2)`,
    [context.tenantId, context.environmentId],
  );
  return result.rows.map((row) => row.release_id);
}

async function appendCatalogReceipt(
  client: PoolClient,
  context: TrustedRequestContext,
  generationId: string,
  sourceReleaseId: string,
  sourceRoot: string,
  targetReleaseId: string,
  targetRoot: string,
  preparedSubsetDigest: Uint8Array,
  remainingPlanDigest: Uint8Array,
  catalogDigest: Uint8Array,
  state: 'PREPARED' | 'READY_TO_SWAP',
): Promise<ModuleStorageCatalogReceipt> {
  const receiptId = randomUUID();
  const result = await client.query<{ recorded_at: Date | string }>(
    `INSERT INTO north_star_internal.module_storage_catalog_receipts (
       tenant_id, environment_id, receipt_id, receipt_version, generation_id,
       source_release_id, source_manifest_root, target_release_id, target_manifest_root,
       prepared_subset_digest, remaining_plan_digest, catalog_digest,
       receipt_state, catalog_verified
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,true)
     RETURNING recorded_at`,
    [
      context.tenantId,
      context.environmentId,
      receiptId,
      MODULE_STORAGE_CATALOG_RECEIPT_VERSION,
      generationId,
      sourceReleaseId,
      Buffer.from(sourceRoot, 'hex'),
      targetReleaseId,
      Buffer.from(targetRoot, 'hex'),
      Buffer.from(preparedSubsetDigest),
      Buffer.from(remainingPlanDigest),
      Buffer.from(catalogDigest),
      state,
    ],
  );
  return Object.freeze({
    catalogDigest,
    catalogVerified: true,
    createdAt: new Date(result.rows[0]!.recorded_at).toISOString(),
    environmentId: context.environmentId,
    generationId: generationId as never,
    preparedSubsetDigest,
    receiptId: receiptId as never,
    receiptVersion: MODULE_STORAGE_CATALOG_RECEIPT_VERSION,
    remainingPlanDigest,
    sourceManifestRoot: Buffer.from(sourceRoot, 'hex'),
    sourceReleaseId: sourceReleaseId as never,
    state,
    targetManifestRoot: Buffer.from(targetRoot, 'hex'),
    targetReleaseId: targetReleaseId as never,
    tenantId: context.tenantId,
  });
}

async function loadPreparationAuthority(
  client: PoolClient,
  command: PrepareModuleStorageTransitionCommand,
): Promise<{ authorized: boolean; denied: boolean; paused: boolean }> {
  const result = await client.query<{
    authorized: boolean;
    denied: boolean;
    paused: boolean;
  }>(
    `SELECT authorized, denied, paused
       FROM north_star_internal.module_storage_read_preparation_authority($1, $2, $3)`,
    [
      command.context.tenantId,
      command.context.environmentId,
      command.initiatedBy,
    ],
  );
  return {
    authorized: result.rows[0]?.authorized ?? false,
    denied: result.rows[0]?.denied ?? false,
    paused: result.rows[0]?.paused ?? false,
  };
}

async function setMaterializerScope(
  client: PoolClient,
  context: StorageScope,
): Promise<void> {
  await client.query(
    `SELECT set_config('north_star.tenant_id', $1, true),
            set_config('north_star.environment_id', $2, true)`,
    [context.tenantId, context.environmentId],
  );
}

/** Every lock wait of the open transaction ends after TABLE_LOCK_TIMEOUT. */
async function boundLockWaits(client: PoolClient): Promise<void> {
  await client.query("SELECT set_config('lock_timeout', $1, true)", [
    TABLE_LOCK_TIMEOUT,
  ]);
}

/** A transaction of an approved attempt: the storage lock, bounded waits. */
async function beginAttemptStep(
  client: PoolClient,
  begin?: Parameters<typeof beginLocked>[1],
): Promise<void> {
  await beginLocked(client, begin);
  await boundLockWaits(client);
}

/** Runs a step, and again after a table somebody held for too long; between
 *  two tries nothing is held, so the holder and every other company go on. */
async function retryWhileBusy(
  client: PoolClient,
  step: () => Promise<void>,
): Promise<void> {
  for (let tried = 1; ; tried += 1) {
    try {
      await step();
      return;
    } catch (error) {
      if (
        (error as { code?: unknown } | null)?.code !== '55P03' ||
        tried >= BUSY_STEP_TRIES
      )
        throw error;
    }
    await rollbackQuietly(client);
    await new Promise<void>((resolve) =>
      setTimeout(resolve, BUSY_STEP_PAUSE_MILLISECONDS),
    );
  }
}

async function beginLocked(
  client: PoolClient,
  begin: 'BEGIN' | 'BEGIN ISOLATION LEVEL READ COMMITTED' = 'BEGIN',
): Promise<void> {
  const started = performance.now();
  for (
    let attempt = 0;
    attempt <= MODULE_STORAGE_MIGRATION_LOCK.maximumRetries;
    attempt += 1
  ) {
    // Every retry needs a fresh post-lock snapshot for a window-index count.
    await client.query(begin);
    const result = await client.query<{ locked: boolean }>(
      'SELECT pg_try_advisory_xact_lock(hashtext($1)) AS locked',
      [MODULE_STORAGE_MIGRATION_LOCK.key],
    );
    if (result.rows[0]?.locked) return;
    await client.query('ROLLBACK');
    if (
      attempt === MODULE_STORAGE_MIGRATION_LOCK.maximumRetries ||
      performance.now() - started >=
        MODULE_STORAGE_MIGRATION_LOCK.timeoutMilliseconds
    ) {
      throw failure(
        'MIGRATION_LOCK_TIMEOUT',
        MODULE_STORAGE_MIGRATION_LOCK.starvationRule,
      );
    }
    await new Promise<void>((resolve) =>
      setTimeout(resolve, MODULE_STORAGE_MIGRATION_LOCK.retryDelayMilliseconds),
    );
  }
}

async function acquireGenerationSessionLock(
  client: PoolClient,
  generationId: string,
): Promise<void> {
  await client.query(
    `SELECT pg_advisory_lock(
       hashtext('north-star:module-storage-generation:v1'), hashtext($1)
     )`,
    [generationId],
  );
}

async function releaseGenerationSessionLockQuietly(
  client: PoolClient,
  generationId: string,
): Promise<void> {
  try {
    await client.query(
      `SELECT pg_advisory_unlock(
         hashtext('north-star:module-storage-generation:v1'), hashtext($1)
       )`,
      [generationId],
    );
  } catch {
    /* connection loss releases session locks on the server */
  }
}

async function assertMaterializerSession(client: PoolClient): Promise<void> {
  const result = await client.query<{
    bypassrls: boolean;
    createrole: boolean;
    current_user: string;
    superuser: boolean;
  }>(
    `SELECT current_user, role.rolsuper AS superuser, role.rolbypassrls AS bypassrls,
            role.rolcreaterole AS createrole
       FROM pg_roles AS role WHERE role.rolname = current_user`,
  );
  const row = result.rows[0];
  if (
    !row ||
    row.current_user !== 'north_star_module_materializer' ||
    row.superuser ||
    row.bypassrls ||
    row.createrole
  ) {
    throw failure(
      'MATERIALIZER_ROLE_INVALID',
      'DDL pool must be the isolated non-escalated materializer role',
    );
  }
}

async function nextGenerationNumber(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<number> {
  const result = await client.query<{ generation: string | number }>(
    `SELECT coalesce(max(generation_number), 0) + 1 AS generation
       FROM north_star_internal.module_storage_generations
      WHERE tenant_id = $1 AND environment_id = $2`,
    [context.tenantId, context.environmentId],
  );
  return Number(result.rows[0]!.generation);
}

async function loadGeneration(
  client: PoolClient,
  command: ExecuteModuleStorageAttemptCommand,
): Promise<GenerationRow> {
  return requiredOne<GenerationRow>(
    client,
    `SELECT * FROM north_star_internal.module_storage_generations
      WHERE tenant_id = $1 AND environment_id = $2 AND generation_id = $3
        AND state IN ('PREPARED', 'IN_ATTEMPT', 'RECONCILING', 'READY_TO_SWAP')
      FOR UPDATE`,
    [
      command.context.tenantId,
      command.context.environmentId,
      command.generationId,
    ],
    'prepared module storage generation',
  );
}

async function assertApprovedAttempt(
  client: PoolClient,
  command: ExecuteModuleStorageAttemptCommand,
  preparationId: string,
): Promise<void> {
  const approved = await client.query<{ approved: boolean }>(
    `SELECT approved
       FROM north_star_internal.module_storage_read_approved_attempt(
         $1, $2, $3, $4
       )`,
    [
      command.context.tenantId,
      command.context.environmentId,
      command.activationAttemptId,
      preparationId,
    ],
  );
  if (approved.rowCount !== 1 || !approved.rows[0]?.approved) {
    throw failure(
      'ATTEMPT_NOT_AUTHORIZED',
      'claim and execution require one current unconsumed v2 approved attempt',
    );
  }
}

async function hasAppliedAttemptElement(
  client: PoolClient,
  command: ExecuteModuleStorageAttemptCommand,
  element: StorageTransitionElement,
): Promise<boolean> {
  const result = await client.query<{ present: boolean }>(
    `SELECT EXISTS (
       SELECT 1
         FROM north_star_internal.module_storage_element_applications
        WHERE tenant_id = $1 AND environment_id = $2
          AND generation_id = $3 AND element_id = $4
          AND attempt_id = $5 AND application_state = 'APPLIED'
     ) AS present`,
    [
      command.context.tenantId,
      command.context.environmentId,
      command.generationId,
      element.elementId,
      command.activationAttemptId,
    ],
  );
  return result.rows[0]?.present === true;
}

async function loadCompletedAttemptReceipt(
  client: PoolClient,
  command: ExecuteModuleStorageAttemptCommand,
  generation: GenerationRow,
): Promise<ModuleStorageCatalogReceipt | null> {
  const result = await client.query<CatalogReceiptRow>(
    `SELECT receipt.*
       FROM north_star_internal.module_storage_attempt_claims AS claim
       JOIN LATERAL (
         SELECT candidate.*
           FROM north_star_internal.module_storage_catalog_receipts AS candidate
          WHERE candidate.tenant_id = claim.tenant_id
            AND candidate.environment_id = claim.environment_id
            AND candidate.generation_id = claim.generation_id
            AND candidate.receipt_state = 'READY_TO_SWAP'
            AND candidate.catalog_verified
          ORDER BY candidate.recorded_at DESC, candidate.receipt_id DESC
          LIMIT 1
       ) AS receipt ON true
      WHERE claim.tenant_id = $1 AND claim.environment_id = $2
        AND claim.generation_id = $3 AND claim.activation_attempt_id = $4
        AND claim.claim_state = 'COMPLETED'`,
    [
      command.context.tenantId,
      command.context.environmentId,
      command.generationId,
      command.activationAttemptId,
    ],
  );
  const row = result.rows[0];
  if (!row) return null;
  if (
    row.receipt_version !== MODULE_STORAGE_CATALOG_RECEIPT_VERSION ||
    row.tenant_id !== generation.tenant_id ||
    row.environment_id !== generation.environment_id ||
    row.generation_id !== generation.generation_id ||
    row.source_release_id !== generation.source_release_id ||
    row.target_release_id !== generation.target_release_id ||
    !equalBytes(row.source_manifest_root, generation.source_manifest_root) ||
    !equalBytes(row.target_manifest_root, generation.target_manifest_root) ||
    !equalBytes(
      row.prepared_subset_digest,
      generation.prepared_subset_digest,
    ) ||
    !equalBytes(row.remaining_plan_digest, generation.remaining_plan_digest)
  ) {
    throw failure(
      'READY_RECEIPT_BINDING_MISMATCH',
      'completed claim receipt does not bind the durable generation',
    );
  }
  return Object.freeze({
    catalogDigest: new Uint8Array(row.catalog_digest),
    catalogVerified: row.catalog_verified,
    createdAt: new Date(row.recorded_at).toISOString(),
    environmentId: row.environment_id,
    generationId: row.generation_id as never,
    preparedSubsetDigest: new Uint8Array(row.prepared_subset_digest),
    receiptId: row.receipt_id as never,
    receiptVersion: MODULE_STORAGE_CATALOG_RECEIPT_VERSION,
    remainingPlanDigest: new Uint8Array(row.remaining_plan_digest),
    sourceManifestRoot: new Uint8Array(row.source_manifest_root),
    sourceReleaseId: row.source_release_id as never,
    state: row.receipt_state,
    targetManifestRoot: new Uint8Array(row.target_manifest_root),
    targetReleaseId: row.target_release_id as never,
    tenantId: row.tenant_id,
  });
}

async function recordReconciling(
  pool: Pool,
  command: ExecuteModuleStorageAttemptCommand,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `UPDATE north_star_internal.module_storage_generations SET state = 'RECONCILING'
        WHERE tenant_id = $1 AND environment_id = $2 AND generation_id = $3
          AND state IN ('PREPARED', 'IN_ATTEMPT', 'RECONCILING')`,
      [
        command.context.tenantId,
        command.context.environmentId,
        command.generationId,
      ],
    );
    await client.query(
      `UPDATE north_star_internal.module_storage_attempt_claims
          SET claim_state = 'RECONCILING', updated_at = transaction_timestamp()
        WHERE tenant_id = $1 AND environment_id = $2
          AND generation_id = $3 AND activation_attempt_id = $4
          AND claim_state IN ('CLAIMED', 'RECONCILING')`,
      [
        command.context.tenantId,
        command.context.environmentId,
        command.generationId,
        command.activationAttemptId,
      ],
    );
    await client.query('COMMIT');
  } finally {
    client.release();
  }
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.byteLength === right.byteLength &&
    left.every((value, index) => value === right[index])
  );
}

function locateColumn(
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
) {
  for (const entity of target.entities) {
    const column = entity.columns.find(
      (candidate) => candidate.physicalName === element.physicalObjectName,
    );
    if (column) return { column, entity };
  }
  const relations = target.relations.filter(
    (relation) =>
      relation.relationColumn.origin !== 'field' &&
      relation.relationId === element.subjectId &&
      relation.relationColumn.physicalName === element.physicalObjectName,
  );
  if (relations.length === 1) {
    const relation = relations[0]!;
    return {
      column: {
        ...relation.relationColumn,
        defaultSemantics: 'nullable' as const,
        defaultValue: null,
      },
      entity: requiredEntity(target, relation.sourceEntityId),
    };
  }
  throw failure('ELEMENT_TARGET_MISSING', element.elementId);
}

function locateSearchKey(
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
): {
  entity: StorageEntityTarget;
  key: NonNullable<StorageEntityTarget['searchKey']>;
} | null {
  for (const entity of target.entities) {
    if (entity.searchKey?.physicalName === element.physicalObjectName)
      return { entity, key: entity.searchKey };
  }
  return null;
}

async function managedColumnExists(
  client: PoolClient,
  physicalTableName: string,
  column: string,
): Promise<boolean> {
  const result = await client.query(
    `SELECT 1 FROM pg_attribute
      WHERE attrelid = $1::regclass AND attname = $2 AND NOT attisdropped`,
    [`north_star_module.${quoted(physicalTableName)}`, column],
  );
  return (result.rowCount ?? 0) > 0;
}

function liveSearchKey(
  tables: ReadonlyMap<string, StorageEntityTarget>,
  physicalTableName: string,
): NonNullable<StorageEntityTarget['searchKey']> {
  const key = tables.get(physicalTableName)?.searchKey;
  if (!key) {
    throw failure(
      'ELEMENT_TARGET_MISSING',
      `${physicalTableName} has no search key in the live set`,
    );
  }
  return key;
}

/**
 * One statement per table: the single derived key column is dropped and re-added
 * with the grown expression (the live union). ACCESS EXCLUSIVE is taken first
 * and directly -- never SHARE then an upgrade, which deadlocks against a save
 * that read the table and then writes -- under a lock timeout, so a busy table
 * fails the attempt instead of queueing every reader. Above the row ceiling the
 * attempt is refused rather than rewriting every tenant's rows (design 3.6;
 * pre-tenant only, no window executor in slice 1). A key already equal to the
 * union is left alone.
 */
async function rebuildSearchKey(
  client: PoolClient,
  entity: StorageEntityTarget,
  key: NonNullable<StorageEntityTarget['searchKey']>,
): Promise<void> {
  const table = `north_star_module.${quoted(entity.physicalTableName)}`;
  const expression = searchKeyColumnSql(key);
  await boundLockWaits(client);
  await client.query(`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`);
  const current = await client.query<{ expression: string | null }>(
    `SELECT pg_get_expr(definition.adbin, definition.adrelid) AS expression
       FROM pg_attribute AS attribute
       JOIN pg_attrdef AS definition
         ON definition.adrelid = attribute.attrelid
        AND definition.adnum = attribute.attnum
      WHERE attribute.attrelid = $1::regclass
        AND attribute.attname = $2
        AND NOT attribute.attisdropped`,
    [`north_star_module.${quoted(entity.physicalTableName)}`, key.physicalName],
  );
  const built = current.rows[0]?.expression ?? null;
  if (
    built !== null &&
    normalizeSearchKeyDeparse(built) === normalizeSearchKeyDeparse(expression)
  ) {
    await ensureSearchVocabularyTriggers(client, entity, key, {
      replace: true,
    });
    return;
  }
  const exceeds = await client.query<{ exceeds: boolean }>(
    'SELECT north_star_internal.module_table_exceeds($1, $2) AS exceeds',
    [entity.physicalTableName, SEARCH_KEY_REBUILD_ROW_CEILING],
  );
  if (exceeds.rows[0]?.exceeds === true) {
    throw failure(
      'SEARCH_KEY_REBUILD_CEILING_EXCEEDED',
      `${entity.physicalTableName} holds more than ${String(SEARCH_KEY_REBUILD_ROW_CEILING)} rows; a search-key rebuild needs the maintenance window`,
    );
  }
  await client.query(
    `ALTER TABLE ${table}
       DROP COLUMN IF EXISTS ${quoted(key.physicalName)},
       ADD COLUMN ${quoted(key.physicalName)} text COLLATE "C"
         GENERATED ALWAYS AS (${expression}) STORED`,
  );
  await ensureSearchVocabularyTriggers(client, entity, key, { replace: true });
}

/**
 * LIST-SEARCH-TYPO T1: the log triggers, generated next to the key for the
 * same segments (the v1 vocabulary ones). Arguments: the table, the company
 * column ('' for the nil company; the master's own id), then (column, tag)
 * pairs. Insert: per statement with a transition table, so a bulk load logs
 * each new word once. Update: per row, UPDATE OF the segment columns, so an
 * update that does not set them (an archive, a move, a status or an amount
 * change) never calls the function.
 */
function searchVocabularyTriggers(
  entity: StorageEntityTarget,
  key: NonNullable<StorageEntityTarget['searchKey']>,
): Array<{ definition: string; name: string; tableName: string }> {
  const segments = searchVocabularySegments(key.segments);
  if (segments.length === 0) return [];
  const company = entity.legalEntity
    ? entity.legalEntity.column
    : entity.legalEntityMaster
      ? entity.recordIdentity.column
      : '';
  const argumentsSql = [
    entity.physicalTableName,
    company,
    ...segments.flatMap((segment) => [segment.sourceColumn, segment.tag]),
  ]
    .map((value) => `'${value.replaceAll("'", "''")}'`)
    .join(', ');
  const columns = [...new Set(segments.map((segment) => segment.sourceColumn))]
    .map((column) => quoted(column))
    .join(', ');
  return (['insert', 'update'] as const).map((event) => ({
    definition:
      event === 'insert'
        ? `CREATE TRIGGER ${SEARCH_VOCABULARY_TRIGGER_PREFIX}insert AFTER INSERT ON north_star_module.${quoted(entity.physicalTableName)} REFERENCING NEW TABLE AS new_rows FOR EACH STATEMENT EXECUTE FUNCTION north_star_internal.search_vocab_log(${argumentsSql})`
        : `CREATE TRIGGER ${SEARCH_VOCABULARY_TRIGGER_PREFIX}update AFTER UPDATE OF ${columns} ON north_star_module.${quoted(entity.physicalTableName)} FOR EACH ROW EXECUTE FUNCTION north_star_internal.search_vocab_log(${argumentsSql})`,
    name: `${SEARCH_VOCABULARY_TRIGGER_PREFIX}${event}`,
    tableName: entity.physicalTableName,
  }));
}

const SEARCH_VOCABULARY_TRIGGER_PREFIX = 'nsm_search_vocab_';

async function ensureSearchVocabularyTriggers(
  client: PoolClient,
  entity: StorageEntityTarget,
  key: NonNullable<StorageEntityTarget['searchKey']>,
  options: { replace: boolean },
): Promise<void> {
  const table = `north_star_module.${quoted(entity.physicalTableName)}`;
  const expected = searchVocabularyTriggers(entity, key);
  const existing = await client.query<{ definition: string; name: string }>(
    `SELECT tgname AS name, pg_get_triggerdef(oid, true) AS definition
       FROM pg_trigger
      WHERE tgrelid = $1::regclass AND starts_with(tgname, $2) AND NOT tgisinternal`,
    [table, SEARCH_VOCABULARY_TRIGGER_PREFIX],
  );
  const wanted = new Map(
    expected.map((trigger) => [
      trigger.name,
      normalizeSqlExpressionRequired(trigger.definition),
    ]),
  );
  const stale = options.replace
    ? existing.rows.filter(
        (row) =>
          wanted.get(row.name) !==
          normalizeSqlExpressionRequired(row.definition),
      )
    : [];
  const present = new Set(
    existing.rows.filter((row) => !stale.includes(row)).map((row) => row.name),
  );
  const missing = expected.filter((trigger) => !present.has(trigger.name));
  if (missing.length === 0 && stale.length === 0) return;
  // STORAGE-DEADLOCK-1: the table is locked before TRIGGER is lent.
  await withMaterializerGrant(
    client,
    'TRIGGER',
    entity.physicalTableName,
    [entity.physicalTableName],
    async () => {
      for (const row of stale)
        await client.query(`DROP TRIGGER ${quoted(row.name)} ON ${table}`);
      for (const trigger of missing) await client.query(trigger.definition);
    },
  );
}

function locateFoldedColumn(
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
): {
  column: NonNullable<StorageEntityTarget['foldedColumns']>[number];
  entity: StorageEntityTarget;
} | null {
  for (const entity of target.entities) {
    const column = (entity.foldedColumns ?? []).find(
      (candidate) => candidate.physicalName === element.physicalObjectName,
    );
    if (column) return { column, entity };
  }
  return null;
}

function locateIndex(
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
) {
  for (const entity of target.entities) {
    const index = entity.indexes.find(
      (candidate) => candidate.physicalName === element.physicalObjectName,
    );
    if (index) return { entity, index };
  }
  throw failure('ELEMENT_TARGET_MISSING', element.elementId);
}

function locateDateTimeCaptureCheck(
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
) {
  for (const entity of target.entities) {
    const check = (entity.dateTimeCaptureChecks ?? []).find(
      (candidate) => candidate.physicalName === element.physicalObjectName,
    );
    if (check) return { check, entity };
  }
  return null;
}

function locateCheckConstraint(
  target: StorageTargetPayloadV1,
  element: StorageTransitionElement,
) {
  for (const entity of target.entities) {
    const check = (entity.checkConstraints ?? []).find(
      (candidate) => candidate.physicalName === element.physicalObjectName,
    );
    if (check) return { check, entity };
  }
  throw failure('ELEMENT_TARGET_MISSING', element.elementId);
}

function requiredEntity(
  target: StorageTargetPayloadV1,
  entityId: string,
): StorageEntityTarget {
  const entity = target.entities.find(
    (candidate) => candidate.entityId === entityId,
  );
  if (!entity) throw failure('ENTITY_TARGET_MISSING', entityId);
  return entity;
}

function renderDiff(
  elements: readonly StorageTransitionElement[],
  phase: 'attempt' | 'preparation',
): RenderedModuleTransitionDiff {
  return Object.freeze({
    elements: Object.freeze(
      elements.map((element) =>
        Object.freeze({
          disposition:
            element.classification.preparationValidity === 'preApprovalInert' ||
            (phase === 'attempt' && executesInApprovedAttempt(element))
              ? ('APPLIED' as const)
              : executesInApprovedAttempt(element)
                ? ('PENDING_IN_ATTEMPT' as const)
                : ('PENDING_DEFERRED' as const),
          elementId: element.elementId,
          kind: element.kind,
          physicalObjectName: element.physicalObjectName,
        }),
      ),
    ),
    version: MODULE_STORAGE_RENDERED_DIFF_VERSION,
  });
}

function executesInApprovedAttempt(element: StorageTransitionElement): boolean {
  return (
    element.classification.preparationValidity === 'inAttemptOnly' ||
    element.classification.preparationValidity === 'deferredOnlineFamily'
  );
}

/**
 * The statements an element renders, for the destructive-statement check. A
 * search-key rebuild renders its DROP of the derived key column too, as the
 * one drop the check admits by name (`dropDerivedSearchKeyColumn`): the column
 * is generated, holds no business data, and is re-added in the same statement.
 */
export function renderedStorageStatements(
  target: StorageTargetPayloadV1,
  elements: readonly StorageTransitionElement[],
): StorageRendererStatement[] {
  return elements.flatMap((element) =>
    locateSearchKey(target, element)
      ? [
          { kind: 'dropDerivedSearchKeyColumn' } as const,
          rendererStatement(element),
        ]
      : [rendererStatement(element)],
  );
}

function rendererStatement(
  element: StorageTransitionElement,
): StorageRendererStatement {
  if (element.kind === 'addForeignKey')
    return {
      kind: 'addForeignKey',
      onDelete: 'restrict',
      onUpdate: 'restrict',
    };
  return { kind: element.kind } as StorageRendererStatement;
}

function safeType(type: string): string {
  if (!allowedTypes.some((pattern) => pattern.test(type))) {
    throw failure('POSTGRESQL_TYPE_REJECTED', type);
  }
  return type;
}

function defaultSql(
  semantics: string,
  value: unknown,
  postgresqlType: string,
): string {
  if (semantics !== 'declaredDefault') return '';
  const scalar = databaseDefaultValue(value);
  if (typeof scalar === 'string') {
    return ` DEFAULT '${scalar.replaceAll("'", "''")}'::${safeType(postgresqlType)}`;
  }
  if (typeof scalar === 'boolean')
    return ` DEFAULT ${scalar ? 'true' : 'false'}`;
  if (typeof scalar === 'number' && Number.isFinite(scalar))
    return ` DEFAULT ${String(scalar)}`;
  throw failure(
    'DECLARED_DEFAULT_REJECTED',
    'only closed scalar defaults may enter DDL',
  );
}

function databaseDefaultValue(value: unknown): unknown {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean' ||
    (typeof value === 'number' && Number.isFinite(value))
  ) {
    return value;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const record = value as Record<string, unknown>;
    if (
      [
        'booleanValue',
        'dateValue',
        'dateTimeValue',
        'decimalValue',
        'enumValue',
        'integerValue',
        'moneyValue',
        'quantityValue',
        'textValue',
        'timeValue',
      ].includes(String(record.kind)) &&
      ['string', 'boolean', 'number'].includes(typeof record.value)
    ) {
      return record.value;
    }
  }
  throw failure(
    'BACKFILL_DEFAULT_REJECTED',
    'backfill default is outside the closed scalar value set',
  );
}

function quoted(identifier: string): string {
  if (!identifierPattern.test(identifier))
    throw failure('IDENTIFIER_REJECTED', identifier);
  return `"${identifier}"`;
}

function hash(domain: string, bytes: Uint8Array): string {
  return createHash('sha256')
    .update(domain)
    .update('\0')
    .update(bytes)
    .digest('hex');
}

function hexDigest(value: string | null | undefined): Uint8Array {
  if (!value || !sha256Pattern.test(value))
    throw failure('DIGEST_INVALID', 'expected SHA-256 digest');
  return new Uint8Array(Buffer.from(value, 'hex'));
}

function validateCommandIdentity(
  context: TrustedRequestContext,
  initiatedBy: string,
): void {
  assertUuid(context.tenantId, 'tenantId');
  assertUuid(context.environmentId, 'environmentId');
  assertUuid(initiatedBy, 'initiatedBy');
  if (context.principalId !== initiatedBy) {
    throw failure(
      'INITIATOR_IDENTITY_MISMATCH',
      'initiator must be the trusted principal',
    );
  }
}

function assertUuid(value: string, name: string): void {
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      value,
    )
  ) {
    throw failure('IDENTITY_INVALID', `${name} must be a UUID`);
  }
}

async function requiredOne<T extends QueryResultRow>(
  client: PoolClient,
  sql: string,
  values: readonly unknown[],
  label: string,
): Promise<T> {
  const result = await client.query<T>(sql, [...values]);
  if (result.rowCount !== 1 || !result.rows[0])
    throw failure('RECORD_NOT_FOUND', `${label} is unavailable`);
  return result.rows[0];
}

async function rollbackQuietly(client: PoolClient): Promise<void> {
  try {
    await client.query('ROLLBACK');
  } catch {
    /* retain the original failure */
  }
}

const resumableDatabaseErrorCodes = new Set([
  '40001',
  '40P01',
  '55P03',
  '57014',
  '57P01',
  '57P02',
  '57P03',
  '53300',
  '53400',
  'ECONNREFUSED',
  'ECONNRESET',
  'EHOSTUNREACH',
  'ENETDOWN',
  'ENETUNREACH',
  'EPIPE',
  'ETIMEDOUT',
]);

export function isAmbiguousModuleStorageDatabaseError(error: unknown): boolean {
  if (error instanceof AggregateError) {
    return error.errors.some((nested) =>
      isAmbiguousModuleStorageDatabaseError(nested),
    );
  }
  if (!(error instanceof Error)) return false;
  const code = (error as Error & { code?: unknown }).code;
  if (typeof code === 'string') {
    if (code.startsWith('08') || resumableDatabaseErrorCodes.has(code)) {
      return true;
    }
  }
  return /(?:connection terminated due to connection timeout|timeout exceeded when trying to connect|(?:connection|socket) (?:ended|closed|lost|terminated|was terminated) unexpectedly)/i.test(
    error.message,
  );
}

/**
 * STORAGE-RETIRE-2: every preparation refusal ends with a plain sentence that
 * says what to do next. The code and the original text are kept (callers and
 * controls match them); the sentence is appended.
 */
const PLAIN_NEXT_STEP: Readonly<Record<string, string>> = Object.freeze({
  CATALOG_DRIFT:
    'Nothing was changed. The stored tables differ from every released and refused design; an operator compares them with the design, or, before the first tenant, re-baselines the lineage (ADR-0066).',
  ENUM_DOMAIN_NARROWING_REJECTED:
    "Nothing was changed. A choice field already admits an option that no released or refused design names; an operator compares the stored check with the design before this field's options change.",
  MIGRATION_LOCK_TIMEOUT:
    'Nothing was changed. Another storage change was being prepared at the same moment; send the change again.',
  SEARCH_KEY_REBUILD_CEILING_EXCEEDED:
    'Nothing was changed. The search for this record type is rebuilt only in a maintenance window; ask an operator to schedule one.',
});

function withPlainNextStep(error: unknown): unknown {
  if (!(error instanceof ModuleStorageMaterializationError)) return error;
  const sentence = PLAIN_NEXT_STEP[error.code];
  if (!sentence || error.message.endsWith(sentence)) return error;
  return new ModuleStorageMaterializationError(
    error.code,
    `${error.message}. ${sentence}`,
    error.reportIndex,
  );
}

function failure(
  code: string,
  message: string,
): ModuleStorageMaterializationError {
  return new ModuleStorageMaterializationError(code, message);
}
