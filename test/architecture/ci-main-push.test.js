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
const selector = (0, node_path_1.resolve)('.github/scripts/ci-selection.mjs');
const windowGate = (0, node_path_1.resolve)('scripts/check-merge-window.mjs');
const doctrine = (0, node_fs_1.readFileSync)('AGENTS.md', 'utf8');
const policy = 'scripts/non-executable-pathspec.json';
function repository(t) {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-4-'));
    t.after(() => (0, node_fs_1.rmSync)(dir, { recursive: true, force: true }));
    const repo = (0, node_path_1.join)(dir, 'repo');
    (0, node_fs_1.mkdirSync)(repo);
    const git = (...args) => (0, node_child_process_1.execFileSync)('git', args, { cwd: repo, encoding: 'utf8' }).trim();
    const commit = (path, body) => {
        (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)((0, node_path_1.join)(repo, path)), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, path), body);
        git('add', '--', path);
        git('commit', '-qm', path);
        return git('rev-parse', 'HEAD');
    };
    git('init', '-qb', 'main');
    git('config', 'user.name', 'Fixture');
    git('config', 'user.email', 'fixture@example.invalid');
    const fixtureSelector = (0, node_path_1.join)(repo, '.github/scripts/ci-selection.mjs');
    (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(fixtureSelector), { recursive: true });
    (0, node_fs_1.copyFileSync)(selector, fixtureSelector);
    (0, node_fs_1.mkdirSync)((0, node_path_1.join)(repo, 'scripts'));
    (0, node_fs_1.copyFileSync)(policy, (0, node_path_1.join)(repo, policy));
    git('add', '--', '.github/scripts/ci-selection.mjs', policy);
    const base = commit('AGENTS.md', doctrine);
    git('update-ref', 'refs/remotes/origin/main', base);
    const select = (event, ref = 'main', name = 'push') => {
        const eventFile = (0, node_path_1.join)(dir, 'event.json');
        (0, node_fs_1.writeFileSync)(eventFile, JSON.stringify(event));
        const result = (0, node_child_process_1.execFileSync)(process.execPath, [fixtureSelector], {
            cwd: repo,
            encoding: 'utf8',
            env: {
                ...process.env,
                GITHUB_EVENT_PATH: eventFile,
                GITHUB_EVENT_NAME: name,
                GITHUB_REF: `refs/heads/${ref}`,
                GITHUB_REF_NAME: ref,
                GITHUB_SHA: git('rev-parse', 'HEAD'),
                GITHUB_STEP_SUMMARY: (0, node_path_1.join)(dir, 'summary'),
                GITHUB_OUTPUT: (0, node_path_1.join)(dir, 'output'),
            },
        });
        return JSON.parse(result);
    };
    const requiresFull = (before, tip) => JSON.parse((0, node_child_process_1.execFileSync)(process.execPath, [
        '--input-type=module',
        '-e',
        "import { requiresFull } from './.github/scripts/ci-selection.mjs'; console.log(requiresFull(process.argv[1], process.argv[2]));",
        before,
        tip,
    ], { cwd: repo, encoding: 'utf8' }));
    return { dir, repo, git, commit, base, select, requiresFull };
}
(0, node_test_1.default)('a change to the docs pathspec cannot exempt its own push or merge window', (t) => {
    const { repo, git, commit, base, select, requiresFull } = repository(t);
    const paths = JSON.parse((0, node_fs_1.readFileSync)((0, node_path_1.join)(repo, policy), 'utf8'));
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, policy), JSON.stringify([...paths, ':!scripts', ':!packages']));
    git('add', '--', policy);
    const tip = commit('packages/x.ts', 'export {};');
    strict_1.default.deepEqual([select({ before: base }).tier, requiresFull(base, tip)], ['full', true], 'changing the docs pathspec must require full in both gates');
});
(0, node_test_1.default)('both gates use the docs pathspec committed at the range base', (t) => {
    const { repo, commit, base, select, requiresFull } = repository(t);
    const tip = commit('docs/record.md', 'record');
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, policy), '[]');
    strict_1.default.deepEqual([select({ before: base }).tier, requiresFull(base, tip)], ['quick', false]);
});
for (const path of [
    'docs/run.ts',
    '.agents/skills/s/tool.sh',
    'docs/contracts/fixture.json',
]) {
    (0, node_test_1.default)(`both gates require full for ${path}`, (t) => {
        const { commit, base, select, requiresFull } = repository(t);
        const tip = commit(path, 'fixture');
        strict_1.default.deepEqual([select({ before: base }).tier, requiresFull(base, tip)], ['full', true]);
    });
}
(0, node_test_1.default)('both gates require full for a Markdown symlink on either side of the change', (t) => {
    const { repo, git, base, select, requiresFull } = repository(t);
    (0, node_fs_1.mkdirSync)((0, node_path_1.join)(repo, 'docs'));
    (0, node_fs_1.symlinkSync)('../.github/scripts/ci-selection.mjs', (0, node_path_1.join)(repo, 'docs/reader.md'));
    git('add', '--', 'docs/reader.md');
    git('commit', '-qm', 'link');
    const linked = git('rev-parse', 'HEAD');
    strict_1.default.deepEqual([select({ before: base }).tier, requiresFull(base, linked)], ['full', true]);
    git('rm', '--', 'docs/reader.md');
    git('commit', '-qm', 'remove link');
    strict_1.default.deepEqual([select({ before: linked }).tier, requiresFull(linked, 'HEAD')], ['full', true]);
});
(0, node_test_1.default)('a main push containing code followed by a record runs full on the push itself', (t) => {
    const { commit, base, select } = repository(t);
    commit('test/unit/changed.test.ts', 'export {};');
    commit('docs/record.md', 'merge and run');
    const plan = select({ before: base });
    strict_1.default.equal(plan.tier, 'full', 'code earlier in the push needs full');
    strict_1.default.equal(plan.promote, false);
});
(0, node_test_1.default)('a main range that undoes an executable change still runs full', (t) => {
    const { commit, git, base, select } = repository(t);
    commit('temporary.ts', 'export {};');
    git('revert', '--no-edit', 'HEAD');
    strict_1.default.equal(select({ before: base }).tier, 'full', 'an executable change inside the range needs full');
});
(0, node_test_1.default)('a docs-only main range runs quick and retains the affected document reader', (t) => {
    const { commit, base, select } = repository(t);
    commit('docs/decisions/archive.md', 'decision');
    commit('.agents/skills/fixture/SKILL.md', 'doctrine');
    const plan = select({ before: base });
    strict_1.default.equal(plan.tier, 'quick', 'ordinary documentation should run quick');
    strict_1.default.equal(plan.promote, false);
    strict_1.default.deepEqual(plan.files, ['test/integration/trust-substrate.test.ts']);
});
(0, node_test_1.default)('a docs-only edit to the Critical definition runs full', (t) => {
    const { commit, base, select } = repository(t);
    commit('AGENTS.md', doctrine.replace('`db/migrations/**`', '`db/narrower/**`'));
    strict_1.default.equal(select({ before: base }).tier, 'full', 'changing the Critical block needs full');
});
(0, node_test_1.default)('a main push with a missing, zero or unavailable before runs full', (t) => {
    const { commit, base, select } = repository(t);
    commit('docs/record.md', 'documentation');
    for (const event of [
        {},
        { forced: true, before: '0'.repeat(40) },
        { forced: true, before: '1'.repeat(40) },
        { created: true, before: base },
    ]) {
        strict_1.default.equal(select(event).tier, 'full', 'an unbound range needs full');
    }
});
(0, node_test_1.default)('a Critical packet change with selectable tests stays quick', (t) => {
    const { commit, base, select } = repository(t);
    const path = 'test/postgres/scoped-reader.test.ts';
    commit(path, "export const sql = 'GRANT SELECT ON x TO reader';");
    const packet = select({}, 'packet/fixture', 'workflow_dispatch');
    strict_1.default.equal(packet.tier, 'quick', 'the packet should run its selected test');
    strict_1.default.equal(packet.promote, false);
    strict_1.default.deepEqual(packet.files, [path]);
    const pr = select({
        pull_request: {
            base: { sha: base },
            head: {
                ref: 'packet/fixture',
                repo: { full_name: process.env.GITHUB_REPOSITORY },
            },
        },
    }, 'pull/1/merge', 'pull_request');
    strict_1.default.equal(pr.tier, 'quick');
    strict_1.default.equal(select({}, 'candidate/fixture', 'workflow_dispatch').tier, 'full');
});
function train(t, buildMode) {
    const { dir, repo, git, base, commit } = repository(t);
    // BUILD-MODE-1: a tree may carry build-mode.json; without one it is strict.
    if (buildMode !== undefined)
        commit('build-mode.json', buildMode);
    // This file first enters main with the new one-row-per-merge rule.
    const start = commit('test/evidence/CI-4.expected-red.json', '{}');
    git('init', '-q', '--bare', (0, node_path_1.join)(dir, 'origin.git'));
    git('remote', 'add', 'origin', (0, node_path_1.join)(dir, 'origin.git'));
    git('push', '-q', 'origin', 'main');
    const packet = (path) => {
        git('switch', '-q', '--detach', start);
        return commit(path, path);
    };
    const merge = (parent, ...tips) => {
        git('switch', '-q', '--detach', parent);
        git('merge', '--no-ff', '-qm', 'integration', ...tips);
        return git('rev-parse', 'HEAD');
    };
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'token'), 'TRAIN-fixture');
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'gh'), `#!/bin/sh
case "$2" in
 *branch=main*) echo '{"workflow_runs":[{"id":1,"run_attempt":1,"status":"completed","conclusion":"success","head_sha":"base"}]}' ;;
 */runs/1/attempts/1/jobs*) echo '{"jobs":[{"name":"Executed-file reachability (full base)","conclusion":"success"}]}' ;;
 *head_sha="$GREEN_SHA&"*) printf '{"workflow_runs":[{"id":2,"run_attempt":1,"event":"workflow_dispatch","head_sha":"%s","status":"completed","conclusion":"success"}]}' "$GREEN_SHA" ;;
 *head_sha=*) echo '{"workflow_runs":[]}' ;;
 */runs/2/attempts/1/jobs*) printf '{"jobs":[{"name":"Executed-file reachability (full %s)","conclusion":"success"}]}' "$GREEN_SHA" ;;
 *) exit 2 ;;
esac
`, { mode: 0o755 });
    const check = (tip, green = tip, env = {}) => (0, node_child_process_1.spawnSync)(process.execPath, [windowGate, 'TRAIN-fixture', tip], {
        cwd: repo,
        encoding: 'utf8',
        env: {
            ...process.env,
            NORTH_STAR_BUILD_MODE: undefined,
            ...env,
            PATH: `${dir}:${process.env.PATH}`,
            GREEN_SHA: green,
            MERGE_WINDOW_FILE: (0, node_path_1.join)(dir, 'token'),
        },
    });
    return { base, start, repo, git, commit, packet, merge, check };
}
(0, node_test_1.default)('a train refuses a plain commit between merges', (t) => {
    const { start, packet, merge, commit, check } = train(t);
    const b = packet('b.ts');
    merge(start, packet('a.ts'));
    const plain = commit('renumber.ts', 'plain commit');
    const result = check(merge(plain, b));
    strict_1.default.equal(result.status, 1, 'plain commit admitted');
    strict_1.default.match(result.stderr, /two-parent merge/u);
});
(0, node_test_1.default)('a train refuses a stale first parent even with current main as second parent', (t) => {
    const { base, start, git, commit, merge, check } = train(t);
    git('switch', '-q', '--detach', base);
    const stale = commit('stale.ts', 'stale line');
    // Use a merge-only first-parent range off an older ancestor.
    const oldMerge = merge(base, stale);
    const result = check(merge(oldMerge, start));
    strict_1.default.equal(result.status, 1, 'stale first parent admitted');
    strict_1.default.match(result.stderr, /end at current origin\/main/u);
});
(0, node_test_1.default)('a train refuses a fourth merge', (t) => {
    const { start, packet, merge, check } = train(t);
    let tip = start;
    for (const path of ['a', 'b', 'c', 'd'])
        tip = merge(tip, packet(path));
    const result = check(tip);
    strict_1.default.equal(result.status, 1, 'fourth merge admitted');
    strict_1.default.match(result.stderr, /at most three/u);
});
const trainCapLifted = JSON.stringify({
    enabled: true,
    switches: { trainCapLifted: true },
    version: 1,
});
(0, node_test_1.default)('BUILD-MODE-1: build mode admits a train of five merges and keeps every other train rule', (t) => {
    const { start, packet, merge, commit, check } = train(t, trainCapLifted);
    let tip = start;
    for (const path of ['a', 'b', 'c', 'd', 'e'])
        tip = merge(tip, packet(path));
    const admitted = check(tip);
    strict_1.default.equal(admitted.status, 0, admitted.stderr);
    strict_1.default.match(admitted.stdout, /Merge window open/u);
    // Still the exact full green on the tip.
    const notGreen = check(tip, start);
    strict_1.default.equal(notGreen.status, 1);
    strict_1.default.match(notGreen.stderr, /Missing green full CI/u);
    // Still two-parent merges only.
    const plain = commit('plain.ts', 'plain commit');
    const withPlain = check(merge(plain, packet('f')));
    strict_1.default.equal(withPlain.status, 1);
    strict_1.default.match(withPlain.stderr, /two-parent merge/u);
    const octopus = check(merge(start, packet('g'), packet('h')));
    strict_1.default.equal(octopus.status, 1);
    strict_1.default.match(octopus.stderr, /two-parent merge/u);
});
(0, node_test_1.default)('BUILD-MODE-1: with the train switch off the fourth merge is refused again', (t) => {
    for (const config of [
        JSON.stringify({
            enabled: false,
            switches: { trainCapLifted: true },
            version: 1,
        }),
        JSON.stringify({
            enabled: true,
            switches: { trainCapLifted: false },
            version: 1,
        }),
    ]) {
        const { start, packet, merge, check } = train(t, config);
        let tip = start;
        for (const path of ['a', 'b', 'c', 'd'])
            tip = merge(tip, packet(path));
        const result = check(tip);
        strict_1.default.equal(result.status, 1, 'fourth merge admitted');
        strict_1.default.match(result.stderr, /at most three/u);
    }
    // The environment can only force strict, never relax.
    const { start, packet, merge, check } = train(t, trainCapLifted);
    let tip = start;
    for (const path of ['a', 'b', 'c', 'd'])
        tip = merge(tip, packet(path));
    const forced = check(tip, tip, { NORTH_STAR_BUILD_MODE: 'off' });
    strict_1.default.equal(forced.status, 1, 'fourth merge admitted with build mode off');
    strict_1.default.match(forced.stderr, /at most three/u);
});
(0, node_test_1.default)('an octopus is refused even with a full green', (t) => {
    const { start, packet, merge, check } = train(t);
    const result = check(merge(start, packet('a'), packet('b')));
    strict_1.default.equal(result.status, 1);
    strict_1.default.match(result.stderr, /two-parent merge/u);
});
(0, node_test_1.default)('three merges use one exact full on the tip and one row per packet tip', (t) => {
    const { start, repo, packet, merge, check } = train(t);
    const tips = [
        packet('code.ts'),
        packet('docs/b.md'),
        packet('docs/c.md'),
    ];
    const first = merge(start, tips[0]);
    const last = merge(merge(first, tips[1]), tips[2]);
    const wrong = check(last, first);
    strict_1.default.equal(wrong.status, 1);
    strict_1.default.match(wrong.stderr, /Missing green full CI/u);
    const green = check(last);
    strict_1.default.equal(green.status, 0, green.stderr);
    const log = (0, node_path_1.join)(repo, 'docs/execution/review-log.md');
    (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(log), { recursive: true });
    const records = (rows) => {
        (0, node_fs_1.writeFileSync)(log, rows
            .map((sha) => `| \`${sha}\` | packet | integration | merged — unread | today | ${last} |\n`)
            .join(''));
        return (0, node_child_process_1.spawnSync)('bash', [(0, node_path_1.resolve)('scripts/check-review-record.sh')], {
            cwd: repo,
            encoding: 'utf8',
            env: {
                ...process.env,
                REVIEW_RECORD_BASELINE: start,
                REVIEW_RECORD_BRANCH: last,
            },
        });
    };
    strict_1.default.equal(records(tips).status, 0);
    for (const omitted of tips)
        strict_1.default.equal(records(tips.filter((sha) => sha !== omitted)).status, 1, 'missing packet row admitted');
});
(0, node_test_1.default)('queue selection runs full in place even for a docs-only diff', (t) => {
    const { commit, select } = repository(t);
    commit('docs/record.md', 'record');
    for (const [event, ref] of [
        ['merge_group', 'ordinary'],
        ['workflow_dispatch', 'gh-readonly-queue/main/pr-42-a'],
    ]) {
        const plan = select({ inputs: { tier: 'quick' } }, ref, event);
        strict_1.default.equal(plan.tier, 'full', `${event} selected quick`);
        strict_1.default.equal(plan.promote, false);
    }
});
(0, node_test_1.default)('the train refuses a shared packet ancestor only while it is queued for main', (t) => {
    const { start, git, packet, merge, check } = train(t);
    const shared = packet('shared.ts');
    const candidate = merge(start, shared);
    const queued = merge(merge(start, packet('ahead.ts')), shared);
    const ref = 'refs/heads/gh-readonly-queue/main/pr-42-a';
    git('push', '-q', 'origin', `${queued}:${ref}`);
    const refused = check(candidate);
    strict_1.default.equal(refused.status, 1);
    strict_1.default.match(refused.stderr, new RegExp(`Train commit ${shared} is in the live main merge queue`, 'u'));
    git('push', '-q', 'origin', `:${ref}`, `${queued}:refs/heads/gh-readonly-queue/other/pr-42-a`);
    const admitted = check(candidate);
    strict_1.default.equal(admitted.status, 0, admitted.stderr);
});
