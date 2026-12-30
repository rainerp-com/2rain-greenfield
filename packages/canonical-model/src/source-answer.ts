/**
 * BOOKS-ASK-1: figures as an answer that needs no arithmetic any more. For each
 * row its figure, the one of the other time, the difference and its share of the
 * whole; the largest first, and what did not fit added up as "others", so that
 * the parts always make the whole. Exact decimals; one currency or unit is never
 * added to another. It names no engine and no list.
 */
import type { SourceAmount, SourceCell } from './source-report-read.js';
import { sourceExact, sourceExactText } from './source-report-read.js';

/** A row as any report gives it. */
export interface AnswerRow {
  readonly kind: 'line' | 'sum' | 'own' | 'rest' | 'total' | 'group';
  /** Its names, in the order of the columns; null: not given. */
  readonly names: readonly (string | null)[];
  /** How to ask for this row alone. */
  readonly is?: Readonly<Record<string, unknown>>;
  /** What it stands for, by IDs, where `is` does not say it. */
  readonly id?: string;
  /** For each time, for each figure. */
  readonly cells: readonly (readonly SourceCell[])[];
  /** What nobody could sort, by its number, for the first time. */
  readonly unsorted?: readonly {
    readonly number: string;
    readonly day: string | null;
    readonly value: string;
  }[];
}
/** One figure of one row, as text with its currency or unit. */
export type AnswerFigure =
  | string
  | {
      readonly value: string;
      readonly before: string;
      readonly change: string;
      /** Of the whole difference, in percent. */
      readonly share?: string;
    }
  | { readonly value: string; readonly share: string };
export interface AnswerLine {
  readonly row: string | Readonly<Record<string, string>>;
  readonly kind?: 'sum' | 'total' | 'not sorted';
  readonly is?: Readonly<Record<string, unknown>>;
  readonly figures: Readonly<
    Record<string, AnswerFigure | readonly AnswerFigure[]>
  >;
  /** By figure: rows whose figure nobody knows; they are in no sum. */
  readonly rowsWithoutFigure?: Readonly<Record<string, number>>;
  readonly unsorted?: AnswerRow['unsorted'];
}
export interface AnswerTable {
  readonly rows: readonly AnswerLine[];
  readonly others?: { readonly rows: number } & Pick<AnswerLine, 'figures'>;
  readonly whole?: Pick<AnswerLine, 'figures' | 'rowsWithoutFigure'>;
  readonly next?: number;
  /** All rows in the order they are given in, for the check of a mark. */
  readonly ordered: readonly AnswerRow[];
  /** The `id` of each of the rows, where they have one. */
  readonly ids?: readonly (string | null)[];
}
export const NOT_SHOWN = 'Not shown to you';
export const NOT_GIVEN = 'Not given';

interface Exact {
  readonly units: bigint;
  readonly places: number;
}
const ZERO: Exact = { units: 0n, places: 0 };
const add = (a: Exact, b: Exact, sign = 1n): Exact => ({
  units: a.units + sign * b.units,
  places: Math.max(a.places, b.places),
});
const size = ({ units }: Exact) => (units < 0n ? -units : units);
/** Percent with one decimal, half away from zero; null where there is no whole. */
export function shareOf(part: Exact, whole: Exact): string | null {
  if (whole.units === 0n) return null;
  const negative = part.units < 0n !== whole.units < 0n && part.units !== 0n;
  const tenths = (size(part) * 2000n + size(whole)) / (2n * size(whole));
  return `${negative && tenths ? '-' : ''}${String(tenths / 10n)}.${String(tenths % 10n)} %`;
}

type Sums = ReadonlyMap<string | null, Exact>;
const sumsOf = (cell: SourceCell | undefined): Sums =>
  new Map(
    (cell?.amounts ?? []).map(({ per, value }) => [per, sourceExact(value)]),
  );
const plusAll = (all: readonly Sums[]): Sums => {
  const sum = new Map<string | null, Exact>();
  for (const one of all)
    for (const [per, value] of one)
      sum.set(per, add(sum.get(per) ?? ZERO, value));
  return sum;
};
const turn = (cell: SourceCell): SourceCell => ({
  ...cell,
  amounts: cell.amounts.map(({ per, value }): SourceAmount => {
    const { units, places } = sourceExact(value);
    return { per, value: sourceExactText({ units: -units, places }) };
  }),
});

export interface AnswerAsk {
  /** What stands over the names and over the figures. */
  readonly names: readonly string[];
  readonly figures: readonly string[];
  /** Two times: the second is the one to compare with. */
  readonly compared: boolean;
  /** The rows as they came; else the largest first, or the largest change. */
  readonly asItStands: boolean;
  /** Names that are days stand in their order. */
  readonly inOrder: boolean;
  readonly turned: boolean;
  readonly offset: number;
  readonly most: number;
}

export function answerTable(
  given: readonly AnswerRow[],
  ask: AnswerAsk,
): AnswerTable {
  const rows = ask.turned
    ? given.map((row) => ({ ...row, cells: row.cells.map((c) => c.map(turn)) }))
    : given;
  const totals = rows.filter(({ kind }) => kind === 'total');
  const parts = rows.filter(({ kind }) => kind !== 'total');
  const at = (row: AnswerRow, time: number, figure: number) =>
    row.cells[time]?.[figure];
  // Kept in one row, kept in all: a figure is a column.
  const kept = ask.figures.map((_, f) =>
    rows.some((row) => row.cells.some((cells) => cells[f]?.hidden)),
  );
  // Sum lines say again what other rows say: they are in no whole.
  const counted = parts.filter(({ kind }) => kind !== 'sum');
  const wholeOf = (time: number, figure: number): Sums =>
    totals.length
      ? plusAll(totals.map((row) => sumsOf(at(row, time, figure))))
      : plusAll(counted.map((row) => sumsOf(at(row, time, figure))));
  const wholes = ask.figures.map((_, f) => [wholeOf(0, f), wholeOf(1, f)]);
  const say = (per: string | null, value: Exact) =>
    `${sourceExactText(value)}${per ? ` ${per}` : ''}`;
  const figureOf = (
    figure: number,
    now: Sums,
    then: Sums,
    ofWhole: boolean,
  ): AnswerFigure | readonly AnswerFigure[] => {
    if (kept[figure]) return NOT_SHOWN;
    const [allNow, allThen] = wholes[figure]!;
    const pers = [
      ...new Set([...now.keys(), ...(ask.compared ? then.keys() : [])]),
    ].sort((a, b) => ((a ?? '') < (b ?? '') ? -1 : 1));
    // Money keeps its cents also where one side has nothing.
    const places = (per: string | null) =>
      Math.max(
        allNow!.get(per)?.places ?? 0,
        ask.compared ? (allThen!.get(per)?.places ?? 0) : 0,
      );
    const all = pers.map((per): AnswerFigure => {
      const like = (value: Exact) => ({
        ...value,
        places: Math.max(value.places, places(per)),
      });
      const value = like(now.get(per) ?? ZERO);
      if (!ask.compared) {
        const share = ofWhole ? shareOf(value, allNow!.get(per) ?? ZERO) : null;
        return share === null || share === '100.0 %'
          ? say(per, value)
          : { value: say(per, value), share };
      }
      const before = like(then.get(per) ?? ZERO);
      const change = add(value, before, -1n);
      const share = ofWhole
        ? shareOf(
            change,
            add(allNow!.get(per) ?? ZERO, allThen!.get(per) ?? ZERO, -1n),
          )
        : null;
      return {
        value: say(per, value),
        before: say(per, before),
        change: say(per, change),
        ...(share !== null && { share }),
      };
    });
    return all.length === 1 ? all[0]! : all;
  };
  const figuresOf = (
    now: (figure: number) => Sums,
    then: (figure: number) => Sums,
    ofWhole: boolean,
  ) =>
    Object.fromEntries(
      ask.figures.map((label, f) => [
        label,
        figureOf(f, now(f), then(f), ofWhole),
      ]),
    );
  const unknownOf = (all: readonly AnswerRow[]) => {
    const found = ask.figures.flatMap((label, f) => {
      const n = all.reduce(
        (sum, row) =>
          sum + row.cells.reduce((s, cells) => s + (cells[f]?.unknown ?? 0), 0),
        0,
      );
      return n && !kept[f] ? [[label, n] as const] : [];
    });
    return found.length ? { rowsWithoutFigure: Object.fromEntries(found) } : {};
  };
  // Shares say what a row is of the whole: not where rows are a statement.
  const shares = !ask.asItStands && counted.length > 1;
  const lineOf = (row: AnswerRow): AnswerLine => ({
    row:
      ask.names.length === 1
        ? (row.names[0] ?? NOT_GIVEN)
        : Object.fromEntries(
            ask.names.map((name, i) => [name, row.names[i] ?? NOT_GIVEN]),
          ),
    ...(row.kind === 'sum' && { kind: 'sum' as const }),
    ...(row.kind === 'rest' && { kind: 'not sorted' as const }),
    ...(row.is && { is: row.is }),
    figures: figuresOf(
      (f) => sumsOf(at(row, 0, f)),
      (f) => sumsOf(at(row, 1, f)),
      shares && row.kind !== 'sum',
    ),
    ...unknownOf([row]),
    ...(row.unsorted?.length && { unsorted: row.unsorted }),
  });
  const first = kept.findIndex((one) => !one);
  /** By how much a row counts: its change, else its figure. */
  const weight = (row: AnswerRow) => {
    const now = first < 0 ? new Map<null, Exact>() : sumsOf(at(row, 0, first));
    const then =
      first < 0 || !ask.compared
        ? new Map<null, Exact>()
        : sumsOf(at(row, 1, first));
    return new Map(
      [...new Set<string | null>([...now.keys(), ...then.keys()])].map(
        (per) => [
          per,
          size(
            add(
              (now as Sums).get(per) ?? ZERO,
              (then as Sums).get(per) ?? ZERO,
              -1n,
            ),
          ),
        ],
      ),
    );
  };
  // Amounts of two currencies are never set against each other: the first
  // currency by its letters decides, then the next.
  const pers = [
    ...new Set(parts.flatMap((row) => [...weight(row).keys()])),
  ].sort((a, b) => ((a ?? '') < (b ?? '') ? -1 : 1));
  const weights = new Map(parts.map((row) => [row, weight(row)]));
  const ordered =
    ask.asItStands || ask.inOrder
      ? parts
      : parts.toSorted((a, b) => {
          for (const per of pers) {
            const [x, y] = [a, b].map(
              (row) => weights.get(row)!.get(per) ?? 0n,
            ) as [bigint, bigint];
            if (x !== y) return x > y ? -1 : 1;
          }
          return 0;
        });
  const shown = ordered.slice(ask.offset, ask.offset + ask.most);
  const left = ordered
    .filter((row) => !shown.includes(row))
    .filter(({ kind }) => kind !== 'sum');
  const next = ask.offset + shown.length;
  return {
    ordered,
    rows: shown.map(lineOf),
    ...(left.length && {
      others: {
        rows: left.length,
        figures: figuresOf(
          (f) => plusAll(left.map((row) => sumsOf(at(row, 0, f)))),
          (f) => plusAll(left.map((row) => sumsOf(at(row, 1, f)))),
          shares,
        ),
      },
    }),
    ...((totals.length > 0 || !ask.asItStands) &&
      (ask.names.length > 0 || totals.length > 0) &&
      counted.length !== 0 && {
        whole: {
          figures: figuresOf(
            (f) => wholes[f]![0]!,
            (f) => wholes[f]![1]!,
            false,
          ),
          ...unknownOf(totals.length ? totals : counted),
        },
      }),
    ...(next < ordered.length && { next }),
    ...(shown.some(({ id }) => id !== undefined) && {
      ids: shown.map(({ id }) => id ?? null),
    }),
  };
}

/** Whether two sets of figures are the same amounts, by currency or unit. */
export function sameAmounts(a: SourceCell, b: SourceCell): boolean {
  const [x, y] = [sumsOf(a), sumsOf(b)];
  return [...new Set([...x.keys(), ...y.keys()])].every(
    (per) => (x.get(per)?.units ?? 0n) === (y.get(per)?.units ?? 0n),
  );
}
/** The amounts of several cells together. */
export const togetherCells = (all: readonly SourceCell[]): SourceCell => ({
  amounts: [...plusAll(all.map(sumsOf))].map(([per, value]) => ({
    per,
    value: sourceExactText(value),
  })),
  unknown: all.reduce((sum, one) => sum + one.unknown, 0),
  ...(all.some((one) => one.hidden) && { hidden: true as const }),
});
export const turnedCell = turn;
