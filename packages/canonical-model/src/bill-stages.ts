/**
 * BILL-LINES-STAGE-1: in which stages a record is billed by a button that
 * bills its lines or its clocked time. The owner chooses them (the button's
 * `gateStateIds`). A design that says nothing bills in every stage but a
 * cancelled one: a stage no action leaves, which the owner marked as one that
 * ends the work without finishing it, or one that only cancelling actions lead
 * to (`isCalledOff`). Read from marks only, never from a name:
 * the stage has the meaning Blocked, or every action into it is marked as
 * cancelling the record. An end with neither mark cannot be told from a
 * finished one and is billed as before.
 */
export interface StageMove {
  readonly from: string;
  readonly to: string;
  readonly cancels: boolean;
}

export function isCancelledEnd(
  state: string,
  moves: readonly StageMove[],
  blocked: boolean,
): boolean {
  const real = moves.filter((move) => move.from !== move.to);
  if (real.some((move) => move.from === state)) return false;
  const into = real.filter((move) => move.to === state);
  return blocked || (into.length > 0 && into.every((move) => move.cancels));
}

/** BILLED-STANDS-1: a cancelled end, or a stage that only cancelling actions
 * lead to, also where a record may be brought back from there. The first stage
 * is none of the latter: every new record stands there, and an action that
 * cancels a record by taking it back makes it a new one again. `first`:
 * undefined where it is not known (a page); then a stage that leads on needs
 * the mark Blocked as well. */
export function isCalledOff(
  state: string,
  moves: readonly StageMove[],
  blocked: boolean,
  first: string | undefined,
): boolean {
  const into = moves.filter(
    (move) => move.from !== move.to && move.to === state,
  );
  return (
    isCancelledEnd(state, moves, blocked) ||
    (state !== first &&
      (first !== undefined || blocked) &&
      into.length > 0 &&
      into.every((move) => move.cancels))
  );
}

type Json = Record<string, unknown>;
const rows = (value: unknown): Json[] =>
  Array.isArray(value) ? (value as Json[]) : [];
const targetOf = (value: unknown) =>
  String((value as Json | undefined)?.targetId ?? '');

/** The meaning the owner gave a stage, as the record's lists carry it. */
export function hasStageMeaning(
  surfaces: unknown,
  state: string,
  meaning: 'blocked' | 'success' | 'inProgress',
): boolean {
  return rows(surfaces).some((surface) =>
    rows((surface.list as Json | undefined)?.columns).some((column) =>
      rows(column.statusRoles).some(
        (entry) => entry.value === state && entry.role === meaning,
      ),
    ),
  );
}

export interface BillStage {
  readonly id: string;
  readonly label: string;
  /** Not billed by a button that names no stages. */
  readonly cancelled: boolean;
  /** Counted as cancelled because its meaning is Blocked. */
  readonly blockedEnd: boolean;
  /** An end nobody marked: billed, because it cannot be told. */
  readonly unmarkedEnd: boolean;
}

/** The stages of a record type in the lifecycle's order; none without one. */
export function billStagesOf(
  definition: unknown,
  entityId: string,
  /** `isCancelledEnd` where compile refuses: a change that was accepted before
   * a record could come back from "Cancelled" still gives its bytes. */
  is: typeof isCancelledEnd | typeof isCalledOff = isCalledOff,
): readonly BillStage[] {
  const { stateMachines, surfaces } = (definition ?? {}) as Json;
  const machine = rows(stateMachines).find(
    (m) => m.lifecycle !== 'retired' && targetOf(m.entity) === entityId,
  );
  const moves = rows(machine?.transitions).map((t) => ({
    from: targetOf(t.fromState),
    to: targetOf(t.toState),
    cancels: t.meaning === 'cancels',
  }));
  return rows(machine?.states).map((state) => {
    const id = String(state.stateId);
    const blocked = hasStageMeaning(surfaces, id, 'blocked');
    const cancelled = is(id, moves, blocked, targetOf(machine?.initialState));
    return {
      id,
      label: String(state.label ?? id),
      cancelled,
      blockedEnd: blocked && isCancelledEnd(id, moves, blocked),
      unmarkedEnd:
        !cancelled &&
        !moves.some((move) => move.from === id && move.to !== id) &&
        !hasStageMeaning(surfaces, id, 'success'),
    };
  });
}

interface BillButton {
  readonly gateStateIds?: readonly string[] | undefined;
  readonly target: unknown;
}
/** The stages a button names itself; undefined when its design says nothing. */
export function chosenBillStages(
  button: BillButton,
): readonly string[] | undefined {
  const { lines } = button.target as {
    readonly lines?: {
      readonly kind?: string;
      readonly approvedStateIds?: readonly string[];
    };
  };
  const approved =
    lines?.kind === 'time' && lines.approvedStateIds?.length
      ? lines.approvedStateIds
      : undefined;
  const gate = button.gateStateIds?.length ? button.gateStateIds : undefined;
  return gate && approved
    ? gate.filter((state) => approved.includes(state))
    : (gate ?? approved);
}

export const listOr = (names: readonly string[]): string =>
  names.length < 2
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} or ${names.at(-1)!}`;

/** LINES-FOLLOW-1: the lines no bill takes, and what they wait for. */
export const chooseItems = (lines: readonly string[]): string =>
  `${lines.join(' and ')}: choose ${lines.length === 1 ? 'its item' : 'their items'} first, no bill takes ${lines.length === 1 ? 'it' : 'them'} before.`;

/** What a button has not drafted yet, as one person may read it. */
export type UnbilledLines =
  | { readonly status: 'none' }
  | {
      readonly status: 'open';
      /** Null: nothing but lines that cannot be billed yet. */
      readonly amount: string | null;
      /** LINES-FOLLOW-1: lines no bill takes before their item is chosen. */
      readonly unchosen?: readonly string[];
      /** STAGE-BILLS-1: what of that amount waits, and for what, line by line. */
      readonly waits?: readonly string[];
      /** LAST-RULES-1: how much it is is not this person's to read. */
      readonly kept?: true;
      /** What there is to say of what suppliers billed for it. */
      readonly says?: readonly string[];
    }
  | { readonly status: 'withheld' };

/**
 * A live draft that holds lines of one record under a limit of its own: the
 * stages it was stored with, in which alone it can be issued. `shown` is what
 * one person may read of it: its number (none yet: null) and this record's
 * part before tax, or `withheld`.
 */
export interface LimitedDraft {
  readonly states: readonly string[];
  readonly shown:
    { readonly number: string | null; readonly amount: string } | 'withheld';
}

/** What one record put on a draft, as stored: by which button, held to what. */
export interface DraftSource {
  readonly entityId: string;
  readonly recordId: string;
  readonly stage: string | null;
  readonly parts: readonly {
    /** The live button whose lines these are; null when there is none. */
    readonly operationId: string | null;
    /** The stages it can be issued in; null for every stage. */
    readonly states: readonly string[] | null;
    /**
     * Asked only once Issue was refused: a line of these was changed or taken
     * off, or its source changed, since it was drafted.
     */
    readonly changed: boolean;
  }[];
}

/** What stands on a draft: per record, and what nobody but a person typed. */
export interface DraftContent {
  readonly records: readonly DraftSource[];
  /** A live line no button put there: it stays when every other one goes. */
  readonly typed: boolean;
  /** Its customer or currency is not the one its lines were drafted for. */
  readonly readdressed: boolean;
}
