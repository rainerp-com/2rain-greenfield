/**
 * BULK-1: the lines of records, as one digest for each record: which there are
 * and the revision of each. The lines of a document change while its own
 * revision stays, so whoever gave a yes to a document compares this too.
 *
 * It knows no type: a line table is one the release calls `parentScopedChild`
 * of the record's type, and what belongs to a line counts with it. A line that
 * was put aside counts by its revision like any other. It tells nothing of a
 * line, only whether something about them changed.
 */
import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';

const quoted = (name: string) => `"${name.replaceAll('"', '""')}"`;
const mine = (alias: string) =>
  `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
          AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;
const entityOf = (storage: StorageTargetPayloadV1, entityId: string) => {
  const entity = storage.entities.find((one) => one.entityId === entityId);
  if (!entity) throw new Error('The release stores no such record type');
  return entity;
};
const lineTablesOf = (storage: StorageTargetPayloadV1, entityId: string) =>
  storage.relations
    .filter(
      ({ ownership, targetEntityId, sourceEntityId }) =>
        ownership === 'parentScopedChild' &&
        targetEntityId === entityId &&
        sourceEntityId !== entityId,
    )
    .sort((a, b) => (a.relationId < b.relationId ? -1 : 1));

export const hasLines = (
  storage: StorageTargetPayloadV1,
  entityId: string,
): boolean => lineTablesOf(storage, entityId).length > 0;

/**
 * Nobody adds, changes or takes off a line of this record until the transaction
 * ends: whoever writes one takes its record FOR SHARE first, which waits for
 * this (`move-approval.ts`, lock protocol X4). As the role of the modules.
 */
export async function holdItsLines(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entityId: string,
  recordId: string,
): Promise<void> {
  const entity = entityOf(storage, entityId);
  await client.query(
    `SELECT 1 FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE ${mine('r')} AND r.${quoted(entity.recordIdentity.column)} = $1
        FOR NO KEY UPDATE`,
    [recordId],
  );
}

/** One digest for each of these records. As the role of the modules. */
export async function linesSeen(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entityId: string,
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const found = new Map(recordIds.map((id) => [id, [] as string[]]));
  /** `above`: which record each parent belongs to. */
  const walk = async (
    parentId: string,
    above: ReadonlyMap<string, string>,
    through: ReadonlySet<string>,
  ): Promise<void> => {
    if (above.size === 0) return;
    for (const { relationId, sourceEntityId, relationColumn } of lineTablesOf(
      storage,
      parentId,
    )) {
      if (through.has(relationId)) continue;
      const line = entityOf(storage, sourceEntityId);
      const id = quoted(line.recordIdentity.column);
      const parent = quoted(relationColumn.physicalName);
      const { rows } = await client.query<{
        id: string;
        parent: string;
        revision: string;
      }>(
        `SELECT l.${id}::text AS id, l.${parent}::text AS parent,
                l.${quoted(line.optimisticRevision.column)}::text AS revision
           FROM north_star_module.${quoted(line.physicalTableName)} AS l
          WHERE ${mine('l')} AND l.${parent} = ANY($1::uuid[])
          ORDER BY l.${id}`,
        [[...above.keys()]],
      );
      const below = new Map<string, string>();
      for (const row of rows) {
        const record = above.get(row.parent)!;
        below.set(row.id, record);
        found
          .get(record)!
          .push(`${relationId} ${row.parent} ${row.id} ${row.revision}`);
      }
      await walk(sourceEntityId, below, new Set([...through, relationId]));
    }
  };
  await walk(entityId, new Map(recordIds.map((id) => [id, id])), new Set());
  return new Map(
    [...found].map(([id, lines]) => [
      id,
      createHash('sha256').update(JSON.stringify(lines)).digest('hex'),
    ]),
  );
}

/**
 * A day or a moment of these records, as a number to put them in order by; one
 * that has none is not in the answer. As the role of the modules, whoever asks:
 * it is for the order in which a job does them, and is told to nobody.
 */
export async function momentsOf(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entityId: string,
  fieldId: string,
  recordIds: readonly string[],
): Promise<ReadonlyMap<string, number>> {
  const entity = entityOf(storage, entityId);
  const column = entity.columns.find(
    ({ canonicalFieldId }) => canonicalFieldId === fieldId,
  );
  if (!column) throw new Error('The record type stores no such field');
  const id = quoted(entity.recordIdentity.column);
  const at = quoted(column.physicalName);
  const { rows } = await client.query<{ id: string; at: number }>(
    `SELECT r.${id}::text AS id, extract(epoch FROM r.${at})::float8 AS at
       FROM north_star_module.${quoted(entity.physicalTableName)} AS r
      WHERE ${mine('r')} AND r.${id} = ANY($1::uuid[]) AND r.${at} IS NOT NULL`,
    [recordIds],
  );
  return new Map(rows.map((row) => [row.id, row.at]));
}
