import { canonicalizeAndHash, parseNormalizedApplicationPackageJson, } from '@north-star/canonical-model';
import { compilerAttestationFromManifest, diffCompiledReleases, } from '@north-star/compiler';
import { renderCompiledDiff, renderedDiffDigest, } from '@north-star/customization';
export function releaseDiffBinding(source, target, direction = 'forward') {
    const [from, to] = direction === 'forward' ? [source, target] : [target, source];
    const diff = diffCompiledReleases(from.compiled, to.compiled);
    const rendered = renderCompiledDiff(from, to, diff, direction);
    return Object.freeze({
        canonicalDiffDigest: diff.canonicalDiffDigest,
        renderedDigest: rendered.renderedDigest,
        renderedText: rendered.text,
        transitionPlanDigest: diff.transitionPlanDigest,
    });
}
/** SIGNIN-KEY-1 (A0): what the reviewers' text says of such a change. */
export const ASSISTANT_HELPED_SENTENCE = 'The assistant helped to write this change; its author read it and sent it for review.';
/**
 * The text a review is prepared with and the text its signature is checked
 * against: both are built through this one function, each from the mark stored
 * with the change, so a marked change can also go live.
 */
export function withAssistantNote(binding, helped) {
    if (!helped)
        return binding;
    const renderedText = [ASSISTANT_HELPED_SENTENCE, binding.renderedText].join('\n\n');
    return {
        ...binding,
        renderedText,
        renderedDigest: renderedDiffDigest(renderedText),
    };
}
export async function loadPersistedDiffRelease(client, scope, releaseId) {
    const { rows: [release], } = await client.query(`SELECT release.content_hash, revision.desired_state, release.compiler_attestation_digest
       FROM platform.tenant_releases AS release
       JOIN platform.app_package_revisions AS revision
         ON (revision.tenant_id, revision.revision_id) = (release.tenant_id, release.app_package_revision_id)
      WHERE (release.tenant_id, release.environment_id, release.release_id) = ($1,$2,$3)`, [scope.tenantId, scope.environmentId, releaseId]);
    if (!release)
        throw new Error('the recorded release is missing');
    const { rows } = await client.query('SELECT * FROM platform.read_tenant_release_artifacts($1)', [releaseId]);
    const artifacts = rows.map((artifact) => ({
        artifactKind: artifact.artifact_kind,
        contentHash: artifact.content_hash,
        domainTag: artifact.domain_tag,
        mediaType: artifact.media_type,
        canonicalBytes: artifact.canonical_bytes,
        kind: 'contentAddressedArtifact',
    }));
    const manifest = artifacts.find((artifact) => artifact.contentHash === release.content_hash);
    if (!manifest)
        throw new Error('the recorded release has no manifest');
    const releaseManifest = JSON.parse(Buffer.from(manifest.canonicalBytes).toString('utf8'));
    const attestation = compilerAttestationFromManifest(releaseManifest, release.content_hash);
    const definition = parseNormalizedApplicationPackageJson(release.desired_state);
    if (attestation.attestationDigest !== release.compiler_attestation_digest ||
        canonicalizeAndHash(definition).contentHash !==
            releaseManifest.normalizedDefinitionDigest) {
        throw new Error('the recorded release definition or compiler attestation disagrees with its manifest');
    }
    return {
        normalizedDefinitionBytes: release.desired_state,
        compiled: {
            attestation,
            bundle: {
                artifacts,
                releaseManifest,
                releaseManifestBytes: manifest.canonicalBytes,
                outputProtocolVersion: releaseManifest.outputProtocolVersion,
                nodeContracts: [],
                kind: 'compiledReleaseBundle',
            },
            stagedArtifacts: artifacts,
            status: 'compiled',
            diagnostics: [],
            releaseRoot: release.content_hash,
        },
    };
}
