import { spawnSync } from 'node:child_process';

/**
 * CI-CHECKOUT-1: a CI job checks out one commit. A test that reads an older one
 * asks here first, so a job without it says what to do, not a git error.
 */
export function requireCommit(revision: string, cwd = process.cwd()): void {
  const found = spawnSync('git', ['cat-file', '-e', `${revision}^{commit}`], {
    cwd,
  });
  if (found.status !== 0)
    throw new Error(
      `This test reads commit ${revision}, which this checkout does not hold: write the full commit as one quoted 40-character text in a file the test imports, so that CI fetches it (test/helpers/older-commits.ts), or here run "git fetch --depth=1 origin ${revision}".`,
    );
}
