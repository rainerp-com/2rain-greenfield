/**
 * YEAR-SLIPS-1: how much of one PDF a paper takes, asked before it is kept: a
 * paper that no renderer can draw must never be made. The heights follow
 * `document-pdf-worker.ts`, and no line is ever counted too few: a paper that
 * passes here opens, and one very near the end may be refused. The unit test
 * holds this against the renderer itself.
 */
import {
  DOCUMENT_PDF_PAPER_PAGES,
  type DocumentPdfInput,
  type PdfPaper,
} from './document-pdf.js';

type Block = DocumentPdfInput['blocks'][number];

/** The whole of a file: papers whose shares come to no more open together. */
export const WHOLE_FILE = 1_000;
/** What a file is measured in: about the bytes it is written with. Two thirds
 * of what the renderer lets through; drawing as much takes under half of its
 * time, so that a slower machine is no other answer. */
const FILE_UNITS = 650_000;
const PAGE_UNITS = 1_500;
const LINE_UNITS = 130;
const CHARACTER_UNITS = 4;
/** A word wider than its place is measured again for every line it fills. */
const BROKEN_CHARACTER_UNITS = 24;

/** The wider of Helvetica and its bold for each sign from the space to the
 * tilde, with the most that the sign after it can move away. */
const WIDTHS = [
  278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278,
  278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584,
  584, 611, 1015, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611,
  833, 722, 778, 667, 798, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333,
  278, 333, 584, 556, 333, 556, 611, 556, 611, 576, 363, 621, 611, 278, 278,
  556, 278, 889, 611, 611, 611, 611, 409, 556, 333, 611, 556, 778, 556, 556,
  510, 389, 280, 389, 584,
];
const widthOf = (word: string) => {
  let all = 0;
  // An accent takes no more room than its letter; no sign is wider than 1000.
  for (const sign of word.normalize('NFD').replace(/\p{M}/gu, ''))
    all += WIDTHS[sign.charCodeAt(0) - 32] ?? (sign === '\u00a0' ? 278 : 1_000);
  return all / 1_000;
};
/** A line may not end between these though a space stands there. */
const HOLDS = /[^\p{L}\p{N}.,;:\s]$/u;
const HELD = /^[^\p{L}\p{N}]/u;

/** The most lines a text fills in a place so wide, and what drawing it takes. */
export function linesOf(text: string, size: number, room: number) {
  let lines = 0;
  let units = 0;
  for (const paragraph of text.split('\n')) {
    const words: string[] = [];
    // Only the ordinary space parts words: a no-break space belongs to its own.
    for (const word of paragraph.match(/[^ ]+ *| +/gu) ?? []) {
      const last = words.at(-1);
      if (last !== undefined && (HOLDS.test(last.trimEnd()) || HELD.test(word)))
        words[words.length - 1] = last + word;
      else words.push(word);
    }
    lines += 1;
    let left = room;
    for (const word of words) {
      const wide = widthOf(word) * size;
      if (wide > room) {
        // Broken where it can be: of two lines that follow each other, both
        // together are always wider than one.
        lines += Math.ceil((2 * wide) / room);
        left = 0;
        units += BROKEN_CHARACTER_UNITS * word.length;
        continue;
      }
      if (wide > left) {
        lines += 1;
        left = room;
      }
      left -= wide;
      units += CHARACTER_UNITS * word.length;
    }
  }
  return { lines, units: units + LINE_UNITS * lines };
}

const PAGE = { LETTER: [612, 792], A4: [595.28, 841.89] } as const;
const TOP = 46;
/** The heights of a line of the two fonts, for each point of size. */
const LINE = 1.156;
const HEAVY_LINE = 1.19;

/** The share of a file in thousandths, or null where no file holds it: too many
 * pages, too much to draw, or one place that is longer than a page. */
export function rowPaperShare({
  name,
  paper,
  blocks,
}: Pick<PdfPaper, 'name' | 'paper' | 'blocks'>): number | null {
  const [pageWide, pageTall] = PAGE[paper];
  const width = pageWide - 2 * TOP;
  const bottom = pageTall - 60;
  let y: number = TOP;
  let pages = 1;
  let units = 0;
  let fits = true;
  const nextPage = () => {
    pages += 1;
    y = TOP;
  };
  const text = (value: string, size: number, heavy: boolean) => {
    const said = linesOf(value, size, width);
    const tall = said.lines * size * (heavy ? HEAVY_LINE : LINE);
    units += said.units;
    if (tall > bottom - TOP) fits = false;
    if (y + tall > bottom) nextPage();
    y += tall + 8;
  };
  const table = (block: Extract<Block, { readonly kind: 'table' }>) => {
    const column =
      (width - 8 * (block.columns.length - 1)) / block.columns.length;
    const row = (values: readonly string[], heavy: boolean) => {
      const said = values.map((value) => linesOf(value, 10, column));
      return {
        tall:
          Math.max(...said.map(({ lines }) => lines)) *
          10 *
          (heavy ? HEAVY_LINE : LINE),
        units: said.reduce((sum, one) => sum + one.units, 0),
      };
    };
    const head = row(block.columns, true);
    if (y + head.tall + 42 > bottom) nextPage();
    text(block.title, 13, true);
    y += head.tall + 6;
    units += head.units;
    for (const values of block.rows) {
      const one = row(values, false);
      if (one.tall + head.tall + 12 > bottom - TOP) fits = false;
      if (y + one.tall > bottom) {
        nextPage();
        y += head.tall + 6;
        units += head.units;
      }
      y += one.tall + 6;
      units += one.units;
    }
  };
  text(name, 20, true);
  for (const block of blocks)
    if (block.kind === 'table') table(block);
    else if (block.kind === 'heading') text(block.text, 14, true);
    else text(block.text, 11, false);
  const share = Math.ceil(
    ((units + pages * PAGE_UNITS) * WHOLE_FILE) / FILE_UNITS,
  );
  return fits && pages <= DOCUMENT_PDF_PAPER_PAGES && share <= WHOLE_FILE
    ? share
    : null;
}
