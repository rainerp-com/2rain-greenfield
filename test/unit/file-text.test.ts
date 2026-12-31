// FILE-SEARCH-1: the words of a file, each with its place. Every file here is
// invented and built at test time.
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import test from 'node:test';
import { deflateSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import type * as PdfLib from '../../packages/postgres-provider/node_modules/pdf-lib/cjs/index.js';

import { readFileText } from '../../packages/postgres-provider/src/file-text-read.js';
import { fileTextConfig } from '../../packages/postgres-provider/src/file-text-work.js';
import { findInPiece } from '../../packages/runtime/src/file-text-find.js';
import {
  detectFileText,
  FILE_TEXT_LIMITS,
  readPlainText,
  type FileText,
} from '../../packages/runtime/src/file-text.mjs';
import { sheetData, xlsx, zip as packed } from '../helpers/xlsx-fixture.js';

// The library that the reader itself uses, as its package has it.
const { PDFDocument, PDFName, StandardFonts, degrees } = createRequire(
  resolve('packages/postgres-provider/package.json'),
)('pdf-lib') as typeof PdfLib;
type Pdf = Awaited<ReturnType<typeof PDFDocument.create>>;

const zip = (parts: Record<string, string>) =>
  packed(Object.entries(parts).map(([name, data]) => ({ name, data })));

const read = async (bytes: Uint8Array, name = 'file'): Promise<FileText> => {
  const answer = await readFileText(bytes, name);
  assert.equal(answer.kind, 'read', JSON.stringify(answer));
  return (answer as { text: FileText }).text;
};
const find = (text: FileText, asked: string) =>
  text.pieces.flatMap((piece) => findInPiece(piece, asked) ?? []);

/** A PDF whose pages hold exactly these contents, with Helvetica as F1. */
async function rawPdf(...contents: string[]) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (const content of contents) {
    const page = doc.addPage([600, 800]);
    page.node.set(
      PDFName.of('Resources'),
      doc.context.obj({ Font: { F1: font.ref } }),
    );
    page.node.set(
      PDFName.of('Contents'),
      doc.context.register(doc.context.flateStream(content)),
    );
  }
  return doc;
}
const saved = async (doc: Pdf, useObjectStreams = true) =>
  Buffer.from(await doc.save({ useObjectStreams }));

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const REL =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const p = (words: string, style = '') =>
  `<w:p>${style ? `<w:pPr><w:pStyle w:val="${style}"/></w:pPr>` : ''}<w:r><w:t>${words}</w:t></w:r></w:p>`;
const word = (body: string) =>
  zip({
    '_rels/.rels': `<Relationships><Relationship Id="r1" Type="${REL}/officeDocument" Target="word/document.xml"/></Relationships>`,
    'word/document.xml': `<w:document xmlns:w="${W}"><w:body>${body}</w:body></w:document>`,
    'word/_rels/document.xml.rels': `<Relationships><Relationship Id="s" Type="${REL}/styles" Target="styles.xml"/><Relationship Id="f" Type="${REL}/footnotes" Target="footnotes.xml"/></Relationships>`,
    'word/styles.xml': `<w:styles xmlns:w="${W}"><w:style w:styleId="Kop1"><w:name w:val="heading 1"/></w:style></w:styles>`,
    'word/footnotes.xml': `<w:footnotes xmlns:w="${W}"><w:footnote>${p('Note Q-88')}</w:footnote></w:footnotes>`,
  });

test('a PDF gives its words page by page, and the code is found on its page', async () => {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  doc.addPage().drawText('General notes, nothing else', { font });
  const page = doc.addPage();
  page.drawText('Fault list', { font, size: 12, x: 50, y: 700 });
  page.drawText('E47', { font, size: 12, x: 50, y: 680 });
  page.drawText('Pump blocked, clean the filter', {
    font,
    size: 12,
    x: 200,
    y: 680,
  });
  page.drawText('Side E48', {
    font,
    size: 12,
    x: 400,
    y: 100,
    rotate: degrees(90),
  });
  for (const streams of [true, false]) {
    const text = await read(await saved(doc, streams));
    assert.deepEqual(
      text.pieces.map((one) => [one.place.page, one.sure]),
      [
        [1, true],
        [2, true],
      ],
    );
    const [hit, ...more] = find(text, 'E47');
    assert.equal(more.length, 0);
    assert.equal(hit!.place.page, 2, 'the page of the hit is wrong');
    assert.equal(hit!.around.slice(hit!.from, hit!.to), 'E47');
    assert.match(hit!.around, /Fault list E47 Pump blocked, clean the filter/u);
    assert.equal(find(text, 'e-48').length, 1);
  }
});

test('gaps between signs become spaces only where a person sees one', async () => {
  const text = await read(
    await saved(
      await rawPdf(
        'BT /F1 10 Tf 50 700 Td [(E) 20 (4) -30 (7) -400 (valve)] TJ 0 -12 Td (AB\\0551234) Tj ET',
      ),
    ),
  );
  assert.equal(text.pieces[0]!.text, 'E47 valve\nAB-1234');
});

test('a scan is named as unseen, and words laid under it are less sure', async () => {
  const doc = await rawPdf(
    'q 600 0 0 800 0 0 cm /Im1 Do Q',
    'q 600 0 0 800 0 0 cm /Im1 Do Q BT 3 Tr /F1 10 Tf 50 700 Td (Error E47, read by a scanner from paper) Tj ET',
    'q 600 0 0 800 0 0 cm /Im1 Do Q BT /F1 10 Tf 50 20 Td (Page 3 of 3) Tj ET',
    '',
  );
  const image = doc.context.register(
    doc.context.stream(deflateSync(Buffer.alloc(1)), {
      Type: 'XObject',
      Subtype: 'Image',
      Width: 1,
      Height: 1,
      ColorSpace: 'DeviceGray',
      BitsPerComponent: 8,
      Filter: 'FlateDecode',
    }),
  );
  for (const page of doc.getPages())
    page.node
      .Resources()!
      .set(PDFName.of('XObject'), doc.context.obj({ Im1: image }));
  const text = await read(await saved(doc));
  assert.deepEqual(
    text.gaps.unseenPages,
    [1, 3],
    'a scanned page passes as read, or an empty one as a scan',
  );
  assert.equal(
    find(text, 'E47')[0]!.sure,
    false,
    'words read from a picture pass as certain',
  );
  assert.equal(find(text, 'page 3')[0]!.sure, true);
});

test('signs that no table tells are never given as words', async () => {
  const doc = await rawPdf('BT /F1 10 Tf 50 700 Td <00010002> Tj ET');
  const page = doc.getPage(0);
  page.node.set(
    PDFName.of('Resources'),
    doc.context.obj({
      Font: {
        F1: {
          Type: 'Font',
          Subtype: 'Type0',
          BaseFont: 'Own',
          Encoding: 'Identity-H',
          DescendantFonts: [{ Type: 'Font', Subtype: 'CIDFontType2', DW: 500 }],
        },
      },
    }),
  );
  const text = await read(await saved(doc));
  assert.deepEqual(text.pieces, []);
  assert.deepEqual(text.gaps.unseenPages, [1]);
});

test('Word: words under their heading, a split code whole, a table on lines, notes too', async () => {
  const text = await read(
    word(
      p('Before') +
        p('Faults', 'Kop1') +
        '<w:p><w:r><w:t>Error E</w:t></w:r><w:r><w:t>47 &amp; more</w:t></w:r><w:del><w:r><w:delText>gone Z9</w:delText></w:r></w:del></w:p>' +
        `<w:tbl><w:tr><w:tc>${p('E48')}</w:tc><w:tc>${p('AB-1234')}</w:tc></w:tr></w:tbl>` +
        '<w:p><w:r><w:rPr><w:vanish/></w:rPr><w:t>secret Y7</w:t></w:r></w:p>',
    ),
  );
  assert.equal(text.format, 'word');
  assert.equal(find(text, 'E47')[0]!.place.heading, 'Faults');
  assert.equal(find(text, 'E47')[0]!.place.page, null, 'a page was guessed');
  assert.match(text.pieces[1]!.text, /E48\tAB-1234/u);
  assert.equal(find(text, 'Q88').length, 1);
  assert.equal(find(text, 'Z9').length, 0);
  assert.equal(find(text, 'Y7').length, 0);
  assert.equal(text.gaps.hidden, true);
});

test('a heading that is cut keeps no half of a sign', async () => {
  const text = await read(
    word(p(`x${'\u{1f527}'.repeat(150)}`, 'Kop1') + p('Body E5')),
  );
  const { heading } = find(text, 'E5')[0]!.place;
  assert.ok(heading!.isWellFormed(), 'the database would refuse this file');
});

test('Word: the page is told where Word itself laid the pages out', async () => {
  const turn = '<w:lastRenderedPageBreak/>';
  const text = await read(
    word(
      p('First E1') +
        `<w:p><w:r><w:t>still one </w:t>${turn}<w:t>now two E2</w:t></w:r></w:p>` +
        `<w:p><w:r>${turn}<w:t>three E3</w:t></w:r></w:p>`,
    ),
  );
  assert.deepEqual(
    ['E1', 'still', 'E2', 'E3'].map(
      (asked) => find(text, asked)[0]!.place.page,
    ),
    [1, 1, 2, 3],
  );
});

test('Excel: the hit names the sheet and its own row', async () => {
  const cell = (words: string) =>
    `<c t="inlineStr"><is><t>${words}</t></is></c>`;
  const rows = Array.from({ length: 300 }, (_, i) => ({
    r: i + 1,
    hidden: i === 5,
    cells:
      i === 211
        ? [cell('E47'), cell('Pump\nseal')]
        : i % 7 === 3
          ? []
          : [cell(`K-${String(1000 + i)}`), cell('word '.repeat(20))],
  }));
  const text = await read(
    xlsx({
      sheets: [
        { name: 'Parts', xml: sheetData(rows) },
        {
          name: 'Kept',
          state: 'hidden',
          xml: sheetData([{ r: 1, cells: [cell('H99')] }]),
        },
      ],
    }),
  );
  assert.equal(find(text, 'H99').length + find(text, 'K1005').length, 0);
  assert.equal(text.gaps.hidden, true, 'a hidden sheet is left out in silence');
  assert.ok(text.pieces.length > 1);
  const hits = find(text, 'E47');
  assert.equal(hits.length, 1);
  assert.deepEqual(
    [hits[0]!.place.sheet, hits[0]!.place.line],
    ['Parts', 212],
    'the row of the hit is wrong',
  );
});

test('text: UTF-8, UTF-16 and older Windows files, with the line', async () => {
  const words = 'one\r\ntwo\r\nGröße E47';
  for (const bytes of [
    Buffer.from(words),
    Buffer.from(`\ufeff${words}`, 'utf16le'),
    Buffer.from(words, 'latin1'),
  ]) {
    const text = await read(bytes, 'notes.txt');
    assert.equal(find(text, 'grösse e47')[0]!.place.line, 3);
    assert.equal(find(text, 'E47')[0]!.place.line, 3);
    assert.match(text.pieces[0]!.text, /Größe/u);
  }
});

test('a long text is cut between words into pieces that lose nothing', () => {
  const words = Array.from({ length: 9_000 }, (_, i) => `w${String(i)}`).join(
    ' ',
  );
  const { pieces } = readPlainText(Buffer.from(words));
  assert.ok(pieces.length > 5);
  assert.ok(
    pieces.every((one) => one.text.length <= FILE_TEXT_LIMITS.pieceCharacters),
  );
  assert.equal(pieces.map((one) => one.text).join(''), words);
  assert.ok(pieces.every((one) => /^\s*w\d+/u.test(one.text)));
});

test('a file past the limit says that its end is missing', () => {
  const text = readPlainText(
    Buffer.alloc(FILE_TEXT_LIMITS.characters + 10_000, 'ab cd\n'),
  );
  assert.equal(text.gaps.cut, true, 'a cut file passes as whole');
});

const piece = (text: string) => ({
  place: { page: 4, sheet: null, heading: null, line: null },
  text,
  sure: true,
});

test('a code is found exactly: however it is parted, never as part of another', () => {
  for (const said of ['E47', 'e-47', 'E 47', '(E47)', 'E46/E47/E48', 'E-\n47'])
    assert.ok(findInPiece(piece(`error ${said} here`), 'E47'), said);
  for (const other of ['E470', 'the 47', 'BE47', 'E4 7a', 'E4', '1E47'])
    assert.equal(
      findInPiece(piece(`error ${other} here`), 'E47'),
      null,
      `"${other}" passes for E47`,
    );
  assert.ok(findInPiece(piece('part AB-1234/5 fits'), 'AB12345'));
  assert.equal(findInPiece(piece('part AB-1234/5 fits'), 'AB-1235'), null);
});

test('words: every asked word, a word may go on, accents and joined letters alike', () => {
  const said = piece('The pump leaks when the hydrau-\nlic ﬁlter is köhl.');
  assert.ok(findInPiece(said, 'leak'));
  assert.ok(findInPiece(said, 'filter pump'));
  assert.ok(findInPiece(said, 'hydraulic'));
  assert.ok(findInPiece(said, 'kohl'));
  assert.equal(findInPiece(said, 'filter motor'), null);
  assert.equal(findInPiece(said, 'eak'), null);
  const hit = findInPiece(
    piece(`${'lorem ipsum '.repeat(40)}error E47 ${'dolor sit '.repeat(40)}`),
    'error code E47',
  );
  assert.equal(hit, null);
  const long = findInPiece(
    piece(`${'lorem ipsum '.repeat(40)}error E47 ${'dolor sit '.repeat(40)}`),
    'E47',
  )!;
  assert.ok(
    long.around.length < 220 &&
      long.around.startsWith('… ') &&
      long.around.endsWith(' …'),
  );
  assert.equal(long.around.slice(long.from, long.to), 'E47');
});

test('what a file is comes from its bytes, and what cannot be read says why', async () => {
  assert.equal(detectFileText(Buffer.from('hello'), 'x.pdf'), null);
  assert.equal(detectFileText(Buffer.from([1, 0, 2]), 'x.txt'), null);
  assert.equal(detectFileText(zip({ 'a/b.txt': 'x' }), 'x.docx'), null);
  assert.deepEqual(await readFileText(Buffer.from('MZ..'), 'x.exe'), {
    kind: 'none',
    why: 'unknown',
  });
  assert.deepEqual(
    await readFileText(Buffer.from('%PDF-1.7\nnothing'), 'x.pdf'),
    { kind: 'none', why: 'damaged' },
  );
  const photo = await read(Buffer.from([255, 216, 255, 224, 0, 0]), 'x.jpg');
  assert.deepEqual([photo.pieces, photo.gaps.unseenPages], [[], [1]]);
});

test('a small file that unpacks to a huge page is ended, not followed', async () => {
  const doc = await rawPdf(`BT /F1 10 Tf ${'(E47) Tj '.repeat(800_000)} ET`);
  const answer = await readFileText(await saved(doc), 'x.pdf');
  if (answer.kind === 'read')
    assert.ok(
      answer.text.pieces.reduce((n, one) => n + one.text.length, 0) < 1_000_000,
    );
  else assert.equal(answer.why, 'tooLarge');
});

test('the reader of files is off unless it is turned on, and takes its own login alone', async () => {
  assert.equal(fileTextConfig({}), undefined);
  assert.equal(fileTextConfig({ NORTH_STAR_FILE_TEXT: 'off' }), undefined);
  assert.throws(
    () => fileTextConfig({ NORTH_STAR_FILE_TEXT: 'yes' }),
    /on or off/u,
  );
  const on = (url?: string) =>
    fileTextConfig({
      NORTH_STAR_FILE_TEXT: 'on',
      NORTH_STAR_FILE_TEXT_DATABASE_URL: url,
    });
  assert.throws(() => on(), /north_star_file_reader/u);
  assert.throws(
    () => on('postgres://north_star_runtime@db/erp'),
    /north_star_file_reader/u,
  );
  assert.deepEqual(on('postgres://north_star_file_reader@db/erp'), {
    databaseUrl: 'postgres://north_star_file_reader@db/erp',
  });
  const ends = new AbortController();
  const slow = readFileText(readable(), 'x.txt', ends.signal);
  ends.abort();
  await assert.rejects(slow, /abort/iu);
});
const readable = () => Buffer.from('some words');
