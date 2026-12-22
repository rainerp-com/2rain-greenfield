import type { Pool } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';
import { withTrustedRequestTransaction } from './request-context.js';
import { servingPointersSql } from './verified-release-generation.js';
import { workerLogDetail } from './worker-log-detail.js';

/** A page that could not be shown: its error and the release it began on. */
export interface FailedPage {
  readonly error: unknown;
  /** Which page kind failed; for the log. */
  readonly where: string;
  /** The fence of the first release view this request was given, if any. */
  readonly fence: number | null;
}

/**
 * GO-LIVE-WAIT-1: the two errors a go-live itself can cause while a page is
 * read. Everything else (a refused permission, a lost session, a broken
 * release, an unreachable database) is never explained by a go-live. The
 * loader raises the first only after it read two different live releases.
 */
function goLiveCanCause(error: unknown): 'moved' | 'policy' | null {
  if (!(error instanceof Error) || !('code' in error)) return null;
  if (
    error.name === 'RequestRuntimeViewRefusalError' &&
    error.code === 'POINTER_CHANGED_DURING_LOAD'
  )
    return 'moved';
  if (
    error.name === 'ReadSnapshotPolicyChangedError' &&
    error.code === 'READ_SNAPSHOT_POLICY_CHANGED'
  )
    return 'policy';
  return null;
}

/**
 * GO-LIVE-WAIT-1 (OWNER-JOURNEYS-5 F4, BATCH-250): called with every error
 * that would leave a person without their page. It writes the real reason to
 * the server's log and answers true only when a go-live is the cause, so the
 * page may say that the app is being updated. A policy change alone is not
 * enough (someone may have edited a role): the live release must also have
 * moved since the request began, or be switched and not yet verified. When it
 * cannot tell, it answers false and the page keeps its own words.
 */
export function goLiveProbe(
  pool: Pool,
  context: TrustedRequestContext,
  log: (line: string) => void = (line) => process.stderr.write(line),
): (failed: FailedPage) => Promise<boolean> {
  return async ({ error, where, fence }) => {
    const cause = goLiveCanCause(error);
    let updating = cause === 'moved';
    let unread: string | undefined;
    if (cause === 'policy')
      try {
        const row = await withTrustedRequestTransaction(
          pool,
          context,
          async (client) =>
            (
              await client.query<{ unverified: boolean; fence: string | null }>(
                `SELECT (physical_release_id IS DISTINCT FROM release_id
                         OR physical_fence IS DISTINCT FROM fence) AS unverified,
                        fence::text AS fence
                   FROM ${servingPointersSql} AS pointer
                  WHERE tenant_id = $1 AND environment_id = $2`,
                [context.tenantId, context.environmentId],
              )
            ).rows[0],
        );
        updating =
          row !== undefined &&
          (row.unverified || (fence !== null && row.fence !== String(fence)));
      } catch (failure) {
        unread = workerLogDetail(failure);
      }
    log(
      'ERP_PAGE_FAILED ' +
        JSON.stringify({
          where,
          updating,
          reason: workerLogDetail(error),
          ...(unread !== undefined && { releaseUnread: unread }),
        }) +
        '\n',
    );
    return updating;
  };
}
