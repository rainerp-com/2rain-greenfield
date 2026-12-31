/**
 * FILE-SEARCH-2: the second line of the file reader (`file-text-work.ts`), on the
 * same login: files whose pages gave no words, scans before photos, a few pages a
 * turn (0498). The bytes go to closed processes only (`file-picture-read.ts`).
 */
import type { Pool } from 'pg';

import { textWords } from '../../runtime/src/file-text-find.js';
import { readFilePictures, type PicturesRead } from './file-picture-read.js';
import { RoomWallsMissing } from './code-room-walls.js';
import { openPictureRoom, type PictureRoom } from './file-picture-room.js';

type Look = (
  bytes: Uint8Array,
  pages: readonly number[],
  signal?: AbortSignal,
) => Promise<PicturesRead>;

const picturesIn =
  (room: PictureRoom): Look =>
  (bytes, pages, signal) =>
    readFilePictures(room, bytes, pages, signal);

/** The bytes of a taken file, or null: it went, or the time is over. */
export async function takenBytes(
  pool: Pool,
  file: { readonly ticket: string; readonly byte_length: number },
): Promise<Buffer | null> {
  const parts: Buffer[] = [];
  for (let at = 0; at < file.byte_length; at += parts.at(-1)!.length) {
    const { rows } = await pool.query<{ bytes: Buffer | null }>(
      'SELECT platform.file_text_bytes($1,$2) AS bytes',
      [file.ticket, at],
    );
    const bytes = rows[0]?.bytes;
    if (!bytes?.length) return null;
    parts.push(bytes);
  }
  return Buffer.concat(parts);
}

/** One turn in so many goes to the photos first: old scans can take days, and
 * nobody waits that long for a type plate. */
const PHOTOS_EVERY = 4;

/** Reads one turn of pictures; whether there was one. */
export function filePictures(pool: Pool, look: Look, signal?: AbortSignal) {
  let turns = 0;
  return async (): Promise<boolean> => {
    const { rows } = await pool.query<{
      ticket: string;
      byte_length: number;
      pages: number[];
    }>('SELECT * FROM platform.file_pictures_take($1)', [
      turns % PHOTOS_EVERY === PHOTOS_EVERY - 1,
    ]);
    const [file] = rows;
    if (!file) return false;
    turns += 1;
    const bytes = await takenBytes(pool, file);
    if (!bytes) return true;
    let answer: PicturesRead;
    try {
      // No connection is held while pictures are read.
      answer = await look(bytes, file.pages, signal);
    } catch (error) {
      // No room could be made, or the server stops: nothing is said of the file.
      await pool.query('SELECT platform.file_pictures_back($1)', [file.ticket]);
      throw error;
    }
    const { looked, read, why, pieces } = answer;
    await pool.query('SELECT platform.file_pictures_keep($1,$2)', [
      file.ticket,
      JSON.stringify({
        ...{ looked, read, why },
        pieces: pieces.map(({ place, text }) => ({
          page: place.page,
          said: text,
          words: textWords(text),
        })),
      }),
    ]);
    return true;
  };
}

/** Says of the pages in line that this server has no program for them. */
export const noPictureProgram = async (pool: Pool): Promise<void> => {
  await pool.query('SELECT platform.file_pictures_no_program()');
};

/** Milliseconds after which a server that had no room is asked again. */
const ASK_AGAIN = 5 * 60_000;

/**
 * The turns of a process that runs on. The room is opened at the first of them.
 * Where there is none, or it is lost, that is said and asked again later; the
 * words of files are read meanwhile.
 */
export function pictureTurns(
  pool: Pool,
  report: (what: string) => void,
  signal?: AbortSignal,
  open: () => Promise<PictureRoom> = openPictureRoom,
  now: () => number = () => performance.now(),
): { next(): Promise<boolean>; close(): void } {
  let room: PictureRoom | null = null;
  let notBefore = -Infinity;
  let said = '';
  const say = (what: string) => {
    if (what !== said) report(what);
    said = what;
  };
  const without = (error: unknown) => {
    room?.close();
    room = null;
    notBefore = now() + ASK_AGAIN;
    say(
      `not read: ${error instanceof RoomWallsMissing ? error.message : 'the closed room failed'}`,
    );
  };
  // Asked anew at each turn, for the room may be another by then.
  const turn = filePictures(
    pool,
    (bytes, pages, ends) => picturesIn(room!)(bytes, pages, ends),
    signal,
  );
  return {
    async next() {
      if (!room && now() >= notBefore)
        try {
          room = await open();
          say(`read by ${room.program}`);
        } catch (error) {
          without(error);
        }
      if (!room) {
        await noPictureProgram(pool);
        return false;
      }
      try {
        return await turn();
      } catch (error) {
        if (!(error instanceof RoomWallsMissing)) throw error;
        without(error);
        return false;
      }
    },
    close() {
      room?.close();
      room = null;
    },
  };
}
