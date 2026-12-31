// DOCS-1, widened by FILE-TYPES-1: is this PDF safe to keep and to hand on?
// Started by document-file-check.ts under `prlimit`, with no environment and
// only its pipes: the bytes in, one JSON line out.
//
// What is looked at are the OBJECTS of the file, every one of them: those that
// stand open, those packed in object streams, and those an older saved version
// still holds. The bytes of pictures and pages are not searched for words: two
// chance bytes "/A" in a scan are no action.
//
// A reader of PDFs finds an object by the words "5 0 obj". So every place that
// says them must be an object this parser has read; one that hides in a picture,
// a string or a comment is refused (`everyObjectSeen`). That is what makes
// looking at the parsed objects enough.
import { Buffer } from 'node:buffer';
import process from 'node:process';
import { inflateSync } from 'node:zlib';
import {
  PDFArray,
  PDFCatalog,
  PDFDict,
  PDFHexString,
  PDFName,
  PDFNull,
  PDFNumber,
  PDFObjectParser,
  PDFPageLeaf,
  PDFPageTree,
  PDFParser,
  PDFRawStream,
  PDFRef,
  PDFString,
} from 'pdf-lib';
import { isPlainLink } from './document-plain-link.mjs';

const MB = 1024 * 1024;
const LIMITS = Object.freeze({
  file: 100 * MB,
  pages: 5_000,
  /** Of all saved versions together. A tagged manual has 50 to 100 a page. */
  objects: 500_000,
  /** Values inside those objects. */
  nodes: 8_000_000,
  /** Values inside values. */
  depth: 64,
  /** Object streams, unpacked: one, and all together. */
  stream: 32 * MB,
  unpacked: 128 * MB,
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

/** Names that have no harmless use, wherever they stand. */
const NEVER = new Map([
  ['JavaScript', 'script'],
  ['JS', 'script'],
  ['Launch', 'action'],
  ['GoToE', 'action'],
  ['GoToR', 'action'],
  ['ImportData', 'action'],
  ['SubmitForm', 'action'],
  ['XFA', 'form'],
  ['EmbeddedFile', 'fileInside'],
  ['EmbeddedFiles', 'fileInside'],
  ['FileAttachment', 'fileInside'],
  ['Filespec', 'fileInside'],
  ['Movie', 'media'],
  ['Rendition', 'media'],
  ['RichMedia', 'media'],
  ['Sound', 'media'],
  ['Encrypt', 'encrypted'],
]);
/** Kinds of action (/S) and of note on a page (/Subtype): the same words are
 * harmless elsewhere, "Screen" is also a way to mix colours. */
const NEVER_KIND = {
  S: new Map([
    ['GoTo3DView', 'media'],
    ['GoToDp', 'action'],
    ['Hide', 'action'],
    ['ResetForm', 'form'],
    ['RichMediaExecute', 'media'],
    ['SetOCGState', 'action'],
    ['Thread', 'action'],
    ['Trans', 'action'],
  ]),
  Subtype: new Map([
    ['3D', 'media'],
    ['Projection', 'media'],
    ['Screen', 'media'],
  ]),
};
/** Keys that act by themselves or bring files. A font may name a sign so too
 * ("AA" is also a number): that one leads to a stream, these never do. */
const NEVER_HOLDS = new Map([
  ['AA', 'action'],
  ['AF', 'fileInside'],
  ['EF', 'fileInside'],
  ['Collection', 'fileInside'],
]);
const TURN_PAGE = new Set(['NextPage', 'PrevPage', 'FirstPage', 'LastPage']);
/** Said twice, one reader takes the first and another the last. */
const ONCE = new Set([
  'Type',
  'Subtype',
  'Filter',
  'DecodeParms',
  'First',
  'N',
  'Length',
  'S',
  'D',
  'URI',
  'Next',
  'OpenAction',
]);

const codes = (word) => Array.from(word, (c) => c.charCodeAt(0));
const ENDOBJ = codes('endobj');
const NAME = Object.fromEntries(
  ['Type', 'Filter', 'DecodeParms', 'First', 'N', 'S', 'F', 'Next'].map(
    (name) => [name, PDFName.of(name)],
  ),
);
const ROOT = ['Root', 'Info', 'ID'].map((name) => [name, PDFName.of(name)]);

const isSpace = (byte) =>
  byte === 32 || (byte >= 9 && byte <= 13 && byte !== 11) || byte === 0;
const isRoom = (byte) => isSpace(byte) || byte === 0x80 || byte === 0xff;
const isLineEnd = (byte) => byte === 10 || byte === 13;
const ENDS_NAME = Uint8Array.from({ length: 256 }, (_, byte) =>
  isSpace(byte) || '()<>[]{}/%'.includes(String.fromCharCode(byte)) ? 1 : 0,
);

/** pdf-lib reads "#4A" but leaves "#4a" as it stands; a reader knows both. */
const nameOf = (word) =>
  PDFName.of(
    word
      .replace(/#([0-9a-f]{2})/giu, (_, hex) =>
        String.fromCharCode(Number.parseInt(hex, 16)),
      )
      .replaceAll('#', '#23'),
  );

/** Chrome's reader takes these two bytes for room, so a name ends there. */
const ROOM = /[\x80\xff]/u;
const nameEndsEarly = (word) => {
  const at = word.search(ROOM);
  if (at < 0) return false;
  const name = textOf(nameOf(word.slice(0, at)));
  return (
    NEVER.has(name) ||
    NEVER_HOLDS.has(name) ||
    ONCE.has(name) ||
    NEVER_KIND.S.has(name) ||
    NEVER_KIND.Subtype.has(name) ||
    ['F', 'Base', 'Named', 'ObjStm', 'XRef'].includes(name)
  );
};

/** Names that were looked at and may stand. */
const names = new Map();
const decoded = new Map();
function textOf(name) {
  let text = decoded.get(name);
  if (text === undefined) {
    text = name.decodeText();
    decoded.set(name, text);
  }
  return text;
}

/** Some readers take a stream for its dictionary. What acts or brings a file
 * has keys of one or two letters, or of a system; a drawing has none. */
const isDrawing = (dict) =>
  dict
    .keys()
    .every((key) => !/^(?!OC$|DL$)(?:..?|DOS|Mac|Unix)$/u.test(textOf(key)));

const isFont = (dict) => {
  const type = dict.get(NAME.Type);
  return type instanceof PDFName && textOf(type) === 'Font' && isDrawing(dict);
};

/** What all parsers of one file share. */
class Seen {
  objects = 0;
  nodes = 0;
  unpacked = 0;
  /** Every version of every object, by number. */
  versions = new Map();
  /** Asked when all objects are known, for a value may stand elsewhere. */
  later = [];

  keep(number, object) {
    if (++this.objects > LIMITS.objects) refuse('tooMuch');
    const all = this.versions.get(number);
    if (all) all.push(object);
    else this.versions.set(number, [object]);
  }

  /** The value itself, or whatever any version of the file says it is. */
  every(value) {
    const out = [];
    const been = new Set();
    const open = [value];
    while (open.length) {
      const next = open.pop();
      if (!(next instanceof PDFRef)) out.push(next);
      else if (!been.has(next.objectNumber)) {
        been.add(next.objectNumber);
        open.push(...(this.versions.get(next.objectNumber) ?? []));
      }
    }
    return out;
  }

  entry(dict, key, name, value) {
    if (ONCE.has(name) && dict.has(key)) refuse('damaged');
    if (
      name === 'S' ||
      name === 'Subtype' ||
      name === 'URI' ||
      name === 'Base' ||
      name === 'OpenAction' ||
      NEVER_HOLDS.has(name)
    ) {
      if (value instanceof PDFName) this.kind(name, value, dict);
      else this.later.push([name, value, dict]);
    }
  }

  kind(name, value, dict) {
    const why = NEVER_KIND[name]?.get(textOf(value));
    if (why) refuse(why);
    if (name === 'S' && textOf(value) === 'Named')
      this.later.push(['Named', null, dict]);
  }

  settle() {
    for (const [name, value, dict] of this.later) {
      if (name === 'Named') {
        // In the file's own menu: turning a page. "Print" and "Save" act.
        for (const turn of this.every(dict.get(NAME.N)))
          if (!(turn instanceof PDFName) || !TURN_PAGE.has(textOf(turn)))
            refuse('action');
        continue;
      }
      for (const found of this.every(value)) {
        if (found instanceof PDFName) this.kind(name, found, dict);
        else if (name === 'OpenAction') this.startPlace(found);
        else if (NEVER_HOLDS.has(name)) {
          if (
            (found instanceof PDFDict && !isFont(found)) ||
            found instanceof PDFArray ||
            (found instanceof PDFRawStream && !isDrawing(found.dict))
          )
            refuse(NEVER_HOLDS.get(name));
        } else if (
          (name === 'URI' || name === 'Base') &&
          (found instanceof PDFString || found instanceof PDFHexString) &&
          !isPlainLink(found.decodeText())
        )
          refuse('link');
      }
    }
  }

  /** Where the file opens is a place in it; anything that acts is refused. */
  startPlace(found) {
    if (found instanceof PDFArray || found === PDFNull) return;
    if (!(found instanceof PDFDict)) refuse('action');
    const kinds = this.every(found.get(NAME.S));
    if (
      found.get(NAME.Next) !== undefined ||
      !kinds.length ||
      kinds.some(
        (kind) => !(kind instanceof PDFName) || textOf(kind) !== 'GoTo',
      )
    )
      refuse('action');
  }
}

/** What both parsers do: every name, dictionary and value passes here. */
const Checked = (Parser) =>
  class extends Parser {
    depth = 0;

    parseObject() {
      if (++this.depth > LIMITS.depth || ++this.seen.nodes > LIMITS.nodes)
        refuse('tooMuch');
      const value = super.parseObject();
      this.depth--;
      return value;
    }

    parseName() {
      const stream = this.bytes;
      const all = stream.bytes;
      if (all[stream.idx] !== 0x2f) refuse('damaged');
      let end = stream.idx + 1;
      while (end < all.length && ENDS_NAME[all[end]] === 0) end++;
      const word = all.toString('latin1', stream.idx + 1, end);
      stream.idx = end;
      // Many files say the same few hundred names a million times.
      let name = names.get(word);
      if (name === undefined) {
        if (nameEndsEarly(word)) refuse('hidden');
        name = nameOf(word);
        const why = NEVER.get(textOf(name));
        if (why) refuse(why);
        if (names.size < 100_000) names.set(word, name);
      }
      return name;
    }

    // The next two do what pdf-lib's do, which take half the time of a file.
    skipWhitespaceAndComments() {
      const stream = this.bytes;
      const all = stream.bytes;
      let at = stream.idx;
      for (;;) {
        while (isSpace(all[at])) at++;
        if (all[at] !== 0x25) break;
        while (at < all.length && !isLineEnd(all[at])) at++;
      }
      stream.idx = at;
    }

    matchKeyword(word) {
      const { bytes: all, idx } = this.bytes;
      for (let i = 0; i < word.length; i++)
        if (all[idx + i] !== word[i]) return false;
      this.bytes.idx = idx + word.length;
      return true;
    }

    // As in pdf-lib, which does not tell when a key stands there twice.
    parseDict() {
      this.bytes.assertNext(0x3c);
      this.bytes.assertNext(0x3c);
      this.skipWhitespaceAndComments();
      const dict = new Map();
      while (!this.bytes.done() && this.bytes.peek() !== 0x3e) {
        const key = this.parseName();
        const value = this.parseObject();
        this.seen.entry(dict, key, textOf(key), value);
        dict.set(key, value);
        this.skipWhitespaceAndComments();
      }
      this.bytes.assertNext(0x3e);
      this.bytes.assertNext(0x3e);
      const type = dict.get(NAME.Type);
      const kind =
        type instanceof PDFName
          ? { Catalog: PDFCatalog, Pages: PDFPageTree, Page: PDFPageLeaf }[
              textOf(type)
            ]
          : undefined;
      return (kind ?? PDFDict).fromMapWithContext(dict, this.context);
    }
  };

/** The objects packed in one stream. */
class PackedParser extends Checked(PDFObjectParser) {
  constructor(bytes, context, seen) {
    super(PDFObjectParser.forBytes(bytes, context).bytes, context, true);
    this.seen = seen;
    this.all = bytes;
  }

  parseDictOrStream() {
    return this.parseDict();
  }

  read(count, first) {
    const places = [];
    for (let i = 0; i < count; i++) {
      this.skipWhitespaceAndComments();
      const number = this.parseRawInt();
      this.skipWhitespaceAndComments();
      places.push([number, first + this.parseRawInt()]);
    }
    if (this.bytes.offset() > first) refuse('damaged');
    places.sort((a, b) => a[1] - b[1]);
    let end = first;
    for (const [number, at] of places) {
      // Whatever stands between two objects some reader may take for one.
      this.nothing(end, at);
      this.bytes.moveTo(at);
      this.seen.keep(number, this.put(number, this.parseObject()));
      end = this.bytes.offset();
    }
    this.nothing(end, this.all.length);
  }

  put(number, object) {
    this.context.assign(PDFRef.of(number, 0), object);
    return object;
  }

  nothing(from, to) {
    if (/[^\0\t\n\f\r ]/u.test(this.all.toString('latin1', from, to)))
      refuse('damaged');
  }
}

class FileParser extends Checked(PDFParser) {
  seen = new Seen();
  /** Where each "xref", "trailer" and the "obj" of each object was read. */
  read = new Set();
  why = null;

  constructor(bytes) {
    super(bytes, Infinity, true, true);
    this.all = bytes;
  }

  parseIndirectObject() {
    try {
      const ref = this.parseIndirectObjectHeader();
      this.read.add(this.bytes.offset() - 3);
      this.skipWhitespaceAndComments();
      const object = this.parseObject();
      this.skipWhitespaceAndComments();
      this.matchKeyword(ENDOBJ);
      this.seen.keep(ref.objectNumber, object);
      this.context.assign(ref, object);
      if (object instanceof PDFRawStream) this.stream(object);
      return ref;
    } catch (error) {
      // pdf-lib would try the object again as a broken one.
      this.why ??= error;
      throw error;
    }
  }

  tryToParseInvalidIndirectObject() {
    throw this.why ?? new Refused('damaged');
  }

  stream({ dict, contents }) {
    // The content of the stream would stand in another file.
    if (dict.get(NAME.F) !== undefined) refuse('fileInside');
    const type = dict.get(NAME.Type);
    if (type instanceof PDFName && textOf(type) === 'XRef') this.trailer(dict);
    const first = dict.get(NAME.First);
    const count = dict.get(NAME.N);
    // Not every reader asks for the type before it unpacks.
    if (
      !(type instanceof PDFName && textOf(type) === 'ObjStm') &&
      (first === undefined || count === undefined)
    )
      return;
    if (!(first instanceof PDFNumber) || !(count instanceof PDFNumber))
      refuse('damaged');
    if (!(count.asNumber() >= 0 && count.asNumber() <= LIMITS.objects))
      refuse('tooMuch');
    const bytes = this.unpack(dict, contents);
    new PackedParser(bytes, this.context, this.seen).read(
      count.asNumber(),
      first.asNumber(),
    );
  }

  unpack(dict, contents) {
    let filter = dict.get(NAME.Filter);
    if (filter instanceof PDFArray && filter.size() < 2)
      filter = filter.size() ? filter.get(0) : undefined;
    // No program packs objects in another way than this one.
    if (dict.get(NAME.DecodeParms) !== undefined) refuse('damaged');
    let bytes;
    if (filter === undefined) bytes = Buffer.from(contents);
    else if (filter instanceof PDFName && textOf(filter) === 'FlateDecode')
      try {
        bytes = inflateSync(contents, { maxOutputLength: LIMITS.stream });
      } catch (error) {
        refuse(error?.code === 'ERR_BUFFER_TOO_LARGE' ? 'tooMuch' : 'damaged');
      }
    else refuse('damaged');
    this.seen.unpacked += bytes.length;
    if (this.seen.unpacked > LIMITS.unpacked) refuse('tooMuch');
    return bytes;
  }

  maybeParseCrossRefSection() {
    this.skipWhitespaceAndComments();
    const at = this.bytes.offset();
    if (this.all.toString('latin1', at, at + 4) === 'xref') this.read.add(at);
    return super.maybeParseCrossRefSection();
  }

  maybeParseTrailerDict() {
    this.skipWhitespaceAndComments();
    const at = this.bytes.offset();
    if (this.all.toString('latin1', at, at + 7) !== 'trailer') return;
    this.read.add(at);
    this.bytes.moveTo(at + 7);
    this.skipWhitespaceAndComments();
    this.trailer(this.parseDict());
  }

  trailer(dict) {
    for (const [name, key] of ROOT)
      this.context.trailerInfo[name] =
        dict.get(key) ?? this.context.trailerInfo[name];
  }

  // pdf-lib goes byte by byte; a scan whose length stands elsewhere is long.
  findEndOfStreamFallback() {
    const end = this.all.indexOf('endstream', this.bytes.offset(), 'latin1');
    if (end < 0) refuse('damaged');
    this.bytes.moveTo(end + 9);
    return end;
  }

  everyObjectSeen() {
    const { all, read } = this;
    for (let at = all.indexOf('obj'); at >= 0; at = all.indexOf('obj', at + 3))
      if (!read.has(at) && looksLikeObject(all, at)) refuse('hidden');
    for (
      let at = all.indexOf('trailer');
      at >= 0;
      at = all.indexOf('trailer', at + 7)
    )
      if (!read.has(at) && dictionaryFollows(all, at + 7)) refuse('hidden');
  }
}

const isNumeric = (byte) =>
  (byte >= 48 && byte <= 57) || byte === 43 || byte === 45 || byte === 46;

/** Room and comments may stand between, however long. */
function dictionaryFollows(all, from) {
  let at = from;
  for (;;) {
    while (isRoom(all[at])) at++;
    if (all[at] !== 0x25) break;
    while (at < all.length && !isLineEnd(all[at])) at++;
  }
  return all[at] === 0x3c && all[at + 1] === 0x3c;
}

/** The table a reader starts from is one that was read here. */
function startsAt(parser, place) {
  const { all, read } = parser;
  let at = place;
  while (isSpace(all[at])) at++;
  const words = all.toString('latin1', at, at + 64);
  const object = /^\d+[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+(?=obj)/u.exec(words);
  return read.has(at + (object ? object[0].length : 0));
}

/**
 * Do two numbers stand before this "obj"? A comment may stand between them; a
 * line with its sign, just before, is taken for one without asking further.
 */
function looksLikeObject(all, at) {
  let i = at;
  for (let numbers = 0; numbers < 2; numbers++) {
    let lines = false;
    while (i > 0 && isRoom(all[i - 1])) if (isLineEnd(all[--i])) lines = true;
    if (lines) {
      let line = i;
      while (line > 0 && !isLineEnd(all[line - 1])) line--;
      if (all.subarray(line, i).includes(0x25)) return true;
    }
    const end = i;
    while (i > 0 && isNumeric(all[i - 1])) i--;
    if (i === end) return false;
  }
  return true;
}

function countPages(context) {
  const catalog = context.lookup(context.trailerInfo.Root);
  if (!(catalog instanceof PDFCatalog)) refuse('damaged');
  const visited = new Set();
  let pages = 0;
  const visit = (node, depth) => {
    if (depth > LIMITS.depth || visited.has(node)) refuse('damaged');
    visited.add(node);
    if (node instanceof PDFPageLeaf) {
      if (++pages > LIMITS.pages) refuse('tooManyPages');
      return;
    }
    if (!(node instanceof PDFPageTree)) refuse('damaged');
    const kids = node.Kids();
    for (let i = 0; i < kids.size(); i++)
      visit(context.lookup(kids.get(i)), depth + 1);
  };
  visit(catalog.Pages(), 0);
  if (!pages) refuse('damaged');
  return pages;
}

async function checkPdf(bytes) {
  if (
    !/^%PDF-(?:1\.[0-7]|2\.0)[\r\n\t ]/u.test(bytes.toString('latin1', 0, 16))
  )
    refuse('damaged');
  // Whole to its end: nothing but empty room after the last mark.
  const end = /startxref[\r\n\t ]+(\d{1,9})[\r\n\t ]+%%EOF[\0\r\n\t ]*$/u.exec(
    bytes.toString('latin1', Math.max(0, bytes.length - 1024)),
  );
  if (
    !end ||
    !/^[\0\t\n\f\r ]*(?:xref|\d+[\0\t\n\f\r ]+\d+[\0\t\n\f\r ]+obj)/u.test(
      bytes.toString('latin1', Number(end[1]), Number(end[1]) + 64),
    )
  )
    refuse('damaged');
  const parser = new FileParser(bytes);
  const context = await parser.parseDocument();
  parser.everyObjectSeen();
  if (!startsAt(parser, Number(end[1]))) refuse('hidden');
  parser.seen.settle();
  return countPages(context);
}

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
    answer = { pages: await checkPdf(Buffer.concat(chunks.splice(0), size)) };
  } catch (error) {
    answer = { refused: error instanceof Refused ? error.code : 'damaged' };
  }
  process.stdout.write(`${JSON.stringify(answer)}\n`);
} catch {
  process.exitCode = 1;
}
