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

export interface TickRun {
  readonly view: RequestRuntimeView;
  readonly company: string | null;
  readonly action: CompiledTickAction;
  /** Of the form: every key a step writes under comes from it. */
  readonly key: string;
  readonly rows: readonly TickedRow[];
  readonly answers: TickAnswers;
}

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
  run(run: TickRun): Promise<readonly TickResult[]>;
}

/** Rows that are no longer as they were read. Nothing was done. */
export class TickRowsLeft extends Error {
  override readonly name = 'TickRowsLeft';
  constructor(readonly recordIds: readonly string[]) {
    super('a ticked row is no longer as it was read');
  }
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
