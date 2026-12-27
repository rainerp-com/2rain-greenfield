/**
 * ENGINE-SOURCES, the reading half: how the values an engine declares in
 * `packages/canonical-model/src/engine-sources.ts` come out of the database.
 *
 * An engine registers one reader under its declaration's `provider`. The block
 * that asks has already checked, for this person and in each company, everything
 * the declaration rests on, and holds the one read-only snapshot that is passed
 * in. So a reader asks for no right, opens no transaction and writes nothing.
 * Only a source that says `judged` leaves out rows itself, and one that says
 * `rows: 'mine'` keeps to `person`.
 *
 * It answers with a RELATION: a statement with its values, or rows it worked
 * out itself. Either way the block puts it into its own statement, so that
 * comparing, sorting, counting and adding up are done by the database, before a
 * page is cut. Values are bound, never written into the text.
 */
import type { Pool, PoolClient } from 'pg';

import type {
  EngineOnly,
  EngineSourceDeclaration,
} from '../../canonical-model/src/engine-sources.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type { CompanyDay } from './condition-sql.js';

export interface EngineReadAt {
  readonly client: PoolClient;
  readonly view: RequestRuntimeView;
  readonly storage: StorageTargetPayloadV1;
  /** One, or several where the source takes several, each with its own day; all
   * the days are of one instant. */
  readonly companies: readonly CompanyDay[];
  /** What `speaksOf` asks for: the day, or the first and last day. */
  readonly day?: string;
  readonly period?: { readonly from: string; readonly to: string };
  /** Who asks, from the signed-in session: the sign-in, and the record it is
   * linked to, if any. */
  readonly person: {
    readonly principalId: string;
    readonly recordId: string | null;
  };
  /** The conditions that keep the person to their own records, by the query of
   * `rests` they come from; an empty list is every record. */
  readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
  /** The name fields of `rests` that are kept from the person. */
  readonly hidden: ReadonlySet<string>;
  /** BOOKS-REPORT-1: what the person answered to the source's `asks`. */
  readonly answers?: Readonly<Record<string, string>>;
  /** BOOKS-REPORT-1: the source as the running release holds it, with the
   * columns that are asked for: a figure that is kept is not worked out. */
  readonly declared?: EngineSourceDeclaration;
  /** Milliseconds this read may still take. */
  readonly remaining: () => number;
}

/** What an engine may use when no snapshot is open. */
export interface EngineShownAt {
  readonly view: RequestRuntimeView;
  readonly company: string;
  readonly pool: Pool;
  readonly queryGateway: SemanticQueryGateway;
}
export interface EnginePrepareAsk
  extends
    EngineShownAt,
    Pick<
      EngineReadAt,
      'own' | 'hidden' | 'remaining' | 'day' | 'period' | 'declared'
    > {
  readonly sourceId: string;
  readonly partIds: readonly string[];
  readonly only?: EngineOnly;
  /** What the person answered to the questions a source asks, if it has any. */
  readonly answers?: Readonly<Record<string, string>>;
}

/** Values by column ID, as the declared kind writes them; null is empty. A
 * record is its type's ID, a space and its own ID: a source may stand for
 * records of several types. */
export type EngineRow = Readonly<Record<string, string | null>>;

/** BOOKS-REPORT-1: what a reader of the rows should know of them, as sentences:
 * since when they are kept, up to when they are closed, what is not on it. */
interface Said {
  readonly said?: readonly string[];
}

export type EngineRelation =
  /** `$1` and on are `values`. It yields `row_id` as text, `company` as text
   * where several were asked for, `version` as text where rows have one, and one
   * column for each name of `columns`, which says which declared column it is. */
  | (Said & {
      readonly kind: 'statement';
      readonly text: string;
      /** Steps (CTEs, without the word WITH) that `text` reads. An engine that
       * gives them apart works them out once, however often a block reads its
       * rows. No name of a step begins with `list_`. */
      readonly steps?: string;
      readonly values: readonly unknown[];
      readonly columns: Readonly<Record<string, string>>;
      readonly versioned?: true;
      /** It has the column `company`: always, where several were asked for. */
      readonly byCompany?: true;
    })
  | (Said & {
      readonly kind: 'rows';
      readonly rows: readonly {
        /** The same for the same row in every read. */
        readonly rowId: string;
        readonly company?: string;
        readonly version?: string;
        readonly values: EngineRow;
      }[];
    })
  /** More than the declared limit. Nothing of it is told. */
  | { readonly kind: 'tooMany' }
  /** BOOKS-REPORT-1: nothing of it is told: the engine keeps nothing here yet,
   * or its own gate says no; with `why`, in the engine's own words. */
  | { readonly kind: 'refused'; readonly why?: string };

export interface EngineSourceReader {
  readonly provider: string;
  /** Each `rowId` is a record of the type; one without a row has no value.
   * `recordIds`: these alone, the same answer the whole read gives for them. */
  figure?(
    at: EngineReadAt,
    figureId: string,
    recordIds?: readonly string[],
  ): Promise<EngineRelation>;
  /** A figure that is known for shown records only: its values and those beside
   * it, for these records. It is asked after the page's snapshot is closed, and
   * reads as this person; a record it says nothing of has no value. */
  shownFigure?(
    at: EngineShownAt,
    figureId: string,
    records: readonly {
      readonly recordId: string;
      readonly revision: number;
    }[],
  ): Promise<ReadonlyMap<string, EngineRow>>;
  /** Whether this person may have a figure that says `judged`. It is asked
   * without recording a denial, and tells nothing of any record. */
  mayFigure?(at: EngineShownAt, figureId: string): Promise<boolean>;
  /** `partIds`: the parts this person may read; the others are left out.
   * `only`: these rows, or the rows with these values of a column the source
   * can be narrowed by. */
  source?(
    at: EngineReadAt,
    sourceId: string,
    partIds: readonly string[],
    only?: EngineOnly,
  ): Promise<EngineRelation>;
  /**
   * Instead of `source`, for an engine that needs a step of its own first: its
   * rows, worked out BEFORE the block opens its snapshot and while nobody holds
   * a connection; the block then joins them. It is asked once for the same
   * question within one page. Null: this source has no such step.
   */
  prepare?(ask: EnginePrepareAsk): Promise<EngineRelation> | null;
  /** The columns that are known for one page only, for the rows of a page. It
   * is asked after the snapshot is closed, and reads as this person. */
  shown?(
    at: EngineShownAt,
    sourceId: string,
    rows: readonly { readonly rowId: string; readonly values: EngineRow }[],
  ): Promise<ReadonlyMap<string, EngineRow>>;
}

const readers = new Map<string, EngineSourceReader>();
const HALVES = [
  'figure',
  'shownFigure',
  'mayFigure',
  'source',
  'prepare',
  'shown',
] as const;

/** One registration for each provider and half; the halves may be registered
 * apart, and none can take the place of another. */
export function registerEngineSourceReader(reader: EngineSourceReader): void {
  const prior = readers.get(reader.provider);
  if (prior === reader) return;
  const halves = (one: EngineSourceReader) =>
    HALVES.filter((half) => one[half]);
  if (
    prior &&
    (halves(reader).length === 0 ||
      halves(prior).length === 0 ||
      halves(reader).some((half) => prior[half]))
  )
    throw new Error(
      `Engine source reader ${reader.provider} is registered twice`,
    );
  readers.set(reader.provider, prior ? { ...prior, ...reader } : reader);
}

/** The reader of a declared provider: without one nothing can be told. */
export function engineSourceReader(provider: string): EngineSourceReader {
  const reader = readers.get(provider);
  if (!reader)
    throw new Error(`Engine source provider ${provider} has no reader`);
  return reader;
}
