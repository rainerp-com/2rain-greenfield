/**
 * GENERAL-BLOCK-1 (owner, 2026-12-26): "this must be a general block that just
 * gets added". Shared code reads a form's, list's or record's own definition;
 * it never names one document type or field. This check compares the files a
 * branch changes with the same files at its base, and refuses a document or
 * field name that is spelled more often than before.
 *
 * It has no list to keep: what is there already stays, code may move between
 * files, and build mode does not relax it. Migrations are left out, because
 * replacing a function writes its old names again.
 *
 * Usage: node --import tsx packages/dev-tooling/src/new-document-names.ts [base]
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

import { documentNameCounter } from './module-press-law.js';

export interface ChangedSource {
  readonly path: string;
  /** Null where the branch adds the file. */
  readonly before: string | null;
  /** Null where the branch removes the file. */
  readonly after: string | null;
}

/** One sentence per name that is spelled more often than at the base. */
export function newDocumentNames(
  count: ReturnType<typeof documentNameCounter>,
  changed: readonly ChangedSource[],
): string[] {
  const rise = new Map<string, { by: number; files: string[] }>();
  for (const { path, before, after } of changed) {
    const was = before === null ? new Map() : count(path, before);
    const is = after === null ? new Map() : count(path, after);
    for (const key of new Set([...was.keys(), ...is.keys()])) {
      const by = Number(is.get(key) ?? 0) - Number(was.get(key) ?? 0);
      const row = rise.get(key) ?? { by: 0, files: [] };
      row.by += by;
      if (by > 0) row.files.push(path);
      rise.set(key, row);
    }
  }
  return [...rise]
    .filter(([, { by }]) => by > 0)
    .map(
      ([key, { by, files }]) =>
        `${key.replace(/^name:/u, 'document or part ').replace(/^field:/u, 'field ')} is named ${String(by)} more time(s): ${files.join(', ')}`,
    )
    .sort();
}

const git = (...args: string[]) =>
  execFileSync('git', args, {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
  });

function changedSince(base: string): ChangedSource[] {
  const paths = new Set(
    [
      ...git('diff', '--name-only', '--no-renames', base).split('\n'),
      ...git('ls-files', '--others', '--exclude-standard').split('\n'),
    ].filter((path) =>
      /^(?:apps|packages)\/[^/]+\/src\/.*\.(?:[cm]?[jt]sx?)$/u.test(path),
    ),
  );
  const atBase = new Set(
    git('ls-tree', '-r', '--name-only', base, 'apps', 'packages').split('\n'),
  );
  return [...paths].sort().map((path) => ({
    path,
    before: atBase.has(path) ? git('show', `${base}:${path}`) : null,
    after: existsSync(path) ? readFileSync(path, 'utf8') : null,
  }));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const base =
    process.argv[2] ?? git('merge-base', 'origin/main', 'HEAD').trim();
  const changed = changedSince(base);
  const found = newDocumentNames(documentNameCounter(process.cwd()), changed);
  for (const line of found) console.error(`GENERAL BLOCK: ${line}`);
  if (found.length > 0) {
    console.error(
      "Shared code may not name one document type or field: read the definition, so a form or record a customer makes works too (AGENTS.md section 2). A word that is truly another system's own goes in externalNames of test/architecture/first-party-names.policy.json, with its reason.",
    );
    process.exitCode = 1;
  } else
    console.log(
      `general block: ${String(changed.length)} changed source file(s) name no new document type or field`,
    );
}
