/**
 * FILE-SEARCH-2: the words printed on the pictures of one stored file: a photo, or
 * pages of a PDF that gave none (a scan). For a background job. Nothing here reads
 * a database or keeps anything, and every piece is marked as less sure.
 */
import {
  detectFileText,
  FileTextPieces,
  type FileTextPiece,
} from '@north-star/runtime/file-text';

import { inClosedWorker } from './closed-worker.js';
import type {
  PictureLayout,
  PictureRefusal,
  PictureRoom,
} from './file-picture-room.js';

/** Pages of one turn, and the milliseconds after which none more is begun, so
 * that a new manual never waits long. */
const TURN = Object.freeze({ pages: 10, milliseconds: 45_000 });
/** A photo that gave this many words is a page of print: it is not read twice. */
const PRINT = 100;
/** Letters kept of one page: more than any page of print holds. */
const LETTERS = 40_000;
/** The program says of each word how sure it is, 0 to 100. Under `word` one is
 * left out; a reading that is under `whole` in the middle is none: a pattern, or
 * a page that was read the wrong way up. */
const SURE = Object.freeze({ word: 30, whole: 50 });
/** A file is held for ten minutes (0499). The longest turn: its pictures are
 * taken out twice, then one page is read, four pictures of `PICTURE_BOUNDS.clock`. */
export const TAKEN_OUT = Object.freeze({
  output: 64,
  clock: 120,
  cpu: 100,
  memory: 3072,
  heap: 1536,
});

export type PictureWhy = PictureRefusal | 'noWords';
export interface PicturesRead {
  /** Pages that were looked at, at least one; the rest is for another turn. */
  readonly looked: readonly number[];
  /** Those of them that gave words. */
  readonly read: readonly number[];
  readonly pieces: readonly FileTextPiece[];
  /** Why one of them gave none. */
  readonly why: PictureWhy | null;
}

/** The lines of a reading, from the table the program writes. */
export function readingLines(table: string): string[] {
  const lines: { key: string; words: string[] }[] = [];
  let sum = 0;
  let count = 0;
  for (const row of table.split('\n')) {
    const cells = row.split('\t');
    const said = cells[11]?.trim() ?? '';
    // 5: a word. The others are the boxes around it.
    if (cells[0] !== '5' || said === '') continue;
    const sure = Number(cells[10]);
    sum += sure;
    count += 1;
    if (!(sure >= SURE.word)) continue;
    const key = cells.slice(1, 5).join(' ');
    if (lines.at(-1)?.key !== key) lines.push({ key, words: [] });
    lines.at(-1)!.words.push(said);
  }
  return count > 0 && sum / count >= SURE.whole
    ? lines.map(({ words }) => words.join(' '))
    : [];
}

/** What several readings of one page say together: a line that brings no word
 * the ones before it lack is left out. */
function together(readings: readonly (readonly string[])[]): string {
  const known = new Set<string>();
  const kept: string[] = [];
  for (const lines of readings) {
    const words = lines.map((line) => line.split(' '));
    lines.forEach((line, i) => {
      if (words[i]!.some((word) => !known.has(word))) kept.push(line);
    });
    for (const word of words.flat()) known.add(word);
  }
  return kept.join('\n').slice(0, LETTERS);
}

interface PagePictures {
  readonly page: number;
  readonly why: PictureRefusal | null;
  readonly pictures: readonly string[];
}

async function pagesOf(
  bytes: Uint8Array,
  pages: readonly number[],
  signal?: AbortSignal,
): Promise<readonly PagePictures[]> {
  const { output, ended } = await inClosedWorker(
    {
      specifier: '@north-star/postgres-provider/document-text-worker',
      args: ['pictures', JSON.stringify(pages)],
      ...TAKEN_OUT,
    },
    bytes,
    signal,
  );
  const none = (why: PictureRefusal) =>
    pages.map((page) => ({ page, why, pictures: [] }));
  if (ended === 'bounds')
    // One page may be the fault of all: then each stands for itself.
    return pages.length > 1
      ? pagesOf(bytes, pages.slice(0, 1), signal)
      : none('tooLarge');
  if (ended) throw new Error('The file text worker did not start');
  const answer = JSON.parse(output) as {
    text?: { readonly pages: readonly PagePictures[] };
  };
  return answer.text?.pages.length ? answer.text.pages : none('damaged');
}

export async function readFilePictures(
  room: Pick<PictureRoom, 'read'>,
  bytes: Uint8Array,
  /** Those not looked at yet, in order; not empty. */
  pages: readonly number[],
  signal?: AbortSignal,
  now: () => number = () => performance.now(),
): Promise<PicturesRead> {
  const start = now();
  const photo = detectFileText(bytes, null) !== 'pdf';
  const wanted = pages.slice(0, TURN.pages);
  const found: readonly PagePictures[] = photo
    ? [{ page: 1, why: null, pictures: [] }]
    : await pagesOf(bytes, wanted, signal);
  // A photo may show a page of paper or a plate with a few words, turned or not:
  // each way finds words that the other misses.
  const layouts: readonly PictureLayout[] = photo
    ? ['page', 'sparse']
    : ['page'];
  const looked: number[] = [];
  const read: number[] = [];
  const pieces = new FileTextPieces();
  let why: PictureWhy | null = null;
  for (const one of found) {
    if (looked.length > 0 && now() - start > TURN.milliseconds) break;
    let missed: PictureWhy | null = one.why;
    const readings: string[][] = [];
    for (const picture of photo
      ? [bytes]
      : one.pictures.map((text) => Buffer.from(text, 'base64')))
      for (const layout of layouts) {
        const answer = await room.read(picture, layout, signal);
        if ('why' in answer) {
          missed ??= answer.why;
          break;
        }
        const lines = readingLines(answer.table);
        readings.push(lines);
        if (lines.join(' ').split(' ').length >= PRINT) break;
      }
    looked.push(one.page);
    const text = together(readings);
    if (text.trim() !== '') {
      read.push(one.page);
      pieces.add({ page: one.page }, text, false);
    } else why = missed ?? why ?? 'noWords';
  }
  return { looked, read, pieces: pieces.pieces, why };
}
