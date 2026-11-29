#!/usr/bin/env node
// BUILD-MODE-2 (A): a packet never has to know which migration number it gets.
//
// Run by the integrator on the packet branch AFTER `git merge <base>` into it:
//
//   node scripts/renumber-migrations.mjs [--base origin/main] [--check]
//
// Every db/migrations/*.sql that is not on <base> is renamed, in its current
// order, to <base>'s count + 1, + 2, ... Every exact stem (`0080_slug`) in every
// tracked or new text file is rewritten in one pass (census keys, expected-red
// manifests, tests, the migration pin). Bare numbers (`0080` without its slug)
// in changed files are listed, never rewritten. The schema snapshots to
// regenerate are named.
//
// REFUSES (exit 3, nothing written) when a migration on <base> is missing,
// renamed or edited on disk, when <base>'s own stream is not contiguous, or when
// a name is not NNNN_slug.sql: a migration that reached <base> is never renamed.
// Idempotent: a second run finds nothing to do. Exit 1 under --check when a
// renumber is owed; exit 2 in strict mode (build mode off), before any read.
import { readdirSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  baseFile,
  baseFiles,
  changedFiles,
  git,
  readText,
  RenumberRefusal,
  rewriteExact,
  runCli,
  textFiles,
} from './renumber-shared.mjs';

export const MIGRATION_DIRECTORY = 'db/migrations';
export const SNAPSHOTS = Object.freeze([
  'db/schema.snapshot.json',
  'test/postgres/fresh-tenant-full-replay-schema.snapshot.json',
]);
const NAME = /^(\d{4})_([a-z0-9_]+)\.sql$/u;

const compare = (left, right) => (left < right ? -1 : left > right ? 1 : 0);
const ordinal = (index) => String(index).padStart(4, '0');
const stemOf = (name) => name.replace(/\.sql$/u, '');

/** Pure plan: what would be renamed. Throws RenumberRefusal; writes nothing. */
export function planMigrationRenumber({ root, base }) {
  const onBase = baseFiles(root, base, MIGRATION_DIRECTORY)
    .map((path) => path.slice(MIGRATION_DIRECTORY.length + 1))
    .filter((name) => name.endsWith('.sql'))
    .sort(compare);
  onBase.forEach((name, index) => {
    if (NAME.exec(name)?.[1] !== ordinal(index + 1)) {
      throw new RenumberRefusal(
        `${base}'s own migration stream is not contiguous at ${name} (expected ${ordinal(index + 1)}_*)`,
      );
    }
  });
  const onDisk = readdirSync(join(root, MIGRATION_DIRECTORY))
    .filter((name) => name.endsWith('.sql'))
    .sort(compare);
  const disk = new Set(onDisk);
  for (const name of onBase) {
    const path = `${MIGRATION_DIRECTORY}/${name}`;
    if (!disk.has(name)) {
      throw new RenumberRefusal(
        `${path} is on ${base} but not in this tree: merge ${base} first, and never rename or remove a migration that reached it`,
      );
    }
    if (readText(root, path) !== baseFile(root, base, path)) {
      throw new RenumberRefusal(
        `${path} differs from ${base}: a migration that reached ${base} is append-only`,
      );
    }
  }
  const known = new Set(onBase);
  const fresh = onDisk.filter((name) => !known.has(name));
  const baseSlugs = new Set(onBase.map((name) => NAME.exec(name)[2]));
  const renames = fresh.map((name, index) => {
    const match = NAME.exec(name);
    if (!match) {
      throw new RenumberRefusal(
        `${MIGRATION_DIRECTORY}/${name} is not named NNNN_description.sql`,
      );
    }
    if (baseSlugs.has(match[2])) {
      throw new RenumberRefusal(
        `${name} reuses the description of a migration on ${base}; give it its own`,
      );
    }
    const number = onBase.length + index + 1;
    if (number > 9999) throw new RenumberRefusal('migration numbers exhausted');
    return { from: name, to: `${ordinal(number)}_${match[2]}.sql` };
  });
  const slugs = fresh.map((name) => NAME.exec(name)[2]);
  if (new Set(slugs).size !== slugs.length) {
    throw new RenumberRefusal('two new migrations share one description');
  }
  return {
    fresh,
    renames: renames.filter(({ from, to }) => from !== to),
  };
}

/** Plan, then apply. Returns the report lines; `owed` when anything moves. */
export function renumberMigrations({ root, base, check = false }) {
  const plan = planMigrationRenumber({ root, base });
  const lines = [];
  const owed = plan.renames.length > 0;
  if (!owed) {
    lines.push(
      plan.fresh.length === 0
        ? `renumber-migrations: no new migration against ${base}`
        : `renumber-migrations: ${plan.fresh.join(', ')} already follow ${base}; nothing to rename`,
    );
  }
  for (const { from, to } of plan.renames) {
    lines.push(
      `${check ? 'owed' : 'renamed'}: ${MIGRATION_DIRECTORY}/${from} -> ${to}`,
    );
  }
  if (check || !owed) return { lines, owed, plan };

  // Every reference rewritten before any file moves, from one stem map.
  const stems = new Map(
    plan.renames.map(({ from, to }) => [stemOf(from), stemOf(to)]),
  );
  const written = rewriteExact(root, textFiles(root), stems, {
    before: '(?<![0-9A-Za-z_])',
    after: '(?![0-9a-z_])',
  });
  const tracked = new Set(
    git(root, 'ls-files', '--', `${MIGRATION_DIRECTORY}/`).split('\n'),
  );
  for (const { from, to } of plan.renames) {
    const source = `${MIGRATION_DIRECTORY}/${from}`;
    const target = `${MIGRATION_DIRECTORY}/${to}`;
    if (tracked.has(source)) git(root, 'mv', '--', source, target);
    else renameSync(join(root, source), join(root, target));
  }
  for (const name of written) lines.push(`rewrote references in ${name}`);

  const bare = new Map(
    plan.renames.map(({ from }) => [NAME.exec(from)[1], from]),
  );
  const pattern = new RegExp(
    `(?<![0-9A-Za-z])(${[...bare.keys()].join('|')})(?![0-9A-Za-z_])`,
    'u',
  );
  for (const name of changedFiles(root, base)) {
    const text = readText(root, name);
    if (text === undefined) continue;
    text.split('\n').forEach((line, index) => {
      if (pattern.test(line)) {
        lines.push(
          `check by hand: ${name}:${String(index + 1)} names a renamed number without its description: ${line.trim().slice(0, 120)}`,
        );
      }
    });
  }
  lines.push(
    `regenerate ${SNAPSHOTS.join(' and ')} from CI (AGENTS.md §5): gh workflow run evidence.yml --ref main -f mode=snapshots -f ref=<full sha>`,
  );
  if (planMigrationRenumber({ root, base }).renames.length !== 0) {
    throw new Error('renumber-migrations: not idempotent after apply');
  }
  return { lines, owed, plan };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli(
    'renumber-migrations',
    process.argv.slice(2),
    (options) => renumberMigrations(options),
  );
}
