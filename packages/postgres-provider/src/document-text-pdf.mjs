// FILE-SEARCH-1: the words of a PDF, page by page.
//
// The structure is read by pdf-lib, as in document-pdf-worker.mjs; what a page
// says is read here: its content is followed, each sign is told by its font's
// own table, and lines and gaps are told from where the signs stand. Scripts,
// links, forms and attached files are never looked at. Runs only in the closed
// worker, whose memory and time are limited from outside.
import { Buffer } from 'node:buffer';
import { TextDecoder } from 'node:util';
import { constants, inflateSync } from 'node:zlib';
import {
  decodePDFRawStream,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFStream,
  StandardFontEmbedder,
} from 'pdf-lib';
import { FileTextPieces, FileTextRefusal } from '@north-star/runtime/file-text';

const MB = 1024 * 1024;
const LIMITS = Object.freeze({
  pages: 5_000,
  /** Unpacked content and font tables of the whole file. */
  unpacked: 400 * MB,
  /** Of one stream. */
  stream: 64 * MB,
  /** Signs of one page. */
  signs: 200_000,
  /** Drawings inside drawings. */
  depth: 8,
});

/** What stands for a sign that no table tells. */
const UNKNOWN = '\ufffd';

/** Its pages, and what is kept while they are read; it refuses in words. */
export async function openPdf(bytes) {
  let doc;
  try {
    doc = await PDFDocument.load(bytes, {
      ignoreEncryption: true,
      updateMetadata: false,
      throwOnInvalidObject: false,
    });
  } catch {
    throw new FileTextRefusal('damaged', 'This PDF could not be read.');
  }
  if (doc.context.trailerInfo.Encrypt)
    throw new FileTextRefusal('encrypted', 'This file has a password.');
  try {
    return {
      file: { doc, fonts: new Map(), unpacked: 0 },
      pages: doc.getPages(),
    };
  } catch {
    throw new FileTextRefusal('damaged', 'This PDF could not be read.');
  }
}

export async function readPdfText(bytes) {
  const { file, pages } = await openPdf(bytes);
  const out = new FileTextPieces();
  const unseenPages = [];
  if (pages.length > LIMITS.pages) out.cut = true;
  for (const [index, page] of pages.slice(0, LIMITS.pages).entries()) {
    const seen = new PageReader(file, page.node).read();
    const text = seen.text.trim();
    const letters = text.replace(/[\s\ufffd]/gu, '').length;
    const lost = seen.signs > 0 ? seen.lost / seen.signs : 0;
    // Shows something and says (nearly) nothing: a scan, or signs without a
    // table. A few words over a picture of a whole page are a stamp on a scan.
    if (
      lost > 0.3 ||
      (letters === 0 && (seen.pictures > 0 || seen.signs > 0)) ||
      (letters < 200 && seen.pictures > 0.5 && !seen.unseen)
    )
      unseenPages.push(index + 1);
    if (letters === 0) continue;
    // Words laid unseen over a scan were read from it by another program.
    if (!out.add({ page: index + 1 }, text, lost <= 0.02 && !seen.unseen))
      break;
  }
  return {
    format: 'pdf',
    pieces: out.pieces,
    gaps: { unseenPages, hidden: false, cut: out.cut },
  };
}

// ---------------------------------------------------------------------------
// Objects and streams
// ---------------------------------------------------------------------------

function unpack(file, stream) {
  const left = Math.min(LIMITS.stream, LIMITS.unpacked - file.unpacked);
  if (left <= 0) return Buffer.alloc(0);
  let out;
  if (!(stream instanceof PDFRawStream))
    out = Buffer.from(stream.getContents());
  else {
    const filter = stream.dict.lookup(PDFName.of('Filter'));
    const names = filter instanceof PDFArray ? filter.asArray() : [filter];
    const plain =
      stream.dict.get(PDFName.of('DecodeParms')) === undefined &&
      names.length === 1 &&
      names[0] === PDFName.of('FlateDecode');
    try {
      out = plain
        ? inflateSync(stream.contents, {
            maxOutputLength: left,
            // A stream that was cut off still gives what it has.
            finishFlush: constants.Z_SYNC_FLUSH,
          })
        : Buffer.from(decodePDFRawStream(stream).decode());
    } catch {
      out = Buffer.alloc(0);
    }
  }
  file.unpacked += out.length;
  return out;
}

export const dictOf = (value) =>
  value instanceof PDFDict
    ? value
    : value instanceof PDFStream
      ? value.dict
      : null;
export const at = (dict, name) => {
  try {
    return dict?.lookup(PDFName.of(name));
  } catch {
    return undefined;
  }
};
export const numberOf = (value, other) =>
  value instanceof PDFNumber ? value.asNumber() : other;
export const nameOf = (value) =>
  value instanceof PDFName ? value.decodeText() : null;
export const items = (value) =>
  value instanceof PDFArray
    ? Array.from({ length: value.size() }, (_, i) => value.lookup(i))
    : [];

// ---------------------------------------------------------------------------
// The content of a page, taken apart into operands and operators
// ---------------------------------------------------------------------------

const SPACE = new Set([0, 9, 10, 12, 13, 32]);
const DELIMITER = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));

class Tokens {
  constructor(bytes) {
    this.b = bytes;
    this.i = 0;
  }

  /** { op }, { value } or null at the end. Strings are Buffers. */
  next(depth = 0) {
    const { b } = this;
    for (;;) {
      while (this.i < b.length && SPACE.has(b[this.i])) this.i += 1;
      if (b[this.i] !== 0x25) break;
      while (this.i < b.length && b[this.i] !== 10 && b[this.i] !== 13)
        this.i += 1;
    }
    if (this.i >= b.length) return null;
    const c = b[this.i];
    if (c === 0x28) return { value: this.string() };
    if (c === 0x3c) {
      if (b[this.i + 1] !== 0x3c) return { value: this.hex() };
      this.i += 2;
      return { value: this.until('>>', depth) && null };
    }
    if (c === 0x5b) {
      this.i += 1;
      return { value: this.until(']', depth) };
    }
    if (c === 0x3e) {
      this.i += b[this.i + 1] === 0x3e ? 2 : 1;
      return { op: '>>' };
    }
    if (c === 0x2f) {
      this.i += 1;
      const name = this.word();
      return {
        value: {
          name: name.replace(/#([0-9a-f]{2})/giu, (_, hex) =>
            String.fromCharCode(Number.parseInt(hex, 16)),
          ),
        },
      };
    }
    if (DELIMITER.has(c)) {
      this.i += 1;
      return { op: String.fromCharCode(c) };
    }
    const word = this.word();
    return /^[-+.\d]/u.test(word)
      ? { value: Number.parseFloat(word) || 0 }
      : { op: word };
  }

  until(end, depth) {
    const out = [];
    if (depth > 32) return out;
    for (;;) {
      const token = this.next(depth + 1);
      if (token === null || token.op === end) return out;
      if (token.op === undefined) out.push(token.value);
    }
  }

  word() {
    const from = this.i;
    const { b } = this;
    while (
      this.i < b.length &&
      !SPACE.has(b[this.i]) &&
      !DELIMITER.has(b[this.i])
    )
      this.i += 1;
    return b.toString('latin1', from, this.i);
  }

  string() {
    const { b } = this;
    const out = [];
    let open = 1;
    this.i += 1;
    while (this.i < b.length) {
      let c = b[this.i++];
      if (c === 0x28) open += 1;
      else if (c === 0x29) {
        open -= 1;
        if (open === 0) break;
      } else if (c === 0x5c) {
        c = b[this.i++];
        const known = 'nrtbf'.indexOf(String.fromCharCode(c));
        if (known >= 0) c = [10, 13, 9, 8, 12][known];
        else if (c >= 0x30 && c <= 0x37) {
          let code = c - 0x30;
          for (let k = 0; k < 2 && b[this.i] >= 0x30 && b[this.i] <= 0x37; k++)
            code = code * 8 + b[this.i++] - 0x30;
          c = code & 255;
        } else if (c === 13 || c === 10) {
          if (c === 13 && b[this.i] === 10) this.i += 1;
          continue;
        }
      }
      out.push(c);
    }
    return Buffer.from(out);
  }

  hex() {
    const end = this.b.indexOf(0x3e, this.i);
    const to = end < 0 ? this.b.length : end;
    const digits = this.b
      .toString('latin1', this.i + 1, to)
      .replace(/[^0-9a-f]/giu, '');
    this.i = to + 1;
    return Buffer.from(digits.length % 2 ? `${digits}0` : digits, 'hex');
  }

  /** Jumps over a picture that stands in the content itself. */
  picture() {
    while (this.i < this.b.length) {
      const end = this.b.indexOf('EI', this.i);
      if (end < 0) {
        this.i = this.b.length;
        return;
      }
      this.i = end + 2;
      if (
        SPACE.has(this.b[end - 1]) &&
        (this.i >= this.b.length || SPACE.has(this.b[this.i]))
      )
        return;
    }
  }
}

// ---------------------------------------------------------------------------
// Fonts: from the codes of a string to signs and their widths
// ---------------------------------------------------------------------------

/** Names of signs, as the standard fonts name them, and a few more. */
const SIGNS = new Map(
  Object.entries({
    ff: 'ff',
    fi: 'fi',
    fl: 'fl',
    ffi: 'ffi',
    ffl: 'ffl',
    nbspace: ' ',
    space: ' ',
    softhyphen: '\u00ad',
    sfthyphen: '\u00ad',
    minus: '\u2212',
    fraction: '/',
    Omega: 'Ω',
    Delta: 'Δ',
    mu: 'µ',
    lessequal: '≤',
    greaterequal: '≥',
    notequal: '≠',
    dotlessi: 'ı',
  }),
);
const WINDOWS = Array.from({ length: 256 }, (_, code) =>
  code < 32 ? '' : new TextDecoder('windows-1252').decode(Buffer.of(code)),
);
const MACINTOSH = Array.from({ length: 256 }, (_, code) =>
  code < 32 ? '' : new TextDecoder('macintosh').decode(Buffer.of(code)),
);
const STANDARD = WINDOWS.map((sign, code) => (code < 128 ? sign : ''));
STANDARD[0x27] = '\u2019';
STANDARD[0x60] = '\u2018';
for (const [code, sign] of Object.entries({
  0xa1: '¡',
  0xa2: '¢',
  0xa3: '£',
  0xa4: '/',
  0xa5: '¥',
  0xa7: '§',
  0xa9: "'",
  0xaa: '“',
  0xab: '«',
  0xac: '‹',
  0xad: '›',
  0xae: 'fi',
  0xaf: 'fl',
  0xb1: '–',
  0xb2: '†',
  0xb3: '‡',
  0xb4: '·',
  0xb6: '¶',
  0xb7: '•',
  0xb8: '‚',
  0xb9: '„',
  0xba: '”',
  0xbb: '»',
  0xbc: '…',
  0xbd: '‰',
  0xbf: '¿',
  0xd0: '—',
  0xe1: 'Æ',
  0xe3: 'ª',
  0xe8: 'Ł',
  0xe9: 'Ø',
  0xea: 'Œ',
  0xeb: 'º',
  0xf1: 'æ',
  0xf5: 'ı',
  0xf8: 'ł',
  0xf9: 'ø',
  0xfa: 'œ',
  0xfb: 'ß',
}))
  STANDARD[Number(code)] = sign;

const standardFonts = new Map();
/** Widths of a font that every reader has and no file brings, by sign. */
function standardFont(name) {
  const bare = (name ?? '').replace(/^[A-Z]{6}\+/u, '');
  const bold = /bold/iu.test(bare);
  const slanted = /ital|obli/iu.test(bare);
  const chosen = /courier|mono/iu.test(bare)
    ? `Courier${bold || slanted ? '-' : ''}${bold ? 'Bold' : ''}${slanted ? 'Oblique' : ''}`
    : /times|serif|roman/iu.test(bare) && !/sans/iu.test(bare)
      ? `Times-${bold ? 'Bold' : ''}${slanted ? 'Italic' : ''}${bold || slanted ? '' : 'Roman'}`
      : /symbol/iu.test(bare)
        ? 'Symbol'
        : /dingbats/iu.test(bare)
          ? 'ZapfDingbats'
          : `Helvetica${bold || slanted ? '-' : ''}${bold ? 'Bold' : ''}${slanted ? 'Oblique' : ''}`;
  let font = standardFonts.get(chosen);
  if (!font) {
    const embedder = StandardFontEmbedder.for(chosen);
    const signs = [];
    const widths = [];
    for (const point of embedder.encoding.supportedCodePoints) {
      const { code, name: sign } =
        embedder.encoding.encodeUnicodeCodePoint(point);
      signs[code] = String.fromCodePoint(point);
      widths[code] = embedder.font.getWidthOfGlyph(sign) ?? 500;
      if (!SIGNS.has(sign)) SIGNS.set(sign, String.fromCodePoint(point));
    }
    font = { signs, widths, own: /^(?:Symbol|Zapf)/u.test(chosen) };
    standardFonts.set(chosen, font);
  }
  return font;
}
standardFont('Helvetica');
standardFont('Symbol');

function signNamed(name) {
  const bare = name.split('.')[0];
  const known = SIGNS.get(bare);
  if (known !== undefined) return known;
  const code =
    /^uni([0-9A-F]{4})/u.exec(bare)?.[1] ??
    /^u([0-9A-F]{4,6})$/u.exec(bare)?.[1];
  if (code) {
    const point = Number.parseInt(code, 16);
    if (point <= 0x10ffff && (point < 0xd800 || point > 0xdfff))
      return String.fromCodePoint(point);
  }
  return bare.length === 1 ? bare : UNKNOWN;
}

/** A table from codes to signs (ToUnicode), or to numbers of signs (a CMap). */
function readTable(bytes) {
  const tokens = new Tokens(bytes);
  const signs = new Map();
  const spans = [];
  let args = [];
  const code = (value) =>
    Buffer.isBuffer(value) && value.length > 0 && value.length <= 4
      ? value.readUIntBE(0, value.length)
      : null;
  const words = (value) => {
    if (!Buffer.isBuffer(value)) return null;
    // UTF-16, the high byte first.
    const even = Buffer.from(value.subarray(0, value.length & ~1));
    return value.length === 1
      ? String.fromCharCode(value[0])
      : even.swap16().toString('utf16le').toWellFormed();
  };
  for (let token; (token = tokens.next()) !== null;) {
    if (token.op === undefined) {
      args.push(token.value);
      continue;
    }
    if (token.op === 'endcodespacerange')
      for (let i = 0; i + 1 < args.length; i += 2) {
        const from = code(args[i]);
        const to = code(args[i + 1]);
        if (from !== null && to !== null)
          spans.push({ length: args[i].length, from, to });
      }
    else if (token.op === 'endbfchar' || token.op === 'endcidchar')
      for (let i = 0; i + 1 < args.length; i += 2) {
        const from = code(args[i]);
        const to =
          typeof args[i + 1] === 'number' ? args[i + 1] : words(args[i + 1]);
        if (from !== null && to !== null) signs.set(from, to);
      }
    else if (token.op === 'endbfrange' || token.op === 'endcidrange')
      for (let i = 0; i + 2 < args.length; i += 3) {
        const from = code(args[i]);
        const to = code(args[i + 1]);
        const first = args[i + 2];
        if (from === null || to === null) continue;
        const last = Math.min(to, from + 65_535);
        const start = words(first);
        for (let c = from; c <= last && signs.size < 200_000; c += 1) {
          if (typeof first === 'number') signs.set(c, first + c - from);
          else if (Array.isArray(first)) {
            const one = words(first[c - from]);
            if (one !== null) signs.set(c, one);
          } else if (start) {
            const lastSign = [...start].at(-1);
            const point = lastSign.codePointAt(0) + c - from;
            if (point <= 0x10ffff && (point < 0xd800 || point > 0xdfff))
              signs.set(
                c,
                start.slice(0, start.length - lastSign.length) +
                  String.fromCodePoint(point),
              );
          }
        }
      }
    args = [];
  }
  return { signs, spans };
}

function readFont(file, dict) {
  const told = at(dict, 'ToUnicode');
  const table =
    told instanceof PDFStream ? readTable(unpack(file, told)).signs : null;
  return nameOf(at(dict, 'Subtype')) === 'Type0'
    ? wideFont(file, dict, table)
    : simpleFont(dict, table);
}

/** A sign the table names as nothing, or as a mark for "none", tells nothing. */
const told = (sign) =>
  sign === undefined || sign === '' || sign === '\u0000' ? null : sign;

function simpleFont(dict, table) {
  const own = standardFont(nameOf(at(dict, 'BaseFont')));
  const encoding = at(dict, 'Encoding');
  const base = nameOf(encoding) ?? nameOf(at(dictOf(encoding), 'BaseEncoding'));
  // A font that the file brings with codes of its own and no table: its signs
  // may be anything, unless they are named one by one.
  const descriptor = dictOf(at(dict, 'FontDescriptor'));
  const symbolic = (numberOf(at(descriptor, 'Flags'), 0) & 4) !== 0;
  const type3 = nameOf(at(dict, 'Subtype')) === 'Type3';
  const brought = ['FontFile', 'FontFile2', 'FontFile3'].some((name) =>
    at(descriptor, name),
  );
  const signs =
    base === 'MacRomanEncoding'
      ? [...MACINTOSH]
      : base === 'WinAnsiEncoding'
        ? [...WINDOWS]
        : own.own
          ? [...own.signs]
          : type3 || (symbolic && brought && base === null)
            ? []
            : [...(brought ? STANDARD : WINDOWS)];
  let code = 0;
  for (const one of items(at(dictOf(encoding), 'Differences')))
    if (one instanceof PDFNumber) code = one.asNumber();
    else if (one instanceof PDFName)
      signs[code++ & 255] = signNamed(nameOf(one));
  const first = numberOf(at(dict, 'FirstChar'), 0);
  const widths = items(at(dict, 'Widths')).map((w) => numberOf(w, 0));
  const missing = numberOf(at(descriptor, 'MissingWidth'), 0);
  const matrix = items(at(dict, 'FontMatrix')).map((n) => numberOf(n, 0));
  const scale = type3 ? Math.abs(matrix[0] || 0.001) : 0.001;
  return {
    *read(bytes) {
      for (const c of bytes) {
        const sign = told(table?.get(c)) ?? (signs[c] || UNKNOWN);
        const width =
          widths.length > 0
            ? (widths[c - first] ?? missing)
            : (own.widths[c] ?? 500);
        yield { sign, width: width * scale, space: c === 32 };
      }
    },
  };
}

function wideFont(file, dict, table) {
  const child = dictOf(items(at(dict, 'DescendantFonts'))[0]);
  const encoding = at(dict, 'Encoding');
  const named = nameOf(encoding) ?? '';
  const own =
    encoding instanceof PDFStream ? readTable(unpack(file, encoding)) : null;
  const unicode = /^Uni\w+-(?:UCS2|UTF16)-/u.test(named);
  const spans = own?.spans.length ? own.spans : null;
  const widths = new Map();
  const list = items(at(child, 'W'));
  for (let i = 0; i < list.length;) {
    const from = numberOf(list[i], 0);
    if (list[i + 1] instanceof PDFArray) {
      items(list[i + 1]).forEach((w, k) =>
        widths.set(from + k, numberOf(w, 0)),
      );
      i += 2;
    } else {
      const to = Math.min(numberOf(list[i + 1], 0), from + 65_535);
      const width = numberOf(list[i + 2], 0);
      for (let c = from; c <= to; c += 1) widths.set(c, width);
      i += 3;
    }
  }
  const usual = numberOf(at(child, 'DW'), 1000);
  return {
    *read(bytes) {
      for (let i = 0; i < bytes.length;) {
        let length = 2;
        if (spans)
          length =
            [1, 2, 3, 4].find(
              (n) =>
                i + n <= bytes.length &&
                spans.some(
                  (s) =>
                    s.length === n &&
                    bytes.readUIntBE(i, n) >= s.from &&
                    bytes.readUIntBE(i, n) <= s.to,
                ),
            ) ?? 1;
        length = Math.min(length, bytes.length - i);
        const code = bytes.readUIntBE(i, length);
        i += length;
        const cid = own?.signs.get(code) ?? code;
        yield {
          sign:
            told(table?.get(code)) ??
            (unicode && (code < 0xd800 || code > 0xdfff)
              ? String.fromCodePoint(code)
              : UNKNOWN),
          width:
            (widths.get(typeof cid === 'number' ? cid : code) ?? usual) * 0.001,
          space: length === 1 && code === 32,
        };
      }
    },
  };
}

// ---------------------------------------------------------------------------
// One page
// ---------------------------------------------------------------------------

/** a then b, as PDF writes them. */
const times = (a, b) => [
  a[0] * b[0] + a[1] * b[2],
  a[0] * b[1] + a[1] * b[3],
  a[2] * b[0] + a[3] * b[2],
  a[2] * b[1] + a[3] * b[3],
  a[4] * b[0] + a[5] * b[2] + b[4],
  a[4] * b[1] + a[5] * b[3] + b[5],
];
const SAME = [1, 0, 0, 1, 0, 0];

export class PageReader {
  text = '';
  signs = 0;
  /** Signs that no table tells. */
  lost = 0;
  /** Words that are written but not drawn. */
  unseen = false;
  /** How much of the page pictures cover, at most 1 each. */
  pictures = 0;
  /** The first of them: what is drawn, and how much of the page it covers. */
  drawn = [];
  /** Where the last sign ended, and which way it went. */
  last = null;

  constructor(file, node) {
    this.file = file;
    this.node = node;
    const box = items(node.MediaBox()).map((n) => numberOf(n, 0));
    this.area = Math.abs((box[2] - box[0]) * (box[3] - box[1])) || 1;
  }

  read() {
    try {
      const contents = this.node.Contents();
      const streams =
        contents instanceof PDFArray ? items(contents) : [contents];
      const bytes = Buffer.concat(
        streams
          .filter((one) => one instanceof PDFStream)
          .flatMap((one) => [unpack(this.file, one), Buffer.from('\n')]),
      );
      this.run(bytes, this.node.Resources(), SAME, 0);
    } catch (error) {
      if (error instanceof RangeError) throw error;
      // A page that is broken in the middle keeps what it said before.
      this.lost += 1;
      this.signs += 1;
    }
    return this;
  }

  font(resources, name) {
    const dict = dictOf(at(dictOf(at(resources, 'Font')), name));
    if (!dict) return null;
    let font = this.file.fonts.get(dict);
    if (!font) this.file.fonts.set(dict, (font = readFont(this.file, dict)));
    return font;
  }

  run(bytes, resources, start, depth) {
    const tokens = new Tokens(bytes);
    let state = {
      ctm: start,
      font: null,
      size: 0,
      gap: 0,
      word: 0,
      wide: 1,
      lead: 0,
      rise: 0,
      mode: 0,
    };
    const kept = [];
    let line = SAME;
    let here = SAME;
    let args = [];
    const n = (i) => (typeof args[i] === 'number' ? args[i] : 0);
    const move = (x, y) => {
      line = times([1, 0, 0, 1, x, y], line);
      here = line;
    };
    const show = (string) => {
      if (Buffer.isBuffer(string)) here = this.show(string, state, here);
    };
    for (let token; (token = tokens.next()) !== null;) {
      if (token.op === undefined) {
        if (args.length < 64) args.push(token.value);
        continue;
      }
      switch (token.op) {
        case 'q':
          if (kept.length < 256) kept.push(state);
          state = { ...state };
          break;
        case 'Q':
          state = kept.pop() ?? state;
          break;
        case 'cm':
          state = {
            ...state,
            ctm: times([0, 1, 2, 3, 4, 5].map(n), state.ctm),
          };
          break;
        case 'BT':
          line = here = SAME;
          break;
        case 'Tf':
          state.font = this.font(resources, args[0]?.name ?? '');
          state.size = n(1);
          break;
        case 'Tc':
          state.gap = n(0);
          break;
        case 'Tw':
          state.word = n(0);
          break;
        case 'Tz':
          state.wide = n(0) / 100;
          break;
        case 'TL':
          state.lead = n(0);
          break;
        case 'Ts':
          state.rise = n(0);
          break;
        case 'Tr':
          state.mode = n(0);
          break;
        case 'Td':
          move(n(0), n(1));
          break;
        case 'TD':
          state.lead = -n(1);
          move(n(0), n(1));
          break;
        case 'Tm':
          line = here = [0, 1, 2, 3, 4, 5].map(n);
          break;
        case 'T*':
          move(0, -state.lead);
          break;
        case 'Tj':
          show(args[0]);
          break;
        case "'":
          move(0, -state.lead);
          show(args[0]);
          break;
        case '"':
          state.word = n(0);
          state.gap = n(1);
          move(0, -state.lead);
          show(args[2]);
          break;
        case 'TJ':
          for (const one of Array.isArray(args[0]) ? args[0] : [])
            if (typeof one === 'number')
              here = times(
                [1, 0, 0, 1, (-one / 1000) * state.size * state.wide, 0],
                here,
              );
            else show(one);
          break;
        case 'BI':
          tokens.picture();
          this.picture(state.ctm);
          break;
        case 'Do':
          this.draw(resources, args[0]?.name ?? '', state.ctm, depth);
          break;
        default:
      }
      args = [];
    }
  }

  picture(ctm, stream = null) {
    const covers = Math.abs(ctm[0] * ctm[3] - ctm[1] * ctm[2]) / this.area;
    this.pictures += Math.min(1, Math.max(covers, 0.0001));
    if (this.drawn.length < 256) this.drawn.push({ stream, covers });
  }

  draw(resources, name, ctm, depth) {
    const drawn = at(dictOf(at(resources, 'XObject')), name);
    if (!(drawn instanceof PDFStream)) return;
    const kind = nameOf(at(drawn.dict, 'Subtype'));
    if (kind === 'Image') this.picture(ctm, drawn);
    if (kind !== 'Form' || depth >= LIMITS.depth) return;
    const matrix = items(at(drawn.dict, 'Matrix')).map((v) => numberOf(v, 0));
    this.run(
      unpack(this.file, drawn),
      dictOf(at(drawn.dict, 'Resources')) ?? resources,
      times(matrix.length === 6 ? matrix : SAME, ctm),
      depth + 1,
    );
  }

  show(string, state, from) {
    let here = from;
    if (!state.font || this.signs > LIMITS.signs) return here;
    for (const { sign, width, space } of state.font.read(string)) {
      const drawn = times(
        [state.size * state.wide, 0, 0, state.size, 0, state.rise],
        times(here, state.ctm),
      );
      const step =
        (width * state.size + state.gap + (space ? state.word : 0)) *
        state.wide;
      here = times([1, 0, 0, 1, step, 0], here);
      const end = times([1, 0, 0, 1, 0, state.rise], times(here, state.ctm));
      this.signs += 1;
      if (sign === UNKNOWN) this.lost += 1;
      if (state.mode === 3 && sign.trim() !== '') this.unseen = true;
      this.write(sign, drawn, end);
    }
    return here;
  }

  /** Adds one sign, with the line break or space that its place asks for. */
  write(sign, drawn, end) {
    const size = Math.hypot(drawn[2], drawn[3]) || 1;
    const long = Math.hypot(drawn[0], drawn[1]) || 1;
    const way = [drawn[0] / long, drawn[1] / long];
    const { last } = this;
    if (last) {
      const x = drawn[4] - last.x;
      const y = drawn[5] - last.y;
      const along = x * way[0] + y * way[1];
      const beside = Math.abs(y * way[0] - x * way[1]);
      const turned = way[0] * last.way[0] + way[1] * last.way[1] < 0.9;
      const most = Math.max(size, last.size);
      if (turned || beside > most * 0.6 || along < -most * 1.5) this.part('\n');
      // Columns of a table stand far apart.
      else if (along > most * 2.5) this.part('\t');
      else if (along > most * 0.18) this.part(' ');
      // The same sign drawn again a hair beside itself, to look bold.
      else if (
        sign === last.sign &&
        along < -size * 0.2 &&
        beside < size * 0.1
      ) {
        const again =
          last.width > 0 && Math.abs(along + last.width) < size * 0.1;
        if (again) return;
      }
    }
    this.text += sign;
    this.last = {
      x: end[4],
      y: end[5],
      way,
      size,
      sign,
      width: (end[4] - drawn[4]) * way[0] + (end[5] - drawn[5]) * way[1],
    };
  }

  part(sign) {
    if (this.text !== '' && !/\s$/u.test(this.text)) this.text += sign;
    else if (sign === '\n' && !this.text.endsWith('\n') && this.text !== '')
      this.text = `${this.text.trimEnd()}\n`;
  }
}
