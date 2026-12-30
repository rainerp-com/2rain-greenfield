"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const surface_contract_js_1 = require("../../apps/web/src/surface-contract.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const index_js_2 = require("../../packages/compiler/src/index.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const compiler_js_1 = require("../fixtures/g2/party/compiler.js");
const identity = {
    environmentId: 'c1000000-0000-4000-8000-000000000001',
    principalId: 'c1000000-0000-4000-8000-000000000002',
    tenantId: 'c1000000-0000-4000-8000-000000000003',
};
const BREADCRUMB_SLOT = 'northstar.bootstrap:slot.item_detail_breadcrumb';
/**
 * The authored package this gate compiles: `vertical-v1` upgraded to the ADOPTED
 * language version, with `breadcrumb` declared `always` -- the only honourable
 * tier, since `progressive` and `onDemand` are refused by name.
 *
 * The declaration is deliberate even though lowering would resolve to the same
 * value without it: it keeps the package one whose tier is AUTHORED, which is
 * what the v1 refusal below needs a subject for.
 *
 * The upgrade is applied to a CLONE; `vertical-v1.authored.json` is pinned at v3
 * by golden vectors.
 */
function authoredWithDeclaredTier() {
    const raw = (0, node_fs_1.readFileSync)('test/fixtures/g1/compiler/vertical-v1.authored.json', 'utf8');
    const authored = JSON.parse(raw.replaceAll('"v3"', `"${index_js_1.ADOPTED_LANGUAGE_VERSION}"`));
    const detail = authored.surfaces.find((surface) => surface.surfaceId.endsWith('item_detail'));
    strict_1.default.ok(detail, 'fixture must still declare the item_detail record surface');
    const breadcrumb = detail.slots.find((slot) => slot.slot === 'breadcrumb');
    strict_1.default.ok(breadcrumb, 'fixture must still declare a breadcrumb slot');
    breadcrumb.disclosureTier = 'always';
    return authored;
}
function compileAt(authored, compilerSemanticProfileVersion) {
    const normalized = (0, index_js_1.normalizeApplicationPackage)(authored);
    return (0, index_js_2.compileApplication)({
        dependencies: [],
        expectedActiveRelease: null,
        kind: 'compilerInput',
        limits: { ...index_js_2.DEFAULT_COMPILER_LIMITS },
        normalizedDefinitionBytes: new TextEncoder().encode((0, index_js_1.canonicalize)(normalized)),
        profile: {
            ...index_js_2.DEFAULT_COMPILER_PROFILE,
            compilerSemanticProfileVersion,
            languageVersion: normalized.languageVersion,
            normalizationProfileVersion: normalized.normalizationProfileVersion,
        },
    });
}
const policy = {
    async authorize() {
        return {
            decision: 'ALLOW',
            decisionVersion: request_runtime_view_js_1.CURRENT_POLICY_DECISION_VERSION,
            policyVersion: 'disclosure-tier-round-trip/v1',
        };
    },
    async readCurrentVersion() {
        return { policyVersion: 'disclosure-tier-round-trip/v1' };
    },
};
async function viewOf(compiled, transform = (projections) => projections) {
    const entry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => identity), {
        async load() {
            return {
                environmentId: identity.environmentId,
                pointer: {
                    fence: 1,
                    pointerId: 'c1000000-0000-4000-8000-000000000006',
                },
                projections: transform((0, compiler_js_1.partyRuntimeProjections)(compiled)),
                release: {
                    contentHash: compiled.releaseRoot,
                    releaseId: 'c1000000-0000-4000-8000-000000000007',
                },
                tenantId: identity.tenantId,
            };
        },
    }, policy);
    return entry.run({}, (view) => view);
}
/**
 * The round trip through the PRODUCTION reader rather than a test-local parse:
 * compile at v2, take the payload the compiler actually emitted, and require the
 * tier to survive `readCompiledSurfaceManifest`.
 *
 * **What this proves, stated no wider than it is.** Lowering resolves
 * `slot.disclosureTier ?? DEFAULT_DISCLOSURE_TIER`, so an explicit `always` and
 * an absent declaration produce identical output -- a mutation that ignored the
 * authored value entirely would survive this test. The claim is therefore that a
 * RESOLVED v2 tier survives the reader, not that the authored declaration drove
 * lowering. Projection erases that distinction by design, and no test here can
 * recover it.
 *
 * What it does close is real: `parseSlot` builds a fresh object from the keys it
 * recognises, so before this gate it would have silently DROPPED the field the
 * moment v2 was adopted. Paired with the absence test below, the two together
 * distinguish CARRIED from INVENTED -- present at v2, absent at v1 -- which is
 * exactly what the reader contract's own comment claims.
 *
 * It needs no adoption: the profile version is passed explicitly, so nothing is
 * recorded and no lineage entry is minted (ADR-0047 §4a).
 */
(0, node_test_1.default)('an authored tier survives compile-at-v2 through the production reader', async () => {
    const compiled = compileAt(authoredWithDeclaredTier(), index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    strict_1.default.equal(compiled.status, 'compiled', `expected a v2 compile to succeed: ${JSON.stringify(compiled.status === 'failed' ? compiled.diagnostics : [])}`);
    strict_1.default.ok(compiled.status === 'compiled');
    const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(await viewOf(compiled));
    const slots = manifest.surfaces.flatMap((surface) => surface.slots);
    strict_1.default.ok(slots.length > 0, 'the reader must return slots to inspect');
    const breadcrumb = slots.find((slot) => slot.slotId === BREADCRUMB_SLOT);
    strict_1.default.equal(breadcrumb?.disclosureTier, 'always', 'the reader dropped the declared tier, which is the adoption trap this gate exists to close');
    const keyFacts = slots.find((slot) => slot.slot === 'keyFacts');
    strict_1.default.equal(keyFacts?.disclosureTier, 'always', 'an undeclared tier must resolve at projection time, not go missing');
});
/**
 * The other half of ADR-0041 §2, measured end to end: under a profile that
 * cannot emit the field, the same authored package is REFUSED rather than
 * compiled into a manifest with no tier at all.
 */
(0, node_test_1.default)('RED: the same authored package is refused under the adopted v1 profile', () => {
    const compiled = compileAt(authoredWithDeclaredTier(), index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION);
    strict_1.default.equal(compiled.status, 'failed');
    strict_1.default.ok(compiled.status === 'failed');
    strict_1.default.deepEqual(compiled.diagnostics.map((entry) => entry.code), ['COMPILER_DISCLOSURE_TIER_NOT_EMITTED']);
    strict_1.default.equal(compiled.diagnostics[0]?.subjectId, BREADCRUMB_SLOT);
});
/**
 * The vacuity control for the refusal above: a package declaring NO tier
 * compiles cleanly at v1, so the refusal reads the declaration rather than the
 * profile alone.
 */
(0, node_test_1.default)('CONTROL: a package declaring no tier still compiles under v1', () => {
    const authored = authoredWithDeclaredTier();
    for (const surface of authored.surfaces) {
        for (const slot of surface.slots)
            delete slot.disclosureTier;
    }
    const compiled = compileAt(authored, index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION);
    strict_1.default.equal(compiled.status, 'compiled');
});
/**
 * The control `parseSlot`'s unknown-tier refusal was shipping without, found by
 * this packet's own mutation harness rather than by review: removing the refusal
 * left every suite green.
 *
 * `parseSlot` builds a fresh object from the keys it recognises, so an
 * unrecognised value would otherwise be DROPPED rather than refused -- the
 * reader would silently serve a manifest whose tier it did not understand. The
 * refusal is the difference between that and an honest failure, and it is now
 * observed.
 */
(0, node_test_1.default)('RED: the reader refuses a tier value outside the closed vocabulary', async () => {
    const compiled = compileAt(authoredWithDeclaredTier(), index_js_2.COMPILER_SEMANTIC_PROFILE_V2_VERSION);
    strict_1.default.ok(compiled.status === 'compiled');
    const view = await viewOf(compiled, (projections) => {
        const payload = structuredClone(projections.surface.payload);
        const slot = payload.surfaces.flatMap((surface) => surface.slots)[0];
        strict_1.default.ok(slot, 'the payload must carry a slot to corrupt');
        slot.disclosureTier = 'hidden';
        return {
            ...projections,
            surface: { ...projections.surface, payload },
        };
    });
    strict_1.default.throws(() => (0, surface_contract_js_1.readCompiledSurfaceManifest)(view), (error) => {
        strict_1.default.ok(error instanceof surface_contract_js_1.SurfaceProjectionError);
        strict_1.default.equal(error.code, 'INVALID_SURFACE_SLOT');
        return true;
    }, 'an unknown tier must be refused, not dropped');
});
/**
 * The other half of the reader contract, and the one nothing covered. The v2 test
 * proves a PRESENT recognized field is carried; this proves an ABSENT field stays
 * absent.
 *
 * Without it a `parseSlot` that invented `{ disclosureTier: 'always' }` from an
 * absent input would survive the whole packet -- and that reader would be
 * claiming, on every pre-v2 artifact ever recorded, to know a tier the projection
 * never emitted. Every entry in the lineage is compiled at v0 or v1, so this is
 * the shape the production artifact actually has.
 */
(0, node_test_1.default)('an absent tier stays absent through the production reader at v1', async () => {
    const authored = authoredWithDeclaredTier();
    for (const surface of authored.surfaces) {
        for (const slot of surface.slots)
            delete slot.disclosureTier;
    }
    const compiled = compileAt(authored, index_js_2.COMPILER_SEMANTIC_PROFILE_V1_VERSION);
    strict_1.default.ok(compiled.status === 'compiled', 'a package declaring no tier must compile at v1');
    const manifest = (0, surface_contract_js_1.readCompiledSurfaceManifest)(await viewOf(compiled));
    const slots = manifest.surfaces.flatMap((surface) => surface.slots);
    strict_1.default.ok(slots.length > 0, 'the reader must return slots to inspect');
    for (const slot of slots) {
        strict_1.default.equal(Object.hasOwn(slot, 'disclosureTier'), false, `${slot.slotId}: the reader invented a tier the v1 projection never emitted`);
    }
});
