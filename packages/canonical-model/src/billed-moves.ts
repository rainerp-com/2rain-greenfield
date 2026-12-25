/**
 * BILLED-STANDS-1: what a move does to work that is billed. Read from the
 * released design alone: the stages and actions of a record type, the marks
 * its owner gave them and the stages its own buttons bill in, never a name.
 *
 * - `cancels`: the action is marked as cancelling the record, or leads to a
 *   cancelled end (`isCancelledEnd`, as the bill buttons read it);
 * - `turnsBack`: towards the start, out of what was billed: to the first
 *   stage, or from work not finished yet to a stage in which its own buttons
 *   do not bill. To open finished work again is no turning back: more is done
 *   on it and billed after (150.00, then 68.00);
 * - `closes`: to a stage from which no action leads further and in which its
 *   own buttons bill nothing.
 */
import { isCancelledEnd, type StageMove } from './bill-stages.js';

/** Another type's records a move waits for: at least one, in these stages. */
export interface WaitsFor {
  /** The link of those records to this one. */
  readonly relationId: string;
  readonly entityId: string;
  readonly stateFieldId: string;
  readonly stateIds: readonly string[];
}
export interface BookedMove extends StageMove {
  readonly waitsFor: readonly WaitsFor[];
}
export interface StageBook {
  readonly initial: string | null;
  readonly moves: readonly BookedMove[];
  readonly means: (
    state: string,
    meaning: 'blocked' | 'success' | 'inProgress',
  ) => boolean;
  /** Of each button that bills this type: its stages, none for every one. */
  readonly buttons: readonly (readonly string[] | undefined)[];
}
export type BilledMove = 'cancels' | 'turnsBack' | 'closes';

const real = ({ moves }: StageBook) =>
  moves.filter((move) => move.from !== move.to);

/** Every stage by how many actions it is from the first one at the least. */
function distances(
  initial: string | null,
  moves: readonly StageMove[],
): ReadonlyMap<string, number> {
  const far = new Map<string, number>(initial === null ? [] : [[initial, 0]]);
  for (const [at, steps] of far)
    for (const move of moves)
      if (move.from === at && !far.has(move.to)) far.set(move.to, steps + 1);
  return far;
}

/** Called off: a cancelled end, or a stage only cancelling actions lead to,
 * also where one may be brought back from there. */
export function isCancelled(book: StageBook, state: string): boolean {
  const moves = real(book);
  const into = moves.filter((move) => move.to === state);
  return (
    isCancelledEnd(state, moves, book.means(state, 'blocked')) ||
    (into.length > 0 && into.every((move) => move.cancels))
  );
}

export function billedMove(
  book: StageBook,
  { from, to, cancels }: StageMove,
): BilledMove | null {
  if (from === to) return null;
  if (cancels || isCancelled(book, to)) return 'cancels';
  // What was cancelled before this rule may be brought back.
  if (isCancelled(book, from)) return null;
  const far = distances(book.initial, real(book));
  const [was, is] = [far.get(from), far.get(to)];
  // A stage only an engine leads to has no place in the order.
  if (was === undefined || is === undefined) return null;
  const bills = (state: string) =>
    book.buttons.some((stages) => !stages || stages.includes(state));
  if (is < was) {
    if (book.means(to, 'inProgress')) return null;
    const finished = book.means(from, 'success');
    if (to === book.initial) return finished && bills(to) ? null : 'turnsBack';
    return !finished && bills(from) && !bills(to) ? 'turnsBack' : null;
  }
  const further = real(book).some(
    (move) => move.from === to && (far.get(move.to) ?? 0) > is,
  );
  return is > was && !further && !bills(to) ? 'closes' : null;
}

/**
 * What a record had to have to come to this stage: the links by which every
 * way there from the first stage waits for at least one record. A stage that
 * one action reaches without waiting rests on nothing.
 */
export function restsOn(book: StageBook, state: string): readonly WaitsFor[] {
  const moves = real(book);
  if (!distances(book.initial, moves).has(state)) return [];
  const byLink = new Map<string, WaitsFor>();
  for (const one of moves.flatMap((move) => move.waitsFor)) {
    const known = byLink.get(one.relationId);
    byLink.set(one.relationId, {
      ...one,
      stateIds: [...new Set([...(known?.stateIds ?? []), ...one.stateIds])],
    });
  }
  return [...byLink.values()].filter(
    ({ relationId }) =>
      !distances(
        book.initial,
        moves.filter(
          (move) => !move.waitsFor.some((one) => one.relationId === relationId),
        ),
      ).has(state),
  );
}

export const BILLED_STANDS = Object.freeze({
  /** `bills`: "issued bill B-0004", or null for whoever may not open it. */
  refused: (
    move: string,
    why:
      | 'stands'
      /** Billed in part and closed. */
      | { readonly percent: string }
      /** The last of what another record's bill rests on. */
      | { readonly behind: string },
    bills: readonly string[] | null,
  ): string => {
    const which = bills === null ? 'an issued bill' : listed(bills);
    const many = bills !== null && bills.length > 1;
    const it = many ? 'them' : 'it';
    const undo =
      bills === null
        ? 'ask someone who may open bills to void it first, or to credit it in full.'
        : `void ${it} first, or credit ${it} in full.`;
    const said =
      why === 'stands'
        ? `${which} ${many ? 'stand' : 'stands'} on this record or on what belongs to it. To go on, ${undo}`
        : 'percent' in why
          ? `only ${why.percent} % of an agreed price is billed, on ${which}. Bill the rest first. To drop it instead, ${undo}`
          : `the ${why.behind} it was made for is billed, on ${which}, and nothing else stands behind that bill. To go on, ${undo}`;
    return `“${move}” cannot go ahead: ${said} Nothing was changed.`;
  },
  busy: (move: string) =>
    `“${move}” cannot go ahead just now: somebody else is working on something that belongs to this record. Try again. Nothing was changed.`,
  /** The bill button of a record whose work was all cancelled. */
  noWork: (subject: string, work: string) =>
    `${subject} is not billed: every ${work} record it was started for is cancelled. Make a new one first, or take ${subject} back.`,
  /** Issue of a line that was drafted while the work was there. */
  noWorkIssue:
    'A line of this bill is for a record whose work was cancelled after it was drafted. Make new work for that record, or remove the line, then issue the bill. Nothing was issued.',
  /** The other bill buttons beside an agreed price. */
  agreed: (subject: string, line: string) =>
    `${subject} has an agreed price (${line}), which covers its work, so nothing is billed beside it. Bill the agreed price, or remove it to bill the work itself.`,
  laterShares: (bills: readonly string[] | null) =>
    `A later part of the same agreed price is billed${bills ? ` on ${listed(bills)}` : ' on a bill you may not open'}. Parts are taken back last first: void ${bills ? (bills.length === 1 ? 'that one' : 'those') : 'that one'} before this one. Nothing was changed.`,
});
const listed = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
