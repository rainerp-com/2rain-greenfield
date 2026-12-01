import type pg from 'pg';
import type {
  CompileSuccess,
  ProjectionManifestEnvelope,
} from '../../packages/compiler/src/index.js';
import type { AuthenticatedIdentity } from '../../packages/runtime/src/request-context.js';

/** Supply the production loader with the pointer, links and exact artifact bytes of a compiled fixture. */
export function postingSnapshotPool(
  compiled: CompileSuccess,
  identity: AuthenticatedIdentity,
): pg.Pool {
  const release = compiled.bundle.releaseManifest;
  const pointer = {
    tenant_id: identity.tenantId,
    environment_id: identity.environmentId,
    pointer_id: '00000000-0000-4000-8000-000000000003',
    pointer_release_id: '00000000-0000-4000-8000-000000000004',
    release_id: '00000000-0000-4000-8000-000000000004',
    fence: '1',
    physical_fence: '1',
    release_content_hash: compiled.releaseRoot,
    transition_admission_release_id: null,
    semantic_admission_release_id: '00000000-0000-4000-8000-000000000004',
    release_compiler_version: release.compilerVersion,
    release_compiler_semantic_profile_version:
      release.compilerSemanticProfileVersion,
    release_output_protocol_version: release.outputProtocolVersion,
  };
  const references = new Map(
    release.projections.map((ref) => [ref.artifactRoot, ref]),
  );
  const chunks = new Map<string, { instanceId: string; chunkId: string }>();
  for (const artifact of compiled.bundle.artifacts) {
    const ref = references.get(artifact.contentHash);
    if (!ref) continue;
    const manifest = JSON.parse(
      new TextDecoder().decode(artifact.canonicalBytes),
    ) as ProjectionManifestEnvelope;
    for (const chunk of manifest.chunks)
      chunks.set(chunk.contentHash, {
        instanceId: ref.instanceId,
        chunkId: chunk.chunkId,
      });
  }
  const rows = compiled.bundle.artifacts.map((a) => ({
    ...pointer,
    desired_state:
      a.contentHash === compiled.releaseRoot
        ? compiled.normalizedDefinitionBytes
        : null,
    artifact_canonical_bytes: a.canonicalBytes,
    artifact_content_hash: a.contentHash,
    artifact_domain_tag: a.domainTag,
    artifact_kind: a.artifactKind,
    artifact_media_type: a.mediaType,
    chunk_id: chunks.get(a.contentHash)?.chunkId ?? null,
    chunk_projection_instance_id: chunks.get(a.contentHash)?.instanceId ?? null,
    manifest_projection_family_id:
      references.get(a.contentHash)?.familyId ?? null,
    manifest_projection_instance_id:
      references.get(a.contentHash)?.instanceId ?? null,
  }));
  return {
    connect: async () => ({
      release() {},
      async query(sql: string) {
        if (sql.includes('pg_catalog.pg_roles'))
          return {
            rows: [
              {
                role: 'north_star_runtime',
                session_role: 'north_star_runtime',
                can_login: true,
              },
            ],
          };
        if (sql.includes('AS artifact_content_hash')) return { rows };
        if (sql.includes('AS pointer_release_id')) return { rows: [pointer] };
        return { rows: [] };
      },
    }),
  } as unknown as pg.Pool;
}
