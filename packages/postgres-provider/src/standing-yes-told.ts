/** STANDING-YES-1: of documents that this reader was given already, the ones that a
 * program did by itself: what to call it where a person's name would stand, and
 * which of its figures and words this reader may have. */
import type { PoolClient } from 'pg';

import { readablePressNotes } from '../../runtime/src/press-notes.js';
import { pinnedRecordReadQuery } from '../../runtime/src/record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import { mayReadWholeList } from './record-labels.js';
import type { StandingYesTold } from './standing-yes-words.js';

type Reads = Pick<
  SemanticQueryGateway,
  'previewEligibility' | 'previewOwnRecordsOnly' | 'previewWithheldFields'
>;
/**
 * Whether this person may read the figure a standing yes counts by, where it
 * stands on another type than the record in hand: the amount of a billed line,
 * the quantity of a line of goods. What names no type is nobody's to read.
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
  const query = type === null ? undefined : pinnedRecordReadQuery(view, type);
  return (
    field !== null &&
    company !== null &&
    query !== undefined &&
    (await mayReadWholeList(reads, view, query, company)) &&
    !(await reads.previewWithheldFields(view, query.queryId, [company])).has(
      field,
    )
  );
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
export const notesFor = async (
  reads: Reads,
  view: RequestRuntimeView,
  company: string | null,
  result: ImmutableJsonValue | undefined,
): Promise<readonly string[]> => {
  const read = (await readablePressNotes(view, reads, company, result)) as
    { readonly notes?: unknown } | undefined;
  return Array.isArray(read?.notes) ? read.notes.map(String) : [];
};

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
