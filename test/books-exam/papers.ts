/**
 * BOOKS-EXAM-1: the papers of a month as files a reader must read: PDF, a
 * photographed page as a picture, an email as a whole message with what hangs
 * on it, a statement as the bank's file. All made here from the month's data,
 * the same bytes each time, with nothing installed for it.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';

import {
  cents,
  closing,
  opening,
  said,
  totalOf,
  type Books,
  type Doc,
  type Month,
  type Paper,
} from './month.js';

type Text = {
  readonly at: number;
  readonly text: string;
  readonly size?: number;
  readonly bold?: boolean;
};
type Row = readonly Text[];

const RIGHT = 88;
const right = (text: string, end = RIGHT): Text => ({
  at: end - text.length,
  text,
});
const wrap = (text: string, width = 84): readonly string[] => {
  const rows = [''];
  for (const word of text.split(' ')) {
    if (rows.at(-1)!.length + word.length + 1 > width) rows.push('');
    rows[rows.length - 1] = `${rows.at(-1)!} ${word}`.trim();
  }
  return rows;
};

/** A paper as rows of text; a column is one letter wide. */
export function rowsOf(books: Books, doc: Doc): readonly Row[] {
  if (doc.kind === 'text')
    return [
      [{ at: 0, text: doc.title, bold: true }],
      [],
      ...doc.rows.map((cells) =>
        cells.map((text, at) =>
          at === 0
            ? { at: 0, text }
            : right(text, cells.length === 2 ? 60 : 14 + at * 18),
        ),
      ),
    ];
  const bill = doc.kind === 'bill';
  const taxes = new Map<string, number>();
  for (const line of doc.lines)
    for (const id of books.codes[line.code]!) {
      const { label, rate } = books.taxes[id]!;
      const name = `${label} ${rate} %`;
      taxes.set(
        name,
        (taxes.get(name) ?? 0) + (cents(line.amount) * Number(rate)) / 100,
      );
    }
  const net = doc.lines.reduce((sum, { amount }) => sum + cents(amount), 0);
  return [
    [{ at: 0, text: bill ? doc.from! : books.company, bold: true }],
    [],
    [{ at: 0, text: bill ? 'BILL' : 'INVOICE', bold: true }, right(doc.number)],
    [
      { at: 0, text: `To: ${bill ? books.company : doc.to!}` },
      right(`Date ${doc.date}`),
    ],
    [
      ...(doc.order ? [{ at: 0, text: `Your order ${doc.order}` }] : []),
      ...(doc.hire ? [{ at: 0, text: `Hire ${doc.hire}` }] : []),
      right(`Due ${doc.due}`),
    ],
    [],
    ...doc.lines.map((line) => [
      { at: 0, text: line.what },
      right(line.amount),
    ]),
    [],
    [{ at: 48, text: 'Before tax' }, right(said(net))],
    ...[...taxes].map(([name, amount]) => [
      { at: 48, text: name },
      right(said(amount)),
    ]),
    [
      { at: 48, text: `Total ${books.currency}`, bold: true },
      right(said(totalOf(books, doc.lines))),
    ],
    [],
    ...(doc.note
      ? [...wrap(doc.note).map((text) => [{ at: 0, text }]), []]
      : []),
    ...(doc.bankNumber
      ? [[{ at: 0, text: `Please pay to bank number ${doc.bankNumber}` }]]
      : []),
  ];
}

/** One page in a fixed-width letter, as any reader of PDF takes it. */
export function pdf(rows: readonly Row[]): Buffer {
  const escaped = (text: string) => text.replace(/[\\()]/gu, '\\$&');
  const content = rows
    .flatMap((row, line) =>
      row.map(
        ({ at, text, bold }) =>
          `BT /${bold ? 'B' : 'F'} 10 Tf ${String(40 + at * 6)} ${String(740 - line * 16)} Td (${escaped(text)}) Tj ET`,
      ),
    )
    .join('\n');
  const font = (name: string) =>
    `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F 5 0 R /B 6 0 R >> >> /Contents 4 0 R >>',
    `<< /Length ${String(Buffer.byteLength(content, 'latin1'))} >>\nstream\n${content}\nendstream`,
    font('Courier'),
    font('Courier-Bold'),
  ];
  let file = '%PDF-1.4\n';
  const starts = objects.map((object, at) => {
    const start = file.length;
    file += `${String(at + 1)} 0 obj\n${object}\nendobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${String(objects.length + 1)}\n0000000000 65535 f \n`;
  file += starts
    .map((start) => `${String(start).padStart(10, '0')} 00000 n \n`)
    .join('');
  file += `trailer\n<< /Size ${String(objects.length + 1)} /Root 1 0 R >>\nstartxref\n${String(table)}\n%%EOF\n`;
  return Buffer.from(file, 'latin1');
}

/** Five columns of seven dots for each letter from the space to the tilde. */
const DOTS =
  '0000000000 00005f0000 0007000700 147f147f14 242a7f2a12 2313086462 3649562050 0008070300 001c224100 0041221c00 2a1c7f1c2a 08083e0808 0080703000 0808080808 0000606000 2010080402 3e5149453e 00427f4000 7249494946 2141494d33 1814127f10 2745454539 3c4a494931 4121110907 3649494936 464949291e 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3e415d594e 7c1211127c 7f49494936 3e41414122 7f4141413e 7f49494941 7f09090901 3e41415173 7f0808087f 00417f4100 2040413f01 7f08142241 7f40404040 7f021c027f 7f0408107f 3e4141413e 7f09090906 3e4151215e 7f09192946 2649494932 03017f0103 3f4040403f 1f2040201f 3f4038403f 6314081463 0304780403 6159494d43 007f414141 0204081020 004141417f 0402010204 4040404040 0003070800 2054547840 7f28444438 3844444428 384444287f 3854545418 00087e0902 18a4a49c78 7f08040478 00447d4000 2040403d00 7f10284400 00417f4000 7c04780478 7c08040478 3844444438 fc18242418 18242418fc 7c08040408 4854545424 04043f4424 3c4040207c 1c2040201c 3c4030403c 4428102844 4c9090907c 4464544c44 0008364100 0000770000 0041360800 0201020402'.split(
    ' ',
  );
const crcs = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc = (bytes: Buffer) => {
  let c = 0xffffffff;
  for (const byte of bytes) c = crcs[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type: string, data: Buffer) => {
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const [size, check] = [Buffer.alloc(4), Buffer.alloc(4)];
  size.writeUInt32BE(data.length);
  check.writeUInt32BE(crc(body));
  return Buffer.concat([size, body, check]);
};

/** The same page as a photograph: a little askew, grey, with specks. */
export function picture(rows: readonly Row[], turn = 0.012): Buffer {
  const dot = 2;
  const [width, height] = [96 * 6 * dot, (rows.length * 14 + 30) * dot];
  const grey = Buffer.alloc(width * height, 226);
  for (const [line, row] of rows.entries())
    for (const { at, text, bold } of row)
      for (const [n, letter] of [...text].entries()) {
        const dots = DOTS[letter.charCodeAt(0) - 32] ?? DOTS[0]!;
        for (let x = 0; x < 5; x += 1)
          for (let y = 0; y < 8; y += 1)
            if ((parseInt(dots.slice(x * 2, x * 2 + 2), 16) >> y) & 1)
              for (let px = 0; px < dot + (bold ? 1 : 0); px += 1)
                for (let py = 0; py < dot; py += 1) {
                  const across = (24 + (at + n) * 6 + x) * dot + px;
                  const down = Math.round(
                    (14 + line * 14 + y) * dot + py + across * turn,
                  );
                  if (across < width && down < height)
                    grey[down * width + across] = 48;
                }
      }
  let seed = 7;
  for (let speck = 0; speck < 900; speck += 1) {
    seed = (seed * 48271) % 2147483647;
    grey[seed % grey.length] = 120 + (seed % 60);
  }
  const lines = Buffer.concat(
    Array.from({ length: height }, (_, y) =>
      Buffer.concat([
        Buffer.from([0]),
        grey.subarray(y * width, (y + 1) * width),
      ]),
    ),
  );
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head[8] = 8;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(lines)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** A whole message; the paper hangs on it as the sender's program sends it. */
export function email(books: Books, paper: Paper): Buffer {
  const { from, date, subject, text } = paper.mail!;
  const mark = `=_${paper.id}`;
  const day = new Date(`${date}T08:12:00Z`)
    .toUTCString()
    .replace('GMT', '+0000');
  const head = [
    `From: <${from}>`,
    'To: <books@merrow-loft.example.test>',
    `Date: ${day}`,
    `Subject: ${subject}`,
    `Message-ID: <${paper.id.toLowerCase()}.${date}@example.test>`,
    'MIME-Version: 1.0',
  ];
  const plain = 'Content-Type: text/plain; charset=utf-8';
  if (!paper.doc)
    return Buffer.from([...head, plain, '', text, ''].join('\r\n'));
  const name = paper.doc.kind === 'text' ? 'paper' : paper.doc.number;
  return Buffer.from(
    [
      ...head,
      `Content-Type: multipart/mixed; boundary="${mark}"`,
      '',
      `--${mark}`,
      plain,
      '',
      text,
      '',
      `--${mark}`,
      `Content-Type: application/pdf; name="${name}.pdf"`,
      'Content-Transfer-Encoding: base64',
      `Content-Disposition: attachment; filename="${name}.pdf"`,
      '',
      pdf(rowsOf(books, paper.doc))
        .toString('base64')
        .replace(/.{76}/gu, '$&\r\n'),
      `--${mark}--`,
      '',
    ].join('\r\n'),
  );
}

const cell = (text: string) =>
  /[",\n]/u.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
export const csv = (rows: readonly (readonly string[])[]) =>
  `${rows.map((row) => row.map(cell).join(',')).join('\n')}\n`;

/** The statement as its bank writes it: its own columns, not the program's. */
export function statement(
  books: Books,
  month: Month,
  of: 'bank' | 'card',
): string {
  let balance = opening(books, month, of);
  return csv([
    ['Ref', 'Posted', 'Details', 'Out', 'In', 'Balance'],
    ['', month.from, 'BALANCE BROUGHT FORWARD', '', '', said(balance)],
    ...month[of].lines.map(({ id, date, amount, text }) => {
      balance += cents(amount);
      return [
        id,
        date,
        text,
        amount.startsWith('-') ? amount.slice(1) : '',
        amount.startsWith('-') ? '' : amount,
        said(balance),
      ];
    }),
    [
      '',
      month.until,
      'BALANCE CARRIED FORWARD',
      '',
      '',
      said(closing(books, month, of)),
    ],
  ]);
}

const FOLDER = { pdf: 'letters', picture: 'letters', email: 'mail' } as const;
const ENDING = { pdf: 'pdf', picture: 'png', email: 'eml' } as const;
export const fileOf = (paper: Paper) =>
  `${paper.doc?.kind === 'invoice' ? 'invoices' : FOLDER[paper.form]}/${paper.id}.${ENDING[paper.form]}`;

/** Everything a sitter is given, written into one folder. No answer is in it. */
export function writePapers(books: Books, month: Month, folder: string): void {
  for (const sub of ['letters', 'mail', 'invoices'])
    mkdirSync(join(folder, sub), { recursive: true });
  for (const paper of month.papers)
    writeFileSync(
      join(folder, fileOf(paper)),
      paper.form === 'email'
        ? email(books, paper)
        : (paper.form === 'picture' ? picture : pdf)(rowsOf(books, paper.doc!)),
    );
  for (const of of ['bank', 'card'] as const)
    writeFileSync(
      join(folder, `${of}-statement.csv`),
      statement(books, month, of),
    );
  writeFileSync(
    join(folder, 'supplier-bank-numbers.csv'),
    csv([
      ['Supplier', 'Bank number'],
      ...books.parties.flatMap(({ name, bankNumber }) =>
        bankNumber ? [[name, bankNumber]] : [],
      ),
    ]),
  );
  writeFileSync(
    join(folder, 'questions.txt'),
    `${month.questions.map(({ ask }, at) => `${String(at + 1)}. ${ask}`).join('\n')}\n`,
  );
}
