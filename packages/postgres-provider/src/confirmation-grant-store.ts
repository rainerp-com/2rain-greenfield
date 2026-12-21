import type { Pool } from 'pg';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type {
  ConfirmationGrantStore,
  StoredConfirmationGrantClaims,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  issueConfirmationGrantRow,
  readConfirmationGrantRow,
} from './request-context.js';

/**
 * TASKS-SURVIVE-2 (S2a): rendered confirmation grants as rows (0213). Reads
 * run on the runtime pool; issuing runs on the approval issuer pool and is
 * unavailable without one (ruling 1: never through the runtime login).
 */
export function postgresConfirmationGrantStore(
  runtimePool: Pool,
  approvalPool: Pool | undefined,
): ConfirmationGrantStore {
  return Object.freeze({
    async issue(
      view: RequestRuntimeView,
      tokenDigest: Buffer,
      claims: StoredConfirmationGrantClaims,
    ) {
      if (!approvalPool)
        throw new Error('confirmation grant rows need the approval issuer');
      await issueConfirmationGrantRow(
        approvalPool,
        trustedContextForRequestRuntimeView(view),
        tokenDigest,
        claims,
      );
    },
    async read(view: RequestRuntimeView, tokenDigest: Buffer) {
      const row = await readConfirmationGrantRow(
        runtimePool,
        trustedContextForRequestRuntimeView(view),
        tokenDigest,
      );
      if (!row) return undefined;
      const fence = Number(row.fence);
      const revision =
        row.expected_revision === null ? null : Number(row.expected_revision);
      return Object.freeze({
        releaseId: row.release_id,
        releaseContentHash: row.release_content_hash,
        releaseFence: fence,
        operationId: row.operation_id,
        targetRecordId: row.target_record_id,
        expectedRevision: revision,
        inputDigest: row.input_digest,
        ...(row.reviewed_input
          ? {
              reviewedInput: row.reviewed_input as Record<
                string,
                ImmutableJsonValue
              >,
            }
          : {}),
        grantId: row.single_use_id,
      });
    },
  });
}

/**
 * TASKS-SURVIVE-2 (rulings 10 and 15): erase grant rows a day after they
 * expire, on the workflow worker login, at most once a minute, in bounded
 * batches. Returns nothing but a count to the database's caller.
 */
export function registerConfirmationGrantSweep(workerPool: Pool) {
  let next = 0;
  return {
    async poll() {
      if (Date.now() < next) return;
      next = Date.now() + 60_000;
      await workerPool.query('SELECT platform.confirmation_grant_sweep(500)');
    },
  };
}
