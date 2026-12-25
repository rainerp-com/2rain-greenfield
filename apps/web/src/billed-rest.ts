import type { RestAsked } from '../../../packages/canonical-model/src/billed-moves.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { UnbilledLinesGateway } from './bill-stage-words.js';

/**
 * BILLED-STANDS-1: a customer stops at 40 %. Whoever closes the work reads
 * what is not billed, line by line, and says why it never will be; the reason
 * is kept with their name in the record's history. The question stands on the
 * page every action of a record goes through before its yes, and its answer
 * names the figures shown: the write compares them again under its lock.
 */
export async function restBeforeMove(
  view: RequestRuntimeView,
  gateway: UnbilledLinesGateway | undefined,
  operationId: string | undefined,
  recordId: string | undefined,
  company: string | null | undefined,
): Promise<RestAsked> {
  const effect = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find(
    (one) => one.lifecycle === 'active' && one.operationId === operationId,
  )?.effect;
  if (
    effect?.kind !== 'transitionStateEffect' ||
    !gateway?.rest ||
    !recordId ||
    !company
  )
    return { status: 'none' };
  return gateway.rest(
    view,
    company,
    { entityId: effect.entity.targetId, recordId },
    {
      from: effect.fromStateId,
      to: effect.toStateId,
      cancels: effect.cancels === true,
    },
  );
}

/** The answer, as the page posts it. */
export const REST_REASON_FIELD = 'billedRestReason';
export const REST_SEEN_FIELD = 'billedRestSeen';
