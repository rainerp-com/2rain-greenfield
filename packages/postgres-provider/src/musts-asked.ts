/**
 * CHANGE-MUST: what a new record is asked for though its column may be empty,
 * asked of the rows an engine wrote by itself. Whoever writes a record the
 * ordinary way is asked before the insert (`insertRecord`); an engine that has
 * an insert of its own names its records to `recordCreations` right after it,
 * and there its rows are looked at, in the same transaction. A type without
 * such a must costs nothing: the caller asks only where the design has one.
 */
import type { PoolClient } from 'pg';

import type { StorageAsked } from '../../compiler/src/storage.js';
import { quotedIdentifier } from './record-table.js';

export class UnaskedMustError extends Error {
  readonly code = 'MODULE_REQUIRED_FIELD_EMPTIED';
  constructor(
    message: string,
    readonly subjectId: string,
  ) {
    super(message);
  }
}

/** Nothing in it: empty, or a text of blanks alone. */
export const lacksSql = (column: string): string =>
  `(${column} IS NULL OR ${column}::text !~ '[^[:space:]]')`;

export async function refuseUnasked(
  client: Pick<PoolClient, 'query'>,
  entity: {
    readonly physicalTableName: string;
    readonly legalEntity?: unknown;
    readonly recordIdentity?: { readonly column: string };
    readonly asksNew?: readonly StorageAsked[];
  },
  recordIds: readonly string[],
  company: string,
): Promise<void> {
  const asked = entity.asksNew ?? [];
  if (!asked.length || !recordIds.length) return;
  const { rows } = await client.query<{ lacks: string[] }>(
    `SELECT ARRAY_REMOVE(ARRAY[${asked
      .map(
        ({ physicalName }, at) =>
          `CASE WHEN bool_or(${lacksSql(quotedIdentifier(physicalName))}) THEN '${String(at)}' END`,
      )
      .join(', ')}], NULL) AS lacks
       FROM north_star_module.${quotedIdentifier(entity.physicalTableName)}
      WHERE tenant_id = north_star_internal.trusted_tenant_id()
        AND environment_id = north_star_internal.trusted_environment_id()
        AND ${quotedIdentifier(entity.recordIdentity?.column ?? 'record_id')} = ANY($1::uuid[])
        ${entity.legalEntity ? 'AND legal_entity_id=$2' : ''}`,
    entity.legalEntity ? [recordIds, company] : [recordIds],
  );
  const first = rows[0]?.lacks[0];
  if (first === undefined) return;
  const { id, of = id } = asked[Number(first)]!;
  throw new UnaskedMustError(
    `“${await labelOf(client, of)}” must be filled in on a new record, and this leaves it empty. Make the record by hand, or let it be empty.`,
    of,
  );
}

/** What people call it in the live design; read only for a refusal. */
async function labelOf(
  client: Pick<PoolClient, 'query'>,
  id: string,
): Promise<string> {
  const { rows } = await client.query<{ said: string | null }>(
    `SELECT north_star_internal.must_label($1) AS said`,
    [id],
  );
  // A link has no name of its own in the design: the words of its ID.
  return (
    rows[0]?.said ?? id.slice(id.lastIndexOf('.') + 1).replaceAll('_', ' ')
  );
}
