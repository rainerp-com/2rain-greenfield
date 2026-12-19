import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import {
  SERVICE_DATABASE_SETTINGS,
  serviceEnvironment,
  staffServices,
} from '../../apps/api/src/staff-services.js';

// OWNER-ACTIVATION-2: each process `staff services` starts receives only its
// own database credentials; the signed-in hosts never see the worker's.
test('each staff service process receives only its own database credentials', () => {
  const all: NodeJS.ProcessEnv = {
    STAFF_TENANT_ID: 'tenant',
    STAFF_INSTALLER_DATABASE_URL: 'postgresql://installer@db/postgres',
    PGPASSWORD: 'secret',
    OTHER_DATABASE_URL: 'postgresql://other@db/postgres',
  };
  for (const keys of Object.values(SERVICE_DATABASE_SETTINGS))
    for (const key of keys) all[key] = 'postgresql://' + key + '@db/postgres';
  for (const [service, own] of Object.entries(SERVICE_DATABASE_SETTINGS)) {
    const child = serviceEnvironment(
      service as keyof typeof SERVICE_DATABASE_SETTINGS,
      all,
    );
    assert.deepEqual(
      Object.keys(child)
        .filter((key) => /DATABASE_URL$|^PG/u.test(key))
        .sort(),
      [...own].sort(),
      service + ' received another service database credential',
    );
    assert.equal(child.STAFF_TENANT_ID, 'tenant');
  }
  const erp = serviceEnvironment('erp', all);
  assert.equal(erp.STAFF_PUBLISHING_DATABASE_URL, undefined);
  assert.equal(erp.STAFF_ACTIVATION_DATABASE_URL, undefined);
});

test('the deployed composition starts identity, ERP and the worker by default', () => {
  assert.deepEqual(staffServices(undefined), ['identity', 'erp', 'worker']);
  assert.deepEqual(staffServices(' worker '), ['worker']);
  assert.throws(() => staffServices('worker,worker'));
  assert.throws(() => staffServices('installer'));
});

// OWNER-ACTIVATION-3 (review D1): the supervisor stays alive while a restart
// is pending, so the only service it runs is restarted when it exits, whether
// it cannot start at all or is killed while running; SIGTERM still stops it.
const realm = {
  STAFF_TENANT_ID: '00000000-0000-4000-8000-000000000001',
  STAFF_ENVIRONMENT_ID: '00000000-0000-4000-8000-000000000002',
  STAFF_ERP_ORIGIN: 'https://erp.localhost',
  STAFF_IDENTITY_ORIGIN: 'https://id.localhost',
  STAFF_RP_ID: 'localhost',
};
function supervise(environment: NodeJS.ProcessEnv) {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'apps/api/src/staff-main.ts', 'services'],
    {
      env: { PATH: process.env.PATH, STAFF_SERVICES: 'worker', ...environment },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let output = '';
  child.stdout.on('data', (chunk) => (output += String(chunk)));
  child.stderr.on('data', (chunk) => (output += String(chunk)));
  const exit = new Promise<number | null>((resolve) =>
    child.once('exit', (code) => resolve(code)),
  );
  let ended = false;
  void exit.then(() => (ended = true));
  const until = async (
    seen: () => boolean | Promise<boolean>,
    what: string,
  ) => {
    const deadline = Date.now() + 30_000;
    while (!(await seen())) {
      assert.ok(!ended, 'the supervisor ended: ' + output);
      assert.ok(Date.now() < deadline, what + ': ' + output);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  };
  return { child, exit, output: () => output, until };
}
const exits = (output: string) =>
  output.match(/STAFF_SERVICE_EXITED \{"service":"worker"[^\n]*/gu) ?? [];
const workers = (supervisor: number) => {
  try {
    return execFileSync('ps', ['-o', 'pid=', '--ppid', String(supervisor)])
      .toString()
      .split('\n')
      .map((pid) => Number(pid.trim()))
      .filter(Boolean);
  } catch {
    return [];
  }
};

test('the supervisor restarts its only service when that service cannot start', async () => {
  // No realm: `staff worker` refuses at start and exits 1, every time.
  const supervisor = supervise({});
  try {
    await supervisor.until(
      () => exits(supervisor.output()).length >= 2,
      'the only service was not restarted',
    );
  } finally {
    supervisor.child.kill('SIGTERM');
  }
  assert.equal(await supervisor.exit, 0, supervisor.output());
  const [first, second] = exits(supervisor.output());
  assert.match(first!, /"code":1,"signal":null,"restartInMilliseconds":1000/u);
  assert.match(second!, /"code":1,"signal":null,"restartInMilliseconds":2000/u);
});

test('the supervisor restarts its only service when that service is killed', async () => {
  // A database that accepts and never answers: the worker stays up, waiting.
  const sockets: Socket[] = [];
  const silent = createServer((socket) => void sockets.push(socket));
  await new Promise<void>((resolve) => silent.listen(0, '127.0.0.1', resolve));
  const { port } = silent.address() as AddressInfo;
  const supervisor = supervise({
    ...realm,
    STAFF_ACTIVATION_DATABASE_URL: `postgresql://north_star_activation_verifier@127.0.0.1:${String(port)}/postgres`,
  });
  try {
    let only = 0;
    await supervisor.until(() => {
      const running = workers(supervisor.child.pid!);
      only = running.length === 1 ? running[0]! : 0;
      return only > 0 && sockets.length > 0;
    }, 'the worker did not start');
    process.kill(only, 'SIGKILL');
    await supervisor.until(
      () => exits(supervisor.output()).length === 1,
      'the kill was not reported',
    );
    assert.match(exits(supervisor.output())[0]!, /"signal":"SIGKILL"/u);
    await supervisor.until(() => {
      const running = workers(supervisor.child.pid!);
      return running.length === 1 && running[0] !== only;
    }, 'the killed worker was not restarted');
  } finally {
    supervisor.child.kill('SIGTERM');
    for (const socket of sockets) socket.destroy();
    silent.close();
  }
  assert.equal(await supervisor.exit, 0, supervisor.output());
});

test('RELEASE-SIZE-1: the old single-file release setting stops the staff services at start, by name', () => {
  for (const mode of ['services', 'worker', 'activations']) {
    const run = spawnSync(
      process.execPath,
      ['--import', 'tsx', 'apps/api/src/staff-main.ts', mode],
      {
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH,
          ...realm,
          STAFF_SERVICES: 'worker',
          STAFF_COMPILED_APPLICATION_FILE: '/srv/erp/app.compiled.json',
        },
        timeout: 60_000,
      },
    );
    assert.equal(run.status, 1, mode);
    assert.equal(run.stdout, '', mode);
    assert.equal(
      run.stderr,
      'STAFF_COMPILED_APPLICATION_FILE is /srv/erp/app.compiled.json, the old single release file. Set it to the release directory instead: /srv/erp/app.compiled\n',
      mode,
    );
  }
});
