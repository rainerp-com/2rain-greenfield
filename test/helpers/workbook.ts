/** EXCEL-IN-1: a workbook as a spreadsheet writes it, for tests: formats,
 * formulas with and without a kept value, errors, yes or no, merged cells. */
import { storedZip } from '../fixtures/ai-import/writers.js';

export type Cell =
  | null
  | string
  | { readonly n: string; readonly format?: string }
  | {
      readonly f: string;
      /** The value the file keeps; none: it was never worked out. */
      readonly v?: string;
      readonly text?: true;
      readonly format?: string;
    }
  | { readonly b: boolean }
  | { readonly e: string };
export interface Sheet {
  readonly name: string;
  readonly rows: readonly (readonly Cell[])[];
  readonly merges?: readonly string[];
}

const xml = (text: string) =>
  text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
const letters = (index: number): string =>
  (index >= 26 ? letters(Math.floor(index / 26) - 1) : '') +
  String.fromCharCode(65 + (index % 26));
const MAIN = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const OFFICE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const RELS = 'http://schemas.openxmlformats.org/package/2006/relationships';

export function workbook(sheets: readonly Sheet[]): Buffer {
  const formats: string[] = [];
  const styleOf = (format: string | undefined) => {
    if (format === undefined) return '';
    if (!formats.includes(format)) formats.push(format);
    return ` s="${String(formats.indexOf(format) + 1)}"`;
  };
  const cellOf = (cell: Cell, at: string): string => {
    if (cell === null) return '';
    if (typeof cell === 'string')
      return `<c r="${at}" t="inlineStr"><is><t xml:space="preserve">${xml(cell)}</t></is></c>`;
    if ('n' in cell)
      return `<c r="${at}"${styleOf(cell.format)}><v>${cell.n}</v></c>`;
    if ('b' in cell)
      return `<c r="${at}" t="b"><v>${cell.b ? '1' : '0'}</v></c>`;
    if ('e' in cell) return `<c r="${at}" t="e"><v>${xml(cell.e)}</v></c>`;
    return `<c r="${at}"${styleOf(cell.format)}${cell.text ? ' t="str"' : ''}><f>${xml(cell.f)}</f>${cell.v === undefined ? '' : `<v>${xml(cell.v)}</v>`}</c>`;
  };
  const bodies = sheets.map(
    ({ rows, merges = [] }) =>
      `<worksheet xmlns="${MAIN}"><sheetData>${rows
        .map(
          (cells, row) =>
            `<row r="${String(row + 1)}">${cells.map((cell, column) => cellOf(cell, letters(column) + String(row + 1))).join('')}</row>`,
        )
        .join(
          '',
        )}</sheetData>${merges.length ? `<mergeCells>${merges.map((ref) => `<mergeCell ref="${ref}"/>`).join('')}</mergeCells>` : ''}</worksheet>`,
  );
  const parts: [string, string][] = [
    [
      '[Content_Types].xml',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>',
    ],
    [
      '_rels/.rels',
      `<Relationships xmlns="${RELS}"><Relationship Id="r1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ],
    [
      'xl/workbook.xml',
      `<workbook xmlns="${MAIN}" xmlns:r="${OFFICE}"><sheets>${sheets.map(({ name }, at) => `<sheet name="${xml(name)}" sheetId="${String(at + 1)}" r:id="s${String(at + 1)}"/>`).join('')}</sheets></workbook>`,
    ],
    [
      'xl/_rels/workbook.xml.rels',
      `<Relationships xmlns="${RELS}">${sheets.map((_, at) => `<Relationship Id="s${String(at + 1)}" Type="${OFFICE}/worksheet" Target="worksheets/sheet${String(at + 1)}.xml"/>`).join('')}<Relationship Id="st" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
    ],
    [
      'xl/styles.xml',
      `<styleSheet xmlns="${MAIN}"><numFmts count="${String(formats.length)}">${formats.map((code, at) => `<numFmt numFmtId="${String(200 + at)}" formatCode="${xml(code)}"/>`).join('')}</numFmts><cellXfs count="${String(formats.length + 1)}"><xf numFmtId="0"/>${formats.map((_, at) => `<xf numFmtId="${String(200 + at)}"/>`).join('')}</cellXfs></styleSheet>`,
    ],
    ...bodies.map((body, at): [string, string] => [
      `xl/worksheets/sheet${String(at + 1)}.xml`,
      body,
    ]),
  ];
  return storedZip(parts.map(([name, text]) => [name, Buffer.from(text)]));
}
