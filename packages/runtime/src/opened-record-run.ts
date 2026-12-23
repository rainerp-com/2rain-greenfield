/**
 * GREEN-TAG-1: a confirmed step that also opens a record
 * (`opened-record-schema.ts`). The step, the new record's create, each of its
 * lines and its first move are ordinary invocations of this gateway, made one
 * after another inside one host transaction: each is decided for the person
 * who confirmed, each writes its own history, and a refusal of any of them
 * rolls all of them back, the step included.
 *
 * Once by construction: the step itself can be made once (a booking is
 * returned once, a stage is left once), the same request answers its stored
 * receipts, and every key below is derived from the step's own key.
 */
import { createHash } from 'node:crypto';

import type { OpenedRecordDefinition } from '../../canonical-model/src/opened-record-schema.js';
import type { TrustedRequestContext } from './request-context.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';
import type {
  RegisteredOperationDefinition,
  SemanticOperationResultEnvelope,
} from './semantic-operation-gateway.js';

/** What the host read, in the step's own transaction, for the new record. */
export interface OpenedRecordPlan {
  /** The step's request already opened its record: nothing is made again. */
  readonly done: boolean;
  /** The type's label, for the person. */
  readonly label: string;
  readonly create: {
    readonly operationId: string;
    readonly input: Readonly<Record<string, ImmutableJsonValue>>;
  };
  readonly lines: {
    readonly operationId: string;
    readonly inputs: readonly Readonly<Record<string, ImmutableJsonValue>>[];
  } | null;
  readonly company: string;
}

export interface OpenedRecordHost {
  /** Everything `work` writes through the gateway commits together. */
  together<T>(
    context: TrustedRequestContext,
    work: () => Promise<T>,
  ): Promise<T>;
  /** One further invocation, with a request of its own, in that transaction. */
  child<T>(
    view: RequestRuntimeView,
    run: (child: RequestRuntimeView) => Promise<T>,
  ): Promise<T>;
  plan(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredOperationDefinition;
    readonly opens: OpenedRecordDefinition;
    readonly recordId: string;
    /** The booking a Return names; null for a move. */
    readonly bookingId: string | null;
    readonly openedId: string;
    readonly createKey: string;
  }): Promise<OpenedRecordPlan>;
  /** The new record's revision now, for its first move. */
  revision(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly entityId: string;
    readonly recordId: string;
  }): Promise<number>;
}

/**
 * What a person was told a confirmation opens: the record type and its first
 * moves. The page always shows it; any other trusted entry says so itself,
 * and says nothing when nobody read it.
 */
export interface ConfirmedOpening {
  readonly entityId: string;
  readonly moves: readonly string[];
}
export const openingOf = (opens: OpenedRecordDefinition): ConfirmedOpening => ({
  entityId: opens.entityId,
  moves: opens.moves ?? [],
});
export const sameOpening = (
  opens: OpenedRecordDefinition,
  confirmed: ConfirmedOpening | undefined,
): boolean =>
  confirmed !== undefined &&
  confirmed.entityId === opens.entityId &&
  JSON.stringify(confirmed.moves) === JSON.stringify(opens.moves ?? []);

/** What a confirmation opens besides its own step, and the first move it
 * makes there, in words: on the page and in the assistant's plan alike. */
export function openedRecordSentence(
  catalog: readonly RegisteredOperationDefinition[],
  operationIds: readonly string[],
  label: (entityId: string) => string,
): string | null {
  const opens = catalog.find(
    (op) => op.opens && operationIds.includes(op.operationId),
  )?.opens;
  if (!opens) return null;
  const find = (operationId: string) =>
    catalog.find((op) => op.operationId === operationId);
  const moves = (opens.moves ?? []).map((operationId) => {
    const { effect, label: name } = find(operationId) ?? {};
    const linked =
      effect?.kind === 'transitionStateEffect'
        ? (effect.linkedSteps ?? []).map(
            (step) =>
              `“${find(step.operationId)?.label ?? 'a step'}” on the linked ${label(step.targetEntityId)}`,
          )
        : [];
    return `“${name ?? 'a move'}”${linked.length ? ` (which also does ${linked.join(' and ')})` : ''}`;
  });
  return `The same confirmation also opens one ${label(opens.entityId)} record${opens.lines ? ', with its lines' : ''}. If it cannot be opened, nothing is recorded.${
    moves.length
      ? ` Its first move is made at once: ${moves.join(', or if that is not possible ')}.`
      : ''
  }`;
}

/** A refusal in words, as the page and the assistant already show one. */
export function openedRecordRefusal(message: string): Error {
  return Object.assign(new Error(message), {
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
}

/** A UUID fixed by the step's request and the part it is for. */
export function openedRecordKey(requestKey: string, part: string): string {
  const hex = createHash('sha256')
    .update(`northstar.opened-record/v1\u0000${requestKey}\u0000${part}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-${((Number.parseInt(hex[16]!, 16) & 3) | 8).toString(16)}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Refusals of a part that carry a sentence a person may read. */
const WORDED = new Set([
  'MODULE_TRANSITION_GUARD_REFUSED',
  'MODULE_RECORD_STILL_HELD',
  'MODULE_MOVE_BOOKINGS_OPEN',
  'MODULE_FIELD_VALUE_NOT_ALLOWED',
  'MODULE_UNIQUE_VIOLATION',
  'MODULE_VALIDATION_REFUSED',
  'SEMANTIC_OPERATION_INPUT_INVALID',
]);

/**
 * The refusal of one part, said as the refusal of the step: nothing was
 * recorded, and why. A fault that is no refusal (a deadlock to try again, a
 * lost connection) is null and keeps its own identity.
 */
export function partRefusal(
  step: string,
  label: string,
  part: 'add' | 'line' | 'move',
  error: unknown,
  /** The label of the first move that was refused, when there is one. */
  move?: string,
): Error | null {
  if (!(error instanceof Error)) return null;
  const code = String((error as { code?: unknown }).code ?? '');
  const start = `${step} was not recorded, because it also opens a ${label} record and that was refused.`;
  if (code === 'SEMANTIC_OPERATION_POLICY_DENIED')
    return openedRecordRefusal(
      `${start} You need permission to ${part === 'move' ? `make its first move${move ? `, “${move}”` : ''}` : part === 'line' ? 'add its lines' : 'add one'}. Nothing was changed.`,
    );
  if (code === 'MODULE_LINKED_STEP_REFUSED')
    return openedRecordRefusal(
      ['stale', 'tryAgain'].includes(
        String((error as { reason?: unknown }).reason),
      )
        ? `${start} The record it moves changed meanwhile. Nothing was changed; try again.`
        : `${start} The record its first move also moves could not be moved. Nothing was changed.`,
    );
  if (!WORDED.has(code) || !/[.!?]\)?$/u.test(error.message.trim()))
    return null;
  return openedRecordRefusal(
    `${start} ${error.message.trim().slice(0, 360)}${/Nothing was changed\.$/u.test(error.message.trim()) ? '' : ' Nothing was changed.'}`,
  );
}

/** What the page is told: the record that was opened. */
export function withOpened(
  result: SemanticOperationResultEnvelope,
  opened: { readonly entityId: string; readonly recordId: string },
): SemanticOperationResultEnvelope {
  return Object.freeze({ ...result, opened: Object.freeze({ ...opened }) });
}
