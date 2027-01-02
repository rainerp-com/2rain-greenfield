import { createHash } from 'node:crypto';
import {
  createServer,
  request as localRequest,
  type IncomingMessage,
  type RequestListener,
  type Server,
  type ServerResponse,
} from 'node:http';
import { isIPv6 } from 'node:net';

import type { Pool } from 'pg';

import {
  PASS_HEADER,
  PROGRAM_ANSWER_BYTES,
  PROGRAM_CALL_BYTES,
  PROGRAM_REFUSALS,
  PROGRAM_WRITES,
  programPart,
  programRequestDigest,
  type ProgramRefusal,
} from '../../../packages/runtime/src/program-call.js';

/**
 * DOOR-1: the front of the door for programs, the one part that reads the bytes
 * of strangers. It holds a login that can do two things (0469), no list of
 * connections and no key but the one that was just sent. It asks the database
 * for a pass and hands the call on, over a socket on this machine, to the
 * process that answers.
 *
 * `staff door` starts it (`door-main.ts`), only where programs are open. No
 * installation does.
 */
export interface ProgramDoorOptions {
  /** Logged in as `north_star_door`. */
  readonly pool: Pick<Pool, 'query'>;
  /** The local socket of the process that answers. */
  readonly answerSocket: string;
  readonly now?: () => number;
  /** Who calls; null: one of our own servers in front did not say. Without it,
   * the address of the connection. */
  readonly from?: (request: IncomingMessage) => string | null;
  /** Told what of ours does not work, never whose call it was. */
  readonly failed?: (what: 'database' | 'answer' | 'proxy') => void;
}

/** What the server is made with, and how many connections it holds. */
export const DOOR_CONNECTIONS = Object.freeze({
  times: Object.freeze({
    handshakeTimeout: 5_000,
    headersTimeout: 5_000,
    requestTimeout: 15_000,
    maxHeaderSize: 8 * 1024,
    keepAliveTimeout: 5_000,
    // How often the times above are looked at: Node's own is 30 seconds.
    connectionsCheckingInterval: 1_000,
  }),
  /** An app has two calls at once: a few apps behind one address fit. */
  bounds: Object.freeze({
    all: 200,
    address: 20,
    network: 40,
    arriveMs: 15_000,
    idleMs: 5_000,
    takenMs: 60_000,
    stopMs: 70_000,
  }),
});

const ADDRESS =
  /^\/v1\/([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/(?:list|do|ask|asks|withdraw|wishes)$/u;
/** `Bearer` and 32 bytes as base64url. */
const KEY = /^Bearer ([A-Za-z0-9_-]{43})$/u;
const PASS = /^[0-9a-f]{64}$/u;

/** Refused calls of one source in one minute, before the database is asked. */
const REFUSED_A_MINUTE = 30;
const MINUTE = 60_000;
/** The most sources remembered. The oldest is forgotten first. */
const SOURCES = 10_000;
/** The answering process ends a call after 60 seconds by itself. */
const ANSWER_WAIT = 65_000;

/** One counter for each source; an IPv6 network counts as one. */
export function refusedCallCounter(now: () => number) {
  const sources = new Map<string, { since: number; refused: number }>();
  const live = (source: string) => {
    const held = sources.get(source);
    if (held && now() - held.since < MINUTE) return held;
    sources.delete(source);
    return undefined;
  };
  return {
    /** Seconds this source has to wait, or 0. */
    wait(source: string): number {
      const held = live(source);
      return held && held.refused >= REFUSED_A_MINUTE
        ? Math.max(1, Math.ceil((held.since + MINUTE - now()) / 1000))
        : 0;
    },
    refused(source: string): void {
      const held = live(source);
      if (held) {
        held.refused += 1;
        return;
      }
      if (sources.size >= SOURCES)
        sources.delete(sources.keys().next().value as string);
      sources.set(source, { since: now(), refused: 1 });
    },
    get size() {
      return sources.size;
    },
  };
}

export function sourceOf(address: string | undefined): string {
  if (!address) return '';
  const plain = address.replace(/^::ffff:(?=\d+\.)/u, '');
  if (!isIPv6(plain)) return plain;
  // The first four groups: one customer of a provider holds all behind them.
  const [head = '', tail] = plain.split('%')[0]!.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const middle =
    tail === undefined
      ? []
      : new Array<string>(Math.max(0, 8 - left.length - right.length)).fill(
          '0',
        );
  return [...left, ...middle, ...right]
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':');
}

class TooLarge extends Error {}

export async function readBounded(
  source: AsyncIterable<unknown>,
  most: number,
): Promise<Buffer> {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of source) {
    const bytes = part as Buffer;
    size += bytes.length;
    if (size > most) throw new TooLarge();
    parts.push(bytes);
  }
  return Buffer.concat(parts);
}

export function sendJson(
  response: ServerResponse,
  status: number,
  body: string,
  headers: Readonly<Record<string, string>> = {},
): void {
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-type': 'application/json; charset=utf-8',
    'x-content-type-options': 'nosniff',
    ...headers,
  });
  response.end(body);
}

export function sendRefusal(
  response: ServerResponse,
  refusal: ProgramRefusal,
  waitSeconds?: number,
  field?: string,
  /** The whole sentence, where it names something. */
  says?: string,
): void {
  const [status, general] = PROGRAM_REFUSALS[refusal];
  const words = says ?? general;
  const said = waitSeconds
    ? `${words} Try again in ${waitSeconds} ${waitSeconds === 1 ? 'second' : 'seconds'}.`
    : words;
  sendJson(
    response,
    status,
    JSON.stringify({ error: said, ...(field && { field }) }),
    waitSeconds ? { 'retry-after': String(waitSeconds) } : {},
  );
}

/** What the front does with one call. */
export function programDoorHandler(
  options: ProgramDoorOptions,
): RequestListener {
  const counter = refusedCallCounter(options.now ?? (() => performance.now()));
  const answer = async (
    request: IncomingMessage,
    response: ServerResponse,
  ): Promise<void> => {
    const from = options.from
      ? options.from(request)
      : request.socket.remoteAddress;
    if (from === null) {
      options.failed?.('proxy');
      return sendRefusal(response, 'notNow');
    }
    const source = sourceOf(from);
    const wait = counter.wait(source);
    if (wait) return sendRefusal(response, 'tooMany', wait);
    const path = request.url ?? '';
    const address = ADDRESS.exec(path)?.[1];
    if (!address || request.method !== 'POST') {
      counter.refused(source);
      return sendRefusal(response, 'notHere');
    }
    // Refused before the key is looked at: counted for the company, and against
    // the source, never against the program.
    const early = async (refusal: ProgramRefusal, code: string) => {
      counter.refused(source);
      await options.pool.query(
        'SELECT platform.connection_call_refused($1,$2)',
        [address, code],
      );
      sendRefusal(response, refusal);
    };
    if (request.headers.origin !== undefined)
      return early('fromABrowser', 'origin');
    let body: Buffer;
    try {
      if (Number(request.headers['content-length'] ?? 0) > PROGRAM_CALL_BYTES)
        throw new TooLarge();
      body = await readBounded(request, PROGRAM_CALL_BYTES);
    } catch (error) {
      if (!(error instanceof TooLarge)) throw error;
      response.setHeader('connection', 'close');
      return early('tooLarge', 'tooLarge');
    }
    const key = KEY.exec(request.headers.authorization ?? '')?.[1];
    if (!key) {
      counter.refused(source);
      return sendRefusal(response, 'notAccepted');
    }
    const { rows } = await options.pool.query<{
      outcome: 'open' | 'refused' | 'tooMany';
      pass: string | null;
      wait_seconds: number | null;
    }>('SELECT * FROM platform.connection_call_open($1,$2,$3)', [
      address,
      createHash('sha256').update(key).digest(),
      programRequestDigest('POST', path, body),
    ]);
    const opened = rows[0];
    if (opened?.outcome === 'tooMany')
      return sendRefusal(response, 'tooMany', opened.wait_seconds ?? 1);
    if (opened?.outcome !== 'open' || !opened.pass || !PASS.test(opened.pass)) {
      counter.refused(source);
      return sendRefusal(response, 'notAccepted');
    }
    const answered = await handOn(
      options.answerSocket,
      path,
      opened.pass,
      body,
    ).catch(() => null);
    // An act that was handed on may be done, whatever became of the answer.
    if (!answered) {
      options.failed?.('answer');
      return sendRefusal(
        response,
        PROGRAM_WRITES.has(programPart(path)) ? 'unknown' : 'notNow',
      );
    }
    sendJson(
      response,
      answered.status,
      answered.body.toString('utf8'),
      answered.retryAfter ? { 'retry-after': answered.retryAfter } : {},
    );
  };
  return (request, response) => {
    answer(request, response).catch(() => {
      // Neither the key nor the call is written anywhere, and nobody is told
      // what went wrong here. A caller that went away is no fault of ours.
      if (!request.destroyed || request.complete) options.failed?.('database');
      if (response.headersSent) response.destroy();
      else sendRefusal(response, 'notNow');
    });
  };
}

/** A server without a certificate, not listening: what the tests knock at. */
export function createProgramDoor(options: ProgramDoorOptions): Server {
  const server = createServer(
    DOOR_CONNECTIONS.times,
    programDoorHandler(options),
  );
  server.maxConnections = DOOR_CONNECTIONS.bounds.all;
  return server;
}

function handOn(
  socketPath: string,
  path: string,
  pass: string,
  body: Buffer,
): Promise<{ status: number; body: Buffer; retryAfter: string | null }> {
  return new Promise((resolve, reject) => {
    const call = localRequest(
      {
        socketPath,
        path,
        method: 'POST',
        headers: { [PASS_HEADER]: pass, 'content-length': body.length },
        timeout: ANSWER_WAIT,
        // A connection of its own: one that is kept could be closing just now, and a
        // pass that was sent into it is lost.
        agent: false,
      },
      (reply) => {
        readBounded(reply, PROGRAM_ANSWER_BYTES + 1024).then((bytes) => {
          const retry = reply.headers['retry-after'];
          resolve({
            status: reply.statusCode ?? 500,
            body: bytes,
            retryAfter: typeof retry === 'string' ? retry : null,
          });
        }, reject);
      },
    );
    call.on('timeout', () => call.destroy(new Error('no answer in time')));
    call.on('error', reject);
    call.end(body);
  });
}
