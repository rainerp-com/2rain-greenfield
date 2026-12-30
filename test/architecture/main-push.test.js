"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_path_1 = require("node:path");
const node_url_1 = require("node:url");
const node_test_1 = __importDefault(require("node:test"));
// MAIN-PUSH-1: the push-to-main CI reuses an exact-SHA full run, and a push to
// main reproduces the expected-red controls its merge added or changed.
const sha = 'a'.repeat(40);
const other = 'b'.repeat(40);
const load = async () => (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/main-push-reuse.mjs')).href)).decideReuse;
const good = {
    id: 7,
    event: 'workflow_dispatch',
    status: 'completed',
    conclusion: 'success',
    head_sha: sha,
    display_title: `CI full · ${sha}`,
};
(0, node_test_1.default)('an exact-SHA successful full dispatched run is reused', async () => {
    const decideReuse = await load();
    strict_1.default.deepEqual(decideReuse({ sha, tier: 'full', runs: [good] }), {
        reuse: true,
        runId: 7,
        url: null,
    });
});
(0, node_test_1.default)('every other case runs normally', async () => {
    const decideReuse = await load();
    const decide = (run, tier = 'full') => decideReuse({ sha, tier, runs: [run] }).reuse;
    strict_1.default.equal(decide({ ...good, head_sha: other }), false, 'SHA mismatch');
    strict_1.default.equal(decide({ ...good, conclusion: 'failure' }), false);
    strict_1.default.equal(decide({ ...good, conclusion: 'cancelled' }), false);
    strict_1.default.equal(decide({ ...good, conclusion: null, status: 'in_progress' }), false);
    strict_1.default.equal(decide({ ...good, display_title: `CI quick · ${sha}` }), false);
    strict_1.default.equal(decide({ ...good, display_title: `CI full · ${other}` }), false);
    strict_1.default.equal(decide({ ...good, event: 'push' }), false);
    strict_1.default.equal(decide({ ...good, event: 'pull_request' }), false);
    strict_1.default.equal(decide(good, 'quick'), false, 'a docs-only push already runs quick');
    strict_1.default.equal(decideReuse({ sha, tier: 'full', runs: [] }).reuse, false);
    strict_1.default.equal(decideReuse({ sha: 'abc', tier: 'full', runs: [good] }).reuse, false);
    strict_1.default.equal(decideReuse({
        sha,
        tier: 'full',
        runs: [
            { ...good, conclusion: 'failure' },
            { ...good, id: 9 },
        ],
    }).runId, 9, 'a later green run is found past a red one');
});
(0, node_test_1.default)('ci.yml wires the reuse through the select job and keeps scans on every push', () => {
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(ci, /permissions:\n {6}contents: read\n {6}actions: read\n {4}outputs:/u);
    strict_1.default.match(ci, /- id: reuse\n {8}if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/u);
    strict_1.default.match(ci, /tier: \$\{\{ steps\.reuse\.outputs\.tier \|\| steps\.proven\.outputs\.tier \|\| steps\.records_reuse\.outputs\.tier \|\| steps\.narrow_reuse\.outputs\.tier \|\| steps\.select\.outputs\.tier \}\}/u);
    strict_1.default.match(ci, /node \.github\/scripts\/main-push-reuse\.mjs/u);
    // These do not depend on the tier being full. The scans also run alone, on
    // main, after a landing (CI-ONCE-2).
    for (const job of [
        'security',
        'quality',
        'unit',
        'unit-walkthroughs',
        'unit-upgrade',
        'node-suites',
        'architecture',
        'architecture-long',
    ]) {
        const block = ci.match(new RegExp(`\\n  ${job}:\\n[\\s\\S]*?\\n    if: ([^\\n]+)`, 'u'));
        strict_1.default.equal(block?.[1], job === 'security'
            ? "needs.select.outputs.promote == 'false' || needs.select.outputs.landed == 'true'"
            : "needs.select.outputs.promote == 'false'", job);
    }
    const selectJob = ci.slice(ci.indexOf('\n  select:'), ci.indexOf('\n  promote:'));
    strict_1.default.doesNotMatch(selectJob, /: write\b/u, 'the lookup token is read-only');
});
(0, node_test_1.default)('a landing that ran only its scans is no red, and does not end an older one', async () => {
    const { lastMainConclusion } = (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('scripts/check-merge-window.mjs')).href));
    const run = { status: 'completed', conclusion: 'success', head_sha: sha };
    const after = (gate, scans, rollUp, before = 'success') => {
        const older = { ...run, head_sha: other, conclusion: before };
        const jobs = (of) => of === older
            ? [
                {
                    name: `Executed-file reachability (full ${other})`,
                    conclusion: before,
                },
            ]
            : [
                { name: 'CI gate', conclusion: gate },
                {
                    name: 'Dependency and secret scans (ancestry)',
                    conclusion: scans,
                },
                {
                    name: `Executed-file reachability (quick ${sha})`,
                    conclusion: rollUp,
                },
            ];
        return lastMainConclusion([run, older], undefined, jobs).conclusion;
    };
    strict_1.default.equal(after('success', 'success', 'skipped'), 'success');
    strict_1.default.equal(after('success', 'success', 'skipped', 'failure'), 'failure');
    strict_1.default.notEqual(after('failure', 'success', 'skipped'), 'success');
    strict_1.default.notEqual(after('success', 'skipped', 'skipped'), 'success');
    strict_1.default.notEqual(after('success', 'success', 'failure'), 'success');
});
(0, node_test_1.default)('main-evidence.yml runs the changed controls on every push to main, read-only', () => {
    const wf = (0, node_fs_1.readFileSync)('.github/workflows/main-evidence.yml', 'utf8');
    strict_1.default.match(wf, /^ {6}fail-fast: false\n {6}max-parallel: 8$/mu);
    strict_1.default.match(wf, /^on:\n {2}push:\n {4}branches:\n {6}- main\n\npermissions:\n {2}contents: read$/mu);
    strict_1.default.doesNotMatch(wf, /:\s*write\b/u);
    strict_1.default.match(wf, /BEFORE_SHA: \$\{\{ github\.event\.before \}\}/u);
    strict_1.default.match(wf, /select \\\n\s+--base "\$base" \\\n\s+--head "\$HEAD_SHA"/u);
    strict_1.default.match(wf, /bash scripts\/check-expected-red\.sh --run "\$CONTROL"/u);
    strict_1.default.match(wf, /expected-red-on-demand\.mjs outcome/u);
    strict_1.default.match(wf, /if: needs\.select-controls\.outputs\.names_a != '\[\]'/u);
    strict_1.default.match(wf, /if: needs\.select-controls\.outputs\.names_b != '\[\]'/u);
    for (const [, ref] of wf.matchAll(/uses: [^@\s]+@(\S+)/gu))
        strict_1.default.match(ref ?? '', /^[0-9a-f]{40}$/u);
    for (const m of wf.matchAll(/uses: actions\/checkout@[^\n]+\n {8}with:\n {10}ref: (.+)\n/gu))
        strict_1.default.equal(m[1], '${{ github.sha }}');
});
(0, node_test_1.default)('queue reuse requires the exact successful full run and its successful reachability job', async () => {
    const decideReuse = await load();
    const job = {
        name: `Executed-file reachability (full ${sha})`,
        conclusion: 'success',
    };
    const run = { ...good, event: 'merge_group', jobs: [job] };
    const reuse = (changes) => decideReuse({ sha, tier: 'full', runs: [{ ...run, ...changes }] }).reuse;
    strict_1.default.equal(reuse({}), true);
    strict_1.default.equal(reuse({ conclusion: 'failure' }), false, 'failed queue run reused');
    strict_1.default.equal(reuse({ head_sha: other }), false, 'other queue SHA reused');
    strict_1.default.equal(reuse({ display_title: `CI quick · ${sha}` }), false);
    strict_1.default.equal(reuse({ jobs: [] }), false);
    for (const changes of [
        { name: `Executed-file reachability (full ${other})` },
        { name: `Executed-file reachability (quick ${sha})` },
        { conclusion: 'failure' },
        { conclusion: 'skipped' },
    ])
        strict_1.default.equal(reuse({ jobs: [{ ...job, ...changes }] }), false);
});
(0, node_test_1.default)('reuse reads the matching queue attempt and propagates a failed jobs lookup', async () => {
    const { lookupReuse } = await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/main-push-reuse.mjs')).href);
    const run = { ...good, event: 'merge_group', run_attempt: 2 };
    const runPath = `workflows/ci.yml/runs?head_sha=${sha}&status=completed&per_page=100`;
    const jobsPath = 'runs/7/attempts/2/jobs?per_page=100&page=';
    const get = (path) => {
        if (path === runPath)
            return { workflow_runs: [run] };
        if (path === jobsPath + '1')
            return { jobs: Array(100).fill({ name: 'other' }) };
        strict_1.default.equal(path, jobsPath + '2');
        return {
            jobs: [
                {
                    name: `Executed-file reachability (full ${sha})`,
                    conclusion: 'success',
                },
            ],
        };
    };
    strict_1.default.equal((await lookupReuse(sha, 'full', get)).reuse, true);
    await strict_1.default.rejects(lookupReuse(sha, 'full', (path) => {
        if (path === runPath)
            return { workflow_runs: [good, run] };
        throw new Error('jobs lookup unavailable');
    }), /jobs lookup unavailable/u);
});
(0, node_test_1.default)('a download that crawls is given up and fetched again, in every workflow that downloads the code', () => {
    for (const name of ['ci', 'evidence', 'main-evidence']) {
        const text = (0, node_fs_1.readFileSync)(`.github/workflows/${name}.yml`, 'utf8');
        const shared = /^env:\n((?: {2}.*\n)+)/mu.exec(text)?.[1] ?? '';
        strict_1.default.match(shared, /^ {2}GIT_HTTP_LOW_SPEED_LIMIT: '500000'$/mu, `${name}: no lowest speed`);
        strict_1.default.match(shared, /^ {2}GIT_HTTP_LOW_SPEED_TIME: '60'$/mu, `${name}: no longest crawl`);
        // CI-ONCE-4: only the last of four tries goes without it, for 140 seconds.
        const last = /GIT_HTTP_LOW_SPEED_LIMIT=0 GIT_HTTP_LOW_SPEED_TIME=0 \\\n +timeout 140 git fetch /gu;
        strict_1.default.equal(text.match(last)?.length ?? 0, name === 'ci' ? 1 : 0, name);
        // The first two crawl for 30 seconds at most, of a single commit only.
        const first = /if \[ "\$1" = one \]; then export GIT_HTTP_LOW_SPEED_TIME=30; fi\n/gu;
        strict_1.default.equal(text.match(first)?.length ?? 0, name === 'ci' ? 1 : 0, name);
        strict_1.default.equal(text
            .replace(last, '')
            .replace(first, '')
            .match(/GIT_HTTP_LOW_SPEED/gu)?.length, 2, `${name}: a job overrides the limit`);
    }
});
