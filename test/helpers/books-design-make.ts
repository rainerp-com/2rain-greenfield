/** Writes the release of `books-design.ts` into a folder: authored and compiled.
 * `use-books-design.ts` starts it once for what the tree is now. */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { withAllParts } from './books-design.js';

const folder = process.argv[2]!;
const release = resolve('apps/web/release');
mkdirSync(folder, { recursive: true });
cpSync(resolve(release, 'app.compiled'), resolve(folder, 'app.compiled'), {
  recursive: true,
});
for (const beside of [
  'unbound-permission-acknowledgement.json',
  'current-policy-bindings.json',
])
  cpSync(resolve(release, beside), resolve(folder, beside));
const authored = resolve(folder, 'app.authored.json');
writeFileSync(
  authored,
  `${JSON.stringify(
    withAllParts(
      JSON.parse(
        readFileSync(resolve(release, 'app.authored.json'), 'utf8'),
      ) as Record<string, unknown>,
    ),
  )}\n`,
);
const made = spawnSync(
  process.execPath,
  ['--import', 'tsx', 'apps/web/scripts/compile-app-release.ts'],
  {
    env: {
      ...process.env,
      NODE_OPTIONS: '',
      NORTH_STAR_APP_AUTHORED_PATH: authored,
      NORTH_STAR_APP_COMPILED_PATH: resolve(folder, 'app.compiled'),
    },
    encoding: 'utf8',
  },
);
if (made.status !== 0)
  throw new Error(`The books design does not compile: ${made.stderr}`);
