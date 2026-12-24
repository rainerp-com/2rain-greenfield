import type { PoolClient } from 'pg';

import { asRuntime } from './record-holds.js';

const quoted = (name: string) => `"${name.replace(/"/gu, '""')}"`;

interface Entity {
  readonly entityId: string;
  readonly physicalTableName: string;
  readonly recordIdentity: { readonly column: string };
}
interface Column {
  readonly physicalName: string;
}
/** The company of the series, or null for one of the whole tenant. */
type Company = { readonly column: string; readonly id: string } | null;

const tableOf = (entity: Entity) =>
  `north_star_module.${quoted(entity.physicalTableName)}`;
const SCOPE = `r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()`;
/** Live records of the series without a number; the company, if any, is $1. */
const bare = (column: Column, company: Company) => `${SCOPE}
          AND r.archived_at IS NULL
          AND (r.${quoted(column.physicalName)} IS NULL OR btrim(r.${quoted(column.physicalName)}) = '')${
            company === null ? '' : ` AND r.${company.column} = $1::uuid`
          }`;

/** How many live records of the series have no number. */
export async function bareCount(
  client: PoolClient,
  entity: Entity,
  column: Column,
  company: Company,
): Promise<number> {
  const { rows } = await client.query<{ n: string }>(
    `SELECT count(*)::text AS n FROM ${tableOf(entity)} AS r
      WHERE ${bare(column, company)}`,
    company === null ? [] : [company.id],
  );
  return Number(rows[0]!.n);
}

/**
 * NUMBER-OWN-1: gives every live record that has no number one, in the order
 * they were made, before the record being created gets its own; answers how
 * many. The caller holds the sequence's lock, so no other create can take one
 * of these numbers. Nothing typed is ever changed: a record counts as without
 * a number only when the field is empty.
 *
 * A record somebody is saving at this moment is passed over and not waited
 * for (that writer may be waiting for this lock); the next create numbers it.
 *
 * The table keeps no time of creation, so the order is that of each record's
 * first change document, which only the runtime login may read. One without
 * any comes last, by its ID.
 */
export async function numberEarlierRecords(
  client: PoolClient,
  entity: Entity,
  column: Column,
  company: Company,
  /** The number of the first (0), the second (1), ... */
  numberAt: (at: number) => string,
): Promise<number> {
  const table = tableOf(entity);
  const id = quoted(entity.recordIdentity.column);
  const target = quoted(column.physicalName);
  const { rows: found } = await client.query<{ id: string }>(
    `SELECT r.${id}::text AS id
         FROM ${table} AS r
        WHERE ${bare(column, company)}
        ORDER BY r.${id}
          FOR NO KEY UPDATE SKIP LOCKED`,
    company === null ? [] : [company.id],
  );
  if (found.length === 0) return 0;
  const { rows: ordered } = await asRuntime(client, () =>
    client.query<{ id: string }>(
      `SELECT asked.id
         FROM unnest($2::text[]) AS asked(id)
         LEFT JOIN LATERAL (
           SELECT min(d.recorded_at) AS made
             FROM platform.trust_business_change_documents d
            WHERE d.tenant_id = nullif(current_setting('north_star.tenant_id', true), '')::uuid
              AND d.environment_id = nullif(current_setting('north_star.environment_id', true), '')::uuid
              AND d.record_type = $1 AND d.record_id = asked.id
         ) first ON true
        ORDER BY first.made NULLS LAST, asked.id`,
      [entity.entityId, found.map((row) => row.id)],
    ),
  );
  const written = await client.query(
    `UPDATE ${table} AS r
        SET ${target} = given.number
       FROM unnest($1::uuid[], $2::text[]) AS given(id, number)
      WHERE ${SCOPE}
        AND r.${id} = given.id${
          company === null ? '' : ` AND r.${company.column} = $3::uuid`
        }`,
    [
      ordered.map((row) => row.id),
      ordered.map((_, at) => numberAt(at)),
      ...(company === null ? [] : [company.id]),
    ],
  );
  if (written.rowCount !== ordered.length)
    throw new Error('A record lost its place while it was being numbered.');
  return ordered.length;
}
