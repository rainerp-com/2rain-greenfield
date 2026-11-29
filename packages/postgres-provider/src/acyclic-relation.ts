import { MAXIMUM_RELATION_DEPTH } from '@north-star/canonical-model';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { PoolClient } from 'pg';

type Entity = StorageTargetPayloadV1['entities'][number];

function ident(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/u.test(value))
    throw new Error('Invalid storage identifier');
  return '"' + value + '"';
}

export async function lockRelationGraphs(
  client: PoolClient,
  scope: { tenantId: string; environmentId: string },
  relationIds: readonly string[],
) {
  const isolation = await client.query<{ transaction_isolation: string }>(
    'SHOW transaction_isolation',
  );
  if (isolation.rows[0]?.transaction_isolation !== 'read committed')
    throw new Error('A relation move requires read committed isolation');
  for (const id of [...new Set(relationIds)].sort()) {
    const key = JSON.stringify([
      'acyclicRelation',
      scope.tenantId.toLowerCase(),
      scope.environmentId.toLowerCase(),
      id,
    ]);
    await client.query(
      'SELECT pg_advisory_xact_lock(hashtextextended($1, 0))',
      [key],
    );
  }
}

/** Hold the complete directory stable, including concurrent inserts and reactivations. */
export async function activeWriteCompanies(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
) {
  const masters = storage.entities.filter((e) => e.legalEntityMaster);
  const directory = masters[0];
  if (masters.length !== 1 || !directory?.legalEntityMaster)
    throw new Error('Shared writes require an active company directory');
  const master = directory.legalEntityMaster;
  const table = 'north_star_module.' + ident(directory.physicalTableName);
  await client.query('LOCK TABLE ' + table + ' IN SHARE MODE');
  const result = await client.query<{ id: string }>(
    `SELECT ${ident(directory.recordIdentity.column)} AS id FROM ${table}
      WHERE tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id()
        AND ${ident(directory.archive.archivedAtColumn)} IS NULL AND ${ident(master.fieldColumns.status)} = $1
      ORDER BY id`,
    [master.activeStatusValue],
  );
  return result.rows.map((r) => r.id);
}

export function graphColumns(
  storage: StorageTargetPayloadV1,
  entity: Entity,
  relationId: string,
) {
  const relation = storage.relations.find((r) => r.relationId === relationId);
  if (
    !relation ||
    relation.sourceEntityId !== entity.entityId ||
    relation.targetEntityId !== entity.entityId ||
    relation.ownership !== 'reference' ||
    !relation.relationColumn.nullable ||
    entity.legalEntity
  )
    throw new Error(
      'A movable relation must be an optional shared self-reference',
    );
  return {
    table: 'north_star_module.' + ident(entity.physicalTableName),
    id: ident(entity.recordIdentity.column),
    edge: ident(relation.relationColumn.physicalName),
    archived: ident(entity.archive.archivedAtColumn),
    revision: ident(entity.optimisticRevision.column),
  };
}

type GraphColumns = ReturnType<typeof graphColumns>;

/** A terminal NULL proves the complete, live chain was visited within the bound. */
export async function completeAncestorChain(
  client: PoolClient,
  columns: GraphColumns,
  child: string,
  target: string | null,
) {
  if (target === null) return true;
  const { table, id, edge, archived } = columns;
  const result = await client.query<{ complete: boolean }>(
    `WITH RECURSIVE chain(next, visited) AS (
      SELECT $2::uuid, ARRAY[$1::uuid]
      UNION ALL
      SELECT node.${edge}, chain.visited || node.${id}
        FROM chain JOIN ${table} node ON node.${id} = chain.next
       WHERE node.tenant_id = north_star_internal.trusted_tenant_id() AND node.environment_id = north_star_internal.trusted_environment_id()
         AND node.${archived} IS NULL AND NOT node.${id} = ANY(chain.visited) AND cardinality(chain.visited) < $3
    ), descendants(id, visited) AS (
      SELECT $1::uuid, ARRAY[$1::uuid]
      UNION ALL
      SELECT node.${id}, d.visited || node.${id}
        FROM descendants d JOIN ${table} node ON node.${edge} = d.id
       WHERE node.tenant_id = north_star_internal.trusted_tenant_id() AND node.environment_id = north_star_internal.trusted_environment_id()
         AND NOT node.${id} = ANY(d.visited) AND cardinality(d.visited) <= $3
    ) SELECT EXISTS(SELECT FROM chain WHERE next IS NULL AND
        cardinality(visited) - 1 + (SELECT max(cardinality(visited)) FROM descendants) <= $3) AS complete`,
    [child, target, MAXIMUM_RELATION_DEPTH],
  );
  return result.rows[0]?.complete === true;
}

export async function currentEdge(
  client: PoolClient,
  columns: GraphColumns,
  recordId: string,
) {
  const { id, edge, table } = columns;
  const result = await client.query<{ parent: string | null }>(
    `SELECT ${edge} AS parent FROM ${table}
    WHERE tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id() AND ${id} = $1`,
    [recordId],
  );
  return result.rows[0]?.parent ?? null;
}

export async function writeEdge(
  client: PoolClient,
  columns: GraphColumns,
  recordId: string,
  expectedRevision: number | null,
  target: string | null,
) {
  const { id, edge, revision, archived, table } = columns;
  return (
    await client.query(
      `UPDATE ${table} SET ${edge}=$1, ${revision}=${revision}+1
      WHERE tenant_id = north_star_internal.trusted_tenant_id() AND environment_id = north_star_internal.trusted_environment_id()
        AND ${id}=$2 AND ${revision}=$3 AND ${archived} IS NULL`,
      [target, recordId, expectedRevision],
    )
  ).rowCount;
}

/** The bounded walk detects a repeated or truncated edge separately from the
 * unique member set used to aggregate facts. Archived contributors withhold. */
export function subtreeMembershipSql(
  columns: GraphColumns,
  rootParameter: string,
): string {
  const { table, id, edge, archived } = columns;
  const scoped = (alias: string) =>
    `${alias}.tenant_id = north_star_internal.trusted_tenant_id() AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;
  return `WITH RECURSIVE walk(id, visited, archived, invalid) AS (
    SELECT n.${id}, ARRAY[n.${id}], n.${archived} IS NOT NULL, false FROM ${table} n WHERE ${scoped('n')} AND n.${id} = ${rootParameter}::uuid
    UNION
    SELECT c.${id}, w.visited || c.${id}, c.${archived} IS NOT NULL,
           c.${id} = ANY(w.visited) OR cardinality(w.visited) >= ${String(MAXIMUM_RELATION_DEPTH)}
      FROM walk w JOIN ${table} c ON c.${edge} = w.id WHERE ${scoped('c')} AND NOT w.invalid
  ), members AS (SELECT DISTINCT id, archived FROM walk),
     complete AS (SELECT count(*) > 0 AND NOT bool_or(invalid) AS valid FROM walk)`;
}
