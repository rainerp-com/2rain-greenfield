import type { CompiledTickAction } from '../../canonical-model/src/tick-actions.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from './request-runtime-view.js';

/**
 * TICK-ACT-1: what the runner of ticked rows and an engine say to each other.
 * The runner knows entries of the catalogue and no engine; an engine knows
 * records and no list, button or page.
 */

/** A ticked row, as the person read it. */
export interface TickedRow {
  /** The record type: a list over an engine's source holds several. */
  readonly entityId: string;
  readonly recordId: string;
  /** SOURCES-MORE-1: the row of an engine's source that was ticked. The act is on
   * it; the record is what it stands for. */
  readonly rowId?: string;
  /** BANK-MATCH-1: of a source whose rows are each by themselves (`eachRow`):
   * the record it stands for. `recordId` is then the row's own ID, because that
   * is what tells it from the others. */
  readonly stands?: string;
  readonly revision: number;
  /** Rows with the same turn go in the order they are given; once one of them is
   * not done, those after it wait. */
  readonly turn?: string;
  /** What was typed in this row, by field. */
  readonly answers: Readonly<Record<string, ImmutableJsonValue>>;
}
export interface TickAnswers {
  /** What was typed once, by field or by the name of an engine's question. */
  readonly once: Readonly<Record<string, ImmutableJsonValue>>;
}

/** One result: of one row, or of all rows with one value of a link. */
export interface TickResult {
  readonly recordIds: readonly string[];
  /** The record a link names, where rows were put together by one. */
  readonly of?: { readonly entityId: string; readonly recordId: string };
  /** What the engine's own review says of it, before the yes. */
  readonly summary: string;
  readonly columns: readonly string[];
  readonly rows: readonly (readonly string[])[];
  /** What else happens with it. */
  readonly said: readonly string[];
  /** What a person has to look at before the yes, as the act's own page says it;
   * the yes covers it, and nothing of it is said again once it is done. */
  readonly first?: readonly string[];
  /** The warnings that `summary` says as well: whoever acts without a reader stops. */
  readonly warned?: readonly string[];
  readonly money?: { readonly currency: string; readonly amount: string };
  /** What each row adds to `money`, by record. */
  readonly parts?: Readonly<Record<string, string>>;
  readonly made?: { readonly entityId: string; readonly recordId: string };
  /** What an engine told in parts of its own, each with its own columns. */
  readonly tables?: readonly {
    readonly title?: string;
    readonly columns: readonly string[];
    readonly rows: readonly (readonly string[])[];
  }[];
  /** Files the person should open before the yes. */
  readonly files?: readonly TickFile[];
  /** One digest of everything an engine read, also what no page shows. */
  readonly read?: string;
}
/** A file of a record, on a page that shows its files. */
export interface TickFile {
  readonly label: string;
  readonly surfaceId: string;
  readonly company: string;
  readonly recordId: string;
  readonly linkId: string;
  readonly versionId: string;
}

/** Something an engine must know that the design does not ask for. */
export interface TickQuestion {
  readonly name: string;
  readonly label: string;
  readonly kind: 'date' | 'choice';
  /** A date starts as the company's own day. */
  readonly start?: 'today';
  readonly choices?: readonly {
    readonly value: string;
    readonly label: string;
  }[];
}

/** What a row starts with where an engine asks. */
export interface TickStart {
  /** By the engine's own name of a question. */
  readonly starts: Readonly<Record<string, string>>;
  /** What may be chosen here, by question. */
  readonly choices?: Readonly<
    Record<string, readonly { readonly id: string; readonly label: string }[]>
  >;
  /** Questions that make no sense for this row: they are not asked. */
  readonly hides?: readonly string[];
  /** What a person has to know to answer. */
  readonly facts?: readonly string[];
}

export interface TickRun {
  readonly view: RequestRuntimeView;
  readonly company: string | null;
  readonly action: CompiledTickAction;
  /** Of the form: every key a step writes under comes from it. */
  readonly key: string;
  readonly rows: readonly TickedRow[];
  readonly answers: TickAnswers;
}

/** The record a row stands for: what its rights and its version are of. */
export const standsForRow = ({
  recordId,
  stands,
}: Pick<TickedRow, 'recordId' | 'stands'>): string => stands ?? recordId;

/** What a row of this record type runs, or undefined where the action has
 * nothing for it. */
export const operationOf = (
  { on }: Pick<CompiledTickAction, 'on'>,
  entityId: string,
): string | undefined =>
  on.find((one) => one.entityId === entityId)?.operationId;

/** The part of an engine's half (`step-engines.ts` of the provider package) that
 * puts ticked rows together. It is found by the entry's kind, as all of it is. */
export interface TickedHalf {
  /** Every operation a press starts for a row of this record type, or null when
   * this release cannot. */
  operationIds(
    view: RequestRuntimeView,
    action: CompiledTickAction,
    entityId: string,
  ): Promise<readonly string[] | null>;
  /** Asked with the review, always. */
  questions?(action: CompiledTickAction): readonly TickQuestion[];
  /** Asked only where `run` was refused for want of it. */
  questionOf?(run: TickRun, error: unknown): Promise<TickQuestion | null>;
  /**
   * What an earlier press of this very form made of these rows, or null. Each
   * result is known by itself (its company, link value and currency), never by
   * its place among the others: a second press may find other rows still open.
   */
  before(
    run: Omit<TickRun, 'answers'>,
    standing: (keys: readonly string[]) => Promise<ReadonlySet<string>>,
  ): Promise<readonly NonNullable<TickResult['made']>[] | null>;
  /** Everything, inside the one transaction of its caller, or an error. */
  run(run: TickRun, prepared: unknown): Promise<readonly TickResult[]>;
  /** What `run` needs and reads beside the transaction, before it opens; what it
   * goes by is compared again under the locks of `run`. */
  prepare?(run: TickRun): Promise<unknown>;
  /** What each row starts with, or why nothing can be done with it. */
  starts?(
    run: Pick<TickRun, 'view' | 'company' | 'action'>,
    rows: readonly Pick<TickedRow, 'entityId' | 'recordId'>[],
  ): Promise<ReadonlyMap<string, TickStart | TickRefusal>>;
  /** Whether this person may press it at all, where that is not all operations
   * of `operationIds` together; `mine` then says on which rows. */
  may?(run: Pick<TickRun, 'view' | 'company' | 'action'>): Promise<boolean>;
  /** The rows this person may do it on, where that hangs on more than the
   * operations of `operationIds` together. */
  mine?(
    run: Pick<TickRun, 'view' | 'company' | 'action'>,
    rows: readonly Pick<TickedRow, 'entityId' | 'recordId'>[],
  ): Promise<ReadonlySet<string>>;
}

/** SCAN-1: a paper of the ticked rows, and where it opens. */
export interface TickPaper {
  readonly label: string;
  /** How many of the rows are on it. */
  readonly count: number;
  readonly href: string;
}
/** SCAN-1: the half of an engine whose act only opens papers of the ticked rows
 * (`TickedRows.opens`). It writes nothing, so nobody is asked for a yes. */
export interface TickedPapers {
  /** What a ticked row stands for is called, where the row has no name of its
   * own; null for what this person may not open. */
  called?(
    run: Pick<TickRun, 'view' | 'company'>,
    row: Pick<TickedRow, 'entityId' | 'recordId'>,
  ): Promise<string | null>;
  /** Whether this person may open such a paper of rows of this type. */
  may(
    run: Pick<TickRun, 'view' | 'company'>,
    entityId: string,
  ): Promise<boolean>;
  open(run: Pick<TickRun, 'view' | 'company' | 'rows'>): Promise<{
    readonly papers: readonly TickPaper[];
    /** Rows that are on none of them, each with why. */
    readonly left: readonly {
      readonly recordId: string;
      readonly why: TickRefusal;
    }[];
  }>;
}

/** Rows that are no longer as they were read. Nothing was done. */
export class TickRowsLeft extends Error {
  override readonly name = 'TickRowsLeft';
  constructor(readonly recordIds: readonly string[]) {
    super('a ticked row is no longer as it was read');
  }
}
/** What an engine worked out before its transaction no longer holds under its
 * locks: it is read again, and nothing was done. */
export class TickFiguresChanged extends Error {
  override readonly name = 'TickFiguresChanged';
}
/** Refused, and at which row or for which linked record. */
export class TickStopped extends Error {
  override readonly name = 'TickStopped';
  constructor(
    readonly at:
      | { readonly recordId: string }
      | { readonly of: NonNullable<TickResult['of']> },
    override readonly cause: unknown,
  ) {
    super('a ticked row was refused');
  }
}
/** Refused, in the words a person reads. */
export class TickRefusal extends Error {
  override readonly name = 'TickRefusal';
  constructor(readonly sentence: string) {
    super(sentence);
  }
}
