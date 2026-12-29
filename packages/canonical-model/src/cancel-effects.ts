/**
 * CANCEL-EFFECTS-1: what follows when an owner marks a lifecycle move as
 * cancelling the record (MOVE-KIND-1's stored `meaning: 'cancels'`).
 *
 * Built (one rule with RESOURCE-ALLOCATION-1, orchestrator ruling 3): a
 * record does not move while a booking it must give back is open. Two
 * triggers share one read (`north_star_internal.booking_move_open`), one
 * refusal code (`MOVE_BOOKINGS_OPEN`) and one sentence
 * (`CANCEL_EFFECT_SENTENCES.bookingsOpen`):
 * - a move marked as cancelling, while the record or one of its lines has an
 *   open booking (held, confirmed or in use);
 * - a move out of the states a released booking role may be held in, while
 *   that role's booking is live (migration 0196).
 * The single state writer's check (`assertRecordStateMove`, under the
 * record's row lock) runs it for every writer of a lifecycle state: a
 * person's press, an approved request pressed afterwards, a linked move, a
 * workflow, a capability. The refusal rolls the whole move back. A
 * customer's decision on a link cannot make such a move: compile and
 * Customize refuse the link (`customerDecisionBookingRefusal`). A booking
 * role is not held, confirmed or moved on a record in a state that only
 * cancelling moves reach (the booking executor refuses,
 * `BOOKING_OWNER_CANCELLED`; the page withholds the Tasks there).
 *
 * Not built (said in the owner's sentence, `CANCEL_EFFECT_SENTENCES.notYet`):
 * cancelling the bookings for the person (CANCEL-EFFECTS-2), withdrawing
 * draft invoices, refusing a linked move that
 * does not cancel, keeping a cancelling move out of waiting rules, and
 * listing all this in the move's confirmation.
 */
import { BOOKING_USAGE_BINDING } from './booking.js';

/**
 * A runtime below this rung would read a cancelling move as an ordinary one
 * and let it cancel a record whose bookings still hold capacity.
 */
export const CANCELLING_MOVE_OPERATION_READER = 139;

/**
 * The writer's one refusal code for a move an open booking blocks (both
 * triggers). Its details keep RESOURCE-ALLOCATION-1's reason
 * `bookingReleaseRequired` and the slot IDs.
 */
export const MOVE_BOOKINGS_OPEN = 'MODULE_MOVE_BOOKINGS_OPEN';

/** The booking executor's refusal on a record only a cancelling move reaches. */
export const BOOKING_OWNER_CANCELLED = 'booking.ownerCancelled';

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};
const target = (value: unknown): string =>
  value && typeof value === 'object'
    ? String((value as Json).targetId ?? '')
    : typeof value === 'string'
      ? value
      : '';

/** Whether any active lifecycle carries a move marked as cancelling. */
export function declaresCancellingMoves(revision: unknown): boolean {
  return rows(revision, 'stateMachines').some(
    (machine) =>
      machine.lifecycle !== 'retired' &&
      rows(machine, 'transitions').some((t) => t.meaning === 'cancels'),
  );
}

/**
 * The states of one lifecycle field that only cancelling moves reach, read
 * from a compiled operation catalog: every active generic move into the
 * state carries `cancels: true`. The booking executor and the record page
 * read the same answer.
 */
export function cancelledOnlyStates(
  catalog: unknown,
  entityId: string,
  stateFieldId: string,
): ReadonlySet<string> {
  const into = new Map<string, boolean>();
  for (const op of rows(catalog, 'operations')) {
    const effect = op.effect as Json | undefined;
    if (
      op.lifecycle === 'retired' ||
      effect?.kind !== 'transitionStateEffect' ||
      target(effect.entity) !== entityId ||
      effect.stateFieldId !== stateFieldId ||
      typeof effect.toStateId !== 'string'
    )
      continue;
    const to = effect.toStateId;
    into.set(to, (into.get(to) ?? true) && effect.cancels === true);
  }
  return new Set([...into].filter(([, only]) => only).map(([id]) => id));
}

/** The record type's state field its compiled moves write, if any. */
export function compiledStateField(
  catalog: unknown,
  entityId: string,
): string | null {
  for (const op of rows(catalog, 'operations')) {
    const effect = op.effect as Json | undefined;
    if (
      op.lifecycle !== 'retired' &&
      effect?.kind === 'transitionStateEffect' &&
      target(effect.entity) === entityId &&
      typeof effect.stateFieldId === 'string'
    )
      return effect.stateFieldId;
  }
  return null;
}

/**
 * The "See <record type> bookings" permissions, by record type, read from a
 * compiled query catalog (each booking-usage read's own permission). The
 * refusal names a role only to someone holding one for every record type it
 * lists (ruling 7).
 */
export function bookingSeePermissions(
  queryCatalog: unknown,
): Readonly<Record<string, readonly string[]>> {
  const out: Record<string, string[]> = {};
  for (const q of rows(queryCatalog, 'queries')) {
    const model = q.readModel as Json | undefined;
    if (q.lifecycle === 'retired' || model?.binding !== BOOKING_USAGE_BINDING)
      continue;
    const entity = target(q.sourceEntity ?? q.sourceEntityId);
    const permission = target(q.permission ?? q.permissionId);
    if (!entity || !permission) continue;
    const listed = (out[entity] ??= []);
    if (!listed.includes(permission)) listed.push(permission);
  }
  return out;
}

/** One open booking, as the refusal names it. */
export interface OpenBooking {
  /** The role's name ("Van", "Driver"), never the resource booked. */
  readonly role: string;
  readonly state: 'hold' | 'confirmed' | 'inUse';
}

const STATE_WORDS: Readonly<Record<OpenBooking['state'], string>> = {
  hold: 'held',
  confirmed: 'confirmed',
  inUse: 'in use',
};

type Definition = Readonly<Record<string, unknown>>;

/** Record types whose rows are lines of `entityId` (parentScopedChild). */
function lineEntities(definition: Definition, entityId: string) {
  return rows(definition, 'relations')
    .filter(
      (r) =>
        r.lifecycle !== 'retired' &&
        r.ownership === 'parentScopedChild' &&
        target(r.targetEntity) === entityId,
    )
    .map((r) => target(r.sourceEntity));
}

/**
 * Ruling 4 (review B1): a customer's decision on a link moves the record by
 * the contact writer (migration 0127), which never runs the single state
 * writer's check, and a customer cannot cancel the business's bookings. So
 * while the record type (or one of its line tables) owns a booking role, a
 * decide link may not use a move marked as cancelling, or a move that takes
 * the record out of the states a released role may be held in. Compile
 * (beside `customerDecisionRefusal`) and Customize refuse it with this
 * sentence, and so does the contact writer's own re-read of the released edge
 * (`platform.contact_decision_edge`, migration 0205).
 */
export function customerDecisionBookingRefusal(
  definition: Definition,
  entityId: string,
  operationIds: readonly string[],
): string | null {
  const owners = new Set([entityId, ...lineEntities(definition, entityId)]);
  const operations = rows(definition, 'operations');
  const holds = operations.filter((op) => {
    const b = op.booking as Json | undefined;
    return (
      op.lifecycle !== 'retired' &&
      b !== undefined &&
      owners.has(String(b.ownerEntity))
    );
  });
  if (!holds.length) return null;
  const machine = rows(definition, 'stateMachines').find(
    (m) => m.lifecycle !== 'retired' && target(m.entity) === entityId,
  );
  if (!machine) return null;
  const released = holds.flatMap((op) => {
    const b = op.booking as Json;
    if (b.operation !== 'hold' || b.releaseOutsideStates !== true) return [];
    const terms = rows(op.precondition, 'terms');
    return [
      {
        role: String(op.label ?? b.slotId).replace(/^Hold /u, ''),
        states: terms.map((t) => String((t.value as Json | undefined)?.value)),
      },
    ];
  });
  for (const operationId of operationIds) {
    const op = operations.find((o) => o.operationId === operationId);
    const effect = op?.effect as Json | undefined;
    const transition = rows(machine, 'transitions').find(
      (t) => t.transitionId === target(effect?.transition),
    );
    if (!transition) continue;
    const label = String(transition.label ?? op?.label ?? operationId);
    if (transition.meaning === 'cancels')
      return CANCEL_EFFECT_SENTENCES.customerCancels(label);
    const to = target(transition.toState);
    const leaves = released.find((r) => !r.states.includes(to));
    if (leaves)
      return CANCEL_EFFECT_SENTENCES.customerReleases(label, leaves.role);
  }
  return null;
}

export const CANCEL_EFFECT_SENTENCES = Object.freeze({
  /**
   * The refusal a person sees on every route, for both triggers. `named`
   * false (the person may not see the record's bookings): only that an open
   * booking blocks the move, never which role.
   */
  bookingsOpen: (
    move: string,
    open: readonly OpenBooking[],
    named: boolean,
  ) => {
    if (!named || !open.length)
      return `${move} cannot go ahead while this record has an open booking. Cancel or return the booking first, or ask someone who can see the record's bookings to do it, then ${move} again. Nothing was changed.`;
    const listed = open
      .map((b) => `${b.role} (${STATE_WORDS[b.state]})`)
      .join(', ');
    const started = open.some((b) => b.state === 'inUse');
    return `${move} cannot go ahead while this record has ${open.length === 1 ? 'an open booking' : 'open bookings'}: ${listed}. Cancel or return the booking${open.length === 1 ? '' : 's'} first${started ? ' (a booking in use is returned, not cancelled)' : ''}, then ${move} again. Nothing was changed.`;
  },
  /** The booking executor's refusal on a record only cancelling reaches. */
  ownerCancelled: (owner: string) =>
    `This ${owner} is in a state that only a move cancelling it reaches, so nothing can be held, confirmed or moved on it. Reopen it first; Cancel stays allowed.`,
  /** Compile and Customize: a decide link on a cancelling move. */
  customerCancels: (move: string) =>
    `A customer decision cannot use ${move}: it cancels the record, and this record type has booking roles a customer cannot cancel. Leave ${move} unmarked, or let staff make it.`,
  /** Compile and Customize: a decide link out of a released role's states. */
  customerReleases: (move: string, role: string) =>
    `A customer decision cannot use ${move}: it takes the record out of the states ${role} must be given back before leaving, and a customer cannot cancel or return that booking. Let staff make ${move}.`,
  /** Added to the owner's "This move cancels the record" sentence. */
  bookings:
    'While the record or one of its lines still has an open booking (held, confirmed or in use) the move is refused, on every route; cancel or return the bookings first. A customer decision on a link cannot make the move. Nothing can be held, confirmed or moved on a record in a state that only cancelling moves reach; a state another move also reaches can still be booked.',
  /** CANCELLED-CHARGES-1: what it does to the charges of its price rules. */
  charges:
    'Charges by time and amounts that repeat stop at that moment: the time before stays owed, nothing that is billed changes and no credit is made by itself. A record that is opened again is charged on from then, never for the time between.',
  /** What a cancelling move does not do yet; the owner reads it beside the box. */
  notYet:
    'It does not yet cancel bookings for you, withdraw draft invoices, stop a linked move that does not cancel, or keep the move out of rules that make it wait; do those by hand. Reopening a cancelled record restores nothing else by itself.',
});
