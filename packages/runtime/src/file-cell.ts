/**
 * FILL-FROM-FILE-2: what a spreadsheet proves about one of its values.
 *
 * The parser copies a cell exactly, but WHICH cell, and what its number counts,
 * is still the reader's claim. A number is certain only with positive proof:
 * one heading above it, one row it can come from, one way to read it, and no
 * other currency, unit or scale named for it anywhere. Everything else is a
 * note, in words, and a note means "Check this".
 */
import {
  currenciesNamed,
  numberReadings,
  numberStyle,
} from '@north-star/runtime/file-words';
import { plainNumber } from './file-quote.js';
import type { FillField } from './file-read.js';
import type { FileTable, FileTableCell, FileTableRow } from './file-table.mjs';

/** Where a value was read. */
export interface CellPlace {
  readonly table: FileTable;
  readonly row: number;
  readonly column: number;
}

const clip = (text: string) => {
  const line = text.replace(/\s+/gu, ' ').trim();
  return line.length > 30 ? `${line.slice(0, 29)}…` : line;
};
const textOf = (cell: FileTableCell | undefined) =>
  cell?.kind === 'text' ? cell.text : '';
const valued = (row: FileTableRow) =>
  row.cells.filter((cell) => cell.kind !== 'empty');
const isFigure = (cell: FileTableCell) =>
  cell.kind === 'text'
    ? numberReadings(cell.text) !== null
    : cell.kind !== 'empty';

/** What one table looks like, worked out once however many fields it fills. */
interface TableShape {
  /** Rows above the first figure: titles and headings. */
  readonly headings: readonly FileTableRow[];
  /** Every row from the first figure on. */
  readonly records: readonly FileTableRow[];
  /** The words of rows that hold one text only: a title, a note below. */
  readonly remarks: readonly string[];
  /** Names on the left, values beside them: rows are fields, not records. */
  readonly list: boolean;
  /** What a text of this table says, read once. */
  readonly hear: (text: string) => Heard;
}
interface Heard {
  readonly currencies: readonly string[];
  readonly scale: string | null;
}

const shapes = new WeakMap<FileTable, TableShape>();
function shapeOf(table: FileTable): TableShape {
  const known = shapes.get(table);
  if (known) return known;
  const rows = table.rows.filter((row) => valued(row).length > 0);
  const first = rows.findIndex((row) => row.cells.some(isFigure));
  const records = first < 0 ? rows : rows.slice(first);
  const columns = new Set(
    rows.flatMap((row) =>
      row.cells.flatMap((cell, index) => (cell.kind === 'empty' ? [] : index)),
    ),
  );
  const [left] = [...columns].sort((a, b) => a - b);
  const heard = new Map<string, Heard>();
  const shape: TableShape = {
    headings: first < 0 ? [] : rows.slice(0, first),
    records,
    remarks: rows.flatMap((row) => {
      const [only, ...more] = valued(row);
      return more.length === 0 ? textOf(only) || [] : [];
    }),
    list:
      columns.size === 2 &&
      records.length > 1 &&
      records.every((row) => row.cells[left!]?.kind === 'text'),
    hear: (text) => {
      const found = heard.get(text) ?? listen(text);
      heard.set(text, found);
      return found;
    },
  };
  shapes.set(table, shape);
  return shape;
}

const TOTAL =
  /^\s*(?:grand[\s-]|sub[\s-]?|zwischen)?(?:totals?|totale?n?|totaal|totaux|sum|sums|summe|summa|suma|gesamt\p{L}*)(?!\p{L})/iu;

/** Words that say the figures count in thousands or more. */
const SCALE =
  /(?<!\p{L})(?:thousands?|millions?|billions?|tausend|tsd|mio|mln|milliers?|duizend|(?:[tkm]|mm)\s?(?:€|\$|£|eur|usd|cad|gbp|chf))(?!\p{L})|[€$£]\s?(?:[km]|mm)(?!\p{L})|[([]\s*[km]\s*[)\]]|(?<![\d.,])['’‘`]?000(?:['’]?s)?(?![\d.,])|[x×*]\s?1[.,'’\s]?000(?!\d)/iu;

const UNITS = new Set(
  (
    'mg g kg kilo kilogram lb pound oz ounce st stone cwt t ton tonne mm cm m km inch ft foot feet yd yard ' +
    'mile mi sqm m2 sqft ft2 m3 ft3 ml cl l litre liter gal gallon qt pt min minute h hr hour day week month ' +
    'year pc pcs piece ea each box boxe pack dozen pair pallet unit'
  ).split(' '),
);
/** Single letters and "min" are units only alone or in brackets. */
const LOOSE = /^(?:[gtmlh]|st|min|pt|mi)$/u;
const unitWord = (word: string) =>
  word
    .toLowerCase()
    .replace(/²/gu, '2')
    .replace(/³/gu, '3')
    .replace(/\.$/u, '')
    .replace(/(?<=..)s$/u, '');
const isUnit = (text: string) => UNITS.has(unitWord(text.trim()));
const words = (text: string) => text.match(/[\p{L}²³]+\d?/gu) ?? [];

/** A unit written in a text, other than the field's own or a word of its label. */
function otherUnits(field: FillField, text: string): string[] {
  const own = new Set(
    [...words(field.label), ...words(field.unit ?? '')].map(unitWord),
  );
  return words(text.slice(0, 200)).filter(
    (word) =>
      isUnit(word) && !LOOSE.test(unitWord(word)) && !own.has(unitWord(word)),
  );
}

const says = (what: string, field: string | null) =>
  field
    ? `the file says ${clip(what)}, this field is in ${field}`
    : `the file says ${clip(what)}`;

const currencyNotes = (field: FillField, named: readonly string[]) =>
  named
    .filter((currency) => currency !== field.currency)
    .map((currency) => says(currency, field.currency));

const listen = (text: string): Heard => ({
  currencies: currenciesNamed(text),
  scale: SCALE.exec(text.slice(0, 2000))?.[0] ?? null,
});
const scaleNotes = ({ scale }: Heard) =>
  scale ? [`the file counts in ${clip(scale)}`] : [];

/** The currency, unit and scale words quoted beside a number read by eye. */
export function quoteNotes(field: FillField, quote: string): string[] {
  const heard = listen(quote);
  return [
    ...new Set([
      ...currencyNotes(field, heard.currencies),
      ...scaleNotes(heard),
      ...(field.unit
        ? otherUnits(field, quote).map((unit) => says(unit, field.unit))
        : []),
    ]),
  ].slice(0, 4);
}

/**
 * What a heading or a number format adds in its own words: "(lb)", "/ hour",
 * ", incl. tax". Anything but the field's own currency or unit is a difference.
 */
function qualifierNotes(
  field: FillField,
  qualifiers: readonly string[],
  hear: TableShape['hear'],
): string[] {
  return qualifiers.flatMap((raw) => {
    const text = raw.trim();
    if (
      !/[\p{L}\d%]/u.test(text) ||
      hear(text).currencies.length > 0 ||
      hear(text).scale !== null ||
      (field.unit !== null && unitWord(text) === unitWord(field.unit))
    )
      return [];
    return [says(text, field.unit)];
  });
}
const headingQualifiers = (heading: string) =>
  [
    ...heading
      .slice(0, 200)
      .matchAll(
        /[([{]([^)\]}]*)[)\]}]|(?:[,/]|\s(?:in|per)\s)([^()[\]{}]+)$/giu,
      ),
  ].map((match) => match[1] ?? match[2] ?? '');

const CURRENCY_HEADING =
  /(?<!\p{L})(?:currency|ccy|curr?|währung|devise|moneda|valuta|munt|waluta)(?!\p{L})/iu;

const rowName = ({ table, row }: Pick<CellPlace, 'table' | 'row'>) => {
  const found = table.rows.find((one) => one.row === row);
  const label = clip(
    found?.cells.map(textOf).find((text) => text.trim()) ?? '',
  );
  return `row ${String(row)}${label ? ` (${label})` : ''}`;
};

/** A row that adds others up is not one of them, whatever the value's kind. */
export function totalNotes(place: CellPlace): string[] {
  const row = place.table.rows.find((one) => one.row === place.row);
  return row?.cells.some((cell) => TOTAL.test(textOf(cell).slice(0, 60)))
    ? [`row ${String(place.row)} is a total`]
    : [];
}

/**
 * Why a number of this cell is not certain. Empty is the proof: one heading,
 * one row, nothing hidden, and no other currency, unit or scale named.
 */
export function numberNotes(
  field: FillField,
  fileName: string,
  place: CellPlace,
): string[] {
  const { table, column } = place;
  const shape = shapeOf(table);
  const at = column - 1;
  const row = table.rows.find((one) => one.row === place.row)!;
  const cell = row.cells[at];
  const format = cell?.kind === 'number' ? (cell.format ?? '') : '';
  const headings = shape.headings
    .map((one) => textOf(one.cells[at]))
    .filter((text) => text.trim());
  // Names beside the value: another column's text in its own row.
  const beside = row.cells
    .filter((_, index) => index !== at)
    .map(textOf)
    .filter((text) => text.trim());
  // Everything that can speak about this number, its whole column included.
  const spoken = [
    ...new Set([
      format,
      ...headings,
      ...table.rows.map((one) => textOf(one.cells[at])),
      ...beside,
      ...shape.remarks,
      table.sheet,
      fileName.replace(/\.[^.]*$/u, ''),
    ]),
  ].map(shape.hear);
  const labels = shape.list ? [...headings, ...beside] : headings;
  const unstated = shape.headings.some((one) =>
    one.cells.some(
      (heading, index) =>
        index !== at &&
        CURRENCY_HEADING.test(textOf(heading).slice(0, 60)) &&
        shape.hear(textOf(row.cells[index])).currencies.length === 0,
    ),
  );
  return [
    ...new Set([
      ...spoken.flatMap((heard) => currencyNotes(field, heard.currencies)),
      ...(unstated ? ['its currency is not stated'] : []),
      ...spoken.flatMap(scaleNotes),
      ...qualifierNotes(field, format.split(' '), shape.hear),
      ...labels.flatMap((text) => [
        ...qualifierNotes(field, headingQualifiers(text), shape.hear),
        ...otherUnits(field, text).map((unit) => says(unit, field.unit)),
      ]),
      ...[...headings, ...beside]
        .filter(
          (text) =>
            isUnit(text) &&
            unitWord(text.trim()) !== unitWord(field.unit ?? ''),
        )
        .map((unit) => says(unit, field.unit)),
      ...shape.remarks.flatMap((text) =>
        otherUnits(field, text).map((unit) => says(unit, field.unit)),
      ),
      ...totalNotes(place),
      ...(shape.records.length > 1
        ? [
            `${rowName(place)}, one of ${String(shape.records.length)} rows with values`,
          ]
        : []),
      ...(headings.length === 0 ? ['no heading says what it is'] : []),
      ...(shape.headings.filter((one) => valued(one).length > 1).length > 1
        ? ['more than one row looks like a heading']
        : []),
      ...(table.skippedRows.length + table.skippedColumns.length > 0
        ? ['hidden rows or columns were not read']
        : []),
    ]),
  ].slice(0, 6);
}

/**
 * Both readings of a number whose own column does not prove how it is written
 * ("1.200"), or null when it can be read one way only. The values of a list of
 * names and values are different things: none proves another.
 */
export function openReadings(
  format: 'csv' | 'xlsx',
  place: CellPlace,
): readonly string[] | null {
  const cells = place.table.rows.map((row) => row.cells[place.column - 1]);
  const cell = place.table.rows.find((row) => row.row === place.row)?.cells[
    place.column - 1
  ];
  // An Excel number is stored, not written: it has one reading.
  if (cell?.kind === 'number' ? format !== 'csv' : cell?.kind !== 'text')
    return null;
  const written = writtenAs(cell);
  if (!/^[-+]?[\d.,]+$/u.test(written)) return null;
  const read = numberReadings(written);
  if (read === null || read.dot === null || read.comma === null) return null;
  const both = [plainNumber(read.dot), plainNumber(read.comma)];
  if (both[0] === both[1]) return null;
  const style =
    cell?.kind === 'number' ? (cell.written ? 'comma' : 'dot') : null;
  return !shapeOf(place.table).list &&
    style !== null &&
    numberStyle(cells.map(writtenAs)) === style
    ? null
    : both;
}

/** A cell's characters as the file has them. */
export const writtenAs = (cell: FileTableCell | undefined): string =>
  cell?.kind === 'number' ? (cell.written ?? cell.text) : textOf(cell).trim();

/**
 * One form is about one thing, so its values come from one row. Per place, the
 * note for a value from another row than most of the others, or, when no row
 * holds more of them than another, for each. A column of values beside their
 * names is one thing on many rows.
 */
export function otherRowNotes(
  places: readonly CellPlace[],
): readonly string[][] {
  const same = (a: CellPlace, b: CellPlace) =>
    a.table === b.table && a.row === b.row;
  const counts = places.map((a) => places.filter((b) => same(a, b)).length);
  const most = Math.max(0, ...counts);
  const main = places.find((_, index) => counts[index] === most);
  const tied = places.some(
    (place, index) => counts[index] === most && !same(place, main!),
  );
  return places.map((place) => {
    if (!tied && same(place, main!)) return [];
    const own = places.filter((other) => other.table === place.table);
    const rows = own.some((other) => other.row !== place.row);
    const columns = own.some((other) => other.column !== place.column);
    // Values of one column only, on several rows: a list of names and values.
    if (rows && !columns) return [];
    const elsewhere = own.length < places.length;
    if (!rows && !(elsewhere && shapeOf(place.table).records.length > 1))
      return [];
    const other = tied ? places.find((one) => !same(one, place))! : main!;
    return [
      `${rowName(place)}, other fields came from ${rowName(other)}${other.table === place.table ? '' : ` of ${clip(other.table.sheet)}`}`,
    ];
  });
}
