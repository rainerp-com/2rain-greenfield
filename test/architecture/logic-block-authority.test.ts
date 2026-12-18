/**
 * SANDBOXED-LOGIC-1: a logic block's output cannot reach a posting, approval
 * or any write except through the platform's normal operations, because the
 * code that runs a block reaches nothing that reads, writes, posts or
 * approves. This reads the import graph from source; it never loads it.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import test from 'node:test';

import ts from 'typescript';

const ROOT = process.cwd();
const ENTRY = [
  'packages/postgres-provider/src/logic-block.ts',
  'packages/postgres-provider/src/logic-block-isolate-worker.ts',
  'packages/postgres-provider/src/logic-block-binding.ts',
];
const ALLOWED_FILES = new Set([
  'packages/postgres-provider/src/logic-block.ts',
  'packages/postgres-provider/src/logic-block-runtime.ts',
  'packages/postgres-provider/src/logic-block-binding.ts',
  'packages/postgres-provider/src/logic-block-compile.ts',
  'packages/postgres-provider/src/logic-block-isolate-worker.ts',
]);
/** Pure packages: the canonical model (no I/O), the compiler, the engine. */
const ALLOWED_PACKAGES = new Set([
  '@north-star/canonical-model',
  'typescript',
  'quickjs-emscripten',
  'node:module',
  'node:url',
  'node:worker_threads',
  'node:perf_hooks',
  // The worker loads the engine its parent resolved from quickjs-emscripten.
  '<dynamic:data.engine>',
]);

function specifiers(file: string): string[] {
  const source = ts.createSourceFile(
    file,
    readFileSync(join(ROOT, file), 'utf8'),
    ts.ScriptTarget.ES2022,
    true,
  );
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    )
      found.push(node.moduleSpecifier.text);
    if (
      ts.isCallExpression(node) &&
      (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
        (ts.isIdentifier(node.expression) &&
          node.expression.text === 'require'))
    )
      found.push(
        node.arguments[0] && ts.isStringLiteral(node.arguments[0])
          ? node.arguments[0].text
          : `<dynamic:${node.arguments[0]?.getText(source) ?? ''}>`,
      );
    if (
      ts.isNewExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'URL' &&
      node.arguments?.[0] &&
      ts.isTemplateExpression(node.arguments[0])
    )
      found.push(`<worker:${node.arguments[0].head.text}>`);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

/** Every source file and package reachable from `entry` by static import. */
function graph(entry: readonly string[]) {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const queue = [...entry];
  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file) || !file.endsWith('.ts')) continue;
    seen.add(file);
    let found: string[];
    try {
      found = specifiers(file);
    } catch {
      continue;
    }
    for (const specifier of found) {
      if (specifier.startsWith('<')) continue;
      if (specifier.startsWith('.'))
        queue.push(
          relative(ROOT, resolve(ROOT, dirname(file), specifier)).replace(
            /\.js$/u,
            '.ts',
          ),
        );
      else packages.add(specifier);
    }
  }
  return { seen, packages };
}

const COMPILE_ONLY = [
  'packages/postgres-provider/src/logic-block.ts',
  'packages/postgres-provider/src/logic-block-compile.ts',
];

test('the serving process runs only the stored program: the save path never loads the logic block compiler', () => {
  // SANDBOXED-LOGIC-2: tenant TypeScript is compiled in the sandbox child at
  // drafting and approval; the record save path and the block runtime reach
  // neither the compiler half nor the TypeScript package.
  const runtime = graph([
    'packages/postgres-provider/src/logic-block-runtime.ts',
    'packages/postgres-provider/src/logic-block-binding.ts',
  ]);
  assert.ok(
    !runtime.packages.has('typescript') &&
      COMPILE_ONLY.every((file) => !runtime.seen.has(file)),
    'the logic block runtime loads the compiler',
  );
  const save = graph([
    'packages/postgres-provider/src/module-runtime-interpreter.ts',
  ]);
  assert.ok(
    save.seen.has('packages/postgres-provider/src/logic-block-runtime.ts'),
    'the record save path does not run approved blocks',
  );
  assert.deepEqual(
    COMPILE_ONLY.filter((file) => save.seen.has(file)),
    [],
    'the record save path loads the logic block compiler',
  );
});

test('a block runs only in the record save, before the write: never in the posting kernel', () => {
  // SANDBOXED-LOGIC-2: the only callers of the block runtime outside the
  // block engine are the record save hook; a posted amount is the stored,
  // validated value the kernel reads, never a block's live output.
  const callers = execFileSync(
    'git',
    [
      'grep',
      '-l',
      '-E',
      'evaluateApprovedLogicBlock|applyLogicBlockUses|evaluateCompiledLogicBlock|runLogicBlockIsolate',
      '--',
      'packages',
      'apps',
    ],
    { cwd: ROOT, encoding: 'utf8' },
  )
    .split('\n')
    .filter(Boolean)
    .filter((file) => !ALLOWED_FILES.has(file));
  assert.deepEqual(
    callers,
    ['packages/postgres-provider/src/module-runtime-interpreter.ts'],
    'a logic block runs outside the record save',
  );
  for (const file of [
    'packages/postgres-provider/src/inventory-posting-service.ts',
    'packages/postgres-provider/src/stock-serializer.ts',
  ])
    assert.deepEqual(
      specifiers(file).filter((specifier) => /logic-block/u.test(specifier)),
      [],
      'the posting kernel reaches logic block code',
    );
});

test('the code that runs a logic block reaches nothing that reads, writes, posts or approves', () => {
  const seen = new Set<string>();
  const packages = new Set<string>();
  const queue = [...ENTRY];
  while (queue.length) {
    const file = queue.shift()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const specifier of specifiers(file)) {
      if (specifier.startsWith('<worker:./logic-block-isolate-worker.'))
        continue;
      if (specifier.startsWith('.')) {
        queue.push(
          relative(ROOT, resolve(ROOT, dirname(file), specifier)).replace(
            /\.js$/u,
            '.ts',
          ),
        );
      } else {
        packages.add(specifier);
      }
    }
  }
  assert.deepEqual(
    [...seen].filter((file) => !ALLOWED_FILES.has(file)),
    [],
    'logic block code imports platform code beyond the block engine',
  );
  assert.deepEqual(
    [...packages].filter((name) => !ALLOWED_PACKAGES.has(name)),
    [],
    'logic block code imports a package beyond the pure engine',
  );
});
