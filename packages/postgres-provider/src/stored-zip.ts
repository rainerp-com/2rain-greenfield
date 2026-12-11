// The signature receipt bundle: a stored ZIP (runtime/stored-zip-core.ts) whose
// entry names are flat. RB-2a gave the zip core a per-caller name rule; this
// rule is the bundle's own and is not widened by the XLSX writer's rule.
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import {
  readStoredZipEntries,
  writeStoredZipEntries,
  type ZipEntry,
} from '../../runtime/src/stored-zip-core.js';
import type { KeyEntry, Seal } from './signature-receipt.js';

const NAME = /^[A-Za-z0-9._-]{1,64}$/u;

export type { ZipEntry };

export function writeStoredZip(entries: readonly ZipEntry[]): Buffer {
  return writeStoredZipEntries(entries, NAME);
}

export function readStoredZip(zip: Buffer): ZipEntry[] {
  return readStoredZipEntries(zip, NAME);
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
