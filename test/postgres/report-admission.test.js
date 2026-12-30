"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-176 (estimate 31 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const release_repository_js_1 = require("../../packages/postgres-provider/src/release-repository.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const reports_preceding_release_js_1 = require("../helpers/reports-preceding-release.js");
// REPORTS-1 s2: release admission with a mocked pool (no database), kept out
// of the catch-all shard. The release helpers mirror test/postgres/releases.test.ts.
const revisionA = 'a3000000-0000-4000-8000-000000000003';
const releaseA = 'a4000000-0000-4000-8000-000000000004';
function requestEntry() {
    return new request_context_js_1.AuthenticatedRequestEntryAdapter(async (request) => request.headers?.authorization === 'session-a'
        ? {
            environmentId: 'a1000000-0000-4000-8000-000000000001',
            principalId: 'aa000000-0000-4000-8000-000000000001',
            tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        }
        : null);
}
async function contextFor(entry, session) {
    return entry.enter({ headers: { authorization: session } });
}
(0, node_test_1.default)('release admission refuses an analysed report or a named measure whose release understates its reader floor', async (t) => {
    const { applyCustomizationPatches } = await import('../../packages/customization/src/index.js');
    const { reportTargets, draftReport } = await import('../../packages/customization/src/report-revision.js');
    const { draftMeasure } = await import('../../packages/customization/src/measure-revision.js');
    const { applicationBeforeStockCountWorkflow } = await import('../helpers/application-before-stock-count-workflow.js');
    const { reportAnalysisTypes } = await import('../helpers/report-analysis-fixture.js');
    const { REPORT_ANALYSIS_READER, REPORT_MEASURE_READER, REPORT_LINK_GROUP_SURFACE_READER, } = await import('../../packages/canonical-model/src/declared-report-v2.js');
    const { DEFAULT_AGE_BANDS, ReportChoicesSchema } = await import('../../packages/canonical-model/src/index.js');
    const applied = applyCustomizationPatches(applicationBeforeStockCountWorkflow().authored, [reportAnalysisTypes]);
    strict_1.default.ok(applied.status === 'applied');
    const target = reportTargets(applied.authored).find((r) => r.source.queryId.endsWith(':query.custom_inspection_list'));
    const aging = draftReport(target, 'Inspection age', ReportChoicesSchema.parse({
        dimensions: [
            {
                kind: 'age',
                fieldId: 'northstar.app:field.custom_inspection_due',
                bands: DEFAULT_AGE_BANDS,
                absentLabel: 'No due date',
            },
        ],
        filters: [],
        measures: [
            {
                kind: 'inline',
                measureId: 'northstar.app:measure.custom_count',
                label: 'Count',
                operator: { kind: 'count' },
            },
        ],
        outputs: [{ kind: 'table' }],
    }));
    const linked = draftReport(target, 'Inspections by site', ReportChoicesSchema.parse({
        filters: aging.body.filters,
        measures: aging.body.measures,
        outputs: aging.body.outputs,
        dimensions: [
            {
                kind: 'link',
                via: ['northstar.app:relation.custom_inspection_site'],
                fieldId: 'northstar.app:field.custom_site_name',
            },
        ],
    }));
    // RB-1: a pivot (sites by outcome) needs the v4 reader.
    const pivot = draftReport(target, 'Inspections by site and outcome', ReportChoicesSchema.parse({
        filters: aging.body.filters,
        measures: aging.body.measures,
        outputs: aging.body.outputs,
        dimensions: linked.body.dimensions,
        columns: {
            kind: 'direct',
            fieldId: 'northstar.app:field.custom_inspection_outcome',
        },
    }));
    strict_1.default.equal(pivot.body.version, 'grouped-report/v4');
    const { REPORT_PIVOT_SURFACE_READER } = await import('../../packages/canonical-model/src/report-pivot.js');
    // BUDGET-CHARTS-1: the ages as bars need the reader that draws them.
    const chart = draftReport(target, 'Inspection ages as bars', ReportChoicesSchema.parse({
        dimensions: aging.body.dimensions,
        filters: aging.body.filters,
        measures: aging.body.measures,
        outputs: [
            { kind: 'table' },
            {
                kind: 'chart',
                shape: 'bars',
                measureId: 'northstar.app:measure.custom_count',
            },
        ],
    }));
    const { REPORT_CHART_SURFACE_READER } = await import('../../packages/canonical-model/src/report-chart.js');
    const trial = draftMeasure(target, 'Inspections', 'trial', {
        kind: 'count',
    });
    const context = await contextFor(requestEntry(), 'session-a');
    const pool = new pg_1.default.Pool();
    t.after(() => pool.end());
    t.mock.method(pool, 'connect', () => {
        throw new Error('Understated candidate reached the staging transaction');
    });
    // One release per capability, so each admission check is the only one
    // that can refuse its understated floor.
    for (const [patch, required, floor, code] of [
        [
            aging,
            REPORT_ANALYSIS_READER,
            REPORT_ANALYSIS_READER - 1,
            'REPORT_ANALYSIS_READER_MISMATCH',
        ],
        [
            trial,
            REPORT_MEASURE_READER,
            REPORT_ANALYSIS_READER - 1,
            'REPORT_MEASURE_READER_MISMATCH',
        ],
        [
            linked,
            REPORT_LINK_GROUP_SURFACE_READER,
            REPORT_LINK_GROUP_SURFACE_READER - 1,
            'REPORT_ANALYSIS_READER_MISMATCH',
        ],
        [
            pivot,
            REPORT_PIVOT_SURFACE_READER,
            REPORT_PIVOT_SURFACE_READER - 1,
            'REPORT_ANALYSIS_READER_MISMATCH',
        ],
        [
            chart,
            REPORT_CHART_SURFACE_READER,
            REPORT_CHART_SURFACE_READER - 1,
            'REPORT_ANALYSIS_READER_MISMATCH',
        ],
    ]) {
        const { compiled, normalizedDefinitionBytes: bytes } = await (0, reports_preceding_release_js_1.compileReportFixture)([
            // One ordered change set: the fixture compiles its first step only.
            {
                kind: 'changeSet',
                patches: [
                    ...reportAnalysisTypes
                        .patches,
                    patch,
                ],
            },
        ]);
        strict_1.default.equal(compiled.bundle.releaseManifest.projections.find((p) => p.familyId === index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest)?.requiredRuntimeCapability.minimumVersion, required, 'the compiled surface floor is not the reader rung of the report it carries');
        const understated = rewriteProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest, () => { }, floor);
        const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(pool);
        t.mock.method(repository, 'getAppPackageRevision', async () => ({
            ...revisionCommand(context, revisionA, bytes),
            createdAt: '2026-11-25T00:00:00.000Z',
        }));
        await strict_1.default.rejects(repository.stageTenantReleaseCandidate(context, {
            appPackageRevisionId: revisionA,
            compiledRelease: understated,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId: releaseA,
            tenantId: context.tenantId,
        }), { code });
    }
    // RB-1 claim 7, the other direction: a release with no v4 report that
    // claims the pivot rung is refused by the pivot check itself.
    const { compiled, normalizedDefinitionBytes: bytes } = await (0, reports_preceding_release_js_1.compileReportFixture)([
        {
            kind: 'changeSet',
            patches: [
                ...reportAnalysisTypes.patches,
                linked,
            ],
        },
    ]);
    const overstated = rewriteProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest, () => { }, REPORT_PIVOT_SURFACE_READER);
    const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(pool);
    t.mock.method(repository, 'getAppPackageRevision', async () => ({
        ...revisionCommand(context, revisionA, bytes),
        createdAt: '2026-11-25T00:00:00.000Z',
    }));
    await strict_1.default.rejects(repository.stageTenantReleaseCandidate(context, {
        appPackageRevisionId: revisionA,
        compiledRelease: overstated,
        createdBy: context.principalId,
        environmentId: context.environmentId,
        releaseId: releaseA,
        tenantId: context.tenantId,
    }), {
        code: 'REPORT_ANALYSIS_READER_MISMATCH',
        message: /Pivot reports and the surface reader floor disagree/u,
    }, 'a release without a pivot report claimed the pivot reader rung');
});
// TOTALS-SHOWN-1: the repository's own check, apart from the compiler's.
(0, node_test_1.default)('release admission refuses a shown total below its reader rung, and the rung without a shown total', async (t) => {
    const { SHOWN_TOTAL_SURFACE_READER } = await import('../../packages/canonical-model/src/constants.js');
    const ORDER = 'northstar.app:entity.custom_order';
    const orders = (showOn) => (0, reports_preceding_release_js_1.compileReportFixture)([
        {
            kind: 'changeSet',
            patches: [
                {
                    kind: 'addRecordType',
                    label: 'Order',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text', required: true }],
                },
                {
                    kind: 'addLineTable',
                    entity: ORDER,
                    label: 'Lines',
                    fields: [
                        { label: 'What', type: 'text', required: true },
                        { label: 'Hours', type: 'decimal', scale: 2, required: true },
                    ],
                },
                {
                    kind: 'addDerivedValue',
                    schemaVersion: 'v6',
                    entity: ORDER,
                    value: {
                        kind: 'total',
                        label: 'All hours',
                        relationId: 'northstar.app:relation.custom_order_lines_parent',
                        aggregandFieldId: 'northstar.app:field.custom_order_lines_hours',
                        showOn,
                    },
                },
            ],
        },
    ]);
    const context = await contextFor(requestEntry(), 'session-a');
    const pool = new pg_1.default.Pool();
    t.after(() => pool.end());
    t.mock.method(pool, 'connect', () => {
        throw new Error('A disagreeing candidate reached the staging transaction');
    });
    for (const [showOn, floor, reason] of [
        [['page'], SHOWN_TOTAL_SURFACE_READER - 1, 'a total on the page'],
        [['list'], SHOWN_TOTAL_SURFACE_READER - 1, 'a total in the list'],
        [[], SHOWN_TOTAL_SURFACE_READER, 'the rung with no total shown'],
    ]) {
        const { compiled, normalizedDefinitionBytes: bytes } = await orders(showOn);
        const repository = new release_repository_js_1.PostgresImmutableReleaseRepository(pool);
        t.mock.method(repository, 'getAppPackageRevision', async () => ({
            ...revisionCommand(context, revisionA, bytes),
            createdAt: '2026-12-23T00:00:00.000Z',
        }));
        const stage = (compiledRelease) => repository.stageTenantReleaseCandidate(context, {
            appPackageRevisionId: revisionA,
            compiledRelease,
            createdBy: context.principalId,
            environmentId: context.environmentId,
            releaseId: releaseA,
            tenantId: context.tenantId,
        });
        // As compiled, nothing before the staging transaction refuses it.
        await strict_1.default.rejects(stage(compiled), /reached the staging transaction/u, reason);
        await strict_1.default.rejects(stage(rewriteProjectionPayload(compiled, index_js_2.PROJECTION_FAMILY_IDS.surfaceManifest, () => { }, floor)), { code: 'SHOWN_TOTAL_READER_MISMATCH' }, `${reason}: a disagreeing reader floor was not refused by its own check`);
    }
});
function rewriteProjectionPayload(compiled, familyId, mutate, minimumVersion) {
    const clone = structuredClone(compiled);
    const reference = clone.bundle.releaseManifest.projections.find((candidate) => candidate.familyId === familyId);
    strict_1.default.ok(reference);
    const priorManifestRoot = reference.artifactRoot;
    const manifestArtifact = clone.bundle.artifacts.find((candidate) => candidate.contentHash === priorManifestRoot);
    strict_1.default.ok(manifestArtifact);
    const manifest = JSON.parse(new TextDecoder().decode(manifestArtifact.canonicalBytes));
    if (minimumVersion !== undefined) {
        reference.requiredRuntimeCapability.minimumVersion = minimumVersion;
        manifest.requiredRuntimeCapability.minimumVersion = minimumVersion;
    }
    const descriptor = manifest.chunks[0];
    strict_1.default.ok(descriptor);
    const priorChunkRoot = descriptor.contentHash;
    const chunkArtifact = clone.bundle.artifacts.find((candidate) => candidate.contentHash === priorChunkRoot);
    strict_1.default.ok(chunkArtifact);
    const payload = JSON.parse(new TextDecoder().decode(chunkArtifact.canonicalBytes));
    mutate(payload);
    const payloadBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(payload));
    const semanticDigest = hashBytes(`${index_js_2.HASH_DOMAINS.projectionSemantic}/${familyId}`, payloadBytes);
    const chunkReplacement = {
        ...chunkArtifact,
        canonicalBytes: payloadBytes,
        contentHash: hashBytes(`${index_js_2.HASH_DOMAINS.projectionChunk}/${familyId}`, payloadBytes),
    };
    descriptor.byteLength = payloadBytes.byteLength;
    descriptor.contentHash = chunkReplacement.contentHash;
    manifest.semanticDigest = semanticDigest;
    const manifestBytes = new TextEncoder().encode((0, index_js_1.canonicalize)(manifest));
    const manifestReplacement = {
        ...manifestArtifact,
        canonicalBytes: manifestBytes,
        contentHash: hashBytes(`${index_js_2.HASH_DOMAINS.projectionManifest}/${familyId}`, manifestBytes),
    };
    reference.artifactRoot = manifestReplacement.contentHash;
    reference.semanticDigest = semanticDigest;
    clone.bundle.releaseManifest.artifactClosure =
        clone.bundle.releaseManifest.artifactClosure
            .map((contentHash) => contentHash === priorChunkRoot
            ? chunkReplacement.contentHash
            : contentHash === priorManifestRoot
                ? manifestReplacement.contentHash
                : contentHash)
            .toSorted();
    clone.bundle.artifacts = replaceArtifact(replaceArtifact(clone.bundle.artifacts, priorChunkRoot, chunkReplacement), priorManifestRoot, manifestReplacement);
    clone.stagedArtifacts = replaceArtifact(replaceArtifact(clone.stagedArtifacts, priorChunkRoot, chunkReplacement), priorManifestRoot, manifestReplacement);
    const node = clone.bundle.nodeContracts.find((candidate) => candidate.stableNodeId === `${reference.instanceId}.node`);
    strict_1.default.ok(node);
    node.outputFingerprint = hashBytes(index_js_2.HASH_DOMAINS.nodeOutput, new TextEncoder().encode((0, index_js_1.canonicalize)({
        artifactRoot: reference.artifactRoot,
        semanticDigest,
    })));
    return rebuildReleaseRoot(clone);
}
function rebuildReleaseRoot(compiled) {
    const bytes = new TextEncoder().encode((0, index_js_1.canonicalize)(compiled.bundle.releaseManifest));
    const root = hashBytes(index_js_2.HASH_DOMAINS.releaseManifest, bytes);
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
    return rehashAttestation(compiled);
}
function rehashAttestation(compiled) {
    const attestationBody = {
        ...compiled.attestation,
    };
    delete attestationBody.attestationDigest;
    compiled.attestation.attestationDigest = hashBytes(index_js_2.HASH_DOMAINS.compilerAttestation, new TextEncoder().encode((0, index_js_1.canonicalize)(attestationBody)));
    return compiled;
}
function replaceArtifact(artifacts, priorHash, replacement) {
    return artifacts.map((artifact) => artifact.contentHash === priorHash ? replacement : artifact);
}
function replaceRootArtifact(artifacts, replacement) {
    return artifacts.map((artifact) => artifact.artifactKind === 'releaseManifest' ? replacement : artifact);
}
function hashBytes(domain, bytes) {
    return (0, node_crypto_1.createHash)(index_js_2.HASH_ALGORITHM)
        .update(domain, 'utf8')
        .update(Uint8Array.of(0))
        .update(bytes)
        .digest('hex');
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
