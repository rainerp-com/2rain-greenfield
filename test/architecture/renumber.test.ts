// BUILD-MODE-2: the merge-time renumber scripts, on fixture git trees.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';

import { planMigrationRenumber } from '../../scripts/renumber-migrations.mjs';
import {
  familyOf,
  FAMILY_EXCEPTIONS,
  planRungRenumber,
  RUNG_DIRECTORY,
  RUNTIME_FILE,
} from '../../scripts/renumber-rungs.mjs';

const ON = JSON.stringify({
  enabled: true,
  switches: { mergeTimeRenumbering: true },
  version: 1,
});
const MIGRATIONS = resolve('scripts/renumber-migrations.mjs');
const RUNGS = resolve('scripts/renumber-rungs.mjs');

function tree(
  t: { after: (fn: () => void) => void },
  files: Record<string, string>,
) {
  const root = mkdtempSync(join(tmpdir(), 'renumber-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const run = (...args: string[]) => {
    const result = spawnSync('git', ['-C', root, ...args], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const write = (entries: Record<string, string | null>) => {
    for (const [path, body] of Object.entries(entries)) {
      const full = join(root, path);
      if (body === null) rmSync(full, { force: true });
      else {
        mkdirSync(dirname(full), { recursive: true });
        writeFileSync(full, body);
      }
    }
  };
  run('init', '-q', '-b', 'main');
  run('config', 'user.email', 'fixture@example.invalid');
  run('config', 'user.name', 'fixture');
  write({ 'build-mode.json': ON, ...files });
  run('add', '.');
  run('commit', '-qm', 'base');
  const commit = (message: string) => {
    run('add', '-A');
    run('commit', '-qm', message);
    return run('rev-parse', 'HEAD');
  };
  const read = (path: string) => readFileSync(join(root, path), 'utf8');
  const cli = (script: string, ...args: string[]) =>
    spawnSync(process.execPath, [script, '--base', 'main', ...args], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, NORTH_STAR_BUILD_MODE: '' },
    });
  return { cli, commit, read, root, run, write };
}

const sql = (body: string) => `CREATE TABLE ${body} (id int);\n`;

/** main gained 0003_main_side while the packet carried 0003_packet + 0004_packet_two. */
function migrationCollision(t: { after: (fn: () => void) => void }) {
  const fixture = tree(t, {
    [RUNTIME_FILE]: '// No legacy surface maximum.\n',
    [`${RUNG_DIRECTORY}/registry.ts`]: 'export {};\n',
    'db/migrations/0001_a.sql': sql('a'),
    'db/migrations/0002_b.sql': sql('b'),
  });
  fixture.run('checkout', '-qb', 'packet');
  fixture.write({
    'db/migrations/0003_packet.sql': sql('p'),
    'db/migrations/0004_packet_two.sql': sql('q'),
    'test/evidence/P.expected-red.json': JSON.stringify({
      entries: [{ file: 'db/migrations/0003_packet.sql' }],
    }),
    'test/architecture/census.test.ts':
      "const census = { 'db/migrations/0003_packet.sql': 1, 'db/migrations/0004_packet_two.sql': 2 };\n// see migration 0003 for the trigger\n// hash 3f0003ab is not a migration\n",
  });
  fixture.commit('packet');
  fixture.run('checkout', '-q', 'main');
  fixture.write({
    'db/migrations/0003_main_side.sql': sql('m'),
    'docs/ledger.md': 'landed 0003_main_side\n',
  });
  fixture.commit('main moved');
  fixture.run('checkout', '-q', 'packet');
  fixture.run('merge', '-q', '--no-edit', 'main');
  return fixture;
}

test('BUILD-MODE-2 migrations: a collision is renamed after main and every exact reference follows', (t) => {
  const fixture = migrationCollision(t);
  const check = fixture.cli(MIGRATIONS, '--check');
  assert.equal(check.status, 1, check.stderr);
  assert.match(
    check.stdout,
    /owed: db\/migrations\/0003_packet\.sql -> 0004_packet\.sql/u,
  );
  assert.equal(fixture.run('status', '--porcelain'), '', '--check wrote');

  const result = fixture.cli(MIGRATIONS);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(readdirSync(join(fixture.root, 'db/migrations')).sort(), [
    '0001_a.sql',
    '0002_b.sql',
    '0003_main_side.sql',
    '0004_packet.sql',
    '0005_packet_two.sql',
  ]);
  assert.match(
    fixture.read('test/evidence/P.expected-red.json'),
    /db\/migrations\/0004_packet\.sql/u,
  );
  const census = fixture.read('test/architecture/census.test.ts');
  assert.match(census, /'db\/migrations\/0004_packet\.sql': 1/u);
  assert.match(census, /'db\/migrations\/0005_packet_two\.sql': 2/u);
  // Main's own names are never touched.
  assert.equal(fixture.read('docs/ledger.md'), 'landed 0003_main_side\n');
  // A bare number is listed, not rewritten; a hex digest is not a number.
  assert.match(census, /see migration 0003 for/u);
  assert.match(
    result.stdout,
    /check by hand: test\/architecture\/census\.test\.ts:2/u,
  );
  assert.doesNotMatch(result.stdout, /census\.test\.ts:3/u);
  assert.match(result.stdout, /regenerate db\/schema\.snapshot\.json/u);

  // Idempotent.
  const again = fixture.cli(MIGRATIONS, '--check');
  assert.equal(again.status, 0, again.stderr);
  assert.match(again.stdout, /already follow main; nothing to rename/u);
});

test('BUILD-MODE-2 migrations: refuses to rename, edit or drop a migration that reached main', (t) => {
  const fixture = migrationCollision(t);
  for (const [entries, reason] of [
    [
      { 'db/migrations/0002_b.sql': sql('edited') },
      /differs from main: .*append-only/u,
    ],
    [
      {
        'db/migrations/0002_b.sql': null,
        'db/migrations/0002_renamed.sql': sql('b'),
      },
      /0002_b\.sql is on main but not in this tree/u,
    ],
    [
      { 'db/migrations/0006_main_side.sql': sql('dup') },
      /reuses the description/u,
    ],
  ] as const) {
    fixture.run('reset', '-q', '--hard');
    fixture.run('clean', '-qfd');
    fixture.write(entries);
    const before = fixture.run('status', '--porcelain');
    const result = fixture.cli(MIGRATIONS);
    assert.equal(
      result.status,
      3,
      `a change to a migration on main was not refused (${String(reason)}): ${result.stdout}`,
    );
    assert.match(result.stderr, reason);
    assert.equal(
      fixture.run('status', '--porcelain'),
      before,
      'a refusal wrote',
    );
  }
  // A packet that has not merged main yet is told to merge first.
  fixture.run('reset', '-q', '--hard', 'HEAD^1');
  assert.throws(
    () => planMigrationRenumber({ base: 'main', root: fixture.root }),
    /0003_main_side\.sql is on main but not in this tree: merge main first/u,
  );
});

const rungFile = (body: string) => `${body}\n`;
const runtime = (surface: number) =>
  `export const T = {\n  [REQUEST_RUNTIME_PROJECTION_FAMILIES.surface]: {\n    capabilityId: 'x',\n    // ${String(surface)} reads the last thing.\n    maximumSupportedVersion: ${String(surface)},\n  },\n};\n`;

/** main claimed surface 61 and operation 12 while the packet claimed the same. */
function rungCollision(
  t: { after: (fn: () => void) => void },
  packetRaisesRuntime = true,
) {
  const fixture = tree(t, {
    [`${RUNG_DIRECTORY}/billing.ts`]: rungFile(
      'export const BILLING_READER = 30;\nexport const OLD_OPERATION_READER = 11;\nexport const BOOKING_FULFILMENT_READER = 6;\nexport const SOME_QUERY_READER = 7;',
    ),
    [`${RUNG_DIRECTORY}/surface.ts`]: rungFile(
      'export const BOARD_READER = 60;',
    ),
    [RUNTIME_FILE]: runtime(60),
  });
  fixture.run('checkout', '-qb', 'packet');
  fixture.write({
    [`${RUNG_DIRECTORY}/packet.ts`]: rungFile(
      '/** Rung 61 reads the packet feature. */\nexport const PACKET_FEATURE_READER = 61;\nexport const PACKET_ALIAS_READER = 61;\nexport const PACKET_OPERATION_READER = 12;\nexport const PACKET_REUSE_READER = BOARD_READER;',
    ),
    ...(packetRaisesRuntime ? { [RUNTIME_FILE]: runtime(61) } : {}),
    'test/evidence/PACKET.expected-red.json': JSON.stringify({
      entries: [{ original: 'export const PACKET_FEATURE_READER = 61;' }],
    }),
  });
  fixture.commit('packet');
  fixture.run('checkout', '-q', 'main');
  fixture.write({
    [`${RUNG_DIRECTORY}/main.ts`]: rungFile(
      'export const MAIN_FEATURE_READER = 61;\nexport const MAIN_OPERATION_READER = 12;',
    ),
    [RUNTIME_FILE]: runtime(61),
  });
  fixture.commit('main moved');
  fixture.run('checkout', '-q', 'packet');
  fixture.run('merge', '-q', '--no-edit', 'main');
  return fixture;
}

test('BUILD-MODE-2 rungs: a collision moves after main, per family, sharing kept, the runtime maximum follows', (t) => {
  const fixture = rungCollision(t);
  const check = fixture.cli(RUNGS, '--check');
  assert.equal(check.status, 1, check.stderr);
  assert.equal(fixture.run('status', '--porcelain'), '', '--check wrote');

  const result = fixture.cli(RUNGS);
  assert.equal(result.status, 0, result.stderr);
  const packet = fixture.read(`${RUNG_DIRECTORY}/packet.ts`);
  assert.match(packet, /PACKET_FEATURE_READER = 62;/u);
  assert.match(packet, /PACKET_ALIAS_READER = 62;/u);
  assert.match(packet, /PACKET_OPERATION_READER = 13;/u);
  assert.match(packet, /PACKET_REUSE_READER = BOARD_READER;/u);
  assert.match(
    fixture.read(`${RUNG_DIRECTORY}/main.ts`),
    /MAIN_FEATURE_READER = 61;/u,
  );
  assert.match(
    fixture.read('test/evidence/PACKET.expected-red.json'),
    /PACKET_FEATURE_READER = 62;/u,
  );
  assert.match(fixture.read(RUNTIME_FILE), /maximumSupportedVersion: 62,/u);
  assert.match(
    result.stdout,
    /check by hand: .*packet\.ts:1 may name an old rung/u,
  );
  assert.match(result.stdout, /runtime's operation maximum/u);

  const again = fixture.cli(RUNGS, '--check');
  assert.equal(again.status, 0, again.stderr);
});

test('BUILD-MODE-2 rungs: the runtime maximum never rises for a rung the packet did not claim to read', (t) => {
  const fixture = rungCollision(t, false);
  const result = fixture.cli(RUNGS);
  assert.equal(result.status, 0, result.stderr);
  assert.match(
    fixture.read(`${RUNG_DIRECTORY}/packet.ts`),
    /PACKET_FEATURE_READER = 62;/u,
  );
  assert.match(
    fixture.read(RUNTIME_FILE),
    /maximumSupportedVersion: 61,/u,
    'the runtime surface maximum rose for a rung the packet did not claim to read',
  );
  assert.match(
    result.stdout,
    /check by hand: the runtime's surface maximum is 61/u,
  );
});

test('BUILD-MODE-2 rungs: refuses a renumbered base rung, a removed one and a name without its family', (t) => {
  const fixture = rungCollision(t);
  for (const [entries, reason] of [
    [
      {
        [`${RUNG_DIRECTORY}/surface.ts`]: rungFile(
          'export const BOARD_READER = 59;',
        ),
      },
      /BOARD_READER is 60 on main and 59 here/u,
    ],
    [
      { [`${RUNG_DIRECTORY}/surface.ts`]: rungFile('// gone') },
      /BOARD_READER .* is on main but not in this tree/u,
    ],
    [
      {
        [`${RUNG_DIRECTORY}/odd.ts`]: rungFile(
          'export const ODD_FULFILMENT_READER = 12;',
        ),
      },
      /ODD_FULFILMENT_READER = 12 does not name its family/u,
    ],
    [
      {
        [`${RUNG_DIRECTORY}/twice.ts`]: rungFile(
          'export const BOARD_READER = 60;',
        ),
      },
      /BOARD_READER is declared twice/u,
    ],
  ] as const) {
    fixture.run('reset', '-q', '--hard');
    fixture.run('clean', '-qfd');
    fixture.write(entries);
    const before = fixture.run('status', '--porcelain');
    const result = fixture.cli(RUNGS);
    assert.equal(
      result.status,
      3,
      `a change to a rung on main was not refused (${String(reason)}): ${result.stdout}`,
    );
    assert.match(result.stderr, reason);
    assert.equal(
      fixture.run('status', '--porcelain'),
      before,
      'a refusal wrote',
    );
  }
});

test('BUILD-MODE-2 rungs: D1 refuses a rung declaration the scan cannot parse, naming file:line', (t) => {
  for (const form of [
    'export const X_SURFACE_READER = 61; // assigned later',
    'export const X_SURFACE_READER = 61 as const;',
    'export const X_SURFACE_READER: number = 61;',
    'export const X_SURFACE_READER =\n  61;',
    'export const X_SURFACE_READER = 60 + 1;',
  ]) {
    const fixture = rungCollision(t);
    fixture.write({ [`${RUNG_DIRECTORY}/odd.ts`]: rungFile(`\n${form}`) });
    const before = fixture.run('status', '--porcelain');
    const result = fixture.cli(RUNGS);
    assert.equal(result.status, 3, `${form}: ${result.stdout}`);
    assert.match(
      result.stderr,
      /odd\.ts:2 declares a rung the scan cannot parse/u,
    );
    assert.equal(fixture.run('status', '--porcelain'), before);
  }
});

test('BUILD-MODE-2 rungs: residual D1 refuses an integer literal inside a reader/floor structure, and allows named references', (t) => {
  for (const form of [
    'export const X_SURFACE_READER = Object.freeze({\n  feature: 61,\n});',
    'export const X_SURFACE_READER = { feature: 61 } as const;',
    'export const X_SURFACE_READER = [61][0];',
  ]) {
    const fixture = rungCollision(t);
    fixture.write({ [`${RUNG_DIRECTORY}/odd.ts`]: rungFile(`\n${form}`) });
    const before = fixture.run('status', '--porcelain');
    const result = fixture.cli(RUNGS);
    assert.equal(result.status, 3, `${form}: ${result.stdout}`);
    assert.match(result.stderr, /odd\.ts:\d+ puts an integer literal inside/u);
    assert.equal(fixture.run('status', '--porcelain'), before);
  }
  const table = rungCollision(t);
  table.write({
    [`${RUNG_DIRECTORY}/table.ts`]: rungFile(
      'export const T_TRIGGER_READER = Object.freeze({\n  a: BOARD_READER,\n  // rung 61 note\n  b2: PACKET_FEATURE_READER,\n} satisfies Record<string, number>);',
    ),
  });
  assert.equal(table.cli(RUNGS).status, 0);
  const added = rungCollision(t);
  added.write({
    [`${RUNG_DIRECTORY}/table.ts`]: rungFile(
      'export const T_TRIGGER_READER = Object.freeze({\n  a: BOARD_READER,\n  recordArchived: 61,\n});',
    ),
  });
  const result = added.cli(RUNGS);
  assert.equal(result.status, 3);
  assert.match(result.stderr, /table\.ts:3 puts an integer literal/u);
});

test('BUILD-MODE-2 rungs: a tip refusal fires before any file is rewritten', (t) => {
  const fixture = rungCollision(t);
  fixture.run('reset', '-q', '--hard', 'HEAD^1');
  fixture.run('cherry-pick', 'main');
  const before = fixture.run('status', '--porcelain');
  const result = fixture.cli(RUNGS);
  assert.equal(result.status, 3, result.stdout);
  assert.match(result.stderr, /cannot find the merge of main/u);
  assert.equal(fixture.run('status', '--porcelain'), before);
  assert.equal(before, '');
});

test('BUILD-MODE-2 rungs: D2 refuses to raise the maximum over a main rung above its literal', (t) => {
  const fixture = tree(t, {
    [`${RUNG_DIRECTORY}/surface.ts`]: rungFile(
      'export const BOARD_READER = 60;\nexport const STAGED_SURFACE_READER = 61;',
    ),
    [RUNTIME_FILE]: runtime(60),
  });
  fixture.run('checkout', '-qb', 'packet');
  fixture.write({
    [`${RUNG_DIRECTORY}/mine.ts`]: rungFile(
      'export const MINE_SURFACE_READER = 61;',
    ),
    [RUNTIME_FILE]: runtime(61),
  });
  fixture.commit('packet');
  fixture.run('checkout', '-q', 'main');
  fixture.write({ 'docs/x.md': 'x\n' });
  fixture.commit('main moved');
  fixture.run('checkout', '-q', 'packet');
  fixture.run('merge', '-q', '--no-edit', 'main');
  const result = fixture.cli(RUNGS);
  assert.equal(result.status, 3, result.stdout);
  assert.match(
    result.stderr,
    /STAGED_SURFACE_READER = 61 .* above the runtime's surface maximum 60/u,
  );
  assert.match(fixture.read(RUNTIME_FILE), /maximumSupportedVersion: 61,/u);
  assert.match(result.stderr, /or renumber this packet by hand/u);
});

test('BUILD-MODE-2 rungs: D3 a commit after the merge does not make the merged literal the packet claim', (t) => {
  const fixture = rungCollision(t, false);
  // Unclaimed packet; main raised the literal to 61. A fixup commit lands after the merge.
  fixture.write({ 'docs/fixup.md': 'fixup\n' });
  fixture.commit('fixup after the merge');
  const result = fixture.cli(RUNGS);
  assert.equal(result.status, 0, result.stderr);
  assert.match(fixture.read(RUNTIME_FILE), /maximumSupportedVersion: 61,/u);
  assert.doesNotMatch(result.stdout, /the packet tip read/u);
  assert.match(
    result.stdout,
    /check by hand: the runtime's surface maximum is 61/u,
  );
});

test('BUILD-MODE-2 rungs: D3 refuses when the merge of base cannot be found', (t) => {
  const fixture = rungCollision(t);
  fixture.run('reset', '-q', '--hard', 'HEAD^1');
  fixture.run('checkout', '-q', '--', '.');
  // Rebase-like: replay main's commit under the packet as a plain commit.
  fixture.run('cherry-pick', 'main');
  const result = fixture.cli(RUNGS);
  assert.equal(result.status, 3, result.stdout);
  assert.match(result.stderr, /cannot find the merge of main/u);
  const named = fixture.cli(RUNGS, '--branch', 'packet');
  assert.equal(named.status, 0, named.stderr);
});

test('BUILD-MODE-2 strict mode: both scripts refuse before reading or writing, exactly as before', (t) => {
  const fixture = migrationCollision(t);
  const strictTrees: [string, Record<string, string>][] = [
    ['env', { NORTH_STAR_BUILD_MODE: 'off' }],
    ['file', {}],
  ];
  for (const [how, env] of strictTrees) {
    if (how === 'file') {
      fixture.write({
        'build-mode.json': JSON.stringify({
          enabled: true,
          switches: { mergeTimeRenumbering: false },
          version: 1,
        }),
      });
    }
    const before = fixture.run('status', '--porcelain');
    for (const script of [MIGRATIONS, RUNGS]) {
      const result = spawnSync(process.execPath, [script, '--base', 'main'], {
        cwd: fixture.root,
        encoding: 'utf8',
        env: { ...process.env, NORTH_STAR_BUILD_MODE: '', ...env },
      });
      assert.equal(
        result.status,
        2,
        `strict mode (${how}) did not refuse: ${result.stdout}`,
      );
      assert.match(
        result.stderr,
        /strict mode .*renumber by hand\. Nothing was read or written\./u,
      );
    }
    assert.equal(
      fixture.run('status', '--porcelain'),
      before,
      `${how}: strict wrote`,
    );
  }
  // A tree without build-mode.json is strict too.
  fixture.write({ 'build-mode.json': null });
  const missing = spawnSync(process.execPath, [MIGRATIONS, '--base', 'main'], {
    cwd: fixture.root,
    encoding: 'utf8',
    env: { ...process.env, NORTH_STAR_BUILD_MODE: '' },
  });
  assert.equal(missing.status, 2);
  assert.ok(existsSync(join(fixture.root, 'db/migrations/0003_packet.sql')));
});

test('BUILD-MODE-2 rungs: every rung on this tree has a family, and the ladder needs no move', () => {
  const plan = planRungRenumber({ base: 'HEAD', root: resolve('.') });
  assert.deepEqual(plan.moves, []);
  for (const [name, { value }] of plan.ladder.rungs) {
    const family = familyOf(name, value, plan.ladder);
    assert.ok(
      ['agent', 'operation', 'query', 'surface'].includes(family),
      name,
    );
  }
  assert.deepEqual(Object.keys(FAMILY_EXCEPTIONS), [
    'BOOKING_FULFILMENT_READER',
    'OPEN_ITEM_POSTING_READER',
  ]);
  // HOT-FILES-1: the runtime maximum is the registry's, not a literal.
  assert.equal(plan.ladder.literal, undefined);
  assert.match(
    readFileSync('packages/runtime/src/request-runtime-view.ts', 'utf8'),
    /maximumSupportedVersion: SURFACE_READER_MAXIMUM,/u,
  );
});

test('a re-merge replays both parents and the exact migration and control rewrites', (t) => {
  const fixture = migrationCollision(t);
  const tested = fixture.run('rev-parse', 'HEAD^1');
  fixture.run(
    'update-ref',
    'refs/remotes/origin/main',
    fixture.run('rev-parse', 'main'),
  );
  const verify = (head: string) =>
    spawnSync(
      process.execPath,
      [resolve('scripts/check-mechanical-update.mjs'), tested, head],
      { cwd: fixture.root, encoding: 'utf8' },
    );
  assert.equal(fixture.cli(MIGRATIONS).status, 0);
  const renumbered = fixture.commit(
    'renumber the packet and re-point its control',
  );
  const pass = verify(renumbered);
  assert.equal(pass.status, 0, pass.stderr);
  // The bot puts the renumbering in the merge itself.
  const merged = fixture.run(
    'commit-tree',
    `${renumbered}^{tree}`,
    '-p',
    tested,
    '-p',
    'main',
    '-m',
    'merge and renumber',
  );
  assert.equal(verify(merged).status, 0);
  for (const [path, contents] of Object.entries({
    [RUNTIME_FILE]: 'export const changed = true;\n',
    'test/architecture/census.test.ts': '// deleted assertion\n',
    'test/evidence/P.expected-red.json': '{"entries":[]}\n',
  })) {
    fixture.write({ [path]: contents });
    const edit = fixture.commit('unrelated edit');
    assert.equal(verify(edit).status, 1, `must require a new full for ${path}`);
    fixture.run('checkout', '-q', '--detach', renumbered);
  }
  // A conflicting merge with a manual resolution is never mechanical.
  fixture.run('checkout', '-qb', 'next-main', 'main');
  fixture.write({ [RUNTIME_FILE]: '// changed on main\n' });
  const nextMain = fixture.commit('change main');
  fixture.run('update-ref', 'refs/remotes/origin/main', nextMain);
  fixture.run('checkout', '-q', '--detach', tested);
  fixture.write({ [RUNTIME_FILE]: '// changed on packet\n' });
  const conflictHead = fixture.commit('packet edit before full');
  const manual = fixture.run(
    'commit-tree',
    `${conflictHead}^{tree}`,
    '-p',
    conflictHead,
    '-p',
    nextMain,
    '-m',
    'manual resolution',
  );
  const conflict = spawnSync(
    process.execPath,
    [resolve('scripts/check-mechanical-update.mjs'), conflictHead, manual],
    { cwd: fixture.root, encoding: 'utf8' },
  );
  assert.notEqual(conflict.status, 0);
});

test('the mechanical exemption refuses an edited SQL body in a renamed migration', (t) => {
  const fixture = migrationCollision(t);
  const tested = fixture.run('rev-parse', 'HEAD^1');
  fixture.run(
    'update-ref',
    'refs/remotes/origin/main',
    fixture.run('rev-parse', 'main'),
  );
  assert.equal(fixture.cli(MIGRATIONS).status, 0);
  fixture.write({ 'db/migrations/0004_packet.sql': sql('different_table') });
  const edit = fixture.commit('rename with a changed SQL body');
  const result = spawnSync(
    process.execPath,
    [resolve('scripts/check-mechanical-update.mjs'), tested, edit],
    { cwd: fixture.root, encoding: 'utf8' },
  );
  assert.notEqual(
    result.status,
    0,
    'an edited SQL body was granted the mechanical exemption',
  );
  assert.match(
    result.stderr,
    /Migration body differs: db\/migrations\/0004_packet.sql/u,
  );
});
