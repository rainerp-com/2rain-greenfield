// Build an unprivileged staging directory from the release's pinned runtime.
// The operator installs this tree read-only at /opt/northstar/workflow-guest.
import { execFileSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = import.meta.dirname;
const src = resolve(here, '../../packages/postgres-provider/src');
const out = resolve(process.argv[2]);
mkdirSync(out); // require a fresh destination
mkdirSync(join(out, 'proc'));
writeFileSync(join(out, 'package.json'), '{"type":"module"}\n');
for (const [source, name] of [
  ['workflow-isolate-entry.ts', 'worker.mjs'],
  ['workflow-isolate-worker.ts', 'workflow-isolate-worker.js'],
]) {
  writeFileSync(
    join(out, name),
    stripTypeScriptTypes(readFileSync(join(src, source), 'utf8')),
  );
}
const seen = new Set();
function stagePackage(name, modules) {
  const path = realpathSync(join(modules, name));
  if (seen.has(path)) return;
  seen.add(path);
  const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'));
  if (pkg.version !== '0.32.0')
    throw new Error('Unexpected workflow engine version');
  cpSync(path, join(out, 'node_modules', name), {
    recursive: true,
    filter: (item) => !item.endsWith('/node_modules'),
  });
  // Frozen pnpm store layout; scoped and unscoped packages share this root.
  const dependencies = path.slice(
    0,
    path.lastIndexOf('/node_modules/') + '/node_modules'.length,
  );
  for (const dep of Object.keys(pkg.dependencies ?? {}))
    stagePackage(dep, dependencies);
}
stagePackage('quickjs-emscripten', join(src, '../node_modules'));
copyFileSync(process.execPath, join(out, 'node'));
const libs = execFileSync('ldd', [process.execPath], { encoding: 'utf8' });
const loader = libs.match(/^\s*(\/\S*ld-linux\S+)\s+\(/m)?.[1];
if (!loader)
  throw new Error('The workflow guest requires a Linux glibc runtime');
copyFileSync(loader, join(out, 'loader'));
for (const [, lib] of libs.matchAll(/=>\s+(\/\S+)\s+\(/g)) {
  const dest = join(out, lib);
  mkdirSync(dirname(dest), { recursive: true });
  copyFileSync(lib, dest);
}
execFileSync('cc', [
  '-Wall',
  '-Wextra',
  '-Werror',
  '-shared',
  '-fPIC',
  '-o',
  join(out, 'guard.so'),
  fileURLToPath(new URL('guard.c', import.meta.url)),
]);
