"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.loadedBy = loadedBy;
exports.frozenDesignUsers = frozenDesignUsers;
/**
 * BUILT-IN-OUT-1: which tests stand on the frozen design of before the built-in
 * orders went. Worked out, not told: every test that reaches
 * `use-orders-design` over its imports, over the imports of its helpers, or
 * through a server or a script of the tests that one of them starts by path.
 */
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
// In two parts: named whole, this file would count as one that starts it.
const FROZEN = ['test/helpers', 'use-orders-design.ts'].join('/');
const TYPE_ONLY = /^(?:import|export) type [^;]*;/gmu;
const LOADED = /(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)['"](\.{1,2}\/[^'"]+)['"]/gu;
/** A helper named by its path from the root is one a process is started on. */
const STARTED = /['"](test\/helpers\/[\w./-]+\.ts)['"]/gu;
/** The files of this repository that a file loads or starts. */
function loadedBy(file, source) {
    const text = source.replaceAll(TYPE_ONLY, '');
    const loaded = [...text.matchAll(LOADED)].map(([, path]) => (0, node_path_1.normalize)(`${(0, node_path_1.dirname)(file)}/${path}`).replace(/\.js$/u, '.ts'));
    return [...loaded, ...[...text.matchAll(STARTED)].map(([, path]) => path)];
}
function frozenDesignUsers(read = (file) => file.endsWith('.ts') && (0, node_fs_1.existsSync)(file)
    ? (0, node_fs_1.readFileSync)(file, 'utf8')
    : null, tests = (0, node_fs_1.globSync)([
    'test/**/*.{test,spec}.ts',
    'apps/*/test/**/*.{test,spec}.ts',
])) {
    // Backwards from the frozen design: who loads it, who loads those, and so on.
    const loaders = new Map();
    const seen = new Set();
    const waiting = [...tests];
    for (let file = waiting.pop(); file; file = waiting.pop()) {
        if (seen.has(file))
            continue;
        seen.add(file);
        const source = read(file);
        if (source === null)
            continue;
        for (const loaded of loadedBy(file, source)) {
            loaders.set(loaded, [...(loaders.get(loaded) ?? []), file]);
            waiting.push(loaded);
        }
    }
    const users = new Set();
    const next = [FROZEN];
    for (let file = next.pop(); file; file = next.pop())
        for (const loader of loaders.get(file) ?? [])
            if (!users.has(loader)) {
                users.add(loader);
                next.push(loader);
            }
    return tests
        .filter((file) => users.has(file))
        .map((file) => file.replaceAll('\\', '/'))
        .sort();
}
