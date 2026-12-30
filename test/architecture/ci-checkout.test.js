"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// CI-CHECKOUT-1: a CI job downloads the one commit it tests, and the older
// commits its own tests name; only a job that reads the history takes it whole.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_test_1 = __importDefault(require("node:test"));
const archived_commit_js_1 = require("../helpers/archived-commit.js");
const older_commits_js_1 = require("../helpers/older-commits.js");
const reachability_producers_js_1 = require("../helpers/reachability-producers.js");
const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
const jobs = new Map(workflow
    .slice(workflow.indexOf('\njobs:\n'))
    .split(/\n(?= {2}[a-z0-9-]+:\n)/u)
    .slice(1)
    .map((text) => [/^ {2}([a-z0-9-]+):/u.exec(text)[1], text]));
const COMMIT = '${{ inputs.merge_sha || github.sha }}';
const QUEUE_COMMIT = `\${{ (github.event_name == 'merge_group' || startsWith(github.ref, 'refs/heads/gh-readonly-queue/')) && github.sha || inputs.merge_sha || github.sha }}`;
const download = /^ {2}DOWNLOAD: \|\n((?: {4}.*\n)+)/mu
    .exec(workflow)[1]
    .replaceAll(/^ {4}/gmu, '');
(0, node_test_1.default)('every checkout takes the tested commit, by the same pinned action, after a download of its own', () => {
    strict_1.default.match(workflow, /^ {2}CI_COMMIT: \$\{\{ inputs\.merge_sha \|\| github\.sha \}\}$/mu);
    const whole = [];
    for (const [id, text] of jobs) {
        const steps = text
            .slice(text.indexOf('\n    steps:\n') + 1)
            .split(/\n(?= {6}- )/u);
        const at = steps.findIndex((step) => step.includes('actions/checkout@'));
        if (at < 0)
            continue;
        strict_1.default.equal(text.split('actions/checkout@').length, 2, id);
        const step = steps[at];
        strict_1.default.match(step, /^ {6}(?:- | {2})uses: actions\/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4$/mu, id);
        const ref = /^ {10}ref: (.+)$/mu.exec(step)?.[1];
        const own = id === 'select' ? QUEUE_COMMIT : id === 'ci-gate' && ref;
        if (id === 'ci-gate')
            strict_1.default.equal(ref, '${{ github.sha }}');
        strict_1.default.equal(ref, own || COMMIT, `${id} checks out another commit`);
        const depth = /^ {10}fetch-depth: (\d+)$/mu.exec(step)?.[1] ?? '1';
        if (depth === '0')
            whole.push(id);
        else
            strict_1.default.equal(depth, '1', id);
        strict_1.default.equal(steps[at - 1].trimEnd(), [
            '      - name: Download the commit under test',
            '        env:',
            ...(own ? [`          CI_COMMIT: ${ref}`] : []),
            '          GH_TOKEN: ${{ github.token }}',
            `        run: bash -c "$DOWNLOAD" download ${depth === '0' ? 'whole' : 'one'}`,
        ].join('\n'), id);
        strict_1.default.equal(at, 2, `${id} does something before its download`);
    }
    // Each reads the history itself: the merge base, main, every past commit.
    strict_1.default.deepEqual(whole, [
        'select',
        'quality',
        'architecture',
        'architecture-long',
        'security',
    ]);
});
(0, node_test_1.default)('a job whose tests name an older commit fetches it before they run', async () => {
    let reading = 0;
    const named = new Map();
    for (const { id, ciJob } of reachability_producers_js_1.reachabilityProducers) {
        const job = [...jobs]
            .filter(([name]) => name === ciJob || name.startsWith(`${ciJob}-`))
            .map(([, text]) => text);
        if (jobs.get(ciJob)?.includes('fetch-depth: 0'))
            continue;
        const commits = (0, older_commits_js_1.olderCommits)(await (0, older_commits_js_1.suiteFiles)(id));
        if (commits.size === 0)
            continue;
        reading += 1;
        const wanted = new RegExp(`run: node --import tsx test/helpers/older-commits\\.ts (?:.* )?${id.replace(/^(unit|postgres)-\d+$/u, (_, kind) => (kind === 'unit' ? 'unit-\\$\\{\\{ matrix\\.part \\}\\}' : 'postgres-\\$\\{\\{ matrix\\.shard \\}\\}'))}(?: .*)?\\n`, 'u');
        const text = job.find((entry) => wanted.test(entry));
        strict_1.default.ok(text, `${id} reads ${[...commits.keys()].join(', ')}: give its job ${ciJob} the step "Fetch the older commits these tests read"`);
        strict_1.default.ok(text.search(wanted) < text.search(/run: corepack pnpm test:/u), `${id} runs before its older commits are there`);
        for (const [commit, files] of commits)
            named.set(commit, files);
    }
    for (const [commit, files] of named)
        strict_1.default.equal((0, node_child_process_1.spawnSync)('git', ['merge-base', '--is-ancestor', commit, 'HEAD']).status, 0, `${files.join(', ')} names ${commit}, which is no commit of this branch's history; build an invented one with '0'.repeat(40)`);
    strict_1.default.ok(reading > 100, 'the walk no longer finds the older commits');
    strict_1.default.match(jobs.get('node-suites'), /older-commits\.ts .*\bquick\n/u);
});
(0, node_test_1.default)('no test names an older commit in short form: git cannot fetch one', async () => {
    const files = new Set();
    for (const { id, ciJob } of reachability_producers_js_1.reachabilityProducers)
        if (!jobs.get(ciJob)?.includes('fetch-depth: 0'))
            for (const file of (0, older_commits_js_1.reachedFiles)(await (0, older_commits_js_1.suiteFiles)(id)))
                files.add(file);
    const short = new Map();
    for (const file of files)
        if (/\.[cm]?[jt]s$/u.test(file))
            for (const [, text] of (0, node_fs_1.readFileSync)(file, 'utf8')
                .replaceAll(/^\s*(?:\/\/|\/?\*).*$/gmu, '') // a comment reads nothing
                .matchAll(/['"`]([0-9a-f]{7,39})(?=['"`:])/gu))
                short.set(text, file);
    strict_1.default.ok(short.size > 0, 'the search no longer finds hex text');
    const names = [...short.keys()];
    const answers = (0, node_child_process_1.execFileSync)('git', ['cat-file', '--batch-check'], {
        encoding: 'utf8',
        input: names.map((name) => `${name}^{commit}\n`).join(''),
        stdio: ['pipe', 'pipe', 'ignore'],
    })
        .trimEnd()
        .split('\n');
    strict_1.default.equal(answers.length, names.length);
    strict_1.default.deepEqual(names.flatMap((name, at) => {
        const commit = /^([0-9a-f]{40}) commit /u.exec(answers[at])?.[1];
        return commit
            ? [`${short.get(name)}: write '${name}' in full, '${commit}'`]
            : [];
    }), 
    // A label compared with the one its recorded fixture holds; git never sees it.
    [
        "test/unit/booking-slot-ui.test.ts: write '79fdcdac3' in full, '79fdcdac3efdd4f89d7be78bc655afeba60ac18e'",
    ]);
});
(0, node_test_1.default)('the quick selection leaves the architecture tests to their own job', async () => {
    const before = process.env.CI_FILES;
    process.env.CI_FILES = JSON.stringify([
        'test/architecture/evidence-on-demand.test.ts',
        'test/postgres/address-connector.test.ts',
    ]);
    try {
        strict_1.default.deepEqual(await (0, older_commits_js_1.suiteFiles)('quick'), [
            'test/postgres/address-connector.test.ts',
        ]);
    }
    finally {
        if (before === undefined)
            delete process.env.CI_FILES;
        else
            process.env.CI_FILES = before;
    }
});
(0, node_test_1.default)('a helper a browser test runs in a command is read too, also behind ./', () => {
    const spec = 'apps/web/test/browser/customize-inspection.composed-application.spec.ts';
    const helper = 'test/helpers/application-before-stock-count-workflow.ts';
    strict_1.default.ok((0, node_fs_1.readFileSync)(spec, 'utf8').includes(`require('./${helper}')`));
    strict_1.default.ok((0, older_commits_js_1.reachedFiles)([spec]).includes(helper));
});
(0, node_test_1.default)('a test that reads an older commit asks for it first', () => {
    const readers = (0, older_commits_js_1.reachedFiles)(reachability_producers_js_1.reachabilityProducers
        .filter(({ runner, id }) => runner !== 'playwright' && id !== 'contracts')
        .filter(({ ciJob }) => !ciJob.startsWith('architecture'))
        .flatMap(({ argv }) => argv)).filter((file) => file.startsWith('test/') &&
        /'git',\s*\[\s*'(?:show|archive|worktree)'/u.test((0, node_fs_1.readFileSync)(file, 'utf8')));
    strict_1.default.deepEqual(readers, [
        'test/helpers/application-before-stock-count-workflow.ts',
        'test/helpers/archived-runtime-process.ts',
        'test/helpers/reports-preceding-release.ts',
        'test/postgres/dispatch-window.test.ts',
        'test/postgres/hosted-card-collection.test.ts',
        'test/postgres/request-runtime-view.test.ts',
        'test/postgres/stock-tracking-upgrade.test.ts',
    ]);
    for (const file of readers) {
        const source = (0, node_fs_1.readFileSync)(file, 'utf8');
        const reads = source.match(/'git',\s*\[\s*'(?:show|archive)'/gu).length;
        const asks = source.match(/ requireCommit\(/gu)?.length ?? 0;
        strict_1.default.ok(asks >= reads, `${file}: call requireCommit before each read`);
    }
});
/** A server repository of four commits and a one-commit checkout of the last. */
function world() {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-checkout-'));
    const server = (0, node_path_1.join)(root, 'server');
    const clone = (0, node_path_1.join)(root, 'clone');
    const git = (cwd, ...args) => (0, node_child_process_1.execFileSync)('git', [
        ...['-c', 'user.name=test', '-c', 'user.email=test@example.invalid'],
        ...['-c', 'commit.gpgsign=false', ...args],
    ], { cwd, encoding: 'utf8', stdio: 'pipe' }).trim();
    (0, node_fs_1.mkdirSync)(server);
    git(server, 'init', '-q', '-b', 'main');
    // GitHub gives a commit by its name; a plain repository must be told to.
    git(server, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
    const commits = ['one', 'two', 'three', 'four'].map((text) => {
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(server, 'file.txt'), text);
        git(server, 'add', '.');
        git(server, 'commit', '-qm', text);
        return git(server, 'rev-parse', 'HEAD');
    });
    (0, node_fs_1.mkdirSync)(clone);
    git(clone, 'init', '-q');
    git(clone, 'remote', 'add', 'origin', `file://${server}`);
    return { root, server, clone, git, commits };
}
(0, node_test_1.default)('exactly the named commits arrive, and the checkout stays clean', async () => {
    const { root, clone, git, commits } = world();
    try {
        git(clone, 'fetch', '-q', '--depth=1', 'origin', commits[3]);
        git(clone, 'checkout', '-q', '--detach', commits[3]);
        strict_1.default.throws(() => (0, archived_commit_js_1.requireCommit)(commits[1], clone), (error) => error.message.startsWith(`This test reads commit ${commits[1]}, `) &&
            error.message.includes('older-commits.ts') &&
            error.message.includes(`git fetch --depth=1 origin ${commits[1]}`) &&
            !error.message.includes('\n'));
        await (0, older_commits_js_1.fetchCommits)([commits[1], commits[3]], { cwd: clone });
        (0, archived_commit_js_1.requireCommit)(commits[1], clone);
        strict_1.default.equal(git(clone, 'show', `${commits[1]}:file.txt`), 'two');
        git(clone, 'archive', '--format=tar', '-o', '../old.tar', commits[1]);
        strict_1.default.throws(() => (0, archived_commit_js_1.requireCommit)(commits[0], clone));
        strict_1.default.throws(() => (0, archived_commit_js_1.requireCommit)(commits[2], clone));
        strict_1.default.equal(git(clone, 'rev-parse', 'HEAD'), commits[3]);
        const status = ['status', '--porcelain', '--untracked-files=all'];
        strict_1.default.equal(git(clone, ...status), '');
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(clone, 'left-behind.txt'), 'x');
        strict_1.default.equal(git(clone, ...status), '?? left-behind.txt');
    }
    finally {
        (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('older commits are tried four times with growing pauses, each one said', async () => {
    const { root, server, clone, git, commits } = world();
    try {
        git(clone, 'remote', 'set-url', 'origin', `file://${root}/nowhere`);
        const waits = [];
        const said = [];
        const wait = (seconds) => Promise.resolve(waits.push(seconds));
        const say = (line) => void said.push(line);
        await strict_1.default.rejects((0, older_commits_js_1.fetchCommits)([commits[0]], { cwd: clone, wait, say }), /could not be fetched in 4 tries/u);
        strict_1.default.deepEqual(waits, [...older_commits_js_1.PAUSES]);
        strict_1.default.ok(waits.every((seconds, at) => seconds > (waits[at - 1] ?? 0)));
        strict_1.default.ok(waits.reduce((sum, seconds) => sum + seconds, 0) <= 120);
        strict_1.default.match(said.join('\n'), /try 2 of 4 starts in 10 seconds/u);
        // The second try finds the server again.
        await (0, older_commits_js_1.fetchCommits)([commits[0]], {
            cwd: clone,
            say,
            wait: () => Promise.resolve(git(clone, 'remote', 'set-url', 'origin', `file://${server}`)),
        });
        (0, archived_commit_js_1.requireCommit)(commits[0], clone);
    }
    finally {
        (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
    }
});
/** Runs the download with a git, a clock and an archive that the test decides. */
function downloadOf(archive, { gitFails = [1, 2], slow = false } = {}) {
    const place = world();
    const { root, server, git, commits } = place;
    const [bin, job, api] = ['bin', 'job', 'api'].map((name) => {
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(root, name));
        return (0, node_path_1.join)(root, name);
    });
    const tested = commits[2];
    git(server, 'config', 'uploadpack.allowFilter', 'true');
    const path = (0, node_path_1.join)(api, 'repos/server/tarball');
    (0, node_fs_1.mkdirSync)(path, { recursive: true });
    if (archive !== 'none')
        git(server, ...['archive', '--format=tar.gz', '--prefix=repo-abc/'], ...['-o', (0, node_path_1.join)(path, tested)], archive === 'right' ? tested : commits[1]);
    const real = (0, node_child_process_1.execFileSync)('which', ['git'], { encoding: 'utf8' }).trim();
    const clock = slow ? 'SECONDS=$((SECONDS + 30))\n' : '';
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(bin, 'sleep'), `#!/bin/sh\necho "$1" >> ${root}/waits\n`);
    (0, node_fs_1.writeFileSync)((0, node_path_1.join)(bin, 'git'), `#!/bin/sh
if [ "$1" = fetch ]; then
  echo "$GIT_HTTP_LOW_SPEED_LIMIT/$GIT_HTTP_LOW_SPEED_TIME $*" >> ${root}/tries
  case " ${gitFails.join(' ')} " in *" $(wc -l < ${root}/tries | tr -d ' ') "*) exit 128;; esac
fi
exec ${real} "$@"
`);
    for (const name of ['sleep', 'git'])
        (0, node_fs_1.chmodSync)((0, node_path_1.join)(bin, name), 0o755);
    // A slow try: its half minute passes on the shell's own clock.
    const text = slow
        ? download.replace('began=$SECONDS\n', `began=$SECONDS\n${clock}`)
        : download;
    const run = (0, node_child_process_1.spawnSync)('bash', ['-c', text, 'download', 'one'], {
        cwd: job,
        encoding: 'utf8',
        env: {
            ...process.env,
            CI_COMMIT: tested,
            GH_TOKEN: 'invented',
            GIT_HTTP_LOW_SPEED_LIMIT: '500000',
            GIT_HTTP_LOW_SPEED_TIME: '60',
            GITHUB_API_URL: `file://${api}`,
            GITHUB_REPOSITORY: 'server',
            GITHUB_SERVER_URL: `file://${root}`,
            PATH: `${bin}:${process.env.PATH ?? ''}`,
        },
    });
    const lines = (name) => (0, node_fs_1.existsSync)((0, node_path_1.join)(root, name))
        ? (0, node_fs_1.readFileSync)((0, node_path_1.join)(root, name), 'utf8').trim().split('\n')
        : [];
    return {
        ...place,
        job,
        tested,
        run,
        tries: lines('tries'),
        waits: lines('waits'),
    };
}
(0, node_test_1.default)('the third try takes the files from the archive, and only the tree the commit names', () => {
    const { root, git, job, tested, run, tries } = downloadOf('right');
    try {
        strict_1.default.equal(run.status, 0, run.stderr);
        strict_1.default.equal(tries.length, 3);
        strict_1.default.match(tries[2], /--filter=blob:none/u);
        strict_1.default.equal(git(job, 'rev-parse', 'HEAD'), tested);
        strict_1.default.equal((0, node_fs_1.readFileSync)((0, node_path_1.join)(job, 'file.txt'), 'utf8'), 'three');
        strict_1.default.equal(git(job, 'status', '--porcelain'), '');
        // Everything is here: nothing is fetched later behind a test's back.
        strict_1.default.equal(git(job, 'fsck', '--connectivity-only', '--no-dangling'), '');
        strict_1.default.doesNotMatch((0, node_fs_1.readFileSync)((0, node_path_1.join)(job, '.git/config'), 'utf8'), /promisor|partialclone|extraheader|invented/iu);
        git(job, 'fetch', '-q', '--no-tags', '--depth=1', 'origin', tested);
    }
    finally {
        (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('an archive with other files, or none, is never run: the last try asks Git, without the speed rule', () => {
    for (const archive of ['other files', 'none']) {
        const { root, git, job, tested, run, tries } = downloadOf(archive);
        try {
            strict_1.default.equal(run.status, 0, run.stderr);
            strict_1.default.equal(tries.length, 4, archive);
            strict_1.default.match(tries[3], /^0\/0 fetch /u);
            strict_1.default.doesNotMatch(tries[3], /filter/u);
            for (const one of tries.slice(0, 3))
                strict_1.default.match(one, /^500000\/30 /u);
            strict_1.default.equal(git(job, 'rev-parse', 'HEAD'), tested);
            strict_1.default.equal((0, node_fs_1.readFileSync)((0, node_path_1.join)(job, 'file.txt'), 'utf8'), 'three');
            strict_1.default.equal(git(job, 'status', '--porcelain'), '');
        }
        finally {
            (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
        }
    }
    const lost = downloadOf('other files', { gitFails: [1, 2, 4] });
    try {
        strict_1.default.equal(lost.run.status, 1);
        strict_1.default.match(lost.run.stdout, /::error::GitHub did not deliver/u);
        strict_1.default.ok(!(0, node_fs_1.existsSync)((0, node_path_1.join)(lost.job, 'file.txt')), 'unproven files stayed');
        strict_1.default.deepEqual(lost.waits, ['10', '30', '60']);
    }
    finally {
        (0, node_fs_1.rmSync)(lost.root, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('a slow machine is through its four tries within what the longest job leaves', () => {
    const { root, run, waits } = downloadOf('none', { slow: true });
    try {
        strict_1.default.equal(run.status, 0, run.stderr);
        strict_1.default.deepEqual(waits, ['5', '5', '5']);
    }
    finally {
        (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
    }
    const cap = (pattern) => Number(pattern.exec(download)[1]);
    const worst = 2 * cap(/export GIT_HTTP_LOW_SPEED_TIME=(\d+)/u) +
        cap(/timeout (\d+) git fetch .*--filter/u) +
        cap(/--max-time (\d+)/u) +
        cap(/timeout (\d+) git fetch -q --no-recurse-submodules "\$\{want/u) +
        3 * 5;
    // The advancement suite took 1,420 of its 1,800 seconds in run 52495818653.
    // A minute is left for the checkout and the archive's files.
    strict_1.default.ok(worst <= 1800 - 1420 - 60, String(worst));
});
(0, node_test_1.default)('the download is tried four times with growing pauses, or stops the job', () => {
    for (const [history, failures] of [
        ['one', 0],
        ['one', 1],
        ['whole', 3],
        ['one', 4],
        ['whole', 4],
    ]) {
        const { root, server, git, commits } = world();
        try {
            const bin = (0, node_path_1.join)(root, 'bin');
            const job = (0, node_path_1.join)(root, 'job');
            const real = (0, node_child_process_1.execFileSync)('which', ['git'], { encoding: 'utf8' }).trim();
            for (const directory of [bin, job])
                (0, node_fs_1.mkdirSync)(directory);
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(bin, 'sleep'), `#!/bin/sh\necho "$1" >> ${root}/waits\n`);
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(bin, 'git'), `#!/bin/sh\nif [ "$1" = fetch ]; then echo x >> ${root}/tries; [ "$(wc -l < ${root}/tries)" -gt ${String(failures)} ] || exit 128; fi\nexec ${real} "$@"\n`);
            for (const name of ['sleep', 'git'])
                (0, node_fs_1.chmodSync)((0, node_path_1.join)(bin, name), 0o755);
            // As a push does: the branch has moved on past the commit under test.
            const tested = commits[2];
            const run = (0, node_child_process_1.spawnSync)('bash', ['-c', download, 'download', history], {
                cwd: job,
                encoding: 'utf8',
                env: {
                    ...process.env,
                    CI_COMMIT: tested,
                    GH_TOKEN: 'invented',
                    GITHUB_SERVER_URL: `file://${root}`,
                    GITHUB_REPOSITORY: 'server',
                    PATH: `${bin}:${process.env.PATH ?? ''}`,
                },
            });
            const waits = (0, node_fs_1.existsSync)((0, node_path_1.join)(root, 'waits'))
                ? (0, node_fs_1.readFileSync)((0, node_path_1.join)(root, 'waits'), 'utf8').trim().split('\n')
                : [];
            strict_1.default.deepEqual(waits, ['10', '30', '60'].slice(0, failures));
            for (const [at, seconds] of waits.entries())
                strict_1.default.ok(run.stdout.includes(`The download of ${tested} failed; try ${String(at + 2)} of 4 starts in ${seconds} seconds.`));
            if (failures === 4) {
                strict_1.default.equal(run.status, 1);
                strict_1.default.match(run.stdout, /::error::GitHub did not deliver .* in four/u);
                continue;
            }
            strict_1.default.equal(run.status, 0, run.stderr);
            strict_1.default.equal(git(job, 'rev-parse', 'HEAD'), tested);
            // What actions/checkout asks before it keeps a directory it finds: the
            // same address, no branch, clean. The token is not left behind.
            strict_1.default.equal(git(job, 'remote', 'get-url', 'origin'), `file://${server}`);
            strict_1.default.equal(git(job, 'rev-parse', '--abbrev-ref', 'HEAD'), 'HEAD');
            strict_1.default.equal(git(job, 'status', '--porcelain'), '');
            strict_1.default.doesNotMatch((0, node_fs_1.readFileSync)((0, node_path_1.join)(job, '.git/config'), 'utf8'), /extraheader|token/iu);
            strict_1.default.equal(git(job, 'rev-list', '--count', 'HEAD'), history === 'one' ? '1' : '3');
            if (history === 'whole')
                strict_1.default.equal(git(job, 'rev-parse', 'origin/main'), git(server, 'rev-parse', 'main'));
            // actions/checkout's own fetch, as the pinned commit writes it.
            const refs = history === 'one'
                ? ['--depth=1', 'origin', tested]
                : [
                    ...['origin', '+refs/heads/*:refs/remotes/origin/*'],
                    ...['+refs/tags/*:refs/tags/*', tested],
                ];
            const again = (0, node_child_process_1.spawnSync)(real, [
                ...['-c', 'protocol.version=2', 'fetch', '--no-tags', '--prune'],
                ...['--progress', '--no-recurse-submodules', ...refs],
            ], { cwd: job, encoding: 'utf8', env: { ...process.env, LC_ALL: 'C' } });
            strict_1.default.equal(again.status, 0, again.stderr);
            strict_1.default.doesNotMatch(again.stderr, /Total [1-9]/u, 'actions/checkout downloads the commit a second time');
            strict_1.default.equal(git(job, 'rev-parse', 'HEAD'), tested);
        }
        finally {
            (0, node_fs_1.rmSync)(root, { recursive: true, force: true });
        }
    }
});
