// FILE-SEARCH-2: the pictures of the pages of a PDF that gave no words, each as
// a file of its own that a reader of pictures takes.
//
// A scan is nearly always one picture. A JPEG goes out as it is; a fax (CCITT)
// gets the head of a TIFF; plain points get the head of a PNG. Nothing is drawn
// and no JPEG is unpacked here. Runs only in the closed worker, whose memory and
// time are limited from outside.
import { Buffer } from 'node:buffer';
import { constants, crc32, deflateSync, inflateSync } from 'node:zlib';
import {
  decodePDFRawStream,
  PDFBool,
  PDFHexString,
  PDFName,
  PDFRawStream,
  PDFStream,
  PDFString,
} from 'pdf-lib';
import {
  at,
  dictOf,
  items,
  nameOf,
  numberOf,
  openPdf,
  PageReader,
} from './document-text-pdf.mjs';

const MB = 1024 * 1024;
const LIMITS = Object.freeze({
  /** Points of one picture, and of one side: an A3 page at 400 points an inch. */
  points: 40_000_000,
  side: 30_000,
  /** Unpacked points of one picture. */
  unpacked: 160 * MB,
  /** What one answer brings, so that its text stays under the output's limit. */
  answer: 40 * MB,
  /** Pictures of one page; a smaller one than this part of it is an ornament. */
  ofPage: 4,
  covers: 0.05,
});

/** Why a page has no picture to read. */
class NoPicture extends Error {
  constructor(why) {
    super(why);
    this.why = why;
  }
}

/**
 * Of these pages, in turn, their pictures in base64, or why there is none
 * (`unsupported`, `tooLarge`, `damaged`). As many pages as one answer holds, and
 * always at least one.
 */
export async function readPdfPictures(bytes, wanted) {
  const { file, pages } = await openPdf(bytes);
  const out = [];
  let size = 0;
  for (const number of wanted) {
    const page = pages[number - 1];
    const made = page
      ? picturesOf(new PageReader(file, page.node).read().drawn)
      : { pictures: [], why: 'damaged' };
    const more = made.pictures.reduce((sum, one) => sum + one.length, 0);
    if (out.length > 0 && size + more > LIMITS.answer) break;
    size += more;
    out.push({
      page: number,
      why: made.why,
      pictures: made.pictures.map((one) => one.toString('base64')),
    });
  }
  return { pages: out };
}

function picturesOf(drawn) {
  const pictures = [];
  let size = 0;
  let why = null;
  const seen = new Set();
  const large = drawn
    .filter(({ covers }) => covers >= LIMITS.covers)
    .filter(({ stream }) => !seen.has(stream) && seen.add(stream));
  // Cut into strips, or drawn by signs and lines: nothing here lays it together.
  if (large.length === 0 || large.length > LIMITS.ofPage)
    return { pictures, why: 'unsupported' };
  for (const { stream } of large)
    try {
      if (!stream) throw new NoPicture('unsupported');
      const made = pictureFile(stream);
      if (size + made.length > LIMITS.answer) throw new NoPicture('tooLarge');
      size += made.length;
      pictures.push(made);
    } catch (error) {
      why ??= error instanceof NoPicture ? error.why : 'damaged';
    }
  return { pictures, why };
}

const truth = (value) => value instanceof PDFBool && value.asBoolean();

function pictureFile(stream) {
  const { dict } = stream;
  const width = numberOf(at(dict, 'Width'), 0);
  const height = numberOf(at(dict, 'Height'), 0);
  if (![width, height].every((n) => Number.isInteger(n) && n > 0))
    throw new NoPicture('damaged');
  if (Math.max(width, height) > LIMITS.side || width * height > LIMITS.points)
    throw new NoPicture('tooLarge');
  if (!(stream instanceof PDFRawStream)) throw new NoPicture('unsupported');
  const listed = (value) => (items(value).length ? items(value) : [value]);
  const filters = listed(at(dict, 'Filter')).map(nameOf).filter(Boolean);
  const settings = dictOf(listed(at(dict, 'DecodeParms'))[filters.length - 1]);
  // White and black changed places.
  const turned = numberOf(items(at(dict, 'Decode'))[0], 0) === 1;
  let data = Buffer.from(stream.contents);
  const kind = filters.at(-1);
  if (
    ['DCTDecode', 'CCITTFaxDecode', 'JBIG2Decode', 'JPXDecode'].includes(kind)
  ) {
    for (const before of filters.slice(0, -1)) {
      if (before !== 'FlateDecode') throw new NoPicture('unsupported');
      data = inflateSync(data, { maxOutputLength: LIMITS.answer });
    }
    if (kind === 'DCTDecode') return data;
    if (kind === 'CCITTFaxDecode')
      return faxFile(data, { width, height, settings, turned });
    throw new NoPicture('unsupported');
  }
  const shape = { width, height, turned, ...colours(dict, turned) };
  if (filters.length === 1 && kind === 'FlateDecode')
    return pointsFile(data, shape, settings);
  if (filters.length > 0)
    data = Buffer.from(decodePDFRawStream(stream).decode());
  return pngOf(shape, withRowMarks(data, shape, 0));
}

// ---------------------------------------------------------------------------
// Plain points: a PNG
// ---------------------------------------------------------------------------

/** Values of one point, bits of each, and the table they point into, if any. */
function colours(dict, turned) {
  const mask = truth(at(dict, 'ImageMask'));
  const bits = mask ? 1 : numberOf(at(dict, 'BitsPerComponent'), 8);
  const space = mask ? PDFName.of('DeviceGray') : at(dict, 'ColorSpace');
  const [first, base, , lookup] = items(space);
  if (nameOf(first) !== 'Indexed') {
    const values = valuesOf(space);
    if (![1, 2, 4, 8, 16].includes(bits) || (values === 3 && bits < 8))
      throw new NoPicture('unsupported');
    // White and black changed places: a table says so, and no point is touched.
    const steps = 2 ** bits;
    const table =
      turned && values === 1 && bits <= 8
        ? Buffer.from(
            Array.from({ length: steps }, (_, i) =>
              Math.round((255 * (steps - 1 - i)) / (steps - 1)),
            ).flatMap((g) => [g, g, g]),
          )
        : null;
    return { values, bits, table };
  }
  const held =
    lookup instanceof PDFString || lookup instanceof PDFHexString
      ? Buffer.from(lookup.asBytes())
      : lookup instanceof PDFRawStream
        ? Buffer.from(decodePDFRawStream(lookup).decode())
        : lookup instanceof PDFStream
          ? Buffer.from(lookup.getContents())
          : null;
  if (!held || bits > 8) throw new NoPicture('unsupported');
  const table =
    valuesOf(base) === 3
      ? held
      : Buffer.from([...held.subarray(0, 256)].flatMap((g) => [g, g, g]));
  const whole = Math.min(table.length - (table.length % 3), 3 * 2 ** bits);
  if (whole === 0) throw new NoPicture('damaged');
  return { values: 1, bits, table: table.subarray(0, whole) };
}

function valuesOf(space) {
  const [first, profile] = items(space);
  const name = nameOf(space) ?? nameOf(first);
  const values =
    name === 'ICCBased'
      ? numberOf(at(dictOf(profile), 'N'), 0)
      : { DeviceGray: 1, CalGray: 1, DeviceRGB: 3, CalRGB: 3 }[name];
  // Four colours of print, and spot colours, are rare in a scan.
  if (values !== 1 && values !== 3) throw new NoPicture('unsupported');
  return values;
}

const rowBytes = ({ width, values, bits }) =>
  Math.ceil((width * values * bits) / 8);

function pointsFile(data, shape, settings) {
  const guess = numberOf(at(settings, 'Predictor'), 1);
  const same =
    numberOf(at(settings, 'Columns'), 1) === shape.width &&
    numberOf(at(settings, 'Colors'), 1) === shape.values &&
    numberOf(at(settings, 'BitsPerComponent'), 8) === shape.bits;
  const row = rowBytes(shape);
  const rows = (row + (guess >= 10 ? 1 : 0)) * shape.height;
  if (rows > LIMITS.unpacked) throw new NoPicture('tooLarge');
  if (guess !== 1 && !same) throw new NoPicture('unsupported');
  const points = inflateSync(data, {
    maxOutputLength: LIMITS.unpacked,
    // One that was cut off still gives what it has.
    finishFlush: constants.Z_SYNC_FLUSH,
  });
  // The rows of a PNG, as they are: PDF took them over from it.
  if (guess >= 10) return pngOf(shape, filled(points, rows, 0));
  // Each value less the one before it: what a PNG calls its first way.
  if (guess === 2 && shape.bits !== 8) throw new NoPicture('unsupported');
  return pngOf(shape, withRowMarks(points, shape, guess === 2 ? 1 : 0));
}

/** What was cut off at the end stays empty; with nothing at all it is broken. */
function filled(points, size, value) {
  if (points.length === 0) throw new NoPicture('damaged');
  if (points.length >= size) return points.subarray(0, size);
  return Buffer.concat([points, Buffer.alloc(size - points.length, value)]);
}

function withRowMarks(points, shape, mark) {
  const row = rowBytes(shape);
  if (row * shape.height > LIMITS.unpacked) throw new NoPicture('tooLarge');
  const all = filled(
    points,
    row * shape.height,
    mark || shape.turned ? 0 : 255,
  );
  const out = Buffer.alloc((row + 1) * shape.height);
  for (let y = 0; y < shape.height; y += 1) {
    out[y * (row + 1)] = mark;
    all.copy(out, y * (row + 1) + 1, y * row, (y + 1) * row);
  }
  // Colours and fine grays have no table that could say it.
  if (shape.turned && !shape.table && !mark)
    for (let i = 0; i < out.length; i += 1)
      if (i % (row + 1) !== 0) out[i] ^= 255;
  return out;
}

function pngOf({ width, height, values, bits, table }, rows) {
  const part = (name, data) => {
    const out = Buffer.alloc(12 + data.length);
    out.writeUInt32BE(data.length, 0);
    out.write(name, 4, 'latin1');
    data.copy(out, 8);
    out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = bits;
  head[9] = table ? 3 : values === 3 ? 2 : 0;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    part('IHDR', head),
    ...(table ? [part('PLTE', table)] : []),
    part('IDAT', deflateSync(rows, { level: 1 })),
    part('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// A fax: a TIFF with one strip
// ---------------------------------------------------------------------------

function faxFile(data, { width, height, settings, turned }) {
  const k = numberOf(at(settings, 'K'), 0);
  if (
    truth(at(settings, 'EncodedByteAlign')) ||
    numberOf(at(settings, 'Columns'), 1728) !== width
  )
    throw new NoPicture('unsupported');
  const blackIsWhite = truth(at(settings, 'BlackIs1')) !== turned;
  const tags = [
    [256, width],
    [257, height],
    [258, 1],
    [259, k < 0 ? 4 : 3],
    [262, blackIsWhite ? 1 : 0],
    [266, 1],
    [273, 0],
    [277, 1],
    [278, height],
    [279, data.length],
    ...(k < 0 ? [] : [[292, k > 0 ? 1 : 0]]),
  ];
  const head = Buffer.alloc(8 + 2 + tags.length * 12 + 4);
  head.write('II*\0', 0, 'latin1');
  head.writeUInt32LE(8, 4);
  head.writeUInt16LE(tags.length, 8);
  tags.forEach(([tag, value], i) => {
    const from = 10 + i * 12;
    head.writeUInt16LE(tag, from);
    // Every value as one number of 32 bits.
    head.writeUInt16LE(4, from + 2);
    head.writeUInt32LE(1, from + 4);
    head.writeUInt32LE(tag === 273 ? head.length : value, from + 8);
  });
  return Buffer.concat([head, data]);
}
