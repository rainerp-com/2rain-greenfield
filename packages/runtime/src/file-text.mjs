// FILE-SEARCH-1: the words of one file, each piece with the place it stands in.
//
// Word, Excel, CSV and plain text are read here; a PDF is read by
// packages/postgres-provider/src/document-text-pdf.mjs, which writes through
// the same `FileTextPieces`. ZIP, XML and workbooks are read by file-table.mjs:
// there is one parser of each.
//
// Plain JavaScript on purpose: it runs in the closed worker
// (document-text-worker.mjs), a bare `node` with no TypeScript loader.
// Nothing in a file is evaluated, followed or fetched.
import { Buffer } from 'node:buffer';
import { TextDecoder } from 'node:util';
import {
  FileTableRefusal,
  packageKind,
  readFileTables,
  relationships,
  walkXml,
  zipDirectory,
  zipText,
} from './file-table.mjs';

const MB = 1024 * 1024;

export const FILE_TEXT_LIMITS = Object.freeze({
  fileBytes: 100 * MB,
  /** Kept of one file: about 2,500 full pages. */
  characters: 8_000_000,
  /** One piece at most: about a page, so that a place says something. */
  pieceCharacters: 4_000,
  unpackedBytes: 200 * MB,
});

export class FileTextRefusal extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'FileTextRefusal';
    this.code = code;
  }
}

const PLACE = Object.freeze({
  page: null,
  sheet: null,
  heading: null,
  line: null,
});

/** Collects pieces up to the limits; every reader writes through it. */
export class FileTextPieces {
  pieces = [];
  cut = false;
  #left = FILE_TEXT_LIMITS.characters;

  add(place, text, sure = true) {
    if (this.cut) return false;
    // PostgreSQL holds no NUL; a lone half of a sign is no text.
    let rest = text
      .replaceAll('\u0000', '')
      .replace(/\r\n?/gu, '\n')
      .toWellFormed()
      .normalize('NFC');
    let line = place.line ?? null;
    // A name that was cut may end in half a sign, which no database takes.
    const named = Object.fromEntries(
      Object.entries(place).map(([key, value]) => [
        key,
        typeof value === 'string'
          ? value.replaceAll('\u0000', '').toWellFormed()
          : value,
      ]),
    );
    while (rest.trim() !== '') {
      const piece = rest.slice(0, endOfPiece(rest));
      if (piece.length > this.#left) {
        this.cut = true;
        return false;
      }
      if (piece.trim() !== '') {
        this.#left -= piece.length;
        this.pieces.push({
          place: { ...PLACE, ...named, line },
          text: piece,
          sure,
        });
      }
      if (line !== null) line += piece.split('\n').length - 1;
      rest = rest.slice(piece.length);
    }
    return true;
  }
}

/** Where a piece ends: at a line, else at a space, and never inside a word
 * unless one word fills the whole piece. */
function endOfPiece(text) {
  const most = FILE_TEXT_LIMITS.pieceCharacters;
  if (text.length <= most) return text.length;
  const line = text.lastIndexOf('\n', most - 1);
  if (line >= most / 2) return line + 1;
  const space = text.lastIndexOf(' ', most - 1);
  if (space >= most / 2) return space + 1;
  // Not between the two halves of one sign.
  const code = text.charCodeAt(most - 1);
  return code >= 0xd800 && code <= 0xdbff ? most - 1 : most;
}

const gaps = (more = {}) => ({
  unseenPages: [],
  hidden: false,
  cut: false,
  ...more,
});

// ---------------------------------------------------------------------------
// What a file is, told from its bytes. Its name decides only between texts.
// ---------------------------------------------------------------------------

const buffered = (bytes) =>
  Buffer.isBuffer(bytes)
    ? bytes
    : Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);

/** A format this reads, or null. It says what a file is, not that it is safe. */
export function detectFileText(bytes, kind) {
  const b = buffered(bytes);
  if (b.subarray(0, 1024).includes('%PDF-')) return 'pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'picture';
  if (b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    return 'picture';
  if (b.length >= 4 && b.readUInt32LE(0) === 0x04034b50) return packageKind(b);
  if (
    /^text\/(?:plain|csv)\b|\.(?:txt|text|csv|tsv|log|md)$/iu.test(
      String(kind ?? ''),
    )
  )
    return isText(b) ? 'text' : null;
  return null;
}

const wideMark = (b) =>
  b[0] === 0xff && b[1] === 0xfe
    ? 'utf-16le'
    : b[0] === 0xfe && b[1] === 0xff
      ? 'utf-16be'
      : null;

const isText = (b) =>
  b.length > 0 &&
  (wideMark(b) !== null || !b.subarray(0, 64 * 1024).includes(0));

// ---------------------------------------------------------------------------
// Plain text and CSV
// ---------------------------------------------------------------------------

export function readPlainText(bytes) {
  const b = checked(bytes);
  if (!isText(b))
    throw new FileTextRefusal('damaged', 'This file is not a text file.');
  const wide = wideMark(b);
  let text;
  if (wide) text = new TextDecoder(wide).decode(b);
  else
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(b);
    } catch {
      // An older Windows program: every byte is one sign there.
      text = new TextDecoder('windows-1252').decode(b);
    }
  const out = new FileTextPieces();
  out.add({ line: 1 }, text);
  return { format: 'text', pieces: out.pieces, gaps: gaps({ cut: out.cut }) };
}

function checked(bytes) {
  const b = buffered(bytes);
  if (b.length > FILE_TEXT_LIMITS.fileBytes)
    throw new FileTextRefusal('tooLarge', 'This file is too large to read.');
  return b;
}

/** The parser of workbooks words its refusals for a form; here they are ours. */
function opened(read) {
  try {
    return read();
  } catch (error) {
    if (!(error instanceof FileTableRefusal)) throw error;
    if (error.code === 'encrypted')
      throw new FileTextRefusal('encrypted', 'This file has a password.');
    if (/^(?:unpackedTooLarge|tooMany|fileTooLarge)/u.test(error.code))
      throw new FileTextRefusal('tooLarge', 'This file is too large to read.');
    throw new FileTextRefusal('damaged', 'This file could not be read.');
  }
}

// ---------------------------------------------------------------------------
// Excel: one line for each row, tabs between the cells
// ---------------------------------------------------------------------------

export function readExcelText(bytes) {
  const b = checked(bytes);
  const file = opened(() =>
    readFileTables(b, 'xlsx', {
      fileBytes: FILE_TEXT_LIMITS.fileBytes,
      sheets: 200,
      rows: 50_000,
      columns: 1_000,
      unpackedBytes: FILE_TEXT_LIMITS.unpackedBytes,
      zipEntries: 5_000,
      cellCharacters: 32_767,
    }),
  );
  const out = new FileTextPieces();
  for (const table of file.tables) {
    let first = null;
    let lines = [];
    let length = 0;
    const flush = () => {
      if (first !== null)
        out.add({ sheet: table.sheet, line: first }, lines.join('\n'));
      first = null;
      lines = [];
      length = 0;
    };
    for (const row of table.rows) {
      // A row is one line, so a line break inside a cell becomes a space.
      const line = row.cells
        .map((cell) => cellWords(cell).replace(/\s+/gu, ' ').trim())
        .join('\t')
        .trimEnd();
      if (line.trim() === '') continue;
      const next = first === null ? row.row : first + lines.length;
      if (
        length + line.length > FILE_TEXT_LIMITS.pieceCharacters ||
        row.row - next > 50
      )
        flush();
      if (first === null) first = row.row;
      while (first + lines.length < row.row) lines.push('');
      lines.push(line);
      length += line.length + 1;
    }
    flush();
  }
  return {
    format: 'excel',
    pieces: out.pieces,
    gaps: gaps({
      cut: out.cut,
      hidden:
        file.skippedSheets.some((sheet) => sheet.reason === 'hidden') ||
        file.tables.some(
          (t) => t.skippedRows.length + t.skippedColumns.length > 0,
        ),
    }),
  };
}

function cellWords(cell) {
  switch (cell.kind) {
    case 'text':
      return cell.text;
    case 'number':
      // A code kept as a number and drawn with its zeros: "00123".
      return cell.digits ? cell.text.padStart(cell.digits, '0') : cell.text;
    case 'date':
      return cell.iso.replace('T', ' ');
    default:
      return '';
  }
}

// ---------------------------------------------------------------------------
// Word: the text under its headings, with notes, headers and footers
// ---------------------------------------------------------------------------

export function readWordText(bytes) {
  const b = checked(bytes);
  return opened(() => {
    const zip = zipDirectory(b, {
      unpackedBytes: FILE_TEXT_LIMITS.unpackedBytes,
      zipEntries: 5_000,
    });
    const root = [...relationships(zip, '').values()].find((r) =>
      /\/officeDocument$/u.test(r.type),
    );
    const part = root?.target ?? 'word/document.xml';
    const main = zipText(zip, part);
    if (main === null)
      throw new FileTextRefusal('damaged', 'This file could not be read.');
    const rels = [...relationships(zip, part).values()];
    const styles = rels.find((r) => /\/styles$/u.test(r.type));
    const headings = headingStyles(styles ? zipText(zip, styles.target) : null);
    const out = new FileTextPieces();
    let hidden = wordPart(main, headings, out, true);
    for (const rel of rels)
      if (/\/(?:footnotes|endnotes|header|footer|comments)$/u.test(rel.type)) {
        const xml = zipText(zip, rel.target);
        if (xml !== null)
          hidden = wordPart(xml, headings, out, false) || hidden;
      }
    return {
      format: 'word',
      pieces: out.pieces,
      gaps: gaps({ cut: out.cut, hidden }),
    };
  });
}

/** The styles that make a paragraph a heading: by outline level, or by name. */
function headingStyles(xml) {
  const found = new Set();
  if (xml === null) return found;
  let id = null;
  walkXml(
    xml,
    (name, attrs) => {
      if (name === 'style') id = attrs.styleId ?? null;
      else if (
        id !== null &&
        ((name === 'outlineLvl' && Number(attrs.val) < 9) ||
          (name === 'name' && /^(?:heading \d|title)$/iu.test(attrs.val ?? '')))
      )
        found.add(id);
    },
    (name) => {
      if (name === 'style') id = null;
    },
  );
  return found;
}

const SAID_ELSEWHERE = new Set(['Fallback', 'moveFrom']);

/** Writes one part's text; answers whether words in it are hidden. */
function wordPart(xml, headings, out, isMain) {
  // Without a page Word laid out itself, no page is told.
  const laidOut = isMain && xml.includes('lastRenderedPageBreak');
  let page = laidOut ? 1 : null;
  let heading = null;
  let text = '';
  let place = { page, heading };
  let hidden = false;
  const flush = () => {
    out.add(place, text.trim());
    text = '';
    place = { page, heading };
  };
  // Paragraphs nest (a text box in a paragraph), so each has its own state.
  const paragraphs = [];
  let inRun = 0;
  let runHidden = false;
  let inText = 0;
  let elsewhere = 0;
  let cells = 0;
  const say = (words) => {
    const paragraph = paragraphs.at(-1);
    if (paragraph) paragraph.text += words;
  };
  walkXml(
    xml,
    (name, attrs) => {
      // The same box again for older programs; words moved away from here.
      if (SAID_ELSEWHERE.has(name)) elsewhere += 1;
      if (elsewhere > 0) return;
      if (name === 'tc') cells += 1;
      else if (name === 'p') paragraphs.push({ text: '', heading: false });
      else if (name === 'pStyle' && paragraphs.length > 0)
        paragraphs.at(-1).heading ||= headings.has(attrs.val);
      else if (name === 'r') {
        inRun += 1;
        runHidden = false;
      } else if (name === 'vanish' && inRun > 0)
        runHidden = !/^(?:0|false|off)$/u.test(attrs.val ?? '');
      else if (name === 't') inText += 1;
      else if (name === 'tab' && inRun > 0) say('\t');
      else if (name === 'noBreakHyphen') say('-');
      else if (name === 'lastRenderedPageBreak' && laidOut) {
        // What stood before the break belongs to the page before it.
        for (const one of paragraphs) {
          text += one.text;
          one.text = '';
        }
        page += 1;
        flush();
      } else if ((name === 'br' || name === 'cr') && inRun > 0) say('\n');
    },
    (name) => {
      if (SAID_ELSEWHERE.has(name)) {
        elsewhere -= 1;
        return;
      }
      if (elsewhere > 0) return;
      if (name === 't') inText -= 1;
      else if (name === 'r') inRun -= 1;
      else if (name === 'tc') {
        cells -= 1;
        text = `${text.trimEnd()}\t`;
      } else if (name === 'tr') text = `${text.trimEnd()}\n`;
      else if (name === 'p') {
        const done = paragraphs.pop();
        if (!done) return;
        const said = done.text.trim();
        if (done.heading && said !== '') {
          flush();
          heading = said.replace(/\s+/gu, ' ').slice(0, 200);
          place = { page, heading };
        }
        // Inside a table the paragraphs of one cell stay on its line.
        text += said === '' ? '' : `${done.text}${cells > 0 ? ' ' : '\n'}`;
        if (
          cells === 0 &&
          text.length >= FILE_TEXT_LIMITS.pieceCharacters - 500
        )
          flush();
      }
    },
    (words) => {
      if (elsewhere > 0 || inText === 0) return;
      if (runHidden) hidden ||= words.trim() !== '';
      else say(words);
    },
  );
  flush();
  return hidden;
}
