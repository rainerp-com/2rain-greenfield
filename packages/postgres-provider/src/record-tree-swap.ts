/**
 * RECORD-TREE-1: a tree made of links that hold records already is checked in
 * the switch to the release that brings it, on the switch's own transaction and
 * after the live pointer is locked: a module write holds that pointer, so no
 * move of the old release, which had no guard, is half done or lands unseen.
 * What does not fit refuses the switch, and nothing is changed for anybody.
 */
import { PROJECTION_FAMILY_IDS } from '@north-star/compiler';
import type { PoolClient } from 'pg';

import type { StorageTargetPayloadV1 } from '../../compiler/src/index.js';
import {
  bindRecordTrees,
  RECORD_TREE_LEVELS,
} from '../../canonical-model/src/record-tree.js';
import { treeTypes } from './record-tree-walk.js';

export const RECORD_TREE_STORED = 'CUSTOMIZE_RECORD_TREE_STORED';
const FAULTS = {
  two: (tree: string) =>
    `A record stands in two places of the tree “${tree}”. Leave one of its places filled in, then switch again. Nothing was changed.`,
  loop: (tree: string) =>
    `A record stands inside itself in the tree “${tree}”, directly or through others. Move one of them out, then switch again. Nothing was changed.`,
  deep: (tree: string) =>
    `The tree “${tree}” would go deeper than ${String(RECORD_TREE_LEVELS)} levels. Move the lowest records further up, then switch again. Nothing was changed.`,
} as const;

/** Every save of the company waits behind the switch while the check runs, so it
 * has a limit of its own, for all trees together; 200,000 records take about a
 * second. */
const CHECK_LIMIT_MILLISECONDS = 5_000;
const TOO_LONG = (tree: string) =>
  `The records that are there already could not be checked for the tree “${tree}” in ${String(CHECK_LIMIT_MILLISECONDS / 1_000)} seconds, so it was not switched on. Nothing was changed. Switch again when fewer people are at work.`;

export class RecordTreeStoredRefusal extends Error {
  readonly code: typeof RECORD_TREE_STORED | 'CUSTOMIZE_MUSTS_LACKING' =
    RECORD_TREE_STORED;
}

export interface StoredRelease {
  readonly release_id: string;
  readonly content_hash: string;
  readonly desired_state: Buffer;
}
export async function assertStoredTreesFit(
  client: Pick<PoolClient, 'query'>,
  scope: { readonly tenantId: string; readonly environmentId: string },
  liveReleaseId: string,
  targetReleaseId: string,
): Promise<void> {
  const ends = performance.now() + CHECK_LIMIT_MILLISECONDS;
  const { rows } = await client.query<StoredRelease>(
    `SELECT release.release_id, release.content_hash, revision.desired_state
       FROM platform.tenant_releases AS release
       JOIN platform.app_package_revisions AS revision
         ON revision.tenant_id = release.tenant_id
        AND revision.revision_id = release.app_package_revision_id
      WHERE release.tenant_id = $1 AND release.environment_id = $2
        AND release.release_id = ANY($3::uuid[])
        AND (release.release_id <> $4::uuid
             OR position('"recordTrees"'::bytea IN revision.desired_state) > 0)`,
    [
      scope.tenantId,
      scope.environmentId,
      [liveReleaseId, targetReleaseId],
      targetReleaseId,
    ],
  );
  const target = rows.find((one) => one.release_id === targetReleaseId);
  if (!target) return;
  const links = (row: StoredRelease | undefined) =>
    new Map(
      (row
        ? bindRecordTrees(JSON.parse(row.desired_state.toString('utf8')))
        : []
      ).map((tree) => [tree.treeId, tree] as const),
    );
  const before = links(rows.find((one) => one.release_id === liveReleaseId));
  const same = (treeId: string, next: unknown) =>
    JSON.stringify(before.get(treeId)?.links.map((one) => one.relationId)) ===
    JSON.stringify(next);
  const changed = [...links(target).values()].filter(
    (tree) =>
      !same(
        tree.treeId,
        tree.links.map((one) => one.relationId),
      ),
  );
  if (!changed.length) return;
  const storage = await storageOf(client, target);
  const limits = await client.query<{ was: string }>(
    "SELECT current_setting('statement_timeout') AS was",
  );
  const limit = (to: string) =>
    client.query("SELECT set_config('statement_timeout', $1, true)", [to]);
  for (const tree of changed) {
    // One end for all trees together: a limit of a statement starts anew.
    const left = Math.ceil(ends - performance.now());
    if (left <= 0) throw new RecordTreeStoredRefusal(TOO_LONG(tree.label));
    await limit(String(left));
    const fault = await client
      .query<{ fault: keyof typeof FAULTS | null }>(
        'SELECT north_star_internal.record_tree_fault($1::jsonb, $2) AS fault',
        [JSON.stringify(treeTypes(storage, tree)), RECORD_TREE_LEVELS],
      )
      .catch((error: unknown) => {
        // Never skipped: a check that is not finished refuses the switch.
        if ((error as { code?: unknown }).code === '57014')
          throw new RecordTreeStoredRefusal(TOO_LONG(tree.label));
        throw error;
      });
    const said = fault.rows[0]!.fault;
    if (said !== null)
      throw new RecordTreeStoredRefusal(FAULTS[said](tree.label));
  }
  await limit(limits.rows[0]!.was);
}

/** The names a release gives its record types and links in the database. */
export async function storageOf(
  client: Pick<PoolClient, 'query'>,
  release: StoredRelease,
): Promise<StorageTargetPayloadV1> {
  const artifacts = new Map(
    (
      await client.query<{ content_hash: string; canonical_bytes: Buffer }>(
        'SELECT content_hash, canonical_bytes FROM platform.read_tenant_release_artifacts($1)',
        [release.release_id],
      )
    ).rows.map((one) => [one.content_hash, one.canonical_bytes]),
  );
  const decode = (hash: string | undefined): Record<string, unknown> => {
    const bytes = hash === undefined ? undefined : artifacts.get(hash);
    if (!bytes)
      throw new TypeError(
        `release ${release.release_id} lacks an artifact of its storage`,
      );
    return JSON.parse(bytes.toString('utf8')) as Record<string, unknown>;
  };
  const manifest = decode(release.content_hash) as {
    readonly projections: readonly {
      readonly familyId: string;
      readonly artifactRoot: string;
    }[];
  };
  const root = decode(
    manifest.projections.find(
      (one) => one.familyId === PROJECTION_FAMILY_IDS.storageTarget,
    )?.artifactRoot,
  );
  const chunks = (root.chunks ?? []) as readonly { contentHash: string }[];
  const parts = chunks.length
    ? chunks.map(({ contentHash }) => decode(contentHash))
    : [root];
  const all = (key: 'entities' | 'relations') =>
    parts.flatMap((part) => (part[key] ?? []) as readonly unknown[]);
  return {
    entities: all('entities'),
    relations: all('relations'),
  } as unknown as StorageTargetPayloadV1;
}
