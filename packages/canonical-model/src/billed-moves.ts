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
 * - `closes`: to a stage from which no action leads further and in which none
 *   of its own buttons bills the rest of an agreed price.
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
  /** Of those, the ones that bill an agreed price up to a percent. */
  readonly agreed: readonly (readonly string[] | undefined)[];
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
  const bills = (state: string, by = book.buttons) =>
    by.some((stages) => !stages || stages.includes(state));
  if (is < was) {
    if (book.means(to, 'inProgress')) return null;
    const finished = book.means(from, 'success');
    if (to === book.initial) return finished && bills(to) ? null : 'turnsBack';
    return !finished && bills(from) && !bills(to) ? 'turnsBack' : null;
  }
  const further = real(book).some(
    (move) => move.from === to && (far.get(move.to) ?? 0) > is,
  );
  return is > was && !further && !bills(to, book.agreed) ? 'closes' : null;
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

/**
 * A person's yes to closing work of which a part will never be billed: a
 * customer stopped at 40 %. `seen` names the lines and amounts the page showed,
 * so a yes holds for those alone; the reason is kept with who gave it in the
 * record's own history. Only a page asks for it.
 */
export const BILLED_REST = 'billedRest';
/** The entry of the record's change document that keeps it. */
export const BILLED_REST_KEPT = 'billedRest';
export const REST_REASON_LENGTH = 200;
export interface BilledRestYes {
  readonly seen: string;
  readonly reason: string;
}
/** Null for anything that is no such yes. */
export function billedRestYes(value: unknown): BilledRestYes | null {
  if (typeof value !== 'object' || value === null) return null;
  const { seen, reason } = value as Record<string, unknown>;
  return Object.keys(value).length === 2 &&
    typeof seen === 'string' &&
    typeof reason === 'string' &&
    reason.trim() !== '' &&
    reason.length <= REST_REASON_LENGTH
    ? { seen, reason: reason.trim() }
    : null;
}
/** What is kept: the lines with their amounts, and the reason. */
export const restKept = (
  lines: readonly UnbilledRest[],
  reason: string,
): string => JSON.stringify({ rest: lines, reason });
/** The history's words for it, without an amount. */
export function restKeptWords(kept: unknown): string {
  let reason: unknown;
  try {
    ({ reason } = JSON.parse(String(kept)) as { reason?: unknown });
  } catch {
    reason = undefined;
  }
  return `A part of an agreed price will never be billed${typeof reason === 'string' ? `: ${reason}` : ''}`;
}
/** One agreed price that is billed in part. */
export interface UnbilledRest {
  readonly name: string;
  readonly percent: string;
  readonly left: string;
}
/** What is not billed of the prices agreed for a record that is closed. */
export type RestAsked =
  | { readonly status: 'none' }
  | { readonly status: 'withheld' }
  | {
      readonly status: 'open';
      readonly lines: readonly UnbilledRest[];
      readonly seen: string;
    };

export const BILLED_STANDS = Object.freeze({
  /** Line by line: what will not be billed once the record is closed. */
  rest: (lines: readonly UnbilledRest[]): string =>
    `Not billed yet: ${listed(lines.map((one) => `${one.left} of ${one.name} (${one.percent} % is billed)`))}.`,
  restAsk: 'Why will this never be billed?',
  restWithheld: (move: string): string =>
    `“${move}” cannot go ahead: a part of an agreed price is not billed, and you may not see which. Ask someone who may read these lines and their bills. Nothing was changed.`,
  /** To a press that did not show it: a board, a step, the assistant. */
  restRefused: (move: string, lines: readonly UnbilledRest[]): string =>
    `“${move}” cannot go ahead yet. ${BILLED_STANDS.rest(lines)} Bill the rest, or press “${move}” on the page of this record and say there why it will never be billed. Nothing was changed.`,
  restMoved: (move: string, lines: readonly UnbilledRest[]): string =>
    `What is not billed changed since you looked. ${BILLED_STANDS.rest(lines)} Press “${move}” again. Nothing was changed.`,
  /** `bills`: "issued bill B-0004", or null for whoever may not open it. */
  refused: (
    move: string,
    why:
      | 'stands'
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
  /** The other bill buttons beside an agreed price. Nothing in a design tells
   * extra work from the work it covers, so the way to bill an extra is said. */
  agreed: (subject: string, line: string, button: string): string =>
    `${subject} has an agreed price (${line}), which covers its work, so nothing is billed beside it. To bill an extra, add it beside that price as a line of its own with its own price and press “${button}”. To bill the work itself instead, remove the agreed price.`,
  /** `records` and `bills` are null for whoever may not read them. */
  laterShares: (
    records: readonly string[] | null,
    bills: readonly string[] | null,
  ): string =>
    `A later part of ${records ? `the agreed price of ${listed(records)}` : 'the same agreed price'} is billed on ${bills ? listed(bills) : 'a bill you may not open'}. Parts are taken back last first: void ${bills && bills.length > 1 ? 'those' : 'that one'} before this one. Nothing was changed.`,
});
const listed = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
