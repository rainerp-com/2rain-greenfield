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
import { AuthenticatedRequestEntryAdapter, } from '@north-star/runtime';
import { AuthenticatedRequestRuntimeEntryAdapter, } from '@north-star/runtime/request-runtime-view';
import { withTrustedRequestTransaction } from './request-context.js';
import { PostgresRequestRuntimeViewService } from './request-runtime-view-service.js';
import { withWorkflowTransaction } from './workflow-consumer.js';
/** The signed decision's kind (0092's registry). */
export const STANDING_AUTHORITY_DECISION = 'standingAuthority';
/** An owner's own calls; SQL decides whether the caller is one. */
export class PostgresStandingAuthorities {
    pool;
    constructor(pool) {
        this.pool = pool;
    }
    /** Gives nothing until its holder signs it (`STANDING_AUTHORITY_DECISION`). */
    prepare(owner, input) {
        return withTrustedRequestTransaction(this.pool, owner, async (client) => (await client.query('SELECT platform.standing_authority_prepare($1, $2, $3, $4, $5) AS id', [
            input.companyId,
            input.scheduleId,
            input.scheduleRevision,
            JSON.stringify(input.allowed),
            input.aiEmployeeId ?? null,
        ])).rows[0].id);
    }
    /** At once, by any owner. False when it had already ended. */
    end(owner, authorityId) {
        return withTrustedRequestTransaction(this.pool, owner, async (client) => (await client.query('SELECT platform.standing_authority_end($1) AS ended', [authorityId])).rows[0].ended);
    }
    list(owner, companyId) {
        return withTrustedRequestTransaction(this.pool, owner, async (client) => (await client.query(`SELECT authority_id AS "authorityId", schedule_id AS "scheduleId", holder_principal_id AS "holderId",
                    executor_principal_id AS "executorId", allowed, state, stop_reason AS "stopReason"
               FROM platform.standing_authority_list($1)`, [companyId])).rows);
    }
}
/**
 * Whom a leased occurrence acts as and for, read now on the worker login; null
 * when there is no live authority, or the lease is no longer the caller's.
 */
export async function standingRunIdentity(workerPool, occurrence) {
    const { tenantId, environmentId } = occurrence.scope;
    const leaseToken = occurrence.leaseToken;
    if (leaseToken === null)
        return null;
    const row = await withWorkflowTransaction(workerPool, { tenant_id: tenantId, environment_id: environmentId }, async (client) => (await client.query(`SELECT authority_id, executor_principal_id, executor, holder_principal_id, company_id, work
             FROM platform.standing_authority_for_occurrence($1, $2, $3::date, $4)`, [
        occurrence.companyId,
        occurrence.scheduleId,
        occurrence.occurrenceKey,
        leaseToken,
    ])).rows[0]);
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
export function standingRunEntry(pool, workerPool, policy, occurrence) {
    return new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(() => standingRunIdentity(workerPool, occurrence)), new PostgresRequestRuntimeViewService(pool), policy);
}
