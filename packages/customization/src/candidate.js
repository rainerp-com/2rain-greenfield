import { plainWords, refusedWords } from './refused-words.js';
import { replayCustomizationPatches, } from './upgrade-replay.js';
import { signatureLineageRefusal, } from './upgrade-diagnostics.js';
import { canonicalizeNormalized, normalizeApplicationPackage, parseNormalizedApplicationPackageJson, } from '@north-star/canonical-model';
import { COMPILER_SEMANTIC_PROFILE_V2_VERSION, compilerSemanticProfileAtLeast, DEFAULT_COMPILER_LIMITS, MODULE_COMPILER_PROFILE, narrowAcknowledgementToDeclared, PROJECTION_FAMILY_IDS, compileApplicationRelease, diffCompiledReleases, expectedActiveReleaseFrom, } from '@north-star/compiler';
import { applyCustomizationPatches, } from './apply.js';
import { changeSetPreviewBuilder, } from './change-set-preview.js';
import { authoredOfStored } from './stored-design.js';
import { renderReleaseDiff, } from './render.js';
/**
 * One customization step: the first-party authored base plus the ordered
 * patch chain (the parent's patches, then the new one), normalized into the
 * child revision and compiled with the parent as the expected active release.
 * Pure: the same base, chain and parent give the same release root, which is
 * what makes a persisted patch re-applicable (ADR-0013's determinism gate).
 */
/**
 * The compiler-semantic profile a step compiles at. A recorded step reproduces
 * at the profile its release names (ADR-0047 §5). A new draft compiles at its
 * parent's profile once that is v2 or later: a profile move (v4, LIST-SEARCH-1)
 * reaches a tenant through a platform upgrade of its base, never as a side
 * effect of one patch. An older parent moves to the adopted profile, as before.
 */
function draftProfile(input) {
    if (input.compilerSemanticProfileVersion)
        return input.compilerSemanticProfileVersion;
    const parent = input.parent.compiled.bundle.releaseManifest.compilerSemanticProfileVersion;
    return compilerSemanticProfileAtLeast(parent, COMPILER_SEMANTIC_PROFILE_V2_VERSION)
        ? parent
        : MODULE_COMPILER_PROFILE.compilerSemanticProfileVersion;
}
/**
 * WRITTEN-AT-APPLY-1: asked at every start, here in the isolated worker: the
 * design the change is applied to is the stored one, to the byte. Null: not.
 */
function startOf(stored) {
    const authored = authoredOfStored(stored);
    return Buffer.from(canonicalizeNormalized(normalizeApplicationPackage(authored))).equals(stored)
        ? authored
        : null;
}
/** CODE-FLOW-1: every workflow of the design but those this change saves. */
function workflowsKept(input, design) {
    const last = input.recorded || input.upgradeReplay ? null : input.chain.at(-1);
    const saved = new Set((last?.kind === 'changeSet' ? last.patches : last ? [last] : []).flatMap((one) => (one.kind === 'saveWorkflow' ? [one.workflow.workflowId] : [])));
    return (design
        .workflows ?? [])
        .map(({ workflowId }) => workflowId)
        .filter((workflowId) => !saved.has(workflowId));
}
export function compileCustomizationCandidate(input) {
    const last = input.chain.at(-1);
    const stored = input.base === 'tip';
    if (stored && input.upgradeReplay)
        throw new TypeError('an upgrade is replayed on the new base');
    const base = input.base === 'tip'
        ? startOf(input.parent.normalizedDefinitionBytes)
        : input.base;
    if (!base)
        return Object.freeze({
            diagnostics: [],
            message: 'Your live design cannot be opened for a change: read back, it is not the design that was stored. Nothing was changed. Tell whoever runs your application.',
            status: 'rejected',
        });
    const preview = input.changeSetPreview && !input.upgradeReplay && last?.kind === 'changeSet'
        ? changeSetPreviewBuilder(last.patches, parseNormalizedApplicationPackageJson(input.parent.normalizedDefinitionBytes))
        : undefined;
    const applied = input.upgradeReplay
        ? replayCustomizationPatches(base, input.chain, input.origins, input.activeRoleKeys)
        : applyCustomizationPatches(base, input.chain, input.origins, !input.historical, undefined, stored ? undefined : input.applier, preview?.add, input.recorded, stored ? input.chain.length - 1 : 0);
    if (applied.status !== 'applied')
        // PAIRS-FIX-1: the code stays; the person reads the sentence.
        return 'message' in applied
            ? {
                ...applied,
                message: plainWords(applied.message, { definition: base }),
            }
            : applied;
    // SMART-LIST-1: what is compiled for keeping holds what it took over of an
    // engine. One that does not would be another design the next time.
    if (!input.upgradeReplay && applied.settled && applied.settled !== last)
        return Object.freeze({
            status: 'refused',
            code: 'CUSTOMIZE_LIST_VIEW_INVALID',
            message: 'What this change shows of another part of the design could not be written down with it. Nothing was saved. Make the change once more, by itself.',
            patchIndex: input.chain.length - 1,
        });
    let normalizedDefinitionBytes;
    try {
        normalizedDefinitionBytes = new TextEncoder().encode(canonicalizeNormalized(normalizeApplicationPackage(applied.authored)));
    }
    catch (error) {
        return rejected(error, applied.authored);
    }
    const normalized = parseNormalizedApplicationPackageJson(normalizedDefinitionBytes);
    // SIGN-SLOT-CUSTOMIZE S1: the publish edge keeps L1-L4 (section 4.1).
    const consentChange = signatureLineageRefusal(JSON.parse(new TextDecoder().decode(input.parent.normalizedDefinitionBytes)), normalized)?.publish;
    if (consentChange)
        return Object.freeze({
            diagnostics: [{ subjectId: 'consent', message: consentChange }],
            message: consentChange,
            status: 'rejected',
        });
    const acknowledgement = input.historical
        ? narrowAcknowledgementToDeclared(input.acknowledgement, new Set(normalized.permissions.map((p) => p.permissionId)))
        : input.acknowledgement;
    let result;
    try {
        result = compileApplicationRelease({
            dependencies: [],
            expectedActiveRelease: expectedActiveReleaseFrom(input.parent.compiled),
            kind: 'compilerInput',
            limits: { ...DEFAULT_COMPILER_LIMITS },
            normalizedDefinitionBytes,
            profile: {
                ...MODULE_COMPILER_PROFILE,
                compilerSemanticProfileVersion: draftProfile(input),
                languageVersion: normalized.languageVersion,
                normalizationProfileVersion: normalized.normalizationProfileVersion,
            },
        }, {
            ...acknowledgement,
            evaluatorBindings: [
                ...(acknowledgement.evaluatorBindings ?? []),
                ...applied.permissionBindings,
            ],
        }, {
            ...(input.sandbox && { untrustedDefinitionSandbox: input.sandbox }),
            workflowsKept: workflowsKept(input, normalized),
        });
    }
    catch (error) {
        return rejected(error, normalized);
    }
    if (result.status !== 'compiled') {
        return Object.freeze({
            diagnostics: result.diagnostics,
            message: refusedWords(result.diagnostics, normalized) ??
                'the compiler refused the customized application',
            status: 'rejected',
        });
    }
    const diff = diffCompiledReleases(input.parent.compiled, result);
    const changeSet = preview?.finish();
    return Object.freeze({
        ...(changeSet && { changeSet }),
        compiled: result,
        diff,
        normalizedDefinitionBytes,
        rendered: renderCompiledDiff(input.parent, {
            compiled: result,
            normalizedDefinitionBytes,
        }, diff),
        status: 'compiled',
    });
}
/** The plain-language rendering of a compiled pair's diff. */
export function renderCompiledDiff(from, to, diff, direction = 'forward') {
    return renderReleaseDiff({
        diff,
        direction,
        from: definitionOf(from.normalizedDefinitionBytes),
        resting: {
            from: restingWorkflows(from.compiled),
            to: restingWorkflows(to.compiled),
        },
        storage: storageElements(to.compiled),
        to: definitionOf(to.normalizedDefinitionBytes),
    });
}
/** CODE-FLOW-1: the workflows a compiled release names as resting. */
export function restingWorkflows(compiled) {
    const payload = firstChunk(compiled, PROJECTION_FAMILY_IDS.workflow);
    return payload?.resting ?? [];
}
/** Element kinds of a release's storage transition, in plan order. */
export function storageElements(compiled) {
    const payload = firstChunk(compiled, PROJECTION_FAMILY_IDS.storageTransition);
    return Object.freeze((payload?.elements ?? []).map((element) => Object.freeze({ kind: element.kind })));
}
function firstChunk(compiled, familyId) {
    const reference = compiled.bundle.releaseManifest.projections.find((entry) => entry.familyId === familyId);
    const read = (hash) => {
        const artifact = compiled.bundle.artifacts.find(({ contentHash }) => contentHash === hash);
        return artifact
            ? JSON.parse(new TextDecoder().decode(artifact.canonicalBytes))
            : null;
    };
    const manifest = read(reference?.artifactRoot);
    return read(manifest?.chunks[0]?.contentHash);
}
function definitionOf(bytes) {
    return parseNormalizedApplicationPackageJson(bytes);
}
function rejected(error, definition) {
    const diagnostics = typeof error === 'object' && error !== null && 'diagnostics' in error
        ? (error.diagnostics ?? [])
        : [];
    return Object.freeze({
        diagnostics,
        message: refusedWords(diagnostics, definition) ??
            (error instanceof Error ? error.message : String(error)),
        status: 'rejected',
    });
}
