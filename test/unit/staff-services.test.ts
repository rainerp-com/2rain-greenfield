import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { fileReaderSettings } from '../../apps/api/src/staff-file-reader.js';
import {
  SERVICE_DATABASE_SETTINGS,
  SHARED_ACCOUNT_ACCEPTANCE,
  StaffServicesRefusal,
  assertSeparateWorkerAccount,
  noWorkerNotice,
  serviceEntry,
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
    // Each of these is given a closed list (below, and program-process.test.ts).
    if (['site', 'door', 'answer'].includes(service)) continue;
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
  // OUTSIDE-1: the site is given what it names, and nothing that comes to the
  // settings of another service one day.
  assert.deepEqual(
    Object.keys(
      serviceEnvironment('site', {
        ...all,
        SITE_ORIGIN: 'https://shop.harbour.test',
        STAFF_RP_ID: 'staff.test',
        STAFF_RATE_KEY_FILE: '/made/up',
        HOME: '/home/site',
        PATH: '/bin',
      }),
    ).sort(),
    [
      'PATH',
      'SITE_GUEST_DATABASE_URL',
      'SITE_ORIGIN',
      'SITE_VISITOR_DATABASE_URL',
      'STAFF_RP_ID',
    ],
  );
  const erp = serviceEnvironment('erp', all);
  assert.equal(erp.STAFF_PUBLISHING_DATABASE_URL, undefined);
  assert.equal(erp.STAFF_ACTIVATION_DATABASE_URL, undefined);
});

// OPEN-FOUR-1: the owner's yes of 31 December 2026; off until both are set.
test('the reader of files starts only with both of its settings, and says which is missing', () => {
  const own = 'postgresql://north_star_file_reader:made-up@db/x';
  assert.deepEqual(
    fileReaderSettings({
      NORTH_STAR_FILE_TEXT: 'on',
      NORTH_STAR_FILE_TEXT_DATABASE_URL: own,
    }),
    { databaseUrl: own },
  );
  for (const settings of [
    {},
    { NORTH_STAR_FILE_TEXT: 'off', NORTH_STAR_FILE_TEXT_DATABASE_URL: own },
    { NORTH_STAR_FILE_TEXT_DATABASE_URL: own },
    { NORTH_STAR_FILE_TEXT: 'on' },
    { NORTH_STAR_FILE_TEXT: 'yes', NORTH_STAR_FILE_TEXT_DATABASE_URL: own },
    {
      NORTH_STAR_FILE_TEXT: 'on',
      NORTH_STAR_FILE_TEXT_DATABASE_URL: 'postgresql://postgres:made-up@db/x',
    },
  ] as NodeJS.ProcessEnv[])
    assert.throws(
      () => fileReaderSettings(settings),
      (error: Error) =>
        error instanceof StaffServicesRefusal &&
        /will not start/u.test(error.message) &&
        !error.message.includes('made-up'),
      JSON.stringify(Object.keys(settings)),
    );
});

test('the deployed composition starts identity and ERP by default, never the worker', () => {
  assert.ok(!staffServices(undefined).includes('files'));
  assert.deepEqual(staffServices(undefined), ['identity', 'erp']);
  assert.deepEqual(staffServices(' worker '), ['worker']);
  assert.throws(() => staffServices('worker,worker'));
  assert.throws(() => staffServices('installer'));
});

// HARDEN-1 (M1): the environment filter is not isolation, so the supervisor
// refuses to put the worker's schema-owner login within reach of an
// internet-facing process on one account, unless the one named setting says so.
test('staff services refuses the worker beside an internet-facing service unless explicitly accepted', () => {
  const refused =
    /will not start .* under one operating-system account|while its environment holds STAFF_/u;
  for (const listed of [
    'identity,erp,worker',
    'worker,erp',
    'identity,worker',
    'contact,worker',
    // HARDEN-1 review (owner ruling 5): the scanner parses uploaded
    // documents and may not share an account with the worker.
    'scanner,worker',
    // OPEN-FOUR-1: so does the reader of files.
    'files,worker',
  ])
    assert.throws(
      () => assertSeparateWorkerAccount(staffServices(listed), {}),
      refused,
      listed + ' started the worker beside an internet-facing service',
    );
  // OUTSIDE-1: the site stands beside no other service at all, and no setting
  // accepts it, nor another login beside it.
  const accepted = { STAFF_SERVICES_SHARED_ACCOUNT: SHARED_ACCOUNT_ACCEPTANCE };
  for (const listed of ['site,worker', 'site,contact', 'identity,erp,site'])
    for (const settings of [{}, accepted])
      assert.throws(
        () => assertSeparateWorkerAccount(staffServices(listed), settings),
        /^StaffServicesRefusal: staff services will not start the site beside another service under one operating-system account: .*\(STAFF_SERVICES=site there\)\.$/u,
        listed,
      );
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices('site'), {
      SITE_VISITOR_DATABASE_URL: 'postgresql://visitor@db/x',
      SITE_GUEST_DATABASE_URL: 'postgresql://guest@db/x',
    }),
  );
  for (const [settings, there] of [
    [{ PGPASSWORD: 'secret-value' }, false],
    [{}, true],
  ] as const)
    assert.throws(
      () =>
        assertSeparateWorkerAccount(
          staffServices('site'),
          { ...settings, ...accepted },
          '/home/site',
          () => there,
        ),
      (error: Error) =>
        /will not start site while/u.test(error.message) &&
        !error.message.includes(SHARED_ACCOUNT_ACCEPTANCE),
      JSON.stringify(settings),
    );
  // The worker's logins in the supervisor's own environment are just as
  // readable by its children as the worker's.
  assert.throws(
    () =>
      assertSeparateWorkerAccount(staffServices(undefined), {
        STAFF_PUBLISHING_DATABASE_URL: 'postgresql://installer@db/postgres',
      }),
    /holds STAFF_PUBLISHING_DATABASE_URL: a privileged database login/u,
  );
  // Any other value accepts nothing, and says so.
  assert.throws(
    () =>
      assertSeparateWorkerAccount(staffServices('identity,erp,worker'), {
        STAFF_SERVICES_SHARED_ACCOUNT: 'yes',
      }),
    /set to another value and accepts nothing/u,
  );
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices('identity,erp,worker'), {
      STAFF_SERVICES_SHARED_ACCOUNT: SHARED_ACCOUNT_ACCEPTANCE,
    }),
  );
  // The recommended shape: the worker alone on its account, and the
  // internet-facing services without the worker's logins on theirs.
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices('worker'), {
      STAFF_PUBLISHING_DATABASE_URL: 'postgresql://installer@db/postgres',
      STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/postgres',
    }),
  );
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices(undefined), {
      STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/postgres',
      STAFF_RUNTIME_DATABASE_URL: 'postgresql://runtime@db/postgres',
    }),
  );
});

// HARDEN-1 review M1 (owner ruling 3): every privileged database setting,
// not only the worker's five, from one list that fails closed for a new name.
test('staff services refuses any privileged database setting beside an internet-facing service', () => {
  for (const [key, value] of [
    ['STAFF_INSTALLER_DATABASE_URL', 'postgresql://installer@db/postgres'],
    ['STAFF_MATERIALIZER_DATABASE_URL', 'postgresql://materializer@db/x'],
    ['STAFF_ACTIVATION_DATABASE_URL', 'postgresql://verifier@db/x'],
    ['STAFF_WORKER_RUNTIME_DATABASE_URL', 'postgresql://worker@db/x'],
    ['PGPASSWORD', 'secret-value'],
    ['PGUSER', 'pg_installer_login'],
    ['PGPASSFILE', '/home/installer/.pgpass'],
    ['PGSERVICEFILE', '/home/installer/.pg_service.conf'],
    // A name no service owns yet is refused until a service names it.
    ['STAFF_SOMETHING_NEW_DATABASE_URL', 'postgresql://someone@db/x'],
    // Another service's login beside a service that does not own it.
    ['CONTACT_READER_DATABASE_URL', 'postgresql://contact@db/x'],
  ] as const)
    assert.throws(
      () =>
        assertSeparateWorkerAccount(staffServices('identity,erp'), {
          STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/postgres',
          [key]: value,
        }),
      (error: unknown) =>
        error instanceof StaffServicesRefusal &&
        error.message.includes(`while its environment holds ${key}:`) &&
        !error.message.includes(value),
      key + ' accepted beside an internet-facing service',
    );
  // Each listed service's own settings are accepted, explicitly named.
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices('identity,erp,contact,scanner'), {
      STAFF_IDENTITY_DATABASE_URL: 'postgresql://identity@db/x',
      STAFF_RUNTIME_DATABASE_URL: 'postgresql://runtime@db/x',
      STAFF_APPROVAL_DATABASE_URL: 'postgresql://approval@db/x',
      CONTACT_READER_DATABASE_URL: 'postgresql://contact@db/x',
      DOCUMENT_SCANNER_DATABASE_URL: 'postgresql://scanner@db/x',
    }),
  );
  // OUTSIDE-1: the site has its own two logins alone, one that reads and one
  // that keeps baskets, and a file of its own that
  // loads nothing of the application for staff.
  assert.deepEqual(
    Object.keys(
      serviceEnvironment('site', {
        SITE_VISITOR_DATABASE_URL: 'x',
        SITE_GUEST_DATABASE_URL: 'x',
        STAFF_RUNTIME_DATABASE_URL: 'y',
        STAFF_IDENTITY_DATABASE_URL: 'z',
      }),
    ),
    ['SITE_VISITOR_DATABASE_URL', 'SITE_GUEST_DATABASE_URL'],
  );
  assert.match(serviceEntry('site'), /\/site-main\.ts$/u);
  assert.match(serviceEntry('contact'), /\/staff-main\.ts$/u);
  // The worker on its own account may hold every privileged login.
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(staffServices('worker'), {
      STAFF_INSTALLER_DATABASE_URL: 'postgresql://installer@db/postgres',
      PGPASSWORD: 'secret-value',
    }),
  );
  // The child filter uses the same list: a new name is withheld too.
  assert.equal(
    serviceEnvironment('erp', {
      STAFF_SOMETHING_NEW_DATABASE_URL: 'x',
      PGPASSWORD: 'y',
      STAFF_RUNTIME_DATABASE_URL: 'z',
    }).STAFF_SOMETHING_NEW_DATABASE_URL,
    undefined,
  );
});

// OUTSIDE-1: the command starts that file, and says why it does not start.
test('staff site refuses in its own words, and beside no other login', () => {
  const run = (settings: Record<string, string>) =>
    spawnSync(
      process.execPath,
      ['--import', 'tsx', 'apps/api/src/staff-main.ts', 'site'],
      {
        env: {
          PATH: process.env.PATH,
          ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
          ...settings,
        },
        encoding: 'utf8',
        timeout: 60_000,
      },
    );
  const without = run({});
  assert.deepEqual(
    [without.status, without.stdout, without.stderr],
    [1, '', 'The site needs the setting SITE_ORIGIN.\n'],
  );
  const beside = run({
    SITE_ORIGIN: 'https://shop.harbour.test',
    STAFF_RUNTIME_DATABASE_URL: 'postgresql://runtime:hunter2@db/x',
  });
  assert.equal(beside.status, 1);
  assert.match(
    beside.stderr,
    /will not start site while its environment holds STAFF_RUNTIME_DATABASE_URL/u,
  );
  assert.doesNotMatch(beside.stderr, /hunter2/u);
});

// HARDEN-1 review B2: the operator who runs the documented command reads the
// refusal's own sentence, not the generic setup line.
test('the staff services command prints the refusal sentence the operator can act on', () => {
  const run = spawnSync(
    process.execPath,
    ['--import', 'tsx', 'apps/api/src/staff-main.ts', 'services'],
    {
      env: {
        PATH: process.env.PATH,
        // TIME-ZONE-DATA-1: every staff mode checks its zone data first.
        ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
        STAFF_SERVICES: 'identity,erp,worker',
        STAFF_PUBLISHING_DATABASE_URL: 'postgresql://installer:hunter2@db/x',
      },
      encoding: 'utf8',
      timeout: 60_000,
    },
  );
  assert.equal(run.status, 1);
  assert.equal(run.stdout, '');
  assert.match(
    run.stderr,
    /^staff services will not start the worker beside identity, erp under one operating-system account: .*Run the worker as its own service under its own account .*STAFF_SERVICES_SHARED_ACCOUNT=accept-worker-beside-internet-facing to accept the risk\.\n$/u,
    'the operator was not told why staff services refused',
  );
  assert.doesNotMatch(run.stderr, /hunter2|Check the configured realm/u);
});

test('the supervisor refuses the unsafe combination before it starts any process', async () => {
  const { superviseStaffServices } =
    await import('../../apps/api/src/staff-services.js');
  await assert.rejects(
    superviseStaffServices({ STAFF_SERVICES: 'identity,erp,worker' }),
    /will not start the worker beside identity, erp/u,
  );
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
      env: {
        PATH: process.env.PATH,
        // TIME-ZONE-DATA-1: every staff mode checks its zone data first.
        ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
        STAFF_SERVICES: 'worker',
        ...environment,
      },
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
          // TIME-ZONE-DATA-1: every staff mode checks its zone data first.
          ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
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

// HARDEN-1 r2 M2 (BATCH-248A): libpq's password and service files in the
// account's home are refused beside an internet-facing service, by name.
test('a libpq password or service file in the home refuses an internet-facing service, naming the file', () => {
  const seen = new Set(['/home/erp/.pgpass']);
  const refusal = () =>
    assertSeparateWorkerAccount(['identity', 'erp'], {}, '/home/erp', (path) =>
      seen.has(path),
    );
  assert.throws(
    refusal,
    (error: Error) =>
      error instanceof StaffServicesRefusal &&
      error.message.includes('/home/erp/.pgpass') &&
      !error.message.includes('.pg_service.conf'),
    'a libpq password file beside an internet-facing service was accepted',
  );
  seen.add('/home/erp/.pg_service.conf');
  assert.throws(refusal, /\/home\/erp\/\.pg_service\.conf/u);
  // The worker's own account may keep them; so may an accepted shared one.
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(['worker'], {}, '/home/erp', () => true),
  );
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(
      ['erp'],
      { STAFF_SERVICES_SHARED_ACCOUNT: SHARED_ACCOUNT_ACCEPTANCE },
      '/home/erp',
      () => true,
    ),
  );
  assert.doesNotThrow(() =>
    assertSeparateWorkerAccount(['erp'], {}, '/home/erp', () => false),
  );
});

// HARDEN-1 r2 M1 (BATCH-248A): with no worker listed the supervisor says at
// start that nothing approved goes live until a worker runs.
test('a composition without the worker says that nothing goes live until one runs', () => {
  assert.match(
    noWorkerNotice(['identity', 'erp']) ?? '',
    /^STAFF_SERVICES_NO_WORKER .*nothing goes live, until STAFF_SERVICES=worker runs/u,
  );
  assert.equal(noWorkerNotice(['worker']), undefined);
  assert.equal(noWorkerNotice(['identity', 'erp', 'worker']), undefined);
  // BATCH-249B: the retention sweeps run in the worker, so they stop too.
  assert.match(
    noWorkerNotice(['identity', 'erp']) ?? '',
    /retention sweeps of confirmation grants and Task journals do not run/u,
  );
});

// BATCH-249B: a workflow worker login that cannot connect stops the sweeps
// with one plain line; the activation worker is not stopped.
test('a sweep login that cannot connect is reported once and the worker runs on without the sweeps', async () => {
  const { openStaffSweepsOrNone } =
    await import('../../apps/api/src/staff-sweeps.js');
  const lines: string[] = [];
  const sweeps = await openStaffSweepsOrNone(
    'postgres://publisher@db/erp',
    undefined,
    (line) => lines.push(line),
    () => Promise.reject(new Error('password authentication failed')),
  );
  assert.equal(lines.length, 1);
  assert.match(
    lines[0]!,
    /^STAFF_SWEEPS_UNAVAILABLE .*retention sweeps .* do not run.*password authentication failed.*activation worker runs on/u,
  );
  await sweeps.poll(() => assert.fail('a sweep ran without its login'));
  await sweeps.close();
  assert.equal(lines.length, 1);
});

test('sessions from outside are looked at by a clock of their own, one look at a time', async () => {
  const { watchOutsideSessions } =
    await import('../../apps/api/src/staff-sweeps.js');
  const lines: string[] = [];
  let looks = 0;
  let inside = 0;
  const pool = {
    async query(sql: string) {
      assert.equal(sql, 'SELECT platform.outside_sessions_end() AS ended');
      inside += 1;
      assert.equal(inside, 1);
      await new Promise((resolve) => setTimeout(resolve, 15));
      inside -= 1;
      looks += 1;
      if (looks < 3) throw new Error('database unreachable');
      return { rows: [{ ended: looks === 3 ? 2 : 0 }] };
    },
  };
  const watch = watchOutsideSessions(
    pool as never,
    (line) => lines.push(line),
    5,
  );
  while (looks < 5) await new Promise((resolve) => setTimeout(resolve, 5));
  await watch.close();
  const [then, still] = [looks, inside];
  await new Promise((resolve) => setTimeout(resolve, 40));
  assert.deepEqual([looks, still], [then, 0]);
  assert.deepEqual(lines, [
    'STAFF_OUTSIDE_SESSIONS_FAILED {"reason":"database unreachable"}\n',
    'STAFF_OUTSIDE_SESSIONS_ENDED 2\n',
  ]);
});

test('after each look for small copies the loop rests ten times as long as it took, and never under five seconds with nothing to do', async () => {
  const { watchOutsidePictures } =
    await import('../../apps/api/src/staff-sweeps.js');
  const lines: string[] = [];
  const rests: number[] = [];
  const looks = [
    { busy: false, took: 20, failed: [] },
    { busy: true, took: 20, failed: [] },
    { busy: true, took: 900, failed: [] },
    { busy: false, took: 900, failed: [] },
    { busy: false, took: 0, failed: [], broke: 'database unreachable' },
    { busy: true, took: 30, failed: [], broke: 'database unreachable' },
    { busy: false, took: 1, failed: [{ door: 'one', number: '42P01' }] },
    { busy: false, took: 1, failed: [], broke: 'again' },
  ];
  let inside = 0;
  let calledOff = false;
  let working: () => void = () => undefined;
  const last = new Promise<void>((resolve) => {
    working = resolve;
  });
  const watch = watchOutsidePictures(
    {} as never,
    (line) => lines.push(line),
    async (signal) => {
      inside += 1;
      assert.equal(inside, 1);
      try {
        const next = looks.shift();
        if (next) return next;
        // One that takes long, until the worker is told to end.
        working();
        await new Promise<void>((resolve) =>
          signal!.addEventListener('abort', () => resolve(), { once: true }),
        );
        calledOff = true;
        return { busy: true, took: 0, failed: [], broke: 'called off' };
      } finally {
        inside -= 1;
      }
    },
    async (milliseconds) => {
      rests.push(milliseconds);
    },
  );
  await last;
  await watch.close();
  assert.equal(calledOff, true);
  assert.equal(inside, 0);
  assert.deepEqual(
    rests.slice(0, 9),
    [5_000, 5_000, 200, 9_000, 9_000, 5_000, 5_000, 5_000, 5_000],
  );
  assert.deepEqual(lines, [
    'STAFF_OUTSIDE_PICTURES_FAILED {"reason":"database unreachable"}\n',
    'STAFF_OUTSIDE_PICTURES_DOOR_FAILED {"door":"one","number":"42P01"}\n',
    'STAFF_OUTSIDE_PICTURES_FAILED {"reason":"again"}\n',
  ]);
});

test('one look counts what the database worked and not the work on a picture, and a picture that fails holds up no other', async () => {
  const { outsidePictureLooks } =
    await import('../../packages/postgres-provider/src/outside-pictures.js');
  let clock = 0;
  const asked: string[] = [];
  const picture = (record: string | null) => ({
    door: 'one',
    on_field: 'f',
    on_after: 'r',
    next_door: 'two',
    failed: null,
    record,
  });
  let due = [picture('a'), picture('b'), picture('c')];
  const pool = {
    query: async (text: string, values: unknown[]) => {
      clock += 7;
      const name = /outside_picture_(\w+)/u.exec(text)![1]!;
      asked.push([name, ...values.slice(0, 3)].map(String).join(' '));
      return { rows: name === 'due' ? due : [] };
    },
  };
  const look = outsidePictureLooks(
    pool as never,
    async () => {
      clock += 6_000;
      return { why: 'kind' };
    },
    () => clock,
  );
  // The third is not begun: ten seconds have gone to the first two.
  assert.deepEqual(await look(), { busy: true, took: 28, failed: [] });
  assert.deepEqual(asked.splice(0), [
    'gone null null null',
    'due null null null',
    'keep one a undefined',
    'keep one b undefined',
  ]);
  due = [{ ...picture(null), door: 'two', next_door: 'one' }];
  assert.deepEqual(await look(), { busy: false, took: 14, failed: [] });
  due = [picture(null)];
  await look();
  // Each door goes on where it stood.
  assert.deepEqual(
    asked.filter((one) => one.startsWith('due')),
    ['due two null null', 'due one f r'],
  );
});

test('a look that breaks as a whole goes on at another door and another company', async () => {
  const { outsidePictureLooks } =
    await import('../../packages/postgres-provider/src/outside-pictures.js');
  const doors = ['1', '5', 'f'].map(
    (n) => n.repeat(8) + '-0000'.repeat(3) + '-' + n.repeat(12),
  );
  const companies = ['2', '8'].map((n) => ({
    tenant: n.repeat(8) + '-0000'.repeat(3) + '-' + '0'.repeat(12),
    environment: doors[0]!,
    company: doors[0]!,
  }));
  /** As SQL finds them: the first from there on, and after the last the first. */
  const from = <T>(all: readonly T[], is: (one: T) => boolean) =>
    all.find(is) ?? all[0]!;
  let slow: readonly string[] = [];
  let asked: string[] = [];
  const pool = {
    query: async (text: string, [at, , , last]: (string | null)[]) => {
      const gone = text.includes('outside_picture_gone');
      const door = from(doors, (one) => one >= (at ?? ''));
      const of = from(companies, ({ tenant }) =>
        last === null || !at ? true : tenant > at,
      );
      const name = gone ? of.tenant : door;
      asked.push(name);
      if (slow.includes(name)) throw new Error('statement timeout');
      return {
        rows: [
          gone
            ? {
                ...of,
                on_after: 'ffffffff-ffff-ffff-ffff-ffffffffffff',
                gone: 0,
                doors: [],
                door: null,
                failed: null,
              }
            : {
                door,
                on_field: null,
                on_after: null,
                next_door: from(doors, (one) => one > door),
                failed: null,
                record: null,
              },
        ],
      };
    },
  };
  for (const one of [...doors, ...companies.map(({ tenant }) => tenant)]) {
    slow = [one];
    asked = [];
    const look = outsidePictureLooks(pool as never);
    let broke = 0;
    for (let n = 0; n < 600; n += 1) if ((await look()).broke) broke += 1;
    // It is asked again at its turn, and never holds up the others. Where
    // nobody knows which one broke, the next place is any, hence so many looks.
    assert.ok(broke > 0 && broke < 450, `${one} broke ${String(broke)} of 600`);
    for (const other of [...doors, ...companies.map(({ tenant }) => tenant)])
      assert.ok(
        asked.filter((name) => name === other).length > 20,
        `${other} waits behind ${one}`,
      );
  }
});
