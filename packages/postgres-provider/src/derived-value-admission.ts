import { pricedValues } from '../../canonical-model/src/starting-value-schema.js';
import { canonicalize, type QuantityEntry } from '@north-star/canonical-model';
import type { Pool, PoolClient } from 'pg';

import { PROJECTION_FAMILY_IDS } from '../../compiler/src/protocol.js';
import type { ParsedRelease } from './composed-application-runtime.js';
import { MODULE_STORAGE_MIGRATION_LOCK } from '../../platform-runtime/src/module-storage-transition.js';

/**
 * ADR-0094 gaps b and c, at the Customize admission site (X12 ships the
 * member, so the check ships with it). A STORED computation -- a derived
 * value, a total, a create-only field -- that a change adds, alters or
 * removes is refused while the record type it governs already holds rows in
 * this tenant environment: those rows were written under the old rule and
 * nothing recomputes them (no derived backfill before s5).
 *
 * COPY-LEFT-1: a total that is worked out when it is looked at is not such a
 * computation: no record holds it, and the first look after the change goes
 * live counts the records that were there before it. It is asked for only where
 * a stored rule reads it, by itself or through another figure.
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
      // LOOKUP-KEEP-1: a starting value is written once and then kept, so a
      // record saved under another rule, or none, is not stale.
      pricedValues(
        (Array.isArray(entries) ? entries : []) as readonly object[],
      ).map((entry) => [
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
  for (const key of [
    'derivedDecimals',
    'resolvedValues',
    'rollups',
    'createOnlyFields',
  ]) {
    const before = read(parentDefinition, key);
    const after = read(candidateDefinition, key);
    for (const fieldId of new Set([...before.keys(), ...after.keys()])) {
      const old = before.get(fieldId);
      const next = after.get(fieldId);
      if (old && next && JSON.stringify(old) === JSON.stringify(next)) continue;
      if (
        key === 'rollups' &&
        ((old && next && sameTotal(old, next)) ||
          !(
            (old && heldByARecord(parentDefinition, old)) ||
            (next && heldByARecord(candidateDefinition, next))
          ))
      )
        continue;
      if (
        (!old && keepsWhatWasTyped(key, next!, parentDefinition)) ||
        (!next && keepsWhatWasTyped(key, old!, candidateDefinition))
      )
        continue;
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

/**
 * COPY-LEFT-1: whether a saved record holds something made of this total: the
 * total itself, or a value that is worked out when a record is saved and reads
 * it, through as many figures as there are between them.
 */
function heldByARecord(
  definition: unknown,
  total: Readonly<Record<string, unknown>>,
): boolean {
  if (total.materialize !== 'onRead') return true;
  const rowsOf = (key: string) => {
    const rows = (definition as Record<string, unknown> | null)?.[key];
    return (Array.isArray(rows) ? rows : []) as readonly Readonly<
      Record<string, unknown>
    >[];
  };
  const reads = (rule: Readonly<Record<string, unknown>>, id: unknown) =>
    JSON.stringify({ ...rule, fieldId: null }).includes(JSON.stringify(id));
  const figures = [...rowsOf('rollups'), ...rowsOf('derivedTotals')];
  const made = new Set<unknown>([total.fieldId]);
  for (const id of made)
    for (const figure of figures)
      if (reads(figure, id)) made.add(figure.fieldId);
  return ['derivedDecimals', 'resolvedValues', 'createOnlyFields'].some((key) =>
    rowsOf(key).some((rule) => [...made].some((id) => reads(rule, id))),
  );
}

/**
 * TOTALS-RULE-1: two totals that differ only in how many records they may count.
 * No saved record holds a total, and one that has more records is refused by
 * name where they are counted. A limit on what is taken raises that number, and
 * taking the change back lowers it, on types that have records.
 */
function sameTotal(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): boolean {
  const rule = (total: Readonly<Record<string, unknown>>) =>
    JSON.stringify(
      Object.entries(total).filter(([name]) => name !== 'maximumLines'),
    );
  return rule(before) === rule(after);
}

/**
 * PRICE-LIST-ANY-1 (ADR-0094, amendment on gap b): a rule that begins, or ends
 * again, on a field people type on the other side of the change, and that says
 * what happens to saved records: they keep what they have. `other` is the
 * definition without the rule. A changed formula, a total, a price of a list
 * and a priced line are never such a rule: what is saved was worked out.
 */
function keepsWhatWasTyped(
  key: string,
  entry: Readonly<Record<string, unknown>>,
  other: unknown,
): boolean {
  if (
    entry.keepsSaved !== true ||
    entry.pricing !== undefined ||
    !['derivedDecimals', 'createOnlyFields'].includes(key)
  )
    return false;
  const rowsOf = (name: string) =>
    ((other as Record<string, unknown> | null)?.[name] ??
      []) as readonly Readonly<Record<string, unknown>>[];
  return rowsOf('fields').some(
    (field) =>
      field.fieldId === entry.fieldId &&
      field.lifecycle !== 'retired' &&
      !field.numbering,
  );
}

/**
 * What the row check reads of a release: its stored definition and the
 * artifacts its storage target is decoded from. A `ParsedRelease` and a
 * release the activation kernel loads on its swap client both provide it.
 */
export interface ReleaseStorageView {
  readonly normalizedDefinitionBytes: Uint8Array;
  readonly releaseManifest: {
    readonly projections: readonly {
      readonly familyId: string;
      readonly artifactRoot: string;
    }[];
  };
  readonly artifacts: readonly {
    readonly contentHash: string;
    readonly canonicalBytes: Uint8Array;
  }[];
}

export function releaseStorageView(release: ParsedRelease): ReleaseStorageView {
  return {
    normalizedDefinitionBytes: release.normalizedDefinitionBytes,
    releaseManifest: release.compiled.bundle.releaseManifest,
    artifacts: release.compiled.bundle.artifacts,
  };
}

/** A release's physical table of each entity it stores. */
function physicalTables(
  release: ReleaseStorageView,
): ReadonlyMap<
  string,
  { table: string; archivedAt: string; recordIdColumn: string }
> {
  const { releaseManifest, artifacts } = release;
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
  const tables = new Map<
    string,
    { table: string; archivedAt: string; recordIdColumn: string }
  >();
  for (const payload of payloads)
    for (const entity of (payload?.entities as
      | readonly {
          entityId: string;
          physicalTableName: string;
          archive?: { archivedAtColumn?: string };
          recordIdentity?: { column?: string };
        }[]
      | undefined) ?? [])
      tables.set(entity.entityId, {
        table: entity.physicalTableName,
        archivedAt: entity.archive?.archivedAtColumn ?? 'archived_at',
        recordIdColumn: entity.recordIdentity?.column ?? 'record_id',
      });
  return tables;
}

export class StoredComputationOnRowsRefusal extends Error {
  /** The refusal's name at every site: Customize, rollback, the kernel. */
  readonly code = 'CUSTOMIZE_COMPUTED_VALUE_ON_RECORDS';
  constructor(readonly entityId: string) {
    super(
      `A stored computed value cannot be added or changed on a record type that already has records (${entityId}).`,
    );
  }
}

/**
 * COPY-LEFT-1: the record types of the live release that hold records now and
 * whose stored rules this candidate changes. Asked while a change is drafted,
 * so that nobody builds on one that could not go live; approval and the swap
 * ask again. The function the swap asks, in the person's own scope.
 */
export async function recordsUnderChangedRules(
  client: Pick<PoolClient, 'query'>,
  live: ParsedRelease,
  candidate: ParsedRelease,
): Promise<readonly string[]> {
  const stored = physicalTables(releaseStorageView(live));
  const held: string[] = [];
  for (const entityId of changedStoredComputationEntities(live, candidate)) {
    const at = stored.get(entityId);
    if (!at) continue;
    const { rows } = await client.query<{ held: boolean | null }>(
      'SELECT north_star_internal.module_table_holds_live_rows($1, $2) AS held',
      [at.table, at.archivedAt],
    );
    if (rows[0]?.held === true) held.push(entityId);
  }
  return held;
}

/** A changed stored computation's table: what its rows are checked in. */
export interface GovernedTable {
  readonly entityId: string;
  readonly table: string;
  readonly archivedAt: string;
  /** Its record id column (`recordIdentity`): leftovers are left out by it. */
  readonly recordIdColumn: string;
}

/** The stored definitions' entities whose stored rules differ, sorted. */
export function changedStoredComputationEntities(
  live: Pick<ReleaseStorageView, 'normalizedDefinitionBytes'>,
  next: Pick<ReleaseStorageView, 'normalizedDefinitionBytes'>,
): readonly string[] {
  const definition = (release: typeof live) =>
    JSON.parse(new TextDecoder().decode(release.normalizedDefinitionBytes));
  return changedStoredComputations(definition(live), definition(next));
}

/**
 * The tables whose rows a move from `live` to `next` would leave under a
 * stale stored rule: the physical table EITHER release names for each
 * entity whose stored rule changes (X12 fix round 2: a table a rolled-back
 * release left behind can still hold rows, and the materializer reuses it).
 * Whether a named table exists is the row check's question, not this one's.
 * Empty when no stored computation changes.
 */
export function storedComputationTables(
  live: ReleaseStorageView | ParsedRelease,
  next: ReleaseStorageView | ParsedRelease,
): readonly GovernedTable[] {
  const view = (release: ReleaseStorageView | ParsedRelease) =>
    'compiled' in release ? releaseStorageView(release) : release;
  const changed = changedStoredComputationEntities(view(live), view(next));
  if (!changed.length) return [];
  const named = [physicalTables(view(live)), physicalTables(view(next))];
  const governed: GovernedTable[] = [];
  const seen = new Set<string>();
  const name = /^[a-z_][a-z0-9_]{0,62}$/u;
  for (const entityId of changed)
    for (const tables of named) {
      const stored = tables.get(entityId);
      if (!stored) continue;
      if (
        !name.test(stored.table) ||
        !name.test(stored.archivedAt) ||
        !name.test(stored.recordIdColumn)
      )
        throw new TypeError(`unexpected physical names for ${entityId}`);
      const key = `${stored.table}\u0000${stored.archivedAt}\u0000${stored.recordIdColumn}`;
      if (seen.has(key)) continue;
      seen.add(key);
      governed.push({ entityId, ...stored });
    }
  return governed;
}

/**
 * Refuses (by name) when any governed table holds a LIVE row in this tenant
 * environment; a named table that does not exist holds none (confirmed, not
 * assumed). Release verification archives every probe record it creates,
 * so archived rows include those (FIRST-TENANT-OWED: a restored row keeps the
 * values stored before the rule until its next update). The approve-time
 * check, on the admin connection.
 *
 * PUBLISH-RETRY-1: `leftovers` (entity -> record ids) are the candidate
 * release's own probe records an earlier, killed check of it left live,
 * proven by their change documents (`ownLeftoverRecordIds`). They are left
 * out here only: that release's check archives them before its scenarios
 * (or refuses), and the activation kernel checks again under the swap with
 * nothing left out.
 */
export async function assertNoLiveRows(
  queryable: Pick<Pool, 'query'>,
  scope: { readonly tenantId: string; readonly environmentId: string },
  governed: readonly GovernedTable[],
  leftovers: ReadonlyMap<string, readonly string[]> = new Map(),
): Promise<void> {
  for (const { entityId, table, archivedAt, recordIdColumn } of governed) {
    const exists = await queryable.query<{ present: boolean }>(
      `SELECT to_regclass($1) IS NOT NULL AS present`,
      [`north_star_module."${table}"`],
    );
    if (!exists.rows[0]?.present) continue;
    const held = await queryable.query(
      `SELECT 1 FROM north_star_module."${table}"
        WHERE tenant_id = $1 AND environment_id = $2
          AND "${archivedAt}" IS NULL
          AND NOT ("${recordIdColumn}"::text = ANY($3::text[])) LIMIT 1`,
      [scope.tenantId, scope.environmentId, leftovers.get(entityId) ?? []],
    );
    if (held.rowCount) throw new StoredComputationOnRowsRefusal(entityId);
  }
}

/**
 * Refuses (by name) when any changed stored computation governs a record
 * type that holds a live row in this tenant environment (the approve-time
 * check; the activation kernel checks again under the swap for every caller).
 */
export async function assertStoredComputationsOnEmptyTables(
  pool: Pick<Pool, 'query'>,
  scope: { readonly tenantId: string; readonly environmentId: string },
  parent: ParsedRelease,
  candidate: ParsedRelease,
  leftovers: ReadonlyMap<string, readonly string[]> = new Map(),
): Promise<void> {
  await assertNoLiveRows(
    pool,
    scope,
    storedComputationTables(parent, candidate),
    leftovers,
  );
}

/**
 * X12 fix round 2: the kernel's check, on the swap transaction's own client
 * after the live pointer row is locked FOR UPDATE, for every activate and
 * rollback caller. It loads both releases through the trusted scope and asks
 * `module_table_holds_live_rows` (NULL: no such table) about each governed
 * table, so neither swap role reads a module table itself.
 */
export async function assertNoLiveRowsUnderSwap(
  client: Pick<PoolClient, 'query'>,
  scope: { readonly tenantId: string; readonly environmentId: string },
  liveReleaseId: string,
  targetReleaseId: string,
): Promise<void> {
  const definitions = await client.query<{
    release_id: string;
    content_hash: string;
    desired_state: Buffer;
  }>(
    `SELECT release.release_id, release.content_hash, revision.desired_state
       FROM platform.tenant_releases AS release
       JOIN platform.app_package_revisions AS revision
         ON revision.tenant_id = release.tenant_id
        AND revision.revision_id = release.app_package_revision_id
      WHERE release.tenant_id = $1 AND release.environment_id = $2
        AND release.release_id = ANY($3::uuid[])`,
    [scope.tenantId, scope.environmentId, [liveReleaseId, targetReleaseId]],
  );
  const row = (releaseId: string) => {
    const found = definitions.rows.find((r) => r.release_id === releaseId);
    if (!found)
      throw new TypeError(`release ${releaseId} is not readable at the swap`);
    return found;
  };
  const live = row(liveReleaseId);
  const target = row(targetReleaseId);
  const bytes = (r: typeof live) => ({
    normalizedDefinitionBytes: new Uint8Array(r.desired_state),
  });
  // A declaration can keep the same IDs while an owner or column changes.
  const definition = (r: typeof live) =>
    JSON.parse(r.desired_state.toString('utf8')) as {
      quantityEntries?: QuantityEntry[];
      fields: {
        fieldId: string;
        fieldType: unknown;
        lifecycle: string;
        classification: string;
        presence: string;
      }[];
      entities: {
        entityId: string;
        companyOwnership?: string;
        lifecycle: string;
      }[];
    };
  const before = definition(live),
    after = definition(target);
  const signature = (def: typeof before, b: QuantityEntry) => {
    const ids = new Set([
      b.fieldId,
      b.enteredCodeId,
      b.enteredFieldId,
      b.baseCodeId,
      ...Object.values(b.evidence),
    ]);
    return canonicalize({
      binding: b,
      fields: def.fields
        .filter((f) => ids.has(f.fieldId))
        .map((f) => [
          f.fieldId,
          f.fieldType,
          f.lifecycle,
          f.classification,
          f.presence,
        ]),
      entity: def.entities
        .filter((e) => e.entityId === b.entityId)
        .map((e) => [e.entityId, e.companyOwnership ?? null, e.lifecycle]),
    });
  };
  for (const old of before.quantityEntries ?? []) {
    const next = after.quantityEntries?.find((b) => b.fieldId === old.fieldId);
    if (next && signature(before, old) === signature(after, next)) continue;
    const result = await client.query<{ held: boolean }>(
      'SELECT north_star_internal.release_holds_measured_entry($1,$2) AS held',
      [liveReleaseId, old.fieldId],
    );
    if (result.rows[0]?.held !== false)
      throw Object.assign(
        new Error('A stored measured entry requires its release binding'),
        { code: 'UNIT_ENTRY_ROLLBACK_REFUSED' },
      );
  }
  if (!changedStoredComputationEntities(bytes(live), bytes(target)).length)
    return;
  const view = async (r: typeof live): Promise<ReleaseStorageView> => {
    const artifacts = (
      await client.query<{ content_hash: string; canonical_bytes: Buffer }>(
        'SELECT content_hash, canonical_bytes FROM platform.read_tenant_release_artifacts($1)',
        [r.release_id],
      )
    ).rows.map((artifact) => ({
      contentHash: artifact.content_hash,
      canonicalBytes: new Uint8Array(artifact.canonical_bytes),
    }));
    const manifest = artifacts.find((a) => a.contentHash === r.content_hash);
    if (!manifest)
      throw new TypeError(`release ${r.release_id} has no manifest`);
    return {
      ...bytes(r),
      releaseManifest: JSON.parse(
        new TextDecoder().decode(manifest.canonicalBytes),
      ) as ReleaseStorageView['releaseManifest'],
      artifacts,
    };
  };
  const governed = storedComputationTables(
    await view(live),
    await view(target),
  );
  if (governed.length) await holdSharedMigrationLock(client);
  for (const { entityId, table, archivedAt } of governed) {
    const held = await client.query<{ held: boolean | null }>(
      'SELECT north_star_internal.module_table_holds_live_rows($1, $2) AS held',
      [table, archivedAt],
    );
    if (held.rows[0]?.held === true)
      throw new StoredComputationOnRowsRefusal(entityId);
  }
}

/**
 * WRITE-FENCE-1 ruling A5: the probe takes ACCESS SHARE on one governed table
 * after another, while a materializer of another tenant may hold ACCESS
 * EXCLUSIVE on one and request the next. The probe first takes the SHARED
 * form of the materializer's migration lock, which the materializer takes
 * exclusively before any DDL, so the two never interleave.
 *
 * Fix round F3: it tries ONCE. The swap holds the pointer FOR UPDATE here, so
 * any wait or retry loop would hold every writer of the tenant behind a
 * migration of another tenant; on contention it ends at once as
 * lock_not_available (55P03), the swap rolls back (retryable, nothing swapped)
 * and the back-off happens outside the transaction (Customize retries the same
 * attempt).
 */
export async function holdSharedMigrationLock(
  client: Pick<PoolClient, 'query'>,
): Promise<void> {
  const result = await client.query<{ locked: boolean }>(
    'SELECT pg_try_advisory_xact_lock_shared(hashtext($1)) AS locked',
    [MODULE_STORAGE_MIGRATION_LOCK.key],
  );
  if (result.rows[0]?.locked === true) return;
  throw Object.assign(
    new Error(
      'a storage migration holds the migration lock; the swap is retried',
    ),
    { code: '55P03' },
  );
}
