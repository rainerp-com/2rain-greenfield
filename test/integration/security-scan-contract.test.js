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
const scannerDigest = 'sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f';
const syntheticRuleId = 'north-star-synthetic-test-secret';
const runnerPath = '.github/scripts/run-security-scans.sh';
(0, node_test_1.default)('CI runs dependency and secret gates and always retains their evidence', () => {
    const workflow = (0, node_fs_1.readFileSync)('.github/workflows/ci.yml', 'utf8');
    strict_1.default.match(workflow, /^ {2}security:$/mu);
    strict_1.default.ok(workflow.includes('.github/scripts/run-security-scans.sh'));
    strict_1.default.ok(workflow.includes('SECURITY_EVIDENCE_DIR'));
    // The jobs are exactly the ancestry and every part the script divides into.
    const scopes = /^ {8}history:\s+\[([^\]]+)\]$/mu
        .exec(workflow)?.[1]
        ?.split(', ');
    const parts = /^readonly remainder_parts=\(([^)]+)\)$/mu
        .exec((0, node_fs_1.readFileSync)(runnerPath, 'utf8'))?.[1]
        ?.split(' ');
    strict_1.default.deepEqual(parts, ['1', '2', '3', '4']);
    strict_1.default.deepEqual(scopes, [
        'ancestry',
        ...parts.map((part) => `remainder-${part}`),
    ]);
    strict_1.default.ok(workflow.includes('SECURITY_HISTORY_SCOPE: ${{ matrix.history }}'));
    strict_1.default.ok(workflow.includes('name: security-evidence-${{ matrix.history }}-${{ github.sha }}'));
    strict_1.default.ok(workflow.includes('path: test-results/security/'));
    strict_1.default.match(workflow, /- name: Retain security evidence\n {8}if: always\(\)/u);
});
(0, node_test_1.default)('scan runner pins the scanner and exercises a real negative Git fixture', () => {
    const runner = (0, node_fs_1.readFileSync)(runnerPath, 'utf8');
    const config = (0, node_fs_1.readFileSync)('.github/security/gitleaks.toml', 'utf8');
    strict_1.default.notEqual((0, node_fs_1.statSync)(runnerPath).mode & 0o111, 0);
    strict_1.default.ok(runner.includes(`@${scannerDigest}`));
    strict_1.default.ok(runner.includes('corepack pnpm audit --audit-level=high --json'));
    strict_1.default.ok(runner.includes('git -C "$negative_fixture" commit'));
    strict_1.default.ok(runner.includes('negative_status -ne 1'));
    strict_1.default.ok(runner.includes('dependency_status -ne 0'));
    strict_1.default.ok(runner.includes('clean_status -ne 0'));
    strict_1.default.ok(runner.includes(syntheticRuleId));
    strict_1.default.ok(config.includes(`id = "${syntheticRuleId}"`));
    strict_1.default.ok(config.includes('useDefault = true'));
});
const allScopes = [
    'ancestry',
    'remainder-1',
    'remainder-2',
    'remainder-3',
    'remainder-4',
];
/**
 * Runs the real scan script in a disposable repository with side branches and
 * merges. Docker is a stand-in that hands --log-opts to the real `git log`,
 * split on single spaces as Gitleaks v8.30.1 splits it, records the commits that
 * selects, and reports a finding for the synthetic secret. Only the pinned
 * cutoff, which names a commit of this repository, and the batch size are
 * rewritten in the copy.
 */
function createScanSandbox(t) {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'north-star-scan-parts-'));
    t.after(() => (0, node_fs_1.rmSync)(root, { force: true, recursive: true }));
    const repository = (0, node_path_1.join)(root, 'repository');
    const bin = (0, node_path_1.join)(root, 'bin');
    const selected = (0, node_path_1.join)(root, 'selected.log');
    (0, node_fs_1.mkdirSync)(repository);
    (0, node_fs_1.mkdirSync)(bin);
    let tick = 0;
    // Fixed identities and dates give fixed hashes, so each part's share is fixed.
    const git = (...args) => {
        const date = `${String(1_700_000_000 + tick++)} +0000`;
        return (0, node_child_process_1.execFileSync)('git', ['-C', repository, ...args], {
            encoding: 'utf8',
            env: {
                ...process.env,
                GIT_AUTHOR_DATE: date,
                GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
                GIT_AUTHOR_NAME: 'fixture',
                GIT_COMMITTER_DATE: date,
                GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
                GIT_COMMITTER_NAME: 'fixture',
                GIT_CONFIG_GLOBAL: '/dev/null',
                GIT_CONFIG_SYSTEM: '/dev/null',
            },
        }).trim();
    };
    const commit = (name, content = name) => {
        (0, node_fs_1.writeFileSync)((0, node_path_1.join)(repository, `${name}.txt`), `${content}\n`);
        git('add', `${name}.txt`);
        git('commit', '--quiet', '--message', name);
        return git('rev-parse', 'HEAD');
    };
    git('init', '--quiet', '--initial-branch=main');
    commit('base-1');
    const cutoff = commit('base-2');
    for (let branch = 0; branch < 6; branch += 1) {
        const name = `lane-${String(branch)}`;
        git('checkout', '--quiet', '-b', name, 'main');
        for (let index = 0; index < 8; index += 1) {
            commit(`${name}-${String(index)}`);
        }
        git('checkout', '--quiet', 'main');
        commit(`main-${String(branch)}`);
        // The last two branches stay unmerged, reachable only from their own ref.
        if (branch < 4)
            git('merge', '--quiet', '--no-ff', '--no-edit', name);
    }
    const executable = (path, content) => {
        (0, node_fs_1.writeFileSync)(path, content);
        (0, node_fs_1.chmodSync)(path, 0o755);
    };
    executable((0, node_path_1.join)(bin, 'corepack'), '#!/usr/bin/env bash\nexit 0\n');
    executable((0, node_path_1.join)(bin, 'docker'), `#!/usr/bin/env bash
set -euo pipefail
target="\${!#}"
options='--full-history --all --diff-filter=tuxdb'
while (($# > 0)); do
  case "$1" in
    --log-opts) options=$2; shift ;;
    --report-path) report=$2; shift ;;
  esac
  shift
done
IFS=' ' read -r -a arguments <<<"$options"
if [[ $target == "${repository}" ]]; then
  git -C "$target" log --format=%H "\${arguments[@]/--diff-filter=tuxdb/--full-history}" >>"${selected}"
fi
if [[ -n \${STUB_GIT_ERROR:-} && $target == "${repository}" ]]; then
  # What v8.30.1 does when its own git log fails: an error line and exit 0.
  printf '5:38AM ERR [git] fatal: bad object\\n5:38AM INF no leaks found\\n' >&2
  exit 0
fi
if git -C "$target" log -p -U0 "\${arguments[@]}" | grep -E '^[+]NORTH_STAR_TEST_SECRET_[A-Z0-9]{32}' >/dev/null; then
  printf '[{"RuleID": "${syntheticRuleId}"}]\\n' >"$report"
  exit 1
fi
`);
    const script = (0, node_path_1.join)(root, 'run-security-scans.sh');
    const source = (0, node_fs_1.readFileSync)(runnerPath, 'utf8');
    const write = (edit = (text) => text) => {
        const edited = edit(source
            .replace(/(?<=^readonly history_cutoff=')[0-9a-f]{40}/mu, cutoff)
            .replace(/(?<=^readonly history_batch_size=)\d+$/mu, '3'));
        executable(script, edited);
    };
    write();
    const scan = (scope, environment = {}) => {
        (0, node_fs_1.writeFileSync)(selected, '');
        const evidence = (0, node_path_1.join)(root, `evidence-${scope}`);
        const result = (0, node_child_process_1.spawnSync)(script, [], {
            cwd: repository,
            encoding: 'utf8',
            env: {
                ...process.env,
                GIT_CONFIG_GLOBAL: '/dev/null',
                PATH: `${bin}${node_path_1.delimiter}${process.env['PATH'] ?? ''}`,
                SECURITY_EVIDENCE_DIR: evidence,
                SECURITY_HISTORY_SCOPE: scope,
                ...environment,
            },
        });
        return {
            commits: (0, node_fs_1.readFileSync)(selected, 'utf8').split('\n').filter(Boolean),
            output: `${result.stdout}${result.stderr}`,
            reports: () => (0, node_fs_1.readdirSync)(evidence).filter((name) => name.startsWith('gitleaks-clean')),
            status: result.status,
        };
    };
    return { commit, git, scan, write };
}
(0, node_test_1.default)('the ancestry and the remainder parts scan every commit exactly once', (t) => {
    const { git, scan } = createScanSandbox(t);
    const scans = allScopes.map((scope) => scan(scope));
    for (const { output, status } of scans)
        strict_1.default.equal(status, 0, output);
    const everything = git('rev-list', '--all').split('\n').sort();
    strict_1.default.deepEqual(scans.flatMap(({ commits }) => commits).sort(), everything);
    strict_1.default.ok(git('rev-list', '--all', '--merges').split('\n').length >= 4);
    for (const { commits, reports } of scans.slice(1)) {
        strict_1.default.ok(commits.length > 3, 'every part must need more than one batch');
        strict_1.default.equal(reports().length, Math.ceil(commits.length / 3));
    }
    const sideOnly = git('rev-parse', 'lane-5');
    strict_1.default.equal(git('branch', '--contains', sideOnly), 'lane-5');
    strict_1.default.equal(scans.slice(1).filter(({ commits }) => commits.includes(sideOnly)).length, 1);
});
(0, node_test_1.default)('a part keeps its commits when another branch is pushed', (t) => {
    const { commit, git, scan } = createScanSandbox(t);
    const before = allScopes.map((scope) => scan(scope).commits);
    git('checkout', '--quiet', '-b', 'late', 'main~2');
    const late = commit('late');
    const after = allScopes.map((scope) => scan(scope).commits);
    strict_1.default.deepEqual(after.map((commits) => commits.filter((sha) => sha !== late).sort()), before.map((commits) => commits.sort()));
});
(0, node_test_1.default)('every divided job refuses a division that drops or repeats a part', (t) => {
    const { scan, write } = createScanSandbox(t);
    for (const parts of ['1 2 3', '1 2 3 4 4']) {
        write((text) => text.replace(/^readonly remainder_parts=.*$/mu, `readonly remainder_parts=(${parts})`));
        for (const scope of ['ancestry', 'remainder-1']) {
            const { commits, output, status } = scan(scope);
            strict_1.default.equal(status, 1, `an incomplete division was accepted: ${parts} in ${scope}`);
            strict_1.default.match(output, /do not cover the Git history exactly once/u);
            strict_1.default.deepEqual(commits, []);
        }
    }
});
(0, node_test_1.default)('a secret on a side branch fails its own part and no other', (t) => {
    const { commit, git, scan } = createScanSandbox(t);
    git('checkout', '--quiet', 'lane-5');
    const planted = commit('credential', ['NORTH_STAR_TEST_', 'SECRET_0123456789ABCDEF0123456789ABCDEF'].join(''));
    // Removing it later must not hide it: the scan reads every commit's diff.
    git('rm', '--quiet', 'credential.txt');
    git('commit', '--quiet', '--message', 'remove credential');
    const part = ['034d', '15be', '267f', '89ac'].findIndex((digits) => digits.includes(planted.slice(0, 1))) + 1;
    for (const scope of allScopes) {
        const { output, status } = scan(scope);
        const expected = scope === `remainder-${String(part)}` ? 1 : 0;
        strict_1.default.equal(status, expected, `${scope} did not answer for its own commits\n${output}`);
        if (expected === 1)
            strict_1.default.match(output, /Batch \d+ of \S+ failed/u);
    }
});
(0, node_test_1.default)('a scanner error fails the scan even when the scanner exits zero', (t) => {
    const { scan } = createScanSandbox(t);
    for (const scope of ['ancestry', 'remainder-3']) {
        const { output, status } = scan(scope, { STUB_GIT_ERROR: '1' });
        strict_1.default.equal(status, 1, `a scanner error passed in ${scope}`);
        strict_1.default.match(output, /Gitleaks reported an error without failing/u);
    }
});
(0, node_test_1.default)('a part without commits passes explicitly and scans nothing', (t) => {
    const { git, scan } = createScanSandbox(t);
    const branches = git('branch', '--format=%(refname:short)').split('\n');
    git('checkout', '--quiet', '--detach', 'main');
    git('reset', '--quiet', '--hard', git('rev-list', '--max-parents=0', 'main'));
    // Only the cutoff itself stays reachable, so the whole remainder is empty.
    const cutoff = git('rev-list', '--reverse', 'main').split('\n')[1] ?? '';
    git('reset', '--quiet', '--hard', cutoff);
    git('branch', '--quiet', '-D', ...branches);
    const { commits, output, status } = scan('remainder-2');
    strict_1.default.equal(status, 0, output);
    strict_1.default.match(output, /remainder-2 has no commits; it passes empty/u);
    strict_1.default.deepEqual(commits, []);
});
(0, node_test_1.default)('the undivided scope still scans all refs, and the old one is refused', (t) => {
    const { git, scan } = createScanSandbox(t);
    const all = scan('all');
    strict_1.default.equal(all.status, 0, all.output);
    strict_1.default.deepEqual(all.commits.sort(), git('rev-list', '--all').split('\n').sort());
    const old = scan('remainder');
    strict_1.default.equal(old.status, 1);
    strict_1.default.match(old.output, /Unknown security history scope remainder/u);
});
