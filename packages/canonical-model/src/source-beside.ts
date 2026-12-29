/**
 * REPORT-TWO-1: a second source set against the first, row by row: ours and
 * theirs, planned and done, sold and cost. Each side is an ordinary report over
 * one source (`besideSide`); only how their rows meet and what is worked out
 * between them stands here. Nothing knows a source, a type or a field.
 */
import { z } from 'zod';

import type { BoundCondition } from './condition.js';
import type {
  EngineColumnDeclaration,
  EngineSourceDeclaration,
} from './engine-sources.js';
import type { SourceReportChoices } from './source-report.js';
import { reportColumns } from './source-report-columns.js';

/** A lower runtime would refuse the second side it does not know. */
export const BESIDE_SURFACE_READER = 292;

const positive = z
  .string()
  .regex(/^(?=.*[1-9])\d{1,12}(?:\.\d{1,6})?$/u)
  .describe('A number above 0, such as 12 or 0.5');
const amount = z.string().regex(/^\d{1,15}(?:\.\d{1,6})?$/u);
const yes = z.literal(true).optional();

export function besideSchema<
  Id extends z.ZodType<string>,
  Label extends z.ZodType<string>,
  Condition extends z.ZodType<BoundCondition>,
>({
  canonicalId,
  label,
  condition,
}: {
  readonly canonicalId: Id;
  readonly label: Label;
  readonly condition: Condition;
}) {
  const word = z.string().trim().min(1).max(40);
  return z.strictObject({
    /** What each side is called. */
    ours: label,
    theirs: label,
    sourceId: canonicalId,
    keep: condition.optional(),
    day: canonicalId.optional(),
    /** What each column of the rows meets here, one by one. */
    on: z
      .array(
        z.strictObject({
          columnId: canonicalId,
          /** `month`: two days of one month meet. `loose`: words meet whatever
           * their capitals and the spaces around them. */
          by: z.enum(['month', 'loose']).optional(),
        }),
      )
      .min(1)
      .max(3),
    /** For each figure of the rows, the one it is set against. */
    pairs: z
      .array(
        z.strictObject({
          columnId: canonicalId,
          label,
          show: z.enum(['net', 'in', 'out']),
          turned: yes,
          /** Ours less theirs; and that as a percent of either. */
          difference: label.optional(),
          ofOurs: label.optional(),
          ofTheirs: label.optional(),
        }),
      )
      .min(1)
      .max(3),
    /** On which side a row that is not there counts as 0. */
    missingIsNothing: z.strictObject({ ours: yes, theirs: yes }).optional(),
    /** So many of one unit are one of another: “1 BOX is 12 EA”. */
    turns: z
      .array(z.strictObject({ from: word, is: positive, to: word }))
      .min(1)
      .max(6)
      .optional(),
    /** Only rows whose first figures differ by more than this. */
    differs: z
      .strictObject({
        by: z.enum(['amount', 'ofOurs', 'ofTheirs']),
        more: amount,
      })
      .optional(),
    chart: z.enum(['ours', 'theirs', 'difference']).optional(),
  });
}
export type SourceBeside = z.infer<
  ReturnType<
    typeof besideSchema<
      z.ZodType<string>,
      z.ZodType<string>,
      z.ZodType<BoundCondition>
    >
  >
>;

/** Whether stored choices hold what came with the second side; a name for rows
 * without an answer came with it, and an older reader knows neither. */
export function usesTwoSides(engine: unknown): boolean {
  const { beside, rows } = engine as Partial<SourceReportChoices>;
  return (
    beside !== undefined ||
    (rows?.kind === 'by' && rows.columns.some((one) => one.none !== undefined))
  );
}

/** The second side as the choices of a report on it alone. */
export const besideSide = ({
  sourceId,
  keep,
  day,
  on,
  pairs,
}: SourceBeside): SourceReportChoices => ({
  sourceId,
  ...(keep && { keep }),
  ...(day !== undefined && { day }),
  rows: { kind: 'by', columns: on.map(({ columnId }) => ({ columnId })) },
  figures: pairs.map(({ columnId, label, show }) => ({
    columnId,
    label,
    show,
  })),
  csv: false,
});

/** How the values of two columns are compared: as days, as records, or by the
 * words a person reads. Null: they cannot meet. */
export type Meeting = 'day' | 'month' | 'record' | 'words' | 'loose';
export type Met = { readonly how: Meeting } | { readonly why: string };
export function meetingOf(
  ours: EngineColumnDeclaration,
  theirs: EngineColumnDeclaration,
  by: SourceBeside['on'][number]['by'],
): Met {
  const [a, b] = [ours.value, theirs.value];
  const names = [ours, theirs].map((one) => `“${one.label}”`);
  if ((a.kind === 'date') !== (b.kind === 'date')) {
    const [day, other] = a.kind === 'date' ? names : [...names].reverse();
    return {
      why: `${day!} is a day and ${other!} is not, so they cannot meet.`,
    };
  }
  if (a.kind === 'date')
    return by === 'loose'
      ? {
          why: `${names.join(' and ')} are days: they meet by day or by month.`,
        }
      : { how: by ?? 'day' };
  if (by === 'month')
    return {
      why: `${names.join(' and ')} are no days, so they cannot meet by month.`,
    };
  if (a.kind === 'record' && b.kind === 'record' && by === undefined)
    return a.typeIds.some((id) => b.typeIds.includes(id))
      ? { how: 'record' }
      : {
          why: `${names.join(' and ')} name records of two kinds, so they cannot meet.`,
        };
  return { how: by ?? 'words' };
}

/** What a report with two sides cannot have, whatever the sources are. */
export function besideProblem({
  rows,
  figures,
  compare,
  balance,
  beside,
}: SourceReportChoices): string | null {
  if (!beside) return null;
  if (rows.kind !== 'by' || rows.sums?.length || compare || balance)
    return 'Two lists side by side are shown as a list. Named lines, sums between, a start and an end, and a second period are for a report on one list.';
  if (rows.columns.length !== beside.on.length)
    return `Say for each column of the rows what it meets in “${beside.theirs}”: one to three of them.`;
  if (figures.length !== beside.pairs.length)
    return `Each figure needs one of “${beside.theirs}” beside it, up to three.`;
  if (beside.ours.toLowerCase() === beside.theirs.toLowerCase())
    return 'Give the two sides two names.';
  const from = beside.turns?.map((one) => one.from.toLowerCase()) ?? [];
  if (
    new Set(from).size !== from.length ||
    beside.turns?.some((one) => from.includes(one.to.toLowerCase()))
  )
    return 'Turn each unit once, and into one that is not turned itself.';
  return null;
}

/** Whether each person is shown only their own of it: such a list is no side. */
const isPartial = ({ rows, judged }: EngineSourceDeclaration) =>
  rows === 'mine' || judged === true;

/** Why the two do not go together, in words, or null. */
export function sidesProblem(
  { rows, figures, beside }: SourceReportChoices,
  ours: EngineSourceDeclaration,
  theirs: EngineSourceDeclaration,
): string | null {
  if (!beside || rows.kind !== 'by') return null;
  for (const one of [ours, theirs])
    if (isPartial(one))
      return `“${one.label}” shows each person only their own part, so nothing can be set against it.`;
  const of = (source: EngineSourceDeclaration, id: string) =>
    reportColumns(source).find((c) => c.columnId === id)!;
  for (const [i, { columnId }] of rows.columns.entries()) {
    const other = beside.on[i]!;
    const met = meetingOf(
      of(ours, columnId),
      of(theirs, other.columnId),
      other.by,
    );
    if ('why' in met) return met.why;
  }
  for (const [i, { columnId, label }] of figures.entries()) {
    const pair = beside.pairs[i]!;
    const money = [of(ours, columnId), of(theirs, pair.columnId)].map(
      ({ value }) => value.kind === 'money',
    );
    if (money[0] !== money[1])
      return `“${label}” and “${pair.label}” cannot be set against each other: one is an amount of money and the other is not.`;
  }
  return null;
}
