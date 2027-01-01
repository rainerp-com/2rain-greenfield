import { AsyncLocalStorage } from 'node:async_hooks';
import { designInUse } from '../../canonical-model/src/parts-away.js';
import {
  pricedValues,
  startingValues,
  startingValueFields,
} from '../../canonical-model/src/starting-value-schema.js';
import {
  enginesInUse,
  type EnginesInUse,
} from '../../canonical-model/src/engines-in-use.js';
import { tryingOut } from '../../runtime/src/part-press.js';
import { pricedCustomer } from '../../runtime/src/priced-customer.js';
import { MOVE_APPROVAL_REQUIRED } from '../../canonical-model/src/move-approval.js';
import { reviewsStockTransfer } from '../../canonical-model/src/stock-accounting.js';
import { engineTransitionMoves } from '../../canonical-model/src/engine-transition-moves.js';
import { withoutEdges } from '../../canonical-model/src/linear-text.js';
import type {
  CompiledDerivedField,
  CompiledResolvedValue,
} from '../../canonical-model/src/line-totals.js';
import {
  calculationChildren,
  formulaChildren,
  isFormulaTerm,
} from '../../canonical-model/src/derived-calculation.js';
import {
  coupledScenarios,
  hasCoupledOperation,
  type ArrangedRecord,
  type CoupledRecordWitness,
  type WitnessInput,
} from '../../compiler/src/coupled-record-witness.js';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import {
  PostgresCurrentPolicyGateway,
  currentPolicyBindingsFromPermissions,
} from './current-policy.js';
import {
  parsePinnedOperationCatalog,
  type RegisteredTransitionOperationDefinition,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  civilDateText,
  civilDayNumber,
} from '../../canonical-model/src/date-maths.js';
import { templateCreateSurface } from '../../runtime/src/record-template-library.js';
import {
  assertWorkflowEvidence,
  persistWorkflowDefinitions,
  verifyWorkflowDefinitions,
  withWorkflowVerifierTransaction,
  type WorkflowBinding,
} from './workflow-admission.js';
import { dateTimeCheck, dateTimeChecks } from './date-time-storage.js';
import {
  readWorkflowBundle,
  verifyRetainedWorkflow,
} from './workflow-bundle.js';
import {
  WorkflowProjectionSchema,
  type WorkflowDefinition,
} from '../../canonical-model/src/schemas.js';
import { WORKFLOW_SURFACE_FLOOR } from '../../canonical-model/src/workflows.js';
import {
  workflowGrantReaderFloor,
  workflowTriggerReaderFloor,
} from '../../canonical-model/src/workflow-trigger-events.js';
import { workflowSdkBindingDigest } from '@north-star/compiler';
import { withoutWishes } from '../../canonical-model/src/standing-wish.js';
import { createHash, randomUUID } from 'node:crypto';

import {
  canonicalize,
  inspectPredicateForExecution,
  unicodeCaseFold,
} from '@north-star/canonical-model';
import {
  PROJECTION_FAMILY_IDS,
  executeVerificationPlan,
  validateExecutedVerificationPlan,
  type CompileSuccess,
  type ExecutedVerificationResult,
  type ProjectionManifestEnvelope,
  type StorageTargetPayloadV1,
  type VerificationPlanPayloadV1,
  type VerificationScenario,
  type VerificationScenarioExecutor,
} from '@north-star/compiler';
import {
  VERIFICATION_IMPACT_ANALYSIS_VERSION,
  VERIFICATION_PARTITIONED_RESULT_SET_VERSION,
} from '../../compiler/src/protocol.js';
import type { VERIFICATION_RESULT_SET_VERSION } from '../../compiler/src/protocol.js';
import type {
  ExecutedVerificationResultSet,
  FullyExecutedVerificationResultSet,
  PartitionedVerificationResultSet,
  VerificationDerivationReason,
  VerificationScenarioDeriver,
  VerificationScenarioDerivation,
} from '../../compiler/src/verification.js';
import type { MintedUuid } from '@north-star/platform-runtime';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '@north-star/runtime';
import type { RequestRuntimeView as IssuedRequestRuntimeView } from '@north-star/runtime/request-runtime-view';
import { declaresWorkedRules } from '../../canonical-model/src/worked-rule.js';
import type { FormulaRulePayload } from '../../compiler/src/formula-validation-plan.js';
import {
  lowerFormulaVerificationFixtures,
  owesViolation,
  runsOnEdit,
} from '../../compiler/src/formula-validation-witness.js';
import { parseFormulaValidationBindings } from '../../canonical-model/src/formula-validation-projection.js';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  CURRENT_POLICY_DECISION_VERSION,
  REQUEST_RUNTIME_FORMULA_RULE_FAMILY,
  REQUEST_RUNTIME_PROJECTION_FAMILIES,
  issueLegalEntityReadScope,
  unsupportedRuntimeCapability,
  type CurrentPolicyDecisionRequest,
  type CurrentPolicyGateway,
  type CurrentPolicySubject,
  type ImmutableJsonValue,
  type LoadedRequestRuntimeDefinition,
  type RequestRuntimeDefinitionLoader,
  type RequestRuntimeProjectionFamily,
  type RuntimeProjection,
} from '@north-star/runtime/request-runtime-view';
import { escapeIdentifier, type Pool, type PoolClient } from 'pg';

import {
  SEMANTIC_OPERATION_REQUEST_VERSION,
  SemanticOperationConfirmationRequiredError,
  SemanticOperationPolicyDeniedError,
  SemanticOperationGateway,
  type SemanticOperationMediationAuthority,
  type SemanticOperationExecutor,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  capabilityMediationAuthority,
  createRegisteredCapabilityExecutors,
  registeredCapabilityIdsFromOperationCatalog,
  type CapabilityVerificationRefusalExpectation,
  type PinnedCapabilityProjection,
  type PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import {
  MalformedLegalEntityScopeArgumentError,
  MalformedSemanticQueryRequestError,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryGateway,
  type SemanticAggregateResultEnvelope,
  type SemanticQueryExecutionContext,
  type SemanticQueryExecutor,
  type SemanticQueryResultEnvelope,
  type SemanticRecordDto,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  type ModuleProviderErrorMapping,
  ModuleRuntimeInterpreterError,
  PostgresModuleRuntimeInterpreter,
  verificationSentinelNumber,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import type { ModuleWriteInvariantProvider } from './module-write-invariants.js';
import {
  deadlockRetryNotice,
  withTrustedRequestTransaction,
} from './request-context.js';
import { runThenCleanup } from './run-then-cleanup.js';
import type { CompiledLinkedStep } from '../../canonical-model/src/linked-step.js';
import {
  actsOnTarget,
  stepFamily,
} from '../../canonical-model/src/step-catalog.js';
import {
  linkedStepWitnessProblem,
  type WitnessedStep,
} from './linked-step-witness.js';
import { stepOf } from './record-holds.js';
import { relationLabels } from '../../customization/src/relation-labels.js';
import { lineStockBindings } from '../../canonical-model/src/line-stock.js';
import { quantityEntries } from '../../canonical-model/src/quantity-entry.js';
import { stockHoldBinding } from './fulfillment.js';
import {
  archiveInDependencyOrder,
  cleanupReports,
  cleanupWorkers,
  serialVerificationCleanup,
  verificationCleanupFault,
  verificationCleanupOrder,
  watchConnectionWaits,
  type CleanupFacts,
  type CleanupPool,
} from './verification-cleanup-order.js';
import { TrustedActorEnvelopeIssuer } from './trust/trusted-actor-envelope.js';
import {
  changeDocumentsProof,
  classifyLeftovers,
  leftoverCandidateReleases,
  leftoverChangeDocuments,
  recordChangeDocuments,
  recordName,
  releaseScopeLockHeld,
  verificationRefusalSentence,
  type LeftoverFindings,
  type LeftoverRecord,
} from './verification-leftovers.js';
import { VERSIONED_ID_ANY_CASE } from '../../canonical-model/src/record-id.js';

type ResultSetVersion =
  | typeof VERIFICATION_PARTITIONED_RESULT_SET_VERSION
  | typeof VERIFICATION_RESULT_SET_VERSION;
const sha256Pattern = /^[0-9a-f]{64}$/u;

export interface ReleaseVerificationBinding {
  readonly workflows?: readonly WorkflowBinding[];
  /** CODE-FLOW-1: declared, and at rest in this release. */
  readonly restingWorkflows?: readonly string[];
  readonly artifactClosureDigest: string;
  readonly findings: readonly VerificationConstructibilityFinding[];
  readonly plan: VerificationPlanPayloadV1;
  readonly releaseRoot: string;
  readonly verificationPlanArtifactRoot: string;
  readonly verificationPlanSemanticDigest: string;
}

/**
 * Durable identity carried alongside the compiler-owned result set. It never
 * participates in the result-set digest and is never handed to the conformance
 * validator.
 */
export interface DurableVerificationEvidenceIdentity {
  readonly evidenceId: MintedUuid;
  readonly executedEnvironmentId: string;
  readonly executedEvidenceId: MintedUuid;
  readonly executedTenantId: string;
  readonly findings: readonly VerificationConstructibilityFinding[];
}

/**
 * ADR-0033: a v1 result set is FULLY EXECUTED. That is not the same fact as an
 * exact partition that happens to derive nothing, so v1 evidence carries no
 * `derivations` key at all rather than an empty array.
 */
export type DurableFullyExecutedVerificationEvidence =
  DurableVerificationEvidenceIdentity & FullyExecutedVerificationResultSet;

export type DurablePartitionedVerificationEvidence =
  DurableVerificationEvidenceIdentity & PartitionedVerificationResultSet;

export type DurableReleaseVerificationEvidence =
  | DurableFullyExecutedVerificationEvidence
  | DurablePartitionedVerificationEvidence;

export interface VerificationConstructibilityFinding {
  readonly code: 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE';
  readonly entityId: string;
  readonly message: string;
  readonly operationId: string;
  readonly requiredStorageColumn: string;
}

export interface ExecuteReleaseVerificationCommand {
  readonly compiledRelease: CompileSuccess;
  readonly evidenceId: MintedUuid;
  readonly releaseId: MintedUuid;
}

interface EvidenceRow {
  artifact_closure_digest: string;
  evidence_version: ResultSetVersion;
  executed_environment_id: string;
  executed_evidence_id: MintedUuid;
  executed_tenant_id: string;
  impact_analysis_derivation: unknown;
  provider: 'realPostgresql';
  provider_run_id: string;
  release_root: string;
  result_count: number;
  result_set_digest: string;
  verification_evidence_id: MintedUuid;
  verification_plan_artifact_root: string;
  verification_plan_digest: string;
  verification_plan_semantic_digest: string;
}

interface CandidateArtifactRow {
  artifact_kind: string;
  canonical_bytes: Uint8Array;
  content_hash: string;
  domain_tag: string;
  media_type: string;
}

/** Tests cut a check between its two proofs here. */
export const verificationRowsFault = new AsyncLocalStorage<
  () => void | Promise<void>
>();

/**
 * PUBLISH-CLEAN-1: where a version is tried before it goes live: the trial
 * environment of the company's own, with the same version staged in it.
 */
export interface TrialPlace {
  readonly context: TrustedRequestContext;
  readonly evidenceId: MintedUuid;
  readonly releaseId: MintedUuid;
}

interface ResultRow {
  negative_probe_digest: string | null;
  positive_probe_digest: string;
  provider: 'realPostgresql';
  provider_run_id: string;
  result_version: ExecutedVerificationResult['schemaVersion'];
  scenario_fingerprint: string;
  scenario_id: string;
}

export class ReleaseVerificationIntegrityError extends Error {
  override readonly name = 'ReleaseVerificationIntegrityError';

  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Verification executes a capability route but has no authority to invent its
 * business inputs. Only the exact declared typed refusal is evidence that the
 * route was registered, reached, and enforced its input contract.
 */
export async function captureDeclaredCapabilityRefusal(
  operation: Promise<unknown>,
  expected: CapabilityVerificationRefusalExpectation,
  operationId: string,
) {
  try {
    await operation;
  } catch (error) {
    const code =
      isRecord(error) && typeof error.code === 'string' ? error.code : null;
    const reason = error instanceof Error ? error.message : null;
    if (code !== expected.code || reason !== expected.reason) {
      throw failure(
        'VERIFICATION_CAPABILITY_REFUSAL_MISMATCH',
        `capability operation ${operationId} did not produce its exact declared typed refusal`,
      );
    }
    return Object.freeze({
      code,
      kind: 'registeredCapabilityRefusal' as const,
      operationId,
      reason,
      schemaVersion:
        'northstar.release-verification-capability-probe/v1' as const,
    });
  }
  throw failure(
    'VERIFICATION_CAPABILITY_REFUSAL_NOT_OBSERVED',
    `capability operation ${operationId} did not produce its declared refusal`,
  );
}

export function declaredCapabilityVerificationRefusals(
  factories: readonly PostgresCapabilityOperationExecutorFactory[],
): ReadonlyMap<string, CapabilityVerificationRefusalExpectation> {
  return new Map(
    factories.map((factory) => {
      const expectation: unknown = factory.verificationRefusal;
      if (
        !isRecord(expectation) ||
        typeof expectation.code !== 'string' ||
        expectation.code.length === 0 ||
        typeof expectation.reason !== 'string' ||
        expectation.reason.length === 0
      ) {
        throw failure(
          'VERIFICATION_CAPABILITY_REFUSAL_CONTRACT_INVALID',
          `capability factory ${factory.capabilityId} must declare its exact refusal`,
        );
      }
      return [
        factory.capabilityId,
        Object.freeze({
          code: expectation.code,
          reason: expectation.reason,
        }),
      ] as const;
    }),
  );
}

export class PostgresReleaseVerificationService {
  constructor(
    private readonly pool: Pool,
    private readonly providerErrorMappings: readonly ModuleProviderErrorMapping[] = [],
    private readonly capabilityOperationExecutorFactories: readonly PostgresCapabilityOperationExecutorFactory[] = [],
    private readonly workflowVerifierPool?: Pool,
    private readonly writeInvariants: readonly ModuleWriteInvariantProvider[] = [],
  ) {}

  /**
   * Runs the scenarios and returns the step that persists their evidence.
   * Review H1 (PUBLISH-SPEED-3-CLEANUP): the caller runs that step only after
   * the probe cleanup has succeeded, so a failed cleanup leaves no evidence a
   * second approval could replay; and a second approval refuses by name while
   * a probe record an earlier attempt created for this release is still live.
   */
  async #executeForPersist(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    executor: VerificationScenarioExecutor,
    view?: IssuedRequestRuntimeView,
    leftovers?: LeftoverHooks,
    beforePersist?: (executed: ExecutedVerificationResultSet) => Promise<void>,
    /** The company's environment, when `context` is its trial place. */
    trialOf?: TrustedRequestContext,
  ): Promise<() => Promise<DurableReleaseVerificationEvidence>> {
    assertClosedCommand(command);
    assertUuid(command.evidenceId, 'evidenceId');
    assertUuid(command.releaseId, 'releaseId');
    const declared = releaseVerificationBinding(command.compiledRelease);
    await this.assertStagedCandidate(context, command, declared);
    const binding = trialOf ? withoutWorkflows(declared) : declared;
    const existing = await this.#read(context, command.evidenceId, binding);
    if (existing) return () => Promise.resolve(existing);
    await this.#recoverLeftovers(context, command, leftovers, trialOf);

    const workflows = await this.#tryWorkflows(context, command, binding, view);
    const derive = verificationScenarioDeriver(
      command.compiledRelease,
      binding,
    );
    const executionCommand = executionBinding(binding);
    const executed = derive
      ? await executeVerificationPlan(
          binding.plan,
          executionCommand,
          executor,
          derive,
        )
      : await executeVerificationPlan(binding.plan, executionCommand, executor);
    const conformance = validateExecutedVerificationPlan(
      binding.plan,
      executed,
      binding,
    );
    if (conformance.status !== 'passed') {
      throw failure(
        'VERIFICATION_EXECUTED_RESULTS_INVALID',
        `executed verification results do not conform: ${JSON.stringify(conformance.diagnostics)}`,
      );
    }

    // STAFF-APPROVAL-MERGE-1 (BATCH-248A port): the staff worker's witness
    // is written inside the persisting step, so only for a run whose probe
    // cleanup succeeded and whose evidence is about to be stored. An existing
    // evidence row returns above without calling it.
    return async () => {
      await beforePersist?.(executed);
      return this.#persistEvidence(
        context,
        command,
        binding,
        executed,
        workflows,
      );
    };
  }

  /** The programs of the candidate's workflows; they make no record. */
  async #tryWorkflows(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    { workflows }: ReleaseVerificationBinding,
    view: IssuedRequestRuntimeView | undefined,
  ): Promise<Awaited<ReturnType<typeof verifyWorkflowDefinitions>> | null> {
    if (!workflows) return null;
    if (!this.workflowVerifierPool || !view)
      throw failure(
        'WORKFLOW_VERIFIER_REQUIRED',
        'The candidate requires a workflow verifier connection',
      );
    return withTrustedRequestTransaction(this.pool, context, (client) =>
      verifyWorkflowDefinitions(
        client,
        context,
        view,
        workflows,
        command.compiledRelease,
      ),
    );
  }

  async #persistEvidence(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    binding: ReleaseVerificationBinding,
    executed: ExecutedVerificationResultSet,
    workflows: Awaited<ReturnType<typeof verifyWorkflowDefinitions>> | null,
    /** Where it was executed, when not here. */
    trial?: TrialPlace,
  ): Promise<DurableReleaseVerificationEvidence> {
    const workflowPool = binding.workflows
      ? this.workflowVerifierPool
      : undefined;
    const persist = async (client: PoolClient) => {
      if (workflowPool) await client.query('SET LOCAL ROLE north_star_runtime');
      const candidate = await client.query<{ content_hash: string }>(
        `SELECT content_hash
         FROM platform.tenant_releases
        WHERE tenant_id = $1
          AND environment_id = $2
          AND release_id = $3
          AND verification_evidence_id = $4`,
        [
          context.tenantId,
          context.environmentId,
          command.releaseId,
          command.evidenceId,
        ],
      );
      if (candidate.rows[0]?.content_hash !== binding.releaseRoot) {
        throw failure(
          'VERIFICATION_CANDIDATE_NOT_STAGED',
          'verification execution requires the exact staged candidate root',
        );
      }
      await insertEvidence(
        client,
        context,
        command.evidenceId,
        executed,
        trial && {
          environmentId: trial.context.environmentId,
          evidenceId: trial.evidenceId,
          tenantId: trial.context.tenantId,
        },
      );
      if (workflows)
        await persistWorkflowDefinitions(client, context, command, workflows);
    };
    if (workflowPool)
      await withWorkflowVerifierTransaction(workflowPool, context, persist);
    else await withTrustedRequestTransaction(this.pool, context, persist);

    const stored = await this.#read(context, command.evidenceId, binding);
    if (!stored) {
      throw failure(
        'VERIFICATION_EVIDENCE_NOT_VISIBLE',
        'persisted verification evidence did not read back',
      );
    }
    return stored;
  }

  /**
   * PUBLISH-RETRY-1 (review H1 and M1 of PUBLISH-SPEED-3-CLEANUP): before any
   * scenario, the probe records an earlier, unfinished verification of this
   * release left live (`classifyLeftovers`: by proof from the change
   * documents, never by name or age) are archived through the same
   * dependency-ordered cleanup and the same audited write path, and named in
   * the report and the log. With the release-scope lock held (every
   * production caller: Customize and start-up), the leftovers of abandoned
   * drafts (other releases with neither admission nor evidence) are archived
   * too, where this candidate has their record type. The scenarios start only
   * once a second read finds none of this release's left. A record this
   * release's verification created that someone else changed since is
   * refused by name and nothing is changed. Without the lock (a direct call)
   * leftovers are refused by name, as before: a concurrent verification's
   * records in flight would look the same.
   *
   * When this release had an earlier attempt at all, this attempt's probe
   * tokens take a fresh salt, so its record ids, values and idempotency keys
   * do not replay the earlier attempt's (a clean first attempt is unchanged).
   */
  async #recoverLeftovers(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    hooks: LeftoverHooks | undefined,
    /** Whose release scope lock stands for this place; its own otherwise. */
    lockOf: TrustedRequestContext = context,
  ): Promise<void> {
    const find = () =>
      withTrustedRequestTransaction(this.pool, context, async (client) => {
        const held = await releaseScopeLockHeld(client, lockOf);
        const releases = await leftoverCandidateReleases(
          client,
          context,
          command.releaseId,
          held && hooks !== undefined,
        );
        const findings = classifyLeftovers(
          await leftoverChangeDocuments(
            client,
            context,
            context.principalId,
            releases,
          ),
          {
            principalId: context.principalId,
            candidateReleaseIds: new Set(releases),
            releaseId: command.releaseId,
          },
        );
        return { held, findings };
      });
    const own = <T extends LeftoverRecord>(records: readonly T[]) =>
      records.filter((record) => record.releaseId === command.releaseId);
    const named = (records: readonly LeftoverRecord[]) =>
      `${records
        .slice(0, 20)
        .map(recordName)
        .join(
          '; ',
        )}${records.length > 20 ? `; and ${String(records.length - 20)} more` : ''}`;
    const { held, findings } = await find();
    const touched = own(findings.touched);
    if (touched.length)
      throw refusal(
        'VERIFICATION_PROBE_RECORDS_TOUCHED',
        `${touched
          .slice(0, 20)
          .map((record) => `${recordName(record)} (${record.reason})`)
          .join('; ')}${touched.length > 20 ? '; and more' : ''}`,
      );
    const mine = own(findings.leftovers);
    if (!held || !hooks) {
      if (mine.length)
        throw refusal('VERIFICATION_PROBE_RECORDS_LEFT_LIVE', named(mine));
      return;
    }
    // Review H1: salt whenever this release had an earlier attempt (its own
    // records, or another draft's leftovers an attempt of it archived) or any
    // leftover is found now: an unsalted recovery replays the idempotency
    // keys of a recovery that was cut part way, with other records as input.
    if (findings.attempted || findings.leftovers.length)
      hooks.beginRetryAttempt();
    if (!findings.leftovers.length) return;
    const skipped: LeftoverRecord[] = [];
    // Review H2: only this release's own leftovers can refuse it.
    if (mine.length) {
      try {
        skipped.push(...(await hooks.archiveLeftovers(findings, mine)));
      } catch (error) {
        // Review M1: changed after its proof: refused as touched, by name.
        if (
          (error as { code?: unknown } | null)?.code ===
          'VERIFICATION_PROBE_RECORDS_TOUCHED'
        )
          throw error;
        throw Object.assign(
          refusal(
            'VERIFICATION_LEFTOVER_CLEANUP_FAILED',
            `${named(mine)}: ${String((error as Error)?.message ?? error)}`,
          ),
          { cause: error },
        );
      }
      const again = await find();
      const left = own(again.findings.leftovers);
      if (left.length || own(again.findings.touched).length)
        throw refusal(
          'VERIFICATION_LEFTOVER_CLEANUP_FAILED',
          `still live after clearing: ${named(left)}`,
        );
    }
    // Review H2: other releases' leftovers in a second pass, one release at
    // a time; a release whose leftovers cannot be archived is logged by name
    // and refuses nothing (their own approval would refuse on them).
    const others = findings.leftovers.filter(
      (record) => record.releaseId !== command.releaseId,
    );
    const failed: { releaseId: string; reason: string }[] = [];
    for (const releaseId of [
      ...new Set(others.map((record) => record.releaseId)),
    ]) {
      try {
        skipped.push(
          ...(await hooks.archiveLeftovers(
            findings,
            others.filter((record) => record.releaseId === releaseId),
          )),
        );
      } catch (error) {
        failed.push({
          releaseId,
          reason: String((error as Error)?.message ?? error),
        });
      }
    }
    const kept = new Set(skipped.map(recordName));
    let stuck: LeftoverRecord[] = [];
    if (failed.length) {
      const remaining = await find();
      stuck = remaining.findings.leftovers.filter(
        (record) =>
          record.releaseId !== command.releaseId &&
          !kept.has(recordName(record)),
      );
    }
    const unarchived = new Set([...kept, ...stuck.map(recordName)]);
    const archivedNow = findings.leftovers.filter(
      (record) => !unarchived.has(recordName(record)),
    );
    console.warn(
      `VERIFICATION_LEFTOVERS_ARCHIVED: before checking release ${command.releaseId}, archived ${String(archivedNow.length)} test records an earlier, unfinished check left live (${String(mine.length)} of this release, ${String(archivedNow.length - mine.length)} of abandoned drafts): ${named(archivedNow)}${skipped.length ? `; left for a later check, whose release has their record type: ${named(skipped)}` : ''}${failed.length ? `; could not be cleared (left live; this change is not refused for them): ${failed.map((entry) => `release ${entry.releaseId}: ${named(stuck.filter((record) => record.releaseId === entry.releaseId))} (${entry.reason.slice(0, 300)})`).join('; ')}` : ''}`,
    );
  }

  #candidatePolicy(compiled: CompileSuccess): CurrentPolicyGateway {
    if (!compiled.normalizedDefinitionBytes)
      return new VerificationAllowPolicy();
    const definition = parseNormalizedApplicationPackageJson(
      compiled.normalizedDefinitionBytes,
    );
    if (!coupledScenarios(definition).length)
      return new VerificationAllowPolicy();
    return new PostgresCurrentPolicyGateway(
      this.pool,
      currentPolicyBindingsFromPermissions(definition.permissions),
      parsePinnedOperationCatalog(
        compiledProjectionPayload(
          compiled,
          PROJECTION_FAMILY_IDS.operationCatalog,
        ),
      ),
    );
  }

  async executeSemanticCandidateAndPersist(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    /**
     * STAFF-APPROVAL-MERGE-1 (STAFF-DRAFTS-1 review B2): called with the
     * executed result set after it conforms and before it is persisted, so
     * the staff worker can record the digest it produced where the runtime
     * login cannot write. Not called when evidence already exists.
     */
    beforePersist?: (executed: ExecutedVerificationResultSet) => Promise<void>,
    /**
     * PUBLISH-CLEAN-1: the scenarios run there and not in `context`, so nobody
     * who works in the company's environment sees a trial record. Absent, they
     * run in `context` itself.
     */
    trial?: TrialPlace & {
      /**
       * Called with the digest of a proof that a try before this one stored
       * there, before it is taken. It throws to refuse it.
       */
      readonly beforeTaken?: (resultSetDigest: string) => Promise<void>;
    },
  ): Promise<DurableReleaseVerificationEvidence> {
    const snapshot = snapshotExecutionCommand(command);
    const actorIssuer = verificationActorIssuer();
    if (trial)
      return this.#executeInTrialPlace(
        context,
        snapshot,
        trial,
        actorIssuer,
        beforePersist,
      );
    // Verification's arranged records take sentinel document numbers, so an
    // activation never consumes a tenant's real `SO-000123` sequence.
    // WRITE-FENCE-1 ruling A6: the only interpreter whose writes are not
    // fenced to the live generation (the candidate is not live by design).
    return this.#executeSemanticCandidateWithExecutorAndPersist(
      context,
      snapshot,
      this.#interpreter(snapshot.compiledRelease, actorIssuer),
      actorIssuer,
      beforePersist,
    );
  }

  /**
   * The programs of workflows are tried here, where their proof stands; every
   * scenario in the trial place. Its proof is stored there first and named by
   * the company's, which is written in one transaction with those of the
   * workflows. A stop between the two: the next try takes the proof that is
   * there and runs no scenario again.
   */
  async #executeInTrialPlace(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    trial: TrialPlace & {
      readonly beforeTaken?: (resultSetDigest: string) => Promise<void>;
    },
    actorIssuer: TrustedActorEnvelopeIssuer,
    beforePersist?: (executed: ExecutedVerificationResultSet) => Promise<void>,
  ): Promise<DurableReleaseVerificationEvidence> {
    const binding = releaseVerificationBinding(command.compiledRelease);
    await this.assertStagedCandidate(context, command, binding);
    const existing = await this.#read(context, command.evidenceId, binding);
    if (existing) return existing;
    const interpreter = this.#interpreter(command.compiledRelease, actorIssuer);
    const workflows = await this.#withCandidateExecutor(
      context,
      command,
      binding,
      interpreter,
      actorIssuer,
      async (executor, view) => {
        // What a program from before the trial places left in the company's.
        await this.#recoverLeftovers(context, command, leftoverHooks(executor));
        return this.#tryWorkflows(context, command, binding, view);
      },
    );
    const trialCommand = Object.freeze({
      compiledRelease: command.compiledRelease,
      evidenceId: trial.evidenceId,
      releaseId: trial.releaseId,
    });
    const stored = await this.#read(
      trial.context,
      trial.evidenceId,
      withoutWorkflows(binding),
    );
    if (stored) await trial.beforeTaken?.(stored.resultSetDigest);
    const proof =
      stored ??
      (await this.#executeSemanticCandidateWithExecutorAndPersist(
        trial.context,
        trialCommand,
        interpreter,
        actorIssuer,
        beforePersist,
        context,
      ));
    await verificationRowsFault.getStore()?.();
    return this.#persistEvidence(
      context,
      command,
      binding,
      proof,
      workflows,
      trial,
    );
  }

  #interpreter(
    compiled: CompileSuccess,
    actorIssuer: TrustedActorEnvelopeIssuer,
  ) {
    return PostgresModuleRuntimeInterpreter.forReleaseVerification(
      this.pool,
      actorIssuer,
      this.providerErrorMappings,
      this.writeInvariants,
      () => this.#candidatePolicy(compiled),
      this.capabilityOperationExecutorFactories,
    );
  }

  async executeSemanticCandidateWithExecutor(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    executorProvider: SemanticOperationExecutor & SemanticQueryExecutor,
  ): Promise<ExecutedVerificationResultSet> {
    const snapshot = snapshotExecutionCommand(command);
    const binding = releaseVerificationBinding(snapshot.compiledRelease);
    await this.assertStagedCandidate(context, snapshot, binding);
    const derive = verificationScenarioDeriver(
      snapshot.compiledRelease,
      binding,
    );
    return this.#executeSemanticCandidateWithExecutor(
      context,
      snapshot,
      binding,
      executorProvider,
      verificationActorIssuer(),
      (executor): Promise<ExecutedVerificationResultSet> => {
        const executionCommand = executionBinding(binding);
        return derive
          ? executeVerificationPlan(
              binding.plan,
              executionCommand,
              (scenario) => executor.execute(scenario),
              derive,
            )
          : executeVerificationPlan(
              binding.plan,
              executionCommand,
              (scenario) => executor.execute(scenario),
            );
      },
    );
  }

  async #executeSemanticCandidateWithExecutorAndPersist(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    executorProvider: SemanticOperationExecutor & SemanticQueryExecutor,
    actorIssuer: TrustedActorEnvelopeIssuer,
    beforePersist?: (executed: ExecutedVerificationResultSet) => Promise<void>,
    trialOf?: TrustedRequestContext,
  ): Promise<DurableReleaseVerificationEvidence> {
    const binding = releaseVerificationBinding(command.compiledRelease);
    const persist = await this.#executeSemanticCandidateWithExecutor(
      context,
      command,
      binding,
      executorProvider,
      actorIssuer,
      (executor, view) =>
        this.#executeForPersist(
          context,
          command,
          (scenario) => executor.execute(scenario),
          view,
          leftoverHooks(executor),
          beforePersist,
          trialOf,
        ),
      trialOf !== undefined,
    );
    // Review H1: reached only once the probe cleanup has succeeded.
    return persist();
  }

  /**
   * PUBLISH-CLEAN-1: archives what an unfinished check left live, with nothing
   * to check: `records` of one release, from `findings`, through `release` (the
   * one they were written under, or the live one). The same order, proof and
   * audited writes as the next check's own clean-up. The caller holds the
   * release scope lock. Returns those whose type `release` does not have.
   */
  async archiveUnfinishedCheck(
    context: TrustedRequestContext,
    release: Pick<
      ExecuteReleaseVerificationCommand,
      'compiledRelease' | 'releaseId'
    >,
    findings: LeftoverFindings,
    records: readonly LeftoverRecord[],
    /** `context` is a trial place, which has no pointer. */
    trialPlace = false,
  ): Promise<readonly LeftoverRecord[]> {
    const actorIssuer = verificationActorIssuer();
    return this.#withCandidateExecutor(
      context,
      release,
      releaseVerificationBinding(release.compiledRelease),
      this.#interpreter(release.compiledRelease, actorIssuer),
      actorIssuer,
      (executor) => {
        // Keys of its own: those of the check that was cut, and of a clean-up
        // that was cut, stand with other records as input.
        executor.beginRetryAttempt();
        return executor.archiveLeftoverProbeRecords(findings, records);
      },
      trialPlace,
    );
  }

  async #executeSemanticCandidateWithExecutor<TResult>(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    binding: ReleaseVerificationBinding,
    executorProvider: SemanticOperationExecutor & SemanticQueryExecutor,
    actorIssuer: TrustedActorEnvelopeIssuer,
    execute: (
      executor: SemanticVerificationExecutor,
      view: IssuedRequestRuntimeView,
    ) => Promise<TResult>,
    trialPlace = false,
  ): Promise<TResult> {
    return this.#withCandidateExecutor(
      context,
      command,
      binding,
      executorProvider,
      actorIssuer,
      (executor, view) =>
        runThenCleanup(
          async () => {
            await executor.verifyLegalEntityScopeOmissions();
            return execute(executor, view);
          },
          () => executor.archiveProbeRecords(),
        ),
      trialPlace,
    );
  }

  async #withCandidateExecutor<TResult>(
    context: TrustedRequestContext,
    command: Pick<
      ExecuteReleaseVerificationCommand,
      'compiledRelease' | 'releaseId'
    >,
    binding: ReleaseVerificationBinding,
    executorProvider: SemanticOperationExecutor & SemanticQueryExecutor,
    actorIssuer: TrustedActorEnvelopeIssuer,
    run: (
      executor: SemanticVerificationExecutor,
      view: IssuedRequestRuntimeView,
    ) => Promise<TResult>,
    trialPlace = false,
  ): Promise<TResult> {
    const policy = this.#candidatePolicy(command.compiledRelease);
    const mediation = capabilityMediationAuthority(
      this.capabilityOperationExecutorFactories,
    );
    const queryGateway = new SemanticQueryGateway(policy, executorProvider);
    const capabilityExecutors = createRegisteredCapabilityExecutors(
      this.capabilityOperationExecutorFactories,
      registeredCapabilityIdsFromOperationCatalog(
        compiledProjectionPayload(
          command.compiledRelease,
          PROJECTION_FAMILY_IDS.operationCatalog,
        ),
      ),
      Object.freeze({
        actorIssuer,
        currentInstant: () => new Date().toISOString(),
        pool: this.pool,
        projection: (familyId: string) =>
          compiledProjectionBinding(command.compiledRelease, familyId),
        queryGateway,
        releaseContentHash: command.compiledRelease.releaseRoot,
        releaseId: command.releaseId,
      }),
    );
    const operationGateway = new SemanticOperationGateway(
      policy,
      executorProvider,
      mediation,
      undefined,
      capabilityExecutors,
    );
    const entry = candidateEntry(
      this.pool,
      context,
      command.compiledRelease,
      command.releaseId,
      policy,
      trialPlace,
    );
    return entry.run({}, (view) => {
      const executor = new SemanticVerificationExecutor(
        view,
        command.compiledRelease,
        binding.plan,
        binding.findings,
        this.pool,
        context,
        operationGateway,
        mediation,
        queryGateway,
        policy,
        declaredCapabilityVerificationRefusals(
          this.capabilityOperationExecutorFactories,
        ),
        this.workflowVerifierPool,
      );
      return tryingOut(() => run(executor, view));
    });
  }

  async read(
    context: TrustedRequestContext,
    evidenceId: MintedUuid,
    compiledRelease: CompileSuccess,
  ): Promise<DurableReleaseVerificationEvidence | null> {
    return this.#read(
      context,
      evidenceId,
      releaseVerificationBinding(compiledRelease),
    );
  }

  async #read(
    context: TrustedRequestContext,
    evidenceId: MintedUuid,
    binding: ReleaseVerificationBinding,
  ): Promise<DurableReleaseVerificationEvidence | null> {
    assertUuid(evidenceId, 'evidenceId');
    const evidence = await withTrustedRequestTransaction(
      this.pool,
      context,
      (client) =>
        readDurableVerificationEvidence(client, context, evidenceId, binding),
    );
    if (evidence && binding.workflows) {
      if (!this.workflowVerifierPool)
        throw failure(
          'WORKFLOW_VERIFIER_REQUIRED',
          'The candidate requires a workflow verifier connection',
        );
      const workflows = binding.workflows;
      await withWorkflowVerifierTransaction(
        this.workflowVerifierPool,
        context,
        (client) =>
          assertWorkflowEvidence(
            client,
            context,
            evidenceId,
            binding.releaseRoot,
            workflows,
          ),
      );
    }
    return evidence;
  }

  private async assertStagedCandidate(
    context: TrustedRequestContext,
    command: ExecuteReleaseVerificationCommand,
    binding: ReleaseVerificationBinding,
  ): Promise<void> {
    await withTrustedRequestTransaction(this.pool, context, async (client) => {
      const candidate = await client.query<{ content_hash: string }>(
        `SELECT content_hash
           FROM platform.tenant_releases
          WHERE tenant_id = $1
            AND environment_id = $2
            AND release_id = $3
            AND verification_evidence_id = $4`,
        [
          context.tenantId,
          context.environmentId,
          command.releaseId,
          command.evidenceId,
        ],
      );
      if (candidate.rows[0]?.content_hash !== binding.releaseRoot) {
        throw failure(
          'VERIFICATION_CANDIDATE_NOT_STAGED',
          'verification execution requires the exact staged candidate identity and root',
        );
      }
      const desired = await client.query<{ workflows: unknown }>(
        `SELECT convert_from(revision.desired_state, 'UTF8')::jsonb->'workflows' AS workflows
           FROM platform.tenant_releases release
           JOIN platform.app_package_revisions revision
             ON (revision.tenant_id, revision.revision_id) =
                (release.tenant_id, release.app_package_revision_id)
          WHERE (release.tenant_id, release.environment_id, release.release_id) = ($1, $2, $3)`,
        [context.tenantId, context.environmentId, command.releaseId],
      );
      const expected =
        binding.workflows?.map(({ sdkDigest: _sdkDigest, ...workflow }) => {
          void _sdkDigest;
          return workflow;
        }) ?? null;
      // CODE-FLOW-1: one that rests is declared, and named by the projection.
      const resting = new Set(binding.restingWorkflows);
      const declared = (desired.rows[0]?.workflows ?? null) as
        | readonly {
            readonly wishes?: unknown;
            readonly workflowId?: string;
          }[]
        | null;
      // What its author would like it to do alone is told to an owner and runs
      // nothing, so the projection has none of it.
      const live =
        declared
          ?.filter(({ workflowId }) => !resting.has(String(workflowId)))
          .map(withoutWishes) ?? null;
      if (
        canonicalize(live) !== canonicalize(expected) ||
        (declared?.length ?? 0) !== (expected?.length ?? 0) + resting.size
      )
        throw failure(
          'WORKFLOW_PROJECTION_MISMATCH',
          'Workflow declarations and the candidate projection disagree',
        );
      const persistedArtifacts = await client.query<CandidateArtifactRow>(
        `SELECT artifact_kind, content_hash, domain_tag, media_type,
                canonical_bytes
           FROM platform.read_tenant_release_artifacts($1)`,
        [command.releaseId],
      );
      assertExactCandidateArtifacts(
        command.compiledRelease,
        binding.releaseRoot,
        persistedArtifacts.rows,
      );
    });
  }
}

/** The proof of workflows stands in the company's environment alone. */
function withoutWorkflows(
  binding: ReleaseVerificationBinding,
): ReleaseVerificationBinding {
  const { workflows, ...rest } = binding;
  void workflows;
  return rest;
}

export function verificationEvidenceIdForCandidate(
  context: Pick<TrustedRequestContext, 'environmentId' | 'tenantId'>,
  releaseId: string,
  releaseRoot: string,
): MintedUuid {
  assertUuid(releaseId, 'releaseId');
  if (!sha256Pattern.test(releaseRoot)) {
    throw new TypeError('releaseRoot must be a SHA-256 digest');
  }
  const bytes = createHash('sha256')
    .update('northstar.release-verification-evidence-identity/v1', 'utf8')
    .update(Uint8Array.of(0))
    .update(context.tenantId, 'utf8')
    .update(Uint8Array.of(0))
    .update(context.environmentId, 'utf8')
    .update(Uint8Array.of(0))
    .update(releaseId, 'utf8')
    .update(Uint8Array.of(0))
    .update(releaseRoot, 'utf8')
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}` as MintedUuid;
}

export function releaseVerificationBinding(
  compiledRelease: CompileSuccess,
): ReleaseVerificationBinding {
  const reference = compiledRelease.bundle.releaseManifest.projections.find(
    (projection) =>
      projection.familyId === PROJECTION_FAMILY_IDS.verificationPlan,
  );
  if (!reference) {
    throw failure(
      'VERIFICATION_PLAN_MISSING',
      'compiled candidate has no verification-plan projection',
    );
  }
  const manifestArtifact = compiledRelease.bundle.artifacts.find(
    (artifact) => artifact.contentHash === reference.artifactRoot,
  );
  if (!manifestArtifact) {
    throw failure(
      'VERIFICATION_PLAN_MANIFEST_MISSING',
      'verification-plan manifest artifact is missing',
    );
  }
  const manifest = decode(
    manifestArtifact.canonicalBytes,
  ) as unknown as ProjectionManifestEnvelope;
  if (manifest.chunks.length !== 1) {
    throw failure(
      'VERIFICATION_PLAN_CHUNK_COUNT_INVALID',
      'verification plan must resolve to exactly one chunk',
    );
  }
  const chunk = compiledRelease.bundle.artifacts.find(
    (artifact) => artifact.contentHash === manifest.chunks[0]!.contentHash,
  );
  if (!chunk) {
    throw failure(
      'VERIFICATION_PLAN_CHUNK_MISSING',
      'verification-plan payload artifact is missing',
    );
  }
  const plan = decode(
    chunk.canonicalBytes,
  ) as unknown as VerificationPlanPayloadV1;
  if (
    plan.kind !== 'verificationPlanPayload' ||
    !Array.isArray(plan.scenarios)
  ) {
    throw failure(
      'VERIFICATION_PLAN_INVALID',
      'verification-plan payload is malformed',
    );
  }
  assertFormulaScenarioCoverage(compiledRelease, plan);
  const actual = plan.scenarios.filter((s) => s.kind === 'coupledRecord');
  if (
    !compiledRelease.normalizedDefinitionBytes &&
    compiledRelease.bundle.releaseManifest.projections.some(
      (p) => p.familyId === PROJECTION_FAMILY_IDS.operationCatalog,
    ) &&
    hasCoupledOperation(
      compiledProjectionPayload(
        compiledRelease,
        PROJECTION_FAMILY_IDS.operationCatalog,
      ),
    )
  )
    throw failure(
      'VERIFICATION_FIXTURE_MISSING',
      'A coupled operation requires its pinned source definition',
    );

  const expected = compiledRelease.normalizedDefinitionBytes
    ? coupledScenarios(
        parseNormalizedApplicationPackageJson(
          compiledRelease.normalizedDefinitionBytes,
        ),
      )
    : [];
  if (
    expected.length !== actual.length ||
    expected.some(
      (e) =>
        !actual.some(
          (s) =>
            s.subjectId === e.subjectId &&
            s.entityId === e.entityId &&
            s.probePolarity === e.probePolarity &&
            s.provider === e.provider &&
            canonicalize(s.witness) === canonicalize(e.witness),
        ),
    )
  )
    throw failure(
      'VERIFICATION_FIXTURE_MISSING',
      'Missing or inconsistent record fixture',
    );

  const projections = compiledRelease.bundle.releaseManifest.projections;
  const workflowReference = projections.find(
    ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.workflow,
  );
  const flows = workflowReference
    ? WorkflowProjectionSchema.parse(
        compiledProjectionPayload(
          compiledRelease,
          PROJECTION_FAMILY_IDS.workflow,
        ),
      )
    : undefined;
  const workflows = flows?.workflows;
  if (workflows) {
    const surfaceFloor =
      projections.find(
        ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.surfaceManifest,
      )?.requiredRuntimeCapability.minimumVersion ?? 0;
    const operations = compiledProjectionPayload(
      compiledRelease,
      PROJECTION_FAMILY_IDS.operationCatalog,
    );
    const queries = compiledProjectionPayload(
      compiledRelease,
      PROJECTION_FAMILY_IDS.queryCatalog,
    );
    if (
      surfaceFloor < WORKFLOW_SURFACE_FLOOR ||
      surfaceFloor <
        workflowTriggerReaderFloor(
          workflows.map(({ trigger }) => trigger),
          engineTransitionMoves(operations),
        ) ||
      surfaceFloor < workflowGrantReaderFloor(workflows) ||
      workflows.some(
        ({ grants, sdkDigest }) =>
          workflowSdkBindingDigest(grants, operations, queries) !== sdkDigest,
      )
    )
      throw failure(
        'WORKFLOW_PROJECTION_MISMATCH',
        'Workflow SDK or reader floor does not match the candidate',
      );
  }
  return Object.freeze({
    ...(workflows ? { workflows } : {}),
    ...(flows?.resting && { restingWorkflows: flows.resting }),
    artifactClosureDigest: digestCanonical(
      'northstar.release-artifact-closure/v1',
      [...compiledRelease.bundle.releaseManifest.artifactClosure].toSorted(),
    ),
    findings: verificationConstructibilityFindings(compiledRelease),
    plan,
    releaseRoot: compiledRelease.releaseRoot,
    verificationPlanArtifactRoot: reference.artifactRoot,
    verificationPlanSemanticDigest: reference.semanticDigest,
  });
}

export function verificationConstructibilityFindings(
  compiledRelease: CompileSuccess,
): readonly VerificationConstructibilityFinding[] {
  const storage = compiledProjectionPayload<StorageTargetPayloadV1>(
    compiledRelease,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  const operations = compiledProjectionPayload<{
    readonly operations: readonly VerificationOperationContract[];
  }>(compiledRelease, PROJECTION_FAMILY_IDS.operationCatalog).operations;
  const queries = compiledProjectionPayload<{
    readonly queries: readonly VerificationQueryContract[];
  }>(compiledRelease, PROJECTION_FAMILY_IDS.queryCatalog).queries;
  const searchableEntityIds = new Set(
    queries
      .filter((query) => query.queryType === 'search')
      .map((query) => query.sourceEntityId),
  );
  const findings: VerificationConstructibilityFinding[] = [];
  for (const operation of operations) {
    if (operation.effect.kind !== 'createRecordEffect') continue;
    const entityId = operation.effect.entity.targetId;
    if (!searchableEntityIds.has(entityId)) continue;
    const entity = storage.entities.find(
      (candidate) => candidate.entityId === entityId,
    );
    if (!entity) {
      throw failure(
        'VERIFICATION_STORAGE_ENTITY_MISSING',
        `compiled verification entity has no storage target: ${entityId}`,
      );
    }
    const constructibleColumns = new Set<string>();
    for (const field of operation.inputContract.fields) {
      const column = entity.columns.find(
        (candidate) => candidate.canonicalFieldId === field.fieldId,
      );
      if (column) constructibleColumns.add(column.physicalName);
    }
    for (const relationInput of operation.inputContract.relationInputs) {
      const relation = storage.relations.find(
        (candidate) =>
          candidate.sourceEntityId === entity.entityId &&
          candidate.relationId === relationInput.relationId,
      );
      if (relation) {
        constructibleColumns.add(relation.relationColumn.physicalName);
      }
    }
    // A server-assigned document number is written by the create itself, so
    // its required column needs no caller input.
    for (const assigned of operation.inputContract.assignedFields ?? []) {
      const column = entity.columns.find(
        (candidate) => candidate.canonicalFieldId === assigned.fieldId,
      );
      if (column) constructibleColumns.add(column.physicalName);
    }
    const systemInput = operation.inputContract.systemInput;
    if (
      systemInput &&
      entity.legalEntity &&
      systemInput.argumentKey === 'legalEntityId' &&
      systemInput.classification === 'INTERNAL' &&
      systemInput.immutableAfterCreate ===
        entity.legalEntity.immutableAfterCreate &&
      systemInput.physicalColumn === entity.legalEntity.column &&
      systemInput.required === !entity.legalEntity.nullable &&
      systemInput.valueKind === entity.legalEntity.postgresqlType
    ) {
      constructibleColumns.add(systemInput.physicalColumn);
    }
    const requiredColumns = new Set(
      entity.columns
        .filter(
          (column) => !column.nullable && column.defaultSemantics === 'none',
        )
        .map((column) => column.physicalName),
    );
    for (const relation of storage.relations) {
      if (
        relation.sourceEntityId === entity.entityId &&
        !relation.relationColumn.nullable
      ) {
        requiredColumns.add(relation.relationColumn.physicalName);
      }
    }
    if (entity.legalEntity) {
      requiredColumns.add(entity.legalEntity.column);
    }
    for (const requiredStorageColumn of requiredColumns) {
      if (constructibleColumns.has(requiredStorageColumn)) continue;
      findings.push(
        Object.freeze({
          code: 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE' as const,
          entityId: entity.entityId,
          message: `verification could not construct inputs for operation ${operation.operationId} because required storage column ${requiredStorageColumn} has no declared input`,
          operationId: operation.operationId,
          requiredStorageColumn,
        }),
      );
    }
  }
  return Object.freeze(
    findings.toSorted(
      (left, right) =>
        compare(left.operationId, right.operationId) ||
        compare(left.requiredStorageColumn, right.requiredStorageColumn),
    ),
  );
}

/**
 * ADR-0033: the single derivation authority for this provider. Both live
 * `executeVerificationPlan` call sites build their callback here so one
 * candidate can never yield two different exact partitions.
 *
 * The compiler keeps iterating the complete emitted plan; a scenario is derived
 * only when the generic verification executor cannot arrange it at all:
 *
 * - the entity's generic create exists but its declared input cannot construct
 *   a required storage column (the recorded constructibility finding, reused
 *   verbatim rather than restated); or
 * - the entity exposes no generic create operation whatsoever.
 *
 * Every other scenario returns `null` and runs a real PostgreSQL probe. When no
 * scenario derives, the deriver is absent and the release stays fully executed
 * v1 evidence.
 */
export function verificationScenarioDeriver(
  compiledRelease: CompileSuccess,
  binding: ReleaseVerificationBinding,
): VerificationScenarioDeriver | undefined {
  const unconstructableByEntity = new Map<
    string,
    VerificationConstructibilityFinding
  >();
  for (const finding of binding.findings) {
    if (!unconstructableByEntity.has(finding.entityId)) {
      unconstructableByEntity.set(finding.entityId, finding);
    }
  }
  const createOperationEntityIds = new Set(
    compiledProjectionPayload<{
      readonly operations: readonly VerificationOperationContract[];
    }>(
      compiledRelease,
      PROJECTION_FAMILY_IDS.operationCatalog,
    ).operations.flatMap((operation) =>
      operation.effect.kind === 'createRecordEffect'
        ? [operation.effect.entity.targetId]
        : [],
    ),
  );
  const derive = (
    scenario: VerificationScenario,
  ): VerificationDerivationReason | null => {
    if (
      scenario.kind === 'formulaValidation' ||
      binding.plan.scenarios.some(
        (s) => s.kind === 'coupledRecord' && s.entityId === scenario.entityId,
      )
    )
      return null;
    const finding = unconstructableByEntity.get(scenario.entityId);
    if (finding) {
      return Object.freeze({
        code: 'VERIFICATION_OPERATION_INPUT_UNCONSTRUCTABLE' as const,
        entityId: finding.entityId,
        message: finding.message,
        operationId: finding.operationId,
        requiredStorageColumn: finding.requiredStorageColumn,
      });
    }
    if (createOperationEntityIds.has(scenario.entityId)) return null;
    return Object.freeze({
      code: 'VERIFICATION_NO_GENERIC_CREATE_OPERATION' as const,
      entityId: scenario.entityId,
      message: `verification could not arrange scenario ${scenario.scenarioId} because entity ${scenario.entityId} exposes no generic create operation`,
    });
  };
  return binding.plan.scenarios.some((scenario) => derive(scenario) !== null)
    ? derive
    : undefined;
}

export async function readDurableVerificationEvidence(
  client: PoolClient,
  context: Pick<TrustedRequestContext, 'environmentId' | 'tenantId'>,
  evidenceId: MintedUuid,
  binding: ReleaseVerificationBinding,
): Promise<DurableReleaseVerificationEvidence | null> {
  const evidenceResult = await client.query<EvidenceRow>(
    `SELECT verification_evidence_id, evidence_version, release_root,
            artifact_closure_digest, verification_plan_artifact_root,
            verification_plan_semantic_digest, verification_plan_digest,
            result_set_digest, result_count, provider, provider_run_id,
            executed_tenant_id, executed_environment_id,
            executed_evidence_id, impact_analysis_derivation
       FROM platform.release_verification_evidence
      WHERE tenant_id = $1
        AND environment_id = $2
        AND verification_evidence_id = $3`,
    [context.tenantId, context.environmentId, evidenceId],
  );
  const row = evidenceResult.rows[0];
  if (!row) return null;
  const resultRows = await client.query<ResultRow>(
    `SELECT scenario_id, scenario_fingerprint, result_version,
            positive_probe_digest, negative_probe_digest, provider,
            provider_run_id
       FROM platform.release_verification_results
      WHERE tenant_id = $1
        AND environment_id = $2
        AND verification_evidence_id = $3
      ORDER BY scenario_id`,
    [context.tenantId, context.environmentId, evidenceId],
  );
  if (Number(row.result_count) !== resultRows.rows.length) {
    throw failure(
      'VERIFICATION_RESULT_COUNT_MISMATCH',
      'verification evidence header and result count differ',
    );
  }
  const evidenceVersion = row.evidence_version;
  const reconstructed = {
    artifactClosureDigest: row.artifact_closure_digest,
    provider: row.provider,
    providerRunId: row.provider_run_id,
    releaseRoot: row.release_root,
    resultSetDigest: row.result_set_digest,
    results: Object.freeze(
      resultRows.rows.map((result) =>
        Object.freeze({
          negativeProbeDigest: result.negative_probe_digest,
          positiveProbeDigest: result.positive_probe_digest,
          provider: result.provider,
          providerRunId: result.provider_run_id,
          scenarioFingerprint: result.scenario_fingerprint,
          scenarioId: result.scenario_id,
          schemaVersion: result.result_version,
        }),
      ),
    ),
    verificationPlanArtifactRoot: row.verification_plan_artifact_root,
    verificationPlanDigest: row.verification_plan_digest,
    verificationPlanSemanticDigest: row.verification_plan_semantic_digest,
  };
  const identity = {
    evidenceId,
    executedEnvironmentId: row.executed_environment_id,
    executedEvidenceId: row.executed_evidence_id,
    executedTenantId: row.executed_tenant_id,
    findings: binding.findings,
  };
  const admit = (resultSet: ExecutedVerificationResultSet): void => {
    const validation = validateExecutedVerificationPlan(
      binding.plan,
      resultSet,
      binding,
    );
    if (validation.status !== 'passed') {
      throw failure(
        'VERIFICATION_EVIDENCE_CONFORMANCE_FAILED',
        `durable verification evidence does not match the candidate: ${JSON.stringify(validation.diagnostics)}`,
      );
    }
  };
  if (evidenceVersion === VERIFICATION_PARTITIONED_RESULT_SET_VERSION) {
    const resultSet = Object.freeze({
      ...reconstructed,
      derivations: durableVerificationDerivations(
        row.impact_analysis_derivation,
      ),
      schemaVersion: evidenceVersion,
    });
    admit(resultSet);
    return Object.freeze({ ...resultSet, ...identity });
  }
  const resultSet = Object.freeze({
    ...reconstructed,
    schemaVersion: evidenceVersion,
  });
  admit(resultSet);
  return Object.freeze({ ...resultSet, ...identity });
}

/**
 * Reconstructs the compiler-owned derivation array from the durable
 * impact-analysis document without repairing it. Anything the document does not
 * carry exactly is handed to the conformance validator as-is, so a dropped,
 * reordered, or rewritten derivation fails admission instead of being healed on
 * the way out of the database.
 */
function durableVerificationDerivations(
  document: unknown,
): readonly VerificationScenarioDerivation[] {
  if (!isRecord(document) || !Array.isArray(document.derivations)) return [];
  return Object.freeze(
    document.derivations.map((derivation: unknown) =>
      isRecord(derivation)
        ? Object.freeze({
            ...derivation,
            ...(isRecord(derivation.reason)
              ? { reason: Object.freeze({ ...derivation.reason }) }
              : {}),
          })
        : derivation,
    ) as readonly VerificationScenarioDerivation[],
  );
}

/** The parts of the design a refusal names, and a new record's first stage. */
interface DesignWords {
  readonly entities: readonly {
    readonly entityId: string;
    readonly label?: string;
  }[];
  readonly stateMachines: readonly {
    readonly entity: { readonly targetId: string };
    readonly initialState: { readonly targetId: string };
    readonly stateField: { readonly fieldId: string };
    readonly transitions: readonly {
      readonly transitionId: string;
      readonly label?: string;
    }[];
  }[];
}

/** The rights the database asks for before it tells of a record's bookings. */
interface BookingRights {
  readonly permissionId: string;
  readonly excludedRoleKeys?: readonly string[];
  readonly booking?: {
    readonly ownerEntity: string;
    readonly ownerReadPermission: string;
  };
}

interface VerificationFieldContract {
  readonly bounds: {
    readonly maximumLength: number | null;
    readonly precision: number | null;
    readonly scale: number | null;
  };
  readonly enumOptionIds: readonly string[];
  /** CUSTOMIZE-6: declared allowed values of a text field. */
  readonly allowedTexts?: readonly string[];
  readonly fieldId: string;
  readonly fieldKind: string;
  readonly normalization: string;
  readonly required: boolean;
  readonly temporal: {
    readonly precision: number | null;
    readonly timezoneSemantics: string | null;
  };
  readonly writable: boolean;
}

interface VerificationOperationContract {
  readonly confirmation: string;
  readonly effect:
    | {
        readonly capability: { readonly targetId: string };
        readonly kind: 'registeredCapabilityEffect';
      }
    | {
        readonly entity: { readonly targetId: string };
        readonly kind:
          | 'archiveRecordEffect'
          | 'createRecordEffect'
          | 'restoreRecordEffect'
          | 'updateRecordEffect';
      };
  readonly inputContract: {
    /** A create's server-assigned document numbers: never a caller's input. */
    readonly assignedFields?: readonly { readonly fieldId: string }[];
    /** What an edit does not write, for it is fixed once. */
    readonly createOnlyFieldIds?: readonly string[];
    readonly fields: readonly VerificationFieldContract[];
    /** ADR-0094: derived targets the server computes; never an input. */
    readonly derivedFields?: readonly CompiledDerivedField[];
    readonly resolvedValues?: readonly CompiledResolvedValue[];
    readonly relationInputs: readonly {
      readonly relationId: string;
      readonly required: boolean;
    }[];
    readonly schemaVersion: string;
    readonly systemInput?: {
      readonly argumentKey: string;
      readonly classification: string;
      readonly immutableAfterCreate: boolean;
      readonly physicalColumn: string;
      readonly required: boolean;
      readonly valueKind: string;
    };
  };
  readonly operationId: string;
}

interface VerificationQueryContractBase {
  /** The declared predicate; see `gatewayExecutes`. */
  readonly filter: unknown;
  /** A Q1 query's compiled filter plan, which the gateway executes. */
  readonly filterPlan?: unknown;
  readonly legalEntityScope?: {
    readonly cardinality: 'exactlyOne' | 'nonEmptySet';
    readonly kind: 'queryLegalEntityScope';
    readonly operand: {
      readonly kind: 'queryParameterReference';
      readonly parameterId: string;
      readonly schemaVersion: string;
    };
    readonly schemaVersion: string;
  };
  readonly lifecycle: 'active' | 'retired';
  readonly parameters?: readonly { readonly parameterId: string }[];
  readonly queryId: string;
  /** Present when a read model states figures on read; see `#queryForEntity`. */
  readonly readModel?: unknown;
  readonly resolveMatchKeys: readonly {
    readonly authority: string;
    readonly fieldId: string;
  }[];
  readonly selections: readonly { readonly fieldId: string }[];
  readonly sourceEntityId: string;
  readonly tier: 'q0' | 'q1' | 'q2';
}

interface VerificationAggregateQueryContract extends VerificationQueryContractBase {
  readonly parameters: readonly { readonly parameterId: string }[];
  readonly queryType: 'aggregate';
}

interface VerificationRowQueryContract extends VerificationQueryContractBase {
  readonly queryType: 'get' | 'list' | 'resolve' | 'search';
}

type VerificationQueryContract =
  VerificationAggregateQueryContract | VerificationRowQueryContract;

interface VerificationRelationContract {
  readonly archiveBehavior: string;
  readonly relationColumn: {
    readonly nullable: boolean;
    readonly origin?: 'field';
    readonly physicalName: string;
  };
  readonly relationId: string;
  readonly sourceEntityId: string;
  readonly targetEntityId: string;
}

interface VerificationRecord {
  readonly entityId: string;
  readonly legalEntityId: string | null;
  readonly recordId: string;
  readonly relations: Readonly<Record<string, string>>;
  readonly values: Readonly<Record<string, unknown>>;
}

function candidateEntry(
  pool: Pool,
  context: TrustedRequestContext,
  compiled: CompileSuccess,
  releaseId: MintedUuid,
  policy: CurrentPolicyGateway,
  trialPlace = false,
) {
  return new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => ({
      environmentId: context.environmentId,
      principalId: context.principalId,
      tenantId: context.tenantId,
    })),
    new CandidateDefinitionLoader(pool, compiled, releaseId, trialPlace),
    policy,
  );
}

/** Replays mocked effects against the destination catalogs before offering an upgrade. */
export async function checkRetainedWorkflowReplay(
  pool: Pool,
  context: TrustedRequestContext,
  compiled: CompileSuccess,
  releaseId: MintedUuid,
  workflows: readonly WorkflowDefinition[],
) {
  const entry = candidateEntry(
    pool,
    context,
    compiled,
    releaseId,
    new VerificationAllowPolicy(),
  );
  return entry.run({}, async (view) => {
    for (const workflow of workflows) {
      const bundle = await withTrustedRequestTransaction(
        pool,
        context,
        (client) => readWorkflowBundle(client, context, workflow.bodyDigest),
      );
      const finding = await verifyRetainedWorkflow(view, workflow, bundle);
      if (finding) return finding;
    }
    return null;
  });
}

class CandidateDefinitionLoader implements RequestRuntimeDefinitionLoader {
  constructor(
    private readonly pool: Pool,
    private readonly compiled: CompileSuccess,
    private readonly releaseId: MintedUuid,
    private readonly trialPlace: boolean,
  ) {}

  async load(
    context: TrustedRequestContext,
  ): Promise<LoadedRequestRuntimeDefinition> {
    const pointer = await withTrustedRequestTransaction(
      this.pool,
      context,
      async (client) => {
        const result = await client.query<{
          fence: string;
          pointer_id: string;
        }>(
          `SELECT pointer_id, fence
             FROM platform.active_release_pointers
            WHERE tenant_id = $1 AND environment_id = $2`,
          [context.tenantId, context.environmentId],
        );
        const row = result.rows[0];
        // Every environment has a pointer but a trial place (0522). The one
        // named there is nowhere, so whatever asks for the live version by it
        // is refused.
        if (!row && this.trialPlace)
          return { fence: 0, pointerId: context.environmentId };
        if (!row) {
          throw failure(
            'VERIFICATION_POINTER_MISSING',
            'candidate verification requires an initialized release pointer',
          );
        }
        return { fence: Number(row.fence), pointerId: row.pointer_id };
      },
    );
    const formulaRule = this.compiled.bundle.releaseManifest.projections.some(
      ({ familyId }) => familyId === REQUEST_RUNTIME_FORMULA_RULE_FAMILY,
    )
      ? runtimeProjection(this.compiled, REQUEST_RUNTIME_FORMULA_RULE_FAMILY)
      : null;
    const engines = await this.#engines(context);
    return Object.freeze({
      ...(engines && { engines }),
      environmentId: context.environmentId,
      pointer,
      projections: {
        agent: runtimeProjection(
          this.compiled,
          REQUEST_RUNTIME_PROJECTION_FAMILIES.agent,
        ),
        catalog: runtimeProjection(
          this.compiled,
          REQUEST_RUNTIME_PROJECTION_FAMILIES.catalog,
        ),
        ...(formulaRule ? { formulaRule } : {}),
        operation: runtimeProjection(
          this.compiled,
          REQUEST_RUNTIME_PROJECTION_FAMILIES.operation,
        ),
        query: runtimeProjection(
          this.compiled,
          REQUEST_RUNTIME_PROJECTION_FAMILIES.query,
        ),
        surface: runtimeProjection(
          this.compiled,
          REQUEST_RUNTIME_PROJECTION_FAMILIES.surface,
        ),
      },
      release: {
        contentHash: this.compiled.releaseRoot,
        releaseId: this.releaseId,
      },
      tenantId: context.tenantId,
    });
  }

  /** BATCH-284: a workflow's examples are tried with the calls the live design
   * gives it. What engines declare stands in no release, so it is worked out
   * from the design of the very release that is verified, as when it is served;
   * only where a workflow reads an engine. */
  async #engines(context: TrustedRequestContext): Promise<EnginesInUse | null> {
    if (
      !releaseVerificationBinding(this.compiled).workflows?.some(
        ({ grants }) => grants.reads?.length,
      )
    )
      return null;
    const { rows } = await withTrustedRequestTransaction(
      this.pool,
      context,
      (client) =>
        client.query<{ design: Buffer }>(
          `SELECT revision.desired_state AS design
             FROM platform.tenant_releases AS release
             JOIN platform.app_package_revisions AS revision
               ON (revision.tenant_id, revision.revision_id) =
                  (release.tenant_id, release.app_package_revision_id)
            WHERE (release.tenant_id, release.environment_id, release.release_id) = ($1, $2, $3)`,
          [context.tenantId, context.environmentId, this.releaseId],
        ),
    );
    if (!rows[0])
      throw failure(
        'VERIFICATION_CANDIDATE_NOT_STAGED',
        'the design of the candidate release is not stored',
      );
    return enginesInUse(JSON.parse(rows[0].design.toString('utf8')));
  }
}

class VerificationAllowPolicy implements CurrentPolicyGateway {
  async authorize(_request: CurrentPolicyDecisionRequest) {
    void _request;
    return {
      decision: 'ALLOW' as const,
      decisionVersion: CURRENT_POLICY_DECISION_VERSION,
      policyVersion: 'northstar.release-verification-policy/v1',
      // READ-SCOPE-1: the verifier is nobody's role; it tries the release on
      // records of its own and shows them to no one.
      heldRoleGroups: Object.freeze([]),
    };
  }

  async readCurrentVersion(_subject: CurrentPolicySubject) {
    void _subject;
    return { policyVersion: 'northstar.release-verification-policy/v1' };
  }
}

type FormulaWitnesses = FormulaRulePayload['witnesses'][number];
type FormulaFixtures = ReturnType<typeof lowerFormulaVerificationFixtures>;

function assertFormulaScenarioCoverage(
  compiled: CompileSuccess,
  plan: VerificationPlanPayloadV1,
) {
  const payload = compiled.bundle.releaseManifest.projections.some(
    (ref) => ref.familyId === PROJECTION_FAMILY_IDS.formulaRule,
  )
    ? compiledProjectionPayload<FormulaRulePayload>(
        compiled,
        PROJECTION_FAMILY_IDS.formulaRule,
      )
    : undefined;
  const scenarios = plan.scenarios.filter(
    (scenario) => scenario.kind === 'formulaValidation',
  );
  // TOTALS-RULE-1: a limit on what is taken is asked of real records, by both
  // sides, and owes no example.
  const bindings = (
    payload ? parseFormulaValidationBindings(payload) : []
  ).filter(({ taken }) => !taken);
  const proofs = payload?.witnesses ?? [];
  if (!scenarios.length && !bindings.length && !proofs.length) return;
  const operations = compiledProjectionPayload<{
    operations: VerificationOperationContract[];
  }>(compiled, PROJECTION_FAMILY_IDS.operationCatalog).operations;
  const invalid = (subject: string) =>
    failure(
      'VERIFICATION_FORMULA_RULE_MISMATCH',
      `Verification requires the compiled satisfying example and every bound rule's refusal for ${subject}.`,
    );
  // X3: a transition guard's moves carry no write witness (guard witnesses
  // are owed by the finish lane); every other bound operation still needs one.
  const kindOf = (operationId: string) =>
    operations.find((entry) => entry.operationId === operationId)?.effect
      .kind as string | undefined;
  const fixedOnce = new Set(
    operations.flatMap(
      ({ inputContract }) => inputContract?.createOnlyFieldIds ?? [],
    ),
  );
  // FACTS-OF-DATES-1: an edit changes no link, so it never runs a rule about
  // links alone and owes no example of one. Nor what is fixed once.
  const expected = new Set(
    bindings.flatMap((binding) =>
      binding.rule.boundOperationIds.filter(
        (operationId) =>
          kindOf(operationId) !== 'transitionStateEffect' &&
          (kindOf(operationId) !== 'updateRecordEffect' ||
            runsOnEdit(binding, fixedOnce)),
      ),
    ),
  );
  // FORMULAS-1: no edit may be able to pass a formula that one value alone
  // passes, or the one that a box fixed once asks for. The compiler leaves its
  // example out then; both examples of a new record are owed all the same.
  const proven = new Set(
    proofs.map(({ satisfying }) => satisfying.invocation.operationId),
  );
  for (const { rule } of bindings)
    if (
      declaresWorkedRules({ formulaRules: [rule] }) &&
      rule.boundOperationIds.some(
        (id) => kindOf(id) === 'createRecordEffect' && proven.has(id),
      )
    )
      for (const id of rule.boundOperationIds)
        if (kindOf(id) === 'updateRecordEffect' && !proven.has(id))
          expected.delete(id);
  if (expected.size !== scenarios.length || expected.size !== proofs.length)
    throw invalid('the bound operations');
  for (const scenario of scenarios) {
    const operationId = scenario.subjectId;
    const proof = proofs.find(
      ({ satisfying }) => satisfying.invocation.operationId === operationId,
    );
    const operation = operations.find(
      (entry) => entry.operationId === operationId,
    );
    if (
      !expected.delete(operationId) ||
      !proof ||
      proof.status !== 'proved' ||
      !operation ||
      (operation.effect.kind !== 'createRecordEffect' &&
        operation.effect.kind !== 'updateRecordEffect') ||
      operation.effect.entity.targetId !== scenario.entityId ||
      scenario.probePolarity !== 'positiveAndNegative' ||
      scenario.provider !== 'realPostgresql' ||
      !scenario.formulaWitnesses ||
      canonicalize(proof) !== canonicalize(scenario.formulaWitnesses)
    )
      throw invalid(operationId);
    const invocation = proof.satisfying.invocation;
    const rules = bindings.filter(({ rule }) =>
      rule.boundOperationIds.includes(operationId),
    );
    if (
      invocation.kind !==
        (operation.effect.kind === 'createRecordEffect'
          ? 'create'
          : 'update') ||
      invocation.businessDate !== payload?.verificationBusinessDate ||
      proof.violating.some(
        (example) => !rules.some(({ rule }) => rule.ruleId === example.ruleId),
      ) ||
      new Set(proof.violating.map(({ ruleId }) => ruleId)).size !==
        proof.violating.length ||
      !rules.every(
        (binding) =>
          binding.rule.targetId === scenario.entityId &&
          // A rule about a linked record's stage may have no example that can
          // be made (`owesViolation`); one that is there is run all the same.
          ((!owesViolation(binding, invocation.kind, fixedOnce) &&
            !proof.violating.some(
              ({ ruleId }) => ruleId === binding.rule.ruleId,
            )) ||
            proof.violating.some(
              (example) =>
                example.ruleId === binding.rule.ruleId &&
                example.message === binding.rule.message &&
                example.refusalCode === 'MODULE_VALIDATION_REFUSED' &&
                canonicalize(example.invocation) === canonicalize(invocation),
            )),
      )
    )
      throw invalid(operationId);
  }
}

interface ObservedFixture {
  record: VerificationRecord;
  result: { positiveProbe: unknown; negativeProbe: unknown };
  clear: Record<string, unknown>;
}

/** The catalog index key: entity and effect kind (or query type). */
function effectKey(entityId: string, kind: string): string {
  return `${entityId}\u0000${kind}`;
}

/** A record's identity for the cleanup's indexes: entity and record id. */
function recordKey(record: {
  readonly entityId: string;
  readonly recordId: string;
}): string {
  return `${record.entityId}\u0000${record.recordId}`;
}

class SemanticVerificationExecutor {
  readonly #formulaFixtures = new Map<string, FormulaFixtures>();
  /** FACTS-OF-DATES-1: links a rule asks for themselves. */
  readonly #ruledLinks = new Set<string>();
  readonly #probeableUniqueFields = new Set<string>();
  readonly #arrangedLegalEntityIds = new Set<string>();
  readonly #createdRecords: VerificationRecord[] = [];
  readonly #resolverHeaderValues = new Map<string, string>();
  readonly #pricedCustomers = new Map<
    string,
    NonNullable<ReturnType<typeof pricedCustomer>>
  >();
  readonly #excludedFieldsByEntity = new Map<string, Set<string>>();
  readonly #operations: readonly VerificationOperationContract[];
  readonly #queries: readonly VerificationQueryContract[];
  // A2: the catalog lookups, indexed once. Each keeps the first match in
  // catalog order, as the linear searches did.
  readonly #operationById = new Map<string, VerificationOperationContract>();
  readonly #operationByEffect = new Map<
    string,
    VerificationOperationContract
  >();
  readonly #queryById = new Map<string, VerificationQueryContract>();
  readonly #plainQueriesByEntity = new Map<
    string,
    VerificationQueryContract[]
  >();
  readonly #relations: readonly VerificationRelationContract[];
  readonly #requiredLegalEntityScopeQueryIds: readonly string[];
  readonly #storageEntities: readonly StorageTargetPayloadV1['entities'][number][];
  readonly #fixtures = new Map<string, CoupledRecordWitness>();
  readonly #observedFixtures = new Map<string, ObservedFixture>();
  readonly #fixtureEntities = new Set<string>();
  readonly #coupledPlans = new Map<string, VerificationScenario>();
  readonly #sharedArrangements = new Map<string, VerificationRecord>();
  readonly #systemInputValues = new Map<string, Promise<string>>();
  #fixtureIndex = new Map<string, ObservedFixture>();
  #fixtureClears = 0;
  /** PUBLISH-RETRY-1: empty on a first attempt; a fresh salt on a retry. */
  #attemptSalt = '';
  readonly #storage: StorageTargetPayloadV1;
  /** The design in its own words; null for an artifact without its source. */
  readonly #design: DesignWords | null;
  /** Each quantity entry's subject, unit, conversion and owner entities. */
  readonly #quantityEntrySets: string[][] = [];
  #ordinal = 0;

  constructor(
    private readonly view: IssuedRequestRuntimeView,
    compiled: CompileSuccess,
    plan: VerificationPlanPayloadV1,
    private readonly constructibilityFindings: readonly VerificationConstructibilityFinding[],
    private readonly pool: Pool,
    private readonly context: TrustedRequestContext,
    private readonly operationGateway: SemanticOperationGateway,
    private readonly mediation: SemanticOperationMediationAuthority,
    private readonly queryGateway: SemanticQueryGateway,
    private readonly currentPolicy: CurrentPolicyGateway,
    private readonly capabilityVerificationRefusals: ReadonlyMap<
      string,
      CapabilityVerificationRefusalExpectation
    >,
    private readonly verifierPool?: Pool,
  ) {
    this.#operations = (
      view.projections.operation.payload as unknown as {
        operations: readonly VerificationOperationContract[];
      }
    ).operations;
    this.#queries = (
      view.projections.query.payload as unknown as {
        queries: readonly VerificationQueryContract[];
      }
    ).queries;
    for (const operation of this.#operations) {
      if (!this.#operationById.has(operation.operationId))
        this.#operationById.set(operation.operationId, operation);
      if (operation.effect.kind === 'registeredCapabilityEffect') continue;
      const key = effectKey(
        operation.effect.entity.targetId,
        operation.effect.kind,
      );
      if (!this.#operationByEffect.has(key))
        this.#operationByEffect.set(key, operation);
    }
    for (const query of this.#queries) {
      if (!this.#queryById.has(query.queryId))
        this.#queryById.set(query.queryId, query);
      if (query.readModel !== undefined) continue;
      const key = effectKey(query.sourceEntityId, query.queryType);
      const list = this.#plainQueriesByEntity.get(key);
      if (list) list.push(query);
      else this.#plainQueriesByEntity.set(key, [query]);
    }
    const storage = compiledProjectionPayload<StorageTargetPayloadV1>(
      compiled,
      PROJECTION_FAMILY_IDS.storageTarget,
    );
    const ruled = compiled.bundle.releaseManifest.projections.some(
      ({ familyId }) => familyId === PROJECTION_FAMILY_IDS.formulaRule,
    )
      ? parseFormulaValidationBindings(
          compiledProjectionPayload(
            compiled,
            PROJECTION_FAMILY_IDS.formulaRule,
          ),
        )
      : [];
    for (const { linkRelationIds } of ruled)
      for (const relationId of linkRelationIds ?? [])
        this.#ruledLinks.add(relationId);
    this.#relations = storage.relations;
    this.#storageEntities = storage.entities;
    this.#storage = storage;
    const definition = compiled.normalizedDefinitionBytes
      ? designInUse(
          parseNormalizedApplicationPackageJson(
            compiled.normalizedDefinitionBytes,
          ),
        )
      : null;
    this.#design = definition as DesignWords | null;
    if (definition)
      for (const entry of quantityEntries(definition))
        this.#quantityEntrySets.push([
          entry.entityId,
          entry.unit.entityId,
          entry.conversion.entityId,
          ...(entry.owner ? [entry.owner.entityId] : []),
        ]);
    // Construct headers that their declared ranked tables can match, including
    // headers arranged separately by archive-restriction and relation probes.
    for (const operation of this.#operations) {
      for (const rule of pricedValues(
        operation.inputContract?.resolvedValues,
      )) {
        const customer = pricedCustomer(rule, view.projections.surface.payload);
        if (customer) this.#pricedCustomers.set(customer.fieldId, customer);
        this.#resolverHeaderValues.set(
          rule.sourceByHeader.headerFieldId,
          rule.sourceByHeader.cases[0]!.value,
        );
        // A date-only header entry uses the same civil input as the document editor.
        const date = rule.selectionPolicy?.headerDateFieldId;
        if (date && !storage.entities.some((e) => dateTimeCheck(e, date)))
          this.#resolverHeaderValues.set(date, '2026-01-01');
        for (const match of rule.tables.match) {
          if ('allowedValues' in match && match.allowedValues?.length)
            this.#resolverHeaderValues.set(
              match.fieldId,
              match.allowedValues[0]!,
            );
          if (
            'headerFieldId' in match &&
            match.options?.length &&
            !match.options.some(
              (option) =>
                option.label ===
                this.#resolverHeaderValues.get(match.headerFieldId),
            )
          ) {
            this.#resolverHeaderValues.set(
              match.headerFieldId,
              match.options[0]!.label,
            );
          }
        }
      }
    }

    // The immutable application lineage includes releases compiled before any
    // query elected ADR-0031's v4 operand. Once a release elects the contract,
    // storage becomes the independent authority for the complete required set:
    // removing one elected query from the catalog cannot remove its storage
    // reader root from this probe.
    this.#requiredLegalEntityScopeQueryIds = Object.freeze(
      this.#queries.some((query) => query.legalEntityScope !== undefined)
        ? [
            ...new Set(
              storage.entities
                .filter(
                  (entity) =>
                    entity.lifecycle === 'active' &&
                    entity.legalEntity?.familyClassification === 'entityOwned',
                )
                .flatMap((entity) => entity.consumerWriterRoots.readerQueryIds),
            ),
          ].toSorted(compare)
        : [],
    );
    for (const scenario of plan.scenarios) {
      if (scenario.kind === 'coupledRecord') {
        this.#coupledPlans.set(scenario.subjectId, scenario);
        for (const d of (scenario.witness as CoupledRecordWitness).defaults)
          this.#fixtureEntities.add(d.entityId);
        this.#fixtures.set(
          scenario.subjectId,
          scenario.witness as CoupledRecordWitness,
        );
        // The witness names the subject, unit, conversion and owner too.
        const witness = scenario.witness as CoupledRecordWitness;
        this.#quantityEntrySets.push([
          ...witness.defaults.flatMap((d) => [
            d.entityId,
            ...d.arrange.map((a) => a.entityId),
          ]),
          ...witness.prerequisites.map((p) => p.entityId),
          witness.prerequisite.entityId,
        ]);
      }
      if (scenario.kind === 'uniquenessFold')
        this.#probeableUniqueFields.add(scenario.subjectId);
      if (scenario.kind === 'formulaValidation') {
        this.#formulaFixtures.set(
          scenario.subjectId,
          lowerFormulaVerificationFixtures(
            scenario.formulaWitnesses as FormulaWitnesses,
          ),
        );
        continue;
      }
      if (scenario.kind !== 'searchableExclusion') continue;
      const excluded = this.#excludedFieldsByEntity.get(scenario.entityId);
      if (excluded) excluded.add(scenario.subjectId);
      else {
        this.#excludedFieldsByEntity.set(
          scenario.entityId,
          new Set([scenario.subjectId]),
        );
      }
    }
  }

  async execute(scenario: VerificationScenario) {
    const token = this.#token(scenario.kind);
    switch (scenario.kind) {
      case 'coupledRecord':
        return this.#coupledRecord(scenario, token);
      case 'declaredEvidence':
        return this.#declaredEvidence(scenario, token);
      case 'enumReject':
        return this.#enumReject(scenario, token);
      case 'formulaValidation':
        return this.#formulaValidation(scenario, token);
      case 'resolverAuthority':
        return this.#resolverAuthority(scenario, token);
      case 'searchableExclusion':
        return this.#searchableExclusion(scenario, token);
      case 'typedErrorSurface':
        return this.#typedErrorSurface(scenario, token);
      case 'uniquenessExact':
      case 'uniquenessFold':
        return this.#uniqueField(scenario, token);
      case 'archiveRestrict':
        return this.#archiveRestrict(scenario, token);
      case 'moveApprovalRefusal':
        return this.#moveApprovalRefusal(scenario, token);
      case 'linkedStepWitness':
        return this.#linkedStepWitness(scenario, token);
    }
  }

  /**
   * ADR-0031 §5: verification asks no business question. It invokes every
   * scope-declaring query through the real pinned gateway with the operand
   * omitted and requires that contract's exact typed refusal before scenario
   * execution or derivation can admit the candidate.
   */
  async verifyLegalEntityScopeOmissions(): Promise<void> {
    const queriesToProbe = new Map(
      this.#queries
        .filter((query) => query.legalEntityScope !== undefined)
        .map((query) => [query.queryId, query]),
    );
    for (const queryId of this.#requiredLegalEntityScopeQueryIds) {
      const query = this.#queries.find(
        (candidate) => candidate.queryId === queryId,
      );
      if (!query) {
        throw failure(
          'VERIFICATION_LEGAL_ENTITY_SCOPE_QUERY_MISSING',
          `entity-owned storage requires a scoped query that is absent from the compiled catalog: ${queryId}`,
        );
      }
      if (!query.legalEntityScope) {
        throw failure(
          'VERIFICATION_LEGAL_ENTITY_SCOPE_CONTRACT_MISSING',
          `entity-owned storage query does not declare a legal-entity scope: ${queryId}`,
        );
      }
      queriesToProbe.set(query.queryId, query);
    }
    for (const query of [...queriesToProbe.values()].toSorted((left, right) =>
      compare(left.queryId, right.queryId),
    )) {
      try {
        await this.#invokeScopeOmissionQuery(query);
      } catch (error) {
        if (
          error instanceof MalformedLegalEntityScopeArgumentError &&
          error.code === 'SEMANTIC_QUERY_LEGAL_ENTITY_SCOPE_INVALID' &&
          error.reason === 'selection-omitted'
        ) {
          continue;
        }
        throw error;
      }
      throw failure(
        'VERIFICATION_LEGAL_ENTITY_SCOPE_OMISSION_NOT_REFUSED',
        `scope-declaring query accepted an omitted legal-entity operand: ${query.queryId}`,
      );
    }
  }

  /**
   * Archives every record verification created, reading each through its
   * entity's first plain get that returns any live record by id
   * (`returnsAnyLiveRecordById`). A record it cannot read -- no such get, or an
   * answer that is neither the record nor `not-found` -- is refused by name,
   * not skipped, once every record that can be read is archived.
   *
   * PUBLISH-SPEED-3-CLEANUP: records are archived in dependency order
   * (`cleanupPlan`: children before parents along every compiled storage
   * relation, strongly connected and guard-coupled entities as one group,
   * newest first inside a group) on at most three workers. Each record takes
   * exactly the serial steps (`#archiveProbeRecord`). Nothing is retried but a
   * deadlock victim's transaction, once (`deadlockRetryNotice`): the
   * first refusal or timeout stops the hand-out, the archives in flight
   * settle, and then it is thrown.
   */
  async archiveProbeRecords(): Promise<void> {
    return this.#archiveRecords([...this.#createdRecords], null);
  }

  /** PUBLISH-RETRY-1: salts this attempt's probe tokens (see `#token`). */
  beginRetryAttempt(): void {
    this.#attemptSalt ||= randomUUID();
  }

  /**
   * PUBLISH-RETRY-1: archives the leftovers of earlier, unfinished
   * verifications through the same dependency-ordered cleanup and the same
   * per-record steps as `archiveProbeRecords`. A leftover is read in the
   * company its create recorded, which must itself be a record a
   * verification created (`findings.proven`). A quantity entry with an
   * entered quantity is cleared first with its witness's clear, as the
   * accepted fixture record is. Just before each archive its change
   * documents are read again (review H3): any written since its proof is a
   * change by someone else, refused as touched; otherwise it is archived at
   * the row revision just read. `records` are the leftovers to archive now
   * (of one release).
   * Returns those whose record type this candidate does not have (an
   * abandoned draft's own types): left for a later verification whose
   * release has them.
   */
  async archiveLeftoverProbeRecords(
    findings: LeftoverFindings,
    leftovers: readonly LeftoverRecord[],
  ): Promise<readonly LeftoverRecord[]> {
    const entities = new Set(
      this.#storageEntities.map((entity) => entity.entityId),
    );
    const master = this.#storageEntities.find(
      (entity) => entity.legalEntityMaster !== undefined,
    )?.entityId;
    for (const record of findings.proven)
      if (record.entityId === master)
        this.#arrangedLegalEntityIds.add(record.recordId);
    const skipped = leftovers.filter(
      (record) => !entities.has(record.entityId),
    );
    const proofs = new Map<string, string>();
    const records = leftovers
      .filter((record) => entities.has(record.entityId))
      .map((record): VerificationRecord =>
        Object.freeze({
          entityId: record.entityId,
          legalEntityId: record.legalEntityId,
          recordId: record.recordId,
          relations: Object.freeze({}),
          values: Object.freeze({}),
        }),
      );
    const clears = new Map<string, Record<string, unknown>>();
    for (const scenario of this.#coupledPlans.values()) {
      const witness = this.#fixtures.get(scenario.subjectId);
      if (!witness) continue;
      clears.set(
        scenario.entityId,
        this.#resolveInput(witness.clear, new Map()).values,
      );
    }
    for (const record of leftovers)
      proofs.set(recordKey(record), record.documents);
    await this.#archiveRecords(records, { clears, proofs });
    return skipped;
  }

  async #archiveRecords(
    records: VerificationRecord[],
    leftover: LeftoverArchive | null,
  ): Promise<void> {
    const leftoverClears = leftover?.clears ?? null;
    const entityIds = [
      ...this.#storageEntities.map((entity) => entity.entityId),
      ...records.map((record) => record.entityId),
    ];
    const order = verificationCleanupOrder(
      {
        entityIds,
        relations: this.#relations,
        surfacePayload: this.view.projections.surface.payload,
        masterEntityId:
          this.#storageEntities.find(
            (entity) => entity.legalEntityMaster !== undefined,
          )?.entityId ?? null,
        companyEntityIds: this.#storageEntities
          .filter((entity) => Boolean(entity.legalEntity))
          .map((entity) => entity.entityId),
        quantityEntries: this.#quantityEntrySets,
        fixtureEntityIds: leftoverClears
          ? [
              ...new Set(
                records
                  .map((record) => record.entityId)
                  .filter((entityId) => leftoverClears.has(entityId)),
              ),
            ]
          : [...this.#observedFixtures.values()].map(
              (fixture) => fixture.record.entityId,
            ),
        stockHolds: this.#stockHolds(),
        totalled: this.#totalledHeaders(),
      },
      serialVerificationCleanup.getStore() === true,
    );
    const workers =
      order.serialReason === null
        ? cleanupWorkers(this.pool as unknown as CleanupPool, order.nested)
        : 1;
    // A2: the fixture each record clears, indexed once (the first observed
    // fixture of the record, as the linear search found it).
    this.#fixtureIndex = new Map();
    if (!leftoverClears)
      for (const fixture of this.#observedFixtures.values()) {
        const key = recordKey(fixture.record);
        if (!this.#fixtureIndex.has(key)) this.#fixtureIndex.set(key, fixture);
      }
    this.#fixtureClears = 0;
    const unreadable: { at: number; reason: string }[] = [];
    let at = records.length;
    const slots = new Map<VerificationRecord, number[]>();
    for (const record of [...records].reverse()) {
      at--;
      const seen = slots.get(record);
      if (seen) seen.push(at);
      else slots.set(record, [at]);
    }
    const fault = verificationCleanupFault.getStore();
    const watch = watchConnectionWaits(this.pool as unknown as CleanupPool);
    let archived = 0;
    let inFlight = 0;
    let maxInFlight = 0;
    let deadlockRetries = 0;
    try {
      await deadlockRetryNotice.run(
        (error) => {
          deadlockRetries++;
          console.warn(
            `VERIFICATION_CLEANUP_DEADLOCK_RETRY: an archive was a deadlock victim and its whole transaction was retried once with the same idempotency key (${error.message})`,
          );
        },
        () =>
          archiveInDependencyOrder(
            records,
            order.plan,
            workers,
            async (record) => {
              inFlight++;
              maxInFlight = Math.max(maxInFlight, inFlight);
              try {
                await fault?.(archived);
                const reason = await Promise.race([
                  this.#archiveProbeRecord(record, leftover),
                  watch.wait,
                ]);
                const slot = slots.get(record)!.shift()!;
                if (reason !== null) unreadable.push({ at: slot, reason });
                archived++;
              } finally {
                inFlight--;
              }
            },
          ),
      );
    } finally {
      watch.stop();
      cleanupReports.getStore()?.push(
        Object.freeze({
          serialReason: order.serialReason,
          groups: order.plan.groups.length,
          workers,
          created: records.length,
          archived,
          fixtureClears: this.#fixtureClears,
          maxInFlight,
          deadlockRetries,
          ...(leftoverClears
            ? {
                leftovers: records.length,
                leftoverNames: records.slice(0, 20).map(recordName),
              }
            : {}),
        }),
      );
    }
    if (unreadable.length > 0) {
      // Newest first, as the serial cleanup named them.
      unreadable.sort((a, b) => b.at - a.at);
      throw failure(
        'VERIFICATION_PROBE_RECORD_UNREADABLE',
        `verification could not read its probe records to archive them: ${unreadable.map((entry) => entry.reason).join('; ')}`,
      );
    }
    // Review M4: every record verification created went through the archive.
    if (archived !== records.length)
      throw failure(
        'VERIFICATION_CLEANUP_INCOMPLETE',
        `verification archived ${archived} of the ${records.length} probe records it created`,
      );
  }

  /** Each stock-holding binding's host, line and reservation entity. */
  #stockHolds(): CleanupFacts['stockHolds'] {
    const holding = lineStockBindings(this.view.projections.operation.payload)
      .map(({ binding }) => binding)
      .filter(
        ({ host }) => host.hold !== undefined || host.orderedOn !== undefined,
      );
    if (!holding.length) return [];
    let reservation: string | null = null;
    try {
      reservation =
        stockHoldBinding(this.#storage)?.reservation.entityId ?? null;
    } catch {
      reservation = null;
    }
    return holding.map((binding) => ({
      host: binding.host.entity,
      line: binding.host.lineEntity,
      reservation,
    }));
  }

  /** Each line entity's totalled header entities (`lockTotalledParents`). */
  #totalledHeaders(): CleanupFacts['totalled'] {
    const byLine = new Map<string, Set<string> | null>();
    for (const operation of this.#operations) {
      if (operation.effect.kind === 'registeredCapabilityEffect') continue;
      const totalled = (
        operation.inputContract as
          | { totalledRelations?: readonly { relationId?: unknown }[] }
          | undefined
      )?.totalledRelations;
      if (!totalled?.length) continue;
      const line = operation.effect.entity.targetId;
      let headers: Set<string> | null = byLine.has(line)
        ? byLine.get(line)!
        : new Set<string>();
      for (const { relationId } of totalled) {
        const relation = this.#relations.find(
          (candidate) =>
            candidate.relationId === relationId &&
            candidate.sourceEntityId === line,
        );
        if (!relation) headers = null;
        else headers?.add(relation.targetEntityId);
      }
      byLine.set(line, headers);
    }
    return [...byLine].map(([lineEntityId, headers]) => ({
      lineEntityId,
      headerEntityIds: headers ? [...headers].sort() : null,
    }));
  }

  /**
   * One probe record's cleanup, the serial steps unchanged: the readability
   * get, the fixture clear, the audited archive. Returns why the record could
   * not be read, or null once it is archived (or a probe already archived it).
   */
  async #archiveProbeRecord(
    record: VerificationRecord,
    leftover: LeftoverArchive | null = null,
  ): Promise<string | null> {
    const leftoverClears = leftover?.clears ?? null;
    const get = this.#findQueryForEntity(
      record.entityId,
      'get',
      returnsAnyLiveRecordById,
    );
    if (!get) {
      return `${record.recordId} of ${record.entityId}, which has no get that returns any live record by id`;
    }
    const current = await this.#invokeQuery(
      get,
      { recordId: record.recordId },
      record,
    );
    // The get runs, so it finds a live record by id: `not-found` means a
    // probe archived the record already, and nothing else does. Any other
    // answer is no evidence of that.
    if (
      isRecord(current) &&
      current.outcome === 'not-found' &&
      Array.isArray(current.records) &&
      current.records.length === 0
    ) {
      return null;
    }
    const row =
      isRecord(current) &&
      current.outcome === 'exact' &&
      Array.isArray(current.records)
        ? current.records.find(
            (candidate) =>
              isRecord(candidate) && candidate.recordId === record.recordId,
          )
        : null;
    if (!isRecord(row) || !Number.isSafeInteger(row.revision)) {
      return `${record.recordId} of ${record.entityId} through ${get.queryId} (${queryAnswer(current)})`;
    }
    let revision = Number(row.revision);
    // Review H3 (replacing the M1 revision rule): a leftover's change
    // documents are read again now, after its row revision; one written since
    // its proof (a person's edit always writes one) refuses it as touched,
    // by name. Otherwise it is archived at the row revision just read, as the
    // normal cleanup does: a line write that refreshed its header's stored
    // totals moved the header's revision with no change document of its own.
    // An edit after this read moves the revision, and the archive (or the
    // clear) answers a conflict, caught below as touched.
    const proof = leftover?.proofs.get(recordKey(record));
    const touched = (why: string) =>
      refusal(
        'VERIFICATION_PROBE_RECORDS_TOUCHED',
        `${recordName(record)} (${why})`,
      );
    if (proof !== undefined) {
      const documents = await withTrustedRequestTransaction(
        this.pool,
        this.context,
        (client) => recordChangeDocuments(client, this.context, record),
      );
      if (changeDocumentsProof(documents) !== proof)
        throw touched(
          `a change document was written to it after its proof (${String(documents.length)} now, last revision ${String(documents.at(-1)?.revision ?? 0)})`,
        );
    }
    const moved = async (error: unknown): Promise<never> => {
      if (proof !== undefined) {
        const now = await this.#invokeQuery(
          get,
          { recordId: record.recordId },
          record,
        );
        const after =
          isRecord(now) && Array.isArray(now.records)
            ? now.records.find(
                (candidate) =>
                  isRecord(candidate) && candidate.recordId === record.recordId,
              )
            : null;
        if (isRecord(after) && Number(after.revision) !== revision)
          throw touched(
            `its revision moved to ${String(after.revision)} while it was being cleared`,
          );
      }
      throw error;
    };
    const fixture = leftoverClears
      ? leftoverFixture(leftoverClears.get(record.entityId), row.values)
      : this.#fixtureIndex.get(recordKey(record));
    if (fixture) {
      const cleared = await this.#invokeEffect(
        record.entityId,
        'updateRecordEffect',
        {
          recordId: record.recordId,
          expectedRevision: revision,
          patch: fixture.clear,
        },
      ).catch(moved);
      if (cleared.outcome !== 'succeeded')
        throw failure(
          'VERIFICATION_FIXTURE_MISMATCH',
          'Fixture cleanup failed',
        );
      this.#fixtureClears++;
      revision++;
    }
    await this.#invokeEffect(record.entityId, 'archiveRecordEffect', {
      expectedRevision: revision,
      recordId: record.recordId,
    }).catch(moved);
    return null;
  }

  async #declaredEvidence(scenario: VerificationScenario, token: string) {
    const invocation = scenario.invocation as
      { operation?: { targetId?: string } } | { query?: { targetId?: string } };
    const queryId = 'query' in invocation ? invocation.query?.targetId : null;
    if (queryId) {
      const query = this.#requiredQuery(queryId);
      if (
        query.queryType === 'list' &&
        this.#requiredStorageEntity(scenario.entityId).confirmedFact &&
        scenario.evidenceKind === 'provider' &&
        scenario.expectedOutcome === 'succeeds'
      ) {
        // An approved-only fact has no create to arrange. Execute its declared
        // scoped List against an isolated company and observe the actual result.
        const company = await this.#verificationWorkingCompany(token);
        const response = await this.#dispatchQuery(
          query,
          verificationReadBackArguments(
            query,
            {},
            company,
            this.#arrangedLegalEntityIds,
          ),
        );
        if (
          !('records' in response) ||
          response.outcome !== 'exact' ||
          response.records.length !== 0
        ) {
          throw failure(
            'VERIFICATION_CONFIRMED_FACT_LIST_INVALID',
            'a new company must read its own empty fact list',
          );
        }
        return { positiveProbe: response };
      }
      if (query.queryType === 'aggregate') {
        return {
          positiveProbe: await executeAggregateVerificationProbe(query, () =>
            this.#invokeScopeOmissionQuery(query),
          ),
        };
      }
    }
    const record = await this.#create(scenario.entityId, token);
    if (scenario.evidenceKind === 'recovery') {
      const archived = await this.#invokeEffect(
        scenario.entityId,
        'archiveRecordEffect',
        { expectedRevision: 1, recordId: record.recordId },
      );
      const restored = await this.#invokeEffect(
        scenario.entityId,
        'restoreRecordEffect',
        { expectedRevision: 2, recordId: record.recordId },
      );
      return { positiveProbe: { archived, restored } };
    }
    if (queryId) {
      return {
        positiveProbe: await this.#invokeQueryById(queryId, record, token),
      };
    }
    const operationId =
      'operation' in invocation ? invocation.operation?.targetId : null;
    if (operationId) {
      const operation = this.#requiredOperation(operationId);
      if (operation.effect.kind === 'registeredCapabilityEffect') {
        const expectedRefusal = this.capabilityVerificationRefusals.get(
          operation.effect.capability.targetId,
        );
        if (
          scenario.expectedOutcome !== 'fails' ||
          typeof scenario.expectedDiagnosticCode !== 'string' ||
          !expectedRefusal ||
          scenario.expectedDiagnosticCode !== expectedRefusal.code
        ) {
          throw failure(
            'VERIFICATION_CAPABILITY_REFUSAL_CONTRACT_INVALID',
            `capability operation ${operationId} must declare its exact refusal`,
          );
        }
        return {
          positiveProbe: await captureDeclaredCapabilityRefusal(
            this.#invokeOperation(operation, {
              expectedRevision: 1,
              recordId: record.recordId,
            }),
            expectedRefusal,
            operationId,
          ),
        };
      }
      return {
        positiveProbe: await this.#invokeOperation(
          operation,
          operation.effect.kind === 'createRecordEffect'
            ? await this.#createInput(scenario.entityId, token)
            : { expectedRevision: 1, recordId: record.recordId },
        ),
      };
    }
    throw failure(
      'VERIFICATION_DECLARED_INVOCATION_INVALID',
      'declared verification scenario has no executable invocation',
    );
  }

  async #enumReject(scenario: VerificationScenario, token: string) {
    const record = await this.#create(scenario.entityId, token);
    const field = this.#requiredField(scenario.entityId, scenario.subjectId);
    // REAL-FAULTS-1: a choice that is fixed once is written only when the
    // record is made, and the record above was made with one of its options.
    if (
      this.#operations.some(({ inputContract }) =>
        inputContract?.createOnlyFieldIds?.includes(scenario.subjectId),
      )
    )
      return {
        negativeProbe: await this.#captureRejection(
          this.#create(scenario.entityId, `${token}-undeclared`, {
            [scenario.subjectId]: `${scenario.subjectId}.not-declared`,
          }),
          ['MODULE_ENUM_VALUE_INVALID'],
        ),
        positiveProbe: { created: record.values[scenario.subjectId] },
      };
    const rejected = await this.#captureRejection(
      this.#invokeEffect(scenario.entityId, 'updateRecordEffect', {
        expectedRevision: 1,
        patch: { [scenario.subjectId]: `${scenario.subjectId}.not-declared` },
        recordId: record.recordId,
      }),
      ['MODULE_ENUM_VALUE_INVALID'],
    );
    const accepted = await this.#invokeEffect(
      scenario.entityId,
      'updateRecordEffect',
      {
        expectedRevision: 1,
        // FACTS-OF-DATES-1: where a rule reads this choice, the option its own
        // passing example has.
        patch: {
          [scenario.subjectId]:
            this.#formulaFixtures.get(
              this.#createOperation(scenario.entityId).operationId,
            )?.satisfying.values[scenario.subjectId] ?? field.enumOptionIds[0],
        },
        recordId: record.recordId,
      },
    );
    return { negativeProbe: rejected, positiveProbe: accepted };
  }

  async #formulaValidation(scenario: VerificationScenario, token: string) {
    const { satisfying, violating } = this.#formulaFixtures.get(
      scenario.subjectId,
    )!;
    const operation = this.#requiredOperation(
      satisfying.invocation.operationId,
    );
    const entityId = scenario.entityId;
    const arrangeRelations = async (
      fixture: FormulaFixtures['satisfying'],
      fixtureToken: string,
    ) => {
      const references: Record<string, string> = {};
      for (const [relationId, values] of Object.entries(
        fixture.relatedValues,
      )) {
        if (!values) {
          // Left empty on purpose: the default example must not fill it.
          if (this.#ruledLinks.has(relationId)) references[relationId] = '';
          continue;
        }
        const relation = this.#relations.find(
          (candidate) =>
            candidate.relationId === relationId &&
            candidate.sourceEntityId === entityId,
        );
        if (!relation)
          throw failure(
            'VERIFICATION_FORMULA_RULE_MISMATCH',
            'The example refers to an unavailable relation.',
          );
        const record = await this.#linkedRecord(
          relationId,
          relation.targetEntityId,
          arrangementPathToken(fixtureToken, relationId),
          fixture,
        );
        references[relationId] = record.recordId;
      }
      return references;
    };
    const prepare = async (
      fixture: FormulaFixtures['satisfying'],
      fixtureToken: string,
    ) => {
      const relations = await arrangeRelations(fixture, fixtureToken);
      if (fixture.invocation.kind === 'create')
        return this.#createInput(
          entityId,
          fixtureToken,
          fixture.values,
          relations,
          [],
          operation,
        );
      const prior = await this.#create(
        entityId,
        fixtureToken,
        fixture.previousValues,
        relations,
      );
      // X7: an update witness's civil text is a whole typed date-time
      // entry, exactly as a create's is (a date-time compared with another
      // is witnessed on update too).
      const storageEntity = this.#requiredStorageEntity(entityId);
      return {
        recordId: prior.recordId,
        expectedRevision: 1,
        patch: Object.fromEntries(
          Object.entries(fixture.values)
            // What is fixed once stands as it was made: no edit names it.
            .filter(
              ([fieldId]) =>
                !operation.inputContract.createOnlyFieldIds?.includes(fieldId),
            )
            .map(([fieldId, value]) => [
              fieldId,
              dateTimeFixtureValue(storageEntity, fieldId, value),
            ]),
        ),
      };
    };
    const positiveProbe =
      satisfying.invocation.kind === 'create'
        ? await this.#create(
            entityId,
            `${token}-accept`,
            satisfying.values,
            await arrangeRelations(satisfying, `${token}-accept`),
            [],
            operation,
          )
        : await this.#invokeOperation(
            operation,
            await prepare(satisfying, `${token}-accept`),
          );
    const negativeProbe = [];
    for (const [index, example] of violating.entries()) {
      const input = await prepare(example, `${token}-refuse-${index}`);
      const before = await this.#formulaRow(entityId, input.recordId);
      if ((before === null) !== (example.invocation.kind === 'create'))
        throw failure(
          'VERIFICATION_FORMULA_FIXTURE_MISSING',
          'The formula probe target does not have its required initial state.',
        );
      const refused = await this.#captureRejection(
        this.#invokeOperation(operation, input),
        [example.refusalCode],
        example.message,
      );
      if (refused.subjectId !== example.ruleId)
        throw failure(
          'VERIFICATION_FORMULA_RULE_MISMATCH',
          `Verification refused a different rule for ${operation.operationId}.`,
        );
      const after = await this.#formulaRow(entityId, input.recordId);
      if (after !== before) {
        if (before === null)
          this.#createdRecords.push(
            this.#arrangedRecord(entityId, operation, input),
          );
        throw failure(
          'VERIFICATION_FORMULA_TARGET_CHANGED',
          `The refused ${operation.operationId} changed its target.`,
        );
      }
      negativeProbe.push(refused);
    }
    return { positiveProbe, negativeProbe };
  }

  // A projected get may omit fields or hide archived rows. Compare the complete
  // stored image, including revision, in PostgreSQL's lossless text form.
  #formulaRow(entityId: string, recordId: unknown): Promise<string | null> {
    const entity = this.#requiredStorageEntity(entityId);
    return withTrustedRequestTransaction(this.pool, this.context, (client) =>
      withModuleRuntimeRole(client, async () => {
        const result = await client.query<{ image: string }>(
          `SELECT to_jsonb(target)::text AS image
             FROM north_star_module.${escapeIdentifier(entity.physicalTableName)} AS target
            WHERE tenant_id = $1 AND environment_id = $2 AND ${escapeIdentifier(entity.recordIdentity.column)} = $3`,
          [this.context.tenantId, this.context.environmentId, recordId],
        );
        return result.rows[0]?.image ?? null;
      }),
    );
  }

  async #resolverAuthority(scenario: VerificationScenario, token: string) {
    const record = await this.#create(scenario.entityId, token);
    const query = this.#requiredQuery(scenario.subjectId);
    const match = query.resolveMatchKeys[0];
    if (!match) {
      throw failure(
        'VERIFICATION_RESOLVER_KEY_MISSING',
        'resolver verification scenario has no compiled match key',
      );
    }
    const resolved = await this.#invokeQuery(
      query,
      { text: String(record.values[match.fieldId]) },
      record,
    );
    if (
      !isRecord(resolved) ||
      (resolved.outcome !== 'exact' && resolved.outcome !== 'ambiguous')
    ) {
      throw failure(
        'VERIFICATION_RESOLVER_POSITIVE_FAILED',
        `resolver ${scenario.subjectId} did not return an authoritative positive outcome for ${String(record.values[match.fieldId])}: ${canonicalize(resolved)}`,
      );
    }
    const missing = await this.#invokeQuery(
      query,
      { text: `missing-${token}` },
      record,
    );
    if (!isRecord(missing) || missing.outcome !== 'not-found') {
      throw failure(
        'VERIFICATION_RESOLVER_NEGATIVE_FAILED',
        'resolver did not return not-found for the negative probe',
      );
    }
    return { negativeProbe: missing, positiveProbe: resolved };
  }

  async #searchableExclusion(scenario: VerificationScenario, token: string) {
    const storageEntity = this.#requiredStorageEntity(scenario.entityId);
    const subjectColumn = storageEntity.columns.find(
      (column) => column.canonicalFieldId === scenario.subjectId,
    );
    const optionalFieldRelation = subjectColumn
      ? this.#relations.find(
          (relation) =>
            relation.sourceEntityId === scenario.entityId &&
            relation.relationColumn.origin === 'field' &&
            relation.relationColumn.nullable &&
            relation.relationColumn.physicalName === subjectColumn.physicalName,
        )
      : undefined;
    const relationOverrides: Record<string, string> = {};
    if (optionalFieldRelation) {
      const { relationId, targetEntityId } = optionalFieldRelation;
      const target = await this.#linkedRecord(
        relationId,
        targetEntityId,
        arrangementPathToken(token, relationId),
        this.#passingExample(
          this.#createOperation(scenario.entityId).operationId,
          { [relationId]: 'filled' },
        ),
        [scenario.entityId],
      );
      relationOverrides[optionalFieldRelation.relationId] = target.recordId;
    }
    const plan = [...this.#coupledPlans.values()].find(
      (s) =>
        s.entityId === scenario.entityId &&
        this.#fixtures
          .get(s.subjectId)!
          .observedFields.includes(scenario.subjectId),
    );
    if (plan) await this.#coupledRecord(plan, token);
    const record =
      (plan && this.#observedFixtures.get(plan.subjectId)?.record) ??
      (await this.#create(
        scenario.entityId,
        token,
        {},
        relationOverrides,
        [],
        this.#createOperation(scenario.entityId),
        scenario.subjectId,
      ));
    const excludedValue = record.values[scenario.subjectId];
    if (excludedValue === undefined) {
      throw failure(
        'VERIFICATION_EXCLUDED_FIELD_VALUE_MISSING',
        'search exclusion probe could not populate its subject field',
      );
    }
    const witness = await this.#searchWitness(scenario.entityId, record);
    if (!hasRecord(witness.included, record.recordId)) {
      throw failure(
        'VERIFICATION_SEARCH_POSITIVE_FAILED',
        `searchable field ${witness.positiveFieldId} did not return record ${record.recordId} through ${witness.search.queryId}: ${canonicalize(witness.included)}`,
      );
    }
    const excluded = await this.#invokeQuery(
      witness.search,
      { text: String(excludedValue) },
      record,
    );
    if (
      !hasNoRecords(excluded) &&
      !this.#foundByAnotherField(
        scenario,
        witness.search,
        excluded,
        excludedValue,
      )
    ) {
      throw failure(
        'VERIFICATION_SEARCH_EXCLUSION_FAILED',
        `excluded field value was searchable: ${scenario.subjectId}`,
      );
    }
    return {
      negativeProbe: excluded,
      positiveProbe: {
        constructibilityFindings: this.constructibilityFindings,
        searchWitness: {
          entityId: scenario.entityId,
          fieldId: witness.positiveFieldId,
          recordObserved: true,
        },
      },
    };
  }

  /**
   * The search and positive field a search-exclusion probe reads through,
   * with the search's answer for that field's value. Every pair of a plain
   * search of the entity that the gateway executes and a positive field it
   * selects (a text or enum input, or an assigned number, that the plan does
   * not exclude from search) is read in turn: searches whose filter restricts
   * nothing (`restrictsNothing`) first, then the others, each in catalog
   * order; within a search, fields whose arranged value is the record's own
   * (text inputs, then assigned numbers) before enums, whose value other
   * records share. The first pair whose answer holds the arranged record is
   * used. A pair whose answer lacks it -- a filter that excludes the record,
   * or a capped result filled by other records -- is passed over; when every
   * pair is, no search can witness the probe.
   */
  /**
   * FORMULAS-1: a value worked out from other fields may stand in one of them
   * (the first two letters of a searchable code), so a search for it finds the
   * record by that field, as it should. Such a hit counts only where the value
   * really stands in a searchable field of every record that was found; any
   * other hit still says that the excluded field was searched.
   */
  #foundByAnotherField(
    scenario: VerificationScenario,
    search: VerificationQueryContract,
    found: unknown,
    value: unknown,
  ): boolean {
    const { inputContract } = this.#createOperation(scenario.entityId);
    if (
      !inputContract.derivedFields?.some(
        ({ fieldId }) => fieldId === scenario.subjectId,
      ) ||
      !isRecord(found) ||
      !Array.isArray(found.records)
    )
      return false;
    const excluded = this.#excludedFieldsByEntity.get(scenario.entityId);
    const searched = search.selections
      .map(({ fieldId }) => fieldId)
      .filter(
        (fieldId) =>
          fieldId !== scenario.subjectId && excluded?.has(fieldId) !== true,
      );
    const wanted = unicodeCaseFold(String(value));
    return found.records.every(
      (record) =>
        isRecord(record) &&
        isRecord(record.values) &&
        searched.some((fieldId) => {
          const held = (record.values as Record<string, unknown>)[fieldId];
          return (
            typeof held === 'string' && unicodeCaseFold(held).includes(wanted)
          );
        }),
    );
  }

  async #searchWitness(
    entityId: string,
    record: VerificationRecord,
  ): Promise<{
    readonly included:
      SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope;
    readonly positiveFieldId: string;
    readonly search: VerificationQueryContract;
  }> {
    const executed = this.#queries.filter(
      (candidate) =>
        candidate.sourceEntityId === entityId &&
        candidate.queryType === 'search' &&
        candidate.readModel === undefined &&
        gatewayExecutes(candidate),
    );
    if (executed.length === 0) {
      throw failure(
        'VERIFICATION_QUERY_MISSING',
        `compiled search query of ${entityId} that gatewayExecutes admits is missing`,
      );
    }
    const excludedFieldIds = this.#excludedFieldsByEntity.get(entityId);
    const createOperation = this.#createOperation(entityId);
    const pairs = [
      ...executed.filter((search) => restrictsNothing(search)),
      ...executed.filter((search) => !restrictsNothing(search)),
    ].flatMap((search) => {
      const selectedFieldIds = new Set(
        search.selections.map((selection) => selection.fieldId),
      );
      const inputs = createOperation.inputContract.fields.filter(
        (field) =>
          selectedFieldIds.has(field.fieldId) &&
          !excludedFieldIds?.has(field.fieldId),
      );
      // A server-assigned number is text the create stored and read back.
      const assigned = (
        createOperation.inputContract.assignedFields ?? []
      ).filter(
        (number) =>
          selectedFieldIds.has(number.fieldId) &&
          !excludedFieldIds?.has(number.fieldId),
      );
      return [
        ...inputs.filter((field) => field.fieldKind === 'textFieldType'),
        ...assigned,
        ...inputs.filter((field) => field.fieldKind === 'enumFieldType'),
      ].map((field) => ({ positiveFieldId: field.fieldId, search }));
    });
    if (pairs.length === 0) {
      throw failure(
        'VERIFICATION_SEARCHABLE_FIELD_MISSING',
        'search exclusion probe has no same-entity positive searchable field',
      );
    }
    const tried: string[] = [];
    for (const pair of pairs) {
      const included = await this.#invokeQuery(
        pair.search,
        { text: String(record.values[pair.positiveFieldId]) },
        record,
      );
      if (hasRecord(included, record.recordId)) return { ...pair, included };
      tried.push(
        `${pair.search.queryId} by ${pair.positiveFieldId} (${queryAnswer(included)})`,
      );
    }
    throw failure(
      'VERIFICATION_SEARCH_WITNESS_UNCONSTRUCTABLE',
      `no search of ${entityId} that the gateway executes returns the record verification arranged, ${record.recordId}, by a positive field; tried ${tried.join('; ')}`,
    );
  }

  async #typedErrorSurface(scenario: VerificationScenario, token: string) {
    const record = await this.#create(scenario.entityId, token);
    // The get's answer is recorded as the positive probe and nothing is
    // asserted of it, so any get the gateway executes serves.
    const get = await this.#invokeQuery(
      this.#queryForEntity(scenario.entityId, 'get', gatewayExecutes),
      { recordId: record.recordId },
      record,
    );
    const unique = this.#createOperation(
      scenario.entityId,
    ).inputContract.fields.find(
      (field) =>
        field.normalization !== 'none' &&
        this.#probeableUniqueFields.has(field.fieldId),
    );
    const rejection = unique
      ? await this.#captureRejection(
          this.#create(
            scenario.entityId,
            `${token}-duplicate`,
            {
              [unique.fieldId]: record.values[unique.fieldId],
            },
            record.relations,
          ),
          ['MODULE_UNIQUE_VIOLATION'],
        )
      : await this.#captureRejection(
          this.#invokeEffect(scenario.entityId, 'updateRecordEffect', {
            expectedRevision: 1,
            patch: { unexpectedField: true },
            recordId: record.recordId,
          }),
        );
    return { negativeProbe: rejection, positiveProbe: get };
  }

  async #uniqueField(scenario: VerificationScenario, token: string) {
    const operation = this.#createOperation(scenario.entityId);
    const fold = scenario.kind === 'uniquenessFold';
    if (
      fold &&
      operation.inputContract.assignedFields?.some(
        (assigned) => assigned.fieldId === scenario.subjectId,
      )
    ) {
      return this.#assignedUniqueness(scenario, operation, token);
    }
    const field = operation.inputContract.fields.find(
      (candidate) => candidate.fieldId === scenario.subjectId,
    );
    if (
      !field ||
      field.fieldKind !== (fold ? 'textFieldType' : 'integerFieldType')
    ) {
      throw failure(
        'VERIFICATION_UNIQUENESS_FIELD_INVALID',
        `uniqueness scenario does not match input field ${scenario.subjectId}`,
      );
    }
    const value = String(
      verificationFieldValue(
        field,
        token,
        this.#requiredStorageEntity(scenario.entityId),
        this.#fixtureEntities.has(scenario.entityId) ||
          this.#excludedFieldsByEntity.has(scenario.entityId),
      ),
    );
    const original = fold ? value.toUpperCase() : value;
    const accepted = await this.#create(
      scenario.entityId,
      fold ? `${token}-upper` : `${token}-original`,
      { [scenario.subjectId]: original },
    );
    const rejected = await this.#captureRejection(
      this.#create(
        scenario.entityId,
        fold ? `${token}-lower` : `${token}-duplicate`,
        { [scenario.subjectId]: fold ? original.toLowerCase() : original },
        accepted.relations,
      ),
      ['MODULE_UNIQUE_VIOLATION'],
    );
    if (!fold && rejected.subjectId !== scenario.subjectId)
      throw failure(
        'VERIFICATION_UNIQUENESS_REFUSAL_INVALID',
        `duplicate ${scenario.subjectId} was refused for ${String(rejected.subjectId)}`,
      );
    return { negativeProbe: rejected, positiveProbe: accepted };
  }

  /**
   * A server-assigned business key (a document number) has no caller-written
   * value, so no caller can offer its key two values that fold together. The
   * probe shows the uniqueness a caller can observe: two creates store values
   * that differ under the key's case fold, and a create supplying the first
   * value in another case is refused as input, naming the field, before it
   * can reach the key. How the key folds stored numbers, and the allocator's
   * agreement with it, are exercised by the document-numbering suite.
   */
  async #assignedUniqueness(
    scenario: VerificationScenario,
    operation: VerificationOperationContract,
    token: string,
  ) {
    const first = await this.#create(scenario.entityId, `${token}-first`);
    const second = await this.#create(scenario.entityId, `${token}-second`);
    const firstValue = String(first.values[scenario.subjectId]);
    const secondValue = String(second.values[scenario.subjectId]);
    if (unicodeCaseFold(firstValue) === unicodeCaseFold(secondValue)) {
      throw failure(
        'VERIFICATION_ASSIGNED_VALUES_COLLIDED',
        `two creates were assigned the same ${scenario.subjectId}: ${firstValue}`,
      );
    }
    const variant =
      firstValue.toLowerCase() === firstValue
        ? firstValue.toUpperCase()
        : firstValue.toLowerCase();
    if (
      variant === firstValue ||
      unicodeCaseFold(variant) !== unicodeCaseFold(firstValue)
    ) {
      throw failure(
        'VERIFICATION_ASSIGNED_VARIANT_INVALID',
        `assigned ${scenario.subjectId} has no case variant: ${firstValue}`,
      );
    }
    const input = await this.#createInput(
      scenario.entityId,
      `${token}-supplied`,
    );
    const rejected = await this.#captureRejection(
      this.#invokeOperation(operation, {
        ...input,
        values: {
          ...(input.values as Record<string, unknown>),
          [scenario.subjectId]: variant,
        },
      }),
      ['MODULE_FIELD_UNSUPPORTED'],
    );
    if (rejected.subjectId !== scenario.subjectId) {
      throw failure(
        'VERIFICATION_ASSIGNED_INPUT_REFUSAL_INVALID',
        `a supplied ${scenario.subjectId} was refused for ${String(rejected.subjectId)}`,
      );
    }
    return {
      negativeProbe: rejected,
      positiveProbe: {
        assignedFieldId: scenario.subjectId,
        records: [
          { recordId: first.recordId, value: firstValue },
          { recordId: second.recordId, value: secondValue },
        ],
      },
    };
  }

  /**
   * X30-APPROVAL-BLOCK (X5): a move that declares approval is invoked on a
   * fresh record with no decision and must refuse by its one code. The
   * verifier's writer runs the same consume as every other writer (there is
   * no verification skip), so this is the release's witness that the block
   * is live in the binary that activates it.
   */
  /**
   * LINKED-STEP S1 (P7, A9): a move with a linked step. (1) No ordinary grant
   * can be minted for it, in process. (2) On a fresh verifier-created record
   * the move review answers each step exactly as it must
   * (`linkedStepWitnessProblem`, STEP-REQUIRED-1): its link is empty, or, when
   * it is required, names a record the verifier made, which never holds a
   * booking. Nothing is booked, attested, moved or handed over, and a token
   * the review comes to is never used.
   */
  async #linkedStepWitness(scenario: VerificationScenario, token: string) {
    const operation = this.#requiredOperation(scenario.subjectId);
    const catalog = parsePinnedOperationCatalog(
      this.view.projections.operation.payload,
    );
    const move = catalog.find(
      ({ operationId }) => operationId === operation.operationId,
    ) as RegisteredTransitionOperationDefinition | undefined;
    if (
      move?.effect.kind !== 'transitionStateEffect' ||
      !move.effect.linkedSteps?.length ||
      move.effect.entity.targetId !== scenario.entityId
    )
      throw failure(
        'VERIFICATION_LINKED_STEP_INVALID',
        'a linked step scenario names a move with a step on its record type',
      );
    const steps = move.effect.linkedSteps;
    const record = await this.#create(scenario.entityId, token);
    const input = { expectedRevision: 1, recordId: record.recordId };
    let ordinary = false;
    try {
      this.mediation.issueOrdinaryGrant(
        this.view,
        operation.operationId,
        input,
      );
      ordinary = true;
    } catch (error) {
      if (!(error instanceof SemanticOperationConfirmationRequiredError))
        throw error;
    }
    // Only a person on the page reviews such a move (Q10): a review through
    // any other channel must be refused before anything is read.
    let otherChannel = false;
    try {
      await this.operationGateway.prepareMoveReview(
        this.view,
        this.mediation.issueInvocation(this.view, 'API'),
        operation.operationId,
        record.recordId,
        record.legalEntityId ?? '',
      );
      otherChannel = true;
    } catch (error) {
      if (!(error instanceof SemanticOperationPolicyDeniedError)) throw error;
    }
    if (ordinary || otherChannel)
      throw failure(
        'VERIFICATION_LINKED_STEP_INVALID',
        `${this.#stepWords(move, steps[0]!)}: a move with a linked step must refuse an ordinary grant and a review through any channel but the page`,
      );
    const reviewed = await this.operationGateway.prepareMoveReview(
      this.view,
      this.mediation.issueInvocation(this.view, 'UI'),
      operation.operationId,
      record.recordId,
      record.legalEntityId ?? '',
    );
    const { review } = reviewed;
    const lines = [
      ...review.lines,
      ...(review.moveLines ?? []),
      ...(review.actionLines ?? []),
    ];
    const witnessed: WitnessedStep[] = [];
    for (const step of steps)
      witnessed.push(
        await this.#witnessedStep(
          catalog,
          move,
          step,
          record,
          lines.find(({ stepId }) => stepId === step.stepId)?.targetRecordId,
        ),
      );
    const wrong = linkedStepWitnessProblem(
      { steps: witnessed, ownApproval: move.effect.approval !== undefined },
      reviewed,
    );
    if (wrong)
      throw failure(
        'VERIFICATION_LINKED_STEP_INVALID',
        `${this.#stepWords(move, steps.find(({ stepId }) => stepId === wrong.stepId) ?? steps[0]!)}: ${wrong.problem}. Nothing went live. Take this step off the action to go live without it, and quote this sentence to support.`,
      );
    return { positiveProbe: lines.map((line) => line.outcome) };
  }

  /** What is known of a step before its answer is judged: read here, never
   * from the review. */
  async #witnessedStep(
    catalog: ReturnType<typeof parsePinnedOperationCatalog>,
    source: RegisteredTransitionOperationDefinition,
    step: CompiledLinkedStep,
    record: VerificationRecord,
    told: string | null | undefined,
  ): Promise<WitnessedStep> {
    // What an earlier step makes, or the record itself has, is behind no link.
    if (
      step.relationId === undefined ||
      step.madeBy !== undefined ||
      (step.acts !== undefined && !actsOnTarget(step.acts))
    )
      return { step };
    const made = (recordId: string | null | undefined) =>
      this.#createdRecords.find(
        (one) =>
          one.recordId === recordId && one.entityId === step.targetEntityId,
      );
    // A link that starts from another one is stored without being entered: the
    // record it names is then still one the check made.
    const entered = this.#enteredLink(record, step.relationId);
    const linked = made(entered ?? told);
    if (!linked) {
      if (entered)
        throw failure(
          'VERIFICATION_LINKED_STEP_INVALID',
          `${this.#stepWords(source, step)}: the check did not make the record it links to`,
        );
      return { step, linked: null };
    }
    const known = {
      step,
      linked: {
        recordId: linked.recordId,
        revision: await this.#currentRevision(linked),
      },
    };
    const operation = catalog.find(
      ({ operationId }) => operationId === step.operationId,
    );
    switch (stepFamily(step)) {
      case 'action':
        return known;
      case 'booking': {
        const rights = await this.#bookingRights(
          operation as unknown as BookingRights | undefined,
          linked.legalEntityId ?? record.legalEntityId,
        );
        return rights ? { ...known, rights } : known;
      }
      case 'move': {
        if (operation?.effect.kind !== 'transitionStateEffect') return known;
        const effect = (operation as RegisteredTransitionOperationDefinition)
          .effect;
        const newStateId =
          this.#design?.stateMachines.find(
            (machine) =>
              machine.entity.targetId === step.targetEntityId &&
              machine.stateField.fieldId === effect.stateFieldId,
          )?.initialState.targetId ?? null;
        return {
          ...known,
          move: {
            fromStateId: effect.fromStateId,
            toStateId: effect.toStateId,
            newStateId,
            others: new Set(
              catalog
                .filter(
                  ({ operationId, effect: other }) =>
                    operationId !== step.operationId &&
                    other.kind === 'transitionStateEffect' &&
                    other.entity.targetId === step.targetEntityId &&
                    other.stateFieldId === effect.stateFieldId &&
                    other.fromStateId === newStateId,
                )
                .map(({ operationId }) => operationId),
            ),
            needsApproval: effect.approval !== undefined,
            mayMove:
              (await this.operationGateway.mayByRight(
                this.view,
                [step.operationId],
                record.legalEntityId ?? '',
              )) === 'eligible',
            ...stepOf(catalog, source, step.relationId, effect),
          },
        };
      }
    }
  }

  /** The record the create itself was given for this link. */
  #enteredLink(record: VerificationRecord, relationId: string): string | null {
    const relation = this.#relations.find(
      (candidate) => candidate.relationId === relationId,
    );
    const value =
      relation?.relationColumn.origin === 'field'
        ? record.values[
            this.#requiredStorageEntity(record.entityId).columns.find(
              (column) =>
                column.physicalName === relation.relationColumn.physicalName,
            )?.canonicalFieldId ?? ''
          ]
        : record.relations[relationId];
    return typeof value === 'string' ? value : null;
  }

  /**
   * The two questions `booking_linked_state` puts to `booking_require_permission`
   * (0050) before it tells of a booking, asked of the same tables: does the
   * checking person hold the right to read the type whose bookings the step is
   * about, and the right to press the step's own button, in this company?
   */
  async #bookingRights(
    operation: BookingRights | undefined,
    company: string | null,
  ): Promise<WitnessedStep['rights']> {
    const booking = operation?.booking;
    if (!booking) return undefined;
    return withTrustedRequestTransaction(
      this.pool,
      this.context,
      async (client) => {
        const held = async (
          permissionId: string,
          withoutRoles: readonly string[],
        ) => {
          const { rowCount } = await client.query(
            `SELECT FROM platform.current_policy_memberships m
               JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
               JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
              WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL
                AND NOT (r.role_key = ANY($7::text[]))
                AND (m.legal_entity_id IS NULL OR m.legal_entity_id=$4)
                AND (g.permission_id,g.resource_id)=($5,$6)
              LIMIT 1`,
            [
              this.context.tenantId,
              this.context.environmentId,
              this.context.principalId,
              company,
              permissionId,
              booking.ownerEntity,
              withoutRoles,
            ],
          );
          return rowCount === 1;
        };
        return {
          read: await held(booking.ownerReadPermission, []),
          press: await held(
            operation.permissionId,
            operation.excludedRoleKeys ?? [],
          ),
        };
      },
    );
  }

  /** “Delivered” on Delivery jobs, its step on “Hire” (Hires). */
  #stepWords(
    move: RegisteredTransitionOperationDefinition,
    step: CompiledLinkedStep,
  ): string {
    const design = this.#design;
    const type = (entityId: string) =>
      design?.entities.find((one) => one.entityId === entityId)?.label ??
      entityId;
    const action =
      design?.stateMachines
        .flatMap(({ transitions }) => transitions)
        .find((one) => one.transitionId === move.effect.transition.targetId)
        ?.label ?? move.operationId;
    const link = step.relationId && relationLabels(design)(step.relationId);
    return `“${action}” on ${type(move.effect.entity.targetId)}, its step on ${link ? `the link “${link}” (${type(step.targetEntityId)})` : type(step.targetEntityId)}`;
  }

  async #moveApprovalRefusal(scenario: VerificationScenario, token: string) {
    const operation = this.#requiredOperation(scenario.subjectId);
    // The contract type names record effects only; a move is read as data.
    const effect = operation.effect as {
      readonly kind: string;
      readonly entity?: { readonly targetId: string };
      readonly approval?: unknown;
    };
    if (
      effect.kind !== 'transitionStateEffect' ||
      effect.entity?.targetId !== scenario.entityId ||
      effect.approval === undefined
    )
      throw failure(
        'VERIFICATION_MOVE_APPROVAL_INVALID',
        'a move approval scenario names a move of its record type',
      );
    const record = await this.#create(scenario.entityId, token);
    // ONE-DOOR-1: a move that also does a step takes no ordinary grant (the
    // linked step witness proves that), so the refusal is witnessed where a
    // person meets it: the review asks the very function the confirm asks,
    // says that no approval covers the fresh record, and makes no token.
    if ((effect as { linkedSteps?: readonly unknown[] }).linkedSteps?.length) {
      const reviewed = await this.operationGateway.prepareMoveReview(
        this.view,
        this.mediation.issueInvocation(this.view, 'UI'),
        operation.operationId,
        record.recordId,
        record.legalEntityId ?? '',
      );
      if (
        reviewed.review.needsApproval !== true ||
        reviewed.grant !== undefined ||
        reviewed.review.linkedSteps !== undefined
      )
        throw failure(
          'VERIFICATION_MOVE_APPROVAL_INVALID',
          'a move with a linked step that needs an approval must review to no token on a record nobody approved',
        );
      return { positiveProbe: MOVE_APPROVAL_REQUIRED };
    }
    const argumentFields = operation.inputContract.fields;
    const entity = this.#requiredStorageEntity(scenario.entityId);
    const args = Object.fromEntries(
      argumentFields.map((field) => [
        field.fieldId,
        verificationFieldValue(field, token, entity),
      ]),
    );
    const refused = await this.#captureRejection(
      this.#invokeOperation(operation, {
        ...(argumentFields.length ? { arguments: args } : {}),
        expectedRevision: 1,
        recordId: record.recordId,
      }),
      [MOVE_APPROVAL_REQUIRED],
    );
    return { positiveProbe: refused };
  }

  async #archiveRestrict(scenario: VerificationScenario, token: string) {
    const relation = this.#relations.find(
      (candidate) => candidate.relationId === scenario.subjectId,
    );
    if (!relation || relation.archiveBehavior !== 'restrict') {
      throw failure(
        'VERIFICATION_ARCHIVE_RELATION_INVALID',
        'archive restriction scenario does not name a compiled restrict relation',
      );
    }
    const childCreate = this.#createOperation(relation.sourceEntityId);
    const parent = await this.#linkedRecord(
      relation.relationId,
      relation.targetEntityId,
      `${token}-p`,
      this.#passingExample(childCreate.operationId, {
        [relation.relationId]: 'filled',
      }),
    );
    const child = await this.#create(
      relation.sourceEntityId,
      `${token}-c`,
      {},
      {
        [relation.relationId]: parent.recordId,
      },
    );
    // UNIVERSAL-CALCULATIONS-2 ruling 3: a child write may refresh the
    // parent's stored formula over a total of its lines (a new revision),
    // so the parent's revision is read, never assumed.
    const rejected = await this.#captureRejection(
      this.#invokeEffect(relation.targetEntityId, 'archiveRecordEffect', {
        expectedRevision: await this.#currentRevision(parent),
        recordId: parent.recordId,
      }),
      ['MODULE_ARCHIVE_RESTRICTED'],
    );
    const accepted = await this.#invokeEffect(
      relation.sourceEntityId,
      'archiveRecordEffect',
      { expectedRevision: 1, recordId: child.recordId },
    );
    return { negativeProbe: rejected, positiveProbe: accepted };
  }

  #resolveInput(
    input: WitnessInput,
    aliases: ReadonlyMap<string, VerificationRecord>,
  ) {
    const values: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input.values)) {
      if (typeof value !== 'object' || value === null) {
        values[key] = value;
        continue;
      }
      const record = aliases.get(value.alias);
      if (!record || !Object.hasOwn(record.values, value.fieldId))
        throw failure(
          'VERIFICATION_FIXTURE_MISSING',
          'An arranged field is unavailable',
        );
      values[key] = record.values[value.fieldId];
    }
    const relations: Record<string, string> = {};
    for (const [key, alias] of Object.entries(input.relations)) {
      const record = aliases.get(alias);
      if (!record)
        throw failure(
          'VERIFICATION_FIXTURE_MISSING',
          'An arranged relation is unavailable',
        );
      relations[key] = record.recordId;
    }
    return { values, relations };
  }

  /**
   * A probe record's current revision, read through its get. A type with
   * no by-id get keeps the probe's earlier assumption, revision 1 (fix
   * round 3); were it moved, the archive answers a revision conflict, not
   * the restriction the witness demands, so the release fails loudly.
   */
  async #currentRevision(record: VerificationRecord): Promise<number> {
    const get = this.#findQueryForEntity(
      record.entityId,
      'get',
      returnsAnyLiveRecordById,
    );
    if (!get) return 1;
    const current = await this.#invokeQuery(
      get,
      { recordId: record.recordId },
      record,
    );
    const row =
      isRecord(current) &&
      current.outcome === 'exact' &&
      Array.isArray(current.records)
        ? current.records.find(
            (candidate) =>
              isRecord(candidate) && candidate.recordId === record.recordId,
          )
        : null;
    if (!isRecord(row) || !Number.isSafeInteger(row.revision))
      throw failure(
        'VERIFICATION_PROBE_RECORD_UNREADABLE',
        `verification could not read the revision of ${record.recordId} of ${record.entityId}`,
      );
    return Number(row.revision);
  }

  async #arrange(
    records: readonly ArrangedRecord[],
    aliases: Map<string, VerificationRecord>,
    token: string,
    path: readonly string[],
  ) {
    for (const spec of records) {
      const input = this.#resolveInput(spec, aliases);
      const record =
        (spec.shared && this.#sharedArrangements.get(spec.shared)) ||
        (await this.#create(
          spec.entityId,
          token + '-' + spec.alias,
          input.values,
          input.relations,
          path,
        ));
      aliases.set(spec.alias, record);
      if (spec.shared) this.#sharedArrangements.set(spec.shared, record);
    }
  }

  async #coupledRecord(scenario: VerificationScenario, token: string) {
    const prior = this.#observedFixtures.get(scenario.subjectId);
    if (prior) return prior.result;
    const w = this.#fixtures.get(scenario.subjectId)!;
    const aliases = new Map<string, VerificationRecord>();
    await this.#arrange(w.prerequisites, aliases, token, []);
    const op = this.#createOperation(scenario.entityId);
    const input = async (spec: WitnessInput, suffix: string) => {
      const resolved = this.#resolveInput(spec, aliases);
      return this.#createInput(
        scenario.entityId,
        token + suffix,
        resolved.values,
        resolved.relations,
        [],
        op,
        scenario.subjectId,
        spec.omit,
      );
    };
    const read = (record: VerificationRecord) =>
      this.#invokeQuery(
        this.#queryForEntity(
          scenario.entityId,
          'get',
          returnsAnyLiveRecordById,
        ),
        { recordId: record.recordId },
        record,
      );
    const save = async (data: Record<string, unknown>, key?: string) => {
      const record = this.#arrangedRecord(scenario.entityId, op, data);
      const receipt = await this.#invokeOperation(op, data, key);
      this.#createdRecords.push(record);
      const observed = await read(record);
      const row = 'records' in observed ? observed.records[0] : undefined;
      if (observed.outcome !== 'exact' || row?.recordId !== record.recordId)
        throw failure(
          'VERIFICATION_FIXTURE_MISSING',
          'The saved record did not read back',
        );
      return { record, row, receipt };
    };
    const decimals = new Set(
      op.inputContract?.fields
        .filter((f) =>
          [
            'exactDecimalFieldType',
            'quantityFieldType',
            'moneyFieldType',
          ].includes(f.fieldKind),
        )
        .map((f) => f.fieldId),
    );
    const independent = (id: string, value: unknown) =>
      decimals.has(id) &&
      typeof value === 'string' &&
      /^-?\d+\.\d+$/u.test(value)
        ? value.replace(/0+$/u, '').replace(/\.$/u, '')
        : value;
    const base = await save(await input(w.base, '-first'));
    const expectedBase = this.#resolveInput(w.base, aliases).values;
    if (
      Object.entries(expectedBase).some(
        ([key, v]) => independent(key, base.row.values[key]) !== v,
      ) ||
      w.base.omit?.some((key) => base.row.values[key] != null)
    )
      throw failure(
        'VERIFICATION_FIXTURE_MISMATCH',
        'Default input did not persist',
      );
    const refuse = async (spec: WitnessInput, code: string, suffix: string) => {
      const data = await input(spec, suffix);
      const record = this.#arrangedRecord(scenario.entityId, op, data);
      const refusal = await this.#captureRejection(
        this.#invokeOperation(op, data),
        [code],
      );
      if ((await read(record)).outcome !== 'not-found')
        throw failure(
          'VERIFICATION_FIXTURE_MISMATCH',
          'A refused record was saved',
        );
      return refusal;
    };
    const missing = await refuse(w.entered, w.missingCode, '-missing');
    await this.#arrange([w.prerequisite], aliases, token, []);
    const invalid = await refuse(w.invalid, w.invalidCode, '-invalid');
    const data = await input(w.entered, '-accepted');
    const key = stableUuid(token + '-retry');
    const accepted = await save(data, key);
    const [a, n, d] = w.product.operands.map(BigInt) as [
      bigint,
      bigint,
      bigint,
    ];
    const expected = {
      ...this.#resolveInput({ values: w.expected, relations: {} }, aliases)
        .values,
      [w.product.fieldId]: String((a * n) / d),
    };
    if (
      (a * n) % d !== 0n ||
      Object.entries(expected).some(
        ([id, v]) => independent(id, accepted.row.values[id]) !== v,
      )
    )
      throw failure(
        'VERIFICATION_FIXTURE_MISMATCH',
        'The stored result disagrees with the coupled witness',
      );
    const prerequisite = aliases.get(w.prerequisite.alias)!;
    await this.#invokeEffect(prerequisite.entityId, 'archiveRecordEffect', {
      recordId: prerequisite.recordId,
      expectedRevision: 1,
    });
    const replay = await this.#invokeOperation(op, data, key).catch(
      (cause: unknown) => {
        throw Object.assign(
          failure(
            'VERIFICATION_FIXTURE_MISMATCH',
            'The accepted request could not be replayed after its prerequisite was archived',
          ),
          { cause },
        );
      },
    );
    const reread = await read(accepted.record);
    if (
      !('records' in reread) ||
      canonicalize(replay.trust) !== canonicalize(accepted.receipt.trust) ||
      canonicalize(reread.records[0]) !== canonicalize(accepted.row)
    )
      throw failure(
        'VERIFICATION_FIXTURE_MISMATCH',
        'Retry changed the accepted result',
      );
    const result = {
      positiveProbe: {
        base: base.row,
        entered: accepted.row,
        replay: replay.trust,
      },
      negativeProbe: [missing, invalid],
    };
    this.#observedFixtures.set(scenario.subjectId, {
      result,
      record: { ...accepted.record, values: accepted.row.values },
      clear: this.#resolveInput(w.clear, aliases).values,
    });
    return result;
  }

  async #create(
    entityId: string,
    token: string,
    overrides: Readonly<Record<string, unknown>> = {},
    relationOverrides: Readonly<Record<string, string>> = {},
    arrangementPath: readonly string[] = [],
    operation = this.#createOperation(entityId),
    excludedField?: string,
  ): Promise<VerificationRecord> {
    const input = await this.#createInput(
      entityId,
      token,
      overrides,
      relationOverrides,
      arrangementPath,
      operation,
      undefined,
      [],
      excludedField,
    );
    const arranged = this.#arrangedRecord(entityId, operation, input);
    const created = await this.#invokeOperation(operation, input);
    const registered = this.#createdRecords.push(arranged) - 1;
    // ADR-0094: a derived value is not in the input either; the probes that
    // read it use the value the create derived and stored.
    const computed = [
      ...(operation.inputContract.derivedFields ?? []).map((f) => f.fieldId),
      // LOOKUP-KEEP-1: where a starting value came from is the server's too.
      ...startingValues(operation.inputContract.resolvedValues).flatMap(
        startingValueFields,
      ),
      ...pricedValues(operation.inputContract.resolvedValues).flatMap((r) => [
        r.fieldId,
        r.basisFieldId,
        r.actorFieldId,
        r.sourceRowFieldId,
        ...(r.selectionPolicy?.sourceRevisionFieldId
          ? [r.selectionPolicy.sourceRevisionFieldId]
          : []),
        r.tableFieldId,
        r.referenceValueFieldId,
      ]),
    ];
    let base = arranged;
    if (computed.length) {
      const readBack = isRecord(created.readBack) ? created.readBack : null;
      const stored = isRecord(readBack?.values) ? readBack.values : {};
      for (const rule of pricedValues(operation.inputContract.resolvedValues)) {
        const revisionId = rule.selectionPolicy?.sourceRevisionFieldId;
        // The exclusion probe arranges a ranked hit. It needs the actual
        // numeric revision to search for, even on a narrowed create read-back.
        if (
          revisionId &&
          (stored[revisionId] === undefined ||
            (revisionId === excludedField &&
              !/^[1-9]\d*$/u.test(String(stored[revisionId]))))
        )
          throw failure(
            'VERIFICATION_SOURCE_REVISION_MISSING',
            `create read-back did not supply the source revision for ${revisionId}`,
          );
      }
      base = Object.freeze({
        ...arranged,
        values: Object.freeze({
          ...arranged.values,
          ...Object.fromEntries(computed.map((id) => [id, stored[id] ?? null])),
        }),
      });
      this.#createdRecords[registered] = base;
    }
    const assignedFields = operation.inputContract.assignedFields ?? [];
    if (assignedFields.length === 0) return base;
    // A server-assigned number is not in the input; the probes that search,
    // resolve or compare it use the value the create stored.
    const assignedValues: Record<string, string> = {};
    for (const assigned of assignedFields) {
      const value = await this.#assignedWitness(
        operation,
        assigned.fieldId,
        arranged,
        created.readBack,
      );
      assignedValues[assigned.fieldId] = value;
    }
    const record = Object.freeze({
      ...base,
      values: Object.freeze({ ...base.values, ...assignedValues }),
    });
    this.#createdRecords[registered] = record;
    return record;
  }

  #arrangedRecord(
    entityId: string,
    operation: VerificationOperationContract,
    input: Record<string, unknown>,
  ): VerificationRecord {
    const systemInput = operation.inputContract.systemInput;
    const legalEntityId = systemInput ? input[systemInput.argumentKey] : null;
    if (legalEntityId !== null && typeof legalEntityId !== 'string') {
      throw failure(
        'VERIFICATION_SYSTEM_INPUT_VALUE_INVALID',
        'verification arranged a record with an invalid system input value',
      );
    }
    return Object.freeze({
      entityId,
      legalEntityId,
      recordId: String(input.recordId),
      relations: input.relations as Readonly<Record<string, string>>,
      values: Object.freeze({
        ...(input.values as Readonly<Record<string, unknown>>),
      }),
    });
  }

  /**
   * The value a create assigned to one of its numbered fields. Verification's
   * creates take sentinel numbers, so the value is known without a read
   * (`verificationSentinelNumber`); it is still read wherever the release lets
   * a caller read it by record id -- the create's read-back when that
   * projection selects the field, else a plain get that selects it and that
   * returns any live record by id (`returnsAnyLiveRecordById`) -- and must be that
   * sentinel. A read-back is a declared projection, not the record: one that
   * omits the field says nothing about the assignment. Only when no such read
   * selects the field is the sentinel used unread.
   */
  async #assignedWitness(
    operation: VerificationOperationContract,
    fieldId: string,
    record: VerificationRecord,
    readBack: SemanticRecordDto | null,
  ): Promise<string> {
    const column = this.#requiredStorageEntity(record.entityId).columns.find(
      (candidate) => candidate.canonicalFieldId === fieldId,
    );
    if (!column) {
      throw failure(
        'VERIFICATION_STORAGE_FIELD_MISSING',
        `compiled verification field has no storage column: ${fieldId}`,
      );
    }
    const sentinel = verificationSentinelNumber(
      record.recordId,
      fieldId,
      column.fieldContract.bounds.maximumLength,
    );
    let observed: unknown;
    let source: string;
    if (readBack !== null && Object.hasOwn(readBack.values, fieldId)) {
      observed = readBack.values[fieldId];
      source = 'read-back';
    } else {
      // The first plain get that selects the field and that returns any live
      // record by id (`returnsAnyLiveRecordById`); one the gateway would answer
      // `unsupported` without reading is no reader, and a read-model get is
      // never the read (`#findQueryForEntity`). Once such a get has run,
      // anything but the record's sentinel fails.
      const get = this.#queries.find(
        (candidate) =>
          candidate.sourceEntityId === record.entityId &&
          candidate.queryType === 'get' &&
          candidate.readModel === undefined &&
          returnsAnyLiveRecordById(candidate) &&
          candidate.selections.some(
            (selection) => selection.fieldId === fieldId,
          ),
      );
      if (!get) return sentinel;
      const read = await this.#invokeQuery(
        get,
        { recordId: record.recordId },
        record,
      );
      const row =
        isRecord(read) &&
        read.outcome === 'exact' &&
        Array.isArray(read.records)
          ? read.records.find(
              (candidate) =>
                isRecord(candidate) && candidate.recordId === record.recordId,
            )
          : undefined;
      observed =
        isRecord(row) && isRecord(row.values) ? row.values[fieldId] : undefined;
      source = `query ${get.queryId} answered ${queryAnswer(read)}`;
    }
    if (typeof observed !== 'string' || observed.length === 0) {
      throw failure(
        'VERIFICATION_ASSIGNED_VALUE_MISSING',
        `create ${operation.operationId} did not read back its assigned ${fieldId} (${source})`,
      );
    }
    if (observed !== sentinel) {
      throw failure(
        'VERIFICATION_ASSIGNED_VALUE_MISMATCH',
        `create ${operation.operationId} assigned ${fieldId} ${observed} (${source}), not its verification sentinel ${sentinel}: release verification must not consume real document numbers`,
      );
    }
    return observed;
  }

  /** FACTS-OF-DATES-1: the passing example that has every link filled in that
   * this record is given; the plain one where no rule asks about them. */
  #passingExample(
    operationId: string,
    given: Readonly<Record<string, string>> = {},
  ): FormulaFixtures['satisfying'] | undefined {
    const fixtures = this.#formulaFixtures.get(operationId);
    if (!fixtures) return undefined;
    const filled = Object.entries(given).flatMap(([relationId, recordId]) =>
      recordId && this.#ruledLinks.has(relationId) ? [relationId] : [],
    );
    return (
      [fixtures.satisfying, ...fixtures.linked].find(({ relatedValues }) =>
        filled.every((relationId) => relatedValues[relationId]),
      ) ?? fixtures.satisfying
    );
  }

  /** The record an example links to, brought into the stage it names. */
  async #linkedRecord(
    relationId: string,
    entityId: string,
    token: string,
    example: FormulaFixtures['satisfying'] | undefined,
    arrangementPath: readonly string[] = [],
  ): Promise<VerificationRecord> {
    const record = await this.#create(
      entityId,
      token,
      example?.relatedValues[relationId] ?? {},
      {},
      arrangementPath,
    );
    for (const operationId of example?.relatedMoves[relationId] ?? [])
      await this.#invokeOperation(this.#requiredOperation(operationId), {
        expectedRevision: await this.#currentRevision(record),
        recordId: record.recordId,
      });
    return record;
  }

  async #createInput(
    entityId: string,
    token: string,
    overrides: Readonly<Record<string, unknown>> = {},
    relationOverrides: Readonly<Record<string, string>> = {},
    arrangementPath: readonly string[] = [],
    operation = this.#createOperation(entityId),
    skipFixture?: string,
    omit: readonly string[] = [],
    excludedField?: string,
  ): Promise<Record<string, unknown>> {
    const cycleStart = arrangementPath.indexOf(entityId);
    if (cycleStart >= 0) {
      throw failure(
        'VERIFICATION_REQUIRED_RELATION_CYCLE',
        `required relation arrangement cycle: ${[
          ...arrangementPath.slice(cycleStart),
          entityId,
        ].join(' -> ')}`,
      );
    }
    const nextArrangementPath = [...arrangementPath, entityId];
    const defaultFixture = this.#passingExample(
      operation.operationId,
      relationOverrides,
    );
    const omitted = new Set(omit);
    const ends = durationEnds(operation.inputContract.derivedFields);
    const inputOverrides: Record<string, unknown> = {
      ...Object.fromEntries(
        Object.entries(defaultFixture?.values ?? {}).filter(
          ([fieldId]) => !ends.has(fieldId),
        ),
      ),
      ...overrides,
    };
    const references = Object.fromEntries(
      Object.entries(relationOverrides).filter(([, recordId]) => recordId),
    );
    // FACTS-OF-DATES-1: where the passing example of a rule about a link has it
    // filled in, so has every record made here, unless it is said to be empty.
    for (const [relationId, values] of Object.entries(
      defaultFixture?.relatedValues ?? {},
    )) {
      if (
        !values ||
        !this.#ruledLinks.has(relationId) ||
        Object.hasOwn(relationOverrides, relationId)
      )
        continue;
      const { targetEntityId } = this.#relations.find(
        (relation) => relation.relationId === relationId,
      )!;
      references[relationId] = (
        await this.#linkedRecord(
          relationId,
          targetEntityId,
          arrangementPathToken(token, relationId),
          defaultFixture,
          nextArrangementPath,
        )
      ).recordId;
    }
    for (const [id, witness] of this.#fixtures) {
      if (id === skipFixture) continue;
      for (const d of witness.defaults.filter((f) => f.entityId === entityId)) {
        const aliases = new Map<string, VerificationRecord>();
        const pendingValues = Object.fromEntries(
          Object.entries(d.input.values).filter(
            ([key]) =>
              !Object.hasOwn(inputOverrides, key) ||
              (!Object.hasOwn(overrides, key) &&
                Object.hasOwn(defaultFixture?.values ?? {}, key) &&
                !ends.has(key)),
          ),
        );
        const pendingLinks = Object.fromEntries(
          Object.entries(d.input.relations).filter(([key]) => !references[key]),
        );
        if (
          Object.keys(pendingLinks).length ||
          Object.values(pendingValues).some(
            (v) => v && typeof v === 'object',
          ) ||
          // CALCULATIONS-JOINT-1: a quantity in one fixed base unit names no
          // record, yet its save needs the unit to exist. Arranged once.
          d.arrange.some((spec) => spec.shared)
        )
          await this.#arrange(
            d.arrange,
            aliases,
            token + '-' + id,
            nextArrangementPath,
          );
        const resolved = this.#resolveInput(
          { ...d.input, values: pendingValues, relations: pendingLinks },
          aliases,
        );
        for (const [key, value] of Object.entries(resolved.values)) {
          if (
            Object.hasOwn(defaultFixture?.values ?? {}, key) &&
            !ends.has(key) &&
            inputOverrides[key] !== value
          )
            throw failure(
              'VERIFICATION_FIXTURE_CONFLICT',
              'Incompatible record fixtures',
            );
          if (!Object.hasOwn(inputOverrides, key)) inputOverrides[key] = value;
        }
        for (const [key, value] of Object.entries(resolved.relations)) {
          if (references[key] && references[key] !== value)
            throw failure(
              'VERIFICATION_FIXTURE_CONFLICT',
              'Incompatible relation fixtures',
            );
          references[key] = value;
        }
        for (const key of d.input.omit ?? []) omitted.add(key);
      }
    }
    if ([...omitted].some((k) => Object.hasOwn(inputOverrides, k)))
      throw failure(
        'VERIFICATION_FIXTURE_CONFLICT',
        'An omitted field has an override',
      );
    const writable = operation.inputContract.fields.filter(
      (field) => field.writable,
    );
    if (
      Object.keys(inputOverrides).some(
        (id) => !writable.some((field) => field.fieldId === id),
      )
    )
      throw failure(
        'VERIFICATION_FORMULA_FIXTURE_UNWRITABLE',
        `A fixture override cannot be supplied to ${operation.operationId}.`,
      );
    const storageEntity = this.#requiredStorageEntity(entityId);
    // ADR-0094 amendment 4: an operand of a derived value gets a value that
    // keeps the derivation inside its target. Generic decimals carry up to
    // nine integer digits, and two of them overflow a scale-2, precision-18
    // amount in most arrangements. A validation's own witness still wins.
    const operands = derivedOperandValues(
      operation.inputContract.derivedFields,
      writable,
      token,
    );
    const values = Object.fromEntries(
      writable
        .filter((f) => !omitted.has(f.fieldId))
        .map((field) => [
          field.fieldId,
          Object.hasOwn(inputOverrides, field.fieldId)
            ? dateTimeFixtureValue(
                storageEntity,
                field.fieldId,
                inputOverrides[field.fieldId],
              )
            : operands.has(field.fieldId)
              ? dateTimeFixtureValue(
                  storageEntity,
                  field.fieldId,
                  operands.get(field.fieldId),
                )
              : (this.#resolverHeaderValues.get(field.fieldId) ??
                verificationFieldValue(
                  field,
                  token,
                  storageEntity,
                  this.#fixtureEntities.has(entityId) ||
                    this.#excludedFieldsByEntity.has(entityId),
                )),
        ]),
    );
    // Exercise the same enforced customer role as production. Create both
    // records through their normal operations before arranging the header.
    for (const [fieldId, customer] of this.#pricedCustomers) {
      if (
        !Object.hasOwn(values, fieldId) ||
        Object.hasOwn(inputOverrides, fieldId)
      )
        continue;
      const relation = this.#relations.find(
        (r) => r.relationId === customer.role.relationId,
      );
      if (!relation)
        throw failure(
          'VERIFICATION_RESOLVED_VALUE_SOURCE_MISSING',
          'The catalog customer role is unavailable.',
        );
      const party = await this.#create(
        relation.targetEntityId,
        arrangementPathToken(token, fieldId),
        {},
        {},
        nextArrangementPath,
      );
      await this.#create(
        relation.sourceEntityId,
        arrangementPathToken(token, relation.relationId),
        Object.fromEntries(
          customer.role.filters.map((f) => [f.fieldId, f.value]),
        ),
        { [relation.relationId]: party.recordId },
        nextArrangementPath,
      );
      values[fieldId] = party.recordId;
    }
    const fieldOriginRelations = this.#relations.filter(
      (relation) =>
        relation.sourceEntityId === entityId &&
        relation.relationColumn.origin === 'field',
    );
    const relations: Record<string, string> = Object.fromEntries(
      Object.entries(references).filter(([relationId]) => {
        const relation = this.#relations.find(
          (candidate) => candidate.relationId === relationId,
        );
        return relation?.relationColumn.origin !== 'field';
      }),
    );
    for (const relation of fieldOriginRelations) {
      const field = storageEntity.columns.find(
        (column) =>
          column.physicalName === relation.relationColumn.physicalName,
      );
      if (!field) {
        throw failure(
          'VERIFICATION_RELATION_CONTRACT_MISSING',
          'field-origin relation has no source storage field',
        );
      }
      if (Object.hasOwn(references, relation.relationId)) {
        values[field.canonicalFieldId] = references[relation.relationId];
        continue;
      }
      if (relation.relationColumn.nullable) {
        delete values[field.canonicalFieldId];
        continue;
      }
      const target = await this.#linkedRecord(
        relation.relationId,
        relation.targetEntityId,
        arrangementPathToken(token, relation.relationId),
        defaultFixture,
        nextArrangementPath,
      );
      values[field.canonicalFieldId] = target.recordId;
    }
    for (const relationInput of operation.inputContract.relationInputs) {
      if (relations[relationInput.relationId]) continue;
      const relation = this.#relations.find(
        (candidate) => candidate.relationId === relationInput.relationId,
      );
      if (!relation) {
        throw failure(
          'VERIFICATION_RELATION_CONTRACT_MISSING',
          'operation relation input has no storage relation contract',
        );
      }
      // LINK-START-1: one that starts from a linked record may be left out by a
      // person, but it is stored: these records have nothing to start from.
      if (!relationInput.required && relation.relationColumn.nullable) continue;
      const target = await this.#linkedRecord(
        relationInput.relationId,
        relation.targetEntityId,
        arrangementPathToken(token, relationInput.relationId),
        defaultFixture,
        nextArrangementPath,
      );
      relations[relationInput.relationId] = target.recordId;
    }
    const resolvedReferences = new Map<string, string>();
    for (const rule of pricedValues(operation.inputContract.resolvedValues)) {
      // Search exclusions need actual non-null table, source and actor values.
      // Arrange a ranked hit through governed creates. The generated target
      // price exercises override capture while the ranked row supplies evidence.
      const sourceToken = arrangementPathToken(token, rule.fieldId);
      const arrange = (
        entity: string,
        fields: Record<string, unknown>,
        links: Record<string, string> = {},
      ) =>
        this.#create(
          entity,
          arrangementPathToken(sourceToken, entity),
          fields,
          links,
          nextArrangementPath,
        );
      const header = this.#createdRecords.find(
        (r) => r.recordId === relations[rule.parentRelationId],
      );
      if (!header)
        throw failure(
          'VERIFICATION_RESOLVED_VALUE_SOURCE_MISSING',
          'Resolved value verification requires an arranged parent.',
        );
      if (!Object.hasOwn(inputOverrides, rule.referenceFieldId)) {
        const reference =
          resolvedReferences.get(rule.referenceFieldId) ??
          (await arrange(rule.referenceEntityId, {})).recordId;
        values[rule.referenceFieldId] = reference;
        resolvedReferences.set(rule.referenceFieldId, reference);
      }
      const matches = Object.fromEntries(
        rule.tables.match.map((match) => {
          if ('value' in match) return [match.fieldId, match.value];
          const value = header.values[match.headerFieldId];
          return [
            match.fieldId,
            match.options
              ? match.options.find((o) => o.label === value)?.optionId
              : value,
          ];
        }),
      );
      const table = await arrange(rule.tables.entityId, matches);
      const assignment = rule.tables.assignment;
      await arrange(
        assignment.entityId,
        {
          [assignment.fieldId]: header.values[assignment.headerFieldId],
          ...(rule.selectionPolicy
            ? {
                [rule.selectionPolicy.assignmentRange.fromFieldId]: null,
                [rule.selectionPolicy.assignmentRange.toFieldId]: null,
              }
            : {}),
        },
        { [assignment.relationId]: table.recordId },
      );
      const source = await arrange(
        rule.rows.entityId,
        {
          [rule.rows.referenceFieldId]: values[rule.referenceFieldId],
          [rule.rows.minimumFieldId]: values[rule.rows.quantityFieldId],
          ...(rule.selectionPolicy
            ? {
                [rule.rows.valueFieldId]: '0.01',
                [rule.selectionPolicy.rowRange.fromFieldId]: null,
                [rule.selectionPolicy.rowRange.toFieldId]: null,
              }
            : {}),
        },
        { [rule.rows.relationId]: table.recordId },
      );
      if (
        excludedField &&
        rule.selectionPolicy?.sourceRevisionFieldId === excludedField
      ) {
        // A fresh source has revision 1. If that digit occurs in an arranged
        // searchable item ID or name, it cannot witness exclusion. Advance the
        // real source until its revision is distinct from those search terms.
        const searchFields = storageEntity.columns.filter(
          (c) => c.searchMapping === 'normalizedTextIndex',
        );
        const images = [
          ...this.#createdRecords
            .filter((r) => r.entityId === entityId)
            .map((r) => r.values),
          values,
        ];
        const searchValues = images.flatMap((image) =>
          searchFields.map((c) => String(image[c.canonicalFieldId] ?? '')),
        );
        for (
          let revision = 1;
          searchValues.some((value) => value.includes(String(revision)));
          revision++
        ) {
          await this.#invokeEffect(rule.rows.entityId, 'updateRecordEffect', {
            recordId: source.recordId,
            expectedRevision: revision,
            patch: {
              [rule.rows.valueFieldId]: source.values[rule.rows.valueFieldId],
            },
          });
        }
      }
    }
    const systemInput = operation.inputContract.systemInput;
    // ADR-0087 ruling 2026-11-21: on a shared record type a company-sourced
    // dateTime names the writer's working company; verification works in its
    // own arranged company, which the gateway then authorizes.
    if (!systemInput)
      for (const check of dateTimeChecks(storageEntity)) {
        const entry = values[check.canonicalFieldId];
        if (
          check.zoneSource === 'companyBusinessCalendar' &&
          entry &&
          typeof entry === 'object' &&
          !Array.isArray(entry)
        )
          values[check.canonicalFieldId] = {
            ...entry,
            companyId: await this.#verificationWorkingCompany(token),
          };
      }
    const systemArguments = systemInput
      ? {
          [systemInput.argumentKey]: await this.#systemInputValue(
            systemInput,
            token,
          ),
        }
      : {};
    return {
      ...systemArguments,
      recordId: stableUuid(`verification:${token}`),
      relations,
      values,
    };
  }

  #verificationWorkingCompany(token: string): Promise<string> {
    const key = this.#fixtures.size
      ? 'arrangedCompany'
      : 'dateTimeWorkingCompany';
    const existing = this.#systemInputValues.get(key);
    if (existing) return existing;
    const master = this.#storageEntities.find(
      (candidate) => candidate.legalEntityMaster !== undefined,
    );
    if (!master) {
      throw failure(
        'VERIFICATION_SYSTEM_INPUT_TARGET_MISSING',
        'a shared company-sourced dateTime has no constructible working company',
      );
    }
    const created = this.#create(
      master.entityId,
      `${token}-working-company`,
    ).then((record) => {
      this.#arrangedLegalEntityIds.add(record.recordId);
      return record.recordId;
    });
    this.#systemInputValues.set(key, created);
    return created;
  }

  #systemInputValue(
    input: NonNullable<
      VerificationOperationContract['inputContract']['systemInput']
    >,
    token: string,
  ): Promise<string> {
    const key = this.#fixtures.size
      ? 'arrangedCompany'
      : `${input.argumentKey}:${input.physicalColumn}`;
    const existing = this.#systemInputValues.get(key);
    if (existing) return existing;
    const master = this.#storageEntities.find(
      (candidate) => candidate.legalEntityMaster !== undefined,
    );
    if (!master) {
      throw failure(
        'VERIFICATION_SYSTEM_INPUT_TARGET_MISSING',
        'compiled system input has no constructible target entity',
      );
    }
    const created = this.#create(master.entityId, `${token}-system-input`).then(
      (record) => {
        this.#arrangedLegalEntityIds.add(record.recordId);
        return record.recordId;
      },
    );
    this.#systemInputValues.set(key, created);
    return created;
  }

  #invokeEffect(
    entityId: string,
    effectKind: string,
    input: Record<string, unknown>,
  ) {
    const operation = this.#operationByEffect.get(
      effectKey(entityId, effectKind),
    );
    if (!operation) {
      throw failure(
        'VERIFICATION_OPERATION_MISSING',
        `compiled operation is missing for ${entityId} ${effectKind}`,
      );
    }
    return this.#invokeOperation(operation, input);
  }

  async #invokeOperation(
    operation: VerificationOperationContract,
    input: Record<string, unknown>,
    retryKey?: string,
  ) {
    const key =
      retryKey ??
      stableUuid(
        `verification:idempotency:${this.#token(operation.operationId)}`,
      );
    const surface =
      operation.effect.kind === 'createRecordEffect' &&
      templateCreateSurface(this.view, operation.operationId);
    if (surface) {
      if (!this.verifierPool)
        throw new Error(
          'Template verification requires the verifier connection.',
        );
      await withWorkflowVerifierTransaction(
        this.verifierPool,
        this.context,
        (client) =>
          client.query(
            'SELECT platform.review_record_template_probe($1,$2,$3,$4,$5)',
            [
              this.view.release.releaseId,
              this.view.pointer.fence,
              surface.surfaceId,
              key,
              input,
            ],
          ),
      );
    }
    const reviewed = reviewsStockTransfer(operation)
      ? await this.operationGateway.prepareIssueConfirmation(
          this.view,
          operation.operationId,
          String(input.recordId),
          this.#createdRecords.find((r) => r.recordId === input.recordId)
            ?.legalEntityId ?? '',
        )
      : null;
    const result = await this.operationGateway.invoke(
      this.view,
      {
        confirmationGrant:
          operation.confirmation === 'humanRequired'
            ? (reviewed?.grant ??
              this.mediation.issueConfirmationGrant(
                this.view,
                operation.operationId,
                input as ImmutableJsonValue,
              ))
            : null,
        idempotencyKey: key,
        input: reviewed?.review.input ?? input,
        operationId: operation.operationId,
        schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
      },
      this.mediation.issueInvocation(this.view, 'API'),
    );
    if (result.outcome !== 'succeeded') {
      throw failure(
        'VERIFICATION_OPERATION_FAILED',
        // The gateway reports WHY it declined; discarding that turned every
        // unsupported outcome into the same unactionable sentence.
        `verification operation ${operation.operationId} did not succeed: ${result.outcome}${result.unsupportedReason ? ` (${result.unsupportedReason})` : ''}`,
      );
    }
    return result;
  }

  #invokeQueryById(queryId: string, record: VerificationRecord, token: string) {
    const query = this.#requiredQuery(queryId);
    if (query.queryType === 'get') {
      return this.#invokeQuery(query, { recordId: record.recordId }, record);
    }
    if (query.queryType === 'resolve') {
      const key = query.resolveMatchKeys[0];
      return this.#invokeQuery(
        query,
        { text: key ? String(record.values[key.fieldId]) : token },
        record,
      );
    }
    if (query.queryType === 'search') {
      const selected = query.selections[0];
      return this.#invokeQuery(
        query,
        { text: selected ? String(record.values[selected.fieldId]) : token },
        record,
      );
    }
    return this.#invokeQuery(query, {}, record);
  }

  #invokeQuery(
    query: VerificationQueryContract & { readonly queryType: 'aggregate' },
    arguments_: Record<string, unknown>,
    record: VerificationRecord,
  ): Promise<SemanticAggregateResultEnvelope>;
  #invokeQuery(
    query: VerificationQueryContract,
    arguments_: Record<string, unknown>,
    record: VerificationRecord,
  ): Promise<SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope>;
  async #invokeQuery(
    query: VerificationQueryContract,
    arguments_: Record<string, unknown>,
    record: VerificationRecord,
  ): Promise<SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope> {
    const readBackArguments = verificationReadBackArguments(
      query,
      arguments_,
      record.legalEntityId,
      this.#arrangedLegalEntityIds,
    );
    const executionContext: SemanticQueryExecutionContext =
      record.legalEntityId !== null && query.legalEntityScope === undefined
        ? {
            legalEntityReadScope: await issueLegalEntityReadScope(
              this.currentPolicy,
              this.view,
              [record.legalEntityId],
            ),
          }
        : {};
    return this.#dispatchQuery(query, readBackArguments, executionContext);
  }

  #invokeScopeOmissionQuery(
    query: VerificationQueryContract & { readonly queryType: 'aggregate' },
  ): Promise<SemanticAggregateResultEnvelope>;
  #invokeScopeOmissionQuery(
    query: VerificationQueryContract,
  ): Promise<SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope>;
  #invokeScopeOmissionQuery(
    query: VerificationQueryContract,
  ): Promise<SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope> {
    return this.#dispatchQuery(query, {});
  }

  #dispatchQuery(
    query: VerificationQueryContract & { readonly queryType: 'aggregate' },
    arguments_: Record<string, unknown>,
    executionContext?: SemanticQueryExecutionContext,
  ): Promise<SemanticAggregateResultEnvelope>;
  #dispatchQuery(
    query: VerificationQueryContract,
    arguments_: Record<string, unknown>,
    executionContext?: SemanticQueryExecutionContext,
  ): Promise<SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope>;
  #dispatchQuery(
    query: VerificationQueryContract,
    arguments_: Record<string, unknown>,
    executionContext: SemanticQueryExecutionContext = {},
  ): Promise<SemanticAggregateResultEnvelope | SemanticQueryResultEnvelope> {
    const request = {
      arguments: arguments_,
      queryId: query.queryId,
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    };
    return query.queryType === 'aggregate'
      ? this.queryGateway.invokeAggregate(this.view, request, executionContext)
      : this.queryGateway.invoke(this.view, request, executionContext);
  }

  async #captureRejection(
    operation: Promise<unknown>,
    expectedCodes: readonly string[] = [],
    expectedMessage?: string,
  ) {
    try {
      await operation;
    } catch (error) {
      const code =
        error instanceof ModuleRuntimeInterpreterError
          ? error.code
          : isRecord(error) && typeof error.code === 'string'
            ? error.code
            : null;
      if (
        !code ||
        (expectedCodes.length > 0 && !expectedCodes.includes(code)) ||
        (expectedMessage !== undefined &&
          (!(error instanceof Error) || error.message !== expectedMessage))
      ) {
        throw error;
      }
      return {
        code,
        subjectId:
          error instanceof ModuleRuntimeInterpreterError
            ? error.subjectId
            : isRecord(error) && typeof error.subjectId === 'string'
              ? error.subjectId
              : null,
      };
    }
    throw failure(
      'VERIFICATION_NEGATIVE_PROBE_DID_NOT_FAIL',
      'verification negative probe unexpectedly succeeded',
    );
  }

  #createOperation(entityId: string): VerificationOperationContract {
    const operation = this.#operationByEffect.get(
      effectKey(entityId, 'createRecordEffect'),
    );
    if (!operation) {
      throw failure(
        'VERIFICATION_CREATE_OPERATION_MISSING',
        `compiled create operation is missing for ${entityId}`,
      );
    }
    return operation;
  }

  #requiredOperation(operationId: string): VerificationOperationContract {
    const operation = this.#operationById.get(operationId);
    if (!operation) {
      throw failure(
        'VERIFICATION_OPERATION_MISSING',
        `compiled verification operation is missing: ${operationId}`,
      );
    }
    return operation;
  }

  #requiredStorageEntity(
    entityId: string,
  ): StorageTargetPayloadV1['entities'][number] {
    const entity = this.#storageEntities.find(
      (candidate) => candidate.entityId === entityId,
    );
    if (!entity) {
      throw failure(
        'VERIFICATION_STORAGE_ENTITY_MISSING',
        `compiled verification entity has no storage target: ${entityId}`,
      );
    }
    return entity;
  }

  #requiredField(entityId: string, fieldId: string): VerificationFieldContract {
    const field = this.#createOperation(entityId).inputContract.fields.find(
      (candidate) => candidate.fieldId === fieldId,
    );
    if (!field) {
      throw failure(
        'VERIFICATION_FIELD_MISSING',
        `compiled verification field is missing: ${fieldId}`,
      );
    }
    return field;
  }

  #requiredQuery(queryId: string): VerificationQueryContract {
    const query = this.#queryById.get(queryId);
    if (!query) {
      throw failure(
        'VERIFICATION_QUERY_MISSING',
        `compiled verification query is missing: ${queryId}`,
      );
    }
    return query;
  }

  #queryForEntity(
    entityId: string,
    queryType: VerificationQueryContract['queryType'],
    admits: (query: VerificationQueryContract) => boolean,
  ): VerificationQueryContract {
    const query = this.#findQueryForEntity(entityId, queryType, admits);
    if (!query) {
      throw failure(
        'VERIFICATION_QUERY_MISSING',
        `compiled ${queryType} query of ${entityId} that ${admits.name} admits is missing`,
      );
    }
    return query;
  }

  /**
   * The entity's first plain query of the type that `admits` admits: one the
   * gateway executes (`gatewayExecutes`) for a probe that reads through the
   * query's own filter, or a get that returns any live record by id
   * (`returnsAnyLiveRecordById`) for a read that must find its record.
   */
  #findQueryForEntity(
    entityId: string,
    queryType: VerificationQueryContract['queryType'],
    admits: (query: VerificationQueryContract) => boolean,
  ): VerificationQueryContract | undefined {
    // Verification's gateway registers no read-model executors, so it reads
    // its records through the entity's plain query of that type. A read-model
    // query of the same type, such as an order read with its totals, presents
    // the same records; it sorts wherever its id falls and is never the read.
    // Nor is a query `admits` refuses, wherever it sorts.
    return this.#plainQueriesByEntity
      .get(effectKey(entityId, queryType))
      ?.find((candidate) => admits(candidate));
  }

  #token(label: string): string {
    this.#ordinal += 1;
    const hash = createHash('sha256')
      .update('northstar.semantic-verification-probe/v1', 'utf8')
      .update(Uint8Array.of(0))
      .update(this.view.release.contentHash, 'utf8')
      .update(Uint8Array.of(0))
      .update(this.view.release.releaseId, 'utf8')
      .update(Uint8Array.of(0))
      .update(label, 'utf8')
      .update(Uint8Array.of(0))
      .update(String(this.#ordinal), 'utf8');
    // PUBLISH-RETRY-1: a retry's tokens differ from the earlier attempt's;
    // a first attempt hashes exactly what it did before.
    if (this.#attemptSalt)
      hash.update(Uint8Array.of(0)).update(this.#attemptSalt, 'utf8');
    return hash.digest('hex').slice(0, 12);
  }
}

function runtimeProjection<TFamily extends RequestRuntimeProjectionFamily>(
  compiled: CompileSuccess,
  familyId: TFamily,
): RuntimeProjection<TFamily> {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (candidate) => candidate.familyId === familyId,
  );
  if (!reference) {
    throw failure(
      'VERIFICATION_RUNTIME_PROJECTION_MISSING',
      `candidate runtime projection is missing: ${familyId}`,
    );
  }
  const manifestArtifact = compiled.bundle.artifacts.find(
    (artifact) => artifact.contentHash === reference.artifactRoot,
  );
  if (!manifestArtifact) {
    throw failure(
      'VERIFICATION_RUNTIME_PROJECTION_MANIFEST_MISSING',
      `candidate runtime projection manifest is missing: ${familyId}`,
    );
  }
  const manifest = decode(
    manifestArtifact.canonicalBytes,
  ) as unknown as ProjectionManifestEnvelope;
  const chunk = compiled.bundle.artifacts.find(
    (artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash,
  );
  if (!chunk || manifest.chunks.length !== 1) {
    throw failure(
      'VERIFICATION_RUNTIME_PROJECTION_CHUNK_MISSING',
      `candidate runtime projection chunk is missing: ${familyId}`,
    );
  }
  return Object.freeze({
    artifactRoot: reference.artifactRoot,
    familyId,
    instanceId: reference.instanceId,
    payload: decode(chunk.canonicalBytes) as ImmutableJsonValue,
    payloadSchemaVersion: reference.payloadSchemaVersion,
    semanticDigest: reference.semanticDigest,
  });
}

const aggregateParameterMismatchReason =
  'aggregate query arguments do not match the declared parameters';

/**
 * Verification may read back only a legal entity that its own arrangement
 * created. The returned operand still travels through SemanticQueryGateway,
 * where the existing verification policy issues the normal read scope.
 */
export function verificationReadBackArguments(
  query: Pick<VerificationQueryContract, 'legalEntityScope' | 'queryId'>,
  arguments_: Readonly<Record<string, unknown>>,
  legalEntityId: string | null,
  arrangedLegalEntityIds: ReadonlySet<string>,
): Record<string, unknown> {
  const scope = query.legalEntityScope;
  if (legalEntityId !== null && !arrangedLegalEntityIds.has(legalEntityId)) {
    throw failure(
      'VERIFICATION_LEGAL_ENTITY_SCOPE_NOT_ARRANGED',
      `verification query may read back only its arranged legal entity: ${query.queryId}`,
    );
  }
  if (!scope) return { ...arguments_ };
  if (legalEntityId === null) {
    throw failure(
      'VERIFICATION_LEGAL_ENTITY_SCOPE_ARRANGEMENT_MISSING',
      `verification query requires an arranged legal entity: ${query.queryId}`,
    );
  }
  if (Object.hasOwn(arguments_, scope.operand.parameterId)) {
    throw failure(
      'VERIFICATION_LEGAL_ENTITY_SCOPE_ALREADY_SUPPLIED',
      `verification query read-back scope already has an external value: ${query.queryId}`,
    );
  }
  return {
    ...arguments_,
    [scope.operand.parameterId]:
      scope.cardinality === 'exactlyOne'
        ? legalEntityId
        : Object.freeze([legalEntityId]),
  };
}

/**
 * Verification has no authority to invent aggregate parameter values. It
 * therefore traverses the real registered aggregate ingress with every
 * declared parameter omitted and records only the exact typed contract
 * refusal. A parameterless aggregate asks no caller-specific business
 * question, so it is executed normally instead.
 */
export async function executeAggregateVerificationProbe(
  query: Pick<
    VerificationQueryContract,
    'legalEntityScope' | 'parameters' | 'queryId'
  >,
  invoke: () => Promise<SemanticAggregateResultEnvelope>,
): Promise<
  | SemanticAggregateResultEnvelope
  | Readonly<{
      code:
        | 'MALFORMED_SEMANTIC_QUERY_REQUEST'
        | 'SEMANTIC_QUERY_LEGAL_ENTITY_SCOPE_INVALID';
      kind: 'aggregateParameterOmissionRefusal';
      queryId: string;
      reason: string;
      schemaVersion: 'northstar.release-verification-aggregate-probe/v1';
    }>
> {
  if (!Array.isArray(query.parameters)) {
    throw failure(
      'VERIFICATION_AGGREGATE_PARAMETER_CONTRACT_MISSING',
      `compiled aggregate query has no parameter contract: ${query.queryId}`,
    );
  }
  if (query.parameters.length === 0) {
    return invoke();
  }
  try {
    await invoke();
  } catch (error) {
    const refusal = query.legalEntityScope
      ? error instanceof MalformedLegalEntityScopeArgumentError &&
        error.code === 'SEMANTIC_QUERY_LEGAL_ENTITY_SCOPE_INVALID' &&
        error.reason === 'selection-omitted'
        ? { code: error.code, reason: error.reason }
        : null
      : error instanceof MalformedSemanticQueryRequestError &&
          error.code === 'MALFORMED_SEMANTIC_QUERY_REQUEST' &&
          error.message === aggregateParameterMismatchReason
        ? { code: error.code, reason: error.message }
        : null;
    if (!refusal) throw error;
    return Object.freeze({
      ...refusal,
      kind: 'aggregateParameterOmissionRefusal' as const,
      queryId: query.queryId,
      schemaVersion:
        'northstar.release-verification-aggregate-probe/v1' as const,
    });
  }
  throw failure(
    'VERIFICATION_AGGREGATE_PARAMETER_OMISSION_NOT_REFUSED',
    `parameterized aggregate query accepted omitted arguments: ${query.queryId}`,
  );
}

function compiledProjectionPayload<T>(
  compiled: CompileSuccess,
  familyId: string,
): T {
  return compiledProjectionBinding(compiled, familyId).payload as T;
}

function compiledProjectionBinding(
  compiled: CompileSuccess,
  familyId: string,
): PinnedCapabilityProjection {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (projection) => projection.familyId === familyId,
  );
  if (!reference) {
    throw failure(
      'VERIFICATION_RUNTIME_PROJECTION_UNAVAILABLE',
      `candidate release does not carry projection ${familyId}`,
    );
  }
  const manifestArtifact = compiled.bundle.artifacts.find(
    (artifact) => artifact.contentHash === reference.artifactRoot,
  );
  if (!manifestArtifact) {
    throw failure(
      'VERIFICATION_RUNTIME_PROJECTION_MANIFEST_MISSING',
      `candidate release lacks projection manifest ${familyId}`,
    );
  }
  const manifest = decode(
    manifestArtifact.canonicalBytes,
  ) as unknown as ProjectionManifestEnvelope;
  if (familyId === PROJECTION_FAMILY_IDS.workflow) {
    const requirement = manifest.requiredRuntimeCapability;
    if (
      !requirement ||
      requirement.capabilityId !==
        reference.requiredRuntimeCapability.capabilityId ||
      requirement.minimumVersion !==
        reference.requiredRuntimeCapability.minimumVersion
    )
      throw failure(
        'WORKFLOW_PROJECTION_MISMATCH',
        'Workflow manifest capability does not match the release reference',
      );
    const unsupported = unsupportedRuntimeCapability(familyId, requirement);
    if (unsupported)
      throw failure('UNSUPPORTED_RUNTIME_CAPABILITY', unsupported);
  }
  const chunk = compiled.bundle.artifacts.find(
    (artifact) => artifact.contentHash === manifest.chunks[0]?.contentHash,
  );
  if (!chunk || manifest.chunks.length !== 1) {
    throw failure(
      'VERIFICATION_RUNTIME_PROJECTION_CHUNK_MISSING',
      `candidate release lacks projection payload ${familyId}`,
    );
  }
  return Object.freeze({
    contentHash: chunk.contentHash,
    payload: decode(chunk.canonicalBytes),
  });
}

/** A formula fixture's civil text becomes a whole typed dateTime entry. */
function dateTimeFixtureValue(
  entity: StorageTargetPayloadV1['entities'][number],
  fieldId: string,
  value: unknown,
): unknown {
  const dateTime = dateTimeCheck(entity, fieldId);
  if (!dateTime || typeof value !== 'string') return value;
  return {
    schemaVersion: 'northstar.date-time-value/v1',
    civil: value,
    ...(dateTime.zoneSource === 'perRecordIana' ? { zone: 'Etc/UTC' } : {}),
  };
}

function verificationFieldValue(
  field: VerificationFieldContract,
  token: string,
  entity: StorageTargetPayloadV1['entities'][number],
  distinguishNumbers = false,
): unknown {
  // ADR-0087: a logical dateTime is written whole, as typed entry.
  const dateTime = dateTimeCheck(entity, field.fieldId);
  if (dateTime)
    return {
      schemaVersion: 'northstar.date-time-value/v1',
      civil: '2026-01-01T12:34',
      ...(dateTime.zoneSource === 'perRecordIana' ? { zone: 'Etc/UTC' } : {}),
    };
  switch (field.fieldKind) {
    case 'addressFieldType':
      return {
        schemaVersion: 'northstar.address-value/v1',
        text: 'Verification address',
      };
    case 'booleanFieldType':
      return verificationBooleanFieldValue(entity, field.fieldId);
    case 'enumFieldType':
      if (!field.enumOptionIds[0]) {
        throw failure(
          'VERIFICATION_ENUM_OPTION_MISSING',
          `enum verification field has no option: ${field.fieldId}`,
        );
      }
      return field.enumOptionIds[0];
    case 'integerFieldType':
      return verificationNumericValue(field.fieldId, token);
    case 'exactDecimalFieldType':
    case 'moneyFieldType':
    case 'quantityFieldType':
      return verificationDecimalValue(field, token);
    case 'dateFieldType':
      return '2026-01-01';
    case 'timeFieldType':
      return '12:34:56';
    case 'dateTimeFieldType':
      return field.temporal.timezoneSemantics === 'utcInstant'
        ? '2026-01-01T12:34:56.000Z'
        : '2026-01-01T12:34:56.000';
    case 'textFieldType': {
      // CUSTOMIZE-6: a field with declared allowed values is probed with one.
      if (field.allowedTexts?.length) return field.allowedTexts[0]!;
      const digest = createHash('sha256')
        .update(token, 'utf8')
        .update(Uint8Array.of(0))
        .update(field.fieldId, 'utf8')
        .digest('hex');
      // Search exclusions probe short numeric strings. Keep unconstrained text
      // witnesses disjoint from those strings without changing search behavior.
      const value =
        'V-' +
        (distinguishNumbers
          ? digest.replace(/[0-9]/gu, (digit) =>
              String.fromCharCode(103 + Number(digit)),
            )
          : digest);
      return field.bounds.maximumLength === null
        ? value
        : [...value].slice(0, field.bounds.maximumLength).join('');
    }
    default:
      throw failure(
        'VERIFICATION_FIELD_KIND_UNSUPPORTED',
        `verification field kind is unsupported: ${field.fieldKind}`,
      );
  }
}

function verificationBooleanFieldValue(
  entity: StorageTargetPayloadV1['entities'][number],
  fieldId: string,
): boolean {
  const column = entity.columns.find(
    (candidate) => candidate.canonicalFieldId === fieldId,
  );
  if (!column) {
    throw failure(
      'VERIFICATION_STORAGE_FIELD_MISSING',
      `compiled verification field has no storage column: ${fieldId}`,
    );
  }
  const predicates = [
    ...entity.uniqueKeys.map((unique) => unique.predicate),
    ...(entity.legalEntityMaster
      ? [entity.legalEntityMaster.defaultUniqueIndex.predicate]
      : []),
  ];
  const constrainedValues = new Set<boolean>();
  for (const predicate of predicates) {
    const constrainedValue = booleanPredicateValue(
      predicate,
      column.physicalName,
    );
    if (constrainedValue !== null) constrainedValues.add(constrainedValue);
  }
  if (constrainedValues.size === 0) return true;
  if (constrainedValues.size === 1) {
    return !constrainedValues.values().next().value;
  }
  throw failure(
    'VERIFICATION_CONSTRAINED_DOMAIN_EXHAUSTED',
    `compiled partial uniqueness constraints admit no collision-free boolean probe: ${fieldId}`,
  );
}

function booleanPredicateValue(
  predicate: string,
  physicalColumnName: string,
): boolean | null {
  const normalizedTerms = predicate
    .split(/\s+AND\s+/iu)
    .map((term) => withoutEdges(term.trim(), '(', ')'));
  const fieldTerm = normalizedTerms.find(
    (term) =>
      term.split(/\s+/u)[0]?.toLowerCase() === physicalColumnName.toLowerCase(),
  );
  if (!fieldTerm) {
    if (
      predicate
        .split(/[^a-z0-9_]+/iu)
        .some(
          (token) => token.toLowerCase() === physicalColumnName.toLowerCase(),
        )
    ) {
      throw failure(
        'VERIFICATION_PARTIAL_UNIQUE_PREDICATE_UNSUPPORTED',
        `compiled partial uniqueness predicate is not a boolean conjunction: ${physicalColumnName}`,
      );
    }
    return null;
  }
  const tokens = fieldTerm.split(/\s+/u);
  if (
    tokens.length !== 3 ||
    tokens[1]?.toUpperCase() !== 'IS' ||
    (tokens[2]?.toUpperCase() !== 'TRUE' &&
      tokens[2]?.toUpperCase() !== 'FALSE')
  ) {
    throw failure(
      'VERIFICATION_PARTIAL_UNIQUE_PREDICATE_UNSUPPORTED',
      `compiled partial uniqueness predicate is not a boolean conjunction: ${physicalColumnName}`,
    );
  }
  return tokens[2].toUpperCase() === 'TRUE';
}

function verificationNumericValue(fieldId: string, token: string): string {
  const hex = createHash('sha256')
    .update(token, 'utf8')
    .update(Uint8Array.of(0))
    .update(fieldId, 'utf8')
    .digest('hex')
    .slice(0, 12);
  return BigInt(`0x${hex}`).toString(10);
}

/**
 * The values release verification writes into the operands of a derived
 * value (ADR-0094 amendment 4). Each is small and token-distinct: one digit
 * and one decimal place (`4.7`) when the operand has a scale, so no sentinel
 * text can contain it (the search probes look for it as a substring), or a
 * four-digit whole number at scale 0. Every derivation is bounded with all its
 * operands at their largest such magnitude; if that bound does not fit the
 * target, its operands get `1`, which keeps any product, sum or difference as
 * small as the declaration's own literals.
 */
/**
 * X7: the stored date or date-time fields that end a duration (its `to`
 * operand, when that is a plain field other than its start). Verification
 * arranges each far after its start; a validation's default witness does not
 * replace it (a probe that names it explicitly still does), so a duration is
 * never the "1" of two witness dates a day apart.
 */
function durationEnds(
  derived: readonly CompiledDerivedField[] | undefined,
): ReadonlySet<string> {
  const derivedIds = new Set((derived ?? []).map(({ fieldId }) => fieldId));
  const ends = new Set<string>();
  const visit = (term: CompiledDerivedField['expression']): void => {
    if (
      (term.kind === 'duration' || term.kind === 'calendarCount') &&
      term.to.kind === 'field' &&
      !derivedIds.has(term.to.fieldId) &&
      !(term.from.kind === 'field' && term.from.fieldId === term.to.fieldId)
    )
      ends.add(term.to.fieldId);
    if (term.kind === 'arithmetic') [term.left, term.right].forEach(visit);
    if (term.kind === 'duration') [term.from, term.to].forEach(visit);
    if (term.kind === 'shift') [term.from, term.amount].forEach(visit);
    if (
      term.kind === 'least' ||
      term.kind === 'greatest' ||
      term.kind === 'round' ||
      term.kind === 'conditional' ||
      term.kind === 'dayCount' ||
      term.kind === 'calendarCount'
    )
      calculationChildren(term).forEach(visit);
    if (isFormulaTerm(term)) formulaChildren(term).forEach(visit);
  };
  for (const field of derived ?? []) visit(field.expression);
  return ends;
}

function derivedOperandValues(
  derived: readonly CompiledDerivedField[] | undefined,
  fields: readonly VerificationFieldContract[],
  token: string,
): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  if (!derived?.length) return out;
  const scaleOf = (fieldId: string) =>
    fields.find((field) => field.fieldId === fieldId)?.bounds.scale ?? 0;
  const digest = (fieldId: string) =>
    createHash('sha256')
      .update(token, 'utf8')
      .update(Uint8Array.of(0))
      .update(fieldId, 'utf8')
      .digest();
  const candidate = (fieldId: string) => {
    const bytes = digest(fieldId);
    return scaleOf(fieldId) > 0
      ? `${String((bytes[0]! % 9) + 1)}.${String((bytes[1]! % 9) + 1)}`
      : String(1000 + (bytes.readUInt16BE(0) % 9000));
  };
  const largest = (fieldId: string) => (scaleOf(fieldId) > 0 ? 10 : 10_000);
  // X12: a derived operand is bounded by its own derivation, and its stored
  // operands are what verification writes (the order is acyclic).
  const derivedById = new Map(derived.map((field) => [field.fieldId, field]));
  const bound = (term: CompiledDerivedField['expression']): number => {
    if (term.kind === 'field') {
      const inner = derivedById.get(term.fieldId);
      return inner ? bound(inner.expression) : largest(term.fieldId);
    }
    if (term.kind === 'decimalLiteral') return Math.abs(Number(term.value));
    // X7: every date gets one day and every date-time one time (and a
    // witness moves them by a day or an hour or two), so a duration stays
    // well inside this bound in any unit.
    if (term.kind === 'duration')
      return { days: 10_000, hours: 240_000, minutes: 15_000_000 }[term.unit];
    if (term.kind === 'shift') return 0;
    // G16-LINKED-READS-S2: a header operand is the header's own value, not
    // one verification writes on the line, so it bounds nothing.
    if (term.kind === 'path') return Number.POSITIVE_INFINITY;
    // FORMULAS-1: nor has a function (a power), so its operands take "1".
    if (isFormulaTerm(term)) return Number.POSITIVE_INFINITY;
    // UNIVERSAL-CALCULATIONS-1: a day count is whole days like a duration;
    // the other calculation terms are bounded by their largest operand
    // (a rounding adds at most one unit).
    if (term.kind === 'dayCount' || term.kind === 'calendarCount')
      return 10_000;
    if (term.kind === 'round') return bound(term.operand) + 1;
    if (term.kind === 'conditional')
      return Math.max(bound(term.then), bound(term.else));
    const left = bound(term.left);
    const right = bound(term.right);
    if (term.kind === 'least' || term.kind === 'greatest')
      return Math.max(left, right);
    // FAB-GAPS-2: a quotient has no bound from its operands' bounds (a small
    // divisor makes it large), so its operands take the fallback "1".
    if (term.operator === 'divide') return Number.POSITIVE_INFINITY;
    return term.operator === 'multiply' ? left * right : left + right;
  };
  // X7: a date or date-time operand keeps its own probe value; only the
  // numbers that move it (a shift's amount) are arranged.
  const temporalOperandsOf = (
    term: CompiledDerivedField['expression'],
    into: Set<string>,
  ): void => {
    if (term.kind === 'field') {
      const inner = derivedById.get(term.fieldId);
      if (inner) operandsOf(inner.expression, into);
    } else if (term.kind === 'shift') {
      temporalOperandsOf(term.from, into);
      operandsOf(term.amount, into);
    } else if (isFormulaTerm(term) || term.kind === 'conditional')
      operandsOf(term, into);
  };
  const operandsOf = (
    term: CompiledDerivedField['expression'],
    into: Set<string>,
  ): Set<string> => {
    // FORMULAS-1: a text, a yes/no, a choice or a date keeps its own value.
    if (isFormulaTerm(term)) {
      for (const operand of formulaChildren(term)) operandsOf(operand, into);
    } else if (term.kind === 'field' && term.as) {
      return into;
    } else if (term.kind === 'field') {
      const inner = derivedById.get(term.fieldId);
      if (inner) {
        if (inner.valueType) temporalOperandsOf(inner.expression, into);
        else operandsOf(inner.expression, into);
      } else into.add(term.fieldId);
    } else if (term.kind === 'arithmetic') {
      operandsOf(term.left, into);
      operandsOf(term.right, into);
    } else if (term.kind === 'duration') {
      temporalOperandsOf(term.from, into);
      temporalOperandsOf(term.to, into);
    } else if (term.kind === 'shift') {
      temporalOperandsOf(term, into);
    } else if (term.kind === 'dayCount' || term.kind === 'calendarCount') {
      temporalOperandsOf(term.from, into);
      temporalOperandsOf(term.to, into);
    } else if (term.kind === 'round') {
      operandsOf(term.operand, into);
    } else if (term.kind === 'least' || term.kind === 'greatest') {
      operandsOf(term.left, into);
      operandsOf(term.right, into);
    } else if (term.kind === 'conditional') {
      for (const operand of calculationChildren(term))
        operandsOf(operand, into);
    }
    return into;
  };
  const fallback = new Set<string>();
  for (const field of derived) {
    const operands = field.valueType
      ? (() => {
          const into = new Set<string>();
          if (field.valueType === 'date' || field.valueType === 'dateTime')
            temporalOperandsOf(field.expression, into);
          else operandsOf(field.expression, into);
          return into;
        })()
      : operandsOf(field.expression, new Set());
    const fits =
      field.valueType !== undefined ||
      bound(field.expression) < 10 ** (field.precision - field.scale);
    for (const fieldId of operands) {
      if (!fits) fallback.add(fieldId);
      out.set(fieldId, candidate(fieldId));
    }
  }
  for (const fieldId of fallback) out.set(fieldId, '1');
  // BILLING-RULES-REDO-1 fix lane: a priced line refuses a write whose rule
  // inputs give no price, so verification writes inputs that always price:
  // a small percent off (1 to 9.9) and no amount off.
  for (const field of derived) {
    if (field.pricing?.percentOffFieldId !== undefined) {
      const fieldId = field.pricing.percentOffFieldId;
      const bytes = digest(fieldId);
      out.set(
        fieldId,
        scaleOf(fieldId) > 0
          ? `${String((bytes[0]! % 9) + 1)}.${String((bytes[1]! % 9) + 1)}`
          : String((bytes[0]! % 9) + 1),
      );
    }
    if (field.pricing?.amountOffFieldId !== undefined)
      out.set(field.pricing.amountOffFieldId, '0');
  }
  // X7: a duration's end is 1000 to 9999 days after its start (every date
  // gets 2026-01-01 and every date-time 12:34 that day), so the derived value
  // is as token-distinct as a scale-0 operand above, never the "0" a search
  // probe would find inside other sentinel text.
  for (const fieldId of durationEnds(derived)) {
    const kind = fields.find((field) => field.fieldId === fieldId)?.fieldKind;
    const date = civilDateText(
      civilDayNumber('2026-01-01')! +
        1000 +
        (digest(fieldId).readUInt16BE(2) % 9000),
    )!;
    if (kind === 'dateFieldType') out.set(fieldId, date);
    else if (kind === 'dateTimeFieldType') out.set(fieldId, `${date}T12:34`);
  }
  return out;
}

function verificationDecimalValue(
  field: VerificationFieldContract,
  token: string,
): string {
  const precision = field.bounds.precision ?? 12;
  const scale = field.bounds.scale ?? 0;
  const raw = BigInt(
    `0x${createHash('sha256')
      .update(token, 'utf8')
      .update(Uint8Array.of(0))
      .update(field.fieldId, 'utf8')
      .digest('hex')
      .slice(0, 12)}`,
  );
  const integerCapacity = Math.max(0, precision - scale);
  if (scale === 0) {
    const modulus = 10n ** BigInt(Math.max(1, Math.min(precision, 12)));
    return ((raw % (modulus - 1n)) + 1n).toString(10);
  }
  const integer =
    integerCapacity === 0
      ? '0'
      : (
          raw %
          10n ** BigInt(Math.max(1, Math.min(integerCapacity, 9)))
        ).toString(10);
  const fraction = (((raw / 10n) % 9n) + 1n).toString(10);
  return `${integer}.${fraction}`;
}

function hasNoRecords(value: unknown): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.records) &&
    value.records.length === 0
  );
}

function hasRecord(value: unknown, recordId: string): boolean {
  return (
    isRecord(value) &&
    Array.isArray(value.records) &&
    value.records.some(
      (record) => isRecord(record) && record.recordId === recordId,
    )
  );
}

/**
 * Whether the query gateway executes this query rather than answering it
 * `unsupported` without a read, as `SemanticQueryGateway.invoke` decides: the
 * query is active, and either Q0 with a filter the gateway's execution fence
 * (`inspectPredicateForExecution`) accepts -- only the literal `true` -- or
 * Q1 with a compiled filter plan, which the gateway hands to the executor.
 * The compiler admits any boolean Q0 filter, so a declared Q0 query can carry
 * `false` and never run; a Q1 plan applies the query's own filter.
 */
function gatewayExecutes(query: VerificationQueryContract): boolean {
  if (query.lifecycle !== 'active') return false;
  return query.tier !== 'q1'
    ? inspectPredicateForExecution(query.filter).outcome === 'accepted'
    : Boolean(query.filterPlan);
}

/**
 * Whether a get returns any live record by id: the gateway executes it
 * (`gatewayExecutes`) and its filter restricts nothing (`restrictsNothing`) --
 * a Q0 get with the literal `true`, or a Q1 get whose filter is a true
 * composition of literals. Cleanup and the number witness read only through
 * such gets: any other filter could hide a live record, which cleanup would
 * take as archived.
 */
function returnsAnyLiveRecordById(query: VerificationQueryContract): boolean {
  return gatewayExecutes(query) && restrictsNothing(query);
}

/**
 * Whether a query's filter restricts nothing: it references no field,
 * parameter or operand, and its value is true (`constantPredicateValue`) --
 * the literal `true`, or a composition of literals such as `not(false)`.
 */
function restrictsNothing(query: VerificationQueryContract): boolean {
  return constantPredicateValue(query.filter) === true;
}

/**
 * The value of a predicate built only from boolean literals with `not`,
 * `all` and `any`: the same for every row. The canonical predicate kernel
 * evaluates it (`inspectPredicateForExecution` with an evaluation request, as
 * a query filter), so verification keeps no evaluator of its own. Every term
 * is evaluated, and a field comparison is given no resolution, so a predicate
 * that compares a field -- its value can differ by row, and is unknown where
 * a value is absent -- has no constant value: `undefined`, as for any node or
 * shape the kernel does not parse.
 */
function constantPredicateValue(predicate: unknown): boolean | undefined {
  const receipt = inspectPredicateForExecution(predicate, {
    bindingPosition: 'queryFilter',
    resolveComparison: () => {
      throw new Error('a field comparison has no constant value');
    },
  });
  return receipt.outcome === 'evaluated' ? receipt.result : undefined;
}

/**
 * PUBLISH-RETRY-1: a leftover quantity entry is cleared before its archive
 * exactly when it holds an entered quantity (a field its witness's clear
 * empties is set), as only the accepted fixture record does.
 */
function leftoverFixture(
  clear: Record<string, unknown> | undefined,
  values: unknown,
): { readonly clear: Record<string, unknown> } | undefined {
  if (!clear || !isRecord(values)) return undefined;
  return Object.entries(clear).some(
    ([fieldId, value]) => value === null && values[fieldId] != null,
  )
    ? { clear }
    : undefined;
}

/** A query result's outcome, with the gateway's reason when it has one. */
function queryAnswer(result: unknown): string {
  if (!isRecord(result)) return 'no result';
  return typeof result.unsupportedReason === 'string'
    ? `${String(result.outcome)}: ${result.unsupportedReason}`
    : String(result.outcome);
}

function verificationActorIssuer(): TrustedActorEnvelopeIssuer {
  return new TrustedActorEnvelopeIssuer({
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

function stableUuid(label: string): string {
  const bytes = createHash('sha256')
    .update('northstar.release-verification-runtime-identity/v1', 'utf8')
    .update(Uint8Array.of(0))
    .update(label, 'utf8')
    .digest()
    .subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x40;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function arrangementPathToken(parentToken: string, relationId: string): string {
  return createHash('sha256')
    .update('northstar.semantic-verification-arrangement-path/v1', 'utf8')
    .update(Uint8Array.of(0))
    .update(parentToken, 'utf8')
    .update(Uint8Array.of(0))
    .update(relationId, 'utf8')
    .digest('hex');
}

function executionBinding(binding: ReleaseVerificationBinding) {
  return {
    artifactClosureDigest: binding.artifactClosureDigest,
    providerRunId: providerRunId(),
    releaseRoot: binding.releaseRoot,
    verificationPlanArtifactRoot: binding.verificationPlanArtifactRoot,
    verificationPlanSemanticDigest: binding.verificationPlanSemanticDigest,
  };
}

function providerRunId(): string {
  return `postgres-verification:${randomUUID()}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function insertEvidence(
  client: PoolClient,
  context: TrustedRequestContext,
  evidenceId: MintedUuid,
  resultSet: ExecutedVerificationResultSet,
  executionSource: Readonly<{
    environmentId: string;
    evidenceId: MintedUuid;
    tenantId: string;
  }> = {
    environmentId: context.environmentId,
    evidenceId,
    tenantId: context.tenantId,
  },
): Promise<void> {
  // ADR-0033: the impact-analysis document is closed. Migration 0018 subtracts
  // both declared keys and compares the remainder to '{}', so a third key is
  // rejected by the database rather than by this writer.
  const impactAnalysisDerivation =
    resultSet.schemaVersion === VERIFICATION_PARTITIONED_RESULT_SET_VERSION
      ? JSON.stringify({
          derivations: resultSet.derivations,
          schemaVersion: VERIFICATION_IMPACT_ANALYSIS_VERSION,
        })
      : null;
  await client.query(
    `INSERT INTO platform.release_verification_evidence (
       tenant_id, environment_id, verification_evidence_id, evidence_version,
       release_root, artifact_closure_digest,
       verification_plan_artifact_root, verification_plan_semantic_digest,
       verification_plan_digest, result_set_digest, result_count, provider,
       provider_run_id, executed_tenant_id, executed_environment_id,
       executed_evidence_id, execution_scope, skipped_scenario_ids,
       impact_analysis_derivation, created_by
     ) VALUES (
       $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
       $17,'[]'::jsonb,$18::jsonb,$19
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
      // Derived scenarios are evidence, never executions: the executed counter
      // and the durable derivation array length stay separate facts.
      resultSet.results.length,
      resultSet.provider,
      resultSet.providerRunId,
      executionSource.tenantId,
      executionSource.environmentId,
      executionSource.evidenceId,
      impactAnalysisDerivation === null ? 'FULL' : 'EXACT_PARTITION',
      impactAnalysisDerivation,
      context.principalId,
    ],
  );
  for (const result of resultSet.results) {
    await client.query(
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

function assertClosedCommand(command: ExecuteReleaseVerificationCommand): void {
  const expected = ['compiledRelease', 'evidenceId', 'releaseId'];
  const actual = Object.keys(command).sort(compare);
  if (
    actual.length !== expected.length ||
    actual.some((key, index) => key !== expected[index])
  ) {
    throw new TypeError(
      'release verification command is closed; skip, sampling, time-box, and unknown parameters are forbidden',
    );
  }
}

function snapshotExecutionCommand(
  command: ExecuteReleaseVerificationCommand,
): ExecuteReleaseVerificationCommand {
  assertClosedCommand(command);
  assertUuid(command.evidenceId, 'evidenceId');
  assertUuid(command.releaseId, 'releaseId');
  return Object.freeze({
    compiledRelease: structuredClone(command.compiledRelease),
    evidenceId: command.evidenceId,
    releaseId: command.releaseId,
  });
}

function assertExactCandidateArtifacts(
  compiledRelease: CompileSuccess,
  releaseRoot: string,
  persistedArtifacts: readonly CandidateArtifactRow[],
): void {
  const suppliedArtifacts = [...compiledRelease.bundle.artifacts].sort(
    (left, right) => compare(left.contentHash, right.contentHash),
  );
  const suppliedStagedArtifacts = [...compiledRelease.stagedArtifacts].sort(
    (left, right) => compare(left.contentHash, right.contentHash),
  );
  const persisted = [...persistedArtifacts].sort((left, right) =>
    compare(left.content_hash, right.content_hash),
  );
  const exactArtifacts = (supplied: typeof suppliedArtifacts): boolean =>
    supplied.length === persisted.length &&
    supplied.every((artifact, index) => {
      const stored = persisted[index];
      return (
        stored !== undefined &&
        artifact.contentHash === stored.content_hash &&
        artifact.artifactKind === stored.artifact_kind &&
        artifact.domainTag === stored.domain_tag &&
        artifact.mediaType === stored.media_type &&
        equalBytes(artifact.canonicalBytes, stored.canonical_bytes)
      );
    });
  const persistedRoot = persisted.find(
    (artifact) => artifact.content_hash === releaseRoot,
  );
  const manifestObjectBytes = new TextEncoder().encode(
    canonicalize(compiledRelease.bundle.releaseManifest),
  );
  if (
    !exactArtifacts(suppliedArtifacts) ||
    !exactArtifacts(suppliedStagedArtifacts) ||
    !persistedRoot ||
    !equalBytes(
      compiledRelease.bundle.releaseManifestBytes,
      persistedRoot.canonical_bytes,
    ) ||
    !equalBytes(manifestObjectBytes, persistedRoot.canonical_bytes)
  ) {
    throw failure(
      'VERIFICATION_CANDIDATE_ARTIFACT_MISMATCH',
      'verification execution requires the exact persisted candidate artifact bundle',
    );
  }
}

function equalBytes(left: Uint8Array, right: Uint8Array): boolean {
  return (
    left.byteLength === right.byteLength &&
    left.every((byte, index) => byte === right[index])
  );
}

function decode(bytes: Uint8Array): Record<string, unknown> {
  const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw failure(
      'VERIFICATION_ARTIFACT_INVALID',
      'verification artifact must be a canonical object',
    );
  }
  return value as Record<string, unknown>;
}

function digestCanonical(domain: string, value: unknown): string {
  return createHash('sha256')
    .update(domain, 'utf8')
    .update(Uint8Array.of(0))
    .update(canonicalize(value), 'utf8')
    .digest('hex');
}

function assertUuid(value: string, name: string): void {
  if (!VERSIONED_ID_ANY_CASE.test(value))
    throw new TypeError(`${name} must be a UUID`);
}

function compare(left: string, right: string): number {
  return left < right ? -1 : left > right ? 1 : 0;
}

function failure(
  code: string,
  message: string,
): ReleaseVerificationIntegrityError {
  return new ReleaseVerificationIntegrityError(code, message);
}

/** A refusal of the leftover family: its plain sentence, then the detail. */
function refusal(
  code: string,
  detail: string,
): ReleaseVerificationIntegrityError {
  return failure(
    code,
    `${verificationRefusalSentence(code) ?? code} Records: ${detail}`,
  );
}

/** PUBLISH-RETRY-1: how leftovers are archived (fixture clears, proven revisions). */
interface LeftoverArchive {
  readonly clears: ReadonlyMap<string, Record<string, unknown>>;
  /** `recordKey` -> its change documents as the proof saw them (review H3). */
  readonly proofs: ReadonlyMap<string, string>;
}

/** PUBLISH-RETRY-1: what the leftover recovery asks of the executor. */
function leftoverHooks(executor: SemanticVerificationExecutor): LeftoverHooks {
  return {
    beginRetryAttempt: () => executor.beginRetryAttempt(),
    archiveLeftovers: (findings, records) =>
      executor.archiveLeftoverProbeRecords(findings, records),
  };
}

interface LeftoverHooks {
  /** This release had an earlier attempt: salt this attempt's probe tokens. */
  readonly beginRetryAttempt: () => void;
  /**
   * Archives `records` (leftovers of one release, from `findings`) where it
   * can; returns those whose type it lacks.
   */
  readonly archiveLeftovers: (
    findings: LeftoverFindings,
    records: readonly LeftoverRecord[],
  ) => Promise<readonly LeftoverRecord[]>;
}
