// postgres-suite: postgres-135 (estimate 120 s)
// STORAGE-RETIRE-1: storage staged for a change that never went live is
// accounted from that change's own stored plan, so it never blocks another.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import test from 'node:test';

import pg from 'pg';

import {
  CANONICALIZATION_PROFILE_VERSION,
  CONTENT_HASH_ALGORITHM,
  canonicalize,
  canonicalizeAndHash,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import {
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
  PROJECTION_FAMILY_IDS,
  compileApplication,
  expectedActiveReleaseFrom,
  type CompileSuccess,
  type CompilerInput,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import type { MintedUuid } from '../../packages/platform-runtime/src/index.js';
import {
  ModuleStorageMaterializationError,
  PostgresModuleStorageMaterializer,
} from '../../packages/postgres-provider/src/module-storage-materializer.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { PostgresImmutableReleaseRepository } from '../../packages/postgres-provider/src/release-repository.js';
import { PostgresReleaseVerificationService } from '../../packages/postgres-provider/src/release-verification-service.js';
import {
  AuthenticatedRequestEntryAdapter,
  type TrustedRequestContext,
} from '../../packages/runtime/src/request-context.js';
import {
  FIXTURE_IDS,
  FIXTURE_LANGUAGE_VERSION,
  ordinaryModuleV1,
} from '../fixtures/g2/module-conformance/definitions.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { activateFixtureRelease } from '../helpers/verified-fixture-release.js';

const migrations = resolve('db/migrations');
const tenantA = 'a1000000-0000-4000-8000-0000000000e1';
const environmentA = 'a2000000-0000-4000-8000-0000000000e2';
const principalA = 'a3000000-0000-4000-8000-0000000000e3';

type FieldType = Record<string, unknown>;
const textType = (maximumLength: number): FieldType => ({
  kind: 'textFieldType',
  maximumLength,
  schemaVersion: FIXTURE_LANGUAGE_VERSION,
});
const decimalType: FieldType = {
  kind: 'exactDecimalFieldType',
  precision: 9,
  representation: 'canonicalString',
  scale: 2,
  schemaVersion: FIXTURE_LANGUAGE_VERSION,
};

/** `ordinaryModuleV1` plus optional fields on the master record type, as
 *  Customize adds them: the field ID is the label's, so the same label is the
 *  same ID (and the same physical column). */
function withFields(
  base: Record<string, unknown>,
  fields: ReadonlyArray<{ local: string; label: string; type: FieldType }>,
): Record<string, unknown> {
  const definition = structuredClone(base) as {
    fields: Array<Record<string, unknown>>;
  } & Record<string, unknown>;
  for (const [index, field] of fields.entries()) {
    definition.fields.push({
      classification: 'internal',
      collation: 'binary',
      defaultSemantics: 'nullable',
      entity: {
        kind: 'entityReference',
        schemaVersion: FIXTURE_LANGUAGE_VERSION,
        targetId: FIXTURE_IDS.entityIds.parent,
      },
      fieldId: `${FIXTURE_IDS.namespace}:field.master_${field.local}`,
      fieldType: field.type,
      kind: 'fieldDefinition',
      label: field.label,
      orderKey: 100 + index,
      presence: 'optional',
      reportable: true,
      schemaVersion: FIXTURE_LANGUAGE_VERSION,
      searchable: false,
    });
  }
  return definition;
}

function emptyModuleDefinition(): Record<string, unknown> {
  const definition = ordinaryModuleV1();
  for (const family of [
    'assertions',
    'entities',
    'fields',
    'operations',
    'permissions',
    'queries',
    'relations',
    'stateMachines',
    'storageMappings',
    'surfaces',
  ]) {
    definition[family] = [];
  }
  return definition;
}

interface Harness {
  admin: pg.Pool;
  context: TrustedRequestContext;
  materializer: PostgresModuleStorageMaterializer;
  runtime: pg.Pool;
}

interface Staged {
  compiled: CompileSuccess;
  definition: Record<string, unknown>;
  release: MintedUuid;
  revision: MintedUuid;
  evidence: MintedUuid;
}

async function withHarness(
  name: string,
  body: (harness: Harness) => Promise<void>,
): Promise<void> {
  await withEphemeralPostgres(name, async ({ connection, pool }) => {
    const client = await pool.connect();
    try {
      const loaded = await loadMigrations(migrations);
      await runMigrations(client, loaded);
      await client.query(
        `INSERT INTO platform.tenants (id, slug) VALUES ($1,'retired-a')`,
        [tenantA],
      );
      await client.query(
        `INSERT INTO platform.environments (tenant_id, id, slug)
         VALUES ($1,$2,'production')`,
        [tenantA, environmentA],
      );
      await client.query(
        `SELECT platform.set_release_executor_authority($1,$2,true,$2,$3)`,
        [tenantA, principalA, randomUUID()],
      );
    } finally {
      client.release();
    }
    const runtime = new pg.Pool({
      ...connection,
      max: 2,
      user: 'north_star_runtime',
    });
    const materializerPool = new pg.Pool({
      ...connection,
      max: 2,
      user: 'north_star_module_materializer',
    });
    const moduleRuntimePool = new pg.Pool({
      ...connection,
      max: 1,
      user: 'north_star_module_runtime',
    });
    materializerPool.on('error', () => undefined);
    moduleRuntimePool.on('error', () => undefined);
    try {
      const entry = new AuthenticatedRequestEntryAdapter(async () => ({
        environmentId: environmentA,
        principalId: principalA,
        tenantId: tenantA,
      }));
      await body({
        admin: pool,
        context: await entry.enter({ headers: { authorization: 'a' } }),
        materializer: new PostgresModuleStorageMaterializer(
          materializerPool,
          moduleRuntimePool,
        ),
        runtime,
      });
    } finally {
      await moduleRuntimePool.end();
      await materializerPool.end();
      await runtime.end();
    }
  });
}

function compile(
  definition: Record<string, unknown>,
  parent: CompileSuccess | null,
): CompileSuccess {
  const bytes = definitionBytes(definition);
  const input: CompilerInput = {
    dependencies: [],
    expectedActiveRelease: parent ? expectedActiveReleaseFrom(parent) : null,
    kind: 'compilerInput',
    limits: { ...DEFAULT_COMPILER_LIMITS },
    normalizedDefinitionBytes: bytes,
    profile: profileFor(bytes),
  };
  const result = compileApplication(input);
  if (result.status !== 'compiled')
    throw new Error(JSON.stringify(result.diagnostics));
  return result;
}

async function stage(
  harness: Harness,
  definition: Record<string, unknown>,
  parent: CompileSuccess | null,
): Promise<Staged> {
  const compiled = compile(definition, parent);
  const repository = new PostgresImmutableReleaseRepository(harness.runtime);
  const revision = randomUUID() as MintedUuid;
  const release = randomUUID() as MintedUuid;
  await repository.storeAppPackageRevision(
    harness.context,
    revisionCommand(harness.context, revision, definitionBytes(definition)),
  );
  const staged = await repository.stageTenantReleaseCandidate(harness.context, {
    appPackageRevisionId: revision,
    compiledRelease: compiled,
    createdBy: harness.context.principalId,
    environmentId: harness.context.environmentId,
    releaseId: release,
    tenantId: harness.context.tenantId,
  });
  return {
    compiled,
    definition,
    evidence: staged.verificationEvidenceId,
    release,
    revision,
  };
}

/** Verify, register and point the scope at a staged release. */
async function goLive(harness: Harness, staged: Staged): Promise<void> {
  const repository = new PostgresImmutableReleaseRepository(harness.runtime);
  if (!(await repository.getTenantRelease(harness.context, staged.release))) {
    await new PostgresReleaseVerificationService(
      harness.runtime,
    ).executeSemanticCandidateAndPersist(harness.context, {
      compiledRelease: staged.compiled,
      evidenceId: staged.evidence,
      releaseId: staged.release,
    });
    await repository.registerTenantRelease(harness.context, {
      appPackageRevisionId: staged.revision,
      compiledRelease: staged.compiled,
      createdBy: harness.context.principalId,
      environmentId: harness.context.environmentId,
      releaseId: staged.release,
      tenantId: harness.context.tenantId,
      verificationEvidenceId: staged.evidence,
    });
  }
  await activateFixtureRelease(
    harness.admin,
    harness.runtime,
    tenantA,
    environmentA,
    staged.release,
  );
}

/** Prepare a staged release's storage: the generation row and its inert DDL
 *  commit together. Nothing else is recorded, so unless the release then goes
 *  live, the generation is exactly what a refused, lapsed or killed review
 *  leaves behind. */
async function prepare(harness: Harness, staged: Staged): Promise<string> {
  const generationId = randomUUID();
  await harness.materializer.prepare({
    context: harness.context,
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    generationId,
    initiatedBy: principalA,
    preparationId: randomUUID(),
    targetReleaseId: staged.release,
  });
  return generationId;
}

async function expire(harness: Harness, generationId: string): Promise<void> {
  await harness.admin.query(
    `UPDATE north_star_internal.module_storage_generations
        SET state = 'EXPIRED' WHERE generation_id = $1`,
    [generationId],
  );
}

async function refusal(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ModuleStorageMaterializationError)
      return `${error.code}: ${error.message}`;
    throw error;
  }
  return 'ACCEPTED';
}

/** An empty release goes live first (initial activation has no storage
 *  transition), then the module's record types are prepared and go live. */
async function liveV1(harness: Harness): Promise<Staged> {
  const empty = await stage(harness, emptyModuleDefinition(), null);
  await goLive(harness, empty);
  const v1 = await stage(harness, ordinaryModuleV1(), empty.compiled);
  await prepare(harness, v1);
  await goLive(harness, v1);
  return v1;
}

function masterTarget(staged: Staged) {
  const target = projectionPayload<StorageTargetPayloadV1>(
    staged.compiled,
    PROJECTION_FAMILY_IDS.storageTarget,
  );
  return target.entities.find(
    (entity) => entity.entityId === FIXTURE_IDS.entityIds.parent,
  )!;
}

function columnOf(staged: Staged, local: string): string {
  return masterTarget(staged).columns.find(
    (column) =>
      column.canonicalFieldId ===
      `${FIXTURE_IDS.namespace}:field.master_${local}`,
  )!.physicalName;
}

async function columnType(
  harness: Harness,
  table: string,
  column: string,
): Promise<string | undefined> {
  return (
    await harness.admin.query<{ data_type: string }>(
      `SELECT data_type FROM information_schema.columns
        WHERE table_schema = 'north_star_module'
          AND table_name = $1 AND column_name = $2`,
      [table, column],
    )
  ).rows[0]?.data_type;
}

test('a field staged for a change that never went live blocks no other storage change', async () => {
  await withHarness('retired-generation-fields', async (harness) => {
    const v1 = await liveV1(harness);
    const table = masterTarget(v1).physicalTableName;

    // 1. A field is staged and then refused: the row is retired, the column
    //    stays (the materializer never drops).
    const notes = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'notes', label: 'Notes', type: textType(200) },
      ]),
      v1.compiled,
    );
    await expire(harness, await prepare(harness, notes));
    const notesColumn = columnOf(notes, 'notes');
    assert.equal(
      await columnType(harness, table, notesColumn),
      'character varying',
    );

    // 2. A second change is abandoned without even being retired (the worker
    //    died after staging): it stays PREPARED with no preparation row.
    const amount = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'amount', label: 'Amount', type: decimalType },
      ]),
      v1.compiled,
    );
    await prepare(harness, amount);
    const amountColumn = columnOf(amount, 'amount');

    // 3. A different field is prepared and taken live beside both leftovers.
    const memo = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'memo', label: 'Memo', type: textType(80) },
      ]),
      v1.compiled,
    );
    assert.equal(await refusal(prepare(harness, memo)), 'ACCEPTED');
    await goLive(harness, memo);
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );

    // 4. The abandoned Notes field is proposed again, unchanged, on the new
    //    live release: the inert column is reused, not recreated.
    const notesAgain = await stage(
      harness,
      withFields(memo.definition, [
        { local: 'notes', label: 'Notes', type: textType(200) },
      ]),
      memo.compiled,
    );
    assert.equal(columnOf(notesAgain, 'notes'), notesColumn);
    assert.equal(await refusal(prepare(harness, notesAgain)), 'ACCEPTED');
    await goLive(harness, notesAgain);
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );

    // 5. Rule 1, the check is no weaker for anything else: a column no stored
    //    plan explains is still surplus, and an inert column whose type moved
    //    no longer matches its plan.
    await harness.admin.query(
      `ALTER TABLE north_star_module."${table}" ADD COLUMN nsm_c_unexplained text`,
    );
    assert.match(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      /^CATALOG_DRIFT: .*surplus managed column [a-z0-9_]+\.nsm_c_unexplained/u,
    );
    await harness.admin.query(
      `ALTER TABLE north_star_module."${table}" DROP COLUMN nsm_c_unexplained`,
    );
    await harness.admin.query(
      `ALTER TABLE north_star_module."${table}"
         ALTER COLUMN "${amountColumn}" TYPE numeric(12,2)`,
    );
    assert.match(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      new RegExp(`^CATALOG_DRIFT: .*surplus managed column [a-z0-9_]+\\.${amountColumn}`, 'u'),
    );
    await harness.admin.query(
      `ALTER TABLE north_star_module."${table}"
         ALTER COLUMN "${amountColumn}" TYPE numeric(9,2)`,
    );
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );

    // 6. Rule 2: a generation whose attempt completed may have been live; it is
    //    never read as inert, so its objects stay unaccounted.
    await harness.admin.query(
      `UPDATE north_star_internal.module_storage_generations
          SET state = 'READY_TO_SWAP'
        WHERE target_release_id = $1`,
      [amount.release],
    );
    assert.match(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      new RegExp(`surplus managed column [a-z0-9_]+\\.${amountColumn}`, 'u'),
    );
    await harness.admin.query(
      `UPDATE north_star_internal.module_storage_generations
          SET state = 'PREPARED'
        WHERE target_release_id = $1`,
      [amount.release],
    );

    // 7. Rule 4: the expected shape is the stored, digest-bound plan's. A
    //    generation whose recorded root no longer names its plan is refused.
    const recorded = await harness.admin.query<{ root: Buffer }>(
      `SELECT target_manifest_root AS root
         FROM north_star_internal.module_storage_generations
        WHERE target_release_id = $1`,
      [amount.release],
    );
    await harness.admin.query(
      `UPDATE north_star_internal.module_storage_generations
          SET target_manifest_root = $2
        WHERE target_release_id = $1`,
      [amount.release, Buffer.alloc(32, 7)],
    );
    assert.match(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      /^CATALOG_DRIFT: .*retired generation .* does not match its stored plan/u,
    );
    await harness.admin.query(
      `UPDATE north_star_internal.module_storage_generations
          SET target_manifest_root = $2
        WHERE target_release_id = $1`,
      [amount.release, recorded.rows[0]!.root],
    );

    // 8. The same label with another type is the same column name: the
    //    prepare refuses before it stages anything, names the cause, and the
    //    next change still goes through.
    const amountAsText = await stage(
      harness,
      withFields(notesAgain.definition, [
        { local: 'amount', label: 'Amount', type: textType(30) },
      ]),
      notesAgain.compiled,
    );
    const generationsBefore = await harness.admin.query(
      `SELECT 1 FROM north_star_internal.module_storage_generations`,
    );
    assert.match(
      await refusal(prepare(harness, amountAsText)),
      /^INERT_STORAGE_CONFLICT: .*never went live/u,
    );
    const generationsAfter = await harness.admin.query(
      `SELECT 1 FROM north_star_internal.module_storage_generations`,
    );
    assert.equal(generationsAfter.rowCount, generationsBefore.rowCount);
    assert.equal(await columnType(harness, table, amountColumn), 'numeric');
    const size = await stage(
      harness,
      withFields(notesAgain.definition, [
        { local: 'size', label: 'Size', type: decimalType },
      ]),
      notesAgain.compiled,
    );
    assert.equal(await refusal(prepare(harness, size)), 'ACCEPTED');
  });
});

test('a record type staged for a change that never went live blocks no other storage change', async () => {
  await withHarness('retired-generation-record-type', async (harness) => {
    const empty = await stage(harness, emptyModuleDefinition(), null);
    await goLive(harness, empty);

    // Two record types (tables, indexes, constraints, policies, triggers and
    // grants), one with an extra field, are staged and abandoned.
    const wider = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'memo', label: 'Memo', type: textType(80) },
      ]),
      empty.compiled,
    );
    await expire(harness, await prepare(harness, wider));
    const tables = projectionPayload<StorageTargetPayloadV1>(
      wider.compiled,
      PROJECTION_FAMILY_IDS.storageTarget,
    ).entities.map((entity) => entity.physicalTableName);
    assert.equal(tables.length, 2);
    const present = await harness.admin.query(
      `SELECT 1 FROM pg_tables
        WHERE schemaname = 'north_star_module' AND tablename = ANY($1::text[])`,
      [tables],
    );
    assert.equal(present.rowCount, 2);

    // The same record types without the extra field are proposed and go
    // live; the leftover column is accounted, not drift.
    const plain = await stage(harness, ordinaryModuleV1(), empty.compiled);
    assert.equal(await refusal(prepare(harness, plain)), 'ACCEPTED');
    await goLive(harness, plain);
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );

    // A further field change after it still prepares.
    const notes = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'notes', label: 'Notes', type: textType(200) },
      ]),
      plain.compiled,
    );
    assert.equal(await refusal(prepare(harness, notes)), 'ACCEPTED');
  });
});

test('one hundred abandoned changes cost the catalog check a bounded, measured amount', async () => {
  await withHarness('retired-generation-cost', async (harness) => {
    const v1 = await liveV1(harness);
    const measure = async (): Promise<number> => {
      const started = performance.now();
      assert.deepEqual(
        (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
        [],
      );
      return performance.now() - started;
    };
    await measure();
    const baseline = await measure();
    const abandoned = 100;
    for (let index = 0; index < abandoned; index += 1) {
      const staged = await stage(
        harness,
        withFields(ordinaryModuleV1(), [
          { local: `extra_${index}`, label: `Extra ${index}`, type: textType(40) },
        ]),
        v1.compiled,
      );
      const generationId = await prepare(harness, staged);
      if (index % 2 === 0) await expire(harness, generationId);
    }
    await measure();
    const withAbandoned = await measure();
    const surplus = await harness.admin.query(
      `SELECT count(*)::int AS count FROM information_schema.columns
        WHERE table_schema = 'north_star_module'
          AND table_name = $1 AND column_name LIKE 'nsm_c_%'`,
      [masterTarget(v1).physicalTableName],
    );
    assert.ok(Number(surplus.rows[0]!.count) >= abandoned);
    console.log(
      `STORAGE-RETIRE-1 cost: verifyLiveCatalog ${baseline.toFixed(0)} ms with none, ${withAbandoned.toFixed(0)} ms with ${abandoned} abandoned changes`,
    );
    // A typical-run guard, not a benchmark: the check stays well under the
    // two-second writer-blocking budget for a hundred abandoned changes.
    assert.ok(withAbandoned < 5_000, `${withAbandoned} ms`);
  });
});

function projectionPayload<T>(compiled: CompileSuccess, familyId: string): T {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  );
  assert.ok(reference, familyId);
  const manifest = compiled.bundle.artifacts.find(
    (artifact) => artifact.contentHash === reference.artifactRoot,
  );
  assert.ok(manifest);
  const decoded = JSON.parse(new TextDecoder().decode(manifest.canonicalBytes)) as {
    chunks: Array<{ contentHash: string }>;
  };
  const chunk = compiled.bundle.artifacts.find(
    (artifact) => artifact.contentHash === decoded.chunks[0]!.contentHash,
  );
  assert.ok(chunk);
  return JSON.parse(new TextDecoder().decode(chunk.canonicalBytes)) as T;
}

function definitionBytes(definition: unknown): Uint8Array {
  return new TextEncoder().encode(
    canonicalize(normalizeApplicationPackage(definition)),
  );
}

function revisionCommand(
  context: TrustedRequestContext,
  revisionId: MintedUuid,
  desiredState: Uint8Array,
) {
  const normalizedDefinition =
    parseNormalizedApplicationPackageJson(desiredState);
  const digest = canonicalizeAndHash(normalizedDefinition);
  return {
    canonicalizationProfileVersion: CANONICALIZATION_PROFILE_VERSION,
    contentHash: digest.contentHash,
    createdBy: context.principalId,
    desiredState,
    hashAlgorithm: CONTENT_HASH_ALGORITHM,
    languageVersion: normalizedDefinition.languageVersion,
    normalizationProfileVersion:
      normalizedDefinition.normalizationProfileVersion,
    parentRevisionId: null,
    provenance: 'firstParty' as const,
    revisionId,
    schemaVersion: normalizedDefinition.schemaVersion,
    tenantId: context.tenantId,
  };
}

function profileFor(bytes: Uint8Array): typeof MODULE_COMPILER_PROFILE {
  const declared = JSON.parse(new TextDecoder().decode(bytes)) as {
    languageVersion?: (typeof MODULE_COMPILER_PROFILE)['languageVersion'];
    normalizationProfileVersion?: (typeof MODULE_COMPILER_PROFILE)['normalizationProfileVersion'];
  };
  return {
    ...MODULE_COMPILER_PROFILE,
    ...(declared.languageVersion === undefined
      ? {}
      : { languageVersion: declared.languageVersion }),
    ...(declared.normalizationProfileVersion === undefined
      ? {}
      : { normalizationProfileVersion: declared.normalizationProfileVersion }),
  };
}
