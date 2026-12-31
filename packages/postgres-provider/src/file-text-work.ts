/**
 * FILE-SEARCH-1: the process that reads the words of files after they are saved,
 * on a login of its own (`north_star_file_reader`, 0485). That login takes the next
 * file, reads its bytes and hands in its words, and can do nothing else: no record,
 * no person, no other table. The bytes go to a closed worker (`file-text-read.ts`).
 *
 * CLOSED. It runs only where the installer turns NORTH_STAR_FILE_TEXT on and gives
 * it its login. Until then no file has words, and no search finds one by them.
 */
import pg, { type Pool } from 'pg';

import { textWords } from '../../runtime/src/file-text-find.js';
import {
  filePictures,
  noPictureProgram,
  picturesIn,
  takenBytes,
} from './file-picture-work.js';
import { RoomWallsMissing } from './code-room-walls.js';
import { openPictureRoom, type PictureRoom } from './file-picture-room.js';
import {
  FILE_TEXT_READER,
  readFileText,
  type FileTextAnswer,
} from './file-text-read.js';
import {
  superviseWorkerPolls,
  type ScheduledWorker,
} from './worker-scheduler.js';

export const FILE_READER_LOGIN = 'north_star_file_reader';
/** Files one look takes, so that a stop is never far away. */
const AT_A_TIME = 20;

type Read = (
  bytes: Uint8Array,
  kind: string,
  signal?: AbortSignal,
) => Promise<FileTextAnswer>;

/** What the database keeps of an answer. */
function kept(answer: FileTextAnswer) {
  if (answer.kind === 'none') return { why: answer.why };
  const { pieces, gaps } = answer.text;
  return {
    ...gaps,
    pieces: pieces.map(({ place, text, sure }) => ({
      ...place,
      sure,
      said: text,
      words: textWords(text),
    })),
  };
}

export function fileTextWorker(
  pool: Pool,
  read: Read = readFileText,
  reader = FILE_TEXT_READER,
  /** Ends the reading at once; the file goes back to the line. */
  signal?: AbortSignal,
  /** One turn of the second line, asked only when no file waits for its words. */
  pictures: () => Promise<boolean> = () => Promise.resolve(false),
): ScheduledWorker & {
  /** Whether there was a file to read. */
  next(): Promise<boolean>;
} {
  const next = async () => {
    const { rows } = await pool.query<{
      ticket: string;
      content_type: string;
      byte_length: number;
    }>('SELECT * FROM platform.file_text_take($1)', [reader]);
    const [file] = rows;
    if (!file) return false;
    // No connection is held while a file is read.
    let answer: FileTextAnswer;
    if (file.content_type.startsWith('image/'))
      // Its words, if any, come from the second line (file-picture-work.ts).
      answer = {
        kind: 'read',
        text: {
          format: 'picture',
          pieces: [],
          gaps: { unseenPages: [1], hidden: false, cut: false },
        },
      };
    else {
      const bytes = await takenBytes(pool, file);
      // The file went, or the time is over: whoever takes it next reads it.
      if (!bytes) return true;
      try {
        answer = await read(bytes, file.content_type, signal);
      } catch (error) {
        // The reader did not start, or the server stops: nothing is said of the
        // file, and the try is not counted against it.
        await pool.query('SELECT platform.file_text_back($1)', [file.ticket]);
        throw error;
      }
    }
    await pool.query('SELECT platform.file_text_keep($1,$2,$3)', [
      file.ticket,
      reader,
      JSON.stringify(kept(answer)),
    ]);
    return true;
  };
  return {
    next,
    poll: async () => {
      for (
        let done = 0;
        done < AT_A_TIME &&
        !signal?.aborted &&
        ((await next()) || (await pictures()));
        done += 1
      );
    },
  };
}

/** Off unless the one setting says exactly "on". */
export function fileTextConfig(
  env: Readonly<Record<string, string | undefined>>,
): { readonly databaseUrl: string } | undefined {
  const enabled = env.NORTH_STAR_FILE_TEXT;
  if (enabled === undefined || enabled === 'off') return undefined;
  if (enabled !== 'on')
    throw new Error('NORTH_STAR_FILE_TEXT must be on or off');
  const databaseUrl = env.NORTH_STAR_FILE_TEXT_DATABASE_URL ?? '';
  if (
    !URL.canParse(databaseUrl) ||
    new URL(databaseUrl).username !== FILE_READER_LOGIN
  )
    throw new Error(
      `NORTH_STAR_FILE_TEXT_DATABASE_URL must sign in as ${FILE_READER_LOGIN}`,
    );
  return { databaseUrl };
}

export function startFileText(
  { databaseUrl }: { readonly databaseUrl: string },
  reportFailure: () => void,
  /** Said once: with what the words on scans and photos are read, or why not. */
  reportPictures: (what: string) => void = (what) =>
    process.stderr.write(`FILE_PICTURES ${what}\n`),
): { close(): Promise<void> } {
  const pool = new pg.Pool({
    connectionString: databaseUrl,
    connectionTimeoutMillis: 5_000,
    max: 1,
  });
  pool.on('error', reportFailure);
  const ends = new AbortController();
  // Opened at the first look, not before: the server does not wait for it.
  let room: Promise<PictureRoom | null> | undefined;
  const pictures = async () => {
    room ??= openPictureRoom().then(
      (one) => {
        reportPictures(`read by ${one.program}`);
        return one;
      },
      (error: unknown) => {
        reportPictures(
          `not read: ${error instanceof RoomWallsMissing ? error.message : 'the closed room failed'}`,
        );
        return null;
      },
    );
    const open = await room;
    if (open) return filePictures(pool, picturesIn(open), ends.signal)();
    await noPictureProgram(pool);
    return false;
  };
  const stop = superviseWorkerPolls(
    [
      fileTextWorker(
        pool,
        readFileText,
        FILE_TEXT_READER,
        ends.signal,
        pictures,
      ),
    ],
    () => {
      if (!ends.signal.aborted) reportFailure();
    },
    5_000,
  );
  return {
    async close() {
      ends.abort();
      await stop();
      (await room)?.close();
      await pool.end();
    },
  };
}
