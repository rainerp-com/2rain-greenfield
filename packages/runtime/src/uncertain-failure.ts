/**
 * BATCH-249F (R1): what is never a refusal, whatever class carries it: a
 * database answer that says "not now" or "not known" -- a lock wait or
 * statement that timed out or was cancelled (55P03, 57xxx), a serialization
 * failure or deadlock (40xxx), a lost or refused connection (08xxx), lack of
 * resources (53xxx), a system or internal error (58xxx, XXxxx) -- and the
 * codes that wrap one: a stock posting lock timeout, a raw storage or
 * provider rejection, a retryable or busy write. An earlier attempt of the
 * step may still be holding the lock and commit. A connection that broke has
 * no SQLSTATE at all.
 */
export const UNCERTAIN_SQLSTATE = /^(?:08|40|53|55P03|57|58|XX)/u;
export const UNCERTAIN_CODES = new Set([
  'INVENTORY_POSTING_LOCK_TIMEOUT',
  'INVENTORY_POSTING_STORAGE_REJECTED',
  'INVENTORY_POSTING_IDEMPOTENCY_CONFLICT',
  'MODULE_PROVIDER_FAILURE',
  'MODULE_WRITE_RETRYABLE',
  'MODULE_HEADER_LINES_BUSY',
]);

export function uncertainFailure(failure: unknown): boolean {
  for (
    let cause: unknown = failure, depth = 0;
    cause !== null && typeof cause === 'object' && depth < 8;
    cause = (cause as { cause?: unknown }).cause, depth += 1
  ) {
    const carrier = cause as {
      code?: unknown;
      sqlstate?: unknown;
      details?: { sqlstate?: unknown };
      providerMetadata?: { sqlstate?: unknown } | null;
    };
    if (typeof carrier.code === 'string' && UNCERTAIN_CODES.has(carrier.code))
      return true;
    if (
      typeof carrier.code === 'string' &&
      /(?:_TIMEOUT|_BUSY|_RETRYABLE)$|^(?:ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT)$/u.test(
        carrier.code,
      )
    )
      return true;
    if (cause instanceof Error && /^Connection terminated/u.test(cause.message))
      return true;
    for (const state of [
      carrier.code,
      carrier.sqlstate,
      carrier.details?.sqlstate,
      carrier.providerMetadata?.sqlstate,
    ])
      if (
        typeof state === 'string' &&
        /^[0-9A-Z]{5}$/u.test(state) &&
        UNCERTAIN_SQLSTATE.test(state)
      )
        return true;
  }
  return false;
}
