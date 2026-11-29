#!/usr/bin/env node
// BUILD-MODE-2 (B2): a packet never has to know which reader rung it gets.
//
// Run by the integrator on the packet branch AFTER `git merge <base>` into it:
//
//   node scripts/renumber-rungs.mjs [--base origin/main] [--check]
//
// A rung constant is `export const NAME_READER|NAME_FLOOR = <int>;` in
// packages/canonical-model/src (tests excluded). Its family comes from its name
// (FAMILY_SUFFIXES; FAMILY_EXCEPTIONS for the one base name that breaks it). A
// family's top on <base> is its highest constant, and for surface also the
// runtime's literal surface maximum. New constants (names not on <base>) whose
// values collide with or sit at or below that top move, in their current order,
// to top + 1, + 2, ...; constants sharing a value keep sharing it. The exact
// declaration line is rewritten in every text file (expected-red `original`s
// included). The runtime's literal surface maximum moves only when the packet
// tip itself (`--branch`, default: the pre-merge tip) set it to one of its moved
// rungs, and never down: a merge never grants the runtime a rung the packet did
// not claim to read. Rung lines that still carry an old number in changed
// files are listed, never rewritten.
//
// Why not one shared pre-tenant rung (B1): production code identifies a feature
// by its rung's exact value (release-repository.ts `operationFloor !== ...`,
// board-admission.ts `floor === BOARD_READER`, billing-quote.ts), so a shared
// rung would let a reader serve a release whose feature it cannot read.
//
// REFUSES (exit 3, nothing written) when a rung on <base> is missing or has a
// changed value, when a name is declared twice, or when a new name does not
// give its family. Reuse of a base rung is written as a reference
// (`= OTHER_READER;`), which is never touched. Idempotent. Exit 1 under --check
// when a renumber is owed; exit 2 in strict mode, before any read.
import { readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import {
  baseFile,
  baseFiles,
  branchTip,
  changedFiles,
  readText,
  RenumberRefusal,
  rewriteExact,
  runCli,
  textFiles,
} from './renumber-shared.mjs';

export const RUNG_DIRECTORY = 'packages/canonical-model/src';
export const RUNTIME_FILE = 'packages/runtime/src/request-runtime-view.ts';
export const FAMILY_SUFFIXES = Object.freeze([
  ['_OPERATION_READER', 'operation'],
  ['_QUERY_READER', 'query'],
  ['_AGENT_READER', 'agent'],
  ['_SURFACE_FLOOR', 'surface'],
  ['_SURFACE_READER', 'surface'],
]);
/** Names on main whose suffix does not give their family. Never grows. */
export const FAMILY_EXCEPTIONS = Object.freeze({
  BOOKING_FULFILMENT_READER: 'operation',
});
const DECLARATION =
  /^export const ([A-Z][A-Z0-9_]*_(?:READER|FLOOR)) = (\d+);$/gmu;
const SURFACE_MAXIMUM =
  /(\[REQUEST_RUNTIME_PROJECTION_FAMILIES\.surface\]: \{[^}]*?maximumSupportedVersion: )(\d+)(,)/u;

const declaration = (name, value) => `export const ${name} = ${String(value)};`;

function scan(files, read) {
  const rungs = new Map();
  for (const file of files) {
    for (const match of read(file).matchAll(DECLARATION)) {
      if (rungs.has(match[1])) {
        throw new RenumberRefusal(
          `${match[1]} is declared twice (${rungs.get(match[1]).file}, ${file})`,
        );
      }
      rungs.set(match[1], { file, value: Number(match[2]) });
    }
  }
  return rungs;
}

const rungSource = (name) =>
  name.startsWith(`${RUNG_DIRECTORY}/`) &&
  name.endsWith('.ts') &&
  !name.endsWith('.test.ts');

function workingFiles(root, directory = RUNG_DIRECTORY) {
  return readdirSync(join(root, directory), { withFileTypes: true }).flatMap(
    (entry) => {
      const path = `${directory}/${entry.name}`;
      if (entry.isDirectory()) return workingFiles(root, path);
      return entry.isFile() && rungSource(path) ? [path] : [];
    },
  );
}

function surfaceMaximum(text) {
  const match = text === undefined ? null : SURFACE_MAXIMUM.exec(text);
  return match ? Number(match[2]) : undefined;
}

export function familyOf(name, value, base) {
  if (Object.hasOwn(FAMILY_EXCEPTIONS, name)) return FAMILY_EXCEPTIONS[name];
  for (const [suffix, family] of FAMILY_SUFFIXES) {
    if (name.endsWith(suffix)) return family;
  }
  // A plain _READER/_FLOOR: surface by the historical convention, but only
  // when its value can only be a surface rung; otherwise name the family.
  if (base === undefined) return 'surface';
  const others = Math.max(
    0,
    ...['operation', 'query', 'agent'].map(
      (family) => base.top.get(family) ?? 0,
    ),
  );
  if (value > others && value >= base.surfaceMinimum) return 'surface';
  throw new RenumberRefusal(
    `${name} = ${String(value)} does not name its family; end it in one of ${FAMILY_SUFFIXES.map(([suffix]) => suffix).join(', ')}`,
  );
}

function baseLadder(root, base) {
  const rungs = scan(
    baseFiles(root, base, RUNG_DIRECTORY).filter(rungSource),
    (file) => baseFile(root, base, file),
  );
  const top = new Map();
  let surfaceMinimum = Infinity;
  for (const [name, { value }] of rungs) {
    const family = familyOf(name, value);
    top.set(family, Math.max(top.get(family) ?? 0, value));
    if (family === 'surface') surfaceMinimum = Math.min(surfaceMinimum, value);
  }
  const literal = surfaceMaximum(baseFile(root, base, RUNTIME_FILE));
  if (literal !== undefined) {
    top.set('surface', Math.max(top.get('surface') ?? 0, literal));
  }
  return { literal, rungs, surfaceMinimum, top };
}

/** Pure plan. Throws RenumberRefusal; writes nothing. */
export function planRungRenumber({ root, base }) {
  const ladder = baseLadder(root, base);
  const working = scan(workingFiles(root), (file) => readText(root, file));
  for (const [name, { file, value }] of ladder.rungs) {
    const now = working.get(name);
    if (!now) {
      throw new RenumberRefusal(
        `${name} (${file}) is on ${base} but not in this tree: merge ${base} first, and never remove a rung that reached it`,
      );
    }
    if (now.value !== value) {
      throw new RenumberRefusal(
        `${name} is ${String(value)} on ${base} and ${String(now.value)} here: a rung that reached ${base} is never renumbered`,
      );
    }
  }
  const byFamily = new Map();
  for (const [name, rung] of working) {
    if (ladder.rungs.has(name)) continue;
    const family = familyOf(name, rung.value, ladder);
    if (!byFamily.has(family)) byFamily.set(family, []);
    byFamily.get(family).push({ name, ...rung });
  }
  const moves = [];
  const mappings = new Map();
  for (const [family, fresh] of [...byFamily].sort()) {
    const top = ladder.top.get(family) ?? 0;
    const values = [...new Set(fresh.map(({ value }) => value))].sort(
      (a, b) => a - b,
    );
    if (values[0] > top) continue;
    const mapping = new Map(
      values.map((value, index) => [value, top + 1 + index]),
    );
    mappings.set(family, mapping);
    for (const rung of fresh.sort(
      (a, b) => a.value - b.value || (a.name < b.name ? -1 : 1),
    )) {
      moves.push({ ...rung, family, to: mapping.get(rung.value) });
    }
  }
  return { ladder, mappings, moves, working };
}

export function renumberRungs({ root, base, branch, check = false }) {
  const plan = planRungRenumber({ root, base });
  const lines = [];
  const owed = plan.moves.length > 0;
  if (!owed)
    lines.push(`renumber-rungs: every new rung already follows ${base}`);
  for (const move of plan.moves) {
    lines.push(
      `${check ? 'owed' : 'moved'}: ${move.name} (${move.family}, ${move.file}) ${String(move.value)} -> ${String(move.to)}`,
    );
  }
  if (check || !owed) return { lines, owed, plan };

  const replacements = new Map(
    plan.moves.map((move) => [
      declaration(move.name, move.value),
      declaration(move.name, move.to),
    ]),
  );
  const written = rewriteExact(root, textFiles(root), replacements);
  const surface = plan.mappings.get('surface');
  const runtime = readText(root, RUNTIME_FILE);
  const literal = surfaceMaximum(runtime);
  if (surface && literal !== undefined) {
    const tip = branch ?? branchTip(root);
    let claimed;
    try {
      claimed = surfaceMaximum(baseFile(root, tip, RUNTIME_FILE));
    } catch {
      claimed = undefined;
    }
    const target = surface.has(claimed) ? surface.get(claimed) : undefined;
    if (target !== undefined && target > literal) {
      writeFileSync(
        join(root, RUNTIME_FILE),
        runtime.replace(SURFACE_MAXIMUM, `$1${String(target)}$3`),
      );
      written.push(RUNTIME_FILE);
      lines.push(
        `moved: the runtime's surface maximum ${String(literal)} -> ${String(target)} (the packet tip read ${String(claimed)})`,
      );
    } else if (literal < Math.max(...surface.values())) {
      lines.push(
        `check by hand: the runtime's surface maximum is ${String(literal)}, below the new top ${String(Math.max(...surface.values()))}; the packet tip did not claim a moved rung, so it was left`,
      );
    }
  }
  for (const family of plan.mappings.keys()) {
    if (family !== 'surface') {
      lines.push(
        `check by hand: the runtime's ${family} maximum in ${RUNTIME_FILE} must name the highest ${family} rung this binary reads`,
      );
    }
  }
  for (const name of [...new Set(written)]) lines.push(`rewrote ${name}`);

  const old = [...new Set(plan.moves.map(({ value }) => value))];
  const number = new RegExp(
    `(?<![0-9A-Za-z.])(${old.join('|')})(?![0-9A-Za-z])`,
    'u',
  );
  const context =
    /rung|reader|floor|minimumVersion|maximumSupportedVersion|^\s*\/\/\s*\d+\s/iu;
  for (const name of changedFiles(root, base)) {
    const text = readText(root, name);
    if (text === undefined) continue;
    text.split('\n').forEach((line, index) => {
      if (
        number.test(line) &&
        context.test(line) &&
        !/^export const /u.test(line)
      ) {
        lines.push(
          `check by hand: ${name}:${String(index + 1)} may name an old rung: ${line.trim().slice(0, 120)}`,
        );
      }
    });
  }
  lines.push(
    'then re-derive compiled releases and coverage decisions from the merged inputs (git-workflow, Integration step 5)',
  );
  if (planRungRenumber({ root, base }).moves.length !== 0) {
    throw new Error('renumber-rungs: not idempotent after apply');
  }
  return { lines, owed, plan };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = runCli(
    'renumber-rungs',
    process.argv.slice(2),
    (options) => renumberRungs(options),
  );
}
