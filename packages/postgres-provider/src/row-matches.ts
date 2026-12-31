import type { PoolClient } from 'pg';
import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';

/**
 * IMPORT-BOOKS-1: the records that are there already for the rows of a list, by
 * the columns a company says make two rows the same. Asked inside the writing
 * transaction and under the lock of its record type, so that two people with
 * one list are seen in order. It answers IDs only: whether the person may see
 * one is asked of the ordinary read, by the caller.
 */
export interface KeyColumn {
  /** The field or link of the record that keeps it. */
  readonly stored: string;
  readonly as: 'text' | 'number' | 'month' | 'plain';
}
/** Words as a person sees them: unseen characters gone, one space for many. */
export const cleanWords = (text: string): string =>
  text
    .normalize('NFC')
    .replace(/\p{Cf}/gu, '')
    .replace(/[\s\u0085]+/gu, ' ')
    .trim();
/** The same word whatever spaces, capitals and unseen characters it has. */
export const foldedKey = (text: string): string =>
  cleanWords(text).toLowerCase();

const quoted = (name: string) => '"' + name.replaceAll('"', '""') + '"';

function columnOf(
  storage: StorageTargetPayloadV1,
  entityId: string,
  stored: string,
): string {
  const entity = storage.entities.find((e) => e.entityId === entityId)!;
  const name =
    entity.columns.find((c) => c.canonicalFieldId === stored)?.physicalName ??
    entity.derivedStateFields?.find((d) => d.fieldId === stored)
      ?.physicalName ??
    storage.relations.find(
      (r) => r.relationId === stored && r.sourceEntityId === entityId,
    )?.relationColumn.physicalName;
  if (!name) throw new Error('A column of a list has no place in its record');
  return 'r.' + quoted(name);
}

/** How a row's own cell, as it is read, is compared. */
export function comparedAs(as: KeyColumn['as'], cell: string): string {
  if (as === 'text') return foldedKey(cell);
  if (as === 'month') return cell.slice(0, 7);
  if (as === 'number') {
    const [whole, part = ''] = cell.split('.') as [string, string?];
    const short = part.replace(/0+$/u, '');
    return short ? `${whole}.${short}` : whole;
  }
  return cell;
}

/** Whether this record has a value in this field. */
export async function hasValue(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entityId: string,
  recordId: string,
  fieldId: string,
): Promise<boolean> {
  const entity = storage.entities.find((e) => e.entityId === entityId)!;
  const { rowCount } = await withModuleRuntimeRole(client, () =>
    client.query(
      `SELECT FROM north_star_module.${quoted(entity.physicalTableName)} r
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND r.${quoted(entity.recordIdentity.column)} = $1::uuid
          AND ${columnOf(storage, entityId, fieldId)} IS NOT NULL`,
      [recordId],
    ),
  );
  return Boolean(rowCount);
}

/** Records whose text begins with one of these names, as a list called them
 * (`RowStepAsk.before`), with another field of theirs. */
export async function recordsCalled(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  of: {
    readonly entityId: string;
    readonly company: string | null;
    readonly text: string;
    readonly beside: string;
  },
  names: readonly string[],
): Promise<
  readonly {
    readonly id: string;
    readonly called: string;
    readonly beside: string | null;
  }[]
> {
  const entity = storage.entities.find((e) => e.entityId === of.entityId)!;
  const text = columnOf(storage, of.entityId, of.text);
  // Joined by the length of the name, so that each record is looked at once for
  // each length and not once for each name.
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string; called: string; beside: string | null }>(
      `SELECT r.${quoted(entity.recordIdentity.column)}::text AS id, n.called,
              ${columnOf(storage, of.entityId, of.beside)}::text AS beside
         FROM (SELECT DISTINCT length(x) AS long FROM unnest($1::text[]) x) l
         CROSS JOIN north_star_module.${quoted(entity.physicalTableName)} r
         JOIN (SELECT DISTINCT x AS called FROM unnest($1::text[]) x) n
           ON n.called = left(${text}, l.long)
        WHERE length(n.called) = l.long
          AND substr(${text}, l.long + 1, 1) IN ('', ' ')
          AND r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND r.${quoted(entity.archive.archivedAtColumn)} IS NULL
          AND ${entity.legalEntity && of.company ? `r.${quoted(entity.legalEntity.column)} = $2::uuid` : '$2::text IS NULL'}`,
      [names, entity.legalEntity ? of.company : null],
    ),
  );
  return rows;
}

export interface KeyMatch {
  readonly id: string;
  readonly links: Readonly<Record<string, string | null>>;
}
/** The live records of each key; a key nobody has is not in the answer. */
export async function recordsOfKeys(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  of: {
    readonly entityId: string;
    readonly company: string | null;
    readonly columns: readonly KeyColumn[];
    /** Records in one of these stages are undone for good. */
    readonly gone?: {
      readonly fieldId: string;
      readonly values: readonly string[];
    };
    /** EXCEL-IN-1: those that are archived instead of those that are live. */
    readonly archived?: true;
  },
  wanted: ReadonlySet<string>,
  /** Links to read along: an ordinary read answers fields only. */
  links: readonly string[] = [],
): Promise<ReadonlyMap<string, readonly KeyMatch[]>> {
  const entity = storage.entities.find((e) => e.entityId === of.entityId)!;
  const id = 'r.' + quoted(entity.recordIdentity.column);
  const columns = of.columns.map(({ stored, as }) => {
    const column = columnOf(storage, of.entityId, stored);
    return as === 'number'
      ? `trim_scale(${column}::numeric)::text`
      : as === 'month'
        ? `to_char(${column}::date,'YYYY-MM')`
        : `${column}::text`;
  });
  // Every column but words is looked for as it is; words are compared here,
  // where spaces, capitals and unseen characters count for nothing.
  const values: unknown[] = [
    entity.legalEntity ? of.company : null,
    of.gone ? of.gone.values : null,
  ];
  const keys = [...wanted].map((key) => JSON.parse(key) as string[]);
  const asked = of.columns.flatMap(({ as }, at) => {
    if (as === 'text') return [];
    values.push([...new Set(keys.map((key) => key[at]!))]);
    return [`AND ${columns[at]!} = ANY ($${String(values.length)}::text[])`];
  });
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{
      id: string;
      key: (string | null)[];
      links: (string | null)[];
    }>(
      `SELECT ${id}::text AS id, ARRAY[${columns.join(',')}] AS key,
              ARRAY[${links.map((link) => `${columnOf(storage, of.entityId, link)}::text`).join(',')}]::text[] AS links
         FROM north_star_module.${quoted(entity.physicalTableName)} r
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND r.${quoted(entity.archive.archivedAtColumn)} IS ${of.archived ? 'NOT ' : ''}NULL
          AND ${entity.legalEntity && of.company ? `r.${quoted(entity.legalEntity.column)} = $1::uuid` : '$1::text IS NULL'}
          ${of.gone ? `AND ${columnOf(storage, of.entityId, of.gone.fieldId)}::text <> ALL ($2::text[])` : 'AND $2::text[] IS NULL'}
          ${asked.join(' ')}`,
      values,
    ),
  );
  const found = new Map<string, KeyMatch[]>();
  for (const row of rows) {
    const key = JSON.stringify(
      row.key.map((value, at) => comparedAs(of.columns[at]!.as, value ?? '')),
    );
    if (wanted.has(key))
      found.set(key, [
        ...(found.get(key) ?? []),
        {
          id: row.id,
          links: Object.fromEntries(
            links.map((link, at) => [link, row.links[at] ?? null]),
          ),
        },
      ]);
  }
  return found;
}

/** Of these records, those on which others put something: an amount of theirs
 * that is not nothing. */
export async function idsWithAmount(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entityId: string,
  ids: readonly string[],
  fieldId: string,
): Promise<ReadonlySet<string>> {
  const entity = storage.entities.find((e) => e.entityId === entityId)!;
  const id = 'r.' + quoted(entity.recordIdentity.column);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string }>(
      `SELECT ${id}::text AS id FROM north_star_module.${quoted(entity.physicalTableName)} r
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND ${id} = ANY($1::uuid[]) AND coalesce(${columnOf(storage, entityId, fieldId)}, 0) <> 0`,
      [ids],
    ),
  );
  return new Set(rows.map((row) => row.id));
}

/** Which of these IDs a record of the type has already, and whether that one
 * still stands, is archived, or is undone for good. */
export async function takenIds(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  entityId: string,
  ids: readonly string[],
  gone?: { readonly fieldId: string; readonly values: readonly string[] },
): Promise<ReadonlyMap<string, 'stands' | 'archived' | 'undone'>> {
  const entity = storage.entities.find((e) => e.entityId === entityId)!;
  const id = 'r.' + quoted(entity.recordIdentity.column);
  const { rows } = await withModuleRuntimeRole(client, () =>
    client.query<{ id: string; is: 'stands' | 'archived' | 'undone' }>(
      `SELECT ${id}::text AS id,
              CASE WHEN ${gone ? `${columnOf(storage, entityId, gone.fieldId)}::text = ANY ($2::text[])` : '$2::text[] IS NOT NULL'} THEN 'undone'
                   WHEN r.${quoted(entity.archive.archivedAtColumn)} IS NULL THEN 'stands'
                   ELSE 'archived' END AS is
         FROM north_star_module.${quoted(entity.physicalTableName)} r
        WHERE r.tenant_id = north_star_internal.trusted_tenant_id()
          AND r.environment_id = north_star_internal.trusted_environment_id()
          AND ${id} = ANY($1::uuid[])`,
      [ids, gone ? gone.values : null],
    ),
  );
  return new Map(rows.map((row) => [row.id, row.is]));
}
