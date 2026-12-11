/**
 * BOM-3a: the reads of "Lines can contain another list"
 * (`docs/design-notes/BOM-PLANNING.md` §4.2-§4.3, design read amendment 10).
 *
 * Two entry points, both exported so BOM-4 (deep fill) and BOM-6b (planning)
 * call them and never edit this file:
 *
 * - `explodeStructure`: every level below one list, quantities multiplied as
 *   an exact rational down the path and rounded once (I2);
 * - `structureComponents`: one level (the list's own live lines).
 *
 * Plus `structurePath`, the reachability the write guard
 * (`structure-guard.ts`) asks before an edge is stored.
 *
 * Every hop is pinned to the trusted tenant and environment, to the list's
 * stored company and to live rows (`archived_at IS NULL`). A cycle that ever
 * reached storage, a hop to an archived or unavailable list, more than eight
 * levels or more than 5 000 rows refuse by name (I4-I6): a read is never
 * looped, truncated or partial. The caller runs inside the module runtime
 * role and has already authorized the viewer for the list in that company.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  STRUCTURE_MAXIMUM_DEPTH,
  STRUCTURE_MAXIMUM_ROWS,
  STRUCTURE_SENTENCES,
  StructureRefusal,
  decimalFraction,
  roundedDecimal,
  type StructureBinding,
  type StructureRow,
} from '../../canonical-model/src/structure.js';

type StorageEntity = StorageTargetPayloadV1['entities'][number];

const quote = (identifier: string) => {
  if (!/^[a-z_][a-z0-9_]*$/u.test(identifier))
    throw new Error(`structure storage identifier is invalid: ${identifier}`);
  return `"${identifier}"`;
};

const TENANT = 'north_star_internal.trusted_tenant_id()';
const ENVIRONMENT = 'north_star_internal.trusted_environment_id()';

/** Physical names for a list type and its lines, from the pinned storage. */
export class StructureStorage {
  readonly list: StorageEntity;
  readonly lines: StorageEntity;
  constructor(
    private readonly target: StorageTargetPayloadV1,
    readonly binding: StructureBinding,
  ) {
    this.list = this.entity(binding.entity);
    this.lines = this.entity(binding.lineEntity);
  }

  private entity(entityId: string): StorageEntity {
    const found = this.target.entities.filter((e) => e.entityId === entityId);
    if (found.length !== 1 || !found[0]!.legalEntity)
      throw new Error(`structure storage is missing ${entityId}`);
    return found[0]!;
  }

  table(entity: StorageEntity): string {
    return `north_star_module.${quote(entity.physicalTableName)}`;
  }

  column(entity: StorageEntity, fieldId: string): string {
    const found = entity.columns.filter((c) => c.canonicalFieldId === fieldId);
    if (found.length !== 1)
      throw new Error(`structure storage is missing ${fieldId}`);
    return quote(found[0]!.physicalName);
  }

  /** The scale of a number field's column (0 for an integer). */
  scale(entity: StorageEntity, fieldId: string): number {
    const found = entity.columns.find((c) => c.canonicalFieldId === fieldId);
    return found?.fieldContract.bounds.scale ?? 0;
  }

  relation(entity: StorageEntity, relationId: string): string {
    const found = this.target.relations.find(
      (r) => r.relationId === relationId,
    );
    if (!found || found.sourceEntityId !== entity.entityId)
      throw new Error(`structure storage is missing ${relationId}`);
    return quote(found.relationColumn.physicalName);
  }

  id(entity: StorageEntity): string {
    return quote(entity.recordIdentity.column);
  }

  archived(entity: StorageEntity): string {
    return quote(entity.archive.archivedAtColumn);
  }

  company(entity: StorageEntity): string {
    return quote(entity.legalEntity!.column);
  }
}

/** The pinned rows of a module table in the trusted tenant and environment. */
const pinned = (alias: string) =>
  `${alias}.tenant_id = ${TENANT} AND ${alias}.environment_id = ${ENVIRONMENT}`;

/** The lists' names (their first field), for refusal sentences. */
export async function structureNames(
  client: PoolClient,
  storage: StructureStorage,
  company: string,
  ids: readonly string[],
): Promise<ReadonlyMap<string, string>> {
  const { list, binding } = storage;
  const result = await client.query<{ id: string; name: string | null }>(
    `SELECT s.${storage.id(list)}::text AS id,
            s.${storage.column(list, binding.title)}::text AS name
       FROM ${storage.table(list)} s
      WHERE ${pinned('s')}
        AND s.${storage.company(list)} = $1::uuid
        AND s.${storage.id(list)}::text = ANY($2::text[])`,
    [company, [...new Set(ids)]],
  );
  return new Map(
    result.rows.map((row) => [row.id, row.name?.trim() || 'A list']),
  );
}

/**
 * The shortest chain of live lines from list `from` down to list `to`, as
 * list IDs (`[from, …, to]`), or null when `to` cannot be reached. Every
 * reachable edge is read once (a node-and-parent set, so a wide shared
 * structure costs its edges, not its paths), then walked breadth first.
 */
export async function structurePath(
  client: PoolClient,
  storage: StructureStorage,
  company: string,
  from: string,
  to: string,
  /** A list being restored: live for this check although still archived. */
  restoring: string | null = null,
): Promise<readonly string[] | null> {
  if (from === to) return [from];
  const { list, lines, binding } = storage;
  // An item line names the lists that make its item (design read H1).
  const itemHop =
    binding.item !== undefined && binding.makes !== undefined
      ? `
          UNION ALL
          SELECT m.${storage.id(list)}::text
            FROM ${storage.table(list)} m
           WHERE ${pinned('m')}
             AND m.${storage.company(list)} = l.${storage.company(lines)}
             AND m.${storage.relation(list, binding.makes)} =
                 l.${storage.relation(lines, binding.item)}`
      : '';
  const result = await client.query<{ parent: string; node: string }>(
    `WITH RECURSIVE reach(parent, node) AS (
       SELECT NULL::text, $2::text
       UNION
       SELECT r.node, n.next
         FROM reach r
         JOIN ${storage.table(lines)} l
           ON l.${storage.relation(lines, binding.lines)}::text = r.node
          AND ${pinned('l')}
          AND l.${storage.company(lines)} = $1::uuid
          AND l.${storage.archived(lines)} IS NULL
        CROSS JOIN LATERAL (
          SELECT l.${storage.relation(lines, binding.child)}::text AS next
           WHERE l.${storage.relation(lines, binding.child)} IS NOT NULL${itemHop}
        ) n
         JOIN ${storage.table(list)} s
           ON s.${storage.id(list)}::text = n.next
          AND ${pinned('s')}
          AND s.${storage.company(list)} = l.${storage.company(lines)}
          AND (s.${storage.archived(list)} IS NULL
               OR s.${storage.id(list)}::text = $3::text)
     )
     SELECT parent, node FROM reach WHERE parent IS NOT NULL`,
    [company, from, restoring],
  );
  const next = new Map<string, string[]>();
  for (const row of result.rows)
    next.set(row.parent, [...(next.get(row.parent) ?? []), row.node]);
  const back = new Map<string, string>([[from, from]]);
  const queue = [from];
  while (queue.length) {
    const node = queue.shift()!;
    for (const child of (next.get(node) ?? []).sort()) {
      if (back.has(child)) continue;
      back.set(child, node);
      if (child === to) {
        const path = [to];
        while (path[0] !== from) path.unshift(back.get(path[0]!)!);
        return path;
      }
      queue.push(child);
    }
  }
  return null;
}

interface WalkRow {
  level: number;
  path: string[];
  trail: string[];
  line_id: string;
  list_id: string;
  item_id: string | null;
  child_id: string | null;
  child_live: boolean;
  cycle: boolean;
  quantity: string | null;
  batch: string | null;
  num: string | null;
  den: string | null;
  explode: boolean | null;
}

/**
 * The list being opened must be exactly one live list of `company` (I6): an
 * archived, other-company or missing list refuses by name. Without this, the
 * walk's first hop finds no row and the answer looks like an empty list.
 */
async function requireLiveRoot(
  client: PoolClient,
  storage: StructureStorage,
  company: string,
  recordId: string,
): Promise<void> {
  const { list, binding } = storage;
  const found = await client.query<{ live: boolean; name: string | null }>(
    `SELECT s.${storage.archived(list)} IS NULL AS live,
            s.${storage.column(list, binding.title)}::text AS name
       FROM ${storage.table(list)} s
      WHERE ${pinned('s')}
        AND s.${storage.company(list)} = $1::uuid
        AND s.${storage.id(list)}::text = $2::text`,
    [company, recordId],
  );
  const root = found.rows[0];
  if (found.rows.length === 1 && root!.live) return;
  throw new StructureRefusal(
    'STRUCTURE_UNAVAILABLE',
    STRUCTURE_SENTENCES.root(root?.name?.trim() || 'This list'),
  );
}

/** The walk below one list (or one level of it), bounded and unordered. */
async function walk(
  client: PoolClient,
  storage: StructureStorage,
  company: string,
  recordId: string,
  maximumLevel: number,
): Promise<WalkRow[]> {
  const { list, lines, binding } = storage;
  const parent = storage.relation(lines, binding.lines);
  const child = storage.relation(lines, binding.child);
  const qty = storage.column(lines, binding.quantity);
  const batch = binding.batch
    ? `s.${storage.column(list, binding.batch)}`
    : 'NULL::numeric';
  const item = binding.item
    ? `l.${storage.relation(lines, binding.item)}::text`
    : 'NULL::text';
  const explode = binding.explode
    ? `l.${storage.column(lines, binding.explode)}`
    : 'NULL::boolean';
  // One hop: the live lines of a live list, in the list's company, with the
  // named child list (live, same company) when the line names one.
  const hop = (from: string) => `
         JOIN ${storage.table(list)} s
           ON s.${storage.id(list)}::text = ${from}
          AND ${pinned('s')}
          AND s.${storage.company(list)} = $1::uuid
          AND s.${storage.archived(list)} IS NULL
         JOIN ${storage.table(lines)} l
           ON l.${parent} = s.${storage.id(list)}
          AND ${pinned('l')}
          AND l.${storage.company(lines)} = s.${storage.company(list)}
          AND l.${storage.archived(lines)} IS NULL
         LEFT JOIN ${storage.table(list)} c
           ON c.${storage.id(list)} = l.${child}
          AND ${pinned('c')}
          AND c.${storage.company(list)} = l.${storage.company(lines)}
          AND c.${storage.archived(list)} IS NULL`;
  const row = (
    level: string,
    path: string,
    trail: string,
    num: string,
    den: string,
  ) => `
       SELECT ${level}, ${path}, ${trail},
              l.${storage.id(lines)}::text, s.${storage.id(list)}::text,
              ${item}, l.${child}::text,
              (l.${child} IS NULL OR c.${storage.id(list)} IS NOT NULL),
              (l.${child} IS NOT NULL AND l.${child}::text = ANY(${path})),
              l.${qty}::text, ${batch}::text, ${num}, ${den}, ${explode}`;
  const result = await client.query<WalkRow>(
    `WITH RECURSIVE w(level, path, trail, line_id, list_id, item_id, child_id,
                      child_live, cycle, quantity, batch, num, den, explode) AS (
       ${row(
         '1',
         `ARRAY[s.${storage.id(list)}::text]`,
         `ARRAY[l.${storage.id(lines)}::text]`,
         `l.${qty}::numeric`,
         `COALESCE(${batch}, 1)::numeric`,
       )}
         FROM (SELECT $2::text AS root) r ${hop('r.root')}
       UNION ALL
       ${row(
         'w.level + 1',
         `w.path || s.${storage.id(list)}::text`,
         `w.trail || l.${storage.id(lines)}::text`,
         `w.num * l.${qty}`,
         `w.den * COALESCE(${batch}, 1)`,
       )}
         FROM w ${hop('w.child_id')}
        WHERE w.child_id IS NOT NULL
          AND w.child_live
          AND NOT w.cycle
          AND w.level < $3::int
     )
     SELECT level, path, trail, line_id, list_id, item_id, child_id, child_live,
            cycle, quantity, batch, num::text AS num, den::text AS den, explode
       FROM w
      LIMIT $4::int`,
    [company, recordId, maximumLevel, STRUCTURE_MAXIMUM_ROWS + 1],
  );
  return result.rows;
}

/**
 * Order rows depth first, the way a person reads an indented list: each
 * line, then the lines of the sub-list it names (under that very line, so a
 * sub-list named by two lines appears under each).
 */
function indented(rows: readonly WalkRow[]): WalkRow[] {
  const byParent = new Map<string, WalkRow[]>();
  for (const row of rows) {
    const parentKey = row.trail.slice(0, -1).join('/');
    byParent.set(parentKey, [...(byParent.get(parentKey) ?? []), row]);
  }
  const out: WalkRow[] = [];
  const visit = (trail: string) => {
    const here = (byParent.get(trail) ?? []).sort((a, b) =>
      a.line_id.localeCompare(b.line_id),
    );
    for (const row of here) {
      out.push(row);
      visit(row.trail.join('/'));
    }
  };
  visit('');
  return out;
}

async function rowsOf(
  client: PoolClient,
  storage: StructureStorage,
  company: string,
  recordId: string,
  raw: WalkRow[],
  requested: string,
  oneLevel: boolean,
): Promise<StructureRow[]> {
  const named = async (ids: readonly string[]) =>
    structureNames(client, storage, company, ids);
  const nameOf = async (id: string) => (await named([id])).get(id) ?? 'A list';
  if (raw.length > STRUCTURE_MAXIMUM_ROWS)
    throw new StructureRefusal(
      'STRUCTURE_TOO_LARGE',
      STRUCTURE_SENTENCES.large(await nameOf(recordId)),
    );
  // Cycle first (I4): never looped, never truncated; the path is named.
  const cycle = oneLevel ? undefined : raw.find((row) => row.cycle);
  if (cycle) {
    const loop = [
      ...cycle.path.slice(cycle.path.indexOf(cycle.child_id!)),
      cycle.child_id!,
    ];
    const names = await named(loop);
    throw new StructureRefusal(
      'STRUCTURE_CYCLE',
      STRUCTURE_SENTENCES.readCycle(loop.map((id) => names.get(id) ?? id)),
    );
  }
  const dead = raw.find((row) => !row.child_live);
  if (dead)
    throw new StructureRefusal(
      'STRUCTURE_UNAVAILABLE',
      STRUCTURE_SENTENCES.unavailable(await nameOf(dead.list_id)),
    );
  if (
    !oneLevel &&
    raw.some(
      (row) => row.child_id !== null && row.level >= STRUCTURE_MAXIMUM_DEPTH,
    )
  )
    throw new StructureRefusal(
      'STRUCTURE_TOO_DEEP',
      STRUCTURE_SENTENCES.deep(await nameOf(recordId)),
    );
  const unmade = raw.find(
    (row) => row.batch !== null && decimalFraction(row.batch).n <= 0n,
  );
  if (unmade)
    throw new StructureRefusal(
      'STRUCTURE_BATCH',
      STRUCTURE_SENTENCES.batch(await nameOf(unmade.list_id)),
    );
  const empty = raw.find((row) => row.quantity === null || row.num === null);
  if (empty)
    throw new StructureRefusal(
      'STRUCTURE_QUANTITY',
      STRUCTURE_SENTENCES.quantity(await nameOf(empty.list_id)),
    );
  const scale = storage.scale(storage.lines, storage.binding.quantity) + 4;
  const asked = decimalFraction(requested);
  return indented(raw).map((row) => {
    const num = decimalFraction(row.num!);
    const den = decimalFraction(row.den!);
    // (num.n / num.d) / (den.n / den.d) × (asked.n / asked.d), exact.
    const n = num.n * den.d * asked.n;
    const d = num.d * den.n * asked.d;
    return {
      level: row.level,
      path: row.path,
      linePath: row.trail,
      lineId: row.line_id,
      listId: row.list_id,
      itemId: row.item_id,
      childId: row.child_id,
      quantityPer: row.quantity!,
      exact: { numerator: n.toString(), denominator: d.toString() },
      extended: roundedDecimal(n, d, scale),
      explode: row.explode,
    };
  });
}

/**
 * Every level below list `recordId` in `company` (design §4.3), in indented
 * order. `quantity` (default 1) multiplies every row. Refused by name: the
 * list itself archived, in another company or missing, a cycle, an archived or unavailable sub-list, more than eight levels, more
 * than 5 000 rows, a "makes" quantity of zero or less, a line without a
 * quantity.
 */
export async function explodeStructure(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  binding: StructureBinding,
  input: { recordId: string; company: string; quantity?: string },
): Promise<readonly StructureRow[]> {
  const storage = new StructureStorage(target, binding);
  await requireLiveRoot(client, storage, input.company, input.recordId);
  const raw = await walk(
    client,
    storage,
    input.company,
    input.recordId,
    STRUCTURE_MAXIMUM_DEPTH,
  );
  return rowsOf(
    client,
    storage,
    input.company,
    input.recordId,
    raw,
    input.quantity ?? '1',
    false,
  );
}

/**
 * One level: the live lines of list `recordId` in `company`, each with its
 * quantity per one list ÷ the list's "makes" quantity. A line naming an
 * archived or unavailable sub-list refuses, as in the full explosion.
 */
export async function structureComponents(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  binding: StructureBinding,
  input: { recordId: string; company: string; quantity?: string },
): Promise<readonly StructureRow[]> {
  const storage = new StructureStorage(target, binding);
  await requireLiveRoot(client, storage, input.company, input.recordId);
  const raw = await walk(client, storage, input.company, input.recordId, 1);
  return rowsOf(
    client,
    storage,
    input.company,
    input.recordId,
    raw,
    input.quantity ?? '1',
    true,
  );
}

/**
 * A loop already stored when a structure is declared or changed (design read
 * finding 4): lines entered before the member was activated were never
 * checked. Returns the loop as list names (`[A, B, A]`), or null. Read under
 * the storage the rows were written with: a link or table that does not exist
 * there yet holds no rows, so it adds no edge. Every company is read.
 */
export async function storedStructureCycle(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  binding: StructureBinding,
): Promise<readonly string[] | null> {
  const has = (entityId: string) =>
    target.entities.some((e) => e.entityId === entityId && e.legalEntity);
  const linked = (relationId: string | undefined, source: string) =>
    relationId !== undefined &&
    target.relations.some(
      (r) => r.relationId === relationId && r.sourceEntityId === source,
    );
  if (
    !has(binding.entity) ||
    !has(binding.lineEntity) ||
    !linked(binding.lines, binding.lineEntity) ||
    !linked(binding.child, binding.lineEntity) ||
    !target.entities
      .find((e) => e.entityId === binding.entity)!
      .columns.some((c) => c.canonicalFieldId === binding.title)
  )
    return null;
  const itemHop =
    linked(binding.item, binding.lineEntity) &&
    linked(binding.makes, binding.entity);
  const reading = (
    itemHop
      ? binding
      : Object.fromEntries(
          Object.entries(binding).filter(
            ([key]) => key !== 'item' && key !== 'makes',
          ),
        )
  ) as StructureBinding;
  const storage = new StructureStorage(target, reading);
  const { list, lines } = storage;
  // Every live list that lies on a loop: it reaches itself through live
  // lines and live lists of its own company (set semantics: terminates).
  const edges = `
       SELECT l.${storage.company(lines)} AS company,
              l.${storage.relation(lines, reading.lines)} AS parent,
              n.next
         FROM ${storage.table(lines)} l
        CROSS JOIN LATERAL (
          SELECT l.${storage.relation(lines, reading.child)} AS next
           WHERE l.${storage.relation(lines, reading.child)} IS NOT NULL${
             itemHop
               ? `
          UNION ALL
          SELECT m.${storage.id(list)}
            FROM ${storage.table(list)} m
           WHERE ${pinned('m')}
             AND m.${storage.company(list)} = l.${storage.company(lines)}
             AND m.${storage.archived(list)} IS NULL
             AND m.${storage.relation(list, reading.makes!)} =
                 l.${storage.relation(lines, reading.item!)}`
               : ''
           }
        ) n
         JOIN ${storage.table(list)} p
           ON p.${storage.id(list)} = l.${storage.relation(lines, reading.lines)}
          AND ${pinned('p')}
          AND p.${storage.company(list)} = l.${storage.company(lines)}
          AND p.${storage.archived(list)} IS NULL
         JOIN ${storage.table(list)} c
           ON c.${storage.id(list)} = n.next
          AND ${pinned('c')}
          AND c.${storage.company(list)} = l.${storage.company(lines)}
          AND c.${storage.archived(list)} IS NULL
        WHERE ${pinned('l')}
          AND l.${storage.archived(lines)} IS NULL`;
  const found = await client.query<{ company: string; start: string }>(
    `WITH RECURSIVE e AS (${edges}),
     reach(company, start, node) AS (
       SELECT company, parent, next FROM e
       UNION
       SELECT r.company, r.start, e.next
         FROM reach r
         JOIN e ON e.company = r.company AND e.parent = r.node
     )
     SELECT company::text AS company, start::text AS start
       FROM reach WHERE start = node
      ORDER BY 1, 2
      LIMIT 1`,
  );
  const loop = found.rows[0];
  if (!loop) return null;
  // Name it: the shortest way from one of its own lines back to itself.
  const firstHops = await client.query<{ next: string }>(
    `WITH e AS (${edges})
     SELECT next::text AS next FROM e
      WHERE company = $1::uuid AND parent = $2::uuid
      ORDER BY 1`,
    [loop.company, loop.start],
  );
  let best: readonly string[] | null = null;
  for (const { next } of firstHops.rows) {
    const path = await structurePath(
      client,
      storage,
      loop.company,
      next,
      loop.start,
    );
    if (path && (best === null || path.length + 1 < best.length))
      best = [loop.start, ...path];
  }
  const ids = best ?? [loop.start, loop.start];
  const names = await structureNames(client, storage, loop.company, ids);
  return ids.map((id) => names.get(id) ?? 'A list');
}
