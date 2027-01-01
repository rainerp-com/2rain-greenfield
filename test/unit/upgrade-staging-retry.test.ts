import assert from 'node:assert/strict';
import test from 'node:test';
import {
  comparePackageVersions,
  staffReviewNotReproducible,
  upgradeStagingRetryDelay,
} from '../../packages/postgres-provider/src/customization-service.js';
import {
  nothingAdded,
  reviewedText,
} from '../../packages/postgres-provider/src/reviewed-text.js';
import { ReleaseVerificationIntegrityError } from '../../packages/postgres-provider/src/release-verification-service.js';
import {
  reuseReportText,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';

// STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M1): a staging refused before
// it prepared anything is tried again by itself, 30 s after the first refusal
// and twice as long after each next one, never more than 30 minutes apart;
// one that prepared storage waits 30 minutes.
test('a refused upgrade staging is retried with a growing wait of at most 30 minutes', () => {
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 7, 20].map((tries) =>
      upgradeStagingRetryDelay(tries, false),
    ),
    [30_000, 60_000, 120_000, 240_000, 480_000, 960_000, 1_800_000, 1_800_000],
  );
  assert.equal(upgradeStagingRetryDelay(1, true), 1_800_000);
  assert.equal(upgradeStagingRetryDelay(9, true), 1_800_000);
});

// M2: older or newer is the platform package version, segment by segment.
test('platform package versions compare numerically by segment', () => {
  assert.equal(comparePackageVersions('1.0.0', '1.0.1'), -1);
  assert.equal(comparePackageVersions('1.10.0', '1.9.9'), 1);
  assert.equal(comparePackageVersions('2.0', '2.0.0'), 0);
  assert.equal(comparePackageVersions('1.0.0', '1.0.0'), 0);
  assert.equal(comparePackageVersions('0.9.12', '1.0.0'), -1);
  // STAFF-APPROVAL-MERGE-1 review L3: a pre-release is older than its
  // release; build metadata does not order.
  assert.equal(comparePackageVersions('1.0.0-rc1', '1.0.0'), -1);
  assert.equal(comparePackageVersions('1.0.0', '1.0.0-rc1'), 1);
  assert.equal(comparePackageVersions('1.0.0-rc1', '1.0.0-rc2'), -1);
  assert.equal(comparePackageVersions('1.0.0+build7', '1.0.0'), 0);
  assert.equal(comparePackageVersions('1.0.1-rc1', '1.0.0'), 1);
});

// BATCH-248A (STAFF-APPROVAL-MERGE-1 r2, BATCH-247A port 4): a change set's
// stored sharing report is bound into the reviewed text by the one function that
// the approval, the review page, the staff worker and the verifier all call.
test('a stored sharing report is part of the reviewed text; a change without one is left as it is', () => {
  const said = (change?: CustomizationPatch) =>
    reviewedText('Diff', {
      ...nothingAdded,
      change: change ? { now: change, drafted: change } : null,
    });
  const report = [
    { incoming: 'Invoice', label: 'Invoice', kind: 'reuse', parts: [] },
  ] as unknown as NonNullable<
    Extract<CustomizationPatch, { kind: 'changeSet' }>['reuseReport']
  >;
  const sharing = {
    kind: 'changeSet',
    patches: [],
    reuseReport: report,
  } as unknown as CustomizationPatch;
  const bound = said(sharing);
  assert.equal(bound.renderedText, 'Diff\n\n' + reuseReportText(report));
  assert.notEqual(bound.renderedDigest, said().renderedDigest);
  const plain = {
    kind: 'changeSet',
    patches: [],
  } as unknown as CustomizationPatch;
  assert.deepEqual(said(plain), said());
  assert.equal(said().renderedText, 'Diff');
});

// BATCH-248A (PUBLISH-RETRY-1 port 4, on PUBLISH-SPEED-3-CLEANUP's codes): a
// leftover probe record is not "not reproducible"; evidence that does not
// reproduce, and any other verification integrity error, still is.
test('leftover probe records keep their own refusal; other verification integrity errors are not reproducible', () => {
  const integrity = (code: string) =>
    new ReleaseVerificationIntegrityError(code, code);
  assert.equal(
    staffReviewNotReproducible(
      integrity('VERIFICATION_EVIDENCE_NOT_REPRODUCED'),
    ),
    true,
  );
  assert.equal(
    staffReviewNotReproducible(integrity('VERIFICATION_OPERATION_FAILED')),
    true,
  );
  for (const code of [
    'VERIFICATION_PROBE_RECORDS_LEFT_LIVE',
    'VERIFICATION_PROBE_RECORD_UNREADABLE',
  ])
    assert.equal(
      staffReviewNotReproducible(integrity(code)),
      false,
      'a leftover probe record was reported as not reproducible: ' + code,
    );
  assert.equal(staffReviewNotReproducible(new Error('other')), false);
});
