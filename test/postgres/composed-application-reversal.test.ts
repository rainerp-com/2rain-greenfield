// postgres-suite: postgres-394 (estimate 259 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { ReleaseReverseTransitionRefusal } from '../../packages/postgres-provider/src/release-reverse-transition-policy.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  activeReleaseId,
  assertApprovedReverseActivationRecorded,
  assertEmptyRollbackSelectorFailsClosed,
  assertExactSwapTriggerEnabled,
  assertMaterializedReversibleForwardTransition,
  assertNoReverseApprovalRecorded,
  assertReleaseServicesRejectNonExactReversePairs,
  authoredArtifactPath,
  compileCandidateEnvelope,
  compiledArtifactPath,
  connectionUrl,
  createParty,
  createRuntime,
  listParty,
  partyRowSnapshot,
  setLatestForwardTransitionRecoveryMode,
} from '../helpers/composed-application-suite.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

// The advancement parent's reversal journey on a deployment of its own: the
// same fresh install and the same storage-changing successor, reached through
// the normal upgrade path, then everything that parent did after it.
test(
  'an advanced deployment refuses a forward-only reversal, reverses to its exact predecessor and replays forward',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'g2-1g-release-reversal',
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
          const candidate = await compileCandidateEnvelope(
            compiledApplication,
            authoredApplication,
            true,
          );
          await runtime.close();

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
          const candidateReleaseId = runtime.activeReleaseId;
          await assertMaterializedReversibleForwardTransition(
            pool,
            sourceReleaseId,
            candidateReleaseId,
          );
          await runtime.close();
          await setLatestForwardTransitionRecoveryMode(
            pool,
            sourceReleaseId,
            candidateReleaseId,
            'forwardOnly',
          );
          try {
            await assert.rejects(
              createRuntime(candidate, databaseUrl, 'advancing-tenant', {
                kind: 'rollback',
                targetReleaseRoot:
                  parseCompiledApplication(compiledApplication).application
                    .compiled.releaseRoot,
              }),
              (error: unknown) => {
                assert.ok(error instanceof ReleaseReverseTransitionRefusal);
                assert.equal(
                  error.code,
                  'ROLLBACK_FORWARD_TRANSITION_NOT_REVERSIBLE',
                );
                return true;
              },
            );
          } finally {
            await setLatestForwardTransitionRecoveryMode(
              pool,
              sourceReleaseId,
              candidateReleaseId,
              'reversible',
            );
          }
          assert.equal(
            await activeReleaseId(pool, runtime.identity),
            candidateReleaseId,
          );
          await assertNoReverseApprovalRecorded(
            pool,
            runtime,
            candidateReleaseId,
            sourceReleaseId,
          );
          await assertReleaseServicesRejectNonExactReversePairs(
            runtime,
            compiledApplication,
            connection,
            pool,
            candidateReleaseId,
            sourceReleaseId,
          );
          await assertExactSwapTriggerEnabled(pool);
          runtime = await createRuntime(
            candidate,
            databaseUrl,
            'advancing-tenant',
            {
              kind: 'rollback',
              targetReleaseRoot:
                parseCompiledApplication(compiledApplication).application
                  .compiled.releaseRoot,
            },
          );
          assert.equal(
            runtime.releaseRoot,
            parseCompiledApplication(compiledApplication).application.compiled
              .releaseRoot,
            'an explicit reverse transition selects the prior immutable release',
          );
          await assertExactSwapTriggerEnabled(pool);
          const afterRollback = await partyRowSnapshot(
            pool,
            runtime,
            candidate,
            recordId,
          );
          assert.deepEqual(
            afterRollback,
            after,
            'rollback leaves the physical tuple and additive storage unchanged',
          );
          assert.deepEqual(
            (await listParty(runtime)).records.map((record) => record.recordId),
            [recordId],
            'release A reads its original row after reversal',
          );
          await assertApprovedReverseActivationRecorded(
            pool,
            runtime,
            candidateReleaseId,
          );
          await assertEmptyRollbackSelectorFailsClosed(
            runtime,
            databaseUrl,
            pool,
          );

          await runtime.close();
          runtime = await createRuntime(
            candidate,
            databaseUrl,
            'advancing-tenant',
          );
          assert.equal(
            runtime.releaseRoot,
            parseCompiledApplication(candidate).application.compiled
              .releaseRoot,
            'the unchanged v2 lineage replays A -> B after rollback',
          );
          await assertExactSwapTriggerEnabled(pool);
          assert.deepEqual(
            await partyRowSnapshot(pool, runtime, candidate, recordId),
            after,
            'fresh v2 replay converges without rewriting the physical tuple',
          );
        } finally {
          await runtime.close();
        }
      },
      // As the advancement parent: its installs and activations outgrow the
      // default 256 MB volume.
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
