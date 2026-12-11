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
  /** The write's STORED company (read only when the write adds an edge). */
  readonly company: () => Promise<string | null>;
}

const LINE_WRITES = new Set([
  'createRecordEffect',
  'updateRecordEffect',
  'setRelationEffect',
  'restoreRecordEffect',
]);

/** The edges (list → sub-list) this write would make live, if any. */
async function edgesOf(
  client: PoolClient,
  storage: StructureStorage,
  binding: StructureBinding,
  write: StructureWrite,
  company: string,
): Promise<readonly (readonly [string, string])[]> {
  const { lines } = storage;
  const parentColumn = storage.relation(lines, binding.lines);
  const childColumn = storage.relation(lines, binding.child);
  if (write.entityId === binding.lineEntity) {
    if (write.effectKind === 'createRecordEffect') {
      const parent = write.relations[binding.lines];
      const child = write.relations[binding.child];
      return typeof parent === 'string' && typeof child === 'string'
        ? [[parent, child]]
        : [];
    }
    const linkChild =
      write.effectKind === 'setRelationEffect'
        ? write.linkSet?.relationId === binding.child
          ? write.linkSet.target
          : null
        : write.effectKind === 'updateRecordEffect'
          ? typeof write.relations[binding.child] === 'string'
            ? (write.relations[binding.child] as string)
            : null
          : undefined;
    if (linkChild === null) return [];
    const stored = await client.query<{ parent: string; child: string | null }>(
      `SELECT ${parentColumn}::text AS parent, ${childColumn}::text AS child
         FROM ${storage.table(lines)}
        WHERE tenant_id = north_star_internal.trusted_tenant_id()
          AND environment_id = north_star_internal.trusted_environment_id()
          AND ${storage.id(lines)} = $1
          AND ${storage.company(lines)} = $2::uuid`,
      [write.recordId, company],
    );
    const row = stored.rows[0];
    if (!row) return [];
    // A restore makes the stored link live again; a set names a new one.
    const child = linkChild ?? row.child;
    return child === null ? [] : [[row.parent, child]];
  }
  if (
    write.entityId === binding.entity &&
    write.effectKind === 'restoreRecordEffect'
  ) {
    // Restoring a list: every edge through it becomes live again. A cycle
    // through it exists exactly when it reaches itself, so check each of its
    // live lines' sub-lists against it.
    const children = await client.query<{ child: string }>(
      `SELECT DISTINCT l.${childColumn}::text AS child
         FROM ${storage.table(lines)} l
        WHERE l.tenant_id = north_star_internal.trusted_tenant_id()
          AND l.environment_id = north_star_internal.trusted_environment_id()
          AND l.${parentColumn} = $1
          AND l.${storage.company(lines)} = $2::uuid
          AND l.${storage.archived(lines)} IS NULL
          AND l.${childColumn} IS NOT NULL
        ORDER BY 1`,
      [write.recordId, company],
    );
    return children.rows.map((row) => [write.recordId, row.child] as const);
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
        write.effectKind === 'restoreRecordEffect');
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
