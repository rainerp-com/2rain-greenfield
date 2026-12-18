// DEV-SPEED-1: scripts/affected-tests.mjs maps changed files to the test files
// that can observe them, and answers "all" whenever it cannot prove less.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';

import {
  buildGraph,
  selectAffected,
  type Selection,
} from '../../scripts/affected-tests.mjs';

const TREE: Record<string, string> = {
  'packages/lib/package.json': JSON.stringify({
    name: '@x/lib',
    exports: { '.': './src/index.ts', './extra': './src/extra.ts' },
  }),
  'packages/lib/src/index.ts': "export * from './core.js';\n",
  'packages/lib/src/core.ts': 'export const core = 1;\n',
  'packages/lib/src/extra.ts': 'export const extra = 2;\n',
  'packages/lib/src/lonely.ts': 'export const lonely = 3;\n',
  // Product code naming a folder observes its data, not its code.
  'packages/lib/src/names.ts': "export const where = 'apps/';\n",
  'apps/web/src/page.ts': 'export const page = 1;\n',
  'apps/web/release/app.json': '{}\n',
  'db/migrations/0001_a.sql': 'select 1;\n',
  'docs/notes.md': '# notes\n',
  'test/helpers/db.ts':
    "export const migrations = 'db/migrations';\nexport const worker = 'guard.mjs';\n",
  'test/helpers/guard.mjs': 'process.exit(0);\n',
  'test/unit/core.test.ts': "import { core } from '@x/lib';\nvoid core;\n",
  'test/unit/extra.test.ts':
    "import { extra } from '@x/lib/extra';\nvoid extra;\n",
  'test/unit/names.test.ts':
    "import { where } from '../../packages/lib/src/names.js';\nvoid where;\n",
  'test/postgres/db.test.ts':
    "// postgres-suite: postgres-1 (estimate 10 s)\nimport { migrations } from '../helpers/db.js';\nvoid migrations;\n",
  'test/architecture/scan.test.ts':
    "const root = 'apps/web/src';\nvoid root;\n",
};

function withTree(run: (root: string) => void) {
  const root = mkdtempSync(join(tmpdir(), 'affected-tests-'));
  try {
    for (const [path, text] of Object.entries(TREE)) {
      mkdirSync(dirname(join(root, path)), { recursive: true });
      writeFileSync(join(root, path), text);
    }
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function select(root: string, ...paths: string[]): Selection {
  return selectAffected(
    buildGraph(root, Object.keys(TREE)),
    paths.map((path) => ({ path, status: 'M' })),
  );
}

function tests(selection: Selection): readonly string[] {
  assert.equal(selection.all, false, JSON.stringify(selection));
  return selection.all ? [] : selection.tests;
}

test('a source change selects exactly the tests that import it, through re-exports and package exports', () => {
  withTree((root) => {
    assert.deepEqual(tests(select(root, 'packages/lib/src/core.ts')), [
      'test/architecture/scan.test.ts',
      'test/unit/core.test.ts',
    ]);
    assert.deepEqual(tests(select(root, 'packages/lib/src/extra.ts')), [
      'test/architecture/scan.test.ts',
      'test/unit/extra.test.ts',
    ]);
  });
});

test('declared data dependencies select their readers: a migration, a spawned worker, a scanned folder', () => {
  withTree((root) => {
    assert.deepEqual(tests(select(root, 'db/migrations/0001_a.sql')), [
      'test/architecture/scan.test.ts',
      'test/postgres/db.test.ts',
    ]);
    assert.deepEqual(tests(select(root, 'test/helpers/guard.mjs')), [
      'test/architecture/scan.test.ts',
      'test/postgres/db.test.ts',
    ]);
    assert.deepEqual(tests(select(root, 'apps/web/src/page.ts')), [
      'test/architecture/scan.test.ts',
    ]);
  });
});

test('a folder named by product code makes its data observable but not its code', () => {
  withTree((root) => {
    assert.deepEqual(tests(select(root, 'apps/web/release/app.json')), [
      'test/architecture/scan.test.ts',
      'test/unit/names.test.ts',
    ]);
    assert.ok(
      !tests(select(root, 'apps/web/src/page.ts')).includes(
        'test/unit/names.test.ts',
      ),
    );
  });
});

test('anything it cannot prove narrow selects all, and an unread Markdown file selects only the architecture tests', () => {
  withTree((root) => {
    const graph = buildGraph(root, Object.keys(TREE));
    for (const [change, reason] of [
      [
        { path: 'packages/lib/src/core.ts', status: 'D' },
        'D packages/lib/src/core.ts',
      ],
      [
        { path: 'packages/lib/package.json', status: 'M' },
        'packages/lib/package.json',
      ],
      [{ path: 'pnpm-lock.yaml', status: 'M' }, 'pnpm-lock.yaml'],
      [
        { path: '.github/workflows/ci.yml', status: 'M' },
        '.github/workflows/ci.yml',
      ],
      [
        { path: 'packages/lib/src/lonely.ts', status: 'A' },
        'no test reaches packages/lib/src/lonely.ts',
      ],
    ] as const)
      assert.deepEqual(selectAffected(graph, [change]), { all: true, reason });
    assert.deepEqual(tests(select(root, 'docs/notes.md')), [
      'test/architecture/scan.test.ts',
    ]);
  });
});

test('on this repository a helper change selects its own suites and leaves unrelated unit tests out', () => {
  const selection = selectAffected(buildGraph(), [
    { path: 'test/helpers/staff-fresh-inflow.ts', status: 'M' },
  ]);
  const selected = tests(selection);
  assert.ok(selected.includes('test/postgres/staff-fresh-inflow.test.ts'));
  assert.ok(selected.includes('test/postgres/staff-booked-inflow.test.ts'));
  assert.ok(!selected.includes('test/unit/commercial-amounts.test.ts'));
});

test('every narrowed answer carries every architecture test, even one no edge reaches', () => {
  withTree((root) => {
    const listed = [...Object.keys(TREE), 'test/architecture/blind.test.ts'];
    writeFileSync(
      join(root, 'test/architecture/blind.test.ts'),
      "const dir = ['pack', 'ages'].join('');\nvoid dir;\n",
    );
    const selection = selectAffected(buildGraph(root, listed), [
      { path: 'packages/lib/src/core.ts', status: 'M' },
    ]);
    assert.deepEqual(tests(selection), [
      'test/architecture/blind.test.ts',
      'test/architecture/scan.test.ts',
      'test/unit/core.test.ts',
    ]);
  });
});
