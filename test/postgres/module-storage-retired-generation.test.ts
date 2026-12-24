// postgres-suite: postgres-356 (estimate 150 s)
// STORAGE-RETIRE-1: storage staged for a change that never went live is
// accounted from that change's own stored plan, so it never blocks another.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import test from 'node:test';

import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '../../packages/compiler/src/index.js';
import { ordinaryModuleV1 } from '../fixtures/g2/module-conformance/definitions.js';
import {
  columnOf,
  columnType,
  decimalType,
  emptyModuleDefinition,
  expire,
  goLive,
  goLiveThroughAttempt,
  liveV1,
  masterTarget,
  prepare,
  projectionPayload,
  refusal,
  stage,
  textType,
  withFields,
  withHarness,
} from '../helpers/module-storage-retire-harness.js';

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
    const amountGeneration = await prepare(harness, amount);
    const amountColumn = columnOf(amount, 'amount');

    // 3. A different field is prepared and taken live beside both leftovers.
    const memo = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'memo', label: 'Memo', type: textType(80) },
      ]),
      v1.compiled,
    );
    await goLiveThroughAttempt(harness, memo);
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
    await goLiveThroughAttempt(harness, notesAgain);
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
      new RegExp(
        `^CATALOG_DRIFT: .*surplus managed column [a-z0-9_]+\\.${amountColumn}`,
        'u',
      ),
      'rule 1: an inert column whose type moved is surplus',
    );
    await harness.admin.query(
      `ALTER TABLE north_star_module."${table}"
         ALTER COLUMN "${amountColumn}" TYPE numeric(9,2)`,
    );
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );

    // 6. Rule 2, restated by STORAGE-ON-1: a target a generation took into an
    //    attempt and that the activation history never saw live stops nobody
    //    with the plain column it added (before: refused for every company
    //    until an operator acted). One that was ever live is still never read
    //    as inert, whatever its generation says
    //    (module-storage-revise-after-refusal, "swapped away from").
    const sibling = randomUUID();
    await harness.admin.query(
      `INSERT INTO north_star_internal.module_storage_generations (
         tenant_id, environment_id, generation_id, generation_number,
         source_release_id, source_manifest_root, target_release_id,
         target_manifest_root, preparation_id, prepared_subset_digest,
         remaining_plan_digest, transition_plan_digest, transition_artifact_root,
         target_artifact_root, state, expires_at)
       SELECT tenant_id, environment_id, $2,
              (SELECT max(generation_number) + 1
                 FROM north_star_internal.module_storage_generations),
              source_release_id, source_manifest_root, target_release_id,
              target_manifest_root, $3, prepared_subset_digest,
              remaining_plan_digest, transition_plan_digest,
              transition_artifact_root, target_artifact_root, 'READY_TO_SWAP',
              expires_at
         FROM north_star_internal.module_storage_generations
        WHERE generation_id = $1`,
      [amountGeneration, sibling, randomUUID()],
    );
    assert.equal(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      'ACCEPTED',
      'rule 2: a plain column of a go-live that never switched stops everybody',
    );
    await expire(harness, sibling);
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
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

test('accounting beside concurrent prepares, a retry and a live check keeps the lock order and stays exact', async () => {
  await withHarness('retired-generation-concurrency', async (harness) => {
    const v1 = await liveV1(harness);
    const leftover = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'notes', label: 'Notes', type: textType(200) },
      ]),
      v1.compiled,
    );
    await expire(harness, await prepare(harness, leftover));
    const candidates = await Promise.all(
      ['alpha', 'beta', 'gamma'].map((local) =>
        stage(
          harness,
          withFields(ordinaryModuleV1(), [
            { local, label: local, type: decimalType },
          ]),
          v1.compiled,
        ),
      ),
    );
    // Every prepare and the check take the one storage advisory lock in the
    // same order as before; accounting adds reads, no lock. The first
    // candidate is prepared twice at once (a retry).
    // A contender gives the lock up after about 250 ms by the declared
    // starvation rule (MODULE_STORAGE_MIGRATION_LOCK) and its caller asks
    // again. The lock keeps no queue, so how many tries five contenders need
    // depends on the machine's speed: the bound is a time, not a count. Any
    // other refusal, a deadlock included, is final.
    const contend = async (work: () => Promise<unknown>): Promise<string> => {
      const deadline = performance.now() + 60_000;
      for (;;) {
        const outcome = await refusal(work());
        if (
          performance.now() > deadline ||
          !outcome.startsWith('MIGRATION_LOCK_TIMEOUT')
        )
          return outcome;
      }
    };
    const outcomes = await Promise.all([
      ...candidates.map((candidate) =>
        contend(() => prepare(harness, candidate)),
      ),
      contend(() => prepare(harness, candidates[0]!)),
      contend(() => harness.materializer.verifyLiveCatalog(harness.context)),
    ]);
    assert.deepEqual(outcomes, Array(5).fill('ACCEPTED'));
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );
    // Taking one of them live through the approved attempt beside the rest.
    await goLiveThroughAttempt(harness, candidates[1]!);
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );
  });
});

test('a preparation asked for in the middle of a live check waits its turn and is never read as a surplus column', async () => {
  await withHarness('retired-generation-check-lock', async (harness) => {
    const v1 = await liveV1(harness);
    const beta = await stage(
      harness,
      withFields(ordinaryModuleV1(), [
        { local: 'beta', label: 'beta', type: decimalType },
      ]),
      v1.compiled,
    );
    // The check has read which changes are prepared and is about to read the
    // columns: a preparation that commits now is in the second read only.
    const pool = harness.materializer['materializerPool'];
    const connect = pool.connect.bind(pool);
    let during: string | undefined;
    pool.connect = (async () => {
      pool.connect = connect;
      const client = await connect();
      const query = client.query.bind(client) as (
        ...args: unknown[]
      ) => Promise<unknown>;
      client.query = (async (...args: unknown[]) => {
        if (
          during === undefined &&
          typeof args[0] === 'string' &&
          args[0].includes('attribute.attgenerated AS generated_kind')
        ) {
          during = '';
          during = await refusal(prepare(harness, beta));
        }
        return query(...args);
      }) as typeof client.query;
      return client;
    }) as typeof pool.connect;
    assert.equal(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      'ACCEPTED',
    );
    assert.match(during ?? 'never asked', /^MIGRATION_LOCK_TIMEOUT/u);
    assert.equal(await refusal(prepare(harness, beta)), 'ACCEPTED');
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
          {
            local: `extra_${index}`,
            label: `Extra ${index}`,
            type: textType(40),
          },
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

test('a search vocabulary log trigger no plan explains is drift (LIST-SEARCH-TYPO-T1)', async () => {
  await withHarness('retired-generation-vocabulary', async (harness) => {
    const v1 = await liveV1(harness);
    const master = masterTarget(v1);
    // Vacuity guard: the live master is searchable, so it carries the log
    // triggers built beside its key.
    assert.ok(master.searchKey, 'the fixture master has no search key');
    const table = `north_star_module."${master.physicalTableName}"`;
    const triggers = await harness.admin.query<{ definition: string }>(
      `SELECT pg_get_triggerdef(oid, true) AS definition
         FROM pg_trigger
        WHERE tgrelid = $1::regclass AND tgname = 'nsm_search_vocab_update'`,
      [table],
    );
    assert.equal(triggers.rowCount, 1);
    const original = triggers.rows[0]!.definition;
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );

    // A trigger that logs a column no plan's key segments name is not the one
    // the key was built with: the shared segment rule does not accept it.
    const tampered = original.replace(
      /search_vocab_log\((.*)\)$/u,
      "search_vocab_log($1, 'tenant_id', 'n')",
    );
    assert.notEqual(tampered, original);
    await harness.admin.query(
      `DROP TRIGGER nsm_search_vocab_update ON ${table}; ${tampered}`,
    );
    assert.match(
      await refusal(harness.materializer.verifyLiveCatalog(harness.context)),
      /^CATALOG_DRIFT: .*altered managed trigger [a-z0-9_]+\.nsm_search_vocab_update/u,
    );

    // Restored, the catalog verifies again.
    await harness.admin.query(
      `DROP TRIGGER nsm_search_vocab_update ON ${table}; ${original}`,
    );
    assert.deepEqual(
      (await harness.materializer.verifyLiveCatalog(harness.context)).drift,
      [],
    );
  });
});
