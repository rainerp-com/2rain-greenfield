/**
 * BOOKS-REPORT-1: the reader of a report over what an engine lists. Pure: rows
 * in, lines out, in whole units. It reads no database and knows no engine.
 */
import type {
  EngineSource,
  SourceColumn,
  SourceCondition,
  SourceReportChoices,
} from './source-report.js';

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
}
export interface UnsortedBundle {
  readonly number: string;
  readonly day: string | null;
  readonly value: string;
}
export interface SourceReportRow {
  readonly kind: 'line' | 'sum' | 'own' | 'rest' | 'total' | 'group';
  /** The names of a row; one for a line, one for each column of a group. */
  readonly keys: readonly (string | null)[];
  /** For each period, for each figure. */
  readonly cells: readonly (readonly SourceCell[])[];
  /** What nobody could sort, by its number, for each period. */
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
  /** For each period. */
  readonly balances?: readonly (readonly SourceBalance[])[];
}
/** What was read for one period. */
export interface SourceReading {
  readonly rows: readonly SourceRow[];
  /** Where it stood before the first day and at the end of the last. */
  readonly opening?: readonly SourceRow[];
  readonly closing?: readonly SourceRow[];
}

/** Unsorted bundles that are listed; the others are counted. */
export const MOST_BUNDLES_LISTED = 50;
const SCALE = 18;
const SHIFT = 10n ** BigInt(SCALE);

interface Exact {
  readonly units: bigint;
  /** Decimal places as written, so that 25.00 stays 25.00. */
  readonly places: number;
}
const NOTHING: Exact = { units: 0n, places: 0 };
export function exactOf(text: string): Exact {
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
export function exactText({ units, places }: Exact): string {
  const all = (units < 0n ? -units : units).toString().padStart(SCALE + 1, '0');
  const whole = all.slice(0, -SCALE);
  const fraction = all.slice(-SCALE);
  const kept =
    fraction.slice(0, places) + fraction.slice(places).replace(/0+$/u, '');
  return `${units < 0n ? '-' : ''}${whole}${kept ? `.${kept}` : ''}`;
}

const addDays = (day: string, count: number) =>
  new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
const lastOfMonth = (day: string) => addDays(day, 1).endsWith('-01');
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
        ? addDays(monthsAway(`${end.slice(0, 7)}-01`, 1), -1)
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
  return { from: addDays(from, -days), through: addDays(from, -1) };
}

function fits(row: SourceRow, one: SourceCondition, today: string): boolean {
  const value = row[one.columnId] ?? null;
  switch (one.kind) {
    case 'oneOf':
      return value !== null && one.values.includes(value);
    case 'noneOf':
      return value === null || !one.values.includes(value);
    case 'empty':
      return value === null;
    case 'filled':
      return value !== null;
    case 'withinDays':
      return value !== null && value <= addDays(today, one.days);
  }
}
const fitsAll = (
  row: SourceRow,
  all: readonly SourceCondition[],
  today: string,
) => all.every((one) => fits(row, one, today));

type Show = SourceReportChoices['figures'][number]['show'];
/** What one movement adds to a figure. What takes an earlier one back is taken
 * off on the side where that one stood. */
function shown(value: Exact, show: Show, takenBack: boolean): Exact | null {
  if (show === 'net') return value;
  const came = value.units > 0n !== takenBack;
  if (value.units === 0n || came !== (show === 'in')) return null;
  return show === 'in' ? value : minus(value);
}

/** Adds up one figure, for each currency or unit apart. */
class Sum {
  readonly #by = new Map<string | null, Exact>();
  #unknown = 0;
  add(per: string | null, value: Exact) {
    this.#by.set(per, plus(this.#by.get(per) ?? NOTHING, value));
  }
  miss(count = 1) {
    this.#unknown += count;
  }
  cell(): SourceCell {
    return {
      amounts: [...this.#by]
        .sort(([a], [b]) => compareText(a, b))
        .map(([per, value]) => ({ per, value: exactText(value) })),
      unknown: this.#unknown,
    };
  }
}
/** Code-point order; what has no answer stands last. */
const compareText = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;
const keyOf = (keys: readonly (string | null)[]) => JSON.stringify(keys);

export interface SourceReportInput {
  readonly source: EngineSource;
  readonly choices: SourceReportChoices;
  readonly today: string;
  readonly readings: readonly SourceReading[];
}

export function readSourceReport(input: SourceReportInput): SourceReportPart[] {
  return input.choices.rows.kind === 'by' ? grouped(input) : statement(input);
}

function labelsOf(source: EngineSource) {
  const columns = new Map(source.columns.map((c) => [c.columnId, c]));
  return (id: string, value: string | null) =>
    value === null
      ? null
      : (columns.get(id)?.options?.find((o) => o.id === value)?.label ?? value);
}
const columnOf = (source: EngineSource, id: string): SourceColumn => {
  const column = source.columns.find((c) => c.columnId === id);
  if (!column) throw new Error('A report names a column its source lacks');
  return column;
};
const isBack = (source: EngineSource, row: SourceRow) =>
  source.takenBackColumnId !== undefined &&
  row[source.takenBackColumnId] === 'yes';

function grouped({
  source,
  choices,
  today,
  readings,
}: SourceReportInput): SourceReportPart[] {
  const { rows, figures } = choices;
  if (rows.kind !== 'by') return [];
  const named = labelsOf(source);
  const blank = () => readings.map(() => figures.map(() => new Sum()));
  const total = blank();
  const groups = new Map<string, { keys: (string | null)[]; sums: Sum[][] }>();
  readings.forEach((reading, at) => {
    for (const row of reading.rows) {
      if (!fitsAll(row, choices.keep, today)) continue;
      const keys = rows.columns.map((c) => row[c.columnId] ?? null);
      const id = keyOf(keys);
      const group = groups.get(id) ?? { keys, sums: blank() };
      groups.set(id, group);
      figures.forEach((figure, i) => {
        const column = columnOf(source, figure.columnId);
        const text = row[figure.columnId] ?? null;
        for (const sums of [group.sums, total]) {
          if (text === null) sums[at]![i]!.miss();
          else {
            const value = shown(
              exactOf(text),
              figure.show,
              isBack(source, row),
            );
            // Nothing on this side is a 0, not something nobody knows.
            sums[at]![i]!.add(
              column.per ? (row[column.per] ?? null) : null,
              value ?? { units: 0n, places: exactOf(text).places },
            );
          }
        }
      });
    }
  });
  const cells = (sums: Sum[][]) => sums.map((all) => all.map((s) => s.cell()));
  return [
    {
      per: null,
      rows: [
        ...[...groups.values()]
          .sort((a, b) => {
            for (const [i, key] of a.keys.entries()) {
              const order = compareText(key, b.keys[i]!);
              if (order) return order;
            }
            return 0;
          })
          .map(({ keys, sums }): SourceReportRow => ({
            kind: 'group',
            keys: keys.map((key, i) => named(rows.columns[i]!.columnId, key)),
            cells: cells(sums),
          })),
        {
          kind: 'total',
          keys: rows.columns.map(() => null),
          cells: cells(total),
        },
      ],
    },
  ];
}

/** One amount in one place of a statement. */
interface Sorted {
  /** The ID of a line, or null: what fits none. */
  readonly line: string | null;
  /** The answer it stands under when it fits no line. */
  readonly own: string | null;
  readonly takenBack: boolean;
  readonly value: Exact;
  /** Nobody can say what it was for: listed by its number. */
  readonly bundle?: { readonly number: string; readonly day: string | null };
}

function statement(input: SourceReportInput): SourceReportPart[] {
  const { source, choices, today, readings } = input;
  const { rows, figures, balance } = choices;
  if (rows.kind !== 'lines') return [];
  const figureId = [...new Set(figures.map((f) => f.columnId))];
  const per = columnOf(source, figureId[0]!).per;
  const partOf = (row: SourceRow) => (per ? (row[per] ?? null) : null);
  const kept = (row: SourceRow) => fitsAll(row, choices.keep, today);
  const parts = new Set<string | null>();
  for (const { rows: read, opening = [], closing = [] } of readings) {
    for (const row of [...opening, ...closing])
      if (kept(row)) parts.add(partOf(row));
    for (const row of read) if (kept(row)) parts.add(partOf(row));
  }
  const place = (row: SourceRow) => {
    const line = rows.lines.find(
      (l) => l.kind === 'sorted' && fitsAll(row, l.when, today),
    );
    return {
      line: line?.lineId ?? null,
      own: line || !rows.restBy ? null : (row[rows.restBy] ?? null),
    };
  };
  const valueOf = (row: SourceRow, id: string) => {
    const text = row[id] ?? null;
    return text === null ? null : exactOf(text);
  };
  /** Every amount of one figure column of one period, sorted. */
  const sort = (
    read: readonly SourceRow[],
    part: string | null,
    id: string,
  ): { sorted: Sorted[]; unknown: Map<string, number> } => {
    const unknown = new Map<string, number>();
    const miss = (at: { line: string | null; own: string | null }) => {
      const key = keyOf([at.line, at.own]);
      unknown.set(key, (unknown.get(key) ?? 0) + 1);
    };
    const mine = read.filter((row) => partOf(row) === part);
    if (!rows.against)
      return {
        unknown,
        sorted: mine.filter(kept).flatMap((row) => {
          const value = valueOf(row, id);
          if (value)
            return [{ ...place(row), value, takenBack: isBack(source, row) }];
          miss(place(row));
          return [];
        }),
      };
    const bundles = new Map<string, SourceRow[]>();
    for (const row of mine) {
      const number = row[source.bundleColumnId!] ?? null;
      if (number === null) throw new Error('A row names no bundle');
      const together = bundles.get(number);
      if (together) together.push(row);
      else bundles.set(number, [row]);
    }
    const sorted: Sorted[] = [];
    for (const [number, all] of bundles) {
      const chosen = all.filter(kept);
      if (!chosen.length) continue;
      const known = chosen.map((row) => valueOf(row, id));
      if (known.includes(null)) {
        miss({ line: null, own: null });
        continue;
      }
      const moved = known.reduce<Exact>((sum, v) => plus(sum, v!), NOTHING);
      // Between the rows that count themselves: nothing came and nothing went.
      if (moved.units === 0n) continue;
      const takenBack = isBack(source, chosen[0]!);
      const against = new Map<
        string,
        { line: string | null; own: string | null; value: Exact }
      >();
      const signs = new Set<boolean>();
      let brought = NOTHING;
      let whole = true;
      for (const row of all) {
        if (kept(row)) continue;
        const value = valueOf(row, id);
        if (!value) {
          whole = false;
          continue;
        }
        if (value.units === 0n) continue;
        const at = place(row);
        const key = keyOf([at.line, at.own]);
        const one = minus(value);
        signs.add(one.units > 0n);
        brought = plus(brought, one);
        against.set(key, {
          ...at,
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
        for (const one of against.values()) sorted.push({ ...one, takenBack });
      else
        sorted.push({
          line: null,
          own: null,
          value: moved,
          takenBack,
          bundle: {
            number,
            day: source.dayColumnId
              ? (chosen[0]![source.dayColumnId] ?? null)
              : null,
          },
        });
    }
    return { sorted, unknown };
  };
  return [...parts].sort(compareText).map((part): SourceReportPart => {
    const read = readings.map(
      (reading) =>
        new Map(figureId.map((id) => [id, sort(reading.rows, part, id)])),
    );
    const cellsWhere = (
      chosen: (one: Pick<Sorted, 'line' | 'own'>) => boolean,
    ) =>
      read.map((byFigure) =>
        figures.map((figure) => {
          const sum = new Sum();
          const { sorted, unknown } = byFigure.get(figure.columnId)!;
          for (const one of sorted) {
            if (!chosen(one)) continue;
            const value = shown(one.value, figure.show, one.takenBack);
            sum.add(part, value ?? { units: 0n, places: one.value.places });
          }
          for (const [key, count] of unknown) {
            const [line, own] = JSON.parse(key) as [
              string | null,
              string | null,
            ];
            if (chosen({ line, own })) sum.miss(count);
          }
          return sum;
        }),
      );
    const finish = (sums: Sum[][]) =>
      sums.map((all) =>
        all.map((sum) => {
          const cell = sum.cell();
          return cell.amounts.length || cell.unknown
            ? cell
            : { amounts: [{ per: part, value: zero }], unknown: 0 };
        }),
      );
    // A zero is written like the other figures of the part.
    const written = read.flatMap((byFigure) =>
      [...byFigure.values()].flatMap(({ sorted }) =>
        sorted.map((one) => one.value.places),
      ),
    );
    const zero = exactText({ units: 0n, places: Math.max(0, ...written) });
    const entries = read.flatMap((byFigure) =>
      [...byFigure.values()].flatMap(({ sorted, unknown }) => [
        ...sorted.filter((one) => one.value.units !== 0n),
        ...[...unknown.keys()].map((key) => {
          const [line, own] = JSON.parse(key) as [string | null, string | null];
          return { line, own };
        }),
      ]),
    );
    const filled = (ids: readonly string[]) =>
      !rows.onlyFilled ||
      entries.some((one) => one.line !== null && ids.includes(one.line));
    const shownLines = rows.lines.filter((line) =>
      filled(line.kind === 'sum' ? line.of : [line.lineId]),
    );
    const out: SourceReportRow[] = shownLines.map((line) => ({
      kind: line.kind === 'sum' ? ('sum' as const) : ('line' as const),
      keys: [line.label],
      cells: finish(
        cellsWhere(({ line: at }) =>
          at === null
            ? false
            : line.kind === 'sum'
              ? line.of.includes(at)
              : line.lineId === at,
        ),
      ),
    }));
    const named = labelsOf(source);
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
        cells: finish(cellsWhere((o) => o.line === null && o.own === own)),
      });
    if (entries.some((o) => o.line === null && o.own === null))
      out.push({
        kind: 'rest',
        keys: [rows.rest],
        cells: finish(cellsWhere((o) => o.line === null && o.own === null)),
        bundles: read.map((byFigure) => {
          const all = byFigure
            .get(figureId[0]!)!
            .sorted.flatMap((o) =>
              o.bundle ? [{ ...o.bundle, value: exactText(o.value) }] : [],
            )
            .sort((a, b) => compareNumber(a.number, b.number));
          return { listed: all.slice(0, MOST_BUNDLES_LISTED), all: all.length };
        }),
      });
    const total = cellsWhere(() => true);
    out.push({ kind: 'total', keys: [null], cells: finish(total) });
    if (!balance) return { per: part, rows: out };
    const id = figureId[0]!;
    const balances = readings.map((reading, at) => {
      const levels = (read_: readonly SourceRow[]) => {
        const by = new Map<string, { keys: (string | null)[]; value: Exact }>();
        let whole = NOTHING;
        for (const row of read_) {
          if (partOf(row) !== part || !kept(row)) continue;
          const value = valueOf(row, id);
          if (!value) throw new Error('Where it stood is not known');
          const keys = balance.by.map((column) => row[column] ?? null);
          const key = keyOf(keys);
          by.set(key, {
            keys,
            value: plus(by.get(key)?.value ?? NOTHING, value),
          });
          whole = plus(whole, value);
        }
        return { by, whole };
      };
      const [start, end] = [
        levels(reading.opening ?? []),
        levels(reading.closing ?? []),
      ];
      const moved = read[at]!.get(id)!.sorted.reduce<Exact>(
        (sum, one) => plus(sum, one.value),
        NOTHING,
      );
      const places = Math.max(
        start.whole.places,
        end.whole.places,
        moved.places,
      );
      const say = (value: Exact) => exactText({ ...value, places });
      const each = balance.by.length
        ? [...new Map([...start.by, ...end.by])]
            .sort(([, a], [, b]) => {
              for (const [i, key] of a.keys.entries()) {
                const order = compareText(key, b.keys[i]!);
                if (order) return order;
              }
              return 0;
            })
            .map(([key, { keys }]): SourceBalance => {
              const [from, to] = [start, end].map(
                (level) => level.by.get(key)?.value ?? NOTHING,
              ) as [Exact, Exact];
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
          opening: say(start.whole),
          movement: say(moved),
          closing: say(end.whole),
          // The closing was read, never worked out from the movement.
          ties: plus(start.whole, moved).units === end.whole.units,
        },
      ];
    });
    return { per: part, rows: out, balances };
  });
}
/** Numbers in their order, "9" before "10"; other names by their letters. */
const compareNumber = (a: string, b: string) =>
  /^\d+$/u.test(a) && /^\d+$/u.test(b)
    ? a.length - b.length || compareText(a, b)
    : compareText(a, b);
