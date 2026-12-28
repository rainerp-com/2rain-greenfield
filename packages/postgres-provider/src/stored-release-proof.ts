import { createHash } from 'node:crypto';

import { CONTENT_HASH_DOMAIN } from '@north-star/canonical-model';
import {
  compilerAttestationFromManifest,
  type ContentAddressedArtifact,
  HASH_DOMAINS,
  type ReleaseManifestEnvelope,
} from '@north-star/compiler';

/**
 * WRITTEN-AT-APPLY-1: what a stored release must be before anything starts
 * from it. A recorded change is proved once, when it is approved; from then on
 * the stored release is the truth and is not made again, so every load asks
 * here whether it is still the release that was stored. Digests only: nothing
 * here can get stricter about a design that is live.
 */
export interface StoredRelease {
  readonly tenantId: string;
  readonly environmentId: string;
  /** `tenant_releases.content_hash`: the manifest's digest. */
  readonly root: string;
  readonly attestationDigest: string;
  /** `app_package_revisions`: the design, and the digest beside it. */
  readonly design: Uint8Array;
  readonly designDigest: string;
  readonly artifacts: readonly ContentAddressedArtifact[];
}

const digestOf = (domain: string, bytes: Uint8Array): string =>
  createHash('sha256')
    .update(domain, 'utf8')
    .update(Uint8Array.of(0))
    .update(bytes)
    .digest('hex');

/** The stored digest of a design (`app_package_revisions.content_hash`). */
export const designDigestOf = (design: Uint8Array): string =>
  digestOf(CONTENT_HASH_DOMAIN, design);

export type StoredReleaseProof =
  | {
      readonly status: 'proved';
      readonly manifest: ReleaseManifestEnvelope;
      readonly manifestBytes: Uint8Array;
      readonly attestation: ReturnType<typeof compilerAttestationFromManifest>;
    }
  | { readonly status: 'altered'; readonly message: string };

export function proveStoredRelease(
  asked: { readonly tenantId: string; readonly environmentId: string },
  stored: StoredRelease,
): StoredReleaseProof {
  const altered = (message: string) => ({
    status: 'altered' as const,
    message,
  });
  if (
    stored.tenantId !== asked.tenantId ||
    stored.environmentId !== asked.environmentId
  )
    return altered('the recorded release belongs to another company');
  for (const part of stored.artifacts)
    if (digestOf(part.domainTag, part.canonicalBytes) !== part.contentHash)
      return altered(
        `a stored part of the recorded release was altered (${part.contentHash})`,
      );
  const root = stored.artifacts.find(
    (part) =>
      part.contentHash === stored.root &&
      part.artifactKind === 'releaseManifest' &&
      part.domainTag === HASH_DOMAINS.releaseManifest,
  );
  if (!root) return altered('the recorded release has no manifest');
  const manifest = JSON.parse(
    new TextDecoder().decode(root.canonicalBytes),
  ) as ReleaseManifestEnvelope;
  const parts = stored.artifacts
    .filter((part) => part !== root)
    .map((part) => part.contentHash)
    .sort();
  const listed = [...manifest.artifactClosure].map(String).sort();
  if (
    parts.length !== listed.length ||
    parts.some((part, index) => part !== listed[index])
  )
    return altered(
      'the stored parts of the recorded release are not those of its manifest',
    );
  const design = designDigestOf(stored.design);
  if (
    design !== manifest.normalizedDefinitionDigest ||
    design !== stored.designDigest
  )
    return altered(
      'the stored design is not the one its release was made from',
    );
  const attestation = compilerAttestationFromManifest(manifest, stored.root);
  if (attestation.attestationDigest !== stored.attestationDigest)
    return altered(
      'the immutable manifest does not match its registered compiler attestation',
    );
  return {
    status: 'proved',
    manifest,
    manifestBytes: root.canonicalBytes,
    attestation,
  };
}

/** One change an approval names, with the SHA-256 of its bytes (0380). */
export interface ApprovedChange {
  readonly patch: string;
  readonly digest: string;
}

interface RecordedChange {
  readonly patchId: string;
  readonly payloadDigest: string;
}

/**
 * The recorded change behind one live release: the first of `recorded` that
 * the approval of that release names, with the bytes it was approved with.
 */
export function approvedChange<T extends RecordedChange>(
  recorded: readonly T[],
  approved: readonly ApprovedChange[],
): T | { readonly problem: string } {
  const change = recorded.find((one) =>
    approved.some(({ patch }) => patch === one.patchId),
  );
  if (!change) return { problem: 'the recorded release has a missing patch' };
  const digest = approved.find(({ patch }) => patch === change.patchId)!.digest;
  return change.payloadDigest === digest
    ? change
    : {
        problem: `patch ${change.patchId} is not the one that was approved`,
      };
}
