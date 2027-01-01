/**
 * SCHED-3A (docs/design-notes/SCHEDULER-SHARED.md §4; migration
 * `0245_standing_authority.sql`; ADR-0073 "Standing authority"): the authority of
 * work that runs without a person.
 *
 * An owner prepares what one schedule may do for them and signs it with their
 * passkey through the ordinary decision route; nothing else makes it live. Any
 * owner ends it. A leased occurrence then enters requests as the schedule's
 * robot (or the AI employee named), and every decision and every write is read
 * again in SQL.
 *
 * Switched off: no host builds a `standingRunEntry` and no page prepares an
 * authority. Only tests do.
 */
import {
  AuthenticatedRequestEntryAdapter,
  type AuthenticatedIdentity,
  type StandingAuthorityClaim,
  type TrustedRequestContext,
} from '@north-star/runtime';
import {
  AuthenticatedRequestRuntimeEntryAdapter,
  type CurrentPolicyGateway,
} from '@north-star/runtime/request-runtime-view';
import type { Pool } from 'pg';

import type { ClaimedOccurrence } from '../../runtime/src/schedule-work.js';
import { withTrustedRequestTransaction } from './request-context.js';
import { PostgresRequestRuntimeViewService } from './request-runtime-view-service.js';
import { withWorkflowTransaction } from './workflow-consumer.js';

/** The signed decision's kind (0092's registry). */
export const STANDING_AUTHORITY_DECISION = 'standingAuthority';

export interface StandingAuthorityEntry {
  /** Null: a read, or a gateway boundary, the listed operations need. */
  readonly operation: string | null;
  readonly permission: string;
  readonly resource: string;
}

export interface StandingAuthoritySummary {
  readonly authorityId: string;
  readonly scheduleId: string;
  readonly holderId: string;
  readonly executorId: string;
  readonly allowed: readonly StandingAuthorityEntry[];
  readonly state: 'prepared' | 'live' | 'suspended' | 'ended';
  readonly stopReason:
    | 'owner'
    | 'replaced'
    | 'account'
    | 'seat'
    | 'company'
    | 'right'
    | 'act'
    | null;
}

/** An owner's own calls; SQL decides whether the caller is one. */
export class PostgresStandingAuthorities {
  constructor(private readonly pool: Pool) {}

  /** Gives nothing until its holder signs it (`STANDING_AUTHORITY_DECISION`). */
  prepare(
    owner: TrustedRequestContext,
    input: {
      readonly companyId: string;
      readonly scheduleId: string;
      readonly scheduleRevision: number;
      readonly allowed: readonly StandingAuthorityEntry[];
      /** Absent: the schedule's own robot carries it out. */
      readonly aiEmployeeId?: string;
    },
  ): Promise<string> {
    return withTrustedRequestTransaction(
      this.pool,
      owner,
      async (client) =>
        (
          await client.query<{ id: string }>(
            'SELECT platform.standing_authority_prepare($1, $2, $3, $4, $5) AS id',
            [
              input.companyId,
              input.scheduleId,
              input.scheduleRevision,
              JSON.stringify(input.allowed),
              input.aiEmployeeId ?? null,
            ],
          )
        ).rows[0]!.id,
    );
  }

  /** At once, by any owner. False when it had already ended. */
  end(owner: TrustedRequestContext, authorityId: string): Promise<boolean> {
    return withTrustedRequestTransaction(
      this.pool,
      owner,
      async (client) =>
        (
          await client.query<{ ended: boolean }>(
            'SELECT platform.standing_authority_end($1) AS ended',
            [authorityId],
          )
        ).rows[0]!.ended,
    );
  }

  list(
    owner: TrustedRequestContext,
    companyId: string,
  ): Promise<StandingAuthoritySummary[]> {
    return withTrustedRequestTransaction(
      this.pool,
      owner,
      async (client) =>
        (
          await client.query<StandingAuthoritySummary>(
            `SELECT authority_id AS "authorityId", schedule_id AS "scheduleId", holder_principal_id AS "holderId",
                    executor_principal_id AS "executorId", allowed, state, stop_reason AS "stopReason"
               FROM platform.standing_authority_list($1)`,
            [companyId],
          )
        ).rows,
    );
  }
}

/**
 * Whom a leased occurrence acts as and for, read now on the worker login; null
 * when there is no live authority, or the lease is no longer the caller's.
 */
export async function standingRunIdentity(
  workerPool: Pool,
  occurrence: Pick<
    ClaimedOccurrence,
    'scope' | 'companyId' | 'scheduleId' | 'occurrenceKey' | 'leaseToken'
  >,
): Promise<
  (AuthenticatedIdentity & { readonly standing: StandingAuthorityClaim }) | null
> {
  const { tenantId, environmentId } = occurrence.scope;
  const leaseToken = occurrence.leaseToken;
  if (leaseToken === null) return null;
  const row = await withWorkflowTransaction(
    workerPool,
    { tenant_id: tenantId, environment_id: environmentId },
    async (client) =>
      (
        await client.query<{
          authority_id: string;
          executor_principal_id: string;
          executor: StandingAuthorityClaim['executor'];
          holder_principal_id: string;
          company_id: string;
          work: string;
        }>(
          `SELECT authority_id, executor_principal_id, executor, holder_principal_id, company_id, work
             FROM platform.standing_authority_for_occurrence($1, $2, $3::date, $4)`,
          [
            occurrence.companyId,
            occurrence.scheduleId,
            occurrence.occurrenceKey,
            leaseToken,
          ],
        )
      ).rows[0],
  );
  return row
    ? {
        tenantId,
        environmentId,
        principalId: row.executor_principal_id,
        standing: {
          authorityId: row.authority_id,
          holderId: row.holder_principal_id,
          companyId: row.company_id,
          work: row.work,
          leaseToken,
          executor: row.executor,
        },
      }
    : null;
}

/** Request views that act under the occurrence's authority, asked anew each time. */
export function standingRunEntry(
  pool: Pool,
  workerPool: Pool,
  policy: CurrentPolicyGateway,
  occurrence: Parameters<typeof standingRunIdentity>[1],
): AuthenticatedRequestRuntimeEntryAdapter {
  return new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(() =>
      standingRunIdentity(workerPool, occurrence),
    ),
    new PostgresRequestRuntimeViewService(pool),
    policy,
  );
}
