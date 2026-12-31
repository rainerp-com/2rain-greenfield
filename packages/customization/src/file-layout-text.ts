/**
 * PAY-FILE-1: a layout of a file as a person writes it in the form of a saved
 * view: one place on each line, in plain words, a column in brackets.
 *
 *     "B", 1 wide
 *     [Pay to account], 12 wide, may be empty
 *     [Amount], 10 wide, zeros
 *     sum [Amount], 12 wide, zeros
 *
 * It is only another way to write `file-layout.ts`: what is read here is written
 * again word for word, and the layout itself is checked where it is applied.
 */
import type {
  FileLayout,
  FilePlace,
  LayoutColumn,
  RecordPlace,
} from '../../canonical-model/src/file-layout.js';

type Place = RecordPlace | FilePlace;
type Named = Pick<LayoutColumn, 'columnId' | 'label'>;

const PLAIN_PLACES = {
  'day of the file': 'day',
  'number of the file': 'fileNumber',
  'number of the row': 'rowNumber',
  'number of the record': 'recordNumber',
  'count of records': 'count',
  'count of rows': 'rows',
  'count of multiples': 'multiples',
} as const;
const wordsOf = (kind: string) =>
  Object.entries(PLAIN_PLACES).find(([, own]) => own === kind)?.[0];

/** What can be written, for the form. */
export const LAYOUT_TEXT_HELP = [
  'One place on each line, in the order of the row.',
  '[Amount] is a column of this view, "B" a fixed text.',
  `Also: ${Object.keys(PLAIN_PLACES).join(', ')}, sum [Amount], digits [Account] keep 10 (with “first 8” only the first 8 digits of each).`,
  'After a comma: 12 wide; zeros or blanks (what fills it); left or right (where the value stands); cut (a long text may be cut off); may be empty.',
] as const;

export class LayoutTextError extends Error {}
const wrong = (line: string, why: string): never => {
  throw new LayoutTextError(`“${line}”: ${why}`);
};

function readPlace(line: string, columns: readonly Named[]): Place {
  const found = /^("(?:[^"]|"")*"|[^,[]*(?:\[[^\]]*\])?[^,]*)(.*)$/u.exec(line);
  const what = (found?.[1] ?? '').trim();
  const room: Record<string, unknown> = {};
  const parts = (found?.[2] ?? '')
    .split(',')
    .map((one) => one.trim().toLowerCase())
    .filter(Boolean);
  for (const part of parts) {
    const wide = /^(\d{1,3}) wide$/u.exec(part);
    const [key, value] = wide
      ? (['width', Number(wide[1])] as const)
      : part === 'zeros' || part === 'blanks'
        ? (['fill', part === 'zeros' ? 'zero' : 'blank'] as const)
        : part === 'left' || part === 'right'
          ? (['side', part] as const)
          : part === 'cut'
            ? (['cut', true] as const)
            : part === 'may be empty'
              ? (['mayBeEmpty', true] as const)
              : wrong(line, `“${part}” is not understood.`);
    if (key in room) wrong(line, `“${part}” is said twice.`);
    room[key] = value;
  }
  const place = (kind: string, more: object = {}): Place => {
    if (kind !== 'column' && ('cut' in room || 'mayBeEmpty' in room))
      wrong(line, 'only a column can be cut or empty.');
    return { kind, ...more, ...room } as Place;
  };
  const columnOf = (label: string): string => {
    const same = columns.filter(
      (one) =>
        one.columnId === label.trim() ||
        one.label.toLowerCase() === label.trim().toLowerCase(),
    );
    return same.length === 1
      ? same[0]!.columnId
      : wrong(
          line,
          same.length
            ? `more than one column is called “${label.trim()}”.`
            : `this view shows no column “${label.trim()}”.`,
        );
  };
  if (/^".*"$/su.test(what))
    return place('text', { text: what.slice(1, -1).replaceAll('""', '"') });
  const plain =
    PLAIN_PLACES[what.toLowerCase() as keyof typeof PLAIN_PLACES] ?? null;
  if (plain) return place(plain);
  const own = /^\[([^\]]+)\]$/u.exec(what);
  if (own) return place('column', { column: columnOf(own[1]!) });
  const sum = /^sum \[([^\]]+)\]$/iu.exec(what);
  if (sum) return place('sum', { column: columnOf(sum[1]!) });
  const digits =
    /^digits \[([^\]]+)\](?: first (\d{1,3}))? keep (\d{1,2})$/iu.exec(what);
  if (digits)
    return place('digitSum', {
      column: columnOf(digits[1]!),
      ...(digits[2] && { first: Number(digits[2]) }),
      keep: Number(digits[3]),
    });
  return wrong(line, 'this is no place of a file.');
}

/** The places of one row, or none for an empty text. */
export const readPlaces = (
  text: string,
  columns: readonly Named[],
): readonly Place[] =>
  text
    .split(/\r?\n/u)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => readPlace(line, columns));

const placeText = (place: Place, columns: readonly Named[]): string => {
  const label = (id: string) => {
    const own = columns.find((one) => one.columnId === id);
    const twice =
      columns.filter(
        (one) => one.label.toLowerCase() === own?.label.toLowerCase(),
      ).length > 1;
    // A name with a bracket, or one that two columns have, is no name here.
    return !own || twice || own.label.includes(']') ? id : own.label;
  };
  const what =
    place.kind === 'text'
      ? `"${place.text.replaceAll('"', '""')}"`
      : place.kind === 'column'
        ? `[${label(place.column)}]`
        : place.kind === 'sum'
          ? `sum [${label(place.column)}]`
          : place.kind === 'digitSum'
            ? `digits [${label(place.column)}]${place.first ? ` first ${String(place.first)}` : ''} keep ${String(place.keep)}`
            : wordsOf(place.kind)!;
  return [
    what,
    ...(place.width ? [`${String(place.width)} wide`] : []),
    ...(place.fill ? [place.fill === 'zero' ? 'zeros' : 'blanks'] : []),
    ...(place.side ? [place.side] : []),
    ...(place.kind === 'column' && place.cut ? ['cut'] : []),
    ...(place.kind === 'column' && place.mayBeEmpty ? ['may be empty'] : []),
  ].join(', ');
};
export const placesText = (
  places: readonly Place[] | undefined,
  columns: readonly Named[],
): string => (places ?? []).map((one) => placeText(one, columns)).join('\n');

/** The names of the form's fields; the form and its reader share them. */
export const LAYOUT_FORM = {
  first: 'layout_first',
  each: 'layout_each',
  last: 'layout_last',
  before: 'layout_before',
  separator: 'layout_separator',
  amounts: 'layout_amounts',
  rowEnd: 'layout_row_end',
  records: 'layout_records',
  empty: 'layout_empty',
  multiple: 'layout_multiple',
  character: 'layout_character',
} as const;

/** The layout of a sent form, or undefined when it asks for none. */
export function layoutFromForm(
  form: Readonly<Record<string, unknown>>,
  columns: readonly Named[],
): FileLayout | undefined {
  const said = (name: keyof typeof LAYOUT_FORM) =>
    String(form[LAYOUT_FORM[name]] ?? '');
  const each = readPlaces(said('each'), columns);
  if (!each.length) {
    if (said('first').trim() || said('last').trim())
      throw new LayoutTextError(
        'Say how a record is written: without it the first and the last row stand alone.',
      );
    return undefined;
  }
  const row = (name: 'first' | 'last' | 'before') => {
    const places = readPlaces(said(name), columns);
    return places.length ? places : undefined;
  };
  const records = Number(said('records') || '1');
  const multiple = Number(said('multiple') || '0');
  const first = row('first');
  const last = row('last');
  const before = row('before');
  return {
    ...(said('separator') && { separator: said('separator') }),
    amounts: said('amounts') || 'point',
    ...(said('rowEnd') === 'lf' && { rowEnd: 'lf' }),
    ...(first && { first }),
    each,
    ...(last && { last }),
    ...(records > 1 && {
      sideBySide: {
        records,
        ...(before && { before }),
        empty: said('empty') || 'blank',
      },
    }),
    ...(multiple > 1 && {
      fillRows: { multiple, character: said('character') || ' ' },
    }),
  } as FileLayout;
}

/** The fields of the form as they were sent, for a view that has a layout. */
export const layoutToForm = (
  layout: FileLayout | undefined,
  columns: readonly Named[],
): Readonly<Record<string, string>> =>
  layout
    ? {
        [LAYOUT_FORM.first]: placesText(layout.first, columns),
        [LAYOUT_FORM.each]: placesText(layout.each, columns),
        [LAYOUT_FORM.last]: placesText(layout.last, columns),
        [LAYOUT_FORM.before]: placesText(layout.sideBySide?.before, columns),
        [LAYOUT_FORM.separator]: layout.separator ?? '',
        [LAYOUT_FORM.amounts]: layout.amounts,
        [LAYOUT_FORM.rowEnd]: layout.rowEnd ?? 'crlf',
        [LAYOUT_FORM.records]: String(layout.sideBySide?.records ?? 1),
        [LAYOUT_FORM.empty]: layout.sideBySide?.empty ?? 'blank',
        [LAYOUT_FORM.multiple]: String(layout.fillRows?.multiple ?? ''),
        [LAYOUT_FORM.character]: layout.fillRows?.character ?? '',
      }
    : {};
