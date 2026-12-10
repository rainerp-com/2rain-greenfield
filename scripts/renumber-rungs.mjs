#!/usr/bin/env node
// BUILD-MODE-2 (B2): a packet never has to know which reader rung it gets.
//
// Run by the integrator on the packet branch AFTER `git merge <base>` into it:
//
//   node scripts/renumber-rungs.mjs [--base origin/main] [--check]
//
// A rung constant is `export const NAME_READER|NAME_FLOOR = <int>;` in
// packages/canonical-model/src (tests excluded). Its family comes from its name
// (FAMILY_SUFFIXES; FAMILY_EXCEPTIONS for the base names that break it). A
// family's top on <base> is its highest constant, and for surface also the
// runtime's literal surface maximum. New constants (names not on <base>) whose
// values collide with or sit at or below that top move, in their current order,
// to top + 1, + 2, ...; constants sharing a value keep sharing it. The exact
// declaration line is rewritten in every text file (expected-red `original`s
// included). The runtime's literal surface maximum moves only when the packet
// commits themselves (tip vs its merge base with <base>; `--branch`, default:
// the pre-merge tip found from the merge) set it to one of its moved rungs, and
// never down, and never over a <base> rung above <base>'s own literal: a merge never grants the runtime a rung the packet did
// not claim to read. Rung lines that still carry an old number in changed
// files are listed, never rewritten.
//
// HOT-FILES-1: main's runtime reads each family's maximum from
// packages/canonical-model/src/reader-rungs.ts (the highest registered rung),
// so on main RUNTIME_FILE carries no surface literal and the literal branch
// below is inert; a moved rung is followed there by reference.
//
// Why not one shared pre-tenant rung (B1): production code identifies a feature
// by its rung's exact value (release-repository.ts `operationFloor !== ...`,
// board-admission.ts `floor === BOARD_READER`, billing-quote.ts), so a shared
// rung would let a reader serve a release whose feature it cannot read.
//
// REFUSES (exit 3, nothing written) when any `*_READER`/`*_FLOOR` declaration
// cannot be parsed exactly (fail closed, names file:line), when the merge of
// <base> cannot be found, when a rung on <base> is missing or has a
// changed value, when a name is declared twice, or when a new name does not
// give its family. A legacy surface rung may qualify its name in place by
// keeping the old export as a reference to the same numeric declaration.
// Other references (`= OTHER_READER;`) are never touched. Idempotent. Exit 1 under --check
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
  git,
  readText,
  RenumberRefusal,
  rewriteExact,
  runCli,
  textFiles,
} from './renumber-shared.mjs';

export const RUNG_DIRECTORY = 'packages/canonical-model/src';
export const RUNTIME_FILE = 'packages/runtime/src/request-runtime-view.ts';
const RUNG_REGISTRY = `${RUNG_DIRECTORY}/reader-rungs.ts`;
export const FAMILY_SUFFIXES = Object.freeze([
  ['_MODEL_READER', 'model'],
  ['_OPERATION_READER', 'operation'],
  ['_QUERY_READER', 'query'],
  ['_AGENT_READER', 'agent'],
  ['_SURFACE_FLOOR', 'surface'],
  ['_SURFACE_READER', 'surface'],
]);
/** Names on main whose suffix does not give their family. Never grows. */
export const FAMILY_EXCEPTIONS = Object.freeze({
  BOOKING_FULFILMENT_READER: 'operation',
  // HOT-FILES-1: on a base, a suffix-less name was read as surface, so the
  // operation top stopped at 14 and a new operation rung 15 would not move.
  // test/unit/reader-rung-registry.test.ts now refuses any name whose family
  // here differs from its family in reader-rungs.ts.
  OPEN_ITEM_POSTING_READER: 'operation',
});
const DECLARATION =
  /^export const ([A-Z][A-Z0-9_]*_(?:READER|FLOOR)) = (\d+);$/gmu;
// Anything that declares a name ending _READER or _FLOOR. The strict pattern
// must account for every one of these, or the scan refuses (fail closed).
const LOOSE_DECLARATION =
  /^\s*(?:export\s+)?(?:declare\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*(?:_READER|_FLOOR))\b/u;
const REFERENCE_DECLARATION =
  /^export const [A-Z][A-Z0-9_]*_(?:READER|FLOOR) = [A-Z][A-Z0-9_]*;$/u;
// An object/array/frozen-record constant that merely has a rung-like name.
const STRUCTURE_DECLARATION =
  /^(?:export )?const [A-Za-z_$][\w$]*(?::[^=]+)? = (?:Object\.freeze\(|[{[])/u;
const STRICT_LINE =
  /^export const ([A-Z][A-Z0-9_]*_(?:READER|FLOOR)) = (\d+);$/u;
const SURFACE_MAXIMUM =
  /(\[REQUEST_RUNTIME_PROJECTION_FAMILIES\.surface\]: \{[^}]*?maximumSupportedVersion: )(\d+)(,)/u;
const SURFACE_REGISTRY_TABLE =
  /^export const SURFACE_READER_RUNGS = rungTable\(\{\n((?:[ \t]+[A-Z][A-Z0-9_]*,\n)*)\}\);$/mu;

const declaration = (name, value) => `export const ${name} = ${String(value)};`;

const OPENERS = { '(': ')', '[': ']', '{': '}' };
const CLOSERS = new Set(Object.values(OPENERS));
// Digits that are a number literal, not part of an identifier or a member name.
const INTEGER_LITERAL = /(?<![A-Za-z0-9_$.])\d+/u;

/** The code of one line with strings and comments blanked (block comments span lines via `state`). */
function codeOf(line, state) {
  let out = '';
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (state.block) {
      if (char === '*' && line[index + 1] === '/') {
        state.block = false;
        index += 1;
      }
    } else if (state.quote) {
      if (char === '\\') index += 1;
      else if (char === state.quote) state.quote = undefined;
    } else if (char === '/' && line[index + 1] === '/') {
      break;
    } else if (char === '/' && line[index + 1] === '*') {
      state.block = true;
      index += 1;
    } else if (char === "'" || char === '"' || char === '`') {
      state.quote = char;
    } else {
      out += char;
    }
  }
  if (state.quote !== undefined && state.quote !== '`') state.quote = undefined;
  return out;
}

/**
 * A `_READER`/`_FLOOR` structure (object, array, Object.freeze(...)) is read
 * through its closing line. Returns the index of its last line. Refuses any
 * integer literal inside it: a member must be a named rung constant, and the
 * integrator handles a literal rung in a table by hand.
 */
function scanStructure(file, lines, start) {
  const state = { block: false, quote: undefined };
  let depth = 0;
  let opened = false;
  for (let index = start; index < lines.length; index += 1) {
    let code = codeOf(lines[index], state);
    if (index === start) code = code.slice(code.indexOf('=') + 1);
    if (INTEGER_LITERAL.test(code)) {
      throw new RenumberRefusal(
        `${file}:${String(index + 1)} puts an integer literal inside a reader/floor structure, which the scan cannot renumber; name each rung as its own \`export const NAME_READER = <integer>;\` and reference it here, and renumber this one by hand: ${lines[index].trim().slice(0, 100)}`,
      );
    }
    for (const char of code) {
      if (Object.hasOwn(OPENERS, char)) {
        depth += 1;
        opened = true;
      } else if (CLOSERS.has(char)) depth -= 1;
    }
    if (opened && depth <= 0) return index;
  }
  throw new RenumberRefusal(
    `${file}:${String(start + 1)} opens a reader/floor structure that never closes`,
  );
}

function scan(files, read) {
  const rungs = new Map();
  for (const file of files) {
    const text = read(file);
    const lines = text.split('\n');
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      if (!LOOSE_DECLARATION.test(line)) continue;
      if (STRICT_LINE.test(line) || REFERENCE_DECLARATION.test(line)) continue;
      if (STRUCTURE_DECLARATION.test(line)) {
        index = scanStructure(file, lines, index);
        continue;
      }
      throw new RenumberRefusal(
        `${file}:${String(index + 1)} declares a rung the scan cannot parse exactly (\`export const NAME_READER|NAME_FLOOR = <integer>;\` on one line, no comment, type or \`as const\`, or a reference \`= OTHER_READER;\`): ${line.trim().slice(0, 100)}`,
      );
    }
    for (const match of text.matchAll(DECLARATION)) {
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
  // A plain _READER/_FLOOR can use the historical surface convention when
  // the base registry already assigns it to that family. Fresh declarations
  // without a family still require an unambiguous surface number.
  if (base === undefined) return 'surface';
  if (base.registeredSurfaceRungs?.has(name)) return 'surface';
  const others = Math.max(
    0,
    ...['model', 'operation', 'query', 'agent'].map(
      (family) => base.top.get(family) ?? 0,
    ),
  );
  if (value > others && value >= base.surfaceMinimum) return 'surface';
  throw new RenumberRefusal(
    `${name} = ${String(value)} does not name its family; end it in one of ${FAMILY_SUFFIXES.map(([suffix]) => suffix).join(', ')}`,
  );
}

function baseLadder(root, base) {
  const files = baseFiles(root, base, RUNG_DIRECTORY).filter(rungSource);
  const rungs = scan(files, (file) => baseFile(root, base, file));
  const registry = files.includes(RUNG_REGISTRY)
    ? baseFile(root, base, RUNG_REGISTRY)
    : '';
  const surfaceTable = SURFACE_REGISTRY_TABLE.exec(registry)?.[1];
  const registeredSurfaceRungs = new Set(
    surfaceTable?.match(/[A-Z][A-Z0-9_]*/gu) ?? [],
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
  return { literal, rungs, registeredSurfaceRungs, surfaceMinimum, top };
}

/** A legacy surface name may gain its suffix without spending a new rung. */
function qualifiedSurfaceName(root, ladder, working, name, file, value) {
  if (
    familyOf(name, value) !== 'surface' ||
    /_SURFACE_(?:READER|FLOOR)$/u.test(name)
  )
    return undefined;

  const qualified = name.replace(/_(READER|FLOOR)$/u, '_SURFACE_$1');
  const target = working.get(qualified);
  if (ladder.rungs.has(qualified) || target?.file !== file) return undefined;

  const declarations = new Set([
    `export const ${name} = ${qualified};`,
    declaration(qualified, target.value),
  ]);
  const state = {};
  for (const line of readText(root, file).split('\n')) {
    if (codeOf(line, state) === line) declarations.delete(line);
    if (declarations.size === 0) return qualified;
  }
  return undefined;
}

/** Pure plan. Throws RenumberRefusal; writes nothing. */
export function planRungRenumber({ root, base }) {
  const ladder = baseLadder(root, base);
  const working = scan(workingFiles(root), (file) => readText(root, file));
  for (const [name, { file, value }] of [...ladder.rungs]) {
    const inherited = working.has(name)
      ? name
      : qualifiedSurfaceName(root, ladder, working, name, file, value);
    if (inherited === undefined) {
      throw new RenumberRefusal(
        `${name} (${file}) is on ${base} but not in this tree: merge ${base} first, and never remove a rung that reached it`,
      );
    }
    const now = working.get(inherited);
    if (now.value !== value) {
      throw new RenumberRefusal(
        `${name} is ${String(value)} on ${base} and ${String(now.value)} here: a rung that reached ${base} is never renumbered`,
      );
    }
    if (inherited !== name) {
      ladder.rungs.delete(name);
      ladder.rungs.set(inherited, { file, value });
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
  const surface = mappings.get('surface');
  if (surface && ladder.literal !== undefined) {
    for (const [name, { file, value }] of ladder.rungs) {
      if (familyOf(name, value) === 'surface' && value > ladder.literal) {
        throw new RenumberRefusal(
          `${name} = ${String(value)} (${file}) is on ${base} above the runtime's surface maximum ${String(ladder.literal)}: raising the maximum for this packet would make the runtime serve a rung no reader reads; fix ${base} first: on ${base} either raise the runtime's surface maximum in ${RUNTIME_FILE} to ${String(value)} (if its readers ship) or lower ${name}, then merge ${base} again; or renumber this packet by hand`,
        );
      }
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
  if (!owed) {
    const top = Math.max(
      0,
      ...[...plan.working]
        .filter(
          ([name, rung]) =>
            !plan.ladder.rungs.has(name) &&
            familyOf(name, rung.value, plan.ladder) === 'surface',
        )
        .map(([, rung]) => rung.value),
    );
    const current = surfaceMaximum(readText(root, RUNTIME_FILE));
    if (branch !== undefined && current !== undefined && current < top) {
      lines.push(
        `check by hand: the runtime's surface maximum is ${String(current)}, below this packet's surface rung ${String(top)}; the literal was not raised`,
      );
    }
  }
  if (!owed) return { lines, owed, plan };

  // Plan everything that can refuse BEFORE the first write.
  const surface = plan.mappings.get('surface');
  const runtime = readText(root, RUNTIME_FILE);
  const literal = surfaceMaximum(runtime);
  let claimed;
  if (surface && literal !== undefined) {
    const tip = branch ?? branchTip(root, base);
    const readAt = (ref) => {
      try {
        return surfaceMaximum(baseFile(root, ref, RUNTIME_FILE));
      } catch {
        return undefined;
      }
    };
    // Claimed = the packet's own commits changed the literal (the tip differs
    // from its merge base with <base>), to one of its moved rungs.
    const tipLiteral = readAt(tip);
    const mergeBase = git(root, 'merge-base', tip, base).trim();
    claimed =
      tipLiteral !== undefined && tipLiteral !== readAt(mergeBase)
        ? tipLiteral
        : undefined;
  }
  if (check) return { lines, owed, plan };

  const replacements = new Map(
    plan.moves.map((move) => [
      declaration(move.name, move.value),
      declaration(move.name, move.to),
    ]),
  );
  const notes = [];
  const written = rewriteExact(
    root,
    textFiles(root),
    replacements,
    undefined,
    plan.moves,
    notes,
  );
  lines.push(...notes);
  if (surface && literal !== undefined) {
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
        `check by hand: the runtime's surface maximum is ${String(literal)}, below the new top ${String(Math.max(...surface.values()))}; the packet tip ${claimed === undefined ? 'did not claim a moved rung' : `read ${String(claimed)}, not a moved rung`}, so it was left`,
      );
    }
  }
  for (const family of plan.mappings.keys()) {
    if (family !== 'surface') {
      lines.push(
        `check by hand: the moved ${family} rung must be listed in packages/canonical-model/src/reader-rungs.ts (test/unit/reader-rung-registry.test.ts refuses it otherwise), whose highest rung is the runtime's ${family} maximum`,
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
