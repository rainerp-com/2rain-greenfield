"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.POSTGRES_TEST_PATTERN = exports.POSTGRES_SUITE_TAG_PATTERN = void 0;
exports.parsePostgresSuiteTag = parsePostgresSuiteTag;
exports.readPostgresSuiteMembers = readPostgresSuiteMembers;
exports.comparePostgresSuiteFiles = comparePostgresSuiteFiles;
exports.postgresSuiteFiles = postgresSuiteFiles;
exports.postgresGeneralShardNumbers = postgresGeneralShardNumbers;
exports.postgresSuiteEstimates = postgresSuiteEstimates;
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
/**
 * HOT-FILES-1: PostgreSQL suite membership has ONE source -- a tag line in the
 * test file itself:
 *
 *     // postgres-suite: postgres-5 (estimate 145 s)
 *
 * The suite id is a reachability producer id (a general shard `postgres-<n>`
 * or a named suite such as `postgres-commercial`). The estimate is the CI-9
 * per-file seconds the shard budget sums; a general shard's files must carry
 * one. package.json runs a suite through `test/helpers/run-postgres-suite.ts
 * <id>`, reachability-producers.ts takes each producer's argv from here, and the
 * hygiene and reachability tests check the tree against it, so adding or moving
 * a PostgreSQL test file edits that file only and no shared list.
 *
 * Every `test/postgres/**\/*.test.ts` file must carry exactly one tag; a file
 * elsewhere (the page budget) may carry one to join a PostgreSQL suite.
 */
exports.POSTGRES_SUITE_TAG_PATTERN = /^\/\/ postgres-suite: ([a-z0-9-]+)(?: \(estimate (\d+) s\))?[ \t]*$/gmu;
const ANY_TAG_PATTERN = /^\s*\/\/\s*postgres-suite\b.*$/gmu;
exports.POSTGRES_TEST_PATTERN = 'test/postgres/**/*.test.ts';
const TAGGABLE_PATTERNS = [
    exports.POSTGRES_TEST_PATTERN,
    'test/performance/**/*.test.ts',
];
/** Pure: the one tag a file's source declares, or a refusal naming the file. */
function parsePostgresSuiteTag(file, source, required) {
    const loose = [...source.matchAll(ANY_TAG_PATTERN)];
    const strict = [...source.matchAll(exports.POSTGRES_SUITE_TAG_PATTERN)];
    if (loose.length !== strict.length) {
        throw new Error(`POSTGRES_SUITE_TAG_MALFORMED: ${file} has a postgres-suite line that is not exactly "// postgres-suite: <producer-id> (estimate <seconds> s)"`);
    }
    if (strict.length > 1) {
        throw new Error(`POSTGRES_SUITE_TAG_DUPLICATE: ${file} names ${String(strict.length)} suites; a file runs in exactly one`);
    }
    const match = strict[0];
    if (match !== undefined && match.index !== 0) {
        throw new Error(`POSTGRES_SUITE_TAG_NOT_FIRST: ${file} has its postgres-suite tag below line 1; it must be the file's first line`);
    }
    if (match === undefined) {
        if (!required)
            return undefined;
        throw new Error(`POSTGRES_SUITE_TAG_MISSING: ${file} runs in no PostgreSQL suite; add "// postgres-suite: postgres-<n> (estimate <seconds> s)" as its first line (pick a shard with room: pnpm preflight names any shard over budget)`);
    }
    const suite = match[1];
    const seconds = match[2] === undefined ? undefined : Number(match[2]);
    if (/^postgres-\d+$/u.test(suite) && seconds === undefined) {
        throw new Error(`POSTGRES_SUITE_TAG_NO_ESTIMATE: ${file} joins general shard ${suite} without "(estimate <seconds> s)"; the shard budget sums it`);
    }
    return seconds === undefined ? { file, suite } : { file, suite, seconds };
}
// The repository root, found from the working directory (a Playwright config
// imports the producers from apps/web).
function findRoot(start) {
    let current = (0, node_path_1.resolve)(start);
    for (;;) {
        if ((0, node_fs_1.existsSync)((0, node_path_1.resolve)(current, 'pnpm-workspace.yaml')))
            return current;
        const parent = (0, node_path_1.dirname)(current);
        if (parent === current)
            throw new Error('repository root not found');
        current = parent;
    }
}
/** Every tagged file, sorted by path, test/postgres before any other directory. */
function readPostgresSuiteMembers(root = findRoot(process.cwd())) {
    const files = new Set();
    for (const pattern of TAGGABLE_PATTERNS) {
        for (const path of (0, node_fs_1.globSync)(pattern, { cwd: root })) {
            files.add((0, node_path_1.relative)(root, (0, node_path_1.resolve)(root, path)).split('\\').join('/'));
        }
    }
    const members = [];
    for (const file of files) {
        const member = parsePostgresSuiteTag(file, (0, node_fs_1.readFileSync)((0, node_path_1.resolve)(root, file), 'utf8'), file.startsWith('test/postgres/'));
        if (member !== undefined)
            members.push(member);
    }
    return members.sort(comparePostgresSuiteFiles);
}
function comparePostgresSuiteFiles(left, right) {
    const leftOutside = !left.file.startsWith('test/postgres/');
    const rightOutside = !right.file.startsWith('test/postgres/');
    if (leftOutside !== rightOutside)
        return leftOutside ? 1 : -1;
    return left.file < right.file ? -1 : left.file > right.file ? 1 : 0;
}
let cached;
/** The files suite `id` runs, in run order. Empty for an id nothing names. */
function postgresSuiteFiles(id) {
    cached ??= readPostgresSuiteMembers();
    return cached.filter(({ suite }) => suite === id).map(({ file }) => file);
}
/**
 * CI-SPEED-1: every general shard number some tag names, ascending. The
 * producers, package scripts, run-matrix.sh and the ci.yml matrix all follow
 * this set (scripts/postgres-shards.mjs, regenerated by regen-shared).
 */
function postgresGeneralShardNumbers() {
    cached ??= readPostgresSuiteMembers();
    return [
        ...new Set(cached.flatMap(({ suite }) => {
            const match = /^postgres-(\d+)$/u.exec(suite);
            return match ? [Number(match[1])] : [];
        })),
    ].sort((a, b) => a - b);
}
/** The CI-9 estimate map the shard budget reads, from the same tags. */
function postgresSuiteEstimates(members = (cached ??=
    readPostgresSuiteMembers())) {
    return Object.fromEntries(members.flatMap(({ file, seconds }) => seconds === undefined ? [] : [[file, seconds]]));
}
