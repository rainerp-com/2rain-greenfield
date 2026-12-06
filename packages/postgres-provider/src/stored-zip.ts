// Minimal ZIP: stored entries only (method 0), fixed DOS timestamp, so the
// same inputs give the same bytes. The reader accepts what the writer makes.
import { crc32 } from 'node:zlib';

import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import type { KeyEntry, Seal } from './signature-receipt.js';

const LOCAL = 0x04034b50;
const CENTRAL = 0x02014b50;
const END = 0x06054b50;
const DOS_TIME = 0; // 00:00:00
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01
const MAX_ENTRIES = 64;
const NAME = /^[A-Za-z0-9._-]{1,64}$/u;

export interface ZipEntry {
  name: string;
  data: Buffer;
}

export function writeStoredZip(entries: readonly ZipEntry[]): Buffer {
  const parts: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  const names = new Set<string>();
  for (const { name, data } of entries) {
    if (!NAME.test(name) || names.has(name)) throw new Error('ZIP entry name.');
    names.add(name);
    const nameBytes = Buffer.from(name, 'ascii');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(LOCAL, 0);
    local.writeUInt16LE(20, 4); // version needed
    local.writeUInt16LE(0, 6); // flags
    local.writeUInt16LE(0, 8); // stored
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBytes.length, 26);
    local.writeUInt16LE(0, 28);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(CENTRAL, 0);
    header.writeUInt16LE(20, 4); // version made by
    header.writeUInt16LE(20, 6);
    header.writeUInt16LE(0, 8);
    header.writeUInt16LE(0, 10);
    header.writeUInt16LE(DOS_TIME, 12);
    header.writeUInt16LE(DOS_DATE, 14);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(data.length, 20);
    header.writeUInt32LE(data.length, 24);
    header.writeUInt16LE(nameBytes.length, 28);
    header.writeUInt32LE(offset, 42);
    central.push(header, nameBytes);
    parts.push(local, nameBytes, data);
    offset += local.length + nameBytes.length + data.length;
  }
  const centralBytes = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(centralBytes.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, centralBytes, end]);
}

export function readStoredZip(zip: Buffer): ZipEntry[] {
  const bad = () => new Error('Not a stored ZIP written by this tool.');
  if (zip.length < 22) throw bad();
  const endAt = zip.length - 22;
  if (zip.readUInt32LE(endAt) !== END || zip.readUInt16LE(endAt + 20) !== 0)
    throw bad();
  const count = zip.readUInt16LE(endAt + 10);
  const size = zip.readUInt32LE(endAt + 12);
  let at = zip.readUInt32LE(endAt + 16);
  if (count > MAX_ENTRIES || at + size !== endAt) throw bad();
  const entries: ZipEntry[] = [];
  const names = new Set<string>();
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > endAt || zip.readUInt32LE(at) !== CENTRAL) throw bad();
    if (zip.readUInt16LE(at + 10) !== 0) throw bad();
    const crc = zip.readUInt32LE(at + 16);
    const length = zip.readUInt32LE(at + 24);
    const nameLength = zip.readUInt16LE(at + 28);
    const extra = zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
    const local = zip.readUInt32LE(at + 42);
    const name = zip.toString('ascii', at + 46, at + 46 + nameLength);
    at += 46 + nameLength + extra;
    if (!NAME.test(name) || names.has(name)) throw bad();
    names.add(name);
    if (local + 30 > endAt || zip.readUInt32LE(local) !== LOCAL) throw bad();
    if (zip.readUInt16LE(local + 8) !== 0) throw bad();
    const start =
      local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
    if (start + length > endAt) throw bad();
    const data = Buffer.from(zip.subarray(start, start + length));
    if (crc32(data) !== crc) throw bad();
    entries.push({ name, data });
  }
  if (at !== endAt) throw bad();
  return entries;
}

export function verifyInstructions(rootKids: readonly string[]): string {
  const roots = rootKids.length ? rootKids.join(', ') : '<root kid>';
  return [
    'Signature receipt bundle',
    '',
    'document.pdf  the signed document',
    'receipt.json  the receipt, exactly as stored (do not reformat it)',
    'seals.json    Ed25519 seals over the receipt',
    'keys.json     the key chain; it is not a trust anchor',
    'void.json     present only if the signature was voided: the void receipt',
    'void-seals.json  its seals',
    '',
    'Verify offline (no network, no database):',
    '',
    '  node scripts/verify-signature-receipt.mjs bundle.zip --root <kid>',
    '  node scripts/verify-signature-receipt.mjs bundle.zip --root <kid> \\',
    '    --keys northstar-receipt-keys.json',
    '',
    `Root kid(s) printed when this bundle was made: ${roots}`,
    'Take the root kid from the Signatures section of the record or from the',
    'operator documentation, never from this file. --keys is the published key',
    'set (/.well-known/northstar-receipt-keys.json) or a saved copy.',
    '',
    'Output:',
    '  valid',
    '      a seal verifies under the key set and no kid on its chain is revoked.',
    '  valid — revocation not checked (no current key set supplied)',
    '      a seal verifies, chaining forward from the root kid; without --keys',
    '      the verifier cannot know whether a key was revoked later.',
    '  valid against the supplied key set (root not pinned)',
    '      --keys without --root: the key set is its own anchor; pin a root.',
    '  kind: signed | declined | voided',
    "      the second line names the receipt's kind.",
    '  voided on <time> by <name>: <reason> — void receipt <verdict>',
    '      the signature was voided; the bundle carries the void receipt.',
    '  invalid: <check>',
    '      the first check that failed; the bundle proves nothing.',
    '',
    'Exit status: 0 valid, 1 invalid, 2 usage error.',
    '',
  ].join('\n');
}

export interface ReceiptBundleFiles {
  pdf: Buffer;
  receipt: Buffer;
  seals: Seal[];
  keys: KeyEntry[];
  verifyText: string;
  /** Note 10c: once the signature is voided, the void receipt and its seals. */
  voided?: { receipt: Buffer; seals: Seal[] } | null;
}

// The keys.json shape (§4): revocation reasons stay out of the bundle.
const chainEntry = (k: KeyEntry) => ({
  kid: k.kid,
  spki: k.spki,
  activatedAt: k.activatedAt,
  retiredAt: k.retiredAt,
  revokedAt: k.revokedAt,
  predecessorKid: k.predecessorKid,
  rotationStatement: k.rotationStatement,
});

export function writeReceiptBundle(files: ReceiptBundleFiles): Buffer {
  return writeStoredZip([
    { name: 'document.pdf', data: files.pdf },
    { name: 'receipt.json', data: files.receipt },
    {
      name: 'seals.json',
      data: Buffer.from(canonicalize(files.seals), 'utf8'),
    },
    {
      name: 'keys.json',
      data: Buffer.from(canonicalize(files.keys.map(chainEntry)), 'utf8'),
    },
    { name: 'VERIFY.txt', data: Buffer.from(files.verifyText, 'utf8') },
    ...(files.voided
      ? [
          { name: 'void.json', data: files.voided.receipt },
          {
            name: 'void-seals.json',
            data: Buffer.from(canonicalize(files.voided.seals), 'utf8'),
          },
        ]
      : []),
  ]);
}

export function readReceiptBundle(zip: Buffer): ReceiptBundleFiles {
  const entries = new Map(readStoredZip(zip).map((e) => [e.name, e.data]));
  const get = (name: string) => {
    const data = entries.get(name);
    if (!data) throw new Error(`The bundle has no ${name}.`);
    return data;
  };
  const seals = JSON.parse(get('seals.json').toString('utf8')) as unknown;
  const keys = JSON.parse(get('keys.json').toString('utf8')) as unknown;
  if (!Array.isArray(seals) || !Array.isArray(keys))
    throw new Error('seals.json and keys.json must be arrays.');
  return {
    pdf: get('document.pdf'),
    receipt: get('receipt.json'),
    seals: seals as Seal[],
    keys: keys as KeyEntry[],
    verifyText: entries.get('VERIFY.txt')?.toString('utf8') ?? '',
    voided: entries.has('void.json')
      ? {
          receipt: get('void.json'),
          seals: (() => {
            const v = JSON.parse(
              get('void-seals.json').toString('utf8'),
            ) as unknown;
            if (!Array.isArray(v))
              throw new Error('void-seals.json must be an array.');
            return v as Seal[];
          })(),
        }
      : null,
  };
}
