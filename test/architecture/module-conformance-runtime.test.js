"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const sourceExtensions = new Set(['.js', '.jsx', '.mjs', '.ts', '.tsx']);
(0, node_test_1.default)('domain packages cannot own PostgreSQL, SQL, or generic Q0/O0 execution', () => {
    for (const file of sourceFiles('packages/domain')) {
        const source = (0, node_fs_1.readFileSync)(file, 'utf8');
        strict_1.default.doesNotMatch(source, /from\s+['"](?:pg|postgres)(?:\/[^'"]*)?['"]|require\(['"](?:pg|postgres)/, `${(0, node_path_1.relative)(process.cwd(), file)} imports a PostgreSQL client`);
        strict_1.default.doesNotMatch(source, /\b(?:SELECT|INSERT\s+INTO|UPDATE\s+[^;]+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|TRUNCATE)\b/i, `${(0, node_path_1.relative)(process.cwd(), file)} contains SQL`);
        strict_1.default.doesNotMatch(source, /Semantic(?:Query|Operation)Executor|PostgresModuleRuntimeInterpreter|class\s+\w*(?:Query|Operation)Handler\b/, `${(0, node_path_1.relative)(process.cwd(), file)} contains Q0/O0 execution code`);
    }
});
(0, node_test_1.default)('one generic provider interpreter serves registration data without module literals', () => {
    const providerFiles = sourceFiles('packages/postgres-provider/src');
    const declarations = providerFiles.flatMap((file) => {
        const source = (0, node_fs_1.readFileSync)(file, 'utf8');
        return [...source.matchAll(/class\s+(\w*ModuleRuntimeInterpreter\w*)\b/g)]
            .map((match) => ({ file, name: match[1] }))
            .filter((entry) => !entry.name.endsWith('Error'));
    });
    strict_1.default.deepEqual(declarations.map((entry) => [
        (0, node_path_1.relative)(process.cwd(), entry.file),
        entry.name,
    ]), [
        [
            'packages/postgres-provider/src/module-runtime-interpreter.ts',
            'PostgresModuleRuntimeInterpreter',
        ],
    ]);
    const production = [...sourceFiles('packages/runtime/src'), ...providerFiles]
        .map((file) => (0, node_fs_1.readFileSync)(file, 'utf8'))
        .join('\n');
    strict_1.default.doesNotMatch(production, /northstar\.ordinary|master_(?:get|list|search|resolve|create|update|archive|restore)/);
});
(0, node_test_1.default)('the Inventory capability adapter hydrates drafts but delegates every mutation to posting', () => {
    const source = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)('packages/postgres-provider/src/inventory-posting-capability-executor.ts'), 'utf8');
    const mutatingSql = /\b(?:INSERT\s+INTO|UPDATE\s+[^;]+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|ALTER\s+TABLE|DROP\s+TABLE|TRUNCATE)\b/i;
    strict_1.default.match(source, /\bSELECT\b/);
    strict_1.default.doesNotMatch(source, mutatingSql);
    strict_1.default.match(source, /new PostgresInventoryPostingService\(/);
    strict_1.default.match(source, /this\.#posting\.postAdjustment\(/);
    strict_1.default.match('UPDATE north_star_module.draft SET state = posted', mutatingSql, 'negative control must recognize a direct adapter mutation');
});
(0, node_test_1.default)('the conformance fixture is definition data, not emitted module TypeScript', () => {
    const fixtureDirectory = (0, node_path_1.resolve)('test/fixtures/g2/module-conformance');
    const names = (0, node_fs_1.readdirSync)(fixtureDirectory).sort();
    strict_1.default.deepEqual(names, [
        'definitions.ts',
        // `ux-picker`. Definition data like its sibling: one field of every
        // canonical kind, layered onto `ordinaryModuleV2`. It is held to the same
        // two bans below, which is why it is inventoried rather than exempted.
        'field-kinds.ts',
        'package.json',
        'v1-v2.release.structural.golden.json',
        'v1-v2.transition.structural.golden.json',
    ]);
    for (const name of ['definitions.ts', 'field-kinds.ts']) {
        const definition = (0, node_fs_1.readFileSync)((0, node_path_1.join)(fixtureDirectory, name), 'utf8');
        strict_1.default.doesNotMatch(definition, /from\s+['"](?:pg|postgres|@north-star\/runtime|@north-star\/postgres-provider)/, name);
        strict_1.default.doesNotMatch(definition, /(?:class|function)\s+\w*(?:Handler|Executor|Gateway|Repository|Service)\b/, name);
    }
    const metamorphic = (0, node_fs_1.readFileSync)((0, node_path_1.resolve)('test/postgres/module-runtime.test.ts'), 'utf8');
    strict_1.default.match(metamorphic, /ordinaryModuleV2ForNamespace\(namespace\)/);
    strict_1.default.match(metamorphic, /randomUUID\(\)/);
    strict_1.default.match(metamorphic, /new PostgresModuleRuntimeInterpreter/);
});
function sourceFiles(directory) {
    const root = (0, node_path_1.resolve)(directory);
    const files = [];
    const walk = (current) => {
        for (const entry of (0, node_fs_1.readdirSync)(current, { withFileTypes: true })) {
            const path = (0, node_path_1.join)(current, entry.name);
            if (entry.isDirectory())
                walk(path);
            else if (sourceExtensions.has((0, node_path_1.extname)(entry.name)))
                files.push(path);
        }
    };
    walk(root);
    return files.sort();
}
