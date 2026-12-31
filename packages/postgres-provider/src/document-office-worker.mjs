// FILE-TYPES-1: is this Word, Excel or text file safe to keep and to hand on?
// Started by document-file-check.ts under `prlimit`, with no environment and
// only its pipes: the bytes in, one JSON line out.
//
// A .docx or .xlsx is a ZIP of XML parts. Every part is unpacked once, within
// limits, so nothing stands in it that was not looked at. What a part is, is
// told by the package's own list of types and by the links between parts, as
// Word and Excel tell it, and by its first bytes.
import { Buffer, isUtf8 } from 'node:buffer';
import process from 'node:process';
import {
  FileTableRefusal,
  walkXml,
  zipBytes,
  zipDirectory,
  zipText,
} from '@north-star/runtime/file-table';
import { isPlainLink } from './document-plain-link.mjs';

const MB = 1024 * 1024;
const LIMITS = Object.freeze({
  file: 100 * MB,
  zip: Object.freeze({
    /** A report with 2,000 pictures has about 2,100 parts. */
    zipEntries: 10_000,
    unpackedBytes: 512 * MB,
    /** Large sheets of like rows pack 20 to 60 times; a bomb about 1,000. */
    ratio: 200,
  }),
});

class Refused extends Error {
  constructor(code) {
    super(code);
    this.code = code;
  }
}
const refuse = (code) => {
  throw new Refused(code);
};

// ---------------------------------------------------------------------------
// Word and Excel
// ---------------------------------------------------------------------------

const MAIN = 'application/vnd.openxmlformats-officedocument.';
const KINDS = new Map([
  [`${MAIN}wordprocessingml.document.main+xml`, 'word'],
  [`${MAIN}spreadsheetml.sheet.main+xml`, 'excel'],
]);
const RELS = 'application/vnd.openxmlformats-package.relationships+xml';

/** Types of parts, and kinds of links to parts, that run or bring programs. */
const MACROS = /macro|vbaproject|vbadata|attachedtoolbars|sheet\.binary/iu;
/** With them, pages and texts of other programs that Word takes in (altChunk). */
const PROGRAMS =
  /oleobject|activex|\/control$|webextension|\/afchunk$|text\/html|xhtml|rfc822|mimearchive|multipart|\/(?:x-)?rtf|\/richtext/iu;

/** Excel has names of its own for a workbook that it did not find. */
const OTHER_BOOK = /\/(?:externalLink(?:Long)?Path|xlExternalLinkPath\/\w+)$/u;

function checkPackage(bytes, inside = false) {
  // One end, at the end: two directories would show two packages.
  if (
    bytes.length < 22 ||
    bytes.readUInt32LE(bytes.length - 22) !== 0x06054b50 ||
    bytes.readUInt16LE(bytes.length - 2) !== 0
  )
    refuse('damaged');
  const zip = zipDirectory(bytes, LIMITS.zip);
  wholeDirectory(bytes);
  ownHeaders(bytes, zip);
  const typeOf = contentTypes(zip);
  const parts = new Map();
  for (const name of zip.entries.keys()) {
    if (name.endsWith('/')) continue;
    const lower = name.toLowerCase();
    // "Word" and "word" are one part to Office.
    if (parts.has(lower) || /\\|(?:^|\/)\.\.?(?:\/|$)|^\//u.test(name))
      refuse('damaged');
    parts.set(lower, name);
    if (name === '[Content_Types].xml') continue;
    const type = typeOf(lower);
    if (MACROS.test(type) || /vba(?:project|data)/iu.test(name))
      refuse('macros');
    if (PROGRAMS.test(type)) refuse('programInside');
    checkPart(zip, name, type, inside);
  }
  return mainKind(zip, typeOf);
}

/** The list of parts ends where the file says it does, and nothing after it. */
function wholeDirectory(bytes) {
  const end = bytes.length - 22;
  let at = bytes.readUInt32LE(end + 16);
  for (let left = bytes.readUInt16LE(end + 10); left > 0; left--)
    at +=
      46 +
      bytes.readUInt16LE(at + 28) +
      bytes.readUInt16LE(at + 30) +
      bytes.readUInt16LE(at + 32);
  if (at !== end) refuse('damaged');
}

/** Each part once, with the same name in both places, none inside another. */
function ownHeaders(bytes, zip) {
  let end = 0;
  for (const entry of [...zip.entries.values()].sort(
    (a, b) => a.local - b.local,
  )) {
    const at = entry.local;
    if (
      at < end ||
      at + 30 > bytes.length ||
      bytes.readUInt32LE(at) !== 0x04034b50 ||
      bytes.readUInt16LE(at + 8) !== entry.method ||
      // Nothing packed is a few bytes; more would be given back as nothing.
      (entry.uncompressed === 0 && entry.compressed > 5)
    )
      refuse('damaged');
    const names = at + 30;
    const length = bytes.readUInt16LE(at + 26);
    if (bytes.toString('utf8', names, names + length) !== entry.name)
      refuse('damaged');
    end = names + length + bytes.readUInt16LE(at + 28) + entry.compressed;
  }
}

/** The same word twice, with another prefix, is read in two ways. */
function once({ attributes }) {
  const names = attributes
    .map(([name]) => name)
    .filter((name) => !/^xmlns(?::|$)/u.test(name))
    .map((name) => name.replace(/^.*:/u, ''));
  if (new Set(names).size !== names.length) refuse('hidden');
}

function contentTypes(zip) {
  const xml = zipText(zip, '[Content_Types].xml');
  if (xml === null) refuse('notOffice');
  plainXml(zipBytes(zip, '[Content_Types].xml'));
  const byName = new Map();
  const byEnding = new Map();
  const put = (map, key, type) => {
    if (!key || !type || map.has(key)) refuse('damaged');
    map.set(key, type);
  };
  walkXml(
    xml,
    (tag, attrs, _, raw) => {
      once(raw);
      if (tag === 'Default')
        put(byEnding, attrs.Extension?.toLowerCase(), attrs.ContentType);
      if (tag === 'Override')
        put(
          byName,
          attrs.PartName?.toLowerCase().replace(/^\//u, ''),
          attrs.ContentType,
        );
      if (MACROS.test(attrs.ContentType ?? '')) refuse('macros');
      if (PROGRAMS.test(attrs.ContentType ?? '')) refuse('programInside');
    },
    () => undefined,
  );
  return (name) =>
    byName.get(name) ??
    byEnding.get(/\.([^./]+)$/u.exec(name)?.[1] ?? '') ??
    '';
}

function mainKind(zip, typeOf) {
  const mains = [];
  walkXml(
    zipText(zip, '_rels/.rels') ?? refuse('notOffice'),
    (tag, attrs, _, raw) => {
      once(raw);
      if (tag === 'Relationship' && /\/officeDocument$/u.test(attrs.Type ?? ''))
        mains.push((attrs.Target ?? '').replace(/^\.?\//u, ''));
    },
    () => undefined,
  );
  if (mains.length !== 1) refuse('notOffice');
  if (!zip.entries.has(mains[0])) refuse('damaged');
  const type = typeOf(mains[0].toLowerCase());
  if (/template/iu.test(type)) refuse('template');
  return KINDS.get(type) ?? refuse('notOffice');
}

function checkPart(zip, name, type, inside) {
  const bytes = zipBytes(zip, name);
  if (/\.rels$/iu.test(name) || type === RELS) {
    plainXml(bytes);
    checkLinks(zipText(zip, name));
    return;
  }
  const start = bytes.length >= 4 ? bytes.readUInt32BE(0) : 0;
  if (start === 0xd0cf11e0) refuse('programInside');
  if (start >>> 16 === 0x4d5a && isWindowsProgram(bytes))
    refuse('programInside');
  // A Linux program; an RTF text, which may hold objects of its own.
  if (start === 0x7f454c46 || start === 0x7b5c7274) refuse('programInside');
  if (start === 0x504b0304) {
    // The figures behind a chart are a workbook of their own: one step deep.
    if (inside) refuse('programInside');
    checkPackage(bytes, true);
    return;
  }
  // Only what a company's own program put beside the text may be written so.
  if (/^customXml\//iu.test(name) && !/officedocument\.\w+ml/iu.test(type))
    return;
  if (!/\.xml$/iu.test(name) && !/xml\s*(?:;|$)/iu.test(type)) return;
  // Drawing programs begin a drawing with the name of its kind.
  plainXml(bytes, /\.svg$/iu.test(name) && /^image\/svg\+xml/iu.test(type));
  if (/instrText|fldSimple/u.test(bytes.toString('latin1')))
    checkFields(zipText(zip, name));
  // DDE: "ask another program", which starts it.
  if (/(?:dde|ole)Link/u.test(bytes.toString('latin1')))
    walkXml(
      zipText(zip, name),
      (tag) => {
        if (tag === 'ddeLink' || tag === 'oleLink') refuse('programInside');
      },
      () => undefined,
    );
}

/** In another writing, or with words of its own, a part says what is not seen. */
function plainXml(bytes, drawing = false) {
  const written = /^[^>]*?encoding\s*=\s*["']([^"']+)/iu.exec(
    bytes.toString('latin1', 0, 256),
  )?.[1];
  if (
    !isUtf8(bytes) ||
    bytes.includes(0) ||
    (!drawing && bytes.includes('<!DOCTYPE')) ||
    (written && !/^(?:utf-?8|us-ascii)$/iu.test(written))
  )
    refuse('hidden');
}

const isWindowsProgram = (bytes) =>
  bytes.length > 64 &&
  bytes.readUInt32LE(60) + 4 <= bytes.length &&
  bytes.readUInt32BE(bytes.readUInt32LE(60)) === 0x50450000;

function checkLinks(xml) {
  walkXml(
    xml,
    (tag, attrs, _, raw) => {
      once(raw);
      if (tag !== 'Relationship') return;
      const type = attrs.Type ?? '';
      if (MACROS.test(type)) refuse('macros');
      if (PROGRAMS.test(type)) refuse('programInside');
      const mode = (attrs.TargetMode ?? 'Internal').toLowerCase();
      if (mode === 'internal') return;
      if (mode !== 'external') refuse('damaged');
      if (/\/hyperlink$/u.test(type)) {
        if (!isPlainLink(attrs.Target ?? '')) refuse('link');
        // Excel asks before it reads figures from another workbook. All else
        // (a template, a picture, a frame) is fetched without asking.
      } else if (/\/attachedTemplate$/u.test(type)) refuse('outsideTemplate');
      else if (!OTHER_BOOK.test(type)) refuse('outside');
    },
    () => undefined,
  );
}

/**
 * A field of Word may start another program or fetch something. Its words may
 * stand in pieces, and between them may stand what Word leaves out: words of
 * another namespace, or of a choice for other programs. A field with those
 * inside it is refused, for the two would be read differently.
 */
function checkFields(xml) {
  const FIELD = new Set(['instrText', 'fldSimple', 'fldChar']);
  const prefixOf = (tag) => (tag.includes(':') ? tag.split(':')[0] : '');
  const spaces = new Map();
  const open = [];
  /** Fields inside fields: each has its own words until its result begins. */
  const fields = [];
  let prefix = null;
  let taking = false;
  let count = 0;
  const settle = ({ words }) => {
    // What a field inside gives may be nothing, room, or a word of its own.
    checkField(words.join(''));
    if (words.length > 1)
      for (const given of [' ', ' x ']) checkField(words.join(given));
  };
  walkXml(
    xml,
    (tag, attrs, _, raw) => {
      const own = prefixOf(raw.tag);
      count++;
      for (const [name, value] of raw.attributes)
        if (/^xmlns(?::|$)/u.test(name)) {
          const of = prefixOf(name) ? name.slice(6) : '';
          if (!spaces.has(of)) spaces.set(of, new Set());
          spaces.get(of).add(value);
        }
      // Whatever stands inside the words Word may read, or leave out.
      if (taking) refuse('hidden');
      if (FIELD.has(tag)) {
        const since = fields.find((field) => field.reading)?.at ?? Infinity;
        once(raw);
        prefix ??= own;
        if (
          own !== prefix ||
          open.some((one) => one.at > since && one.prefix !== own)
        )
          refuse('hidden');
      }
      open.push({ prefix: own, at: count });
      if (tag === 'instrText') taking = true;
      if (tag === 'instrText' && !fields.length)
        fields.push({ words: [''], at: count, reading: true });
      if (tag === 'fldSimple') settle({ words: [attrs.instr ?? ''] });
      if (tag === 'fldChar') {
        const kind = attrs.fldCharType;
        if (kind === 'begin')
          fields.push({ words: [''], at: count, reading: true });
        else if (kind === 'separate') {
          const field = fields.at(-1);
          if (field) field.reading = false;
        } else {
          const field = fields.pop();
          if (field) settle(field);
          fields.at(-1)?.words.push('');
        }
      }
    },
    (tag) => {
      open.pop();
      if (tag === 'instrText') taking = false;
    },
    (text) => {
      if (taking) fields.at(-1).words[fields.at(-1).words.length - 1] += text;
    },
  );
  fields.forEach(settle);
  if ((spaces.get(prefix)?.size ?? 0) > 1) refuse('hidden');
}

function checkField(words) {
  if (/(?:^|[^a-z])dde(?:auto)?(?:[^a-z]|$)/iu.test(words))
    refuse('programInside');
  const kind = /^\s*([a-z]+)/iu.exec(words)?.[1].toUpperCase();
  if (kind === 'LINK') refuse('programInside');
  if (
    ['IMPORT', 'INCLUDE', 'INCLUDEPICTURE', 'INCLUDETEXT', 'RD'].includes(kind)
  )
    refuse('outside');
  if (kind !== 'HYPERLINK') return;
  let beside = false;
  for (const [, quoted, bare] of words
    .replace(/^\s*[a-z]+/iu, '')
    .replace(/[\u201c-\u201f]/gu, '"')
    .matchAll(/"((?:[^"\\]|\\.)*)"?|([^\s"]+)/gsu)) {
    // \l a place in the page, \o words to show, \t a window: no address.
    if (bare !== undefined && /^\\[a-z]$/iu.test(bare))
      beside = /[lot]/iu.test(bare);
    else {
      const address = quoted ?? bare;
      // Word takes one backslash away, and reads two as one.
      const read = address.replace(/\\(.)/gsu, '$1');
      if (!beside && !(isPlainLink(address) && isPlainLink(read)))
        refuse('link');
      beside = false;
    }
  }
}

// ---------------------------------------------------------------------------
// Text and CSV
// ---------------------------------------------------------------------------

/** What a browser takes for a page, a drawing or another kind of file when it
 * looks at the first signs itself (WHATWG MIME Sniffing, 7.1), and svg. */
const PAGE =
  /^[\t\n\f\r ]*<(?:!--|\?xml|(?:!doctype html|html|head|script|iframe|h1|div|font|table|a|style|title|b|body|br|p|svg|meta|link|img|object|embed)(?:[\t\n\f\r />]|$))/iu;
const OTHER = /^(?:%PDF-|%!PS|\{\\rtf|MIME-Version:)/iu;

function checkText(bytes) {
  const mark = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  const wide =
    (bytes[0] === 0xff && bytes[1] === 0xfe) ||
    (bytes[0] === 0xfe && bytes[1] === 0xff);
  if (wide) refuse('encoding');
  // Tab, line ends and a new page belong in a text; the rest are not signs.
  for (let sign = 0; sign < 32; sign++)
    if (![9, 10, 12, 13].includes(sign) && bytes.includes(sign))
      refuse('notText');
  if (!isUtf8(bytes)) refuse('encoding');
  const start = bytes.toString('utf8', mark ? 3 : 0, 4096);
  if (PAGE.test(start)) refuse('webPage');
  if (OTHER.test(start)) refuse('notText');
  return 'text';
}

// ---------------------------------------------------------------------------

function checkFile(bytes) {
  const start = bytes.length >= 8 ? bytes.readUInt32BE(0) : 0;
  if (start === 0xd0cf11e0)
    refuse(
      bytes.includes(Buffer.from('EncryptionInfo', 'utf16le'))
        ? 'encrypted'
        : 'oldOffice',
    );
  return start === 0x504b0304 ? checkPackage(bytes) : checkText(bytes);
}

/** The shared ZIP reader's own refusals, in the words of this check. */
const OF_ZIP = new Map([
  ['encrypted', 'encrypted'],
  ['tooManyParts', 'tooMuch'],
  ['unpackedTooLarge', 'tooMuch'],
]);

try {
  const chunks = [];
  let size = 0;
  for await (const chunk of process.stdin) {
    size += chunk.length;
    if (size > LIMITS.file) throw new Error('size');
    chunks.push(chunk);
  }
  let answer;
  try {
    answer = { type: checkFile(Buffer.concat(chunks.splice(0), size)) };
  } catch (error) {
    answer = {
      refused:
        error instanceof Refused
          ? error.code
          : error instanceof FileTableRefusal
            ? (OF_ZIP.get(error.code) ?? 'damaged')
            : 'damaged',
    };
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
} catch {
  process.exitCode = 1;
}
