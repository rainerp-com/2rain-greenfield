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
const node_url_1 = require("node:url");
const node_test_1 = __importDefault(require("node:test"));
const typescript_1 = __importDefault(require("typescript"));
const postgres_shards_mjs_1 = require("../../scripts/postgres-shards.mjs");
const reachability_producers_js_1 = require("../helpers/reachability-producers.js");
const loadJobs = async () => (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/ci-job-names.mjs')).href));
const load = async () => (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/pr-records-reuse.mjs')).href));
const loadShared = async () => (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/main-push-reuse.mjs')).href));
const REPO = 'owner/repo';
const record = 'docs/execution/packets/LANE-1.md';
// The shapes today's ci.yml uses, small: a plain job, a matrix, a full-only
// job, promotion, the canceller and the roll-up.
const WORKFLOW = `name: CI
jobs:
  select:
    name: Select CI tier and covered tests
  promote:
    name: Run full CI on the selected commit
    if: needs.select.outputs.promote == 'true'
  quality:
    name: Clean install, quality, and build
    if: needs.select.outputs.promote == 'false'
  fail-fast:
    if: always() && needs.quality.result == 'failure' && needs.quality.outputs.broken == 'true'
    name: Cancel the run when types or build are broken
  postgres:
    if: needs.select.outputs.promote == 'false' && needs.select.outputs.tier == 'full'
    name: PostgreSQL (shard \${{ matrix.shard }})
    strategy:
      matrix:
        # longest first
        shard:
          [
            2,
            1,
          ]
  browser:
    if: needs.select.outputs.promote == 'false' && needs.select.outputs.tier == 'full'
    name: Browser
  reachability:
    name: Executed-file reachability (\${{ needs.select.outputs.tier }} \${{ inputs.merge_sha || github.sha }})
    if: \${{ !cancelled() && needs.select.outputs.promote != 'true' }}
  ci-gate:
    name: CI gate
    if: always()
`;
function world(t) {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-speed-3-'));
    t.after(() => (0, node_fs_1.rmSync)(dir, { recursive: true, force: true }));
    const raw = (...args) => (0, node_child_process_1.execFileSync)('git', args, { cwd: dir, encoding: 'utf8' }).trim();
    const write = (path, body) => {
        (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)((0, node_path_1.join)(dir, path)), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, path), body);
    };
    const commit = (message, edit) => {
        edit();
        raw('add', '-A');
        raw('commit', '-q', '--allow-empty', '-m', message);
        return raw('rev-parse', 'HEAD');
    };
    const merge = (base, head) => {
        raw('checkout', '-q', '--detach', base);
        raw('merge', '-q', '--no-ff', '--no-edit', head);
        return raw('rev-parse', 'HEAD');
    };
    raw('init', '-qb', 'main');
    raw('config', 'user.name', 'Fixture');
    raw('config', 'user.email', 'fixture@example.invalid');
    raw('config', 'core.fileMode', 'true');
    const base = commit('base', () => {
        write('.github/workflows/ci.yml', WORKFLOW);
        write('src/a.ts', 'export const a = 1;\n');
        write(record, '# LANE-1\nCI tier: pending full\n');
    });
    raw('checkout', '-q', '-b', 'packet/LANE-1');
    const previous = commit('code', () => write('src/a.ts', 'export const a = 2;\n'));
    // What the commit API answers for a commit that exists in this repository.
    const answerFor = (sha) => ({
        parents: raw('rev-list', '--parents', '-n', '1', sha).split(' ').slice(1),
        tree: raw('rev-parse', `${sha}^{tree}`),
    });
    return { dir, raw, write, commit, merge, answerFor, base, previous };
}
const jobsFor = (merge, overrides = []) => [
    { name: 'Select CI tier and covered tests', conclusion: 'success' },
    { name: 'Clean install, quality, and build', conclusion: 'success' },
    { name: 'PostgreSQL (shard 1)', conclusion: 'success' },
    { name: 'PostgreSQL (shard 2)', conclusion: 'success' },
    { name: 'Browser', conclusion: 'success' },
    { name: 'Run full CI on the selected commit', conclusion: 'skipped' },
    {
        name: 'Cancel the run when types or build are broken',
        conclusion: 'skipped',
    },
    { name: `Executed-file reachability (full ${merge})`, conclusion: 'success' },
    { name: 'CI gate', conclusion: 'success' },
    ...overrides,
];
const fullRun = (merge, headSha, changes = {}) => ({
    id: 41,
    run_attempt: 1,
    event: 'workflow_dispatch',
    status: 'completed',
    conclusion: 'success',
    head_sha: headSha,
    display_title: `CI full · ${merge}`,
    html_url: 'https://github.com/owner/repo/actions/runs/41',
    ...changes,
});
const PR = 7;
const queueRun = (base, changes = {}) => ({
    id: 77,
    run_attempt: 1,
    event: 'merge_group',
    status: 'completed',
    conclusion: 'success',
    head_branch: `gh-readonly-queue/main/pr-${PR}-${base}`,
    ...changes,
});
function recorded({ runs = {}, queue = {}, commits = {}, jobs = {}, }) {
    return async (path) => {
        let match = /^actions\/workflows\/ci\.yml\/runs\?(?:head_sha=([0-9a-f]{40})&event=workflow_dispatch|branch=([^&]+)&event=merge_group)&per_page=100&page=([1-9]\d*)$/u.exec(path);
        if (match) {
            const page = Number(match[3]);
            const all = (match[1] ? runs[match[1]] : queue[decodeURIComponent(match[2])]) ??
                [];
            return {
                total_count: all.length,
                workflow_runs: all.slice((page - 1) * 100, page * 100),
            };
        }
        match = /^git\/commits\/([0-9a-f]{40})$/u.exec(path);
        if (match) {
            const answer = commits[match[1]];
            if (!answer || answer === 'gone')
                throw new Error('HTTP 404');
            return {
                sha: match[1],
                tree: { sha: answer.tree },
                parents: answer.parents.map((sha) => ({ sha })),
            };
        }
        match =
            /^actions\/runs\/(\d+)\/attempts\/\d+\/jobs\?per_page=100&page=1$/u.exec(path);
        if (match && jobs[Number(match[1])])
            return { jobs: jobs[Number(match[1])] };
        throw new Error(`HTTP 404 ${path}`);
    };
}
async function decideAt(w, { head, base = w.base, get, eventName = 'pull_request', ref = 'refs/pull/7/merge', fork = false, plan = { tier: 'full', promote: 'true' }, inputs, gitWrap = (git) => git, }) {
    const { decide, runGit } = await load();
    w.merge(base, head);
    return decide({
        env: {
            GITHUB_EVENT_NAME: eventName,
            GITHUB_REF: ref,
            GITHUB_REPOSITORY: REPO,
        },
        event: {
            ...(inputs ? { inputs } : {}),
            pull_request: {
                number: PR,
                head: { sha: head, repo: { full_name: fork ? 'fork/repo' : REPO } },
                base: { sha: base },
            },
        },
        plan,
        git: gitWrap(runGit(w.dir)),
        get,
    });
}
// The standard source: P's full dispatch, its merge commit and its jobs.
function sourceFor(w, runChanges = {}) {
    const mergePrev = w.merge(w.base, w.previous);
    w.raw('checkout', '-q', 'packet/LANE-1');
    const run = fullRun(mergePrev, w.previous, runChanges);
    return {
        mergePrev,
        run,
        answers: {
            runs: { [w.previous]: [run] },
            commits: { [mergePrev]: w.answerFor(mergePrev) },
            jobs: { 41: jobsFor(mergePrev) },
        },
    };
}
const recordEdit = (w, text = 'CI tier: full x\n') => w.commit('record', () => w.write(record, `# LANE-1\n${text}`));
(0, node_test_1.default)('a records-only head reuses the full run of the previous head, and a chain walks back to it', async (t) => {
    const w = world(t);
    const { answers, mergePrev } = sourceFor(w);
    const head = recordEdit(w);
    const first = await decideAt(w, { head, get: recorded(answers) });
    strict_1.default.equal(first.reuse, true, first.reason);
    strict_1.default.equal(first.runId, 41);
    strict_1.default.equal(first.previousHead, w.previous);
    strict_1.default.equal(first.mergeSha, mergePrev);
    // The run at `head` reused, so it is no source; the next head walks past it.
    w.raw('checkout', '-q', 'packet/LANE-1');
    const next = recordEdit(w, 'CI tier: full y\n');
    const chained = await decideAt(w, { head: next, get: recorded(answers) });
    strict_1.default.equal(chained.reuse, true, chained.reason);
    strict_1.default.equal(chained.previousHead, w.previous);
});
(0, node_test_1.default)('a source dispatched from the base binds through the merge commit parents', async (t) => {
    const w = world(t);
    const { mergePrev, answers } = sourceFor(w);
    const head = recordEdit(w);
    const run = fullRun(mergePrev, w.base);
    const decision = await decideAt(w, {
        head,
        get: recorded({ ...answers, runs: { [w.base]: [run] } }),
    });
    strict_1.default.equal(decision.reuse, true, decision.reason);
});
(0, node_test_1.default)('a fork, the queue, main and an explicit full request never reuse', async (t) => {
    const w = world(t);
    const { answers } = sourceFor(w);
    const head = recordEdit(w);
    const get = recorded(answers);
    const cases = [
        ['fork', { fork: true }],
        [
            'queue',
            {
                eventName: 'merge_group',
                ref: 'refs/heads/gh-readonly-queue/main/pr-7',
            },
        ],
        ['queue branch', { ref: 'refs/heads/gh-readonly-queue/main/pr-7' }],
        ['main push', { eventName: 'push', ref: 'refs/heads/main' }],
        ['main ref', { ref: 'refs/heads/main' }],
        [
            'dispatch',
            { eventName: 'workflow_dispatch', ref: 'refs/heads/packet/LANE-1' },
        ],
        ['explicit full', { inputs: { tier: 'full' } }],
        ['quick plan', { plan: { tier: 'quick', promote: 'false' } }],
    ];
    for (const [label, options] of cases) {
        const decision = await decideAt(w, { head, get, ...options });
        strict_1.default.equal(decision.reuse, false, `${label} reused`);
    }
});
(0, node_test_1.default)('a rename, deletion, symlink, executable mode or other path never reuses', async (t) => {
    const w = world(t);
    const { answers } = sourceFor(w);
    const get = recorded(answers);
    const variants = [
        [
            'symlink',
            () => (0, node_fs_1.symlinkSync)('LANE-1.md', (0, node_path_1.join)(w.dir, 'docs/execution/packets/LINK.md')),
        ],
        ['executable mode', () => (0, node_fs_1.chmodSync)((0, node_path_1.join)(w.dir, record), 0o755)],
        ['rename', () => w.raw('mv', record, 'docs/execution/packets/LANE-2.md')],
        ['deletion', () => (0, node_fs_1.unlinkSync)((0, node_path_1.join)(w.dir, record))],
        ['nested record', () => w.write('docs/execution/packets/sub/X.md', 'x\n')],
        ['other document', () => w.write('docs/execution/ledger.md', 'x\n')],
        ['code', () => w.write('src/a.ts', 'export const a = 3;\n')],
        [
            'non-Markdown record',
            () => w.write('docs/execution/packets/X.json', '{}\n'),
        ],
    ];
    for (const [label, edit] of variants) {
        w.raw('checkout', '-q', '-f', 'packet/LANE-1');
        w.raw('reset', '-q', '--hard', w.previous);
        const head = w.commit(label, edit);
        const decision = await decideAt(w, { head, get });
        strict_1.default.equal(decision.reuse, false, `${label} reused`);
    }
    // A records-only commit on top of a bad one does not reach back past it.
    w.raw('checkout', '-q', '-f', 'packet/LANE-1');
    w.raw('reset', '-q', '--hard', w.previous);
    w.commit('mode', () => (0, node_fs_1.chmodSync)((0, node_path_1.join)(w.dir, record), 0o755));
    const head = w.commit('record', () => w.write('docs/execution/packets/B.md', 'b\n'));
    const decision = await decideAt(w, { head, get });
    strict_1.default.equal(decision.reuse, false, 'reached past an executable record');
});
(0, node_test_1.default)('a moved base, a force-push or a merge commit in between never reuses', async (t) => {
    const w = world(t);
    const { answers, mergePrev } = sourceFor(w);
    const head = recordEdit(w);
    // Moved base: main gained a commit; the old merge commit joined the old base.
    w.raw('checkout', '-q', 'main');
    const moved = w.commit('main moved', () => w.write('src/b.ts', 'b\n'));
    w.raw('checkout', '-q', 'packet/LANE-1');
    const movedDecision = await decideAt(w, {
        head,
        base: moved,
        get: recorded(answers),
    });
    strict_1.default.equal(movedDecision.reuse, false, 'moved base reused');
    // The base moved by a commit that changes nothing: the merge trees agree,
    // so only the same-base-SHA binding refuses it.
    w.raw('checkout', '-q', '-b', 'main-empty', w.base);
    const empty = w.commit('main moved, same tree', () => { });
    w.raw('checkout', '-q', 'packet/LANE-1');
    const emptyDecision = await decideAt(w, {
        head,
        base: empty,
        get: recorded({
            ...answers,
            runs: { ...answers.runs, [empty]: [] },
        }),
    });
    strict_1.default.equal(emptyDecision.reuse, false, 'moved base with the same tree reused');
    // Force-push: a new history whose records-only tip sits on another code
    // commit. A base-dispatched run of the old head binds to the old head only.
    w.raw('checkout', '-q', '-B', 'packet/LANE-1', w.base);
    const rewritten = w.commit('code again', () => w.write('src/a.ts', 'export const a = 4;\n'));
    const forced = recordEdit(w);
    const forcedDecision = await decideAt(w, {
        head: forced,
        get: recorded({
            ...answers,
            runs: { [w.previous]: [], [w.base]: [fullRun(mergePrev, w.base)] },
        }),
    });
    strict_1.default.equal(forcedDecision.reuse, false, 'force-pushed head reused');
    strict_1.default.notEqual(rewritten, w.previous);
    // A merge commit between P and H (records only) ends the walk.
    w.raw('checkout', '-q', '-B', 'packet/LANE-1', w.previous);
    w.raw('checkout', '-q', '-b', 'side', w.previous);
    w.commit('side record', () => w.write('docs/execution/packets/S.md', 's\n'));
    w.raw('checkout', '-q', 'packet/LANE-1');
    w.raw('merge', '-q', '--no-ff', '--no-edit', 'side');
    const afterMerge = recordEdit(w);
    const mergeDecision = await decideAt(w, {
        head: afterMerge,
        get: recorded(answers),
    });
    strict_1.default.equal(mergeDecision.reuse, false, 'merge commit in between reused');
});
(0, node_test_1.default)('a spoofed title from another branch or another ci.yml never reuses', async (t) => {
    const w = world(t);
    const { answers, mergePrev, run } = sourceFor(w);
    const head = recordEdit(w);
    // A run listed under P whose head is some other branch commit.
    w.raw('checkout', '-q', '-b', 'spoof', w.base);
    const spoof = w.commit('spoof ci', () => w.write('.github/workflows/ci.yml', `${WORKFLOW}# spoof\n`));
    w.raw('checkout', '-q', 'packet/LANE-1');
    const listed = await decideAt(w, {
        head,
        get: recorded({
            ...answers,
            runs: { [w.previous]: [{ ...run, head_sha: spoof }] },
            jobs: {},
        }),
    });
    strict_1.default.equal(listed.reuse, false, 'spoofed head reused');
    // The same, from a branch commit that keeps this ci.yml: only the binding
    // of the run's head to P or the base refuses it.
    w.raw('checkout', '-q', '-b', 'spoof-same', w.base);
    const sameWorkflow = w.commit('spoof code', () => w.write('src/c.ts', 'export const c = 1;\n'));
    w.raw('checkout', '-q', 'packet/LANE-1');
    const sameListed = await decideAt(w, {
        head,
        get: recorded({
            ...answers,
            runs: { [w.previous]: [{ ...run, head_sha: sameWorkflow }] },
        }),
    });
    strict_1.default.equal(sameListed.reuse, false, 'spoofed head with the same ci.yml reused');
    // A run listed under P whose merge commit joins the base and another head
    // with the same content: only the second-parent binding refuses it.
    w.raw('checkout', '-q', '-b', 'twin', w.base);
    const twin = w.commit('twin code', () => w.write('src/a.ts', 'export const a = 2;\n'));
    strict_1.default.notEqual(twin, w.previous);
    const twinMerge = w.merge(w.base, twin);
    w.raw('checkout', '-q', 'packet/LANE-1');
    const twinDecision = await decideAt(w, {
        head,
        get: recorded({
            runs: { [w.previous]: [fullRun(twinMerge, w.previous)] },
            commits: { [twinMerge]: w.answerFor(twinMerge) },
            jobs: { 41: jobsFor(twinMerge) },
        }),
    });
    strict_1.default.equal(twinDecision.reuse, false, 'merge commit of another head reused');
    // The packet changed ci.yml, so a dispatch from the base ran another
    // workflow, even though its title and merge parents match.
    w.raw('checkout', '-q', '-B', 'packet/LANE-1', w.previous);
    const p2 = w.commit('workflow', () => w.write('.github/workflows/ci.yml', `${WORKFLOW}# packet edit\n`));
    const m2 = w.merge(w.base, p2);
    w.raw('checkout', '-q', 'packet/LANE-1');
    const h2 = recordEdit(w);
    const fromBase = await decideAt(w, {
        head: h2,
        get: recorded({
            runs: { [w.base]: [fullRun(m2, w.base)] },
            commits: { [m2]: w.answerFor(m2) },
            jobs: { 41: jobsFor(m2) },
        }),
    });
    strict_1.default.equal(fromBase.reuse, false, 'run with another ci.yml reused');
    strict_1.default.match(fromBase.reason ?? '', /another ci\.yml/u);
    strict_1.default.ok(mergePrev);
});
(0, node_test_1.default)('a cancelled, failed, quick, reused or partly skipped source never reuses', async (t) => {
    const w = world(t);
    const { answers, mergePrev, run } = sourceFor(w);
    const head = recordEdit(w);
    const cases = [
        ['cancelled', { conclusion: 'cancelled' }, jobsFor(mergePrev)],
        ['failed', { conclusion: 'failure' }, jobsFor(mergePrev)],
        [
            'quick title',
            { display_title: `CI quick · ${mergePrev}` },
            jobsFor(mergePrev),
        ],
        ['pull_request event', { event: 'pull_request' }, jobsFor(mergePrev)],
        [
            'partly skipped',
            {},
            jobsFor(mergePrev).map((job) => job.name === 'PostgreSQL (shard 2)'
                ? { ...job, conclusion: 'skipped' }
                : job),
        ],
        [
            'missing shard',
            {},
            jobsFor(mergePrev).filter((job) => job.name !== 'PostgreSQL (shard 2)'),
        ],
        [
            'unknown job',
            {},
            jobsFor(mergePrev, [{ name: 'New checks', conclusion: 'success' }]),
        ],
        [
            'renamed job',
            {},
            jobsFor(mergePrev).map((job) => job.name === 'Browser' ? { ...job, name: 'Browser runner' } : job),
        ],
        [
            'repeated job',
            {},
            jobsFor(mergePrev, [{ name: 'Browser', conclusion: 'success' }]),
        ],
        // The red attempt before a green re-run is not outvoted by it.
        ['re-run', { run_attempt: 2 }, jobsFor(mergePrev)],
        [
            'unfinished',
            { status: 'in_progress', conclusion: null },
            jobsFor(mergePrev),
        ],
        [
            'without full reachability',
            {},
            jobsFor(mergePrev).filter((job) => !job.name.startsWith('Executed-file')),
        ],
        [
            'quick reachability',
            {},
            jobsFor(mergePrev).map((job) => job.name.startsWith('Executed-file')
                ? { ...job, name: `Executed-file reachability (quick ${mergePrev})` }
                : job),
        ],
        ['no jobs', {}, []],
    ];
    for (const [label, changes, jobs] of cases) {
        const decision = await decideAt(w, {
            head,
            get: recorded({
                ...answers,
                runs: { [w.previous]: [{ ...run, ...changes }] },
                jobs: { 41: jobs },
            }),
        });
        strict_1.default.equal(decision.reuse, false, `${label} source reused`);
    }
    // A failed bound run is not outvoted by a green one of the same head.
    const outvoted = await decideAt(w, {
        head,
        get: recorded({
            ...answers,
            runs: { [w.previous]: [run, { ...run, id: 42, conclusion: 'failure' }] },
        }),
    });
    strict_1.default.equal(outvoted.reuse, false, 'red run outvoted');
    // A red run of an earlier head of the same code is not outvoted by a green
    // one of a nearer head (the records-only head between them).
    w.raw('checkout', '-q', '-f', 'packet/LANE-1');
    const mergeHead = w.merge(w.base, head);
    w.raw('checkout', '-q', 'packet/LANE-1');
    const next = recordEdit(w, 'CI tier: full z\n');
    const chain = (conclusion) => ({
        runs: {
            [w.previous]: [{ ...run, conclusion }],
            [head]: [fullRun(mergeHead, head, { id: 43 })],
        },
        commits: {
            [mergePrev]: w.answerFor(mergePrev),
            [mergeHead]: w.answerFor(mergeHead),
        },
        jobs: { 41: jobsFor(mergePrev), 43: jobsFor(mergeHead) },
    });
    const nearer = await decideAt(w, {
        head: next,
        get: recorded(chain('success')),
    });
    strict_1.default.equal(nearer.runId, 43, nearer.reason);
    const older = await decideAt(w, {
        head: next,
        get: recorded(chain('failure')),
    });
    strict_1.default.equal(older.reuse, false, 'red run of an earlier head outvoted');
    // Nor is a red, cancelled or unfinished merge queue run of this pull request
    // on this base; a queue run on another base says nothing about this one.
    const queueBranch = `gh-readonly-queue/main/pr-${PR}-${w.base}`;
    for (const [label, changes, reuse] of [
        ['green', {}, true],
        ['failed', { conclusion: 'failure' }, false],
        ['cancelled', { conclusion: 'cancelled' }, false],
        ['unfinished', { status: 'in_progress', conclusion: null }, false],
    ]) {
        const decision = await decideAt(w, {
            head,
            get: recorded({
                ...answers,
                queue: { [queueBranch]: [queueRun(w.base, changes)] },
            }),
        });
        strict_1.default.equal(decision.reuse, reuse, `${label} queue run: ${decision.reason ?? 'reused'}`);
    }
    // A run that reused skipped every full-only job, so it can never qualify.
    const { executedFull } = await load();
    const reusedJobs = jobsFor(mergePrev).map((job) => /PostgreSQL|Browser/u.test(job.name)
        ? { ...job, conclusion: 'skipped' }
        : job);
    strict_1.default.throws(() => executedFull(run, mergePrev, jobsFor(mergePrev), WORKFLOW.replace('Executed-file', 'Run-file')), /no full reachability job/u);
    strict_1.default.equal(executedFull(run, mergePrev, reusedJobs, WORKFLOW), false, 'reused run qualified');
});
(0, node_test_1.default)('an unreadable merge commit or any lookup error runs normally', async (t) => {
    const w = world(t);
    const { answers, mergePrev } = sourceFor(w);
    const head = recordEdit(w);
    const gone = await decideAt(w, {
        head,
        get: recorded({ ...answers, commits: { [mergePrev]: 'gone' } }),
    });
    strict_1.default.equal(gone.reuse, false, 'lookup error reused');
    strict_1.default.match(gone.reason ?? '', /lookup failed/u);
    const jobsDown = await decideAt(w, {
        head,
        get: recorded({ ...answers, jobs: {} }),
    });
    strict_1.default.equal(jobsDown.reuse, false, 'lookup error reused');
    const listingDown = await decideAt(w, {
        head,
        get: async () => {
            throw new Error('HTTP 502');
        },
    });
    strict_1.default.equal(listingDown.reuse, false, 'lookup error reused');
    strict_1.default.match(listingDown.reason ?? '', /HTTP 502/u);
    // A listing that shows fewer runs than it counts may hide a red one.
    const short = await decideAt(w, {
        head,
        get: async (path) => {
            const answer = await recorded(answers)(path);
            return path.includes('/runs?') ? { ...answer, total_count: 9 } : answer;
        },
    });
    strict_1.default.equal(short.reuse, false, 'short listing reused');
    strict_1.default.match(short.reason ?? '', /incomplete run listing/u);
});
(0, node_test_1.default)('a source whose merge commit does not hold the real merge of base and P never reuses', async (t) => {
    const w = world(t);
    const { answers, run } = sourceFor(w);
    const head = recordEdit(w);
    // Parents exactly [base, P], but the tree is the base's (P's change gutted).
    const crafted = w.raw('commit-tree', `${w.base}^{tree}`, '-p', w.base, '-p', w.previous, '-m', 'crafted');
    const decision = await decideAt(w, {
        head,
        get: recorded({
            runs: {
                [w.previous]: [{ ...run, display_title: `CI full · ${crafted}` }],
            },
            commits: { [crafted]: w.answerFor(crafted) },
            jobs: { 41: jobsFor(crafted) },
        }),
    });
    strict_1.default.equal(decision.reuse, false, 'crafted merge commit reused');
    strict_1.default.match(decision.reason ?? '', /not the merge of base/u);
    // A tree the API does not give is unreadable: run normally.
    const noTree = await decideAt(w, {
        head,
        get: async (path) => {
            const answer = (await recorded(answers)(path));
            if (path.startsWith('git/commits/'))
                delete answer.tree;
            return answer;
        },
    });
    strict_1.default.equal(noTree.reuse, false, 'merge commit without a tree reused');
    strict_1.default.match(noTree.reason ?? '', /unreadable merge commit/u);
    // A merge-tree that fails (an old git, a conflict, a missing object) is a
    // doubt: run normally.
    const failing = await decideAt(w, {
        head,
        get: recorded(answers),
        gitWrap: (git) => (...args) => {
            if (args[0] === 'merge-tree')
                throw new Error('merge-tree failed');
            return git(...args);
        },
    });
    strict_1.default.equal(failing.reuse, false, 'failed merge-tree reused');
    strict_1.default.match(failing.reason ?? '', /merge-tree failed/u);
});
// A source for any base and head: its full dispatch, merge commit and jobs.
function answersOn(w, base, head) {
    const merged = w.merge(base, head);
    return {
        runs: { [head]: [fullRun(merged, head)] },
        commits: { [merged]: w.answerFor(merged) },
        jobs: { 41: jobsFor(merged) },
    };
}
(0, node_test_1.default)('a record edit that the merge carries into another file never reuses', async (t) => {
    const w = world(t);
    // Main moved the record; the branch started before that and still edits it.
    w.raw('checkout', '-q', 'main');
    const base = w.commit('main moved the record', () => {
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(w.dir, 'test/fixtures'), { recursive: true });
        w.raw('mv', record, 'test/fixtures/A.txt');
    });
    const answers = answersOn(w, base, w.previous);
    const tested = w.raw('rev-parse', 'HEAD^{tree}');
    w.raw('checkout', '-q', 'packet/LANE-1');
    const head = recordEdit(w);
    const decision = await decideAt(w, { head, base, get: recorded(answers) });
    // The commit is records-only, but what is under test differs elsewhere.
    strict_1.default.equal(w.raw('diff', '--name-status', w.previous, head), `M\t${record}`);
    strict_1.default.equal(w.raw('diff', '--name-status', tested, 'HEAD'), 'M\ttest/fixtures/A.txt');
    strict_1.default.equal(decision.reuse, false, 'edit carried into a moved file reused');
    strict_1.default.match(decision.reason ?? '', /tree under test/u);
});
(0, node_test_1.default)('a moved submodule pointer that .gitmodules hides never reuses', async (t) => {
    const w = world(t);
    const pointer = (sha) => w.raw('update-index', '--add', '--cacheinfo', `160000,${sha},vendor/x`);
    w.raw('checkout', '-q', 'packet/LANE-1');
    w.write('.gitmodules', '[submodule "x"]\n\tpath = vendor/x\n\turl = ./x\n\tignore = all\n');
    w.raw('add', '.gitmodules');
    pointer(w.base);
    w.raw('commit', '-q', '-m', 'submodule');
    const previous = w.raw('rev-parse', 'HEAD');
    const answers = answersOn(w, w.base, previous);
    w.raw('checkout', '-q', 'packet/LANE-1');
    w.write(record, '# LANE-1\nCI tier: full x\n');
    w.raw('add', record);
    pointer(w.previous);
    w.raw('commit', '-q', '-m', 'record and pointer');
    const head = w.raw('rev-parse', 'HEAD');
    strict_1.default.match(w.raw('diff', '--raw', '--ignore-submodules=none', previous, head), /^:160000 160000 .*\tvendor\/x$/mu);
    const decision = await decideAt(w, { head, get: recorded(answers) });
    strict_1.default.equal(decision.reuse, false, 'hidden submodule pointer reused');
});
(0, node_test_1.default)('a red full run of the head itself is not passed over when the pull request is reopened', async (t) => {
    const w = world(t);
    const { answers } = sourceFor(w);
    const head = recordEdit(w);
    const merged = w.merge(w.base, head);
    w.raw('checkout', '-q', 'packet/LANE-1');
    const at = (changes) => decideAt(w, {
        head,
        get: recorded({
            ...answers,
            runs: {
                ...answers.runs,
                [head]: [{ ...fullRun(merged, head), id: 43, ...changes }],
            },
            commits: { ...answers.commits, [merged]: w.answerFor(merged) },
        }),
    });
    for (const changes of [{ conclusion: 'failure' }, { run_attempt: 2 }]) {
        const decision = await at(changes);
        strict_1.default.equal(decision.reuse, false, JSON.stringify(changes));
        strict_1.default.match(decision.reason ?? '', /full run 43 of this head/u);
    }
    strict_1.default.equal((await at({})).reuse, true);
});
(0, node_test_1.default)('a red run of the same code on a later page of the listing still refuses', async (t) => {
    const w = world(t);
    const { answers, mergePrev, run } = sourceFor(w);
    const head = recordEdit(w);
    // 100 unrelated dispatches of the base fill page 1; the red one is on page 2.
    const filler = Array.from({ length: 100 }, (_, i) => ({
        ...run,
        id: 1000 + i,
        head_sha: w.base,
        display_title: `CI quick · ${mergePrev}`,
    }));
    const red = { ...fullRun(mergePrev, w.base), id: 42, conclusion: 'failure' };
    const later = await decideAt(w, {
        head,
        get: recorded({
            ...answers,
            runs: { ...answers.runs, [w.base]: [...filler, red] },
        }),
    });
    strict_1.default.equal(later.reuse, false, 'red run on a later page outvoted');
    // More pages than the limit is a doubt: run normally.
    const endless = Array.from({ length: 1000 }, (_, i) => ({
        ...filler[0],
        id: 5000 + i,
    }));
    const tooMany = await decideAt(w, {
        head,
        get: recorded({ ...answers, runs: { ...answers.runs, [w.base]: endless } }),
    });
    strict_1.default.equal(tooMany.reuse, false, 'endless listing reused');
    strict_1.default.match(tooMany.reason ?? '', /more than 10 pages/u);
});
(0, node_test_1.default)('an unreadable event file runs normally instead of failing the job', async (t) => {
    const w = world(t);
    const { decide, runGit } = await load();
    const garbage = (0, node_path_1.join)(w.dir, 'event.json');
    (0, node_fs_1.writeFileSync)(garbage, '{ not json');
    for (const [label, path] of [
        ['missing', (0, node_path_1.join)(w.dir, 'no-such-event.json')],
        ['garbage', garbage],
    ]) {
        const decision = await decide({
            env: {
                GITHUB_EVENT_NAME: 'pull_request',
                GITHUB_REF: 'refs/pull/7/merge',
                GITHUB_REPOSITORY: REPO,
                GITHUB_EVENT_PATH: path,
            },
            plan: { tier: 'full', promote: 'true' },
            git: runGit(w.dir),
            get: recorded({}),
        }).catch((error) => ({ reuse: 'threw', reason: error.message }));
        strict_1.default.equal(decision.reuse, false, `${label}: unreadable event file failed the job`);
        strict_1.default.match(decision.reason ?? '', /event file unreadable/u);
    }
});
(0, node_test_1.default)('reuse only downgrades to quick with no files, and the record readers still run', async () => {
    const { reuseOutputs } = await loadShared();
    strict_1.default.equal(reuseOutputs(41), 'tier=quick\nfiles=[]\nbrowser=false\npromote=false\nreused_run=41\n');
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(ci, /- id: records_reuse\n {8}if: github\.event_name == 'pull_request'\n/u);
    strict_1.default.match(ci, /promote: \$\{\{ steps\.reuse\.outputs\.promote \|\| steps\.proven\.outputs\.promote \|\| steps\.records_reuse\.outputs\.promote \|\| steps\.narrow_reuse\.outputs\.promote \|\| steps\.select\.outputs\.promote \}\}/u);
    // The jobs a reused head still runs, by the conditions ci.yml has today.
    const { readCiJobs, runsOnQuick } = await loadJobs();
    const running = readCiJobs(ci).filter(runsOnQuick);
    for (const job of [...QUICK_JOBS])
        strict_1.default.ok(running.some(({ id }) => id === job), `${job} does not run on a reused head`);
    strict_1.default.deepEqual(running.map(({ id }) => id), ['select', ...QUICK_JOBS]);
    // The quality job is where the record tier line is checked on the new head.
    const quality = ci.slice(ci.indexOf('\n  quality:'), ci.indexOf('\n  unit:'));
    strict_1.default.match(quality, /if: \$\{\{ !cancelled\(\) && steps\.build\.outcome == 'success' \}\}\n {8}run: node scripts\/check-record-ci-tier\.mjs\n/u, 'the record tier line is checked on every tier');
    const architecture = running.find(({ id }) => id === 'architecture');
    strict_1.default.match(architecture.body, /run: corepack pnpm test:architecture$/mu);
    const long = running.find(({ id }) => id === 'architecture-long');
    strict_1.default.match(long.body, /run: corepack pnpm test:architecture:long$/mu);
    for (const { id, body } of [
        architecture,
        long,
        running.find((job) => job.id === 'quality'),
    ])
        strict_1.default.doesNotMatch(body, /^ {8}if: .*(?:tier|reused_run|files)/mu, `${id} has a step that a reused head skips`);
    // Reuse selects no files. That loses nothing only while a changed packet
    // record selects none: no document reader may be mapped to it.
    const { selectPaths } = (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/ci-selection.mjs')).href));
    strict_1.default.deepEqual(selectPaths([{ path: record, status: 'M' }]), { tier: 'quick', files: [] }, 'a packet record selects files that a reused head would not run');
    const selectJob = ci.slice(ci.indexOf('\n  select:'), ci.indexOf('\n  promote:'));
    strict_1.default.doesNotMatch(selectJob, /: write\b/u, 'the lookup token is read-only');
});
// Condition 5: the roll-up and the gate judge a reused head as a quick run in
// which every record reader succeeded and only full-only jobs were skipped.
(0, node_test_1.default)('the roll-up and the gate refuse a reused head on which anything else was left out', async () => {
    const { readCiJobs, runsOnQuick } = await loadJobs();
    const all = readCiJobs((0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8'));
    const judges = ['fail-fast', 'reachability', 'ci-gate'];
    const judged = all.filter(({ id }) => !judges.includes(id));
    // Every other job is one the roll-up waits for, so none is left out unseen.
    const rollUp = all.find(({ id }) => id === 'reachability');
    strict_1.default.deepEqual([...rollUp.body.matchAll(/^ {6}- ([a-z][a-z0-9-]*)$/gmu)]
        .map((match) => match[1])
        .sort(), judged.map(({ id }) => id).sort());
    const outputs = { tier: 'quick', promote: 'false', files: '[]' };
    const results = (changes = {}) => {
        const jobs = Object.fromEntries(judged.map((job) => [
            job.id,
            {
                result: runsOnQuick(job) ? 'success' : 'skipped',
                outputs: job.id === 'select' ? outputs : {},
            },
        ]));
        for (const [id, result] of Object.entries(changes))
            if (result)
                jobs[id] = { ...jobs[id], result };
            else
                delete jobs[id];
        return jobs;
    };
    const accepted = (jobs) => new Promise((done) => {
        (0, node_child_process_1.spawn)(process.execPath, ['--import', 'tsx', '.github/scripts/check-ci-results.mjs'], {
            env: { ...process.env, CI_JOB_RESULTS: JSON.stringify(jobs) },
            stdio: 'ignore',
        }).on('close', (code) => done(code === 0));
    });
    strict_1.default.equal(await accepted(results()), true, 'a reused head is refused');
    const cases = [
        ...[...QUICK_JOBS].flatMap((id) => [
            [`${id} skipped`, { [id]: 'skipped' }],
            [`${id} cancelled`, { [id]: 'cancelled' }],
            [`${id} missing`, { [id]: undefined }],
        ]),
        ['postgres-b missing', { 'postgres-b': undefined }],
        ['an unclassified job', { 'new-job': 'skipped' }],
    ];
    // Two processes at a time: each loads the producer list.
    while (cases.length)
        await Promise.all(cases
            .splice(0, 2)
            .map(async ([label, changes]) => strict_1.default.equal(await accepted(results(changes)), false, `${label} passed the roll-up`)));
    const { passesGate } = (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/ci-gate.mjs')).href));
    const gate = (reachability, event = 'pull_request', ref = 'pr') => passesGate(event, ref, {
        select: { result: 'success', outputs },
        promote: { result: 'skipped' },
        reachability: { result: reachability },
    });
    strict_1.default.equal(gate('success'), true);
    for (const result of ['failure', 'skipped', 'cancelled'])
        strict_1.default.equal(gate(result), false, `gate passed a ${result} roll-up`);
    strict_1.default.equal(gate('success', 'merge_group', 'refs/heads/gh-readonly-queue/main/pr-7'), false, 'a queue run passed without the full tier');
});
// PR 371 as GitHub recorded it, decided against this repository's own history
// (the architecture job checks out all of it). The merge commit on main joins
// the same base and head as the pull request's merge commit did.
(0, node_test_1.default)('PR 371: the real run list, job names and history give the decision a person would', async (t) => {
    const pr = JSON.parse((0, node_fs_1.readFileSync)('test/fixtures/ci-speed-3/pr-371.json', 'utf8'));
    const [earlier, last] = pr.runs;
    const jobsOf = ({ jobs }) => [
        ...jobs.success.map((name) => ({ name, conclusion: 'success' })),
        ...jobs.skipped.map((name) => ({ name, conclusion: 'skipped' })),
        ...jobs.postgresShards.map((n) => ({
            name: `PostgreSQL schema and isolation (shard ${n})`,
            conclusion: 'success',
        })),
    ];
    strict_1.default.equal(jobsOf(last).length, last.jobs.total);
    // A clone that borrows this repository's objects; new ones stay in it.
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-speed-3-pr371-'));
    t.after(() => (0, node_fs_1.rmSync)(dir, { recursive: true, force: true }));
    (0, node_child_process_1.execFileSync)('git', ['clone', '-qns', process.cwd(), dir]);
    const { decide, runGit, executedFull } = await load();
    const git = runGit(dir);
    const recordedJobs = Object.fromEntries(pr.runs.map((entry) => [entry.run.id, jobsOf(entry)]));
    const paged = (path) => {
        const match = /^actions\/runs\/(\d+)\/.*&page=(\d+)$/u.exec(path);
        if (!match)
            return null;
        const page = Number(match[2]);
        return {
            jobs: recordedJobs[match[1]].slice((page - 1) * 100, page * 100),
        };
    };
    const answers = recorded({
        runs: Object.fromEntries(pr.runs.map(({ run }) => [run.head_sha, [run]])),
        commits: Object.fromEntries(pr.runs.map(({ mergeCommit }) => [mergeCommit.sha, mergeCommit])),
    });
    const decideFor = (head, merge) => {
        git('update-ref', '--no-deref', 'HEAD', merge);
        return decide({
            env: {
                GITHUB_EVENT_NAME: 'pull_request',
                GITHUB_REF: `refs/pull/${pr.number}/merge`,
                GITHUB_REPOSITORY: REPO,
            },
            event: {
                pull_request: {
                    number: pr.number,
                    head: { sha: head, repo: { full_name: REPO } },
                    base: { sha: pr.base },
                },
            },
            plan: { tier: 'full', promote: 'true' },
            git,
            get: async (path) => paged(path) ?? (await answers(path)),
        });
    };
    // What happened: three records-only commits, but on top of merges and test
    // changes made after the earlier full run. The second full run was needed.
    const actual = await decideFor(pr.head, pr.mergedAs);
    strict_1.default.deepEqual(actual, {
        reuse: false,
        reason: 'no full run of an earlier head on this base',
    });
    const between = git('diff', '--name-only', earlier.run.head_sha, pr.head).split('\n');
    strict_1.default.ok(between.includes('test/postgres/customer-link-days.test.ts'));
    // One more commit that changes only a record reuses the last full run.
    const env = ['-c', 'user.name=Fixture', '-c', 'user.email=f@example.invalid'];
    git('read-tree', pr.head);
    const blob = git('rev-parse', `${pr.head}:AGENTS.md`).trim();
    git('update-index', '--add', '--cacheinfo', `100644,${blob},docs/execution/packets/CI-SPEED-3-NEXT.md`);
    const tree = git('write-tree').trim();
    const next = git(...env, 'commit-tree', tree, '-p', pr.head, '-m', 'record').trim();
    const merged = git('merge-tree', '--write-tree', pr.base, next).trim();
    const nextMerge = git(...env, 'commit-tree', merged, '-p', pr.base, '-p', next, '-m', 'merge').trim();
    const reused = await decideFor(next, nextMerge);
    strict_1.default.equal(reused.reuse, true, reused.reason);
    strict_1.default.equal(reused.runId, last.run.id);
    strict_1.default.equal(reused.previousHead, pr.head);
    // The real job list minus any one job, or with the canceller's old name.
    const workflow = git('show', `${pr.head}:.github/workflows/ci.yml`);
    const jobs = jobsOf(last);
    const full = (list) => executedFull(last.run, last.mergeCommit.sha, list, workflow);
    strict_1.default.equal(full(jobs), true);
    const removable = [
        ...last.jobs.success,
        ...last.jobs.skipped,
        'PostgreSQL schema and isolation (shard 1)',
    ];
    for (const name of removable)
        strict_1.default.equal(full(jobs.filter((job) => job.name !== name)), false, `a run without ${name} qualified`);
    strict_1.default.equal(full(jobs.map((job) => job.name === 'Cancel the run when types or build are broken'
        ? { ...job, name: 'Cancel the run after a quality failure' }
        : job)), false, 'a renamed job qualified');
});
(0, node_test_1.default)("the expected jobs are today's ci.yml, and an unknown shape throws", async () => {
    const { fullRunJobs, readCiJobs } = await loadJobs();
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const sha = 'a'.repeat(40);
    const expected = fullRunJobs(ci, sha);
    // Compared with the sources the workflow is generated from, not with itself.
    const shards = (0, postgres_shards_mjs_1.ciShardJobs)((0, postgres_shards_mjs_1.readGeneralShards)(process.cwd()));
    for (const { job, shards: numbers } of shards)
        strict_1.default.deepEqual(readCiJobs(ci)
            .find(({ id }) => id === job)
            ?.matrix?.values.map(Number)
            .sort((a, b) => a - b), [...numbers].sort((a, b) => a - b), job);
    const jobs = new Set(readCiJobs(ci).map(({ id }) => id));
    for (const { ciJob } of reachability_producers_js_1.reachabilityProducers)
        strict_1.default.ok(jobs.has(ciJob), ciJob);
    strict_1.default.deepEqual([...expected].filter(([, wanted]) => wanted !== 'success'), [
        ['Run full CI on the selected commit', 'skipped'],
        ['Cancel the run when types or build are broken', 'skipped'],
    ]);
    strict_1.default.equal(expected.get(`Executed-file reachability (full ${sha})`), 'success');
    const edits = [
        ['condition', "if: needs.select.outputs.promote == 'false'\n", 'if: x\n'],
        ['matrix', 'shard:\n', 'include:\n'],
        ['name', 'name: Browser\n', 'name: Browser ${{ inputs.kind }}\n'],
        ['quoted name', 'name: Browser\n', "name: 'Browser'\n"],
        ['no name', '    name: Browser\n', ''],
        ['same name', 'name: Browser\n', 'name: CI gate\n'],
        [
            'called workflow',
            'name: Browser\n',
            'name: Browser\n    uses: ./x.yml\n',
        ],
        ['job line', '  browser:\n', '  browser: {}\n'],
    ];
    strict_1.default.equal(fullRunJobs(WORKFLOW, sha).size, 9);
    for (const [label, from, to] of edits) {
        strict_1.default.ok(WORKFLOW.includes(from), label);
        strict_1.default.throws(() => fullRunJobs(WORKFLOW.replace(from, to), sha), `an unknown ${label} was guessed`);
    }
});
// Condition 6: no test outside the quick jobs reads packet records, so a
// records-only change cannot alter what a skipped full-only job would see.
const QUICK_JOBS = new Set([
    'quality',
    'unit',
    'unit-walkthroughs',
    'unit-upgrade',
    'node-suites',
    'architecture',
    'architecture-long',
    'security',
]);
// test/integration/ and test/agent/ are NOT quick: node-suites runs them only
// on a full tier, so they are scanned like every other full-only file.
const QUICK_DIRECTORIES = [
    'test/unit/',
    'test/architecture/',
    'test/compiler/',
];
// Record readers; each runs only in quick jobs and no full-only file imports it.
// Developer entry points that call them; no CI workflow runs these.
const RECORD_CALLERS = [
    'scripts/check-records.sh',
    'scripts/remerge-packet.sh',
];
const RECORD_READERS = [
    'scripts/check-record-ci-tier.mjs',
    'scripts/packet-citation.mjs',
    'scripts/preflight.mjs',
];
const READS_RECORDS = /execution['"`]?\s*[,/\\+]\s*['"`]?packets|['"`]packets['"`]/u;
// A reader that walks all of docs/ or docs/execution/ reaches the records too.
const WALKS_DOCS = /['"`]docs(?:\/execution)?\/?['"`]|['"`]docs['"`]\s*,\s*['"`]execution['"`]\s*\)/u;
const importsModule = (code, path) => {
    const stem = path
        .split('/')
        .pop()
        .replace(/\.[cm]?[jt]sx?$/u, '')
        .replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    return new RegExp(`['"\`][^'"\`]*/${stem}(?:\\.[cm]?[jt]sx?)?['"\`]`, 'u').test(code);
};
function codeOf(path) {
    const text = (0, node_fs_1.readFileSync)(path, 'utf8');
    if (path.endsWith('.sh'))
        return text
            .split('\n')
            .filter((line) => !/^\s*#/u.test(line))
            .join('\n');
    const scanner = typescript_1.default.createScanner(typescript_1.default.ScriptTarget.Latest, false, typescript_1.default.LanguageVariant.Standard, text);
    let code = '';
    for (let kind = scanner.scan(); kind !== typescript_1.default.SyntaxKind.EndOfFileToken; kind = scanner.scan())
        if (kind !== typescript_1.default.SyntaxKind.SingleLineCommentTrivia &&
            kind !== typescript_1.default.SyntaxKind.MultiLineCommentTrivia)
            code += scanner.getTokenText() + ' ';
    return code;
}
(0, node_test_1.default)('no full-only test reads packet records', async () => {
    // The scope is today's ci.yml: a job that is not quick there is full-only,
    // and its own commands may not name the records either.
    const { readCiJobs, runsOnQuick } = await loadJobs();
    const fullOnly = readCiJobs((0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8')).filter((job) => !runsOnQuick(job));
    for (const prefix of ['postgres', 'browser', 'performance', 'observability'])
        strict_1.default.ok(fullOnly.some(({ id }) => id.startsWith(prefix)), `${prefix} is no longer a full-only job`);
    for (const { id, body } of fullOnly)
        strict_1.default.doesNotMatch(body, /docs\/|packets/u, `${id} names the records`);
    const fullOnlyArgv = new Set(reachability_producers_js_1.reachabilityProducers
        .filter((producer) => !QUICK_JOBS.has(producer.ciJob))
        .flatMap((producer) => [...producer.argv]));
    const tracked = (0, node_child_process_1.execFileSync)('git', [
        'ls-files',
        '-z',
        '--',
        'test',
        'apps',
        'packages',
        'db',
        'scripts',
        '.github',
    ], { encoding: 'utf8' })
        .split('\0')
        .filter((path) => /\.(?:[cm]?[jt]sx?|sh)$/u.test(path));
    // Every file a full-only producer names (all PostgreSQL shards, the browser
    // specs, the performance budget) is in the scan, wherever it lives.
    const scanned = new Set(tracked);
    const named = [...fullOnlyArgv].filter((path) => /\.(?:test|spec)\.ts$/u.test(path));
    strict_1.default.ok(named.length > 400, `producers name ${named.length} files`);
    strict_1.default.deepEqual(named.filter((path) => !scanned.has(path)), []);
    const isQuick = (path) => QUICK_DIRECTORIES.some((directory) => path.startsWith(directory)) &&
        !fullOnlyArgv.has(path);
    const files = tracked.filter((path) => !isQuick(path));
    strict_1.default.ok(files.length > 500, `scope too small: ${files.length}`);
    strict_1.default.ok(files.some((path) => path.startsWith('test/integration/')) &&
        files.some((path) => path.startsWith('test/agent/')), 'integration and agent tests are full-only and must be scanned');
    // Record readers that live in the quick directories (for example
    // test/architecture/record-claim-fidelity.ts): a full-only file must not
    // import them either.
    const quickReaders = tracked.filter((path) => {
        // Test files are entry points that producers name, not modules to import.
        if (!isQuick(path) || /\.sh$|\.test\.[cm]?[jt]sx?$/u.test(path))
            return false;
        const code = codeOf(path);
        return READS_RECORDS.test(code) || WALKS_DOCS.test(code);
    });
    strict_1.default.ok(quickReaders.includes('test/architecture/record-claim-fidelity.ts'), 'the quick reader scan finds record-claim-fidelity.ts');
    const offenders = [];
    // CI-ONCE-2: the select job runs on every tier. It reads whether the record
    // says BUILT, only to hold a full run back, never to judge a test.
    const HOLDS_BACK = '.github/scripts/ci-selection.mjs';
    for (const path of files) {
        const code = codeOf(path);
        if (RECORD_READERS.includes(path) || RECORD_CALLERS.includes(path))
            continue;
        if (READS_RECORDS.test(code) && path !== HOLDS_BACK)
            offenders.push(`${path} reads docs/execution/packets`);
        if (WALKS_DOCS.test(code))
            offenders.push(`${path} walks docs/`);
        for (const reader of RECORD_READERS)
            if (code.includes(reader.split('/').pop()))
                offenders.push(`${path} imports ${reader}`);
        for (const reader of quickReaders)
            if (importsModule(code, reader))
                offenders.push(`${path} imports the quick record reader ${reader}`);
    }
    strict_1.default.deepEqual(offenders, []);
    for (const workflow of ['ci.yml', 'evidence.yml', 'main-evidence.yml'])
        for (const caller of RECORD_CALLERS)
            strict_1.default.ok(!(0, node_fs_1.readFileSync)(`.github/workflows/${workflow}`, 'utf8').includes(caller), `${workflow} runs ${caller}`);
    for (const reader of RECORD_READERS)
        strict_1.default.match(codeOf(reader), READS_RECORDS, `${reader} no longer reads records; drop it`);
});
