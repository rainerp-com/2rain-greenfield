import {
  BILLED_REST,
  BILLED_STANDS,
  REST_REASON_LENGTH,
  type RestAsked,
} from '../../../packages/canonical-model/src/billed-moves.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { UnbilledLinesGateway } from './bill-stage-words.js';

/**
 * BILLED-STANDS-1: a customer stops at 40 %. Whoever closes the work reads
 * what is not billed, line by line, and says why it never will be; the reason
 * is kept with their name in the record's history. The box is the page's own,
 * as those of Take and of Bill are, and carries which figures were shown: the
 * write compares them again under its lock.
 */
type Action = SurfaceComposition['actions'][number];
const BOX = 'billed-rest.';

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

/** The step's action with the question; null for every other step. */
export async function offerRestBox(
  view: RequestRuntimeView,
  gateway: UnbilledLinesGateway | undefined,
  action: Action,
  company: string | null,
  record: { readonly recordId: string },
): Promise<{ action: Action; inputs: Record<string, string> } | null> {
  const [step] = action.steps;
  if (!step || action.steps.length > 1 || action.rows || action.inputs.length)
    return null;
  const rest = await restBeforeMove(
    view,
    gateway,
    step.operation.targetId,
    record.recordId,
    company,
  );
  if (rest.status !== 'open') return null;
  return {
    action: {
      ...action,
      description: `${action.description} ${BILLED_STANDS.rest(rest.lines)}`,
      inputs: [
        {
          inputId: `${BOX}${rest.seen}` as Action['inputs'][number]['inputId'],
          label: `${BILLED_STANDS.restAsk} ${BILLED_STANDS.rest(rest.lines)}`,
          type: 'text' as const,
          required: true,
          orderKey: 10,
        },
      ],
    },
    inputs: {},
  };
}

/** What the move is confirmed with: the reason, and the figures it was given to. */
export function typedRest(
  action: Action,
  typed: Readonly<Record<string, string>>,
): Record<string, { seen: string; reason: string }> {
  const box = action.inputs.find(({ inputId }) => inputId.startsWith(BOX));
  const reason = box && typed[box.inputId]?.trim();
  return reason
    ? { [BILLED_REST]: { seen: box.inputId.slice(BOX.length), reason } }
    : {};
}
export function restProblems(
  action: Action,
  typed: Readonly<Record<string, string>>,
): ReadonlyMap<string, string> {
  return new Map(
    action.inputs.flatMap(({ inputId }) =>
      inputId.startsWith(BOX) &&
      (typed[inputId] ?? '').length > REST_REASON_LENGTH
        ? [
            [
              inputId as string,
              `Use at most ${String(REST_REASON_LENGTH)} characters.`,
            ] as const,
          ]
        : [],
    ),
  );
}

/** The same question on the page of a move that also moves another record. */
export const REST_REASON_FIELD = 'billedRestReason';
export const REST_SEEN_FIELD = 'billedRestSeen';
