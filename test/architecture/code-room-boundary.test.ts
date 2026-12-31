/**
 * CODE-ROOM-1: a program of a company has two doors, and both stand behind the
 * file that says where it runs. Nobody else starts an isolate, asks the forked
 * child of a check, or speaks with a room; and with a room nobody speaks through
 * Node's own channel, which would unpack what a hostile process sends.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const D = 'packages/postgres-provider/src/';
const holding = (pattern: string) =>
  execFileSync('git', ['grep', '-lE', pattern, '--', 'packages', 'apps'], {
    encoding: 'utf8',
  })
    .split('\n')
    .filter(
      (file) => /\.(?:ts|mts|mjs)$/u.test(file) && !/\/test\//u.test(file),
    )
    .sort();

test('only the two engines start an isolate, and only behind the word where company code runs', () => {
  assert.deepEqual(
    holding('(logic-block|workflow)-isolate-worker'),
    [
      `${D}code-room-walls.ts`,
      `${D}logic-block-runtime.ts`,
      `${D}workflow-isolate.ts`,
    ].sort(),
  );
  assert.deepEqual(holding('runLogicBlockIsolate\\('), [
    `${D}logic-block-runtime.ts`,
  ]);
  assert.deepEqual(holding('runWorkflowThread\\('), [
    `${D}workflow-isolate.ts`,
  ]);
  for (const [file, call] of [
    ['logic-block-runtime.ts', 'return runLogicBlockIsolate('],
    ['workflow-isolate.ts', 'return runWorkflowThread('],
  ] as const) {
    const calls = readFileSync(D + file, 'utf8')
      .split('\n')
      .filter((line) => line.includes(call));
    assert.equal(calls.length, 1, `${file} has another way to an isolate`);
    assert.match(calls[0]!, /if \(place === 'here'\)/u);
  }
  assert.deepEqual(holding("'(verifyLogicBlock|verifyWorkflowDraft)'"), [
    'packages/customization/src/sandbox.ts',
    `${D}logic-block-draft-worker.ts`,
    `${D}logic-block-verification.ts`,
    `${D}workflow-bundle.ts`,
    `${D}workflow-draft-worker.ts`,
  ]);
});

test('only the demo, its command line and the forked child of a check say that company code runs beside them', () => {
  assert.deepEqual(holding('companyCodeRunsHere\\(\\);'), [
    'apps/api/scripts/customize-cli.ts',
    `${D}composed-application-runtime.ts`,
    `${D}logic-block-draft-worker.ts`,
    `${D}workflow-draft-worker.ts`,
  ]);
  assert.match(
    readFileSync(`${D}composed-application-runtime.ts`, 'utf8'),
    /if \(options\.localDemoIdentity\) companyCodeRunsHere\(\);/u,
  );
  assert.deepEqual(holding('companyCodeRunsIn\\('), [
    'apps/api/src/staff-main.ts',
    `${D}company-code-place.ts`,
  ]);
});

test('the keeper and its rooms hold no login and use no channel of Node', () => {
  const files = [
    ...['code-room.ts', 'code-room-walls.ts', 'code-room-wire.ts'],
    ...['code-room-places.ts', 'code-room-server.ts', 'code-room-pipe.mjs'],
    ...['code-room-inside.mjs', 'code-room-client.ts'],
  ];
  for (const file of files) {
    const source = readFileSync(D + file, 'utf8');
    assert.doesNotMatch(
      source,
      /'ipc'|\bfork\(|serialization|from 'pg'/u,
      file,
    );
    assert.doesNotMatch(source, /node:v8|deserialize/u, file);
  }
  assert.match(
    readFileSync(`${D}code-room-walls.ts`, 'utf8'),
    /stdio: \['pipe', 'pipe', 'ignore'\]/u,
  );
});
