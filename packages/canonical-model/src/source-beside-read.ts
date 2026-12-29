/**
 * REPORT-TWO-1: the second step of a report with two sides. The database put
 * both under each other and added them up (`source-beside-sql.ts`); here it is
 * said of each cell what stands there and what is worked out between the two.
 * A difference is worked out only where both sides are known, whole and in one
 * unit; totals are worked out from the totals. Figures are exact decimals.
 */
import type { EngineSourceDeclaration } from './engine-sources.js';
import type { SourceReportChoices } from './source-report.js';
import {
  answerLabel,
  recordOf,
  sourceExact,
  sourceExactText,
  type SourceAmount,
  type SourceAsk,
  type SourceRecord,
} from './source-report-read.js';

/** What the database gives for one key, one pair and one currency or unit. */
export interface BesideSum {
  /** A row; the rows without an answer in one column, whose place is the one
   * key; or all of them. */
  readonly what: 'row' | 'none' | 'total';
  readonly keys: readonly (string | null)[];
  /** The names of the keys, as a person reads them. */
  readonly labels: readonly (string | null)[];
  /** Not empty: it stands apart from the other side, with why, and how many
   * records of each side the word is the name of. */
  readonly apart: string;
  readonly why: 'empty' | 'several' | null;
  readonly called: Readonly<Record<Side, number>>;
  readonly pair: number;
  readonly per: string | null;
  readonly ours: BesideHalf;
  readonly theirs: BesideHalf;
}
export interface BesideHalf {
  readonly value: string;
  /** Rows that stand here, and those of them whose figure nobody knows. */
  readonly rows: number;
  readonly unknown: number;
}
export interface BesideCount {
  /** Every row there is, and how many stand on one side only. */
  readonly all: number;
  readonly onlyOurs: number;
  readonly onlyTheirs: number;
  /** Rows that nobody can set against the other side. */
  readonly apart: number;
}
export interface BesideReading {
  readonly sums: readonly BesideSum[];
  readonly count: BesideCount;
  readonly asks?: readonly {
    readonly columnId: string;
    readonly answers: readonly (readonly [
      key: string | null,
      label: string | null,
    ])[];
  }[];
}

/** Why no figure stands in a cell. */
export type NoFigure =
  /** The row is not on this side. */
  | 'notThere'
  /** It may be there, but this person is not shown all of this side. */
  | 'notShown'
  /** Its figure is kept from this person, or could be told by it. */
  | 'hidden'
  | 'unknown'
  /** The two stand in different currencies or units. */
  | 'units'
  /** A percent of 0. */
  | 'nothing'
  /** One of the two is not there. */
  | 'oneSide'
  /** A part of a side is not the side. */
  | 'partly'
  /** Its word is the name of several records, or it has none at all. */
  | 'several'
  | 'empty'
  /** The other side of such a row: it stands in a row of its own. */
  | 'apart';
export interface BesideCell {
  readonly amounts: readonly SourceAmount[];
  readonly none?: NoFigure;
  /** The units that are not subtracted, for `units`. */
  readonly pers?: readonly string[];
  /** Rows whose figure nobody knows: they are in no amount. */
  readonly unknown?: number;
  /** For `several`: how many records of each side are called by which words. */
  readonly called?: Readonly<Record<Side, number>> & { readonly word: string };
}
export interface BesidePair {
  readonly ours: BesideCell;
  readonly theirs: BesideCell;
  readonly difference: BesideCell;
  readonly ofOurs: BesideCell;
  readonly ofTheirs: BesideCell;
}
export interface BesideRow {
  readonly keys: readonly (string | null)[];
  /** The keys as the database gave them: a figure opens its rows by these. */
  readonly raw: readonly (string | null)[];
  readonly apart: string;
  readonly opens?: readonly (SourceRecord | null)[];
  readonly pairs: readonly BesidePair[];
}
export interface BesidePart {
  readonly rows: readonly BesideRow[];
  readonly total: readonly BesidePair[] | null;
  readonly count: BesideCount;
  readonly shown: number;
  /** What stands under a name for rows without an answer, by side. */
  readonly without: readonly {
    readonly name: string;
    readonly column: number;
    readonly side: Side;
    readonly pair: number;
    readonly per: string | null;
    readonly value: string;
    /** Of all of that side, in percent; null: that is 0. */
    readonly share: string | null;
  }[];
  readonly asks?: readonly SourceAsk[];
}

export type Side = 'ours' | 'theirs';
export interface BesideInput {
  readonly choices: SourceReportChoices;
  readonly ours: EngineSourceDeclaration;
  readonly theirs: EngineSourceDeclaration;
  readonly reading: BesideReading;
  /** Sides of which this person is not shown everything. */
  readonly partly: ReadonlySet<Side>;
  /** Figures kept from this person, by side and pair: “ours 0”. */
  readonly hidden: ReadonlySet<string>;
}
export const hiddenFigure = (side: Side, pair: number) =>
  `${side} ${String(pair)}`;

const none = (why: NoFigure, more: Partial<BesideCell> = {}): BesideCell => ({
  amounts: [],
  none: why,
  ...more,
});
const PERCENT_PLACES = 1;
/** a of b in percent, rounded half away from 0; the size of b counts, so that
 * the sign is that of a. Null: of nothing there is no percent. */
export function percentOf(a: string, b: string): string | null {
  const [x, y] = [sourceExact(a).units, sourceExact(b).units];
  if (y === 0n) return null;
  const size = (n: bigint) => (n < 0n ? -n : n);
  const scale = 10n ** BigInt(PERCENT_PLACES);
  const [top, under] = [size(x) * 100n * scale, size(y)];
  const whole = (top * 2n + under) / (under * 2n);
  const text = `${String(whole / scale)}.${String(whole % scale).padStart(PERCENT_PLACES, '0')}`;
  return x < 0n && whole !== 0n ? `-${text}` : text;
}
export function lessThat(a: string, b: string): string {
  const [x, y] = [sourceExact(a), sourceExact(b)];
  return sourceExactText({
    units: x.units - y.units,
    places: Math.max(x.places, y.places),
  });
}

/** Money of one currency is written alike everywhere in a report. */
function writer(sums: readonly BesideSum[], money: readonly boolean[]) {
  const places = new Map<string, number>();
  for (const { pair, per, ours, theirs } of sums)
    if (money[pair])
      for (const { value } of [ours, theirs])
        places.set(
          per ?? '',
          Math.max(places.get(per ?? '') ?? 0, sourceExact(value).places),
        );
  return (pair: number, per: string | null, value: string) =>
    sourceExactText({
      units: sourceExact(value).units,
      places: money[pair] ? (places.get(per ?? '') ?? 0) : 0,
    });
}

export function composeBeside({
  choices,
  ours,
  theirs,
  reading,
  partly,
  hidden,
}: BesideInput): BesidePart {
  const { rows, figures, beside, total } = choices;
  if (!beside || rows.kind !== 'by') throw new Error('A report of one side');
  const money = figures.map(
    ({ columnId }) =>
      ours.columns.find((c) => c.columnId === columnId)?.value.kind === 'money',
  );
  const say = writer(reading.sums, money);
  const nothing = beside.missingIsNothing;

  const pairOf = (all: readonly BesideSum[], at: number): BesidePair => {
    const lone = all.find((one) => one.apart !== '');
    const mine = all.filter((one) => one.pair === at);
    const there = (side: Side) =>
      mine.reduce((sum, one) => sum + one[side].rows, 0);
    const unknown = (side: Side) =>
      mine.reduce((sum, one) => sum + one[side].unknown, 0);
    /** Amounts that are known, by currency or unit. */
    const known = (side: Side) =>
      new Map(
        mine
          .filter((one) => one[side].rows > one[side].unknown)
          .map((one) => [one.per, one[side].value]),
      );
    const kept = (side: Side) => hidden.has(hiddenFigure(side, at));
    const [a, b] = [known('ours'), known('theirs')];
    // Missing is nothing only where the company says so, and only where this
    // person is shown all there is: else nobody knows whether it is missing.
    const isNothing = (side: Side) =>
      there(side) === 0 &&
      !lone &&
      !partly.has(side) &&
      nothing?.[side] === true;
    const zeros = (of: ReadonlyMap<string | null, string>) =>
      new Map([...of.keys()].map((per) => [per, '0'] as const));
    const left = isNothing('ours') ? zeros(b) : a;
    const right = isNothing('theirs') ? zeros(a) : b;
    const cell = (
      side: Side,
      values: ReadonlyMap<string | null, string>,
    ): BesideCell => {
      if (kept(side)) return none('hidden');
      if (there(side) === 0 && lone) return none('apart');
      if (there(side) === 0 && !isNothing(side))
        return none(partly.has(side) ? 'notShown' : 'notThere');
      const count = unknown(side);
      return values.size
        ? {
            amounts: [...values].map(([per, value]) => ({
              per,
              value: say(at, per, value),
            })),
            ...(count > 0 && { unknown: count }),
          }
        : none('unknown', { unknown: count });
    };
    const shown = { ours: cell('ours', left), theirs: cell('theirs', right) };
    const both = [shown.ours, shown.theirs];
    const why = both.some((one) => one.none === 'hidden')
      ? none('hidden')
      : partly.size
        ? none('partly')
        : lone
          ? lone.why === 'several'
            ? none('several', {
                called: {
                  ...lone.called,
                  word: lone.keys.map((key) => key ?? '').join(' · '),
                },
              })
            : none('empty')
          : both.some((one) => one.none === 'notThere')
            ? none('oneSide')
            : both.some((one) => one.none === 'unknown' || one.unknown)
              ? none('unknown')
              : null;
    if (why) return { ...shown, difference: why, ofOurs: why, ofTheirs: why };
    // Only what stands on both sides in one unit is subtracted; a unit that is
    // on one side alone, beside another on the other, is not.
    const apart = [...new Set([...left.keys(), ...right.keys()])].filter(
      (per) => !left.has(per) || !right.has(per),
    );
    if (apart.length) {
      const named = none('units', {
        pers: [...new Set([...left.keys(), ...right.keys()])].map(
          (per) => per ?? 'no unit',
        ),
      });
      return { ...shown, difference: named, ofOurs: named, ofTheirs: named };
    }
    const worked = [...left].map(([per, value]) => ({
      per,
      ours: value,
      theirs: right.get(per)!,
      difference: lessThat(value, right.get(per)!),
    }));
    const percent = (side: Side): BesideCell => {
      const amounts = worked.map((one) => ({
        per: worked.length > 1 ? one.per : null,
        value: percentOf(one.difference, one[side]),
      }));
      return amounts.every((one) => one.value === null)
        ? none('nothing')
        : {
            amounts: amounts.flatMap((one) =>
              one.value === null ? [] : [{ per: one.per, value: one.value }],
            ),
          };
    };
    return {
      ...shown,
      difference: {
        amounts: worked.map((one) => ({
          per: one.per,
          value: say(at, one.per, one.difference),
        })),
      },
      ofOurs: percent('ours'),
      ofTheirs: percent('theirs'),
    };
  };
  const pairsOf = (all: readonly BesideSum[]) =>
    figures.map((_, at) => pairOf(all, at));

  const byKey = new Map<string, BesideSum[]>();
  for (const one of reading.sums) {
    if (one.what !== 'row') continue;
    const key = JSON.stringify([one.keys, one.apart]);
    byKey.set(key, [...(byKey.get(key) ?? []), one]);
  }
  const named = answerLabel(ours);
  const labelled = (label: string | null, i: number) =>
    label === null
      ? (rows.columns[i]!.none ?? null)
      : (named(rows.columns[i]!.columnId, label) ?? null);
  const body = [...byKey.values()].map((all): BesideRow => {
    const { keys, labels, apart } = all[0]!;
    const opens = labels.map(recordOf);
    return {
      keys: labels.map(labelled),
      raw: keys,
      apart,
      ...(opens.some(Boolean) && { opens }),
      pairs: pairsOf(all),
    };
  });
  const totals = reading.sums.filter((one) => one.what === 'total');
  const without = reading.sums
    .filter((one) => one.what === 'none')
    .flatMap((one) =>
      (['ours', 'theirs'] as const).flatMap((side) => {
        const { rows: there, unknown, value } = one[side];
        const column = Number(one.keys[0]);
        const whole = totals.find(
          (all) => all.pair === one.pair && all.per === one.per,
        );
        return there > unknown &&
          !partly.has(side) &&
          !hidden.has(hiddenFigure(side, one.pair))
          ? [
              {
                name: rows.columns[column]!.none ?? '',
                column,
                side,
                pair: one.pair,
                per: one.per,
                value: say(one.pair, one.per, value),
                share: whole ? percentOf(value, whole[side].value) : null,
              },
            ]
          : [];
      }),
    );
  return {
    rows: body,
    without,
    total: total === undefined ? null : pairsOf(totals),
    count: reading.count,
    shown: body.length,
    ...(reading.asks && {
      asks: reading.asks.map(({ columnId, answers }) => ({
        columnId,
        answers: answers.map(([key, label]) => ({
          value: key ?? '',
          label:
            labelled(
              label,
              rows.columns.findIndex((c) => c.columnId === columnId),
            ) ?? 'Not given',
        })),
      })),
    }),
  };
}

export interface BesideColumn {
  readonly label: string;
  readonly of: keyof BesidePair;
  readonly pair: number;
}
/** The columns of figures, for the page and for the file: both sides of each
 * pair, then what the company wants worked out. */
export const besideColumns = ({
  figures,
  beside,
}: SourceReportChoices): readonly BesideColumn[] =>
  figures.flatMap(({ label }, pair): BesideColumn[] => {
    const one = beside!.pairs[pair]!;
    const worked = (['difference', 'ofOurs', 'ofTheirs'] as const).flatMap(
      (of) => {
        const name = one[of];
        return name === undefined ? [] : [{ label: name, of, pair }];
      },
    );
    return [
      { label, of: 'ours', pair },
      { label: one.label, of: 'theirs', pair },
      ...worked,
    ];
  });
