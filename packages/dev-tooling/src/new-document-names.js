"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.newDocumentNames = newDocumentNames;
/**
 * GENERAL-BLOCK-1 (owner, 2026-12-26): "this must be a general block that just
 * gets added". Shared code reads a form's, list's or record's own definition;
 * it never names one document type or field. This check compares the files a
 * branch changes with the same files at its base, and refuses a document or
 * field name that is spelled more often than before.
 *
 * It has no list to keep: what is there already stays, code may move between
 * files, and build mode does not relax it. Migrations are left out, because
 * replacing a function writes its old names again.
 *
 * Usage: node --import tsx packages/dev-tooling/src/new-document-names.ts [base]
 */
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const module_press_law_js_1 = require("./module-press-law.js");
/** One sentence per name that is spelled more often than at the base. */
function newDocumentNames(count, changed) {
    const rise = new Map();
    for (const { path, before, after } of changed) {
        const was = before === null ? new Map() : count(path, before);
        const is = after === null ? new Map() : count(path, after);
        for (const key of new Set([...was.keys(), ...is.keys()])) {
            const by = Number(is.get(key) ?? 0) - Number(was.get(key) ?? 0);
            const row = rise.get(key) ?? { by: 0, files: [] };
            row.by += by;
            if (by > 0)
                row.files.push(path);
            rise.set(key, row);
        }
    }
    return [...rise]
        .filter(([, { by }]) => by > 0)
        .map(([key, { by, files }]) => `${key.replace(/^name:/u, 'document or part ').replace(/^field:/u, 'field ')} is named ${String(by)} more time(s): ${files.join(', ')}`)
        .sort();
}
const git = (...args) => (0, node_child_process_1.execFileSync)('git', args, {
    encoding: 'utf8',
    maxBuffer: 1 << 28,
    stdio: ['ignore', 'pipe', 'pipe'],
});
function changedSince(base) {
    const paths = new Set([
        ...git('diff', '--name-only', '--no-renames', base).split('\n'),
        ...git('ls-files', '--others', '--exclude-standard').split('\n'),
    ].filter((path) => /^(?:apps|packages)\/[^/]+\/src\/.*\.(?:[cm]?[jt]sx?)$/u.test(path)));
    const atBase = new Set(git('ls-tree', '-r', '--name-only', base, 'apps', 'packages').split('\n'));
    return [...paths].sort().map((path) => ({
        path,
        before: atBase.has(path) ? git('show', `${base}:${path}`) : null,
        after: (0, node_fs_1.existsSync)(path) ? (0, node_fs_1.readFileSync)(path, 'utf8') : null,
    }));
}
if ((0, node_path_1.basename)(process.argv[1] ?? '') === 'new-document-names.ts') {
    const base = process.argv[2] ?? git('merge-base', 'origin/main', 'HEAD').trim();
    const changed = changedSince(base);
    const found = newDocumentNames((0, module_press_law_js_1.documentNameCounter)(process.cwd()), changed);
    for (const line of found)
        console.error(`GENERAL BLOCK: ${line}`);
    if (found.length > 0) {
        console.error("Shared code may not name one document type or field: read the definition, so a form or record a customer makes works too (AGENTS.md). A word that is truly another system's own goes in externalNames of test/architecture/first-party-names.policy.json, with its reason.");
        process.exitCode = 1;
    }
    else
        console.log(`general block: ${String(changed.length)} changed source file(s) name no new document type or field`);
}
