import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test, { type TestContext } from 'node:test';

const branch = 'tooling/EXAMPLE';
const record = 'docs/execution/packets/EXAMPLE.md';
const manifest = 'test/evidence/EXAMPLE.expected-red.json';
const rungDirectory = 'packages/canonical-model/src';
const rung = `${rungDirectory}/packet-reader.ts`;
const repository = 'rainerp-com/2rain-greenfield';
const runUrl = `https://github.com/${repository}/actions/runs`;
const declaration = 'export const PACKET_FEATURE_READER = 61;';
const moved = declaration.replace('61', '62');
const migration = "SELECT '0002_packet';\n";
const classified = 'test/architecture/expected-red-live-target.test.ts';
const tenantManifest = 'test/architecture/tenant-completeness.manifest.json';
const snapshots = [
  'db/schema.snapshot.json',
  'test/postgres/fresh-tenant-full-replay-schema.snapshot.json',
];

const fakeGh = `#!/usr/bin/env bash
set -eu
case "$1 $2" in
  'repo view') echo ${repository} ;;
  'pr list') echo 165 ;;
  'pr view')
    printf '${branch}\\t%s\\n' "$(git --git-dir="$BOT_ORIGIN" rev-parse refs/heads/${branch})" ;;
  'workflow run')
    ref=$5
    sha=$(git --git-dir="$BOT_ORIGIN" rev-parse "refs/heads/$ref")
    id=$(( $(wc -l < "$BOT_STATE/dispatches") + 1 ))
    conclusion=success
    if [[ $3 == evidence.yml ]]; then
      [[ $ref == main && $7 == mode=snapshots &&
         $9 == "ref=$(git --git-dir="$BOT_ORIGIN" rev-parse refs/heads/${branch})" ]]
      title=Snapshots
    else
      [[ $3 == ci.yml && $ref == ${branch} && $7 == tier=full && $9 == "expected_head=$sha" ]]
      title="CI full · $sha"
      if [[ $id == 3 && $BOT_RED_FINAL == yes ]]; then conclusion=failure; fi
    fi
    printf '%s %s %s\\n' "$id" "$3" "$9" >> "$BOT_STATE/dispatches"
    printf 'completed\\t%s\\t.github/workflows/%s\\tworkflow_dispatch\\t%s\\t%s\\t%s\\n' \
      "$conclusion" "$3" "$ref" "$sha" "$title" > "$BOT_STATE/$id"
    echo "${runUrl}/$id" ;;
  'api repos/'*)
    case $2 in
      */jobs) echo success ;;
      *) cat "$BOT_STATE/${'$'}{2##*/}" ;;
    esac ;;
  'run download')
    [[ $3 == 1 && $7 == "schema-snapshots-$(git --git-dir="$BOT_ORIGIN" rev-parse refs/heads/${branch})" ]]
    mkdir -p "$9/db" "$9/test/postgres"
    for path in ${snapshots.join(' ')}; do echo '{"fresh":true}' > "$9/$path"; done ;;
  *) exit 2 ;;
esac
`;

function fixture(
  t: TestContext,
  options: {
    original?: string;
    replacement?: string;
    extraRungText?: string;
    conflict?: boolean;
    counters?: {
      packet: number;
      main: number;
      packetComment?: string;
    };
    invalidPath?: boolean;
    redFinal?: boolean;
  } = {},
) {
  const scratch = mkdtempSync(join(tmpdir(), 'packet-remerge-'));
  t.after(() => rmSync(scratch, { recursive: true, force: true }));
  const tooling = join(scratch, 'tooling');
  const origin = join(scratch, 'origin.git');
  const caller = join(scratch, 'caller');
  const worktrees = join(scratch, 'worktrees');
  const probe = join(scratch, 'ran-untrusted-code');
  const bin = join(scratch, 'bin');
  mkdirSync(worktrees);
  mkdirSync(bin);
  const git = (cwd: string, ...args: string[]) =>
    execFileSync('git', ['-C', cwd, ...args], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trimEnd();
  const write = (path: string, body: string, mode?: number) => {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, body, { mode });
  };
  const put = (path: string, body: string, mode?: number) =>
    write(join(tooling, path), body, mode);
  const putCounters = (
    count: number,
    comment = 'base explanation',
    mainEntries = ['main placeholder'],
    packetEntries = ['packet placeholder'],
  ) => {
    put(classified, `// ${comment}\nconst CLASSIFIED = ${count};\n`);
    const tables = [
      ...mainEntries,
      'common 1',
      'common 2',
      'common 3',
      ...packetEntries,
    ];
    put(
      tenantManifest,
      JSON.stringify({ expectedTableCount: tables.length, tables }, null, 2) +
        '\n',
    );
  };
  const counters = options.counters;
  const commit = (message: string) => {
    git(tooling, 'add', '.');
    git(tooling, 'commit', '-qm', message);
    return git(tooling, 'rev-parse', 'HEAD');
  };
  git(scratch, 'init', '-q', '-b', 'main', tooling);
  git(tooling, 'config', 'user.email', 'fixture@example.invalid');
  git(tooling, 'config', 'user.name', 'fixture');
  put(
    'build-mode.json',
    '{"enabled":true,"version":1,"switches":{"mergeTimeRenumbering":true}}',
  );
  put('db/migrations/0001_base.sql', 'SELECT 1;\n');
  const oldRung = `${rungDirectory}/base-reader.ts`;
  put(oldRung, 'export const BOARD_READER = 60;\n');
  put('packages/runtime/src/request-runtime-view.ts', 'export {};\n');
  for (const path of snapshots) put(path, '{}\n');
  put('shared.txt', 'base\n');
  if (counters) putCounters(10);
  commit('base');

  git(tooling, 'checkout', '-qb', branch);
  const control = {
    name: 'packet-rung',
    claim: 'The packet feature reads its declared surface rung.',
    file: rung,
    original: options.original ?? declaration,
    replacement: options.replacement ?? declaration.replace('61', '60'),
    test: { files: ['test/unit/fixture.test.ts'] },
    kills: [
      {
        file: 'test/unit/fixture.test.ts',
        name: 'surface rung recognised',
        expected: 'feature reader missing',
      },
    ],
  };
  const sqlControl = {
    ...control,
    name: 'packet-migration',
    file: 'db/migrations/0002_packet.sql',
    original: migration.trim(),
    replacement: "SELECT 'disabled';",
  };
  put(
    manifest,
    JSON.stringify({
      version: 1,
      packet: 'EXAMPLE',
      entries: [control, sqlControl],
    }),
  );
  const recordBody = `# Example\n\nBranch \`${branch}\`.\n\nCI tier: full ${runUrl}/99/attempts/2\n`;
  put(record, recordBody);
  put(rung, `${declaration}\n${options.extraRungText ?? ''}`);
  put('db/migrations/0002_packet.sql', migration);
  put('test/unit/fixture.test.ts', 'export {};\n');
  put(
    'scripts/renumber-migrations.mjs',
    'import { writeFileSync } from "node:fs"; writeFileSync(process.env.BOT_PROBE, "packet helper");',
  );
  for (const hook of ['post-checkout', 'post-commit', 'pre-push']) {
    put(`callbacks/${hook}`, '#!/bin/sh\necho "hook" >> "$BOT_PROBE"\n', 0o755);
  }
  if (options.conflict) put('shared.txt', 'packet\n');
  if (counters) {
    putCounters(counters.packet, counters.packetComment, undefined, [
      'packet 1',
      'packet 2',
      'packet 3',
    ]);
  }
  if (options.invalidPath) {
    writeFileSync(
      Buffer.concat([Buffer.from(`${tooling}/invalid-`), Buffer.from([0xff])]),
      'invalid filename',
    );
  }
  const packetHead = commit('packet');
  git(tooling, 'checkout', '-q', 'main');
  put(
    `${rungDirectory}/main-reader.ts`,
    'export const MAIN_FEATURE_READER = 61;\n',
  );
  put('db/migrations/0002_main.sql', 'SELECT 2;\n');
  if (options.conflict) put('shared.txt', 'main\n');
  if (counters)
    putCounters(counters.main, undefined, ['main placeholder', 'main table']);
  const mainHead = commit('main advances');

  git(scratch, 'clone', '-q', '--bare', tooling, origin);
  git(tooling, 'remote', 'add', 'origin', origin);
  git(tooling, 'config', 'core.hooksPath', 'callbacks');
  git(scratch, 'clone', '-q', '--branch', branch, origin, caller);
  for (const path of [
    'scripts/remerge-counters.mjs',
    'scripts/remerge-packet.sh',
    'scripts/renumber-migrations.mjs',
    'scripts/renumber-rungs.mjs',
    'scripts/renumber-shared.mjs',
    'scripts/build-mode.mjs',
    'scripts/packet-citation.mjs',
    'test/helpers/expected-red.mjs',
    'test/helpers/expected-red-measure.mjs',
  ]) {
    const installed = join(tooling, path);
    mkdirSync(dirname(installed), { recursive: true });
    copyFileSync(resolve(path), installed);
  }
  const link = join(caller, 'remerge');
  symlinkSync(join(tooling, 'scripts/remerge-packet.sh'), link);
  write(join(bin, 'gh'), fakeGh, 0o755);
  const dispatchLog = join(scratch, 'dispatches');
  writeFileSync(dispatchLog, '');
  const run = (target = branch, ...args: string[]) => {
    const result = spawnSync('bash', [link, target, ...args], {
      cwd: caller,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        NORTH_STAR_BUILD_MODE: '',
        TMPDIR: worktrees,
        BOT_ORIGIN: origin,
        BOT_STATE: scratch,
        BOT_PROBE: probe,
        BOT_RED_FINAL: options.redFinal ? 'yes' : 'no',
      },
    });
    assert.deepEqual(
      readdirSync(worktrees),
      [],
      'removed its temporary worktree',
    );
    assert.equal(
      existsSync(probe),
      false,
      'used installed helpers with hooks disabled',
    );
    return result;
  };
  return {
    run,
    packetHead,
    mainHead,
    control,
    sqlControl,
    recordBody,
    head: () => git(origin, 'rev-parse', branch),
    show: (object: string) => git(origin, 'show', object),
    parents: (ref: string) => git(origin, 'rev-list', '--parents', '-1', ref),
    dispatches: () =>
      readFileSync(dispatchLog, 'utf8').trimEnd().split('\n').filter(Boolean),
  };
}

test('re-merge pushes two parents and snapshots, then tests both fresh packet heads', (t) => {
  const repo = fixture(t);
  const result = repo.run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  const head = repo.head();
  const [citationHead, snapshotHead] = repo.parents(head).split(' ');
  assert.equal(citationHead, head);
  const [, merge] = repo.parents(`${head}^`).split(' ');
  assert.equal(
    repo.parents(merge!),
    `${merge} ${repo.packetHead} ${repo.mainHead}`,
  );
  assert.equal(
    repo.show(`${head}:db/migrations/0003_packet.sql`),
    migration.trimEnd(),
  );
  assert.equal(repo.show(`${head}:${rung}`), moved);
  const controls = JSON.parse(repo.show(`${head}:${manifest}`));
  assert.deepEqual(controls.entries, [
    { ...repo.control, original: moved },
    { ...repo.sqlControl, file: 'db/migrations/0003_packet.sql' },
  ]);
  for (const path of snapshots)
    assert.equal(repo.show(`${head}:${path}`), '{"fresh":true}');
  assert.equal(
    repo.show(`${head}:${record}`),
    repo.recordBody.trimEnd().replace('/99/attempts/2', '/2'),
  );
  assert.deepEqual(repo.dispatches(), [
    `1 evidence.yml ref=${merge}`,
    `2 ci.yml expected_head=${snapshotHead}`,
    `3 ci.yml expected_head=${head}`,
  ]);
  assert.ok(
    result.stdout.endsWith(
      `REQUEUE_READY 165\n${branch} ${head} ${runUrl}/3\n`,
    ),
  );
});

test('re-merge reports conflict paths and preserves the published head', (t) => {
  const repo = fixture(t, { conflict: true });
  const result = repo.run(branch, '--pr', '165');
  assert.equal(result.status, 10, result.stdout + result.stderr);
  assert.match(result.stdout, /^CONFLICT shared\.txt$/mu);
  assert.equal(repo.head(), repo.packetHead);
  assert.deepEqual(repo.dispatches(), []);
});

test('re-merge adds the packet deltas and keeps clean edits in the same file', (t) => {
  const repo = fixture(t, { counters: { packet: 12, main: 13 } });
  const result = repo.run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(
    repo.show(`${repo.head()}:${classified}`),
    '// base explanation\nconst CLASSIFIED = 15;',
  );
  const merged = JSON.parse(repo.show(`${repo.head()}:${tenantManifest}`));
  assert.deepEqual(merged.tables, [
    'main placeholder',
    'main table',
    'common 1',
    'common 2',
    'common 3',
    'packet 1',
    'packet 2',
    'packet 3',
  ]);
  assert.equal(merged.expectedTableCount, merged.tables.length);
  assert.match(result.stdout, /^COUNTER MERGE /mu);
});

test('re-merge subtracts a negative packet counter delta', (t) => {
  const repo = fixture(t, { counters: { packet: 8, main: 13 } });
  const result = repo.run();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(
    repo.show(`${repo.head()}:${classified}`),
    /^const CLASSIFIED = 11;$/mu,
  );
});

test('re-merge refuses a counter hunk with another changed line', (t) => {
  const repo = fixture(t, {
    counters: { packet: 12, main: 13, packetComment: 'changed explanation' },
  });
  const result = repo.run();
  assert.equal(result.status, 10, result.stdout + result.stderr);
  assert.match(
    result.stdout,
    /^CONFLICT .*expected-red-live-target\.test\.ts/mu,
  );
  assert.equal(repo.head(), repo.packetHead);
  assert.deepEqual(repo.dispatches(), []);
});

test('re-merge refuses an unrelated conflict alongside resolvable counters', (t) => {
  const repo = fixture(t, {
    conflict: true,
    counters: { packet: 12, main: 13 },
  });
  const result = repo.run();
  assert.equal(result.status, 10, result.stdout + result.stderr);
  assert.match(result.stdout, /^CONFLICT shared\.txt /mu);
  assert.equal(repo.head(), repo.packetHead);
  assert.deepEqual(repo.dispatches(), []);
});

test('re-merge refuses stale, ambiguous and no-op controls before pushing', (t) => {
  for (const [options, code] of [
    [{ original: 'PACKET_FEATURE_READER = 61' }, 'EXPECTED_RED_VICTIM_ABSENT'],
    [{ extraRungText: `// ${moved}\n` }, 'EXPECTED_RED_VICTIM_AMBIGUOUS'],
    [{ replacement: moved }, 'EXPECTED_RED_NO_MUTATION'],
    [{ replacement: '$&' }, 'EXPECTED_RED_NO_MUTATION'],
  ] as const) {
    const repo = fixture(t, options);
    const result = repo.run();
    assert.equal(result.status, 11, result.stdout + result.stderr);
    assert.ok(result.stderr.includes(code), result.stderr);
    assert.equal(repo.head(), repo.packetHead);
    assert.deepEqual(repo.dispatches(), []);
  }
});

test('re-merge rejects main and invalid UTF-8 paths before pushing', (t) => {
  const repo = fixture(t, { invalidPath: true });
  const main = repo.run('main');
  assert.equal(main.status, 1, main.stderr);
  assert.match(main.stderr, /Invalid packet branch: main/u);
  const packet = repo.run();
  assert.equal(packet.status, 11, packet.stderr);
  assert.match(packet.stderr, /invalid UTF-8 path/u);
  assert.equal(repo.head(), repo.packetHead);
  assert.deepEqual(repo.dispatches(), []);
});

test('re-merge only reports readiness after the record head passes full', (t) => {
  const repo = fixture(t, { redFinal: true });
  const result = repo.run();
  assert.equal(result.status, 1, result.stdout + result.stderr);
  assert.match(result.stdout, /FULL .*\/3 failure/u);
  assert.doesNotMatch(result.stdout, /REQUEUE_READY/u);
  assert.equal(
    repo.dispatches().at(-1),
    `3 ci.yml expected_head=${repo.head()}`,
  );
});
