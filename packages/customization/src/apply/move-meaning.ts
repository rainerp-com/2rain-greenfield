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
import { orderedOnDerived, withOrderedOn } from './ordered-on.js';
import {
  CUSTOMER_DECISION_STOCK_REFUSAL,
  customerDecisionStaffOnly,
  lineStockApprovedMoves,
  lineStockCancellingMoves,
  lineStockDeclineMoves,
  lineStockHoldingStates,
  lineStockUnheldTakePath,
  lineStockWaitingStates,
} from '../../../canonical-model/src/line-stock.js';
import {
  CANCEL_EFFECT_SENTENCES,
  customerDecisionBookingRefusal,
} from '../../../canonical-model/src/cancel-effects.js';
import { bookingStateLimit } from '../../../canonical-model/src/booking.js';
import { clockAtOverStage } from './declare-clock-stages.js';
import { cancelledOnlyStates } from '../booking-states.js';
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
  cancels: `A move that cancels the record means its work will not go ahead: stock the record holds is released on this move, even if a later move can reopen it, and declining a request for it never releases anything. ${CANCEL_EFFECT_SENTENCES.bookings} ${CANCEL_EFFECT_SENTENCES.charges} ${CANCEL_EFFECT_SENTENCES.notYet}`,
  suggest: (move: string) =>
    `${move} reads like a cancellation. If its work will not go ahead, tick “This move cancels the record”; it is not set for you.`,
  noAction: (move: string) =>
    `This lifecycle has no action ${move}; choose an existing action by its label.`,
  alone:
    'Say what existing actions mean in a change of its own, apart from new states and actions.',
  twice: (move: string) => `Say what ${move} means only once in one change.`,
  holdsAndCancels: (move: string) =>
    `${move} holds stock for the record, so it cannot also cancel it. Choose another move that cancels, or stop holding on ${move}.`,
  /** Owner ruling 3: the tick card says the release is not taken back. */
  keepsRelease:
    'Unticking it later does not take the release back: the move keeps releasing held stock.',
  /** Owner ruling 1: records already past the move are not released. */
  alreadyCancelled:
    'A record already in the step this move leads to keeps the stock it holds until it moves again; nothing is released when this change is published.',
  /** Owner ruling 2 (review M2): a line's own move cannot cancel yet. */
  lineTable: (lines: string) =>
    `${lines} is a lines table. A line's own move does not change what its record holds, so it cannot be marked as cancelling the record yet; mark the record's own move instead.`,
  /**
   * Review M3: marking `move` releases there, and the way back then reaches
   * a take step unheld. HOLD-EDIT-1: naming a later move as a hold move in
   * the same change fixes it (`extendLifecycle.stock`).
   */
  cannotMarkYet: (
    move: string,
    step: string,
    way: readonly string[],
    after: readonly string[],
  ) =>
    `Marking ${move} as cancelling makes it release the held stock, and then the way ${way.join(' → ')} reaches ${step}, where Take works, with nothing held. ${after.length ? `${after.join(' or ')} would have to hold stock for that` : 'A move after it would have to hold stock for that'}: say so in the same change (what each move does to held stock), or leave ${move} unmarked.`,
  /**
   * CANCEL-EFFECTS-1 (ruling 6): a role's state limit already names a state
   * only cancelling moves would reach; a booking there would belong to a
   * cancelled record.
   */
  limitNamesCancelled: (role: string, owner: string, state: string) =>
    `${role} may be booked while a ${owner} is ${state}, which only a move that cancels the ${owner} would then reach. Take ${state} out of ${role}'s booking states first, then mark the move.`,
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

const DERIVED_HOLD_KEYS = new Set([
  'placeMoves',
  'releaseMoves',
  'holdingStates',
  'waitingStates',
  'approvedMoves',
  'declineMoves',
]);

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
  const clock = clockAtOverStage(authored, entityId);
  if (clock) return clock;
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
    if (!host || host.entity !== entityId) continue;
    // PART-FOR-JOB-1: a move that cancels the record lets go what arrived.
    const settleArrivals = () => {
      const on = host.orderedOn as Json | undefined;
      const derived = on && orderedOnDerived(authored, entityId, host);
      if (derived) host.orderedOn = withOrderedOn(on, derived);
    };
    if (!hold) {
      settleArrivals();
      continue;
    }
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
      ((host.takeIn as Json | undefined)?.states as string[] | undefined) ?? [];
    const unheld = lineStockUnheldTakePath(
      machine,
      operations,
      placeMoves,
      releaseMoves,
      takeStates,
    );
    // Review M3: the way is unheld only because a newly cancelling move
    // now releases on it; the owner cannot add the hold move it needs.
    const declared = (hold.releaseMoves as string[] | undefined) ?? [];
    const added = unheld?.moves.filter(
      (m) => releaseMoves.includes(m) && !declared.includes(m),
    );
    if (
      unheld &&
      added?.length &&
      !lineStockUnheldTakePath(
        machine,
        operations,
        placeMoves,
        declared,
        takeStates,
      )
    ) {
      const last = Math.max(
        ...unheld.moves.map((m, i) => (releaseMoves.includes(m) ? i : -1)),
      );
      return MOVE_KIND_SENTENCES.cannotMarkYet(
        added.map(label).join(', '),
        String(
          (machine.states as Json[]).find((st) => st.stateId === unheld.state)
            ?.label ?? unheld.state,
        ),
        unheld.moves.map(label),
        unheld.moves.slice(last + 1).map(label),
      );
    }
    if (unheld)
      return MOVE_KIND_SENTENCES.unheldTake(
        String(
          (machine.states as Json[]).find((st) => st.stateId === unheld.state)
            ?.label ?? unheld.state,
        ),
        unheld.moves.map(label),
      );
    // HOLD-EDIT-1: every attribute of the hold that is not derived here is
    // kept (another setting may have added it).
    host.hold = {
      ...Object.fromEntries(
        Object.entries(hold).filter(([key]) => !DERIVED_HOLD_KEYS.has(key)),
      ),
      ...derivedHold(machine, operations, placeMoves, releaseMoves, takeStates),
    };
    settleArrivals();
  }
  return null;
}

/**
 * CANCEL-EFFECTS-1 (rulings 4 and 6): what keeps the moves of `entityId`
 * from meaning what they now say, once the meanings are applied: a booking
 * role whose state limit names a state that only cancelling moves reach, or
 * a customer decide link on a move that now cancels while the record type
 * has booking roles or a stock hold (BATCH-247: a cancelling move always
 * releases the hold, HOLD-WRITERS-1's rule keeps such a move to staff).
 * Apply refuses with the sentence; the form's draft reads the same answer
 * before the owner reviews it.
 */
export function cancelMarkProblem(
  authored: Json,
  entityId: string,
): string | null {
  const machine = list(authored, 'stateMachines').find(
    (m) => targetOf(m.entity) === entityId && m.lifecycle !== 'retired',
  );
  if (!machine) return null;
  const only = cancelledOnlyStates(machine);
  const owner = String(
    list(authored, 'entities').find((e) => e.entityId === entityId)?.label ??
      entityId,
  );
  const stateLabel = (id: string) =>
    String(
      (machine.states as Json[]).find((st) => st.stateId === id)?.label ?? id,
    );
  for (const op of list(authored, 'operations')) {
    const b = op.booking as Json | undefined;
    if (
      op.lifecycle === 'retired' ||
      b?.operation !== 'hold' ||
      b.ownerEntity !== entityId
    )
      continue;
    const named = bookingStateLimit(op.precondition ?? true)?.states.find(
      (state) => only.has(state),
    );
    if (named !== undefined)
      return MOVE_KIND_SENTENCES.limitNamesCancelled(
        String(op.label ?? b.slotId).replace(/^Hold /u, ''),
        owner,
        stateLabel(named),
      );
  }
  const operations = list(authored, 'operations');
  const cancelling = lineStockCancellingMoves(machine, operations);
  // The form asks before apply has put the move among the release moves.
  const held = operations.some((op) => {
    const host = (op.lineStock as Json | undefined)?.host as Json | undefined;
    return (
      op.lifecycle !== 'retired' &&
      host?.entity === entityId &&
      host.hold !== undefined
    );
  });
  const links = Array.isArray(authored.customerLinks)
    ? (authored.customerLinks as Json[])
    : [];
  for (const link of links) {
    const purpose = link.purpose as Json | undefined;
    if (link.entityId !== entityId || purpose?.kind !== 'decide') continue;
    const moves = [
      String(purpose.approveOperationId),
      String(purpose.declineOperationId),
    ];
    if (
      moves.some(
        (m) =>
          cancelling.includes(m) &&
          (held ||
            customerDecisionStaffOnly(authored, entityId, m) === 'stock'),
      )
    )
      return CUSTOMER_DECISION_STOCK_REFUSAL;
    const refused = customerDecisionBookingRefusal(authored, entityId, moves);
    if (refused) return refused;
  }
  return null;
}
