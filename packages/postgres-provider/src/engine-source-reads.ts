/**
 * ENGINE-SOURCES, the reading half: how the values an engine declares in
 * `packages/canonical-model/src/engine-sources.ts` come out of the database.
 *
 * An engine registers one reader under its declaration's `provider`. The block
 * that asks has already checked, for this person and this company, everything
 * the declaration rests on, and holds the one read-only snapshot that is passed
 * in. So a reader asks for no right, opens no transaction and writes nothing.
 *
 * It answers with a RELATION: a statement with its values, or rows it worked
 * out itself. Either way the block puts it into its own statement, so that
 * comparing, sorting, counting and adding up are done by the database, before a
 * page is cut. Values are bound, never written into the text.
 */
import type { Pool, PoolClient } from 'pg';

import type { EngineSourceDeclaration } from '../../canonical-model/src/engine-sources.js';
import type { OwnRecordsPlan } from '../../canonical-model/src/role-reads.js';
import type { StorageTargetPayloadV1 } from '../../compiler/src/storage.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';

export interface EngineReadAt {
  readonly client: PoolClient;
  readonly view: RequestRuntimeView;
  readonly storage: StorageTargetPayloadV1;
  readonly company: string;
  /** The company's own day, read once for the whole page; `YYYY-MM-DD`. */
  readonly today: string;
  /** What `speaksOf` asks for: the day, or the first and last day. */
  readonly day?: string;
  readonly period?: { readonly from: string; readonly to: string };
  /** The conditions that keep the person to their own records, by the query of
   * `rests` they come from; an empty list is every record. */
  readonly own: ReadonlyMap<string, readonly OwnRecordsPlan[]>;
  /** BOOKS-REPORT-1: the source as the running release holds it, with the
   * columns that are used; a block that keeps one gives it. */
  readonly declared?: EngineSourceDeclaration;
  /** The zone and the first hour of the company's day, to say on which day of
   * it a moment falls. */
  readonly calendar?: { readonly zone: string; readonly boundary: string };
  /** Which of the source's `asks` this reader asked for. */
  readonly asked?: ReadonlySet<string>;
  /** What the reader's own `prepare` answered for this very read. */
  readonly prepared?: unknown;
  /** Milliseconds this read may still take. */
  readonly remaining: () => number;
}

/** BOOKS-REPORT-1: the same, while the person's own reads can still be asked. */
export interface EnginePrepareAt extends Omit<EngineReadAt, 'client'> {
  readonly pool: Pool;
  readonly queries: SemanticQueryGateway;
}

/** Values by column ID, as the declared kind writes them; null is empty. */
export type EngineRow = Readonly<Record<string, string | null>>;

export type EngineRelation =
  /** `$1` and on are `values`. It yields `row_id` and one column a name of
   * `columns`, which says which declared column that is. */
  | {
      readonly kind: 'statement';
      readonly text: string;
      readonly values: readonly unknown[];
      readonly columns: Readonly<Record<string, string>>;
    }
  | {
      readonly kind: 'rows';
      readonly rows: readonly {
        /** The same for the same row in every read. */
        readonly rowId: string;
        readonly values: EngineRow;
      }[];
    }
  /** More than the declared limit. Nothing of it is told. */
  | { readonly kind: 'tooMany' }
  /** BOOKS-REPORT-1: the engine's own right, asked again in the database, says
   * no; or it keeps nothing here yet. Nothing of it is told. */
  | { readonly kind: 'hidden' }
  /** The engine says in its own words why it tells nothing. */
  | { readonly kind: 'refused'; readonly why: string };

export interface EngineSourceReader {
  readonly provider: string;
  /** BOOKS-REPORT-1: what a reader of its figures should know of the days, as
   * sentences: since when they are kept, up to when they are closed. */
  says?(at: EngineReadAt, sourceId: string): Promise<readonly string[]>;
  /** Each `rowId` is a record of the type. `recordIds` is given for a figure
   * that is known for shown records only; without it every record is meant. A
   * record without a row has no value. */
  figure?(
    at: EngineReadAt,
    figureId: string,
    recordIds?: readonly string[],
  ): Promise<EngineRelation>;
  /** `partIds`: the parts this person may read; the others are left out. */
  /** BOOKS-REPORT-1: for a source whose figures another read of this person
   * works out (what an item is worth, whose turn it is): it runs in the same
   * snapshot, before the statement does, and `source` finds its answer in
   * `prepared`. */
  prepare?(
    at: EnginePrepareAt,
    sourceId: string,
    partIds: readonly string[],
  ): Promise<unknown>;
  source?(
    at: EngineReadAt,
    sourceId: string,
    partIds: readonly string[],
  ): Promise<EngineRelation>;
}

const readers = new Map<string, EngineSourceReader>();

export function registerEngineSourceReader(reader: EngineSourceReader): void {
  const prior = readers.get(reader.provider);
  if (prior && prior !== reader)
    throw new Error(
      `Engine source reader ${reader.provider} is registered twice`,
    );
  readers.set(reader.provider, reader);
}

/** The reader of a declared provider: without one nothing can be told. */
export function engineSourceReader(provider: string): EngineSourceReader {
  const reader = readers.get(provider);
  if (!reader)
    throw new Error(`Engine source provider ${provider} has no reader`);
  return reader;
}
