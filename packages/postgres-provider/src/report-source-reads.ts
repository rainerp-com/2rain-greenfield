/**
 * BOOKS-REPORT-1: how a report reads what an engine lists. An engine registers
 * one read for each of its sources; the runner of reports asks this register
 * and names no engine. Every read asks the engine's own right for the person,
 * in the one company, before it answers.
 */
import type { Pool } from 'pg';

import type { EngineSource } from '../../canonical-model/src/source-report.js';
import type { SourceRow } from '../../canonical-model/src/source-report-read.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';

export interface SourceContext {
  readonly pool: Pool;
  readonly view: RequestRuntimeView;
  readonly company: string;
  /** The source as the running release holds it, with its answers. */
  readonly source: EngineSource;
  readonly queries: Pick<
    SemanticQueryGateway,
    'invoke' | 'previewEligibility' | 'previewOwnRecordsOnly'
  >;
  /** More rows than this are a refusal, never a part shown as all. */
  readonly most: number;
}
export interface SourceAsk {
  /** The days of a movement, both counted; absent for what is there now. */
  readonly from?: string;
  readonly through?: string;
  /** Where it stood at the end of this day. */
  readonly at?: string;
  /** The columns the report uses: a source leaves out what costs a read. */
  readonly wanted: ReadonlySet<string>;
  /** Whole bundles that hold a row with one of these answers. A source may
   * read more than that; it never reads less. */
  readonly touching?: {
    readonly columnId: string;
    readonly values: readonly string[];
  };
}
export type SourceAnswer =
  | { readonly kind: 'rows'; readonly rows: readonly SourceRow[] }
  /** `narrow`: more than may be read at once. `hidden`: not this person's. */
  | { readonly kind: 'narrow' | 'hidden' };
export interface SourceDays {
  /** Today, in the company's own calendar. */
  readonly today: string;
  /** What the reader should know of the days, in words. */
  readonly said: readonly string[];
}
export interface SourceRead {
  readonly sourceId: string;
  /** Null for whoever may not read it here, and where there is nothing. */
  days(context: SourceContext): Promise<SourceDays | null>;
  read(context: SourceContext, ask: SourceAsk): Promise<SourceAnswer>;
}

const reads = new Map<string, SourceRead>();
export function registerSourceRead(read: SourceRead): void {
  const prior = reads.get(read.sourceId);
  if (prior && prior !== read)
    throw new Error(`Source ${read.sourceId} is read in two ways`);
  reads.set(read.sourceId, read);
}
export const sourceReadOf = (sourceId: string): SourceRead | undefined =>
  reads.get(sourceId);
