import { createHash } from 'node:crypto';
import { CONTENT_HASH_DOMAIN } from '@north-star/canonical-model';
import { compilerAttestationFromManifest, HASH_DOMAINS, } from '@north-star/compiler';
const digestOf = (domain, bytes) => createHash('sha256')
    .update(domain, 'utf8')
    .update(Uint8Array.of(0))
    .update(bytes)
    .digest('hex');
/** The stored digest of a design (`app_package_revisions.content_hash`). */
export const designDigestOf = (design) => digestOf(CONTENT_HASH_DOMAIN, design);
export function proveStoredRelease(asked, stored) {
    const altered = (message) => ({
        status: 'altered',
        message,
    });
    if (stored.tenantId !== asked.tenantId ||
        stored.environmentId !== asked.environmentId)
        return altered('the recorded release belongs to another company');
    for (const part of stored.artifacts)
        if (digestOf(part.domainTag, part.canonicalBytes) !== part.contentHash)
            return altered(`a stored part of the recorded release was altered (${part.contentHash})`);
    const root = stored.artifacts.find((part) => part.contentHash === stored.root &&
        part.artifactKind === 'releaseManifest' &&
        part.domainTag === HASH_DOMAINS.releaseManifest);
    if (!root)
        return altered('the recorded release has no manifest');
    const manifest = JSON.parse(new TextDecoder().decode(root.canonicalBytes));
    const parts = stored.artifacts
        .filter((part) => part !== root)
        .map((part) => part.contentHash)
        .sort();
    const listed = [...manifest.artifactClosure].map(String).sort();
    if (parts.length !== listed.length ||
        parts.some((part, index) => part !== listed[index]))
        return altered('the stored parts of the recorded release are not those of its manifest');
    const design = designDigestOf(stored.design);
    if (design !== manifest.normalizedDefinitionDigest ||
        design !== stored.designDigest)
        return altered('the stored design is not the one its release was made from');
    const attestation = compilerAttestationFromManifest(manifest, stored.root);
    if (attestation.attestationDigest !== stored.attestationDigest)
        return altered('the immutable manifest does not match its registered compiler attestation');
    return {
        status: 'proved',
        manifest,
        manifestBytes: root.canonicalBytes,
        attestation,
    };
}
/**
 * The recorded change behind one live release: the first of `recorded` that
 * the approval of that release names, with the bytes it was approved with.
 */
export function approvedChange(recorded, approved) {
    const change = recorded.find((one) => approved.some(({ patch }) => patch === one.patchId));
    if (!change)
        return { problem: 'the recorded release has a missing patch' };
    const digest = approved.find(({ patch }) => patch === change.patchId).digest;
    return change.payloadDigest === digest
        ? change
        : {
            problem: `patch ${change.patchId} is not the one that was approved`,
        };
}
