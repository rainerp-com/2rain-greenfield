import { AsyncLocalStorage } from 'node:async_hooks';
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';

/**
 * MERGE-RECORDS-1 (docs/design-notes/MERGE-RECORDS.md): "merged into" is a
 * change of the duplicate's own archive, kept in the immutable change document
 * that archive writes. A record is merged while it is archived at the very
 * revision such a document names: restoring it takes the merge back.
 */
export const MERGED_INTO = 'mergedInto';
/** The stock posting of the same transaction, when stock moved with it. */
export const MERGED_STOCK = 'mergedStock';

/** On a posting that carried returned goods on from a part merged away: the
 * return it followed. Its document names the part at its archived revision. */
export const MERGED_CARRY = 'mergedCarry';

export type MergeEntity = StorageTargetPayloadV1['entities'][number];

/**
 * The one confirmed merge a request carries into the archive operation. Only
 * the merge service sets it, around the operation gateway's own call, so the
 * archive keeps its permission, its confirmation and its audit; `prepare` runs
 * inside the archive's transaction, before it locks or writes anything.
 */
export interface ActiveMerge {
  readonly entityId: string;
  readonly recordId: string;
  readonly into: string;
  readonly stockTransactionId: string | null;
  readonly prepare: (
    client: PoolClient,
    storage: StorageTargetPayloadV1,
  ) => Promise<void>;
  /** Set by the archive once `prepare` has passed in its transaction. */
  checked: boolean;
}

const active = new AsyncLocalStorage<ActiveMerge>();

export const runMerge = <T>(merge: ActiveMerge, run: () => Promise<T>) =>
  active.run(merge, run);

export function activeMerge(
  entityId: string,
  recordId: string,
): ActiveMerge | undefined {
  const merge = active.getStore();
  return merge?.entityId === entityId &&
    merge.recordId.toLowerCase() === recordId.toLowerCase()
    ? merge
    : undefined;
}

export interface MergeDocument {
  readonly source: string;
  readonly revision: string;
  readonly target: string;
  readonly stockTransactionId: string | null;
  readonly by: string;
  readonly at: string;
}

/**
 * Every archive of this type that named a target, as the runtime login (the
 * module role cannot read the trust tables). `mergedInto` is the literal the
 * partial index of migration 0237 is built on.
 */
export async function readMergeDocuments(
  client: PoolClient,
  entityId: string,
  recordId: string | null = null,
): Promise<readonly MergeDocument[]> {
  const { rows } = await client.query<MergeDocument>(
    `SELECT d.record_id AS source, d.revision::text AS revision,
            merged.target, merged.stock AS "stockTransactionId",
            d.execution_principal_id::text AS by, d.recorded_at::text AS at
       FROM platform.trust_business_change_documents d
       CROSS JOIN LATERAL (
         SELECT max(c#>>'{newState,value}') FILTER (WHERE c->>'fieldId'='mergedInto') AS target,
                max(c#>>'{newState,value}') FILTER (WHERE c->>'fieldId'='mergedStock') AS stock
           FROM jsonb_array_elements(d.changes) c) merged
      WHERE d.changes @> '[{"fieldId":"mergedInto"}]'::jsonb
        AND d.record_type=$1 AND ($2::text IS NULL OR d.record_id=$2)`,
    [entityId, recordId],
  );
  return rows;
}

/** The same documents for some records of any type, as the runtime login. */
export async function readMergedRecords(
  client: PoolClient,
  recordIds: readonly string[],
): Promise<readonly (MergeDocument & { readonly recordType: string })[]> {
  const { rows } = await client.query<MergeDocument & { recordType: string }>(
    `SELECT d.record_type AS "recordType", d.record_id AS source,
            d.revision::text AS revision, '' AS target,
            NULL AS "stockTransactionId", '' AS by, '' AS at
       FROM platform.trust_business_change_documents d
      WHERE d.changes @> '[{"fieldId":"mergedInto"}]'::jsonb
        AND d.record_id=ANY($1::text[])`,
    [recordIds],
  );
  return rows;
}

const quoted = (name: string) => `"${name.replace(/"/gu, '""')}"`;

/** The documents whose record is still archived at that revision, module role. */
export async function standingMerges(
  client: PoolClient,
  entity: MergeEntity,
  documents: readonly MergeDocument[],
): Promise<readonly MergeDocument[]> {
  if (!documents.length) return [];
  const { rows } = await client.query<{ source: string; revision: string }>(
    `SELECT r.${quoted(entity.recordIdentity.column)}::text AS source,
            r.${quoted(entity.optimisticRevision.column)}::text AS revision
       FROM north_star_module.${quoted(entity.physicalTableName)} r
      WHERE r.${quoted(entity.recordIdentity.column)}=ANY($1::uuid[])
        AND r.${quoted(entity.archive.archivedAtColumn)} IS NOT NULL`,
    [[...new Set(documents.map((d) => d.source))]],
  );
  const standing = new Map(rows.map((r) => [r.source, r.revision]));
  return documents.filter((d) => standing.get(d.source) === d.revision);
}

/** Where each merged record leads, following A into B into C. */
export function finalTargets(
  merges: readonly MergeDocument[],
): ReadonlyMap<string, string> {
  const next = new Map(merges.map((m) => [m.source, m.target]));
  return new Map(
    [...next.keys()].map((source) => {
      const seen = new Set([source]);
      let target = next.get(source)!;
      while (next.has(target) && !seen.has(target)) {
        seen.add(target);
        target = next.get(target)!;
      }
      return [source, target];
    }),
  );
}

/** Where each of `ids` that is merged away leads. Called as the runtime login,
 * which alone reads the archive documents; `asModule` reads the records. */
export async function mergedInto(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entityId: string,
  ids: readonly string[],
  asModule: <T>(read: () => Promise<T>) => Promise<T>,
): Promise<ReadonlyMap<string, string>> {
  const entity = storage.entities.find((e) => e.entityId === entityId);
  if (!entity || !(await readMergedRecords(client, ids)).length)
    return new Map();
  const documents = await readMergeDocuments(client, entityId);
  const targets = finalTargets(
    await asModule(() => standingMerges(client, entity, documents)),
  );
  return new Map([...targets].filter(([source]) => ids.includes(source)));
}

/** Did goods that came back under this record go on to the one it was merged
 * into? Read as the runtime login; the record is archived at `revision`. */
export async function carriedOn(
  client: PoolClient,
  entityId: string,
  recordId: string,
  revision: string,
): Promise<boolean> {
  const { rowCount } = await client.query(
    `SELECT 1 FROM platform.trust_business_change_documents d
      WHERE (d.record_type,d.record_id,d.revision)=($1,$2,$3)
        AND d.changes @> $4::jsonb LIMIT 1`,
    [entityId, recordId, revision, JSON.stringify([{ fieldId: MERGED_CARRY }])],
  );
  return !!rowCount;
}
