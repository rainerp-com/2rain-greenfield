/**
 * EXPLAIN-1: "say what changed", the reasoning of it: which lines of a report
 * with two columns are over the company's limit, by what each is taken apart,
 * and whether the parts make the difference to the cent. The database gives the
 * sums; here nothing is read, and no source, type or account is named.
 *
 * Exact decimals only. The parts and "the rest" always make the difference that
 * the report shows; where they do not, nothing is explained and that is said.
 */
import { z } from 'zod';

import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';
import { sourceExact, sourceExactText } from './source-report-read.js';

export const MOST_CAUSES = 10;
export const MOST_TRIED = 8;
/** A column with more answers than this in one line says nothing of it. */
export const MOST_CAUSE_ANSWERS = 200;

const amount = z
  .string()
  .regex(/^\d{1,15}(?:\.\d{1,6})?$/u)
  .describe('A number such as 500.00; 0 for every change');
export function explainSchema<Id extends z.ZodType<string>>(columnId: Id) {
  return z.strictObject({
    /** For each figure of the report that is explained, its own limit. */
    limits: z
      .array(
        z
          .strictObject({
            columnId,
            show: z.enum(['net', 'in', 'out']),
            /** By currency or unit; empty for a figure without one. */
            more: z
              .array(z.strictObject({ per: z.string().max(40), amount }))
              .min(1)
              .max(6)
              .optional(),
            /** Of the size of the column compared with. */
            percent: amount.optional(),
            over: z.enum(['both', 'either']),
          })
          .refine(
            ({ more, percent }) => more !== undefined || percent !== undefined,
            'A limit is an amount, a percent, or both.',
          ),
      )
      .min(1)
      .max(6),
    /** Columns that together make one cause. */
    by: z.array(columnId).min(1).max(3).optional(),
    /** Columns to try, the first that says enough counts. */
    try: z.array(columnId).min(1).max(MOST_TRIED).optional(),
    most: z.int().min(1).max(MOST_CAUSES),
  });
}
export type SourceExplain = z.infer<
  ReturnType<typeof explainSchema<z.ZodType<string>>>
>;
export type ExplainLimit = SourceExplain['limits'][number];

type Exact = ReturnType<typeof sourceExact>;
const plus = (a: Exact, b: Exact, sign = 1n): Exact => ({
  units: a.units + sign * b.units,
  places: Math.max(a.places, b.places),
});
const size = ({ units }: Exact) => (units < 0n ? -units : units);

export type OverLimit =
  | 'over'
  | 'within'
  /** Over, with nothing in the other column: there is no percent of nothing. */
  | 'nothingBefore'
  /** Neither an amount nor a percent can be asked of it. */
  | 'noLimit';
/** Whether a change is more than the company's limit, never equal to it. */
export function overLimit(
  limit: ExplainLimit,
  per: string | null,
  now: string,
  before: string,
): OverLimit {
  const [a, b] = [sourceExact(now), sourceExact(before)];
  const change = size(plus(a, b, -1n));
  const more = limit.more?.find((one) => one.per === (per ?? ''))?.amount;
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
  const parts = chosen.parts.map(({ keys, now, before }): Cause => ({
    keys,
    now,
    before,
    change: sourceExactText(plus(sourceExact(now), sourceExact(before), -1n)),
  }));
  const all = parts.reduce(
    (sum, { change }) => plus(sum, sourceExact(change)),
    sourceExact(chosen.rest.change),
  );
  const difference = plus(sourceExact(line.now), sourceExact(line.before), -1n);
  return all.units === difference.units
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
    if (more && new Set(more.map(({ per }) => per)).size !== more.length)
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
  return null;
}
