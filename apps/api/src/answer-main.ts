import { chmod, lstat, rm } from 'node:fs/promises';
import { connect } from 'node:net';
import { isAbsolute } from 'node:path';

import pg from 'pg';

import { survivePoolClientErrors } from '../../../packages/postgres-provider/src/pool-client-errors.js';
import { createProgramAnswer } from './program-answer.js';
import {
  assertAlone,
  assertProgramsOpen,
  ProgramProcessRefusal,
  programSetting,
} from './program-process.js';

/**
 * PROGRAMS-APPS-SIGNED-1, `staff answer`: the process behind the door that
 * answers apps. It has no address on any network: the front reaches it by a
 * socket in a folder that the two accounts share. It listens only where programs
 * are open, on its own login, with no other beside it.
 */
/** A socket left by one that was killed goes; one that answers stays, and this
 * process does not start beside it. */
async function clearSocket(path: string): Promise<void> {
  const there = await lstat(path).catch(() => null);
  if (!there) return;
  if (!there.isSocket())
    throw new ProgramProcessRefusal(
      'PROGRAM_ANSWER_SOCKET names a file that is no socket. Nothing was taken away.',
    );
  const lives = await new Promise<boolean>((resolve) => {
    const socket = connect(path);
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => resolve(false));
  });
  if (lives)
    throw new ProgramProcessRefusal(
      'staff answer does not start: another one answers at PROGRAM_ANSWER_SOCKET.',
    );
  await rm(path);
}

export async function startAnswer(environment: NodeJS.ProcessEnv): Promise<{
  readonly stop: () => Promise<void>;
}> {
  assertAlone('answer', environment);
  const connectionString = programSetting(
    'answer',
    environment,
    'PROGRAM_ANSWER_DATABASE_URL',
  );
  const path = programSetting('answer', environment, 'PROGRAM_ANSWER_SOCKET');
  if (!isAbsolute(path))
    throw new ProgramProcessRefusal(
      'PROGRAM_ANSWER_SOCKET is a whole path, from the root of the server.',
    );
  // The login has ten connections: eight to answer, two for refusals.
  const pools = [8, 2].map((max) =>
    survivePoolClientErrors(
      new pg.Pool({ connectionString, max, connectionTimeoutMillis: 10_000 }),
    ),
  );
  const [pool, evidencePool] = pools as [pg.Pool, pg.Pool];
  const ended = () => Promise.all(pools.map((one) => one.end()));
  try {
    await assertProgramsOpen('answer', 'north_star_program', pool);
    await clearSocket(path);
    const server = createProgramAnswer({ pool, evidencePool });
    await new Promise<void>((resolve, reject) => {
      server.once('error', reject);
      server.listen(path, resolve);
    });
    // The folder belongs to this account and to the group of the front.
    await chmod(path, 0o660);
    return {
      // What is being answered may end: a call has 60 seconds.
      stop: async () => {
        await new Promise<void>((resolve) => {
          server.close(() => resolve());
          server.closeIdleConnections();
        });
        await ended();
      },
    };
  } catch (error) {
    await ended();
    throw error;
  }
}
