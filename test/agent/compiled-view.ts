/**
 * A request runtime view over the checked-in compiled application release,
 * for unit tests that read the pinned projections without a database. Only
 * the projections and release identity are real; there is no principal.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { readUnboundPermissionAcknowledgementFor } from '../../apps/web/scripts/unbound-permission-acknowledgement.js';
import { parseNormalizedApplicationPackageJson } from '../../packages/canonical-model/src/index.js';
import { serializeRelease } from '../../packages/customization/src/release-envelope.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  COMPILER_SEMANTIC_PROFILE_V3_VERSION,
  DEFAULT_COMPILER_LIMITS,
  MODULE_COMPILER_PROFILE,
  compileApplicationRelease,
  expectedActiveReleaseFrom,
  type CompileSuccess,
  type CompilerSemanticProfileVersion,
} from '../../packages/compiler/src/index.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';

interface CompiledArtifact {
  readonly contentHash: string;
  readonly canonicalBytesBase64: string;
}

interface CompiledApplication {
  readonly artifacts: readonly CompiledArtifact[];
  readonly releaseRoot: string;
  readonly releaseManifest: {
    readonly projections: readonly {
      familyId: string;
      artifactRoot: string;
      payloadSchemaVersion: string;
    }[];
  };
}

let loaded: RequestRuntimeView | undefined;

export function compiledAppView(
  principalId = 'test-principal',
): RequestRuntimeView {
  if (!loaded) {
    const file = JSON.parse(
      readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
    ) as {
      application?: CompiledApplication;
      applications?: CompiledApplication[];
    };
    const application = file.applications?.at(-1) ?? file.application;
    if (!application) throw new Error('missing compiled application head');
    const artifacts = new Map(
      application.artifacts.map((artifact) => [artifact.contentHash, artifact]),
    );
    const decode = (hash: string): unknown => {
      const artifact = artifacts.get(hash);
      if (!artifact) throw new Error(`missing artifact ${hash}`);
      return JSON.parse(
        Buffer.from(artifact.canonicalBytesBase64, 'base64').toString('utf8'),
      ) as unknown;
    };
    const projection = (family: string) => {
      const reference = application.releaseManifest.projections.find(
        (candidate) =>
          candidate.familyId ===
          `northstar.compiler:projection-family.${family}`,
      );
      if (!reference) throw new Error(`missing projection ${family}`);
      const manifest = decode(reference.artifactRoot) as {
        chunks: readonly { contentHash: string }[];
      };
      return {
        ...reference,
        payload: decode(manifest.chunks[0]!.contentHash) as ImmutableJsonValue,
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
    } as unknown as RequestRuntimeView;
  }
  return { ...loaded, principalId } as RequestRuntimeView;
}

/**
 * The checked-in first-party head recompiled under an explicit
 * compiler-semantic profile, against the checked-in bootstrap. Nothing it
 * produces is recorded.
 */
export function compileHeadAt(
  compilerSemanticProfileVersion: CompilerSemanticProfileVersion,
): {
  file: unknown;
  normalizedDefinitionBytes: Uint8Array;
  result: CompileSuccess;
} {
  const file = JSON.parse(
    readFileSync(resolve('apps/web/release/app.compiled.json'), 'utf8'),
  ) as unknown;
  const parsed = parseCompiledApplication(file);
  const head = parsed.applications.at(-1)!;
  // The head's own predecessor: the entry before it in a v2 lineage, else the
  // bootstrap. Its storage transition is compiled from that release.
  const predecessor = parsed.applications.at(-2) ?? parsed.bootstrap;
  const normalizedDefinitionBytes = head.normalizedDefinitionBytes;
  const definition = parseNormalizedApplicationPackageJson(
    normalizedDefinitionBytes,
  );
  const result = compileApplicationRelease(
    {
      dependencies: [],
      expectedActiveRelease: expectedActiveReleaseFrom(predecessor.compiled),
      kind: 'compilerInput',
      limits: { ...DEFAULT_COMPILER_LIMITS },
      normalizedDefinitionBytes,
      profile: {
        ...MODULE_COMPILER_PROFILE,
        compilerSemanticProfileVersion,
        languageVersion: definition.languageVersion,
        normalizationProfileVersion: definition.normalizationProfileVersion,
      },
    },
    readUnboundPermissionAcknowledgementFor(
      'apps/web/release/app.authored.json',
      definition.package.packageId,
    ),
  );
  if (result.status !== 'compiled')
    throw new Error(JSON.stringify(result.diagnostics));
  return { file, normalizedDefinitionBytes, result };
}

let loadedV3:
  | {
      view: RequestRuntimeView;
      compiled: CompileSuccess;
      envelope: Record<string, unknown>;
    }
  | undefined;

/**
 * The checked-in first-party head recompiled under the cut, unadopted
 * compiler-semantic profile v3 (AI-UNDO-1): the same definition, plus the
 * agent-discovery reversibility declaration behind floor 5. Nothing it
 * produces is recorded; adopted releases stay byte-identical.
 */
export function compiledAppViewV3(principalId = 'test-principal'): {
  view: RequestRuntimeView;
  compiled: CompileSuccess;
  /** The checked-in envelope with its head replaced by the v3 release (the
   * last lineage entry of a v2 envelope, or a v1 envelope's application). */
  envelope: Record<string, unknown>;
} {
  if (!loadedV3) {
    const { file, normalizedDefinitionBytes, result } = compileHeadAt(
      COMPILER_SEMANTIC_PROFILE_V3_VERSION,
    );
    const artifacts = new Map(
      result.bundle.artifacts.map((artifact) => [
        artifact.contentHash,
        artifact,
      ]),
    );
    const decode = (hash: string): unknown =>
      JSON.parse(
        new TextDecoder().decode(artifacts.get(hash)!.canonicalBytes),
      ) as unknown;
    const projection = (family: string) => {
      const reference = result.bundle.releaseManifest.projections.find(
        (candidate) =>
          candidate.familyId ===
          `northstar.compiler:projection-family.${family}`,
      )!;
      const manifest = decode(reference.artifactRoot) as {
        chunks: readonly { contentHash: string }[];
      };
      return {
        ...reference,
        payload: decode(manifest.chunks[0]!.contentHash) as ImmutableJsonValue,
      };
    };
    const v3Head = serializeRelease({
      compiled: result,
      normalizedDefinitionBytes,
    } as Parameters<typeof serializeRelease>[0]);
    const checkedIn = file as Record<string, unknown> & {
      applications?: unknown[];
    };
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
      } as unknown as RequestRuntimeView,
    };
  }
  return {
    compiled: loadedV3.compiled,
    envelope: loadedV3.envelope,
    view: { ...loadedV3.view, principalId } as RequestRuntimeView,
  };
}

export async function authenticatedCompiledAppEntry() {
  const { AuthenticatedRequestEntryAdapter } =
    await import('../../packages/runtime/src/request-context.js');
  const {
    AuthenticatedRequestRuntimeEntryAdapter,
    CURRENT_POLICY_DECISION_VERSION,
    REQUEST_RUNTIME_PROJECTION_FAMILIES,
  } = await import('../../packages/runtime/src/request-runtime-view.js');
  const identity = {
    tenantId: 'c1000000-0000-4000-8000-000000000001',
    environmentId: 'c2000000-0000-4000-8000-000000000002',
    principalId: 'c3000000-0000-4000-8000-000000000003',
  };
  const view = compiledAppView();
  const family = REQUEST_RUNTIME_PROJECTION_FAMILIES;
  const projection = <Key extends keyof typeof family>(key: Key) => ({
    artifactRoot: 'c'.repeat(64),
    familyId: family[key],
    instanceId: `northstar.test:projection.${key}`,
    payload: view.projections[key].payload,
    payloadSchemaVersion: view.projections[key].payloadSchemaVersion,
    semanticDigest: 'd'.repeat(64),
  });
  return new AuthenticatedRequestRuntimeEntryAdapter(
    new AuthenticatedRequestEntryAdapter(async () => identity),
    {
      load: async () => ({
        ...identity,
        pointer: { fence: 1, pointerId: 'test-pointer' },
        projections: {
          agent: projection('agent'),
          catalog: projection('catalog'),
          operation: projection('operation'),
          query: projection('query'),
          surface: projection('surface'),
        },
        release: view.release,
      }),
    },
    {
      authorize: async () => ({
        decision: 'DENY',
        decisionVersion: CURRENT_POLICY_DECISION_VERSION,
        policyVersion: 'test-policy',
      }),
      readCurrentVersion: async () => ({ policyVersion: 'test-policy' }),
    },
  );
}
