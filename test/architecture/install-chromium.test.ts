/**
 * The install step of the browser jobs (.github/actions/install-chromium): it
 * installs packages only when the cached browser lacks a library, limits each
 * try, tries three times, and says in the log which way it took. The package
 * manager, `ldd` and `sudo` are stand-ins here; nothing is installed.
 */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import test from 'node:test';

const ACTION = '.github/actions/install-chromium/';
const SCRIPT = resolve(ACTION + 'libraries.sh');

/** One run on a runner whose `ldd` says `answer`, and whose installs do `node`. */
function step(options: {
  readonly programs?: readonly string[];
  readonly ldd: string;
  readonly node?: string;
}) {
  const home = mkdtempSync(join(tmpdir(), 'install-chromium-'));
  try {
    const bin = join(home, 'bin');
    const browsers = join(home, 'browsers');
    mkdirSync(bin);
    mkdirSync(browsers);
    const program = (path: string, body: string) => {
      writeFileSync(path, `#!/bin/bash\n${body}\n`);
      chmodSync(path, 0o755);
    };
    for (const name of options.programs ?? ['chrome', 'headless_shell'])
      program(join(browsers, name), 'exit 0');
    program(join(bin, 'ldd'), options.ldd);
    program(join(bin, 'sudo'), 'exec "$@"');
    program(join(bin, 'dpkg'), 'exit 0');
    const calls = join(home, 'calls');
    program(
      join(bin, 'node'),
      `echo "$*" >> ${calls}; try=$(wc -l < ${calls}); ${options.node ?? 'exit 0'}`,
    );
    const started = process.hrtime.bigint();
    const done = spawnSync('bash', [SCRIPT, browsers], {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        CHROMIUM_LIBRARIES_SECONDS: '1',
      },
    });
    return {
      status: done.status,
      said: done.stdout,
      seconds: Number(process.hrtime.bigint() - started) / 1e9,
      calls: existsSync(calls)
        ? readFileSync(calls, 'utf8').trim().split('\n')
        : [],
    };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
const COMPLETE = 'echo "libnss3.so => /lib/libnss3.so (0x1)"';
const LACKING = 'echo "libnss3.so => not found"';

test('a runner that has every library installs nothing, and says so', () => {
  const run = step({ ldd: COMPLETE });
  assert.deepEqual([run.status, run.calls], [0, []]);
  assert.match(run.said, /all present on this runner, no package installed/u);
});

test('a missing library, a browser that is not there or not read: the packages are installed', () => {
  for (const [ldd, programs, why] of [
    [LACKING, undefined, /libnss3\.so => not found/u],
    [COMPLETE, ['chrome'], /found 1 of the 2 cached browser programs/u],
    [COMPLETE, [], /found 0 of the 2/u],
    ['exit 1', undefined, /ldd could not read it/u],
  ] as const) {
    const run = step({ ldd, ...(programs && { programs }) });
    assert.equal(run.status, 0, run.said);
    assert.match(run.said, why);
    assert.deepEqual(run.calls, [
      'node_modules/@playwright/test/cli.js install-deps chromium',
    ]);
    assert.match(run.said, /installed by try 1 of 3/u);
  }
});

test('a try that hangs is ended and tried again, three times at most', () => {
  const second = step({
    ldd: LACKING,
    node: 'if [ "$try" = 1 ]; then sleep 60; fi',
  });
  assert.equal(second.status, 0, second.said);
  assert.match(second.said, /try 1 of 3 failed or took over 1 seconds/u);
  assert.match(second.said, /installed by try 2 of 3/u);
  assert.ok(second.seconds < 30, 'the hanging try was not ended');
  const never = step({ ldd: LACKING, node: 'exit 1' });
  assert.deepEqual([never.status, never.calls.length], [1, 3]);
  assert.match(never.said, /::error::.*not installed in 3 tries/u);
});

test('the action uses it for a cached and for a downloaded browser, and nothing else installs packages', () => {
  const action = readFileSync(ACTION + 'action.yml', 'utf8');
  assert.equal(action.match(/libraries\.sh/gu)?.length, 1);
  assert.doesNotMatch(action, /--with-deps|install-deps/u);
  const [, last] = action.split('Install the libraries Chromium lacks');
  assert.doesNotMatch(last!, /\bif:/u);
});
