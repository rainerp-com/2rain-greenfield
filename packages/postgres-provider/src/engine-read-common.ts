/**
 * SMART-LIST-1: what every read of an engine needs, whether its rows are a list
 * or its figures stand beside records.
 */
import type { PoolClient } from 'pg';

import type { EngineReadAt } from './engine-source-reads.js';

/** Why a list over an engine shows nothing, for the page to say in words. */
export class SourceListRefusal extends Error {
  override readonly name = 'SourceListRefusal';
  constructor(
    readonly code:
      'SOURCE_LIST_TOO_MANY' | 'SOURCE_LIST_CHANGED' | 'SOURCE_LIST_REFUSED',
    /** Of `SOURCE_LIST_REFUSED`: why, in the engine's own words. */
    readonly why?: string,
  ) {
    super(code);
  }
}

/** What stands where a record's name is kept from the person: never an empty
 * name, which would say that it has none. */
export const NAME_KEPT = 'not shown to you';

/** Who asks, from the session of this very transaction. */
export async function personOf(
  client: PoolClient,
): Promise<EngineReadAt['person']> {
  const { rows } = await client.query<{
    principal: string | null;
    record: string | null;
  }>(
    `SELECT nullif(current_setting('north_star.principal_id',true),'') AS principal,
            (SELECT record_id::text FROM north_star_internal.staff_linked_record_read()) AS record`,
  );
  return {
    principalId: rows[0]?.principal ?? '',
    recordId: rows[0]?.record ?? null,
  };
}
