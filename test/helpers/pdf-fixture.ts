// FILE-TYPES-1: builds PDFs object by object, in every way programs save them,
// so no binary file is committed and a test states what it hides.
import { deflateSync } from 'node:zlib';

export type PdfObjects = Readonly<Record<number, string | Buffer>>;

/** One page with nothing on it; 1 is the catalog, 3 the page. */
export const PLAIN: PdfObjects = {
  1: '<</Type/Catalog/Pages 2 0 R>>',
  2: '<</Type/Pages/Count 1/Kids[3 0 R]>>',
  3: '<</Type/Page/Parent 2 0 R/MediaBox[0 0 32 32]>>',
};

export const stream = (dict: string, data: string | Buffer, length?: string) =>
  Buffer.concat([
    Buffer.from(
      `<<${dict}/Length ${length ?? String(Buffer.byteLength(data))}>>\nstream\n`,
    ),
    Buffer.from(data as string),
    Buffer.from('\nendstream'),
  ]);

/** Several objects packed in one object stream. */
export function packed(objects: PdfObjects, dict = '/Type/ObjStm'): Buffer {
  let places = '';
  let body = '';
  for (const [number, object] of Object.entries(objects)) {
    places += `${number} ${String(body.length)} `;
    body += `${object.toString('latin1')} `;
  }
  return stream(
    `${dict}/N ${String(Object.keys(objects).length)}/First ${String(places.length)}/Filter/FlateDecode`,
    deflateSync(Buffer.from(places + body, 'latin1')),
  );
}

/** A file, or one more saved version after `base`, with a table of places. */
export function pdf(
  objects: PdfObjects,
  { base, trailer = '' }: { base?: Buffer; trailer?: string } = {},
): Buffer {
  const parts = [
    base ?? Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1'),
  ];
  let at = parts[0]!.length;
  const put = (bytes: Buffer) => {
    parts.push(bytes);
    at += bytes.length;
  };
  let table = '';
  for (const [number, object] of Object.entries(objects)) {
    table += `${number} 1\n${String(at).padStart(10, '0')} 00000 n \n`;
    put(Buffer.from(`${number} 0 obj\n`));
    put(Buffer.from(object as string));
    put(Buffer.from('\nendobj\n'));
  }
  const older = base
    ? `/Prev ${/startxref\s+(\d+)\s+%%EOF\s*$/u.exec(base.toString('latin1'))![1]!}`
    : '';
  const start = at;
  put(
    Buffer.from(
      `xref\n${table}trailer\n<</Size 99/Root 1 0 R${older}${trailer}>>\nstartxref\n${String(start)}\n%%EOF\n`,
    ),
  );
  return Buffer.concat(parts);
}

/** The same objects as programs save them since PDF 1.5: packed, and with a
 * stream in place of the table. */
export function modernPdf(objects: PdfObjects): Buffer {
  const head = Buffer.from('%PDF-1.7\n%\xe2\xe3\xcf\xd3\n', 'latin1');
  const pack = Buffer.concat([
    Buffer.from('90 0 obj\n'),
    packed(objects),
    Buffer.from('\nendobj\n'),
  ]);
  const start = head.length + pack.length;
  const numbers = [...Object.keys(objects).map(Number), 90, 91];
  const rows = Buffer.concat(
    numbers.map((number, index) => {
      const row = Buffer.alloc(7);
      row[0] = number < 90 ? 2 : 1;
      row.writeUInt32BE(
        number < 90 ? 90 : number === 90 ? head.length : start,
        1,
      );
      row.writeUInt16BE(number < 90 ? index : 0, 5);
      return row;
    }),
  );
  return Buffer.concat([
    head,
    pack,
    Buffer.from('91 0 obj\n'),
    stream(
      `/Type/XRef/Size 92/W[1 4 2]/Index[${numbers.map((n) => `${String(n)} 1`).join(' ')}]/Root 1 0 R/Filter/FlateDecode`,
      deflateSync(rows),
    ),
    Buffer.from(`\nendobj\nstartxref\n${String(start)}\n%%EOF\n`),
  ]);
}
