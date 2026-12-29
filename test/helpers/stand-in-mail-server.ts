/**
 * MAIL-1: a mail server of ours inside the tests. It counts what it TOOK (what
 * it said 250 to, or would have delivered), and dies, stalls and lies where a
 * test tells it to. It listens on this machine only, under a made-up name with
 * a certificate made for the run; nothing in a test ever leaves the machine.
 */
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { connect, createServer, type Server, type Socket } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createSecureContext, TLSSocket } from 'node:tls';
import { promisify } from 'node:util';

import type { GuardedDialler } from '../../packages/postgres-provider/src/guarded-connection.js';

export const MAIL_HOST = 'mail.harbour.example';
/** An address of the public kind that nobody dials: `dial` leads it here. */
const LOOKED_UP = '11.22.33.44';

export type MailStep =
  | 'greeting'
  | 'EHLO'
  | 'STARTTLS'
  | 'AUTH'
  | 'MAIL'
  | 'RCPT'
  | 'DATA'
  | 'message';
/** What it does at a step instead of the ordinary answer. */
export type MailTurn =
  /** Says this line. After the message a 250 counts it, another does not. */
  | { readonly say: string }
  /** Cuts the line. `took`: it had taken the message before that. */
  | { readonly cut: true; readonly took?: true }
  /** Never answers. */
  | { readonly silent: true; readonly took?: true }
  /** Waits for the test, then goes on as usual. */
  | { readonly wait: Promise<unknown> };

export interface TakenMail {
  readonly from: string;
  readonly to: readonly string[];
  readonly text: string;
}
export interface StandInMailServer {
  readonly port: 465 | 587;
  readonly dialler: GuardedDialler;
  /** What it took: this many emails went to a customer. */
  readonly taken: TakenMail[];
  /** Every line a client said, and whether TLS stood. */
  readonly heard: { readonly line: string; readonly secure: boolean }[];
  readonly dialled: { readonly address: string; readonly port: number }[];
  /** The next turns at each step, one a visit; then it answers as usual. */
  readonly turns: Partial<Record<MailStep, MailTurn[]>>;
  /** What names lead to; the test may change it. */
  addresses: readonly string[];
  offers: readonly string[];
  /** Said in clear right behind the go-ahead to STARTTLS. */
  behindStartTls: string;
  close(): Promise<void>;
}

export async function openStandInMailServer(
  input: {
    readonly port?: 465 | 587;
    readonly user?: string;
    readonly password?: string;
    /** The name its certificate is for. */
    readonly certifiedFor?: string;
  } = {},
): Promise<StandInMailServer> {
  const {
    port = 465,
    user = 'office@harbour.example',
    password = 'a made-up word',
    certifiedFor = MAIL_HOST,
  } = input;
  const directory = await mkdtemp(join(tmpdir(), 'mail-stand-in-'));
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

  const state: StandInMailServer = {
    port,
    taken: [],
    heard: [],
    dialled: [],
    turns: {},
    addresses: [LOOKED_UP],
    offers: ['AUTH PLAIN LOGIN', 'SIZE 20000000', 'ENHANCEDSTATUSCODES'],
    behindStartTls: '',
    dialler: {
      anyName: true,
      ca: cert,
      lookup: () => Promise.resolve(state.addresses),
      dial: (address, wanted) => {
        state.dialled.push({ address, port: wanted });
        const { port: own } = server.address() as { port: number };
        return connect({ host: '127.0.0.1', port: own });
      },
    },
    async close() {
      for (const socket of sockets) socket.destroy();
      await new Promise((resolve) => server.close(resolve));
    },
  };

  const converse = (raw: Socket, secure: boolean, greet: boolean) => {
    raw.on('error', () => undefined);
    let waiting = '';
    let busy = false;
    let left = false;
    let from = '';
    let to: string[] = [];
    let inMessage = false;
    let login: string[] | null = null;
    const say = (line: string) => raw.write(`${line}\r\n`);
    /** True: the test's own turn was played and the usual answer is not said. */
    const turned = async (step: MailStep, take?: () => void) => {
      const turn = state.turns[step]?.shift();
      if (!turn) return false;
      if ('wait' in turn) {
        await turn.wait;
        return false;
      }
      if ('say' in turn) {
        if (/^250/u.test(turn.say)) take?.();
        say(turn.say);
        return true;
      }
      if (turn.took) take?.();
      if ('cut' in turn) raw.destroy();
      return true;
    };
    const signIn = (given: string) => {
      say(
        given === `${user}\0${password}`
          ? '235 2.7.0 welcome'
          : '535 5.7.8 not these',
      );
    };
    const decoded = (text: string) =>
      Buffer.from(text, 'base64').toString('utf8');
    const line = async (text: string) => {
      state.heard.push({ line: text, secure });
      if (login) {
        login.push(decoded(text));
        if (login.length < 2) return say('334 UGFzc3dvcmQ6');
        const given = login.join('\0');
        login = null;
        return signIn(given);
      }
      const [verb = ''] = text.toUpperCase().split(/[ :]/u);
      switch (verb) {
        case 'EHLO': {
          if (await turned('EHLO')) return;
          const offers = [
            ...(port === 587 && !secure ? ['STARTTLS'] : []),
            ...(secure ? state.offers : []),
          ];
          for (const offer of offers) say(`250-${offer}`);
          return say(`250 ${MAIL_HOST}`);
        }
        case 'STARTTLS': {
          if (await turned('STARTTLS')) return;
          left = true;
          raw.removeAllListeners('data');
          raw.write(`220 go ahead\r\n${state.behindStartTls}`);
          const inner = new TLSSocket(raw, { isServer: true, secureContext });
          return converse(inner, true, false);
        }
        case 'AUTH': {
          if (await turned('AUTH')) return;
          const [, way, given = ''] = text.split(' ');
          if (way?.toUpperCase() === 'PLAIN')
            return signIn(decoded(given).slice(1));
          login = [];
          return say('334 VXNlcm5hbWU6');
        }
        case 'MAIL':
          from = /<(.*)>/u.exec(text)?.[1] ?? '';
          to = [];
          return (await turned('MAIL')) || say('250 2.1.0 ok');
        case 'RCPT':
          to.push(/<(.*)>/u.exec(text)?.[1] ?? '');
          return (await turned('RCPT')) || say('250 2.1.5 ok');
        case 'DATA':
          if (await turned('DATA')) return;
          inMessage = true;
          return say('354 go on');
        case 'QUIT':
          say('221 bye');
          return raw.end();
        default:
          return say('500 what');
      }
    };
    const pump = async () => {
      if (busy) return;
      busy = true;
      try {
        while (!left) {
          if (inMessage) {
            const end = waiting.startsWith('.\r\n')
              ? 0
              : waiting.indexOf('\r\n.\r\n') + 2;
            if (end === 1) return;
            const text = waiting.slice(0, end).replaceAll(/^\.\./gmu, '.');
            waiting = waiting.slice(end + 3);
            inMessage = false;
            const mail = { from, to, text };
            const take = () => void state.taken.push(mail);
            if (!(await turned('message', take))) {
              take();
              say('250 2.0.0 Ok: queued as 4XyZ12AbCd');
            }
            continue;
          }
          const end = waiting.indexOf('\r\n');
          if (end < 0) return;
          const text = waiting.slice(0, end);
          waiting = waiting.slice(end + 2);
          await line(text);
        }
      } finally {
        busy = false;
      }
    };
    raw.on('data', (chunk: Buffer) => {
      waiting += chunk.toString('latin1');
      void pump();
    });
    if (greet)
      void turned('greeting').then((done) => {
        if (!done) say(`220 ${MAIL_HOST} ready`);
      });
  };

  const server: Server = createServer((socket) => {
    sockets.add(socket);
    socket.on('error', () => undefined);
    socket.once('close', () => sockets.delete(socket));
    if (port === 587) return converse(socket, false, true);
    converse(
      new TLSSocket(socket, { isServer: true, secureContext }),
      true,
      true,
    );
  });
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => resolve()),
  );
  return state;
}
