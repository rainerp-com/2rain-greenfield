import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  globSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import {
  basename,
  dirname,
  join,
  matchesGlob,
  relative,
  resolve,
} from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';
import { pathToFileURL } from 'node:url';

import type { PlaywrightTestConfig } from '@playwright/test';

import {
  aggregateEvidence,
  findUnreachableTests,
  type SuiteEvidence,
} from '../helpers/reachability-evidence.js';
import {
  assertUnfilteredNodeArguments,
  createNodeResultLedger,
  creditableNodeResultPath,
} from '../helpers/node-reporter-core.mjs';
import {
  estimateShards,
  packShards,
  shardsOverBudget,
  type ShardEstimates,
} from '../helpers/postgres-shard-budget.js';
import {
  parsePostgresSuiteTag,
  postgresSuiteEstimates,
  postgresSuiteFiles,
  readPostgresSuiteMembers,
} from '../helpers/postgres-suites.js';
import {
  getPlaywrightReachabilityProducer,
  getReachabilityProducer,
  POSTGRES_SUITE_RUNNER,
  reachabilityProducers,
  type ReachabilityProducer,
} from '../helpers/reachability-producers.js';
import {
  beginReachabilityRun,
  reachabilityRunIdPath,
} from '../helpers/reachability-run.mjs';
import { assertUnfilteredPlaywrightRun } from '../helpers/playwright-unfiltered-reporter.js';
import {
  ciShardJobs,
  MATRIX_LIMIT,
  expandPostgresShardStep,
  readGeneralShards,
} from '../../scripts/postgres-shards.mjs';
import {
  ciPartNumbers,
  expandUnitPartStep,
  PART_ID,
} from '../../scripts/unit-parts.mjs';

const workflowPath = '.github/workflows/ci.yml';
const rootScriptCiAllowlist = {
  'check:boundaries':
    'transitively enforced by test/architecture/dependency-boundaries.test.ts',
  'test:postgres': 'developer aggregate for the general CI PostgreSQL shards',
  'test:postgres:inventory': 'developer aggregate for all inventory shards',
  'test:unit': 'developer aggregate for every CI unit suite',
  'test:unit:core': 'developer aggregate for the CI unit parts (CI-SPEED-4)',
  test: 'developer aggregate for running the CI test commands locally',
} as const;
const nodeSelectionArguments =
  /--test-(?:name-pattern|only|rerun-failures|shard|skip-pattern)(?:=|\s|$)/u;
const playwrightSelectionArguments =
  /--(?:grep|grep-invert|last-failed|only-changed|project|shard)(?:=|\s|$)/u;

test('node reporter credits only real non-skip non-todo results', () => {
  const file = resolve('test/example.test.ts');
  assert.equal(
    creditableNodeResultPath(nodeResult('real test', file, { skip: true })),
    undefined,
  );
  assert.equal(
    creditableNodeResultPath(nodeResult('real test', file, { todo: true })),
    undefined,
  );
  assert.equal(creditableNodeResultPath(nodeResult('real test', file)), file);

  // BOTH ADMISSION TWINS, and they are why this predicate no longer looks at
  // the title at all. A real test may be named after its own file in either
  // form, and two successive title guards each discarded one of them while
  // admitting an impostor. Synthetic results are refused by the ledger below,
  // from stream position, and by reconciliation against Node's own counts.
  assert.equal(
    creditableNodeResultPath(nodeResult(file, file)),
    file,
    'a real test named by its absolute file path must receive credit',
  );
  assert.equal(
    creditableNodeResultPath(nodeResult(relative(process.cwd(), file), file)),
    file,
    'a real test named by its relative file path must receive credit',
  );
});

test('the result ledger refuses synthetic results by provenance, not by name', () => {
  // Measured against Node 22.22.2 on 2026-08-21. Three shapes are not executed
  // tests, and none of them is distinguishable by title:
  //   - the synthetic pass: file summary with counts.tests 0, THEN a pass
  //     naming the file;
  //   - the file wrapper: a lone test:fail named by the file's relative path,
  //     with NO file summary, emitted when the file throws at import;
  //   - cancellation: a child left pending when its parent ends.
  const file = resolve('test/example.test.ts');
  const named = relative(process.cwd(), file);
  const summary = (counts: Record<string, number>) => ({
    type: 'test:summary' as const,
    data: { file, counts },
  });

  const executed = createNodeResultLedger();
  executed.observe(nodeResult(named, file));
  executed.observe(summary({ tests: 1, passed: 1, failed: 0, cancelled: 0 }));
  assert.deepEqual(
    executed.credited().map((record) => record.file),
    [file],
    'a real path-named result arriving before the file summary is credited',
  );
  assert.deepEqual(executed.summaries().get(file), {
    tests: 1,
    passed: 1,
    failed: 0,
    cancelled: 0,
  });

  const selectedNothing = createNodeResultLedger();
  selectedNothing.observe(summary({ tests: 0, passed: 0, failed: 0 }));
  selectedNothing.observe(nodeResult(named, file));
  selectedNothing.observe(nodeResult(file, file));
  assert.deepEqual(
    selectedNothing.credited(),
    [],
    'results after their file reported zero executed tests are synthetic',
  );

  // The file wrapper. No summary is emitted at all, so nothing it reports can
  // be reconciled, and it must earn no credit.
  const crashedAtImport = createNodeResultLedger();
  crashedAtImport.observe({
    type: 'test:fail' as const,
    data: {
      name: named,
      file,
      details: { type: 'test', error: { failureType: 'testCodeFailure' } },
    },
  });
  assert.deepEqual(
    crashedAtImport.credited(),
    [],
    "a file that reported no summary did not complete, so its lone result is Node's wrapper",
  );
});

test("the ledger gives a helper module's nested passes to the test file that ran them (CI-8)", () => {
  // Measured on workflow-consumer.test.ts: four subtests opened by a helper
  // report `file` as the helper, with nesting 1, and Node counts them under the
  // test file's summary (passed 14 against 10 reported).
  const file = resolve('test/example.test.ts');
  const other = resolve('test/other.test.ts');
  const helper = resolve('test/helpers/helper.ts');
  const result = (name: string, path: string, nesting: number) => ({
    type: 'test:pass' as const,
    data: { name, file: path, nesting, details: { type: 'test' } },
  });
  const summary = (path: string) => ({
    type: 'test:summary' as const,
    data: {
      file: path,
      counts: { tests: 1, passed: 1, failed: 0, cancelled: 0 },
    },
  });

  const owned = createNodeResultLedger();
  owned.observe(result('own', file, 0));
  owned.observe(result('from the helper', helper, 1));
  owned.observe(summary(file));
  assert.deepEqual(
    owned.selected().map((record) => [record.event.data.name, record.file]),
    [
      ['own', file],
      ['from the helper', file],
    ],
    'the helper result is credited to the file whose summary follows it',
  );

  // A top-level result with no summary is still the file wrapper.
  const wrapper = createNodeResultLedger();
  wrapper.observe(result('wrapper', helper, 0));
  wrapper.observe(summary(file));
  assert.deepEqual(wrapper.selected(), []);

  // Two summary-bearing files in the same window: the owner cannot be known.
  const interleaved = createNodeResultLedger();
  interleaved.observe(result('a', file, 0));
  interleaved.observe(result('b', other, 0));
  interleaved.observe(result('from the helper', helper, 1));
  interleaved.observe(summary(file));
  interleaved.observe(summary(other));
  assert.deepEqual(
    interleaved.selected().map((record) => record.event.data.name),
    ['a', 'b'],
  );

  // Nothing after it: no owner.
  const orphan = createNodeResultLedger();
  orphan.observe(result('from the helper', helper, 1));
  assert.deepEqual(orphan.selected(), []);
  // A mismatch report names what was left out and where it came from.
  assert.deepEqual(
    orphan
      .dropped()
      .map((record) => [record.name, record.file, record.nesting]),
    [['from the helper', helper, 1]],
  );
});

test('filtered commands cannot produce evidence', () => {
  const producer = getReachabilityProducer('unit-1');
  assert.throws(
    () =>
      assertUnfilteredNodeArguments(
        [
          '--import',
          'tsx',
          '--test',
          '--test-name-pattern=only-one-test',
          '--test-reporter=./test/helpers/node-test-evidence-reporter.mjs',
          '--test-reporter-destination=test-results/reachability/unit-1.json',
          '--test-reporter=tap',
          '--test-reporter-destination=stdout',
        ],
        {
          suiteId: producer.id,
          workingDirectory: process.cwd(),
          reporterPath: resolve('test/helpers/node-test-evidence-reporter.mjs'),
          repositoryRoot: process.cwd(),
        },
      ),
    /Filtered or unrecognized node:test argument: --test-name-pattern/u,
  );

  const scripts = loadScripts('package.json');
  assert.ok(!reachabilityProducers.some(({ id }) => id === 'locale'));
  assert.match(scripts['test:locale'] ?? '', /--test-name-pattern/u);
  assert.doesNotMatch(
    scripts['test:locale'] ?? '',
    /node-test-evidence-reporter|REACHABILITY_SUITE_ID/u,
  );

  const unfilteredConfig = {
    grep: /.*/,
    grepInvert: null,
    projects: [{ grep: /.*/, grepInvert: null, name: '' }],
    shard: null,
  } as Parameters<typeof assertUnfilteredPlaywrightRun>[2];
  const browser = getReachabilityProducer('browser');
  assert.throws(
    () =>
      assertUnfilteredPlaywrightRun(
        browser,
        [
          'test',
          '--config',
          'apps/web/playwright.config.ts',
          '--grep=only-one-test',
        ],
        unfilteredConfig,
      ),
    /Filtered or unrecognized Playwright arguments/u,
  );
  assert.throws(
    () =>
      assertUnfilteredPlaywrightRun(
        browser,
        ['test', '--config', 'apps/web/playwright.config.ts'],
        { ...unfilteredConfig, grep: /only-one-test/ },
      ),
    /Filtered Playwright configuration is not evidence-producing/u,
  );

  // A producer admits only its own config, so one browser job's run can never
  // be recorded as the other's.
  const operations = getReachabilityProducer('browser-operations');
  assert.doesNotThrow(() =>
    assertUnfilteredPlaywrightRun(
      operations,
      ['test', '--config', 'apps/web/playwright.operations.config.ts'],
      unfilteredConfig,
    ),
  );
  assert.throws(
    () =>
      assertUnfilteredPlaywrightRun(
        operations,
        ['test', '--config', 'apps/web/playwright.config.ts'],
        unfilteredConfig,
      ),
    /Filtered or unrecognized Playwright arguments/u,
  );
});

test('node reachability accepts positive scheduling concurrency without accepting filters', () => {
  const producer = getReachabilityProducer('unit-1');
  const context = {
    suiteId: producer.id,
    workingDirectory: process.cwd(),
    reporterPath: resolve('test/helpers/node-test-evidence-reporter.mjs'),
    repositoryRoot: process.cwd(),
  };
  const argumentsWith = (...additionalArguments: string[]) => [
    '--import',
    'tsx',
    '--test',
    ...additionalArguments,
    '--test-reporter=./test/helpers/node-test-evidence-reporter.mjs',
    '--test-reporter-destination=test-results/reachability/unit-1.json',
    '--test-reporter=tap',
    '--test-reporter-destination=stdout',
  ];

  assert.doesNotThrow(() =>
    assertUnfilteredNodeArguments(
      argumentsWith('--test-concurrency=1'),
      context,
    ),
  );
  for (const invalid of [
    '--test-concurrency',
    '--test-concurrency=0',
    '--test-concurrency=-1',
    '--test-concurrency=all',
    '--test-concurrency=1x',
  ]) {
    assert.throws(
      () => assertUnfilteredNodeArguments(argumentsWith(invalid), context),
      new RegExp(`Filtered or unrecognized node:test argument: ${invalid}`),
    );
  }
  assert.throws(
    () =>
      assertUnfilteredNodeArguments(
        argumentsWith('--test-concurrency=1', '--test-name-pattern=x'),
        context,
      ),
    /Filtered or unrecognized node:test argument: --test-name-pattern=x/u,
  );
});

test('one start file beside tsx is known by its place, and no other', () => {
  const producer = getReachabilityProducer('postgres-1');
  const check = (...imports: string[]) =>
    assertUnfilteredNodeArguments(
      [
        ...imports.flatMap((file) => ['--import', file]),
        '--test',
        '--test-concurrency=1',
        '--test-reporter=./test/helpers/node-test-evidence-reporter.mjs',
        '--test-reporter-destination=test-results/reachability/postgres-1.json',
        '--test-reporter=tap',
        '--test-reporter-destination=stdout',
      ],
      {
        suiteId: producer.id,
        workingDirectory: process.cwd(),
        reporterPath: resolve('test/helpers/node-test-evidence-reporter.mjs'),
        repositoryRoot: process.cwd(),
      },
    );
  const books = './test/helpers/use-books-design.ts';
  assert.doesNotThrow(() => check('tsx'));
  assert.doesNotThrow(() => check('tsx', books));
  for (const others of [
    ['tsx', './test/helpers/use-orders-design.ts'],
    ['tsx', '../test/helpers/use-books-design.ts'],
    [books, 'tsx'],
    [books],
  ])
    assert.throws(
      () => check(...others),
      /Filtered or unrecognized node:test argument: --import/u,
    );
});

test('comparison canary reports exactly an unreachable synthetic test', () => {
  const unreachable = findUnreachableTests(
    new Set(['test/reachable.test.ts', 'test/orphan-demo/orphan.test.ts']),
    new Set(['test/reachable.test.ts']),
  );
  assert.deepEqual(unreachable, ['test/orphan-demo/orphan.test.ts']);
});

test('quick reachability requires every selected file while allowing the named omissions', () => {
  withFixtureRepository((root, producer, evidence) => {
    const requiredFiles = new Set(['test/example.test.ts']);
    const skipped = 'test/unrelated.test.ts';
    writeFileSync(resolve(root, skipped), 'export {};\n');
    writeEvidence(root, producer, evidence);
    assert.equal(
      aggregateEvidence(root, [producer], { environment: {}, requiredFiles })
        .discoveredCount,
      1,
    );
    requiredFiles.add(skipped);
    assert.throws(
      () =>
        aggregateEvidence(root, [producer], { environment: {}, requiredFiles }),
      /Unreachable test files: test\/unrelated.test.ts/u,
    );
  });
});

test('aggregator fails closed on incomplete or invalid evidence', () => {
  withFixtureRepository((root, producer, evidence) => {
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Missing reachability evidence for synthetic/u,
    );

    writeFileSync(resolve(root, producer.evidencePath), '');
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Empty reachability evidence for synthetic/u,
    );

    writeRawEvidence(root, producer, { ...evidence, runId: undefined });
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Missing reachability run token from synthetic/u,
    );

    writeEvidence(root, producer, { ...evidence, runId: 'previous-run' });
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Stale reachability evidence for synthetic: expected run fixture-run, received previous-run/u,
    );

    writeEvidence(root, producer, {
      ...evidence,
      argv: ['test/a-different-file.test.ts'],
    });
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Observed argv mismatch for synthetic/u,
    );

    writeEvidence(root, producer, { ...evidence, files: [] });
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Evidence producer executed zero test files: synthetic/u,
    );

    writeEvidence(root, producer, { ...evidence, suiteSucceeded: false });
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Evidence producer did not succeed: synthetic/u,
    );

    writeEvidence(root, producer, {
      ...evidence,
      files: [{ path: '/outside/repository.test.ts', realResultCount: 1 }],
    });
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Unnormalizable executed-file path: \/outside\/repository\.test\.ts/u,
    );

    const undiscovered = resolve(root, 'test/not-a-test.ts');
    writeFileSync(undiscovered, 'export {};\n');
    writeEvidence(root, producer, {
      ...evidence,
      files: [{ path: undiscovered, realResultCount: 1 }],
    });
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Executed file is outside repository test discovery: test\/not-a-test\.ts/u,
    );

    writeEvidence(root, producer, evidence);
    rmSync(resolve(root, reachabilityRunIdPath));
    assert.throws(
      () => aggregateEvidence(root, [producer], { environment: {} }),
      /Unresolvable reachability run token/u,
    );
  });

  const emptyRoot = mkdtempSync(join(tmpdir(), 'reachability-empty-'));
  try {
    assert.throws(
      () => aggregateEvidence(emptyRoot, [], { environment: {} }),
      /Repository test discovery returned zero files/u,
    );
  } finally {
    rmSync(emptyRoot, { recursive: true, force: true });
  }
});

// CI-10: the general shards are the producers named postgres-<n>, numbered
// 1..N without a gap, so a shard added or removed there is measured here.
const postgresShardIds = reachabilityProducers
  .map(({ id }) => id)
  .filter((id) => /^postgres-\d+$/u.test(id));
// CI-SPEED-4: the unit parts, unit-1..N without a gap, all in the `unit` job.
const unitPartIds = reachabilityProducers
  .map(({ id }) => id)
  .filter((id) => PART_ID.test(id));

test('the unit parts are numbered 1..N without a gap and all run in the unit matrix', () => {
  assert.ok(unitPartIds.length >= 2, 'the unit suite runs as one part');
  assert.deepEqual(
    unitPartIds,
    unitPartIds.map((_, index) => `unit-${String(index + 1)}`),
  );
  assert.deepEqual(
    reachabilityProducers
      .filter(({ ciJob }) => ciJob === 'unit')
      .map(({ id }) => id),
    unitPartIds,
  );
  assert.deepEqual(
    ciPartNumbers(readFileSync(workflowPath, 'utf8')),
    unitPartIds.map((_, index) => index + 1),
    'the ci.yml unit matrix lists a different set of parts',
  );
});

test('declared unfiltered producers are wired to CI and their evidence paths', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const rootScripts = loadScripts('package.json');
  const webScripts = loadScripts('apps/web/package.json');
  assert.match(
    workflow,
    /^ {2}REACHABILITY_RUN_ID: \$\{\{ github\.run_id \}\}-\$\{\{ github\.run_attempt \}\}$/mu,
  );

  // CI-SPEED-1: the full ordered comparison, derived from the tags: every
  // general shard, the longest estimate first (scripts/postgres-shards.mjs).
  // BATCH-258, BATCH-271, BATCH-279: in four jobs, which together hold every shard once.
  const shardJobs = new Map(
    ciShardJobs(readGeneralShards(process.cwd())).map(({ job, shards }) => [
      job,
      shards,
    ]),
  );
  assert.deepEqual(
    [...shardJobs.keys()],
    ['postgres', 'postgres-b', 'postgres-c', 'postgres-d'],
  );
  const jobShards = (id: string) =>
    /^ {8}shard:\s*\[([^\]]*)\]/mu
      .exec(extractWorkflowJob(workflow, id))?.[1]
      ?.split(',')
      .map((entry) => entry.trim())
      .filter((entry) => entry !== '') ?? [];
  const listed = [...shardJobs.keys()].flatMap(jobShards);
  assert.deepEqual(
    listed.map((n) => `postgres-${n}`).sort(),
    [...postgresShardIds].sort(),
    'the PostgreSQL matrices together do not hold every shard once',
  );
  for (const id of shardJobs.keys())
    assert.ok(
      jobShards(id).length <= MATRIX_LIMIT,
      `${id} has more shards than GitHub runs in one matrix`,
    );
  const steps = (id: string) => {
    const job = extractWorkflowJob(workflow, id);
    return job.slice(job.indexOf('    runs-on:')).trimEnd();
  };
  for (const id of ['postgres-b', 'postgres-c', 'postgres-d'])
    assert.equal(
      steps(id).split('\n\n')[0],
      steps('postgres').split('\n\n')[0],
      `${id} runs other steps than postgres`,
    );
  assert.deepEqual(
    [...shardJobs.values()]
      .flat()
      .sort((a, b) => a - b)
      .map((n) => `postgres-${String(n)}`),
    postgresShardIds,
    'the tags and the producers name different general shards',
  );

  for (const producer of reachabilityProducers) {
    let job = extractWorkflowJob(workflow, producer.ciJob);
    const order = shardJobs.get(producer.ciJob);
    if (order) {
      const shard = producer.id.slice('postgres-'.length);
      assert.deepEqual(
        /^ {8}shard:\s*\[([^\]]*)\]/mu
          .exec(job)?.[1]
          ?.split(',')
          .map((entry) => entry.trim())
          .filter((entry) => entry !== ''),
        order.map(String),
        'the PostgreSQL matrix lists exactly the general shard producers, longest first',
      );
      // One step runs the job's own shard, and no step runs another shard.
      assert.ok(
        job.includes(
          '      - name: Run PostgreSQL shard ${{ matrix.shard }}\n        run: corepack pnpm test:postgres:${{ matrix.shard }}\n',
        ),
      );
      assert.deepEqual(
        [
          ...job.matchAll(
            /test:postgres:(?:\$\{\{ matrix\.shard \}\}|[^\s'"]+)/gu,
          ),
        ].map(([m]) => m),
        ['test:postgres:${{ matrix.shard }}'],
        'a PostgreSQL shard step names a fixed shard',
      );
      assert.equal(
        producer.ciInvocation,
        `corepack pnpm test:postgres:${shard}`,
      );
      job = job.replaceAll('${{ matrix.shard }}', shard);
    }
    if (producer.ciJob === 'unit') {
      // CI-SPEED-4: the `unit` matrix lists exactly the unit-<n> producers,
      // and one step runs the job's own part.
      const part = PART_ID.exec(producer.id)?.[1];
      assert.ok(part, `${producer.id} runs in the unit matrix but is no part`);
      assert.deepEqual(
        ciPartNumbers(workflow).map((n) => `unit-${String(n)}`),
        unitPartIds,
        'the unit matrix lists exactly the unit part producers',
      );
      assert.ok(
        job.includes(
          '      - name: Run unit tests part ${{ matrix.part }}\n        run: corepack pnpm test:unit:core:${{ matrix.part }}\n',
        ),
      );
      assert.deepEqual(
        [
          ...job.matchAll(
            /test:unit:(?:core:\$\{\{ matrix\.part \}\}|[^\s'"]+)/gu,
          ),
        ].map(([m]) => m),
        ['test:unit:core:${{ matrix.part }}'],
        'a unit part step names a fixed part',
      );
      job = job.replaceAll('${{ matrix.part }}', part);
    }
    assert.ok(
      job.includes(producer.ciInvocation),
      `${producer.id} is absent from CI job ${producer.ciJob}`,
    );
    assert.ok(
      job.includes(producer.evidencePath),
      `${producer.id} evidence path is absent from CI job ${producer.ciJob}`,
    );
    const body = loadProducerImplementation(producer, rootScripts, webScripts);
    if (producer.id.startsWith('postgres-composed')) {
      // The leased suite prepares a fresh run from CI's token itself.
      assert.match(
        body,
        new RegExp(`bash scripts/run-suite\\.sh ${producer.id} -- `, 'u'),
      );
      assert.match(
        readFileSync('scripts/run-suite.sh', 'utf8'),
        /node --import tsx "\$REPOSITORY_ROOT\/test\/helpers\/prepare-reachability-evidence\.ts" "\$SUITE"/u,
      );
      assert.match(
        readFileSync('test/helpers/prepare-reachability-evidence.ts', 'utf8'),
        /ensureReachabilityRun\(\{ repositoryRoot \}\)/u,
      );
      assert.match(job, /^ {4}needs: select$/mu);
    } else {
      assert.match(job, /test\/helpers\/begin-reachability-run\.ts/u);
    }
    if (producer.runner === 'node:test') {
      const suiteRunner = `-- node --import tsx ${POSTGRES_SUITE_RUNNER} ${producer.id}`;
      if (body.endsWith(suiteRunner)) {
        // HOT-FILES-1: a PostgreSQL suite script names no file; the runner
        // passes exactly the producer's argv (from the postgres-suite tags)
        // under the producer's own id and evidence path.
        assert.ok(producer.id.startsWith('postgres-'));
        const runner = readFileSync(POSTGRES_SUITE_RUNNER, 'utf8');
        assert.match(runner, /getReachabilityProducer\(id\)/u);
        assert.match(runner, /REACHABILITY_SUITE_ID: producer\.id/u);
        assert.match(runner, /node-test-evidence-reporter\.mjs/u);
        assert.match(
          runner,
          /--test-reporter-destination=\$\{producer\.evidencePath\}/u,
        );
        assert.match(runner, /\.\.\.producer\.argv,\n\s*\],/u);
        assert.doesNotMatch(runner, nodeSelectionArguments);
        assert.doesNotMatch(body, nodeSelectionArguments);
        assert.deepEqual(producer.argv, postgresSuiteFiles(producer.id));
        continue;
      }
      if (producer.implementation.kind === 'script') {
        assert.match(
          body,
          new RegExp(`REACHABILITY_SUITE_ID=${producer.id}(?:\\s|$)`, 'u'),
        );
      } else {
        assert.match(
          body,
          new RegExp(`getReachabilityProducer\\('${producer.id}'\\)`, 'u'),
        );
        assert.match(body, /REACHABILITY_SUITE_ID:\s*producer\.id/u);
      }
      assert.match(body, /node-test-evidence-reporter\.mjs/u);
      assert.ok(
        body.includes(`${producer.id}.json`) ||
          body.includes('producer.evidencePath'),
        `${producer.id} implementation lacks its declared evidence path`,
      );
      assert.doesNotMatch(body, nodeSelectionArguments);
    } else {
      assert.doesNotMatch(body, playwrightSelectionArguments);
      // Evidence is prepared and normalized under the producer's own id, for
      // exactly the invocation its reporter admits.
      assert.ok(
        body.endsWith(
          `bash scripts/run-suite.sh ${producer.id} --normalize-playwright -- playwright ${producer.argv.join(' ')}`,
        ),
        `${producer.id} does not run its own config under its own id`,
      );
    }
  }
});

// HOT-FILES-1: the bounds live in the estimates file; the per-file seconds in
// each file's `// postgres-suite:` tag.
const postgresShardEstimates: ShardEstimates = {
  ...(JSON.parse(
    readFileSync('test/helpers/postgres-shard-estimates.json', 'utf8'),
  ) as Omit<ShardEstimates, 'files'>),
  files: postgresSuiteEstimates(),
};

function postgresShardLayout(): Map<string, string[]> {
  const shards = postgresShardIds.map(getReachabilityProducer);
  const layout = new Map<string, string[]>(
    shards.map(({ id }) => [id, [] as string[]]),
  );
  for (const file of globSync('test/postgres/**/*.test.ts')) {
    for (const { id, argv } of shards) {
      if (argv.some((pattern) => matchesGlob(file, pattern))) {
        layout.get(id)?.push(file);
      }
    }
  }
  return layout;
}

// CI-SPEED-1 repacked the general shards to 1..147 by hosted seconds, so no
// number is held. A number a parallel lane holds may be listed here, and only a
// listed number may be missing; delete the entry when its lane lands.
const RESERVED_POSTGRES_SHARDS = new Set<string>([]);
test('the general PostgreSQL shards are numbered 1..N without a gap', () => {
  assert.ok(postgresShardIds.length >= 20);
  const highest = Math.max(
    ...postgresShardIds.map((shard) => Number(shard.slice('postgres-'.length))),
  );
  assert.deepEqual(
    postgresShardIds,
    Array.from(
      { length: highest },
      (_, index) => `postgres-${String(index + 1)}`,
    ).filter((shard) => !RESERVED_POSTGRES_SHARDS.has(shard)),
  );
});

// The list of files a run leaves, which the download step asks, ends at 1,000:
// run 52983727577 left 1,002, and the roll-up missed the evidence of a shard
// that had passed. 40 are kept for what a run leaves beside its evidence.
test('a full run leaves fewer files than GitHub lists', () => {
  assert.ok(
    reachabilityProducers.length <= 960,
    `${String(reachabilityProducers.length)} evidence files do not fit in the list: put small files into shards with room (scripts/pack-postgres-shards.mjs --seconds, scripts/ci-times.mjs)`,
  );
});

test('no general PostgreSQL shard is estimated over its time budget', () => {
  const layout = postgresShardLayout();
  assert.ok(
    [...layout.values()].every((files) => files.length > 0),
    'a shard selected no file',
  );
  // The 120 s default belongs to the pure helper. The real layout must record
  // every file, and no record may name a file that is gone, so the table cannot
  // drift from the tree.
  const placed = new Set([...layout.values()].flat());
  const unrecorded = [...placed].filter(
    (file) => postgresShardEstimates.files[file] === undefined,
  );
  assert.deepEqual(
    unrecorded,
    [],
    'a file in a general shard has no estimate in its // postgres-suite: tag',
  );
  const stale = Object.keys(postgresShardEstimates.files).filter(
    (file) => !placed.has(file),
  );
  assert.deepEqual(
    stale,
    [],
    'an estimated file (a // postgres-suite: tag) names a suite no shard producer runs',
  );
  assert.deepEqual(shardsOverBudget(layout, postgresShardEstimates), []);
});

test('a shard whose recorded estimates sum past the budget is refused by name', () => {
  const overloaded = new Map([
    ['postgres-x', ['test/postgres/a.test.ts', 'test/postgres/b.test.ts']],
    ['postgres-y', ['test/postgres/c.test.ts']],
  ]);
  const refusals = shardsOverBudget(overloaded, {
    budgetSeconds: 100,
    singleFileShardCeilingSeconds: 1000,
    unrecordedFileSeconds: 90,
    files: { 'test/postgres/a.test.ts': 60, 'test/postgres/b.test.ts': 50 },
  });
  assert.equal(refusals.length, 1, 'only the overloaded shard is refused');
  assert.match(
    refusals[0] ?? '',
    /^postgres-x is estimated at 110 s, over the 100 s budget/u,
  );
  // An unrecorded file counts the stated default, never zero.
  assert.equal(
    estimateShards(overloaded, {
      budgetSeconds: 100,
      singleFileShardCeilingSeconds: 1000,
      unrecordedFileSeconds: 90,
      files: {},
    })[1]?.seconds,
    90,
  );
});

test('a one-file shard is held to the single-file ceiling, not the budget', () => {
  const layout = new Map([
    ['postgres-alone', ['test/postgres/heavy.test.ts']],
    ['postgres-huge', ['test/postgres/huge.test.ts']],
    ['postgres-empty', [] as string[]],
  ]);
  const refusals = shardsOverBudget(layout, {
    budgetSeconds: 100,
    singleFileShardCeilingSeconds: 300,
    unrecordedFileSeconds: 90,
    files: {
      'test/postgres/heavy.test.ts': 250,
      'test/postgres/huge.test.ts': 301,
    },
  });
  assert.equal(
    refusals.length,
    1,
    'only the shard over the ceiling is refused',
  );
  assert.throws(
    () =>
      shardsOverBudget(layout, {
        budgetSeconds: 100,
        unrecordedFileSeconds: 90,
        files: {},
      } as unknown as ShardEstimates),
    /A shard time bound is not a number: undefined/u,
  );
  assert.match(
    refusals[0] ?? '',
    /^postgres-huge is estimated at 301 s, over the 100 s budget and the 300 s single-file ceiling/u,
  );
});

test('every PostgreSQL test file runs in exactly one suite, named by its own tag', () => {
  // HOT-FILES-1 replaces the catch-all glob: membership is the tag, so a file
  // is in exactly one producer by construction, and an untagged, doubly
  // tagged or malformed file is refused by name.
  const postgresProducers = reachabilityProducers.filter(({ id }) =>
    id.startsWith('postgres-'),
  );
  const discovered = globSync('test/postgres/**/*.test.ts').sort();
  assert.ok(discovered.length > 100);
  const members = readPostgresSuiteMembers();
  const producerIds = new Set(postgresProducers.map(({ id }) => id));
  for (const { file, suite } of members) {
    assert.ok(producerIds.has(suite), `${file} names unknown suite ${suite}`);
  }
  for (const file of discovered) {
    const owners = postgresProducers.filter(({ argv }) =>
      (argv as readonly string[]).includes(file),
    );
    assert.equal(
      owners.length,
      1,
      `${file} selected by: ${owners.map(({ id }) => id).join(', ')}`,
    );
  }
  assert.deepEqual(
    postgresProducers.flatMap(({ argv }) => [...argv]).sort(),
    members.map(({ file }) => file).sort(),
  );
  for (const producer of postgresProducers) {
    assert.ok(producer.argv.length > 0, `${producer.id} runs no file`);
  }
  assert.throws(
    () =>
      parsePostgresSuiteTag(
        'test/postgres/region/a.test.ts',
        'import x;\n',
        true,
      ),
    /POSTGRES_SUITE_TAG_MISSING: test\/postgres\/region\/a\.test\.ts/u,
  );
  assert.equal(
    parsePostgresSuiteTag('test/performance/x.test.ts', 'x\n', false),
    undefined,
  );
  assert.throws(
    () =>
      parsePostgresSuiteTag(
        'test/postgres/f.test.ts',
        'import x;\n// postgres-suite: postgres-sales\n',
        true,
      ),
    /POSTGRES_SUITE_TAG_NOT_FIRST/u,
  );
  // A performance file need not carry a tag, so check it runs somewhere:
  // dropping page-budget's tag must red here, not only in check:reachability.
  for (const file of globSync('test/performance/**/*.test.ts')) {
    assert.ok(
      reachabilityProducers.some(({ argv }) =>
        (argv as readonly string[]).includes(file),
      ),
      `${file} runs in no producer`,
    );
  }
  assert.throws(
    () =>
      parsePostgresSuiteTag(
        'test/postgres/b.test.ts',
        '// postgres-suite: postgres-1 (estimate 1 s)\n// postgres-suite: postgres-2 (estimate 1 s)\n',
        true,
      ),
    /POSTGRES_SUITE_TAG_DUPLICATE/u,
  );
  assert.throws(
    () =>
      parsePostgresSuiteTag(
        'test/postgres/c.test.ts',
        '// postgres-suite: postgres-1\n',
        true,
      ),
    /POSTGRES_SUITE_TAG_NO_ESTIMATE/u,
  );
  assert.throws(
    () =>
      parsePostgresSuiteTag(
        'test/postgres/d.test.ts',
        '//postgres-suite postgres-1\n',
        true,
      ),
    /POSTGRES_SUITE_TAG_MALFORMED/u,
  );
  assert.deepEqual(
    parsePostgresSuiteTag(
      'test/postgres/e.test.ts',
      '// postgres-suite: postgres-sales\n',
      true,
    ),
    { file: 'test/postgres/e.test.ts', suite: 'postgres-sales' },
  );
});

test('the Playwright producers run every browser spec in exactly one job and report their own evidence', async () => {
  const specs = globSync('apps/web/test/browser/**/*.spec.ts')
    .map((path) => resolve(path))
    .sort();
  assert.ok(specs.length > 0, 'browser spec discovery returned zero files');
  // Chartered and not yet written: each must reach the operations job by its
  // file name alone.
  const charted = [
    'expected-receipts',
    'order-lists',
    'order-pages',
    'payables',
  ]
    .map((name) => resolve(`apps/web/test/browser/${name}.spec.ts`))
    // Once written, a chartered spec is discovered like any other; counting
    // it twice would read as two jobs.
    .filter((path) => !specs.includes(path));
  const selectedBy = new Map<string, string[]>();

  for (const { id } of reachabilityProducers.filter(
    ({ runner }) => runner === 'playwright',
  )) {
    const producer = getPlaywrightReachabilityProducer(id);
    const configPath = resolve(producer.argv[2] ?? '');
    assert.deepEqual(producer.argv, [
      'test',
      '--config',
      relative(process.cwd(), configPath),
    ]);
    const configDirectory = dirname(configPath);
    const { default: config } = (await import(
      pathToFileURL(configPath).href
    )) as { default: PlaywrightTestConfig };

    const reporters = (
      Array.isArray(config.reporter) ? config.reporter : []
    ).map(([name, options]: readonly unknown[]) => ({
      name,
      options:
        typeof options === 'object' && options !== null
          ? (options as Readonly<Record<string, unknown>>)
          : {},
    }));
    assert.ok(
      reporters.some(
        ({ name, options }) =>
          name === 'json' &&
          typeof options.outputFile === 'string' &&
          resolve(configDirectory, options.outputFile) ===
            resolve(producer.rawEvidencePath),
      ),
      `${id} does not write its raw report to ${producer.rawEvidencePath}`,
    );
    assert.ok(
      reporters.some(
        ({ name, options }) =>
          typeof name === 'string' &&
          resolve(configDirectory, name) ===
            resolve('test/helpers/playwright-unfiltered-reporter.ts') &&
          options.producer === id,
      ),
      `${id} does not check and record its run as itself`,
    );

    assert.equal(
      resolve(configDirectory, config.testDir ?? '.'),
      resolve('apps/web/test/browser'),
    );
    for (const spec of [...specs, ...charted]) {
      if (
        (config.projects ?? []).some((project) =>
          projectSelectsSpec(config, project, spec),
        )
      ) {
        selectedBy.set(spec, [...(selectedBy.get(spec) ?? []), id]);
      }
    }
  }

  for (const spec of specs) {
    assert.equal(
      selectedBy.get(spec)?.length,
      1,
      `${relative(process.cwd(), spec)} runs in ${selectedBy.get(spec)?.join(' and ') ?? 'no browser job'}`,
    );
  }
  for (const spec of charted) {
    assert.deepEqual(
      selectedBy.get(spec),
      ['browser-operations'],
      `${relative(process.cwd(), spec)} would not run in the operations job`,
    );
  }
  // Customize journeys have their own job beside the other composed journeys.
  const composed = specs.filter((spec) =>
    spec.endsWith('composed-application.spec.ts'),
  );
  assert.ok(composed.length > 0, 'no composed-application journey was found');
  const customizationJobs = new Map([
    [
      'customize-journey-screens.composed-application.spec.ts',
      'browser-customization',
    ],
    [
      'customize-journey-fields.composed-application.spec.ts',
      'browser-customization-fields',
    ],
    [
      'customize-journey-orders.composed-application.spec.ts',
      'browser-customization-orders',
    ],
    ['customize-formulas.composed-application.spec.ts', 'browser-rules'],
    ['customize-inspection.composed-application.spec.ts', 'browser-rules'],
    ['customize-rules.composed-application.spec.ts', 'browser-rules'],
  ]);
  for (const spec of composed) {
    assert.deepEqual(
      selectedBy.get(spec),
      [customizationJobs.get(basename(spec)) ?? 'browser-composed'],
      `${relative(process.cwd(), spec)} would not run in its declared composed browser job`,
    );
  }
  // The inventory and item stock specs run in a job of their own, beside the
  // operations specs rather than after them (INTEGRATION).
  const inventory = specs.filter((spec) =>
    /(?:inventory|item-stock)[^/]*\.spec\.ts$/u.test(spec),
  );
  assert.ok(inventory.length > 0, 'no inventory spec was found');
  // RUN-FASTER-1: these four take half of what the inventory job took.
  const stock = new Set([
    'inventory-replenishment.spec.ts',
    'inventory-valuation.spec.ts',
    'inventory-warehouse-mode.spec.ts',
    'item-stock.spec.ts',
  ]);
  assert.equal(
    inventory.filter((spec) => stock.has(basename(spec))).length,
    stock.size,
  );
  for (const spec of inventory) {
    assert.deepEqual(
      selectedBy.get(spec),
      [stock.has(basename(spec)) ? 'browser-stock' : 'browser-inventory'],
      `${relative(process.cwd(), spec)} would not run in its inventory job`,
    );
  }
  // BATCH-258: these four take half of what the operations job took.
  for (const name of [
    'payables',
    'price-list-pricing',
    'purchase-approvals',
    'purchase-pricing',
  ]) {
    assert.deepEqual(
      selectedBy.get(resolve(`apps/web/test/browser/${name}.spec.ts`)),
      ['browser-purchasing'],
      `${name}.spec.ts would not run in the purchasing job`,
    );
  }
  // CI-SURFACES-BALANCE-1 keeps pricing in the default Sales job.
  assert.deepEqual(
    selectedBy.get(resolve('apps/web/test/browser/order-pricing.spec.ts')),
    ['browser'],
    'order-pricing.spec.ts would not run in the default browser job',
  );
  for (const name of [
    'customer-defaults',
    'declared-list',
    'order-entry',
    'planner-map',
    'dispatch-day',
    'stage-total',
  ]) {
    assert.deepEqual(
      selectedBy.get(resolve(`apps/web/test/browser/${name}.spec.ts`)),
      ['browser-surfaces'],
      `${name}.spec.ts would not run in the surfaces job`,
    );
  }
  // A config that names no producer, or a non-Playwright one, is refused.
  assert.throws(
    () => getPlaywrightReachabilityProducer(undefined),
    /A Playwright reachability producer id is required/u,
  );
  assert.throws(
    () => getPlaywrightReachabilityProducer('unit-1'),
    /Not a Playwright reachability producer: unit-1/u,
  );
});

// A full retry has the same SHA and run ID. On run 49917708992 the
// downloader selected attempt one's postgres-15 even after attempt two
// had uploaded its own report. No attempt may consume another's evidence.
function artifactForAttempt(template: string, attempt: number): string {
  return template
    .replaceAll('${{ github.sha }}', 'a'.repeat(40))
    .replaceAll('${{ github.run_attempt }}', String(attempt));
}

test('CI assigns each executed-file artifact to one bounded download', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const aggregate = extractWorkflowJob(workflow, 'reachability');
  const batches = [
    ...aggregate.matchAll(/^ +pattern: (reachability-.*)$/gmu),
  ].map(([, pattern]) => artifactForAttempt(pattern!, 12));
  const uploads = new Set<string>();
  for (const { ciJob, id } of reachabilityProducers) {
    const job = extractWorkflowJob(workflow, ciJob)
      .replaceAll('${{ matrix.shard }}', id.slice('postgres-'.length))
      .replaceAll('${{ matrix.part }}', id.slice('unit-'.length));
    const names = [...job.matchAll(/^ +name: (reachability-.*)$/gmu)];
    assert.ok(names.length, 'no evidence upload in ' + ciJob);
    for (const [, name] of names) {
      const previous = artifactForAttempt(name!, 2);
      assert.ok(
        !batches.some((pattern) => matchesGlob(previous, pattern)),
        'download also accepts earlier attempt ' + previous,
      );
      uploads.add(artifactForAttempt(name!, 12));
    }
  }
  for (const name of uploads) {
    assert.equal(
      batches.filter((pattern) => matchesGlob(name, pattern)).length,
      1,
      'expected exactly one download for ' + name,
    );
  }
  for (const pattern of batches) {
    const size = [...uploads].filter((name) =>
      matchesGlob(name, pattern),
    ).length;
    assert.ok(
      size > 0 && size <= 32,
      'unexpected evidence batch size ' + String(size) + ' for ' + pattern,
    );
  }
});

test('language coverage downloads only the current attempt for each suite', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const language = extractWorkflowJob(workflow, 'language-coverage');
  const downloads = [
    ...language.matchAll(
      /^ +(?:name|pattern): ((?:reachability|language-coverage-receipts)-.*)$/gmu,
    ),
  ].map(([, template]) => artifactForAttempt(template!, 12));
  assert.equal(downloads.length, 5);
  // CI-SPEED-4: each unit matrix part uploads its own two artifacts.
  const jobs = [
    ...ciPartNumbers(workflow).map((part) => ({
      job: 'unit',
      part: String(part),
    })),
    { job: 'unit-walkthroughs', part: '' },
    { job: 'unit-upgrade', part: '' },
    { job: 'node-suites', part: '' },
  ];
  assert.ok(jobs.length >= 4);
  for (const { job, part } of jobs) {
    const uploads = [
      ...extractWorkflowJob(workflow, job)
        .replaceAll('${{ matrix.part }}', part)
        .matchAll(
          /^ +name: ((?:reachability|language-coverage-receipts)-.*)$/gmu,
        ),
    ];
    assert.equal(uploads.length, 2, job);
    for (const [, template] of uploads) {
      const count = (attempt: number) =>
        downloads.filter((pattern) =>
          matchesGlob(artifactForAttempt(template!, attempt), pattern),
        ).length;
      assert.equal(
        count(12),
        1,
        'missing or duplicate coverage input ' + template,
      );
      assert.equal(count(2), 0, 'stale language coverage input ' + template);
    }
  }
});

test('CI aggregates only after every evidence-producing job succeeds', () => {
  const workflow = readFileSync(workflowPath, 'utf8');
  const job = extractWorkflowJob(workflow, 'reachability');
  for (const producerJob of new Set(
    reachabilityProducers.map(({ ciJob }) => ciJob),
  )) {
    assert.match(job, new RegExp(`^ {6}- ${producerJob}$`, 'mu'));
  }
  assert.match(job, /run: corepack pnpm check:reachability/u);
  assert.match(job, /test\/helpers\/begin-reachability-run\.ts/u);
  assert.match(job, /actions\/download-artifact@[0-9a-f]{40}/u);
  assert.doesNotMatch(job, /if:\s*always\(\)/u);
  assert.match(job, /CI_JOB_RESULTS: \$\{\{ toJSON\(needs\) \}\}/u);
  assert.match(
    job,
    /run: node --import tsx \.github\/scripts\/check-ci-results\.mjs/u,
  );
  for (const required of ['security', 'quality', 'language-coverage'])
    assert.match(job, new RegExp(`^ {6}- ${required}$`, 'mu'));
  for (const [jobName, result, replay, accepted] of [
    ['postgres', 'success', 'success', true],
    ['postgres', 'skipped', 'success', false],
    ['postgres-b', 'skipped', 'success', false],
    ['postgres-b', 'failure', 'success', false],
    ['postgres-c', 'skipped', 'success', false],
    ['postgres-c', 'failure', 'success', false],
    ['postgres-d', 'skipped', 'success', false],
    ['postgres-d', 'failure', 'success', false],
    ['postgres', 'failure', 'success', false],
    ['security', 'cancelled', 'success', false],
    ['quality', 'skipped', 'success', false],
    ['unit', 'skipped', 'success', false],
    ['unit-walkthroughs', 'skipped', 'success', false],
    ['unit-upgrade', 'skipped', 'success', false],
    ['node-suites', 'skipped', 'success', false],
    ['language-coverage', 'skipped', 'success', false],
    ['postgres-composed', 'failure', 'success', false],
    ['postgres-composed', 'success', 'skipped', false],
    ['postgres-composed', 'success', 'failure', false],
  ] as const) {
    const jobs = {
      ...Object.fromEntries(
        reachabilityProducers.map((p) => [p.ciJob, { result: 'success' }]),
      ),
      select: {
        result: 'success',
        outputs: { tier: 'full', promote: 'false' },
      },
      promote: { result: 'skipped' },
      quality: { result: 'success' },
      unit: { result: 'success' },
      'unit-walkthroughs': { result: 'success' },
      'unit-upgrade': { result: 'success' },
      'node-suites': { result: 'success' },
      'language-coverage': { result: 'success' },
      security: { result: 'success' },
      postgres: { result: 'success' },
      'postgres-b': { result: 'success' },
      'postgres-c': { result: 'success' },
      'postgres-d': { result: 'success' },
      'postgres-composed': { result: 'success', outputs: { replay } },
      'postgres-composed-relation-install': {
        result: 'success',
        outputs: { replay: 'success' },
      },
      'postgres-composed-advancement': {
        result: 'success',
        outputs: { replay: 'success' },
      },
    };
    jobs[jobName].result = result;
    const run = spawnSync(
      process.execPath,
      ['--import', 'tsx', '.github/scripts/check-ci-results.mjs'],
      {
        env: { ...process.env, CI_JOB_RESULTS: JSON.stringify(jobs) },
      },
    );
    assert.equal(
      run.status === 0,
      accepted,
      `${jobName}=${result}, replay=${replay}`,
    );
  }
});

// CI-SPEED-4: `needs.unit.result` is the whole matrix's: success only when
// every part succeeded. A part that was cancelled (a timeout), skipped or
// failed leaves the roll-up, and so the gate, red on both tiers.
test('a cancelled, skipped or failed unit part makes the gate red', () => {
  for (const tier of ['quick', 'full'] as const) {
    for (const result of ['success', 'cancelled', 'skipped', 'failure']) {
      const jobs = {
        ...Object.fromEntries(
          reachabilityProducers.map((p) => [
            p.ciJob,
            { result: tier === 'quick' ? 'skipped' : 'success' },
          ]),
        ),
        select: { result: 'success', outputs: { tier, promote: 'false' } },
        promote: { result: 'skipped' },
        security: { result: 'success' },
        quality: { result: 'success' },
        unit: { result },
        'unit-walkthroughs': { result: 'success' },
        'unit-upgrade': { result: 'success' },
        'node-suites': { result: 'success' },
        'language-coverage': {
          result: tier === 'quick' ? 'skipped' : 'success',
        },
        architecture: { result: 'success' },
        'architecture-long': { result: 'success' },
        ...(tier === 'full'
          ? Object.fromEntries(
              [
                'postgres-composed',
                'postgres-composed-relation-install',
                'postgres-composed-advancement',
              ].map((job) => [
                job,
                { result: 'success', outputs: { replay: 'success' } },
              ]),
            )
          : {}),
      };
      const run = spawnSync(
        process.execPath,
        ['--import', 'tsx', '.github/scripts/check-ci-results.mjs'],
        { env: { ...process.env, CI_JOB_RESULTS: JSON.stringify(jobs) } },
      );
      if (result === 'success') {
        assert.equal(run.status, 0, run.stderr.toString());
        continue;
      }
      assert.notEqual(
        run.status,
        0,
        `a ${result} unit part passed the ${tier} gate`,
      );
      assert.match(
        run.stderr.toString(),
        new RegExp(`unit was ${result}; expected success`, 'u'),
      );
    }
  }
});

test('quick CI requires both unit suites and their combined inventory covers every unit file once', () => {
  // The unit jobs run the unit parts (the `unit` matrix, CI-SPEED-4), the
  // walkthroughs and the upgrade replays; unit-compile-perf is the walkthroughs job's own step.
  const unitProducers = [
    ...unitPartIds,
    'unit-walkthroughs',
    'unit-upgrade',
    'unit-compile-perf',
  ];
  for (const id of unitProducers)
    assert.ok(
      ['unit', 'unit-walkthroughs', 'unit-upgrade'].includes(
        getReachabilityProducer(id).ciJob,
      ),
      id,
    );
  assert.deepEqual(
    unitProducers.flatMap((id) => getReachabilityProducer(id).argv).sort(),
    globSync('test/unit/**/*.test.ts').sort(),
  );
  for (const result of ['success', 'skipped', 'failure']) {
    const jobs = {
      ...Object.fromEntries(
        reachabilityProducers.map((p) => [p.ciJob, { result: 'skipped' }]),
      ),
      select: {
        result: 'success',
        outputs: { tier: 'quick', promote: 'false' },
      },
      promote: { result: 'skipped' },
      security: { result: 'success' },
      quality: { result: 'success' },
      unit: { result: 'success' },
      'unit-walkthroughs': { result },
      'unit-upgrade': { result: 'success' },
      'node-suites': { result: 'success' },
      'language-coverage': { result: 'skipped' },
      architecture: { result: 'success' },
      'architecture-long': { result: 'success' },
    };
    const run = spawnSync(
      process.execPath,
      ['--import', 'tsx', '.github/scripts/check-ci-results.mjs'],
      { env: { ...process.env, CI_JOB_RESULTS: JSON.stringify(jobs) } },
    );
    assert.equal(run.status === 0, result === 'success', run.stderr.toString());
  }
});

test('every root test/check script is CI-invoked or explicitly justified', () => {
  // CI-SPEED-1: the generic shard step stands for each matrix shard.
  const workflow = expandUnitPartStep(
    expandPostgresShardStep(readFileSync(workflowPath, 'utf8')),
  );
  const scripts = loadScripts('package.json');
  const ciScripts = new Set(
    [...workflow.matchAll(/run:\s+corepack pnpm ([\w:-]+)/gu)].map(
      (match) => match[1] ?? '',
    ),
  );
  const governedScripts = Object.keys(scripts)
    .filter(
      (script) =>
        script === 'test' ||
        script.startsWith('test:') ||
        script.startsWith('check:'),
    )
    .sort();
  const scriptsOutsideCi = governedScripts
    .filter((script) => !ciScripts.has(script))
    .sort();

  assert.deepEqual(scriptsOutsideCi, Object.keys(rootScriptCiAllowlist).sort());
  for (const [script, justification] of Object.entries(rootScriptCiAllowlist)) {
    assert.ok(scripts[script], `allowlisted script is absent: ${script}`);
    assert.ok(
      justification.length > 0,
      `allowlisted script lacks a reason: ${script}`,
    );
  }
});

test('root test aggregate includes every CI-invoked test command and reachability checks', () => {
  // CI-SPEED-1: the generic shard step stands for each matrix shard.
  const workflow = expandUnitPartStep(
    expandPostgresShardStep(readFileSync(workflowPath, 'utf8')),
  );
  const scripts = loadScripts('package.json');
  const ciScripts = new Set(
    [...workflow.matchAll(/run:\s+corepack pnpm ([\w:-]+)/gu)].map(
      (match) => match[1] ?? '',
    ),
  );
  const requiredAggregateScripts = [...ciScripts]
    .filter(
      (script) =>
        script.startsWith('test:') ||
        script === 'check:app-release' ||
        script === 'check:demo-release' ||
        script === 'check:language-coverage' ||
        script === 'check:reachability',
    )
    .sort();
  const aggregate = scripts.test;
  assert.ok(aggregate, 'package.json is missing the root test aggregate');

  assert.deepEqual(parseAggregateScripts(aggregate), requiredAggregateScripts);
  const unitCommands = requiredAggregateScripts
    .filter((script) => script.startsWith('test:unit:'))
    .map((script) => `corepack pnpm ${script}`);
  assert.equal(
    scripts['test:unit'],
    `node scripts/run-with-test-lock.mjs shared -- bash -c '${unitCommands.join(' && ')}'`,
  );
  assert.deepEqual(
    parseAggregateScripts(
      'echo corepack pnpm test:compiler && corepack pnpm test:unit',
    ),
    ['test:unit'],
    'aggregate discovery matches whole command segments, not substrings',
  );
  // The aggregate does real work before its first suite — it mints the run
  // token, then compiles and checks two releases — and none of that was leased.
  // Its children coordinating afterwards is not the same as the aggregate
  // coordinating: one outer exclusive lease is, and the nested shared and
  // exclusive scripts already accept inherited exclusive access.
  assert.match(
    aggregate,
    /^node scripts\/run-with-test-lock\.mjs exclusive -- bash -c 'node --import tsx test\/helpers\/begin-reachability-run\.ts &&/u,
    'the aggregate must mint its run token inside one exclusive lease',
  );
  assert.match(aggregate, /test\/helpers\/run-observability-producer\.ts/u);
});

function nodeResult(
  name: string,
  file: string,
  flags: { readonly skip?: boolean; readonly todo?: boolean } = {},
) {
  return {
    type: 'test:pass' as const,
    data: {
      name,
      file,
      details: { type: 'test' },
      ...flags,
    },
  };
}

function withFixtureRepository(
  callback: (
    root: string,
    producer: ReachabilityProducer,
    evidence: SuiteEvidence,
  ) => void,
): void {
  const root = mkdtempSync(join(tmpdir(), 'reachability-fixture-'));
  try {
    const testFile = resolve(root, 'test/example.test.ts');
    mkdirSync(resolve(root, 'test-results/reachability'), { recursive: true });
    mkdirSync(resolve(root, 'test'), { recursive: true });
    writeFileSync(testFile, 'export {};\n');
    const producer: ReachabilityProducer = {
      id: 'synthetic',
      runner: 'node:test',
      command: 'synthetic command',
      argv: ['test/example.test.ts'],
      ciJob: 'synthetic',
      ciInvocation: 'synthetic command',
      evidencePath: 'test-results/reachability/synthetic.json',
      implementation: {
        kind: 'helper',
        sourcePath: 'test/helpers/synthetic.ts',
      },
    };
    beginReachabilityRun({
      repositoryRoot: root,
      environment: {},
      generateRunId: () => 'fixture-run',
    });
    const evidence: SuiteEvidence = {
      version: 2,
      suiteId: producer.id,
      runId: 'fixture-run',
      argv: producer.argv,
      runner: producer.runner,
      suiteSucceeded: true,
      files: [{ path: testFile, realResultCount: 1 }],
    };
    callback(root, producer, evidence);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function writeRawEvidence(
  root: string,
  producer: ReachabilityProducer,
  evidence: unknown,
): void {
  writeFileSync(
    resolve(root, producer.evidencePath),
    `${JSON.stringify(evidence)}\n`,
  );
}

function writeEvidence(
  root: string,
  producer: ReachabilityProducer,
  evidence: SuiteEvidence,
): void {
  writeFileSync(
    resolve(root, producer.evidencePath),
    `${JSON.stringify(evidence)}\n`,
  );
}

function loadScripts(path: string): Readonly<Record<string, string>> {
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
    scripts?: Record<string, string>;
  };
  assert.ok(manifest.scripts, `${path} is missing scripts`);
  return manifest.scripts;
}

function loadProducerImplementation(
  producer: ReachabilityProducer,
  rootScripts: Readonly<Record<string, string>>,
  webScripts: Readonly<Record<string, string>>,
): string {
  if (producer.implementation.kind === 'helper') {
    return readFileSync(producer.implementation.sourcePath, 'utf8');
  }
  const scripts =
    producer.implementation.manifestPath === 'package.json'
      ? rootScripts
      : webScripts;
  const body = scripts[producer.implementation.script];
  assert.ok(
    body,
    `missing declared producer script: ${producer.implementation.script}`,
  );
  return body;
}

function extractWorkflowJob(workflow: string, jobName: string): string {
  const lines = workflow.split(/\r?\n/u);
  const start = lines.findIndex((line) => line === `  ${jobName}:`);
  assert.notEqual(start, -1, `CI is missing job: ${jobName}`);
  const end = lines.findIndex(
    (line, index) => index > start && /^ {2}\w[\w-]*:$/u.test(line),
  );
  return lines.slice(start, end === -1 ? undefined : end).join('\n');
}

/**
 * Whether a project runs a spec, read as Playwright 1.61 reads it: the
 * project's pattern over the config's, each regular expression tested against
 * the absolute path, and no testMatch meaning every spec under testDir. Only
 * regular expressions are modelled; anything else fails rather than guessed.
 */
function projectSelectsSpec(
  config: PlaywrightTestConfig,
  project: NonNullable<PlaywrightTestConfig['projects']>[number],
  spec: string,
): boolean {
  assert.equal(
    project.testDir,
    undefined,
    `project ${String(project.name)} sets its own testDir`,
  );
  const match = project.testMatch ?? config.testMatch;
  const ignore = project.testIgnore ?? config.testIgnore;
  return (
    (match === undefined || patternMatchesSpec(match, spec)) &&
    (ignore === undefined || !patternMatchesSpec(ignore, spec))
  );
}

function patternMatchesSpec(pattern: unknown, spec: string): boolean {
  if (Array.isArray(pattern))
    return pattern.some((item) => patternMatchesSpec(item, spec));
  assert.ok(
    pattern instanceof RegExp,
    `unmodelled Playwright file pattern: ${String(pattern)}`,
  );
  return pattern.test(spec);
}

function parseAggregateScripts(command: string): string[] {
  return command
    .split(/\s*&&\s*/u)
    .map((segment) => /^corepack pnpm ([\w:-]+)$/u.exec(segment.trim())?.[1])
    .filter((script): script is string => script !== undefined)
    .sort();
}

test('a failed browser job keeps Playwright traces (CI-7)', () => {
  const workflow = readFileSync('.github/workflows/ci.yml', 'utf8');
  const job = extractWorkflowJob(workflow, 'browser');
  assert.match(
    job,
    /- name: Retain browser failure traces\n {8}if: failure\(\)\n {8}uses: actions\/upload-artifact@[0-9a-f]{40} # v4\n {8}with:\n {10}name: browser-failure-traces-\$\{\{ github\.sha \}\}\n {10}path: apps\/web\/test-results\/\n/u,
  );
});

test('packShards places every file once and keeps fixed shards', () => {
  const estimates: ShardEstimates = {
    budgetSeconds: 100,
    singleFileShardCeilingSeconds: 200,
    unrecordedFileSeconds: 10,
    files: { a: 90, b: 60, c: 50, d: 40, e: 5 },
  };
  const bins = packShards(
    estimates,
    ['a', 'b', 'c', 'd'],
    3,
    new Map([[3, ['e']]]),
  );
  assert.equal(bins.length, 3);
  assert.deepEqual(bins.flat().sort(), ['a', 'b', 'c', 'd', 'e']);
  assert.ok(bins[2]?.includes('e'));
  assert.throws(() => packShards(estimates, ['a'], 0));
});
