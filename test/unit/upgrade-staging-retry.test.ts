import assert from 'node:assert/strict';
import test from 'node:test';
import {
  comparePackageVersions,
  upgradeStagingRetryDelay,
} from '../../packages/postgres-provider/src/customization-service.js';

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
