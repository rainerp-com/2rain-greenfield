/**
 * MAIL-2: reads the INBOX of a mail server a company typed (IMAP4rev1, RFC
 * 3501), over the one guarded way out. It takes nothing away and changes
 * nothing: the box is opened by EXAMINE, for reading only, and a message is
 * fetched by BODY.PEEK, which does not even mark it as seen. The commands of
 * this file are all it can say.
 *
 * TLS from the start, port 993, and no other. Nothing about the company, no
 * address and no password is said before it stands. Every line, answer, literal
 * and wait is bounded; the other side's text is never kept, logged or thrown.
 */
import type { Socket } from 'node:net';

import {
  GuardedConnectionError,
  guardedConnection,
  secured,
  type GuardedDialler,
} from './guarded-connection.js';

export const MAIL_READING_PORT = 993;

/** Why a look came to nothing. */
export type MailReadReason =
  | 'mailClosed'
  | 'serverNotReached'
  | 'serverNotSecure'
  | 'serverBusy'
  | 'serverBrokeOff'
  /** The mailbox needs its person first. */
  | 'signInRefused'
  | 'hostRefused';
export class MailReadError extends Error {
  override name = 'MailReadError';
  readonly code = 'MAIL_READ';
  constructor(readonly reason: MailReadReason) {
    super(`mail.read.${reason}`);
  }
}
const no = (reason: MailReadReason): never => {
  throw new MailReadError(reason);
};

const TEXT_MAXIMUM = 65_536;
/** A search names every number it finds, in one line. */
const SEARCH_MAXIMUM = 1024 * 1024;

interface Answer {
  /** The line in latin1; each literal in it stands as `{}`. */
  readonly text: string;
  readonly literals: readonly Buffer[];
}

/** Answers of the server, one after another, bounded by who asks. */
class Lines {
  #chunks: Buffer[] = [];
  #held = 0;
  #gone = false;
  #wake: (() => void) | null = null;
  constructor(
    readonly socket: Socket,
    readonly signal: AbortSignal,
  ) {
    const wake = () => this.#wake?.();
    socket.on('data', (chunk: Buffer) => {
      this.#chunks.push(chunk);
      this.#held += chunk.length;
      // Whoever reads asks for more: the rest waits at the other side.
      if (this.#held > TEXT_MAXIMUM) socket.pause();
      wake();
    });
    const gone = () => {
      this.#gone = true;
      wake();
    };
    socket.on('error', gone);
    socket.on('close', gone);
    socket.on('end', gone);
  }
  async #more(): Promise<void> {
    if (this.#gone || this.signal.aborted) return no('serverBrokeOff');
    const seen = this.#held;
    this.socket.resume();
    await new Promise<void>((resolve) => {
      const done = () => {
        this.signal.removeEventListener('abort', done);
        this.#wake = null;
        resolve();
      };
      this.#wake = done;
      this.signal.addEventListener('abort', done, { once: true });
    });
    if (this.#held === seen && (this.#gone || this.signal.aborted))
      no('serverBrokeOff');
  }
  /** Everything held, as one piece. */
  #whole(): Buffer {
    if (this.#chunks.length !== 1)
      this.#chunks = [Buffer.concat(this.#chunks, this.#held)];
    return this.#chunks[0]!;
  }
  #take(length: number): Buffer {
    const whole = this.#whole();
    const taken = Buffer.from(whole.subarray(0, length));
    this.#chunks = [whole.subarray(length)];
    this.#held -= length;
    return taken;
  }
  async #line(most: number): Promise<string> {
    for (let from = 0; ;) {
      const end = this.#held ? this.#whole().indexOf('\r\n', from) : -1;
      if (end > most || (end < 0 && this.#held > most)) no('serverBrokeOff');
      if (end >= 0)
        return this.#take(end + 2)
          .toString('latin1')
          .slice(0, -2);
      from = Math.max(0, this.#held - 1);
      await this.#more();
    }
  }
  /** One answer; a literal larger than `literal` ends the conversation. */
  async answer(literal = 0, most = TEXT_MAXIMUM): Promise<Answer> {
    const literals: Buffer[] = [];
    let text = '';
    for (;;) {
      const line = await this.#line(most);
      const counted = /\{(\d{1,10})\}$/u.exec(line);
      text += counted ? `${line.slice(0, counted.index)}{}` : line;
      if (text.length > most) no('serverBrokeOff');
      if (!counted) return { text, literals };
      const size = Number(counted[1]);
      if (size > literal || literals.length >= 4) no('serverBrokeOff');
      while (this.#held < size) await this.#more();
      literals.push(this.#take(size));
    }
  }
}

/** One message as the server lists it. */
export interface ListedMail {
  readonly uid: number;
  readonly size: number;
  /** When it came to this server. */
  readonly at: Date;
}
export interface MailReading {
  /** By which numbering the server counts, and the number the next one gets. */
  readonly validity: number;
  readonly next: number;
  /** The numbers from `from` on that came on or after a day, the lowest first. */
  numbers(from: number, since: Date): Promise<readonly number[]>;
  listed(uids: readonly number[]): Promise<readonly ListedMail[]>;
  /** Null: it is not there any more. */
  whole(uid: number, most: number): Promise<Buffer | null>;
  head(uid: number, most: number): Promise<Buffer | null>;
  close(): void;
}

const MONTHS = [
  ...['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
  ...['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
];
const searchDay = (at: Date) =>
  `${String(at.getUTCDate())}-${MONTHS[at.getUTCMonth()]!}-${String(at.getUTCFullYear())}`;
/** `17-Jul-2026 02:44:25 -0700` */
function internalDate(text: string): Date | null {
  const read =
    /^\s?(\d{1,2})-([A-Z][a-z]{2})-(\d{4}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/u.exec(
      text,
    );
  const month = read ? MONTHS.indexOf(read[2]!) : -1;
  if (!read || month < 0) return null;
  const [day, year, hour, minute, second, hours, minutes] = [
    1, 3, 4, 5, 6, 8, 9,
  ].map((one) => Number(read[one]));
  const away = (hours! * 60 + minutes!) * 60_000 * (read[7] === '-' ? -1 : 1);
  const at = Date.UTC(year!, month, day, hour, minute, second) - away;
  return Number.isFinite(at) ? new Date(at) : null;
}
/** The server is busy or in trouble; the password is not what it dislikes. */
const PASSING =
  /\[(?:UNAVAILABLE|SERVERBUG|INUSE|LIMIT|OVERQUOTA|CONTACTADMIN)\b/iu;

export async function openMailReading(input: {
  readonly host: string;
  readonly user: string;
  /** In clear only while this runs, inside `SecretResolver.use`. */
  readonly password: string;
  readonly signal: AbortSignal;
  /** Absent, as everywhere in the product: closed. */
  readonly dialler?: GuardedDialler;
}): Promise<MailReading> {
  const { host, signal, dialler } = input;
  let socket: Socket;
  try {
    const target = {
      host,
      port: MAIL_READING_PORT,
      ports: [MAIL_READING_PORT],
      signal,
      ...(dialler && { dialler }),
    };
    socket = await secured(await guardedConnection(target), target);
  } catch (error) {
    if (!(error instanceof GuardedConnectionError)) throw error;
    return no(
      error.code === 'guarded.closed'
        ? 'mailClosed'
        : error.code === 'guarded.notSecure'
          ? 'serverNotSecure'
          : error.code === 'guarded.hostRefused' ||
              error.code === 'guarded.addressRefused'
            ? 'hostRefused'
            : 'serverNotReached',
    );
  }
  const lines = new Lines(socket, signal);
  const close = () => {
    socket.on('error', () => undefined);
    socket.destroy();
  };
  const send = (data: string | Buffer) => {
    if (!socket.destroyed) socket.write(data);
  };
  let count = 0;
  /** Says one command and gathers what comes before its own answer. */
  const ask = async (
    /** What follows a piece waits until the server says go on. */
    pieces: readonly (string | Buffer)[],
    { literal = 0, most = TEXT_MAXIMUM, answers = 1_000 } = {},
  ): Promise<{
    readonly said: readonly Answer[];
    readonly state: 'OK' | 'NO' | 'BAD';
    readonly words: string;
  }> => {
    count += 1;
    const tag = `r${String(count)}`;
    send(`${tag} `);
    let left = pieces;
    const next = () => {
      const [piece, ...rest] = left;
      left = rest;
      send(piece!);
      if (typeof piece !== 'string') return;
      send('\r\n');
    };
    next();
    const said: Answer[] = [];
    for (;;) {
      const answer = await lines.answer(literal, most);
      if (answer.text.startsWith('+')) {
        if (left.length === 0) no('serverBrokeOff');
        // The bytes that were announced, and then the rest of the line.
        next();
        if (left.length > 0) next();
        else send('\r\n');
        continue;
      }
      if (/^\* BYE\b/iu.test(answer.text)) no('serverBusy');
      if (answer.text.startsWith('* ')) {
        if (said.push(answer) > answers) no('serverBrokeOff');
        continue;
      }
      const ended = new RegExp(`^${tag} (OK|NO|BAD)\\b(.*)$`, 'iu').exec(
        answer.text,
      );
      if (!ended) return no('serverBrokeOff');
      return {
        said,
        state: ended[1]!.toUpperCase() as 'OK' | 'NO' | 'BAD',
        words: ended[2]!,
      };
    }
  };
  const done = async (command: string, bounds?: Parameters<typeof ask>[1]) => {
    const answer = await ask([command], bounds);
    if (answer.state !== 'OK') no('serverBusy');
    return answer.said;
  };
  /** The answers to one FETCH, by the number each message has for good. */
  const fetched = (said: readonly Answer[]) =>
    said.flatMap((answer) => {
      const read = /^\* \d{1,10} FETCH \((.*)\)$/isu.exec(answer.text);
      const uid = read && /(?:^| )UID (\d{1,10})\b/iu.exec(read[1]!);
      return uid ? [{ ...answer, uid: Number(uid[1]), text: read[1]! }] : [];
    });

  try {
    const greeting = await lines.answer();
    if (/^\* BYE\b/iu.test(greeting.text)) no('serverBusy');
    if (!/^\* OK\b/iu.test(greeting.text)) no('serverBrokeOff');
    // As counted bytes, so that no sign of a password can end the line.
    const user = Buffer.from(input.user, 'utf8');
    const password = Buffer.from(input.password, 'utf8');
    const signedIn = await ask([
      `LOGIN {${String(user.length)}}`,
      user,
      ` {${String(password.length)}}`,
      password,
    ]);
    if (signedIn.state === 'NO')
      no(PASSING.test(signedIn.words) ? 'serverBusy' : 'signInRefused');
    if (signedIn.state === 'BAD') no('signInRefused');

    const box = await done('EXAMINE INBOX');
    const told = (name: string) => {
      const found = new RegExp(`^\\* OK \\[${name} (\\d{1,10})\\]`, 'iu');
      const number = box
        .map(({ text }) => found.exec(text)?.[1])
        .find((one) => one !== undefined);
      return number === undefined ? no('serverBrokeOff') : Number(number);
    };
    const body = async (uid: number, part: string, most: number) => {
      const [answer] = fetched(
        await done(`UID FETCH ${String(uid)} (UID BODY.PEEK[${part}])`, {
          literal: most,
        }),
      ).filter((one) => one.uid === uid);
      if (!answer || answer.literals[0]) return answer?.literals[0] ?? null;
      // A short one may stand in quotes. Anything else is no message, and it is
      // never taken for one that is gone.
      const short = /\] (?:"((?:[^"\\]|\\.)*)"|NIL)/isu.exec(answer.text);
      if (!short) return no('serverBrokeOff');
      return Buffer.from(
        (short[1] ?? '').replaceAll(/\\(.)/gsu, '$1'),
        'latin1',
      );
    };
    return {
      validity: told('UIDVALIDITY'),
      next: told('UIDNEXT'),
      async numbers(from, since) {
        // A day of the server's own: one more before it, and the caller looks at
        // the hour.
        const day = searchDay(new Date(since.getTime() - 24 * 60 * 60_000));
        const said = await done(
          `UID SEARCH UID ${String(from)}:* SINCE ${day}`,
          { most: SEARCH_MAXIMUM },
        );
        const found = said.flatMap(({ text }) =>
          /^\* SEARCH\b/iu.test(text)
            ? [...text.matchAll(/ (\d{1,10})(?= |$)/gu)].map((one) =>
                Number(one[1]),
              )
            : [],
        );
        // `n:*` names the last message also when its number is below n.
        return [...new Set(found)]
          .filter((uid) => uid >= from)
          .sort((a, b) => a - b);
      },
      async listed(uids) {
        if (uids.length === 0) return [];
        const wanted = new Set(uids);
        const said = await done(
          `UID FETCH ${uids.join(',')} (UID RFC822.SIZE INTERNALDATE)`,
        );
        return fetched(said)
          .flatMap(({ uid, text }) => {
            const size = /(?:^| )RFC822\.SIZE (\d{1,10})\b/iu.exec(text);
            const date = /(?:^| )INTERNALDATE "([^"]{1,40})"/iu.exec(text);
            const at = date && internalDate(date[1]!);
            return wanted.has(uid) && size && at
              ? [{ uid, size: Number(size[1]), at }]
              : [];
          })
          .sort((a, b) => a.uid - b.uid);
      },
      whole: (uid, most) => body(uid, '', most),
      head: (uid, most) => body(uid, 'HEADER', most),
      close() {
        send('r0 LOGOUT\r\n');
        setTimeout(close, 1_000).unref();
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
