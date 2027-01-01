/**
 * BOM-3a: a list never contains itself (`docs/design-notes/BOM-PLANNING.md`
 * §4.2, invariant I4; design read amendment 9).
 *
 * Every write that can add an edge between two lists of one structure type
 * runs here, on the interpreter's single line-write path, inside the write's
 * own transaction and before anything is written:
 *
 * - a line created with its Sub-list link set (a person, an import, a form
 *   fill, a docgen or line-fill line, a record template: all create through
 *   the lines' create operation);
 * - the Sub-list link set later on a line (LINK-SET-LATER, FAB-GAPS-2);
 * - an archived line restored with its Sub-list link set;
 * - a line that goes to another list with what it names (LINES-MOVE-1);
 * - an archived list restored (its own live lines' edges, and every edge into
 *   it, become live again).
 *
 * Each takes one transaction advisory key per (tenant, environment, company,
 * structure type) first, so two concurrent edges A→B and B→A serialize; the
 * check then reads under READ COMMITTED and sees the other's committed edge
 * (D7). A refusal names the path.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  STRUCTURE_SENTENCES,
  structureBindings,
  type StructureBinding,
} from '../../canonical-model/src/structure.js';
import {
  StructureStorage,
  structureNames,
  structurePath,
} from './structure-read.js';

export const STRUCTURE_CYCLE_REFUSED = 'STRUCTURE_CYCLE';

export interface StructureWrite {
  readonly effectKind: string;
  readonly entityId: string;
  readonly recordId: string;
  /** A create's relation inputs (its parent link and Sub-list link). */
  readonly relations: Readonly<Record<string, unknown>>;
  /** A link set's relation and new target. */
  readonly linkSet?:
    { readonly relationId: string; readonly target: string | null } | undefined;
  /** The list a line goes to: what it names is named there from now on. */
  readonly movedTo?: string | undefined;
  /** The write's STORED company (read only when the write adds an edge). */
  readonly company: () => Promise<string | null>;
}

const LINE_WRITES = new Set([
  'createRecordEffect',
  'updateRecordEffect',
  'setRelationEffect',
  'restoreRecordEffect',
]);

/**
 * The edges (list → list) this write would make live, if any. A line names a
 * list through its Sub-list link and, when the structure declares both an
 * item on the lines and the item a list makes, through its item: the live
 * lists that make that item (two items whose lists name each other loop the
 * same way, design read H1).
 */
async function edgesOf(
  client: PoolClient,
  storage: StructureStorage,
  binding: StructureBinding,
  write: StructureWrite,
  company: string,
): Promise<readonly (readonly [string, string])[]> {
  const { lines, list } = storage;
  const parentColumn = storage.relation(lines, binding.lines);
  const childColumn = storage.relation(lines, binding.child);
  const itemLinks =
    binding.item !== undefined && binding.makes !== undefined
      ? {
          item: binding.item,
          makes: binding.makes,
          itemColumn: storage.relation(lines, binding.item),
          makesColumn: storage.relation(list, binding.makes),
        }
      : null;
  const pinnedTo = (alias: string) =>
    `${alias}.tenant_id = north_star_internal.trusted_tenant_id()
          AND ${alias}.environment_id = north_star_internal.trusted_environment_id()`;
  /** The live lists of this company that make `item`. */
  const madeBy = async (item: unknown): Promise<string[]> => {
    if (typeof item !== 'string' || itemLinks === null) return [];
    const found = await client.query<{ id: string }>(
      `SELECT s.${storage.id(list)}::text AS id
         FROM ${storage.table(list)} s
        WHERE ${pinnedTo('s')}
          AND s.${storage.company(list)} = $2::uuid
          AND s.${storage.archived(list)} IS NULL
          AND s.${itemLinks.makesColumn} = $1
        ORDER BY 1`,
      [item, company],
    );
    return found.rows.map((row) => row.id);
  };
  if (write.entityId === binding.lineEntity) {
    if (write.effectKind === 'createRecordEffect') {
      const parent = write.relations[binding.lines];
      const child = write.relations[binding.child];
      if (typeof parent !== 'string') return [];
      const named = [
        ...(typeof child === 'string' ? [child] : []),
        ...(itemLinks ? await madeBy(write.relations[itemLinks.item]) : []),
      ];
      return named.map((target) => [parent, target] as const);
    }
    const set =
      write.effectKind === 'setRelationEffect' ? write.linkSet : undefined;
    const watched = [binding.child, ...(itemLinks ? [itemLinks.item] : [])];
    if (set && !watched.includes(set.relationId)) return [];
    if (
      write.effectKind === 'updateRecordEffect' &&
      write.movedTo === undefined &&
      !watched.some((relationId) => relationId in write.relations)
    )
      return [];
    const stored = await client.query<{
      parent: string;
      child: string | null;
      item: string | null;
    }>(
      `SELECT ${parentColumn}::text AS parent, ${childColumn}::text AS child,
              ${itemLinks ? `${itemLinks.itemColumn}::text` : 'NULL::text'} AS item
         FROM ${storage.table(lines)} l
        WHERE ${pinnedTo('l')}
          AND ${storage.id(lines)} = $1
          AND ${storage.company(lines)} = $2::uuid`,
      [write.recordId, company],
    );
    const row = stored.rows[0];
    if (!row) return [];
    // A restore makes the stored links live again; a set or an update
    // names a new one (and leaves the other link's edge as it was). A line that
    // goes to another list takes both with it.
    const pick = (relationId: string, storedValue: string | null) =>
      set
        ? set.relationId === relationId
          ? set.target
          : null
        : write.effectKind === 'updateRecordEffect'
          ? relationId in write.relations || write.movedTo === undefined
            ? typeof write.relations[relationId] === 'string'
              ? (write.relations[relationId] as string)
              : null
            : storedValue
          : storedValue;
    const child = pick(binding.child, row.child);
    const item = itemLinks ? pick(itemLinks.item, row.item) : null;
    const named = [...(child === null ? [] : [child]), ...(await madeBy(item))];
    const parent = write.movedTo ?? row.parent;
    return named.map((target) => [parent, target] as const);
  }
  if (
    write.entityId === binding.entity &&
    write.effectKind === 'restoreRecordEffect'
  ) {
    // Restoring a list: every edge through it becomes live again. A cycle
    // through it exists exactly when it reaches itself, so check each list
    // its live lines name against it.
    const named = await client.query<{
      child: string | null;
      item: string | null;
    }>(
      `SELECT DISTINCT l.${childColumn}::text AS child,
              ${itemLinks ? `l.${itemLinks.itemColumn}::text` : 'NULL::text'} AS item
         FROM ${storage.table(lines)} l
        WHERE ${pinnedTo('l')}
          AND l.${parentColumn} = $1
          AND l.${storage.company(lines)} = $2::uuid
          AND l.${storage.archived(lines)} IS NULL
        ORDER BY 1, 2`,
      [write.recordId, company],
    );
    const targets = new Set<string>();
    for (const row of named.rows) {
      if (row.child !== null) targets.add(row.child);
      for (const made of await madeBy(row.item)) targets.add(made);
    }
    return [...targets]
      .sort()
      .map((target) => [write.recordId, target] as const);
  }
  if (
    itemLinks &&
    write.entityId === binding.entity &&
    write.effectKind === 'setRelationEffect' &&
    write.linkSet?.relationId === itemLinks.makes &&
    typeof write.linkSet.target === 'string'
  ) {
    // A list that now makes an item: every live line naming that item
    // names this list.
    const naming = await client.query<{ parent: string }>(
      `SELECT DISTINCT l.${parentColumn}::text AS parent
         FROM ${storage.table(lines)} l
        WHERE ${pinnedTo('l')}
          AND l.${storage.company(lines)} = $2::uuid
          AND l.${storage.archived(lines)} IS NULL
          AND l.${itemLinks.itemColumn} = $1
        ORDER BY 1`,
      [write.linkSet.target, company],
    );
    return naming.rows.map((row) => [row.parent, write.recordId] as const);
  }
  return [];
}

/**
 * Refuse the write when it would let a list contain itself, with the design's
 * sentence. `refuse` builds the interpreter's typed error.
 */
export async function requireAcyclicStructure(
  client: PoolClient,
  target: StorageTargetPayloadV1,
  catalog: unknown,
  write: StructureWrite,
  refuse: (code: string, message: string) => Error,
): Promise<void> {
  if (!LINE_WRITES.has(write.effectKind)) return;
  for (const { binding } of structureBindings(catalog)) {
    const relevant =
      write.entityId === binding.lineEntity ||
      (write.entityId === binding.entity &&
        (write.effectKind === 'restoreRecordEffect' ||
          write.effectKind === 'setRelationEffect'));
    if (!relevant) continue;
    const company = await write.company();
    if (company === null)
      throw new Error('structure guard could not resolve the write company');
    const storage = new StructureStorage(target, binding);
    // Serialize every edge write of this structure type in this company
    // before reading: the second of two concurrent writes waits here, then
    // sees the first's committed edge.
    await client.query(
      `SELECT pg_advisory_xact_lock(hashtextextended(
         'northstar.structure:' || north_star_internal.trusted_tenant_id()::text
         || '|' || north_star_internal.trusted_environment_id()::text
         || '|' || $1::text || '|' || $2::text, 0))`,
      [company, binding.entity],
    );
    const edges = await edgesOf(client, storage, binding, write, company);
    if (edges.length === 0) continue;
    const level = await client.query<{ level: string }>(
      "SELECT current_setting('transaction_isolation') AS level",
    );
    if (level.rows[0]?.level !== 'read committed')
      throw new Error('structure guard requires a read committed transaction');
    for (const [parent, child] of edges) {
      const path = await structurePath(
        client,
        storage,
        company,
        child,
        parent,
        write.entityId === binding.entity ? write.recordId : null,
      );
      if (path === null) continue;
      const names = await structureNames(client, storage, company, [
        parent,
        ...path,
      ]);
      const name = (id: string) => names.get(id) ?? 'This list';
      throw refuse(
        STRUCTURE_CYCLE_REFUSED,
        parent === child
          ? STRUCTURE_SENTENCES.self(name(parent))
          : STRUCTURE_SENTENCES.cycle(
              name(parent),
              name(child),
              path.map(name),
            ),
      );
    }
  }
}
