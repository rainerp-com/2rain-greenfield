/**
 * YEAR-SLIPS-1: what a paper is held against before it is kept is what the
 * renderer takes. A share that lets through what cannot be drawn makes a paper
 * that nobody can ever open.
 */
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import test from 'node:test';

import { renderDocumentPdf } from '../../packages/postgres-provider/src/document-pdf.js';
import {
  linesOf,
  rowPaperShare,
  WHOLE_FILE,
} from '../../packages/postgres-provider/src/row-paper-share.js';

type Paper = NonNullable<
  Parameters<typeof renderDocumentPdf>[0]['papers']
>[number];
const paper = (
  lines: number,
  columns: number,
  cell: string,
  more: Partial<Paper> = {},
): Paper => ({
  name: 'Example company',
  paper: 'LETTER',
  ink: '#111111',
  accent: '#113355',
  pageNumbers: true,
  blocks: [
    { kind: 'heading', text: 'Paid in the year' },
    { kind: 'text', text: 'Name: Somebody' },
    {
      kind: 'table',
      title: 'By bill',
      columns: Array.from({ length: columns }, (_, i) => `Column ${String(i)}`),
      rows: Array.from({ length: lines }, () =>
        Array.from({ length: columns }, () => cell),
      ),
    },
    { kind: 'text', text: 'Made on Dec 30, 2026, 11:00 a.m.' },
  ],
  ...more,
});
const draw = (papers: readonly Paper[]) =>
  renderDocumentPdf(
    {
      name: 'Example company',
      identity: null,
      paper: papers[0]!.paper,
      ink: '#111111',
      accent: '#113355',
      logoDataUri: null,
      pageNumbers: false,
      blocks: [],
      papers,
    },
    AbortSignal.timeout(30_000),
  );

test('a paper that passes opens, and as many together as their shares allow', async () => {
  const words = 'The quick brown fox jumps over the lazy dog, twice a day. ';
  for (const [name, one] of [
    ['many short lines', paper(730, 2, 'BILL-1234')],
    ['many columns', paper(600, 6, 'BILL-1234')],
    ['on A4', paper(700, 3, '1234.50 CAD', { paper: 'A4' })],
    ['120 lines each', paper(120, 2, 'BILL-1234')],
    ['the most papers', paper(12, 3, 'BILL-1234')],
    ['long texts', paper(10, 2, words.repeat(16))],
    ['signs that stand close', paper(60, 3, 'AV'.repeat(40))],
    ['a word wider than its place', paper(1, 1, 'W'.repeat(1_000))],
    ['many small words', paper(12, 3, 'a '.repeat(500))],
  ] as const) {
    const share = rowPaperShare(one);
    assert.ok(share !== null, `${name}: refused`);
    const together = Math.min(25, Math.floor(WHOLE_FILE / share));
    const bytes = await draw(Array.from({ length: together }, () => one));
    assert.ok(bytes.length > 0, name);
  }
});

test('what the renderer refuses is refused before', async () => {
  for (const [name, one] of [
    ['more than twenty pages', paper(800, 2, 'BILL-1234')],
    ['one row longer than a page', paper(1, 9, 'abcdefgh '.repeat(100))],
  ] as const) {
    assert.equal(rowPaperShare(one), null, `${name}: let through`);
    await assert.rejects(draw([one]), { status: 422 }, name);
  }
});

const PDFDocument = createRequire(
  resolve('packages/postgres-provider/package.json'),
)('pdfkit') as new (options: object) => {
  font(name: string): { fontSize(size: number): void };
  heightOfString(text: string, options: object): number;
};
const pdf = new PDFDocument({ autoFirstPage: false });
const drawnLines = (
  text: string,
  size: number,
  width: number,
  font = 'Helvetica',
) => {
  pdf.font(font).fontSize(size);
  const line = (font === 'Helvetica' ? 1.156 : 1.19) * size;
  return Math.round(pdf.heightOfString(text, { width }) / line);
};

test('amounts written with no-break spaces: counted as drawn, and too long is refused', async () => {
  // As a layout in French (Canada) writes them.
  const french = new Intl.NumberFormat('fr-CA', { minimumFractionDigits: 2 });
  const amount = french.format(1_234_567.5).replaceAll('\u202f', '\u00a0');
  assert.equal(amount, '1\u00a0234\u00a0567,50');
  const cell = `${amount} CAD; ${amount} USD`;
  const drawn = drawnLines(cell, 10, 80);
  assert.equal(drawn, 4);
  const counted = linesOf(cell, 10, 80).lines;
  assert.ok(counted >= drawn, `${String(counted)} for ${String(drawn)}`);
  // Six columns on Letter are 80 points wide.
  const year = paper(300, 6, 'fuel');
  const long: Paper = {
    ...year,
    blocks: year.blocks.map((block) =>
      block.kind === 'table'
        ? {
            ...block,
            rows: block.rows.map((row) => [...row.slice(0, 4), cell, cell]),
          }
        : block,
    ),
  };
  assert.equal(rowPaperShare(long), null);
  await assert.rejects(draw([long]), { status: 422 });
});

test('no line is counted too few', () => {
  // The same texts at each run.
  let seed = 7;
  const next = (n: number) =>
    (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) % n;
  const parts = [
    'rrrrt',
    'Bill',
    '1,234.50',
    'CAD;',
    '(',
    ')',
    '“quoted”',
    '«',
    '»',
    '!',
    '- ',
    'half-way-there',
    'a/b/c/d/e/f/g/h/i/j',
    'Éléphant',
    'Ærø',
    '€',
    'WWWWWWWWWWWWWWWWWWWWWWWWWWWWWWWW',
    'northstar.example',
    '\n',
    '%',
    '10',
    '\u00a0',
    '1\u00a0234\u00a0567,50',
    '555\u00a00100\u00a0',
    '—',
    'fuel',
  ];
  for (let i = 0; i < 4_000; i++) {
    const text = Array.from(
      { length: 1 + next(40) },
      () => parts[next(parts.length)]! + (next(5) ? ' ' : ''),
    ).join('');
    const size = [9, 10, 11, 20][next(4)]!;
    const width = 50 + next(480);
    for (const font of ['Helvetica', 'Helvetica-Bold']) {
      const drawn = drawnLines(text, size, width, font);
      const counted = linesOf(text, size, width).lines;
      assert.ok(
        counted >= drawn,
        `${JSON.stringify(text)} at ${String(size)} in ${String(width)}: ${String(counted)} for ${String(drawn)}`,
      );
    }
  }
});
