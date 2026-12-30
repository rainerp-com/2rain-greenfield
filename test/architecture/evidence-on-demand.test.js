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
/**
 * `.github/workflows/evidence.yml` runs two heavy local steps on GitHub's
 * runners when a pull request carries a label: the expected-red controls
 * (`run-controls`) and the fresh-tenant full-replay schema snapshot
 * (`regen-snapshot`). The workflow is pinned here the way
 * repository-hygiene pins ci.yml, and its selection and outcome script runs
 * against a scratch repository.
 *
 * WHAT THIS CANNOT PROVE. That GitHub honours the gates, or that a control job
 * reproduces a red: that is observed only on a real run, which the packet
 * record cites by URL.
 */
const workflowPath = '.github/workflows/evidence.yml';
const script = (0, node_path_1.resolve)('scripts/expected-red-on-demand.mjs');
/** Lines that use a dispatch input: `inputs.x` or the bracket form `inputs['x']`. */
function inputUseLines(workflow) {
    return workflow
        .split('\n')
        .filter((line) => /\binputs\s*(?:\.|\[)/u.test(line));
}
(0, node_test_1.default)('the input pin sees the bracket form and a run line', () => {
    const clean = '          ref: ${{ inputs.ref }}\n';
    strict_1.default.equal(inputUseLines(clean).length, 1);
    strict_1.default.equal(inputUseLines(`${clean}        run: echo "\${{ inputs['controls'] }}"\n`)
        .length, 2);
    strict_1.default.equal(inputUseLines(`${clean}        run: echo "\${{ inputs [ 'controls' ] }}"\n`)
        .length, 2);
});
(0, node_test_1.default)('the evidence workflow is label-gated, read-only and pinned', () => {
    const workflow = (0, node_fs_1.readFileSync)(workflowPath, 'utf8');
    strict_1.default.match(workflow, /^on:\n {2}pull_request:\n {4}types: \[labeled, synchronize, opened, reopened\]\n {2}workflow_dispatch:\n {4}inputs:\n {6}ref:\n(?: {8}.+\n)+? {6}controls:\n(?: {8}.+\n)+(?: {6}files:\n(?: {8}.+\n)+)? {6}mode:\n(?: {8}.+\n)+\n/mu, 'a labelled pull request or a dispatch with a ref, a controls filter and a mode');
    strict_1.default.match(workflow, /^ {6}ref:\n(?: {8}.+\n)*? {8}required: true\n/mu, 'a dispatch must name the ref it tests');
    strict_1.default.doesNotMatch(workflow, /^ {2}(?:push|pull_request_target|schedule|workflow_run):/mu, 'only a labelled pull request or a dispatch may start it');
    // A dispatch is its own group, so lanes never cancel one another's runs.
    strict_1.default.match(workflow, /^ {2}group: evidence-\$\{\{ github\.event_name == 'workflow_dispatch' && format\('dispatch-\{0\}', github\.run_id\) \|\| /mu);
    strict_1.default.match(workflow, /^permissions:\n {2}contents: read$/mu);
    strict_1.default.equal(workflow.match(/^\s*permissions:/gmu)?.length, 1, 'no job may widen the token');
    strict_1.default.doesNotMatch(workflow, /:\s*write\b/u);
    const uses = [
        ...workflow.matchAll(/^\s*(?:-\s+)?uses:\s*([^@\s]+)@(\S+)/gmu),
    ];
    strict_1.default.ok(uses.length > 0, 'the workflow declares no action');
    for (const [, action, ref] of uses) {
        strict_1.default.match(ref ?? '', /^[0-9a-f]{40}$/u, `${action} must use a commit SHA`);
    }
    // The pull request's head (never the merge commit GitHub synthesizes) or the
    // dispatch's ref, resolved once to a SHA: the evidence names a SHA its author
    // can cite, and every control job checks out that same SHA.
    const checkouts = [
        ...workflow.matchAll(/uses: actions\/checkout@[0-9a-f]{40} # v4\n {8}with:\n {10}ref: (.+)\n/gu),
    ].map((match) => match[1]);
    strict_1.default.deepEqual(checkouts, [
        '${{ github.event.pull_request.head.sha || inputs.ref }}',
        '${{ needs.select-controls.outputs.head_sha }}',
        '${{ needs.select-controls.outputs.head_sha }}',
        '${{ needs.select-controls.outputs.head_sha }}',
        '${{ github.event.pull_request.head.sha }}',
        '${{ inputs.ref }}',
        '${{ inputs.ref }}',
        '${{ needs.select-files.outputs.head_sha }}',
    ]);
    strict_1.default.equal(checkouts.length, workflow.match(/uses: actions\/checkout@/gu)?.length);
    strict_1.default.deepEqual(jobNames(workflow), [
        'select-controls',
        'control',
        'control-b',
        'controls-complete',
        'regen-snapshot',
        'snapshot-dispatch',
        'select-files',
        'files',
    ]);
    const select = workflowJob(workflow, 'select-controls');
    const control = workflowJob(workflow, 'control');
    const snapshot = workflowJob(workflow, 'regen-snapshot');
    const snapshotDispatch = workflowJob(workflow, 'snapshot-dispatch');
    strict_1.default.ok(select.includes(labelGate('run-controls').replace('    if: >-\n', "    if: >-\n      (github.event_name == 'workflow_dispatch' && inputs.mode == 'controls') ||\n")));
    strict_1.default.ok(select.includes('head_sha: ${{ steps.resolve.outputs.head_sha }}'));
    strict_1.default.ok(select.includes('run: echo "head_sha=$(git rev-parse HEAD)"'));
    // The dispatch's controls input reaches the script through env only.
    strict_1.default.ok(select.includes(`PR_BODY: "\${{ github.event_name == 'workflow_dispatch' && (inputs.controls != '' && format('controls: {0}', inputs.controls) || '') || github.event.pull_request.body }}"`));
    strict_1.default.ok(select.includes("BASE_SHA: ${{ github.event.pull_request.base.sha || 'origin/main' }}"));
    // A dispatch input appears only as a checkout's ref, inside the PR_BODY
    // expression and in the two mode conditions: never in a `run:` block, a
    // `--base` or an `echo`.
    strict_1.default.deepEqual(inputUseLines(workflow).map((line) => line.trim().split(':')[0]), [
        "(github.event_name == 'workflow_dispatch' && inputs.mode == 'controls') ||",
        'ref',
        'PR_BODY',
        'if',
        'ref',
        'if',
        'ref',
        'FILES',
    ]);
    // The cited SHA is the resolved commit, never github.sha (on a dispatch that
    // is the tip of the branch the workflow ran from, not the commit tested).
    strict_1.default.ok(select.includes('HEAD_SHA: ${{ steps.resolve.outputs.head_sha }}'));
    strict_1.default.ok(control.includes('HEAD_SHA: ${{ needs.select-controls.outputs.head_sha }}'));
    strict_1.default.doesNotMatch(workflow, /github\.sha/u);
    strict_1.default.match(select, /ref: \$\{\{ github\.event\.pull_request\.head\.sha \|\| inputs\.ref \}\}\n {10}fetch-depth: 0\n/u, 'the merge base needs the whole history');
    strict_1.default.ok(select.includes('node scripts/expected-red-on-demand.mjs select \\'));
    // CI-8: tests read git history, and a control that reads it from a one-commit
    // checkout fails as "the mutated run executed no test". Every control checks
    // out the whole history, whatever its name.
    strict_1.default.match(control, /uses: actions\/checkout@[0-9a-f]{40} # v4\n {8}with:\n {10}ref: \$\{\{ needs\.select-controls\.outputs\.head_sha \}\}\n {10}fetch-depth: 0\n/u, 'the control checkout must use fetch-depth: 0 for every control');
    strict_1.default.doesNotMatch(control, /fetch-depth: \$\{\{/u);
    strict_1.default.match(control, /^ {4}needs: select-controls$/mu);
    strict_1.default.match(control, /^ {4}if: needs\.select-controls\.outputs\.names_a != '\[\]'$/mu);
    strict_1.default.match(control, /^ {4}timeout-minutes: 45$/mu);
    strict_1.default.match(control, /^ {6}fail-fast: false$/mu);
    strict_1.default.match(control, /^ {6}max-parallel: 8$/mu);
    strict_1.default.match(control, /^ {8}control: \$\{\{ fromJSON\(needs\.select-controls\.outputs\.names_a\) \}\}$/mu);
    strict_1.default.ok(control.includes('bash scripts/ci-install.sh'));
    strict_1.default.ok(control.includes('bash scripts/check-expected-red.sh --run "$CONTROL"'));
    strict_1.default.ok(control.includes('node scripts/expected-red-on-demand.mjs outcome \\'));
    strict_1.default.match(control, /^ {8}if: success\(\) \|\| failure\(\)$/mu);
    strict_1.default.ok(snapshot.includes(labelGate('regen-snapshot')));
    strict_1.default.match(snapshot, /^ {4}timeout-minutes: 30$/mu);
    strict_1.default.ok(snapshot.includes('run: node --import tsx test/helpers/generate-fresh-tenant-full-replay-schema.ts'));
    strict_1.default.ok(snapshot.includes('name: full-replay-schema-snapshot-${{ github.event.pull_request.head.sha }}'));
    strict_1.default.ok(snapshot.includes('path: test/postgres/fresh-tenant-full-replay-schema.snapshot.json'));
    // CI-9: a dispatch in snapshots mode regenerates both snapshots for the ref,
    // reports each against the committed file, uploads them and never writes.
    strict_1.default.match(snapshotDispatch, /^ {4}if: github\.event_name == 'workflow_dispatch' && inputs\.mode == 'snapshots'$/mu, 'the snapshot job runs only for a dispatch in snapshots mode');
    strict_1.default.match(snapshotDispatch, /^ {4}timeout-minutes: 30$/mu);
    strict_1.default.match(snapshotDispatch, /ref: \$\{\{ inputs\.ref \}\}\n {10}fetch-depth: 0\n/u);
    strict_1.default.ok(snapshotDispatch.includes('run: node --import tsx test/helpers/regenerate-schema-snapshot.ts'), 'the schema snapshot is regenerated with its documented command');
    strict_1.default.ok(snapshotDispatch.includes('run: node --import tsx test/helpers/generate-fresh-tenant-full-replay-schema.ts'), 'the replay snapshot is regenerated with its documented command');
    strict_1.default.ok(snapshotDispatch.includes('name: schema-snapshots-${{ steps.resolve.outputs.head_sha }}'));
    strict_1.default.ok(snapshotDispatch.includes('            db/schema.snapshot.json\n            test/postgres/fresh-tenant-full-replay-schema.snapshot.json\n'), 'both regenerated files are uploaded');
    strict_1.default.ok(snapshotDispatch.includes('IDENTICAL to the file committed at'));
    strict_1.default.ok(snapshotDispatch.includes('DIFFERS from the file committed at'));
    strict_1.default.doesNotMatch(snapshotDispatch, /\bgit\s+(?:push|commit|add|tag|config)\b|\bgh\s+(?:pr|api|release)\b/u, 'the snapshot job must never push, commit or publish');
});
(0, node_test_1.default)('mode=files takes 20 named files, and refuses a 21st, an unknown or an escaping path', () => {
    const step = workflowJob((0, node_fs_1.readFileSync)(workflowPath, 'utf8'), 'select-files');
    const block = /^ {8}run: \|\n((?: {10}.*\n?|\n)+)/mu.exec(step.slice(step.indexOf('- name: Refuse unrecognized')))?.[1];
    strict_1.default.ok(block, 'the validation step has no run block');
    const sandbox = createSandbox();
    try {
        const names = Array.from({ length: 21 }, (_, index) => `test/postgres/f${String(index + 1)}.test.ts`);
        const head = sandbox.commit('head', Object.fromEntries(names.map((name) => [name, 'export {};\n'])));
        const validate = (files) => {
            const output = (0, node_path_1.join)(sandbox.root, 'github-output');
            (0, node_fs_1.rmSync)(output, { force: true });
            const result = (0, node_child_process_1.spawnSync)('bash', ['-c', block], {
                cwd: sandbox.root,
                encoding: 'utf8',
                env: {
                    ...process.env,
                    FILES: files.join(' '),
                    GITHUB_OUTPUT: output,
                },
            });
            return { ...result, output };
        };
        const accepted = validate(names.slice(0, 20));
        strict_1.default.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
        strict_1.default.equal((0, node_fs_1.readFileSync)(accepted.output, 'utf8'), `head_sha=${head}\nfiles=${JSON.stringify(names.slice(0, 20))}\n`);
        for (const [files, refusal] of [
            [names, /at most 20 files; got 21/u],
            [[], /needs space-separated test paths/u],
            [['test/../secret.ts'], /Refused/u],
            [['test/postgres/absent.test.ts'], /no such file/u],
            [['scripts/x.ts'], /Refused/u],
        ]) {
            const refused = validate(files);
            strict_1.default.equal(refused.status, 1, files.join(' '));
            strict_1.default.match(refused.stdout, refusal);
        }
    }
    finally {
        sandbox.remove();
    }
});
(0, node_test_1.default)('controls are the entries the head adds or changes since the merge base', () => {
    const sandbox = createSandbox();
    try {
        const entry = (name, replacement = 'b') => ({
            name,
            original: 'a',
            replacement,
        });
        const fork = sandbox.commit('fork point', {
            'test/evidence/alpha.expected-red.json': manifest([
                entry('kept'),
                entry('edited'),
                entry('removed'),
                entry('rekeyed'),
            ]),
            'test/evidence/beta.expected-red.json': manifest([entry('moved')]),
        });
        // The base moves on after the fork. Diffing the head against the base TIP
        // would read `kept` as changed by this pull request; it is not.
        sandbox.git('checkout', '-q', '-b', 'base-branch');
        const base = sandbox.commit('base moves on', {
            'test/evidence/alpha.expected-red.json': manifest([
                entry('kept', 'z'),
                entry('edited'),
                entry('removed'),
                entry('rekeyed'),
            ]),
            'test/evidence/beta.expected-red.json': manifest([
                entry('moved'),
                entry('base-only'),
            ]),
        });
        sandbox.git('checkout', '-q', '-b', 'head-branch', fork);
        const head = sandbox.commit('head', {
            'test/evidence/alpha.expected-red.json': manifest([
                entry('kept'),
                entry('edited', 'c'),
                { replacement: 'b', original: 'a', name: 'rekeyed' },
                entry('added'),
            ]),
            'test/evidence/beta.expected-red.json': null,
            'test/evidence/gamma.expected-red.json': manifest([entry('moved')]),
            // Neither is a manifest the runner discovers.
            'test/evidence/nested/deep.expected-red.json': manifest([
                entry('nested'),
            ]),
            'test/evidence/notes.json': manifest([entry('not-a-manifest')]),
        });
        const output = (0, node_path_1.join)(sandbox.root, 'github-output');
        const summary = (0, node_path_1.join)(sandbox.root, 'step-summary');
        const result = runScript([
            'select',
            '--base',
            base,
            '--head',
            head,
            '--output',
            output,
            '--summary',
            summary,
        ], { cwd: sandbox.root });
        strict_1.default.equal(result.status, 0, result.stderr);
        strict_1.default.deepEqual(JSON.parse(result.stdout), {
            source: 'diff',
            head,
            mergeBase: fork,
            names: ['edited', 'added'],
            added: ['added'],
            changed: ['edited'],
            count: 2,
        });
        strict_1.default.equal((0, node_fs_1.readFileSync)(output, 'utf8'), 'names=["edited","added"]\nnames_a=["edited"]\nnames_b=["added"]\ncount=2\n');
        const written = (0, node_fs_1.readFileSync)(summary, 'utf8');
        strict_1.default.ok(written.includes('- `edited` (changed)'), written);
        strict_1.default.ok(written.includes('- `added` (added)'), written);
        // Nothing added or changed selects nothing, says so, and warns on GitHub.
        const empty = (0, node_path_1.join)(sandbox.root, 'empty-output');
        const none = runScript(['select', '--base', head, '--head', head, '--output', empty], { cwd: sandbox.root, githubActions: true });
        strict_1.default.equal(none.status, 0, none.stderr);
        strict_1.default.equal((0, node_fs_1.readFileSync)(empty, 'utf8'), 'names=[]\nnames_a=[]\nnames_b=[]\ncount=0\n');
        strict_1.default.match(none.stdout, /^::warning title=expected-red selection::run-controls selected no control/mu);
    }
    finally {
        sandbox.remove();
    }
});
(0, node_test_1.default)('the select summary and the empty-selection notice name a dispatch as well as the body', () => {
    const source = (0, node_fs_1.readFileSync)(script, 'utf8');
    for (const sentence of [
        "Named by the \\`controls:\\` line of the pull request body (or the dispatch's controls input), at",
        'or dispatch again with `-f controls="<name> <name>"`',
        "in the pull request body or the dispatch\\'s controls input.",
        'the controls text (pull request body or dispatch input) has',
    ]) {
        strict_1.default.ok(source.includes(sentence), sentence);
    }
    // The summary a dispatch sees, run for real on a scratch repository.
    const sandbox = createSandbox();
    try {
        const head = sandbox.commit('head', {
            'test/evidence/alpha.expected-red.json': manifest([
                { name: 'kept', original: 'a', replacement: 'b' },
            ]),
        });
        const summary = (0, node_path_1.join)(sandbox.root, 'dispatch-summary');
        const named = runScript(['select', '--head', head, '--summary', summary], {
            body: 'controls: kept',
            cwd: sandbox.root,
        });
        strict_1.default.equal(named.status, 0, named.stderr);
        strict_1.default.match((0, node_fs_1.readFileSync)(summary, 'utf8'), /Named by the `controls:` line of the pull request body \(or the dispatch's controls input\)/u);
    }
    finally {
        sandbox.remove();
    }
});
(0, node_test_1.default)('a controls: line in the body runs exactly the entries it names', () => {
    const sandbox = createSandbox();
    try {
        const head = sandbox.commit('head', {
            'test/evidence/alpha.expected-red.json': manifest([
                { name: 'kept', original: 'a', replacement: 'b' },
                { name: 'other', original: 'a', replacement: 'b' },
            ]),
        });
        const select = (body) => runScript(['select', '--head', head], { body, cwd: sandbox.root });
        // A body edited in GitHub's web editor arrives with CRLF line endings.
        const named = select('Why this pull request exists.\r\ncontrols: `other`, kept other\r\nMore prose.\r\n');
        strict_1.default.equal(named.status, 0, named.stderr);
        strict_1.default.deepEqual(JSON.parse(named.stdout), {
            source: 'override',
            head,
            mergeBase: null,
            names: ['other', 'kept'],
            added: [],
            changed: [],
            count: 2,
        });
        for (const [body, refusal] of [
            [
                'controls: kept missing',
                /names missing, which no test\/evidence manifest declares/u,
            ],
            ['controls: kept\ncontrols: other', /has 2 "controls:" lines/u],
            ['controls:   ', /names no control/u],
            ['controls: Kept!', /holds "Kept!", which is not an entry name/u],
        ]) {
            const refused = select(body);
            strict_1.default.equal(refused.status, 2, body);
            strict_1.default.match(refused.stderr, refusal);
            strict_1.default.equal(refused.stdout, '', 'a refused selection selects nothing');
        }
        // Prose that merely mentions controls is not an override.
        const prose = runScript(['select', '--base', head, '--head', head], {
            body: 'Controls: three new reds.\nThe controls: are listed below.',
            cwd: sandbox.root,
        });
        strict_1.default.equal(prose.status, 0, prose.stderr);
        strict_1.default.equal(JSON.parse(prose.stdout).source, 'diff');
    }
    finally {
        sandbox.remove();
    }
});
(0, node_test_1.default)('a control counts only when the log shows its red and its restored green', () => {
    const sandbox = createSandbox();
    try {
        const logPath = (0, node_path_1.join)(sandbox.root, 'control.log');
        const summary = (0, node_path_1.join)(sandbox.root, 'step-summary');
        const outcome = (status, log) => {
            if (log === undefined)
                (0, node_fs_1.rmSync)(logPath, { force: true });
            else
                (0, node_fs_1.writeFileSync)(logPath, log);
            return runScript([
                'outcome',
                '--name',
                'edited',
                '--status',
                status,
                '--log',
                logPath,
                '--sha',
                '0123456789abcdef0123456789abcdef01234567',
                '--summary',
                summary,
            ], { githubActions: true });
        };
        const reproduced = [
            'EXPECTED_RED_RESTORED edited 3 passing',
            'MUTATION_RED edited 1 killed',
            'expected-red: OK (1 expected red(s) reproduced and restored)',
            '',
        ].join('\n');
        const passed = outcome('0', reproduced);
        strict_1.default.equal(passed.status, 0, passed.stderr);
        const line = '`edited` at 0123456789ab: killed with the declared reason (1 declared kill(s) failed as declared) and restored green (3 passing).';
        strict_1.default.equal(passed.stdout, `${line}\n::notice title=expected-red edited::${line}\n`);
        strict_1.default.equal((0, node_fs_1.readFileSync)(summary, 'utf8'), `${line}\n`);
        // CODE-SCAN-CLEAN-1: markers are read line by line as text, so a log
        // written with CRLF line ends counts the same.
        const crlf = outcome('0', reproduced.replaceAll('\n', '\r\n'));
        strict_1.default.equal(crlf.status, 0, crlf.stderr);
        strict_1.default.equal(crlf.stdout, `${line}\n::notice title=expected-red edited::${line}\n`);
        const refusals = [
            // An exit code is not evidence.
            [
                '0',
                reproduced.replace('MUTATION_RED edited', 'MUTATION_RED other'),
                /exited 0 without printing/u,
            ],
            [
                '0',
                reproduced.replace(/^EXPECTED_RED_RESTORED.*\n/mu, ''),
                /exited 0 without printing/u,
            ],
            [
                '0',
                reproduced.replace(/^expected-red: OK.*\n/mu, ''),
                /exited 0 without printing/u,
            ],
            ['0', '', /exited 0 without printing/u],
            // A marker must be the whole line, with a count of digits only.
            [
                '0',
                reproduced.replace('edited 1 killed', 'edited 1x killed'),
                /exited 0 without printing/u,
            ],
            [
                '0',
                reproduced.replace('MUTATION_RED edited', 'not MUTATION_RED edited'),
                /exited 0 without printing/u,
            ],
            [
                '0',
                reproduced.replace('edited 3 passing', 'edited  passing'),
                /exited 0 without printing/u,
            ],
            // A red the runner refused is reported as its first line.
            [
                '1',
                'expected-red: FAIL\n\n  edited: SURVIVOR — the mutation stayed green\n',
                /FAILED \(exit 1\) — edited: SURVIVOR — the mutation stayed green$/mu,
            ],
            [
                '1',
                'expected-red: FAIL\n\n  EXPECTED_RED_VICTIM_ABSENT\n    at test/evidence/alpha.expected-red.json#edited\n    original is not present\n',
                /— EXPECTED_RED_VICTIM_ABSENT at test\/evidence\/alpha\.expected-red\.json#edited original is not present$/mu,
            ],
            [
                '2',
                'expected-red: unknown entr(ies): edited\n',
                /FAILED \(exit 2\) — expected-red: unknown entr\(ies\): edited$/mu,
            ],
            // The control step timed out, so it left no status and maybe no log.
            [
                'none',
                undefined,
                /FAILED \(exit none\) — the control step did not finish/u,
            ],
        ];
        for (const [status, log, refusal] of refusals) {
            const failed = outcome(status, log);
            strict_1.default.equal(failed.status, 1, `${status}: ${String(log)}`);
            strict_1.default.match(failed.stdout, refusal);
            strict_1.default.match(failed.stdout, /^::error title=expected-red edited::/mu);
        }
        // An annotation cannot be cut short by the text it carries.
        const escaped = outcome('1', 'expected-red: FAIL\n\n  edited: 100% wrong\n');
        strict_1.default.match(escaped.stdout, /^::error title=expected-red edited::.*100%25 wrong$/mu);
    }
    finally {
        sandbox.remove();
    }
});
(0, node_test_1.default)('both workflows run the controls in two equal matrices and count them', () => {
    for (const path of [workflowPath, '.github/workflows/main-evidence.yml']) {
        const workflow = (0, node_fs_1.readFileSync)(path, 'utf8');
        const body = (id) => {
            const job = workflowJob(workflow, id);
            return job.slice(job.indexOf('\n')).split('\n\n')[0]?.trimEnd();
        };
        strict_1.default.equal(body('control-b'), body('control')?.replaceAll('names_a', 'names_b'), `${path}: the two matrices run different steps`);
        for (const [id, part] of [
            ['control', 'a'],
            ['control-b', 'b'],
        ]) {
            const job = workflowJob(workflow, id);
            strict_1.default.match(job, /^ {6}fail-fast: false\n {6}max-parallel: 8$/mu);
            strict_1.default.match(job, /^ {4}timeout-minutes: 45$/mu);
            strict_1.default.match(job, /^ {4}outputs:\n {6}total: \$\{\{ strategy\.job-total \}\}$/mu);
            strict_1.default.ok(job.includes(`        control: \${{ fromJSON(needs.select-controls.outputs.names_${part}) }}\n`));
            strict_1.default.ok(job.includes(`    if: needs.select-controls.outputs.names_${part} != '[]'\n`));
        }
        const complete = workflowJob(workflow, 'controls-complete');
        strict_1.default.match(complete, /^ {4}needs: \[select-controls, control, control-b\]$/mu);
        // It runs after a red matrix too: a count that is short is said then.
        strict_1.default.match(complete, /^ {4}if: \$\{\{ !cancelled\(\) && needs\.select-controls\.result == 'success' && needs\.select-controls\.outputs\.count != '0' \}\}$/mu);
        for (const line of [
            'NAMES: ${{ needs.select-controls.outputs.names }}',
            'NAMES_A: ${{ needs.select-controls.outputs.names_a }}',
            'NAMES_B: ${{ needs.select-controls.outputs.names_b }}',
            'RESULT_A: ${{ needs.control.result }}',
            'RESULT_B: ${{ needs.control-b.result }}',
            'TOTAL_A: ${{ needs.control.outputs.total }}',
            'TOTAL_B: ${{ needs.control-b.outputs.total }}',
            'run: node scripts/expected-red-on-demand.mjs tally --summary "$GITHUB_STEP_SUMMARY"',
        ])
            strict_1.default.ok(complete.includes(line), `${path}: ${line}`);
        const select = workflowJob(workflow, 'select-controls');
        for (const name of ['names', 'names_a', 'names_b', 'count'])
            strict_1.default.ok(select.includes(`      ${name}: \${{ steps.select.outputs.${name} }}\n`));
    }
});
(0, node_test_1.default)('up to 512 controls are dealt to two matrices of at most 256, each once; 513 are refused', () => {
    const sandbox = createSandbox();
    try {
        const names = Array.from({ length: 513 }, (_, index) => `control-${String(index + 1)}`);
        const head = sandbox.commit('head', {
            'test/evidence/alpha.expected-red.json': manifest(names.map((name) => ({ name, original: 'a', replacement: 'b' }))),
        });
        const select = (count) => {
            const output = (0, node_path_1.join)(sandbox.root, `github-output-${String(count)}`);
            const result = runScript(['select', '--head', head, '--output', output], {
                body: `controls: ${names.slice(0, count).join(' ')}`,
                cwd: sandbox.root,
            });
            if (result.status !== 0)
                return { ...result, lists: undefined };
            const lines = Object.fromEntries((0, node_fs_1.readFileSync)(output, 'utf8')
                .trimEnd()
                .split('\n')
                .map((line) => line.split('=')));
            return {
                ...result,
                lists: ['names', 'names_a', 'names_b'].map((key) => JSON.parse(lines[key] ?? '')),
            };
        };
        for (const count of [1, 2, 256, 257, 512]) {
            const { lists, stderr } = select(count);
            strict_1.default.ok(lists, stderr);
            const [all = [], a = [], b = []] = lists;
            strict_1.default.equal(all.length, count);
            strict_1.default.ok(a.length <= 256 && b.length <= 256, String(count));
            strict_1.default.deepEqual([...a, ...b].sort(), [...all].sort());
        }
        const refused = select(513);
        strict_1.default.equal(refused.status, 2);
        strict_1.default.match(refused.stderr, /513 controls selected; GitHub runs at most 256/u);
    }
    finally {
        sandbox.remove();
    }
});
(0, node_test_1.default)('the tally is green only when the controls run are the ones selected', () => {
    const green = {
        NAMES: '["x","y","z"]',
        NAMES_A: '["x","z"]',
        NAMES_B: '["y"]',
        RESULT_A: 'success',
        RESULT_B: 'success',
        TOTAL_A: '2',
        TOTAL_B: '1',
    };
    const tally = (change) => (0, node_child_process_1.spawnSync)(process.execPath, [script, 'tally'], {
        encoding: 'utf8',
        env: { ...process.env, GITHUB_ACTIONS: '', ...green, ...change },
    });
    const passed = tally({});
    strict_1.default.equal(passed.status, 0, passed.stderr);
    strict_1.default.equal(passed.stdout, 'All 3 selected controls ran and succeeded (2 + 1).\n');
    // One control leaves the second matrix empty: GitHub skips it.
    const one = {
        NAMES: '["x"]',
        NAMES_A: '["x"]',
        NAMES_B: '[]',
        TOTAL_A: '1',
        TOTAL_B: '',
        RESULT_B: 'skipped',
    };
    strict_1.default.equal(tally(one).status, 0);
    for (const [why, change, said] of [
        [
            'a job is missing',
            { TOTAL_A: '1' },
            /2 ran of 3 selected; matrix A ran 1/u,
        ],
        ['no job was made', { TOTAL_B: '' }, /matrix B ran 0 job/u],
        ['a control was red', { RESULT_A: 'failure' }, /matrix A was failure/u],
        [
            'a control was stopped',
            { RESULT_B: 'cancelled' },
            /matrix B was cancelled/u,
        ],
        [
            'a matrix was left out',
            { RESULT_B: 'skipped', TOTAL_B: '' },
            /matrix B was skipped/u,
        ],
        [
            'a name is in no matrix',
            { NAMES_B: '[]', TOTAL_B: '', RESULT_B: 'skipped' },
            /hold 2 names/u,
        ],
        [
            'a name runs twice',
            { NAMES_B: '["x"]' },
            /not each of the 3 selected once/u,
        ],
    ]) {
        const refused = tally(change);
        strict_1.default.equal(refused.status, 1, why);
        strict_1.default.match(refused.stdout, said, why);
    }
    strict_1.default.equal(tally({ NAMES_A: '' }).status, 2, 'a missing list is refused');
});
function labelGate(label) {
    return [
        '    if: >-',
        `      (github.event.action == 'labeled' && github.event.label.name == '${label}') ||`,
        `      (github.event.action != 'labeled' && contains(github.event.pull_request.labels.*.name, '${label}'))`,
    ].join('\n');
}
function jobNames(workflow) {
    const lines = workflow.split('\n');
    const start = lines.indexOf('jobs:');
    strict_1.default.notEqual(start, -1, `${workflowPath} declares no jobs`);
    return lines
        .slice(start + 1)
        .map((line) => /^ {2}([a-z][\w-]*):$/u.exec(line)?.[1])
        .filter((name) => name !== undefined);
}
function workflowJob(workflow, job) {
    const lines = workflow.split('\n');
    const start = lines.indexOf(`  ${job}:`);
    strict_1.default.notEqual(start, -1, `${workflowPath} has no ${job} job`);
    const end = lines.findIndex((line, index) => index > start && /^ {0,2}\S/u.test(line));
    return lines.slice(start, end === -1 ? undefined : end).join('\n');
}
function manifest(entries) {
    return `${JSON.stringify({ version: 1, packet: 'fixture', entries }, undefined, 2)}\n`;
}
function createSandbox() {
    const root = (0, node_fs_1.mkdtempSync)((0, node_path_1.join)((0, node_os_1.tmpdir)(), 'north-star-evidence-on-demand-'));
    const git = (...argv) => (0, node_child_process_1.execFileSync)('git', [
        '-C',
        root,
        '-c',
        'user.email=lane@example.invalid',
        '-c',
        'user.name=lane',
        '-c',
        'commit.gpgsign=false',
        ...argv,
    ], { encoding: 'utf8', stdio: 'pipe' });
    git('init', '-q', '-b', 'main');
    return {
        root,
        git,
        commit(message, files) {
            for (const [path, content] of Object.entries(files)) {
                const absolute = (0, node_path_1.join)(root, path);
                if (content === null) {
                    git('rm', '-q', '--', path);
                    continue;
                }
                (0, node_fs_1.mkdirSync)((0, node_path_1.dirname)(absolute), { recursive: true });
                (0, node_fs_1.writeFileSync)(absolute, content);
                git('add', '--', path);
            }
            git('commit', '-q', '--allow-empty', '-m', message);
            return git('rev-parse', 'HEAD').trim();
        },
        remove() {
            (0, node_fs_1.rmSync)(root, { force: true, recursive: true });
        },
    };
}
function runScript(argv, options = {}) {
    // CI itself runs with GITHUB_ACTIONS set; the script must see only what
    // each case sets.
    const environment = { ...process.env };
    delete environment.PR_BODY;
    delete environment.GITHUB_ACTIONS;
    if (options.body !== undefined)
        environment.PR_BODY = options.body;
    if (options.githubActions === true)
        environment.GITHUB_ACTIONS = 'true';
    const result = (0, node_child_process_1.spawnSync)(process.execPath, [script, ...argv], {
        cwd: options.cwd ?? process.cwd(),
        encoding: 'utf8',
        env: environment,
    });
    return {
        status: result.status,
        stderr: result.stderr,
        stdout: result.stdout,
    };
}
