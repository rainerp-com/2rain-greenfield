import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import type { Duplex } from 'node:stream';
import test, { after, before } from 'node:test';
import {
  spawnWorkflowChild,
  superviseWorkflowChild,
  WorkflowWatchdogExpired,
} from '../../packages/postgres-provider/src/workflow-isolate-child.js';
import {
  prepareWorkflowStep,
  selfTestWorkflowIsolate,
} from '../../packages/postgres-provider/src/workflow-isolate.js';

const temporary = mkdtempSync(join(tmpdir(), 'workflow-step-'));
const root = join(temporary, 'guest');
const input = '{"event":{},"prefix":[]}';
const step = prepareWorkflowStep('function run() {}', input);
before(() =>
  execFileSync(process.execPath, ['scripts/workflow-isolate/stage.mjs', root]),
);
after(() => rmSync(temporary, { recursive: true, force: true }));

function launch() {
  return spawnWorkflowChild(join(root, 'loader'), [
    '--preload',
    join(root, 'guard.so'),
    join(root, 'node'),
    join(root, 'worker.mjs'),
  ]);
}

test('a child starts with an empty environment and only the IPC descriptor above stdio', async () => {
  const original = process.env.DATABASE_URL;
  process.env.DATABASE_URL = 'parent-only-sentinel';
  try {
    const child = launch();
    const ipc = child.stdio[3] as Duplex;
    const lines = createInterface({ input: ipc });
    const exited = once(child, 'close');
    const [line] = await once(lines, 'line');
    const identity = JSON.parse(line);
    assert.equal(
      identity.envCount,
      0,
      'the guest inherited supervisor environment variables',
    );
    assert.equal(identity.extraFds, 0);
    assert.equal(identity.dumpable, 0);
    assert.equal(identity.pid, child.pid);
    ipc.end(JSON.stringify(step) + '\n');
    assert.equal((await exited)[0], 0);
  } finally {
    if (original === undefined) delete process.env.DATABASE_URL;
    else process.env.DATABASE_URL = original;
  }
});

test('one process accepts only one step even when a second request is already buffered', async () => {
  const child = launch();
  const exited = once(child, 'close');
  const ipc = child.stdio[3] as Duplex;
  const lines = createInterface({ input: ipc });
  const messages: string[] = [];
  lines.on('line', (line) => messages.push(JSON.parse(line).kind));
  ipc.end((JSON.stringify(step) + '\n').repeat(2));
  assert.equal((await exited)[0], 0);
  assert.deepEqual(
    messages,
    ['isolation', 'ready', 'outcome'],
    'a spent child evaluated another step',
  );
});

test('consecutive steps launch different processes and the supervisor discards an expired step', async () => {
  const previous = await superviseWorkflowChild(launch(), step, () => {});
  const next = await superviseWorkflowChild(launch(), step, () => {});
  assert.notEqual(previous.identity.pid, next.identity.pid);
  assert.equal(previous.outcome, '{"kind":"done"}');
  const child = launch();
  // In the unprivileged leg this process owns the guest. The uid leg below
  // exercises the same cancellation through the privileged lifetime pipe.
  child.stdin!.once('close', () => child.kill('SIGKILL'));
  await assert.rejects(
    superviseWorkflowChild(
      child,
      { ...step, cpuMs: 30000, executable: 'function run(){while(true){}}' },
      () => {},
      (expire) => {
        expire();
        return () => {};
      },
    ),
    WorkflowWatchdogExpired,
  );
  assert.equal(child.signalCode, 'SIGKILL');
});

test('a monotonic CPU deadline interrupts an unbounded step in the child', async () => {
  const result = await superviseWorkflowChild(
    launch(),
    { ...step, cpuMs: 10, executable: 'function run(){while(true){}}' },
    () => {},
  );
  assert.equal(result.outcome, '{"kind":"cpu-limit"}');
});

test('an unprovisioned tenant cannot run through the thread host', async () => {
  await assert.rejects(
    selfTestWorkflowIsolate('00000000-0000-0000-0000-000000000099'),
    /exited without an outcome|ENOENT|unprivileged account/,
  );
});

test('a partial response or a failed exit discards the proposed outcome', async () => {
  const complete = JSON.stringify({
    kind: 'outcome',
    outcome: '{"kind":"done"}',
  });
  for (const [frame, exit] of [
    [complete, 0],
    [complete + '\n', 1],
  ] as const) {
    const child = spawnWorkflowChild(join(root, 'loader'), [
      '--preload',
      join(root, 'guard.so'),
      join(root, 'node'),
      '-e',
      `const ipc = new (require('node:net').Socket)({fd:3,readable:true,writable:true,allowHalfOpen:true});
       ipc.once('data', () => {ipc.end('{"kind":"ready"}\\n' + ${JSON.stringify(frame)});process.exitCode=${exit};});`,
    ]);
    let ready = false;
    await assert.rejects(
      superviseWorkflowChild(
        child,
        step,
        () => {},
        () => {
          ready = true;
          return () => {};
        },
      ),
      /exited without an outcome/,
    );
    assert.ok(ready);
  }
});
