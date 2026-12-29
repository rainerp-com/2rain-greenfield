/**
 * SCAN-1: the code of a record as a paper draws it: which places are dark, with
 * nothing said yet of its size. The renderer chooses the size by the room there
 * is, and refuses one that no scanner could read.
 */
import {
  BARS_BORDER,
  code128Bars,
  QR_BORDER,
  qrSquares,
} from '../../canonical-model/src/code-drawing.js';
import {
  LABEL_SIZES,
  type LabelSize,
} from '../../canonical-model/src/label-paper.js';
import { DocumentRequestError } from '../../runtime/src/document-gateway.js';

/** The code of a record, or of one batch or unit of it by its number. */
export interface PrintedCode {
  readonly code: string;
  readonly part: string | null;
  /** Our own address, where a label is printed. */
  readonly origin?: string;
}

/** `wide` and `high` with the white it needs around it, in its own steps; each
 * dark piece as [from the left, from the top, how wide]. Bars have no height. */
export interface DrawnCode {
  readonly kind: 'code';
  readonly draw: 'qr' | 'bars';
  readonly text: string;
  readonly wide: number;
  readonly dark: readonly (readonly [number, number, number])[];
}

/** What a QR code says that a phone opens: our address, then the code. */
export const codeAddress = (origin: string, code: string): string =>
  `${origin}/?code=${encodeURIComponent(code)}`;

const refused = (sentence: string) => new DocumentRequestError(422, sentence);
export const NO_CODE_TO_PRINT =
  'This record has no code yet, so there is nothing to scan on it. Add or make its code first.';
export const NO_ADDRESS_HERE =
  'This label has a QR code with an address, so it is printed with “Print label” on the page of the record, or over ticked rows.';
export const LABEL_TOO_FULL =
  'What stands on this paper does not fit on its size, or its code would be too small to scan. Choose a larger size, or show less.';

export function drawnCode(
  draw: 'qr' | 'bars',
  text: string,
  /** What it says to a scanner, where that is more than the text beside it. */
  says = text,
): DrawnCode {
  if (draw === 'bars') {
    const drawn = code128Bars(text);
    if (!drawn)
      throw refused(
        `Bars cannot say “${text}”: they know only letters without accents, digits and plain signs. Print it as a QR code.`,
      );
    return {
      kind: 'code',
      draw,
      text,
      wide: drawn.width + 2 * BARS_BORDER,
      dark: drawn.bars.map(({ at, wide }) => [at + BARS_BORDER, 0, wide]),
    };
  }
  const squares = qrSquares(says);
  if (!squares) throw refused(LABEL_TOO_FULL);
  return {
    kind: 'code',
    draw,
    text,
    wide: squares.length + 2 * QR_BORDER,
    dark: squares.flatMap((row, top) => {
      const runs: [number, number, number][] = [];
      row.forEach((dark, left) => {
        const last = runs.at(-1);
        if (!dark) return;
        if (last && left && row[left - 1]) last[2]++;
        else runs.push([left + QR_BORDER, top + QR_BORDER, 1]);
      });
      return runs;
    }),
  };
}

/** Millimetres as the points of a PDF. */
export const labelPoints = (size: LabelSize): readonly [number, number] => {
  const [wide, high] = LABEL_SIZES[size];
  return [(wide * 72) / 25.4, (high * 72) / 25.4];
};
