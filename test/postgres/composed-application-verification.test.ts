// postgres-suite: postgres-composed
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import test from 'node:test';
import {
  APPLICATION_IDS,
  composedApplicationDefinition,
} from '../../packages/domain/src/app/builder.js';
import {
  parseCompiledApplication,
  type ComposedApplicationRuntime,
} from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY } from '../../packages/postgres-provider/src/inventory-posting-capability-executor.js';
import { RequestRuntimeViewLoadError } from '../../packages/postgres-provider/src/request-runtime-view-service.js';
import { ReleaseReverseTransitionRefusal } from '../../packages/postgres-provider/src/release-reverse-transition-policy.js';
import {
  captureDeclaredCapabilityRefusal,
  declaredCapabilityVerificationRefusals,
  ReleaseVerificationIntegrityError,
} from '../../packages/postgres-provider/src/release-verification-service.js';
import { SEMANTIC_OPERATION_REQUEST_VERSION } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  appendSameProfileSuccessor,
  assertApprovalEnforcementAndApprovedActivation,
  assertBoundedFreshTenantInstallEvidence,
  assertBoundedInstallMatchesFullReplaySchema,
  assertComposedRuntimeGradesByDuration,
  assertConstrainedDomainVerificationCompleted,
  assertCurrentAuthorizationVertical,
  assertDurableProductEvidence,
  assertEntityOwnedCreateInput,
  assertExactSwapTriggerEnabled,
  assertFailClosedIdentitySeam,
  assertInventoryPostingAuthorizationBoundaries,
  assertInventoryPostingCapabilityRoute,
  assertMaterializerSeedingIsNarrowlyScoped,
  assertPurchaseOrderParentGuard,
  assertRealProductDefinition,
  assertRegisteredQueryLatencyIsGraded,
  assertVerificationFieldOriginCreates,
  authoredArtifactPath,
  compileScriptPath,
  compiledArtifactPath,
  connectionUrl,
  createRuntime,
  equalNormalizedDefinition,
  execFileAsync,
  listParty,
  persistedRevisionId,
  reopenServingRuntime,
  writeAcknowledgementBeside,
} from '../helpers/composed-application-suite.js';

test('composed product does not invent a verification evidence identity', async () => {
  const source = await readFile(
    resolve('packages/postgres-provider/src/composed-application-runtime.ts'),
    'utf8',
  );
  assert.doesNotMatch(source, /evidenceId\s*=\s*minted\(randomUUID\(\)\)/u);
});

test('historical reproduction cannot admit a non-conformant freshly compiled head', async () => {
  const compiledApplication = JSON.parse(
    await readFile(compiledArtifactPath, 'utf8'),
  ) as { applications: unknown[] };
  assert.ok(
    parseCompiledApplication(compiledApplication).applications.length > 0,
  );
  const nonConformantHead = JSON.parse(
    await readFile(authoredArtifactPath, 'utf8'),
  ) as {
    fields: Array<{ fieldId: string; searchable: boolean }>;
  };
  const unitField = nonConformantHead.fields.find(
    (field) => field.fieldId === 'northstar.app:field.stock_count_line_unit_id',
  );
  assert.ok(unitField?.searchable);
  unitField.searchable = false;
  const directory = await mkdtemp(
    resolve(tmpdir(), 'northstar-historical-head-scope-'),
  );
  const authoredPath = resolve(directory, 'app.authored.json');
  const compiledPath = resolve(directory, 'app.compiled.json');
  try {
    await Promise.all([
      writeFile(authoredPath, JSON.stringify(nonConformantHead)),
      writeFile(compiledPath, JSON.stringify(compiledApplication)),
      writeAcknowledgementBeside(authoredPath, nonConformantHead),
    ]);
    await assert.rejects(
      execFileAsync(process.execPath, ['--import', 'tsx', compileScriptPath], {
        cwd: resolve('.'),
        encoding: 'utf8',
        env: {
          ...process.env,
          NORTH_STAR_APP_AUTHORED_PATH: authoredPath,
          NORTH_STAR_APP_COMPILED_PATH: compiledPath,
        },
        maxBuffer: 2 * 1024 * 1024,
        timeout: 30_000,
      }),
      (error: unknown) =>
        error instanceof Error &&
        /COMPILER_SEARCH_SELECTION_STORAGE_UNUSABLE/u.test(
          `${error.message} ${'stderr' in error ? String(error.stderr) : ''}`,
        ),
      'historical entries reproduce leniently, but a newly authored head always compiles strictly and is refused',
    );
  } finally {
    await rm(directory, { force: true, recursive: true });
  }
});

test('capability verification records only the exact declared typed refusal', async () => {
  const expectedRefusal =
    INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY.verificationRefusal;
  const exact = Object.assign(new Error(expectedRefusal.reason), {
    code: expectedRefusal.code,
  });
  assert.deepEqual(
    await captureDeclaredCapabilityRefusal(
      Promise.reject(exact),
      expectedRefusal,
      'northstar.test:operation.capability',
    ),
    {
      code: expectedRefusal.code,
      kind: 'registeredCapabilityRefusal',
      operationId: 'northstar.test:operation.capability',
      reason: expectedRefusal.reason,
      schemaVersion: 'northstar.release-verification-capability-probe/v1',
    },
  );
  await assert.rejects(
    captureDeclaredCapabilityRefusal(
      Promise.reject(
        Object.assign(new Error(expectedRefusal.reason), {
          code: 'WRONG_REFUSAL',
        }),
      ),
      expectedRefusal,
      'northstar.test:operation.capability',
    ),
    (error: unknown) => {
      assert.ok(error instanceof ReleaseVerificationIntegrityError);
      assert.equal(error.code, 'VERIFICATION_CAPABILITY_REFUSAL_MISMATCH');
      return true;
    },
    'RIGHT_REASON_WRONG_CODE_MUST_FAIL',
  );
  await assert.rejects(
    captureDeclaredCapabilityRefusal(
      Promise.reject(
        Object.assign(
          new Error(
            'INVENTORY_POSTING_INPUT_INVALID: an adjustment requires at least one line',
          ),
          { code: expectedRefusal.code },
        ),
      ),
      expectedRefusal,
      'northstar.test:operation.capability',
    ),
    (error: unknown) => {
      assert.ok(error instanceof ReleaseVerificationIntegrityError);
      assert.equal(error.code, 'VERIFICATION_CAPABILITY_REFUSAL_MISMATCH');
      return true;
    },
    'RIGHT_CODE_WRONG_REASON_MUST_FAIL',
  );
  await assert.rejects(
    captureDeclaredCapabilityRefusal(
      Promise.resolve({ outcome: 'succeeded' }),
      expectedRefusal,
      'northstar.test:operation.capability',
    ),
    (error: unknown) => {
      assert.ok(error instanceof ReleaseVerificationIntegrityError);
      assert.equal(error.code, 'VERIFICATION_CAPABILITY_REFUSAL_NOT_OBSERVED');
      return true;
    },
    'SUCCESS_WITHOUT_REFUSAL_MUST_FAIL',
  );
});

test('capability verification fails closed when a factory declares no refusal', () => {
  const factoryWithoutRefusal = Object.freeze({
    capabilityId: INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY.capabilityId,
    create: INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY.create,
  }) as unknown as typeof INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY;
  assert.throws(
    () => declaredCapabilityVerificationRefusals([factoryWithoutRefusal]),
    (error: unknown) => {
      assert.ok(error instanceof ReleaseVerificationIntegrityError);
      assert.equal(
        error.code,
        'VERIFICATION_CAPABILITY_REFUSAL_CONTRACT_INVALID',
      );
      assert.match(error.message, /must declare its exact refusal/u);
      return true;
    },
    'MISSING_FACTORY_REFUSAL_MUST_FAIL_CLOSED',
  );
});

test('fresh-tenant install refuses a failing intermediate transition', async () => {
  const compiledApplication = appendSameProfileSuccessor(
    appendSameProfileSuccessor(
      JSON.parse(await readFile(compiledArtifactPath, 'utf8')),
    ),
  ) as { applications: unknown[] };
  assert.ok(
    compiledApplication.applications.length >= 3,
    'the fixture constructs two successors even after a one-entry re-baseline',
  );
  const firstIntermediate = compiledApplication.applications[1]!;
  compiledApplication.applications[1] = compiledApplication.applications[2]!;
  compiledApplication.applications[2] = firstIntermediate;
  await withEphemeralPostgres(
    'invalid-fresh-transition',
    async ({ connection }) => {
      await assert.rejects(
        createRuntime(
          compiledApplication,
          connectionUrl(connection),
          'failing-intermediate-transition',
        ),
        /transition does not match its declared previous release/u,
      );
    },
  );
});

// ADR-0047 §6, the direction the revision check alone cannot establish. Shared
// revision proves the two releases compile the same SOURCE; it does not prove
// the profile is what differs. Compilation identity also folds in the expected
// active release, the dependency closure and the limits, so a same-revision
// SAME-profile successor exists -- it has no revision-parent edge either, so
// authorization returns null down the identical path. Naming that a
// profile-only edge would be the same misnaming §6 exists to forbid.
//
// Deliberately its own lifecycle rather than another tenant on the test above,
// whose 300s bound is already 1.42x consumed.
//
// DECLARED GAP -- ADR-0047 §6's negative direction is NOT observed. This test
// proves that a same-revision, same-profile edge does not receive the
// profile-only name. It cannot prove the classifier was reached at all: a
// request rejected earlier by the index guard throws the same
// ReleaseReverseTransitionRefusal class with a code that likewise differs from
// the profile-only one, so both surviving assertions pass either way. Restoring
// an exact-code pin does not close this -- production emits that same code from
// the index guard AND the post-authorization fallback, so the pin was
// restrictive without ever being probative.
//
// Closing it needs a production observation distinguishing the two refusal
// sites: an execution counter after reverse authorization returns null, or a
// structured origin/phase field on the refusal. Both are changes to the refusal
// mechanism, which is `rollback-release-edge`'s subject, where this is now a
// binding criterion. Declared here in the ADR-0044 sense -- a structural
// absence, stated and observable, rather than a silent inability.
test(
  'a same-profile successor over one revision is not named a profile-only edge',
  { timeout: 300_000 },
  async () => {
    await withEphemeralPostgres(
      'proj-disc-same-profile-edge',
      async ({ connection, pool }) => {
        const lineage = appendSameProfileSuccessor(
          JSON.parse(await readFile(compiledArtifactPath, 'utf8')) as unknown,
        );
        const parsed = parseCompiledApplication(lineage);
        const head = parsed.application;
        const target = parsed.applications.at(-2)!;

        // The construction is the control: assert it really is same-source,
        // same-profile, distinct-root before drawing any conclusion from it.
        assert.ok(
          equalNormalizedDefinition(
            head.normalizedDefinitionBytes,
            target.normalizedDefinitionBytes,
          ),
        );
        assert.equal(
          head.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
          target.compiled.bundle.releaseManifest.compilerSemanticProfileVersion,
        );
        assert.notEqual(head.compiled.releaseRoot, target.compiled.releaseRoot);

        const databaseUrl = connectionUrl(connection);
        const slug = 'same-profile-edge-tenant';
        const serving = await createRuntime(lineage, databaseUrl, slug);
        assert.equal(serving.releaseRoot, head.compiled.releaseRoot);

        // OBSERVE the persisted effect rather than inferring it. "Same bytes,
        // therefore ensurePersistedRelease reused a revision" is a claim about
        // the current implementation, and two broken trees satisfy the byte
        // assertions above while failing here: a duplicate persisted as its own
        // revision with no usable parent edge still returns null and still
        // raises the same refusal, and a request rejected early by the index
        // check raises the same code from a different site. Only the persisted
        // revision identity distinguishes them.
        const headRevisionId = await persistedRevisionId(
          pool,
          serving.identity,
          head.compiled.releaseRoot,
        );
        const targetRevisionId = await persistedRevisionId(
          pool,
          serving.identity,
          target.compiled.releaseRoot,
        );
        assert.equal(
          headRevisionId,
          targetRevisionId,
          'the two releases must be persisted against ONE package revision, or this is not the same-revision edge under test',
        );
        await serving.close();

        await assert.rejects(
          createRuntime(lineage, databaseUrl, slug, {
            kind: 'rollback',
            targetReleaseRoot: target.compiled.releaseRoot,
          }),
          (error: unknown) => {
            assert.ok(error instanceof ReleaseReverseTransitionRefusal);
            // Assert ONLY what this test proves: the profile-only name is not
            // applied to an edge whose profiles are equal. The fallback code
            // this currently lands on is itself inaccurate after the index
            // check has passed -- that misnaming predates this packet and is
            // routed to `rollback-release-edge`. Pinning it here would make a
            // false name contractual and obstruct the packet that fixes it.
            assert.notEqual(
              error.code,
              'ROLLBACK_ACROSS_PROFILE_ONLY_EDGE',
              'the profiles are equal, so this edge is not profile-only',
            );
            return true;
          },
        );
      },
    );
  },
);

// Harness limit, not a product budget. Each fresh tenant applies every
// immutable application transition in the recorded lineage but verifies only
// the serving release, recording each non-serving release explicitly. The
// unchanged 256 MiB harness moved from >300s/capacity exhaustion to 54.6s and
// a 50.30 MiB peak when that lineage held five application entries.
//
// Both figures are now stale and the timeout is the reason to say so. The
// lineage holds NINE application entries, and this test drives TWO tenants,
// both for the gateway-persistence subject.
//
// THE SPLIT PRESCRIBED BELOW HAS BEEN TAKEN, by `LANG-ADOPT-v5`, and it took
// two rounds because the first was measured standalone and the bound is
// in-matrix. Adoption made the artifact's head source-changing rather than a
// profile sibling, which swapped which ADR-0047 §6 rollback direction could
// borrow the real head and which needed a served tenant of its own. Round one
// moved the source-changing direction out and left three tenants here: 251.1s
// standalone, 1.19x margin, and then a TIMEOUT at 300s in the matrix. Round two
// moved the profile-only direction out as well. Both now live in the two
// "ADR-0047 §6" rollback-edge tests, one per direction since RETURNS, and this
// test is back to the two tenants it had before adoption.
//
// THE LESSON IS THE UNIT, not the number: a standalone measurement is not
// evidence about this bound. The prior in-matrix figure was 210.9s at a8c9d07
// against 117.6s standalone — a 1.79x load factor — and 251.1s standalone
// against that factor was never going to fit. Quote the in-matrix figure or
// quote nothing; that is also how the 54.6s figure above went stale.
//
// If this reds on timing again, split again. It is NOT to raise the bound:
// that widens what starvation is permitted to look like, which is the standing
// prohibition this repository carries.
test(
  'composed product activates through the kernel and persists tenant-scoped gateway data',
  { timeout: 300_000 },
  async (context) => {
    await withEphemeralPostgres(
      'g2-p5e-composed-application',
      async ({ connection, pool }) => {
        const compiledApplication = JSON.parse(
          await readFile(compiledArtifactPath, 'utf8'),
        ) as unknown;
        const authoredApplication = JSON.parse(
          await readFile(authoredArtifactPath, 'utf8'),
        ) as unknown;
        assert.deepEqual(
          authoredApplication,
          composedApplicationDefinition(),
          'the checked-in authored artifact is generated from the shared module factories',
        );
        const databaseUrl = connectionUrl(connection);
        const refusedIntermediateRoots: string[] = [];
        let tenantA = await createRuntime(
          compiledApplication,
          databaseUrl,
          'composed-tenant-a',
          undefined,
          async (observation) => {
            await assert.rejects(
              observation.loadActiveRuntimeDefinition,
              (error: unknown) => {
                assert.ok(error instanceof RequestRuntimeViewLoadError);
                assert.equal(error.code, 'ACTIVE_RELEASE_NOT_ADMITTED');
                return true;
              },
            );
            refusedIntermediateRoots.push(observation.releaseRoot);
          },
        );
        const firstTenantLineage =
          parseCompiledApplication(compiledApplication);
        assert.deepEqual(
          refusedIntermediateRoots,
          [firstTenantLineage.bootstrap, ...firstTenantLineage.applications]
            .slice(0, -1)
            .map((release) => release.compiled.releaseRoot),
          'every active intermediate pointer refuses request serving until semantic admission',
        );
        let tenantB: ComposedApplicationRuntime | undefined;
        try {
          assert.equal(tenantA.triggerEnabledDuringActivation, true);
          await assertExactSwapTriggerEnabled(pool);
          await assertRealProductDefinition(tenantA);
          await assertDurableProductEvidence(pool, tenantA);
          await assertBoundedFreshTenantInstallEvidence(
            pool,
            tenantA,
            compiledApplication,
            connection,
          );
          await assertBoundedInstallMatchesFullReplaySchema(pool);
          await context.test(
            'semantic verification keeps constrained-domain probes outside compiled partial uniqueness',
            () =>
              assertConstrainedDomainVerificationCompleted(
                pool,
                connection,
                tenantA,
                compiledApplication,
              ),
          );
          await context.test(
            'a released purchase order refuses every line mutation, and a draft one admits them',
            () =>
              assertPurchaseOrderParentGuard(
                pool,
                tenantA,
                compiledApplication,
              ),
          );
          await context.test(
            'entity-owned create takes its derived legal-entity input through the real operation path',
            () =>
              assertEntityOwnedCreateInput(pool, tenantA, compiledApplication),
          );
          await context.test(
            'verification persists required field references and leaves optional references unset',
            () =>
              assertVerificationFieldOriginCreates(
                pool,
                tenantA,
                compiledApplication,
              ),
          );
          await context.test(
            'registered Inventory posting route commits once and absorbs an identical replay',
            () =>
              assertInventoryPostingCapabilityRoute(
                pool,
                tenantA,
                compiledApplication,
              ),
          );
          await context.test(
            'posting authorization binds authoritative entity scope and preserves committed truth across read revocation',
            () =>
              assertInventoryPostingAuthorizationBoundaries(
                pool,
                tenantA,
                compiledApplication,
              ),
          );
          const recordId = randomUUID();
          const created = await tenantA.entry.run(
            { headers: { authorization: 'local' } },
            (view) =>
              tenantA.operationGateway.invoke(
                view,
                {
                  confirmationGrant: null,
                  idempotencyKey: randomUUID(),
                  input: {
                    recordId,
                    values: {
                      [APPLICATION_IDS.party.fieldIds.contactSummary]:
                        'persisted@example.test',
                      [APPLICATION_IDS.party.fieldIds.name]:
                        'Persistent Browser Party',
                      [APPLICATION_IDS.party.fieldIds.number]: 'P-REAL-001',
                    },
                  },
                  operationId: APPLICATION_IDS.party.createOperationId,
                  schemaVersion: SEMANTIC_OPERATION_REQUEST_VERSION,
                },
                tenantA.operationMediation.issueInvocation(view, 'UI'),
              ),
          );
          assert.equal(created.outcome, 'succeeded');

          const separateRequest = await listParty(tenantA);
          assert.deepEqual(
            separateRequest.records.map((record) => record.recordId),
            [recordId],
            'a separate gateway request reads the committed PostgreSQL row',
          );
          await context.test(
            'current grants enforce allow, read-only, revocation, scope and denial evidence on one pinned runtime',
            () =>
              assertCurrentAuthorizationVertical(
                pool,
                tenantA,
                compiledApplication,
                connection,
              ),
          );
          await context.test(
            'a composed runtime with no verified identity integration fails request entry closed',
            () =>
              assertFailClosedIdentitySeam(
                compiledApplication,
                databaseUrl,
                'composed-tenant-a',
              ),
          );

          await tenantA.close();
          tenantA = await createRuntime(
            compiledApplication,
            databaseUrl,
            'composed-tenant-a',
          );
          const afterRestart = await listParty(tenantA);
          assert.deepEqual(
            afterRestart.records.map((record) => record.recordId),
            [recordId],
            'the row survives composition-root reconstruction',
          );
          await context.test(
            'registered query latency is graded on the real request path',
            (ladderContext) =>
              assertRegisteredQueryLatencyIsGraded(tenantA, ladderContext),
          );
          await context.test(
            'a composed runtime grades a real read by its measured duration',
            () =>
              assertComposedRuntimeGradesByDuration(
                compiledApplication,
                databaseUrl,
              ),
          );

          tenantB = await createRuntime(
            compiledApplication,
            databaseUrl,
            'composed-tenant-b',
          );
          const isolated = await listParty(tenantB);
          assert.equal(isolated.listCoverage?.totalCount, 0);
          assert.deepEqual(isolated.records, []);
          tenantB = await reopenServingRuntime(
            tenantB,
            compiledApplication,
            databaseUrl,
            'composed-tenant-b',
          );
          await context.test(
            'materializer seeding and the provider-written projection stay narrowly scoped across tenants',
            () =>
              assertMaterializerSeedingIsNarrowlyScoped(
                pool,
                connection,
                tenantA,
                tenantB as ComposedApplicationRuntime,
                compiledApplication,
              ),
          );
          await assertApprovalEnforcementAndApprovedActivation(
            tenantA,
            compiledApplication,
            connection,
            pool,
          );
          await assertExactSwapTriggerEnabled(pool);
        } finally {
          await Promise.all([
            tenantA.close(),
            tenantB?.close() ?? Promise.resolve(),
          ]);
        }
      },
      // Two tenants install the whole lineage and a third verification runs a
      // candidate, each keeping its release artifacts and write-ahead log. At
      // lineage entry 4 (DOCUMENT-POSTING's, about 7 MB more per install) the
      // candidate verification filled the default 256 MB volume (TRAIN-AA
      // 46174161414; locally the server went into crash recovery on that
      // tmpfs with no OOM kill), so this parent runs on the lineage preset.
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
