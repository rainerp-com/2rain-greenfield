// MERGE-TOOLING-1: scripts/regen-shared.mjs regenerates each shared derived
// value from the tree, renumbers a branch's migrations after main, and --check
// reds when a committed value differs from what the tree generates.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

import {
  regenClassified,
  regenerate,
  regenHygiene,
  regenPackage,
  regenProducers,
  regenTableCount,
} from '../../scripts/regen-shared.mjs';

const SCRIPT = resolve('scripts/regen-shared.mjs');

const HYGIENE = `const suiteDefinitions = [
  {
    discoveryPattern: 'test/unit/**/*.test.ts',
    expectedFiles: [
      'test/unit/a.test.ts',
      'test/unit/gone.test.ts',
    ],
    script: 'test:unit',
  },
  {
    discoveryPattern: 'test/compiler/**/*.test.ts',
    excludedFiles: ['test/compiler/slow.test.ts'],
    expectedFiles: ['test/compiler/c.test.ts'],
    script: 'test:compiler',
  },
] as const;
`;

const PRODUCERS = `export const reachabilityProducers = [
  nodeProducer('unit', 'unit', 'test:unit', [
    'test/unit/b.test.ts',
    'test/unit/gone.test.ts',
    'test/unit/a.test.ts',
  ]),
  nodeProducer('compiler', 'node-suites', 'test:compiler', [
    'test/compiler/c.test.ts',
  ]),
  nodeProducer('integration', 'node-suites', 'test:integration', [
    'test/integration/**/*.test.ts',
  ]),
] as const;
`;

const pkg = (unit: string) =>
  JSON.stringify(
    {
      name: 'fixture',
      scripts: {
        'test:unit': `bash run.sh unit -- node --test ${unit}`,
        'test:compiler':
          'bash run.sh compiler -- node --test test/compiler/c.test.ts',
        'test:integration': 'node --test "test/integration/**/*.test.ts"',
      },
    },
    null,
    2,
  ) + '\n';

const LIVE_TARGET = `export function analyse(migrations: unknown[], entries: unknown[]) {
  return { classified: migrations.length * 100 + entries.length };
}

/** Classified migration-targeted entries on this tip. */
const CLASSIFIED = 7;
`;

const manifest = (count: number, tables: number) =>
  `{
  "schemaVersion": "x",
  "expectedTableCount": ${String(count)},
  "tables": [${Array.from({ length: tables }, (_, index) => `{ "table": "t${String(index)}" }`).join(', ')}]
}
`;

const ON = JSON.stringify({
  enabled: true,
  switches: { mergeTimeRenumbering: true },
  version: 1,
});

function fixture(
  t: { after: (fn: () => void) => void },
  files: Record<string, string>,
) {
  const root = mkdtempSync(join(tmpdir(), 'regen-shared-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const write = (entries: Record<string, string>) => {
    for (const [path, body] of Object.entries(entries)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), body);
    }
  };
  const run = (...args: string[]) => {
    const result = spawnSync('git', ['-C', root, ...args], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  write(files);
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const cli = (...args: string[]) =>
    spawnSync(process.execPath, [SCRIPT, ...args], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, NORTH_STAR_BUILD_MODE: '' },
    });
  return { cli, read, root, run, write };
}

/** A tree where every derived value is current. */
const CURRENT = {
  'test/architecture/repository-hygiene.test.ts': HYGIENE.replace(
    "      'test/unit/gone.test.ts',\n",
    "      'test/unit/b.test.ts',\n",
  ),
  'test/helpers/reachability-producers.ts': PRODUCERS.replace(
    "    'test/unit/gone.test.ts',\n",
    '',
  ),
  'package.json': pkg('test/unit/b.test.ts test/unit/a.test.ts'),
  'test/architecture/expected-red-live-target.test.ts': LIVE_TARGET.replace(
    'CLASSIFIED = 7',
    'CLASSIFIED = 101',
  ),
  'test/architecture/tenant-completeness.manifest.json': manifest(2, 2),
  'test/unit/a.test.ts': '',
  'test/unit/b.test.ts': '',
  'test/compiler/c.test.ts': '',
  'test/compiler/slow.test.ts': '',
  'db/migrations/0001_a.sql': 'CREATE TABLE a (id int);\n',
  'test/evidence/X.expected-red.json': JSON.stringify({
    entries: [{ file: 'db/migrations/0001_a.sql' }, { file: 'package.json' }],
  }),
};

test('hygiene inventory: each expectedFiles is the sorted glob, in its own array style', (t) => {
  const tree = fixture(t, { ...CURRENT, 'test/unit/new.test.ts': '' });
  assert.equal(
    regenHygiene(tree.root, HYGIENE),
    HYGIENE.replace(
      "      'test/unit/gone.test.ts',\n",
      "      'test/unit/b.test.ts',\n      'test/unit/new.test.ts',\n",
    ),
  );
});

test('reachability order: kept order, missing files dropped, new files appended sorted, globs untouched', (t) => {
  const tree = fixture(t, {
    ...CURRENT,
    'test/unit/z.test.ts': '',
    'test/unit/m.test.ts': '',
  });
  assert.equal(
    regenProducers(
      tree.root,
      PRODUCERS,
      CURRENT['test/architecture/repository-hygiene.test.ts'],
    ),
    PRODUCERS.replace(
      "    'test/unit/gone.test.ts',\n    'test/unit/a.test.ts',\n",
      "    'test/unit/a.test.ts',\n    'test/unit/m.test.ts',\n    'test/unit/z.test.ts',\n",
    ),
  );
});

test('package scripts: a hand-misordered test:unit list follows the producer order; the rest of the file keeps its bytes', (t) => {
  const tree = fixture(t, CURRENT);
  const misordered = pkg('test/unit/a.test.ts test/unit/b.test.ts');
  assert.equal(regenPackage(tree.root, misordered), CURRENT['package.json']);
  assert.equal(
    regenPackage(tree.root, CURRENT['package.json']),
    CURRENT['package.json'],
  );
});

test('CLASSIFIED comes from the gate analyser over this tree', (t) => {
  const tree = fixture(t, CURRENT);
  const text = LIVE_TARGET;
  assert.match(regenClassified(tree.root, text), /^const CLASSIFIED = 101;$/mu);
});

test('expectedTableCount is the number of classified tables', (t) => {
  const tree = fixture(t, CURRENT);
  assert.equal(regenTableCount(tree.root, manifest(9, 3)), manifest(3, 3));
});

test('--check passes on a current tree and writes nothing', (t) => {
  const tree = fixture(t, CURRENT);
  const result = tree.cli('--check');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(regenerate(tree.root, { check: true }), []);
});

test('expected-red control: --check reds on a hand-misordered list, naming the file, and the regenerate fixes it', (t) => {
  const tree = fixture(t, {
    ...CURRENT,
    'package.json': pkg('test/unit/a.test.ts test/unit/b.test.ts'),
  });
  const red = tree.cli('--check');
  assert.equal(red.status, 1);
  assert.match(
    red.stderr,
    /package\.json \(package-scripts\) differs from what the tree generates/u,
  );
  assert.equal(
    tree.read('package.json'),
    pkg('test/unit/a.test.ts test/unit/b.test.ts'),
    '--check wrote',
  );
  const fix = tree.cli();
  assert.equal(fix.status, 0, fix.stderr);
  assert.equal(tree.read('package.json'), CURRENT['package.json']);
  assert.equal(tree.cli('--check').status, 0);
});

test('--after-merge: two new branch migrations behind a main that gained one follow main, with every reference', (t) => {
  const tree = fixture(t, { ...CURRENT, 'build-mode.json': ON });
  tree.run('init', '-q', '-b', 'main');
  tree.run('config', 'user.email', 'fixture@example.invalid');
  tree.run('config', 'user.name', 'fixture');
  tree.run('add', '.');
  tree.run('commit', '-qm', 'base');
  tree.run('checkout', '-qb', 'packet');
  tree.write({
    'db/migrations/0002_packet.sql': 'CREATE TABLE p (id int);\n',
    'db/migrations/0003_packet_two.sql': 'CREATE TABLE q (id int);\n',
    'test/evidence/P.expected-red.json': JSON.stringify({
      entries: [{ file: 'db/migrations/0003_packet_two.sql' }],
    }),
  });
  tree.run('add', '.');
  tree.run('commit', '-qm', 'packet');
  tree.run('checkout', '-q', 'main');
  tree.write({
    'db/migrations/0002_main_side.sql': 'CREATE TABLE m (id int);\n',
  });
  tree.run('add', '.');
  tree.run('commit', '-qm', 'main moved');
  tree.run('checkout', '-q', 'packet');
  tree.run('merge', '-q', '--no-edit', 'main');

  const result = tree.cli('--after-merge', 'main');
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(join(tree.root, 'db/migrations')).sort(), [
    '0001_a.sql',
    '0002_main_side.sql',
    '0003_packet.sql',
    '0004_packet_two.sql',
  ]);
  assert.match(
    tree.read('test/evidence/P.expected-red.json'),
    /db\/migrations\/0004_packet_two\.sql/u,
  );
  // Three more migrations, one more classified entry: CLASSIFIED followed.
  assert.match(
    tree.read('test/architecture/expected-red-live-target.test.ts'),
    /^const CLASSIFIED = 402;$/mu,
  );
  assert.match(result.stdout, /regenerated .*expected-red-live-target/u);
  assert.match(result.stdout, /evidence\.yml/u);
  const again = tree.cli('--check');
  assert.equal(again.status, 0, again.stderr);
});

test('the committed tree is what regen-shared generates', () => {
  const stale = regenerate(process.cwd(), { check: true });
  assert.deepEqual(
    stale.map(({ name, path }) => `${path} (${name})`),
    [],
    'shared derived values are stale: run node scripts/regen-shared.mjs',
  );
});
