/**
 * FILE-SEARCH-2: the one place where a picture is given to the program that reads
 * printed words out of it (Tesseract, from the packages of the system). A picture
 * is from outside and the program is large and old, so each runs in a room of its
 * own (`code-room-walls.ts`): no network, no login, a disk that holds this program
 * and its languages and nothing else, and limits on memory and time. A room is
 * never used twice.
 *
 * Nothing here is installed or fetched. Where the program or the room is missing,
 * that is said, and pictures stay unread.
 */
import { spawnSync } from 'node:child_process';
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { overPipes } from './closed-worker.js';
import {
  residentBytes,
  RoomEnd,
  serviceHoldsRooms,
} from './code-room-server.js';
import {
  fillBareDisk,
  linuxForRooms,
  raiseRoom,
  RoomWallsMissing,
} from './code-room-walls.js';

const PROGRAM = '/usr/bin/tesseract';
/** Tells which way up a page stands; no language. */
const UPRIGHT = 'osd';
/** Each language more makes every picture slower. */
const MOST_LANGUAGES = 4;
const MB = 1024 * 1024;
const LIMITS: Readonly<
  Record<
    'dataBytes' | 'processes' | 'cpuSeconds' | 'residentBytes' | 'clock',
    number
  >
> = Object.freeze({
  dataBytes: 1024 * MB,
  processes: 4,
  cpuSeconds: 60,
  /** All of a room, seen from outside: it counts shared memory too. */
  residentBytes: 1280 * MB,
  /** Seconds from its start to its end. */
  clock: 70,
});
/** Megabytes of words and seconds of the clock for one picture. */
export const PICTURE_BOUNDS = Object.freeze({
  output: 8,
  clock: LIMITS.clock,
});
/** Milliseconds in which a room that was ended must be gone. */
const GONE_MS = 5_000;
/** Points of one picture, and of a side; under `least` nothing is legible. */
const POINTS = Object.freeze({ most: 40_000_000, side: 30_000, least: 16 });

export type PictureRefusal = 'unsupported' | 'tooLarge' | 'damaged';
/** `page`: words in lines, as on paper. `sparse`: a few words anywhere, as on a
 * type plate. Both find out for themselves which way up it stands. */
export type PictureLayout = 'page' | 'sparse';
export interface PictureRoom {
  /** As the program names itself, with its languages. */
  readonly program: string;
  read(
    picture: Uint8Array,
    layout: PictureLayout,
    signal?: AbortSignal,
  ): Promise<{ readonly table: string } | { readonly why: PictureRefusal }>;
  close(): void;
}

const LAYOUTS: Readonly<Record<PictureLayout, string>> = {
  page: '1',
  sparse: '12',
};

/** Width and height as the file states them, or null: none that is read here. */
export function pictureSize(
  bytes: Uint8Array,
): { readonly width: number; readonly height: number } | null {
  const b = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (b.length < 26) return null;
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  // Our own TIFF around a fax: its first two entries are its sides.
  if (
    b.subarray(0, 10).equals(Buffer.from('49492a00080000000b00', 'hex')) ||
    b.subarray(0, 10).equals(Buffer.from('49492a00080000000a00', 'hex'))
  )
    return b.length < 34
      ? null
      : { width: b.readUInt32LE(18), height: b.readUInt32LE(30) };
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) return null;
  for (let at = 2; at + 9 < b.length;) {
    if (b[at] !== 0xff) return null;
    const mark = b[at + 1]!;
    if (mark === 0xff) {
      at += 1;
      continue;
    }
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark))
      return { width: b.readUInt16BE(at + 7), height: b.readUInt16BE(at + 5) };
    if (mark === 0xda || mark === 0xd9) return null;
    at += 2 + b.readUInt16BE(at + 2);
  }
  return null;
}

/** The languages of the program and the folder they stand in. */
function installed(): { folder: string; languages: string[] } {
  const told = spawnSync(PROGRAM, ['--list-langs'], {
    encoding: 'utf8',
    env: {},
    timeout: 10_000,
  });
  const lines =
    told.status === 0 ? `${told.stdout}${told.stderr}`.split('\n') : [];
  const folder = /"(\/[^"]+)"/u.exec(lines[0] ?? '')?.[1];
  const all = lines
    .slice(1)
    .filter((one) => /^[a-z]{3}(?:_[a-z]+)?$/iu.test(one));
  const languages = all
    .filter((one) => one !== UPRIGHT)
    .sort(
      (a, b) => Number(b === 'eng') - Number(a === 'eng') || (a < b ? -1 : 1),
    );
  if (!folder || languages.length === 0)
    throw new RoomWallsMissing(
      'the program that reads pictures is not installed',
    );
  if (!all.includes(UPRIGHT))
    throw new RoomWallsMissing(
      'the program that reads pictures lacks its file osd, which tells which way up a page stands',
    );
  if (languages.length > MOST_LANGUAGES)
    throw new RoomWallsMissing(
      `the program that reads pictures has ${String(languages.length)} languages; more than ${String(MOST_LANGUAGES)} are too slow`,
    );
  return { folder, languages };
}

/**
 * Makes the disk of the rooms and tries one. Throws `RoomWallsMissing` with the
 * reason in words where pictures cannot be read on this server.
 */
export async function openPictureRoom(
  /** Test seam: tighter limits. */
  tighter: Partial<typeof LIMITS> = {},
  /** Test seam: what the server says of this service. */
  service?: Parameters<typeof serviceHoldsRooms>[1],
  /** Test seam: a program that was taken over, in the place of the reader. */
  taken?: {
    readonly program: string;
    readonly name: string;
    readonly script: string;
  },
): Promise<PictureRoom> {
  serviceHoldsRooms('the process that reads files', service);
  const limits = { ...LIMITS, ...tighter };
  const linux = linuxForRooms();
  const { folder: data, languages } = installed();
  const own = mkdtempSync(join(tmpdir(), 'erp-pictures-'));
  const close = () => {
    rmSync(own, { recursive: true, force: true });
  };
  try {
    const [disk, place] = [join(own, 'disk'), join(own, 'place')];
    mkdirSync(place, { mode: 0o755 });
    mkdirSync(join(disk, 'words/configs'), { recursive: true, mode: 0o755 });
    fillBareDisk(
      disk,
      [PROGRAM, ...(taken ? [taken.program] : [])].map((one) => [one, one]),
    );
    if (taken) writeFileSync(join(disk, 'words', taken.name), taken.script);
    for (const file of [...languages, UPRIGHT].map(
      (one) => `${one}.traineddata`,
    ))
      copyFileSync(join(data, file), join(disk, 'words', file));
    copyFileSync(join(data, 'configs/tsv'), join(disk, 'words/configs/tsv'));
    const run = async (
      program: readonly string[],
      bytes: Uint8Array,
      signal?: AbortSignal,
    ) => {
      const outer = raiseRoom({
        ...{ disk, place, linux, limits },
        program,
        settings: { TESSDATA_PREFIX: '/words', OMP_THREAD_LIMIT: '1' },
      });
      const end = new RoomEnd(outer);
      // Where `unshare` alone was ended, the room must not live on without it.
      outer.once('exit', () => void end.whole(GONE_MS));
      let tooBig = false;
      const watch = setInterval(() => {
        const first = end.first();
        if (first === null || residentBytes(first) <= limits.residentBytes)
          return;
        tooBig = true;
        end.now();
      }, 100);
      let answer;
      try {
        answer = await overPipes(
          outer,
          bytes,
          { ...PICTURE_BOUNDS, clock: limits.clock },
          signal,
          () => end.now(),
        );
      } finally {
        clearInterval(watch);
        await end.whole(GONE_MS);
      }
      if (end.stands())
        throw new RoomWallsMissing('a room for a picture cannot be ended');
      return { ...answer, tooBig };
    };
    /** The program names itself in a room, or no room can be made. */
    const named = async () => {
      const { output, code } = await run(
        [PROGRAM, '--version'],
        Buffer.alloc(0),
      );
      const name = /^tesseract \S+/u.exec(output ?? '')?.[0];
      if (code !== 0 || !name)
        throw new RoomWallsMissing(
          'a closed room for the program that reads pictures cannot be made here',
        );
      return name;
    };
    const name = await named();
    return {
      program: `${name} (${languages.join(', ')})`,
      close,
      async read(picture, layout, signal) {
        signal?.throwIfAborted();
        const size = pictureSize(picture);
        // The program takes what is no picture for a list of files.
        if (!size) return { why: 'unsupported' };
        const { width, height } = size;
        if (Math.min(width, height) < POINTS.least) return { table: '' };
        if (
          Math.max(width, height) > POINTS.side ||
          width * height > POINTS.most
        )
          return { why: 'tooLarge' };
        const { output, code, tooBig } = await run(
          taken
            ? [taken.program, `/words/${taken.name}`]
            : [
                ...[PROGRAM, 'stdin', 'stdout', '-l', languages.join('+')],
                ...['--psm', LAYOUTS[layout], 'tsv'],
              ],
          picture,
          signal,
        );
        if (code === 0 && output?.startsWith('level\t'))
          return { table: output };
        // Its own fault, or the server's? How a room ended nobody can tell, so
        // another one is tried: this throws where none can be made any more.
        await named();
        return { why: code === 1 && !tooBig ? 'damaged' : 'tooLarge' };
      },
    };
  } catch (error) {
    close();
    throw error;
  }
}
