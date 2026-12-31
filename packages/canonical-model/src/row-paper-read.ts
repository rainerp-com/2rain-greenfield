/**
 * YEAR-SLIPS-1: the second step of the papers of a report. The database added
 * the rows up in groups (`source-report-sql.ts`), as for the page; here the
 * groups are put together by the RECORD of the first column, by its own ID and
 * never by what it is called, and what gets no paper is counted and added up
 * beside them. Papers, what is left out and the total come out of one answer.
 */
import type { EngineSourceDeclaration } from './engine-sources.js';
import type { SourceReportChoices } from './source-report.js';
import {
  RECORD_MARK,
  sourceExact,
  sourceExactText,
  type SortedGroup,
  type SourceRecord,
} from './source-report-read.js';
import { answersThereAre } from './source-condition.js';

/** A sum of one figure of the report, by its place there, in one currency or
 * unit. */
export interface PaperSum {
  readonly f: number;
  readonly per: string | null;
  readonly v: string;
}
export interface RowPaperLine {
  /** The answers of the further columns, by name; null: none is given. */
  readonly keys: readonly (string | null)[];
  readonly sums: readonly PaperSum[];
}
export interface RowPaperRow {
  readonly record: SourceRecord;
  readonly title: string;
  /** Over the whole time. */
  readonly sums: readonly PaperSum[];
  /** Divided by the further columns; none where the report has no others. */
  readonly lines: readonly RowPaperLine[];
}
export type ApartKind = 'below' | 'otherType' | 'noRecord';
export interface RowPapersApart {
  readonly kind: ApartKind;
  readonly rows: readonly { readonly record?: SourceRecord; title: string }[];
  readonly sums: readonly PaperSum[];
}
export interface RowPapersRead {
  readonly papers: readonly RowPaperRow[];
  readonly apart: readonly RowPapersApart[];
  readonly total: readonly PaperSum[];
  /** Whose figures nobody knows all of: there is no paper of any then. */
  readonly unknown: readonly string[];
}

export const NO_NAME = 'A record with no name';
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const compareRecords = (a: SourceRecord, b: SourceRecord): number =>
  compare(a.typeId, b.typeId) || compare(a.recordId, b.recordId);

const recordIn = (key: string | null): SourceRecord | null => {
  const [typeId, recordId] = key?.split(RECORD_MARK)[1]?.split(' ') ?? [];
  return typeId && recordId ? { typeId, recordId } : null;
};
const titleIn = (key: string) => key.split(RECORD_MARK)[0]!;

/** Exact sums by figure and currency or unit, written with the places the
 * amounts of that currency were written with. */
class Sums {
  readonly #all = new Map<string, bigint>();
  constructor(
    private readonly places: Map<string, number>,
    private readonly money: ReadonlySet<number>,
  ) {}
  add(f: number, per: string | null, text: string) {
    const one = sourceExact(text);
    const key = JSON.stringify([f, per]);
    this.#all.set(key, (this.#all.get(key) ?? 0n) + one.units);
    if (this.money.has(f)) {
      const at = per ?? '';
      this.places.set(at, Math.max(this.places.get(at) ?? 0, one.places));
    }
  }
  units(f: number) {
    return [...this.#all].flatMap(([key, units]) => {
      const [figure, per] = JSON.parse(key) as [number, string | null];
      return figure === f ? [{ per, units }] : [];
    });
  }
  written(): PaperSum[] {
    return [...this.#all]
      .map(([key, units]) => {
        const [f, per] = JSON.parse(key) as [number, string | null];
        return {
          f,
          per,
          v: sourceExactText({
            units,
            places: this.money.has(f) ? (this.places.get(per ?? '') ?? 0) : 0,
          }),
        };
      })
      .sort((a, b) => a.f - b.f || compare(a.per ?? '', b.per ?? ''));
  }
}

export function composeRowPapers({
  source,
  choices,
  groups,
  typeId,
}: {
  readonly source: EngineSourceDeclaration;
  readonly choices: SourceReportChoices;
  readonly groups: readonly SortedGroup[];
  /** The record type the layout is for. */
  readonly typeId: string;
}): RowPapersRead {
  const { rows, figures, papers } = choices;
  if (rows.kind !== 'by' || !papers)
    throw new Error('This report makes no papers');
  const columns = new Map(source.columns.map((c) => [c.columnId, c]));
  const money = new Set(
    figures.flatMap(({ columnId }, f) =>
      columns.get(columnId)?.value.kind === 'money' ? [f] : [],
    ),
  );
  const places = new Map<string, number>();
  const sums = () => new Sums(places, money);
  /** An answer of a further column: how it is told apart, and its name. */
  const named = (key: string | null, columnId: string) => {
    if (key === null) return { id: '', name: null };
    const record = recordIn(key);
    if (record)
      return {
        id: `${record.typeId} ${record.recordId}`,
        name: titleIn(key) || NO_NAME,
      };
    const column = columns.get(columnId);
    return {
      id: key,
      name:
        (column &&
          answersThereAre(column)?.find((o) => o.optionId === key)?.label) ??
        key,
    };
  };
  interface Row {
    readonly record: SourceRecord | null;
    title: string | null;
    readonly sums: Sums;
    readonly lines: Map<string, { keys: (string | null)[]; sums: Sums }>;
    unknown: number;
  }
  const found = new Map<string, Row>();
  const total = sums();
  for (const group of groups) {
    const [first = null, ...further] = group.keys;
    const record = recordIn(first);
    const id = record ? `${record.typeId} ${record.recordId}` : '';
    const row: Row = found.get(id) ?? {
      record,
      title: null,
      sums: sums(),
      lines: new Map(),
      unknown: 0,
    };
    found.set(id, row);
    // One record may be called otherwise in another row: the first by letters.
    const title = first === null ? null : titleIn(first);
    if (title && (row.title === null || title < row.title)) row.title = title;
    const names = further.map((key, i) =>
      named(key, rows.columns[i + 1]!.columnId),
    );
    const lineId = JSON.stringify(names.map((one) => one.id));
    const line = row.lines.get(lineId) ?? {
      keys: names.map(({ name }) => name),
      sums: sums(),
    };
    names.forEach(({ name }, i) => {
      if (name !== null && (line.keys[i] === null || name < line.keys[i]!))
        line.keys[i] = name;
    });
    row.lines.set(lineId, line);
    figures.forEach(({ columnId, show }, f) => {
      if (group.figureId !== columnId) return;
      row.unknown += group.unknown;
      // A group in which nothing is known has no amount at all.
      if (group.per === null && group.unknown && !sourceExact(group.net).units)
        return;
      for (const into of [total, row.sums, line.sums])
        into.add(f, group.per, group[show]);
    });
  }
  const { least } = papers;
  const below = ({ sums: own }: Row): boolean => {
    if (!least) return false;
    const all = own.units(least.figure);
    const wanted = least.currency;
    // An amount in another currency is not held against this one: it stays.
    if (
      wanted !== undefined &&
      all.some(({ per, units }) => per !== wanted && units !== 0n)
    )
      return false;
    const size = all
      .filter(({ per }) => wanted === undefined || per === wanted)
      .reduce((sum, { units }) => sum + units, 0n);
    return (size < 0n ? -size : size) < sourceExact(least.amount).units;
  };
  const kindOf = (row: Row): ApartKind | null =>
    row.record === null
      ? 'noRecord'
      : row.record.typeId !== typeId
        ? 'otherType'
        : below(row)
          ? 'below'
          : null;
  const nameOf = (row: Row) =>
    row.record ? row.title || NO_NAME : 'No record is given';
  const all = [...found.values()].sort((a, b) =>
    a.record && b.record
      ? compareRecords(a.record, b.record)
      : a.record
        ? -1
        : 1,
  );
  const apart = (['below', 'otherType', 'noRecord'] as const).flatMap(
    (kind): RowPapersApart[] => {
      const mine = all.filter((row) => kindOf(row) === kind);
      if (!mine.length) return [];
      const added = sums();
      for (const row of mine)
        for (const { f, per, v } of row.sums.written()) added.add(f, per, v);
      return [
        {
          kind,
          rows: mine.map((row) => ({
            ...(row.record && { record: row.record }),
            title: nameOf(row),
          })),
          sums: added.written(),
        },
      ];
    },
  );
  const compareKeys = (
    a: readonly (string | null)[],
    b: readonly (string | null)[],
  ) => {
    for (const [i, key] of a.entries()) {
      const other = b[i] ?? null;
      if (key === other) continue;
      return key === null ? 1 : other === null ? -1 : compare(key, other);
    }
    return 0;
  };
  return {
    papers: all.flatMap((row): RowPaperRow[] =>
      kindOf(row) !== null
        ? []
        : [
            {
              record: row.record!,
              title: nameOf(row),
              sums: row.sums.written(),
              lines:
                rows.columns.length < 2
                  ? []
                  : [...row.lines]
                      .sort(
                        ([x, a], [y, b]) =>
                          compareKeys(a.keys, b.keys) || compare(x, y),
                      )
                      .map(([, { keys, sums: own }]) => ({
                        keys,
                        sums: own.written(),
                      })),
            },
          ],
    ),
    apart,
    total: total.written(),
    unknown: all.filter(({ unknown }) => unknown > 0).map(nameOf),
  };
}
