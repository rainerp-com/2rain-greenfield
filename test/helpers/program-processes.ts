/**
 * PROGRAMS-APPS-SIGNED-1: the two processes of the door for apps, started as a
 * server starts them: `staff door` and `staff answer`, each a process of its own
 * with its own settings and nothing of the test's. An app calls over TLS.
 */
import assert from 'node:assert/strict';
import { execFile, spawn } from 'node:child_process';
import {
  cp,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { request } from 'node:https';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

import { writeCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import type { Installed } from './installed-design.js';

const HOST = 'apps.harbour.test';

export interface AppSaid {
  readonly status: number;
  readonly body: {
    readonly error?: string;
    readonly records?: readonly {
      readonly id: string;
      readonly revision: number;
      readonly values: Readonly<Record<string, unknown>>;
    }[];
    readonly record?: string;
    readonly revision?: number;
    readonly ask?: string;
    readonly stands?: string;
    readonly asks?: readonly {
      readonly ask: string;
      readonly stands: string;
      readonly record?: string;
    }[];
  };
}
export type AppPart = 'list' | 'do' | 'ask' | 'asks' | 'withdraw';

/** One mode of `staff-main.ts`, with these settings and no other. */
export function staffMode(
  mode: 'door' | 'answer',
  settings: Readonly<Record<string, string>>,
) {
  const child = spawn(
    process.execPath,
    ['--import', 'tsx', 'apps/api/src/staff-main.ts', mode],
    {
      env: {
        PATH: process.env.PATH,
        ICU_TIMEZONE_FILES_DIR:
          process.env.ICU_TIMEZONE_FILES_DIR ??
          join(process.cwd(), 'zone-data/icu'),
        ...settings,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    },
  );
  let said = '';
  for (const stream of [child.stdout, child.stderr])
    stream.on('data', (part) => (said += String(part)));
  const ended = new Promise<number | null>((resolve) =>
    // Not `exit`: its last words may still be on their way then.
    child.once('close', (code) => resolve(code)),
  );
  return {
    said: () => said,
    /** What it ended with, once it ended by itself. */
    ended,
    /** Waits until it says that it listens; fails when it ends before. */
    async started(word: string) {
      for (const until = Date.now() + 60_000; !said.includes(word);) {
        assert.equal(child.exitCode, null, `staff ${mode} ended: ${said}`);
        assert.ok(Date.now() < until, `staff ${mode} did not start: ${said}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    },
    /** Ended as a server that fails ends it. */
    async kill() {
      child.kill('SIGKILL');
      await ended;
    },
    async stop() {
      if (child.exitCode === null && child.signalCode === null)
        child.kill('SIGTERM');
      const late = setTimeout(() => child.kill('SIGKILL'), 15_000);
      await ended;
      clearTimeout(late);
    },
  };
}

/** The files of a release that is installed, as a server has them: whoever drafts
 * and whoever makes live work from the application that this company has. */
export async function releaseFiles(initial: Installed) {
  const folder = await mkdtemp(join(tmpdir(), 'release-'));
  const from = 'apps/web/release';
  for (const name of await readdir(from))
    if (!name.startsWith('app.'))
      await cp(join(from, name), join(folder, name), { recursive: true });
  const authored = join(folder, 'app.authored.json');
  const compiled = join(folder, 'app.compiled');
  await writeFile(authored, JSON.stringify(initial.authored));
  writeCompiledRelease(compiled, initial.compiled);
  return {
    settings: {
      STAFF_AUTHORED_APPLICATION_FILE: authored,
      STAFF_COMPILED_APPLICATION_FILE: compiled,
    },
    clear: () => rm(folder, { recursive: true, force: true }),
  };
}

/** A certificate, a place for the socket, and the settings of both. */
export async function programPlace(databaseUrl: (user: string) => string) {
  const folder = await mkdtemp(join(tmpdir(), 'programs-'));
  const at = (name: string) => join(folder, name);
  await promisify(execFile)('openssl', [
    ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1'],
    ...['-keyout', at('key'), '-out', at('cert')],
    ...['-subj', `/CN=${HOST}`, '-addext', `subjectAltName=DNS:${HOST}`],
  ]);
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, '127.0.0.1', () => {
      const free = (probe.address() as AddressInfo).port;
      probe.close(() => resolve(free));
    });
  });
  const ca = await readFile(at('cert'));
  return {
    settings: {
      door: {
        PROGRAM_DOOR_DATABASE_URL: databaseUrl('north_star_door'),
        PROGRAM_ANSWER_SOCKET: at('answer.sock'),
        PROGRAM_DOOR_ORIGIN: `https://${HOST}:${String(port)}`,
        PROGRAM_DOOR_TLS_KEY_FILE: at('key'),
        PROGRAM_DOOR_TLS_CERT_FILE: at('cert'),
      },
      answer: {
        PROGRAM_ANSWER_DATABASE_URL: databaseUrl('north_star_program'),
        PROGRAM_ANSWER_SOCKET: at('answer.sock'),
      },
    },
    /** One call of an app, from outside. */
    call: (address: string, key: string, part: AppPart, asked: unknown) =>
      new Promise<AppSaid>((resolve, reject) => {
        const sent = request(
          {
            host: '127.0.0.1',
            port,
            servername: HOST,
            ca,
            agent: false,
            method: 'POST',
            path: `/v1/${address}/${part}`,
            headers: { host: HOST, authorization: `Bearer ${key}` },
          },
          (reply) => {
            const parts: Buffer[] = [];
            reply.on('data', (one: Buffer) => parts.push(one));
            reply.on('error', reject);
            reply.on('end', () =>
              resolve({
                status: reply.statusCode!,
                body: JSON.parse(
                  Buffer.concat(parts).toString('utf8'),
                ) as AppSaid['body'],
              }),
            );
          },
        );
        sent.on('error', reject);
        sent.end(JSON.stringify(asked));
      }),
    clear: () => rm(folder, { recursive: true, force: true }),
  };
}
export type ProgramPlace = Awaited<ReturnType<typeof programPlace>>;

/** Both processes, listening. */
export async function startPrograms(place: ProgramPlace) {
  const answer = staffMode('answer', place.settings.answer);
  const door = staffMode('door', place.settings.door);
  const stop = async () => {
    await Promise.all([door.stop(), answer.stop()]);
  };
  try {
    await Promise.all([
      answer.started('PROGRAM_ANSWER_STARTED'),
      door.started('PROGRAM_DOOR_STARTED'),
    ]);
  } catch (error) {
    await stop();
    throw error;
  }
  return { door, answer, said: () => door.said() + answer.said(), stop };
}
