/**
 * BILLED-STANDS-1: what a move does to work that is billed. Read from the
 * released design alone, and only from what it says plainly: where it would
 * have to guess, a move is as free as it was. A refusal that is wrong costs a
 * correct bill; one that is missed costs a look at the record.
 *
 * - `cancels`: the action is marked as cancelling the record, or leads to a
 *   stage that is called off (`isCalledOff`);
 * - `closes`: into an end that is not called off and in which none of its own
 *   buttons bills the rest of an agreed price;
 * - `turnsBack`: out of unfinished work, to a stage that EVERY way to the
 *   present one goes through and that is the first or bills nothing. To open
 *   finished work again is none: more is done and billed after (182.00, then
 *   68.00). A stage some way goes round (a pause, a shortcut) is not earlier.
 */
import {
  chosenBillStages,
  hasStageMeaning,
  isCalledOff,
  type StageMove,
} from './bill-stages.js';
import type { CompiledAskedWhen } from './asked-when-schema.js';

/** Another type's records a move waits for: at least one. The stages it waits
 * for say which link counts, never which record is still live. */
export interface WaitsFor {
  /** The link of those records to this one. */
  readonly relationId: string;
  readonly entityId: string;
  readonly stateFieldId: string;
  /** OUTSIDE-1-A1: it waits only with some records; who knows the record leaves
   * the others out (`billed-stands.ts`). */
  readonly askedWhen?: CompiledAskedWhen | undefined;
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

/** Every stage these actions lead to from the first one. */
function reached(
  initial: string | null,
  moves: readonly StageMove[],
): ReadonlySet<string> {
  const found = new Set<string>(initial === null ? [] : [initial]);
  for (const at of found)
    for (const move of moves) if (move.from === at) found.add(move.to);
  return found;
}
/** Every way from the first stage to `state` goes through `through`. */
const liesBefore = (book: StageBook, through: string, state: string) =>
  through !== state &&
  (through === book.initial ||
    !reached(
      book.initial,
      real(book).filter(({ from, to }) => from !== through && to !== through),
    ).has(state));

/** Called off by its own design, also where one may be brought back. */
export const isCancelled = (book: StageBook, state: string): boolean =>
  isCalledOff(
    state,
    real(book),
    book.means(state, 'blocked'),
    book.initial ?? undefined,
  );

/** Where actions lead from a stage, but for calling it off. */
const onward = (book: StageBook, state: string) =>
  real(book)
    .filter((move) => move.from === state && !isCancelled(book, move.to))
    .map(({ to }) => to);

/** An end: no action leads on from it, or it is marked as a success and each
 * one leads back to work. Without the mark, a stage with a way back may as well
 * be a pause, so it is none. */
function isEnd(book: StageBook, state: string): boolean {
  if (state === book.initial || isCancelled(book, state)) return false;
  const next = onward(book, state);
  return (
    !next.length ||
    (book.means(state, 'success') &&
      next.every(
        (to) => book.means(to, 'inProgress') || liesBefore(book, to, state),
      ))
  );
}

/** Finished work: marked so, or only an end or a way back comes after it. */
export function isFinished(book: StageBook, state: string): boolean {
  if (book.means(state, 'success')) return true;
  return (
    state !== book.initial &&
    !book.means(state, 'inProgress') &&
    !isCancelled(book, state) &&
    onward(book, state).every(
      (to) => isEnd(book, to) || liesBefore(book, to, state),
    )
  );
}

/** A stage that nothing but a cancelled record comes to. */
const onlyFromCancelled = (book: StageBook, state: string): boolean =>
  !reached(
    book.initial,
    real(book).filter(
      ({ from, to }) => !isCancelled(book, from) && !isCancelled(book, to),
    ),
  ).has(state);

/**
 * CANCELLED-CHARGES-1: a stage that closes a record or files it: one that was
 * cancelled stays so when it goes on to one ("Struck off", then "Filed"), and is
 * taken up again only by an action into a stage where work goes on.
 *
 * Work is a stage that is reached without passing a cancelled one and that a
 * cancelling action leads out of, whatever its mark. Any other closes when it is
 * marked Success, or when every action on from it, but those that cancel, leads
 * back to a stage before it; none closes too. In progress is never closing.
 */
export function staysCalledOff(book: StageBook, state: string): boolean {
  if (
    state === book.initial ||
    book.means(state, 'inProgress') ||
    isCancelled(book, state)
  )
    return false;
  const cancels = real(book).some(
    (move) =>
      move.from === state && (move.cancels || isCancelled(book, move.to)),
  );
  if (cancels && !onlyFromCancelled(book, state)) return false;
  return (
    book.means(state, 'success') ||
    onward(book, state).every((to) => liesBefore(book, to, state))
  );
}

/** For the approver: the stages of a type of which the design alone cannot tell
 * whether a cancelled record is filed there or taken up again. They count as
 * closing; the mark In progress says otherwise. */
export function takenAsClosing(
  definition: unknown,
  entityId: string,
): readonly string[] {
  const { stateMachines, surfaces } = (definition ?? {}) as Json;
  const machine = rows(stateMachines).find(
    (m) => m.lifecycle !== 'retired' && targetOf(m.entity) === entityId,
  );
  if (!machine) return [];
  const book: StageBook = {
    initial: targetOf(machine.initialState),
    moves: rows(machine.transitions).map((t) => ({
      from: targetOf(t.fromState),
      to: targetOf(t.toState),
      cancels: t.meaning === 'cancels',
      waitsFor: [],
    })),
    means: (state, meaning) => hasStageMeaning(surfaces, state, meaning),
    buttons: [],
    agreed: [],
  };
  return rows(machine.states).flatMap((one) => {
    const state = String(one.stateId);
    return staysCalledOff(book, state) &&
      !book.means(state, 'success') &&
      onlyFromCancelled(book, state) &&
      real(book).some(({ from }) => from === state) &&
      !onward(book, state).length
      ? [String(one.label ?? state)]
      : [];
  });
}

export function billedMove(
  book: StageBook,
  { from, to, cancels }: StageMove,
): BilledMove | null {
  if (from === to) return null;
  if (cancels || isCancelled(book, to)) return 'cancels';
  // What was cancelled before this rule may be brought back.
  if (isCancelled(book, from)) return null;
  const known = reached(book.initial, real(book));
  // A stage only an engine leads to has no place in the order.
  if (!known.has(from) || !known.has(to)) return null;
  const bills = (state: string, by = book.buttons) =>
    by.some((stages) => !stages || stages.includes(state));
  if (isEnd(book, to)) return bills(to, book.agreed) ? null : 'closes';
  return !isFinished(book, from) &&
    !book.means(to, 'inProgress') &&
    liesBefore(book, to, from) &&
    (to === book.initial || (bills(from) && !bills(to)))
    ? 'turnsBack'
    : null;
}

/**
 * What a person reads before the yes to a move that may be let go with
 * something billed, or not billed yet. Nothing is refused or asked for it.
 *
 * - `rest`: into a stage in which no button bills the rest of an agreed price,
 *   or, for work billed by what belongs to it, one that only leads back;
 * - `stands`: to the first stage, with something issued;
 * - `closes`, where nothing at all is billed: then it is not asked;
 * - `cancels`: something is billed on a record that only links to this one.
 */
export function toldMove(
  book: StageBook,
  move: StageMove,
): 'rest' | 'stands' | 'closes' | 'cancels' | null {
  const { from, to } = move;
  if (from === to || isCancelled(book, from)) return null;
  const known = billedMove(book, move);
  if (known) return known === 'turnsBack' ? null : known;
  if (to === book.initial) return 'stands';
  const unbilled = book.agreed.length
    ? !book.agreed.some((stages) => !stages || stages.includes(to))
    : onward(book, to).every((next) => liesBefore(book, next, to));
  return unbilled ? 'rest' : null;
}

type Json = Readonly<Record<string, unknown>>;
const rows = (value: unknown): Json[] =>
  Array.isArray(value) ? (value as Json[]) : [];
const targetOf = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');
/**
 * For the approver: where a missing mark alone decides that a move of billed
 * work is only told of. `closes`: with the mark Success on `to` it asks why the
 * rest is never billed; `turnsBack`: with In progress on `from` it is refused.
 */
export function unmarkedMoves(
  definition: unknown,
  entityId: string,
): readonly {
  readonly would: 'closes' | 'turnsBack';
  readonly from: string;
  readonly to: string;
}[] {
  const { stateMachines, surfaces, documentGenerations } = (definition ??
    {}) as Json;
  const machine = rows(stateMachines).find(
    (m) => m.lifecycle !== 'retired' && targetOf(m.entity) === entityId,
  );
  const bills = rows(documentGenerations).filter(
    (one) =>
      one.sourceEntityId === entityId && (one.target as Json).kind === 'bill',
  ) as unknown as Parameters<typeof chosenBillStages>[0][];
  if (!machine || !bills.length) return [];
  const moves = rows(machine.transitions).map((t) => ({
    from: targetOf(t.fromState),
    to: targetOf(t.toState),
    cancels: t.meaning === 'cancels',
    waitsFor: [],
  }));
  const means: StageBook['means'] = (state, meaning) =>
    hasStageMeaning(surfaces, state, meaning);
  const book: StageBook = {
    initial: targetOf(machine.initialState),
    moves,
    means,
    buttons: bills.map(chosenBillStages),
    agreed: bills
      .filter(
        ({ target }) =>
          (target as { readonly lines?: { readonly share?: unknown } }).lines
            ?.share !== undefined,
      )
      .map(chosenBillStages),
  };
  const marked = (state: string, as: 'success' | 'inProgress'): StageBook => ({
    ...book,
    means: (at, meaning) =>
      at === state ? meaning === as : means(at, meaning),
  });
  const labels = new Map(
    rows(machine.states).map((s) => [
      String(s.stateId),
      String(s.label ?? s.stateId),
    ]),
  );
  const named = (would: 'closes' | 'turnsBack', { from, to }: StageMove) => ({
    would,
    from: labels.get(from) ?? from,
    to: labels.get(to) ?? to,
  });
  return moves.flatMap((move) => {
    const told = toldMove(book, move);
    if (
      told === 'rest' &&
      book.agreed.length &&
      billedMove(marked(move.to, 'success'), move) === 'closes'
    )
      return [named('closes', move)];
    return told === 'stands' &&
      billedMove(marked(move.from, 'inProgress'), move) === 'turnsBack'
      ? [named('turnsBack', move)]
      : [];
  });
}

/**
 * What a record had to have to come to this stage: the links by which every
 * way there from the first stage waits for at least one record. A stage that
 * one action reaches without waiting rests on nothing.
 */
export function restsOn(book: StageBook, state: string): readonly WaitsFor[] {
  const moves = real(book);
  if (!reached(book.initial, moves).has(state)) return [];
  const byLink = new Map(
    moves
      .flatMap((move) => move.waitsFor)
      .map((one) => [one.relationId, one] as const),
  );
  return [...byLink.values()].filter(
    ({ relationId }) =>
      !reached(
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
  /** The same to a person who may not read those lines and their bills. */
  restHidden:
    'A part of an agreed price is not billed yet. You may not see which.',
  /** Before the yes to a move that goes on with something issued. */
  stays: (bills: readonly string[] | null, linked = false): string => {
    const which =
      bills === null
        ? 'an issued bill'
        : listed(
            bills.length > 4
              ? [...bills.slice(0, 3), `${String(bills.length - 3)} more`]
              : bills,
          );
    const many = bills !== null && bills.length > 1;
    return `${which.charAt(0).toUpperCase()}${which.slice(1)} ${many ? 'stand' : 'stands'} on ${linked ? 'records that link to this one' : 'this record or on what belongs to it'}, and ${many ? 'stay' : 'stays'} billed.`;
  },
  restAsk: 'Why will this never be billed?',
  restWithheld: (move: string): string =>
    `“${move}” cannot go ahead: a part of an agreed price is not billed, and you may not see which. Ask someone who may read these lines and their bills. Nothing was changed.`,
  /** To a press that did not show it: a board, a step, the assistant. */
  restRefused: (move: string, lines: readonly UnbilledRest[]): string =>
    `“${move}” cannot go ahead yet. ${BILLED_STANDS.rest(lines)} Bill the rest, or press “${move}” on the page of this record and say there why it will never be billed. Nothing was changed.`,
  restMoved: (move: string, lines: readonly UnbilledRest[]): string =>
    `What is not billed changed since you looked. ${BILLED_STANDS.rest(lines)} Press “${move}” again. Nothing was changed.`,
  /** `bills`: "issued bill B-0004", or null for whoever may not open it.
   * `credits`: the application takes back a line of such a bill. A credit that
   * names no line lets nothing go, so only that one is advised. */
  refused: (
    move: string,
    /** It stands, or it is the last work behind another record's bill. */
    why: 'stands' | { readonly behind: string; readonly work: string },
    bills: readonly string[] | null,
    credits: boolean,
  ): string => {
    const which = bills === null ? 'an issued bill' : listed(bills);
    const many = bills !== null && bills.length > 1;
    const undo =
      bills === null
        ? `ask someone who may open bills to void it${credits ? ', or to credit each of its lines in full' : ''}`
        : `void ${many ? 'them' : 'it'}${credits ? `, or credit each of ${many ? 'their' : 'its'} lines in full` : ''}`;
    const said =
      why === 'stands'
        ? `${which} ${many ? 'stand' : 'stands'} on this record or on what belongs to it. To go on, ${undo} first.`
        : `the ${why.behind} it was made for is billed, on ${which}, and nothing else stands behind that bill. Make the new ${why.work} for it first, then do this; or ${undo} first.`;
    return `“${move}” cannot go ahead: ${said} Nothing was changed.`;
  },
  busy: (move: string) =>
    `“${move}” cannot go ahead just now: somebody else is working on something that belongs to this record. Try again. Nothing was changed.`,
  /** The bill button of a record whose work was all cancelled. */
  noWork: (subject: string, work: string) =>
    `${subject} is not billed: every ${work} record it was started for is cancelled. Make a new one first, or take ${subject} back.`,
  /** The other bill buttons beside an agreed price. Nothing in a design tells
   * extra work from the work it covers, so the way to bill an extra is said.
   * `billed`: a part of that price is on an issued bill, so it stays. */
  agreed: (
    subject: string,
    line: string,
    button: string,
    billed: boolean,
  ): string =>
    `${subject} has an agreed price (${line}), which covers its work, so nothing is billed beside it. To bill an extra, add it beside that price as a line of its own with its own price and press “${button}”. To bill the work itself instead, ${billed ? 'void the bills of the agreed price, then remove it' : 'remove the agreed price'}.`,
  /** Beside those words: what these buttons put on a draft before. */
  onDraft: (buttons: readonly string[]): string =>
    `What ${listed(buttons.map((one) => `“${one}”`))} drafted before is still on a draft bill. Press ${buttons.length > 1 ? 'them' : 'it'} to take it off.`,
  /** `records` and `bills` are null for whoever may not read them. */
  laterShares: (
    records: readonly string[] | null,
    bills: readonly string[] | null,
    credits: boolean,
    /** What waits for it: this bill's void, or that it is billed again. */
    waits = 'this one',
  ): string =>
    `A later part of ${records ? `the agreed price of ${listed(records)}` : 'the same agreed price'} is billed on ${bills ? listed(bills) : 'a bill you may not open'}. Parts are taken back last first: void ${bills && bills.length > 1 ? 'those' : 'that one'} before ${waits}${credits ? `, or credit ${bills && bills.length > 1 ? 'their' : 'its'} later parts in full (the way where each of two bills holds a later part of the other)` : ''}. Nothing was changed.`,
});
const listed = (names: readonly string[]) =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`;
