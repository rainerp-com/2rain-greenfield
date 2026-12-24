// postgres-suite: postgres-188 (estimate 266 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  activeReleaseId,
  assertApprovalRequiredForAdvancement,
  assertApprovedActivationRecorded,
  assertExactSwapTriggerEnabled,
  assertMaterializedReversibleForwardTransition,
  assertRowRetainsPriorValues,
  authoredArtifactPath,
  compileCandidateEnvelope,
  compileMismatchedEnvelope,
  compiledArtifactPath,
  connectionUrl,
  createParty,
  createRuntime,
  listParty,
  partyFieldColumn,
  partyRowSnapshot,
  partySearchKeyColumns,
  rollbackFieldId,
} from '../helpers/composed-application-suite.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// Same harness limit: this parent performs one bounded fresh install and then
// verifies and activates compiled successors through the normal upgrade path.
// Its reversal journey -- the forward-only refusal, the non-exact reverse
// pairs, the rollback and the forward replay -- is the next parent: together
// they passed 300 s in-matrix at lineage entry 6 (CI 37261615364, both
// attempts), so they split at that semantic boundary, each with this bound
// and its own deployment, as the ADR-0047 rollback-edge directions did.
// All four cases exercise the recorded lineage across multiple
// runtimes. With nine releases the forward and reverse runs reached 300s
// and 286s respectively on CI. Only the test harness gets a longer budget.
test(
  'composed product advances an existing deployment to an exact compiled successor',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'g2-1g-release-advancement',
      async ({ connection, pool }) => {
        const compiledApplication = readCompiledRelease(
          compiledArtifactPath,
        ) as unknown;
        const authoredApplication = JSON.parse(
          await readFile(authoredArtifactPath, 'utf8'),
        ) as Record<string, unknown>;
        const databaseUrl = connectionUrl(connection);
        let runtime = await createRuntime(
          compiledApplication,
          databaseUrl,
          'advancing-tenant',
        );
        try {
          await assertExactSwapTriggerEnabled(pool);
          const sourceReleaseId = runtime.activeReleaseId;
          const recordId = randomUUID();
          const created = await createParty(runtime, recordId, 'P-UPGRADE-001');
          assert.equal(created.outcome, 'succeeded');
          const before = await partyRowSnapshot(
            pool,
            runtime,
            compiledApplication,
            recordId,
          );
          const approvalCandidate = await compileCandidateEnvelope(
            compiledApplication,
            authoredApplication,
            false,
          );
          const candidate = await compileCandidateEnvelope(
            compiledApplication,
            authoredApplication,
            true,
          );
          const mismatched = compileMismatchedEnvelope(
            compiledApplication,
            authoredApplication,
          );
          await runtime.close();

          runtime = await createRuntime(
            mismatched,
            databaseUrl,
            'advancing-tenant',
          );
          assert.equal(runtime.activeReleaseId, sourceReleaseId);
          assert.equal(runtime.customizationUpgrade?.status, 'refused');
          await runtime.close();
          assert.equal(
            await activeReleaseId(pool, runtime.identity),
            sourceReleaseId,
          );

          await pool.query(
            `ALTER TABLE platform.active_release_pointers
               DISABLE TRIGGER active_release_pointer_exact_swap`,
          );
          try {
            runtime = await createRuntime(
              approvalCandidate,
              databaseUrl,
              'advancing-tenant',
            );
            assert.equal(runtime.activeReleaseId, sourceReleaseId);
            assert.equal(runtime.customizationUpgrade?.status, 'refused');
            await runtime.close();
          } finally {
            await pool.query(
              `ALTER TABLE platform.active_release_pointers
                 ENABLE TRIGGER active_release_pointer_exact_swap`,
            );
          }
          await assertExactSwapTriggerEnabled(pool);
          assert.equal(
            await activeReleaseId(pool, runtime.identity),
            sourceReleaseId,
          );

          await assertApprovalRequiredForAdvancement(
            runtime,
            approvalCandidate,
            connection,
            pool,
          );
          assert.equal(
            await activeReleaseId(pool, runtime.identity),
            sourceReleaseId,
          );
          await assertExactSwapTriggerEnabled(pool);

          runtime = await createRuntime(
            candidate,
            databaseUrl,
            'advancing-tenant',
          );
          await assertExactSwapTriggerEnabled(pool);
          assert.notEqual(
            runtime.releaseRoot,
            parseCompiledApplication(compiledApplication).application.compiled
              .releaseRoot,
          );
          const after = await partyRowSnapshot(
            pool,
            runtime,
            candidate,
            recordId,
          );
          // The added text field grows the party's stored search key
          // (compiler profile v4, LIST-SEARCH-1), whose rebuild rewrites the
          // table under its row ceiling; a transition that leaves the key
          // alone still does not rewrite the existing tuple.
          const keyGrew =
            JSON.stringify(partySearchKeyColumns(candidate)) !==
            JSON.stringify(partySearchKeyColumns(compiledApplication));
          assert.ok(
            partySearchKeyColumns(candidate).includes(
              partyFieldColumn(candidate, rollbackFieldId),
            ),
            'the key reads the added field',
          );
          assert.equal(
            after.ctid !== before.ctid || after.xmin !== before.xmin,
            keyGrew,
            'the storage-changing forward transition rewrites the existing tuple exactly when the key grows',
          );
          assertRowRetainsPriorValues(before.row, after.row);
          const rollbackColumn = partyFieldColumn(candidate, rollbackFieldId);
          assert.equal(after.row[rollbackColumn], null);
          const listed = await listParty(runtime);
          assert.deepEqual(
            listed.records.map((record) => record.recordId),
            [recordId],
            'the row written under release A is readable under release B',
          );
          await assertApprovedActivationRecorded(
            pool,
            runtime,
            sourceReleaseId,
          );
          const candidateReleaseId = runtime.activeReleaseId;
          await assertMaterializedReversibleForwardTransition(
            pool,
            sourceReleaseId,
            candidateReleaseId,
          );
        } finally {
          await runtime.close();
        }
      },
      // Every install and activation here keeps its release artifacts and their
      // write-ahead log. At lineage entry 6 they filled the default 256 MB
      // volume (sqlstate 53100), so this parent runs on the full-replay
      // generator's 1 GB volume.
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
