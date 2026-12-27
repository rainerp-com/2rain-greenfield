/**
 * BOOKS-REPORT-1: the reader of a report over a source. Two steps, both pure:
 *
 * 1. `sortSourceRows` sorts rows into lines or groups and adds them up. The
 *    database does the same in one statement for a source that answers with one
 *    (`source-report-sql.ts`), so a year of entries is never fetched; a test
 *    holds the two against each other.
 * 2. `composeSourceReport` names the lines, adds the sum lines, turns signs and
 *    says whether a start, a movement and an end agree.
 *
 * Figures are exact decimals. Nothing here knows an engine.
 */
import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';
import {
  reportColumns,
  ROWS_COLUMN,
  perOf,
  type SourceReportChoices,
} from './source-report.js';
import { answersThereAre, sourceRowFits } from './source-test.js';

/** Figures as exact decimals ("300.00"), everything else as text; null: none. */
export type SourceRow = Readonly<Record<string, string | null>>;
export interface SourcePeriod {
  readonly from: string;
  readonly through: string;
}
/** A figure in one currency or unit. */
export interface SourceAmount {
  readonly per: string | null;
  readonly value: string;
}
export interface SourceCell {
  /** One for each currency or unit; none where nothing is known. */
  readonly amounts: readonly SourceAmount[];
  /** Rows whose figure nobody knows: they are not in the amounts. */
  readonly unknown: number;
  /** This person may not see the figure: nothing of it is told. */
  readonly hidden?: true;
}
export interface SourceRecord {
  readonly typeId: string;
  readonly recordId: string;
}
/** An answer of a column the reader may choose by. */
export interface SourceAsk {
  readonly columnId: string;
  readonly answers: readonly {
    readonly value: string;
    readonly label: string;
  }[];
}
export interface UnsortedBundle {
  readonly number: string;
  readonly day: string | null;
  readonly value: string;
}
export interface SourceReportRow {
  readonly kind: 'line' | 'sum' | 'own' | 'rest' | 'total' | 'group';
  /** The names of a row; one for a line, one for each column of a group. A sum
   * after some rows has those they share, the rest are empty. */
  readonly keys: readonly (string | null)[];
  /** The records that names of the row stand for. */
  readonly opens?: readonly (SourceRecord | null)[];
  /** For each time, for each figure. */
  readonly cells: readonly (readonly SourceCell[])[];
  /** What nobody could sort, by its number, for each time. */
  readonly bundles?: readonly {
    readonly listed: readonly UnsortedBundle[];
    readonly all: number;
  }[];
}
export interface SourceBalance {
  readonly opening: string;
  readonly movement: string;
  readonly closing: string;
  /** Null for the whole; else the answers of the columns it is said by. */
  readonly keys: readonly (string | null)[] | null;
  /** The whole only: opening and movement make the closing that was read. */
  readonly ties?: boolean;
}
export interface SourceReportPart {
  /** The currency or unit of a statement; null for a list of groups. */
  readonly per: string | null;
  readonly rows: readonly SourceReportRow[];
  readonly asks?: readonly SourceAsk[];
  readonly balances?: readonly (readonly SourceBalance[])[];
}

// ---- What the first step gives the second -----------------------------------
/** One figure column added up over some rows, in one currency or unit. */
export interface SourceSum {
  readonly figureId: string;
  readonly per: string | null;
  readonly net: string;
  readonly in: string;
  readonly out: string;
  /** Rows without a figure. */
  readonly unknown: number;
}
export interface SortedLine extends SourceSum {
  /** The ID of a line, or null: what fits none. */
  readonly line: string | null;
  /** The answer it stands under when it fits no line. */
  readonly own: string | null;
  /** Something that is not 0 stands here. */
  readonly filled: boolean;
}
export interface SortedGroup extends SourceSum {
  readonly keys: readonly (string | null)[];
}
export interface SortedLevel {
  readonly per: string | null;
  readonly keys: readonly (string | null)[];
  readonly net: string;
}
export interface SourceSorted {
  readonly lines: readonly SortedLine[];
  readonly groups: readonly SortedGroup[];
  /** Of the first figure: what nobody could sort, first ones by number. */
  readonly bundles: readonly (UnsortedBundle & {
    readonly per: string | null;
  })[];
  readonly bundleCount: readonly {
    readonly per: string | null;
    readonly all: number;
  }[];
}
/** What was read for one time. */
export interface SourceReading {
  readonly sorted: SourceSorted;
  /** Where it stood before the first day and at the end of the last. */
  readonly opening?: readonly SortedLevel[];
  readonly closing?: readonly SortedLevel[];
}

/** Unsorted bundles that are listed; the others are counted. */
export const MOST_BUNDLES_LISTED = 50;

// ---- Exact decimals ---------------------------------------------------------
const SCALE = 18;
const SHIFT = 10n ** BigInt(SCALE);
interface Exact {
  readonly units: bigint;
  /** Decimal places as written, so that 25.00 stays 25.00. */
  readonly places: number;
}
const NOTHING: Exact = { units: 0n, places: 0 };
export function sourceExact(text: string): Exact {
  const parts = /^(-?)(\d{1,38})(?:\.(\d{1,18}))?$/u.exec(text);
  if (!parts) throw new Error('A source gave a figure that is no number');
  const fraction = parts[3] ?? '';
  const units =
    BigInt(parts[2]!) * SHIFT + BigInt(fraction.padEnd(SCALE, '0') || '0');
  return { units: parts[1] ? -units : units, places: fraction.length };
}
const plus = (a: Exact, b: Exact): Exact => ({
  units: a.units + b.units,
  places: Math.max(a.places, b.places),
});
const minus = (a: Exact): Exact => ({ units: -a.units, places: a.places });
export function sourceExactText({ units, places }: Exact): string {
  const all = (units < 0n ? -units : units).toString().padStart(SCALE + 1, '0');
  const whole = all.slice(0, -SCALE);
  const fraction = all.slice(-SCALE);
  const kept =
    fraction.slice(0, places) + fraction.slice(places).replace(/0+$/u, '');
  return `${units < 0n ? '-' : ''}${whole}${kept ? `.${kept}` : ''}`;
}

// ---- Days -------------------------------------------------------------------
export const addSourceDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
const lastOfMonth = (day: string) => addSourceDays(day, 1).endsWith('-01');
/** The same day some months away; the 31st is the last day of a shorter month. */
function monthsAway(day: string, count: number): string {
  const at = Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)) - 1 + count;
  const [year, month] = [Math.floor(at / 12), at % 12];
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const wanted = Math.min(Number(day.slice(8, 10)), last);
  return new Date(Date.UTC(year, month, wanted)).toISOString().slice(0, 10);
}
/** The period to set beside another: whole months stay whole months. */
export function comparedPeriod(
  period: SourcePeriod,
  compare: 'before' | 'yearBefore',
): SourcePeriod {
  const { from, through } = period;
  const whole = from.endsWith('-01') && lastOfMonth(through);
  const shifted = (count: number): SourcePeriod => {
    const end = monthsAway(through, count);
    return {
      from: monthsAway(from, count),
      through: whole
        ? addSourceDays(monthsAway(`${end.slice(0, 7)}-01`, 1), -1)
        : end,
    };
  };
  if (compare === 'yearBefore') return shifted(-12);
  if (whole) {
    const months =
      Number(through.slice(0, 4)) * 12 +
      Number(through.slice(5, 7)) -
      Number(from.slice(0, 4)) * 12 -
      Number(from.slice(5, 7)) +
      1;
    return shifted(-months);
  }
  const days = (Date.parse(through) - Date.parse(from)) / 86_400_000 + 1;
  return {
    from: addSourceDays(from, -days),
    through: addSourceDays(from, -1),
  };
}

/** Code-point order; what has no answer stands last. */
const compareText = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;
const compareKeys = (
  a: readonly (string | null)[],
  b: readonly (string | null)[],
) => {
  for (const [i, key] of a.entries()) {
    const order = compareText(key, b[i] ?? null);
    if (order) return order;
  }
  return 0;
};
/** Numbers in their order, "9" before "10"; other names by their letters. */
const compareNumber = (a: string, b: string) => {
  const [x, y] = [a, b].map((one) => /^\d+$/u.test(one));
  return x && y
    ? a.length - b.length || compareText(a, b)
    : x === y
      ? compareText(a, b)
      : x
        ? -1
        : 1;
};

export const sourceColumn = (
  source: EngineSourceDeclaration,
  id: string,
): EngineColumnDeclaration => {
  const column = reportColumns(source).find((c) => c.columnId === id);
  if (!column) throw new Error('A report names a column its source lacks');
  return column;
};
export const figureColumnsOf = (choices: SourceReportChoices) => [
  ...new Set(choices.figures.map((f) => f.columnId)),
];

// ---- A record as a name -----------------------------------------------------
/** Between the title, the type and the ID of a record: it sorts by its title,
 * and two records of one name stay two. */
export const RECORD_MARK = '\u001f';
/** What a row is sorted and grouped by in this column. */
export function sourceKey(
  source: EngineSourceDeclaration,
  id: string,
  row: SourceRow,
): string | null {
  const own = row[id] ?? null;
  const { value } = sourceColumn(source, id);
  if (value.kind !== 'record' || own === null) return own;
  const of = (ref: { readonly columnId: string } | undefined) =>
    (ref && row[ref.columnId]) ?? '';
  // A name that is kept from this person stands for no record.
  if (value.title && row[value.title.columnId] === own) return own;
  return [
    of(value.title),
    value.type ? of(value.type) : value.typeIds[0]!,
    own,
  ].join(RECORD_MARK);
}
const recordOf = (key: string | null): SourceRecord | null => {
  const [, typeId, recordId] = key?.split(RECORD_MARK) ?? [];
  return typeId && recordId ? { typeId, recordId } : null;
};
/** How an answer is written in an address. */
const askValue = (key: string | null) => recordOf(key)?.recordId ?? key ?? '';

// ---- Step 1, over rows ------------------------------------------------------
/** What came in is above 0; what takes an earlier one back is taken off on the
 * side where that one stood. */
class Adding {
  net = NOTHING;
  in = NOTHING;
  out = NOTHING;
  unknown = 0;
  filled = false;
  add(value: Exact, back: boolean) {
    this.net = plus(this.net, value);
    if (value.units === 0n) return;
    this.filled = true;
    if (value.units > 0n !== back) this.in = plus(this.in, value);
    else this.out = plus(this.out, minus(value));
  }
  said() {
    return {
      net: sourceExactText(this.net),
      in: sourceExactText(this.in),
      out: sourceExactText(this.out),
      unknown: this.unknown,
    };
  }
}
const keyOf = (keys: readonly (string | null)[]) => JSON.stringify(keys);

export function sortSourceRows(input: {
  readonly source: EngineSourceDeclaration;
  readonly choices: SourceReportChoices;
  readonly today: string;
  readonly rows: readonly SourceRow[];
  /** For a source of now: the column whose day has to be in the period. */
  readonly day?: string | undefined;
  readonly period?: SourcePeriod | undefined;
}): SourceSorted {
  const { source, choices, today } = input;
  const { rows: into, keep } = choices;
  const { day, period } = input;
  const kept = (row: SourceRow) => {
    if (day !== undefined && period) {
      const on = row[day] ?? null;
      if (on === null || on < period.from || on > period.through) return false;
    }
    return sourceRowFits(row, keep, today);
  };
  const back = (row: SourceRow) =>
    source.takesBack !== undefined && row[source.takesBack.columnId] === 'yes';
  const perIn = (row: SourceRow, id: string) => {
    const per = perOf(sourceColumn(source, id));
    return per === null || typeof per === 'string'
      ? per
      : (row[per.columnId] ?? null);
  };
  const valueIn = (row: SourceRow, id: string) => {
    if (id === ROWS_COLUMN) return sourceExact('1');
    const text = row[id] ?? null;
    return text === null ? null : sourceExact(text);
  };
  const figures = figureColumnsOf(choices);
  const sums = new Map<
    string,
    {
      figureId: string;
      per: string | null;
      keys: (string | null)[];
      at: Adding;
    }
  >();
  const at = (
    figureId: string,
    per: string | null,
    keys: (string | null)[],
  ) => {
    const id = keyOf([figureId, per, ...keys]);
    const found = sums.get(id) ?? { figureId, per, keys, at: new Adding() };
    sums.set(id, found);
    return found.at;
  };
  if (into.kind === 'by') {
    for (const row of input.rows) {
      if (!kept(row)) continue;
      const keys = into.columns.map((c) => sourceKey(source, c.columnId, row));
      for (const id of figures) {
        const value = valueIn(row, id);
        if (value) at(id, perIn(row, id), keys).add(value, back(row));
        // Nobody knows the figure, so nobody asks in which currency.
        else at(id, null, keys).unknown += 1;
      }
    }
    return {
      lines: [],
      groups: [...sums.values()].map(({ figureId, per, keys, at: sum }) => ({
        figureId,
        per,
        keys,
        ...sum.said(),
      })),
      bundles: [],
      bundleCount: [],
    };
  }
  const place = (row: SourceRow): [string | null, string | null] => {
    const line = into.lines.find(
      (l) => l.kind === 'sorted' && sourceRowFits(row, l.when, today),
    );
    return [
      line?.lineId ?? null,
      line || !into.restBy ? null : sourceKey(source, into.restBy, row),
    ];
  };
  const unsorted: (UnsortedBundle & { per: string | null })[] = [];
  for (const id of figures) {
    if (!into.against) {
      for (const row of input.rows) {
        if (!kept(row)) continue;
        const sum = at(id, perIn(row, id), place(row));
        const value = valueIn(row, id);
        if (value) sum.add(value, back(row));
        else sum.unknown += 1;
      }
      continue;
    }
    const bundles = new Map<string, SourceRow[]>();
    for (const row of input.rows) {
      const number = row[source.bundle!.columnId] ?? null;
      if (number === null) throw new Error('A row names no bundle');
      const key = keyOf([perIn(row, id), number]);
      const together = bundles.get(key);
      if (together) together.push(row);
      else bundles.set(key, [row]);
    }
    for (const all of bundles.values()) {
      const chosen = all.filter(kept);
      if (!chosen.length) continue;
      const per = perIn(all[0]!, id);
      const known = chosen.map((row) => valueIn(row, id));
      if (known.includes(null)) {
        at(id, per, [null, null]).unknown += 1;
        continue;
      }
      const moved = known.reduce<Exact>((sum, v) => plus(sum, v!), NOTHING);
      // Between the rows that count themselves: nothing came and nothing went.
      if (moved.units === 0n) continue;
      const takenBack = chosen.some(back);
      const against = new Map<
        string,
        { keys: [string | null, string | null]; value: Exact }
      >();
      const signs = new Set<boolean>();
      let brought = NOTHING;
      let whole = true;
      for (const row of all) {
        if (kept(row)) continue;
        const value = valueIn(row, id);
        if (!value) {
          whole = false;
          continue;
        }
        if (value.units === 0n) continue;
        const keys = place(row);
        const key = keyOf(keys);
        const one = minus(value);
        signs.add(one.units > 0n);
        brought = plus(brought, one);
        against.set(key, {
          keys,
          value: plus(against.get(key)?.value ?? NOTHING, one),
        });
      }
      // On one side each part has its own amount; in one line it is that line's.
      if (
        whole &&
        against.size &&
        brought.units === moved.units &&
        (signs.size === 1 || against.size === 1)
      )
        for (const one of against.values())
          at(id, per, one.keys).add(one.value, takenBack);
      else {
        at(id, per, [null, null]).add(moved, takenBack);
        if (id === figures[0])
          unsorted.push({
            per,
            number: chosen[0]![source.bundle!.columnId]!,
            day:
              chosen.map((row) => dayIn(source, row)).sort(compareText)[0] ??
              null,
            value: sourceExactText(moved),
          });
      }
    }
  }
  unsorted.sort((a, b) => compareNumber(a.number, b.number));
  const pers = [...new Set(unsorted.map((one) => one.per))];
  return {
    lines: [...sums.values()].map(({ figureId, per, keys, at: sum }) => ({
      figureId,
      per,
      line: keys[0]!,
      own: keys[1]!,
      filled: sum.filled,
      ...sum.said(),
    })),
    groups: [],
    bundles: pers.flatMap((per) =>
      unsorted.filter((one) => one.per === per).slice(0, MOST_BUNDLES_LISTED),
    ),
    bundleCount: pers.map((per) => ({
      per,
      all: unsorted.filter((one) => one.per === per).length,
    })),
  };
}
/** The day of a movement: the first `date` its order names, else its first. */
export const dayColumnOf = (
  source: EngineSourceDeclaration,
): string | undefined => {
  const days = source.columns.filter((c) => c.value.kind === 'date');
  return (
    source.order.find(({ columnId }) =>
      days.some((day) => day.columnId === columnId),
    )?.columnId ?? days[0]?.columnId
  );
};
const dayIn = (source: EngineSourceDeclaration, row: SourceRow) => {
  const id = dayColumnOf(source);
  return id === undefined ? null : (row[id] ?? null);
};

/** Where it stood, over rows of the source that speaks of a day. */
export function sortSourceLevels(input: {
  readonly source: EngineSourceDeclaration;
  readonly choices: SourceReportChoices;
  readonly today: string;
  readonly rows: readonly SourceRow[];
}): SortedLevel[] {
  const [id] = figureColumnsOf(input.choices);
  const by = input.choices.balance?.by ?? [];
  const found = new Map<
    string,
    { per: string | null; keys: (string | null)[]; net: Exact }
  >();
  const per = perOf(sourceColumn(input.source, id!));
  for (const row of input.rows) {
    if (!sourceRowFits(row, input.choices.keep, input.today)) continue;
    const text = row[id!] ?? null;
    if (text === null) throw new Error('Where it stood is not known');
    const unit =
      per === null || typeof per === 'string'
        ? per
        : (row[per.columnId] ?? null);
    const keys = by.map((column) => sourceKey(input.source, column, row));
    const key = keyOf([unit, ...keys]);
    found.set(key, {
      per: unit,
      keys,
      net: plus(found.get(key)?.net ?? NOTHING, sourceExact(text)),
    });
  }
  return [...found.values()].map(({ net, ...one }) => ({
    ...one,
    net: sourceExactText(net),
  }));
}

// ---- Step 2 -----------------------------------------------------------------
export interface ComposeInput {
  readonly source: EngineSourceDeclaration;
  readonly choices: SourceReportChoices;
  readonly readings: readonly SourceReading[];
  /** Figure columns this person may not see. */
  readonly hidden?: ReadonlySet<string>;
  /** The answers the reader chose, by column. */
  readonly only?: ReadonlyMap<string, readonly string[]>;
}

/** Money keeps the places it was written with, all alike; a quantity has none
 * that say nothing. */
class Writer {
  readonly #places = new Map<string, number>();
  constructor(
    private readonly source: EngineSourceDeclaration,
    readings: readonly SourceReading[],
  ) {
    for (const { sorted, opening = [], closing = [] } of readings) {
      for (const one of [...sorted.lines, ...sorted.groups])
        this.#seen(one.figureId, one.per, one.net);
      for (const one of [...opening, ...closing])
        this.#seen('', one.per, one.net);
    }
  }
  #seen(id: string, per: string | null, text: string) {
    const places = sourceExact(text).places;
    for (const key of [`${id} ${per ?? ''}`, ` ${per ?? ''}`])
      this.#places.set(key, Math.max(this.#places.get(key) ?? 0, places));
  }
  say(id: string, per: string | null, value: Exact): string {
    return sourceExactText({
      units: value.units,
      places:
        sourceColumn(this.source, id).value.kind === 'money'
          ? (this.#places.get(` ${per ?? ''}`) ?? 0)
          : 0,
    });
  }
}

export function composeSourceReport(input: ComposeInput): SourceReportPart[] {
  return input.choices.rows.kind === 'by'
    ? composeGroups(input)
    : composeStatement(input);
}

const answerLabel = (source: EngineSourceDeclaration) => {
  const columns = new Map(source.columns.map((c) => [c.columnId, c]));
  return (id: string, value: string | null) => {
    const column = columns.get(id);
    return value === null || !column
      ? value
      : column.value.kind === 'record' && value.includes(RECORD_MARK)
        ? value.split(RECORD_MARK)[0] || 'A record with no name'
        : (answersThereAre(column)?.find((o) => o.optionId === value)?.label ??
          value);
  };
};
const HIDDEN: SourceCell = { amounts: [], unknown: 0, hidden: true };

function composeGroups({
  source,
  choices,
  readings,
  hidden,
  only,
}: ComposeInput): SourceReportPart[] {
  const { rows, figures } = choices;
  if (rows.kind !== 'by') return [];
  const writer = new Writer(source, readings);
  const named = answerLabel(source);
  const groups = new Map<string, readonly (string | null)[]>();
  const asked = (keys: readonly (string | null)[]) =>
    rows.columns.every(({ columnId }, i) => {
      const chosen = only?.get(columnId);
      // What has no answer may belong to any of them: it is never left out.
      return (
        !chosen?.length ||
        keys[i] === null ||
        chosen.includes(askValue(keys[i]!))
      );
    });
  const every = readings.flatMap(({ sorted }) => sorted.groups);
  for (const { keys } of every) if (asked(keys)) groups.set(keyOf(keys), keys);
  const asks = rows.ask?.map((columnId): SourceAsk => {
    const at = rows.columns.findIndex((c) => c.columnId === columnId);
    const answers = new Map(
      every
        .map(({ keys }) => keys[at]!)
        .toSorted(compareText)
        .map((key) => [askValue(key), named(columnId, key) ?? 'Not given']),
    );
    return {
      columnId,
      answers: [...answers].map(([value, label]) => ({ value, label })),
    };
  });
  const cells = (mine: (keys: readonly (string | null)[]) => boolean) =>
    readings.map(({ sorted }) =>
      figures.map(({ columnId: id, show }): SourceCell => {
        if (hidden?.has(id)) return HIDDEN;
        const sums = new Map<string | null, Exact>();
        let unknown = 0;
        for (const one of sorted.groups) {
          if (one.figureId !== id || !asked(one.keys) || !mine(one.keys))
            continue;
          unknown += one.unknown;
          // A group in which nothing is known has no amount at all.
          if (one.per === null && one.unknown && !sourceExact(one.net).units)
            continue;
          sums.set(
            one.per,
            plus(sums.get(one.per) ?? NOTHING, sourceExact(one[show])),
          );
        }
        return {
          amounts: [...sums]
            .sort(([a], [b]) => compareText(a, b))
            .map(([per, value]) => ({
              per,
              value: writer.say(id, per, value),
            })),
          unknown,
        };
      }),
    );
  const sorted = [...groups.values()].sort(compareKeys);
  const alike = (
    a: readonly (string | null)[],
    b: readonly (string | null)[] | undefined,
    upTo: number,
  ) => b !== undefined && a.slice(0, upTo).every((key, i) => key === b[i]);
  // The innermost sum first, as a person adds up.
  const depths = (rows.sums ?? [])
    .map((id) => rows.columns.findIndex((c) => c.columnId === id) + 1)
    .toSorted((a, b) => b - a);
  const names = (keys: readonly (string | null)[]) =>
    keys.map((key, i) => named(rows.columns[i]!.columnId, key));
  const body = sorted.flatMap((keys, at): SourceReportRow[] => {
    const id = keyOf(keys);
    const opens = keys.map(recordOf);
    return [
      {
        kind: 'group',
        keys: names(keys),
        ...(opens.some(Boolean) && { opens }),
        cells: cells((other) => keyOf(other) === id),
      },
      ...depths.flatMap((upTo): SourceReportRow[] =>
        // One row alone needs no sum.
        alike(keys, sorted[at + 1], upTo) || !alike(keys, sorted[at - 1], upTo)
          ? []
          : [
              {
                kind: 'sum',
                keys: names(keys).map((key, i) => (i < upTo ? key : '')),
                cells: cells((other) => alike(keys, other, upTo)),
              },
            ],
      ),
    ];
  });
  return [
    {
      per: null,
      ...(asks && { asks }),
      rows: [
        ...body,
        ...(choices.total === undefined
          ? []
          : [
              {
                kind: 'total' as const,
                keys: rows.columns.map(() => null),
                cells: cells(() => true),
              },
            ]),
      ],
    },
  ];
}

function composeStatement({
  source,
  choices,
  readings,
  hidden,
}: ComposeInput): SourceReportPart[] {
  const { rows, figures, balance } = choices;
  if (rows.kind !== 'lines') return [];
  const writer = new Writer(source, readings);
  const named = answerLabel(source);
  const pers = new Set<string | null>();
  for (const { sorted, opening = [], closing = [] } of readings)
    for (const one of [...sorted.lines, ...opening, ...closing])
      pers.add(one.per);
  // A statement in which nothing stands is still that statement.
  if (!pers.size && !rows.onlyFilled) {
    const per = perOf(sourceColumn(source, figures[0]!.columnId));
    pers.add(typeof per === 'string' ? per : null);
  }
  return [...pers].sort(compareText).map((per): SourceReportPart => {
    const cells = (
      mine: (one: SortedLine) => boolean,
      turn = false,
    ): SourceCell[][] =>
      readings.map(({ sorted }) =>
        figures.map(({ columnId: id, show }) => {
          if (hidden?.has(id)) return HIDDEN;
          let sum = NOTHING;
          let unknown = 0;
          for (const one of sorted.lines) {
            if (one.figureId !== id || one.per !== per || !mine(one)) continue;
            unknown += one.unknown;
            sum = plus(sum, sourceExact(one[show]));
          }
          return {
            amounts: [
              {
                per,
                value: writer.say(id, per, turn ? minus(sum) : sum),
              },
            ],
            unknown,
          };
        }),
      );
    const entries = readings.flatMap(({ sorted }) =>
      sorted.lines.filter(
        (one) => one.per === per && (one.filled || one.unknown > 0),
      ),
    );
    const members = (line: (typeof rows.lines)[number]) =>
      line.kind === 'sum' ? line.of : [line.lineId];
    const out: SourceReportRow[] = rows.lines
      .filter(
        (line) =>
          !rows.onlyFilled ||
          entries.some(
            (one) => one.line !== null && members(line).includes(one.line),
          ),
      )
      .map((line) => ({
        kind: line.kind === 'sum' ? ('sum' as const) : ('line' as const),
        keys: [line.label],
        cells: cells(
          (one) => one.line !== null && members(line).includes(one.line),
          line.turned,
        ),
      }));
    const owns = [
      ...new Set(
        entries.flatMap((o) =>
          o.line === null && o.own !== null ? [o.own] : [],
        ),
      ),
    ].sort(compareText);
    for (const own of owns)
      out.push({
        kind: 'own',
        keys: [named(rows.restBy!, own)],
        cells: cells((o) => o.line === null && o.own === own),
      });
    if (entries.some((o) => o.line === null && o.own === null))
      out.push({
        kind: 'rest',
        keys: [rows.rest],
        cells: cells((o) => o.line === null && o.own === null),
        bundles: readings.map(({ sorted }) => ({
          listed: hidden?.has(figures[0]!.columnId)
            ? []
            : sorted.bundles
                .filter((one) => one.per === per)
                .sort((a, b) => compareNumber(a.number, b.number))
                .map(({ number, day, value }) => ({
                  number,
                  day,
                  value: writer.say(
                    figures[0]!.columnId,
                    per,
                    sourceExact(value),
                  ),
                })),
          all: sorted.bundleCount.find((one) => one.per === per)?.all ?? 0,
        })),
      });
    if (choices.total !== undefined)
      out.push({ kind: 'total', keys: [null], cells: cells(() => true) });
    if (!balance || hidden?.has(figures[0]!.columnId))
      return { per, rows: out };
    const id = figures[0]!.columnId;
    const say = (value: Exact) => writer.say(id, per, value);
    const balances = readings.map(({ sorted, opening = [], closing = [] }) => {
      const mine = (all: readonly SortedLevel[]) =>
        new Map(
          all
            .filter((one) => one.per === per)
            .map((one) => [
              keyOf(one.keys),
              { keys: one.keys, net: sourceExact(one.net) },
            ]),
        );
      const [start, end] = [mine(opening), mine(closing)];
      const whole = (all: typeof start) =>
        [...all.values()].reduce<Exact>(
          (sum, one) => plus(sum, one.net),
          NOTHING,
        );
      const [first, last] = [whole(start), whole(end)];
      const moved = sorted.lines
        .filter((one) => one.figureId === id && one.per === per)
        .reduce<Exact>((sum, one) => plus(sum, sourceExact(one.net)), NOTHING);
      const each = balance.by.length
        ? [...new Map([...start, ...end]).entries()]
            .sort(([, a], [, b]) => compareKeys(a.keys, b.keys))
            .map(([key, { keys }]): SourceBalance => {
              const from = start.get(key)?.net ?? NOTHING;
              const to = end.get(key)?.net ?? NOTHING;
              return {
                keys: keys.map((one, i) => named(balance.by[i]!, one)),
                opening: say(from),
                movement: say(plus(to, minus(from))),
                closing: say(to),
              };
            })
        : [];
      return [
        ...each,
        {
          keys: null,
          opening: say(first),
          movement: say(moved),
          closing: say(last),
          // The closing was read, never worked out from the movement.
          ties: plus(first, moved).units === last.units,
        },
      ];
    });
    return { per, rows: out, balances };
  });
}
