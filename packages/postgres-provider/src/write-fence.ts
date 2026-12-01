import type { PoolClient } from 'pg';

/**
 * WRITE-FENCE-1 (docs/design-notes/WRITE-FENCE-1.md). The one exact-generation
 * fence every fresh business write takes, shared by both transaction owners:
 * `PostgresTrustService.executeIdempotentAcceptedMutation` (the generic writer,
 * workflow and every capability executor) and the inventory posting service.
 *
 * The admitting generation (pointer, release, fence) is held FOR SHARE by
 * `platform.hold_business_write_fence` until commit, so the activation
 * kernel's FOR UPDATE on that row -- and the live-row check behind it -- waits
 * for the write; a write admitted before a swap that already committed finds
 * no row and refuses, storing nothing. The definer takes the lock because a
 * pilot store revokes the runtime's UPDATE on the pointer (ruling A2).
 *
 * Placement (ruling A3): after the request-key lock and a stored-receipt miss,
 * before any allocation, owner, template or record row lock.
 */
export interface AdmittingGeneration {
  readonly pointerId: string;
  readonly releaseId: string;
  readonly fence: number;
}

export const WRITE_FENCE_REFUSAL_CODE = 'MODULE_WRITE_RELEASE_MOVED' as const;
export const WRITE_FENCE_REFUSAL_MESSAGE =
  'The live release changed before this change was saved; nothing was saved, retry it';

/**
 * Retryable by contract: the transaction rolls back and records no receipt, so
 * re-entering under the current release (the same idempotency key is safe)
 * recomputes the write there.
 */
export class BusinessWriteFenceError extends Error {
  override readonly name = 'BusinessWriteFenceError';
  readonly code = WRITE_FENCE_REFUSAL_CODE;
  readonly retryable = true as const;

  constructor(readonly subjectId: string | null = null) {
    super(WRITE_FENCE_REFUSAL_MESSAGE);
  }
}

export function isBusinessWriteFenceRefusal(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    error.code === WRITE_FENCE_REFUSAL_CODE
  );
}

/** True when the admitting generation is still live; its row is then held. */
export async function holdBusinessWriteFence(
  client: PoolClient,
  generation: AdmittingGeneration,
): Promise<boolean> {
  if (!Number.isSafeInteger(generation.fence) || generation.fence < 0)
    throw new TypeError('write fence must be a non-negative safe integer');
  const result = await client.query<{ held: boolean }>(
    'SELECT platform.hold_business_write_fence($1, $2, $3) AS held',
    [generation.pointerId, generation.releaseId, generation.fence],
  );
  return result.rows[0]?.held === true;
}
