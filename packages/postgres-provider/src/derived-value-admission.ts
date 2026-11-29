import type { Pool } from 'pg';

import { PROJECTION_FAMILY_IDS } from '../../compiler/src/protocol.js';
import type { ParsedRelease } from './composed-application-runtime.js';

/**
 * ADR-0094 gaps b and c, at the Customize admission site (X12 ships the
 * member, so the check ships with it). A STORED computation -- a derived
 * value, a total, a create-only field -- that a change adds, alters or
 * removes is refused while the record type it governs already holds rows in
 * this tenant environment: those rows were written under the old rule and
 * nothing recomputes them (no derived backfill before s5). A derived total is
 * computed on read, so it never needs this check.
 *
 * Returns the entity IDs whose stored rules change, sorted.
 */
export function changedStoredComputations(
  parentDefinition: unknown,
  candidateDefinition: unknown,
): readonly string[] {
  const read = (definition: unknown, key: string) => {
    const entries = (definition as Record<string, unknown> | null)?.[key];
    return new Map(
      (Array.isArray(entries) ? entries : []).map((entry) => [
        String((entry as { fieldId: unknown }).fieldId),
        entry as Record<string, unknown>,
      ]),
    );
  };
  const relations = (definition: unknown) =>
    new Map(
      (
        ((definition as Record<string, unknown> | null)?.relations as
          readonly Record<string, unknown>[] | undefined) ?? []
      ).map((relation) => [
        String(relation.relationId),
        String(
          (relation.sourceEntity as { targetId?: unknown } | undefined)
            ?.targetId,
        ),
      ]),
    );
  const entities = new Set<string>();
  for (const key of ['derivedDecimals', 'rollups', 'createOnlyFields']) {
    const before = read(parentDefinition, key);
    const after = read(candidateDefinition, key);
    for (const fieldId of new Set([...before.keys(), ...after.keys()])) {
      const old = before.get(fieldId);
      const next = after.get(fieldId);
      if (old && next && JSON.stringify(old) === JSON.stringify(next)) continue;
      for (const [entry, definition] of [
        [old, parentDefinition],
        [next, candidateDefinition],
      ] as const) {
        if (!entry) continue;
        entities.add(String(entry.entityId));
        // A total governs its lines too: their amounts are what it sums.
        if (key === 'rollups') {
          const lines = relations(definition).get(String(entry.relationId));
          if (lines) entities.add(lines);
        }
      }
    }
  }
  return [...entities].sort();
}

/** The parent release's physical table of each entity it stores. */
function physicalTables(
  release: ParsedRelease,
): ReadonlyMap<string, { table: string; archivedAt: string }> {
  const { releaseManifest, artifacts } = release.compiled.bundle;
  const reference = releaseManifest.projections.find(
    (entry) => entry.familyId === PROJECTION_FAMILY_IDS.storageTarget,
  );
  const decode = (hash: string) => {
    const artifact = artifacts.find((a) => a.contentHash === hash);
    return artifact
      ? (JSON.parse(
          new TextDecoder().decode(artifact.canonicalBytes),
        ) as Record<string, unknown>)
      : null;
  };
  const manifest = reference ? decode(reference.artifactRoot) : null;
  const chunks =
    (manifest?.chunks as { contentHash: string }[] | undefined) ?? [];
  const payloads = chunks.length
    ? chunks.map(({ contentHash }) => decode(contentHash))
    : [manifest];
  const tables = new Map<string, { table: string; archivedAt: string }>();
  for (const payload of payloads)
    for (const entity of (payload?.entities as
      | readonly {
          entityId: string;
          physicalTableName: string;
          archive?: { archivedAtColumn?: string };
        }[]
      | undefined) ?? [])
      tables.set(entity.entityId, {
        table: entity.physicalTableName,
        archivedAt: entity.archive?.archivedAtColumn ?? 'archived_at',
      });
  return tables;
}

export class StoredComputationOnRowsRefusal extends Error {
  constructor(readonly entityId: string) {
    super(
      `A stored computed value cannot be added or changed on a record type that already has records (${entityId}).`,
    );
  }
}

/** A changed stored computation's live table: what its rows are checked in. */
export interface GovernedTable {
  readonly entityId: string;
  readonly table: string;
  readonly archivedAt: string;
}

/**
 * The tables whose rows a move from `live` to `next` would leave under a
 * stale stored rule. `live` is the release whose storage holds the rows now;
 * an entity it does not store holds no rows. Empty when no stored
 * computation changes.
 */
export function storedComputationTables(
  live: ParsedRelease,
  next: ParsedRelease,
): readonly GovernedTable[] {
  const definition = (release: ParsedRelease) =>
    JSON.parse(new TextDecoder().decode(release.normalizedDefinitionBytes));
  const changed = changedStoredComputations(definition(live), definition(next));
  if (!changed.length) return [];
  const tables = physicalTables(live);
  const governed: GovernedTable[] = [];
  const name = /^[a-z_][a-z0-9_]{0,62}$/u;
  for (const entityId of changed) {
    const stored = tables.get(entityId);
    if (!stored) continue;
    if (!name.test(stored.table) || !name.test(stored.archivedAt))
      throw new TypeError(`unexpected physical names for ${entityId}`);
    governed.push({ entityId, ...stored });
  }
  return governed;
}

/**
 * Refuses (by name) when any governed table holds a LIVE row in this tenant
 * environment. Release verification archives every probe record it creates,
 * so archived rows include those (FIRST-TENANT-OWED: a restored row keeps the
 * values stored before the rule until its next update).
 */
export async function assertNoLiveRows(
  queryable: Pick<Pool, 'query'>,
  scope: { readonly tenantId: string; readonly environmentId: string },
  governed: readonly GovernedTable[],
): Promise<void> {
  for (const { entityId, table, archivedAt } of governed) {
    const held = await queryable.query(
      `SELECT 1 FROM north_star_module."${table}"
        WHERE tenant_id = $1 AND environment_id = $2
          AND "${archivedAt}" IS NULL LIMIT 1`,
      [scope.tenantId, scope.environmentId],
    );
    if (held.rowCount) throw new StoredComputationOnRowsRefusal(entityId);
  }
}

/**
 * Refuses (by name) when any changed stored computation governs a record
 * type that holds a live row in this tenant environment (the approve-time
 * check; activate and rollback run `assertNoLiveRows` again under the swap).
 */
export async function assertStoredComputationsOnEmptyTables(
  pool: Pick<Pool, 'query'>,
  scope: { readonly tenantId: string; readonly environmentId: string },
  parent: ParsedRelease,
  candidate: ParsedRelease,
): Promise<void> {
  await assertNoLiveRows(
    pool,
    scope,
    storedComputationTables(parent, candidate),
  );
}
