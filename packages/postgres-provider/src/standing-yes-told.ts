/** STANDING-YES-1: of documents that this reader was given already, the ones that a
 * program did by itself: what to call it where a person's name would stand, and
 * which of its figures and words this reader may have. */
import type { PoolClient } from 'pg';

import { sayFor, type PressSentence } from '../../runtime/src/press-notes.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import {
  registeredQueryFromPinnedView,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';
import { mayReadWholeList } from './record-labels.js';
import type { StandingYesTold } from './standing-yes-words.js';

type Reads = Pick<
  SemanticQueryGateway,
  'previewEligibility' | 'previewOwnRecordsOnly' | 'previewWithheldFields'
>;
/** What this person is kept from of a type, in a company; null: they do not read
 * the whole list of it, or nothing reads it. `of`: a type, or one read of it. */
async function withheldOf(
  reads: Reads,
  view: RequestRuntimeView,
  company: string | null,
  of: string,
): Promise<ReadonlySet<string> | null> {
  const query = of.includes(':query.')
    ? registeredQueryFromPinnedView(view, of)
    : pinnedRecordReadQuery(view, of);
  return company !== null &&
    query &&
    (await mayReadWholeList(reads, view, query, company))
    ? reads.previewWithheldFields(view, query.queryId, [company])
    : null;
}
/**
 * Whether this person may read every figure that a standing yes counts by: the
 * amount of a billed line, the quantity of a line of goods, a fee of the records
 * themselves. What names no type is nobody's to read. The sum of a day tells of
 * the other records too, so who sees some of them is not told it.
 */
export async function readsCounted(
  reads: Reads,
  view: RequestRuntimeView,
  company: string | null,
  {
    counted_field: field,
    counted_type: type,
  }: Pick<StandingYesTold, 'counted_field' | 'counted_type'>,
): Promise<boolean> {
  if (field === null || type === null) return false;
  const kept = await withheldOf(reads, view, company, type);
  return kept !== null && !kept.has(field);
}

/** What these acts said of their own work, by the document: the result that is
 * kept with each, as a person's press keeps it. */
export async function resultsOf(
  client: PoolClient,
  { environmentId, tenantId }: RequestRuntimeView,
  documents: readonly string[],
): Promise<ReadonlyMap<string, ImmutableJsonValue>> {
  if (!documents.length) return new Map();
  const { rows } = await client.query<{
    document: string;
    result: ImmutableJsonValue;
  }>(
    `SELECT change_document_id::text AS document, mutation_result AS result FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id)=($1,$2) AND change_document_id=ANY($3::uuid[]) AND mutation_result ? 'notes'`,
    [tenantId, environmentId, documents],
  );
  return new Map(rows.map(({ document, result }) => [document, result]));
}
/**
 * The same as this person may read it. An act of a program says with the rights of
 * its owner, so more is asked here than of whoever pressed: a sentence is told whole
 * only to who reads all of every type it is about, and one that does not say what it
 * is about is not told.
 */
export async function notesFor(
  reads: Reads,
  view: RequestRuntimeView,
  company: string | null,
  result: ImmutableJsonValue | undefined,
): Promise<readonly string[]> {
  const { notes, noteReads } = (result ?? {}) as {
    readonly notes?: readonly unknown[];
    readonly noteReads?: readonly Partial<PressSentence>[];
  };
  const sentences = (Array.isArray(notes) ? notes : []).flatMap((text, at) => {
    const { about, plain } = noteReads?.[at] ?? {};
    return typeof text === 'string' && plain !== undefined && about
      ? [{ text, plain, about }]
      : [];
  });
  const whole = new Set<string>();
  for (const type of new Set(sentences.flatMap(({ about }) => about)))
    if ((await withheldOf(reads, view, company, type))?.size === 0)
      whole.add(type);
  return sayFor(sentences, whole).map(({ text }) => text);
}
export async function doneByPrograms(
  client: PoolClient,
  documents: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const { rows } = await client.query<
    Pick<StandingYesTold, 'document_id' | 'program'>
  >('SELECT document_id, program FROM platform.standing_yes_told($1)', [
    documents,
  ]);
  return new Map(
    rows.map(({ document_id, program }) => [
      document_id,
      `the program “${program}”, by itself`,
    ]),
  );
}
