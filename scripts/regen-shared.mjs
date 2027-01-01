#!/usr/bin/env node
// MERGE-TOOLING-1: a conflict in a shared, derived file becomes one command.
//
//   node scripts/regen-shared.mjs                         # rewrite every derived value
//   node scripts/regen-shared.mjs --check                 # exit 1 if any is stale
//   node scripts/regen-shared.mjs --accept-removals       # also allow drops/decreases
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
//   postgres-package    package.json test:postgres:<n> scripts and aggregates,
//   postgres-run-matrix scripts/run-matrix.sh shard lines, and
//   postgres-ci-matrix  the ci.yml PostgreSQL matrices (longest first; the job
//                       `postgres-b`, `-c` and `-d` are `postgres` with their share) and the
//                       shard that builds for the production smoke: all from
//                       the file tags (scripts/postgres-shards.mjs, CI-SPEED-1)
//   unit-ci-matrix      the ci.yml `unit` matrix: one part per `unit-<n>`
//                       producer (scripts/unit-parts.mjs, CI-SPEED-4); a suite
//                       with `parts` places a new file in its lightest part
// A regenerate that would DROP a listed path or LOWER a count (a deleted test
// file, a lowered CLASSIFIED) names each one and refuses, writing nothing,
// unless --accept-removals is given. Additions and increases stay automatic.
// Schema snapshots need PostgreSQL; --after-merge prints how to regenerate them.
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { existsSync, globSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

import {
  buildShardNumbers,
  checkMatrixSize,
  CI_SHARD_JOBS,
  ciMatrixOrder,
  ciShardJobs,
  inventoryAggregate,
  postgresAggregate,
  readGeneralShards,
  shardScript,
} from './postgres-shards.mjs';
import { renumberMigrations } from './renumber-migrations.mjs';
import { renumberRungs, RUNTIME_FILE } from './renumber-rungs.mjs';
import {
  CI_PART_MATRIX,
  ESTIMATES as UNIT_PART_ESTIMATES,
  PART_ID,
  placeNewFiles,
  readEstimates,
} from './unit-parts.mjs';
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
export const RUN_MATRIX = 'scripts/run-matrix.sh';
export const CI_WORKFLOW = '.github/workflows/ci.yml';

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
    const parts = property(element, 'parts');
    return {
      discoveryPattern: property(element, 'discoveryPattern').text,
      excludedFiles: excluded ? strings(excluded) : [],
      expectedFiles: property(element, 'expectedFiles'),
      parts: parts ? strings(parts) : undefined,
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
  const producers = readProducers(text);
  const lists = new Map();
  for (const suite of suites) {
    const scripts = suite.parts ?? [suite.script];
    const group = producers.filter(
      (producer) =>
        scripts.includes(producer.script) && !producer.files.some(isGlob),
    );
    if (group.length === 0) continue;
    const discovered = discover(root, suite);
    const present = new Set(discovered);
    const kept = group.map((producer) =>
      producer.files.filter((path) => present.has(path)),
    );
    const named = new Set(kept.flat());
    const added = discovered.filter((path) => !named.has(path));
    // CI-SPEED-4: a suite run as parts places each new file in its lightest
    // part (scripts/unit-parts.mjs); a single producer appends, sorted.
    const next = suite.parts
      ? placeNewFiles(
          kept,
          added,
          readEstimates(read(root, UNIT_PART_ESTIMATES)),
        )
      : kept.map((files) => [...files, ...added]);
    group.forEach((producer, index) => lists.set(producer, next[index]));
  }
  const edits = [...lists].map(([producer, files]) => [
    producer.argv.getStart(),
    producer.argv.end,
    formatArray(
      producer.argv,
      text,
      files,
      indentOf(text, producer.argv.getStart()),
    ),
  ]);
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

/** Runs the gate's own loader (`repositoryClassified`, tests filtered out) over this tree. */
export function computeClassified(root) {
  const code = `
    import { pathToFileURL } from 'node:url';
    const gate = await import(pathToFileURL(${JSON.stringify(join(root, LIVE_TARGET))}).href);
    // tsx may hand the TypeScript module back as CommonJS under \`default\`.
    const load = gate.repositoryClassified ?? gate.default?.repositoryClassified;
    process.stdout.write('\\nREGEN-CLASSIFIED ' + load() + '\\n');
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

const SHARD_SCRIPT = /^test:postgres:(\d+)$/u;

/** package.json: one script per general shard, and the two aggregates. */
export function regenPostgresPackage(
  root,
  text = read(root, PACKAGE),
  shards = readGeneralShards(root),
) {
  const manifest = JSON.parse(text);
  const scripts = {};
  let placed = false;
  for (const [key, value] of Object.entries(manifest.scripts)) {
    if (!SHARD_SCRIPT.test(key)) {
      scripts[key] = value;
      continue;
    }
    if (placed) continue;
    placed = true;
    for (const { number } of shards)
      scripts[`test:postgres:${String(number)}`] = shardScript(number);
  }
  if (!placed)
    throw new Error(
      `${PACKAGE}: no test:postgres:<n> script to place the shards at`,
    );
  scripts['test:postgres'] = postgresAggregate(shards);
  scripts['test:postgres:inventory'] = inventoryAggregate(shards);
  // The root aggregate runs the general shards as one contiguous run.
  if (scripts.test !== undefined) {
    const run = /(?:corepack pnpm test:postgres:\d+ && )+/u;
    if (!run.test(`${scripts.test} && `))
      throw new Error(`${PACKAGE} test: no run of test:postgres:<n> commands`);
    scripts.test = `${scripts.test} && `
      .replace(run, () =>
        shards
          .map(
            ({ number }) => `corepack pnpm test:postgres:${String(number)} && `,
          )
          .join(''),
      )
      .slice(0, -' && '.length);
  }
  return `${JSON.stringify({ ...manifest, scripts }, null, 2)}\n`;
}

const RUN_MATRIX_SHARDS = /(?:^ {2}corepack pnpm test:postgres:\d+ &&\n)+/mu;

/** scripts/run-matrix.sh: the serialized shard lines, in number order. */
export function regenRunMatrix(
  root,
  text = read(root, RUN_MATRIX),
  shards = readGeneralShards(root),
) {
  if (!RUN_MATRIX_SHARDS.test(text))
    throw new Error(`${RUN_MATRIX}: no block of test:postgres:<n> lines`);
  return text.replace(RUN_MATRIX_SHARDS, () =>
    shards
      .map(
        ({ number }) => `  corepack pnpm test:postgres:${String(number)} &&\n`,
      )
      .join(''),
  );
}

const CI_MATRIX = /^( {8}shard:\n {10}\[\n)((?: {12}\d+,\n)+)( {10}\])$/mu;
// CI-SPEED-2 (review L3): the build runs on the shard(s) holding a file that
// needs it (BUILD_GENERAL_FILES), so its production smoke subtest runs.
const CI_BUILD_STEP =
  /^( {6}- name: Build the compiled application for the PostgreSQL production smoke test\n {8}if: )(matrix\.shard == \d+(?: \|\| matrix\.shard == \d+)*)(\n {8}run: corepack pnpm build)$/mu;

const [FIRST_JOB, ...MORE_JOBS] = CI_SHARD_JOBS;
/** One job of ci.yml, its own lines only: no comment between two jobs. */
const jobBlock = (id) => new RegExp(`^ {2}${id}:\\n(?:(?: {4}.*)?\\n)+`, 'mu');

/**
 * ci.yml: the PostgreSQL matrices, the longest estimated shard first. With a
 * `postgres-b` job (BATCH-258) the shards are dealt to all of CI_SHARD_JOBS, and
 * each further job is written whole from `postgres`, so they run the same
 * steps. One that is not there yet is put behind the job before it (BATCH-271).
 */
export function regenCiMatrix(
  root,
  text = read(root, CI_WORKFLOW),
  shards = readGeneralShards(root),
) {
  if (!CI_MATRIX.test(text))
    throw new Error(`${CI_WORKFLOW}: no PostgreSQL shard matrix block`);
  // A workflow without the build step (a fixture) keeps none.
  const build = buildShardNumbers(shards);
  if (CI_BUILD_STEP.test(text) && build.length === 0)
    throw new Error('no general shard holds a file that needs the build');
  const filled = (job, numbers) =>
    job
      .replace(
        CI_MATRIX,
        (_, open, __, close) =>
          `${open}${numbers
            .map((number) => `            ${String(number)},\n`)
            .join('')}${close}`,
      )
      .replace(
        CI_BUILD_STEP,
        (_, open, __, close) =>
          `${open}${build.map((number) => `matrix.shard == ${String(number)}`).join(' || ')}${close}`,
      );
  // A fixture with one job keeps one; the size is refused either way.
  if (!jobBlock(MORE_JOBS[0]).test(text))
    return filled(text, checkMatrixSize(FIRST_JOB, ciMatrixOrder(shards)));
  const [own, ...others] = ciShardJobs(shards).map(({ job, shards: numbers }) =>
    checkMatrixSize(job, numbers),
  );
  const first = jobBlock(FIRST_JOB).exec(text)[0];
  let written = text;
  for (const [k, numbers] of others.entries()) {
    const job = filled(first, numbers).replace(
      `  ${FIRST_JOB}:\n`,
      `  ${MORE_JOBS[k]}:\n`,
    );
    const block = jobBlock(MORE_JOBS[k]);
    written = block.test(written)
      ? written.replace(block, () => job)
      : written.replace(jobBlock(MORE_JOBS[k - 1]), (before) => before + job);
  }
  return written.replace(first, () => filled(first, own));
}

/** ci.yml: the `unit` matrix lists every `unit-<n>` producer, by number. */
export function regenUnitCiMatrix(
  text,
  producersText = read(process.cwd(), PRODUCERS),
) {
  if (!CI_PART_MATRIX.test(text)) return text;
  const numbers = readProducers(producersText)
    .map((producer) => PART_ID.exec(producer.id)?.[1])
    .filter((number) => number !== undefined)
    .map(Number)
    .sort((a, b) => a - b);
  if (numbers.length === 0)
    throw new Error(`${PRODUCERS}: the unit matrix has no unit-<n> producer`);
  return text.replace(
    CI_PART_MATRIX,
    (_, open, __, close) => `${open}${numbers.map(String).join(', ')}${close}`,
  );
}

const shardNumbers = (text, pattern) =>
  [...text.matchAll(pattern)].map((match) => match[1]);

const listed = (label, before, after) =>
  before
    .filter((item) => !after.includes(item))
    .map((item) => `${label}: drops ${item}`);

const countOf = (text, line) => Number(line.exec(text)?.[2] ?? 0);
const lowered = (label, before, after) =>
  after < before ? [`${label}: ${String(before)} -> ${String(after)}`] : [];

const testFiles = (command) =>
  command.split(' ').filter((token) => token.endsWith('.test.ts'));

/** What each generator removes or lowers: [{ path, line }] from old and new text. */
const LOSSES = {
  'hygiene-inventory': (before, after) => {
    const next = readSuites(after);
    return readSuites(before).flatMap((suite, index) =>
      listed(
        `${HYGIENE} ${suite.script} expectedFiles`,
        strings(suite.expectedFiles),
        next[index] ? strings(next[index].expectedFiles) : [],
      ),
    );
  },
  'reachability-order': (before, after) => {
    const next = readProducers(after);
    return readProducers(before).flatMap((producer) =>
      listed(
        `${PRODUCERS} ${producer.id}`,
        producer.files,
        next.find((entry) => entry.id === producer.id)?.files ?? [],
      ),
    );
  },
  'package-scripts': (before, after) => {
    const next = JSON.parse(after).scripts;
    return Object.entries(JSON.parse(before).scripts).flatMap(
      ([script, command]) =>
        listed(
          `${PACKAGE} ${script}`,
          testFiles(command),
          testFiles(next[script] ?? ''),
        ),
    );
  },
  classified: (before, after) =>
    lowered(
      `${LIVE_TARGET} CLASSIFIED`,
      countOf(before, CLASSIFIED_LINE),
      countOf(after, CLASSIFIED_LINE),
    ),
  'table-count': (before, after) =>
    lowered(
      `${TENANT_MANIFEST} expectedTableCount`,
      countOf(before, TABLE_COUNT_LINE),
      countOf(after, TABLE_COUNT_LINE),
    ),
  'postgres-package': (before, after) => {
    const scripts = (text) =>
      Object.keys(JSON.parse(text).scripts).filter((key) =>
        SHARD_SCRIPT.test(key),
      );
    return listed(`${PACKAGE} scripts`, scripts(before), scripts(after));
  },
  'postgres-run-matrix': (before, after) => {
    const pattern = /^ {2}corepack pnpm test:postgres:(\d+) &&$/gmu;
    return listed(
      `${RUN_MATRIX} shard`,
      shardNumbers(before, pattern),
      shardNumbers(after, pattern),
    );
  },
  'postgres-ci-matrix': (before, after) => {
    const block = (text) =>
      [...text.matchAll(new RegExp(CI_MATRIX, 'gmu'))]
        .map((m) => m[2])
        .join('');
    const pattern = /^ {12}(\d+),$/gmu;
    return listed(
      `${CI_WORKFLOW} matrix shard`,
      shardNumbers(block(before), pattern),
      shardNumbers(block(after), pattern),
    );
  },
  'unit-ci-matrix': (before, after) => {
    const parts = (text) => CI_PART_MATRIX.exec(text)?.[2].split(', ') ?? [];
    return listed(
      `${CI_WORKFLOW} unit matrix part`,
      parts(before),
      parts(after),
    );
  },
};

/** Order matters: producers feed package.json. */
export const GENERATORS = Object.freeze([
  {
    name: 'hygiene-inventory',
    path: HYGIENE,
    run: (root) => regenHygiene(root),
  },
  {
    name: 'reachability-order',
    path: PRODUCERS,
    run: (root) => regenProducers(root),
  },
  {
    name: 'package-scripts',
    path: PACKAGE,
    run: (root, computed) =>
      regenPackage(root, undefined, computed.get(PRODUCERS)),
  },
  {
    name: 'classified',
    path: LIVE_TARGET,
    run: (root) => regenClassified(root),
  },
  {
    name: 'table-count',
    path: TENANT_MANIFEST,
    run: (root) => regenTableCount(root),
  },
  {
    name: 'postgres-package',
    path: PACKAGE,
    run: (root, computed) =>
      regenPostgresPackage(root, computed.get(PACKAGE) ?? read(root, PACKAGE)),
  },
  {
    name: 'postgres-run-matrix',
    path: RUN_MATRIX,
    run: (root) => regenRunMatrix(root),
  },
  {
    name: 'postgres-ci-matrix',
    path: CI_WORKFLOW,
    run: (root) => regenCiMatrix(root),
  },
  {
    name: 'unit-ci-matrix',
    path: CI_WORKFLOW,
    run: (root, computed) =>
      regenUnitCiMatrix(
        computed.get(CI_WORKFLOW) ?? read(root, CI_WORKFLOW),
        computed.get(PRODUCERS) ?? read(root, PRODUCERS),
      ),
  },
]);

/** A regenerate that drops a path or lowers a count, without --accept-removals. */
export class RemovalRefusal extends Error {
  constructor(removals) {
    super(
      `would drop or lower ${String(removals.length)} value(s):\n  ${removals.join('\n  ')}\nre-run with --accept-removals if each is intended`,
    );
    this.removals = removals;
  }
}

/** The stale generators and every drop/decrease they imply; writes nothing. */
export function plan(root) {
  const computed = new Map();
  const stale = [];
  const removals = [];
  for (const generator of GENERATORS) {
    const current = read(root, generator.path);
    const next = generator.run(root, computed);
    computed.set(generator.path, next);
    if (next === current) continue;
    stale.push({ ...generator, next });
    removals.push(...LOSSES[generator.name](current, next));
  }
  return { removals, stale };
}

/**
 * Returns the stale generators. Unless `check`, writes them — but refuses
 * (RemovalRefusal, nothing written) a drop or decrease without `acceptRemovals`.
 */
export function regenerate(
  root,
  { acceptRemovals = false, check = false } = {},
) {
  const { removals, stale } = plan(root);
  if (check) return stale;
  if (removals.length > 0 && !acceptRemovals)
    throw new RemovalRefusal(removals);
  for (const generator of stale)
    writeFileSync(join(root, generator.path), generator.next);
  return stale;
}

export function parseArguments(argv) {
  const options = {
    acceptRemovals: false,
    afterMerge: undefined,
    check: false,
    root: process.cwd(),
  };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--check') options.check = true;
    else if (argument === '--accept-removals') options.acceptRemovals = true;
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
      // Refuse a drop or decrease before the renumber writes anything.
      if (!options.acceptRemovals) {
        const { removals } = plan(options.root);
        if (removals.length > 0) throw new RemovalRefusal(removals);
      }
      const base = options.afterMerge;
      const reports = [renumberMigrations({ root: options.root, base })];
      // A tree without the rung ladder (a fixture) has no rungs to move.
      if (existsSync(join(options.root, RUNTIME_FILE)))
        reports.push(renumberRungs({ root: options.root, base }));
      for (const report of reports)
        for (const line of report.lines) console.log(line);
    }
  } catch (error) {
    if (!(error instanceof RenumberRefusal || error instanceof RemovalRefusal))
      throw error;
    console.error(`regen-shared: REFUSED — ${error.message}`);
    return 3;
  }
  let stale;
  try {
    stale = regenerate(options.root, {
      acceptRemovals: options.acceptRemovals,
      check: options.check,
    });
  } catch (error) {
    if (!(error instanceof RemovalRefusal)) throw error;
    console.error(`regen-shared: REFUSED — ${error.message}`);
    return 3;
  }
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
      `if a migration changed, regenerate ${SNAPSHOTS.join(' and ')} (AGENTS.md §5): gh workflow run evidence.yml --ref <your-branch> -f mode=snapshots -f ref=<full sha>`,
    );
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main();
}
