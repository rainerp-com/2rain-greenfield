/**
 * PAY-FILE-1: how the rows of a saved view are written for another program,
 * where commas and headings are not enough: places of a fixed width that are
 * filled up, a first and a last row with count and sum, a running number,
 * several records side by side, rows filled up to a multiple, and the sum of a
 * column of digits. A company sets it up itself; no program, bank or country is
 * named here.
 *
 * Nothing is ever cut or guessed. What does not fit is refused with its row and
 * column, and count and sums are worked out from the very rows that are written.
 */
import { z } from 'zod';

import { fileDay, LIST_FILE_ROWS, type ListFileDates } from './list-file.js';

/** An older reader refuses the view's key. Provisional number. */
export const FILE_LAYOUT_SURFACE_READER = 313;

/** How an amount is written: 1234.50, 1234,50 or 123450. */
export const FILE_AMOUNTS = ['point', 'comma', 'smallest'] as const;
export type FileAmounts = (typeof FILE_AMOUNTS)[number];
export const FILE_SEPARATORS = {
  comma: ',',
  semicolon: ';',
  tab: '\t',
  bar: '|',
} as const;
export const FILE_SEPARATOR_NAMES = Object.keys(FILE_SEPARATORS) as [
  keyof typeof FILE_SEPARATORS,
  ...(keyof typeof FILE_SEPARATORS)[],
];
export const MOST_FILE_PLACES = 40;
export const MOST_PLACE_WIDTH = 200;
export const MOST_SIDE_BY_SIDE = 20;
export const MOST_FILE_MULTIPLE = 100;

const columnId = z.string().min(5).max(180);
/** How wide a place is and how it is filled up; without a separator needed. */
const room = {
  width: z.int().min(1).max(MOST_PLACE_WIDTH).optional(),
  fill: z.enum(['blank', 'zero']).optional(),
  /** Where the value stands; what is left is filled. */
  side: z.enum(['left', 'right']).optional(),
};
const text = z.strictObject({
  kind: z.literal('text'),
  text: z.string().max(MOST_PLACE_WIDTH),
  ...room,
});
const day = z.strictObject({ kind: z.literal('day'), ...room });
const number = z.strictObject({ kind: z.literal('fileNumber'), ...room });
const rowNumber = z.strictObject({ kind: z.literal('rowNumber'), ...room });
/** A place of a record. */
const column = z.strictObject({
  kind: z.literal('column'),
  column: columnId,
  /** Cut a text that is too long; without it the file is refused. */
  cut: z.literal(true).optional(),
  /** Empty is no mistake here; without it the file is refused. */
  mayBeEmpty: z.literal(true).optional(),
  ...room,
});
const recordPlace = z.discriminatedUnion('kind', [
  text,
  day,
  number,
  rowNumber,
  /** Which record it is, counted from 1. */
  z.strictObject({ kind: z.literal('recordNumber'), ...room }),
  column,
]);
/** A place of the first or the last row: of the file as a whole. */
const filePlace = z.discriminatedUnion('kind', [
  text,
  day,
  number,
  rowNumber,
  /** How many records; how many rows, without those that only fill up; and
   * how many times the multiple the filled rows make. */
  z.strictObject({ kind: z.literal('count'), ...room }),
  z.strictObject({ kind: z.literal('rows'), ...room }),
  z.strictObject({ kind: z.literal('multiples'), ...room }),
  z.strictObject({ kind: z.literal('sum'), column: columnId, ...room }),
  /** The digits of a column added up as whole numbers; only the last so many
   * are kept, as a check that no row was lost or changed. */
  z.strictObject({
    kind: z.literal('digitSum'),
    column: columnId,
    /** From each value only these digits: so many from the first on. */
    first: z.int().min(1).max(MOST_PLACE_WIDTH).optional(),
    keep: z.int().min(1).max(30),
    ...room,
  }),
]);
export type RecordPlace = z.infer<typeof recordPlace>;
export type FilePlace = z.infer<typeof filePlace>;
type AnyPlace = RecordPlace | FilePlace;

export const FileLayoutSchema = z.strictObject({
  /** Absent: the widths alone say where a place begins. */
  separator: z.enum(FILE_SEPARATOR_NAMES).optional(),
  amounts: z.enum(FILE_AMOUNTS),
  /** What ends a row: two signs, or one. */
  rowEnd: z.enum(['crlf', 'lf']).optional(),
  first: z.array(filePlace).min(1).max(MOST_FILE_PLACES).optional(),
  each: z.array(recordPlace).min(1).max(MOST_FILE_PLACES),
  last: z.array(filePlace).min(1).max(MOST_FILE_PLACES).optional(),
  /** Several records in one row, with what stands before them once. */
  sideBySide: z
    .strictObject({
      records: z.int().min(2).max(MOST_SIDE_BY_SIDE),
      before: z.array(filePlace).min(1).max(MOST_FILE_PLACES).optional(),
      /** What the places of a record that is not there are filled with. */
      empty: z.enum(['blank', 'zero']),
    })
    .optional(),
  /** Rows of one character until the number of rows is a multiple. */
  fillRows: z
    .strictObject({
      multiple: z.int().min(2).max(MOST_FILE_MULTIPLE),
      character: z.string().regex(/^[\x20-\x7e]$/u),
    })
    .optional(),
});
export type FileLayout = z.infer<typeof FileLayoutSchema>;

const placesOf = (
  layout: FileLayout,
): readonly (readonly [string, AnyPlace])[] =>
  (
    [
      ['the first row', layout.first],
      ['a row', layout.sideBySide?.before],
      ['a record', layout.each],
      ['the last row', layout.last],
    ] as const
  ).flatMap(([where, places]) =>
    (places ?? []).map(
      (place, at) => [`Place ${String(at + 1)} of ${where}`, place] as const,
    ),
  );

/** The columns of the view that a layout writes, adds up or checks. */
export const layoutColumns = (layout: FileLayout): readonly string[] => [
  ...new Set(
    placesOf(layout).flatMap(([, place]) =>
      'column' in place ? [place.column] : [],
    ),
  ),
];
/** Whether the file bears a running number, so that each has to be kept. */
export const isNumbered = (layout: FileLayout): boolean =>
  placesOf(layout).some(([, place]) => place.kind === 'fileNumber');

/** The width of one record, or null where a separator parts the places. */
const widthOf = (places: readonly AnyPlace[]): number | null =>
  places.every((place) => place.width !== undefined)
    ? places.reduce((sum, place) => sum + place.width!, 0)
    : null;

/** What a column of the view holds, as far as a layout has to know. */
export interface LayoutColumn {
  readonly columnId: string;
  readonly label: string;
  /** An exact number that can be added up. */
  readonly number: boolean;
}

/** Why a layout cannot be used on this view, in a sentence, or null. */
export function layoutProblem(
  layout: FileLayout,
  columns: readonly LayoutColumn[],
  once: boolean,
): string | null {
  const places = placesOf(layout);
  for (const [where, place] of places) {
    if (layout.separator === undefined && place.width === undefined)
      return `${where} has no width. Without a sign between the places every one of them needs a width.`;
    if (place.width === undefined && (place.fill || place.side))
      return `${where} is filled up, so it needs a width.`;
    if (
      place.kind === 'text' &&
      place.width !== undefined &&
      place.text.length > place.width
    )
      return `${where} holds “${place.text}”, which is longer than its ${String(place.width)} characters.`;
    if (place.kind === 'text' && !PLAIN.test(place.text))
      return `${where} holds a character other than plain letters, digits and signs.`;
    if (place.kind === 'multiples' && !layout.fillRows)
      return `${where} counts how often the rows make a multiple, and no rows are filled up.`;
    if (!('column' in place)) continue;
    const shown = columns.find((one) => one.columnId === place.column);
    if (!shown)
      return `${where} writes a column that this view does not show. Show the column first, or take the place off.`;
    if (place.kind === 'sum' && !shown.number)
      return `${where} adds up “${shown.label}”, which is no number.`;
    if (
      place.kind === 'digitSum' &&
      place.width !== undefined &&
      place.keep > place.width
    )
      return `${where} keeps ${String(place.keep)} digits and is ${String(place.width)} wide.`;
  }
  if (!layout.each.some(({ kind }) => kind === 'column'))
    return 'A record writes no column at all.';
  if (isNumbered(layout) && !once)
    return 'A running number needs files that are kept: say that a record stands in one file only.';
  if (layout.sideBySide && widthOf(layout.each) === null)
    return 'Records side by side need a width at every place, so that the empty ones can be filled.';
  if (
    layout.fillRows &&
    widthOf([
      ...(layout.sideBySide?.before ?? []),
      ...Array.from(
        { length: layout.sideBySide?.records ?? 1 },
        () => layout.each,
      ).flat(),
    ]) === null
  )
    return 'Rows that are filled up need a width at every place.';
  return null;
}

/** One value of a record as the view shows it. */
export interface LayoutValue {
  /** The exact value: a decimal, a day, or the text that is shown. */
  readonly value: string | null;
  /** Where the value is an exact number. */
  readonly number?: boolean;
  /** The currency or the unit that stands with it, where there is one. */
  readonly unit?: string | null;
  /** An amount whose currency this record, or this person, does not show. */
  readonly unknownUnit?: true;
  /** The digits a currency has after its point; two when it is not known. */
  readonly decimals?: number;
}
export interface LayoutRecord {
  /** What a refusal calls it. */
  readonly name: string;
  readonly values: ReadonlyMap<string, LayoutValue>;
}
export interface WrittenFile {
  readonly text: string;
  readonly records: number;
  /** For each column that is added up. */
  readonly sums: ReadonlyMap<
    string,
    { readonly value: string; readonly unit: string | null }
  >;
}
/** Why the file was not written, in words a person may read. */
export class FileLayoutRefusal extends Error {
  constructor(readonly sentence: string) {
    super(sentence);
    this.name = 'FileLayoutRefusal';
  }
}
const refuse = (sentence: string): never => {
  throw new FileLayoutRefusal(sentence);
};

const PLAIN = /^[\x20-\x7e]*$/u;
/** Letters without their marks; what has no plain letter stays and is refused. */
const plainLetters = (value: string): string =>
  value
    .normalize('NFD')
    .replaceAll(/\p{M}/gu, '')
    .replaceAll(/[‘’]/gu, "'")
    .replaceAll(/[“”]/gu, '"')
    .replaceAll(/[–—]/gu, '-')
    .replaceAll('\u00a0', ' ')
    .replaceAll('ß', 'ss')
    .replaceAll('Æ', 'AE')
    .replaceAll('æ', 'ae')
    .replaceAll('Œ', 'OE')
    .replaceAll('œ', 'oe')
    .replaceAll('Ø', 'O')
    .replaceAll('ø', 'o')
    .replaceAll('Ł', 'L')
    .replaceAll('ł', 'l');

interface Exact {
  readonly units: bigint;
  readonly scale: number;
}
const exactOf = (value: string): Exact | null => {
  const found = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(value);
  if (!found) return null;
  const part = found[3] ?? '';
  const units = BigInt(found[2]! + part);
  return { units: found[1] ? -units : units, scale: part.length };
};
const rescaled = ({ units, scale }: Exact, to: number): bigint | null => {
  if (scale <= to) return units * 10n ** BigInt(to - scale);
  const less = 10n ** BigInt(scale - to);
  return units % less === 0n ? units / less : null;
};
const amountText = (units: bigint, decimals: number, form: FileAmounts) => {
  const digits = units.toString().padStart(decimals + 1, '0');
  return form === 'smallest'
    ? units.toString()
    : decimals
      ? `${digits.slice(0, -decimals)}${form === 'comma' ? ',' : '.'}${digits.slice(-decimals)}`
      : digits;
};
const unitWords = (unit: string | null) => unit ?? 'no currency';

/**
 * The file, or a `FileLayoutRefusal`. `labels` are the names of the columns; a
 * column this person may not read is no column of the records and refuses.
 */
export function writeFileLayout(
  layout: FileLayout,
  dates: ListFileDates,
  records: readonly LayoutRecord[],
  file: {
    readonly day: string;
    /** Null where the files of a view are not kept and bear no number. */
    readonly number: string | null;
    readonly labels: ReadonlyMap<string, string>;
    /** Rows are left out that are not this person's to see. */
    readonly partly?: boolean;
  },
): WrittenFile {
  if (file.partly)
    refuse(
      'Not everything on this list is shown to you, and a part is no file. Ask somebody who may see all of it to make the file.',
    );
  if (!records.length)
    refuse('There is no record to write, so there is no file.');
  if (records.length > LIST_FILE_ROWS)
    refuse(
      `A file holds at most ${LIST_FILE_ROWS.toLocaleString('en-US')} records.`,
    );
  const separator = layout.separator && FILE_SEPARATORS[layout.separator];
  const label = (id: string) => file.labels.get(id) ?? 'a column';

  /** A value in its place. `where` begins a sentence. */
  const put = (
    place: AnyPlace,
    raw: string,
    where: string,
    more: { readonly cut?: boolean; readonly number?: boolean } = {},
  ): string => {
    // A fixed place is counted in characters, so each has to be one byte.
    const value = place.width === undefined ? raw : plainLetters(raw);
    if (/[\r\n]/u.test(value))
      return refuse(
        `${where} has more than one line, which a row cannot hold.`,
      );
    if (place.width !== undefined && !PLAIN.test(value))
      return refuse(
        `${where} holds “${[...value].find((one) => !PLAIN.test(one))!}”, which a file of fixed places cannot write.`,
      );
    if (place.width === undefined)
      return separator !== undefined &&
        (value.includes(separator) || value.includes('"'))
        ? `"${value.replaceAll('"', '""')}"`
        : value;
    if (value.length > place.width && !more.cut)
      return refuse(
        `${where} is ${String(value.length)} characters long and its place holds ${String(place.width)}. Nothing is cut off.`,
      );
    const held = value.slice(0, place.width);
    const right = place.side ? place.side === 'right' : more.number === true;
    const fill = place.fill === 'zero' ? '0' : ' ';
    const filled = right
      ? held.padStart(place.width, fill)
      : held.padEnd(place.width, fill);
    return separator !== undefined && filled.includes(separator)
      ? refuse(`${where} holds the sign that parts the places.`)
      : filled;
  };

  const valueOf = (record: LayoutRecord, id: string): LayoutValue =>
    record.values.get(id) ??
    refuse(
      `“${label(id)}” is not shown to you, and the file needs it. Ask somebody who may see it to make the file.`,
    );
  /** The exact amount of a record in the smallest unit it is written with. */
  const amountOf = (record: LayoutRecord, id: string) => {
    const {
      value,
      unit = null,
      decimals = 2,
      unknownUnit,
    } = valueOf(record, id);
    const where = `“${label(id)}” of ${record.name}`;
    if (unknownUnit)
      return refuse(
        `The currency of ${where} is not known, so it is neither written nor added up.`,
      );
    const exact = value === null ? null : exactOf(value);
    if (exact === null) return refuse(`${where} is empty or no number.`);
    if (exact.units < 0n)
      return refuse(`${where} is below zero, which this file cannot say.`);
    const units = rescaled(exact, decimals);
    if (units === null)
      return refuse(
        `${where} is ${value!}, finer than the ${String(decimals)} digits after the point that the file writes.`,
      );
    return { units, unit, decimals };
  };

  const recordParts = (record: LayoutRecord, row: number, nth: number) =>
    layout.each.map((place): string => {
      if (place.kind === 'recordNumber')
        return put(place, String(nth), 'The number of the record', {
          number: true,
        });
      if (place.kind !== 'column') return wholeFile(place, row);
      const { value, number: isNumber } = valueOf(record, place.column);
      const where = `“${label(place.column)}” of ${record.name}`;
      if (value === null || value.trim() === '')
        return place.mayBeEmpty
          ? put(place, '', where)
          : refuse(
              `${where} is empty. Fill it in first, or let the place be empty in the layout.`,
            );
      if (isNumber) {
        const { units, decimals } = amountOf(record, place.column);
        return put(place, amountText(units, decimals, layout.amounts), where, {
          number: true,
        });
      }
      return put(place, fileDay(value.trim(), dates), where, {
        cut: place.cut === true,
      });
    });

  // The sums are of the very values that are written.
  const sums = new Map<
    string,
    { value: string; unit: string | null; units: bigint; decimals: number }
  >();
  const summed = (id: string) => {
    const known = sums.get(id);
    if (known) return known;
    const [head, ...rest] = records;
    const first = amountOf(head!, id);
    let units = first.units;
    for (const record of rest) {
      const next = amountOf(record, id);
      if (next.unit !== first.unit || next.decimals !== first.decimals)
        return refuse(
          `“${label(id)}” is in ${unitWords(first.unit)} for ${head!.name} and in ${unitWords(next.unit)} for ${record.name}. Two currencies are never added up: make a file for each.`,
        );
      units += next.units;
    }
    const found = {
      units,
      unit: first.unit,
      decimals: first.decimals,
      value: amountText(units, first.decimals, 'point'),
    };
    sums.set(id, found);
    return found;
  };

  const perRow = layout.sideBySide?.records ?? 1;
  const written =
    Math.ceil(records.length / perRow) +
    (layout.first ? 1 : 0) +
    (layout.last ? 1 : 0);
  function wholeFile(
    place: Exclude<AnyPlace, { kind: 'column' | 'recordNumber' }>,
    row: number,
  ): string {
    const digits = (value: string, where: string) =>
      put(place, value, where, { number: true });
    switch (place.kind) {
      case 'text':
        return put(place, place.text, 'A fixed text');
      case 'day':
        return put(place, fileDay(file.day, dates), 'The day of the file');
      case 'fileNumber':
        return digits(
          file.number ?? refuse('This file has no number of its own.'),
          'The number of the file',
        );
      case 'rowNumber':
        return digits(String(row), 'The number of the row');
      case 'count':
        return digits(String(records.length), 'The number of records');
      case 'rows':
        return digits(String(written), 'The number of rows');
      case 'multiples':
        return digits(
          String(Math.ceil(written / layout.fillRows!.multiple)),
          'The number of multiples',
        );
      case 'sum': {
        const { units, decimals } = summed(place.column);
        return digits(
          amountText(units, decimals, layout.amounts),
          `The sum of “${label(place.column)}”`,
        );
      }
      case 'digitSum': {
        let sum = 0n;
        for (const record of records) {
          const { value } = valueOf(record, place.column);
          const all = (value ?? '').replaceAll(/\D/gu, '');
          const own = place.first ? all.slice(0, place.first) : all;
          if (!own)
            refuse(
              `“${label(place.column)}” of ${record.name} has no digits to add up.`,
            );
          sum += BigInt(own);
        }
        return digits(
          sum.toString().slice(-place.keep).padStart(place.keep, '0'),
          `The digits of “${label(place.column)}”, added up,`,
        );
      }
    }
  }

  const rows: string[] = [];
  const add = (parts: readonly string[]) =>
    rows.push(parts.join(separator ?? ''));
  if (layout.first) add(layout.first.map((place) => wholeFile(place, 1)));
  for (let at = 0; at < records.length; at += perRow) {
    const row = rows.length + 1;
    const own = records.slice(at, at + perRow);
    const parts = [
      ...(layout.sideBySide?.before ?? []).map((place) =>
        wholeFile(place, row),
      ),
      ...own.flatMap((record, nth) => recordParts(record, row, at + nth + 1)),
    ];
    if (layout.sideBySide)
      for (let missing = own.length; missing < perRow; missing += 1)
        parts.push(
          ...layout.each.map((place) =>
            (layout.sideBySide!.empty === 'zero' ? '0' : ' ').repeat(
              place.width!,
            ),
          ),
        );
    add(parts);
  }
  if (layout.last)
    add(layout.last.map((place) => wholeFile(place, rows.length + 1)));
  if (layout.fillRows) {
    const { multiple, character } = layout.fillRows;
    const width = Math.max(...rows.map((row) => row.length));
    while (rows.length % multiple) rows.push(character.repeat(width));
  }
  // Side by side, amounts of two currencies look like one: the row has to say
  // which is which, in a column that writes the currency itself.
  for (const { column } of layout.each.flatMap((place) =>
    place.kind === 'column' ? [place] : [],
  )) {
    const [head, ...rest] = records;
    const unitOf = (record: LayoutRecord) => {
      const unit = record.values.get(column)?.unit ?? null;
      return unit !== null && /^[A-Z]{3}$/u.test(unit) ? unit : null;
    };
    const other = rest.find((one) => unitOf(one) !== unitOf(head!));
    if (
      other &&
      !layout.each.some(
        (place) =>
          place.kind === 'column' &&
          records.every((record) => {
            const { value = null, number: isNumber } =
              record.values.get(place.column) ?? {};
            return !isNumber && value !== null && value === unitOf(record);
          }),
      )
    )
      refuse(
        `“${label(column)}” is in ${unitWords(unitOf(head!))} for ${head!.name} and in ${unitWords(unitOf(other))} for ${other.name}, and the row does not say so. Write the currency beside it, or make a file for each.`,
      );
  }

  const end = layout.rowEnd === 'lf' ? '\n' : '\r\n';
  return {
    text: rows.map((row) => row + end).join(''),
    records: records.length,
    sums: new Map(
      [...sums].map(([id, { value, unit }]) => [id, { value, unit }]),
    ),
  };
}

type Json = Record<string, unknown>;
const rowsOf = (value: unknown): readonly Json[] =>
  Array.isArray(value) ? (value as Json[]) : [];
const idOf = (value: unknown): string =>
  typeof value === 'string'
    ? value
    : String((value as Json | undefined)?.targetId ?? '');

/**
 * Whose files are kept: the act a person has to be allowed before they make a
 * file of these records or take one back. For a type that posts it is the press
 * that posts it, else the change of a record. Read from a design or from the
 * catalogue of a release; null where nobody can act on the type.
 */
export function fileActOf(
  source: { readonly operations?: unknown; readonly openItems?: unknown },
  entityId: string,
): { readonly operationId: string; readonly permissionId: string } | null {
  const operations = rowsOf(source.operations).filter(
    (one) => one.lifecycle !== 'retired',
  );
  const issue = rowsOf(source.openItems).find(
    (one) => one.entityId === entityId,
  )?.issue as Json | undefined;
  const issues = (one: Json) => {
    const binding = one.openItem as Json | undefined;
    return (
      one.operationId === issue?.operationId ||
      // As it is compiled: Issue alone, not an act that does more.
      (['openItem.issue/v1', 'openItem.issue/v2'].includes(
        String(binding?.bindingVersion),
      ) &&
        (binding!.item as Json | undefined)?.entityId === entityId)
    );
  };
  const posts = (one: Json) =>
    ((one.documentPosting as Json | undefined)?.header as Json | undefined)
      ?.entity === entityId;
  const changes = (one: Json) => {
    const effect = one.effect as Json | undefined;
    return (
      effect?.kind === 'updateRecordEffect' && idOf(effect.entity) === entityId
    );
  };
  const act =
    operations.find(issues) ??
    operations.find(posts) ??
    operations.find(changes);
  const permissionId = idOf(act?.permissionId ?? act?.permission);
  return act && permissionId
    ? { operationId: String(act.operationId), permissionId }
    : null;
}

/** Whether any List of these surfaces has a view with a layout, or keeps its
 * files. */
export const surfacesLayFiles = (surfaces: readonly unknown[]): boolean =>
  rowsOf(surfaces).some(({ list }) =>
    rowsOf((list as Json | undefined)?.views).some(({ file }) => {
      const own = file as { layout?: unknown; once?: unknown } | undefined;
      return own?.layout !== undefined || own?.once !== undefined;
    }),
  );
