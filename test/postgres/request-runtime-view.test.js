"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-291 (estimate 369 s)
require("../helpers/use-orders-design.js");
const document_stock_fixture_js_1 = require("../helpers/document-stock-fixture.js");
const posting_release_snapshot_js_1 = require("../helpers/posting-release-snapshot.js");
const move_approval_js_1 = require("../../packages/canonical-model/src/move-approval.js");
const document_posting_js_1 = require("../../packages/canonical-model/src/document-posting.js");
const inventory_document_posting_js_1 = require("../../packages/canonical-model/src/inventory-document-posting.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const release_envelope_js_1 = require("../../packages/customization/src/release-envelope.js");
const node_url_1 = require("node:url");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const node_util_1 = require("node:util");
const pg_1 = __importDefault(require("pg"));
// LOT-SERIAL-2: the shipped screens take lot and serial numbers.
const stock_numbers_js_1 = require("../../packages/canonical-model/src/stock-numbers.js");
const reversibility_js_1 = require("../../packages/canonical-model/src/reversibility.js");
const compiled_view_js_1 = require("../agent/compiled-view.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const reader_rungs_js_1 = require("../../packages/canonical-model/src/reader-rungs.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const archived_runtime_process_js_1 = require("../helpers/archived-runtime-process.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const design_in_use_js_1 = require("../helpers/design-in-use.js");
const index_js_3 = require("../../packages/domain/src/inventory/index.js");
const index_js_4 = require("../../packages/platform-runtime/src/index.js");
const release_activation_service_js_1 = require("../../packages/postgres-provider/src/release-activation-service.js");
const verified_fixture_release_js_1 = require("../helpers/verified-fixture-release.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const release_verification_service_js_1 = require("../../packages/postgres-provider/src/release-verification-service.js");
const migrations_js_1 = require("../../packages/postgres-provider/src/migrations.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const helpers_js_1 = require("../compiler/helpers.js");
const assert_composed_inventory_js_1 = require("../helpers/assert-composed-inventory.js");
const archived_commit_js_1 = require("../helpers/archived-commit.js");
const postgres_js_1 = require("../helpers/postgres.js");
const release_verification_fixture_js_1 = require("./release-verification-fixture.js");
const execFileAsync = (0, node_util_1.promisify)(node_child_process_1.execFile);
const checkedInMigrations = (0, node_path_1.resolve)('db/migrations');
// The STOCK-COUNTS merge: its release file is the archived head plus the count release.
const STOCK_COUNT_RELEASE_REVISION = 'b8a91a6f94c3c1ad6aa505fe81adee39412f6777';
(0, node_test_1.default)('STOCK-COUNTS: the archived rung-34 reader serves the prior release and refuses the STOCK-COUNTS release from its merge by name', { timeout: 600_000 }, async () => {
    const archivedRevision = application_before_stock_count_workflow_js_1.STOCK_COUNT_PRECEDING_READER;
    (0, archived_commit_js_1.requireCommit)(archivedRevision);
    (0, archived_commit_js_1.requireCommit)(STOCK_COUNT_RELEASE_REVISION);
    const releasePath = 'apps/web/release/app.compiled.json';
    const old = JSON.parse((await execFileAsync('git', ['show', `${archivedRevision}:${releasePath}`], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
    })).stdout);
    const prior = old.application ?? old.applications.at(-1);
    // ADR-0066: the checked-in lineage is re-baselined to one entry, so the
    // count release is read from its own merge, as the prior release is.
    const shipped = JSON.parse((await execFileAsync('git', ['show', `${STOCK_COUNT_RELEASE_REVISION}:${releasePath}`], {
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
    })).stdout);
    const priorIndex = shipped.applications.findIndex((release) => release.releaseRoot === prior.releaseRoot);
    strict_1.default.ok(priorIndex >= 0 && shipped.applications[priorIndex + 1]);
    strict_1.default.deepEqual(shipped.applications[priorIndex], prior);
    strict_1.default.deepEqual(shipped.bootstrap, old.bootstrap);
    await (0, postgres_js_1.withEphemeralPostgres)('stock-count-reader', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const currentApp = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: {
                ...shipped,
                applications: shipped.applications.slice(0, priorIndex + 2),
            },
            databaseUrl,
            port: 0,
            tenantSlug: 'stock-count-fenced',
        });
        try {
            const [row] = (await pool.query(`SELECT r.desired_state, (
          SELECT jsonb_object_agg(b.content_hash, encode(b.canonical_bytes, 'base64'))
            FROM platform.release_artifact_blobs b
           WHERE b.content_hash = t.content_hash OR EXISTS (
             SELECT FROM platform.tenant_release_artifact_links l
              WHERE l.tenant_id = t.tenant_id AND l.environment_id = t.environment_id
                AND l.release_id = t.release_id AND l.content_hash = b.content_hash
                AND l.artifact_kind = b.artifact_kind)
        ) AS artifacts
          FROM platform.tenant_releases t
          JOIN platform.app_package_revisions r
            ON r.tenant_id = t.tenant_id AND r.revision_id = t.app_package_revision_id
         WHERE t.tenant_id = $1 AND t.environment_id = $2 AND t.content_hash = $3`, [
                currentApp.runtime.identity.tenantId,
                currentApp.runtime.identity.environmentId,
                prior.releaseRoot,
            ])).rows;
            strict_1.default.ok(row, 'the prior admitted release is persisted in the shipped lineage');
            strict_1.default.deepEqual(row.desired_state, Buffer.from(prior.normalizedDefinitionBytesBase64, 'base64'));
            const persistedArtifacts = Object.fromEntries(Object.entries(row.artifacts).map(([hash, bytes]) => [
                hash,
                Buffer.from(bytes, 'base64'),
            ]));
            strict_1.default.deepEqual(persistedArtifacts, Object.fromEntries(prior.artifacts.map((artifact) => [
                artifact.contentHash,
                Buffer.from(artifact.canonicalBytesBase64, 'base64'),
            ])));
            const priorApp = await (0, composition_root_js_1.startComposedApplication)({
                compiledApplication: old,
                databaseUrl,
                port: 0,
                tenantSlug: 'stock-count-prior',
            });
            try {
                const item = '71000000-0000-4000-8000-000000000011';
                const request = {
                    databaseUrl,
                    queryId: 'northstar.app:query.item_get',
                    args: { includeArchived: false, recordId: item },
                };
                await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(archivedRevision, async (run) => {
                    const served = (await run(archived_runtime_process_js_1.archivedStockCountQuery, {
                        ...request,
                        identity: priorApp.runtime.identity,
                    }));
                    strict_1.default.equal(served.outcome, 'queried', JSON.stringify(served));
                    strict_1.default.equal(served.root, prior.releaseRoot);
                    strict_1.default.deepEqual(served.records?.map((record) => record.recordId), [item]);
                    const refused = (await run(archived_runtime_process_js_1.archivedStockCountQuery, {
                        ...request,
                        identity: currentApp.runtime.identity,
                    }));
                    strict_1.default.equal(refused.outcome, 'refused');
                    strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY', JSON.stringify(refused));
                    strict_1.default.match(refused.message ?? '', /northstar\.runtime:capability\.surface-manifest.*requires version 35 and this runtime supports 34/u);
                });
            }
            finally {
                await priorApp.close();
            }
        }
        finally {
            await currentApp.close();
        }
    });
});
// AI-UNDO-1: the main this slice merged (d8aad66b3, after ff43eb02e). Its
// serving binary reads agent discovery up to 4.
const AI_UNDO_PRECEDING_READER = 'd8aad66b3e6ee6231b0580f2702c26d116f5a68c';
(0, node_test_1.default)('AI-UNDO-1: the archived pre-merge reader serves its own release and refuses a v3 reversibility release by agent-discovery floor 5', { timeout: 900_000 }, async () => {
    (0, archived_commit_js_1.requireCommit)(AI_UNDO_PRECEDING_READER);
    const releasePath = 'apps/web/release/app.compiled.json';
    const old = JSON.parse((await execFileAsync('git', ['show', `${AI_UNDO_PRECEDING_READER}:${releasePath}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })).stdout);
    const shipped = (0, compiled_view_js_1.compiledAppViewV3)().envelope;
    // The checked-in release may be a v2 lineage: its last entry is the head.
    const head = (shipped.applications?.at(-1) ?? shipped.application);
    strict_1.default.equal(head.releaseManifest.projections.find((projection) => projection.familyId === index_js_2.PROJECTION_FAMILY_IDS.agentDiscovery)?.requiredRuntimeCapability.minimumVersion, reversibility_js_1.REVERSIBILITY_AGENT_READER);
    // ADR-0066: a re-baseline leaves no transition from the predecessor, so
    // the predecessor and the new head are installed for separate tenants.
    await (0, postgres_js_1.withEphemeralPostgres)('reversibility-reader', async ({ connection }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const priorApp = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: old,
            databaseUrl,
            port: 0,
            tenantSlug: 'reversibility-prior',
        });
        try {
            await (0, postgres_js_1.withEphemeralPostgres)('reversibility-current', async ({ connection: currentConnection, pool }) => {
                const currentDatabase = `postgresql://${String(currentConnection.user)}@${String(currentConnection.host)}:${String(currentConnection.port)}/${String(currentConnection.database)}`;
                const currentApp = await (0, composition_root_js_1.startComposedApplication)({
                    compiledApplication: shipped,
                    databaseUrl: currentDatabase,
                    port: 0,
                    tenantSlug: 'reversibility-current',
                });
                try {
                    // The new head's rows are persisted byte for byte.
                    const [row] = (await pool.query(`SELECT r.desired_state, (
          SELECT jsonb_object_agg(b.content_hash, encode(b.canonical_bytes, 'base64'))
            FROM platform.release_artifact_blobs b
           WHERE b.content_hash = t.content_hash OR EXISTS (
             SELECT FROM platform.tenant_release_artifact_links l
              WHERE l.tenant_id = t.tenant_id AND l.environment_id = t.environment_id
                AND l.release_id = t.release_id AND l.content_hash = b.content_hash
                AND l.artifact_kind = b.artifact_kind)
        ) AS artifacts
          FROM platform.tenant_releases t
          JOIN platform.app_package_revisions r
            ON r.tenant_id = t.tenant_id AND r.revision_id = t.app_package_revision_id
         WHERE t.tenant_id = $1 AND t.environment_id = $2 AND t.content_hash = $3`, [
                        currentApp.runtime.identity.tenantId,
                        currentApp.runtime.identity.environmentId,
                        head.releaseRoot,
                    ])).rows;
                    strict_1.default.ok(row, 'the new head is persisted');
                    strict_1.default.deepEqual(row.desired_state, Buffer.from(head.normalizedDefinitionBytesBase64, 'base64'));
                    strict_1.default.deepEqual(Object.fromEntries(Object.entries(row.artifacts).map(([hash, bytes]) => [
                        hash,
                        Buffer.from(bytes, 'base64'),
                    ])), Object.fromEntries(head.artifacts.map((artifact) => [
                        artifact.contentHash,
                        Buffer.from(artifact.canonicalBytesBase64, 'base64'),
                    ])));
                    const item = '71000000-0000-4000-8000-000000000011';
                    const request = {
                        databaseUrl,
                        queryId: 'northstar.app:query.item_get',
                        args: { includeArchived: false, recordId: item },
                    };
                    await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(AI_UNDO_PRECEDING_READER, async (run) => {
                        const served = (await run(archived_runtime_process_js_1.archivedStockCountQuery, {
                            ...request,
                            identity: priorApp.runtime.identity,
                        }));
                        strict_1.default.equal(served.outcome, 'queried', JSON.stringify(served));
                        strict_1.default.equal(served.root, (old.application ?? old.applications.at(-1)).releaseRoot);
                        strict_1.default.deepEqual(served.records?.map((record) => record.recordId), [item]);
                        const refused = (await run(archived_runtime_process_js_1.archivedStockCountQuery, {
                            ...request,
                            databaseUrl: currentDatabase,
                            identity: currentApp.runtime.identity,
                        }));
                        strict_1.default.equal(refused.outcome, 'refused');
                        strict_1.default.equal(refused.code, 'UNSUPPORTED_RUNTIME_CAPABILITY', JSON.stringify(refused));
                        strict_1.default.equal(refused.message, `runtime capability northstar.runtime:capability.operation-catalog requires version ${move_approval_js_1.STAGED_CHANGE_WRITER_OPERATION_READER} and this runtime supports 6`);
                    });
                }
                finally {
                    await currentApp.close();
                }
            });
        }
        finally {
            await priorApp.close();
        }
    });
});
const tenantA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const tenantB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const environmentA = 'a1000000-0000-4000-8000-000000000001';
const environmentB = 'b1000000-0000-4000-8000-000000000001';
const versionEnvironment = 'a1000000-0000-4000-8000-000000000003';
const brokenEnvironment = 'a1000000-0000-4000-8000-000000000002';
const missingEnvironment = 'a1000000-0000-4000-8000-000000000099';
const principalA = 'aa000000-0000-4000-8000-000000000001';
const principalB = 'bb000000-0000-4000-8000-000000000001';
const approverA = 'ac000000-0000-4000-8000-000000000002';
const approverB = 'bc000000-0000-4000-8000-000000000002';
const authorityOperator = 'a9000000-0000-4000-8000-000000000009';
const unknownSurfacePayloadVersion = 'northstar.surface-manifest-payload/unknown';
/**
 * THE CONTROL THAT OBSERVES THE COMPARISON ITSELF, required by the orchestrator
 * when the bridge was granted: *"floor 3 must refuse against a registry
 * declaring only 2, or the control never observes the comparison it exists to
 * prove."*
 *
 * The end-to-end pair below cannot do this. The live registry declares 3 and
 * ships 3, so no real release can produce a supported-BELOW-demanded case
 * against it -- the only reachable refusal is an absurd floor like 999, and a
 * comparison implemented as `minimumVersion > 100` would satisfy that while
 * passing everything real. The registry is therefore taken as a PARAMETER, and
 * this exercises the boundary at 2/3/4 where the two rules actually differ.
 *
 * `adoption-selector-seam` is the repository's own five-round proof that only a
 * seam taking the choice as a parameter can observe the choice. Same shape, one
 * subsystem over.
 */
(0, node_test_1.default)('the capability comparison binds the family to its capability, then compares versions', () => {
    const surface = index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest;
    const requirement = {
        capabilityId: 'northstar.runtime:capability.surface-manifest',
        minimumVersion: 5,
    };
    const registryAt = (maximumSupportedVersion) => ({
        [surface]: {
            capabilityId: 'northstar.runtime:capability.surface-manifest',
            maximumSupportedVersion,
        },
    });
    // The one the orchestrator named: the SAME floor that serves in production
    // must refuse against a runtime declaring less.
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(surface, requirement, registryAt(4)) ?? '', /requires version 5 and this runtime supports 4/);
    // Admission twins at the boundary, so the refusal is discriminating rather
    // than a wall: equal serves, and greater serves, because a floor is a MINIMUM
    // and support is cumulative.
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(surface, requirement, registryAt(5)), null);
    strict_1.default.equal((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(surface, requirement, registryAt(6)), null);
    // HOT-FILES-1: rungs 22-34 as literals (some predate constants) and every
    // registered surface rung from the one registry, so a new rung needs no
    // edit here.
    const surfaceFloors = [
        ...new Set([
            ...Array.from({ length: 13 }, (_, index) => 22 + index),
            ...Object.values(reader_rungs_js_1.SURFACE_READER_RUNGS),
        ]),
    ].sort((left, right) => left - right);
    // HOT-FILES-1: a renumbering collision (two capabilities on one rung) is
    // refused by test/unit/reader-rung-registry.test.ts.
    for (const reader of surfaceFloors) {
        for (const floor of surfaceFloors) {
            const refusal = (0, request_runtime_view_js_1.unsupportedRuntimeCapability)(surface, { ...requirement, minimumVersion: floor }, registryAt(reader));
            strict_1.default.equal(refusal === null, floor <= reader, `reader ${reader}, release ${floor}`);
        }
    }
    // THE BORROWED-CAPABILITY BYPASS, added on round-2 review. A surface manifest
    // declaring ANOTHER family's known capability at a floor this runtime does
    // support was previously served: the comparison saw a known id and a
    // satisfiable version and never asked whether the family was entitled to that
    // id. The floor the surface actually owed was never compared at all.
    //
    // Note the specimen is otherwise entirely valid -- known capability, floor 1,
    // registry that supports it -- so the ONLY thing wrong is the pairing.
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(surface, {
        capabilityId: 'northstar.runtime:capability.semantic-model',
        minimumVersion: 1,
    }, {
        ...registryAt(4),
        [index_js_2.PROJECTION_FAMILY_IDS.semanticModel]: {
            capabilityId: 'northstar.runtime:capability.semantic-model',
            maximumSupportedVersion: 1,
        },
    }) ?? '', /must declare northstar\.runtime:capability\.surface-manifest and declares northstar\.runtime:capability\.semantic-model/);
    // Fails closed on a family nobody declared. Treating unknown as permitted is
    // how a new projection family would serve itself into an unaware reader.
    strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(surface, requirement, {}) ?? '', /projection family is unknown to this runtime/);
    // The live table binds the pair the compiler emits. Pinned so that renaming a
    // capability on one side alone reds here rather than in production.
    strict_1.default.deepEqual(request_runtime_view_js_1.SUPPORTED_RUNTIME_CAPABILITIES[surface], {
        capabilityId: 'northstar.runtime:capability.surface-manifest',
        maximumSupportedVersion: reader_rungs_js_1.SURFACE_READER_MAXIMUM,
    });
});
(0, node_test_1.default)('G1-P5 pins one immutable release while policy and pointer authority remain current', async (t) => {
    const bootstrapBytes = (0, helpers_js_1.fixtureBytes)('bootstrap');
    const verticalBytes = (0, release_verification_fixture_js_1.definitionWithoutAssertions)(bootstrapBytes, '1.0.1');
    const groupedBytes = groupedNavigationDefinitionBytes();
    const bootstrap = mustCompile(bootstrapBytes);
    const vertical = mustCompile(verticalBytes);
    const grouped = withoutVerificationScenarios(mustCompile(groupedBytes));
    const unknownSurfaceVersion = rewriteSurfacePayloadVersions(grouped, {
        envelopeVersion: unknownSurfacePayloadVersion,
        payloadVersion: unknownSurfacePayloadVersion,
    });
    const mismatchedSurfaceVersion = rewriteSurfacePayloadVersions(grouped, {
        envelopeVersion: index_js_2.GROUPED_SURFACE_MANIFEST_PAYLOAD_VERSION,
        payloadVersion: index_js_2.FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION,
    });
    // A floor beyond anything this runtime declares, with a completely valid
    // payload. The ONLY thing wrong with this release is the demand.
    const unsupportedCapabilityFloor = withSurfaceCapabilityFloor(grouped, 999);
    // The same unsupported floor, PLUS a payload this runtime would also refuse.
    // It exists to observe ORDER: if the capability gate runs where it claims to,
    // this reports the capability code; if it ran after the payload were decoded,
    // it would report `projection payload version or kind is unsupported`
    // instead. Two reasons to fail, deliberately, because the fact under test is
    // WHICH ONE FIRES FIRST rather than whether it fails.
    const unsupportedCapabilityAndBadPayload = withSurfaceCapabilityFloor(grouped, 999, (payload) => {
        payload.kind = 'notASurfaceManifestPayload';
    });
    // A THIRD unsupported specimen, at 998 rather than 999 purely so it is a
    // distinct release. Each of these controls activates its own release, and the
    // pointer refuses re-activating the one already serving, so reusing 999 here
    // fails on the swap constraint rather than on anything under test.
    //
    // **It isolates ACTIVATION IDENTITY, not STORAGE — recorded on the confirm
    // arm, which found this and it is worth knowing.** The floor lives in the
    // projection MANIFEST, and `withSurfaceCapabilityFloor`'s payload mutation
    // here is a no-op, so 998, 999 and the ordinary grouped release all produce a
    // byte-identical surface CHUNK. `release_artifact_blobs` is keyed globally by
    // content hash, so `corruptSurfaceChunkBytes` corrupts the blob those three
    // releases SHARE.
    //
    // The current results are unaffected — both refusal controls run before the
    // corruption, and the deleted-link twin fails at its link before ever reading
    // the blob — but that makes the nested test ORDER load-bearing rather than
    // incidental. Reordering these subtests can break them without any production
    // change.
    const unsupportedCapabilityForCorruption = withSurfaceCapabilityFloor(grouped, 998);
    // CONNECT-1: a surface consumer bound to Address with no connector
    // declaration, and an Address map floor with no Address consumer at all.
    const addressBoundUndeclared = withSurfaceCapabilityFloor(grouped, 22, (payload) => {
        payload.addressBindings = [];
    });
    const addressFloorUnbound = withSurfaceCapabilityFloor(grouped, index_js_1.ADDRESS_MAP_READER);
    await (0, postgres_js_1.withEphemeralPostgres)('request-runtime-view', async ({ connection, pool }) => {
        const admin = await pool.connect();
        try {
            await (0, migrations_js_1.runMigrations)(admin, await (0, migrations_js_1.loadMigrations)(checkedInMigrations));
            await seedScopes(admin);
            await makeInvisibleReleaseFixture(admin);
        }
        finally {
            admin.release();
        }
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 7,
            user: 'north_star_runtime',
        });
        const identities = new Map([
            [
                'Bearer tenant-a',
                {
                    environmentId: environmentA,
                    principalId: principalA,
                    tenantId: tenantA,
                },
            ],
            [
                'Bearer tenant-b',
                {
                    environmentId: environmentB,
                    principalId: principalB,
                    tenantId: tenantB,
                },
            ],
            [
                'Bearer broken',
                {
                    environmentId: brokenEnvironment,
                    principalId: principalA,
                    tenantId: tenantA,
                },
            ],
            [
                'Bearer missing',
                {
                    environmentId: missingEnvironment,
                    principalId: principalA,
                    tenantId: tenantA,
                },
            ],
        ]);
        const authenticatedEntry = new request_context_js_1.AuthenticatedRequestEntryAdapter(async (request) => {
            const authorization = request.headers?.authorization;
            return typeof authorization === 'string'
                ? (identities.get(authorization) ?? null)
                : null;
        });
        const contextA = await issuedContext(tenantA, environmentA, principalA);
        const contextB = await issuedContext(tenantB, environmentB, principalB);
        const approverContextA = await issuedContext(tenantA, environmentA, approverA);
        const approverContextB = await issuedContext(tenantB, environmentB, approverB);
        const versionContext = await issuedContext(tenantA, versionEnvironment, principalA);
        const versionApproverContext = await issuedContext(tenantA, versionEnvironment, approverA);
        const systemContextA = await issuedContext(tenantA, environmentA, index_js_4.SYSTEM_EXECUTION_PRINCIPAL.principalId);
        const systemContextB = await issuedContext(tenantB, environmentB, index_js_4.SYSTEM_EXECUTION_PRINCIPAL.principalId);
        const versionSystemContext = await issuedContext(tenantA, versionEnvironment, index_js_4.SYSTEM_EXECUTION_PRINCIPAL.principalId);
        try {
            const releasesA = await seedReleases(runtimePool, contextA, [
                [bootstrapBytes, bootstrap],
                [verticalBytes, vertical],
            ]);
            const releasesB = await seedReleases(runtimePool, contextB, [
                [bootstrapBytes, bootstrap],
            ]);
            const versionReleases = await seedReleases(runtimePool, versionContext, [
                [groupedBytes, grouped],
                [groupedBytes, unknownSurfaceVersion],
                [groupedBytes, mismatchedSurfaceVersion],
                [groupedBytes, unsupportedCapabilityFloor],
                [groupedBytes, unsupportedCapabilityAndBadPayload],
                [groupedBytes, unsupportedCapabilityForCorruption],
                [groupedBytes, addressBoundUndeclared],
                [groupedBytes, addressFloorUnbound],
            ]);
            const policy = new VersionedPolicyAdapter();
            policy.set(contextA, true);
            policy.set(contextB, true);
            policy.set({
                environmentId: brokenEnvironment,
                principalId: principalA,
                tenantId: tenantA,
            }, true);
            policy.set({
                environmentId: missingEnvironment,
                principalId: principalA,
                tenantId: tenantA,
            }, true);
            const viewService = new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool);
            const requestEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(authenticatedEntry, viewService, policy);
            const activationService = new release_activation_service_js_1.PostgresReleaseActivationService(runtimePool);
            await t.test('missing, null, and invisible release authority fail closed', async () => {
                await assertRuntimeViewRefusalError(() => requestEntry.run({ headers: { authorization: 'Bearer tenant-a' } }, (view) => view), 'NULL_ACTIVE_RELEASE');
                await assertRuntimeViewRefusalError(() => requestEntry.run({ headers: { authorization: 'Bearer missing' } }, (view) => view), 'ACTIVE_POINTER_MISSING');
                await assertRuntimeViewRefusalError(() => requestEntry.run({ headers: { authorization: 'Bearer broken' } }, (view) => view), 'ACTIVE_RELEASE_NOT_VISIBLE');
            });
            await changeApproverEligibility(pool, tenantA, approverA, true);
            await changeApproverEligibility(pool, tenantB, approverB, true);
            await changeExecutorAuthority(pool, tenantA, true);
            await changeExecutorAuthority(pool, tenantB, true);
            const [initialA, initialB] = await Promise.all([
                activateRelease(runtimePool, pool, activationService, approverContextA, contextA, systemContextA, releasesA[0]),
                activateRelease(runtimePool, pool, activationService, approverContextB, contextB, systemContextB, releasesB[0]),
            ]);
            let oldView;
            let oldPin;
            let secondEvent;
            await t.test('two tenants get different deeply immutable views and policy can revoke within one view', async () => {
                const [viewA, viewB] = await Promise.all([
                    requestEntry.run({ headers: { authorization: 'Bearer tenant-a' } }, (view) => view),
                    requestEntry.run({ headers: { authorization: 'Bearer tenant-b' } }, (view) => view),
                ]);
                strict_1.default.equal(viewA.release.releaseId, releasesA[0].releaseId);
                strict_1.default.equal(viewB.release.releaseId, releasesB[0].releaseId);
                strict_1.default.notEqual(viewA.release.releaseId, viewB.release.releaseId);
                strict_1.default.equal(viewA.pointer.fence, 1);
                strict_1.default.equal(viewB.pointer.fence, 1);
                strict_1.default.equal(viewA.projections.surface.payloadSchemaVersion, index_js_2.FLAT_SURFACE_MANIFEST_PAYLOAD_VERSION);
                strict_1.default.equal(Object.isFrozen(viewA), true);
                strict_1.default.equal(Object.isFrozen(viewA.projections), true);
                strict_1.default.equal(Object.isFrozen(viewA.projections.catalog.payload), true);
                strict_1.default.equal(containsArrayBufferView(viewA), false);
                strict_1.default.throws(() => {
                    viewA.projections.catalog.payload['kind'] = 'mutated';
                }, TypeError);
                const beforeRevocation = JSON.stringify(viewA);
                const allowed = await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, viewA, 'bootstrap.read', { recordId: 'record-a' });
                strict_1.default.equal(allowed.decision, 'ALLOW');
                policy.set(contextA, false);
                const denied = await (0, request_runtime_view_js_1.authorizeCurrentPolicy)(policy, viewA, 'bootstrap.read', { recordId: 'record-a' });
                strict_1.default.equal(denied.decision, 'DENY');
                strict_1.default.notEqual(denied.policyVersion, viewA.entryPolicyVersion);
                strict_1.default.equal(JSON.stringify(viewA), beforeRevocation);
                strict_1.default.equal(policy.authorizationCalls, 2);
                oldView = viewA;
                oldPin = (0, request_runtime_view_js_1.createPinnedRuntimeContextEnvelope)(viewA);
            });
            await t.test('actual P4b activation leaves the in-flight view old and gives a fresh entry the new release', async () => {
                strict_1.default.ok(oldView);
                strict_1.default.ok(oldPin);
                const oldSnapshot = JSON.stringify(oldView);
                const activated = await activateRelease(runtimePool, pool, activationService, approverContextA, contextA, systemContextA, releasesA[1]);
                secondEvent = activated.event;
                strict_1.default.equal(JSON.stringify(oldView), oldSnapshot);
                strict_1.default.equal(oldView.release.releaseId, releasesA[0].releaseId);
                const fresh = await requestEntry.run({ headers: { authorization: 'Bearer tenant-a' } }, (view) => view);
                strict_1.default.equal(fresh.release.releaseId, releasesA[1].releaseId);
                strict_1.default.equal(fresh.pointer.fence, 2);
                strict_1.default.deepEqual(await viewService.validatePin(contextA, oldPin), {
                    reason: 'POINTER_GENERATION_CHANGED',
                    resultVersion: 'northstar.pin-validation-result/v1',
                    status: 'STALE_RELEASE_REPLAN',
                });
            });
            await t.test('fence-N slow fill cannot publish after N+1 invalidation and P4b ordering semantics are retained', async () => {
                strict_1.default.ok(secondEvent);
                let releaseFirstFill;
                const firstFillReleased = new Promise((resolveRelease) => {
                    releaseFirstFill = resolveRelease;
                });
                let announceFirstSnapshot;
                const firstSnapshotRead = new Promise((resolveRead) => {
                    announceFirstSnapshot = resolveRead;
                });
                let publicationCalls = 0;
                const slowService = new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool, {
                    beforeCachePublication: async () => {
                        publicationCalls += 1;
                        if (publicationCalls !== 1)
                            return;
                        announceFirstSnapshot?.();
                        await firstFillReleased;
                    },
                });
                const returnAttempt = await (0, verified_fixture_release_js_1.prepareApproval)(runtimePool, approverContextA, contextA, releasesA[0]);
                const slowLoad = slowService.load(contextA);
                await firstSnapshotRead;
                const returnResult = await activationService.activate(systemContextA, returnAttempt);
                strict_1.default.equal(returnResult.status, 'SWAPPED_VERIFIED');
                const thirdEvent = await invalidationForAttempt(pool, activationService, systemContextA, returnAttempt.activationAttemptId);
                const gap = await slowService.consumeInvalidation(systemContextA, thirdEvent);
                strict_1.default.deepEqual(gap, {
                    authoritativePointerReread: true,
                    consumer: {
                        decision: 'ACCEPTED_GAP_REREAD_REQUIRED',
                        highestFence: 3,
                        requestPointerReread: true,
                    },
                });
                releaseFirstFill?.();
                const loaded = await slowLoad;
                strict_1.default.equal(loaded.pointer.fence, 3);
                strict_1.default.equal(loaded.release.releaseId, releasesA[0].releaseId);
                const cached = await slowService.load(contextA);
                strict_1.default.equal(cached, loaded);
                strict_1.default.deepEqual(await slowService.consumeInvalidation(systemContextA, thirdEvent), {
                    authoritativePointerReread: false,
                    consumer: {
                        decision: 'REJECTED_STALE_OR_DUPLICATE',
                        highestFence: 3,
                        requestPointerReread: false,
                    },
                });
                strict_1.default.equal((await slowService.consumeInvalidation(systemContextA, secondEvent)).consumer.decision, 'REJECTED_STALE_OR_DUPLICATE');
                const doubt = await slowService.consumeInvalidation(systemContextA, thirdEvent, { doubt: true });
                strict_1.default.equal(doubt.consumer.requestPointerReread, true);
                strict_1.default.equal(doubt.authoritativePointerReread, true);
                policy.set(contextA, true);
                const slowEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(authenticatedEntry, slowService, policy);
                const currentView = await slowEntry.run({ headers: { authorization: 'Bearer tenant-a' } }, (view) => view);
                const currentPin = (0, request_runtime_view_js_1.createPinnedRuntimeContextEnvelope)(currentView);
                strict_1.default.deepEqual(await slowService.validatePin(contextA, currentPin), {
                    resultVersion: 'northstar.pin-validation-result/v1',
                    status: 'CURRENT',
                });
                strict_1.default.ok(oldPin);
                strict_1.default.equal((await slowService.validatePin(contextA, oldPin)).status, 'STALE_RELEASE_REPLAN');
                await assertSeparateProcessPin(currentPin);
            });
            await t.test('persisted grouped surface payload propagates its v2 artifact version', async () => {
                await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[0]);
                const loaded = await new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool).load(versionContext);
                strict_1.default.equal(loaded.projections.surface.payloadSchemaVersion, index_js_2.COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION);
                const payload = mutableRecord(loaded.projections.surface.payload);
                strict_1.default.equal(payload.schemaVersion, index_js_2.COMPOSED_SURFACE_MANIFEST_PAYLOAD_VERSION);
                strict_1.default.ok(payload.navigation);
            });
            await t.test('unknown persisted surface payload version fails closed', async () => {
                await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[1]);
                await assertLoadError(() => new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool).load(versionContext), 'MALFORMED_REQUIRED_PROJECTION', /projection manifest contract is malformed/);
            });
            await t.test('persisted surface manifest and payload version mismatch fails closed', async () => {
                await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[2]);
                await assertLoadError(() => new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool).load(versionContext), 'MALFORMED_REQUIRED_PROJECTION', /projection payload version or kind is unsupported/);
            });
            // THE ADMISSION TWIN. Without it every refusal below is satisfied by a
            // runtime that refuses everything, and the capability gate would be a
            // wall rather than a guard.
            //
            // It also proves the RETENTION half: the requirement survives the load
            // and reaches the caller. Before `profile-v2-adoption`'s round-2 fix,
            // `RuntimeProjection` had no such member and this assertion could not
            // have been written at all.
            await t.test('a surface projection at the supported floor serves, and carries its requirement', async () => {
                await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[0]);
                const loaded = await new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool).load(versionContext);
                strict_1.default.deepEqual(loaded.projections.surface.requiredRuntimeCapability, {
                    capabilityId: 'northstar.runtime:capability.surface-manifest',
                    minimumVersion: stock_numbers_js_1.STOCK_NUMBERS_SURFACE_READER,
                });
                const requirement = loaded.projections.surface.requiredRuntimeCapability;
                strict_1.default.match((0, request_runtime_view_js_1.unsupportedRuntimeCapability)(index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest, requirement, {
                    [index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest]: {
                        capabilityId: requirement.capabilityId,
                        maximumSupportedVersion: stock_numbers_js_1.STOCK_NUMBERS_SURFACE_READER - 1,
                    },
                }) ?? '', new RegExp(`requires version ${stock_numbers_js_1.STOCK_NUMBERS_SURFACE_READER} and this runtime supports ${stock_numbers_js_1.STOCK_NUMBERS_SURFACE_READER - 1}`));
                // All FIVE loaded families carry their requirement, not just the
                // surface. Added on round-2 review, which named "carry it only for
                // `surface`" as a tree that keeps a surface-only assertion green.
                for (const [family, projection] of Object.entries(loaded.projections)) {
                    strict_1.default.ok(projection.requiredRuntimeCapability, `${family} must carry its capability requirement`);
                }
                // The floor the compiler emits under adopted profile v2, and the
                // pair this runtime declares support for. Pinned literally so that
                // raising the emitted floor without raising declared support reds
                // here rather than in production.
                //
                // Keyed by FAMILY: the round-2 correction made the family/capability
                // pair the unit, and this assertion was left keyed by capability id
                // — it read `undefined` and its own control caught it.
                strict_1.default.deepEqual(request_runtime_view_js_1.SUPPORTED_RUNTIME_CAPABILITIES[index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest], {
                    capabilityId: 'northstar.runtime:capability.surface-manifest',
                    maximumSupportedVersion: reader_rungs_js_1.SURFACE_READER_MAXIMUM,
                });
            });
            await t.test('a surface projection demanding an unsupported floor refuses by its own name', async () => {
                await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[3]);
                await assertLoadError(() => new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool).load(versionContext), 'UNSUPPORTED_RUNTIME_CAPABILITY', new RegExp(`requires version 999 and this runtime supports ${reader_rungs_js_1.SURFACE_READER_MAXIMUM}`));
            });
            // ORDER, observed rather than asserted. This specimen is wrong TWICE --
            // unsupported floor and an unparseable payload kind -- and the fact
            // under test is which refusal wins. The capability code winning is the
            // only outcome consistent with the gate running before the payload is
            // decoded; the payload code winning would mean this runtime interpreted
            // bytes whose meaning it had already declared it cannot honour.
            await t.test('the capability refusal precedes payload interpretation', async () => {
                await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[4]);
                await assertLoadError(() => new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool).load(versionContext), 'UNSUPPORTED_RUNTIME_CAPABILITY', new RegExp(`requires version 999 and this runtime supports ${reader_rungs_js_1.SURFACE_READER_MAXIMUM}`));
            });
            // THE OPAQUE-INTEGRITY TWIN, added on round-2 review. The capability
            // refusal claims the release is "well-formed and internally
            // consistent"; that premise has to be ESTABLISHED before the claim can
            // be made, or a corrupt release reports an under-supported reader and
            // sends an operator toward a runtime upgrade that fixes nothing.
            //
            // Same unsupported floor as the control above, plus a deleted chunk
            // link. The projection is now corrupt in a way provable on OPAQUE BYTES
            // — no payload interpretation required — so malformed must win.
            // THE DEEPER INTEGRITY TWIN, added on round-3 review. The twin below
            // deletes a chunk LINK, which is the FIRST check in the integrity
            // sequence — so it only proves link-before-capability, and a gate moved
            // to sit just after link validation but before artifact verification
            // would keep it green while misreporting every later corruption as an
            // under-supported reader.
            //
            // This one corrupts a byte of the stored chunk with the length held
            // constant, so the link resolves, the artifact is present, and the
            // descriptor still agrees — the loader reaches `verifyArtifact` and
            // refuses on the content hash. Together the pair brackets the range:
            // no placement earlier than artifact verification survives both.
            //
            // The remaining two checks (descriptor match, semantic digest) are NOT
            // covered behaviourally. **The earlier claim that they "cannot be seeded
            // at all" was WRONG and is withdrawn** — corrected on the confirm arm.
            // Normal admission does recompute the semantic digest from the chunk
            // bytes (`release-repository.ts`), but this suite does not go through
            // normal admission for its specimens: it admits a valid release and then
            // disables the immutable-storage rules, exactly as the two helpers below
            // already do. Both specimens are constructible that way.
            //
            // They are uncovered because they were not BUILT, not because they are
            // impossible, and the difference matters: the first is a limit, the
            // second was an excuse. **The surviving broken tree is therefore named
            // rather than implied** — a gate placed after `verifyArtifact` but before
            // the descriptor and digest checks keeps all four controls green while
            // misreporting both as an under-supported reader. Routed to
            // `runtime-integrity-attribution-untwinned`.
            // Before the chunk corruption below: the Address map-floor release
            // shares the grouped surface chunk that subtest corrupts.
            for (const [index, name, message] of [
                [
                    6,
                    'a surface bound to Address without a connector declaration',
                    'an Address consumer without a declaration was served',
                ],
                [
                    7,
                    'an Address map floor without an Address consumer',
                    'an Address floor without a consumer was served',
                ],
            ]) {
                await t.test(`${name} refuses to load`, async () => {
                    await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[index]);
                    const outcome = await new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool)
                        .load(versionContext)
                        .then(() => 'loaded', (error) => `${error.code}: ${error.message}`);
                    strict_1.default.equal(outcome, 'MALFORMED_REQUIRED_PROJECTION: Address declarations and consumers disagree.', message);
                });
            }
            await t.test('a chunk failing artifact verification reports malformed, not unsupported capability', async () => {
                await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[5]);
                await corruptSurfaceChunkBytes(pool, versionReleases[5].releaseId);
                await assertLoadError(() => new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool).load(versionContext), 'MALFORMED_REQUIRED_PROJECTION', /artifact bytes, domain, or digest are invalid/);
            });
            await t.test('a missing projection chunk link reports malformed, not unsupported capability', async () => {
                await activateRelease(runtimePool, pool, activationService, versionApproverContext, versionContext, versionSystemContext, versionReleases[3]);
                await removeSurfaceChunkLink(pool, versionReleases[3].releaseId);
                await assertLoadError(() => new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool).load(versionContext), 'MALFORMED_REQUIRED_PROJECTION', /projection chunk link is missing or duplicated/);
            });
            await t.test('missing required projection structure has no source fallback', async () => {
                await removeRequiredProjection(pool, releasesB[0].releaseId);
                const uncached = new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool);
                await assertLoadError(() => uncached.load(contextB), 'REQUIRED_PROJECTION_MISSING');
            });
            strict_1.default.equal(initialA.event.fence, 1);
            strict_1.default.equal(initialB.event.fence, 1);
        }
        finally {
            await runtimePool.end();
        }
    });
});
class VersionedPolicyAdapter {
    authorizationCalls = 0;
    #state = new Map();
    set(subject, allowed) {
        const key = subjectKey(subject);
        const previous = this.#state.get(key);
        this.#state.set(key, {
            allowed,
            version: (previous?.version ?? 0) + 1,
        });
    }
    async readCurrentVersion(subject) {
        const state = this.#required(subject);
        return Object.freeze({ policyVersion: `fixture-policy/${state.version}` });
    }
    async authorize(request) {
        this.authorizationCalls += 1;
        strict_1.default.match(request.permissionId, /\S/);
        strict_1.default.match(request.pinnedReleaseId, /^[0-9a-f-]{36}$/i);
        strict_1.default.match(request.pinnedReleaseContentHash, /^[0-9a-f]{64}$/);
        strict_1.default.ok(Number.isSafeInteger(request.pointerFence));
        const state = this.#required(request);
        return Object.freeze({
            decision: state.allowed ? 'ALLOW' : 'DENY',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: `fixture-policy/${state.version}`,
        });
    }
    #required(subject) {
        const state = this.#state.get(subjectKey(subject));
        strict_1.default.ok(state, 'policy subject must be explicitly configured');
        return state;
    }
}
async function seedScopes(client) {
    await client.query(`INSERT INTO platform.tenants (id, slug)
     VALUES ($1, 'request-view-a'), ($2, 'request-view-b')`, [tenantA, tenantB]);
    await client.query(`INSERT INTO platform.environments (tenant_id, id, slug)
     VALUES ($1, $2, 'production'),
            ($3, $4, 'production'),
            ($1, $5, 'broken-fixture'),
            ($1, $6, 'surface-version-fixture')`, [
        tenantA,
        environmentA,
        tenantB,
        environmentB,
        brokenEnvironment,
        versionEnvironment,
    ]);
}
async function makeInvisibleReleaseFixture(client) {
    await client.query('ALTER TABLE platform.active_release_pointers DISABLE TRIGGER ALL');
    try {
        await client.query(`UPDATE platform.active_release_pointers
          SET release_id = $1,
              fence = fence + 1
        WHERE tenant_id = $2 AND environment_id = $3`, [(0, node_crypto_1.randomUUID)(), tenantA, brokenEnvironment]);
    }
    finally {
        await client.query('ALTER TABLE platform.active_release_pointers ENABLE TRIGGER ALL');
    }
}
async function seedReleases(pool, context, sources) {
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(pool);
    const releases = [];
    for (const [bytes, compiled] of sources) {
        const revisionId = minted((0, node_crypto_1.randomUUID)());
        const releaseId = minted((0, node_crypto_1.randomUUID)());
        const evidenceId = (0, release_verification_service_js_1.verificationEvidenceIdForCandidate)(context, releaseId, compiled.releaseRoot);
        await repository.storeAppPackageRevision(context, revisionCommand(context, revisionId, bytes));
        await (0, release_verification_fixture_js_1.admitEmptyPlanRelease)(pool, repository, context, releaseCommand(context, releaseId, revisionId, evidenceId, compiled));
        releases.push({ compiled, evidenceId, releaseId, revisionId });
    }
    return releases;
}
async function activateRelease(runtimePool, adminPool, service, approverContext, preparationContext, systemContext, target) {
    const attempt = await (0, verified_fixture_release_js_1.prepareApproval)(runtimePool, approverContext, preparationContext, target);
    const result = await service.activate(systemContext, attempt);
    strict_1.default.equal(result.status, 'SWAPPED_VERIFIED');
    strict_1.default.equal(result.releaseId, target.releaseId);
    return {
        attempt,
        event: await invalidationForAttempt(adminPool, service, systemContext, attempt.activationAttemptId),
    };
}
async function invalidationForAttempt(adminPool, service, context, activationAttemptId) {
    const result = await adminPool.query(`SELECT outbox_id
       FROM platform.release_activation_outbox
      WHERE activation_attempt_id = $1`, [activationAttemptId]);
    const outboxId = result.rows[0]?.outbox_id;
    strict_1.default.ok(outboxId);
    const event = await service.readInvalidationEvent(context, outboxId);
    strict_1.default.ok(event);
    return event;
}
async function changeApproverEligibility(pool, tenantId, principalId, eligible) {
    await pool.query('SELECT platform.set_release_approver_eligibility($1, $2, $3, $4, $5)', [tenantId, principalId, eligible, authorityOperator, (0, node_crypto_1.randomUUID)()]);
}
async function changeExecutorAuthority(pool, tenantId, authorized) {
    await pool.query('SELECT platform.set_release_executor_authority($1, $2, $3, $4, $5)', [
        tenantId,
        index_js_4.SYSTEM_EXECUTION_PRINCIPAL.principalId,
        authorized,
        authorityOperator,
        (0, node_crypto_1.randomUUID)(),
    ]);
}
async function removeRequiredProjection(pool, releaseId) {
    await pool.query('ALTER TABLE platform.tenant_release_chunk_links DISABLE RULE tenant_release_chunk_links_reject_delete');
    await pool.query('ALTER TABLE platform.tenant_release_projection_links DISABLE RULE tenant_release_projection_links_reject_delete');
    try {
        const instance = await pool.query(`SELECT projection_instance_id
         FROM platform.tenant_release_projection_links
        WHERE release_id = $1
          AND projection_family_id =
            'northstar.compiler:projection-family.semantic-model'`, [releaseId]);
        const instanceId = instance.rows[0]?.projection_instance_id;
        strict_1.default.ok(instanceId);
        await pool.query(`DELETE FROM platform.tenant_release_chunk_links
        WHERE release_id = $1 AND projection_instance_id = $2`, [releaseId, instanceId]);
        await pool.query(`DELETE FROM platform.tenant_release_projection_links
        WHERE release_id = $1 AND projection_instance_id = $2`, [releaseId, instanceId]);
    }
    finally {
        await pool.query('ALTER TABLE platform.tenant_release_projection_links ENABLE RULE tenant_release_projection_links_reject_delete');
        await pool.query('ALTER TABLE platform.tenant_release_chunk_links ENABLE RULE tenant_release_chunk_links_reject_delete');
    }
}
/**
 * Deletes the surface projection's CHUNK link, leaving the projection link and
 * the manifest intact. The loader then finds the manifest, validates it, and
 * fails opaque integrity when it cannot resolve exactly one chunk link.
 *
 * Used to prove the capability refusal does not mask corrupt storage.
 */
async function removeSurfaceChunkLink(pool, releaseId) {
    await pool.query('ALTER TABLE platform.tenant_release_chunk_links DISABLE RULE tenant_release_chunk_links_reject_delete');
    try {
        const instance = await pool.query(`SELECT projection_instance_id
         FROM platform.tenant_release_projection_links
        WHERE release_id = $1
          AND projection_family_id =
            'northstar.compiler:projection-family.surface-manifest'`, [releaseId]);
        const instanceId = instance.rows[0]?.projection_instance_id;
        strict_1.default.ok(instanceId);
        await pool.query(`DELETE FROM platform.tenant_release_chunk_links
        WHERE release_id = $1 AND projection_instance_id = $2`, [releaseId, instanceId]);
    }
    finally {
        await pool.query('ALTER TABLE platform.tenant_release_chunk_links ENABLE RULE tenant_release_chunk_links_reject_delete');
    }
}
/**
 * Substitutes one byte of the surface projection's stored CHUNK, keeping the
 * length identical so every table constraint still holds.
 *
 * The link resolves, the artifact is present, and the descriptor's byte length
 * still agrees — so the loader reaches `verifyArtifact` and refuses on the
 * content hash. That is strictly DEEPER in the integrity sequence than the
 * deleted-link twin, which is the point: it kills a gate placed anywhere before
 * artifact verification, not merely one placed before link validation.
 *
 * **THIS SPECIMEN IS NOT SINGLE-FAULT, corrected on the confirm arm.** An
 * earlier version of this comment claimed the content hash was the only broken
 * property. It is not. The chunk is canonical JSON, so its first byte is `{`
 * (0x7b); incrementing it yields `|`, which is not valid JSON. And the manifest's
 * semantic digest still describes the ORIGINAL bytes, so that comparison is
 * broken too. Three invariants are violated, not one.
 *
 * What the specimen therefore proves is narrower than "only the hash is wrong",
 * and it is still exactly the property this control exists for: **`verifyArtifact`
 * is the FIRST of the three to run, deterministically**, so a capability gate
 * placed before it reports an under-supported reader instead. Link and descriptor
 * metadata remain intact, which is what keeps the specimen from failing earlier.
 *
 * A genuinely single-fault content-hash specimen is possible — re-key the blob to
 * a deliberately wrong 64-hex hash and repoint the descriptor, link, closure and
 * release root at it, leaving the valid bytes and digest alone. It is not built:
 * see `runtime-integrity-attribution-untwinned`.
 */
async function corruptSurfaceChunkBytes(pool, releaseId) {
    const chunk = await pool.query(`SELECT link.chunk_hash
       FROM platform.tenant_release_chunk_links AS link
       JOIN platform.tenant_release_projection_links AS projection
         ON projection.release_id = link.release_id
        AND projection.projection_instance_id = link.projection_instance_id
      WHERE link.release_id = $1
        AND projection.projection_family_id =
          'northstar.compiler:projection-family.surface-manifest'`, [releaseId]);
    const chunkHash = chunk.rows[0]?.chunk_hash;
    strict_1.default.ok(chunkHash);
    await pool.query('ALTER TABLE platform.release_artifact_blobs DISABLE RULE release_artifact_blobs_reject_update');
    try {
        // `set_byte` on the first byte, same length, so `byte_length =
        // octet_length(canonical_bytes)` still holds and the ONLY broken property is
        // the content hash.
        await pool.query(`UPDATE platform.release_artifact_blobs
          SET canonical_bytes =
                set_byte(canonical_bytes, 0, (get_byte(canonical_bytes, 0) + 1) % 256)
        WHERE content_hash = $1`, [chunkHash]);
    }
    finally {
        await pool.query('ALTER TABLE platform.release_artifact_blobs ENABLE RULE release_artifact_blobs_reject_update');
    }
}
async function assertSeparateProcessPin(pin) {
    const moduleUrl = (0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('packages/runtime/src/request-runtime-view.ts')).href;
    const serialized = JSON.stringify(pin);
    const script = `
    import { parsePinnedRuntimeContextEnvelope } from ${JSON.stringify(moduleUrl)};
    let ambientRejected = false;
    try { parsePinnedRuntimeContextEnvelope(''); } catch { ambientRejected = true; }
    const parsed = parsePinnedRuntimeContextEnvelope(process.argv[1]);
    process.stdout.write(JSON.stringify({ ambientRejected, parsed }));
  `;
    const { stdout } = await execFileAsync(process.execPath, ['--import', 'tsx', '--input-type=module', '--eval', script, serialized], { cwd: process.cwd(), encoding: 'utf8' });
    const received = JSON.parse(stdout);
    strict_1.default.equal(received.ambientRejected, true);
    strict_1.default.deepEqual(received.parsed, (0, request_runtime_view_js_1.parsePinnedRuntimeContextEnvelope)(serialized));
}
async function assertLoadError(run, code, message) {
    await strict_1.default.rejects(run, (error) => {
        strict_1.default.ok(error instanceof request_runtime_view_service_js_1.RequestRuntimeViewLoadError);
        strict_1.default.equal(error.code, code);
        if (message)
            strict_1.default.match(error.message, message);
        return true;
    });
}
async function assertRuntimeViewRefusalError(run, code) {
    await strict_1.default.rejects(run, (error) => {
        strict_1.default.ok(error instanceof request_runtime_view_js_1.RequestRuntimeViewRefusalError);
        strict_1.default.equal(error.code, code);
        return true;
    });
}
function revisionCommand(context, revisionId, desiredState) {
    const normalizedDefinition = (0, index_js_1.parseNormalizedApplicationPackageJson)(desiredState);
    const normalized = (0, index_js_1.canonicalizeAndHash)(normalizedDefinition);
    return {
        canonicalizationProfileVersion: index_js_1.CANONICALIZATION_PROFILE_VERSION,
        contentHash: normalized.contentHash,
        createdBy: context.principalId,
        desiredState,
        hashAlgorithm: index_js_1.CONTENT_HASH_ALGORITHM,
        languageVersion: normalizedDefinition.languageVersion,
        normalizationProfileVersion: normalizedDefinition.normalizationProfileVersion,
        parentRevisionId: null,
        provenance: 'firstParty',
        revisionId,
        schemaVersion: normalizedDefinition.schemaVersion,
        tenantId: context.tenantId,
    };
}
function releaseCommand(context, releaseId, appPackageRevisionId, verificationEvidenceId, compiledRelease) {
    return {
        appPackageRevisionId,
        compiledRelease,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId,
        tenantId: context.tenantId,
        verificationEvidenceId,
    };
}
async function issuedContext(tenantId, environmentId, principalId) {
    return new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        environmentId,
        principalId,
        tenantId,
    })).enter({ headers: { authorization: 'fixture' } });
}
function mustCompile(bytes) {
    const result = (0, index_js_2.compileApplication)((0, helpers_js_1.compilerInput)(bytes));
    if (result.status !== 'compiled') {
        throw new Error(JSON.stringify(result.diagnostics));
    }
    return result;
}
function groupedNavigationDefinitionBytes() {
    const definition = structuredClone((0, design_in_use_js_1.composedApplicationDefinition)());
    // Isolate the inventory surface floor from newer declarations.
    for (const entity of definition.entities)
        delete entity.reportSource;
    delete definition.staffRoles;
    // As the product mounts it: with stock documents (INVENTORY-PARITY)
    // and a company's reorder rule (CATALOG-EXTRAS).
    const inventory = (0, index_js_3.inventoryModuleDefinition)('northstar.app', {
        companyReorderRule: true,
        listPricingPolicy: true,
        documentEntry: true,
    });
    for (const collectionName of [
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
        const target = definition[collectionName];
        const source = inventory[collectionName];
        strict_1.default.ok(Array.isArray(target));
        strict_1.default.ok(Array.isArray(source));
        (0, assert_composed_inventory_js_1.assertComposedInventoryCollection)(collectionName, target, source, 'northstar.app');
    }
    const modules = definition.modules;
    const inventoryModules = inventory.modules;
    strict_1.default.ok(Array.isArray(modules));
    strict_1.default.ok(Array.isArray(inventoryModules));
    const inventoryModule = inventoryModules[0];
    strict_1.default.ok(inventoryModule && typeof inventoryModule === 'object');
    strict_1.default.ok('moduleId' in inventoryModule);
    strict_1.default.equal(modules.filter((candidate) => candidate !== null &&
        typeof candidate === 'object' &&
        'moduleId' in candidate &&
        candidate.moduleId === inventoryModule.moduleId).length, 1, 'composed application must contain the inventory module exactly once');
    return new TextEncoder().encode((0, index_js_1.canonicalize)((0, index_js_1.normalizeApplicationPackage)(definition)));
}
function rewriteSurfacePayloadVersions(compiled, versions) {
    return rewriteProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest, (payload) => {
        payload.schemaVersion = versions.payloadVersion;
    }, versions.envelopeVersion);
}
function withoutVerificationScenarios(compiled) {
    return rewriteProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.verificationPlan, (payload) => {
        payload.scenarios = [];
    });
}
/**
 * Forges an otherwise-VALID release whose surface projection demands a runtime
 * capability floor this runtime cannot honour.
 *
 * ONE property varies. Payload schema, payload kind, chunk bytes, digests,
 * artifact closure and node fingerprints are all regenerated consistently, and
 * the floor is written to BOTH the manifest and its reference so the provider's
 * canonical-agreement check still passes. Anything less and the specimen would
 * be refused for being MALFORMED, and the control would prove nothing about the
 * capability comparison -- the confound `review-tiers` calls "a broken tree with
 * two reasons to fail".
 */
function withSurfaceCapabilityFloor(compiled, minimumVersion, mutatePayload = () => { }) {
    return rewriteProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest, mutatePayload, undefined, minimumVersion);
}
function rewriteProjectionPayload(compiled, familyId, mutatePayload, envelopeVersion, capabilityFloor) {
    const clone = structuredClone(compiled);
    const reference = clone.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    const priorManifestHash = reference.artifactRoot;
    const manifestArtifact = clone.bundle.artifacts.find((candidate) => candidate.contentHash === priorManifestHash);
    strict_1.default.ok(manifestArtifact);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    const descriptor = manifest.chunks[0];
    strict_1.default.ok(descriptor);
    const priorChunkHash = descriptor.contentHash;
    const chunkArtifact = clone.bundle.artifacts.find((candidate) => candidate.contentHash === priorChunkHash);
    strict_1.default.ok(chunkArtifact);
    const payload = JSON.parse(new TextDecoder().decode(chunkArtifact.canonicalBytes));
    mutatePayload(payload);
    const payloadBytes = canonicalBytes(payload);
    const replacementChunk = {
        ...chunkArtifact,
        canonicalBytes: payloadBytes,
        contentHash: hashArtifactBytes(chunkArtifact.domainTag, payloadBytes),
    };
    descriptor.byteLength = payloadBytes.byteLength;
    descriptor.contentHash = replacementChunk.contentHash;
    if (envelopeVersion !== undefined) {
        manifest.payloadSchemaVersion = envelopeVersion;
        reference.payloadSchemaVersion = envelopeVersion;
    }
    if (capabilityFloor !== undefined) {
        // Written to BOTH sides on purpose: the provider canonicalizes the manifest
        // against its reference and refuses any disagreement, so a floor set on one
        // side alone would be refused as malformed and never reach the comparison.
        manifest.requiredRuntimeCapability = {
            ...manifest.requiredRuntimeCapability,
            minimumVersion: capabilityFloor,
        };
        reference.requiredRuntimeCapability = {
            ...reference.requiredRuntimeCapability,
            minimumVersion: capabilityFloor,
        };
    }
    manifest.semanticDigest = hashArtifactBytes(`${index_js_2.HASH_DOMAINS.projectionSemantic}/${familyId}`, payloadBytes);
    reference.semanticDigest = manifest.semanticDigest;
    const manifestBytes = canonicalBytes(manifest);
    const replacementManifest = {
        ...manifestArtifact,
        canonicalBytes: manifestBytes,
        contentHash: hashArtifactBytes(manifestArtifact.domainTag, manifestBytes),
    };
    reference.artifactRoot = replacementManifest.contentHash;
    clone.bundle.releaseManifest.artifactClosure =
        clone.bundle.releaseManifest.artifactClosure
            .map((contentHash) => contentHash === priorChunkHash
            ? replacementChunk.contentHash
            : contentHash === priorManifestHash
                ? replacementManifest.contentHash
                : contentHash)
            .toSorted();
    clone.bundle.artifacts = replaceArtifacts(clone.bundle.artifacts, new Map([
        [priorChunkHash, replacementChunk],
        [priorManifestHash, replacementManifest],
    ]));
    clone.stagedArtifacts = replaceArtifacts(clone.stagedArtifacts, new Map([
        [priorChunkHash, replacementChunk],
        [priorManifestHash, replacementManifest],
    ]));
    const node = clone.bundle.nodeContracts.find((candidate) => candidate.stableNodeId === `${reference.instanceId}.node`);
    strict_1.default.ok(node);
    node.outputFingerprint = hashArtifactBytes(index_js_2.HASH_DOMAINS.nodeOutput, canonicalBytes({
        artifactRoot: replacementManifest.contentHash,
        semanticDigest: manifest.semanticDigest,
    }));
    return rebuildReleaseRoot(clone);
}
function rebuildReleaseRoot(compiled) {
    const bytes = canonicalBytes(compiled.bundle.releaseManifest);
    const root = hashArtifactBytes(index_js_2.HASH_DOMAINS.releaseManifest, bytes);
    const replacement = {
        artifactKind: 'releaseManifest',
        canonicalBytes: bytes,
        contentHash: root,
        domainTag: index_js_2.HASH_DOMAINS.releaseManifest,
        kind: 'contentAddressedArtifact',
        mediaType: 'application/vnd.northstar.canonical+json',
    };
    compiled.bundle.releaseManifestBytes = bytes;
    compiled.releaseRoot = root;
    compiled.bundle.artifacts = replaceRootArtifact(compiled.bundle.artifacts, replacement);
    compiled.stagedArtifacts = replaceRootArtifact(compiled.stagedArtifacts, replacement);
    compiled.attestation.releaseRoot = root;
    const attestation = { ...compiled.attestation };
    delete attestation.attestationDigest;
    compiled.attestation.attestationDigest = hashArtifactBytes(index_js_2.HASH_DOMAINS.compilerAttestation, canonicalBytes(attestation));
    return compiled;
}
function replaceArtifacts(artifacts, replacements) {
    return artifacts.map((artifact) => replacements.get(artifact.contentHash) ?? artifact);
}
function replaceRootArtifact(artifacts, replacement) {
    return artifacts.map((artifact) => artifact.artifactKind === 'releaseManifest' ? replacement : artifact);
}
function canonicalBytes(value) {
    return new TextEncoder().encode((0, index_js_1.canonicalize)(value));
}
function hashArtifactBytes(domainTag, bytes) {
    return (0, node_crypto_1.createHash)(index_js_2.HASH_ALGORITHM)
        .update(domainTag, 'utf8')
        .update(Uint8Array.of(0))
        .update(bytes)
        .digest('hex');
}
function mutableRecord(value) {
    strict_1.default.ok(value && typeof value === 'object' && !Array.isArray(value));
    return value;
}
function subjectKey(subject) {
    return `${subject.tenantId}\0${subject.environmentId}\0${subject.principalId}`;
}
function containsArrayBufferView(value) {
    if (ArrayBuffer.isView(value))
        return true;
    if (Array.isArray(value))
        return value.some(containsArrayBufferView);
    if (typeof value !== 'object' || value === null)
        return false;
    return Object.values(value).some(containsArrayBufferView);
}
function minted(value) {
    return value;
}
(0, node_test_1.default)('X9 staging and cold request load independently reject misbound links, redirection and a downgraded issue', async (t) => {
    const { app, block, operation } = (0, document_stock_fixture_js_1.stockIssueFixture)();
    // Keep the issue rung present when the operation under test loses its block.
    app.operations.push({
        ...structuredClone(operation),
        operationId: operation.operationId + '_second',
    });
    const bytes = (0, helpers_js_1.normalizedBytes)(app);
    const good = mustCompile(bytes);
    const context = await issuedContext(tenantA, environmentA, principalA);
    const load = (candidate) => new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService((0, posting_release_snapshot_js_1.postingSnapshotPool)(candidate, context)).load(context);
    strict_1.default.equal((await load(good)).release.contentHash, good.releaseRoot);
    const stagePool = new pg_1.default.Pool();
    t.after(() => stagePool.end());
    t.mock.method(stagePool, 'connect', () => {
        throw new Error('invalid stock declaration reached the staging transaction');
    });
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(stagePool);
    const revisionId = minted((0, node_crypto_1.randomUUID)());
    const cases = [
        {
            name: 'optional',
            mutate: (d) => {
                d.relations.find((r) => r.relationId === block.roles.costObject).required = false;
            },
        },
        {
            name: 'shared',
            mutate: (d) => {
                d.relations.find((r) => r.relationId === block.roles.costObject).targetEntity.targetId = 'northstar.app:entity.item';
            },
        },
        {
            name: 'both',
            mutate: (d) => {
                d.operations.find((o) => o.operationId === operation.operationId).documentPosting.roles.headerCostObject = block.roles.costObject;
            },
        },
        {
            name: 'blockless',
            mutate: (d) => {
                delete d.operations.find((o) => o.operationId === operation.operationId).documentPosting;
            },
        },
        { name: 'floor', mutate: () => { } },
    ];
    let storedBytes = bytes;
    t.mock.method(repository, 'getAppPackageRevision', async () => ({
        ...revisionCommand(context, revisionId, storedBytes),
        createdAt: new Date(0).toISOString(),
    }));
    for (const { name, mutate } of cases) {
        const authored = structuredClone(app);
        mutate(authored);
        storedBytes = (0, helpers_js_1.normalizedBytes)(authored);
        const candidate = rewriteProjectionPayload(good, index_js_2.PROJECTION_FAMILY_IDS.operationCatalog, (payload) => {
            const entry = payload.operations.find((o) => o.operationId === operation.operationId);
            const declared = authored.operations.find((o) => o.operationId === operation.operationId);
            if (declared.documentPosting)
                entry.documentPosting = declared.documentPosting;
            else
                delete entry.documentPosting;
        }, undefined, name === 'floor'
            ? document_posting_js_1.DOCUMENT_POSTING_OPERATION_READER
            : inventory_document_posting_js_1.STOCK_ISSUE_OPERATION_READER);
        candidate.normalizedDefinitionBytes = storedBytes;
        candidate.bundle.releaseManifest.normalizedDefinitionDigest =
            (0, index_js_1.canonicalizeAndHash)((0, index_js_1.normalizeApplicationPackage)(authored)).contentHash;
        candidate.attestation.inputDefinitionDigest =
            candidate.bundle.releaseManifest.normalizedDefinitionDigest;
        rebuildReleaseRoot(candidate);
        const stage = repository.stageTenantReleaseCandidate(context, releaseCommand(context, minted((0, node_crypto_1.randomUUID)()), revisionId, minted((0, node_crypto_1.randomUUID)()), candidate));
        await strict_1.default.rejects(stage, {
            code: name === 'floor'
                ? 'FORMULA_PROJECTION_CONTRACT_MISMATCH'
                : 'DOCUMENT_POSTING_PROJECTION_CONTRACT_MISMATCH',
        }, name);
        await strict_1.default.rejects(load(candidate), {
            code: 'MALFORMED_REQUIRED_PROJECTION',
            message: name === 'floor'
                ? /mandatory reader floor disagree/u
                : /document-posting operations disagree/u,
        }, name);
    }
});
(0, node_test_1.default)('the preceding operation reader answers on the released app and refuses the declaring release', { timeout: 600_000 }, async () => {
    const preceding = '45f25fe3d67c882a82ee1d04c26d76d5567c4255';
    (0, archived_commit_js_1.requireCommit)(preceding);
    const bytes = (0, helpers_js_1.normalizedBytes)((0, document_stock_fixture_js_1.stockIssueFixture)().app);
    const declaring = (0, release_envelope_js_1.serializeRelease)({
        normalizedDefinitionBytes: bytes,
        compiled: mustCompile(bytes),
    });
    const archived = JSON.parse((await execFileAsync('git', ['show', preceding + ':apps/web/release/app.compiled.json'], { maxBuffer: 64 * 1024 * 1024, encoding: 'utf8' })).stdout);
    const item = '71000000-0000-4000-8000-000000000011';
    await (0, postgres_js_1.withEphemeralPostgres)('stock-issue-reader', async ({ connection }) => {
        const databaseUrl = `postgresql://${connection.user}@${connection.host}:${connection.port}/${connection.database}`;
        await (0, archived_runtime_process_js_1.withArchivedCustomizationRuntime)(preceding, async (run) => {
            // All serving code and the prior on-disk release come from the archive.
            // Only the new declaration's content-addressed snapshot is supplied.
            const result = await run((0, node_fs_1.readFileSync)('test/helpers/posting-release-snapshot.ts', 'utf8') +
                `
        import {readFileSync} from 'node:fs';
        import {startComposedApplication} from './apps/api/src/composition-root.ts';
        import {parseSerializedRelease} from './packages/customization/src/release-envelope.ts';
        import {trustedContext} from './packages/postgres-provider/src/composed-application-runtime.ts';
        import {PostgresRequestRuntimeViewService} from './packages/postgres-provider/src/request-runtime-view-service.ts';
        import {SEMANTIC_QUERY_REQUEST_VERSION} from './packages/runtime/src/semantic-query-gateway.ts';
        const {databaseUrl, release, item} = JSON.parse(readFileSync(process.argv[2], 'utf8'));
        const app = await startComposedApplication({databaseUrl, port:0, tenantSlug:'stock-issue-reader'});
        try {
          const {runtime} = app;
          const read = await runtime.entry.run({headers:{authorization:'local'}}, view => runtime.queryGateway.invoke(view, {
            schemaVersion:SEMANTIC_QUERY_REQUEST_VERSION, queryId:'northstar.app:query.item_get', arguments:{includeArchived:false,recordId:item}
          }));
          const pool = postingSnapshotPool(parseSerializedRelease(release).compiled, runtime.identity);
          let refusal;
          try { await new PostgresRequestRuntimeViewService(pool).load(await trustedContext(runtime.identity)); }
          catch (error) { refusal = {code:error.code,message:error.message}; }
          console.log(JSON.stringify({root:runtime.releaseRoot, ids:read.records.map(r => r.recordId), refusal}));
        } finally { await app.close(); }
      `, { databaseUrl, release: declaring, item });
            strict_1.default.deepEqual(result, {
                root: archived.applications.at(-1).releaseRoot,
                ids: [item],
                refusal: {
                    code: 'UNSUPPORTED_RUNTIME_CAPABILITY',
                    message: `runtime capability northstar.runtime:capability.operation-catalog requires version ${inventory_document_posting_js_1.STOCK_ISSUE_OPERATION_READER} and this runtime supports 17`,
                },
            });
        });
    });
});
