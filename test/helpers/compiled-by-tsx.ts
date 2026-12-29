/**
 * A compiled application for a browser spec, made by a process of its own under
 * tsx, as the Node suites make theirs. Playwright loads this file itself, so it
 * takes nothing from the packages.
 */
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** What the function of this name in `test/helpers/<file>.ts` gives. */
export const compiledByTsx = (file: string, name: string): unknown =>
  JSON.parse(
    execFileSync(
      process.execPath,
      [
        '--import',
        'tsx',
        '-e',
        `process.stdout.write(JSON.stringify(require('./test/helpers/${file}.ts').${name}()));`,
      ],
      {
        cwd: fileURLToPath(new URL('../../', import.meta.url)),
        encoding: 'utf8',
        maxBuffer: 64 * 1024 * 1024,
      },
    ),
  ) as unknown;
