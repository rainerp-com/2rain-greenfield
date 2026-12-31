/**
 * MAIL-2: a mail server of ours inside the tests that is READ (IMAP). It holds
 * the messages a test puts there, says what it heard, and breaks off, lies and
 * stalls where a test tells it to. It listens on this machine only.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSecureContext, TLSSocket } from 'node:tls';
import { promisify } from 'node:util';

import type { GuardedDialler } from '../../packages/postgres-provider/src/guarded-connection.js';

export const READ_HOST = 'imap.harbour.example';
const LOOKED_UP = '11.22.33.45';

export type ReadStep =
  'greeting' | 'LOGIN' | 'EXAMINE' | 'SEARCH' | 'list' | 'whole' | 'head';
/** What it does at a step instead of the ordinary answer. */
export type ReadTurn =
  | { readonly say: string }
  /** The command's own answer: `NO [UNAVAILABLE] later`. */
  | { readonly end: string }
  | { readonly cut: true }
  | { readonly silent: true }
  /** Waits for the test, then goes on as usual. */
  | { readonly wait: () => Promise<unknown> };

export interface HeldMail {
  readonly uid: number;
  readonly at: Date;
  readonly bytes: Buffer;
  /** What it says of the size, where that is not true. */
  readonly saysSize?: number;
}
export interface StandInReadingServer {
  readonly dialler: GuardedDialler;
  readonly heard: string[];
  readonly dialled: string[];
  readonly turns: Partial<Record<ReadStep, ReadTurn[]>>;
  mails: HeldMail[];
  validity: number;
  next: number;
  addresses: readonly string[];
  password: string;
  /** Puts a message there as it would arrive; its number. */
  put(bytes: Buffer | readonly string[], at?: Date): number;
  close(): Promise<void>;
}

const MONTHS = 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
const two = (value: number) => String(value).padStart(2, '0');
const dated = (at: Date) =>
  `${two(at.getUTCDate())}-${MONTHS[at.getUTCMonth()]!}-${String(at.getUTCFullYear())} ${two(at.getUTCHours())}:${two(at.getUTCMinutes())}:${two(at.getUTCSeconds())} +0000`;

export async function openStandInReadingServer(
  input: { readonly user?: string; readonly certifiedFor?: string } = {},
): Promise<StandInReadingServer> {
  const { user = 'bills@harbour.example', certifiedFor = READ_HOST } = input;
  const directory = await mkdtemp(join(tmpdir(), 'mail-read-stand-in-'));
  const at = (name: string) => join(directory, name);
  await promisify(execFile)('openssl', [
    ...['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2'],
    ...['-keyout', at('key'), '-out', at('cert')],
    ...['-subj', `/CN=${certifiedFor}`],
    ...['-addext', `subjectAltName=DNS:${certifiedFor}`],
  ]);
  const [key, cert] = await Promise.all([
    readFile(at('key')),
    readFile(at('cert'), 'utf8'),
  ]);
  await rm(directory, { recursive: true });
  const secureContext = createSecureContext({ key, cert });
  const sockets = new Set<Socket>();

  const state: StandInReadingServer = {
    heard: [],
    dialled: [],
    turns: {},
    mails: [],
    validity: 7,
    next: 1,
    addresses: [LOOKED_UP],
    password: 'a made-up word',
    dialler: {
      ca: cert,
      lookup: () => Promise.resolve(state.addresses),
      dial: (address, wanted) => {
        state.dialled.push(`${address}:${String(wanted)}`);
        const { port } = server.address() as { port: number };
        return connect({ host: '127.0.0.1', port });
      },
    },
    put(bytes, when = new Date()) {
      const uid = state.next;
      state.next += 1;
      state.mails.push({
        uid,
        at: when,
        bytes: Buffer.isBuffer(bytes)
          ? bytes
          : Buffer.from((bytes as readonly string[]).join('\r\n'), 'latin1'),
      });
      return uid;
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };

  const converse = (socket: Socket) => {
    socket.on('error', () => undefined);
    let waiting = Buffer.alloc(0);
    let wake: (() => void) | null = null;
    const say = (line: string | Buffer) => {
      if (socket.destroyed) return;
      socket.write(line);
      if (typeof line === 'string') socket.write('\r\n');
    };
    const more = () =>
      new Promise<void>((resolve) => {
        wake = resolve;
      });
    const bytes = async (count: number) => {
      while (waiting.length < count) await more();
      const taken = waiting.subarray(0, count);
      waiting = waiting.subarray(count);
      return taken;
    };
    const line = async () => {
      for (;;) {
        const end = waiting.indexOf('\r\n');
        if (end >= 0)
          return (await bytes(end + 2)).toString('latin1').slice(0, -2);
        await more();
      }
    };
    /** True: the test's own turn was played. */
    const turned = async (step: ReadStep, tag: string) => {
      const turn = state.turns[step]?.shift();
      if (!turn) return false;
      if ('wait' in turn) {
        await turn.wait();
        return false;
      }
      if ('say' in turn) say(turn.say);
      if ('end' in turn) say(`${tag} ${turn.end}`);
      if ('cut' in turn) socket.destroy();
      return true;
    };
    const command = async (text: string) => {
      const [tag = '', ...words] = text.split(' ');
      const rest = words.join(' ');
      state.heard.push(rest);
      const ok = () => say(`${tag} OK done`);
      if (/^LOGIN \{\d+\}$/u.test(rest)) {
        const given: string[] = [];
        let counted = /\{(\d+)\}$/u.exec(rest);
        while (counted) {
          say('+ go on');
          given.push((await bytes(Number(counted[1]))).toString('utf8'));
          counted = /\{(\d+)\}$/u.exec(await line());
        }
        if (await turned('LOGIN', tag)) return;
        return given[0] === user && given[1] === state.password
          ? ok()
          : say(`${tag} NO [AUTHENTICATIONFAILED] not these`);
      }
      if (rest === 'EXAMINE INBOX') {
        if (await turned('EXAMINE', tag)) return;
        say(`* ${String(state.mails.length)} EXISTS`);
        say(`* OK [UIDVALIDITY ${String(state.validity)}] numbers`);
        say(`* OK [UIDNEXT ${String(state.next)}] next`);
        return say(`${tag} OK [READ-ONLY] done`);
      }
      const search = /^UID SEARCH UID (\d+):\* SINCE (\d+)-(\w+)-(\d+)$/u.exec(
        rest,
      );
      if (search) {
        if (await turned('SEARCH', tag)) return;
        const day = Date.UTC(
          Number(search[4]),
          MONTHS.indexOf(search[3]!),
          Number(search[2]),
        );
        const found = state.mails.filter(
          (one, index) =>
            one.at.getTime() >= day &&
            // As the protocol has it, the last one is always in `n:*`.
            (one.uid >= Number(search[1]) || index === state.mails.length - 1),
        );
        say(`* SEARCH${found.map(({ uid }) => ` ${String(uid)}`).join('')}`);
        return ok();
      }
      const list =
        /^UID FETCH ([\d,]+) \(UID RFC822\.SIZE INTERNALDATE\)$/u.exec(rest);
      if (list) {
        if (await turned('list', tag)) return;
        for (const one of state.mails)
          if (list[1]!.split(',').includes(String(one.uid)))
            say(
              `* ${String(state.mails.indexOf(one) + 1)} FETCH (UID ${String(one.uid)} RFC822.SIZE ${String(one.saysSize ?? one.bytes.length)} INTERNALDATE "${dated(one.at)}")`,
            );
        return ok();
      }
      const body = /^UID FETCH (\d+) \(UID BODY\.PEEK\[(HEADER)?\]\)$/u.exec(
        rest,
      );
      if (body) {
        if (await turned(body[2] ? 'head' : 'whole', tag)) return;
        const mail = state.mails.find((one) => String(one.uid) === body[1]);
        if (mail) {
          const cut = mail.bytes.indexOf('\r\n\r\n');
          const part =
            body[2] && cut >= 0 ? mail.bytes.subarray(0, cut + 4) : mail.bytes;
          say(
            `* 1 FETCH (UID ${body[1]!} BODY[${body[2] ?? ''}] {${String(part.length)}}`,
          );
          say(part);
          say(')');
        }
        return ok();
      }
      if (rest === 'LOGOUT') {
        say('* BYE');
        ok();
        return void socket.end();
      }
      say(`${tag} BAD what`);
    };
    socket.on('data', (chunk: Buffer) => {
      waiting = Buffer.concat([waiting, chunk]);
      const go = wake;
      wake = null;
      go?.();
    });
    void (async () => {
      if (!(await turned('greeting', '*'))) say('* OK ready');
      while (!socket.destroyed) await command(await line());
    })();
  };

  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => undefined);
    socket.once('close', () => sockets.delete(socket));
    const secure = new TLSSocket(socket, { isServer: true, secureContext });
    secure.on('error', () => undefined);
    // It says nothing before TLS stands.
    secure.once('secure', () => converse(secure));
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  return state;
}
