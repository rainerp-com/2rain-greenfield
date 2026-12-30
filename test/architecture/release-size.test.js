"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const release_lineage_base_js_1 = require("../../apps/web/scripts/release-lineage-base.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const helpers_js_1 = require("../compiler/helpers.js");
const tracked_file_sizes_mjs_1 = require("../../scripts/tracked-file-sizes.mjs");
/**
 * RELEASE-SIZE-1: the compiled lineage is one immutable file per release plus
 * an index, read through one loader that refuses a directory that is not
 * exactly its index.
 */
const RELEASE = 'apps/web/release/app.compiled';
const small = (count) => ({
    applications: Array.from({ length: count }, (_, index) => ({
        releaseRoot: String(index + 1).repeat(64),
        artifacts: [{ kind: 'contentAddressedArtifact', b: index, a: 'x' }],
    })),
    bootstrap: { releaseRoot: 'b'.repeat(64), artifacts: [] },
    schemaVersion: 'northstar.web:compiled-application-release/v2',
});
function directoryFor(t) {
    const parent = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'compiled-release-'));
    t.after(() => (0, node_fs_1.rmSync)(parent, { force: true, recursive: true }));
    return (0, node_path_1.join)(parent, 'app.compiled');
}
function gitIn(root) {
    const git = (...args) => (0, node_child_process_1.spawnSync)('git', [
        ...['-c', 'user.name=test', '-c', 'user.email=test@example.invalid'],
        ...['-c', 'commit.gpgsign=false', ...args],
    ], { cwd: root, encoding: 'utf8' });
    const mustGit = (...args) => {
        const run = git(...args);
        strict_1.default.equal(run.status, 0, `${args.join(' ')}: ${run.stderr}`);
        return run.stdout.trim();
    };
    return { git, mustGit };
}
/** The file of the release whose root repeats `digit` (or is it, once). */
function partOf(directory, digit, times = 64) {
    const file = (0, node_fs_1.readdirSync)(directory).find((name) => name !== 'index.json' &&
        (0, node_fs_1.readFileSync)((0, node_path_1.join)(directory, name), 'utf8').includes(digit.repeat(times)));
    strict_1.default.ok(file);
    return file;
}
(0, node_test_1.default)('RELEASE-SIZE-1: an altered part is refused', (t) => {
    const directory = directoryFor(t);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(2));
    const part = (0, node_path_1.join)(directory, partOf(directory, '1'));
    (0, node_fs_1.writeFileSync)(part, (0, node_fs_1.readFileSync)(part, 'utf8').replace('"x"', '"y"'));
    strict_1.default.throws(() => void (0, compiled_release_files_js_1.readCompiledRelease)(directory), /part [0-9a-f]{64}\.json was altered/u);
    // Recording the lineage again does not adopt the altered file either.
    strict_1.default.throws(() => (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(2)), /was altered/u);
});
(0, node_test_1.default)('RELEASE-SIZE-1: a missing part is refused', (t) => {
    const directory = directoryFor(t);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(2));
    (0, node_fs_1.rmSync)((0, node_path_1.join)(directory, partOf(directory, '1')));
    strict_1.default.throws(() => void (0, compiled_release_files_js_1.readCompiledRelease)(directory), /part [0-9a-f]{64}\.json is missing/u);
});
(0, node_test_1.default)('RELEASE-SIZE-1: a file the index does not list is refused', (t) => {
    const directory = directoryFor(t);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(2));
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(directory, `${'0'.repeat(64)}.json`), '{}\n');
    strict_1.default.throws(() => void (0, compiled_release_files_js_1.readCompiledRelease)(directory), /the index does not list 0{64}\.json/u);
});
(0, node_test_1.default)('RELEASE-SIZE-1: an index that is not the versioned shape, repeats a part or misnames a release is refused', (t) => {
    const directory = directoryFor(t);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(2));
    const path = (0, node_path_1.join)(directory, 'index.json');
    const index = JSON.parse((0, node_fs_1.readFileSync)(path, 'utf8'));
    const [first, second] = index.applications;
    const cases = [
        [{ ...index, note: 'x' }, /not the versioned shape/u],
        [{ ...index, schemaVersion: 'v0' }, /not the versioned shape/u],
        [{ ...index, applications: [] }, /not the versioned shape/u],
        [
            {
                ...index,
                applications: [{ ...first, sha256: '../app.authored' }, second],
            },
            /not the versioned shape/u,
        ],
        [
            { ...index, applications: [first, second, second] },
            /lists a part twice/u,
        ],
        [
            {
                ...index,
                applications: [{ ...first, releaseRoot: second.releaseRoot }, second],
            },
            /is not release 2{64}/u,
        ],
    ];
    for (const [value, problem] of cases) {
        (0, node_fs_1.writeFileSync)(path, JSON.stringify(value));
        strict_1.default.throws(() => void (0, compiled_release_files_js_1.readCompiledRelease)(directory), problem);
    }
    (0, node_fs_1.writeFileSync)(path, JSON.stringify(index));
    strict_1.default.deepEqual((0, compiled_release_files_js_1.readCompiledRelease)(directory), small(2));
});
(0, node_test_1.default)('RELEASE-SIZE-1: a change adds one file and leaves the recorded ones untouched; a re-baseline removes what it drops', (t) => {
    const directory = directoryFor(t);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(2));
    const before = (0, node_fs_1.readdirSync)(directory).filter((name) => name !== 'index.json');
    const times = before.map((name) => (0, node_fs_1.statSync)((0, node_path_1.join)(directory, name), { bigint: true }).mtimeNs);
    strict_1.default.equal(JSON.stringify((0, compiled_release_files_js_1.readCompiledRelease)(directory)), JSON.stringify(small(2)));
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(3));
    const after = (0, node_fs_1.readdirSync)(directory).filter((name) => name !== 'index.json');
    strict_1.default.equal(after.length, before.length + 1);
    strict_1.default.ok(before.every((name) => after.includes(name)));
    strict_1.default.deepEqual(before.map((name) => (0, node_fs_1.statSync)((0, node_path_1.join)(directory, name), { bigint: true }).mtimeNs), times);
    const rebaselined = {
        application: small(1).applications[0],
        bootstrap: small(1).bootstrap,
        schemaVersion: 'northstar.web:compiled-application-release/v1',
    };
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, rebaselined);
    strict_1.default.equal((0, node_fs_1.readdirSync)(directory).length, 3);
    strict_1.default.equal(JSON.stringify((0, compiled_release_files_js_1.readCompiledRelease)(directory)), JSON.stringify(rebaselined));
    strict_1.default.throws(() => (0, compiled_release_files_js_1.writeCompiledRelease)(directory, { ...small(1), schemaVersion: 'other' }), /envelope is invalid/u);
});
/** No main to ask. */
const none = () => [];
(0, node_test_1.default)('RELEASE-SIZE-1: the build removes leftover release files only, and only beside an intact lineage', (t) => {
    const directory = directoryFor(t);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(2));
    const index = (0, node_path_1.join)(directory, 'index.json');
    const valid = (0, node_fs_1.readFileSync)(index, 'utf8');
    const leftover = `${'0'.repeat(64)}.json`;
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(directory, leftover), '{}\n');
    const refuses = (problem) => {
        const before = (0, node_fs_1.readdirSync)(directory).sort();
        for (const attempt of [
            () => void (0, compiled_release_files_js_1.removeUnlistedReleaseFiles)(directory, none),
            () => void (0, compiled_release_files_js_1.readCompiledRelease)(directory),
        ]) {
            strict_1.default.throws(attempt, problem);
            strict_1.default.deepEqual((0, node_fs_1.readdirSync)(directory).sort(), before);
        }
    };
    // A conflicted, half-written or misshapen index decides nothing.
    for (const broken of [
        `<<<<<<< HEAD\n${valid}=======\n${valid}>>>>>>> main\n`,
        valid.slice(0, valid.length / 2),
        '{}\n',
        valid.replace(/\{\s+"releaseRoot": "1{64}"[^}]+\},/u, '$&$&'),
    ]) {
        (0, node_fs_1.writeFileSync)(index, broken);
        refuses(/not valid JSON; in a merge take main's side \(git checkout origin\/main -- |not the versioned shape|lists a part twice/u);
        strict_1.default.throws(() => (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(1)), /not valid JSON|not the versioned shape|lists a part twice/u);
        strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(directory, leftover)));
    }
    (0, node_fs_1.writeFileSync)(index, valid);
    // Nor does a lineage with an altered or missing file.
    const part = (0, node_path_1.join)(directory, partOf(directory, '1'));
    const bytes = (0, node_fs_1.readFileSync)(part, 'utf8');
    (0, node_fs_1.writeFileSync)(part, bytes.replace('"x"', '"y"'));
    strict_1.default.throws(() => (0, compiled_release_files_js_1.removeUnlistedReleaseFiles)(directory, none), /was altered/u);
    (0, node_fs_1.rmSync)(part);
    strict_1.default.throws(() => (0, compiled_release_files_js_1.removeUnlistedReleaseFiles)(directory, none), /is missing/u);
    (0, node_fs_1.writeFileSync)(part, bytes);
    strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(directory, leftover)));
    // Any other file is a person's to delete, and is named.
    for (const name of [
        'notes.txt',
        `${'A'.repeat(64)}.json`,
        `${'0'.repeat(63)}.json`,
        `${'0'.repeat(64)}.json.bak`,
    ]) {
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(directory, name), '{}\n');
        strict_1.default.throws(() => (0, compiled_release_files_js_1.removeUnlistedReleaseFiles)(directory, none), (error) => error.message.includes(`${name} is not a release file; delete it`));
        strict_1.default.throws(() => void (0, compiled_release_files_js_1.readCompiledRelease)(directory), (error) => error.message.includes(name));
        strict_1.default.throws(() => (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(1)), /is not a release file; delete it/u);
        strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(directory, leftover)));
        (0, node_fs_1.rmSync)((0, node_path_1.join)(directory, name));
    }
    // A leftover main records is a release the merge lost, not a leftover.
    strict_1.default.throws(() => (0, compiled_release_files_js_1.removeUnlistedReleaseFiles)(directory, (_directory, files) => files), (error) => error.message.includes(`origin/main records ${leftover}`) &&
        error.message.includes(`git checkout origin/main -- ${directory}`) &&
        error.message.includes('--pre-tenant-rebaseline again'));
    strict_1.default.ok((0, node_fs_1.existsSync)((0, node_path_1.join)(directory, leftover)));
    strict_1.default.deepEqual((0, compiled_release_files_js_1.removeUnlistedReleaseFiles)(directory, none), [leftover]);
    strict_1.default.deepEqual((0, compiled_release_files_js_1.readCompiledRelease)(directory), small(2));
    strict_1.default.deepEqual((0, compiled_release_files_js_1.removeUnlistedReleaseFiles)(directory, none), []);
});
(0, node_test_1.default)('RELEASE-SIZE-1: after a merge that leaves a release file behind, --check refuses and removes nothing, and the build recovers', (t) => {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'compiled-release-merge-'));
    t.after(() => (0, node_fs_1.rmSync)(root, { force: true, recursive: true }));
    const release = (0, node_path_1.join)(root, 'apps/web/release');
    const directory = (0, node_path_1.join)(release, 'app.compiled');
    const authoredPath = (0, node_path_1.join)(release, 'app.authored.json');
    const { git, mustGit } = gitIn(root);
    const scriptIn = (release, ...args) => (0, node_child_process_1.spawnSync)(process.execPath, [
        '--import',
        'tsx',
        (0, node_path_1.resolve)('apps/web/scripts/compile-app-release.ts'),
        ...args,
    ], {
        encoding: 'utf8',
        env: {
            ...process.env,
            NORTH_STAR_APP_AUTHORED_PATH: (0, node_path_1.join)(release, 'app.authored.json'),
            NORTH_STAR_APP_COMPILED_PATH: (0, node_path_1.join)(release, 'app.compiled'),
        },
    });
    const script = (...args) => scriptIn(release, ...args);
    const build = () => {
        const run = script();
        strict_1.default.equal(run.status, 0, run.stderr);
        return run.stdout;
    };
    const roots = () => (0, compiled_release_files_js_1.readCompiledRelease)(directory).applications.map((entry) => entry.releaseRoot);
    const files = () => (0, node_fs_1.readdirSync)(directory).sort();
    const commit = (message) => {
        mustGit('add', 'apps/web/release');
        mustGit('commit', '-q', '-m', message);
    };
    /** Relabels one definition; the two branches edit lines far apart. */
    const relabel = (family, label) => {
        const authored = JSON.parse((0, node_fs_1.readFileSync)(authoredPath, 'utf8'));
        authored[family].at(-1).label = label;
        (0, node_fs_1.writeFileSync)(authoredPath, `${JSON.stringify(authored, null, 2)}\n`);
    };
    // A small application, one release recorded.
    (0, node_fs_1.mkdirSync)(release, { recursive: true });
    const authored = (0, helpers_js_1.authoredFixture)('vertical-v1');
    (0, node_fs_1.writeFileSync)(authoredPath, `${JSON.stringify(authored, null, 2)}\n`);
    const census = (0, index_js_1.parseNormalizedApplicationPackageJson)((0, helpers_js_1.normalizedBytes)(authored));
    const { packageId } = census.package;
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(release, unbound_permission_acknowledgement_js_1.UNBOUND_PERMISSION_ACKNOWLEDGEMENT_FILE), JSON.stringify({
        header: ['RELEASE-SIZE-1 merge fixture'],
        packages: {
            [packageId]: census.permissions.map((permission) => ({
                permissionId: permission.permissionId,
                resource: permission.resource.targetId,
            })),
        },
        schemaVersion: unbound_permission_acknowledgement_js_1.UNBOUND_PERMISSION_ACKNOWLEDGEMENT_VERSION,
    }));
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(release, unbound_permission_acknowledgement_js_1.CURRENT_POLICY_BINDINGS_FILE), JSON.stringify({
        packages: { [packageId]: [] },
        schemaVersion: unbound_permission_acknowledgement_js_1.CURRENT_POLICY_BINDINGS_VERSION,
    }));
    mustGit('init', '-q', '-b', 'main');
    build();
    commit('base');
    // The lane and main each add one release.
    mustGit('checkout', '-q', '-b', 'lane');
    relabel('fields', 'Renamed by the lane');
    build();
    const laneHead = roots().at(-1);
    commit('lane');
    mustGit('checkout', '-q', 'main');
    relabel('surfaces', 'Renamed on main');
    build();
    const mainRoots = roots();
    commit('main');
    mustGit('update-ref', 'refs/remotes/origin/main', 'main');
    mustGit('checkout', '-q', 'lane');
    strict_1.default.notEqual(git('merge', 'main').status, 0);
    strict_1.default.equal(git('diff', '--name-only', '--diff-filter=U').stdout.trim(), 'apps/web/release/app.compiled/index.json');
    // The conflicted index is refused by both modes before anything is removed.
    const merged = files();
    for (const run of [
        script('--check'),
        script(),
        script('--pre-tenant-rebaseline'),
    ]) {
        strict_1.default.notEqual(run.status, 0);
        strict_1.default.match(run.stderr, /index\.json is not valid JSON; in a merge take main's side \(git checkout origin\/main -- /u);
        strict_1.default.deepEqual(files(), merged);
    }
    // The wrong side, in a copy: the lane's own index, and main's release is the
    // leftover. The build refuses to remove it and names the side to take.
    const wrong = `${root}-wrong`;
    t.after(() => (0, node_fs_1.rmSync)(wrong, { force: true, recursive: true }));
    (0, node_fs_1.cpSync)(root, wrong, { recursive: true });
    const wrongRelease = (0, node_path_1.join)(wrong, 'apps/web/release');
    const wrongFiles = () => (0, node_fs_1.readdirSync)((0, node_path_1.join)(wrongRelease, 'app.compiled'));
    const wrongGit = gitIn(wrong).mustGit;
    wrongGit('checkout', '--ours', '--', 'apps/web/release/app.compiled');
    const mainsFile = partOf(directory, mainRoots.at(-1), 1);
    const refused = scriptIn(wrongRelease);
    strict_1.default.ok(refused.status !== 0 &&
        refused.stderr.includes(`origin/main records ${mainsFile}`) &&
        refused.stderr.includes('git checkout origin/main -- '), `the build must refuse to remove a release main records: ${refused.stdout}${refused.stderr}`);
    strict_1.default.deepEqual(wrongFiles().sort(), merged);
    // With no origin/main to ask, the build cannot know, and what it leaves looks
    // sound on its own. The lineage check is what sees main's release is gone.
    wrongGit('update-ref', '-d', 'refs/remotes/origin/main');
    strict_1.default.equal(scriptIn(wrongRelease).status, 0);
    strict_1.default.ok(!wrongFiles().includes(mainsFile));
    strict_1.default.equal(scriptIn(wrongRelease, '--check').status, 0);
    wrongGit('add', 'apps/web/release');
    wrongGit('commit', '-q', '-m', 'merged the wrong side');
    strict_1.default.match((0, release_lineage_base_js_1.checkReleaseLineage)(wrong).problems.join('\n'), /shares with origin\/main cannot be found/u);
    wrongGit('update-ref', 'refs/remotes/origin/main', 'main');
    const [lost] = (0, release_lineage_base_js_1.checkReleaseLineage)(wrong).problems;
    strict_1.default.ok(lost?.includes(`recorded release ${mainRoots.at(-1)}`), lost);
    // Preflight's remedy.
    mustGit('checkout', 'origin/main', '--', 'apps/web/release/app.compiled');
    const leftover = partOf(directory, laneHead, 1);
    const check = script('--check');
    strict_1.default.notEqual(check.status, 0);
    // Stale or not, the leftover file itself is what --check refuses.
    strict_1.default.ok(check.stderr.includes(`the index does not list ${leftover}`), `--check must refuse a leftover release file: ${check.stderr}`);
    strict_1.default.deepEqual(files(), merged, '--check removed a file');
    strict_1.default.ok(build().includes(`REMOVED_UNLISTED_RELEASE_FILE ${leftover}\n`));
    strict_1.default.ok(!(0, node_fs_1.existsSync)((0, node_path_1.join)(directory, leftover)));
    strict_1.default.deepEqual(roots().slice(0, -1), mainRoots);
    strict_1.default.ok(!mainRoots.includes(roots().at(-1)));
    strict_1.default.equal(script('--check').status, 0);
    strict_1.default.equal(build(), '');
    commit('merged main');
    strict_1.default.deepEqual((0, release_lineage_base_js_1.checkReleaseLineage)(root).problems, []);
});
(0, node_test_1.default)('RELEASE-SIZE-1: a leftover single-file path in the build setting is refused by name', (t) => {
    const old = `${directoryFor(t)}.json`;
    const run = (0, node_child_process_1.spawnSync)(process.execPath, ['--import', 'tsx', 'apps/web/scripts/compile-app-release.ts'], {
        encoding: 'utf8',
        env: { ...process.env, NORTH_STAR_APP_COMPILED_PATH: old },
    });
    strict_1.default.notEqual(run.status, 0);
    strict_1.default.ok(run.stderr.includes(`NORTH_STAR_APP_COMPILED_PATH is ${old}, the old single release file. Set it to the release directory instead: ${old.slice(0, -'.json'.length)}`), run.stderr);
    strict_1.default.ok(!(0, node_fs_1.existsSync)(old));
});
(0, node_test_1.default)('RELEASE-SIZE-1: a setting that is not a plain path is refused without showing it', (t) => {
    const variable = 'STAFF_COMPILED_APPLICATION_FILE';
    const before = process.env[variable];
    t.after(() => {
        if (before === undefined)
            delete process.env[variable];
        else
            process.env[variable] = before;
    });
    for (const value of [
        'postgresql://publisher:hunter2@db/postgres',
        'host=db user=publisher password=hunter2',
        'publisher:hunter2@db/app.compiled.json',
        '',
        // Too long to look up: the system's own error would show it.
        `postgresql://publisher:hunter2@${'d'.repeat(5000)}`,
    ]) {
        process.env[variable] = value;
        strict_1.default.throws(() => (0, compiled_release_files_js_1.compiledReleaseDirectoryFrom)(variable), (error) => error.message.startsWith(`${variable} does not name a directory`) &&
            !error.message.includes('hunter2'));
    }
    // A real directory is taken whatever its name.
    const directory = directoryFor(t);
    for (const real of [`${directory}.json`, `${directory}@2:a=b`]) {
        (0, node_fs_1.mkdirSync)(real);
        process.env[variable] = real;
        strict_1.default.equal((0, compiled_release_files_js_1.compiledReleaseDirectoryFrom)(variable), real);
    }
});
(0, node_test_1.default)('RELEASE-SIZE-1: the recorded lineage must begin with the base lineage, in order', () => {
    const base = ['boot', 'one', 'two'];
    const refuses = (tree, problem) => {
        strict_1.default.match((0, release_lineage_base_js_1.lineagePrefixProblem)(base, tree) ?? 'accepted', problem, 'a lineage that lost or moved a recorded release was accepted');
    };
    strict_1.default.equal((0, release_lineage_base_js_1.lineagePrefixProblem)(base, base), undefined);
    strict_1.default.equal((0, release_lineage_base_js_1.lineagePrefixProblem)(base, [...base, 'three']), undefined);
    refuses(['boot', 'one'], /release two \(number 2\) is missing/u);
    refuses(['boot', 'one', 'mine', 'new'], /release two .* is missing/u);
    refuses(['boot', 'two', 'one'], /release one .* is moved or changed/u);
    refuses(['boot', 'one', 'mine', 'two'], /release two .* is moved/u);
    refuses(['other', 'one', 'two'], /release boot \(the bootstrap\)/u);
});
(0, node_test_1.default)('RELEASE-SIZE-1: the lineage check compares with the commit the branch came from, and refuses without one', (t) => {
    const root = (0, node_path_1.join)(directoryFor(t), '..');
    const directory = (0, node_path_1.join)(root, RELEASE);
    const single = `${directory}.json`;
    const { mustGit } = gitIn(root);
    const commit = (...message) => {
        mustGit('add', '-A', 'apps');
        mustGit('commit', '-q', ...message.flatMap((text) => ['-m', text]));
        return mustGit('rev-parse', 'HEAD');
    };
    const problems = (...bases) => (0, release_lineage_base_js_1.checkReleaseLineage)(root, bases).problems.join('\n');
    mustGit('init', '-q', '-b', 'main');
    // Main still holds the single file; the branch holds the directory.
    (0, node_fs_1.mkdirSync)((0, node_path_1.join)(single, '..'), { recursive: true });
    (0, node_fs_1.writeFileSync)(single, JSON.stringify(small(2)));
    const old = commit('main, single file');
    mustGit('checkout', '-q', '-b', 'lane');
    (0, node_fs_1.rmSync)(single);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(3));
    commit('the directory');
    strict_1.default.match(problems(), /shares with origin\/main cannot be found/u);
    mustGit('update-ref', 'refs/remotes/origin/main', old);
    strict_1.default.equal(problems(), '');
    const reordered = small(3);
    reordered.applications.reverse();
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, reordered);
    strict_1.default.match(problems(), /release 1{64} .* is moved or changed/u);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(1));
    strict_1.default.match(problems(), /release 2{64} \(number 2\) is missing/u);
    // A branch merely behind main is compared with where it left main.
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(3));
    mustGit('checkout', '-q', 'main');
    mustGit('merge', '-q', '--ff-only', 'lane');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(5));
    const ahead = commit('main moved on');
    mustGit('update-ref', 'refs/remotes/origin/main', ahead);
    mustGit('checkout', '-q', 'lane');
    strict_1.default.equal(problems(), '');
    // A queue entry is also compared with the entry before it, which main lacks.
    mustGit('checkout', '-q', '-b', 'queue', 'main');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(6));
    const first = commit('first entry');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(5));
    commit('second entry, wrong side');
    strict_1.default.equal(problems(), '');
    strict_1.default.match(problems(first), /release 6{64} .* is missing/u);
    strict_1.default.match(problems('0123456789'.repeat(4)), /cannot be found/u);
    // A re-baseline passes only when its own commit declares and performs it.
    const rebaselined = {
        application: small(9).applications[8],
        bootstrap: small(1).bootstrap,
        schemaVersion: 'northstar.web:compiled-application-release/v1',
    };
    mustGit('checkout', '-q', '-b', 'undeclared', 'main');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, rebaselined);
    commit('drop history');
    strict_1.default.match(problems(), /has a line "Re-baseline: <reason>"/u);
    mustGit('commit', '-q', '--allow-empty', '-m', 'Re-baseline: words only');
    strict_1.default.match(problems(), /release 1{64} .* is missing/u);
    mustGit('checkout', '-q', '-b', 'declared', 'main');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, rebaselined);
    const declaring = commit('New storage', 'Re-baseline: storage was refused');
    strict_1.default.equal(problems(), '');
    strict_1.default.ok((0, release_lineage_base_js_1.checkReleaseLineage)(root).notes.some((note) => note.includes(`re-baselined by ${declaring.slice(0, 12)} (storage was refused)`)));
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(5));
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(2));
    strict_1.default.match(problems(), /release 3{64} .* is missing/u);
    // ADR-0066's permission ends with the first tenant.
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, rebaselined);
    strict_1.default.equal(problems(), '');
    (0, node_fs_1.mkdirSync)((0, node_path_1.join)(root, 'docs/execution/rulings'), { recursive: true });
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(root, 'docs/execution/rulings/first-tenant.md'), '');
    strict_1.default.match(problems(), /release 1{64} .* is missing/u);
});
(0, node_test_1.default)('RELEASE-SIZE-1: a declared re-baseline main already has does not excuse releases lost later', (t) => {
    const root = (0, node_path_1.join)(directoryFor(t), '..');
    const directory = (0, node_path_1.join)(root, RELEASE);
    const single = `${directory}.json`;
    const { mustGit } = gitIn(root);
    const commit = (...message) => {
        mustGit('add', '-A', 'apps');
        mustGit('commit', '-q', ...message.flatMap((text) => ['-m', text]));
    };
    const ninth = small(9).applications[8];
    const rebaselined = {
        application: ninth,
        bootstrap: small(1).bootstrap,
        schemaVersion: 'northstar.web:compiled-application-release/v1',
    };
    mustGit('init', '-q', '-b', 'main');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, small(3));
    commit('three releases');
    mustGit('update-ref', 'refs/remotes/origin/main', 'main');
    // Two lanes carry their own copy of the re-baseline, one as the single file.
    mustGit('checkout', '-q', '-b', 'copied');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, rebaselined);
    commit('Copy', 'Re-baseline: adopt the new baseline');
    // Until main has it, the copy is the re-baseline.
    strict_1.default.deepEqual((0, release_lineage_base_js_1.checkReleaseLineage)(root).problems, []);
    mustGit('checkout', '-q', '-b', 'copied-single', 'main');
    (0, node_fs_1.rmSync)(directory, { recursive: true });
    (0, node_fs_1.writeFileSync)(single, JSON.stringify(rebaselined));
    commit('Copy', 'Re-baseline: adopt the new baseline');
    (0, node_fs_1.rmSync)(single);
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, rebaselined);
    commit('the directory');
    // Main lands the re-baseline, then grows by two.
    mustGit('checkout', '-q', 'main');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, rebaselined);
    commit('New storage', 'Re-baseline: storage was refused');
    (0, compiled_release_files_js_1.writeCompiledRelease)(directory, {
        ...small(2),
        applications: [ninth, ...small(2).applications],
    });
    commit('two more');
    mustGit('update-ref', 'refs/remotes/origin/main', 'main');
    for (const lane of ['copied', 'copied-single']) {
        mustGit('checkout', '-q', lane);
        mustGit('merge', '-q', '-s', 'ours', '-m', 'wrong side', 'main');
        strict_1.default.match((0, release_lineage_base_js_1.checkReleaseLineage)(root).problems.join('\n') || 'accepted', /release 1{64} \(number 2\) is missing/u, 'a re-baseline main already has excused a lost release');
    }
});
(0, node_test_1.default)('RELEASE-SIZE-1: the lineage command fails without a base, also through a symlinked checkout', (t) => {
    const link = (0, node_path_1.join)(directoryFor(t), '..', 'checkout');
    (0, node_fs_1.symlinkSync)(process.cwd(), link);
    for (const root of [process.cwd(), link]) {
        const run = (0, node_child_process_1.spawnSync)(process.execPath, [
            ...['--import', 'tsx'],
            (0, node_path_1.join)(root, 'apps/web/scripts/release-lineage-base.ts'),
            '0123456789'.repeat(4),
        ], { encoding: 'utf8' });
        strict_1.default.equal(run.status, 1, run.stderr);
        strict_1.default.match(run.stderr, /^RELEASE_LINEAGE_REFUSED .*cannot be found/mu);
    }
});
(0, node_test_1.default)('RELEASE-SIZE-1: no file in the repository approaches the size GitHub refuses', () => {
    const files = (0, tracked_file_sizes_mjs_1.trackedFileSizes)();
    strict_1.default.ok(files.some((file) => file.path === `${RELEASE}/index.json`));
    strict_1.default.deepEqual((0, tracked_file_sizes_mjs_1.oversizedFileProblems)(files), []);
    // The limit leaves room to react, and the old single file would have failed.
    strict_1.default.ok(tracked_file_sizes_mjs_1.TRACKED_FILE_LIMIT_BYTES * 2 < 100 * 1024 * 1024);
    strict_1.default.match((0, tracked_file_sizes_mjs_1.oversizedFileProblems)([{ path: 'big.json', bytes: 103_190_387 }])[0] ?? '', /^big\.json is 98\.4 MiB\. Files in this repository stay under 25 MiB, because GitHub refuses/u);
});
