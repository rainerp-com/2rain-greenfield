/**
 * RECORD-TREE-1: the one place that walks a tree of records, over the links as
 * they are stored. Every step is held to the trusted tenant and environment, and
 * between two records that belong to a company to that company. A record of a
 * company may stand in one that all companies share, never the other way round,
 * so a walk up goes from the one kind to the other at most once. A walk ends at the
 * limit of levels by itself, also if a loop were ever stored.
 */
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

/** One step down from the rows of `name`, over every type of the tree. */
const stepsDown = (name: string, types: readonly TreeType[]) => `
   SELECT n.t, n.id, n.company, w.d + 1 FROM ${name} w CROSS JOIN LATERAL (${every(
     types.flatMap((type, k) =>
       type.links.map(
         ({ column, to, within }) =>
           `SELECT ${String(k)} AS t, c.${q(type.id)} AS id, ${companyOf(type)} AS company FROM ${table(type)}
             WHERE w.t = ${String(to)} AND c.${q(column)} = w.id AND ${HERE}${
               within ? ` AND ${companyOf(type)} = w.company` : ''
             }`,
       ),
     ),
   )}) n
    WHERE w.d < ${String(RECORD_TREE_LEVELS)}`;

/** The same for what stands below one record, with the company of each: (t, id,
 * company, d). `company` is that of the record, NULL where all share it; what
 * several companies put under a shared record is then all of it. */
export const belowSql = (
  name: string,
  types: readonly TreeType[],
  at: number,
  record: string,
  company: string,
) => `${name}(t, id, company, d) AS (
   SELECT ${String(at)}, ${record}, ${company}, 0
   UNION ALL${stepsDown(name, types)})`;

/** RECORD-TREE-6: the same below every record whose `column` names `person`, for
 * each of `named`, those records themselves among them. A record under two of
 * them comes twice. `person` is an expression of the database. */
export const belowNamedSql = (
  name: string,
  types: readonly TreeType[],
  named: readonly { readonly at: number; readonly column: string }[],
  person: string,
) => `${name}(t, id, company, d) AS ((${every(
  named.map(({ at, column }) => {
    const type = types[at]!;
    return `SELECT ${String(at)} AS t, c.${q(type.id)} AS id, ${companyOf(type)} AS company, 0 AS d FROM ${table(type)}
        WHERE ${HERE} AND c.${q(column)} = ${person}`;
  }),
)})
   UNION ALL${stepsDown(name, types)})`;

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
