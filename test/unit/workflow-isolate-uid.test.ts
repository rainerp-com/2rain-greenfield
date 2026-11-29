import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  existsSync,
  mkdtempSync,
  readlinkSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir, userInfo } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import type { Duplex } from 'node:stream';
import test from 'node:test';

import {
  runTenantWorkflowChild,
  spawnWorkflowChild,
  superviseWorkflowChild,
  WorkflowWatchdogExpired,
} from '../../packages/postgres-provider/src/workflow-isolate-child.js';
import {
  prepareWorkflowStep,
  selfTestWorkflowIsolate,
} from '../../packages/postgres-provider/src/workflow-isolate.js';

test('the installed launcher separates tenant accounts, files and processes', async (t) => {
  if (
    process.env.RUNNER_ENVIRONMENT !== 'github-hosted' ||
    spawnSync('/usr/bin/sudo', ['-n', 'true']).status !== 0
  ) {
    return t.skip(
      'uid separation requires an ephemeral GitHub-hosted Linux runner with passwordless sudo',
    );
  }
  const sudo = (...args: string[]) =>
    execFileSync('/usr/bin/sudo', ['-n', '--', ...args], { encoding: 'utf8' });
  const root = '/opt/northstar/workflow-guest';
  const launcher = '/usr/local/libexec/northstar-workflow-launcher';
  const sudoers = '/etc/sudoers.d/northstar-workflow-test';
  const temp = mkdtempSync(join(tmpdir(), 'workflow-uid-'));
  const cleanup: (() => void)[] = [
    () => rmSync(temp, { recursive: true, force: true }),
  ];
  const tenant = '00000000-0000-0000-0000-000000000001';
  const sibling = '00000000-0000-0000-0000-000000000002';
  const account = 'nswf-aaaaaaaaaaaaaaaaaaaaaaaaae';
  const other = 'nswf-aaaaaaaaaaaaaaaaaaaaaaaaai';
  const alias = 'nswf-aaaaaaaaaaaaaaaaaaaaaaaaam';
  try {
    for (const path of [root, launcher, sudoers])
      assert.equal(existsSync(path), false);
    execFileSync(process.execPath, [
      'scripts/workflow-isolate/stage.mjs',
      join(temp, 'guest'),
    ]);
    // The hosted image gives the runner write access to /opt. Establish the
    // install contract for this test, then restore the original owner and mode.
    const opt = statSync('/opt');
    cleanup.push(() => {
      sudo('chown', String(opt.uid), '/opt');
      sudo('chmod', (opt.mode & 0o7777).toString(8), '/opt');
    });
    sudo('chown', '0', '/opt');
    sudo('chmod', 'go-w', '/opt');
    sudo('install', '-d', '-m', '0755', root, '/usr/local/libexec');
    cleanup.push(() => sudo('rm', '-rf', '--', root));
    sudo('cp', '-r', join(temp, 'guest') + '/.', root);
    sudo('chmod', '-R', 'go-w', root);
    assert.ok(existsSync(join(root, 'worker.mjs')));
    sudo(
      'install',
      '-m',
      '0755',
      'scripts/workflow-isolate/launcher.py',
      launcher,
    );
    cleanup.push(() => sudo('rm', '--', launcher));
    const rule = join(temp, 'sudoers');
    writeFileSync(
      rule,
      `Defaults!${launcher} closefrom=4,!use_pty\n${userInfo().username} ALL=(root) NOPASSWD:NOSETENV: ${launcher} ""\n`,
    );
    sudo('visudo', '-cf', rule);
    sudo('install', '-m', '0440', rule, sudoers);
    cleanup.push(() => sudo('rm', '--', sudoers));
    for (const [name, uid] of [
      [account, '60141'],
      [other, '60142'],
    ] as const) {
      sudo('groupadd', '-g', uid, name);
      // userdel can also remove the private primary group on Ubuntu.
      cleanup.push(() => {
        if (spawnSync('getent', ['group', name]).status === 0)
          sudo('groupdel', name);
      });
      sudo(
        'useradd',
        '-M',
        '-N',
        '-u',
        uid,
        '-g',
        uid,
        '-s',
        '/usr/sbin/nologin',
        name,
      );
      cleanup.push(() => sudo('userdel', name));
    }
    // Capture diagnostics only from this synthetic setup probe. The deployed
    // launcher discards both output streams and accepts only fd 3 responses.
    const probe = spawn('/usr/bin/sudo', ['-n', '--', launcher], {
      env: {},
      cwd: '/',
      stdio: ['pipe', 'ignore', 'pipe', 'pipe'],
    });
    let diagnostic = '';
    probe.stderr!.on('data', (data) => {
      diagnostic = (diagnostic + data.toString()).slice(-2048);
    });
    const installed = superviseWorkflowChild(
      probe,
      prepareWorkflowStep('function run() {}', '{"event":{},"prefix":[]}'),
      () => {},
    );
    probe.stdin!.on('error', () => {});
    probe.stdin!.write(tenant + '\n');
    try {
      await installed;
    } catch (error) {
      throw new Error('Installed guest probe: ' + diagnostic, { cause: error });
    }
    t.diagnostic(
      'Installed guest completed QuickJS. Checking the two tenant accounts.',
    );
    const first = await selfTestWorkflowIsolate(tenant);
    for (const [command, unsafe, restore, path] of [
      ['chmod', 'g+w', 'g-w', root],
      [
        'chmod',
        'o+w',
        'o-w',
        join(root, 'node_modules/quickjs-emscripten/package.json'),
      ],
      ['chown', String(first.uid), '0', join(root, 'worker.mjs')],
    ] as const) {
      sudo(command, unsafe, path);
      try {
        await assert.rejects(
          selfTestWorkflowIsolate(tenant),
          /exited without an outcome/,
          path,
        );
      } finally {
        sudo(command, restore, path);
      }
    }
    const second = await selfTestWorkflowIsolate(sibling);
    assert.notEqual(first.uid, process.getuid!());
    assert.notEqual(first.uid, second.uid, 'two tenants shared a guest uid');
    assert.equal(first.pid, 1);
    assert.equal(first.envCount, 0);
    const step = prepareWorkflowStep(
      'function run(){while(true){}}',
      '{"prefix":[],"event":{}}',
      { cpuMs: 30000 },
    );
    await assert.rejects(
      runTenantWorkflowChild(tenant, step, (expire) => {
        expire();
        return () => {};
      }),
      WorkflowWatchdogExpired,
    );
    // The unprivileged supervisor has returned only after the monitor reaped
    // namespace init (and therefore every process in the guest namespace).
    assert.equal(spawnSync('pgrep', ['-u', String(first.uid)]).status, 1);

    t.diagnostic(
      'Both tenant self-tests passed and the watchdog reaped its guest.',
    );
    const held = spawnWorkflowChild('/usr/bin/sudo', ['-n', '--', launcher]);
    const closed = once(held, 'close');
    try {
      const lines = createInterface({ input: held.stdio[3] as Duplex });
      held.stdin!.write(sibling + '\n');
      const handshake = await Promise.race([
        once(lines, 'line'),
        closed.then(() => {
          throw new Error('sibling refused launch');
        }),
      ]);
      assert.equal(JSON.parse(handshake[0]).uid, second.uid);
      const siblingPid = Number(
        execFileSync('pgrep', ['-u', String(second.uid)], {
          encoding: 'utf8',
        }).trim(),
      );
      assert.ok(siblingPid > 1);
      assert.notEqual(
        sudo('readlink', `/proc/${siblingPid}/ns/ipc`).trim(),
        readlinkSync('/proc/self/ns/ipc'),
        'the guest shared the host IPC namespace',
      );
      // Probe at Node host privilege, outside the inner WASM boundary. The
      // readable fixture proves file access actually ran. The 0600 key is
      // intentionally placed inside the jail to exercise the OS uid check.
      const key = join(temp, 'fixture-key');
      writeFileSync(key, 'parent only', { mode: 0o600 });
      sudo('install', '-m', '0600', key, join(root, 'parent-key'));
      const envFile = join(temp, '.env');
      writeFileSync(envFile, 'SYNTHETIC_PARENT_ONLY=value');
      const probe = join(temp, 'probe.mjs');
      writeFileSync(
        probe,
        `
        import {readFileSync} from 'node:fs';
        import {Socket} from 'node:net';
        const ipc = new Socket({fd:3,readable:true,writable:true,allowHalfOpen:true});
        await new Promise(resolve => ipc.once('data', resolve));
        const read = p => {try {readFileSync(p);return 'readable';} catch(e){return e.code;}};
        let signal;
        try {process.kill(${siblingPid},0);signal='reachable';} catch(e){signal=e.code;}
        const result = {key:read('/parent-key'), library:read('/guard.so'), repo:read(${JSON.stringify(resolve('package.json'))}),envFile:read(${JSON.stringify(envFile)}), sibling:read('/proc/${siblingPid}/status'),signal,env:Object.keys(process.env),proc:readFileSync('/proc/mounts','utf8')};
        ipc.end('{"kind":"ready"}\\n'+JSON.stringify({kind:'outcome',outcome:JSON.stringify(result)})+'\\n');
      `,
      );
      sudo('install', '-m', '0644', probe, join(root, 'worker.mjs'));
      const { outcome } = await runTenantWorkflowChild(tenant, step).catch(
        (cause) => {
          throw new Error('Host-level file and sibling probe failed', {
            cause,
          });
        },
      );
      const observed = JSON.parse(outcome);
      assert.match(observed.proc, /hidepid=(?:2|invisible)/);
      assert.deepEqual(
        { ...observed, proc: undefined },
        {
          key: 'EACCES',
          library: 'readable',
          repo: 'ENOENT',
          envFile: 'ENOENT',
          sibling: 'ENOENT',
          signal: 'ESRCH',
          env: [],
          proc: undefined,
        },
      );
    } finally {
      held.stdin!.destroy();
      await closed;
    }
    sudo(
      'useradd',
      '-M',
      '-N',
      '-o',
      '-u',
      String(first.uid),
      '-g',
      String(first.uid),
      '-s',
      '/usr/sbin/nologin',
      alias,
    );
    cleanup.push(() => sudo('userdel', alias));
    // Restore the real guest so successful execution would expose a uid alias.
    sudo(
      'install',
      '-m',
      '0644',
      join(temp, 'guest/worker.mjs'),
      join(root, 'worker.mjs'),
    );
    await assert.rejects(
      selfTestWorkflowIsolate(tenant),
      /exited without an outcome/,
      'a shared account was accepted for two tenants',
    );
  } finally {
    for (const remove of cleanup.reverse()) remove();
  }
});
