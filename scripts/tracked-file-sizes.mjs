// RELEASE-SIZE-1: GitHub refuses a push that contains a file over 100 MiB, and
// by then the commit exists. Fail while there is still room to split the file.
import { spawnSync } from 'node:child_process';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';

const MIB = 1024 * 1024;
export const TRACKED_FILE_LIMIT_BYTES = 25 * MIB;

/** Every tracked or about-to-be-added file with its size in the working tree. */
export function trackedFileSizes(root = process.cwd()) {
  const result = spawnSync(
    'git',
    ['ls-files', '-z', '--cached', '--others', '--exclude-standard'],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * MIB },
  );
  if (result.status !== 0) {
    throw new Error(`git ls-files failed: ${result.stderr}`);
  }
  return [...new Set(result.stdout.split('\0'))]
    .filter((path) => path !== '')
    .map((path) => ({
      path,
      // A file deleted but not yet staged has no size to judge.
      bytes: statSync(join(root, path), { throwIfNoEntry: false })?.size ?? 0,
    }));
}

/**
 * Pure: one plain sentence for each file over the limit.
 * @param {{ path: string, bytes: number }[]} files
 */
export function oversizedFileProblems(files) {
  return files
    .filter((file) => file.bytes > TRACKED_FILE_LIMIT_BYTES)
    .map(
      (file) =>
        `${file.path} is ${(file.bytes / MIB).toFixed(1)} MiB. Files in this repository stay under ${String(TRACKED_FILE_LIMIT_BYTES / MIB)} MiB, because GitHub refuses a push with a file over 100 MiB. Split it into smaller files (the compiled release does this in apps/web/scripts/compiled-release-files.ts).`,
    );
}
