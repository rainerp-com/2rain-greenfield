"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * SANDBOXED-LOGIC-1: a logic block's output cannot reach a posting, approval
 * or any write except through the platform's normal operations, because the
 * code that runs a block reaches nothing that reads, writes, posts or
 * approves. This reads the import graph from source; it never loads it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const typescript_1 = __importDefault(require("typescript"));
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
function specifiers(file) {
    const source = typescript_1.default.createSourceFile(file, (0, node_fs_1.readFileSync)((0, node_path_1.join)(ROOT, file), 'utf8'), typescript_1.default.ScriptTarget.ES2022, true);
    const found = [];
    const visit = (node) => {
        if ((typescript_1.default.isImportDeclaration(node) || typescript_1.default.isExportDeclaration(node)) &&
            node.moduleSpecifier &&
            typescript_1.default.isStringLiteral(node.moduleSpecifier))
            found.push(node.moduleSpecifier.text);
        if (typescript_1.default.isCallExpression(node) &&
            (node.expression.kind === typescript_1.default.SyntaxKind.ImportKeyword ||
                (typescript_1.default.isIdentifier(node.expression) &&
                    node.expression.text === 'require')))
            found.push(node.arguments[0] && typescript_1.default.isStringLiteral(node.arguments[0])
                ? node.arguments[0].text
                : `<dynamic:${node.arguments[0]?.getText(source) ?? ''}>`);
        if (typescript_1.default.isNewExpression(node) &&
            typescript_1.default.isIdentifier(node.expression) &&
            node.expression.text === 'URL' &&
            node.arguments?.[0] &&
            typescript_1.default.isTemplateExpression(node.arguments[0]))
            found.push(`<worker:${node.arguments[0].head.text}>`);
        typescript_1.default.forEachChild(node, visit);
    };
    visit(source);
    return found;
}
/** Every source file and package reachable from `entry` by static import. */
function graph(entry) {
    const seen = new Set();
    const packages = new Set();
    const queue = [...entry];
    while (queue.length) {
        const file = queue.shift();
        if (seen.has(file) || !file.endsWith('.ts'))
            continue;
        seen.add(file);
        let found;
        try {
            found = specifiers(file);
        }
        catch {
            continue;
        }
        for (const specifier of found) {
            if (specifier.startsWith('<'))
                continue;
            if (specifier.startsWith('.'))
                queue.push((0, node_path_1.relative)(ROOT, (0, node_path_1.resolve)(ROOT, (0, node_path_1.dirname)(file), specifier)).replace(/\.js$/u, '.ts'));
            else
                packages.add(specifier);
        }
    }
    return { seen, packages };
}
const COMPILE_ONLY = [
    'packages/postgres-provider/src/logic-block.ts',
    'packages/postgres-provider/src/logic-block-compile.ts',
];
(0, node_test_1.default)('the serving process runs only the stored program: the save path never loads the logic block compiler', () => {
    // SANDBOXED-LOGIC-2: tenant TypeScript is compiled in the sandbox child at
    // drafting and approval; the record save path and the block runtime reach
    // neither the compiler half nor the TypeScript package.
    const runtime = graph([
        'packages/postgres-provider/src/logic-block-runtime.ts',
        'packages/postgres-provider/src/logic-block-binding.ts',
    ]);
    strict_1.default.ok(!runtime.packages.has('typescript') &&
        COMPILE_ONLY.every((file) => !runtime.seen.has(file)), 'the logic block runtime loads the compiler');
    const save = graph([
        'packages/postgres-provider/src/module-runtime-interpreter.ts',
    ]);
    strict_1.default.ok(save.seen.has('packages/postgres-provider/src/logic-block-runtime.ts'), 'the record save path does not run approved blocks');
    strict_1.default.deepEqual(COMPILE_ONLY.filter((file) => save.seen.has(file)), [], 'the record save path loads the logic block compiler');
});
(0, node_test_1.default)('a block runs only in the record save, before the write: never in the posting kernel', () => {
    // SANDBOXED-LOGIC-2: the only callers of the block runtime outside the
    // block engine are the record save hook; a posted amount is the stored,
    // validated value the kernel reads, never a block's live output.
    // COMPANY-RULES-1: and the file that asks a company rule for a person's
    // press, which is handed values and reaches no database, gateway or kernel.
    const callers = (0, node_child_process_1.execFileSync)('git', [
        'grep',
        '-l',
        '-E',
        'evaluateApprovedLogicBlock|applyLogicBlockUses|evaluateCompiledLogicBlock|runLogicBlockIsolate|runCompanyCode',
        '--',
        'packages',
        'apps',
    ], { cwd: ROOT, encoding: 'utf8' })
        .split('\n')
        .filter(Boolean)
        .filter((file) => !ALLOWED_FILES.has(file));
    strict_1.default.deepEqual(callers, [
        // CODE-READ-1: and the file that answers a company's own query, which is
        // handed what was read and reaches no database, gateway or kernel.
        'packages/postgres-provider/src/company-query-run.ts',
        'packages/postgres-provider/src/company-rule-press.ts',
        'packages/postgres-provider/src/drawing-run.ts',
        'packages/postgres-provider/src/module-runtime-interpreter.ts',
    ], 'a logic block runs outside the record save');
    // CODE-SCREEN-1: and the file that runs a drawing over rows a page has read
    // and closed. It is handed values and gives a picture; it reaches no more.
    strict_1.default.deepEqual([
        ...new Set(specifiers('packages/postgres-provider/src/drawing-run.ts')),
    ].sort(), [
        '../../runtime/src/drawings.js',
        './logic-block-binding.js',
        './logic-block-runtime.js',
        '@north-star/canonical-model',
    ], 'the file that runs a drawing reaches more than the drawing');
    strict_1.default.deepEqual([...new Set(specifiers('packages/runtime/src/drawings.ts'))].sort(), ['../../canonical-model/src/index.js', './request-runtime-view.js'], 'the words of a drawing reach more than its kinds');
    strict_1.default.deepEqual([
        ...new Set(specifiers('packages/postgres-provider/src/company-rule-press.ts')),
    ].sort(), [
        '../../canonical-model/src/linked-step.js',
        '../../runtime/src/company-rules.js',
        './logic-block-binding.js',
        './logic-block-runtime.js',
        '@north-star/canonical-model',
        'node:crypto',
    ], 'the file that asks a company rule reaches more than the rule');
    strict_1.default.deepEqual([
        ...new Set(specifiers('packages/postgres-provider/src/company-query-run.ts')),
    ].sort(), [
        '../../canonical-model/src/company-code.js',
        '../../canonical-model/src/company-query.js',
        './logic-block-binding.js',
        './logic-block-runtime.js',
        '@north-star/canonical-model',
        'node:crypto',
    ], 'the file that answers a query reaches more than what it is handed');
    for (const file of [
        'packages/postgres-provider/src/inventory-posting-service.ts',
        'packages/postgres-provider/src/stock-serializer.ts',
    ])
        strict_1.default.deepEqual(specifiers(file).filter((specifier) => /logic-block/u.test(specifier)), [], 'the posting kernel reaches logic block code');
});
(0, node_test_1.default)('the code that runs a logic block reaches nothing that reads, writes, posts or approves', () => {
    const seen = new Set();
    const packages = new Set();
    const queue = [...ENTRY];
    while (queue.length) {
        const file = queue.shift();
        if (seen.has(file))
            continue;
        seen.add(file);
        for (const specifier of specifiers(file)) {
            if (specifier.startsWith('<worker:./logic-block-isolate-worker.'))
                continue;
            if (specifier.startsWith('.')) {
                queue.push((0, node_path_1.relative)(ROOT, (0, node_path_1.resolve)(ROOT, (0, node_path_1.dirname)(file), specifier)).replace(/\.js$/u, '.ts'));
            }
            else {
                packages.add(specifier);
            }
        }
    }
    strict_1.default.deepEqual([...seen].filter((file) => !ALLOWED_FILES.has(file)), [], 'logic block code imports platform code beyond the block engine');
    strict_1.default.deepEqual([...packages].filter((name) => !ALLOWED_PACKAGES.has(name)), [], 'logic block code imports a package beyond the pure engine');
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
(0, node_test_1.default)('approval refuses a calculation use the candidate cannot meet before it admits or approves the release', () => {
    const file = 'packages/postgres-provider/src/customization-service.ts';
    const source = typescript_1.default.createSourceFile(file, (0, node_fs_1.readFileSync)((0, node_path_1.join)(ROOT, file), 'utf8'), typescript_1.default.ScriptTarget.ES2022, true);
    // OWNER-SEAT-2 moved the one approval body to `#approveOrStage`, which the
    // direct approval and a staged upgrade share; neither may go around it.
    const methods = new Map();
    const findMethods = (node) => {
        if (typescript_1.default.isMethodDeclaration(node) && node.body)
            methods.set(node.name.getText(source), node);
        typescript_1.default.forEachChild(node, findMethods);
    };
    findMethods(source);
    for (const entrance of ['approve', 'prepareUpgradeReview'])
        strict_1.default.match(methods.get(entrance)?.body?.getText(source) ?? '', /^\{\s*return this\.#approveOrStage\(/u, `${entrance} does not go straight to the shared approval body`);
    const approve = methods.get('#approveOrStage');
    strict_1.default.ok(approve?.body, 'no shared approval body');
    let check;
    let refusal;
    let firstAdmission;
    const visit = (node) => {
        if (typescript_1.default.isVariableDeclaration(node) &&
            typescript_1.default.isIdentifier(node.name) &&
            node.name.text === 'useIssues' &&
            node.initializer &&
            typescript_1.default.isCallExpression(node.initializer) &&
            node.initializer.expression.getText(source) === 'logicBlockUseIssues' &&
            node.initializer.arguments.every((argument) => /\bcandidate\b/u.test(argument.getText(source))))
            check = node.getStart(source);
        if (typescript_1.default.isIfStatement(node) &&
            node.expression.getText(source) === 'useIssues.length' &&
            typescript_1.default.isThrowStatement(node.thenStatement) &&
            typescript_1.default.isNewExpression(node.thenStatement.expression) &&
            node.thenStatement.expression.expression.getText(source) ===
                'CustomizationServiceRefusal' &&
            node.thenStatement.expression.arguments?.[0]?.getText(source) ===
                "'CUSTOMIZE_LOGIC_BLOCK_USE_REFUSED'")
            refusal = node.getStart(source);
        if (typescript_1.default.isCallExpression(node) &&
            [
                'admit',
                'approveReleaseWithoutStorageTransition',
                'approveModuleRelease',
            ].includes(node.expression.getText(source)))
            firstAdmission = Math.min(firstAdmission ?? Number.POSITIVE_INFINITY, node.getStart(source));
        typescript_1.default.forEachChild(node, visit);
    };
    visit(approve.body);
    strict_1.default.ok(check !== undefined && refusal !== undefined && check < refusal, 'approval did not re-check a calculation use it would make live');
    strict_1.default.ok(firstAdmission !== undefined && refusal < firstAdmission, 'approval admits or approves the release before re-checking its calculation uses');
});
