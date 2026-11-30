import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';

test('import controls each identify one live production target', () => {
  const result = spawnSync(
    process.execPath,
    [
      'test/helpers/expected-red.mjs',
      'validate',
      '--manifest',
      'test/evidence/ONBOARDING-IMPORT-1-s1.expected-red.json',
    ],
    { encoding: 'utf8' },
  );
  assert.equal(result.status, 0, result.stderr + result.stdout);
});
