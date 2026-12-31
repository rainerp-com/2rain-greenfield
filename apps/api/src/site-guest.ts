import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage } from 'node:http';

import type { BasketAnswer } from './site-pages.js';

/**
 * OUTSIDE-1, a guest of the public site (docs/design-notes/OUTSIDE-1-SITE.md,
 * section 6): the key in the browser, what a press says, and which guests this
 * process knows. The key stands in a cookie and in no address, page or log.
 */
export type GuestSaid =
  'full' | 'gone' | 'kept' | 'many' | 'nobody' | 'none' | 'shortly';
/** The four functions of the guest's login. */
export interface SiteGuests {
  begin(key: Buffer, view: string, record: string): Promise<GuestSaid>;
  /** `many`: so many of a line that is there, 0 to take it out; null: kept if it
   * is not there yet. */
  keep(
    key: Buffer,
    view: string,
    record: string,
    many: number | null,
  ): Promise<GuestSaid>;
  kept(key: Buffer | null): Promise<BasketAnswer | null>;
  empty(key: Buffer): Promise<void>;
}

/** `__Host-`: only this very host sets it, only over HTTPS, for all of it. */
const COOKIE = '__Host-basket';
const KEY = /^[A-Za-z0-9_-]{43}$/u;
export const newGuestKey = (): Buffer => randomBytes(32);
export function guestKeyOf(req: IncomingMessage): Buffer | null {
  const found = (req.headers.cookie ?? '')
    .split(';')
    .map((one) => one.trim())
    .filter((one) => one.startsWith(`${COOKIE}=`))
    .map((one) => one.slice(COOKIE.length + 1));
  const [text] = found;
  if (found.length !== 1 || !KEY.test(text!)) return null;
  const key = Buffer.from(text!, 'base64url');
  // One spelling of each key: the last letter can hold spare bits.
  return key.toString('base64url') === text ? key : null;
}
/** `days`: how long the browser keeps it; without them until it is closed, and
 * the basket, which is shown next, says how long. */
export const guestCookie = (key: Buffer | null, days?: number): string =>
  `${COOKIE}=${key?.toString('base64url') ?? ''}; Path=/; Secure; HttpOnly; SameSite=Lax${
    key === null
      ? '; Max-Age=0'
      : days === undefined
        ? ''
        : `; Max-Age=${String(days * 86_400)}`
  }`;

/** By the digest of their key, the guests that the database told of since this
 * process began. Only they are counted as themselves (site-limits.ts): a key
 * that somebody made up is nobody's. */
export function knownGuests(most = 50_000) {
  const known = new Set<string>();
  const name = (key: Buffer) =>
    createHash('sha256').update(key).digest('base64url');
  return {
    /** Whom this key counts as, or null. */
    of: (key: Buffer | null): string | null => {
      const one = key && name(key);
      return one && known.has(one) ? one : null;
    },
    add(key: Buffer): void {
      const one = name(key);
      known.delete(one);
      known.add(one);
      if (known.size > most) known.delete(known.values().next().value!);
    },
    forget: (key: Buffer): void => void known.delete(name(key)),
  };
}

/** What a press can hold: an address of ours and a number. */
const MOST_BYTES = 8_192;
/** What a form without script sends; null: something else, or too much. */
export async function pressed(
  req: IncomingMessage,
): Promise<URLSearchParams | null> {
  if (
    req.headers['content-type']?.split(';')[0]!.trim().toLowerCase() !==
    'application/x-www-form-urlencoded'
  )
    return null;
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    const part = chunk as Buffer;
    bytes += part.length;
    if (bytes > MOST_BYTES) return null;
    chunks.push(part);
  }
  return new URLSearchParams(Buffer.concat(chunks).toString('utf8'));
}

/** An error after which nobody can say whether a press was done: the question
 * was sent, and the database did not answer that it failed. */
export const unsureOf = (error: unknown): boolean =>
  (error as { sent?: unknown }).sent === true &&
  !/^(?=.*\d)[0-9A-Z]{5}$/u.test(String((error as { code?: unknown }).code));
