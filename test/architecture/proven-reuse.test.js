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
// CI-ONCE-1: files that passed on this main are not run again in the queue.
const hash = (letter) => letter.repeat(40);
const [BASE, HEAD, QUEUE, MERGE, TREE, OTHER] = [...'abcdef'].map((letter) => hash(letter));
const BRANCH = `gh-readonly-queue/main/pr-7-${BASE}`;
const WORKFLOW = `name: CI
jobs:
  select:
    name: Select CI tier and covered tests
  promote:
    name: Run full CI on the selected commit
    if: needs.select.outputs.promote == 'true' && needs.select.outputs.proven == ''
  postgres:
    if: needs.select.outputs.promote == 'false' && needs.select.outputs.tier == 'full'
    name: Database
  reachability:
    name: Executed-file reachability (\${{ needs.select.outputs.tier }} \${{ inputs.merge_sha || github.sha }})
    if: \${{ !cancelled() && needs.select.outputs.promote != 'true' }}
  ci-gate:
    name: CI gate
    if: always()
`;
const EARLIER = hash('9');
const load = async (name) => (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)(`.github/scripts/${name}`)).href));
const gate = { name: 'CI gate', conclusion: 'success' };
const answered = (conclusion) => ({
    name: 'Select CI tier and covered tests',
    conclusion: 'success',
    steps: [{ name: 'An earlier full run is reused', conclusion }],
});
const own = {
    id: 50,
    run_attempt: 1,
    event: 'pull_request',
    status: 'completed',
    conclusion: 'success',
    head_sha: HEAD,
    head_repository: { full_name: 'owner/repo' },
    pull_requests: [{ number: 7, base: { ref: 'main' } }],
    display_title: `CI quick · ${MERGE}`,
};
const full = {
    id: 40,
    run_attempt: 1,
    event: 'workflow_dispatch',
    status: 'completed',
    conclusion: 'success',
    head_sha: HEAD,
    display_title: `CI full · ${MERGE}`,
};
const fullJobs = [
    { name: 'Select CI tier and covered tests', conclusion: 'success' },
    { name: 'Run full CI on the selected commit', conclusion: 'skipped' },
    { name: 'Database', conclusion: 'success' },
    { name: `Executed-file reachability (full ${MERGE})`, conclusion: 'success' },
    gate,
];
// A cure of tests: the run took over an earlier full run, none is of these files.
const small = { full: [], jobs: { 50: [gate, answered('success')] } };
const quick = { full: [], jobs: { 50: [gate, answered('skipped')] } };
const redQueue = (tree) => ({
    queue: [
        {
            id: 9,
            run_attempt: 1,
            conclusion: 'failure',
            head_sha: OTHER,
            head_branch: BRANCH,
        },
    ],
    commits: { [OTHER]: { parents: [BASE, hash('1')], tree } },
});
async function decide(w = {}) {
    const { decideProven } = await load('proven-reuse.mjs');
    const commits = {
        [MERGE]: { parents: [BASE, HEAD], tree: TREE },
        ...w.commits,
    };
    const jobs = { 40: fullJobs, 50: [gate], ...w.jobs };
    const list = (runs) => Promise.resolve({ total_count: runs.length, workflow_runs: runs });
    return decideProven({
        ...(w.now === undefined ? {} : { now: w.now }),
        env: {
            GITHUB_EVENT_NAME: 'merge_group',
            GITHUB_REF: `refs/heads/${BRANCH}`,
            GITHUB_SHA: QUEUE,
            GITHUB_RUN_ID: '60',
            GITHUB_RUN_ATTEMPT: '1',
            GITHUB_REPOSITORY: 'owner/repo',
            PLAN_TIER: 'full',
            ...w.env,
        },
        critical: (from, to) => {
            strict_1.default.deepEqual([from, to], [BASE, QUEUE]);
            return w.critical ?? false;
        },
        git: (...args) => {
            // The pull request's own commits: the head, and one before it.
            const own = args.at(-1);
            if (args[0] === 'rev-list' && own === HEAD && w.last)
                return `${HEAD} ${EARLIER}\n`;
            if (args[0] === 'rev-list' && own === EARLIER)
                return `${EARLIER}\n`;
            if (args[0] === 'diff')
                return `:100644 100644 ${BASE} ${HEAD} M\0${w.last}\0`;
            if (args[0] === 'rev-list')
                return `${[QUEUE, ...(w.parents ?? [BASE, HEAD])].join(' ')}\n`;
            if (args[0] === 'show')
                return WORKFLOW;
            const at = args[1];
            if (at.endsWith('ci.yml'))
                return (w.workflows ?? ['same', 'same'])[at.startsWith('HEAD') ? 0 : 1];
            return `${at === 'HEAD' ? QUEUE : TREE}\n`;
        },
        get: (path) => {
            if (path.includes('event=schedule'))
                return list(w.nights ?? []);
            if (path.includes('event=merge_group&created='))
                return list([
                    { id: 60, head_branch: BRANCH },
                    ...(w.queue ?? []),
                    ...(w.earlier ?? []),
                ]);
            if (path.includes('event=merge_group'))
                return list([{ id: 60 }, ...(w.queue ?? [])]);
            if (path.includes(`head_sha=${HEAD}&event=pull_request`))
                return list([{ ...own, ...w.run }, ...(w.more ?? [])]);
            if (path.includes(`head_sha=${EARLIER}&event=pull_request`))
                return list(w.previous ?? []);
            if (path.includes(`head_sha=${HEAD}&event=workflow_dispatch`))
                return list(w.full ?? [full]);
            const sha = /^git\/commits\/(.*)$/u.exec(path)?.[1];
            const commit = sha && commits[sha];
            if (commit)
                return Promise.resolve({
                    sha,
                    tree: { sha: commit.tree },
                    parents: commit.parents.map((parent) => ({ sha: parent })),
                });
            const id = /^actions\/runs\/(\d+)\/attempts\/1\/jobs/u.exec(path)?.[1];
            const found = id && jobs[Number(id)];
            if (found)
                return Promise.resolve({ total_count: found.length, jobs: found });
            return Promise.reject(new Error(`HTTP 404 ${path}`));
        },
    });
}
(0, node_test_1.default)('the same files on the same main are not run a second time', async () => {
    strict_1.default.deepEqual(await decide(), { proven: true, runId: 40, url: null });
    const cases = [
        ['a small run after a full one, Critical', { ...small, critical: true }],
        ['a change that never owed a full run', quick],
        [
            'a change that never owed one, beside a red of another request',
            {
                ...quick,
                earlier: [
                    {
                        id: 8,
                        run_attempt: 1,
                        conclusion: 'failure',
                        head_branch: `gh-readonly-queue/main/pr-77-${OTHER}`,
                    },
                ],
            },
        ],
        ['a cure after a red in the queue', { ...small, ...redQueue(hash('2')) }],
        ['a full run after a red in the queue', redQueue(hash('2'))],
    ];
    for (const [name, world] of cases) {
        const decision = await decide(world);
        strict_1.default.equal(decision.proven, true, `${name}: ${decision.reason}`);
    }
});
(0, node_test_1.default)('another main, other files, any red and any doubt run full', async () => {
    const cases = [
        ['main moved', { parents: [OTHER, HEAD] }, /another main/u],
        ['two requests at once', { parents: [BASE] }, /one pull request/u],
        [
            'other files',
            { commits: { [MERGE]: { parents: [BASE, HEAD], tree: OTHER } } },
            /other files/u,
        ],
        ['a red run', { run: { conclusion: 'failure' } }, /not green/u],
        [
            'a run that goes on',
            { run: { status: 'in_progress', conclusion: null } },
            /not green/u,
        ],
        [
            'a newer red run',
            { more: [{ ...own, id: 51, conclusion: 'failure' }] },
            /run 51 is not green/u,
        ],
        [
            'a fork',
            { run: { head_repository: { full_name: 'fork/repo' } } },
            /on this main/u,
        ],
        [
            'a red full run beside a green gate',
            { full: [{ ...full, conclusion: 'failure' }] },
            /full run 40 .* not green/u,
        ],
        ['a full run of another ci.yml', { workflows: ['a', 'b'] }, /another ci/u],
        [
            'a full run that was run again',
            { full: [{ ...full, run_attempt: 2 }] },
            /left something out/u,
        ],
        [
            'a full run without a job',
            { jobs: { 40: fullJobs.filter(({ name }) => name !== 'Database') } },
            /left something out/u,
        ],
        [
            'no green gate',
            { ...small, jobs: { 50: [answered('success')] } },
            /gate/u,
        ],
        [
            'a quick run of a Critical change',
            { ...quick, critical: true },
            /Critical/u,
        ],
        [
            'a quick run after a red in the queue',
            { ...quick, ...redQueue(hash('2')) },
            /was quick and queue run 9 was not green/u,
        ],
        [
            'a quick run after a red in the queue on an earlier main',
            {
                ...quick,
                earlier: [
                    {
                        id: 8,
                        run_attempt: 1,
                        conclusion: 'failure',
                        head_branch: `gh-readonly-queue/main/pr-7-${OTHER}`,
                    },
                ],
            },
            /was quick and queue run 8 was not green/u,
        ],
        [
            'a red of the same files in the queue',
            redQueue(TREE),
            /queue run 9 of the same files/u,
        ],
        [
            'a red of the queue hidden by a second attempt',
            {
                ...redQueue(TREE),
                queue: [
                    { id: 9, run_attempt: 2, conclusion: 'success', head_sha: OTHER },
                ],
            },
            /queue run 9 of the same files/u,
        ],
        [
            'this queue run again',
            { env: { GITHUB_RUN_ATTEMPT: '2' } },
            /run again/u,
        ],
        [
            'a second pull request of the same head',
            {
                ...small,
                run: {
                    pull_requests: [
                        ...own.pull_requests,
                        { number: 8, base: { ref: 'other' } },
                    ],
                },
            },
            /this pull request alone/u,
        ],
        [
            'a run of another pull request',
            {
                ...small,
                run: { pull_requests: [{ number: 8, base: { ref: 'main' } }] },
            },
            /this pull request alone/u,
        ],
        [
            'an unreadable commit',
            { run: { display_title: `CI full · ${OTHER}` } },
            /lookup failed/u,
        ],
        [
            'a pull request',
            { env: { GITHUB_EVENT_NAME: 'pull_request' } },
            /neither/u,
        ],
        [
            'a dispatch on a queue ref',
            { env: { GITHUB_EVENT_NAME: 'workflow_dispatch' } },
            /neither/u,
        ],
        ['another commit', { env: { GITHUB_SHA: OTHER } }, /checkout/u],
    ];
    for (const [name, world, reason] of cases) {
        const decision = await decide(world);
        strict_1.default.equal(decision.proven, false, `${name} was not run`);
        strict_1.default.match(decision.reason, reason, name);
    }
});
(0, node_test_1.default)('a red of the same files in the queue stands until one later repeat is green', async () => {
    const early = '2026-12-28T10:00:00Z';
    const red = (more = []) => {
        const world = redQueue(TREE);
        const entry = { status: 'completed', updated_at: '2026-12-28T11:00:00Z' };
        return {
            ...world,
            queue: [...world.queue.map((run) => ({ ...run, ...entry })), ...more],
        };
    };
    const later = '2026-12-28T12:00:00Z';
    const cases = [
        [
            'its red part was repeated',
            true,
            { ...small, ...red(), run: { created_at: later } },
        ],
        [
            'the green full run came first, its red part was repeated',
            true,
            {
                ...small,
                ...red(),
                run: { created_at: later },
                full: [{ ...full, created_at: early }],
            },
        ],
        [
            'everything was repeated',
            true,
            { ...red(), full: [{ ...full, created_at: later }] },
        ],
        [
            'nothing was repeated',
            false,
            {
                ...red(),
                run: { created_at: early },
                full: [{ ...full, created_at: early }],
            },
        ],
        [
            'a second red',
            false,
            {
                ...small,
                run: { created_at: later },
                ...red([
                    {
                        id: 10,
                        run_attempt: 1,
                        status: 'completed',
                        conclusion: 'failure',
                        head_sha: OTHER,
                        head_branch: BRANCH,
                    },
                ]),
            },
        ],
    ];
    for (const [name, proven, world] of cases) {
        const decision = await decide(world);
        strict_1.default.equal(decision.proven, proven, `${name}: ${decision.reason}`);
        if (!proven)
            strict_1.default.match(decision.reason, /of the same files/u, name);
    }
});
(0, node_test_1.default)('a red part is repeated once, not until it is green', async () => {
    const earlier = { ...own, id: 45, conclusion: 'failure' };
    const at = (jobs, run = earlier) => decide({
        ...small,
        more: [run],
        jobs: { ...small.jobs, 45: jobs },
    });
    const red = { name: 'Database', conclusion: 'failure' };
    const again = await at([answered('success'), red]);
    strict_1.default.equal(again.proven, false);
    strict_1.default.match(again.reason, /small run 45 was red before/u);
    // A red full run of the same head, repeated by reopening the pull request.
    const reopened = (created_at) => decide({
        ...small,
        run: { created_at },
        full: [
            { ...full, conclusion: 'failure', updated_at: '2026-12-28T11:00:00Z' },
        ],
    });
    strict_1.default.equal((await reopened('2026-12-28T12:00:00Z')).proven, true);
    strict_1.default.match((await reopened('2026-12-28T10:00:00Z')).reason ?? '', /full run 40 of the same files is not green/u);
    // Red in the full run and red again in the queue: that was the repeat.
    const twice = await decide({
        ...small,
        ...redQueue(TREE),
        queue: redQueue(TREE).queue.map((queued) => ({
            ...queued,
            status: 'completed',
            updated_at: '2026-12-28T11:30:00Z',
        })),
        run: { created_at: '2026-12-28T12:00:00Z' },
        full: [
            { ...full, conclusion: 'failure', updated_at: '2026-12-28T11:00:00Z' },
        ],
    });
    strict_1.default.match(twice.reason ?? '', /were both red/u);
    // The first red itself, and a small run that was only replaced, say nothing.
    strict_1.default.equal((await at([answered('skipped'), red])).proven, true);
    const stopped = { ...earlier, conclusion: 'cancelled' };
    strict_1.default.equal((await at([answered('success'), { ...gate, conclusion: 'failure' }], stopped)).proven, true);
    const hidden = { ...earlier, conclusion: 'success', run_attempt: 2 };
    strict_1.default.equal((await at([answered('success')], hidden)).proven, false);
    // The red repeat was of the head before: only a changed test is a cure.
    const since = (last) => decide({
        ...small,
        last,
        previous: [
            {
                ...earlier,
                head_sha: EARLIER,
                display_title: `CI quick · ${hash('8')}`,
            },
        ],
        commits: { [hash('8')]: { parents: [BASE, EARLIER], tree: OTHER } },
        jobs: { ...small.jobs, 45: [answered('success'), red] },
    });
    strict_1.default.match((await since('docs/execution/packets/LANE.md')).reason ?? '', /small run 45 was red before/u);
    const cured = await since('test/postgres/first.test.ts');
    strict_1.default.equal(cured.proven, true, cured.reason);
});
(0, node_test_1.default)('main runs full once a night, and not again on a commit that was green', async () => {
    const env = { GITHUB_EVENT_NAME: 'schedule', GITHUB_REF: 'refs/heads/main' };
    const night = {
        id: 70,
        run_attempt: 1,
        head_sha: QUEUE,
        display_title: `CI full · ${QUEUE}`,
        status: 'completed',
        conclusion: 'success',
    };
    const rollUp = (conclusion) => ({
        name: `Executed-file reachability (full ${QUEUE})`,
        conclusion,
    });
    const at = (runs, jobs = [rollUp('success')]) => decide({ env, nights: runs, jobs: { 70: jobs } });
    strict_1.default.equal((await at([night])).proven, true);
    strict_1.default.equal((await at([])).proven, false, 'the first night');
    strict_1.default.equal((await at([{ ...night, id: 60 }])).proven, false, 'itself');
    strict_1.default.equal((await at([night], [rollUp('skipped')])).proven, false);
    for (const changes of [
        { conclusion: 'failure' },
        { status: 'in_progress', conclusion: null },
        { run_attempt: 2 },
        { head_sha: OTHER },
    ])
        strict_1.default.equal((await at([{ ...night, ...changes }])).proven, false);
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(ci, /^ {2}schedule:\n {4}- cron: '17 10 \* \* \*'$/mu);
});
(0, node_test_1.default)('a night run hours late leaves the day alone when the queue ran everything', async () => {
    const { minutesLate } = await load('proven-reuse.mjs');
    const cron = '17 10 * * *';
    const at = (time) => Date.parse(`2026-12-29T${time}Z`);
    strict_1.default.equal(minutesLate(cron, at('10:17:00')), 0);
    strict_1.default.equal(minutesLate(cron, at('17:57:35')), 460);
    strict_1.default.equal(minutesLate(cron, at('01:17:00')), 900, 'after midnight');
    strict_1.default.equal(minutesLate(undefined, at('17:57:35')), 0);
    const queued = {
        id: 9,
        run_attempt: 1,
        head_sha: QUEUE,
        head_branch: BRANCH,
        display_title: `CI full · ${QUEUE}`,
        status: 'completed',
        conclusion: 'success',
    };
    const rollUp = (conclusion) => ({
        name: `Executed-file reachability (full ${QUEUE})`,
        conclusion,
    });
    const night = (time, changes = {}, jobs = [gate, rollUp('success')], env = {}, nights = [{ id: 60, run_attempt: 1, conclusion: null }]) => decide({
        nights,
        now: at(time),
        env: {
            GITHUB_EVENT_NAME: 'schedule',
            GITHUB_REF: 'refs/heads/main',
            NIGHT_CRON: cron,
            ...env,
        },
        queue: [{ ...queued, ...changes }],
        jobs: { 9: jobs },
    });
    const late = { proven: true, runId: 9, url: null, late: true };
    strict_1.default.deepEqual(await night('17:57:35'), late);
    strict_1.default.deepEqual(await night('13:18:00'), late);
    for (const time of ['10:17:30', '11:40:00', '13:17:59'])
        strict_1.default.equal((await night(time)).proven, false, time);
    for (const changes of [
        { conclusion: 'failure' },
        { status: 'in_progress', conclusion: null },
        { run_attempt: 2 },
        { head_sha: OTHER },
        { head_branch: 'packet/LANE' },
    ])
        strict_1.default.equal((await night('17:57:35', changes)).proven, false, JSON.stringify(changes));
    // The queue said yes on a proof and ran nothing itself.
    strict_1.default.equal((await night('17:57:35', {}, [gate])).proven, false);
    strict_1.default.equal((await night('17:57:35', {}, [gate, rollUp('skipped')])).proven, false);
    // An earlier night run of this commit that was red or stopped asks for full.
    for (const conclusion of ['failure', 'cancelled'])
        strict_1.default.equal((await night('17:57:35', {}, undefined, {}, [
            { id: 70, run_attempt: 1, conclusion },
        ])).proven, false, conclusion);
    // By hand: a red night run that is repeated in the day runs full.
    strict_1.default.equal((await night('17:57:35', {}, undefined, { GITHUB_RUN_ATTEMPT: '2' }))
        .proven, false);
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(ci, /^ {10}NIGHT_CRON: \$\{\{ github\.event\.schedule \}\}$/mu);
    // Quick jobs and scans run, and the gate asks for them.
    const { reuseOutputs } = await load('main-push-reuse.mjs');
    strict_1.default.match(reuseOutputs(9), /^tier=quick\n[\s\S]*\npromote=false\n/u);
    const { passesGate } = await load('ci-gate.mjs');
    for (const [result, passed] of [
        ['success', true],
        ['failure', false],
        ['skipped', false],
    ])
        strict_1.default.equal(passesGate('schedule', 'refs/heads/main', {
            select: {
                result: 'success',
                outputs: { tier: 'quick', promote: 'false', proven: '' },
            },
            promote: { result: 'skipped' },
            reachability: { result },
        }), passed);
});
(0, node_test_1.default)('main takes the green queue run of its own commit, and no other', async () => {
    const env = { GITHUB_EVENT_NAME: 'push', GITHUB_REF: 'refs/heads/main' };
    const landed = {
        id: 9,
        run_attempt: 1,
        head_sha: QUEUE,
        head_branch: BRANCH,
        display_title: `CI full · ${QUEUE}`,
        status: 'completed',
        conclusion: 'success',
    };
    const on = (changes, jobs = [gate]) => decide({ env, queue: [{ ...landed, ...changes }], jobs: { 9: jobs } });
    strict_1.default.deepEqual(await on({}), { proven: true, runId: 9, url: null });
    // A landing of documents plans quick; the queue passed that commit too.
    const documents = await decide({
        env: { ...env, PLAN_TIER: 'quick' },
        queue: [landed],
        jobs: { 9: [gate] },
    });
    strict_1.default.equal(documents.proven, true, documents.reason);
    for (const changes of [
        { conclusion: 'failure' },
        { head_sha: OTHER },
        { head_branch: 'packet/LANE' },
        { run_attempt: 2 },
        { display_title: `CI quick · ${QUEUE}` },
    ])
        strict_1.default.equal((await on(changes)).proven, false, JSON.stringify(changes));
    strict_1.default.equal((await on({}, [])).proven, false);
});
(0, node_test_1.default)('the gate takes the proof only from the queue, with everything else left out', async () => {
    const { passesGate } = await load('ci-gate.mjs');
    const gateOf = ({ proven = '50', promote = 'true', promotion = 'skipped', rollUp = 'skipped', } = {}, event = 'merge_group', ref = `refs/heads/${BRANCH}`) => passesGate(event, ref, {
        select: { result: 'success', outputs: { tier: 'full', promote, proven } },
        promote: { result: promotion },
        reachability: { result: rollUp },
    });
    strict_1.default.equal(gateOf(), true);
    strict_1.default.equal(gateOf({ proven: '' }), false, 'the queue passed without a run');
    strict_1.default.equal(gateOf({ proven: 'x' }), false);
    strict_1.default.equal(gateOf({ promote: 'false' }), false);
    strict_1.default.equal(gateOf({ promotion: 'cancelled' }), false);
    strict_1.default.equal(gateOf({ rollUp: 'failure' }), false);
    strict_1.default.equal(gateOf({}, 'pull_request', 'refs/pull/7/merge'), false);
    strict_1.default.equal(gateOf({}, 'workflow_dispatch'), false);
});
(0, node_test_1.default)('after a landing the gate asks for the scans, on main only', async () => {
    const { passesGate } = await load('ci-gate.mjs');
    const main = 'refs/heads/main';
    const gateOf = ({ landed = 'true', proven = '50', promote = 'true', scans = 'success', } = {}, event = 'push', ref = main, rollUp = 'skipped') => passesGate(event, ref, {
        select: {
            result: 'success',
            outputs: { tier: 'quick', promote, proven, landed },
        },
        promote: { result: 'skipped' },
        reachability: { result: rollUp },
        security: { result: scans },
    });
    strict_1.default.equal(gateOf(), true);
    strict_1.default.equal(gateOf({}, 'schedule'), true);
    for (const scans of ['failure', 'cancelled', 'skipped'])
        strict_1.default.equal(gateOf({ scans }), false, scans);
    strict_1.default.equal(gateOf({ proven: '' }), false);
    strict_1.default.equal(gateOf({ promote: 'false' }), false);
    strict_1.default.equal(gateOf({ landed: 'yes' }), false);
    strict_1.default.equal(gateOf({}, 'push', main, 'failure'), false);
    strict_1.default.equal(gateOf({}, 'pull_request', 'refs/pull/7/merge'), false);
    strict_1.default.equal(gateOf({}, 'merge_group', `refs/heads/${BRANCH}`), false);
    strict_1.default.equal(gateOf({}, 'workflow_dispatch'), false);
});
(0, node_test_1.default)('a packet that does not say BUILT is not finished and gets no full run', async () => {
    const { unfinishedPacket, withPromotion } = await load('ci-selection.mjs');
    const says = (text, ref = 'packet/LANE-1') => unfinishedPacket(ref, (path) => {
        strict_1.default.equal(path, 'docs/execution/packets/LANE-1.md');
        return text;
    });
    strict_1.default.equal(says('# L\n\nStatus: BUILT (gates green)\n'), false);
    strict_1.default.equal(says('# L\n\nStatus: **BUILT**\n'), false);
    strict_1.default.equal(says('# L\n\nStatus: CODE FINAL (gates green)\n'), false);
    for (const text of [
        '',
        '# L\n\nStatus: STOP (still being joined)\n',
        '# L\n\nStatus: BUILDING\n',
        '# L\n\nStatus: not yet BUILT\n',
    ])
        strict_1.default.equal(says(text), true, text);
    strict_1.default.equal(says('', 'candidate/x'), false, 'no packet, no record');
    const plan = { tier: 'full', reason: 'db/' };
    const asked = { forced: false, mainPush: false, draft: false };
    const held = withPromotion(plan, { ...asked, unfinished: true });
    strict_1.default.deepEqual([held.tier, held.promote, held.withheld], ['quick', false, true]);
    strict_1.default.equal(withPromotion(plan, asked).promote, true);
    // The queue, main and a full run asked for by hand do not read the record.
    const forced = withPromotion(plan, {
        ...asked,
        forced: true,
        unfinished: true,
    });
    strict_1.default.deepEqual([forced.tier, forced.withheld], ['full', false]);
});
(0, node_test_1.default)('ci.yml asks in the queue and on main, and starts nothing on a proof', async () => {
    const { provenOutputs, REUSED_STEP } = await load('proven-reuse.mjs');
    strict_1.default.equal(provenOutputs(50, 'merge_group'), 'promote=true\nproven=50\n');
    // Main runs its security scans after the landing, and nothing else.
    for (const event of ['push', 'schedule'])
        strict_1.default.match(provenOutputs(50, event), /^tier=quick\n[\s\S]*promote=true\nproven=50\nlanded=true\n/u);
    const ci = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(ci, /- id: proven\n {8}if: github\.event_name == 'merge_group' \|\| github\.event_name == 'schedule' \|\| \(github\.event_name == 'push' && github\.ref == 'refs\/heads\/main' && steps\.reuse\.outputs\.reused_run == ''\)\n/u);
    strict_1.default.match(ci, /^ {6}promote: \$\{\{ steps\.reuse\.outputs\.promote \|\| steps\.proven\.outputs\.promote \|\| /mu);
    strict_1.default.match(ci, /^ {6}proven: \$\{\{ steps\.reuse\.outputs\.proven \|\| steps\.proven\.outputs\.proven \}\}$/mu);
    strict_1.default.match(ci, /^ {4}if: needs\.select\.outputs\.promote == 'true' && needs\.select\.outputs\.proven == ''$/mu);
    strict_1.default.ok(ci.includes(`      - name: ${REUSED_STEP}\n        if: steps.`));
});
