/**
 * BUILT-IN-OUT-1: a test whose FIRST import is this one runs on the design of
 * before the built-in orders, slips, invoices and bills went. That design is
 * frozen in `test/fixtures/orders-design`: it never ships and is never edited.
 * It is kept because the posting code still recognises those records, and goes
 * with the last of that code. The list of tests that use it MAY ONLY LOSE LINES:
 * `test/architecture/frozen-design-users.json`, which
 * `test/architecture/built-in-orders-exit.test.ts` holds.
 *
 * Reads of the release folder answer from the frozen one, in this process and
 * in the processes a test starts. Nothing in the application knows of this.
 */
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// A process a test starts may stand in another folder; it is told the root.
const root = process.env.NORTH_STAR_TEST_ROOT ?? process.cwd();
process.env.NORTH_STAR_TEST_ROOT = root;
const self = resolve(root, 'test/helpers/use-orders-design.ts');
const release = resolve(root, 'apps/web/release');
const frozen = resolve(root, 'test/fixtures/orders-design');
const REDIRECTED =
  /^(?:app\.authored\.json|app\.compiled(?:\/.*)?|current-policy-bindings\.json|unbound-permission-acknowledgement\.json)$/u;

/** The stored database layout of a new tenant follows the design. */
const SCHEMA = 'fresh-tenant-full-replay-schema.snapshot.json';

function redirected(path: unknown): unknown {
  if (typeof path !== 'string' && !(path instanceof URL)) return path;
  const full = resolve(path instanceof URL ? fileURLToPath(path) : path);
  if (full === resolve(root, 'test/postgres', SCHEMA))
    return resolve(frozen, SCHEMA);
  if (!full.startsWith(`${release}/`)) return path;
  const local = full.slice(release.length + 1);
  return REDIRECTED.test(local) ? resolve(frozen, local) : path;
}

if (
  !fs.existsSync(resolve(frozen, 'app.authored.json')) ||
  !fs.existsSync(self)
)
  throw new Error(`Run this test from the repository root, not ${root}`);

const MARK = Symbol.for('north-star.test.orders-design');
const marked = globalThis as unknown as Record<symbol, true | undefined>;
if (!marked[MARK]) {
  marked[MARK] = true;
  type Reader = (path: unknown, ...rest: unknown[]) => unknown;
  const wrap = (owner: object, names: readonly string[]): void => {
    const readers = owner as Record<string, Reader>;
    for (const name of names) {
      const read = readers[name]!;
      readers[name] = function (this: unknown, path, ...rest) {
        return read.call(this, redirected(path), ...rest);
      };
    }
  };
  wrap(fs, ['existsSync', 'readFileSync', 'readdirSync', 'statSync']);
  wrap(fs.promises, ['readFile', 'readdir', 'stat']);
  syncBuiltinESMExports();
  const again = `--import=${pathToFileURL(self).href}`;
  // By its full path: a test may start an older copy in another folder.
  const loader = pathToFileURL(
    createRequire(resolve(root, 'package.json')).resolve('tsx'),
  ).href;
  // Playwright reads a spec first in its runner, whose child is its own worker
  // with its own loader; only the worker starts processes for the test.
  const playwrightRunner =
    /[\\/]@?playwright[\\/]/u.test(process.argv[1] ?? '') &&
    process.env.TEST_WORKER_INDEX === undefined;
  if (!playwrightRunner && !process.env.NODE_OPTIONS?.includes(again))
    process.env.NODE_OPTIONS =
      `${process.env.NODE_OPTIONS ?? ''} --import=${loader} ${again}`.trim();
}

/** The frozen design itself, a fresh copy each time. */
export const ordersDesign = (): Record<string, unknown> =>
  JSON.parse(
    fs.readFileSync(resolve(frozen, 'app.authored.json'), 'utf8'),
  ) as Record<string, unknown>;
