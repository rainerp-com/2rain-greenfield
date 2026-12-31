/**
 * STARTER-INSTALL-1: where a starter's steps are, for the signed-in Builder.
 * It reads the live application and the saved changes and writes nothing: a
 * step is previewed, saved, sent and approved by the Builder's own path.
 */
import { CHANGE_TAKEN_BACK, changeStandsSql } from './change-stands.js';
import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';
import type { VersionedNormalizedApplicationPackage } from '@north-star/canonical-model';
import {
  builderStarter,
  isStarterChange,
  requestedStarterStep,
  starterInvites,
  starterProgress,
  withoutReturning,
  type StarterChange,
  type StarterDefinition,
  type StarterNames,
  type StarterStepProgress,
  releaseAuthored,
} from '@north-star/customization';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  callStaffReviewFunction,
  isStaffRequest,
  withTrustedRequestRead,
  withTrustedRequestTransaction,
} from './request-context.js';

/** How many saved changes are read; older ones no longer show as progress. */
const CHANGES_READ = 500;

/**
 * The environment's changes that went live (whoever made them) and the
 * signed-in person's own, newest first. A change went live only when its
 * activation was verified after the switch.
 */
export async function starterChanges(
  client: PoolClient,
  context: TrustedRequestContext,
): Promise<readonly StarterChange[]> {
  const { rows } = await client.query<{
    patch_id: string;
    payload: Buffer;
    payload_digest: string;
    live: boolean;
    own: boolean;
  }>(
    `SELECT * FROM (
       SELECT saved.patch_id, saved.payload, saved.payload_digest,
              saved.created_at, saved.authored_by = $3 AS own,
              ${changeStandsSql('saved.tenant_id', 'saved.environment_id', 'saved.patch_id')} AS live
         FROM platform.customization_patches AS saved
        WHERE saved.tenant_id = $1 AND saved.environment_id = $2
          AND saved.patch_kind = 'changeSet') AS change
      WHERE change.live OR change.own
      ORDER BY change.created_at DESC, change.patch_id
      LIMIT ${String(CHANGES_READ)}`,
    [context.tenantId, context.environmentId, context.principalId],
  );
  const changes: StarterChange[] = [];
  for (const row of rows) {
    if (
      createHash('sha256').update(row.payload).digest('hex') !==
      row.payload_digest
    )
      continue;
    let change: unknown;
    try {
      change = withoutReturning(JSON.parse(row.payload.toString('utf8')));
    } catch {
      continue;
    }
    changes.push({ patchId: row.patch_id, change, live: row.live });
  }
  return changes;
}

/** One of the author's own request lines, as the page already shows it. */
export interface StarterRequestLine {
  readonly patchId: string;
  readonly status: string;
  readonly sentence: string;
}

/** What a request's state means where its own line is not at hand. */
const STATUS_SENTENCES: Readonly<Record<string, string>> = {
  REQUESTED: 'Sent. The staff worker prepares the review in a moment.',
  PREPARING: 'Being prepared for review by the staff worker.',
  PREPARED: 'Ready on Decisions.',
  APPROVED: 'Approved. The staff worker makes it live.',
};

/** The person's own request for each change that is not live. */
async function withStarterRequests(
  pool: Pool,
  context: TrustedRequestContext,
  changes: readonly StarterChange[],
  /** Whether a change is a step of the starter; no other is asked about. */
  concerns: (change: unknown) => boolean,
  lines: readonly StarterRequestLine[],
): Promise<readonly StarterChange[]> {
  const line = (change: StarterChange) =>
    lines.find((one) => one.patchId === change.patchId);
  const kept = changes.filter(
    (change) => change.live || concerns(change.change),
  );
  // Older than the request lines the page shows, or never sent.
  const unknown = kept.filter((change) => !change.live && !line(change));
  const asked = new Map<string, string>();
  const givenUp = new Map<string, string>();
  const takenBack = new Set<string>();
  if (unknown.length)
    await withTrustedRequestTransaction(pool, context, async (client) => {
      for (const { patchId } of unknown) {
        const [found] =
          (await callStaffReviewFunction<{ status: string }>(
            client,
            context,
            'staff_review_request_status',
            [patchId],
          )) ?? [];
        if (found) asked.set(patchId, found.status);
      }
      // As the request lines do: an approved change the worker closed or gave
      // up never goes live, so its step stops waiting.
      const approved = [...asked].flatMap(([patchId, status]) =>
        status === 'APPROVED' ? [patchId] : [],
      );
      if (approved.length) {
        const { rows } = await client.query<{
          patch_id: string;
          reason: string;
        }>(
          `SELECT DISTINCT ON (prep.staff_review_patch_id)
                  prep.staff_review_patch_id AS patch_id, given.reason
             FROM platform.release_activation_preparations AS prep
             JOIN platform.release_approvals AS approval USING (tenant_id, environment_id, preparation_id)
             JOIN platform.staff_activation_give_ups AS given USING (tenant_id, environment_id, activation_attempt_id)
            WHERE prep.tenant_id = $1 AND prep.environment_id = $2
              AND prep.staff_review_patch_id = ANY($3)
            ORDER BY prep.staff_review_patch_id, given.recorded_at DESC`,
          [context.tenantId, context.environmentId, approved],
        );
        for (const row of rows) givenUp.set(row.patch_id, row.reason);
        // ROAD-SIGNED-1: what its last approval put live, and is not live now.
        const went = await client.query<{ patch_id: string; went: boolean }>(
          `SELECT DISTINCT ON (prep.staff_review_patch_id) prep.staff_review_patch_id AS patch_id,
                  EXISTS (SELECT FROM platform.release_activation_verification_receipts AS receipt
                    WHERE receipt.activation_attempt_id = approval.activation_attempt_id
                      AND receipt.status = 'SWAPPED_VERIFIED') AS went
             FROM platform.release_activation_preparations AS prep
             JOIN platform.release_approvals AS approval USING (tenant_id, environment_id, preparation_id)
            WHERE prep.tenant_id = $1 AND prep.environment_id = $2
              AND prep.staff_review_patch_id = ANY($3)
            ORDER BY prep.staff_review_patch_id, approval.decided_at DESC`,
          [context.tenantId, context.environmentId, approved],
        );
        for (const row of went.rows) if (row.went) takenBack.add(row.patch_id);
      }
    });
  return kept.map((change) => {
    if (change.live) return change;
    const shown = line(change);
    if (shown)
      return {
        ...change,
        request: { status: shown.status, sentence: shown.sentence },
      };
    if (takenBack.has(change.patchId))
      return {
        ...change,
        request: { status: 'TAKEN_BACK', sentence: CHANGE_TAKEN_BACK },
      };
    const reason = givenUp.get(change.patchId);
    if (reason !== undefined)
      return {
        ...change,
        request: {
          status: 'NOT_LIVE',
          sentence: `Approved, but it did not go live: ${reason}`,
        },
      };
    const status = asked.get(change.patchId);
    return status === undefined
      ? change
      : {
          ...change,
          request: {
            status,
            sentence:
              STATUS_SENTENCES[status] ??
              'It ended without going live. Preview the step to send it again.',
          },
        };
  });
}

/** One starter as the Builder shows it, and the step a request asks for. */
export interface StaffStarterView {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly steps: readonly StarterStepProgress[];
  /** STARTER-2: steps the Builder has no form for; they are not open here. */
  readonly closed: readonly { readonly name: string; readonly about: string }[];
}

/** STARTER-2: said of a step that only the full Customize page can take. */
export const STARTER_STEP_CLOSED =
  'This step is not open here yet. The owner can ask whoever set this system up.';

export async function staffStarter(
  pool: Pool,
  context: TrustedRequestContext,
  definition: VersionedNormalizedApplicationPackage,
  whole: StarterDefinition,
  changes: readonly StarterChange[],
  lines: readonly StarterRequestLine[],
) {
  const starter = builderStarter(whole);
  const others = whole.steps.filter((step) => !starter.steps.includes(step));
  const namespace = definition.package.namespace;
  const active = new Map(
    definition.entities
      .filter((entity) => entity.lifecycle === 'active')
      .map((entity) => [entity.entityId as string, entity.label]),
  );
  // What is live needs no request; what was sent is then asked about.
  const { live } = starterProgress(namespace, starter, active, changes);
  const progress = starterProgress(
    namespace,
    starter,
    active,
    await withStarterRequests(
      pool,
      context,
      changes,
      (change) => isStarterChange(namespace, starter, live, change),
      lines,
    ),
    releaseAuthored(definition),
  );
  const view: StaffStarterView = {
    id: starter.id,
    label: starter.label,
    description: starter.description,
    steps: progress.steps,
    closed: others.map(({ name, about }) => ({ name, about })),
  };
  return {
    view,
    request: (request: { readonly step: string } & StarterNames) =>
      others.some((step) => step.id === request.step)
        ? { refusal: STARTER_STEP_CLOSED }
        : requestedStarterStep(
            namespace,
            starter,
            progress,
            // A retired record type still holds its identity and its records.
            new Set(
              definition.entities.map((entity) => entity.entityId as string),
            ),
            request,
          ),
  };
}

/**
 * Today's way to the starter: how many of its steps are live, for a person
 * who may customize; null for anybody else, once every step is live, and for
 * an application of somebody's own design. It reads what went live only, not the application's definition, so a landing
 * page stays cheap; the Builder's panel is the exact account.
 */
export function staffStarterInvite(
  pool: Pool,
  starters: readonly StarterDefinition[],
) {
  return async (view: RequestRuntimeView, namespace: string) => {
    const context = trustedContextForRequestRuntimeView(view);
    const [whole] = starters;
    const starter = whole && builderStarter(whole);
    if (!starter || !isStaffRequest(context)) return null;
    const changes = await withTrustedRequestRead(
      pool,
      context,
      async (client) => {
        const author = await client.query(
          'SELECT 1 WHERE EXISTS (SELECT FROM platform.customization_permission_roles())',
        );
        return author.rowCount === 1 ? starterChanges(client, context) : null;
      },
    );
    if (!changes) return null;
    const live = starterInvites(namespace, starter, changes);
    return live === null
      ? null
      : {
          label: starter.label,
          on: `${namespace}:entity.${starter.on}`,
          live,
          total: starter.steps.length,
        };
  };
}
