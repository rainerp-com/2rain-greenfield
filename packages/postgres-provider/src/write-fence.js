import { AsyncLocalStorage } from 'node:async_hooks';
import { deadlockRetryNotice } from './request-context.js';
export const WRITE_FENCE_REFUSAL_CODE = 'MODULE_WRITE_RELEASE_MOVED';
export const WRITE_FENCE_REFUSAL_MESSAGE = 'The live release changed before this change was saved; nothing was saved, retry it';
/**
 * Retryable by contract: the transaction rolls back and records no receipt, so
 * re-entering under the current release (the same idempotency key is safe)
 * recomputes the write there.
 */
export class BusinessWriteFenceError extends Error {
    subjectId;
    name = 'BusinessWriteFenceError';
    code = WRITE_FENCE_REFUSAL_CODE;
    retryable = true;
    constructor(subjectId = null) {
        super(WRITE_FENCE_REFUSAL_MESSAGE);
        this.subjectId = subjectId;
    }
}
export function isBusinessWriteFenceRefusal(error) {
    return (typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === WRITE_FENCE_REFUSAL_CODE);
}
/**
 * BULK-1: a yes that rests on more than the revision a write compares, such as
 * the lines of a document, which change without it. `still` is asked in the
 * transaction that writes, whichever writer opened it: here, because every fresh
 * business write passes here, before any row of the record is locked or changed.
 * It throws, and nothing is saved. Only the first write is asked: what comes
 * after may be what the first one did itself. A write that is tried again after
 * a deadlock is asked again.
 */
const rests = new AsyncLocalStorage();
export function whileItStillRests(still, write) {
    const held = { asked: false, still };
    return rests.run(held, () => deadlockRetryNotice.run(() => {
        held.asked = false;
    }, write));
}
/** True when the admitting generation is still live; its row is then held. */
export async function holdBusinessWriteFence(client, generation) {
    if (!Number.isSafeInteger(generation.fence) || generation.fence < 0)
        throw new TypeError('write fence must be a non-negative safe integer');
    const result = await client.query('SELECT platform.hold_business_write_fence($1, $2, $3) AS held', [generation.pointerId, generation.releaseId, generation.fence]);
    if (result.rows[0]?.held !== true)
        return false;
    const resting = rests.getStore();
    if (resting && !resting.asked) {
        resting.asked = true;
        await resting.still(client);
    }
    return true;
}
