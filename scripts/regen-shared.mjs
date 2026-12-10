#!/usr/bin/env node
// MERGE-TOOLING-1: a conflict in a shared, derived file becomes one command.
//
//   node scripts/regen-shared.mjs                         # rewrite every derived value
//   node scripts/regen-shared.mjs --check                 # exit 1 if any is stale
//   node scripts/regen-shared.mjs --after-merge origin/main
//       # after `git merge origin/main`: renumber this branch's new migrations
//       # and rungs after main's (renumber-migrations / renumber-rungs), then
//       # rewrite every derived value
//
// Derived values, each recomputed from the tree with its file's exact format:
//   hygiene-inventory   repository-hygiene.test.ts `expectedFiles` = sorted glob
//   reachability-order  reachability-producers.ts argv: drop files that no longer
//                       exist, append discovered files no producer names (sorted)
//   package-scripts     package.json test:* file lists = producer argv, in order
//   classified          expected-red-live-target.test.ts `const CLASSIFIED`
//   table-count         tenant-completeness.manifest.json `expectedTableCount`
// Schema snapshots need PostgreSQL; --after-merge prints how to regenerate them.
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

import { renumberMigrations } from './renumber-migrations.mjs';
import { renumberRungs, RUNTIME_FILE } from './renumber-rungs.mjs';
import {
  RenumberRefusal,
  renumberingAllowed,
  SNAPSHOTS,
} from './renumber-shared.mjs';

export const HYGIENE = 'test/architecture/repository-hygiene.test.ts';
export const PRODUCERS = 'test/helpers/reachability-producers.ts';
export const PACKAGE = 'package.json';
export const LIVE_TARGET = 'test/architecture/expected-red-live-target.test.ts';
export const TENANT_MANIFEST =
  'test/architecture/tenant-completeness.manifest.json';

const read = (root, path) => readFileSync(join(root, path), 'utf8');
const isGlob = (value) => /[*?[\]{}]/u.test(value);

function sourceFile(path, text) {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
}

function findVariable(file, name) {
  let found;
  const visit = (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === name
    )
      found = node;
    else ts.forEachChild(node, visit);
  };
  visit(file);
  if (!found) throw new Error(`${file.fileName}: no \`${name}\` declaration`);
  return found;
}

function unwrap(node) {
  let current = node;
  while (
    ts.isAsExpression(current) ||
    ts.isSatisfiesExpression(current) ||
    ts.isParenthesizedExpression(current)
  )
    current = current.expression;
  return current;
}

function property(object, name) {
  const found = object.properties.find(
    (entry) =>
      ts.isPropertyAssignment(entry) &&
      (ts.isIdentifier(entry.name) || ts.isStringLiteral(entry.name)) &&
      entry.name.text === name,
  );
  return found?.initializer;
}

const strings = (array) => array.elements.map((element) => element.text);

/** Apply non-overlapping [start, end, text] edits right to left. */
function splice(text, edits) {
  let next = text;
  for (const [start, end, value] of edits.toSorted((a, b) => b[0] - a[0]))
    next = next.slice(0, start) + value + next.slice(end);
  return next;
}

/** An array literal in the style it already has: one line, or one item a line. */
function formatArray(node, text, items, indent) {
  const original = text.slice(node.getStart(), node.end);
  if (!original.includes('\n') && items.length <= 1)
    return `[${items.map((item) => `'${item}'`).join(', ')}]`;
  const pad = ' '.repeat(indent + 2);
  return `[\n${items.map((item) => `${pad}'${item}',\n`).join('')}${' '.repeat(indent)}]`;
}

function indentOf(text, position) {
  const lineStart = text.lastIndexOf('\n', position - 1) + 1;
  return /^ */u.exec(text.slice(lineStart))[0].length;
}

/** The suites repository-hygiene.test.ts discovers, with their array nodes. */
export function readSuites(text) {
  const file = sourceFile(HYGIENE, text);
  const array = unwrap(findVariable(file, 'suiteDefinitions').initializer);
  return array.elements.map((element) => {
    const excluded = property(element, 'excludedFiles');
    return {
      discoveryPattern: property(element, 'discoveryPattern').text,
      excludedFiles: excluded ? strings(excluded) : [],
      expectedFiles: property(element, 'expectedFiles'),
      script: property(element, 'script').text,
    };
  });
}

function discover(root, suite) {
  const excluded = new Set(suite.excludedFiles);
  return globSync(suite.discoveryPattern, { cwd: root })
    .map((path) => path.split('\\').join('/'))
    .filter((path) => !excluded.has(path))
    .sort();
}

export function regenHygiene(root, text = read(root, HYGIENE)) {
  const edits = readSuites(text).map((suite) => [
    suite.expectedFiles.getStart(),
    suite.expectedFiles.end,
    formatArray(
      suite.expectedFiles,
      text,
      discover(root, suite),
      indentOf(text, suite.expectedFiles.getStart()),
    ),
  ]);
  return splice(text, edits);
}

/** nodeProducer(id, job, script, [literal files]) calls with a file list. */
export function readProducers(text) {
  const file = sourceFile(PRODUCERS, text);
  const array = unwrap(findVariable(file, 'reachabilityProducers').initializer);
  const producers = [];
  for (const element of array.elements) {
    if (
      !ts.isCallExpression(element) ||
      !ts.isIdentifier(element.expression) ||
      element.expression.text !== 'nodeProducer'
    )
      continue;
    const [id, , script, argv, manifest] = element.arguments;
    if (!ts.isArrayLiteralExpression(argv) || manifest !== undefined) continue;
    if (!argv.elements.every(ts.isStringLiteral)) continue;
    producers.push({
      argv,
      files: strings(argv),
      id: id.text,
      script: script.text,
    });
  }
  return producers;
}

export function regenProducers(
  root,
  text = read(root, PRODUCERS),
  hygiene = read(root, HYGIENE),
) {
  const suites = readSuites(hygiene);
  const edits = [];
  for (const producer of readProducers(text)) {
    if (producer.files.some(isGlob)) continue;
    const suite = suites.find((entry) => entry.script === producer.script);
    if (!suite) continue;
    const discovered = discover(root, suite);
    const present = new Set(discovered);
    const kept = producer.files.filter((path) => present.has(path));
    const named = new Set(kept);
    const next = [...kept, ...discovered.filter((path) => !named.has(path))];
    edits.push([
      producer.argv.getStart(),
      producer.argv.end,
      formatArray(
        producer.argv,
        text,
        next,
        indentOf(text, producer.argv.getStart()),
      ),
    ]);
  }
  return splice(text, edits);
}

/** package.json test scripts name exactly their producer's argv, in order. */
export function regenPackage(
  root,
  text = read(root, PACKAGE),
  producersText = read(root, PRODUCERS),
) {
  const { scripts } = JSON.parse(text);
  let next = text;
  for (const producer of readProducers(producersText)) {
    const command = scripts[producer.script];
    if (command === undefined || producer.files.some(isGlob)) continue;
    const tokens = command.split(' ');
    const first = tokens.findIndex((token) => token.endsWith('.test.ts'));
    if (first === -1) continue;
    let last = first;
    while (tokens[last + 1]?.endsWith('.test.ts')) last += 1;
    if (tokens.slice(last + 1).some((token) => token.endsWith('.test.ts')))
      throw new Error(
        `${PACKAGE} ${producer.script}: test files are not one contiguous run`,
      );
    const rewritten = [
      ...tokens.slice(0, first),
      ...producer.files,
      ...tokens.slice(last + 1),
    ].join(' ');
    if (rewritten === command) continue;
    const key = `${JSON.stringify(producer.script)}: `;
    const old = key + JSON.stringify(command);
    if (next.split(old).length !== 2)
      throw new Error(`${PACKAGE}: cannot locate script ${producer.script}`);
    next = next.replace(old, () => key + JSON.stringify(rewritten));
  }
  return next;
}

const CLASSIFIED_LINE = /^(const CLASSIFIED = )([0-9]+)(;)$/mu;

/** Runs the gate's own analyser (tests filtered out) over this tree. */
export function computeClassified(root) {
  const code = `
    import { globSync, readdirSync, readFileSync } from 'node:fs';
    import { pathToFileURL } from 'node:url';
    const gate = await import(pathToFileURL(${JSON.stringify(join(root, LIVE_TARGET))}).href);
    // tsx may hand the TypeScript module back as CommonJS under \`default\`.
    const analyse = gate.analyse ?? gate.default?.analyse;
    const migrations = readdirSync('db/migrations')
      .filter((name) => /^\\d{4}_.+\\.sql$/u.test(name))
      .map((name) => ({ path: 'db/migrations/' + name, sql: readFileSync('db/migrations/' + name, 'utf8') }));
    const entries = [];
    for (const path of globSync('test/evidence/*.expected-red.json').sort())
      for (const entry of JSON.parse(readFileSync(path, 'utf8')).entries)
        if (entry.file.startsWith('db/migrations/')) entries.push(entry);
    process.stdout.write('\\nREGEN-CLASSIFIED ' + analyse(migrations, entries).classified + '\\n');
  `;
  const result = spawnSync(
    process.execPath,
    [
      '--import',
      pathToFileURL(createRequire(import.meta.url).resolve('tsx')).href,
      '--test-name-pattern=^regen-shared: no test$',
      '--input-type=module',
      '-e',
      code,
    ],
    { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
  );
  const match = /^REGEN-CLASSIFIED ([0-9]+)$/mu.exec(result.stdout ?? '');
  if (result.status !== 0 || !match)
    throw new Error(
      `cannot compute CLASSIFIED: ${result.stderr || result.stdout}`,
    );
  return Number(match[1]);
}

export function regenClassified(
  root,
  text = read(root, LIVE_TARGET),
  value = computeClassified(root),
) {
  if (!CLASSIFIED_LINE.test(text))
    throw new Error(`${LIVE_TARGET}: no \`const CLASSIFIED = N;\` line`);
  return text.replace(CLASSIFIED_LINE, (_, prefix, __, suffix) =>
    [prefix, String(value), suffix].join(''),
  );
}

const TABLE_COUNT_LINE = /^( {2}"expectedTableCount": )([0-9]+)(,)$/mu;

export function regenTableCount(root, text = read(root, TENANT_MANIFEST)) {
  if (!TABLE_COUNT_LINE.test(text))
    throw new Error(`${TENANT_MANIFEST}: no expectedTableCount line`);
  const { tables } = JSON.parse(text);
  return text.replace(TABLE_COUNT_LINE, (_, prefix, __, suffix) =>
    [prefix, String(tables.length), suffix].join(''),
  );
}

/** Order matters: producers feed package.json. */
export const GENERATORS = Object.freeze([
  { name: 'hygiene-inventory', path: HYGIENE, run: regenHygiene },
  { name: 'reachability-order', path: PRODUCERS, run: regenProducers },
  { name: 'package-scripts', path: PACKAGE, run: regenPackage },
  { name: 'classified', path: LIVE_TARGET, run: regenClassified },
  { name: 'table-count', path: TENANT_MANIFEST, run: regenTableCount },
]);

/** Returns the stale paths; writes them unless `check`. */
export function regenerate(root, { check = false } = {}) {
  const stale = [];
  for (const generator of GENERATORS) {
    const current = read(root, generator.path);
    const next = generator.run(root);
    if (next === current) continue;
    stale.push(generator);
    if (!check) writeFileSync(join(root, generator.path), next);
  }
  return stale;
}

export function parseArguments(argv) {
  const options = { afterMerge: undefined, check: false, root: process.cwd() };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--check') options.check = true;
    else if (argument === '--after-merge') {
      options.afterMerge = argv[++index];
      if (!options.afterMerge || options.afterMerge.startsWith('-'))
        throw new RenumberRefusal('--after-merge needs a ref (origin/main)');
    } else if (argument === '--root') options.root = argv[++index];
    else throw new RenumberRefusal(`unknown argument ${argument}`);
  }
  if (options.check && options.afterMerge)
    throw new RenumberRefusal('--check and --after-merge do not combine');
  return options;
}

export function main(argv = process.argv.slice(2)) {
  let options;
  try {
    options = parseArguments(argv);
    if (options.afterMerge) {
      if (!renumberingAllowed(options.root))
        throw new RenumberRefusal(
          'strict mode (build-mode switch mergeTimeRenumbering is off); renumber migrations by hand',
        );
      const base = options.afterMerge;
      const reports = [renumberMigrations({ root: options.root, base })];
      // A tree without the rung ladder (a fixture) has no rungs to move.
      if (existsSync(join(options.root, RUNTIME_FILE)))
        reports.push(renumberRungs({ root: options.root, base }));
      for (const report of reports)
        for (const line of report.lines) console.log(line);
    }
  } catch (error) {
    if (!(error instanceof RenumberRefusal)) throw error;
    console.error(`regen-shared: REFUSED — ${error.message}`);
    return 3;
  }
  const stale = regenerate(options.root, { check: options.check });
  if (options.check) {
    if (stale.length === 0) {
      console.log('regen-shared: every derived shared value is current');
      return 0;
    }
    for (const { name, path } of stale)
      console.error(
        `regen-shared: ${path} (${name}) differs from what the tree generates`,
      );
    console.error(
      'regen-shared: run `node scripts/regen-shared.mjs` and commit the result',
    );
    return 1;
  }
  for (const { name, path } of stale)
    console.log(`regenerated ${path} (${name})`);
  if (stale.length === 0) console.log('regen-shared: nothing to regenerate');
  if (options.afterMerge)
    console.log(
      `if a migration changed, regenerate ${SNAPSHOTS.join(' and ')} (AGENTS.md §5): gh workflow run evidence.yml --ref main -f mode=snapshots -f ref=<full sha>`,
    );
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
