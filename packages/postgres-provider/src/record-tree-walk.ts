/**
 * RECORD-TREE-1: the one place that walks a tree of records, over the links as
 * they are stored. Every step is held to the trusted tenant and environment, and
 * between two records that belong to a company to that company. A record of a
 * company may stand in one that all companies share, never the other way round,
 * so a walk up goes from the one kind to the other at most once. A walk ends at the
 * limit of levels by itself, also if a loop were ever stored.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  RECORD_TREE_LEVELS,
  type BoundRecordTree,
} from '../../canonical-model/src/record-tree.js';

const q = (identifier: string) => {
  if (!/^[a-z_][a-z0-9_]*$/u.test(identifier))
    throw new Error(`record tree storage is invalid: ${identifier}`);
  return `"${identifier}"`;
};

export interface TreeType {
  readonly entityId: string;
  readonly table: string;
  readonly id: string;
  /** Null where every company shares the records. */
  readonly company: string | null;
  readonly links: readonly {
    readonly relationId: string;
    readonly column: string;
    /** The place of the type above in `treeTypes`. */
    readonly to: number;
    /** Both belong to a company, which is then the same one. */
    readonly within: boolean;
  }[];
}

/** The types of a tree with their names in the database, in a fixed order. */
export function treeTypes(
  storage: StorageTargetPayloadV1,
  tree: {
    readonly links: readonly Pick<
      BoundRecordTree['links'][number],
      'relationId' | 'from' | 'to'
    >[];
  },
): readonly TreeType[] {
  const ids = [
    ...new Set(tree.links.flatMap(({ from, to }) => [from, to])),
  ].sort();
  return ids.map((entityId) => {
    const entity = storage.entities.find((one) => one.entityId === entityId);
    if (!entity) throw new Error(`record tree storage lacks ${entityId}`);
    return {
      entityId,
      table: entity.physicalTableName,
      id: entity.recordIdentity.column,
      company: entity.legalEntity?.column ?? null,
      links: tree.links
        .filter(({ from }) => from === entityId)
        .map(({ relationId, to }) => {
          const link = storage.relations.find(
            (one) =>
              one.relationId === relationId && one.sourceEntityId === entityId,
          );
          if (!link) throw new Error(`record tree storage lacks ${relationId}`);
          return {
            relationId,
            column: link.relationColumn.physicalName,
            to: ids.indexOf(to),
            within:
              Boolean(entity.legalEntity) &&
              storage.entities.some(
                (one) => one.entityId === to && Boolean(one.legalEntity),
              ),
          };
        }),
    };
  });
}

const HERE = `c.tenant_id = north_star_internal.trusted_tenant_id()
     AND c.environment_id = north_star_internal.trusted_environment_id()`;
const table = (type: TreeType) => `north_star_module.${q(type.table)} c`;
const companyOf = (type: TreeType) =>
  type.company === null ? 'NULL::uuid' : `c.${q(type.company)}`;
const every = (steps: readonly string[]) => steps.join('\n UNION ALL ');

/**
 * What stands above one record, as `WITH RECURSIVE` names it: (t, id, company,
 * d), where t is the place of the type in `types` and d how far up, 0 the record
 * itself. It stops when it meets the record again. `record` and `company` are
 * parameters with their casts; the company is NULL where all share the record.
 * Two companies can hold a record of one type under the same ID, so each step
 * from a record of a company names it.
 */
export const aboveSql = (
  name: string,
  types: readonly TreeType[],
  at: number,
  record: string,
  company: string,
) => `${name}(t, id, company, d) AS (
   SELECT ${String(at)}, ${record}, ${company}, 0
   UNION ALL
   SELECT n.t, n.id, n.company, w.d + 1 FROM ${name} w CROSS JOIN LATERAL (${every(
     types.flatMap((type, k) =>
       type.links.map(
         ({ column, to, within }) =>
           `SELECT ${String(to)} AS t, c.${q(column)} AS id, ${within ? 'w.company' : 'NULL::uuid'} AS company FROM ${table(type)}
             WHERE w.t = ${String(k)} AND c.${q(type.id)} = w.id
               AND c.${q(column)} IS NOT NULL AND ${HERE}${
                 type.company === null
                   ? ''
                   : ` AND ${companyOf(type)} = w.company`
               }`,
       ),
     ),
   )}) n
    WHERE w.d < ${String(RECORD_TREE_LEVELS)}
      AND (w.d = 0 OR w.t <> ${String(at)} OR w.id <> ${record}))`;

/** One record a walk down met, and how far below. */
export interface RecordBelow {
  /** The place of its type in `types`. */
  readonly t: number;
  readonly id: string;
  /** Null where all companies share it. */
  readonly company: string | null;
  readonly d: number;
}
/** One met by a single step, with the record it stands in and by which link. */
export interface RecordStepped extends RecordBelow {
  readonly relationId: string;
  readonly above: Pick<RecordBelow, 't' | 'id' | 'company'>;
}
export interface StepOf {
  /** What stands under a record all companies share: of these companies alone. */
  readonly companies?: readonly string[] | null;
  /** These links alone. */
  readonly by?: ReadonlySet<string>;
}
/** One step down: what stands directly in the records of one level. */
export async function stepBelow(
  client: PoolClient,
  types: readonly TreeType[],
  level: readonly RecordBelow[],
  atMost = Infinity,
  { companies = null, by }: StepOf = {},
): Promise<readonly RecordStepped[]> {
  const next: RecordStepped[] = [];
  const d = (level[0]?.d ?? 0) + 1;
  for (const [t, type] of types.entries())
    for (const { relationId, column, to, within } of type.links) {
      if (by && !by.has(relationId)) continue;
      const above = level.filter((one) => one.t === to);
      // Two records of a company: each company by itself, so that its links
      // are found by their index and never lead into another one.
      const parts = within
        ? [...new Set(above.map((one) => one.company))]
        : [null];
      for (const part of above.length ? parts : []) {
        const { rows } = await client.query<{
          id: string;
          company: string | null;
          above: string;
        }>(
          `SELECT c.${q(type.id)}::text AS id, ${companyOf(type)}::text AS company,
                  c.${q(column)}::text AS above
             FROM ${table(type)}
            WHERE ${HERE} AND c.${q(column)} = ANY($1::uuid[])${
              within
                ? ` AND ${companyOf(type)} = $2::uuid`
                : companies && type.company !== null
                  ? ` AND ${companyOf(type)} = ANY($2::uuid[])`
                  : ''
            }${Number.isFinite(atMost) ? ` LIMIT ${String(atMost + 1)}` : ''}`,
          [
            above
              .filter((one) => !within || one.company === part)
              .map(({ id }) => id),
            ...(within
              ? [part]
              : companies && type.company !== null
                ? [companies]
                : []),
          ],
        );
        for (const { id, company, above: place } of rows)
          next.push({
            t,
            d,
            id,
            company,
            relationId,
            above: { t: to, id: place, company: part },
          });
      }
    }
  return next;
}
/**
 * What stands below one record, without the record itself, level by level: one
 * statement for each type of link asks for all records of a level together. A
 * statement that goes from record to record is as fast where PostgreSQL knows
 * the table; where it was filled a moment ago it took 35 s for 20,000 records.
 * `atMost`: it stops once it met more, and gives those. `company`: that of the
 * record, null where all share it; what several companies put under a shared
 * record is then all of it, or that of `companies` alone: a read asks for those
 * it is of, so that what another one has there closes nobody's list. It ends at
 * the limit of levels by itself.
 */
export async function walkBelow(
  client: PoolClient,
  types: readonly TreeType[],
  at: number,
  recordId: string,
  company: string | null,
  atMost = Infinity,
  companies: readonly string[] | null = null,
): Promise<readonly RecordBelow[]> {
  const met: RecordBelow[] = [];
  let level: readonly RecordBelow[] = [{ t: at, id: recordId, company, d: 0 }];
  for (let d = 1; d <= RECORD_TREE_LEVELS && level.length; d += 1) {
    const next = (
      await stepBelow(client, types, level, atMost, { companies })
    ).map(({ t, id, company: of }): RecordBelow => ({ t, id, company: of, d }));
    for (const one of next) met.push(one);
    if (met.length > atMost) break;
    level = next;
  }
  return met;
}

/**
 * RECORD-TREE-6: what stands below every record whose `column` names `person`,
 * for each of `named`, those records themselves among them, as one condition of
 * a statement needs it: (t, company, ids, d), one row for all records of a type
 * and a company that one step met. As `walkBelow` it goes level by level: where a
 * table was filled a moment ago and PostgreSQL knows nothing of it, a step from
 * record to record read all of it for each. A record under two of them comes
 * twice. `person` is an expression of the database.
 */
export const belowNamedSql = (
  name: string,
  types: readonly TreeType[],
  named: readonly { readonly at: number; readonly column: string }[],
  person: string,
) => {
  const met = (at: number, where: string) => {
    const type = types[at]!;
    return `SELECT ${String(at)} AS t, ${companyOf(type)} AS company, array_agg(c.${q(type.id)}) AS ids
        FROM ${table(type)} WHERE ${HERE} AND ${where}
       GROUP BY 1, 2`;
  };
  return `${name}(t, company, ids, d) AS (
   SELECT s.t, s.company, s.ids, 0 FROM (${every(
     named.map(({ at, column }) => met(at, `c.${q(column)} = ${person}`)),
   )}) s
   UNION ALL
   SELECT n.t, n.company, n.ids, w.d + 1 FROM ${name} w CROSS JOIN LATERAL (${every(
     types.flatMap((type, k) =>
       type.links.map(({ column, to, within }) =>
         met(
           k,
           `w.t = ${String(to)} AND c.${q(column)} = ANY(w.ids)${
             within ? ` AND ${companyOf(type)} = w.company` : ''
           }`,
         ),
       ),
     ),
   )}) n
    WHERE w.d < ${String(RECORD_TREE_LEVELS)})`;
};

/** RECORD-TREE-6: whether one record is among `belowNamedSql`: it, or one it stands
 * under, names `person` by one of `named`. `record` and `company` are columns of
 * the row that is asked, or parameters. */
export const namedAboveSql = (
  types: readonly TreeType[],
  at: number,
  named: readonly { readonly at: number; readonly column: string }[],
  record: string,
  company: string,
  person: string,
) => `EXISTS (WITH RECURSIVE ${aboveSql('own_tree', types, at, record, company)}
        SELECT FROM own_tree WHERE ${named
          .map(({ at: k, column }) => {
            const type = types[k]!;
            return `(own_tree.t = ${String(k)} AND EXISTS (SELECT FROM ${table(type)}
          WHERE ${HERE} AND c.${q(type.id)} = own_tree.id${
            type.company === null
              ? ''
              : ` AND ${companyOf(type)} = own_tree.company`
          } AND c.${q(column)} = ${person}))`;
          })
          .join(' OR ')})`;

/** The links of one record that are filled in, by their place in its type.
 * `company`: a parameter with its cast, NULL where the writer does not say it. */
export const filledSql = (type: TreeType, record: string, company: string) =>
  `SELECT ${companyOf(type)}::text AS company, ARRAY[${type.links
    .map(({ column }) => `c.${q(column)}::text`)
    .join(', ')}] AS above
     FROM ${table(type)}
    WHERE ${HERE} AND c.${q(type.id)} = ${record}${
      type.company === null
        ? ` AND ${company} IS NULL`
        : ` AND (${company} IS NULL OR ${companyOf(type)} = ${company})`
    }`;

/** One read goes through at most this many records under one. */
export const RECORD_TREE_READ_LIMIT = 20_000;
export const RECORD_TREE_TOO_DEEP = (tree: string) =>
  `“${tree}” goes deeper under this record than its ${String(RECORD_TREE_LEVELS)} levels, so it cannot be read as a whole. Move the lowest records further up.`;
export const RECORD_TREE_TOO_LARGE = (tree: string) =>
  `More than ${RECORD_TREE_READ_LIMIT.toLocaleString('en')} records stand under this one in “${tree}”, too many to go through at once. Open one further down.`;

/** What stands under one record, by its type: IDs, each with its company (null
 * where all companies share it). */
export interface RecordsUnder {
  /** Of the record at the top; null where all companies share it. */
  readonly company: string | null;
  readonly byType: ReadonlyMap<
    string,
    readonly { readonly id: string; readonly company: string | null }[]
  >;
}
/**
 * Everything under one record, at any depth, without the record itself.
 * `top`: the condition under which this person may read that record, on `c`;
 * one they may not read, or that is not there, is null. `tooMany`: more than one
 * read goes through; `tooDeep`: deeper than a tree may be. Never a part as the
 * whole. `companies`: those the read is of.
 */
export async function recordsUnder(
  client: PoolClient,
  types: readonly TreeType[],
  at: number,
  recordId: string,
  top: { readonly where: string; readonly values: readonly unknown[] },
  companies: readonly string[],
): Promise<RecordsUnder | null | 'tooMany' | 'tooDeep'> {
  const type = types[at]!;
  const seen = await client.query<{ company: string | null }>(
    `SELECT ${companyOf(type)}::text AS company FROM ${table(type)}
      WHERE ${HERE} AND ${top.where}`,
    [...top.values],
  );
  if (seen.rows.length !== 1) return null;
  const { company } = seen.rows[0]!;
  const found = await walkBelow(
    client,
    types,
    at,
    recordId,
    company,
    RECORD_TREE_READ_LIMIT,
    companies,
  );
  if (found.length > RECORD_TREE_READ_LIMIT) return 'tooMany';
  if (found.some(({ d }) => d >= RECORD_TREE_LEVELS)) return 'tooDeep';
  const under = new Map<string, { id: string; company: string | null }[]>();
  for (const row of found) {
    const { entityId } = types[row.t]!;
    const list = under.get(entityId) ?? [];
    under.set(entityId, list);
    list.push({ id: row.id, company: row.company });
  }
  return { company, byType: under };
}

/** One record with the place it stands in, for a read that goes through a whole
 * tree at once, and two values of its own, as text. */
export interface RecordPlace {
  readonly id: string;
  /** The type (its place in `types`) and the ID of the one above; null: a top of
   * these types. */
  readonly above: { readonly t: number; readonly id: string } | null;
  readonly archived: boolean;
  readonly value: string | null;
  readonly beside: string | null;
}
/**
 * RECORD-TREE-5: the records of one type of a tree, archived ones too: those of a
 * company, or those every company shares. One scan of one table and no join, so
 * it takes as long where PostgreSQL knows nothing of the table yet. `ids`: these
 * alone. It gives one more than `atMost` where there are more. Null: a record is
 * stored in two places, and no sum over it would be right.
 */
export async function placesOf(
  client: PoolClient,
  type: TreeType,
  company: string,
  read: {
    readonly archived: string;
    /** Columns of the table, or none. */
    readonly value?: string;
    readonly beside?: string;
    readonly ids?: readonly string[];
    readonly atMost: number;
  },
): Promise<readonly RecordPlace[] | null> {
  const values: unknown[] = [];
  const bind = (value: unknown) => `$${String(values.push(value))}`;
  const text = (column: string | undefined) =>
    column === undefined ? 'NULL::text' : `c.${q(column)}::text`;
  const where = [
    HERE,
    ...(type.company === null
      ? []
      : [`${companyOf(type)} = ${bind(company)}::uuid`]),
    ...(read.ids ? [`c.${q(type.id)} = ANY(${bind(read.ids)}::uuid[])`] : []),
  ];
  const { rows } = await client.query<{
    id: string;
    above: (string | null)[];
    archived: boolean;
    value: string | null;
    beside: string | null;
  }>(
    `SELECT c.${q(type.id)}::text AS id, ARRAY[${type.links.map(({ column }) => text(column)).join(', ')}]::text[] AS above,
            c.${q(read.archived)} IS NOT NULL AS archived, ${text(read.value)} AS value, ${text(read.beside)} AS beside
       FROM ${table(type)} WHERE ${where.join(' AND ')} LIMIT ${String(read.atMost + 1)}`,
    values,
  );
  const places: RecordPlace[] = [];
  for (const { above, ...row } of rows) {
    const at = above.findIndex((id) => id !== null);
    if (at !== above.findLastIndex((id) => id !== null)) return null;
    places.push({
      ...row,
      above: at < 0 ? null : { t: type.links[at]!.to, id: above[at]! },
    });
  }
  return places;
}
