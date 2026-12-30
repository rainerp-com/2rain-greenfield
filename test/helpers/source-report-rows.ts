/**
 * BOOKS-REPORT-1: the first step of a report over a source, over rows at hand
 * and in whole units: what the database does in one statement
 * (`source-report-sql.ts`), written a second time and another way. The figures
 * worked out by hand are held against this one, and three hundred made-up
 * reports hold the two against each other. The program does not use it.
 */
import {
  conditionTruth,
  type BoundCondition,
} from '../../packages/canonical-model/src/condition.js';
import type { EngineSourceDeclaration } from '../../packages/canonical-model/src/engine-sources.js';
import {
  compareNumber,
  dayColumnOf,
  figureColumnsOf,
  MOST_BUNDLES_LISTED,
  RECORD_MARK,
  sourceColumn,
  sourceExact,
  sourceExactText,
  type SortedLevel,
  type SourcePeriod,
  type SourceRow,
  type SourceSorted,
  type UnsortedBundle,
} from '../../packages/canonical-model/src/source-report-read.js';
import {
  perOf,
  ROWS_COLUMN,
  type SourceReportChoices,
} from '../../packages/canonical-model/src/source-report.js';

type Exact = ReturnType<typeof sourceExact>;
const NOTHING: Exact = { units: 0n, places: 0 };
const plus = (a: Exact, b: Exact): Exact => ({
  units: a.units + b.units,
  places: Math.max(a.places, b.places),
});
const minus = (a: Exact): Exact => ({ units: -a.units, places: a.places });
const compareText = (a: string | null, b: string | null) =>
  a === b ? 0 : a === null ? 1 : b === null ? -1 : a < b ? -1 : 1;

/** Whether a row is meant; every row is when nothing is asked. */
function fits(
  source: EngineSourceDeclaration,
  row: SourceRow,
  condition: BoundCondition | undefined,
  today: string,
): boolean {
  if (!condition) return true;
  return (
    conditionTruth(
      condition.where,
      (operand) => {
        const id = operand.kind === 'engine' ? operand.valueId : '';
        const text = row[id] || null;
        const { value } = sourceColumn(source, id);
        if (text === null) return null;
        switch (value.kind) {
          case 'date':
            return { kind: 'date', value: text };
          case 'yesNo':
            return { kind: 'boolean', value: text === 'yes' };
          case 'money':
          case 'quantity':
          case 'count':
            return {
              kind: 'decimal',
              value: sourceExactText({ ...sourceExact(text), places: 0 }),
              precision: 38,
              scale: 18,
              currency:
                value.kind !== 'money'
                  ? null
                  : typeof value.currency === 'string'
                    ? value.currency
                    : (row[value.currency.columnId] ?? null),
              unit: null,
            };
          default:
            return { kind: 'text', value: text };
        }
      },
      today,
    ) === 'true'
  );
}
/** What a row is sorted and grouped by in this column. */
function keyIn(
  source: EngineSourceDeclaration,
  id: string,
  row: SourceRow,
): string | null {
  const own = row[id] || null;
  const { value } = sourceColumn(source, id);
  if (value.kind !== 'record' || own === null) return own;
  return `${(value.title && row[value.title.columnId]) ?? ''}${RECORD_MARK}${own}`;
}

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
    return fits(source, row, keep, today);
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
      const keys = into.columns.map((c) => keyIn(source, c.columnId, row));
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
      (l) => l.kind === 'sorted' && fits(source, row, l.when, today),
    );
    return [
      line?.lineId ?? null,
      line || !into.restBy ? null : keyIn(source, into.restBy, row),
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
      const number = row[source.together!.columnId] ?? null;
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
        {
          keys: [string | null, string | null];
          value: Exact;
          signs: Set<boolean>;
        }
      >();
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
        brought = plus(brought, one);
        against.set(key, {
          keys,
          value: plus(against.get(key)?.value ?? NOTHING, one),
          signs: (against.get(key)?.signs ?? new Set<boolean>()).add(
            one.units > 0n,
          ),
        });
      }
      // Of several entries together: what only passed between them went nowhere.
      const { several } = source.together!;
      if (several && new Set(all.map((row) => row[several] || null)).size > 1)
        for (const [key, { value }] of against)
          if (value.units === 0n) against.delete(key);
      const signs = new Set(
        [...against.values()].flatMap((one) => [...one.signs]),
      );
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
            number: chosen[0]![source.together!.columnId]!,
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
    if (!fits(input.source, row, input.choices.keep, input.today)) continue;
    const text = row[id!] ?? null;
    if (text === null) throw new Error('Where it stood is not known');
    const unit =
      per === null || typeof per === 'string'
        ? per
        : (row[per.columnId] ?? null);
    const keys = by.map((column) => keyIn(input.source, column, row));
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
