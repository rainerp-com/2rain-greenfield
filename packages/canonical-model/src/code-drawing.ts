/**
 * SCAN-1: a code drawn as a QR code (ISO/IEC 18004, model 2) or as bars (Code
 * 128). Pure: it answers which squares or bars are dark, and whoever draws them
 * chooses how large. Nothing of it knows a paper, a label or a record.
 */

/** The dark squares of a QR code, row by row; without its white border. */
export type QrSquares = readonly (readonly boolean[])[];
/** The white border a QR code needs around it, in squares. */
export const QR_BORDER = 4;
/** The white a bar code needs on each side, in bar widths. */
export const BARS_BORDER = 10;

// ------------------------------------------------------------------ QR code

/**
 * Versions 1 to 10 at level M (about 15 % of it may be lost, as on a scratched
 * label): check bytes of a block, then the blocks as [how many, data bytes].
 */
const VERSIONS: readonly {
  readonly check: number;
  readonly blocks: readonly (readonly [number, number])[];
  /** The middles of the small squares that keep the grid straight. */
  readonly align: readonly number[];
}[] = [
  { check: 10, blocks: [[1, 16]], align: [] },
  { check: 16, blocks: [[1, 28]], align: [6, 18] },
  { check: 26, blocks: [[1, 44]], align: [6, 22] },
  { check: 18, blocks: [[2, 32]], align: [6, 26] },
  { check: 24, blocks: [[2, 43]], align: [6, 30] },
  { check: 16, blocks: [[4, 27]], align: [6, 34] },
  { check: 18, blocks: [[4, 31]], align: [6, 22, 38] },
  {
    check: 22,
    blocks: [
      [2, 38],
      [2, 39],
    ],
    align: [6, 24, 42],
  },
  {
    check: 22,
    blocks: [
      [3, 36],
      [2, 37],
    ],
    align: [6, 26, 46],
  },
  {
    check: 26,
    blocks: [
      [4, 43],
      [1, 44],
    ],
    align: [6, 28, 50],
  },
];

// The numbers of GF(256) over x^8 + x^4 + x^3 + x^2 + 1, as powers of 2.
const POWER: number[] = [];
const LOG: number[] = [];
for (let at = 0, value = 1; at < 255; at++) {
  POWER[at] = value;
  LOG[value] = at;
  value = value << 1;
  if (value > 255) value ^= 0x11d;
}
const times = (a: number, b: number): number =>
  a && b ? POWER[(LOG[a]! + LOG[b]!) % 255]! : 0;

/** The check bytes of a block (Reed-Solomon). */
export function qrCheckBytes(
  data: readonly number[],
  count: number,
): readonly number[] {
  let divisor = [1];
  for (let at = 0; at < count; at++) {
    const next = [...divisor, 0];
    divisor.forEach((one, index) => {
      next[index + 1]! ^= times(one, POWER[at]!);
    });
    divisor = next;
  }
  const rest = [...data, ...Array.from({ length: count }, () => 0)];
  for (let at = 0; at < data.length; at++) {
    const lead = rest[at]!;
    if (lead)
      divisor.forEach((one, index) => {
        rest[at + index]! ^= times(one, lead);
      });
  }
  return rest.slice(data.length);
}

/** What is left of `value` after the division by `by`, both as polynomials. */
function remainder(value: number, by: number): number {
  const length = 32 - Math.clz32(by);
  let rest = value << (length - 1);
  while (32 - Math.clz32(rest) >= length)
    rest ^= by << (32 - Math.clz32(rest) - length);
  return rest;
}
/** Level M and the mask, with their own check bits. */
export const qrFormatBits = (mask: number): number =>
  ((mask << 10) | remainder(mask, 0x537)) ^ 0x5412;
export const qrVersionBits = (version: number): number =>
  (version << 12) | remainder(version, 0x1f25);

const MASKS: readonly ((row: number, column: number) => boolean)[] = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0,
];

/** How hard a drawing is to read: runs, blocks, false corners, too dark. */
function penalty(squares: readonly (readonly boolean[])[]): number {
  const size = squares.length;
  let score = 0;
  const corner = [true, false, true, true, true, false, true];
  const quiet = [false, false, false, false];
  const patterns = [
    [...corner, ...quiet],
    [...quiet, ...corner],
  ];
  for (const at of [
    (line: number, place: number) => squares[line]![place]!,
    (line: number, place: number) => squares[place]![line]!,
  ])
    for (let line = 0; line < size; line++) {
      let run = 0;
      for (let place = 0; place < size; place++) {
        run = place && at(line, place) === at(line, place - 1) ? run + 1 : 1;
        if (run === 5) score += 3;
        else if (run > 5) score += 1;
        for (const pattern of patterns)
          if (
            place + pattern.length <= size &&
            pattern.every((dark, step) => at(line, place + step) === dark)
          )
            score += 40;
      }
    }
  let dark = 0;
  for (let row = 0; row < size; row++)
    for (let column = 0; column < size; column++) {
      const one = squares[row]![column]!;
      if (one) dark++;
      if (
        row + 1 < size &&
        column + 1 < size &&
        one === squares[row]![column + 1]! &&
        one === squares[row + 1]![column]! &&
        one === squares[row + 1]![column + 1]!
      )
        score += 3;
    }
  return (
    score + 10 * Math.floor(Math.abs((dark * 100) / (size * size) - 50) / 5)
  );
}

/** Null: the text is too long for a label of any size. */
export function qrSquares(text: string): QrSquares | null {
  const bytes = [...new TextEncoder().encode(text)];
  const version =
    1 +
    VERSIONS.findIndex(({ blocks }, index) => {
      const room = blocks.reduce((sum, [many, data]) => sum + many * data, 0);
      return bytes.length + (index >= 9 ? 3 : 2) <= room;
    });
  if (!version) return null;
  const { check, blocks, align } = VERSIONS[version - 1]!;

  // The kind (bytes), how many, the bytes themselves, and filling.
  const bits: number[] = [];
  const put = (value: number, length: number) => {
    for (let at = length - 1; at >= 0; at--) bits.push((value >> at) & 1);
  };
  const room = blocks.reduce((sum, [many, data]) => sum + many * data, 0);
  put(4, 4);
  put(bytes.length, version >= 10 ? 16 : 8);
  bytes.forEach((byte) => put(byte, 8));
  put(0, Math.min(4, room * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const words: number[] = [];
  for (let at = 0; at < bits.length; at += 8)
    words.push(bits.slice(at, at + 8).reduce((all, bit) => all * 2 + bit, 0));
  for (let at = 0; words.length < room; at++) words.push(at % 2 ? 17 : 236);

  // Each block with its check bytes, then one byte of each block in turn.
  let from = 0;
  const parts = blocks.flatMap(([many, length]) =>
    Array.from({ length: many }, () => {
      const data = words.slice(from, (from += length));
      return { data, checks: qrCheckBytes(data, check) };
    }),
  );
  const longest = Math.max(...parts.map(({ data }) => data.length));
  const stream = [
    ...Array.from({ length: longest }, (_, at) =>
      parts.flatMap(({ data }) => (at < data.length ? [data[at]!] : [])),
    ).flat(),
    ...Array.from({ length: check }, (_, at) =>
      parts.map(({ checks }) => checks[at]!),
    ).flat(),
  ];

  const size = 17 + 4 * version;
  const squares: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false),
  );
  const fixed: boolean[][] = squares.map((row) => [...row]);
  const set = (row: number, column: number, dark: boolean) => {
    if (row < 0 || column < 0 || row >= size || column >= size) return;
    squares[row]![column] = dark;
    fixed[row]![column] = true;
  };
  for (let at = 0; at < size; at++) {
    set(6, at, at % 2 === 0);
    set(at, 6, at % 2 === 0);
  }
  for (const [row, column] of [
    [3, 3],
    [3, size - 4],
    [size - 4, 3],
  ] as const)
    for (let down = -4; down <= 4; down++)
      for (let along = -4; along <= 4; along++) {
        const ring = Math.max(Math.abs(down), Math.abs(along));
        set(row + down, column + along, ring !== 2 && ring !== 4);
      }
  const last = align.length - 1;
  align.forEach((row, down) =>
    align.forEach((column, along) => {
      // The three corners have a large square already.
      if (
        (!down && !along) ||
        (!down && along === last) ||
        (down === last && !along)
      )
        return;
      for (let y = -2; y <= 2; y++)
        for (let x = -2; x <= 2; x++)
          set(row + y, column + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
    }),
  );
  const writeFormat = (mask: number) => {
    const format = qrFormatBits(mask);
    for (let at = 0; at < 15; at++) {
      const dark = ((format >> at) & 1) === 1;
      if (at < 6) set(at, 8, dark);
      else if (at < 8) set(at + 1, 8, dark);
      else if (at === 8) set(8, 7, dark);
      else set(8, 14 - at, dark);
      if (at < 8) set(8, size - 1 - at, dark);
      else set(size - 15 + at, 8, dark);
    }
    set(size - 8, 8, true);
  };
  writeFormat(0);
  if (version >= 7) {
    const own = qrVersionBits(version);
    for (let at = 0; at < 18; at++) {
      const dark = ((own >> at) & 1) === 1;
      const far = size - 11 + (at % 3);
      const near = Math.floor(at / 3);
      set(far, near, dark);
      set(near, far, dark);
    }
  }
  // Upwards and downwards in pairs of columns, from the right.
  let at = 0;
  for (let right = size - 1, up = true; right > 0; right -= 2, up = !up) {
    if (right === 6) right--;
    for (let step = 0; step < size; step++) {
      const row = up ? size - 1 - step : step;
      for (const column of [right, right - 1]) {
        if (fixed[row]![column]) continue;
        const word = stream[at >> 3];
        squares[row]![column] =
          word !== undefined && ((word >> (7 - (at & 7))) & 1) === 1;
        at++;
      }
    }
  }
  let best: { readonly score: number; readonly drawn: boolean[][] } | null =
    null;
  for (const [mask, flips] of MASKS.entries()) {
    writeFormat(mask);
    const drawn = squares.map((row, r) =>
      row.map((dark, c) => (fixed[r]![c] ? dark : dark !== flips(r, c))),
    );
    const score = penalty(drawn);
    if (!best || score < best.score) best = { score, drawn };
  }
  return best!.drawn;
}

// ----------------------------------------------------------------- Code 128

/** The widths of the three bars and three gaps of each sign, 0 to 105; the
 * stop has four bars. */
const BARS =
  '212222 222122 222221 121223 121322 131222 122213 122312 132212 221213 221312 231212 112232 122132 122231 113222 123122 123221 223211 221132 221231 213212 223112 312131 311222 321122 321221 312212 322112 322211 212123 212321 232121 111323 131123 131321 112313 132113 132311 211313 231113 231311 112133 112331 132131 113123 113321 133121 313121 211331 231131 213113 213311 213131 311123 311321 331121 312113 312311 332111 314111 221411 431111 111224 111422 121124 121421 141122 141221 112214 112412 122114 122411 142112 142211 241211 221114 413111 241112 134111 111242 121142 121241 114212 124112 124211 411212 421112 421211 212141 214121 412121 111143 111341 131141 114113 114311 411113 411311 113141 114131 311141 411131 211412 211214 211232'.split(
    ' ',
  );
const START_B = 104;
const START_C = 105;
const TO_B = 100;
const TO_C = 99;

/** The numbers of the signs, with their start and check; null for a text that
 * bars cannot say. */
export function code128Signs(text: string): readonly number[] | null {
  if (!text || !/^[\x20-\x7e]+$/u.test(text)) return null;
  const signs: number[] = [];
  let pairs = false;
  for (let at = 0; at < text.length;) {
    const digits = /^\d*/u.exec(text.slice(at))![0].length;
    // Two digits in one sign, where they save room.
    const start = at === 0;
    const worth =
      digits >= 4 && (start || at + digits === text.length || digits >= 6);
    if (pairs ? digits >= 2 : worth && digits % 2 === 0) {
      if (!pairs) signs.push(start ? START_C : TO_C);
      pairs = true;
      signs.push(Number(text.slice(at, at + 2)));
      at += 2;
    } else {
      if (pairs || start) signs.push(start ? START_B : TO_B);
      pairs = false;
      signs.push(text.charCodeAt(at) - 32);
      at++;
    }
  }
  const check =
    signs.reduce((sum, sign, place) => sum + sign * Math.max(place, 1), 0) %
    103;
  return [...signs, check];
}

/** The dark bars from the left, in bar widths; without the white beside them. */
export interface Bars {
  readonly width: number;
  readonly bars: readonly { readonly at: number; readonly wide: number }[];
}
export function code128Bars(text: string): Bars | null {
  const signs = code128Signs(text);
  if (!signs) return null;
  const bars: { at: number; wide: number }[] = [];
  let width = 0;
  for (const widths of [...signs.map((sign) => BARS[sign]!), '2331112'])
    [...widths].forEach((sign, index) => {
      const wide = Number(sign);
      if (index % 2 === 0) bars.push({ at: width, wide });
      width += wide;
    });
  return { width, bars };
}
