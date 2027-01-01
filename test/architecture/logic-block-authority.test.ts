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
  // RING-1: holds an answer against what the program states. It is handed
  // values and runs nothing; what it imports is pinned below.
  'packages/postgres-provider/src/code-ring-held.ts',
  // CODE-ROOM-1: where it runs, said by the process; it knows no socket.
  'packages/postgres-provider/src/company-code-place.ts',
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
  // COMPANY-RULES-1: and the file that asks a company rule for a person's
  // press, which is handed values and reaches no database, gateway or kernel.
  const callers = execFileSync(
    'git',
    [
      'grep',
      '-l',
      '-E',
      'evaluateApprovedLogicBlock|applyLogicBlockUses|evaluateCompiledLogicBlock|runLogicBlockIsolate|runCompanyCode',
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
    [
      // CODE-READ-1: and the file that answers a company's own query, which is
      // handed what was read and reaches no database, gateway or kernel.
      // CODE-ROOM-1: and the check of a draft, whose program and values are only
      // compared with the draft's own examples.
      'packages/postgres-provider/src/company-code-check.ts',
      'packages/postgres-provider/src/company-query-run.ts',
      'packages/postgres-provider/src/company-rule-press.ts',
      'packages/postgres-provider/src/drawing-run.ts',
      'packages/postgres-provider/src/module-runtime-interpreter.ts',
    ],
    'a logic block runs outside the record save',
  );
  const held = 'packages/postgres-provider/src/code-ring-held.ts';
  assert.deepEqual(
    specifiers(held).sort(),
    ['./logic-block-runtime.js', '@north-star/canonical-model'],
    'the file that holds a program to its statement reaches more than that',
  );
  assert.doesNotMatch(
    readFileSync(join(ROOT, held), 'utf8'),
    /evaluateApprovedLogicBlock|applyLogicBlockUses|runLogicBlockIsolate|runCompanyCode/u,
    'the file that holds a program to its statement runs one',
  );
  // CODE-SCREEN-1: and the file that runs a drawing over rows a page has read
  // and closed. It is handed values and gives a picture; it reaches no more.
  assert.deepEqual(
    [
      ...new Set(specifiers('packages/postgres-provider/src/drawing-run.ts')),
    ].sort(),
    [
      '../../runtime/src/drawings.js',
      './logic-block-binding.js',
      './logic-block-runtime.js',
      '@north-star/canonical-model',
    ],
    'the file that runs a drawing reaches more than the drawing',
  );
  assert.deepEqual(
    [...new Set(specifiers('packages/runtime/src/drawings.ts'))].sort(),
    ['../../canonical-model/src/index.js', './request-runtime-view.js'],
    'the words of a drawing reach more than its kinds',
  );
  assert.deepEqual(
    [
      ...new Set(
        specifiers('packages/postgres-provider/src/company-rule-press.ts'),
      ),
    ].sort(),
    [
      '../../canonical-model/src/linked-step.js',
      '../../runtime/src/company-rules.js',
      './logic-block-binding.js',
      './logic-block-runtime.js',
      '@north-star/canonical-model',
      'node:crypto',
    ],
    'the file that asks a company rule reaches more than the rule',
  );
  assert.deepEqual(
    [
      ...new Set(
        specifiers('packages/postgres-provider/src/company-query-run.ts'),
      ),
    ].sort(),
    [
      '../../canonical-model/src/company-code.js',
      '../../canonical-model/src/company-query.js',
      './logic-block-binding.js',
      './logic-block-runtime.js',
      '@north-star/canonical-model',
      'node:crypto',
    ],
    'the file that answers a query reaches more than what it is handed',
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

/**
 * SANDBOXED-LOGIC-2 second review (controls): approval re-checks every
 * calculation use against the candidate it would make live, and refuses
 * before the release is admitted or approved. In-process, a single draft's
 * approval reproduces exactly the candidate the drafting check passed (a
 * tampered draft fails lineage reproduction first), so the re-check guards
 * drafts recorded by an earlier build and upgrade replays; its presence and
 * order are read here from source.
 */
test('approval refuses a calculation use the candidate cannot meet before it admits or approves the release', () => {
  const file = 'packages/postgres-provider/src/customization-service.ts';
  const source = ts.createSourceFile(
    file,
    readFileSync(join(ROOT, file), 'utf8'),
    ts.ScriptTarget.ES2022,
    true,
  );
  // OWNER-SEAT-2 moved the one approval body to `#approveOrStage`, which the
  // direct approval and a staged upgrade share; neither may go around it.
  const methods = new Map<string, ts.MethodDeclaration>();
  const findMethods = (node: ts.Node) => {
    if (ts.isMethodDeclaration(node) && node.body)
      methods.set(node.name.getText(source), node);
    ts.forEachChild(node, findMethods);
  };
  findMethods(source);
  for (const entrance of ['approve', 'prepareUpgradeReview'])
    assert.match(
      methods.get(entrance)?.body?.getText(source) ?? '',
      /^\{\s*return this\.#approveOrStage\(/u,
      `${entrance} does not go straight to the shared approval body`,
    );
  const approve = methods.get('#approveOrStage');
  assert.ok(approve?.body, 'no shared approval body');
  let check: number | undefined;
  let refusal: number | undefined;
  let firstAdmission: number | undefined;
  const visit = (node: ts.Node) => {
    if (
      ts.isVariableDeclaration(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'useIssues' &&
      node.initializer &&
      ts.isCallExpression(node.initializer) &&
      node.initializer.expression.getText(source) === 'logicBlockUseIssues' &&
      node.initializer.arguments.every((argument) =>
        /\bcandidate\b/u.test(argument.getText(source)),
      )
    )
      check = node.getStart(source);
    if (
      ts.isIfStatement(node) &&
      node.expression.getText(source) === 'useIssues.length' &&
      ts.isThrowStatement(node.thenStatement) &&
      ts.isNewExpression(node.thenStatement.expression) &&
      node.thenStatement.expression.expression.getText(source) ===
        'CustomizationServiceRefusal' &&
      node.thenStatement.expression.arguments?.[0]?.getText(source) ===
        "'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED'"
    )
      refusal = node.getStart(source);
    if (
      ts.isCallExpression(node) &&
      [
        'admit',
        'approveReleaseWithoutStorageTransition',
        'approveModuleRelease',
      ].includes(node.expression.getText(source))
    )
      firstAdmission = Math.min(
        firstAdmission ?? Number.POSITIVE_INFINITY,
        node.getStart(source),
      );
    ts.forEachChild(node, visit);
  };
  visit(approve.body);
  assert.ok(
    check !== undefined && refusal !== undefined && check < refusal,
    'approval did not re-check a calculation use it would make live',
  );
  assert.ok(
    firstAdmission !== undefined && refusal < firstAdmission,
    'approval admits or approves the release before re-checking its calculation uses',
  );
});
