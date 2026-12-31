// FILE-TYPES-1: which files are taken. Every file here is invented and built
// at test time; each danger stands beside the same file without it.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { deflateSync } from 'node:zlib';

import {
  checkFileName,
  FileCheckRefusal,
  validateOfficeOrText,
  validatePdf,
  type FileCheckCode,
} from '../../packages/postgres-provider/src/document-file-check.js';
import {
  modernPdf,
  packed,
  pdf,
  PLAIN,
  stream,
  type PdfObjects,
} from '../helpers/pdf-fixture.js';
import { sheetData, xlsx, zip, type ZipPart } from '../helpers/xlsx-fixture.js';

const refusedAs = (code: FileCheckCode) => (error: unknown) => {
  assert.ok(error instanceof FileCheckRefusal, String(error));
  assert.equal(error.code, code);
  return true;
};
const refuses = (bytes: Buffer, code: FileCheckCode, why?: string) =>
  assert.rejects(validatePdf(bytes), refusedAs(code), why);
/** The page with one more object, which its /Annots or another key names. */
const page = (more: string) =>
  `<</Type/Page/Parent 2 0 R/MediaBox[0 0 32 32]${more}>>`;
const link = (action: string) =>
  `<</Type/Annot/Subtype/Link/Rect[0 0 9 9]/A${action}>>`;

// ---------------------------------------------------------------------------
// PDF: what is taken
// ---------------------------------------------------------------------------

test('PDFs of the kind that programs write today are taken', async () => {
  const manual: PdfObjects = {
    ...PLAIN,
    // LibreOffice and TeX say where the file opens.
    1: '<</Type/Catalog/Pages 2 0 R/OpenAction[3 0 R/XYZ null null 0]/StructTreeRoot 5 0 R/AcroForm<</Fields[]>>>>',
    3: page(
      '/Annots[4 0 R 7 0 R 8 0 R]/Resources<</Font<</AA 9 0 R/A 9 0 R>>>>',
    ),
    4: link('<</S/URI/URI(https://example.com/a?b=1)>>'),
    // A tagged file: /A is how a paragraph stands, not something that acts.
    5: '<</Type/StructTreeRoot/K 6 0 R>>',
    6: '<</Type/StructElem/S/P/A<</O/Layout/Placement/Block>>>>',
    7: link('<</S/GoTo/D[3 0 R/Fit]>>'),
    8: link('<</S/Named/N/NextPage>>'),
    // A sign of a drawn font may be called AA, as a number of two letters is.
    9: stream('/Type/XObject', 'q Q'),
  };
  const opens = {
    ...manual,
    1: '<</Type/Catalog/Pages 2 0 R/OpenAction 10 0 R>>',
    10: '<</S/GoTo/D[3 0 R/Fit]>>',
  };
  const streams = { 9: manual[9]! };
  const { 9: _, ...rest } = manual;
  void _;
  assert.deepEqual(
    await Promise.all(
      [
        pdf(manual),
        modernPdf(rest),
        pdf({ 90: packed(rest), ...streams }),
        pdf(opens),
        // Saved again: the older version stays in the file.
        pdf({ 3: page('/Rotate 90') }, { base: pdf(manual) }),
        pdf({ 3: page('/Rotate 90') }, { base: modernPdf(rest) }),
        // The length of a stream stands in an object of its own.
        pdf({
          ...PLAIN,
          4: stream('', randomBytes(5000), '5 0 R'),
          5: '5000',
        }),
        Buffer.concat([pdf(PLAIN), Buffer.alloc(20)]),
        Buffer.from(
          pdf(PLAIN).toString('latin1').replace('%PDF-1.7', '%PDF-2.0'),
          'latin1',
        ),
      ].map((bytes) => validatePdf(bytes)),
    ),
    Array<number>(9).fill(1),
  );
});

test('a scan of 15 MB is taken, whatever words its picture holds by chance', async () => {
  const picture = randomBytes(15 * 1024 * 1024);
  const words =
    '/A /JS /JavaScript /Launch /AA<</S/JavaScript>> /Encrypt endobj';
  picture.write(words, 1_000_000, 'latin1');
  const scan = (at?: string) => {
    const bytes = Buffer.from(picture);
    if (at) bytes.write(at, 2_000_000, 'latin1');
    return pdf({
      ...PLAIN,
      3: page('/Resources<</XObject<</I 4 0 R>>>>'),
      4: stream('/Type/XObject/Subtype/Image/Width 9/Height 9', bytes),
    });
  };
  assert.equal(await validatePdf(scan()), 1);
  // An object in the picture is another thing: a table may point at it.
  await refuses(scan('\n8 0 obj <</S/JavaScript/JS(1)>> endobj'), 'hidden');
});

// ---------------------------------------------------------------------------
// PDF: what is refused, wherever it stands
// ---------------------------------------------------------------------------

/** Object 4 with a danger, and how page and catalog lead to it. */
const DANGERS: readonly (readonly [string, FileCheckCode, PdfObjects])[] = [
  ['a script', 'script', { 4: link('<</S/JavaScript/JS(app.alert\\(1\\))>>') }],
  ['a script by its key alone', 'script', { 4: '<</JS(1)>>' }],
  [
    'a script when the file opens',
    'script',
    {
      1: '<</Type/Catalog/Pages 2 0 R/OpenAction 4 0 R>>',
      4: '<</S/JavaScript/JS(1)>>',
    },
  ],
  [
    'a web page when the file opens',
    'action',
    {
      1: '<</Type/Catalog/Pages 2 0 R/OpenAction 4 0 R>>',
      4: '<</S/URI/URI(https://example.com)>>',
    },
  ],
  [
    'something after the place where it opens',
    'action',
    {
      1: '<</Type/Catalog/Pages 2 0 R/OpenAction 4 0 R>>',
      4: '<</S/GoTo/D[3 0 R/Fit]/Next<</S/URI/URI(https://example.com)>>>>',
    },
  ],
  [
    'an action when a page is seen',
    'action',
    { 3: page('/AA 4 0 R'), 4: '<</O<</S/URI/URI(https://example.com)>>>>' },
  ],
  ['a program', 'action', { 4: link('<</S/Launch/F(calc.exe)>>') }],
  ['another file', 'action', { 4: link('<</S/GoToR/F(x.pdf)>>') }],
  ['a file inside a file', 'action', { 4: link('<</S/GoToE>>') }],
  ['the printer', 'action', { 4: link('<</S/Named/N/Print>>') }],
  ['hiding something', 'action', { 4: link('<</S/Hide/T(x)>>') }],
  ['layers that change', 'action', { 4: link('<</S/SetOCGState>>') }],
  ['sending a form', 'action', { 4: link('<</S/SubmitForm/F(x)>>') }],
  ['reading into a form', 'action', { 4: link('<</S/ImportData/F(x)>>') }],
  ['an XFA form', 'form', { 4: '<</Fields[]/XFA[(a)3 0 R]>>' }],
  ['emptying a form', 'form', { 4: link('<</S/ResetForm>>') }],
  ['a file inside', 'fileInside', { 4: '<</Type/Filespec/F(x.exe)>>' }],
  ['a file without its type', 'fileInside', { 4: '<</F(x)/EF<</F 3 0 R>>>>' }],
  ['files in the names', 'fileInside', { 4: '<</EmbeddedFiles<<>>>>' }],
  ['files that belong to it', 'fileInside', { 3: page('/AF[4 0 R]'), 4: '1' }],
  ['a note with a file', 'fileInside', { 4: '<</Subtype/FileAttachment>>' }],
  ['a case of files', 'fileInside', { 4: '<</Collection<</View/D>>>>' }],
  ['film', 'media', { 4: '<</Subtype/Movie>>' }],
  ['sound', 'media', { 4: link('<</S/Sound>>') }],
  ['a screen for film', 'media', { 4: '<</Subtype/Screen/Rect[0 0 9 9]>>' }],
  ['rich media', 'media', { 4: '<</Subtype/RichMedia>>' }],
  ['a 3D model', 'media', { 4: '<</Subtype/3D/Rect[0 0 9 9]>>' }],
  [
    'a link to a script',
    'link',
    { 4: link('<</S/URI/URI(java\\tscript:1)>>') },
  ],
  ['a link to a disk', 'link', { 4: link('<</S/URI/URI(file:///c:/x)>>') }],
  ['a link to a network', 'link', { 4: link('<</S/URI/URI<5C5C612F62>>>') }],
  [
    'a kind that stands elsewhere',
    'action',
    { 4: link('<</S 5 0 R>>'), 5: '/Hide' },
  ],
  [
    'an address that stands elsewhere',
    'link',
    { 4: link('<</S/URI/URI 5 0 R>>'), 5: '(file://a/b)' },
  ],
];
const HARMLESS = {
  1: PLAIN[1]!,
  3: page('/Annots[4 0 R]'),
  4: 'null',
  5: 'null',
};

for (const half of [0, 1])
  test(`each danger is refused: open, packed, and in an older version (${String(half + 1)} of 2)`, async () => {
    for (const [name, code, danger] of DANGERS.filter(
      (_, index) => index % 2 === half,
    )) {
      const objects = { ...PLAIN, ...HARMLESS, ...danger };
      await Promise.all([
        refuses(pdf(objects), code, `${name}, open`),
        refuses(modernPdf(objects), code, `${name}, packed`),
        refuses(
          pdf(HARMLESS, { base: pdf(objects) }),
          code,
          `${name}, in an older version`,
        ),
        refuses(
          pdf(HARMLESS, { base: modernPdf(objects) }),
          code,
          `${name}, packed in an older version`,
        ),
      ]);
    }
    assert.equal(await validatePdf(pdf({ ...PLAIN, ...HARMLESS })), 1);
  });

test('a name written with numbers is the same name', async () => {
  await Promise.all([
    refuses(pdf({ ...PLAIN, 4: '<</#4A#53(1)>>' }), 'script'),
    refuses(modernPdf({ ...PLAIN, 4: '<</#4a#53(1)>>' }), 'script'),
    refuses(pdf({ ...PLAIN, 4: '<</S/L#61unch>>' }), 'action'),
    refuses(pdf({ ...PLAIN, 3: page('/#41A<</O 4 0 R>>') }), 'action'),
    refuses(pdf({ ...PLAIN, 4: '<</#53/H#69de>>' }), 'action'),
    // The keys of a packed stream too: read as unknown it would be passed over.
    refuses(
      pdf({
        ...PLAIN,
        7: stream('/#4e 1/Firs#74 4', '8 0 <</S/JavaScript/JS(1)>>'),
      }),
      'script',
    ),
  ]);
});

test('an object hidden where only some programs look is refused', async () => {
  const script = '8 0 obj <</S/JavaScript/JS(1)>> endobj';
  const put = (text: string) => pdf({ ...PLAIN, 4: stream('', text) });
  await Promise.all([
    refuses(put(script), 'hidden', 'in the content of a page'),
    refuses(put(`8%x\n0%y\nobj<<>>`), 'hidden', 'with comments between'),
    refuses(put('(50%) 8\n0 %\nobj<<>>'), 'hidden', 'with a sign before'),
    refuses(pdf({ ...PLAIN, 4: `(${script})` }), 'hidden', 'in a text'),
    refuses(pdf({ ...PLAIN, 4: `1 %${script}\n` }), 'hidden', 'in a comment'),
    refuses(put('trailer <</Root 8 0 R>>'), 'hidden', 'a second trailer'),
  ]);
  assert.equal(await validatePdf(put('(10 objects, 1 trailer)')), 1);
});

test('objects that are packed in an odd way are refused, not passed over', async () => {
  const script = { 8: '<</S/JavaScript/JS(1)>>' };
  const odd = (object: Buffer) => pdf({ ...PLAIN, 7: object });
  const plain = Buffer.from('8 0 <</S/JavaScript/JS(1)>>');
  const between = Buffer.from('8 0 9 14 <</A 1>>/JS(1)<<>>');
  await Promise.all([
    refuses(odd(packed(script, '')), 'script', 'without its type'),
    refuses(odd(packed(script, '/Type/XRef')), 'script', 'as a table'),
    refuses(odd(stream('/N 1/First 4', plain)), 'script', 'not packed'),
    refuses(
      odd(stream('/Type/ObjStm/N 1/First 4/Filter/ASCIIHexDecode', plain)),
      'damaged',
      'packed another way',
    ),
    refuses(
      odd(stream('/Type/ObjStm/N 2/First 9', between)),
      'damaged',
      'something between two objects',
    ),
    refuses(
      odd(
        stream(
          '/Type/ObjStm/Type/X/N 1/First 4/Filter/FlateDecode',
          deflateSync(plain),
        ),
      ),
      'damaged',
      'a key that stands there twice',
    ),
    refuses(odd(stream('/F(other.bin)', '')), 'fileInside', 'data elsewhere'),
    // Some readers take a stream for its dictionary.
    ...(
      [
        [3, page('/AA 4 0 R'), '/O<</S/URI/URI(https://example.com)>>'],
        [1, '<</Type/Catalog/Pages 2 0 R/OpenAction 4 0 R>>', '/S/GoTo'],
      ] as const
    ).map(([number, object, dict]) =>
      refuses(
        pdf({ ...PLAIN, [number]: object, 4: stream(dict, '') }),
        'action',
        dict,
      ),
    ),
  ]);
});

test('what is locked, broken or made to cost too much is refused', async () => {
  const room = Buffer.alloc(33 * 1024 * 1024, 32);
  const many = `[${'1 '.repeat(1_000_000)}]`;
  await Promise.all([
    refuses(pdf(PLAIN, { trailer: '/Encrypt 4 0 R' }), 'encrypted'),
    refuses(pdf(PLAIN).subarray(0, -30), 'damaged'),
    refuses(
      pdf({ ...PLAIN, 4: `${'['.repeat(70)}${']'.repeat(70)}` }),
      'tooMuch',
    ),
    // 33 MB of nothing in 33 KB.
    refuses(
      pdf({
        ...PLAIN,
        4: stream(
          '/Type/ObjStm/N 1/First 4/Filter/FlateDecode',
          deflateSync(room),
        ),
      }),
      'tooMuch',
    ),
    refuses(
      pdf({ ...PLAIN, 90: packed({ 4: many, 5: many, 6: many, 7: many }) }),
      'tooMuch',
      'a small file gets little time',
    ),
    refuses(Buffer.alloc(100 * 1024 * 1024 + 1), 'tooLarge'),
    refuses(Buffer.alloc(0), 'empty'),
  ]);
});

test('a check that was called off says so, and refuses nothing', async () => {
  const stop = new AbortController();
  stop.abort(new Error('gone'));
  await assert.rejects(validatePdf(pdf(PLAIN), stop.signal), /gone/u);
});

// ---------------------------------------------------------------------------
// Word and Excel
// ---------------------------------------------------------------------------

const OFFICE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const DOCX =
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const SHEET =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
interface Word {
  readonly main?: string;
  readonly types?: string;
  readonly links?: string;
  readonly body?: string;
  readonly extra?: readonly ZipPart[];
}
const word = ({ main, types, links, body, extra }: Word = {}) =>
  zip([
    {
      name: '[Content_Types].xml',
      data: `<Types><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Default Extension="xlsx" ContentType="${SHEET}"/><Override PartName="/word/document.xml" ContentType="${main ?? `${DOCX}.main+xml`}"/>${types ?? ''}</Types>`,
    },
    {
      name: '_rels/.rels',
      data: `<Relationships><Relationship Id="r" Type="${OFFICE}/officeDocument" Target="word/document.xml"/></Relationships>`,
    },
    {
      name: 'word/document.xml',
      data: `<w:document><w:body>${body ?? '<w:p/>'}</w:body></w:document>`,
    },
    {
      name: 'word/_rels/document.xml.rels',
      data: `<Relationships>${links ?? ''}</Relationships>`,
    },
    ...(extra ?? []),
  ]);
const outside = (type: string, target: string) =>
  `<Relationship Id="x" Type="${OFFICE}/${type}" Target="${target}" TargetMode="External"/>`;
const field = (...words: string[]) =>
  `<w:fldChar w:fldCharType="begin"/>${words.map((w) => `<w:instrText>${w}</w:instrText>`).join('')}<w:fldChar w:fldCharType="end"/>`;
const book = (extra: readonly ZipPart[] = [], workbookType?: string) =>
  xlsx({
    sheets: [
      {
        name: 'Parts',
        xml: sheetData([{ r: 1, cells: ['<c r="A1"><v>1</v></c>'] }]),
      },
    ],
    extra,
    ...(workbookType ? { workbookType } : {}),
  });
const office = (bytes: Buffer, fileName = 'file') =>
  validateOfficeOrText(bytes, { contentType: '', fileName });
const refusesOffice = (bytes: Buffer, code: FileCheckCode, why?: string) =>
  assert.rejects(office(bytes), refusedAs(code), why);

test('Word and Excel files are taken for what they hold', async () => {
  assert.equal(
    await office(
      word({
        links:
          outside('hyperlink', 'https://example.com') +
          outside('hyperlink', 'mailto:shop@example.com'),
        body: field(' PAGE ') + '<w:t>DDE is an old word</w:t>',
        // The figures behind a chart are a workbook inside.
        extra: [
          { name: 'word/embeddings/figures.xlsx', data: book(), stored: true },
          { name: 'word/media/a.png', data: randomBytes(99), stored: true },
        ],
      }),
      'manual.docx',
    ),
    DOCX,
  );
  assert.equal(await office(book(), 'parts.xlsx'), SHEET);
  // Figures of another workbook: Excel asks before it reads them.
  assert.equal(
    await office(
      book([
        {
          name: 'xl/externalLinks/externalLink1.xml',
          data: '<externalLink><externalBook/></externalLink>',
        },
        {
          name: 'xl/externalLinks/_rels/externalLink1.xml.rels',
          data: `<Relationships>${outside('externalLinkPath', 'prices.xlsx')}${outside('xlExternalLinkPath/xlPathMissing', 'old.xlsx')}</Relationships>`,
        },
      ]),
    ),
    SHEET,
  );
});

test('Word and Excel with a program in them, or that fetch one, are refused', async () => {
  const ole = Buffer.concat([
    Buffer.from('d0cf11e0a1b11ae1', 'hex'),
    Buffer.alloc(600),
  ]);
  const program = Buffer.alloc(200);
  program.write('MZ');
  program.writeUInt32LE(100, 60);
  program.write('PE', 100);
  const cases: readonly (readonly [string, FileCheckCode, Buffer])[] = [
    [
      'a macro type',
      'macros',
      word({ main: 'application/vnd.ms-word.document.macroEnabled.main+xml' }),
    ],
    [
      'a macro workbook',
      'macros',
      book([], 'application/vnd.ms-excel.sheet.macroEnabled.main+xml'),
    ],
    [
      'a macro part',
      'macros',
      word({ extra: [{ name: 'word/VBAProject.bin', data: 'x' }] }),
    ],
    [
      'a macro by its type',
      'macros',
      word({
        types:
          '<Override PartName="/word/a.bin" ContentType="application/vnd.ms-office.vbaProject"/>',
        extra: [{ name: 'word/a.bin', data: 'x' }],
      }),
    ],
    [
      'a macro by its link',
      'macros',
      word({
        links:
          '<Relationship Id="x" Type="http://schemas.microsoft.com/office/2006/relationships/vbaProject" Target="a.xml"/>',
      }),
    ],
    [
      'an object of a program',
      'programInside',
      word({
        links: `<Relationship Id="x" Type="${OFFICE}/oleObject" Target="a.xml"/>`,
      }),
    ],
    [
      'an old container under a picture name',
      'programInside',
      word({ extra: [{ name: 'word/media/a.png', data: ole }] }),
    ],
    [
      'a program under a picture name',
      'programInside',
      word({ extra: [{ name: 'word/media/a.png', data: program }] }),
    ],
    [
      'an RTF text inside',
      'programInside',
      word({ extra: [{ name: 'word/a.xml', data: '{\\rtf1 x}' }] }),
    ],
    [
      'a control',
      'programInside',
      word({
        links: `<Relationship Id="x" Type="${OFFICE}/control" Target="a.xml"/>`,
      }),
    ],
    [
      'an app of the web',
      'programInside',
      word({
        links:
          '<Relationship Id="x" Type="http://schemas.microsoft.com/office/2011/relationships/webextensiontaskpanes" Target="a.xml"/>',
      }),
    ],
    [
      'a macro workbook inside',
      'macros',
      word({
        extra: [
          {
            name: 'word/embeddings/a.xlsx',
            data: book([{ name: 'xl/vbaProject.bin', data: 'x' }]),
          },
        ],
      }),
    ],
    [
      'a package in a package in a package',
      'programInside',
      word({
        extra: [
          {
            name: 'word/embeddings/a.xlsx',
            data: book([{ name: 'xl/a.xlsx', data: book() }]),
          },
        ],
      }),
    ],
    [
      'a field that starts a program',
      'programInside',
      word({ body: field(' DDE', 'AUTO c:\\\\x') }),
    ],
    [
      'the same in a simple field',
      'programInside',
      word({ body: '<w:fldSimple w:instr=" ddeauto x "/>' }),
    ],
    [
      'a cell that asks a program',
      'programInside',
      book([
        {
          name: 'xl/externalLinks/externalLink1.xml',
          data: '<externalLink><ddeLink ddeService="cmd"/></externalLink>',
        },
      ]),
    ],
    [
      'a template from outside',
      'outsideTemplate',
      word({
        links: outside('attachedTemplate', 'https://example.com/a.dotm'),
      }),
    ],
    [
      'a picture from outside',
      'outside',
      word({ links: outside('image', 'https://example.com/a.png') }),
    ],
    [
      'a link to a network',
      'link',
      word({ links: outside('hyperlink', '\\\\server\\x') }),
    ],
    [
      'a link to a program',
      'link',
      word({ links: outside('hyperlink', 'ms-msdt:/id') }),
    ],
    [
      'a template',
      'template',
      word({ main: `${DOCX.replace(/document$/u, 'template')}.main+xml` }),
    ],
    [
      'slides',
      'notOffice',
      word({
        main: 'application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml',
      }),
    ],
    ['any other ZIP', 'notOffice', zip([{ name: 'a.txt', data: 'x' }])],
    ['an old file', 'oldOffice', ole],
    [
      'a file with a password',
      'encrypted',
      Buffer.concat([ole, Buffer.from('EncryptionInfo', 'utf16le')]),
    ],
  ];
  await Promise.all(
    cases.map(([name, code, bytes]) => refusesOffice(bytes, code, name)),
  );
});

test('a ZIP that shows two things, or unpacks without end, is refused', async () => {
  const good = word();
  const renamed = Buffer.from(good);
  renamed.write('word/Document.xml', good.indexOf('word/document.xml'));
  await Promise.all([
    refusesOffice(renamed, 'damaged', 'two names for one part'),
    refusesOffice(
      word({ extra: [{ name: 'WORD/document.xml', data: 'x' }] }),
      'damaged',
      'one part twice',
    ),
    refusesOffice(
      word({ extra: [{ name: 'word/../../a.xml', data: 'x' }] }),
      'damaged',
      'a way out',
    ),
    refusesOffice(Buffer.concat([good, Buffer.from('x')]), 'damaged'),
    refusesOffice(good.subarray(0, -40), 'damaged', 'cut off'),
    refusesOffice(
      word({ extra: [{ name: 'word/a.xml', data: Buffer.alloc(9_000_000) }] }),
      'tooMuch',
      '1,000 times larger',
    ),
    refusesOffice(
      word({
        extra: [{ name: 'word/a.xml', data: 'x'.repeat(999), declaredSize: 9 }],
      }),
      'tooMuch',
      'larger than it says',
    ),
    refusesOffice(
      word({
        extra: Array.from({ length: 10_001 }, (_, i) => ({
          name: `word/${String(i)}.xml`,
          data: '',
          stored: true,
        })),
      }),
      'tooMuch',
      'too many parts',
    ),
    refusesOffice(
      word({ extra: [{ name: 'word/a.xml', data: 'x', encrypted: true }] }),
      'encrypted',
    ),
  ]);
});

// ---------------------------------------------------------------------------
// Text and CSV
// ---------------------------------------------------------------------------

test('text and CSV are taken in UTF-8, and nothing a browser takes for a page', async () => {
  const check = (text: string | Buffer, contentType = '', fileName = 'a.txt') =>
    validateOfficeOrText(Buffer.from(text as string), {
      contentType,
      fileName,
    });
  const no = (text: string | Buffer, code: FileCheckCode) =>
    assert.rejects(check(text), refusedAs(code), String(text).slice(0, 40));
  assert.deepEqual(
    await Promise.all([
      check('Pump 3 — größer\r\n\tE47\n'),
      check('\ufeffname;price\nbolt;1,50\n', '', 'list.CSV'),
      check('a,b\n', 'text/csv; charset=utf-8', 'list'),
      check('if a <b then stop, see <https://example.com>'),
    ]),
    ['text/plain', 'text/csv', 'text/csv', 'text/plain'],
  );
  await Promise.all([
    no(Buffer.from('größer', 'latin1'), 'encoding'),
    no(Buffer.from('\ufeffabc', 'utf16le'), 'encoding'),
    no('a\0b', 'notText'),
    no('a\x1b[2Jb', 'notText'),
    no('%PDF-1.4 but not one', 'notText'),
    no('  \n<!DOCTYPE HTML><p>', 'webPage'),
    no('\ufeff<script>1</script>', 'webPage'),
    no('<svg onload=1>', 'webPage'),
    no('', 'empty'),
  ]);
});

test('the ending of a name must fit what the file holds', async () => {
  const text = (fileName: string) =>
    validateOfficeOrText(Buffer.from('hello'), { contentType: '', fileName });
  for (const name of [
    ...['order.hta', 'run.bat', 'x.vbs', 'x.js', 'x.ps1', 'x.reg', 'x.url'],
    ...[
      'x.html',
      'X.HTA',
      'x.txt.hta',
      'x.hta.',
      'x.hta ',
      'x.hta. .',
      'x.docx',
    ],
    ...['x.hta\u200b', 'x.\u202ehta'],
  ])
    await assert.rejects(text(name), refusedAs('wrongName'), name);
  for (const name of ['notes', 'Rev 2.3', 'a.TXT', 'a.b.log', 'Mr. Smith'])
    assert.equal(await text(name), 'text/plain', name);
  await assert.rejects(office(word(), 'a.docm'), refusedAs('wrongName'));
  checkFileName('scan.PDF', 'application/pdf');
  checkFileName('photo.jpeg', 'image/jpeg');
  for (const name of ['scan.exe', 'scan.pdf.lnk'])
    assert.throws(() => {
      checkFileName(name, 'application/pdf');
    }, refusedAs('wrongName'));
});

test('a Word or Excel file that reads in two ways is refused', async () => {
  const template = (more: string) =>
    word({
      links: `<Relationship Id="x" Type="${OFFICE}/attachedTemplate" Target="https://example.com/a.dotm" TargetMode="External" ${more}/>`,
    });
  const wide = Buffer.from('\ufeff<w:document/>', 'utf16le');
  const links = (relationship: string, encoding: 'utf8' | 'utf16le') => ({
    name: 'word/_rels/settings.xml.rels',
    data: Buffer.from(
      `<Relationships>${relationship}</Relationships>`,
      encoding,
    ),
  });
  const away = outside('attachedTemplate', 'https://example.com/a.dotm');
  const inner = field('SET a 1');
  const w = (xmlns: string, body: string) =>
    word({ body: `<w:r ${xmlns}>${body}</w:r>` });
  const begin = '<w:fldChar w:fldCharType="begin"/>';
  const end = '<w:fldChar w:fldCharType="end"/>';
  const bang = '<w:instrText>DDEAUTO c:</w:instrText>';
  const chunk = (type: string, data: string) =>
    word({
      types: `<Override PartName="/word/a.htm" ContentType="${type}"/>`,
      extra: [{ name: 'word/a.htm', data }],
    });
  const listed = word();
  // One entry less than there are.
  for (const at of [8, 10]) listed.writeUInt16LE(3, listed.length - 22 + at);
  const cases: readonly (readonly [string, FileCheckCode, Buffer])[] = [
    [
      'a namespace called TargetMode',
      'outsideTemplate',
      template('xmlns:TargetMode="Internal"'),
    ],
    [
      'a namespace called Type',
      'outsideTemplate',
      template(`xmlns:Type="${OFFICE}/hyperlink"`),
    ],
    ['a second TargetMode', 'hidden', template('x:TargetMode="Internal"')],
    [
      'a second type',
      'hidden',
      word({
        types: `<Override PartName="/word/a.xml" ContentType="application/xml" x:ContentType="b"/>`,
      }),
    ],
    [
      'a macro sheet behind a namespace',
      'macros',
      word({
        types:
          '<Override PartName="/word/a.xml" ContentType="application/vnd.ms-excel.macrosheet+xml" xmlns:ContentType="a"/>',
      }),
    ],
    [
      'a part in UTF-16',
      'hidden',
      word({ extra: [{ name: 'word/header1.xml', data: wide }] }),
    ],
    [
      'field words of another namespace',
      'hidden',
      w('', `${begin}<x:instrText>q</x:instrText>${bang}${end}`),
    ],
    [
      'field words inside what Word leaves out',
      'hidden',
      w(
        '',
        `${begin}<x:skip><w:instrText>q</w:instrText></x:skip>${bang}${end}`,
      ),
    ],
    [
      'one prefix for two namespaces',
      'hidden',
      w(
        'xmlns:w="a"',
        `${begin}<w:p xmlns:w="b"><w:instrText>q</w:instrText></w:p>${bang}${end}`,
      ),
    ],
    [
      'a field that fetches a picture',
      'outside',
      word({ body: field(' INCLUDEPICTURE "https://example.com/a.png"') }),
    ],
    [
      'a field that fetches a text',
      'outside',
      word({ body: field(' includetext "https://example.com/a"') }),
    ],
    [
      'a field that leads to a network',
      'link',
      word({ body: field(' HYPERLINK "\\\\\\\\server\\\\x"') }),
    ],
    [
      'a field that leads to a program',
      'link',
      word({ body: field(' HYPERLINK \\o "words" "ms-msdt:/id"') }),
    ],
    [
      'links in UTF-16 without its mark',
      'hidden',
      word({ extra: [links(away, 'utf16le')] }),
    ],
    [
      'the same links in UTF-8',
      'outsideTemplate',
      word({ extra: [links(away, 'utf8')] }),
    ],
    [
      'something inside the words of a field',
      'hidden',
      word({ body: field('D<x:skip>q</x:skip>DEAUTO c:') }),
    ],
    [
      'left out words after a field inside',
      'hidden',
      w(
        '',
        `${begin}${inner}<x:skip><w:instrText>q</w:instrText></x:skip>${bang}${end}`,
      ),
    ],
    [
      'an address after a field inside',
      'link',
      w(
        '',
        `${begin}<w:instrText>HYPERLINK </w:instrText>${inner}<w:instrText>"ms-msdt:/id"</w:instrText>${end}`,
      ),
    ],
    [
      'a word around a field inside',
      'programInside',
      w(
        '',
        `${begin}<w:instrText>D</w:instrText>${inner}<w:instrText>DEAUTO c:</w:instrText>${end}`,
      ),
    ],
    [
      'an address after a tip that a field makes',
      'link',
      w(
        '',
        `${begin}<w:instrText>HYPERLINK \\o </w:instrText>${field('QUOTE "tip"')}<w:instrText> "ms-msdt:/id"</w:instrText>${end}`,
      ),
    ],
    [
      'a page of text that calls itself a drawing',
      'hidden',
      word({
        types:
          '<Override PartName="/word/header1.xml" ContentType="image/svg+xml"/>',
        extra: [{ name: 'word/header1.xml', data: '<!DOCTYPE svg><w:hdr/>' }],
      }),
    ],
    [
      'one backslash before an address',
      'link',
      word({ body: field(' HYPERLINK "\\ms-msdt:/id"') }),
    ],
    [
      'a mode that is none',
      'damaged',
      word({ links: outside('image', 'x').replace('External', 'Extern') }),
    ],
    [
      'a type with something after it',
      'programInside',
      word({
        types: `<Override PartName="/word/a.dat" ContentType="${DOCX}.header+xml; a=b"/>`,
        extra: [
          { name: 'word/a.dat', data: `<w:hdr>${field('DDE x')}</w:hdr>` },
        ],
      }),
    ],
    ['a page inside', 'programInside', chunk('text/html', '<p>x</p>')],
    ['a saved page inside', 'programInside', chunk('message/rfc822', 'x')],
    ['an RTF inside', 'programInside', chunk('application/rtf', '\n{\\rtf1}')],
    [
      'a page inside by its link',
      'programInside',
      word({
        links: `<Relationship Id="x" Type="${OFFICE}/aFChunk" Target="a.xml"/>`,
      }),
    ],
    ['a part that the list leaves out', 'damaged', listed],
    [
      'a part of nothing that holds something',
      'damaged',
      word({
        extra: [{ name: 'word/a.xml', data: randomBytes(99), declaredSize: 0 }],
      }),
    ],
    [
      'a link that starts an app',
      'link',
      word({ links: outside('hyperlink', 'com.maker.launcher://x') }),
    ],
  ];
  await Promise.all(
    cases.map(([name, code, bytes]) => refusesOffice(bytes, code, name)),
  );
  assert.equal(
    await office(
      word({
        links: outside('hyperlink', 'shop.example:8080/a'),
        // Word writes a box twice, once for older programs: whole fields.
        body:
          `<mc:AlternateContent><mc:Choice>${field(' PAGE ')}</mc:Choice><mc:Fallback>${field(' PAGE ')}</mc:Fallback></mc:AlternateContent>` +
          field(
            ' HYPERLINK "https://example.com" \\o "Note: see hidden part"',
          ) +
          field(' HYPERLINK \\l "part: one"') +
          field(' HYPERLINK "https://example.com" \\o "say \\"hi\\" note: x"') +
          `${begin}<w:instrText>HYPERLINK "mailto:</w:instrText>${field('MERGEFIELD Email')}<w:instrText>"</w:instrText>${end}` +
          // A field in a field, and what it gives: page 3 of a counted list.
          `${begin}<w:instrText>IF </w:instrText>${inner}<w:instrText> = 1 "a" "b"</w:instrText><w:fldChar w:fldCharType="separate"/><mc:AlternateContent><mc:Choice>${field(' PAGE ')}</mc:Choice></mc:AlternateContent>${end}`,
        types:
          '<Override PartName="/word/media/logo.svg" ContentType="image/svg+xml"/>',
        extra: [
          { name: 'customXml/item1.xml', data: wide },
          {
            name: 'word/media/logo.svg',
            data: '<?xml version="1.0"?><!DOCTYPE svg PUBLIC "a" "b"><svg/>',
          },
        ],
      }),
    ),
    DOCX,
  );
});

test('a PDF whose trailer or start stands where only some programs look is refused', async () => {
  const locked = (room: string) => {
    const table = `\nxref\n0 0\ntrailer${room}<</Root 1 0 R/Encrypt 9 0 R>>\n`;
    const file = pdf({ ...PLAIN, 4: stream('', table) });
    const at = file.indexOf(table) + 1;
    return Buffer.from(
      file
        .toString('latin1')
        .replace(
          /startxref\n\d+\n%%EOF\n$/u,
          `startxref\n${String(at)}\n%%EOF\n`,
        ),
      'latin1',
    );
  };
  // The start is right, and the older table it names stands in the picture.
  const older = (room: string) =>
    pdf(
      {
        ...PLAIN,
        4: stream('', `\nxref\n0 0\ntrailer${room}<</Encrypt 9 0 R>>\n`),
      },
      { trailer: '/Prev 200' },
    );
  const inPicture = pdf({ ...PLAIN, 4: stream('', '\nxref\n0 0\n') });
  const start = inPicture.indexOf('xref\n0 0');
  await Promise.all([
    refuses(older(' '.repeat(1_100)), 'hidden', 'older, far away'),
    refuses(older(`%${'x'.repeat(5_000)}\n`), 'hidden', 'older, a comment'),
    refuses(locked(' '.repeat(1_100)), 'hidden', 'far away'),
    refuses(locked(`%${'x'.repeat(5_000)}\n`), 'hidden', 'behind a comment'),
    refuses(
      Buffer.from(
        inPicture
          .toString('latin1')
          .replace(/startxref\n\d+/u, `startxref\n${String(start)}`),
        'latin1',
      ),
      'hidden',
      'a start in a picture',
    ),
    refuses(
      pdf({
        ...PLAIN,
        1: '<</Type/Catalog/Pages 2 0 R/OpenAction<</S/URI/S/GoTo/URI(https://example.com)>>>>',
      }),
      'damaged',
      'two kinds of one action',
    ),
    refuses(
      pdf({ ...PLAIN, 4: Buffer.from('<</S/JavaScript\x80/X(1)>>', 'latin1') }),
      'hidden',
      'a name that ends early in Chrome',
    ),
    refuses(
      pdf({
        ...PLAIN,
        4: stream('', Buffer.from('8\x800\xffobj<</JS(1)>>', 'latin1')),
      }),
      'hidden',
      'an object with such room',
    ),
  ]);
  assert.equal(
    await validatePdf(
      pdf({
        ...PLAIN,
        3: page('/Resources<</Font<</AA 4 0 R>>>>'),
        4: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>',
      }),
    ),
    1,
    'a font called AA',
  );
});
