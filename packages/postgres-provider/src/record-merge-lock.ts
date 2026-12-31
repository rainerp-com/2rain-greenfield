import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { readMergedRecords, standingMerges } from './record-merge-state.js';
import { WHOLE_ID_ANY_CASE } from '../../canonical-model/src/record-id.js';

/**
 * MERGE-RECORDS-1, review round 1 (6): the one lock on which a merge and
 * every writer that stores another record's id as text meet. A declared link
 * needs none: its writer holds the target row FOR SHARE. The built-in
 * documents keep a customer, a supplier or an item as text, so two people
 * could otherwise both commit: one an order for the record, one its merge.
 *
 * The writer takes the lock shared, on each id it stores, and then asks
 * whether that record was merged away; the merge takes it alone, on the
 * duplicate, before it reads what names it. Whoever comes second sees what
 * the first one committed (READ COMMITTED: each statement reads anew).
 */
const KEY =
  "hashtextextended('northstar.record.merge:' || north_star_internal.trusted_tenant_id()::text || ':' || north_star_internal.trusted_environment_id()::text || ':' || named.id, 0)";

/** The record ids among values about to be stored, in one order. */
export function namedRecordIds(values: Iterable<unknown>): readonly string[] {
  const ids = new Set<string>();
  for (const value of values)
    if (typeof value === 'string' && WHOLE_ID_ANY_CASE.test(value))
      ids.add(value.toLowerCase());
  return [...ids].sort();
}

/** The merge's side; released when its transaction ends. */
export async function lockForMerge(client: PoolClient, recordId: string) {
  await client.query(
    `SELECT pg_advisory_xact_lock(${KEY}) FROM (SELECT $1::text AS id) named`,
    [recordId.toLowerCase()],
  );
}

/**
 * The writer's side: the first of `ids` that is merged away, or null when
 * none is. Held to the end of the writer's transaction. `asLogin` runs a read
 * as the runtime login, which alone reads the archive documents.
 */
export async function holdNamedRecords(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  ids: readonly string[],
  asLogin: <T>(read: () => Promise<T>) => Promise<T>,
): Promise<string | null> {
  if (!ids.length) return null;
  await client.query(
    `SELECT pg_advisory_xact_lock_shared(${KEY})
       FROM (SELECT id FROM unnest($1::text[]) id ORDER BY id) named`,
    [ids],
  );
  return mergedAway(client, storage, ids, asLogin);
}

/** The first of `ids` that stands merged into another record, or null. */
export async function mergedAway(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  ids: readonly string[],
  asLogin: <T>(read: () => Promise<T>) => Promise<T>,
): Promise<string | null> {
  const documents = await asLogin(() => readMergedRecords(client, ids));
  for (const document of documents) {
    const entity = storage.entities.find(
      (e) => e.entityId === document.recordType,
    );
    if (!entity) continue;
    const [merged] = await standingMerges(client, entity, [document]);
    if (merged) return merged.source;
  }
  return null;
}
