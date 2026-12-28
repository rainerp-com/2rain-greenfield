import { fork } from 'node:child_process';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import type { SandboxRunnerOptions } from '../../packages/customization/src/index.js';

const loader = resolve('test/helpers/older-words-loader.mjs');

/**
 * WRITTEN-AT-APPLY-1: launches the isolated worker as an older version of the
 * platform had it (`older-words-loader.mjs`). What it makes is what a company
 * has live when we reword something a change writes.
 */
export const olderWords: NonNullable<SandboxRunnerOptions['launch']> = (
  path,
  execArgv,
  environment,
) =>
  fork(path, [], {
    env: environment,
    execArgv: [
      ...execArgv,
      `--allow-fs-read=${loader}`,
      '--import',
      pathToFileURL(loader).href,
    ],
    serialization: 'advanced',
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
  });

/** The words of today, and the ones that version wrote instead. */
export const REWORDED = {
  group: { now: '"label":"Custom"', before: '"label":"Own records"' },
  page: { now: ' detail"', before: ' detail page"' },
} as const;
