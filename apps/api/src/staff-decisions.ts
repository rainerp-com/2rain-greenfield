import { supportsWorkflowSdk } from '../../../packages/postgres-provider/src/workflow-sdk-version.js';
import { randomUUID } from 'node:crypto';
import type pg from 'pg';
import {
  SYSTEM_EXECUTION_PRINCIPAL,
  type MintedUuid,
} from '../../../packages/platform-runtime/src/index.js';
import { assertActivationLineageKept } from '@north-star/postgres-provider/customization-service';
import { PostgresReleaseApprovalService } from '@north-star/postgres-provider/release-approval-service';
import { PostgresReleaseActivationService } from '@north-star/postgres-provider/release-activation-service';
import { withActivationVerifierTransaction } from '@north-star/postgres-provider/request-context';
import {
  WORKFLOW_ENGINE_BUILD,
  WORKFLOW_HOST_VERSION,
} from '../../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresModuleStorageMaterializer } from '../../../packages/postgres-provider/src/module-storage-materializer.js';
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
}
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
type StaffDecisionRefusal = 'review-required' | 'role-ceiling-changed';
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
): Promise<void> {
  const { rows } = await client.query<{
    live: Uint8Array | null;
    target: Uint8Array | null;
  }>(
    `SELECT (SELECT revision.desired_state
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
  const { live, target } = rows[0]!;
  check(target);
  if (live)
    assertActivationLineageKept(
      { normalizedDefinitionBytes: live },
      { normalizedDefinitionBytes: target },
    );
}

// The verifier process holds this login. The service starts from a durable proof
// reference. Its caller cannot supply an actor, an approval row or release facts.
export async function applyStaffDecision(
  pool: pg.Pool,
  realm: StaffRealm,
  pending: PendingDecision,
) {
  const system = await contextFor(
    realm,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  );
  const outcome = await withActivationVerifierTransaction(
    pool,
    system,
    async (client) => {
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
        }>(
          `SELECT expected_pointer_id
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
        });
        attempts.push(created.attempt.activationAttemptId);
      }
      return attempts;
    },
  );
  if (outcome === 'review-required')
    throw new Error('reviewed decision changed');
  if (outcome === 'role-ceiling-changed')
    throw new Error('decision authority refused');
  return outcome;
}

/**
 * Activates one recorded attempt on the verifier login. The lineage checks run
 * first, on the attempt's own target and pointer (edge 5 of design note 4.1).
 */
export async function activateDecisionAttempt(
  pool: pg.Pool,
  realm: ReleaseScope,
  attempt: MintedUuid,
) {
  const system = await contextFor(
    realm,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  );
  await withActivationVerifierTransaction(pool, system, async (client) => {
    const approval = await client.query<{
      expected_pointer_id: string;
      target_release_id: string;
    }>(
      `SELECT approval.expected_pointer_id, approval.target_release_id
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
    await assertDecisionKeepsLineage(
      client,
      system,
      approval.rows[0].expected_pointer_id,
      approval.rows[0].target_release_id,
    );
  });
  const kernel = new PostgresReleaseActivationService(pool, {
    transaction: withActivationVerifierTransaction,
  });
  const command = { activationAttemptId: attempt };
  if (await kernel.awaitsStorage(system, command))
    return { status: 'STORAGE_NOT_READY' as const };
  return kernel.activate(system, command);
}

/**
 * OWNER-ACTIVATION-1: one worker tick that makes independently approved staff
 * designs live without anyone holding an attempt id. Discovery runs on the
 * verifier login and reads only attempts whose own approval came from a staff
 * proof by a person other than the author, with no terminal outcome and no
 * finished verification. Storage, when still needed and a materializer login
 * is given, is prepared by the unchanged worker for that attempt's own
 * preparation; the worker re-checks the approval itself. Activation is the
 * unchanged `activateDecisionAttempt`, so the kernel's swap and verification
 * decide. Without a materializer the tick leaves the approval usable.
 */
export async function runApprovedActivations(
  pools: { verifier: pg.Pool; materializer?: pg.Pool },
  realm: ReleaseScope,
) {
  const system = await contextFor(
    realm,
    SYSTEM_EXECUTION_PRINCIPAL.principalId,
  );
  const approved = await withActivationVerifierTransaction(
    pools.verifier,
    system,
    async (client) =>
      (
        await client.query<{ attempt: MintedUuid; preparation: MintedUuid }>(
          `SELECT attempt.activation_attempt_id AS attempt,
                  approval.preparation_id AS preparation
             FROM platform.release_activation_attempts AS attempt
             JOIN platform.release_approvals AS approval
               ON approval.tenant_id = attempt.tenant_id
              AND approval.environment_id = attempt.environment_id
              AND approval.approval_id = attempt.approval_id
              AND approval.activation_attempt_id = attempt.activation_attempt_id
            WHERE attempt.tenant_id = $1 AND attempt.environment_id = $2
              AND approval.staff_proof_id IS NOT NULL
              AND approval.approving_human_id <> approval.initiating_human_id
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
            ORDER BY approval.decided_at, attempt.activation_attempt_id`,
          [realm.tenantId, realm.environmentId],
        )
      ).rows,
  );
  const kernel = new PostgresReleaseActivationService(pools.verifier, {
    transaction: withActivationVerifierTransaction,
  });
  const results: { attempt: MintedUuid; status: string }[] = [];
  for (const { attempt, preparation } of approved) {
    try {
      const command = { activationAttemptId: attempt };
      if (pools.materializer && (await kernel.awaitsStorage(system, command)))
        await prepareApprovedStorage(
          pools.materializer,
          system,
          attempt,
          preparation,
        );
      results.push({
        attempt,
        status: (await activateDecisionAttempt(pools.verifier, realm, attempt))
          .status,
      });
    } catch {
      results.push({ attempt, status: 'refused' });
    }
  }
  return results;
}

// The storage worker on its own login: it reads the generation of the
// attempt's preparation and runs the unchanged approved-attempt execution.
async function prepareApprovedStorage(
  pool: pg.Pool,
  system: TrustedRequestContext,
  attempt: MintedUuid,
  preparation: MintedUuid,
) {
  const client = await pool.connect();
  let generation: string | undefined;
  try {
    await client.query('BEGIN READ ONLY');
    await client.query(
      `SELECT set_config('north_star.tenant_id', $1, true),
              set_config('north_star.environment_id', $2, true)`,
      [system.tenantId, system.environmentId],
    );
    const found = await client.query<{ generation_id: string }>(
      `SELECT generation_id
         FROM north_star_internal.module_storage_generations
        WHERE tenant_id = $1 AND environment_id = $2 AND preparation_id = $3`,
      [system.tenantId, system.environmentId, preparation],
    );
    await client.query('COMMIT');
    check(found.rowCount === 1);
    generation = found.rows[0]!.generation_id;
  } finally {
    client.release(true);
  }
  const prepared = await new PostgresModuleStorageMaterializer(
    pool,
  ).executeApprovedAttempt({
    activationAttemptId: attempt,
    context: system,
    coordinatorId: randomUUID() as MintedUuid,
    generationId: generation as MintedUuid,
  });
  check(prepared.disposition === 'READY_TO_SWAP');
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
    } catch {
      results.push({ proof: decision.proof_id, status: 'refused' });
    }
  }
  return results;
}
