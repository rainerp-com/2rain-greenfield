import { readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:https';
import { isAbsolute } from 'node:path';
import { pathToFileURL } from 'node:url';

import pg from 'pg';

import { survivePoolClientErrors } from '../../../packages/postgres-provider/src/pool-client-errors.js';
import { canonicalAddress, clientAddressOf } from './client-address.js';
import { DOOR_CONNECTIONS, programDoorHandler } from './program-door.js';
import {
  assertAlone,
  assertProgramsOpen,
  ProgramProcessRefusal,
  programSetting,
} from './program-process.js';
import { boundServer } from './site-server.js';

/**
 * PROGRAMS-APPS-SIGNED-1, `staff door`: the front of the door for apps of
 * others, a process of its own that the internet reaches. It is started from
 * this file, so that nothing of the application for staff is loaded beside what
 * strangers send: `test/unit/program-process.test.ts` holds the closed list.
 *
 * It listens only where programs are open (`program-process.ts`). No
 * installation starts it, and its login has no password until somebody sets one.
 */
export interface DoorSettings {
  readonly origin: URL;
  readonly answerSocket: string;
  readonly proxies: ReadonlySet<string>;
}
/** What must hold before a file is read or a database asked. */
export function doorSettings(environment: NodeJS.ProcessEnv): DoorSettings {
  assertAlone('door', environment);
  const text = programSetting('door', environment, 'PROGRAM_DOOR_ORIGIN');
  const origin = URL.canParse(text) ? new URL(text) : null;
  if (origin?.protocol !== 'https:' || origin.origin !== text)
    throw new ProgramProcessRefusal(
      'PROGRAM_DOOR_ORIGIN is the address of the door alone, such as https://apps.harbour.test.',
    );
  const answerSocket = programSetting(
    'door',
    environment,
    'PROGRAM_ANSWER_SOCKET',
  );
  if (!isAbsolute(answerSocket))
    throw new ProgramProcessRefusal(
      'PROGRAM_ANSWER_SOCKET is a whole path, from the root of the server.',
    );
  const proxies = (environment.PROGRAM_DOOR_PROXY_ADDRESSES ?? '')
    .split(',')
    .map((one) => one.trim())
    .filter(Boolean)
    .map((one) => {
      const address = canonicalAddress(one);
      if (address) return address;
      throw new ProgramProcessRefusal(
        'PROGRAM_DOOR_PROXY_ADDRESSES is a list of IP addresses with commas between.',
      );
    });
  return { origin, answerSocket, proxies: new Set(proxies) };
}

/** Says at most once a minute what does not work, and never whose call it was. */
export function toldOnce(
  write: (line: string) => void,
  now: () => number = () => performance.now(),
): (what: string) => void {
  const told = new Map<string, number>();
  return (what) => {
    const last = told.get(what);
    if (last !== undefined && now() - last < 60_000) return;
    told.set(what, now());
    write(`PROGRAM_DOOR_FAILED ${JSON.stringify({ what })}\n`);
  };
}

/** Starts it; `stop` ends it, after the calls it is answering. */
export async function startDoor(environment: NodeJS.ProcessEnv): Promise<{
  readonly stop: () => Promise<void>;
}> {
  const { origin, answerSocket, proxies } = doorSettings(environment);
  const keyFile = programSetting(
    'door',
    environment,
    'PROGRAM_DOOR_TLS_KEY_FILE',
  );
  const connectionString = programSetting(
    'door',
    environment,
    'PROGRAM_DOOR_DATABASE_URL',
  );
  const [key, cert] = await Promise.all([
    readFile(keyFile),
    readFile(programSetting('door', environment, 'PROGRAM_DOOR_TLS_CERT_FILE')),
  ]);
  if ((await stat(keyFile)).mode & 0o077)
    process.stderr.write(
      'The file of PROGRAM_DOOR_TLS_KEY_FILE can be read by others than the account of the door. Let that account alone read it.\n',
    );
  const pool = survivePoolClientErrors(
    new pg.Pool({
      connectionString,
      // One less than the login has, for a start beside a stop.
      max: 4,
      statement_timeout: 5_000,
      query_timeout: 6_000,
      connectionTimeoutMillis: 5_000,
    }),
  );
  try {
    await assertProgramsOpen('door', 'north_star_door', pool);
    const server = createServer(
      { ...DOOR_CONNECTIONS.times, key, cert },
      programDoorHandler({
        pool,
        answerSocket,
        from: clientAddressOf(proxies),
        failed: toldOnce((line) => process.stderr.write(line)),
      }),
    );
    const { stop } = boundServer(server, proxies, DOOR_CONNECTIONS.bounds);
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(
        Number(origin.port || 443),
        environment.PROGRAM_DOOR_BIND_ADDRESS?.trim() || '127.0.0.1',
        resolve,
      );
    });
    return {
      stop: async () => {
        await stop();
        await pool.end();
      },
    };
  } catch (error) {
    await pool.end();
    throw error;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  startDoor(process.env).then(
    ({ stop }) => {
      process.stdout.write('PROGRAM_DOOR_STARTED\n');
      for (const signal of ['SIGINT', 'SIGTERM'] as const)
        process.once(signal, () => void stop());
    },
    (error: unknown) => {
      process.stderr.write(
        error instanceof ProgramProcessRefusal
          ? `${error.message}\n`
          : 'staff door did not start. Check its settings, its files and its database login.\n',
      );
      process.exitCode = 1;
    },
  );
