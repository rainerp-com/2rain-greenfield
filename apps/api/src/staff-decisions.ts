import { supportsWorkflowSdk } from '../../../packages/postgres-provider/src/workflow-sdk-version.js';
import { workerLogDetail } from '@north-star/postgres-provider/worker-log-detail';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import {
  SYSTEM_EXECUTION_PRINCIPAL,
  type MintedUuid,
} from '../../../packages/platform-runtime/src/index.js';
import {
  assertActivationLineageKept,
  assertStepBackLineageKept,
  type ClearedChecks,
  CustomizationServiceRefusal,
  type UpgradeStagingMemory,
  type StaffReviewRequestOutcome,
} from '@north-star/postgres-provider/customization-service';
import { ModuleStorageMaterializationError } from '../../../packages/postgres-provider/src/module-storage-materializer.js';
import {
  PostgresReleaseApprovalService,
  ReleaseApprovalError,
} from '@north-star/postgres-provider/release-approval-service';
import { PostgresReleaseActivationService } from '@north-star/postgres-provider/release-activation-service';
import {
  askingSetUp,
  SetUpFaultRefusal,
  setUpStopNow,
  type AskSetUp,
  type SetUpStop,
} from '../../../packages/postgres-provider/src/setup-stop.js';
import { withActivationVerifierTransaction } from '@north-star/postgres-provider/request-context';
import {
  WORKFLOW_ENGINE_BUILD,
  WORKFLOW_HOST_VERSION,
} from '../../../packages/postgres-provider/src/workflow-execution.js';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '../../../packages/runtime/src/request-context.js';
import {
  assertPilotDatabase,
  check,
  type StaffRealm,
} from './staff-protocol.js';

interface ReleaseDecision {
  candidate: MintedUuid;
  maker: string;
  preparation: MintedUuid;
  upgrade: MintedUuid | null;
  /** SOLE-OWNER-APPROVAL-1: present only when the terms reader allowed it. */
  ownApproval?: { reason: string; approvers: number };
}
/** Why somebody may approve what they made: alone (0209, 0481), or as the owner
 *  where everybody who can approve made a part of the new version (0503). A word
 *  that is not here lets nothing through. */
const OWN_APPROVALS: ReadonlySet<string | undefined> = new Set([
  'sole-owner',
  'owner-when-stuck',
]);
type ReviewedDecision =
  | { verifierAction: 'complete' }
  | {
      verifierAction: 'record-release-approvals';
      principal: string;
      targets: ReleaseDecision[];
    }
  | {
      verifierAction: 'verify-retry-runtime';
      principal: string;
      targets: { engine: string; host: string; sdkVersion: string }[];
    };
interface PendingDecision {
  proof_id: MintedUuid;
  decision_kind: string;
  company_id: string | null;
}
type StaffDecisionRefusal =
  | 'review-required'
  | 'role-ceiling-changed'
  // OWNER-SEAT-3: a refused owner-seat decision, terminal, with its reason.
  | 'not-applied';
type ReleaseScope = Pick<StaffRealm, 'tenantId' | 'environmentId'>;

function contextFor(realm: ReleaseScope, principalId: string) {
  return new AuthenticatedRequestEntryAdapter(async () => ({
    tenantId: realm.tenantId,
    environmentId: realm.environmentId,
    principalId,
  })).enter({});
}

/**
 * SIGN-SLOT-CUSTOMIZE S1 fix round 1 F1 (design note 4.1, edge 5): a staff
 * decision moves the live pointer through the kernel without
 * `CustomizationService.activate`, so it runs the same two checks here, live
 * release to target. A candidate compiled against an older parent can never
 * drop an open-item role or bring a consent revision back with new words.
 * The kernel's compare-and-swap keeps the live release the one read here.
 */
async function assertDecisionKeepsLineage(
  client: pg.PoolClient,
  context: TrustedRequestContext,
  pointerId: string,
  targetReleaseId: string,
  stepBack: boolean,
  /** STOP-1: asked where a yes is recorded; the switch asks by itself. */
  ask?: AskSetUp,
): Promise<void> {
  const { rows } = await client.query<{
    live_release: string | null;
    live: Uint8Array | null;
    target: Uint8Array | null;
  }>(
    `SELECT (SELECT pointer.release_id FROM platform.active_release_pointers AS pointer
              WHERE pointer.tenant_id = $1 AND pointer.environment_id = $2
                AND pointer.pointer_id = $3) AS live_release,
            (SELECT revision.desired_state
               FROM platform.active_release_pointers AS pointer
               JOIN platform.tenant_releases AS release
                 USING (tenant_id, environment_id, release_id)
               JOIN platform.app_package_revisions AS revision
                 ON revision.tenant_id = release.tenant_id
                AND revision.revision_id = release.app_package_revision_id
              WHERE pointer.tenant_id = $1 AND pointer.environment_id = $2
                AND pointer.pointer_id = $3) AS live,
            (SELECT revision.desired_state
               FROM platform.tenant_releases AS release
               JOIN platform.app_package_revisions AS revision
                 ON revision.tenant_id = release.tenant_id
                AND revision.revision_id = release.app_package_revision_id
              WHERE release.tenant_id = $1 AND release.environment_id = $2
                AND release.release_id = $4) AS target`,
    [context.tenantId, context.environmentId, pointerId, targetReleaseId],
  );
  const { live, live_release: liveRelease, target } = rows[0]!;
  check(target);
  if (live)
    (stepBack ? assertStepBackLineageKept : assertActivationLineageKept)(
      { normalizedDefinitionBytes: live },
      { normalizedDefinitionBytes: target },
    );
  if (liveRelease && !stepBack)
    await ask?.(client, context, liveRelease, targetReleaseId);
}

// The verifier process holds this login. The service starts from a durable proof
// reference. Its caller cannot supply an actor, an approval row or release facts.
export async function applyStaffDecision(
  pool: pg.Pool,
  realm: StaffRealm,
  pending: PendingDecision,
  /** STOP-1: as the switch says; only a test gives its own. */
  setUpStop: SetUpStop | null = setUpStopNow(),
) {
  const system = await contextFor(
    realm,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  );
  const outcome = await askingSetUp(setUpStop, (ask) =>
    withActivationVerifierTransaction(pool, system, async (client) => {
      const { rows } = await client.query<{
        facts:
          | ReviewedDecision
          | {
              receipt: {
                attempts: MintedUuid[];
                refusal?: StaffDecisionRefusal | null;
              };
            };
      }>('SELECT platform.staff_apply_decision($1,$2,$3,$4,$5,$6) AS facts', [
        realm.tenantId,
        realm.environmentId,
        pending.company_id,
        pending.decision_kind,
        pending.proof_id,
        system.requestId,
      ]);
      const facts = rows[0]!.facts;
      if ('receipt' in facts)
        return facts.receipt.refusal ?? facts.receipt.attempts;
      if (facts.verifierAction === 'complete') return [];
      if (facts.verifierAction === 'verify-retry-runtime') {
        // An unavailable replay runtime rolls back the decision, journal and run together.
        check(
          facts.targets.every(
            (target) =>
              target.engine === WORKFLOW_ENGINE_BUILD &&
              target.host === WORKFLOW_HOST_VERSION &&
              supportsWorkflowSdk(target.sdkVersion),
          ),
        );
        return [];
      }
      check(facts.verifierAction === 'record-release-approvals');
      const actor = await contextFor(realm, facts.principal);
      await client.query(
        "SELECT set_config('north_star.principal_id',$1,true)",
        [actor.principalId],
      );
      const approvals = new PostgresReleaseApprovalService(pool);
      const attempts: MintedUuid[] = [];
      for (const target of facts.targets) {
        const preparation = await client.query<{
          expected_pointer_id: string;
          step_back: boolean;
        }>(
          `SELECT expected_pointer_id, staff_step_back_by IS NOT NULL AS step_back
             FROM platform.release_activation_preparations
            WHERE tenant_id = $1 AND environment_id = $2
              AND preparation_id = $3 AND target_release_id = $4`,
          [
            realm.tenantId,
            realm.environmentId,
            target.preparation,
            target.candidate,
          ],
        );
        check(preparation.rows[0]);
        await assertDecisionKeepsLineage(
          client,
          actor,
          preparation.rows[0].expected_pointer_id,
          target.candidate,
          preparation.rows[0].step_back,
          ask,
        );
        const created = await approvals.createApprovalOnClient(client, actor, {
          approvingHumanId: actor.principalId,
          issuingActorId: actor.principalId,
          initiatingHumanId: target.maker,
          sourceDecisionId: target.upgrade ?? pending.proof_id,
          staffProofId: pending.proof_id,
          preparationId: target.preparation,
          targetReleaseId: target.candidate,
          approvalId: randomUUID() as MintedUuid,
          activationAttemptId: randomUUID() as MintedUuid,
          ...(target.upgrade ? { customizationUpgradeId: target.upgrade } : {}),
          ...(OWN_APPROVALS.has(target.ownApproval?.reason)
            ? { ownApproval: true as const }
            : {}),
        });
        attempts.push(created.attempt.activationAttemptId);
      }
      return attempts;
    }),
  );
  if (outcome === 'review-required')
    throw new Error('reviewed decision changed');
  if (outcome === 'role-ceiling-changed')
    throw new Error('decision authority refused');
  if (outcome === 'not-applied') throw new Error('decision not applied');
  return outcome;
}

/**
 * ANSWERS-SIGNED-1: a yes that the verifier refuses for good is not tried again
 * until it runs out: the person who gave it reads that it was not recorded, and
 * why. Null where it may be recorded yet (a database that is not reachable).
 */
function refusedForGood(error: unknown): string | null {
  if (error instanceof ReleaseApprovalError)
    return error.code === 'REVIEWED_DIFF_MISMATCH'
      ? 'reviewed text differs'
      : 'approval refused';
  return error instanceof CustomizationServiceRefusal ||
    error instanceof SetUpFaultRefusal
    ? 'approval refused'
    : null;
}
async function recordRefusal(
  pool: pg.Pool,
  realm: StaffRealm,
  proof: MintedUuid,
  why: string,
) {
  const system = await contextFor(
    realm,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  );
  await withActivationVerifierTransaction(pool, system, (client) =>
    client.query('SELECT platform.staff_refuse_approval($1,$2,$3,$4,$5)', [
      realm.tenantId,
      realm.environmentId,
      proof,
      system.requestId,
      why,
    ]),
  );
}

/**
 * Activates one recorded attempt on the verifier login. The lineage checks run
 * first, on the attempt's own target and pointer (edge 5 of design note 4.1).
 */
export async function activateDecisionAttempt(
  pool: pg.Pool,
  realm: ReleaseScope,
  attempt: MintedUuid,
  setUpStop: SetUpStop | null = setUpStopNow(),
) {
  const system = await contextFor(
    realm,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  );
  await withActivationVerifierTransaction(pool, system, async (client) => {
    const approval = await client.query<{
      expected_pointer_id: string;
      target_release_id: string;
      step_back: boolean;
    }>(
      `SELECT approval.expected_pointer_id, approval.target_release_id,
              EXISTS (SELECT FROM platform.release_activation_preparations AS prep
                WHERE prep.tenant_id = approval.tenant_id AND prep.environment_id = approval.environment_id
                  AND prep.preparation_id = approval.preparation_id
                  AND prep.staff_step_back_by IS NOT NULL) AS step_back
         FROM platform.release_activation_attempts AS attempt
         JOIN platform.release_approvals AS approval
           ON approval.tenant_id = attempt.tenant_id
          AND approval.environment_id = attempt.environment_id
          AND approval.approval_id = attempt.approval_id
          AND approval.activation_attempt_id = attempt.activation_attempt_id
        WHERE attempt.tenant_id = $1 AND attempt.environment_id = $2
          AND attempt.activation_attempt_id = $3`,
      [realm.tenantId, realm.environmentId, attempt],
    );
    check(approval.rows[0]);
    // ROAD-SIGNED-1: the staff worker makes it live, for it asks once more, of whoever
    // asked for it, what the version before gives back.
    if (approval.rows[0].step_back)
      throw new CustomizationServiceRefusal(
        'CUSTOMIZE_NOT_APPROVED',
        'a step back is made live by the staff worker alone; start it, and it goes live in its next pass',
      );
    await assertDecisionKeepsLineage(
      client,
      system,
      approval.rows[0].expected_pointer_id,
      approval.rows[0].target_release_id,
      false,
    );
  });
  const kernel = new PostgresReleaseActivationService(pool, {
    transaction: withActivationVerifierTransaction,
    setUpStop,
  });
  const command = { activationAttemptId: attempt };
  if (await kernel.awaitsStorage(system, command))
    return { status: 'STORAGE_NOT_READY' as const };
  return kernel.activate(system, command);
}

/** A failing attempt is retried on this many ticks, then given up for good. */
export const ACTIVATION_RETRY_LIMIT = 5;

/**
 * OWNER-ACTIVATION-3: after this many passes in a row that could not finish an
 * attempt for a reason that does not count (WAITING), or any failure of a
 * committed switch, the owner sees a waiting notice on Customize.
 */
export const ACTIVATION_NOTICE_AFTER = 5;

/** The publishing service's go-live and repair entries; nothing else of it. */
export interface StaffPublisher {
  activateApprovedAttempt(attempt: string): Promise<unknown>;
  reconcileServing(): Promise<void>;
  /** PUBLISH-CLEAN-1: archive what a check that was cut off left live. */
  clearUnfinishedChecks?(): Promise<ClearedChecks | null>;
  /** OWNER-SEAT-3: stage drafted platform upgrades for a staff decision. */
  stageDraftedUpgrades?(
    memory?: UpgradeStagingMemory,
    now?: () => number,
  ): Promise<readonly unknown[]>;
  /** STAFF-DRAFTS-1: prepare the reviews signed-in authors requested. */
  prepareRequestedReviews?(): Promise<StaffReviewRequestOutcome[]>;
  /** OUTSIDE-1: note what a release that went live shows outside. */
  writeOutsideNotes?(): Promise<number>;
  /** and what it says of how long records are kept. */
  writeErasingNotes?(): Promise<number>;
}

/**
 * One activation worker: the verifier login, the publishing service and the
 * counted failures it has seen in its lifetime (a restart resets the count; a
 * give-up, once recorded, is permanent). `upgrades: false` is the deployment
 * setting `STAFF_WORKER_UPGRADES=hold`: staff-approved upgrades are then left
 * for `staff activate <attempt>` and only designs go live automatically.
 */
export interface ActivationWorker {
  readonly verifier: pg.Pool;
  readonly publisher: StaffPublisher;
  readonly failures: Map<
    string,
    { count: number; reason: string; owner?: string }
  >;
  readonly retryLimit?: number;
  readonly upgrades?: boolean;
  /** OWNER-ACTIVATION-3: passes in a row each attempt has been waiting. */
  readonly waits?: Map<string, number>;
  readonly noticeAfter?: number;
  /** OWNER-SEAT-3: upgrades it could not stage, kept for its lifetime. */
  readonly staging?: UpgradeStagingMemory;
  /** STAFF-APPROVAL-MERGE-1: the staging back-off's clock (tests inject one). */
  readonly stagingClock?: () => number;
}

export type ActivationResult =
  | { attempt: MintedUuid; status: 'SWAPPED_VERIFIED' }
  | { attempt: MintedUuid; status: 'ALREADY_LIVE' }
  | { attempt: MintedUuid; status: 'WAITING'; reason: string }
  | {
      attempt: MintedUuid;
      status: 'REFUSED' | 'FAILED' | 'GAVE_UP';
      reason: string;
      /** HARDEN-1 (L1): the worker log's redacted detail; never stored. */
      detail?: string;
      failures: number;
    };

/**
 * HARDEN-1 (L1): what is stored, and shown on Customize, for an unexpected
 * failure. The raw error stays in the worker's log only (`detail`), redacted.
 */
export const UNEXPECTED_ACTIVATION_FAILURE =
  'An internal check stopped the switch. The details are in the staff worker log; contact support.';
/** HARDEN-1 (L3): a give-up that could not be written; reported, never thrown. */
export const GIVE_UP_NOT_RECORDED =
  'the staff worker could not record that it gave this change up; it will try again on its next pass';
/** HARDEN-1: a waiting notice that could not be written; reported, never thrown. */
export const WAIT_NOT_RECORDED =
  'the staff worker could not record that this change is waiting; it will try again on its next pass';

/**
 * OWNER-ACTIVATION-1/2: one worker tick that makes independently approved staff
 * designs live without anyone holding an attempt id. Discovery runs on the
 * verifier login and reads only attempts whose own approval came from a staff
 * proof by a person other than the author (or, SOLE-OWNER-APPROVAL-1, a sole
 * owner's own design the database recorded as such), that name a change, that are still
 * current (unexpired, at the live fence) unless their swap already committed,
 * with no terminal outcome, no finished verification and no recorded give-up.
 * A committed swap whose verification was cut is finished by the kernel on the
 * verifier login (the swap is already committed; nothing new is decided);
 * every other attempt goes live only through the publishing service's
 * `activateApprovedAttempt`: the same go-live checks, storage preparation,
 * swap and inventory-scope move as a publish. A refusal is reported with its
 * reason (`REFUSED`), any other error as `FAILED`; a retryable condition (in-
 * flight writes, an unconfirmed switch, a database or login that is not
 * reachable) is `WAITING` and never counted. After `retryLimit` counted
 * failures the attempt is recorded as given up, with its reason, and reported
 * `GAVE_UP` once; the owner sees it on the Customize screen.
 */
export async function runApprovedActivations(
  worker: ActivationWorker,
  realm: ReleaseScope,
): Promise<ActivationResult[]> {
  const system = await contextFor(
    realm,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  );
  const approved = await withActivationVerifierTransaction(
    worker.verifier,
    system,
    async (client) =>
      (
        await client.query<{ attempt: MintedUuid; swapped: boolean }>(
          `SELECT attempt.activation_attempt_id AS attempt,
                  EXISTS (
                    SELECT FROM platform.release_activation_swap_receipts AS swap
                     WHERE swap.activation_attempt_id = attempt.activation_attempt_id) AS swapped
             FROM platform.release_activation_attempts AS attempt
             JOIN platform.release_approvals AS approval
               ON approval.tenant_id = attempt.tenant_id
              AND approval.environment_id = attempt.environment_id
              AND approval.approval_id = attempt.approval_id
              AND approval.activation_attempt_id = attempt.activation_attempt_id
             JOIN platform.release_activation_preparations AS prep
               ON prep.tenant_id = approval.tenant_id
              AND prep.environment_id = approval.environment_id
              AND prep.preparation_id = approval.preparation_id
             JOIN platform.active_release_pointers AS pointer
               ON pointer.tenant_id = approval.tenant_id
              AND pointer.environment_id = approval.environment_id
              AND pointer.pointer_id = approval.expected_pointer_id
            WHERE attempt.tenant_id = $1 AND attempt.environment_id = $2
              AND approval.staff_proof_id IS NOT NULL
              -- SOLE-OWNER-APPROVAL-1: or the sole owner's own design, or a
              -- new version with it (0481), as the database recorded it when
              -- the approval was stored.
              AND (approval.approving_human_id <> approval.initiating_human_id
                OR (approval.staff_own_approval IS NOT NULL
                    AND (approval.customization_upgrade_id IS NULL)
                      = (prep.staff_review_patch_id IS NOT NULL
                         OR prep.staff_step_back_by IS NOT NULL)))
              -- ROAD-SIGNED-1: a step back is the way out: it goes live like a
              -- design, whatever is set for new versions.
              AND (prep.staff_review_patch_id IS NOT NULL
                OR prep.staff_step_back_by IS NOT NULL
                OR (approval.customization_upgrade_id IS NOT NULL
                    -- OWNER-ACTIVATION-3: a committed switch is always
                    -- finished (D6); a new upgrade goes live only when the
                    -- owner's setting is automatic and the deployment has
                    -- not forced it off.
                    AND (EXISTS (
                          SELECT FROM platform.release_activation_swap_receipts AS swap
                           WHERE swap.activation_attempt_id = attempt.activation_attempt_id)
                      OR ($3 AND (SELECT setting.upgrades
                                    FROM platform.staff_activation_settings_effective() AS setting)
                                 = 'automatic'))))
              AND (EXISTS (
                    SELECT FROM platform.release_activation_swap_receipts AS swap
                     WHERE swap.activation_attempt_id = attempt.activation_attempt_id)
                OR (approval.expires_at > clock_timestamp()
                    AND pointer.fence = approval.expected_fence))
              AND NOT EXISTS (
                SELECT FROM platform.release_activation_attempt_outcomes AS outcome
                 WHERE outcome.tenant_id = attempt.tenant_id
                   AND outcome.environment_id = attempt.environment_id
                   AND outcome.activation_attempt_id = attempt.activation_attempt_id
                   AND outcome.terminal)
              AND NOT EXISTS (
                SELECT FROM platform.release_activation_verification_receipts AS receipt
                 WHERE receipt.activation_attempt_id = attempt.activation_attempt_id
                   AND receipt.status IN ('SWAPPED_VERIFIED', 'SUPERSEDED'))
              AND NOT EXISTS (
                SELECT FROM platform.staff_activation_give_ups AS given
                 WHERE given.tenant_id = attempt.tenant_id
                   AND given.environment_id = attempt.environment_id
                   AND given.activation_attempt_id = attempt.activation_attempt_id)
            ORDER BY approval.decided_at, attempt.activation_attempt_id`,
          [realm.tenantId, realm.environmentId, worker.upgrades !== false],
        )
      ).rows,
  );
  const limit = worker.retryLimit ?? ACTIVATION_RETRY_LIMIT;
  const noticeAfter = worker.noticeAfter ?? ACTIVATION_NOTICE_AFTER;
  const waits = worker.waits ?? new Map<string, number>();
  const results: ActivationResult[] = [];
  for (const { attempt, swapped } of approved) {
    const failed = worker.failures.get(attempt);
    // OWNER-ACTIVATION-3 (D5): an attempt whose switch committed is never
    // given up; the worker keeps finishing it and the owner sees a notice.
    if (!swapped && failed && failed.count >= limit) {
      // HARDEN-1 (L3): a give-up that cannot be written is reported and kept
      // for the next pass; it never stops the pass for the other attempts.
      try {
        await recordGiveUp(worker.verifier, system, attempt, failed);
      } catch (error) {
        results.push({
          attempt,
          status: 'FAILED',
          reason: GIVE_UP_NOT_RECORDED,
          detail: workerLogDetail(error),
          failures: failed.count,
        });
        continue;
      }
      worker.failures.delete(attempt);
      results.push({
        attempt,
        status: 'GAVE_UP',
        reason: failed.reason,
        failures: failed.count,
      });
      continue;
    }
    let refusal: Refusal;
    try {
      const outcome = swapped
        ? await resumeVerification(worker.verifier, system, attempt)
        : await worker.publisher.activateApprovedAttempt(attempt);
      if (await verifiedAttempt(worker.verifier, system, attempt)) {
        worker.failures.delete(attempt);
        waits.delete(attempt);
        results.push({ attempt, status: 'SWAPPED_VERIFIED' });
        continue;
      }
      // OWNER-ACTIVATION-3 (D4): the change this attempt approved is already
      // live (another approval of it went live first): nothing to do, nothing
      // counted, never given up.
      if (!swapped && alreadyLive(outcome)) {
        worker.failures.delete(attempt);
        waits.delete(attempt);
        results.push({ attempt, status: 'ALREADY_LIVE' });
        continue;
      }
      refusal = {
        status: 'FAILED',
        reason: swapped
          ? 'the committed switch did not verify'
          : 'the release went live without this attempt verifying',
        owner: UNEXPECTED_ACTIVATION_FAILURE,
      };
    } catch (error) {
      refusal = describeRefusal(error);
    }
    const count =
      refusal.status === 'WAITING'
        ? (failed?.count ?? 0)
        : (failed?.count ?? 0) + 1;
    const reason = refusal.reason.trim() || UNEXPECTED_ACTIVATION_FAILURE;
    const owner = refusal.owner.trim() || UNEXPECTED_ACTIVATION_FAILURE;
    if (refusal.status !== 'WAITING')
      worker.failures.set(attempt, { count, reason, owner });
    // A condition that does not clear by itself (a refused login, a switch
    // that keeps failing to confirm) is shown to the owner, not only logged.
    const waited = (waits.get(attempt) ?? 0) + 1;
    let notice: string | undefined;
    if (refusal.status === 'WAITING' || swapped) {
      waits.set(attempt, waited);
      if (waited >= noticeAfter || (swapped && count >= limit)) {
        // HARDEN-1 (merge with OWNER-ACTIVATION-3): a waiting notice that
        // cannot be written is reported like a give-up that cannot be
        // written; it never stops the pass for the other attempts.
        try {
          await recordWait(
            worker.verifier,
            system,
            attempt,
            swapped,
            waited,
            owner,
          );
        } catch (error) {
          notice = workerLogDetail(error);
        }
      }
    } else waits.delete(attempt);
    if (notice !== undefined) {
      results.push({
        attempt,
        status: 'FAILED',
        reason: WAIT_NOT_RECORDED,
        detail: notice,
        failures: count,
      });
      continue;
    }
    results.push(
      refusal.status === 'WAITING'
        ? { attempt, status: 'WAITING', reason }
        : {
            attempt,
            status: refusal.status,
            reason,
            ...(refusal.detail !== undefined && { detail: refusal.detail }),
            failures: count,
          },
    );
  }
  return results;
}

type Refusal = {
  status: 'REFUSED' | 'FAILED' | 'WAITING';
  /** The full reason, for the worker's own log (stdout and stderr). */
  reason: string;
  /** A plain reason for the owner's Customize screen (review D7). */
  owner: string;
  /** HARDEN-1 (L1): the redacted detail of an unexpected error; log only. */
  detail?: string;
};

const alreadyLive = (outcome: unknown) =>
  typeof outcome === 'object' &&
  outcome !== null &&
  (outcome as { status?: unknown }).status === 'activated';

async function recordWait(
  pool: pg.Pool,
  system: TrustedRequestContext,
  attempt: MintedUuid,
  swapped: boolean,
  passes: number,
  reason: string,
) {
  await withActivationVerifierTransaction(pool, system, (client) =>
    client.query(
      `INSERT INTO platform.staff_activation_waits
         (tenant_id, environment_id, activation_attempt_id, swapped, passes, reason)
       VALUES ($1, $2, $3, $4, $5, left($6, 2000))
       ON CONFLICT (tenant_id, environment_id, activation_attempt_id) DO UPDATE
         SET swapped = EXCLUDED.swapped, passes = EXCLUDED.passes,
             reason = EXCLUDED.reason, last_waiting_at = transaction_timestamp()`,
      [system.tenantId, system.environmentId, attempt, swapped, passes, reason],
    ),
  );
}

// A swap that committed and was cut before its verification: the kernel's own
// reconciliation reads the committed swap and verifies it on the verifier
// login. Nothing new is decided; an attempt that never swapped is not touched.
async function resumeVerification(
  pool: pg.Pool,
  system: TrustedRequestContext,
  attempt: MintedUuid,
) {
  return new PostgresReleaseActivationService(pool, {
    transaction: withActivationVerifierTransaction,
  }).reconcileActivation(system, { activationAttemptId: attempt });
}

async function recordGiveUp(
  pool: pg.Pool,
  system: TrustedRequestContext,
  attempt: MintedUuid,
  failed: { count: number; reason: string; owner?: string },
) {
  await withActivationVerifierTransaction(pool, system, (client) =>
    client.query(
      `INSERT INTO platform.staff_activation_give_ups
         (tenant_id, environment_id, activation_attempt_id, failures, reason)
       VALUES ($1, $2, $3, $4, coalesce(nullif(btrim(left($5, 2000)), ''), 'no reason given'))
       ON CONFLICT DO NOTHING`,
      [
        system.tenantId,
        system.environmentId,
        attempt,
        failed.count,
        // The owner's plain reason; the full reason stays in the worker log.
        failed.owner ?? failed.reason,
      ],
    ),
  );
}

async function verifiedAttempt(
  pool: pg.Pool,
  system: TrustedRequestContext,
  attempt: MintedUuid,
) {
  return withActivationVerifierTransaction(pool, system, async (client) =>
    Boolean(
      (
        await client.query(
          `SELECT FROM platform.release_activation_verification_receipts
            WHERE activation_attempt_id = $1 AND status = 'SWAPPED_VERIFIED'`,
          [attempt],
        )
      ).rowCount,
    ),
  );
}

// Retryable: in-flight writes, an unconfirmed switch, and a database or login
// that cannot be reached right now. These never count toward the give-up.
const WAITING_CODES = new Set([
  'CUSTOMIZE_ACTIVATION_WAITING',
  'CUSTOMIZE_ACTIVATION_UNCONFIRMED',
  // ROLLBACK-DRIFT-2: a busy table (or a lost connection) stopped a storage
  // step; what was done stays done and the next pass goes on from there.
  'CUSTOMIZE_ACTIVATION_DATABASE_BUSY',
  // BATCH-250C fix round 1 (review J2): another change held the one storage
  // lock while this go-live ran its storage; it clears by itself.
  'MIGRATION_LOCK_TIMEOUT',
  // CODE-ROOM-1: the room where a company's programs run did not answer.
  'COMPANY_CODE_NO_ROOM',
  // UPGRADE-REPAIR-1: somebody ends what is under way, and then it goes on.
  'CUSTOMIZE_UNDER_WAY',
  'CUSTOMIZE_STOCK_UNITS_OUT',
  // STOP-1: other set-ups are being checked just now.
  'CUSTOMIZE_SETUP_CHECK_BUSY',
]);
/** The refusals of these say who ends what: the owner reads them as they are. */
const PEOPLE_END_IT = new Set([
  'CUSTOMIZE_UNDER_WAY',
  'CUSTOMIZE_STOCK_UNITS_OUT',
]);
const NODE_NETWORK_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'EPIPE',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EHOSTUNREACH',
  'ENETUNREACH',
]);
function transient(code: unknown, message: string) {
  if (typeof code !== 'string')
    return /Connection terminated|connection timeout/iu.test(message);
  return (
    WAITING_CODES.has(code) ||
    NODE_NETWORK_CODES.has(code) ||
    // PostgreSQL: connection (08), login refused (28), resources (53),
    // operator intervention (57), serialization/deadlock, lock not available.
    /^(08|28|53|57)[0-9A-Z]{3}$/u.test(code) ||
    ['40001', '40P01', '55P03'].includes(code)
  );
}

/** BATCH-248A: moved to the provider so its worker log lines use it too. */
export { workerLogDetail };

// A refusal is an error the publishing service or the storage worker raised
// on purpose; anything else is unexpected and reported as FAILED with a fixed
// sentence (HARDEN-1, L1): its redacted detail goes to the worker's log only.
export function describeRefusal(error: unknown): Refusal {
  const message = error instanceof Error ? error.message : String(error);
  const code =
    error instanceof Error && 'code' in error ? error.code : undefined;
  if (transient(code, message))
    return {
      status: 'WAITING',
      reason: (typeof code === 'string' ? code + ': ' : '') + message,
      owner:
        typeof code === 'string' && PEOPLE_END_IT.has(code)
          ? message.replace(/, then publish this change again\.$/u, '.') +
            ' The staff worker keeps trying: it goes live by itself after that, within a day of its approval. Later it has to be sent and approved again.'
          : waitingReason(code),
    };
  if (
    error instanceof CustomizationServiceRefusal ||
    error instanceof ModuleStorageMaterializationError
  ) {
    // A refusal is written for people: its code and sentence are shown.
    const reason = String(code) + ': ' + message;
    return { status: 'REFUSED', reason, owner: reason };
  }
  return {
    status: 'FAILED',
    reason: UNEXPECTED_ACTIVATION_FAILURE,
    owner: UNEXPECTED_ACTIVATION_FAILURE,
    detail: workerLogDetail(error),
  };
}

/** OWNER-ACTIVATION-3 (D2, D7): why a go-live is waiting, in plain words. */
export function waitingReason(code: unknown): string {
  const text = typeof code === 'string' ? code : '';
  if (/^28/u.test(text))
    return `The staff worker's database login was refused (${text}: wrong password, or the login is not allowed). An operator must correct the worker's database settings; the approval stays usable.`;
  if (/^(08|57P0[1-3])/u.test(text) || NODE_NETWORK_CODES.has(text))
    return `The staff worker cannot reach the database (${text}). It keeps trying; the approval stays usable.`;
  if (/^(53|57)/u.test(text))
    return `The database is busy or a statement was stopped (${text}). The staff worker keeps trying; the approval stays usable.`;
  if (text === 'CUSTOMIZE_ACTIVATION_DATABASE_BUSY')
    return 'Waiting for the database, tried again by itself. The approval stays usable.';
  if (text === 'CUSTOMIZE_ACTIVATION_WAITING')
    return 'Other changes were still being saved. The staff worker keeps trying.';
  if (text === 'CUSTOMIZE_ACTIVATION_UNCONFIRMED')
    return 'The switch is not confirmed yet. The staff worker keeps trying.';
  if (text === 'COMPANY_CODE_NO_ROOM')
    return 'Programs of a company cannot run right now, so the examples of a calculation could not be tried. The staff worker keeps trying; the approval stays usable.';
  if (text === 'CUSTOMIZE_SETUP_CHECK_BUSY')
    return 'Whether all of it fits together could not be checked just now. The staff worker keeps trying; the approval stays usable.';
  if (text === 'MIGRATION_LOCK_TIMEOUT')
    return "Another change's stored tables were being prepared. The staff worker keeps trying; the approval stays usable.";
  return 'The database asked the staff worker to try again. It keeps trying.';
}

/**
 * One pass of the staff worker: apply pending passkey decisions, repair the
 * serving state (inventory scopes follow the verified pointer), make the
 * independently approved designs live, then (OWNER-SEAT-3) stage each drafted
 * platform upgrade onto the worker's own release for a staff decision, once
 * per upgrade, pointer and fence. A staging failure is reported in the pass
 * and never blocks decisions or activations. `staff worker` runs it on its loop.
 */
export async function runStaffWorkerPass(
  worker: ActivationWorker,
  realm: StaffRealm,
) {
  const decisions = await runDecisionVerifier(worker.verifier, realm);
  await worker.publisher.reconcileServing().catch((error: unknown) => {
    // A cut verification refuses the repair until this pass resumes it below.
    if (describeRefusal(error).status === 'FAILED') throw error;
  });
  // PUBLISH-CLEAN-1: nobody waits for the next publish to be rid of them. A
  // failure leaves them for a later pass and never ends this one.
  try {
    const cleared = await worker.publisher.clearUnfinishedChecks?.();
    if (cleared)
      process.stderr.write(
        'STAFF_UNFINISHED_CHECK_CLEARED ' + JSON.stringify(cleared) + '\n',
      );
  } catch (error) {
    process.stderr.write(
      'STAFF_UNFINISHED_CHECK_WAITING ' +
        JSON.stringify(describeRefusal(error)) +
        '\n',
    );
  }
  const activations = await runApprovedActivations(worker, realm);
  if (activations.some((outcome) => outcome.status === 'SWAPPED_VERIFIED'))
    await worker.publisher.reconcileServing();
  // OUTSIDE-1: right after a go-live, for a site is dark until it is noted. A
  // failure leaves it dark and never ends the pass.
  await worker.publisher.writeOutsideNotes?.().catch((error: unknown) => {
    process.stderr.write(
      'STAFF_OUTSIDE_NOTES_WAITING ' +
        JSON.stringify(describeRefusal(error)) +
        '\n',
    );
  });
  // OUTSIDE-1, E: likewise; until then every rule stands still.
  await worker.publisher.writeErasingNotes?.().catch((error: unknown) => {
    process.stderr.write(
      'STAFF_ERASING_NOTES_WAITING ' +
        JSON.stringify(describeRefusal(error)) +
        '\n',
    );
  });
  const staged = worker.publisher.stageDraftedUpgrades
    ? await worker.publisher
        .stageDraftedUpgrades(worker.staging, worker.stagingClock)
        .catch((error: unknown) => {
          // HARDEN-1 r2 (BATCH-248A port): the fixed sentence for people and
          // the redacted cause for the log, as every other FAILED outcome.
          const refusal = describeRefusal(error);
          return [
            {
              status: 'FAILED',
              reason: refusal.reason,
              ...(refusal.detail !== undefined && { detail: refusal.detail }),
            },
          ];
        })
    : [];
  // STAFF-DRAFTS-1 (review R5): requested reviews last; each request is
  // handled in its own try/catch inside, and nothing here ends the pass.
  let reviews: StaffReviewRequestOutcome[] = [];
  if (worker.publisher.prepareRequestedReviews)
    try {
      reviews = await worker.publisher.prepareRequestedReviews();
    } catch (error) {
      process.stderr.write(
        'STAFF_REVIEW_REQUESTS_WAITING ' +
          JSON.stringify(describeRefusal(error)) +
          '\n',
      );
    }
  return { decisions, activations, staged, reviews };
}

export async function runDecisionVerifier(
  pool: pg.Pool,
  realm: StaffRealm,
  attempt?: string,
) {
  await assertPilotDatabase(pool, 'north_star_activation_verifier', realm);
  const system = await contextFor(
    realm,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  );
  if (attempt) {
    check(/^[0-9a-f-]{36}$/iu.test(attempt));
    const result = await activateDecisionAttempt(
      pool,
      realm,
      attempt as MintedUuid,
    );
    return [{ attempt, status: result.status }];
  }
  const pending = await withActivationVerifierTransaction(
    pool,
    system,
    async (client) =>
      (
        await client.query<PendingDecision>(
          'SELECT * FROM platform.staff_pending_decisions($1,$2)',
          [realm.tenantId, realm.environmentId],
        )
      ).rows,
  );
  const results = [];
  for (const decision of pending) {
    try {
      results.push({
        proof: decision.proof_id,
        attempts: await applyStaffDecision(pool, realm, decision),
        status: 'recorded',
      });
    } catch (error) {
      const why = refusedForGood(error);
      // Not written: the next pass asks again, as it always did.
      if (why)
        await recordRefusal(pool, realm, decision.proof_id, why).catch(
          (failed: unknown) =>
            process.stderr.write(
              `STAFF_REFUSAL_NOT_RECORDED ${workerLogDetail(failed)}\n`,
            ),
        );
      results.push({ proof: decision.proof_id, status: 'refused' });
    }
  }
  return results;
}
