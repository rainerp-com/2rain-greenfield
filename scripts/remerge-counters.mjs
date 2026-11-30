import { execFileSync } from 'node:child_process';
import { lstatSync, readFileSync, writeFileSync } from 'node:fs';
import process from 'node:process';
import { TextDecoder } from 'node:util';

import { git } from './renumber-shared.mjs';

// The three captures are the literal's fixed prefix, decimal value, and suffix.
// Context disambiguates the production census from counts in synthetic fixtures.
const counters = new Map([
  [
    'test/architecture/expected-red-live-target.test.ts',
    [/^(const CLASSIFIED = )([0-9]+)(;)$/gmu],
  ],
  [
    'test/architecture/tenant-completeness.manifest.json',
    [/^( {2}"expectedTableCount": )([0-9]+)(,)$/gmu],
  ],
  [
    'test/architecture/module-press-law.test.ts',
    [
      /^ {2}assert\.deepEqual\(result\.moduleDirectories, \[\n(?: {4}'[^'\n]+',\n)+ {2}\]\);\n( {2}assert\.equal\(result\.modulesRead, )([0-9]+)(\);)$/gmu,
    ],
  ],
  [
    'test/architecture/release-activation-boundary.test.ts',
    [
      /^( {2}assert\.equal\(Object\.keys\(ACTIVATION_TRANSITION_CLASSIFICATIONS\)\.length, )([0-9]+)(\);)$/gmu,
    ],
  ],
  [
    'test/architecture/surface-grammar-conformance.test.ts',
    [
      /^ {2}console\.log\(formatProductSurfaceGrammarRatchet\(result\)\);\n( {2}assert\.equal\(result\.modulesRead, )([0-9]+)(\);)$/gmu,
      /^( {2}assert\.equal\(flatManifest\.surfaces\.length, )([0-9]+)(\);)$/gmu,
      /^( {2}assert\.equal\(flatCompact\.navigationEntryIds\.length, )([0-9]+)(\);)$/gmu,
      /^( {2}assert\.equal\(groupedManifest\.surfaces\.length, )([0-9]+)(\);)$/gmu,
      /^( {2}assert\.equal\(navigationSurfaceIds\(grouped\.entries\)\.length, )([0-9]+)(\);)$/gmu,
    ],
  ],
]);

const marker = /^(?:<{7,} |\|{7,} |={7,}$|>{7,} )/mu;
const hunk =
  /^<{7} [^\n]*\n([\s\S]*?)^\|{7} [^\n]*\n([\s\S]*?)^={7}\n([\s\S]*?)^>{7} [^\n]*$/gmu;
const root = process.cwd();
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

function readCounter(source, pattern) {
  const [match, duplicate] = source.matchAll(pattern);
  if (!match || duplicate) return undefined;
  const [, prefix, literal, suffix] = match;
  const value = Number(literal);
  if (!Number.isSafeInteger(value) || String(value) !== literal)
    return undefined;
  return { prefix, suffix, value, line: prefix + literal + suffix };
}

function blob(spec) {
  const bytes = execFileSync('git', ['cat-file', 'blob', spec]);
  if (bytes.includes(0)) throw new Error('Expected a text blob');
  return decoder.decode(bytes);
}

function resolveCounterFile(path, patterns) {
  // All three stages must describe regular files. Missing stages and mode
  // changes can signal a structural conflict that a line edit cannot resolve.
  const stages = git(
    root,
    'ls-files',
    '--unmerged',
    '--format=%(objectmode) %(stage)',
    '--',
    path,
  );
  if (stages !== '100644 1\n100644 2\n100644 3\n') return undefined;
  const sources = [2, 1, 3].map((stage) => blob(`:${stage}:${path}`));
  if (sources.some((source) => marker.test(source))) return undefined;

  // ORT's AUTO_MERGE tree records the actual conflict hunks and the edits Git
  // merged cleanly. Check the worktree before replacing anything in it.
  const marked = blob(`AUTO_MERGE:${path}`);
  if (
    !lstatSync(path).isFile() ||
    decoder.decode(readFileSync(path)) !== marked
  ) {
    return undefined;
  }
  const resolved = new Map();
  const result = marked.replace(
    hunk,
    (whole, packetPart, basePart, mainPart) => {
      const parts = [packetPart, basePart, mainPart].map((part) =>
        part.slice(0, -1).split('\n'),
      );
      const [branchLines, baseLines, mainLines] = parts;
      for (const pattern of patterns) {
        if (resolved.has(pattern)) continue;
        const [branch, base, main] = sources.map((source) =>
          readCounter(source, pattern),
        );
        if (!branch || !base || !main) continue;
        const line = baseLines.indexOf(base.line);
        if (
          line === -1 ||
          branchLines[line] !== branch.line ||
          mainLines[line] !== main.line ||
          parts.some(
            (part) =>
              part.length !== baseLines.length ||
              part.some(
                (text, index) => index !== line && text !== baseLines[index],
              ),
          )
        ) {
          continue;
        }
        const value = main.value + (branch.value - base.value);
        if (!Number.isSafeInteger(value) || value < 0) return whole;
        resolved.set(pattern, value);
        mainLines[line] = main.prefix + value + main.suffix;
        return mainLines.join('\n');
      }
      return whole;
    },
  );
  if (resolved.size === 0 || marker.test(result)) return undefined;
  for (const [pattern, value] of resolved) {
    if (readCounter(result, pattern)?.value !== value) return undefined;
  }
  return result;
}

function mergeCounters(paths) {
  if (paths.length === 0 || paths.some((path) => !counters.has(path))) {
    return false;
  }
  const results = new Map();
  for (const path of paths) {
    const result = resolveCounterFile(path, counters.get(path));
    if (result === undefined) return false;
    results.set(path, result);
  }
  for (const [path, result] of results) writeFileSync(path, result);
  return true;
}

try {
  if (!mergeCounters(process.argv.slice(2))) process.exitCode = 1;
} catch {
  process.exitCode = 1;
}
