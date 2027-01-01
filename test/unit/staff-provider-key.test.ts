import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  isProviderSetting,
  takeProviderSettings,
} from '../../apps/api/src/provider-settings.js';
import {
  SERVICE_DATABASE_SETTINGS,
  serviceEnvironment,
  SERVICES_ALONE,
  SHARED_ACCOUNT_ACCEPTANCE,
  type StaffService,
} from '../../apps/api/src/staff-services.js';

// SIGNIN-KEY-1 (A0). Made-up values: no key is used or needed here.
const KEYS = {
  ANTHROPIC_API_KEY: 'made-up-key',
  ANTHROPIC_AUTH_TOKEN: 'made-up-token',
  ANTHROPIC_BASE_URL: 'http://127.0.0.1:9',
  OPENAI_API_KEY: 'made-up-other-key',
  CLUADE_API_KEY: 'made-up-file-key',
  NORTH_STAR_AGENT_KEY_FILE: '/made/up/key-file',
};
const all = Object.keys(SERVICE_DATABASE_SETTINGS) as StaffService[];

test('the key of the AI provider is given to the ERP service and to no other', () => {
  const given = { ...KEYS, STAFF_TENANT_ID: 'tenant', PATH: '/bin' };
  for (const service of all) {
    const child = serviceEnvironment(service, given);
    assert.deepEqual(
      Object.keys(child).filter((key) => Object.hasOwn(KEYS, key)),
      service === 'erp' ? Object.keys(KEYS) : [],
      `${service} was given the wrong provider settings`,
    );
    // OUTSIDE-1: the site is told what it names itself, and no realm; nor are
    // the two processes for apps of others.
    assert.equal(
      child.STAFF_TENANT_ID,
      ['site', 'door', 'answer'].includes(service) ? undefined : 'tenant',
    );
  }
  // A provider nobody named yet is withheld too.
  assert.ok(isProviderSetting('SOME_NEW_PROVIDER_API_KEY'));
  assert.ok(!isProviderSetting('STAFF_ERP_ASSISTANT'));
});

test('a staff process takes the provider settings out of its own environment', () => {
  const environment: NodeJS.ProcessEnv = { ...KEYS, PATH: '/bin' };
  assert.deepEqual(takeProviderSettings(environment), KEYS);
  assert.deepEqual(environment, { PATH: '/bin' });
});

/** Runs inside every staff process before the program does. */
const probe =
  'data:text/javascript,' +
  encodeURIComponent(
    `const mode = process.argv[2];
     const held = () => Object.keys(process.env).filter((k) => ${JSON.stringify(Object.keys(KEYS))}.includes(k)).sort();
     const tell = (when, keys) => process.stdout.write('\\nHELD ' + JSON.stringify({ mode, when, keys }) + '\\n');
     tell('start', held());
     process.on('exit', () => tell('end', held()));`,
  );

test('the running services: only the ERP process is started with the key, and none keeps it in its environment', async () => {
  // CODE-ROOM-1, OUTSIDE-1: each that runs beside no other is started by itself.
  await Promise.all(
    [
      all.filter((one) => !SERVICES_ALONE[one]),
      ...all.filter((one) => SERVICES_ALONE[one]).map((one) => [one]),
    ].map(started),
  );
});

async function started(services: readonly StaffService[]) {
  const child = spawn(
    process.execPath,
    [
      '--import',
      'tsx',
      '--import',
      probe,
      'apps/api/src/staff-main.ts',
      'services',
    ],
    {
      env: {
        PATH: process.env.PATH,
        ICU_TIMEZONE_FILES_DIR: process.env.ICU_TIMEZONE_FILES_DIR,
        HOME: '/nonexistent',
        STAFF_SERVICES: services.join(','),
        STAFF_SERVICES_SHARED_ACCOUNT: SHARED_ACCOUNT_ACCEPTANCE,
        // OPEN-FOUR-1: without both, the reader of files stops the supervisor.
        ...(services.includes('files') && {
          NORTH_STAR_FILE_TEXT: 'on',
          NORTH_STAR_FILE_TEXT_DATABASE_URL:
            'postgresql://north_star_file_reader@127.0.0.1:1/none',
        }),
        ...KEYS,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let output = '';
  child.stdout.on('data', (chunk) => (output += String(chunk)));
  child.stderr.on('data', (chunk) => (output += String(chunk)));
  const exit = new Promise((resolve) => child.once('exit', resolve));
  const held = () =>
    [...output.matchAll(/^HELD (.*)$/gmu)].map(
      ([, line]) =>
        JSON.parse(line!) as { mode: string; when: string; keys: string[] },
    );
  try {
    // Without a realm each service refuses its setup and ends at once.
    const deadline = Date.now() + 60_000;
    while (
      !services.every((mode) =>
        held().some((line) => line.mode === mode && line.when === 'end'),
      )
    ) {
      assert.ok(Date.now() < deadline, 'not every service started: ' + output);
      assert.equal(child.exitCode, null, output);
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  } finally {
    child.kill('SIGTERM');
    await exit;
  }
  for (const { mode, when, keys } of held())
    assert.deepEqual(
      keys,
      when === 'start' && ['erp', 'services'].includes(mode)
        ? Object.keys(KEYS).sort()
        : [],
      `${mode} held provider settings at its ${when}`,
    );
  assert.doesNotMatch(output, /made-up/u, 'a value was printed');
}
