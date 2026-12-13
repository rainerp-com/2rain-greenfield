// postgres-suite: postgres-composed-advancement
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
  assertApprovalRequiredForAdvancement,
  assertApprovedActivationRecorded,
  assertApprovedReverseActivationRecorded,
  assertEmptyRollbackSelectorFailsClosed,
  assertExactSwapTriggerEnabled,
  assertMaterializedReversibleForwardTransition,
  assertNoReverseApprovalRecorded,
  assertReleaseServicesRejectNonExactReversePairs,
  assertRowRetainsPriorValues,
  authoredArtifactPath,
  compileCandidateEnvelope,
  compileMismatchedEnvelope,
  compiledArtifactPath,
  connectionUrl,
  createParty,
  createRuntime,
  equalNormalizedDefinition,
  listParty,
  partyFieldColumn,
  partyRowSnapshot,
  partySearchKeyColumns,
  rollbackFieldId,
  setLatestForwardTransitionRecoveryMode,
  syntheticSourceChangingLineage,
  throughProfileSiblingHead,
} from '../helpers/composed-application-suite.js';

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
        const compiledApplication = JSON.parse(
          await readFile(compiledArtifactPath, 'utf8'),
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
        const compiledApplication = JSON.parse(
          await readFile(compiledArtifactPath, 'utf8'),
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

// SPLIT OUT of "composed product activates through the kernel" by `LANG-ADOPT-v5`,
// and the split is that test's own standing instruction rather than a new idea:
//
//   "If this ever reds on timing, the fix is to split the `-source-edge` tenant
//    into its own test with its own lifecycle. It is NOT to raise the bound."
//
// BOTH ADR-0047 §6 rollback directions now live here, and it took two rounds to
// get there. Adoption made the artifact's head source-changing rather than a
// profile sibling, which swapped which direction could borrow the real head:
// the profile-only one suddenly needed a served tenant of its own. Moving only
// the source-changing direction out left the parent driving three tenants; that
// measured 251.1s standalone and then TIMED OUT at 300s IN-MATRIX, where the
// parent's own comment records a 1.79x load factor over standalone. So the
// second direction followed the first, the parent is back to its two
// gateway-persistence tenants, and each direction has its own budget.
//
// They belong together anyway: each is the other's discriminating half. Direction
// 1 alone is satisfied by a refusal that fires on every edge; direction 2 alone
// is satisfied by one that fires on none.
//
// SPLIT AGAIN by RETURNS, one test per direction, each on a database of its own
// under this same bound: its two fresh installs and the verified rollback
// reached the 300 s bound in-matrix at lineage entry 6 (CI 37273179606, having
// passed at 295 s and 291 s in 37261615364). The pair stays each other's
// discriminating half: both are in this file and both must pass.
test(
  'ADR-0047 §6 refuses a profile-only rollback edge by name',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'rollback-edge-profile-only',
      async ({ connection }) => {
        const compiledApplication = JSON.parse(
          await readFile(compiledArtifactPath, 'utf8'),
        ) as unknown;
        const databaseUrl = connectionUrl(connection);
        const tenantSlug = 'composed-tenant-b';
        // DIRECTION 1 -- the refusal FIRES on a profile-only edge. A serving head and
        // its predecessor that share a normalized definition (ADR-0047 §4) share one
        // package revision, so the revision graph has no edge to reverse. The target
        // IS the immediate predecessor -- the index check passes and control reaches
        // the authorization -- so this must NOT borrow
        // ROLLBACK_TARGET_NOT_IMMEDIATE_PREDECESSOR (ADR-0047 §6).
        //
        // ADR-0066: construct identical source under v1 then v2 in memory.
        const profileEdgeLineage =
          throughProfileSiblingHead(compiledApplication);
        const profileEdge = parseCompiledApplication(profileEdgeLineage);
        const target = profileEdge.applications.at(-2);
        assert.ok(target);
        assert.ok(
          equalNormalizedDefinition(
            target.normalizedDefinitionBytes,
            profileEdge.application.normalizedDefinitionBytes,
          ),
          'this direction is only meaningful while the head is a profile sibling',
        );
        // The tenant must already serve that head for the rollback to be eligible at
        // all, exactly as direction 2 records below.
        const profileEdgeSlug = `${tenantSlug}-profile-edge`;
        const profileEdgeRuntime = await createRuntime(
          profileEdgeLineage,
          databaseUrl,
          profileEdgeSlug,
        );
        assert.equal(
          profileEdgeRuntime.releaseRoot,
          profileEdge.application.compiled.releaseRoot,
        );
        await profileEdgeRuntime.close();
        await assert.rejects(
          createRuntime(profileEdgeLineage, databaseUrl, profileEdgeSlug, {
            kind: 'rollback',
            targetReleaseRoot: target.compiled.releaseRoot,
          }),
          (error: unknown) => {
            assert.ok(error instanceof ReleaseReverseTransitionRefusal);
            assert.equal(error.code, 'ROLLBACK_ACROSS_PROFILE_ONLY_EDGE');
            assert.match(error.message, /shares its package revision/u);
            return true;
          },
          'ADR-0047 §6: a profile-only edge refuses by its own name, not as a wrong predecessor',
        );
      },
      // The 1 GB volume the combined parent took when its two installs filled
      // the default 256 MB at lineage entry 6 (sqlstate 53100).
      LINEAGE_INSTALL_VOLUME,
    );
  },
);

// DIRECTION 2 of the pair above, on a database of its own.
test(
  'ADR-0047 §6 leaves a source-changing rollback edge eligible, serving it only after verification',
  { timeout: 600_000 },
  async () => {
    await withEphemeralPostgres(
      'rollback-edge-source-changing',
      async ({ connection }) => {
        const compiledApplication = JSON.parse(
          await readFile(compiledArtifactPath, 'utf8'),
        ) as unknown;
        const databaseUrl = connectionUrl(connection);
        const tenantSlug = 'composed-tenant-b';
        // ADR-0066: the source-changing synthetic edge has a usable target.
        // Actual successful rollback discriminates this from deny-every-edge.
        // The obsolete pre-search first-party target is no longer retained.
        const sourceChangingLineage =
          syntheticSourceChangingLineage(compiledApplication);
        const truncated = parseCompiledApplication(sourceChangingLineage);
        const sourceChangingTarget = truncated.applications.at(-2);
        assert.ok(sourceChangingTarget);
        assert.ok(
          !equalNormalizedDefinition(
            sourceChangingTarget.normalizedDefinitionBytes,
            truncated.application.normalizedDefinitionBytes,
          ),
          'direction 2 must cross an edge whose endpoints differ in source',
        );
        // The tenant must already be serving this head before the rollback is
        // eligible at all: on a fresh tenant `activeLineageIndex` is still the
        // fresh-install intermediate, so the index check at the FIRST refusal site
        // fires and control never reaches the authorization this direction is about.
        //
        // This fixture serves only the source-changing tenant; the profile-only
        // discriminator above has its own database and the same unchanged bound.
        const sourceEdgeSlug = `${tenantSlug}-source-edge`;
        const sourceEdgeRuntime = await createRuntime(
          sourceChangingLineage,
          databaseUrl,
          sourceEdgeSlug,
        );
        assert.equal(
          sourceEdgeRuntime.releaseRoot,
          truncated.application.compiled.releaseRoot,
        );
        await sourceEdgeRuntime.close();

        const reversed = await createRuntime(
          sourceChangingLineage,
          databaseUrl,
          sourceEdgeSlug,
          {
            kind: 'rollback',
            targetReleaseRoot: sourceChangingTarget.compiled.releaseRoot,
          },
        );
        try {
          assert.equal(
            reversed.releaseRoot,
            sourceChangingTarget.compiled.releaseRoot,
            'a source-changing edge remains eligible and serves only after verification',
          );
        } finally {
          await reversed.close();
        }
      },
      // The 1 GB volume the combined parent took when its two installs filled
      // the default 256 MB at lineage entry 6 (sqlstate 53100).
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
