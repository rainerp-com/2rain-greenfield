/**
 * MOVE-KIND-1: what a lifecycle move means, declared by the owner on the move
 * (`meaning: 'cancels'`: the record's work will not go ahead) and never read
 * from its label. A label that reads like a cancellation only earns a
 * suggestion (`looksLikeCancellation`), shown to the owner; nothing sets the
 * meaning but the owner's tick.
 *
 * Effect on held stock: a move that cancels the record always releases the
 * record's hold, so apply puts it among the binding's release moves (both
 * when the hold is declared and when the meaning is declared later on an
 * existing move) and compile requires it there (`lineStock.cancelKeepsHold`).
 */
import {
  lineStockApprovedMoves,
  lineStockCancellingMoves,
  lineStockDeclineMoves,
  lineStockHoldingStates,
  lineStockUnheldTakePath,
  lineStockWaitingStates,
} from '../../../canonical-model/src/line-stock.js';
import { type Json, list } from './shared.js';

/** The labels that read like a cancellation, for a suggestion only. */
const CANCELLATION_WORDS =
  /\b(?:cancel(?:s|led|ed|ling|ing)?|void(?:s|ed)?|withdraw(?:s|n)?|abandon(?:s|ed)?)\b/iu;

/**
 * True when a move's label reads like a cancellation (Cancel, Void,
 * Withdraw, Abandon). Used only to suggest the "cancels the record" box to
 * the owner; it never decides what a move means.
 */
export function looksLikeCancellation(label: string): boolean {
  return CANCELLATION_WORDS.test(label);
}

export const MOVE_KIND_SENTENCES = Object.freeze({
  /** The one sentence the Customize checkbox explains itself with. */
  cancels:
    'A move that cancels the record means its work will not go ahead: stock the record holds is released on this move, even if a later move can reopen it, and declining a request for it never releases anything.',
  suggest: (move: string) =>
    `${move} reads like a cancellation. If its work will not go ahead, tick “This move cancels the record”; it is not set for you.`,
  noAction: (move: string) =>
    `This lifecycle has no action ${move}; choose an existing action by its label.`,
  alone:
    'Say what existing actions mean in a change of its own, apart from new states and actions.',
  twice: (move: string) => `Say what ${move} means only once in one change.`,
  holdsAndCancels: (move: string) =>
    `${move} holds stock for the record, so it cannot also cancel it. Choose another move that cancels, or stop holding on ${move}.`,
  // Rule B(i): the way, by move labels, that reaches a take step unheld.
  unheldTake: (step: string, way: readonly string[]) =>
    `${way.length ? `On the way ${way.join(' → ')}` : 'From the start'}, the record reaches ${step}, where Take works, with nothing held. Name a move on that way, after its last release, as a move that holds stock, or stop releasing on it.`,
});

const targetOf = (value: unknown): string | undefined =>
  value && typeof value === 'object'
    ? ((value as Json).targetId as string | undefined)
    : undefined;

/** `releaseOn` with every cancelling move of `machine` added, in order. */
export function releasesWithCancels(
  machine: unknown,
  operations: readonly Json[],
  releaseOn: readonly string[],
): string[] {
  return [
    ...releaseOn,
    ...lineStockCancellingMoves(machine, operations).filter(
      (m) => !releaseOn.includes(m),
    ),
  ];
}

/**
 * The derived hold facts the runtime reads, from the declared moves, by the
 * same functions compile re-derives them with (apply's `holdBinding` and
 * the meaning change share this).
 */
export function derivedHold(
  machine: unknown,
  operations: readonly Json[],
  placeMoves: readonly string[],
  releaseMoves: readonly string[],
  takeStates: readonly string[],
) {
  const waitingStates = lineStockWaitingStates(
    machine,
    operations,
    placeMoves,
    releaseMoves,
    takeStates,
  );
  const approvedMoves = lineStockApprovedMoves(
    machine,
    operations,
    placeMoves,
    releaseMoves,
  );
  const declineMoves = lineStockDeclineMoves(
    machine,
    operations,
    releaseMoves,
    takeStates,
  );
  return {
    placeMoves: [...placeMoves],
    releaseMoves: [...releaseMoves],
    holdingStates: lineStockHoldingStates(
      machine,
      operations,
      placeMoves,
      releaseMoves,
    ),
    ...(waitingStates.length && { waitingStates }),
    ...(approvedMoves.length && { approvedMoves }),
    ...(declineMoves.length && { declineMoves }),
  };
}

/**
 * After the meanings of `entityId`'s moves changed: every stock hold of the
 * record type gains each cancelling move as a release move and its derived
 * facts are derived again (the narrow re-declaration path; nothing else in
 * the binding changes). Records already in flight: a record that holds stock
 * now keeps it until its next move, and a cancelling move releases from its
 * next run on. Returns the refusal sentence, or null.
 */
export function rederiveHoldsForMeanings(
  authored: Json,
  entityId: string,
): string | null {
  const machine = list(authored, 'stateMachines').find(
    (m) => targetOf(m.entity) === entityId && m.lifecycle !== 'retired',
  );
  if (!machine) return null;
  const operations = list(authored, 'operations');
  const cancelling = lineStockCancellingMoves(machine, operations);
  const label = (operationId: string) =>
    String(
      operations.find((o) => o.operationId === operationId)?.label ??
        operationId,
    );
  for (const operation of operations) {
    if (operation.lifecycle === 'retired') continue;
    const binding = operation.lineStock as Json | undefined;
    const host = binding?.host as Json | undefined;
    const hold = host?.hold as Json | undefined;
    if (!host || !hold || host.entity !== entityId) continue;
    const placeMoves = (hold.placeMoves as string[] | undefined) ?? [];
    const both = placeMoves.find((m) => cancelling.includes(m));
    if (both !== undefined)
      return MOVE_KIND_SENTENCES.holdsAndCancels(label(both));
    const releaseMoves = releasesWithCancels(
      machine,
      operations,
      (hold.releaseMoves as string[] | undefined) ?? [],
    );
    const takeStates =
      ((host.takeIn as Json | undefined)?.states as string[] | undefined) ??
      [];
    const unheld = lineStockUnheldTakePath(
      machine,
      operations,
      placeMoves,
      releaseMoves,
      takeStates,
    );
    if (unheld)
      return MOVE_KIND_SENTENCES.unheldTake(
        String(
          (machine.states as Json[]).find((st) => st.stateId === unheld.state)
            ?.label ?? unheld.state,
        ),
        unheld.moves.map(label),
      );
    host.hold = derivedHold(
      machine,
      operations,
      placeMoves,
      releaseMoves,
      takeStates,
    );
  }
  return null;
}
