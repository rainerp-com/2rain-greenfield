"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_test_1 = __importDefault(require("node:test"));
const node_fs_1 = require("node:fs");
const node_os_1 = require("node:os");
const node_path_1 = require("node:path");
const node_url_1 = require("node:url");
const quick_ci_js_1 = require("../helpers/quick-ci.js");
// The selector and merge gate also run on a clean checkout before pnpm install.
function probe(module, expression, cwd = process.cwd()) {
    return JSON.parse((0, node_child_process_1.execFileSync)(process.execPath, [
        '--input-type=module',
        '-e',
        `import * as m from '${(0, node_url_1.pathToFileURL)((0, node_path_1.resolve)(module)).href}'; console.log(JSON.stringify(${expression}))`,
    ], { encoding: 'utf8', cwd }));
}
const selector = '.github/scripts/ci-selection.mjs';
const windowGate = 'scripts/check-merge-window.mjs';
(0, node_test_1.default)('no job of a workflow is written down twice: GitHub then refuses the whole file and runs nothing', () => {
    for (const file of (0, node_fs_1.readdirSync)('.github/workflows')) {
        const jobs = (0, node_fs_1.readFileSync)((0, node_path_1.join)('.github/workflows', file), 'utf8')
            .split(/^jobs:$/mu)[1]
            .match(/^ {2}[\w-]+:$/gmu);
        strict_1.default.deepEqual(jobs.filter((job, at) => jobs.indexOf(job) !== at), [], file);
    }
});
(0, node_test_1.default)('unknown and shared files force full, including a rename or deletion', () => {
    for (const path of [
        'unowned/file.ts',
        '.github/workflows/ci.yml',
        'db/migrations/control.sql',
        'pnpm-lock.yaml',
        'apps/web/package.json',
        'packages/compiler/src/x.ts',
        'packages/canonical-model/src/x.ts',
        'packages/runtime/src/document-gateway.ts',
        'test/helpers/file.test.ts',
        'test/postgres/fixtures/example.test.ts',
        'scripts/run-suite.sh',
        'test/compiler/performance-budget.test.ts',
    ]) {
        strict_1.default.deepEqual(probe(selector, `m.selectPaths([{status:'M',path:${JSON.stringify(path)}}])`), { tier: 'full', reason: path });
    }
    strict_1.default.deepEqual(probe(selector, "m.selectPaths([{status:'D',path:'docs/old.md'},{status:'A',path:'docs/new.md'}])"), { tier: 'full', reason: 'docs/old.md' });
});
(0, node_test_1.default)('quick contains changed tests and the direct coverage for mapped source', () => {
    const paths = [
        'docs/example.md',
        'packages/domain/src/billing/terms.ts',
        'test/postgres/new.test.ts',
        'apps/web/test/browser/sales.spec.ts',
    ];
    strict_1.default.deepEqual(probe(selector, `m.selectPaths(${JSON.stringify(paths)}.map(path => ({path,status:'A'})))`), {
        tier: 'quick',
        files: [
            'apps/web/test/browser/sales.spec.ts',
            'test/integration/billing-quote.test.ts',
            'test/postgres/billing-terms-compiler.test.ts',
            'test/postgres/billing-terms-cycle-journeys.test.ts',
            'test/postgres/billing-terms-quote-gateways.test.ts',
            'test/postgres/new.test.ts',
        ],
    });
    for (const path of probe(selector, '[...m.sourceCoverage].flatMap(([src, tests]) => [src, ...tests])'))
        strict_1.default.ok((0, node_fs_1.existsSync)(path), path);
});
(0, node_test_1.default)('a decision record edit selects the test that reads decision records', () => {
    strict_1.default.deepEqual(probe(selector, "m.selectPaths([{status:'M',path:'docs/decisions/ADR-0010-lifecycle-audit-correction-and-recovery.md'},{status:'M',path:'docs/execution/ledger.md'}])"), { tier: 'quick', files: ['test/integration/trust-substrate.test.ts'] });
    for (const [prefix, tests] of probe(selector, 'm.documentReaders')) {
        strict_1.default.ok((0, node_fs_1.existsSync)(prefix), prefix);
        for (const path of tests) {
            strict_1.default.ok((0, node_fs_1.existsSync)(path), path);
            // The mapping must name a reader of the prefix it covers.
            strict_1.default.ok((0, node_fs_1.readFileSync)(path, 'utf8').includes(prefix), path);
        }
    }
});
(0, node_test_1.default)('merge window requires a successful full reachability job on the candidate in the run attempt', () => {
    const run = {
        event: 'workflow_dispatch',
        status: 'completed',
        head_sha: 'candidate',
        conclusion: 'success',
    };
    for (const [name, conclusion, accepted] of [
        ['Executed-file reachability (full candidate)', 'success', true],
        ['Executed-file reachability (quick candidate)', 'success', false],
        ['Executed-file reachability (full previous)', 'success', false],
        ['Executed-file reachability (full candidate)', 'skipped', false],
    ]) {
        const jobs = [{ name, conclusion }];
        strict_1.default.equal(probe(windowGate, `m.exactFull(${JSON.stringify(run)},'candidate',${JSON.stringify(jobs)})`), accepted);
    }
});
(0, node_test_1.default)('pending main pushes and retries keep the merge window conservative', () => {
    for (const attempt of [1, 2])
        strict_1.default.equal(probe(windowGate, `m.lastMainConclusion([{status:'queued',run_attempt:${attempt}},{status:'completed',conclusion:'${attempt === 1 ? 'failure' : 'success'}'}],()=>({conclusion:'failure'}),()=>[]).conclusion ?? 'pending'`), attempt === 1 ? 'pending' : 'failure');
});
(0, node_test_1.default)('a quick green on a newer record cannot hide a red full on its merge', () => {
    for (const [tier, result, older, expected] of [
        ['quick', 'success', 'failure', 'failure'],
        ['quick', 'success', 'in_progress', 'in_progress'],
        ['quick', 'success', 'success', 'success'],
        ['quick', 'cancelled', 'success', 'cancelled'],
        ['quick', 'failure', 'success', 'failure'],
        ['full', 'success', 'failure', 'success'],
    ]) {
        const runs = [
            { head_sha: 'record', status: 'completed', conclusion: result, tier },
            {
                head_sha: 'merge',
                status: older === 'in_progress' ? older : 'completed',
                conclusion: older === 'in_progress' ? null : older,
                tier: 'full',
            },
        ];
        strict_1.default.equal(probe(windowGate, `(() => {
        const latest = m.lastMainConclusion(${JSON.stringify(runs)}, undefined, run => [{
          name: 'Executed-file reachability (' + run.tier + ' ' + run.head_sha + ')',
          conclusion: run.conclusion
        }]);
        return latest.conclusion ?? latest.status;
      })()`), expected, 'main health must follow the latest full and every newer failure');
    }
});
(0, node_test_1.default)('the merge gate follows the accepted Critical definition and detects changes to embedded SQL on either side', () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-3-critical-'));
    const run = (...args) => (0, node_child_process_1.execFileSync)('git', args, { cwd: dir });
    try {
        run('init', '--quiet');
        run('config', 'user.name', 'Fixture');
        run('config', 'user.email', 'fixture@example.invalid');
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'AGENTS.md'), (0, node_fs_1.readFileSync)('AGENTS.md'));
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(dir, 'db/migrations'), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'db/migrations', 'existing.sql'), 'SELECT 1;');
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'read.ts'), 'const permission = "GRANT SELECT ON x TO reader";');
        run('add', 'AGENTS.md', 'db/migrations/existing.sql', 'read.ts');
        run('commit', '-qm', 'base');
        const base = run('rev-parse', 'HEAD').toString().trim();
        for (const [path, content, critical] of [
            ['normal.ts', 'export const n = 1;', false],
            ['db/migrations/existing.sql', 'SELECT 2;', true],
            ['read.ts', 'const permission = "";', true],
        ]) {
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, path), content);
            run('add', path);
            run('commit', '-qm', path);
            strict_1.default.equal(probe(selector, "m.criticalDiff('HEAD^', 'HEAD')", dir), critical);
        }
        // The packet cannot edit its own touched path out of the accepted set.
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'AGENTS.md'), 'no paths');
        run('add', 'AGENTS.md');
        run('commit', '-qm', 'change doctrine');
        strict_1.default.equal(probe(selector, `m.criticalDiff('${base}','HEAD')`, dir), true);
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('check-records rejects a new packet missing the tier attached to its CI run', () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-3-record-'));
    const record = (0, node_path_1.join)(dir, 'docs/execution/packets/new.md');
    const script = (0, node_path_1.resolve)('scripts/check-record-ci-tier.mjs');
    try {
        (0, node_child_process_1.execFileSync)('git', ['init', '-q'], { cwd: dir });
        (0, node_child_process_1.execFileSync)('git', [
            '-c',
            'user.name=Fixture',
            '-c',
            'user.email=fixture@example.invalid',
            'commit',
            '--allow-empty',
            '-qm',
            'baseline',
        ], { cwd: dir });
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(dir, 'docs/execution/packets'), { recursive: true });
        const url = 'https://github.com/AnserBeg/2rain-greenfield/actions/runs/123';
        for (const tier of ['full', 'quick']) {
            (0, node_fs_1.writeFileSync)(record, `CI tier: ${tier} ${url}\n`);
            (0, node_child_process_1.execFileSync)(process.execPath, [script], { cwd: dir });
        }
        (0, node_fs_1.writeFileSync)(record, `CI passed at ${url}\n`);
        strict_1.default.throws(() => (0, node_child_process_1.execFileSync)(process.execPath, [script], { cwd: dir, stdio: 'pipe' }), /expected one "CI tier/u);
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('BUILD-MODE-1: build mode reports a missing CI tier line without failing; off, it fails again', () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'build-mode-record-'));
    const script = (0, node_path_1.resolve)('scripts/check-record-ci-tier.mjs');
    const run = (env = {}) => (0, node_child_process_1.spawnSync)(process.execPath, [script], {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, NORTH_STAR_BUILD_MODE: undefined, ...env },
    });
    try {
        (0, node_child_process_1.execFileSync)('git', ['init', '-q'], { cwd: dir });
        (0, node_child_process_1.execFileSync)('git', [
            '-c',
            'user.name=Fixture',
            '-c',
            'user.email=fixture@example.invalid',
            'commit',
            '--allow-empty',
            '-qm',
            'baseline',
        ], { cwd: dir });
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(dir, 'docs/execution/packets'), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'docs/execution/packets/new.md'), 'CI passed somewhere\n');
        const config = (enabled, recordChecksReportOnly) => (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'build-mode.json'), JSON.stringify({
            enabled,
            switches: { recordChecksReportOnly },
            version: 1,
        }));
        config(true, true);
        const reported = run();
        strict_1.default.equal(reported.status, 0, reported.stderr);
        strict_1.default.match(reported.stderr, /WARNING \(build mode, not failing\): .*expected one "CI tier/u);
        for (const strict of [
            () => run({ NORTH_STAR_BUILD_MODE: 'off' }),
            () => (config(false, true), run()),
            () => (config(true, false), run()),
            () => ((0, node_fs_1.rmSync)((0, node_path_1.join)(dir, 'build-mode.json')), run()),
        ]) {
            const refused = strict();
            strict_1.default.equal(refused.status, 1);
            strict_1.default.match(refused.stderr, /expected one "CI tier/u);
            strict_1.default.doesNotMatch(refused.stderr, /WARNING/u);
        }
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('a CI tier run URL names the current repository or a former address and no other (REPO-MOVE)', () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'repo-move-'));
    const record = (0, node_path_1.join)(dir, 'docs/execution/packets/new.md');
    const script = (0, node_path_1.resolve)('scripts/check-record-ci-tier.mjs');
    const run = () => (0, node_child_process_1.spawnSync)(process.execPath, [script], { cwd: dir, encoding: 'utf8' });
    const url = (owner, suffix = '', name = '2rain-greenfield') => `https://github.com/${owner}/${name}/actions/runs/123${suffix}`;
    try {
        (0, node_child_process_1.execFileSync)('git', ['init', '-q'], { cwd: dir });
        (0, node_child_process_1.execFileSync)('git', [
            '-c',
            'user.name=Fixture',
            '-c',
            'user.email=fixture@example.invalid',
            'commit',
            '--allow-empty',
            '-qm',
            'baseline',
        ], { cwd: dir });
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(dir, 'docs/execution/packets'), { recursive: true });
        for (const accepted of [
            url('arpabove', '', 'arp'),
            url('arpabove', '/attempts/2', 'arp'),
            url('rainerp-com'),
            url('rainerp-com', '/attempts/2'),
            url('AnserBeg'),
        ]) {
            (0, node_fs_1.writeFileSync)(record, `CI tier: full ${accepted}\n`);
            strict_1.default.equal(run().status, 0, accepted);
        }
        for (const refused of [
            url('someone-else'),
            url('rainerp-comx'),
            url('arpabove'),
            url('arpabove', '', 'arpx'),
            url('rainerp-com', '', 'arp'),
            url('someone-else', '', 'arp'),
            url('rainerp'),
        ]) {
            (0, node_fs_1.writeFileSync)(record, `CI tier: full ${refused}\n`);
            const result = run();
            strict_1.default.equal(result.status, 1, refused);
            strict_1.default.match(result.stderr, /https:\/\/github\.com\/rainerp-com\/2rain-greenfield\/actions\/runs\/<id>/u);
        }
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('a pending CI tier marker is accepted on a packet branch only (CI-8)', () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-8-pending-'));
    const record = (0, node_path_1.join)(dir, 'docs/execution/packets/new.md');
    const script = (0, node_path_1.resolve)('scripts/check-record-ci-tier.mjs');
    const run = (branch) => {
        const environment = { ...process.env };
        delete environment.GITHUB_HEAD_REF;
        environment.GITHUB_REF_NAME = branch;
        return (0, node_child_process_1.spawnSync)(process.execPath, [script], {
            cwd: dir,
            encoding: 'utf8',
            env: environment,
        });
    };
    try {
        (0, node_child_process_1.execFileSync)('git', ['init', '-q'], { cwd: dir });
        (0, node_child_process_1.execFileSync)('git', [
            '-c',
            'user.name=Fixture',
            '-c',
            'user.email=fixture@example.invalid',
            'commit',
            '--allow-empty',
            '-qm',
            'baseline',
        ], { cwd: dir });
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(dir, 'docs/execution/packets'), { recursive: true });
        (0, node_fs_1.writeFileSync)(record, 'CI tier: pending full\n');
        strict_1.default.equal(run('packet/CI-8').status, 0);
        // The train still needs the real URL.
        for (const branch of ['main', 'candidate/WORKFLOW-2', 'packets/x']) {
            const refused = run(branch);
            strict_1.default.equal(refused.status, 1, branch);
            strict_1.default.match(refused.stderr, /"CI tier: pending" is allowed only on a packet\/\* branch/u);
        }
        // CI-SMALL-CHANGES-1: the pull request is the proof, from the first commit
        // to the queue and main. The train has none.
        (0, node_fs_1.writeFileSync)(record, 'CI tier: pull request\n');
        for (const branch of [
            'packet/CI-8',
            'gh-readonly-queue/main/pr-42-a',
            'main',
        ])
            strict_1.default.equal(run(branch).status, 0, branch);
        const train = run('candidate/WORKFLOW-2');
        strict_1.default.equal(train.status, 1);
        strict_1.default.match(train.stderr, /does not cover the train/u);
        // One that main already holds landed through its pull request.
        const git = (...args) => (0, node_child_process_1.execFileSync)('git', args, { cwd: dir, encoding: 'utf8' }).trim();
        git('add', '-A');
        git('-c', 'user.name=F', '-c', 'user.email=f@example.invalid', 'commit', '-qm', 'landed');
        git('update-ref', 'refs/remotes/origin/main', 'HEAD');
        strict_1.default.equal(run('candidate/WORKFLOW-2').status, 0);
        git('update-ref', '-d', 'refs/remotes/origin/main');
        git('reset', '-q', '--soft', 'HEAD^');
        git('reset', '-q');
        (0, node_fs_1.writeFileSync)(record, 'CI tier: pull request\nCI tier: pending full\n');
        strict_1.default.equal(run('gh-readonly-queue/main/pr-42-a').status, 1);
        (0, node_fs_1.writeFileSync)(record, 'CI tier: pull request 42\n');
        strict_1.default.equal(run('packet/CI-8').status, 1);
        // A pending marker plus a URL line is two declarations.
        (0, node_fs_1.writeFileSync)(record, 'CI tier: pending full\nCI tier: full https://github.com/AnserBeg/2rain-greenfield/actions/runs/1\n');
        strict_1.default.equal(run('packet/CI-8').status, 1);
        // Anything but the exact marker is no declaration.
        (0, node_fs_1.writeFileSync)(record, 'CI tier: pending soon\n');
        strict_1.default.equal(run('packet/CI-8').status, 1);
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'build-mode.json'), JSON.stringify({
            version: 1,
            enabled: true,
            switches: { recordChecksReportOnly: true },
        }));
        const queue = 'gh-readonly-queue/main/pr-42-a';
        const urlLine = 'CI tier: full https://github.com/arpabove/arp/actions/runs/1\n';
        (0, node_fs_1.writeFileSync)(record, urlLine);
        strict_1.default.equal(run(queue).status, 0);
        for (const suffix of ['', urlLine]) {
            (0, node_fs_1.writeFileSync)(record, `CI tier: pending full\n${suffix}`);
            const refused = run(queue);
            strict_1.default.equal(refused.status, 1, refused.stderr);
            strict_1.default.match(refused.stderr, /"CI tier: pending" is forbidden/u);
            strict_1.default.doesNotMatch(refused.stderr, /WARNING/u);
        }
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('the token command requires exact full evidence for executable work and docs on red main', () => {
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-3-window-'));
    const repo = (0, node_path_1.join)(dir, 'repo');
    const git = (...args) => (0, node_child_process_1.execFileSync)('git', args, { cwd: repo, encoding: 'utf8' }).trim();
    try {
        (0, node_fs_1.mkdirSync)(repo);
        git('init', '--quiet', '-b', 'main');
        git('config', 'user.name', 'Fixture');
        git('config', 'user.email', 'fixture@example.invalid');
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, 'AGENTS.md'), (0, node_fs_1.readFileSync)('AGENTS.md'));
        const policy = 'scripts/non-executable-pathspec.json';
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(repo, 'scripts'));
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, policy), (0, node_fs_1.readFileSync)(policy));
        git('add', 'AGENTS.md', policy);
        git('commit', '-qm', 'main');
        const docsBase = git('rev-parse', 'HEAD');
        for (const path of [
            'AGENTS.md',
            'CLAUDE.md',
            'learnings.md',
            'README.md',
            '.agents/skills/test/SKILL.md',
            'docs/execution/packets/fixture.md',
        ]) {
            (0, node_fs_1.mkdirSync)((0, node_path_1.join)(repo, path, '..'), { recursive: true });
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, path), path === 'AGENTS.md'
                ? `${(0, node_fs_1.readFileSync)('AGENTS.md', 'utf8')}\n`
                : 'documentation');
        }
        git('add', 'AGENTS.md', 'CLAUDE.md', 'learnings.md', 'README.md', '.agents', 'docs');
        git('commit', '-qm', 'documentation changes');
        strict_1.default.equal(probe(windowGate, `m.docsOnly('${docsBase}', 'HEAD')`, repo), true);
        git('init', '--quiet', '--bare', (0, node_path_1.join)(dir, 'origin.git'));
        git('remote', 'add', 'origin', (0, node_path_1.join)(dir, 'origin.git'));
        git('push', '--quiet', 'origin', 'main');
        const docsHead = git('rev-parse', 'HEAD');
        git('switch', '-qc', 'packet/fixture');
        (0, node_fs_1.mkdirSync)((0, node_path_1.join)(repo, 'db/migrations'), { recursive: true });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, 'db/migrations/change.sql'), 'SELECT 1;');
        git('add', 'db/migrations/change.sql');
        git('commit', '-qm', 'packet');
        git('switch', '-q', 'main');
        git('merge', '--quiet', '--no-ff', 'packet/fixture', '-m', 'candidate');
        const candidate = git('rev-parse', 'HEAD');
        strict_1.default.equal(probe(windowGate, `m.docsOnly('${docsBase}', 'HEAD')`, repo), false);
        // A docs-only merge isolates main health from the executable-range check.
        git('switch', '-q', '--detach', docsHead);
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, 'README.md'), 'record update');
        git('add', 'README.md');
        git('commit', '-qm', 'packet record');
        const recordTip = git('rev-parse', 'HEAD');
        git('switch', '-q', '--detach', docsHead);
        git('merge', '--quiet', '--no-ff', recordTip, '-m', 'docs');
        const docs = git('rev-parse', 'HEAD');
        git('switch', '-q', '--detach', docsHead);
        git('switch', '-qc', 'packet/ordinary');
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repo, 'ordinary.ts'), 'export const ordinary = 1;\n');
        git('add', 'ordinary.ts');
        git('commit', '-qm', 'ordinary packet');
        git('switch', '-q', '--detach', docsHead);
        git('merge', '--quiet', '--no-ff', 'packet/ordinary', '-m', 'ordinary');
        const ordinary = git('rev-parse', 'HEAD');
        strict_1.default.equal(probe(selector, `m.criticalDiff('${docsHead}', '${ordinary}')`, repo), false);
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'token'), '');
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'gh'), `#!/bin/sh
case "$2" in
  *branch=main*) printf '{"workflow_runs":[{"id":8,"run_attempt":1,"head_sha":"base","status":"completed","conclusion":"%s","html_url":"main-fixture"}]}' "$MAIN_RESULT" ;;
  *head_sha="$FULL_FOR&"*) printf '{"workflow_runs":[{"id":7,"run_attempt":1,"event":"workflow_dispatch","head_sha":"%s","status":"completed","conclusion":"success","html_url":"full-fixture"}]}' "$FULL_FOR" ;;
  *head_sha=*) echo '{"workflow_runs":[]}' ;;
  */runs/8/attempts/1/jobs*) echo '{"jobs":[{"name":"Executed-file reachability (full base)","conclusion":"success"}]}' ;;
  */runs/7/attempts/1/jobs*) printf '{"jobs":[{"name":"Executed-file reachability (full %s)","conclusion":"success"}]}' "$FULL_FOR" ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 });
        for (const [main, sha, full, status, reason] of [
            // Red or cancelled main demands the exact full green instead of refusing outright.
            ['failure', docs, 'none', 1, /Missing green full CI.*\(main CI failure/u],
            [
                'cancelled',
                docs,
                'none',
                1,
                /Missing green full CI.*\(main CI cancelled/u,
            ],
            [
                'failure',
                docs,
                docs,
                0,
                /Full CI: full-fixture[\s\S]*Merge window open/u,
            ],
            ['failure', docs, candidate, 1, /Missing green full CI/u],
            ['success', docs, 'none', 0, /Merge window open/u],
            ['success', ordinary, 'none', 1, /Missing green full CI/u],
            // Critical needs the exact full whatever main says.
            [
                'success',
                candidate,
                'none',
                1,
                /Missing green full CI on exact integration commit/u,
            ],
            ['success', candidate, candidate, 0, /Merge window open/u],
        ]) {
            const check = (0, node_child_process_1.spawnSync)(process.execPath, [(0, node_path_1.resolve)(windowGate), 'fixture', sha], {
                cwd: repo,
                encoding: 'utf8',
                env: {
                    ...process.env,
                    MAIN_RESULT: main,
                    FULL_FOR: full,
                    MERGE_WINDOW_FILE: (0, node_path_1.join)(dir, 'token'),
                    PATH: `${dir}:${process.env.PATH}`,
                },
            });
            strict_1.default.equal(check.status, status, `${main} ${full}: ${check.stderr}`);
            strict_1.default.match(status ? check.stderr : check.stdout, reason);
        }
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('a newly selected unit or compiler file outside the fixed argv is scheduled by name', () => {
    const paths = [
        'test/compiler/new.test.ts',
        'test/unit/new.test.ts',
        'test/architecture/new.test.ts',
        'test/unit/request-work-meter.test.ts',
        'test/unit/fab-project-discovery.test.ts',
        'test/unit/rental-customize-discovery.test.ts',
    ];
    const old = process.env.CI_FILES;
    try {
        process.env.CI_FILES = JSON.stringify(paths);
        strict_1.default.deepEqual((0, quick_ci_js_1.quickSelection)().nodeFiles, paths.slice(0, 2));
    }
    finally {
        if (old === undefined)
            delete process.env.CI_FILES;
        else
            process.env.CI_FILES = old;
    }
});
(0, node_test_1.default)('the promotion waits through an initial 404 and forwards the exact child conclusion', () => {
    const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const shell = workflow.match(/- name: Follow the dispatched run\n[\s\S]*? {8}run: \|\n((?: {10}[^\n]*\n)+)/u)?.[1];
    strict_1.default.ok(shell);
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-3-promotion-'));
    const calls = (0, node_path_1.join)(dir, 'calls');
    try {
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'gh'), `#!/bin/sh
[ "$1" = api ] && [ "$2" = repos/fixture/repo/actions/runs/42 ] || exit 2
echo read >> "$CALLS"
[ "$(wc -l < "$CALLS")" -gt 1 ] && [ "$CHILD" != invisible ] || exit 1
printf 'completed\\t%s\\n' "$CHILD"
`, { mode: 0o755 });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
        for (const [conclusion, exit, count] of [
            ['success', 0, 2],
            ['failure', 1, 2],
            ['invisible', 1, 12],
        ]) {
            (0, node_fs_1.writeFileSync)(calls, '');
            const status = (0, node_child_process_1.spawnSync)('bash', ['-e', '-o', 'pipefail', '-c', shell], {
                env: {
                    ...process.env,
                    PATH: `${dir}:${process.env.PATH}`,
                    CALLS: calls,
                    GH_REPO: 'fixture/repo',
                    RUN_ID: '42',
                    CHILD: conclusion,
                },
                timeout: 5000,
            }).status;
            strict_1.default.equal(status, exit);
            strict_1.default.equal((0, node_fs_1.readFileSync)(calls, 'utf8').trim().split('\n').length, count);
        }
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('a replaced quick run stops the young full run it started, and nothing else', async () => {
    const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const promote = workflow.match(/^ {2}promote:\n((?: {4}[^\n]*\n)+)/mu)?.[1];
    strict_1.default.ok(promote);
    // No right beyond the one it has: it cannot read the branch.
    strict_1.default.match(promote, /^ {4}permissions:\n {6}actions: write\n {4}steps:$/mu);
    const step = promote.split('- name: Give back the machines')[1];
    strict_1.default.ok(step);
    strict_1.default.match(step, /^ {8}if: cancelled\(\) && github\.event_name == 'pull_request' && steps\.dispatch\.outputs\.run_id != ''$/mu);
    const shell = step.split(/^ {8}run: \|\n/mu)[1];
    strict_1.default.ok(shell);
    const { WAIT_FROM_MINUTES } = (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/pr-narrow-reuse.mjs')).href));
    strict_1.default.ok(shell.includes(`>= ${WAIT_FROM_MINUTES} * 60`));
    const [mine, newer] = ['a'.repeat(40), 'b'.repeat(40)];
    const run = (run_number, head_sha, from = 'fixture/repo') => ({
        run_number,
        head_sha,
        head_repository: { full_name: from },
    });
    const dir = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'ci-gate-1-'));
    try {
        // Answers through the step's own --jq text, as gh does.
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'gh'), `#!/bin/bash
echo "$*" | tr '\\n' ' ' >> "$DIR/calls"; echo >> "$DIR/calls"
case "$*" in
  *'/workflows/ci.yml/runs '*)
    [[ "$*" == *'event=pull_request'*'branch=packet/X'* ]] || exit 2
    jq -r "\${@: -1}" "$DIR/runs" ;;
  'api repos/fixture/repo/actions/runs/42 '*) jq -r "\${@: -1}" "$DIR/run" ;;
  'api -X POST repos/fixture/repo/actions/runs/42/cancel') ;;
  *) exit 2 ;;
esac
`, { mode: 0o755 });
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'sleep'), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
        const stops = (runs, minutes) => {
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'calls'), '');
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'runs'), JSON.stringify({ workflow_runs: runs }));
            const created = new Date(Date.now() - minutes * 60_000)
                .toISOString()
                .replace(/\.\d+Z$/u, 'Z');
            (0, node_fs_1.writeFileSync)((0, node_path_1.join)(dir, 'run'), JSON.stringify({ created_at: created }));
            const result = (0, node_child_process_1.spawnSync)('bash', ['-e', '-o', 'pipefail', '-c', shell], {
                encoding: 'utf8',
                env: {
                    ...process.env,
                    PATH: `${dir}:${process.env.PATH}`,
                    DIR: dir,
                    GH_REPO: 'fixture/repo',
                    GITHUB_RUN_NUMBER: '10',
                    RUN_ID: '42',
                    HEAD_REF: 'packet/X',
                    HEAD_SHA: mine,
                },
                timeout: 5000,
            });
            strict_1.default.equal(result.status, 0, result.stderr);
            const posted = (0, node_fs_1.readFileSync)((0, node_path_1.join)(dir, 'calls'), 'utf8').includes('POST');
            if (posted)
                strict_1.default.ok(result.stdout.includes(`at ${newer} now`));
            return posted;
        };
        strict_1.default.equal(stops([run(11, newer), run(10, mine)], 7), true);
        strict_1.default.equal(stops([run(10, mine), run(11, newer)], 29), true);
        strict_1.default.equal(stops([run(11, newer), run(10, mine)], 31), false, 'older');
        strict_1.default.equal(stops([run(10, mine), run(9, newer)], 7), false, 'by hand');
        strict_1.default.equal(stops([run(11, mine), run(10, mine)], 7), false, 'same head');
        strict_1.default.equal(stops([], 7), false, 'an empty answer');
        strict_1.default.equal(stops([run(11, newer, 'fork/repo'), run(10, mine)], 7), false, 'a branch of the same name in a fork');
    }
    finally {
        (0, node_fs_1.rmSync)(dir, { recursive: true, force: true });
    }
});
(0, node_test_1.default)('a stopped run leaves a red gate, never a skipped one', async () => {
    const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const gate = workflow.slice(workflow.indexOf('\n  ci-gate:\n'));
    // GitHub counts a skipped required check as passed.
    strict_1.default.deepEqual(gate.match(/^ {4}if: .*$/gmu), ['    if: always()']);
    strict_1.default.doesNotMatch(gate, /continue-on-error|^ {6,8}(?:- )?if:/mu);
    const { passesGate } = (await import((0, node_url_1.pathToFileURL)((0, node_path_1.resolve)('.github/scripts/ci-gate.mjs')).href));
    for (const [promotion, rollUp] of [
        ['cancelled', 'skipped'],
        ['cancelled', 'cancelled'],
        ['skipped', 'cancelled'],
        ['skipped', 'skipped'],
    ])
        for (const promote of ['true', 'false'])
            strict_1.default.equal(passesGate('pull_request', 'refs/pull/7/merge', {
                select: { result: 'success', outputs: { tier: 'full', promote } },
                promote: { result: promotion },
                reachability: { result: rollUp },
            }), false);
});
(0, node_test_1.default)('main pushes run in parallel per commit while packet refs cancel superseded runs', () => {
    const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    const block = workflow.match(/^concurrency:\n((?: {2}[^\n]*\n)+)/mu)?.[1];
    strict_1.default.ok(block);
    const keys = Object.fromEntries([...block.matchAll(/^ {2}([\w-]+): (.*)$/gmu)].map((m) => [m[1], m[2]]));
    // Nothing may hold a main run behind another one.
    strict_1.default.deepEqual(Object.keys(keys).sort(), ['cancel-in-progress', 'group']);
    // Evaluate the GitHub expressions; absent inputs compare like ''.
    const evaluate = (text, ref, sha, inputs = {}, event = 'push') => String(text).replace(/\$\{\{(.*?)\}\}/gu, (_, expression) => String(new Function('github', 'inputs', 'format', 'startsWith', `return (${expression
        .replaceAll(/(?<![=!])==(?!=)/gu, '===')
        .replaceAll('!=', '!==')
        .replaceAll('!===', '!==')});`)({ workflow: 'CI', ref, sha, event_name: event }, { tier: '', merge_sha: '', pr_number: '', ...inputs }, (pattern, ...args) => pattern.replace(/\{(\d)\}/gu, (_m, i) => args[Number(i)] ?? ''), (value, prefix) => value.startsWith(prefix))));
    const policy = (ref, sha, inputs = {}) => ({
        group: evaluate(keys.group, ref, sha, inputs),
        cancel: evaluate(keys['cancel-in-progress'], ref, sha, inputs),
    });
    const main = 'refs/heads/main';
    const pr = 'refs/pull/7/merge';
    strict_1.default.deepEqual(policy(main, 'a'), {
        group: 'ci-CI-refs/heads/main-sha-a',
        cancel: 'false',
    });
    strict_1.default.notEqual(policy(main, 'a').group, policy(main, 'b').group);
    strict_1.default.equal(policy(pr, 'a').group, policy(pr, 'b').group);
    strict_1.default.equal(policy(pr, 'a').cancel, 'true');
    const packet = 'refs/heads/packet/X';
    strict_1.default.equal(policy(packet, 'a', { tier: 'full' }).group, policy(packet, 'b', { tier: 'full' }).group);
    strict_1.default.notEqual(policy(packet, 'a', { tier: 'full' }).group, policy(packet, 'a', { tier: 'quick' }).group);
    const queue = 'refs/heads/gh-readonly-queue/main/pr-42-a';
    strict_1.default.equal(evaluate(keys.group, queue, 'a', {}, 'merge_group'), queue);
    strict_1.default.equal(evaluate(keys['cancel-in-progress'], queue, 'a', {}, 'merge_group'), 'true');
    const title = workflow.match(/^run-name: (.+)$/mu)?.[1];
    strict_1.default.ok(title);
    strict_1.default.equal(evaluate(title, queue, 'a', { tier: 'quick' }, 'workflow_dispatch'), 'CI full · a');
    strict_1.default.equal(evaluate(title, pr, 'a', {}, 'merge_group'), 'CI full · a');
    // A promotion dispatched on main still cancels its own superseded promotion.
    const promoted = { merge_sha: 'm', pr_number: '7', tier: 'full' };
    strict_1.default.deepEqual(policy(main, 'a', promoted), {
        group: 'ci-CI-pr-7-auto',
        cancel: 'true',
    });
    strict_1.default.equal(policy(main, 'b', promoted).group, 'ci-CI-pr-7-auto');
});
(0, node_test_1.default)('the required CI gate always reports the conclusions of its four dependencies', () => {
    const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(workflow, /^ {2}merge_group:\n {4}types: \[checks_requested\]$/mu);
    strict_1.default.match(workflow, /BASE_SHA: \$\{\{ github\.event\.merge_group\.base_sha \|\| github\.event\.pull_request\.base\.sha \}\}/u);
    const gate = workflow.match(/^ {2}ci-gate:\n((?: {4}[^\n]*\n)+)/mu)?.[1];
    strict_1.default.ok(gate);
    strict_1.default.match(gate, /^ {4}name: CI gate$/mu);
    strict_1.default.match(gate, /^ {4}needs: \[select, promote, reachability, security\]$/mu);
    strict_1.default.match(gate, /^ {4}if: always\(\)$/mu, 'CI gate must use always()');
    strict_1.default.match(gate, /CI_JOB_RESULTS: \$\{\{ toJSON\(needs\) \}\}/u);
    strict_1.default.match(gate, /^ {8}run: node \.github\/scripts\/ci-gate\.mjs$/mu);
});
