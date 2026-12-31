import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  hkdfSync,
  timingSafeEqual,
} from 'node:crypto';

/**
 * OUTSIDE-1, the public site (docs/design-notes/OUTSIDE-1-SITE.md, section 3):
 * the address of a record or a picture holds it enciphered, so that no ID of
 * ours stands on a page. An address opens nothing: each read asks the database
 * again whether that record is shown. Nothing here reads or writes.
 *
 * From the one key come two: one makes the mark, the other enciphers. The mark
 * is made over the purpose, the host and all that the address names, each with
 * its length before it, and it is the start of the enciphering as well. So the
 * same record keeps the same address, and one that was changed, or was made for
 * another purpose, view or host, is nothing.
 */
/** `next page`: the last record of a page of a view, where the next goes on. */
/** `basket`: a record of a view as a press names it that keeps it. */
export type SitePurpose = 'record' | 'picture' | 'next page' | 'basket';
export interface SiteKey {
  /** Stands before the address, so that an old one finds its key. */
  readonly number: number;
  /** An old key reads until then; the first of the file, which writes, has none. */
  readonly until: number | null;
  readonly mark: Buffer;
  readonly encipher: Buffer;
}
const MARK_BYTES = 16;
/** How long an old key may still read, after a change on schedule. */
export const OLD_KEY_DAYS = 90;
const DAY = 86_400_000;

export class SiteKeyRefusal extends Error {
  override readonly name = 'SiteKeyRefusal';
}
const refuse = (sentence: string): never => {
  throw new SiteKeyRefusal(`The key file of the site ${sentence}.`);
};

/**
 * The key file: one key on each line, `<number> <64 hex digits>`, the one that
 * writes first. An old one says the last day on which it still reads, whole and
 * in UTC: `<number> <key> <2027-03-31>`. A stolen key is taken out, and its addresses end at once.
 */
export function readSiteKeys(file: string, now: number): readonly SiteKey[] {
  const derived = (key: Buffer, label: string) =>
    Buffer.from(hkdfSync('sha256', key, '', `north-star-site/${label}`, 32));
  const keys = file
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line, at): SiteKey => {
      const [, number, hex, day] =
        /^([1-9]\d{0,5}) ([0-9a-f]{64})(?: (\d{4}-\d{2}-\d{2}))?$/u.exec(
          line,
        ) ?? refuse(`has a line ${String(at + 1)} that is no key`);
      const until =
        day === undefined ? null : Date.parse(`${day}T00:00:00Z`) + DAY;
      if ((at === 0) !== (until === null))
        return refuse(
          'says until when each old key reads, and nothing of the first, which writes',
        );
      if (
        until !== null &&
        !(Number.isFinite(until) && until <= now + (OLD_KEY_DAYS + 1) * DAY)
      )
        return refuse(
          `lets an old key read for more than ${String(OLD_KEY_DAYS)} days`,
        );
      const key = Buffer.from(hex!, 'hex');
      return {
        number: Number(number),
        until,
        mark: derived(key, 'mark'),
        encipher: derived(key, 'encipher'),
      };
    });
  if (keys.length === 0) return refuse('holds no key');
  if (new Set(keys.map(({ number }) => number)).size !== keys.length)
    return refuse('has two keys of one number');
  return keys;
}

/** Each part with its length before it, so that no two lists of parts are
 * the same bytes. */
const packed = (parts: readonly string[]): Buffer =>
  Buffer.concat(
    parts.flatMap((part) => {
      const bytes = Buffer.from(part, 'utf8');
      const length = Buffer.alloc(4);
      length.writeUInt32BE(bytes.length);
      return [length, bytes];
    }),
  );
function unpacked(bytes: Buffer): readonly string[] | null {
  const parts: string[] = [];
  for (let at = 0; at < bytes.length;) {
    if (at + 4 > bytes.length) return null;
    const end = at + 4 + bytes.readUInt32BE(at);
    if (end > bytes.length) return null;
    parts.push(bytes.toString('utf8', at + 4, end));
    at = end;
  }
  return parts;
}
const markOf = (
  key: SiteKey,
  purpose: SitePurpose,
  host: string,
  parts: readonly string[],
): Buffer =>
  createHmac('sha256', key.mark)
    .update(packed([purpose, host, ...parts]))
    .digest()
    .subarray(0, MARK_BYTES);

export interface SiteAddresses {
  write(purpose: SitePurpose, parts: readonly string[]): string;
  /** What an address names, and whether an old key wrote it; null: nothing. */
  read(
    purpose: SitePurpose,
    address: string,
  ): { readonly parts: readonly string[]; readonly old: boolean } | null;
}
export function siteAddresses(
  keys: readonly SiteKey[],
  host: string,
  now: () => number,
): SiteAddresses {
  const writes = keys[0]!;
  return {
    write: (purpose, parts) => {
      const mark = markOf(writes, purpose, host, parts);
      const cipher = createCipheriv('aes-256-ctr', writes.encipher, mark);
      const hidden = Buffer.concat([
        mark,
        cipher.update(packed(parts)),
        cipher.final(),
      ]);
      return `${String(writes.number)}.${hidden.toString('base64url')}`;
    },
    read: (purpose, address) => {
      const [, number, text] =
        /^([1-9]\d{0,5})\.([A-Za-z0-9_-]{24,1400})$/u.exec(address) ?? [];
      const key = keys.find((one) => String(one.number) === number);
      if (!key || (key.until !== null && now() >= key.until)) return null;
      const bytes = Buffer.from(text!, 'base64url');
      // One spelling of each address: the last letter can hold spare bits.
      if (bytes.toString('base64url') !== text) return null;
      const mark = bytes.subarray(0, MARK_BYTES);
      const plain = createDecipheriv('aes-256-ctr', key.encipher, mark);
      const parts = unpacked(
        Buffer.concat([
          plain.update(bytes.subarray(MARK_BYTES)),
          plain.final(),
        ]),
      );
      return parts && timingSafeEqual(markOf(key, purpose, host, parts), mark)
        ? { parts, old: key !== writes }
        : null;
    },
  };
}
