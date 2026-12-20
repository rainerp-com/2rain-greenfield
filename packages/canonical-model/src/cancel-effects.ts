/**
 * CANCEL-EFFECTS-1: what follows when an owner marks a lifecycle move as
 * cancelling the record (MOVE-KIND-1's stored `meaning: 'cancels'`).
 *
 * Built: a cancelling move is refused while the record still has an open
 * booking (held, confirmed or in use), on every route that writes the move
 * (a person's press, an approved request pressed afterwards, a linked move, a
 * workflow, a capability), by the single state writer's check under the
 * record's row lock (`assertRecordStateMove`). Nothing is half applied: the
 * refusal rolls the whole move back. An unmarked move is never checked.
 *
 * Not built (said in the owner's sentence, `CANCEL_EFFECT_SENTENCES.notYet`):
 * cancelling the bookings for the person, stopping billing cycles and
 * withdrawing draft invoices, refusing a linked move that does not cancel,
 * keeping a cancelling move out of waiting rules, and listing all this in
 * the move's confirmation.
 */

/**
 * A runtime below this rung would read a cancelling move as an ordinary one
 * and let it cancel a record whose bookings still hold capacity.
 */
export const CANCELLING_MOVE_OPERATION_READER = 131;

/** The writer's refusal code for a cancelling move with an open booking. */
export const MOVE_CANCEL_BOOKINGS_OPEN = 'MODULE_MOVE_CANCEL_BOOKINGS_OPEN';

type Json = Record<string, unknown>;
const rows = (source: unknown, key: string): Json[] => {
  const value = (source as Json | null)?.[key];
  return Array.isArray(value) ? (value as Json[]) : [];
};

/** Whether any active lifecycle carries a move marked as cancelling. */
export function declaresCancellingMoves(revision: unknown): boolean {
  return rows(revision, 'stateMachines').some(
    (machine) =>
      machine.lifecycle !== 'retired' &&
      rows(machine, 'transitions').some((t) => t.meaning === 'cancels'),
  );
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

export const CANCEL_EFFECT_SENTENCES = Object.freeze({
  /** The refusal a person sees, on every route. */
  bookingsOpen: (move: string, open: readonly OpenBooking[]) => {
    const listed = open
      .map((b) => `${b.role} (${STATE_WORDS[b.state]})`)
      .join(', ');
    const started = open.some((b) => b.state === 'inUse');
    return `${move} cancels this record, but it still has ${open.length === 1 ? 'an open booking' : 'open bookings'}: ${listed}. Cancel ${open.length === 1 ? 'the booking' : 'each booking'} on the record first${started ? ' (a booking in use is returned, not cancelled)' : ''}, then ${move} again. Nothing was changed.`;
  },
  /** Added to the owner's "This move cancels the record" sentence. */
  bookings:
    'While the record still has an open booking (held, confirmed or in use) the move is refused, so a cancelled record never keeps a booking; cancel or return its bookings first.',
  /** What a cancelling move does not do yet; the owner reads it beside the box. */
  notYet:
    'It does not yet cancel bookings for you, stop billing cycles or withdraw draft invoices, stop a linked move that does not cancel, or keep the move out of rules that make it wait; do those by hand. Reopening a cancelled record restores nothing by itself.',
});
