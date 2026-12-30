"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAUSES = void 0;
exports.reachedFiles = reachedFiles;
exports.olderCommits = olderCommits;
exports.suiteFiles = suiteFiles;
exports.fetchCommits = fetchCommits;
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const promises_1 = require("node:timers/promises");
const node_url_1 = require("node:url");
const quick_files_js_1 = require("./quick-files.js");
const reachability_producers_js_1 = require("./reachability-producers.js");
/**
 * CI-CHECKOUT-1: a job checks out one commit, then fetches exactly the older
 * commits its own tests name. Nobody keeps that list: it is every quoted
 * 40-character commit in the files the job's suites reach by import.
 *
 *     node --import tsx test/helpers/older-commits.ts postgres-14
 *     CI_FILES='["test/unit/a.test.ts"]' node ... older-commits.ts quick
 */
const IMPORT = /(?:from|import)\s*\(?\s*['"]([^'"]+)['"]|require\s*\(\s*['"]([^'"]+)['"]/gu;
// A test may also run a repository file by its path (a server, a fixture).
const RUN_BY_PATH = /['"`](?:\.\/)?((?:apps|test)\/(?:[\w.-]+\/)*(?:fixtures|helpers)\/[\w./-]+\.ts)['"`]/gu;
const COMMIT = /['"`]([0-9a-f]{40})(?=['"`:])/gu;
const isFile = (path) => (0, node_fs_1.existsSync)(path) && (0, node_fs_1.statSync)(path).isFile();
function imported(from, specifier) {
    const base = (0, node_path_1.resolve)((0, node_path_1.dirname)(from), specifier);
    return [
        base.replace(/\.js$/u, '.ts'),
        base.replace(/\.mjs$/u, '.mts'),
        base,
        `${base}.ts`,
    ].find(isFile);
}
const reads = new Map();
function read(file, root) {
    const known = reads.get(file);
    if (known)
        return known;
    const source = /\.[cm]?[jt]s$/u.test(file) ? (0, node_fs_1.readFileSync)(file, 'utf8') : '';
    const reaches = [...source.matchAll(IMPORT)].flatMap((match) => {
        const specifier = match[1] ?? match[2] ?? '';
        return (specifier.startsWith('.') && imported(file, specifier)) || [];
    });
    for (const match of source.matchAll(RUN_BY_PATH))
        reaches.push((0, node_path_1.resolve)(root, match[1]));
    const commits = new Set([...source.matchAll(COMMIT)].map((m) => m[1]));
    const found = { reaches: reaches.filter(isFile), commits: [...commits] };
    reads.set(file, found);
    return found;
}
/** Every repository file the given ones reach, themselves included. */
function reachedFiles(files, root = '.') {
    const seen = new Set();
    const queue = files.map((file) => (0, node_path_1.resolve)(root, file)).filter(isFile);
    for (let file = queue.pop(); file !== undefined; file = queue.pop()) {
        if (seen.has(file))
            continue;
        seen.add(file);
        queue.push(...read(file, root).reaches);
    }
    return [...seen].map((file) => (0, node_path_1.relative)((0, node_path_1.resolve)(root), file)).sort();
}
/** The older commits those files name, each with the files that name it. */
function olderCommits(files, root = '.') {
    const commits = new Map();
    for (const file of reachedFiles(files, root))
        for (const commit of read((0, node_path_1.resolve)(root, file), root).commits)
            commits.set(commit, [...(commits.get(commit) ?? []), file]);
    return commits;
}
/** The test files suite `id` runs, as its producer (or `quick`) states them. */
async function suiteFiles(id) {
    // As quick-ci.ts: the architecture job runs its own, with the whole history.
    if (id === 'quick')
        return process.env.CI_FILES
            ? (0, quick_files_js_1.quickFiles)().files.filter((f) => !f.startsWith('test/architecture/'))
            : [];
    const producer = (0, reachability_producers_js_1.getReachabilityProducer)(id);
    if (producer.runner !== 'playwright') {
        const base = id === 'contracts' ? 'apps/web' : '.';
        return producer.argv.flatMap((pattern) => (0, node_fs_1.globSync)(pattern, { cwd: base }).map((file) => (0, node_path_1.join)(base, file)));
    }
    const config = producer.argv[producer.argv.indexOf('--config') + 1];
    const loaded = (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)(config)).href));
    // Playwright's own rule: a project's word stands before the config's.
    const { projects = [{}], ...shared } = loaded.default;
    const picks = (rule, file, otherwise) => {
        if (rule === undefined)
            return otherwise;
        return [rule].flat().some((one) => {
            if (one instanceof RegExp)
                return one.test((0, node_path_1.resolve)(file));
            throw new Error(`${config}: a spec rule is not a regular expression`);
        });
    };
    return (0, node_fs_1.globSync)('apps/web/test/browser/**/*.spec.ts').filter((file) => projects.some((project) => picks(project.testMatch ?? shared.testMatch, file, true) &&
        !picks(project.testIgnore ?? shared.testIgnore, file, false)));
}
exports.PAUSES = [10, 30, 60];
/** Fetches what is missing: four tries, the pause between them growing. */
async function fetchCommits(commits, { cwd = process.cwd(), wait = (seconds) => (0, promises_1.setTimeout)(seconds * 1000), say = (line) => console.log(line), } = {}) {
    const git = (...args) => (0, node_child_process_1.spawnSync)('git', args, { cwd, encoding: 'utf8' });
    const missing = commits.filter((commit) => git('cat-file', '-e', `${commit}^{commit}`).status !== 0);
    if (missing.length === 0)
        return;
    for (let tried = 0;; tried += 1) {
        const run = git('fetch', '--no-tags', '--depth=1', 'origin', ...missing);
        if (run.status === 0)
            return;
        say(run.stderr.trim());
        const seconds = exports.PAUSES[tried];
        if (seconds === undefined)
            throw new Error(`The older commits ${missing.join(', ')} could not be fetched in ${String(tried + 1)} tries.`);
        say(`The download of older commits failed; try ${String(tried + 2)} of ${String(exports.PAUSES.length + 1)} starts in ${String(seconds)} seconds.`);
        await wait(seconds);
    }
}
async function main(ids) {
    const files = (await Promise.all(ids.map((id) => suiteFiles(id)))).flat();
    const commits = olderCommits(files);
    for (const [commit, namedBy] of commits)
        console.log(`${commit} named by ${namedBy.join(', ')}`);
    console.log(`${String(commits.size)} older commit(s) for ${String(files.length)} test file(s).`);
    await fetchCommits([...commits.keys()]);
}
if (/\/older-commits\.ts$/u.test(process.argv[1] ?? ''))
    void main(process.argv.slice(2)).catch((error) => {
        console.error(error instanceof Error ? error.message : error);
        process.exitCode = 1;
    });
