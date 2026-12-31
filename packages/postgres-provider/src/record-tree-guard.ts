/**
 * RECORD-TREE-1: a record never stands inside itself, nor in two places of one
 * tree, nor deeper than its limit. Asked after the row is written and inside
 * the write's own transaction, by the functions that write a row, on what is
 * stored then: no writer has to say what it changed.
 *
 * One transaction advisory key per tenant, environment, company and tree comes
 * first. Of two people who move at once the second waits, then sees the first's
 * place under READ COMMITTED. A new record has nothing under it and can close no
 * loop: it takes the key shared, so that two new ones never wait for each other
 * and only a move meanwhile, which could make the tree too deep, does.
 *
 * The sentences name no record: whoever writes may not be allowed to open what
 * stands between.
 */
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  pinnedRecordTrees,
  RECORD_TREE_LEVELS,
  type BoundRecordTree,
} from '../../canonical-model/src/record-tree.js';
import {
  aboveSql,
  filledSql,
  treeTypes,
  walkBelow,
} from './record-tree-walk.js';

export const RECORD_TREE_REFUSED = 'MODULE_RECORD_TREE_REFUSED';
export const RECORD_TREE_SENTENCES = {
  loop: (tree: string) =>
    `This cannot stand there: the place is this record itself or lies under it in “${tree}”. Choose another place, or move that one out first.`,
  two: (tree: string, places: readonly string[]) =>
    `In “${tree}” a record stands in one place at a time. This one would stand in ${places.join(' and in ')}. Leave only one of them filled in.`,
  deep: (tree: string) =>
    `“${tree}” goes ${String(RECORD_TREE_LEVELS)} levels deep, and this would go deeper. Choose a place further up.`,
} as const;

/**
 * The key of the part of a tree a record is in: its company's, or that of the
 * records all companies share. A record of a company may stand in a shared one,
 * so it holds that part too, but only shared: it can close no loop there, and
 * two companies wait for each other only while a shared record moves. The key of
 * the shared part always comes first.
 */
async function holdTree(
  client: PoolClient,
  tree: BoundRecordTree,
  company: string | null,
  created: boolean,
): Promise<void> {
  const hold = (part: string, shared: boolean) =>
    client.query(
      `SELECT pg_advisory_xact_lock${shared ? '_shared' : ''}(hashtextextended(
         'northstar.record-tree:' || north_star_internal.trusted_tenant_id()::text
         || '|' || north_star_internal.trusted_environment_id()::text
         || '|' || $1::text || '|' || $2::text, 0))`,
      [part, tree.treeId],
    );
  await hold('every company', created || company !== null);
  if (company !== null) await hold(company, created);
}

/** Before a link of a saved record is changed and any row is locked for it: the
 * keys of the trees its type stands in, in one order. Without it two who move
 * two records into each other would each hold the row the other needs.
 * `company`: null where all companies share the record. */
export async function holdTreesOf(
  client: PoolClient,
  surfacePayload: unknown,
  entityId: string,
  company: string | null,
): Promise<void> {
  for (const tree of pinnedRecordTrees(surfacePayload))
    if (tree.links.some(({ from }) => from === entityId))
      await holdTree(client, tree, company, false);
}

/** The refusal in words, or null. `written`: the links this write may have
 * changed; none given, any. */
export async function recordTreeRefused(
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  surfacePayload: unknown,
  entityId: string,
  recordId: string,
  /** Of the written record; undefined where its writer does not say it. */
  company: string | null | undefined,
  how: {
    readonly created?: boolean;
    readonly written?: readonly string[];
  } = {},
): Promise<string | null> {
  for (const tree of pinnedRecordTrees(surfacePayload)) {
    const { written } = how;
    if (
      !tree.links.some(
        ({ from, relationId }) =>
          from === entityId && (!written || written.includes(relationId)),
      )
    )
      continue;
    const types = treeTypes(storage, tree);
    const at = types.findIndex((type) => type.entityId === entityId);
    const type = types[at]!;
    const stored = await client.query<{
      company: string | null;
      above: (string | null)[];
    }>(filledSql(type, '$1::uuid', '$2::uuid'), [
      recordId,
      type.company === null ? null : (company ?? null),
    ]);
    const row = stored.rows[0];
    // The same ID in two companies and a writer that names none: never guessed.
    if (!row || stored.rows.length > 1)
      throw new Error('record tree guard cannot tell the written row');
    const filled = type.links.filter((_, k) => row.above[k] !== null);
    if (filled.length === 0) continue;
    if (filled.length > 1)
      return RECORD_TREE_SENTENCES.two(
        tree.label,
        filled.map(
          ({ relationId }) =>
            `“${tree.links.find((link) => link.relationId === relationId)!.toLabel}”`,
        ),
      );
    await holdTree(client, tree, row.company, how.created === true);
    const level = await client.query<{ level: string }>(
      "SELECT current_setting('transaction_isolation') AS level",
    );
    if (level.rows[0]?.level !== 'read committed')
      throw new Error(
        'record tree guard requires a read committed transaction',
      );
    const { rows } = await client.query<{ up: number; met: boolean }>(
      `WITH RECURSIVE ${aboveSql('above', types, at, '$1::uuid', '$2::uuid')}
       SELECT max(d) AS up,
              bool_or(d > 0 AND t = ${String(at)} AND id = $1::uuid) AS met
         FROM above`,
      [recordId, row.company],
    );
    const walk = rows[0]!;
    if (walk.met) return RECORD_TREE_SENTENCES.loop(tree.label);
    // A new record has nothing under it.
    const down = how.created
      ? 0
      : (await walkBelow(client, types, at, recordId, row.company)).reduce(
          (deepest, { d }) => Math.max(deepest, d),
          0,
        );
    if (walk.up + 1 + down > RECORD_TREE_LEVELS)
      return RECORD_TREE_SENTENCES.deep(tree.label);
  }
  return null;
}
