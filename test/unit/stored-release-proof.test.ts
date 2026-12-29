/**
 * WRITTEN-AT-APPLY-1: the next change starts from the live, stored release,
 * and nothing recorded is made again to prove it. So whatever is altered in
 * what is stored is refused when it is loaded. The database side stands in
 * `test/postgres/written-at-apply.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { parseCompiledApplication } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import {
  approvedChange,
  designDigestOf,
  proveStoredRelease,
  type StoredRelease,
} from '../../packages/postgres-provider/src/stored-release-proof.js';

const { application, applications, bootstrap } = parseCompiledApplication(
  readCompiledRelease('apps/web/release/app.compiled') as unknown,
);
const company = { tenantId: 'company-a', environmentId: 'production' };
const asStored = (release: typeof application): StoredRelease => ({
  ...company,
  root: release.compiled.releaseRoot,
  attestationDigest: release.compiled.attestation.attestationDigest,
  design: release.normalizedDefinitionBytes,
  designDigest: designDigestOf(release.normalizedDefinitionBytes),
  artifacts: release.compiled.bundle.artifacts,
});
const stored = asStored(application);
const part = stored.artifacts.findIndex(
  ({ artifactKind }) => artifactKind === 'projectionChunk',
);
const altered = Buffer.from(
  Buffer.from(stored.design)
    .toString('utf8')
    .replace('"label":"Item"', '"label":"Thing"'),
);

test('a release that is what it was stored as is proved, every one of the shipped lineage too', () => {
  for (const release of applications)
    assert.equal(
      proveStoredRelease(company, asStored(release)).status,
      'proved',
    );
});

test('an altered stored release is refused, whichever part of it was altered', () => {
  assert.notDeepEqual(altered, Buffer.from(stored.design));
  // The lineage may hold one release; the empty one it began with is another.
  const other = bootstrap;
  const plants: readonly [string, Partial<StoredRelease>, RegExp][] = [
    ['the design', { design: altered }, /not the one its release/u],
    [
      'the design with its digest',
      { design: altered, designDigest: designDigestOf(altered) },
      /not the one its release/u,
    ],
    [
      'the digest beside the design',
      { designDigest: designDigestOf(altered) },
      /not the one its release/u,
    ],
    [
      'the bytes of a part',
      {
        artifacts: stored.artifacts.with(part, {
          ...stored.artifacts[part]!,
          canonicalBytes: Buffer.from('{}'),
        }),
      },
      /a stored part .* was altered/u,
    ],
    [
      'a part left out',
      { artifacts: stored.artifacts.toSpliced(part, 1) },
      /are not those of its manifest/u,
    ],
    [
      'a part of another release added',
      {
        artifacts: [
          ...stored.artifacts,
          other.compiled.bundle.artifacts.find(
            (one) =>
              !stored.artifacts.some(
                ({ contentHash }) => contentHash === one.contentHash,
              ),
          )!,
        ],
      },
      /are not those of its manifest/u,
    ],
    ['another root', { root: other.compiled.releaseRoot }, /has no manifest/u],
    [
      'the attestation',
      { attestationDigest: '0'.repeat(64) },
      /does not match its registered compiler attestation/u,
    ],
  ];
  for (const [name, change, reason] of plants) {
    const proof = proveStoredRelease(company, { ...stored, ...change });
    assert.ok(proof.status === 'altered', `${name} was altered and believed`);
    assert.match(proof.message, reason, name);
  }
});

test("another company's release is never a starting point", () => {
  for (const asked of [
    { ...company, tenantId: 'company-b' },
    { ...company, environmentId: 'staging' },
  ])
    assert.deepEqual(
      proveStoredRelease(asked, stored),
      {
        status: 'altered',
        message: 'the recorded release belongs to another company',
      },
      'a release of another company was a starting point',
    );
});

test('a recorded change is the live one only if the approval names it, with these bytes', () => {
  const change = { patchId: 'approved', payloadDigest: 'a' };
  const beside = { patchId: 'beside', payloadDigest: 'b' };
  const approval = [{ patch: 'approved', digest: 'a' }];
  assert.equal(approvedChange([beside, change], approval), change);
  assert.deepEqual(approvedChange([beside], approval), {
    problem: 'the recorded release has a missing patch',
  });
  assert.deepEqual(
    approvedChange([{ ...change, payloadDigest: 'altered' }], approval),
    { problem: 'patch approved is not the one that was approved' },
    'an altered change was taken for the approved one',
  );
});
