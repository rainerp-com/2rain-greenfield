import type { PoolClient } from 'pg';

import type { MergeEntity } from './record-merge-state.js';

/**
 * MERGE-RECORDS-1, slice 2: live records of one type, and of one company when
 * the type belongs to companies, whose code is the same but for capitals,
 * spaces and punctuation. A type without a code compares its title. Only ids
 * leave here: what a person sees is read as that person.
 */
export const ALIKE_GROUPS = 10;
export const ALIKE_EACH = 5;

const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';

export async function readAlikeGroups(
  client: PoolClient,
  entity: MergeEntity,
  fieldId: string,
  recordId: string,
): Promise<readonly (readonly string[])[]> {
  const code = entity.columns.find((c) => c.canonicalFieldId === fieldId);
  if (!code) return [];
  const id = quoted(entity.recordIdentity.column);
  const company = entity.legalEntity
    ? quoted(entity.legalEntity.column) + '::text'
    : 'NULL::text';
  // The records of the asking record's company only: another one's are not its
  // duplicates, and the person may not work there.
  const { rows } = await client.query<{ ids: string[] }>(
    `WITH live AS (
       SELECT ${id}::text AS id, ${company} AS company,
              regexp_replace(lower(${quoted(code.physicalName)}::text),'[[:space:][:punct:]]+','','g') AS stripped
         FROM north_star_module.${quoted(entity.physicalTableName)}
        WHERE ${quoted(entity.archive.archivedAtColumn)} IS NULL)
     SELECT (array_agg(id ORDER BY id<>$1, id))[1:${String(ALIKE_EACH)}] AS ids
       FROM live
      WHERE stripped<>''
        AND company IS NOT DISTINCT FROM (SELECT company FROM live WHERE id=$1)
      GROUP BY stripped HAVING count(*)>1
      ORDER BY bool_or(id=$1) DESC, stripped LIMIT ${String(ALIKE_GROUPS)}`,
    [recordId],
  );
  return rows.map((row) => row.ids);
}
