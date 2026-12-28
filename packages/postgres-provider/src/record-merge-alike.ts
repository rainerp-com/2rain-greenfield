import type { PoolClient } from 'pg';

import type { MergeEntity } from './record-merge-state.js';

/**
 * MERGE-RECORDS-1, slice 2: live records of one type, and of one company when
 * the type belongs to companies, whose code or whose name is the same but for
 * capitals, spaces, punctuation and, in a name, the words for a kind of
 * company at its end ("Acme" and "ACME Inc"). Punctuation between two digits
 * is a difference: 1.5 and 15 are two sizes. The caller names only fields the
 * asking person may read; only ids leave here.
 */
export const ALIKE_GROUPS = 10;
export const ALIKE_EACH = 5;
/** Groups read, so that those a person cannot open do not hide others. */
const ALIKE_READ = 40;
/** The list is a help, never a wait: past this it is left out. */
export const ALIKE_MILLISECONDS = 1_500;

const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';

/** The compared form of a stored text, in SQL. */
export const strippedSql = (text: string) =>
  `regexp_replace(regexp_replace(lower(${text}),'[[:space:]]+','','g'),'(?<![0-9])[[:punct:]]+|[[:punct:]]+(?![0-9])','','g')`;
const COMPANY_WORDS =
  'inc|incorporated|ltd|limited|llc|llp|lp|plc|corp|corporation|co|company|gmbh|ag|bv|nv|sa|sas|srl|sarl|pty|oy|ab|as|aps';
/** Without the words for a kind of company at the end, unless nothing else
 * is left. */
export const strippedNameSql = (text: string) =>
  `coalesce(nullif(${strippedSql(
    `regexp_replace(lower(${text}),'([[:space:],]+(${COMPANY_WORDS})[.]?)+[[:space:]]*$','')`,
  )},''),${strippedSql(text)})`;

interface AlikeFields {
  readonly code?: string | undefined;
  readonly title?: string | undefined;
}
/** The two texts a record is compared by, each in its compared form. */
function comparedKeys(entity: MergeEntity, fields: AlikeFields): string[] {
  const column = (fieldId: string | undefined) =>
    entity.columns.find((c) => c.canonicalFieldId === fieldId)?.physicalName;
  const code = column(fields.code);
  const title = column(fields.title);
  return [
    ...(code ? [`('code',${strippedSql(quoted(code) + '::text')})`] : []),
    ...(title ? [`('name',${strippedNameSql(quoted(title) + '::text')})`] : []),
  ];
}
/** Records read, so that those a person cannot open do not hide others. */
export const SAME_READ = 20;

/**
 * ROLE-SHARED-2: the live records whose code or name is the same, by the rule
 * of the groups below, as one that is about to be written: for the form of a
 * record that is not there yet, or that is given another name. A name the
 * record had already is not asked about again. Only ids leave here.
 */
export async function readSameName(
  client: PoolClient,
  entity: MergeEntity,
  fields: AlikeFields,
  typed: { readonly code: string | null; readonly title: string | null },
  recordId: string,
  company: string | null,
): Promise<
  readonly { readonly id: string; readonly kinds: readonly string[] }[]
> {
  const keys = comparedKeys(entity, fields);
  if (!keys.length || (entity.legalEntity && company === null)) return [];
  const id = quoted(entity.recordIdentity.column);
  await client.query("SELECT set_config('statement_timeout',$1,true)", [
    String(ALIKE_MILLISECONDS),
  ]);
  const { rows } = await client.query<{ id: string; kinds: string[] }>(
    `WITH asked(kind,stripped) AS (
       VALUES ('code',${strippedSql('$2::text')}),('name',${strippedNameSql('$3::text')})),
     live AS (
       SELECT ${id}::text AS id, k.kind, k.stripped
         FROM north_star_module.${quoted(entity.physicalTableName)}
        CROSS JOIN LATERAL (VALUES ${keys.join(',')}) k(kind,stripped)
         JOIN asked USING (kind,stripped)
        WHERE ${quoted(entity.archive.archivedAtColumn)} IS NULL AND k.stripped<>''
          AND ${entity.legalEntity ? `${quoted(entity.legalEntity.column)}::text=$4` : '$4::text IS NOT DISTINCT FROM $4::text'})
     SELECT id, array_agg(kind) AS kinds FROM live l
      WHERE id<>$1 AND NOT EXISTS (SELECT FROM live own WHERE own.id=$1 AND own.kind=l.kind)
      GROUP BY id ORDER BY id LIMIT ${String(SAME_READ)}`,
    [recordId, typed.code, typed.title, company],
  );
  return rows;
}

export async function readAlikeGroups(
  client: PoolClient,
  entity: MergeEntity,
  fields: AlikeFields,
  recordId: string,
): Promise<readonly (readonly string[])[]> {
  const keys = comparedKeys(entity, fields);
  if (!keys.length) return [];
  const id = quoted(entity.recordIdentity.column);
  const company = entity.legalEntity
    ? quoted(entity.legalEntity.column) + '::text'
    : 'NULL::text';
  await client.query("SELECT set_config('statement_timeout',$1,true)", [
    String(ALIKE_MILLISECONDS),
  ]);
  // The records of the asking record's company only: another one's are not its
  // duplicates, and the person may not work there.
  const { rows } = await client.query<{ ids: string[] }>(
    `WITH live AS MATERIALIZED (
       SELECT ${id}::text AS id, ${company} AS company, k.kind, k.stripped
         FROM north_star_module.${quoted(entity.physicalTableName)}
        CROSS JOIN LATERAL (VALUES ${keys.join(',')}) k(kind,stripped)
        WHERE ${quoted(entity.archive.archivedAtColumn)} IS NULL)
     SELECT (array_agg(id ORDER BY id<>$1, id))[1:${String(ALIKE_EACH)}] AS ids
       FROM live
      WHERE stripped<>''
        AND company IS NOT DISTINCT FROM (SELECT company FROM live WHERE id=$1 LIMIT 1)
      GROUP BY kind, stripped HAVING count(*)>1
      ORDER BY bool_or(id=$1) DESC, stripped, kind LIMIT ${String(ALIKE_READ)}`,
    [recordId],
  );
  // One list for the asking record, whichever of the two was alike.
  const own = new Set<string>();
  const others = new Map<string, readonly string[]>();
  for (const { ids } of rows)
    if (ids[0] === recordId) for (const one of ids) own.add(one);
    else others.set([...ids].sort().join(), ids);
  return [
    ...(own.size ? [[...own].slice(0, ALIKE_EACH)] : []),
    ...others.values(),
  ];
}
