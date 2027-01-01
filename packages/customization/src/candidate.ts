import { plainWords, refusedWords } from './refused-words.js';
import {
  replayCustomizationPatches,
  type ReplayAnswers,
  type ReplayFailure,
} from './upgrade-replay.js';
import {
  signatureLineageRefusal,
  type ReplayOrigin,
} from './upgrade-diagnostics.js';
import {
  canonicalizeNormalized,
  normalizeApplicationPackage,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  COMPILER_SEMANTIC_PROFILE_V2_VERSION,
  compilerSemanticProfileAtLeast,
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
  narrowAcknowledgementToDeclared,
  PROJECTION_FAMILY_IDS,
  compileApplicationRelease,
  diffCompiledReleases,
  expectedActiveReleaseFrom,
  type CompileSuccess,
  type CompilerExecutionOptions,
  type CompilerSemanticProfileVersion,
  type ReleaseDiffEnvelope,
  type UntrustedDefinitionSandboxAttestation,
} from '@north-star/compiler';

import {
  applyCustomizationPatches,
  type ChainApplier,
  type CustomizationRefusal,
} from './apply.js';
import {
  changeSetPreviewBuilder,
  type ChangeSetPreview,
} from './change-set-preview.js';
import { opensRights } from './live-rights.js';
import type { CustomizationPatch, UnsupportedCustomization } from './patch.js';
import { putAway } from './put-away.js';
import { authoredOfStored } from './stored-design.js';
import {
  renderReleaseDiff,
  type DiffDefinition,
  type RenderedReleaseDiff,
} from './render.js';

export type AcknowledgementInput = NonNullable<
  CompilerExecutionOptions['unboundPermissionAcknowledgement']
>;

export interface CompiledCustomization {
  readonly compiled: CompileSuccess;
  readonly normalizedDefinitionBytes: Uint8Array;
}

export interface CustomizationCandidate extends CompiledCustomization {
  readonly diff: ReleaseDiffEnvelope;
  readonly rendered: RenderedReleaseDiff;
  /** PUBLISH-SET-1: the member sections, when the last change is a set. */
  readonly changeSet?: ChangeSetPreview;
  readonly status: 'compiled';
}

export interface CustomizationCompileFailure {
  readonly diagnostics: readonly unknown[];
  readonly message: string;
  readonly status: 'rejected';
}

export type CustomizationCandidateResult =
  | CustomizationCandidate
  | ReplayFailure
  | CustomizationCompileFailure
  | CustomizationRefusal
  | (UnsupportedCustomization & { readonly patchIndex: number });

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
function draftProfile(input: {
  readonly compilerSemanticProfileVersion?: CompilerSemanticProfileVersion;
  readonly parent: CompiledCustomization;
}): CompilerSemanticProfileVersion {
  if (input.compilerSemanticProfileVersion)
    return input.compilerSemanticProfileVersion;
  const parent =
    input.parent.compiled.bundle.releaseManifest.compilerSemanticProfileVersion;
  return compilerSemanticProfileAtLeast(
    parent,
    COMPILER_SEMANTIC_PROFILE_V2_VERSION,
  )
    ? parent
    : MODULE_COMPILER_PROFILE.compilerSemanticProfileVersion;
}

/**
 * WRITTEN-AT-APPLY-1: asked at every start, here in the isolated worker: the
 * design the change is applied to is the stored one, to the byte. Null: not.
 */
function startOf(stored: Uint8Array): Readonly<Record<string, unknown>> | null {
  const authored = authoredOfStored(stored);
  return Buffer.from(
    canonicalizeNormalized(normalizeApplicationPackage(authored)),
  ).equals(stored)
    ? authored
    : null;
}

/** CODE-FLOW-1: every workflow of the design but those this change saves. */
function workflowsKept(
  input: {
    readonly chain: readonly CustomizationPatch[];
    readonly recorded?: boolean;
    readonly upgradeReplay?: boolean;
  },
  design: object,
): readonly string[] {
  const last =
    input.recorded || input.upgradeReplay ? null : input.chain.at(-1);
  const saved = new Set(
    (last?.kind === 'changeSet' ? last.patches : last ? [last] : []).flatMap(
      (one) => (one.kind === 'saveWorkflow' ? [one.workflow.workflowId] : []),
    ),
  );
  return (
    (design as { readonly workflows?: readonly { workflowId: string }[] })
      .workflows ?? []
  )
    .map(({ workflowId }) => workflowId)
    .filter((workflowId) => !saved.has(workflowId));
}

export function compileCustomizationCandidate(input: {
  readonly acknowledgement: AcknowledgementInput;
  readonly upgradeReplay?: boolean;
  readonly origins?: readonly ReplayOrigin[];
  readonly activeRoleKeys?: readonly string[];
  /** UPGRADE-REPAIR-1: what the company answered, with an upgrade replay. */
  readonly answers?: ReplayAnswers;
  readonly historical?: boolean;
  /** BOOKING-EDGES-1: the chain is a recorded one (`SandboxRequest`). */
  readonly recorded?: boolean;
  /**
   * Reproducing a recorded step compiles it at the compiler-semantic profile
   * its recorded release names (ADR-0047 §5); a new draft compiles at the
   * adopted one.
   */
  readonly compilerSemanticProfileVersion?: CompilerSemanticProfileVersion;
  /** WRITTEN-AT-APPLY-1: `'tip'`, the parent as it is stored (`SandboxRequest`). */
  readonly base: Readonly<Record<string, unknown>> | 'tip';
  readonly chain: readonly CustomizationPatch[];
  readonly parent: CompiledCustomization;
  /**
   * Only the isolated worker supplies this (`sandbox-worker.ts`); without it
   * the compiler refuses tenant-authored input.
   */
  readonly sandbox?: UntrustedDefinitionSandboxAttestation;
  /**
   * COMPILE-PERF-2: continues the patch replay from the previous prefix of
   * the same request (`createChainApplier`); the worker supplies one per
   * request. Upgrade replays never use it.
   */
  readonly applier?: ChainApplier;
  /**
   * PUBLISH-SET-1: when the last change is a set, also build its member
   * sections (a draft's preview). The chain is then replayed from the base.
   */
  readonly changeSetPreview?: boolean;
  /** Private service review only. The caller checks the author against the
   * resulting design before recording, preparing and activating an ending. */
  readonly reviewEndingOn?: string;
}): CustomizationCandidateResult {
  const last = input.chain.at(-1);
  const stored = input.base === 'tip';
  if (stored && input.upgradeReplay)
    throw new TypeError('an upgrade is replayed on the new base');
  const base =
    input.base === 'tip'
      ? startOf(input.parent.normalizedDefinitionBytes)
      : input.base;
  if (!base)
    return Object.freeze({
      diagnostics: [],
      message:
        'Your live design cannot be opened for a change: read back, it is not the design that was stored. Nothing was changed. Tell whoever runs your application.',
      status: 'rejected' as const,
    });
  const preview =
    input.changeSetPreview && !input.upgradeReplay && last?.kind === 'changeSet'
      ? changeSetPreviewBuilder(
          last.patches,
          parseNormalizedApplicationPackageJson(
            input.parent.normalizedDefinitionBytes,
          ),
        )
      : undefined;
  const applied = input.upgradeReplay
    ? replayCustomizationPatches(
        base,
        input.chain,
        input.origins,
        input.activeRoleKeys,
        input.answers,
      )
    : applyCustomizationPatches(
        base,
        input.chain,
        input.origins,
        !input.historical,
        undefined,
        stored ? undefined : input.applier,
        preview?.add,
        input.recorded,
        stored ? input.chain.length - 1 : 0,
      );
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
      status: 'refused' as const,
      code: 'CUSTOMIZE_LIST_VIEW_INVALID' as const,
      message:
        'What this change shows of another part of the design could not be written down with it. Nothing was saved. Make the change once more, by itself.',
      patchIndex: input.chain.length - 1,
    });
  // UPGRADE-REPAIR-1: what was left out and holds saved values is put away.
  // CHANGE-1: and what an earlier change held that ends from today.
  if (
    (input.upgradeReplay &&
      (input.answers?.all.length ||
        input.chain.some(({ kind }) => kind === 'declareLiveChange'))) ||
    last?.kind === 'declareLiveChange'
  )
    putAway(
      applied.authored,
      authoredOfStored(input.parent.normalizedDefinitionBytes),
      JSON.parse(
        new TextDecoder().decode(input.parent.normalizedDefinitionBytes),
      ) as Record<string, unknown>,
      last?.kind === 'declareLiveChange' && last.old !== undefined,
    );
  let normalizedDefinitionBytes: Uint8Array;
  try {
    normalizedDefinitionBytes = new TextEncoder().encode(
      canonicalizeNormalized(normalizeApplicationPackage(applied.authored)),
    );
  } catch (error) {
    return rejected(error, applied.authored);
  }
  const normalized = parseNormalizedApplicationPackageJson(
    normalizedDefinitionBytes,
  );
  const parent = JSON.parse(
    new TextDecoder().decode(input.parent.normalizedDefinitionBytes),
  ) as {
    documentFields?: unknown[];
    permissions: readonly { readonly permissionId: string }[];
  };
  // SIGN-SLOT-CUSTOMIZE S1: the publish edge keeps L1-L4 (section 4.1).
  const consentChange = signatureLineageRefusal(parent, normalized)?.publish;
  if (consentChange)
    return Object.freeze({
      diagnostics: [{ subjectId: 'consent', message: consentChange }],
      message: consentChange,
      status: 'rejected' as const,
    });
  // The list is of the release this server ships. A company may stand on an
  // older one, which does not know every right on it: an entry of neither the
  // design it stands on nor the one it makes says nothing about this change.
  // One that the design had and the change lost is still refused as stale.
  const known = new Set(
    [
      ...normalized.permissions,
      ...(input.historical ? [] : parent.permissions),
    ].map(({ permissionId }) => permissionId),
  );
  const acknowledgement = narrowAcknowledgementToDeclared(
    input.acknowledgement,
    known,
  );
  // A caller without an author check can never bring a right back.
  const opens =
    !input.upgradeReplay &&
    last?.kind === 'declareLiveChange' &&
    input.reviewEndingOn !== input.parent.compiled.releaseRoot
      ? opensRights(
          parseNormalizedApplicationPackageJson(
            input.parent.normalizedDefinitionBytes,
          ),
          normalized,
        )
      : null;
  if (opens)
    return Object.freeze({
      status: 'refused' as const,
      code: 'CUSTOMIZE_LIVE_CHANGE_INVALID' as const,
      message: opens,
      patchIndex: input.chain.length - 1,
    });
  let result: ReturnType<typeof compileApplicationRelease>;
  try {
    result = compileApplicationRelease(
      {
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
      },
      {
        ...acknowledgement,
        evaluatorBindings: [
          ...(acknowledgement.evaluatorBindings ?? []),
          ...applied.permissionBindings,
        ],
      },
      {
        ...(input.sandbox && { untrustedDefinitionSandbox: input.sandbox }),
        workflowsKept: workflowsKept(input, normalized),
      },
    );
  } catch (error) {
    return rejected(error, normalized);
  }
  if (result.status !== 'compiled') {
    return Object.freeze({
      diagnostics: result.diagnostics,
      message:
        refusedWords(result.diagnostics, normalized) ??
        'the compiler refused the customized application',
      status: 'rejected' as const,
    });
  }
  const diff = diffCompiledReleases(input.parent.compiled, result);
  const changeSet = preview?.finish();
  return Object.freeze({
    ...(changeSet && { changeSet }),
    compiled: result,
    diff,
    normalizedDefinitionBytes,
    rendered: renderCompiledDiff(
      input.parent,
      {
        compiled: result,
        normalizedDefinitionBytes,
      },
      diff,
    ),
    status: 'compiled' as const,
  });
}

/** The plain-language rendering of a compiled pair's diff. */
export function renderCompiledDiff(
  from: CompiledCustomization,
  to: CompiledCustomization,
  diff: ReleaseDiffEnvelope,
  direction: 'forward' | 'reverse' = 'forward',
): RenderedReleaseDiff {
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
export function restingWorkflows(compiled: CompileSuccess): readonly string[] {
  const payload = firstChunk(compiled, PROJECTION_FAMILY_IDS.workflow) as {
    resting?: readonly string[];
  } | null;
  return payload?.resting ?? [];
}

/** Element kinds of a release's storage transition, in plan order. */
export function storageElements(
  compiled: CompileSuccess,
): readonly { readonly kind: string }[] {
  const payload = firstChunk(
    compiled,
    PROJECTION_FAMILY_IDS.storageTransition,
  ) as { elements?: { kind: string }[] } | null;
  return Object.freeze(
    (payload?.elements ?? []).map((element) =>
      Object.freeze({ kind: element.kind }),
    ),
  );
}

function firstChunk(compiled: CompileSuccess, familyId: string): unknown {
  const reference = compiled.bundle.releaseManifest.projections.find(
    (entry) => entry.familyId === familyId,
  );
  const read = (hash: string | undefined): unknown => {
    const artifact = compiled.bundle.artifacts.find(
      ({ contentHash }) => contentHash === hash,
    );
    return artifact
      ? JSON.parse(new TextDecoder().decode(artifact.canonicalBytes))
      : null;
  };
  const manifest = read(reference?.artifactRoot) as {
    chunks: { contentHash: string }[];
  } | null;
  return read(manifest?.chunks[0]?.contentHash);
}

function definitionOf(bytes: Uint8Array): DiffDefinition {
  return parseNormalizedApplicationPackageJson(
    bytes,
  ) as unknown as DiffDefinition;
}

function rejected(
  error: unknown,
  definition?: unknown,
): CustomizationCompileFailure {
  const diagnostics =
    typeof error === 'object' && error !== null && 'diagnostics' in error
      ? ((error as { diagnostics: unknown[] }).diagnostics ?? [])
      : [];
  return Object.freeze({
    diagnostics,
    message:
      refusedWords(diagnostics, definition) ??
      (error instanceof Error ? error.message : String(error)),
    status: 'rejected' as const,
  });
}
