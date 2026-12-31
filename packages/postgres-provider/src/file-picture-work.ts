/**
 * FILE-SEARCH-2: the second line of the file reader (`file-text-work.ts`), on the
 * same login: files whose pages gave no words, scans before photos, a few pages a
 * turn (0498). The bytes go to closed processes only (`file-picture-read.ts`).
 */
import type { Pool } from 'pg';

import { textWords } from '../../runtime/src/file-text-find.js';
import { readFilePictures, type PicturesRead } from './file-picture-read.js';
import type { PictureRoom } from './file-picture-room.js';

type Look = (
  bytes: Uint8Array,
  pages: readonly number[],
  signal?: AbortSignal,
) => Promise<PicturesRead>;

export const picturesIn =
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

/** Reads one turn of pictures; whether there was one. */
export function filePictures(pool: Pool, look: Look, signal?: AbortSignal) {
  return async (): Promise<boolean> => {
    const { rows } = await pool.query<{
      ticket: string;
      byte_length: number;
      pages: number[];
    }>('SELECT * FROM platform.file_pictures_take()');
    const [file] = rows;
    if (!file) return false;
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
