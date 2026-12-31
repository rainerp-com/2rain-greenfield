/**
 * MAIL-1: hands ONE message to the mail server a company typed (RFC 5321), and
 * says surely what became of it.
 *
 * | What happens                                             | Answer          |
 * |----------------------------------------------------------|-----------------|
 * | no connection, no TLS, 4xx at any step, a break before   | later: surely   |
 * | the last dot was handed to the line (4.1.1.10: the       | not taken       |
 * | server must then drop it)                                |                 |
 * | the sign-in is refused                                   | later, `pause`  |
 * | 5xx to sender, receiver or message, also after the dot   | notSent         |
 * | 250 after the last dot                                   | sent            |
 * | anything else once the last dot may have gone            | it THROWS:      |
 * |                                                          | unknown         |
 *
 * Nothing about the company, no address and no password is said before TLS.
 * What came in clear before TLS is thrown away, and if any of it is left over
 * the connection ends. The other side's text is never kept, logged or thrown;
 * only its number and code are read, and the ID it gives.
 */
import type { Socket } from 'node:net';

import {
  GuardedConnectionError,
  guardedConnection,
  secured,
  type GuardedDialler,
} from './guarded-connection.js';

/** TLS from the start, and STARTTLS. No other port is ever dialled. */
export const MAIL_SERVER_PORTS = [465, 587] as const;
export type MailServerPort = (typeof MAIL_SERVER_PORTS)[number];

/** Why a message did not go; each a key of EMAIL_REASONS. */
export type MailServerReason =
  | 'mailClosed'
  | 'serverNotReached'
  | 'serverNotSecure'
  | 'serverBusy'
  | 'serverBrokeOff'
  | 'signInRefused'
  | 'senderRefused'
  | 'receiverRefused'
  | 'receiverCannotNow'
  | 'messageRefused'
  | 'messageTooLarge';
export type MailServerAnswer =
  | { readonly outcome: 'sent'; readonly reference?: string }
  | {
      readonly outcome: 'notSent';
      readonly reason: MailServerReason;
      /** The server refused this very receiver: it gets no more mail. */
      readonly stopAddress?: true;
    }
  | {
      readonly outcome: 'later';
      readonly reason: MailServerReason;
      /** The mailbox itself needs its person first. */
      readonly pause?: true;
    };

/** The last dot may have gone and nothing sure came back. */
export class MailUnknownError extends Error {
  override name = 'MailUnknownError';
  readonly code = 'MAIL_UNKNOWN';
  constructor() {
    super('mail.unknown');
  }
}

/** Two clocks: one that stands still while a machine sleeps, one that does not. */
export interface MailClocks {
  readonly monotonic: () => number;
  readonly wall: () => number;
}
export const MAIL_CLOCKS: MailClocks = {
  monotonic: () => performance.now(),
  wall: () => Date.now(),
};
/** After this long since the attempt began the last dot is not handed over. */
export const MAIL_ATTEMPT_MS = 60_000;
/** How long the answer to the last dot may take: a server may read the whole
 * file first (RFC 5321, 4.5.3.2.6 asks for ten minutes; a person waits less). */
export const MAIL_VERDICT_MS = 5 * 60_000;
/** The outbox calls an attempt unknown after this. A person may say that it did
 * not go 15 minutes after it began (`mail_settle`). */
export const MAIL_ANSWER_SECONDS = 6 * 60;

const LINE_MAXIMUM = 2_000;
const ANSWER_MAXIMUM = 32_768;
/** How much of a message goes into the line at once. */
const PIECE = 65_536;

interface Reply {
  readonly code: number;
  /** `5.1.1`, where the server gives one (RFC 3463). */
  readonly detail: string | null;
  readonly lines: readonly string[];
}
class Broken extends Error {}

/** Lines of the server, bounded; a break or nonsense is `Broken`. */
class Conversation {
  #waiting = '';
  #gone = false;
  #wake: (() => void) | null = null;
  readonly #onData = (chunk: Buffer) => {
    this.#waiting += chunk.toString('latin1');
    if (this.#waiting.length > ANSWER_MAXIMUM) this.socket.destroy();
    this.#wake?.();
  };
  readonly #onGone = () => {
    this.#gone = true;
    this.#wake?.();
  };
  constructor(readonly socket: Socket) {
    socket.on('data', this.#onData);
    socket.on('error', this.#onGone);
    socket.on('close', this.#onGone);
    socket.on('end', this.#onGone);
  }
  /** Before TLS: nothing it still holds is ever read, and there may be none. */
  leave(): boolean {
    this.socket.pause();
    this.socket.removeListener('data', this.#onData);
    const clean = this.#waiting === '' && this.socket.readableLength === 0;
    this.#waiting = '';
    return clean;
  }
  async #line(signal: AbortSignal): Promise<string> {
    for (;;) {
      const end = this.#waiting.indexOf('\r\n');
      if (
        end > LINE_MAXIMUM ||
        (end < 0 && this.#waiting.length > LINE_MAXIMUM)
      )
        throw new Broken();
      if (end >= 0) {
        const line = this.#waiting.slice(0, end);
        this.#waiting = this.#waiting.slice(end + 2);
        return line;
      }
      if (this.#gone || signal.aborted) throw new Broken();
      await new Promise<void>((resolve) => {
        const done = () => {
          signal.removeEventListener('abort', done);
          this.#wake = null;
          resolve();
        };
        this.#wake = done;
        signal.addEventListener('abort', done, { once: true });
      });
    }
  }
  async reply(signal: AbortSignal): Promise<Reply> {
    const lines: string[] = [];
    for (let length = 0; ;) {
      const line = await this.#line(signal);
      const read = /^([2-5]\d\d)([ -]|$)(.*)$/u.exec(line);
      length += line.length;
      if (!read || length > ANSWER_MAXIMUM) throw new Broken();
      lines.push(read[3]!);
      if (read[2] === '-') continue;
      return {
        code: Number(read[1]),
        detail: /^([245]\.\d{1,3}\.\d{1,3})\b/u.exec(read[3]!)?.[1] ?? null,
        lines,
      };
    }
  }
  /** Resolves when the bytes left this process, or the line broke. */
  async write(data: string | Buffer, signal: AbortSignal): Promise<void> {
    if (this.#gone || this.socket.destroyed || signal.aborted)
      throw new Broken();
    await new Promise<void>((resolve, reject) => {
      const over = () => finish(new Broken());
      const finish = (error?: Error | null) => {
        signal.removeEventListener('abort', over);
        this.socket.removeListener('close', over);
        if (error) reject(new Broken());
        else resolve();
      };
      signal.addEventListener('abort', over, { once: true });
      this.socket.once('close', over);
      this.socket.write(data, finish);
    });
  }
  async ask(command: string, signal: AbortSignal): Promise<Reply> {
    await this.write(`${command}\r\n`, signal);
    return this.reply(signal);
  }
}

const later = (reason: MailServerReason, pause = false): MailServerAnswer => ({
  outcome: 'later',
  reason,
  ...(pause && { pause: true as const }),
});
/** Ends the conversation with an answer, wherever it stands. */
class Answered extends Error {
  constructor(readonly answer: MailServerAnswer) {
    super('answered');
  }
}
const end = (answer: MailServerAnswer): never => {
  throw new Answered(answer);
};
const passing = ({ code }: Reply) => code >= 400 && code < 500;

/** The server says this one receiver is not there. A full mailbox (5.2.x), a
 * policy or a sender it does not like (5.7.x) is no fault of the address. */
const isGone = ({ code, detail }: Reply): boolean =>
  detail === null
    ? code === 550 || code === 551 || code === 553
    : detail.startsWith('5.1.') && !/^5\.1\.[78]$/u.test(detail);

/** The queue's own number, where the server says one in the usual words. */
const referenceOf = ({ lines }: Reply): string | undefined =>
  /\b(?:queued as|id=|id)\s*:?\s*<?([A-Za-z0-9][A-Za-z0-9._-]{3,99})/iu.exec(
    lines.join(' '),
  )?.[1];

/** Dots that begin a line are doubled, and the message ends its last line. */
function overTheLine(message: Buffer): Buffer {
  const text = message.toString('latin1').replaceAll(/^\./gmu, '..');
  return Buffer.from(text.endsWith('\r\n') ? text : `${text}\r\n`, 'latin1');
}

export interface MailServerDelivery {
  readonly host: string;
  readonly port: MailServerPort;
  readonly user: string;
  /** In clear only while this runs, inside `SecretResolver.use`. */
  readonly password: string;
  readonly from: string;
  readonly to: string;
  readonly message: Buffer;
  /** When the attempt was taken out of the outbox, on both clocks. */
  readonly began: { readonly monotonic: number; readonly wall: number };
  readonly clocks?: MailClocks;
  /** In place of `MAIL_VERDICT_MS`, for the tests. */
  readonly verdictMs?: number;
  readonly dialler?: GuardedDialler;
}

export async function deliverToMailServer(
  delivery: MailServerDelivery,
): Promise<MailServerAnswer> {
  const { host, port, from, to, began, dialler } = delivery;
  const clocks = delivery.clocks ?? MAIL_CLOCKS;
  const left = () =>
    MAIL_ATTEMPT_MS -
    Math.max(
      clocks.monotonic() - began.monotonic,
      // A wall clock that was set back says nothing about how long it took.
      clocks.wall() - began.wall,
    );
  if (left() <= 0) return later('serverNotReached');
  const signal = AbortSignal.timeout(Math.ceil(left()));
  const target = {
    host,
    port,
    ports: MAIL_SERVER_PORTS,
    signal,
    ...(dialler && { dialler }),
  };
  let socket: Socket | null = null;
  /** In the middle of the message a goodbye would be read as its text. */
  let inMessage = false;
  let dotMayHaveGone = false;
  try {
    socket = await guardedConnection(target);
    if (port === 465) socket = await secured(socket, target);
    let talk = new Conversation(socket);
    const greeted = async (reply: Reply) =>
      Math.trunc(reply.code / 100) === 2 ? reply : end(later('serverBusy'));
    await greeted(await talk.reply(signal));
    // A literal of no meaning: a name would tell about us before TLS.
    const hello = () => talk.ask('EHLO [127.0.0.1]', signal).then(greeted);
    let offers = await hello();
    if (port === 587) {
      if (!offers.lines.some((line) => /^STARTTLS\s*$/iu.test(line)))
        end(later('serverNotSecure'));
      const go = await talk.ask('STARTTLS', signal);
      // Something said in clear after the go-ahead is somebody in the middle.
      if (go.code !== 220 || !talk.leave()) end(later('serverNotSecure'));
      socket = await secured(socket, target);
      talk = new Conversation(socket);
      offers = await hello();
    }

    const offered = (name: string) =>
      offers.lines
        .map((line) => line.trim().toUpperCase().split(/\s+/u))
        .find(([first]) => first === name);
    const ways = offered('AUTH') ?? [];
    const base64 = (text: string) =>
      Buffer.from(text, 'utf8').toString('base64');
    let signedIn: Reply | null = null;
    if (ways.includes('PLAIN'))
      signedIn = await talk.ask(
        `AUTH PLAIN ${base64(`\0${delivery.user}\0${delivery.password}`)}`,
        signal,
      );
    else if (ways.includes('LOGIN')) {
      signedIn = await talk.ask('AUTH LOGIN', signal);
      if (signedIn.code === 334)
        signedIn = await talk.ask(base64(delivery.user), signal);
      if (signedIn.code === 334)
        signedIn = await talk.ask(base64(delivery.password), signal);
    }
    if (!signedIn) return later('signInRefused', true);
    if (passing(signedIn)) end(later('serverBusy'));
    if (signedIn.code !== 235) end(later('signInRefused', true));

    const data = overTheLine(delivery.message);
    const size = offered('SIZE');
    const most = Number(size?.[1] ?? 0);
    if (most > 0 && data.length > most)
      end({ outcome: 'notSent', reason: 'messageTooLarge' });
    /** 4xx: later. 530 at any step asks for a sign-in again. */
    const taken = (
      reply: Reply,
      wanted: readonly number[],
      no: () => MailServerAnswer,
      busy: MailServerReason = 'serverBusy',
    ) => {
      if (wanted.includes(reply.code)) return;
      if (passing(reply)) end(later(busy));
      if (reply.code === 530) end(later('signInRefused', true));
      if (reply.code >= 500) end(no());
      // Neither a yes nor a no: not the protocol. Nothing was handed over.
      end(later('serverBrokeOff'));
    };
    const refusal = (reply: Reply): MailServerAnswer => ({
      outcome: 'notSent',
      reason:
        reply.code === 552 || reply.detail === '5.3.4'
          ? 'messageTooLarge'
          : 'messageRefused',
    });
    const sender = await talk.ask(
      `MAIL FROM:<${from}>${size ? ` SIZE=${String(data.length)}` : ''}`,
      signal,
    );
    taken(sender, [250], () =>
      sender.code === 552
        ? refusal(sender)
        : { outcome: 'notSent', reason: 'senderRefused' },
    );
    const receiver = await talk.ask(`RCPT TO:<${to}>`, signal);
    taken(
      receiver,
      [250, 251],
      () =>
        isGone(receiver)
          ? { outcome: 'notSent', reason: 'receiverRefused', stopAddress: true }
          : { outcome: 'notSent', reason: 'receiverCannotNow' },
      'receiverCannotNow',
    );
    const ready = await talk.ask('DATA', signal);
    taken(ready, [354], () => refusal(ready));
    inMessage = true;
    for (let at = 0; at < data.length; at += PIECE)
      await talk.write(data.subarray(at, at + PIECE), signal);
    // The last moment at which it surely has not gone. A worker that slept
    // since it took the message says no more: a person may have settled it.
    if (left() <= 0) end(later('serverBrokeOff'));
    if (socket.destroyed || signal.aborted) throw new Broken();
    dotMayHaveGone = true;
    // The attempt's own time does not cut this off: the answer may be slow.
    const verdict = AbortSignal.timeout(delivery.verdictMs ?? MAIL_VERDICT_MS);
    const last = await talk.ask('.', verdict);
    inMessage = false;
    if (last.code === 250) {
      const reference = referenceOf(last);
      return { outcome: 'sent', ...(reference && { reference }) };
    }
    if (passing(last)) return later('serverBusy');
    if (last.code >= 500) return refusal(last);
    throw new MailUnknownError();
  } catch (error) {
    if (error instanceof Answered) return error.answer;
    if (dotMayHaveGone) throw new MailUnknownError();
    if (error instanceof Broken) return later('serverBrokeOff');
    if (error instanceof GuardedConnectionError)
      return error.code === 'guarded.closed'
        ? { outcome: 'notSent', reason: 'mailClosed' }
        : error.code === 'guarded.notSecure'
          ? later('serverNotSecure')
          : error.code === 'guarded.hostRefused' ||
              error.code === 'guarded.addressRefused'
            ? // It will not get better by itself: the mailbox names that host.
              later('serverNotReached', true)
            : later('serverNotReached');
    throw error;
  } finally {
    // It is over either way: a "goodbye" that is never answered costs nothing.
    if (socket && !socket.destroyed) {
      socket.on('error', () => undefined);
      if (inMessage) socket.destroy();
      else socket.end('QUIT\r\n');
      const line = socket;
      setTimeout(() => line.destroy(), 1_000).unref();
    }
  }
}
