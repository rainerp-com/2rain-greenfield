import { constants, crc32, createDeflateRaw } from 'node:zlib';

import type { DocumentScanner } from '../../../packages/postgres-provider/src/document-content.js';
import { DocumentRequestError } from '../../../packages/runtime/src/document-gateway.js';

/**
 * FILE-ROOM-1: ClamAV leaves out what is over its limits and still answers
 * "OK", unless its settings say `AlertExceedsMax yes`. So it is asked once with
 * a small ZIP that holds one file of 520 MiB, itself a ZIP: 520 MiB of nothing,
 * more than our own check lets a packed file hold (document-office-worker.mjs),
 * and, behind it, the harmless text every virus scanner is tried with. Who
 * leaves that one file out has not seen the text, and who then answers "OK" is
 * trusted with no file at all.
 */
const NOTHING = 520;
/** The test text of EICAR, put together here so that no scanner of a developer
 * takes this file for one. */
const TRIED_WITH = [
  'X5O!P%@AP[4\\PZX54(P^)7CC)7}$',
  'EICAR-STANDARD-ANTIVIRUS-',
  'TEST-FILE!$H+H*',
].join('');

interface Part {
  readonly name: string;
  readonly crc: number;
  readonly size: number;
  /** Its bytes in stretches, packed or as they are. */
  readonly bytes: readonly Buffer[];
  readonly stored: boolean;
}
const lengthOf = (stretches: readonly Buffer[]) =>
  stretches.reduce((sum, one) => sum + one.length, 0);
/** The ZIP in stretches, so that nobody holds the 520 MiB. */
function zip(parts: readonly Part[]): readonly Buffer[] {
  const files: Buffer[] = [];
  const directory: Buffer[] = [];
  let at = 0;
  for (const { name, crc, size, bytes, stored } of parts) {
    const length = lengthOf(bytes);
    const about = Buffer.alloc(26);
    about.writeUInt16LE(20, 0);
    about.writeUInt16LE(stored ? 0 : 8, 4);
    about.writeUInt16LE(0x21, 8);
    about.writeUInt32LE(crc, 10);
    about.writeUInt32LE(length, 14);
    about.writeUInt32LE(size, 18);
    about.writeUInt16LE(name.length, 22);
    const place = Buffer.alloc(14);
    place.writeUInt32LE(at, 10);
    files.push(
      Buffer.from('PK\x03\x04', 'latin1'),
      about,
      Buffer.from(name),
      ...bytes,
    );
    directory.push(
      Buffer.from('PK\x01\x02\x14\x00', 'latin1'),
      about,
      place,
      Buffer.from(name),
    );
    at += 30 + name.length + length;
  }
  const listed = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(parts.length, 8);
  end.writeUInt16LE(parts.length, 10);
  end.writeUInt32LE(listed.length, 12);
  end.writeUInt32LE(at, 16);
  return [...files, listed, end];
}

const asIs = (name: string, bytes: readonly Buffer[]): Part => ({
  name,
  crc: bytes.reduce((crc, one) => crc32(one, crc), 0),
  size: lengthOf(bytes),
  bytes,
  stored: true,
});
async function packed(part: Part): Promise<Part> {
  const packer = createDeflateRaw({ level: constants.Z_BEST_SPEED });
  const out: Buffer[] = [];
  packer.on('data', (piece: Buffer) => out.push(piece));
  const ended = new Promise<void>((resolve, reject) => {
    packer.once('end', resolve);
    packer.once('error', reject);
  });
  for (const stretch of part.bytes)
    if (!packer.write(stretch))
      await new Promise((resolve) => packer.once('drain', resolve));
  packer.end();
  await ended;
  return { ...part, bytes: out, stored: false };
}

let made: Promise<Buffer> | undefined;
/** The file it is asked with; the same bytes each time. */
export const scannerProbe = (): Promise<Buffer> =>
  (made ??= (async () => {
    const mebibyte = Buffer.alloc(1024 * 1024);
    const inner = zip([
      asIs('nothing', Array<Buffer>(NOTHING).fill(mebibyte)),
      asIs('eicar.com', [Buffer.from(TRIED_WITH)]),
    ]);
    return Buffer.concat(zip([await packed(asIs('inner.zip', inner))]));
  })());

/** Asks a scanner once whether it says so when it leaves something out; until
 * it did, every file waits. */
export function saysWhatItLeftOut(
  scanner: DocumentScanner,
  told: (sentence: string) => unknown = (sentence) =>
    process.stderr.write(sentence),
): () => Promise<void> {
  let asked: Promise<void> | undefined;
  return () =>
    (asked ??= (async () => {
      const bytes = await scannerProbe();
      const { clean } = await scanner.scan({
        bytes,
        contentType: 'application/octet-stream',
        digest: '',
        signal: AbortSignal.timeout(60_000),
      });
      if (!clean) return;
      told(
        'ClamAV calls files clean that it did not look at whole. Set "AlertExceedsMax yes" in clamd.conf and start it again. Until then no file is taken.\n',
      );
      throw new DocumentRequestError(503, 'Document scanning is unavailable.');
    })().catch((error: unknown) => {
      asked = undefined;
      throw error;
    }));
}
