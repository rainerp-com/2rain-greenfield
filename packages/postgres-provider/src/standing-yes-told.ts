/** STANDING-YES-1: of documents that this reader was given already, the ones that a
 * program did by itself, with what to call it where a person's name would stand. */
import type { PoolClient } from 'pg';

import type { StandingYesTold } from './standing-yes-words.js';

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
