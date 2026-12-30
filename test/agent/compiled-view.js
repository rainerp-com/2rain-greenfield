"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.compiledAppView = compiledAppView;
exports.compileHeadAt = compileHeadAt;
exports.compiledAppViewV3 = compiledAppViewV3;
exports.authenticatedCompiledAppEntry = authenticatedCompiledAppEntry;
/**
 * A request runtime view over the checked-in compiled application release,
 * for unit tests that read the pinned projections without a database. Only
 * the projections and release identity are real; there is no principal.
 */
const node_path_1 = require("node:path");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const release_envelope_js_1 = require("../../packages/customization/src/release-envelope.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
let loaded;
function compiledAppView(principalId = 'test-principal') {
    if (!loaded) {
        const file = (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'));
        const application = file.applications?.at(-1) ?? file.application;
        if (!application)
            throw new Error('missing compiled application head');
        const artifacts = new Map(application.artifacts.map((artifact) => [artifact.contentHash, artifact]));
        const decode = (hash) => {
            const artifact = artifacts.get(hash);
            if (!artifact)
                throw new Error(`missing artifact ${hash}`);
            return JSON.parse(Buffer.from(artifact.canonicalBytesBase64, 'base64').toString('utf8'));
        };
        const projection = (family) => {
            const reference = application.releaseManifest.projections.find((candidate) => candidate.familyId ===
                `northstar.compiler:projection-family.${family}`);
            if (!reference)
                throw new Error(`missing projection ${family}`);
            const manifest = decode(reference.artifactRoot);
            return {
                ...reference,
                payload: decode(manifest.chunks[0].contentHash),
            };
        };
        loaded = {
            projections: {
                agent: projection('agent-discovery'),
                catalog: projection('semantic-model'),
                operation: projection('operation-catalog'),
                query: projection('query-catalog'),
                surface: projection('surface-manifest'),
            },
            release: {
                contentHash: application.releaseRoot,
                releaseId: `release-${application.releaseRoot.slice(0, 12)}`,
            },
        };
    }
    return { ...loaded, principalId };
}
/**
 * The checked-in first-party head recompiled under an explicit
 * compiler-semantic profile, against the checked-in bootstrap. Nothing it
 * produces is recorded.
 */
function compileHeadAt(compilerSemanticProfileVersion) {
    const file = (0, compiled_release_files_js_1.readCompiledRelease)((0, node_path_1.resolve)('apps/web/release/app.compiled'));
    const parsed = (0, composed_application_runtime_js_1.parseCompiledApplication)(file);
    const head = parsed.applications.at(-1);
    // The head's own predecessor: the entry before it in a v2 lineage, else the
    // bootstrap. Its storage transition is compiled from that release.
    const predecessor = parsed.applications.at(-2) ?? parsed.bootstrap;
    const normalizedDefinitionBytes = head.normalizedDefinitionBytes;
    const definition = (0, index_js_1.parseNormalizedApplicationPackageJson)(normalizedDefinitionBytes);
    const result = (0, index_js_2.compileApplicationRelease)({
        dependencies: [],
        expectedActiveRelease: (0, index_js_2.expectedActiveReleaseFrom)(predecessor.compiled),
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes,
        profile: {
            ...index_js_2.MODULE_COMPILER_PROFILE,
            compilerSemanticProfileVersion,
            languageVersion: definition.languageVersion,
            normalizationProfileVersion: definition.normalizationProfileVersion,
        },
    }, (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', definition.package.packageId));
    if (result.status !== 'compiled')
        throw new Error(JSON.stringify(result.diagnostics));
    return { file, normalizedDefinitionBytes, result };
}
let loadedV3;
/**
 * The checked-in first-party head recompiled under the cut, unadopted
 * compiler-semantic profile v3 (AI-UNDO-1): the same definition, plus the
 * agent-discovery reversibility declaration behind floor 5. Nothing it
 * produces is recorded; adopted releases stay byte-identical.
 */
function compiledAppViewV3(principalId = 'test-principal') {
    if (!loadedV3) {
        const { file, normalizedDefinitionBytes, result } = compileHeadAt(index_js_2.COMPILER_SEMANTIC_PROFILE_V3_VERSION);
        const artifacts = new Map(result.bundle.artifacts.map((artifact) => [
            artifact.contentHash,
            artifact,
        ]));
        const decode = (hash) => JSON.parse(new TextDecoder().decode(artifacts.get(hash).canonicalBytes));
        const projection = (family) => {
            const reference = result.bundle.releaseManifest.projections.find((candidate) => candidate.familyId ===
                `northstar.compiler:projection-family.${family}`);
            const manifest = decode(reference.artifactRoot);
            return {
                ...reference,
                payload: decode(manifest.chunks[0].contentHash),
            };
        };
        const v3Head = (0, release_envelope_js_1.serializeRelease)({
            compiled: result,
            normalizedDefinitionBytes,
        });
        const checkedIn = file;
        loadedV3 = {
            compiled: result,
            // A v2 lineage replaces its last entry; a v1 envelope its application.
            // Setting `application` on a lineage would be ignored by the runtime.
            envelope: checkedIn.applications
                ? {
                    ...checkedIn,
                    applications: [...checkedIn.applications.slice(0, -1), v3Head],
                }
                : { ...checkedIn, application: v3Head },
            view: {
                projections: {
                    agent: projection('agent-discovery'),
                    catalog: projection('semantic-model'),
                    operation: projection('operation-catalog'),
                    query: projection('query-catalog'),
                    surface: projection('surface-manifest'),
                },
                release: {
                    contentHash: result.releaseRoot,
                    releaseId: `release-${result.releaseRoot.slice(0, 12)}`,
                },
            },
        };
    }
    return {
        compiled: loadedV3.compiled,
        envelope: loadedV3.envelope,
        view: { ...loadedV3.view, principalId },
    };
}
async function authenticatedCompiledAppEntry() {
    const { AuthenticatedRequestEntryAdapter } = await import('../../packages/runtime/src/request-context.js');
    const { AuthenticatedRequestRuntimeEntryAdapter, CURRENT_POLICY_DECISION_VERSION, } = await import('../../packages/runtime/src/request-runtime-view.js');
    const identity = {
        tenantId: 'c1000000-0000-4000-8000-000000000001',
        environmentId: 'c2000000-0000-4000-8000-000000000002',
        principalId: 'c3000000-0000-4000-8000-000000000003',
    };
    const view = compiledAppView();
    return new AuthenticatedRequestRuntimeEntryAdapter(new AuthenticatedRequestEntryAdapter(async () => identity), {
        load: async () => ({
            ...identity,
            pointer: { fence: 1, pointerId: 'test-pointer' },
            projections: view.projections,
            release: view.release,
        }),
    }, {
        authorize: async () => ({
            decision: 'DENY',
            decisionVersion: CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'test-policy',
        }),
        readCurrentVersion: async () => ({ policyVersion: 'test-policy' }),
    });
}
