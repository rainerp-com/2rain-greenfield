/**
 * BOOKS-PARTS-1: the application a test runs on is that of a company that keeps
 * its books here: the shipped one, with every part added to the company's page by
 * the ordinary change (`books-design.ts`). A new company has none of them, and
 * most tests of the database are about companies that do.
 *
 * The suite runner loads this before a test file (`run-postgres-suite.ts`), and
 * `postgres.ts` does for a file run by hand. Reads of the release folder answer
 * from a copy, which is made once for what the tree is now. A test about the
 * shipped application imports `use-shipped-design.ts` FIRST; one on the frozen
 * design keeps `use-orders-design.ts`, which wins.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = process.env.NORTH_STAR_TEST_ROOT ?? process.cwd();
const release = resolve(root, 'apps/web/release');
const self = resolve(root, 'test/helpers/use-books-design.ts');
const REDIRECTED = /^(?:app\.authored\.json|app\.compiled(?:\/.*)?)$/u;
const MARK = Symbol.for('north-star.test.books-design');
const marked = globalThis as unknown as Record<symbol, unknown>;

/** What the copy is made of: the release and the programs that make it. */
function whatIsHere(): string {
  const hash = createHash('sha256');
  const walk = (folder: string): void => {
    for (const entry of fs
      .readdirSync(folder, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = resolve(folder, entry.name);
      if (entry.isDirectory()) walk(path);
      else hash.update(path).update(fs.readFileSync(path));
    }
  };
  for (const folder of [
    'apps/web/release/app.compiled',
    'packages/canonical-model/src',
    'packages/compiler/src',
    'packages/customization/src',
  ])
    walk(resolve(root, folder));
  hash.update(fs.readFileSync(resolve(release, 'app.authored.json')));
  hash.update(fs.readFileSync(resolve(root, 'test/helpers/books-design.ts')));
  return hash.digest('hex').slice(0, 32);
}

function copyOf(): string {
  const folder = resolve(tmpdir(), `north-star-books-design-${whatIsHere()}`);
  if (fs.existsSync(folder)) return folder;
  // Made aside and moved, so that two runs at once never read a half of it.
  const aside = `${folder}.${String(process.pid)}`;
  const made = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'test/helpers/books-design-make.ts', aside],
    { cwd: root, encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '' } },
  );
  if (made.status !== 0) throw new Error(made.stderr);
  try {
    fs.renameSync(aside, folder);
  } catch (error) {
    if (!fs.existsSync(folder)) throw error;
    fs.rmSync(aside, { recursive: true });
  }
  return folder;
}

const orders = () =>
  marked[Symbol.for('north-star.test.orders-design')] === true;
if (marked[MARK] === undefined && !orders() && fs.existsSync(self)) {
  marked[MARK] = true;
  const folder =
    process.env.NORTH_STAR_TEST_BOOKS_DESIGN ??
    (process.env.NORTH_STAR_TEST_BOOKS_DESIGN = copyOf());
  process.env.NORTH_STAR_TEST_ROOT = root;
  const redirected = (path: unknown): unknown => {
    if (
      marked[MARK] !== true ||
      (typeof path !== 'string' && !(path instanceof URL))
    )
      return path;
    const full = resolve(path instanceof URL ? fileURLToPath(path) : path);
    if (!full.startsWith(`${release}/`)) return path;
    const local = full.slice(release.length + 1);
    return REDIRECTED.test(local) ? resolve(folder, local) : path;
  };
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
  // And in the processes a test starts.
  const again = `--import=${pathToFileURL(self).href}`;
  const loader = pathToFileURL(
    createRequire(resolve(root, 'package.json')).resolve('tsx'),
  ).href;
  if (!process.env.NODE_OPTIONS?.includes(again))
    process.env.NODE_OPTIONS =
      `${process.env.NODE_OPTIONS ?? ''} --import=${loader} ${again}`.trim();
}
