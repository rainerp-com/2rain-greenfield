/**
 * READ-RIGHT-1, review round 2: whether a stored release opens, asked of the
 * code that decides it: the registration (`release-repository.ts`) and the
 * loader (`request-runtime-view-service.ts`) themselves, over a pool that
 * answers from memory. A comparison either of them gains later is made here
 * too. Nothing is copied from them.
 */
import { createHash } from 'node:crypto';

import type { Pool } from 'pg';

import {
  canonicalize,
  canonicalizeAndHash,
  CANONICALIZATION_PROFILE_VERSION,
  CONTENT_HASH_ALGORITHM,
  parseNormalizedApplicationPackageJson,
} from '../../packages/canonical-model/src/index.js';
import { HASH_DOMAINS } from '../../packages/compiler/src/protocol.js';
import {
  parseSerializedRelease,
  type SerializedRelease,
} from '../../packages/customization/src/index.js';
import { trustedContext } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { PostgresImmutableReleaseRepository } from '../../packages/postgres-provider/src/release-repository.js';
import { PostgresRequestRuntimeViewService } from '../../packages/postgres-provider/src/request-runtime-view-service.js';

type Row = Record<string, unknown>;
const FAMILY = 'northstar.compiler:projection-family.';
const uuid = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [TENANT, ENVIRONMENT, RELEASE, REVISION, POINTER, PERSON] = [
  1, 2, 3, 4, 5, 6,
].map(uuid) as [string, string, string, string, string, string];

/** What every trusted transaction asks of its connection first. */
const LOGIN = {
  role: 'north_star_runtime',
  session_role: 'north_star_runtime',
  can_login: true,
  bypass_rls: false,
  create_database: false,
  create_role: false,
  inherits_privileges: false,
  replication: false,
  superuser: false,
};

const encode = (value: unknown) =>
  Buffer.from(canonicalize(value as never), 'utf8');
const hash = (domain: string, bytes: Uint8Array) =>
  createHash('sha256')
    .update(domain, 'utf8')
    .update(Uint8Array.of(0))
    .update(bytes)
    .digest('hex');

/**
 * The same release with other catalogs, bound again as a compiler binds them.
 * With the catalogs it already has, it is byte for byte the release given.
 */
export function withCatalogs(
  file: SerializedRelease,
  catalogs: Readonly<Record<string, unknown>>,
): SerializedRelease {
  const artifacts = file.artifacts.map((one) => ({ ...one }));
  const moved = new Map<string, string>();
  const read = (at: string) => {
    const artifact = artifacts.find(({ contentHash }) => contentHash === at)!;
    return {
      artifact,
      value: JSON.parse(
        Buffer.from(String(artifact.canonicalBytesBase64), 'base64').toString(
          'utf8',
        ),
      ) as Row,
    };
  };
  const write = (artifact: Row, value: unknown) => {
    const bytes = encode(value);
    const next = hash(String(artifact.domainTag), bytes);
    moved.set(String(artifact.contentHash), next);
    artifact.canonicalBytesBase64 = bytes.toString('base64');
    artifact.contentHash = next;
    return { bytes, hash: next };
  };
  const root = read(file.releaseRoot);
  const references = root.value.projections as Row[];
  for (const [family, payload] of Object.entries(catalogs)) {
    const familyId = FAMILY + family;
    const reference = references.find((one) => one.familyId === familyId)!;
    const manifest = read(String(reference.artifactRoot));
    const [chunk] = manifest.value.chunks as Row[];
    const stored = write(read(String(chunk!.contentHash)).artifact, payload);
    chunk!.contentHash = stored.hash;
    chunk!.byteLength = stored.bytes.byteLength;
    manifest.value.semanticDigest = hash(
      `${HASH_DOMAINS.projectionSemantic}/${familyId}`,
      stored.bytes,
    );
    reference.semanticDigest = manifest.value.semanticDigest;
    reference.artifactRoot = write(manifest.artifact, manifest.value).hash;
  }
  const renamed = (one: unknown) => moved.get(String(one)) ?? String(one);
  root.value.artifactClosure = (root.value.artifactClosure as string[])
    .map(renamed)
    .sort();
  const { bytes, hash: releaseRoot } = write(root.artifact, root.value);
  const body: Row = { ...(file.attestation as Row), releaseRoot };
  delete body.attestationDigest;
  return {
    ...file,
    artifacts,
    attestation: {
      ...body,
      attestationDigest: hash(HASH_DOMAINS.compilerAttestation, encode(body)),
    },
    releaseManifest: root.value,
    releaseManifestBytesBase64: bytes.toString('base64'),
    releaseRoot,
    stagedArtifactHashes: file.stagedArtifactHashes.map(renamed),
  };
}

/** A pool whose rows are this one release, live. It keeps nothing. */
function poolOf(file: SerializedRelease): { pool: Pool; registered: boolean } {
  const manifest = file.releaseManifest as Row;
  const definition = Buffer.from(
    file.normalizedDefinitionBytesBase64,
    'base64',
  );
  const model = parseNormalizedApplicationPackageJson(definition);
  const state = { registered: false } as { pool: Pool; registered: boolean };
  const pointer = {
    tenant_id: TENANT,
    environment_id: ENVIRONMENT,
    pointer_id: POINTER,
    pointer_release_id: RELEASE,
    fence: '1',
    physical_fence: '1',
    release_id: RELEASE,
    release_content_hash: file.releaseRoot,
    release_compiler_version: manifest.compilerVersion,
    release_compiler_semantic_profile_version:
      manifest.compilerSemanticProfileVersion,
    release_output_protocol_version: manifest.outputProtocolVersion,
    semantic_admission_release_id: RELEASE,
    transition_admission_release_id: null,
  };
  const projections = new Map(
    (manifest.projections as Row[]).map((one) => [one.artifactRoot, one]),
  );
  const chunks = new Map<unknown, Row>();
  for (const { contentHash, canonicalBytesBase64 } of file.artifacts) {
    const projection = projections.get(contentHash);
    if (!projection) continue;
    const { chunks: held } = JSON.parse(
      Buffer.from(String(canonicalBytesBase64), 'base64').toString('utf8'),
    ) as { chunks: Row[] };
    for (const chunk of held)
      chunks.set(chunk.contentHash, {
        chunk_projection_instance_id: projection.instanceId,
        chunk_id: chunk.chunkId,
      });
  }
  const snapshot = () =>
    file.artifacts.map((artifact) => ({
      ...pointer,
      desired_state:
        artifact.contentHash === file.releaseRoot ? definition : null,
      artifact_kind: artifact.artifactKind,
      artifact_content_hash: artifact.contentHash,
      artifact_domain_tag: artifact.domainTag,
      artifact_media_type: artifact.mediaType,
      artifact_canonical_bytes: Buffer.from(
        String(artifact.canonicalBytesBase64),
        'base64',
      ),
      manifest_projection_instance_id:
        projections.get(artifact.contentHash)?.instanceId ?? null,
      manifest_projection_family_id:
        projections.get(artifact.contentHash)?.familyId ?? null,
      chunk_projection_instance_id: null,
      chunk_id: null,
      ...chunks.get(artifact.contentHash),
    }));
  const revision = () => ({
    tenant_id: TENANT,
    revision_id: REVISION,
    parent_revision_id: null,
    schema_version: model.schemaVersion,
    language_version: model.languageVersion,
    normalization_profile_version: model.normalizationProfileVersion,
    canonicalization_profile_version: CANONICALIZATION_PROFILE_VERSION,
    hash_algorithm: CONTENT_HASH_ALGORITHM,
    content_hash: canonicalizeAndHash(model).contentHash,
    desired_state: definition,
    provenance: 'firstParty',
    created_by: PERSON,
    created_at: new Date(0),
  });
  const client = {
    on: () => client,
    off: () => client,
    once: () => client,
    removeListener: () => client,
    release: () => undefined,
    query: async (statement: string | { text: string }) => {
      const text = typeof statement === 'string' ? statement : statement.text;
      const rows = /FROM pg_catalog\.pg_roles/u.test(text)
        ? [LOGIN]
        : /FROM platform\.app_package_revisions/u.test(text)
          ? [revision()]
          : !/AS pointer/u.test(text)
            ? []
            : /artifact_canonical_bytes/u.test(text)
              ? snapshot()
              : [pointer];
      // Its first write: every check of the registration is behind it.
      if (/INSERT INTO|release_artifact_blobs/u.test(text)) {
        state.registered = true;
        throw new Error('nothing is stored here');
      }
      return { rows, rowCount: rows.length };
    },
  };
  state.pool = { connect: async () => client } as unknown as Pool;
  return state;
}

/** Why the registration or the loader refuses this release; null: it opens. */
export async function refusedToOpen(
  file: SerializedRelease,
  /** What the program learns between the day it is stored and today. */
  later: () => void = () => undefined,
): Promise<string | null> {
  const context = await trustedContext({
    environmentId: ENVIRONMENT,
    principalId: PERSON,
    tenantId: TENANT,
  } as Parameters<typeof trustedContext>[0]);
  const held = poolOf(file);
  const said = (error: unknown) =>
    `${String((error as { code?: unknown }).code)}: ${(error as Error).message}`;
  try {
    await new PostgresImmutableReleaseRepository(
      held.pool,
    ).stageTenantReleaseCandidate(context, {
      appPackageRevisionId: REVISION,
      compiledRelease: parseSerializedRelease(file).compiled,
      createdBy: context.principalId,
      environmentId: ENVIRONMENT,
      releaseId: RELEASE,
      tenantId: TENANT,
    } as unknown as Parameters<
      PostgresImmutableReleaseRepository['stageTenantReleaseCandidate']
    >[1]);
  } catch (error) {
    if (!held.registered) return said(error);
  }
  later();
  try {
    await new PostgresRequestRuntimeViewService(held.pool).load(context);
    return null;
  } catch (error) {
    return said(error);
  }
}
