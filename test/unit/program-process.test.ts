/**
 * PROGRAMS-APPS-SIGNED-1: what `staff door` and `staff answer` refuse before they
 * listen, each in one sentence that holds no value of a setting, and all that the
 * process on the internet loads.
 */
import assert from 'node:assert/strict';
import type { IncomingMessage, ServerResponse } from 'node:http';
import test from 'node:test';

import {
  doorSettings,
  startDoor,
  toldOnce,
} from '../../apps/api/src/door-main.js';
import { programDoorHandler } from '../../apps/api/src/program-door.js';
import {
  assertAlone,
  assertProgramsOpen,
  PROGRAM_SETTINGS,
} from '../../apps/api/src/program-process.js';
import {
  assertSeparateWorkerAccount,
  serviceEntry,
  serviceEnvironment,
  SHARED_ACCOUNT_ACCEPTANCE,
  staffServices,
} from '../../apps/api/src/staff-services.js';
import { loadedBy } from '../helpers/loaded-by.js';
import { staffMode } from '../helpers/program-processes.js';

const DOOR = {
  PROGRAM_DOOR_DATABASE_URL: 'postgresql://door:hunter2@db/x',
  PROGRAM_ANSWER_SOCKET: '/run/erp-apps/answer.sock',
  PROGRAM_DOOR_ORIGIN: 'https://apps.harbour.test',
  PROGRAM_DOOR_TLS_KEY_FILE: '/nonexistent/key',
  PROGRAM_DOOR_TLS_CERT_FILE: '/nonexistent/cert',
};

test('the front refuses what it cannot stand behind, and says which setting', async () => {
  assert.equal(doorSettings(DOOR).origin.host, 'apps.harbour.test');
  for (const [more, says] of [
    [
      { PROGRAM_DOOR_ORIGIN: 'http://apps.harbour.test' },
      /PROGRAM_DOOR_ORIGIN/u,
    ],
    [
      { PROGRAM_DOOR_ORIGIN: 'https://apps.harbour.test/v1' },
      /PROGRAM_DOOR_ORIGIN/u,
    ],
    [{ PROGRAM_DOOR_ORIGIN: ' ' }, /needs the setting PROGRAM_DOOR_ORIGIN/u],
    [{ PROGRAM_ANSWER_SOCKET: 'answer.sock' }, /a whole path/u],
    [
      { PROGRAM_DOOR_PROXY_ADDRESSES: '10.0.0.1, all' },
      /a list of IP addresses/u,
    ],
    [
      { STAFF_RUNTIME_DATABASE_URL: 'postgresql://r:hunter3@db/x' },
      /holds STAFF_RUNTIME_DATABASE_URL/u,
    ],
    [{ PGPASSWORD: 'hunter3' }, /holds PGPASSWORD/u],
    [
      { PROGRAM_ANSWER_DATABASE_URL: 'postgresql://a:hunter3@db/x' },
      /holds PROGRAM_ANSWER_DATABASE_URL/u,
    ],
  ] as const)
    await assert.rejects(
      startDoor({ ...DOOR, ...more }),
      (error: Error) =>
        error.name === 'ProgramProcessRefusal' &&
        says.test(error.message) &&
        !error.message.includes('hunter'),
      JSON.stringify(Object.keys(more)),
    );
  assert.throws(
    () => assertAlone('answer', { PROGRAM_DOOR_DATABASE_URL: 'x' }),
    /staff answer does not start while its environment holds PROGRAM_DOOR_DATABASE_URL/u,
  );
  // The key of another service, and what libpq reads without any setting.
  for (const key of ['ANTHROPIC_API_KEY', 'SITE_TLS_KEY_FILE'])
    assert.throws(
      () => assertAlone('door', { [key]: 'hunter3' }),
      new RegExp(`holds ${key}\\.`, 'u'),
    );
  assert.throws(
    () =>
      assertAlone('door', {}, '/home/apps', (path) => path.endsWith('.pgpass')),
    /holds \/home\/apps\/\.pgpass:/u,
  );
});

test('only a login that is itself, in a store that people sign in to, with the word on', async () => {
  const pool = (itself: boolean, open: boolean, signs: boolean) =>
    ({
      query: async (text: string) => ({
        rows: /programs_here/u.test(text) ? [{ open, signs }] : [{ itself }],
      }),
    }) as never;
  const asked = (...of: [boolean, boolean, boolean]) =>
    assertProgramsOpen('door', 'north_star_door', pool(...of));
  await asked(true, true, true);
  await assert.rejects(asked(false, true, true), /as north_star_door alone/u);
  await assert.rejects(asked(true, true, false), /with a passkey\.$/u);
  await assert.rejects(
    asked(true, false, true),
    /are not open in this database\. .* and no setting does\.$/u,
  );
});

test('neither stands beside another service, and no setting accepts it', () => {
  const accepted = { STAFF_SERVICES_SHARED_ACCOUNT: SHARED_ACCOUNT_ACCEPTANCE };
  for (const listed of ['door,answer', 'identity,erp,answer', 'door,worker'])
    assert.throws(
      () => assertSeparateWorkerAccount(staffServices(listed), accepted),
      /will not start the (?:door|answer) beside another service/u,
      listed,
    );
  for (const service of ['door', 'answer'] as const) {
    assert.throws(
      () =>
        assertSeparateWorkerAccount(
          [service],
          { ...accepted, STAFF_PUBLISHING_DATABASE_URL: 'x' },
          '/home/apps',
          () => false,
        ),
      new RegExp(`will not start ${service} while`, 'u'),
    );
    const everything = Object.fromEntries(
      [
        ...PROGRAM_SETTINGS.door,
        ...PROGRAM_SETTINGS.answer,
        'STAFF_TENANT_ID',
        'STAFF_RUNTIME_DATABASE_URL',
        'HOME',
      ].map((name) => [name, 'x']),
    );
    assert.deepEqual(
      Object.keys(serviceEnvironment(service, everything)).sort(),
      [...PROGRAM_SETTINGS[service]].sort(),
    );
  }
  assert.match(serviceEntry('door'), /\/door-main\.ts$/u);
  assert.match(serviceEntry('answer'), /\/staff-main\.ts$/u);
});

test('the commands say why they do not start, in one line', async () => {
  const [door, answer, beside] = [
    staffMode('door', {}),
    staffMode('answer', {}),
    staffMode('answer', {
      PROGRAM_ANSWER_DATABASE_URL: 'postgresql://a:hunter2@db/x',
      STAFF_RUNTIME_DATABASE_URL: 'postgresql://r:hunter2@db/x',
    }),
  ];
  assert.deepEqual(
    [await door.ended, await answer.ended, await beside.ended],
    [1, 1, 1],
  );
  const keyed = staffMode('answer', { ANTHROPIC_API_KEY: 'hunter2' });
  assert.equal(await keyed.ended, 1);
  assert.match(
    keyed.said(),
    /^staff answer does not start while its environment holds ANTHROPIC_API_KEY\. [^\n]*\n$/u,
  );
  assert.equal(
    door.said(),
    'staff door needs the setting PROGRAM_DOOR_ORIGIN.\n',
  );
  assert.equal(
    answer.said(),
    'staff answer needs the setting PROGRAM_ANSWER_SOCKET.\n',
  );
  assert.equal(
    beside.said(),
    'staff answer does not start while its environment holds STAFF_RUNTIME_DATABASE_URL. Run it under an account of its own, with its own settings alone.\n',
  );
});

test('a server in front that does not say who calls is told of, and nobody is counted for it', async () => {
  const told: string[] = [];
  let now = 0;
  const say = toldOnce(
    (line) => told.push(line),
    () => now,
  );
  const handler = programDoorHandler({
    pool: { query: () => assert.fail('the database was asked') } as never,
    answerSocket: '/nonexistent',
    from: () => null,
    failed: say,
  });
  const answers: number[] = [];
  const knock = async () => {
    handler(
      { headers: {}, url: '/', method: 'POST' } as IncomingMessage,
      {
        writeHead: (status: number) => answers.push(status),
        end: () => undefined,
      } as unknown as ServerResponse<IncomingMessage> & {
        req: IncomingMessage;
      },
    );
    await new Promise((resolve) => setImmediate(resolve));
  };
  await knock();
  await knock();
  now = 60_000;
  await knock();
  assert.deepEqual(answers, [503, 503, 503]);
  assert.deepEqual(told, [
    'PROGRAM_DOOR_FAILED {"what":"proxy"}\n',
    'PROGRAM_DOOR_FAILED {"what":"proxy"}\n',
  ]);
});

test('the process on the internet loads what is on this list and nothing else', () => {
  assert.deepEqual(loadedBy('apps/api/src/door-main.ts'), [
    'apps/api/src/client-address.ts',
    'apps/api/src/database-settings.ts',
    'apps/api/src/door-main.ts',
    'apps/api/src/program-door.ts',
    'apps/api/src/program-process.ts',
    'apps/api/src/provider-settings.ts',
    'apps/api/src/site-limits.ts',
    'apps/api/src/site-server.ts',
    'apps/web/src/outside-seek.ts',
    'node:crypto',
    'node:fs',
    'node:fs/promises',
    'node:http',
    'node:https',
    'node:net',
    'node:os',
    'node:path',
    'node:url',
    'packages/postgres-provider/src/pool-client-errors.ts',
    'packages/runtime/src/program-call.ts',
    'pg',
  ]);
});
