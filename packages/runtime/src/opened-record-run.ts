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
import { ruleReadSentence } from './refusal-sentences.js';
import { createHash } from 'node:crypto';

import type { ExchangeRecord } from '../../canonical-model/src/exchange-asks-schema.js';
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
  /** One is open already (SERVICE-DUE-1): that one is named, none is made. */
  readonly already?: string;
  /** This step brought nothing back, so it opens nothing. */
  readonly nothing?: true;
  /** EXCHANGE-ASKS-1: this exchange undoes the last one: the record that one
   * was written down as is called off, and none is made. */
  readonly undo?: ExchangeUndone & { readonly operationId: string };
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

/** EXCHANGE-ASKS-1: an exchange that is written down as a record of its own,
 * and what that takes from the press itself. */
export interface ExchangeWritten {
  readonly record: ExchangeRecord;
  /** The one that goes out. */
  readonly replacementId: string;
  /** When it happened, where the person stated it; null: now. */
  readonly effectiveAt: string | null;
  readonly reason: string | null;
}
export interface ExchangeUndone {
  readonly recordId: string;
  readonly revision: number;
}

/** What the page reads of an exchange that asks; IDs alone. */
export interface ExchangeAsksPreview {
  /** The two are of different kinds, or one has none (null). */
  readonly otherKind?: {
    readonly entityId: string;
    readonly first: string | null;
    readonly other: string | null;
  };
  /** The type one record of is written. */
  readonly makes?: string;
  readonly undoes?: {
    readonly entityId: string;
    readonly undoOperationId: string;
    readonly recordId: string;
  };
}

/** What was read, in the step's own transaction, before the step was made. */
export interface OpeningBefore {
  /** The links over which the record of the step has another one. */
  readonly had: readonly string[];
  /** By link, the record it stood for then: the step may let that one go, and
   * the link alone would name the one signed for. An exchange is asked later. */
  readonly stands: Readonly<Record<string, string>>;
  /** What an exchange brings back; null when nothing was handed over yet. */
  readonly returned?: string | null;
  /** EXCHANGE-ASKS-1: the record this exchange calls off. */
  readonly undo?: ExchangeUndone;
}

/** MADE-UNIT-1: the record a finish made of its piece, as it stands. */
export interface MadePiece {
  readonly entityId: string;
  readonly recordId: string;
  readonly revision: number;
  /** Its own type's archive, by which it goes with the goods. */
  readonly archive: string;
  /** Its type and title, as this person may read them. */
  readonly words: string;
}

/** NUMBERS-MANY-1: one line of a finish, and what its record is known by. */
export interface PieceLine {
  readonly key: string;
  /** Absent for a finish of one line. */
  readonly lineId?: string;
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
  /** The keys of the follow-ups several steps of one press would open, sorted:
   * two presses over the same ones never hold a part each. */
  lockKeys(
    requests: readonly {
      readonly view: RequestRuntimeView;
      readonly context: TrustedRequestContext;
      readonly definition: RegisteredOperationDefinition;
      readonly recordId: string;
      readonly bookingId: string | null;
    }[],
  ): Promise<void>;
  before(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredOperationDefinition;
    readonly recordId: string;
    readonly bookingId: string | null;
    readonly bookingRevision: unknown;
    readonly exchange?: ExchangeWritten | undefined;
  }): Promise<OpeningBefore>;
  /** The new record has from now on what the record of the step had. */
  takeOver(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredOperationDefinition;
    readonly opens: OpenedRecordDefinition;
    readonly recordId: string;
    readonly openedId: string;
    /** `openedId` was open before this step (SERVICE-DUE-1). */
    readonly already?: true;
    readonly before: OpeningBefore;
  }): Promise<void>;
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
    readonly before: OpeningBefore;
    readonly exchange?: ExchangeWritten | undefined;
    /** NUMBERS-MANY-1: the line of a finish of several this record is of. */
    readonly lineId?: string | undefined;
  }): Promise<OpenedRecordPlan>;
  /** MADE-UNIT-1, before the yes to a finish: whether its pieces get a record
   * each, the type's label and the create it is made by; and one key for each
   * line, from which its record's ID follows. */
  pieceAhead(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredOperationDefinition;
    readonly opens: OpenedRecordDefinition;
    readonly recordId: string;
  }): Promise<{
    readonly label: string;
    readonly made: boolean;
    readonly create: string;
    readonly lines: readonly PieceLine[];
  }>;
  /** The records that finish made which this step takes out of stock again;
   * refused in words while something stands on one. None for any other step. */
  pieces(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly definition: RegisteredOperationDefinition;
    readonly recordId: string;
    readonly company: string;
  }): Promise<readonly MadePiece[]>;
  /** EXCHANGE-ASKS-1: what each record links to by this link, and its type. */
  linked(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly relationId: string;
    readonly recordIds: readonly string[];
  }): Promise<{
    readonly entityId: string;
    readonly linked: Readonly<Record<string, string | null>>;
  }>;
  /** CLOCKS-1: the day that the person's clock on a job, started in this very
   * transaction, still needs; null where one runs or was there already. */
  dayWanted(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly nameFieldId: string;
    readonly entityId: string;
  }): Promise<{
    readonly withJob: string;
    readonly company: string;
    /** What the day's record type is called. */
    readonly label: string;
    readonly name: string;
  } | null>;
  /** CLOCKS-1: the company of the record that named work belongs to, and the
   * next line number where it is a line; null when there is no such record.
   * `done`: this very press made the work already, and it is not made again. */
  namedWork(request: {
    readonly view: RequestRuntimeView;
    readonly context: TrustedRequestContext;
    readonly entityId: string;
    readonly relationId: string;
    readonly parentId: string;
    readonly createOperationId: string;
    readonly createKey: string;
  }): Promise<{
    readonly done: boolean;
    readonly label: string;
    readonly company: string;
    readonly number: Readonly<Record<string, string>>;
  } | null>;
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
  const step = catalog.find(
    (op) => op.opens && operationIds.includes(op.operationId),
  );
  const opens = step?.opens;
  if (!opens) return null;
  const { booking: booked } = step as {
    readonly booking?: { readonly operation: string };
  };
  const exchange = booked?.operation === 'swap';
  // MADE-UNIT-1: a finished piece; only one with a number of its own.
  const piece = finishesPiece(step);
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
  const alone = piece ? ' and its goods stay out of stock' : '';
  return `${exchange ? 'For the one that comes back, if it was handed over, the' : piece ? 'For an item followed by unit, the' : 'The'} same confirmation also opens one ${label(opens.entityId)} record${opens.lines ? ', with its lines' : ''}. If it cannot be opened, nothing is recorded${alone}.${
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

/** One first move that could not be made: what its review said of the record
 * it links to, and the label of the step there. */
export interface TriedFirstMove {
  readonly operationId: string;
  /** An outcome of the linked step's review, or `notNamed`: no yes named it. */
  readonly outcome: string;
  readonly linked?: string | undefined;
  /** The person may not make the move itself. */
  readonly denied?: true;
}

/**
 * Why none of the listed first moves could be made, one true sentence for each
 * kind of reason. The nearest one is said: what stops a move whose linked
 * record is where it starts, and the stage only when every move fails by it.
 */
export function firstMoveRefusal(
  label: string,
  tried: readonly TriedFirstMove[],
): string {
  const steps = (outcome: string) =>
    [
      ...new Set(
        tried
          .filter((one) => one.outcome === outcome)
          .map(({ linked }) => (linked ? `“${linked}”` : 'its linked step')),
      ),
    ].join(' or ');
  const has = (outcome: string) => tried.some((one) => one.outcome === outcome);
  if (has('notNamed'))
    return "Its first move also moves a linked record, which a person confirms on the record's page.";
  if (has('permission'))
    return `You need permission for ${steps('permission')} on the record it links to.`;
  if (has('needsApproval'))
    return `The record it links to needs an approval for ${steps('needsApproval')} first, and none covers it as it is now. Ask for that approval on that record, then do this again.`;
  if (has('unavailable'))
    return 'The record it links to cannot be found, or you may not see it.';
  if (has('linkEmpty'))
    return `Its first move also moves a linked record, and the new ${label} record has none.`;
  const other = tried.find((one) => one.outcome !== 'wrongState');
  if (tried.length && !other)
    return `The record it links to is in a stage none of the first moves of ${label} can start from.`;
  return other?.linked
    ? `Its first move also does “${other.linked}” on the record it links to, which is not possible there now. Open that record to see why.`
    : `None of the first moves of ${label} can be made now.`;
}

/** Refusals of a part that carry a sentence a person may read. */
export const WORDED: ReadonlySet<string> = new Set([
  'MODULE_TRANSITION_GUARD_REFUSED',
  // SMALL-CURES-1: why it stays as it is, where the engine says it in words.
  'MODULE_OPERATION_PRECONDITION_REFUSED',
  // LOOKUP-KEEP-1: a field that starts from another record; names no amount.
  'MODULE_STARTING_VALUE_REFUSED',
  // MUST-FILL-1: what filled a field with nothing; names labels only.
  'MODULE_REQUIRED_FIELD_EMPTIED',
  // SERVICE-DUE-1: a lower reading, in the meter's words.
  'MODULE_METER_READING_REFUSED',
  // PARTNER-CODES-1: names only the code that was written.
  'MODULE_PARTNER_CODE_TAKEN',
  // RECORD-TREE-1: names the tree and the kinds of place, no record.
  'MODULE_RECORD_TREE_REFUSED',
  'MODULE_POSTING_RULE_REFUSED',
  'MODULE_POSTED_VALUE_FROZEN',
  // APPROVED-AMOUNT-1: names the approver, and the figure only to who may read it.
  'MODULE_APPROVED_AMOUNT_KEPT',
  // BILLED-CHARGE-1: the record is on an invoice; says which, and the way out.
  'DOCGEN_LINE_INVOICED',
  'MODULE_NAMED_RECORD_MERGED',
  'MODULE_MERGE_STOCK_MOVED',
  'MODULE_COMPANY_NOT_SET_UP',
  'MODULE_DIRECT_ORDER_REFUSED',
  'ORDERED_FOR_EXTRA',
  'INVENTORY_STOCK_BOOKED',
  'LINE_STOCK_SLIP_WAITING',
  'LINE_STOCK_HOLD_REFUSED',
  'LINE_STOCK_DRAFT_REFUSED',
  // TAKEN-LINE-1: parts are out for the line; says how many and the way back.
  'LINE_STOCK_PARTS_OUT',
  // SETS-1: the parts of a set cannot be worked out; says which and why.
  'LINE_STOCK_SET_PARTS',
  // PARTS-BY-SECTION-1: the line names what belongs to another record.
  'LINE_COST_OTHER_RECORD',
  // LINES-FOLLOW-1: another person made the line; what stands in the way of an
  // item that is chosen later.
  'MODULE_NOT_OWN_LINE',
  'MODULE_LINK_SET_LINE',
  'MODULE_LINK_SET_STATE',
  'MODULE_LINK_SET_TARGET_UNAVAILABLE',
  'MODULE_RECORD_STILL_HELD',
  // HAS-NOW-1: the opened record would finish with something still out.
  'MODULE_RECORD_STILL_HAS',
  // JOB-RIGHT-1: it stays as it was agreed.
  'MODULE_RECORD_KEPT',
  // PARTS-2: the part that the record belongs to is not there, or is ending.
  'MODULE_PART_AWAY',
  // HIRE-RIGHT-1: a date that is a booking's, and what is booked.
  'MODULE_BOOKED_DATE_KEPT',
  'MODULE_ARCHIVE_BOOKED',
  // MADE-UNIT-1: what still stands on the piece.
  'MODULE_PIECE_STAYS',
  'MODULE_MOVE_BOOKINGS_OPEN',
  // APPROVE-BY-AMOUNT-1: nobody can approve it yet, or nobody has to.
  'MODULE_MOVE_APPROVAL_AMOUNT_UNKNOWN',
  'MODULE_MOVE_APPROVAL_ASKED_BY_GIVER',
  'MODULE_MOVE_APPROVAL_NOT_NEEDED',
  'MODULE_MOVE_APPROVAL_REASON_REQUIRED',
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
  part: 'add' | 'line' | 'move' | 'undo' | 'day',
  error: unknown,
  /** The label of the first move that was refused, when there is one. */
  move?: string,
): Error | null {
  if (!(error instanceof Error)) return null;
  const code = String((error as { code?: unknown }).code ?? '');
  const start = `${step} was not recorded, because it also ${part === 'day' ? `starts your day on a new ${label} record` : part === 'undo' ? `calls off the ${label} record of the last exchange` : `opens a ${label} record`} and that was refused.`;
  if (code === 'SEMANTIC_OPERATION_POLICY_DENIED')
    return openedRecordRefusal(
      `${start} You need permission to ${part === 'day' ? 'add one and to start the day' : part === 'undo' ? `press “${move ?? 'its action'}” on it` : part === 'move' ? `make its first move${move ? `, “${move}”` : ''}` : part === 'line' ? 'add its lines' : 'add one'}. Nothing was changed.`,
    );
  if (code === 'MODULE_LINKED_STEP_REFUSED')
    return openedRecordRefusal(
      ['stale', 'tryAgain'].includes(
        String((error as { reason?: unknown }).reason),
      )
        ? `${start} The record it moves changed meanwhile. Nothing was changed; try again.`
        : `${start} The record its first move also moves could not be moved. Nothing was changed.`,
    );
  if (
    !(WORDED.has(code) || ruleReadSentence(error)) ||
    !/[.!?]\)?$/u.test(error.message.trim())
  )
    return null;
  return openedRecordRefusal(
    `${start} ${error.message.trim().slice(0, 360)}${/Nothing was changed\.$/u.test(error.message.trim()) ? '' : ' Nothing was changed.'}`,
  );
}

/** NUMBERS-MANY-1: the lines of a finish as their records are known: the
 * document alone where it has one line, else the document and the line. */
export const pieceLines = (
  finishId: string,
  lineIds: readonly string[],
): readonly PieceLine[] =>
  lineIds.length < 2
    ? [{ key: finishId }]
    : lineIds.map((lineId) => ({ key: `${finishId}:${lineId}`, lineId }));

/** MADE-UNIT-1: a finished piece is put into stock by its document once, so its
 * record is found, and never made twice, by that document (and its line). */
export const pieceKey = (key: string, part: 'record' | 'create'): string =>
  openedRecordKey(key, part);

/** Puts finished goods into stock; its record is the piece it makes. */
export const finishesPiece = (operation: RegisteredOperationDefinition) =>
  postingOf(operation)?.gathers !== undefined;
/** Takes the goods of a finish out of stock again. */
export function undoesFinish(
  catalog: readonly RegisteredOperationDefinition[],
  operation: RegisteredOperationDefinition,
): boolean {
  const posting = postingOf(operation);
  if (posting?.effect !== 'sendBack') return false;
  const finish = catalog.find(
    (one) => one.operationId === posting.receiveOperation,
  );
  return finish !== undefined && finishesPiece(finish);
}
const postingOf = (operation: RegisteredOperationDefinition) =>
  (
    operation as {
      readonly documentPosting?: {
        readonly effect?: string;
        readonly gathers?: unknown;
        readonly receiveOperation?: string;
      };
    }
  ).documentPosting;

/** Before the yes to a finish: the record of its piece, or why there is none. */
export const pieceComes = (label: string, made: boolean, pieces = 1): string =>
  made && pieces > 1
    ? `The same confirmation makes ${String(pieces)} ${label} records, one of each piece, with its number. If that is not possible for one of them, nothing goes into stock.`
    : made
      ? `The same confirmation makes one ${label} record of this piece, with its number. If that is not possible, nothing goes into stock.`
      : `No ${label} record is made, because this item is not followed by unit.`;
/** Before the yes to an undo: what goes with the goods. */
export const pieceGoes = ({ words }: MadePiece): string =>
  `${words} was made of this piece and is archived with it.`;
export const pieceNotAllowed = (step: string, { words }: MadePiece): Error =>
  openedRecordRefusal(
    `${step} was not recorded, because it also archives ${words} and you have no permission for that. Nothing was changed.`,
  );

/** What the page is told: the record that was opened. */
export function withOpened(
  result: SemanticOperationResultEnvelope,
  opened: { readonly entityId: string; readonly recordId: string },
): SemanticOperationResultEnvelope {
  return Object.freeze({ ...result, opened: Object.freeze({ ...opened }) });
}

/** EXCHANGE-ASKS-1: the request of the record an exchange is written down as,
 * beside another record the same press may open; and that record's ID, by which
 * alone it is known again: never by its type, its links or its day. */
export const exchangeRecordKey = (pressKey: string): string =>
  openedRecordKey(pressKey, 'exchange');
export const exchangeRecordId = (pressKey: string): string =>
  openedRecordKey(exchangeRecordKey(pressKey), 'record');
