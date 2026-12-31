/**
 * EXPLAIN-1: "say what changed", the reasoning of it: which lines of a report
 * with two columns are over the company's limit, by what each is taken apart,
 * and whether the parts make the difference to the cent. The database gives the
 * sums; here nothing is read, and no source, type or account is named.
 *
 * Exact decimals only. The parts and "the rest" always make the difference that
 * the report shows; where they do not, nothing is explained and that is said.
 */
import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';
import { meetingColumns, meetingOf } from './source-beside.js';
import {
  percentOf,
  type BesideCell,
  type BesidePart,
} from './source-beside-read.js';
import {
  causeColumns,
  MOST_TRIED,
  type ExplainLimit,
  type SourceExplain,
} from './source-explain-schema.js';
import type { SourceReportChoices } from './source-report.js';
import {
  recordOf,
  sourceExact,
  sourceExactText,
  type SourceRecord,
  type SourceReportPart,
} from './source-report-read.js';

export * from './source-explain-schema.js';

/** A column with more answers than this in one line says nothing of it. */
export const MOST_CAUSE_ANSWERS = 200;
/** More lines than this over a limit say that the limit is too low. */
export const MOST_LINES_EXPLAINED = 200;

type Exact = ReturnType<typeof sourceExact>;
/** Places a figure is kept with (`sourceExact`); a unit is the last of them. */
const PLACES_KEPT = 18;
const plus = (a: Exact, b: Exact, sign = 1n): Exact => ({
  units: a.units + sign * b.units,
  places: Math.max(a.places, b.places),
});
const size = ({ units }: Exact) => (units < 0n ? -units : units);

export type OverLimit =
  | 'over'
  | 'within'
  /** Over, where the other column comes to 0: of that there is no percent. */
  | 'nothingBefore'
  /** Neither an amount nor a percent can be asked of it. */
  | 'noLimit';
/** The amount of a limit in one currency or unit, whatever its capitals. */
const amountOver = ({ more }: ExplainLimit, per: string | null) =>
  more?.find((one) => one.per.toLowerCase() === (per ?? '').toLowerCase())
    ?.amount;
/** Whether a change is more than the company's limit, never equal to it. */
export function overLimit(
  limit: ExplainLimit,
  per: string | null,
  now: string,
  before: string,
): OverLimit {
  const [a, b] = [sourceExact(now), sourceExact(before)];
  const change = size(plus(a, b, -1n));
  const more = amountOver(limit, per);
  const byAmount = more === undefined ? null : change > size(sourceExact(more));
  const none = size(b) === 0n;
  // Both sides times a hundred, and the 18 places of a percent.
  const byPercent =
    limit.percent === undefined || none
      ? null
      : change * 100n * 10n ** 18n > size(sourceExact(limit.percent)) * size(b);
  if (change === 0n) return 'within';
  if (byAmount === null && byPercent === null)
    return limit.percent !== undefined && none ? 'nothingBefore' : 'noLimit';
  const over =
    byAmount === null
      ? byPercent
      : byPercent === null
        ? byAmount
        : limit.over === 'both'
          ? byAmount && byPercent
          : byAmount || byPercent;
  return over ? 'over' : 'within';
}

/** What the database found for one line, one figure, one currency or unit and
 * one column (or the columns that go together). */
export interface CausesFound {
  readonly columns: readonly string[];
  /** Causes that stand in either column of the report. */
  readonly answers: number;
  /** The largest changes, the largest first. */
  readonly parts: readonly {
    readonly keys: readonly (string | null)[];
    /** What the keys are called, where that is not the key itself. */
    readonly labels?: readonly (string | null)[];
    /** Of two lists: this word is what several records are called. */
    readonly several?: readonly boolean[];
    readonly now: string;
    readonly before: string;
  }[];
  /** All the others that changed, and what they come to. */
  readonly rest: { readonly causes: number; readonly change: string };
  /** The sizes of all changes added up, whatever their signs. */
  readonly moved: string;
}
export interface Cause {
  readonly keys: readonly (string | null)[];
  readonly labels?: readonly (string | null)[];
  readonly several?: readonly boolean[];
  readonly now: string;
  readonly before: string;
  readonly change: string;
}
export type Explained =
  | {
      readonly kind: 'causes';
      readonly columns: readonly string[];
      readonly parts: readonly Cause[];
      readonly rest: { readonly causes: number; readonly change: string };
    }
  /** No column says enough of this line. */
  | { readonly kind: 'nothingSaysWhy' }
  /** The causes do not make the difference: nothing of them is told. */
  | { readonly kind: 'doNotAddUp' };

/** Whether the causes that are shown are at least half of all that moved. */
const saysEnough = ({ answers, parts, moved }: CausesFound): boolean => {
  if (answers < 2 || answers > MOST_CAUSE_ANSWERS) return false;
  const shown = parts.reduce(
    (sum, { now, before }) =>
      sum + size(plus(sourceExact(now), sourceExact(before), -1n)),
    0n,
  );
  return shown > 0n && shown * 2n >= size(sourceExact(moved));
};

/** One line taken apart: by the columns the company named together, or by the
 * first of those to try that says enough. */
export function explainLine(
  line: { readonly now: string; readonly before: string },
  found: readonly CausesFound[],
  together: boolean,
): Explained {
  const chosen = together ? found[0] : found.find(saysEnough);
  if (!chosen?.answers) return { kind: 'nothingSaysWhy' };
  const parts = chosen.parts.map(
    ({ keys, labels, several, now, before }): Cause => ({
      keys,
      ...(labels && { labels }),
      ...(several && { several }),
      now,
      before,
      change: sourceExactText(plus(sourceExact(now), sourceExact(before), -1n)),
    }),
  );
  const all = parts.reduce(
    (sum, { change }) => plus(sum, sourceExact(change)),
    sourceExact(chosen.rest.change),
  );
  const difference = plus(sourceExact(line.now), sourceExact(line.before), -1n);
  // A figure with more places than are kept was rounded, by itself, in the line
  // and in each cause: as many halves of the last place are no missing cause.
  const rounded = [
    line.now,
    line.before,
    chosen.rest.change,
    ...parts.flatMap(({ now, before }) => [now, before]),
  ].filter((one) => sourceExact(one).places === PLACES_KEPT).length;
  return size(plus(all, difference, -1n)) * 2n <= BigInt(rounded)
    ? { kind: 'causes', columns: chosen.columns, parts, rest: chosen.rest }
    : { kind: 'doNotAddUp' };
}

/** The columns a form starts with, in the order they are tried: words and
 * records that rest on a list of their own, then other words, choices last. */
export function columnsToTry(
  source: EngineSourceDeclaration,
  /** What the rows of the report are made of. */
  rows: readonly string[],
): readonly string[] {
  const beside = new Set(
    source.columns.flatMap(({ value }) => {
      const other =
        value.kind === 'money'
          ? value.currency
          : value.kind === 'quantity'
            ? value.unit
            : value.kind === 'record'
              ? value.title
              : undefined;
      return typeof other === 'object' ? [other.columnId] : [];
    }),
  );
  const own = new Set(source.parts.flatMap(({ rests }) => rests.queryIds));
  const rank = ({ value, rests }: EngineColumnDeclaration) =>
    value.kind === 'choice'
      ? 2
      : rests?.queryIds.some((id) => !own.has(id))
        ? 0
        : 1;
  return source.columns
    .filter(
      (column) =>
        column.known !== 'shown' &&
        ['text', 'record', 'choice'].includes(column.value.kind) &&
        !rows.includes(column.columnId) &&
        // A currency, a unit, or the name of a record that is there itself.
        !beside.has(column.columnId) &&
        column.columnId !== source.together?.columnId,
    )
    .map((column, at) => ({ column, at }))
    .sort((a, b) => rank(a.column) - rank(b.column) || a.at - b.at)
    .slice(0, MOST_TRIED)
    .map(({ column }) => column.columnId);
}

/** Why these choices do not hold together, in words, or null. `rows` and
 * `figures` are those of the report. */
export function explainProblem(
  source: EngineSourceDeclaration,
  explain: SourceExplain,
  report: {
    readonly rows: readonly string[];
    readonly figures: readonly {
      readonly columnId: string;
      readonly show: string;
    }[];
    readonly twoColumns: boolean;
    readonly against: boolean;
    /** The second list, where the report has one. */
    readonly theirs?: EngineSourceDeclaration | undefined;
  },
): string | null {
  if (!report.twoColumns)
    return 'There is nothing to compare with: let the report show another time or another list beside it.';
  if (report.against)
    return 'Lines that are sorted by what stands against their rows cannot be taken apart.';
  const keys = explain.limits.map(
    ({ columnId, show }) => `${columnId} ${show}`,
  );
  const there = new Set(
    report.figures.map(({ columnId, show }) => `${columnId} ${show}`),
  );
  if (new Set(keys).size !== keys.length || keys.some((key) => !there.has(key)))
    return 'A limit goes with a figure of this report, each once.';
  for (const { more } of explain.limits)
    if (
      more &&
      new Set(more.map(({ per }) => per.toLowerCase())).size !== more.length
    )
      return 'Each currency or unit has one limit.';
  if ((explain.by === undefined) === (explain.try === undefined))
    return 'Say by what a line is taken apart: columns that go together, or columns to try.';
  const columns = explain.by ?? explain.try!;
  if (new Set(columns).size !== columns.length)
    return 'Each column stands there once.';
  for (const id of columns) {
    const column = source.columns.find((c) => c.columnId === id);
    if (!column)
      return `“${source.label}” no longer has a column a line is taken apart by.`;
    if (
      column.known === 'shown' ||
      !['text', 'record', 'choice', 'yesNo', 'date'].includes(column.value.kind)
    )
      return `“${column.label}” is no answer a line can be taken apart by.`;
    if (report.rows.includes(id))
      return `“${column.label}” is a row of this report already.`;
  }
  if (!report.theirs)
    return explain.on
      ? 'A column meets another only where a second list stands beside this one.'
      : null;
  if (explain.on?.length !== columns.length)
    return `Say for each column a line is taken apart by what it meets in “${report.theirs.label}”.`;
  for (const [i, id] of columns.entries()) {
    const on = explain.on[i]!;
    const other = report.theirs.columns.find((c) => c.columnId === on.columnId);
    if (!other)
      return `“${report.theirs.label}” no longer has a column a line is taken apart by.`;
    const met = meetingOf(
      source.columns.find((c) => c.columnId === id)!,
      other,
      on,
    );
    if ('why' in met) return met.why;
  }
  return null;
}

/** Why a stored report no longer says what changed, in words, or null. Whoever
 * asks may have named the other time by its days. */
export const explainIdle = (
  source: EngineSourceDeclaration,
  explain: SourceExplain,
  choices: SourceReportChoices,
  theirs?: EngineSourceDeclaration,
): string | null =>
  explainProblem(source, explain, {
    ...explainedReport(choices, theirs),
    twoColumns: true,
  });
/** What of a report the question above is asked of. */
export const explainedReport = (
  { rows, figures, compare, beside }: SourceReportChoices,
  theirs?: EngineSourceDeclaration,
): Parameters<typeof explainProblem>[2] => ({
  rows: rows.kind === 'by' ? rows.columns.map((c) => c.columnId) : [],
  figures,
  twoColumns: compare !== undefined || beside !== undefined,
  against: rows.kind === 'lines' && rows.against,
  theirs,
});
/** Every column each side is asked for to take a line apart, cause by cause:
 * its own, the words two records meet by, and the record behind them. */
export function causesMeet(
  { explain }: Pick<SourceReportChoices, 'explain'>,
  source: EngineSourceDeclaration,
  theirs: EngineSourceDeclaration,
): readonly {
  readonly ours: readonly string[];
  readonly theirs: readonly string[];
}[] {
  if (!explain) return [];
  return causeColumns(explain).map((id, i) => {
    const on = explain.on?.[i];
    const a = source.columns.find((c) => c.columnId === id);
    const b = theirs.columns.find((c) => c.columnId === on?.columnId);
    const met = a && b && on ? meetingOf(a, b, on) : null;
    const how = met && !('why' in met) ? [met] : [];
    return {
      ours: [id, ...meetingColumns(source, how, 'ours')],
      theirs: [
        ...(on ? [on.columnId] : []),
        ...meetingColumns(theirs, how, 'theirs'),
      ],
    };
  });
}
/** Which columns of both lists go together to take a line apart: the ones a
 * form starts with. */
export function meetingCauses(
  source: EngineSourceDeclaration,
  theirs: EngineSourceDeclaration,
  rows: readonly string[],
): readonly {
  readonly columnId: string;
  readonly on: NonNullable<SourceExplain['on']>[number];
}[] {
  const kinds = ['text', 'record', 'choice'];
  return columnsToTry(source, rows).flatMap((columnId) => {
    const ours = source.columns.find((c) => c.columnId === columnId)!;
    const same = theirs.columns.filter(
      (c) =>
        kinds.includes(c.value.kind) &&
        c.known !== 'shown' &&
        !('why' in meetingOf(ours, c, {})) &&
        (c.columnId === columnId ||
          (ours.value.kind === 'record' && c.value.kind === 'record') ||
          c.label === ours.label),
    );
    const one = same.find((c) => c.columnId === columnId) ?? same[0];
    return one ? [{ columnId, on: { columnId: one.columnId } }] : [];
  });
}

// ---- Which lines, and what is said of each ----------------------------------

/** One line of a report with its two columns, whatever they are. */
export interface ComparedLine {
  readonly part: number;
  readonly row: number;
  /** What the database knows the line by. */
  readonly keys: readonly (string | null)[];
  readonly turned: boolean;
  /** For each figure; null: nothing is told or worked out of it. */
  readonly figures: readonly ({
    readonly amounts: readonly {
      readonly per: string | null;
      readonly now: string;
      readonly before: string;
    }[];
    readonly unknown: number;
  } | null)[];
}

/** The lines of a report with two times. Sums and the total are left out: the
 * lines in them are explained. */
export const linesOfTimes = (
  parts: readonly SourceReportPart[],
): readonly ComparedLine[] =>
  parts.flatMap(({ rows }, part) =>
    rows.flatMap(({ kind, raw, turned, cells }, row): ComparedLine[] => {
      const [now, before] = cells;
      if (!raw || kind === 'sum' || kind === 'total' || !now || !before)
        return [];
      return [
        {
          part,
          row,
          keys: raw,
          turned: turned === true,
          figures: now.map((one, i) => {
            const other = before[i]!;
            if (one.hidden || other.hidden) return null;
            const pers = [
              ...new Set([...one.amounts, ...other.amounts].map((a) => a.per)),
            ];
            return {
              amounts: pers.map((per) => ({
                per,
                now: one.amounts.find((a) => a.per === per)?.value ?? '0',
                before: other.amounts.find((a) => a.per === per)?.value ?? '0',
              })),
              unknown: one.unknown + other.unknown,
            };
          }),
        },
      ];
    }),
  );
/** The rows of two lists: only where a difference is worked out. */
export const linesOfLists = ({
  rows,
}: Pick<BesidePart, 'rows'>): readonly ComparedLine[] =>
  rows.map(({ raw, pairs }, row) => ({
    part: 0,
    row,
    keys: raw,
    turned: false,
    figures: pairs.map(({ ours, theirs, difference }) => {
      if (!difference.amounts.length || difference.none !== undefined)
        return null;
      const of = (side: BesideCell, per: string | null) =>
        side.amounts.find((one) => one.per === per)?.value ?? '0';
      return {
        // Each currency or unit of the line has a difference of its own.
        amounts: difference.amounts.map(({ per }) => ({
          per,
          now: of(ours, per),
          before: of(theirs, per),
        })),
        unknown: (ours.unknown ?? 0) + (theirs.unknown ?? 0),
      };
    }),
  }));

/** A line that is over its limit, as it is taken apart. */
export interface LineOver {
  readonly part: number;
  readonly row: number;
  readonly figure: number;
  readonly per: string | null;
  readonly keys: readonly (string | null)[];
  readonly turned: boolean;
  readonly now: string;
  readonly before: string;
  readonly unknown: number;
}
export function linesOver(
  { limits }: SourceExplain,
  figures: SourceReportChoices['figures'],
  lines: readonly ComparedLine[],
): {
  readonly over: readonly LineOver[];
  /** What is not explained, and why, in words. */
  readonly said: readonly string[];
} {
  const over: LineOver[] = [];
  const none = new Set<string>();
  const limitOf = figures.map(({ columnId, show }) =>
    limits.find((one) => one.columnId === columnId && one.show === show),
  );
  for (const { part, row, keys, turned, figures: cells } of lines)
    for (const [figure, cell] of cells.entries()) {
      const limit = limitOf[figure];
      if (!cell || !limit) continue;
      for (const { per, now, before } of cell.amounts) {
        const found = overLimit(limit, per, now, before);
        if (
          limit.over === 'both' &&
          limit.more &&
          limit.percent !== undefined &&
          amountOver(limit, per) === undefined
        )
          none.add(
            `“${figures[figure]!.label}” has no amount as its limit in ${per ?? 'a figure without a unit'}, so there its percent decides alone.`,
          );
        if (found === 'noLimit')
          none.add(
            `“${figures[figure]!.label}” has no limit in ${per ?? 'a figure without a unit'}, so no change in it is taken apart.`,
          );
        if (found !== 'over' && found !== 'nothingBefore') continue;
        over.push({
          part,
          row,
          figure,
          per,
          keys,
          turned,
          now,
          before,
          unknown: cell.unknown,
        });
      }
    }
  const without = figures.filter((_, i) => !limitOf[i]);
  return {
    over,
    said: [
      ...(without.length
        ? [
            `${without.map(({ label }) => `“${label}”`).join(' and ')} ${without.length === 1 ? 'has' : 'have'} no limit, so ${without.length === 1 ? 'its' : 'their'} changes are not taken apart.`,
          ]
        : []),
      ...none,
    ],
  };
}

/** What the page and the assistant are told of one line over its limit. */
export interface ExplainedLine {
  readonly part: number;
  readonly row: number;
  readonly figure: number;
  readonly per: string | null;
  readonly change: string;
  /** Null: the other column comes to 0. */
  readonly percent: string | null;
  /** Rows without a figure: they are in no part. */
  readonly unknown: number;
  readonly why:
    | {
        readonly kind: 'causes';
        /** The columns that make a cause. */
        readonly by: readonly string[];
        readonly parts: readonly {
          readonly names: readonly (string | null)[];
          readonly opens?: readonly (SourceRecord | null)[];
          readonly now: string;
          readonly before: string;
          readonly change: string;
        }[];
        readonly rest: { readonly causes: number; readonly change: string };
      }
    | {
        readonly kind:
          | 'nothingSaysWhy'
          | 'doNotAddUp'
          /** By none of them for a right this person does not have. */
          | 'notShown'
          | 'tooMuch'
          /** The database could not do it; the figures of the report stand. */
          | 'notWorked';
      };
}
export interface SourceExplained {
  readonly lines: readonly ExplainedLine[];
  /** A column it could be taken apart by is not shown to this person. */
  readonly passedOver: boolean;
  readonly said: readonly string[];
}

const turnedText = (value: string, turned: boolean): string => {
  const exact = sourceExact(value);
  return turned
    ? sourceExactText({ units: -exact.units, places: exact.places })
    : value;
};
/** Every line over its limit, with what was found of it. */
export function explainedLines({
  explain,
  over,
  found,
  passedOver,
  name,
  said,
}: {
  readonly explain: SourceExplain;
  readonly over: readonly LineOver[];
  /** For each line what each column gave; or why nothing was asked. */
  readonly found:
    readonly (readonly CausesFound[])[] | 'notShown' | 'tooMuch' | 'notWorked';
  readonly passedOver: boolean;
  /** What an answer of a column is called. */
  readonly name: (columnId: string, key: string | null) => string | null;
  readonly said: readonly string[];
}): SourceExplained {
  return {
    passedOver,
    said,
    lines: over.map((line, at): ExplainedLine => {
      const { part, row, figure, per, unknown, now, before, turned } = line;
      // Every figure of a line is written with the places of the line itself.
      const places = Math.max(
        sourceExact(now).places,
        sourceExact(before).places,
      );
      const like = (value: string) =>
        sourceExactText({ units: sourceExact(value).units, places });
      const say = (value: string) => like(turnedText(value, turned));
      const change = like(
        sourceExactText(plus(sourceExact(now), sourceExact(before), -1n)),
      );
      const about = {
        part,
        row,
        figure,
        per,
        unknown,
        change,
        percent: percentOf(change, before),
      };
      if (typeof found === 'string') return { ...about, why: { kind: found } };
      const why = explainLine(
        // The database knows no turned signs.
        { now: turnedText(now, turned), before: turnedText(before, turned) },
        found[at] ?? [],
        explain.by !== undefined,
      );
      if (why.kind !== 'causes') return { ...about, why };
      return {
        ...about,
        why: {
          kind: 'causes',
          by: why.columns,
          rest: { causes: why.rest.causes, change: say(why.rest.change) },
          parts: why.parts.map((one) => {
            const said = one.labels ?? one.keys;
            // Of several records with one name none is the one that opens.
            const opens = said.map((key, i) =>
              one.several?.[i] ? null : recordOf(key),
            );
            return {
              names: why.columns.map((id, i) => {
                const called = name(id, said[i] ?? null);
                return one.several?.[i]
                  ? `${called ?? 'Not given'} (${CHANGE_WORDS.several})`
                  : called;
              }),
              ...(opens.some(Boolean) && { opens }),
              now: say(one.now),
              before: say(one.before),
              change: say(one.change),
            };
          }),
        },
      };
    }),
  };
}

/** Which of the columns are asked: those this person may see. Of columns that
 * go together one that is kept leaves nothing. */
export function askedCauses(
  explain: SourceExplain,
  kept: (columnId: string, at: number) => boolean,
): { readonly asked: readonly number[]; readonly passedOver: boolean } {
  const all = causeColumns(explain).map((id, at) => ({ at, no: kept(id, at) }));
  const passedOver = all.some(({ no }) => no);
  return {
    passedOver,
    asked:
      explain.by && passedOver
        ? []
        : all.flatMap(({ at, no }) => (no ? [] : [at])),
  };
}

/** The sentences of one line, for a page and for the assistant alike: what it
 * came to, and why where it has no causes to list. */
export const CHANGE_WORDS = {
  passedOver: 'Not everything it could be taken apart by is shown to you.',
  nothingSaysWhy: 'Nothing here says why.',
  doNotAddUp: 'Its parts do not make this change, so they are not told.',
  notShown: 'What it is taken apart by is not shown to you.',
  tooMuch: 'Too much to take apart here. Choose a shorter period.',
  notWorked:
    'This change could not be taken apart just now. The figures of the report stand.',
  several: 'several with this name, added up',
  tooMany: `More than ${String(MOST_LINES_EXPLAINED)} lines are over the limit, so none is taken apart. A higher limit shows what matters.`,
} as const;
export function changeWords({
  change,
  percent,
  per,
  unknown,
}: Pick<ExplainedLine, 'change' | 'percent' | 'per' | 'unknown'>): string {
  const less = change.startsWith('-');
  const amount = `${less ? change.slice(1) : change}${per ? ` ${per}` : ''}`;
  return `${amount} ${less ? 'less' : 'more'}, ${
    percent === null
      ? 'no percent, because the other column comes to 0'
      : `${percent.replace(/^-/u, '')} %`
  }${unknown ? `; ${String(unknown)} ${unknown === 1 ? 'row has' : 'rows have'} no figure and ${unknown === 1 ? 'is' : 'are'} in no part` : ''}`;
}
