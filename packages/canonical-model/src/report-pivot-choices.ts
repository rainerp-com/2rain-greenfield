import { ageBandProblem } from './grouped-aggregate-v2.js';
import { REPORT_COLUMN_CEILING } from './report-pivot.js';
import type { ReportChoices } from './schemas.js';
import type { ReportOfferV2, ReportOperandV2 } from './declared-report-v2.js';

type FieldPath = { fieldId: string; via?: readonly string[] | undefined };
const key = (f: FieldPath) => (f.via?.join('>') ?? '') + '|' + f.fieldId;

export const COLUMNS_NEED_A_FIXED_SET =
  'Columns need a fixed set, such as a choice, a status or up to 24 months.';
export const MONTH_COLUMNS_NEED_A_RANGE =
  'Choose a date range of up to 24 months to show months as columns.';

/** RB-1: the column axis and subtotals a v4 body may declare. The axis is
 * one more group key (four in all), finite, and never a row's own field. */
export function pivotChoicesProblem(
  offer: ReportOfferV2,
  choices: Pick<ReportChoices, 'dimensions' | 'filters'> &
    Partial<Pick<ReportChoices, 'columns' | 'subtotals'>>,
  check: 'authoring' | 'stored',
  add: (f: FieldPath) => ReportOperandV2 | undefined,
  named: (f: FieldPath) => string,
): string | null {
  if (choices.subtotals && choices.dimensions.length < 2)
    return 'Subtotals need at least two row groupings.';
  const axis = choices.columns;
  if (!axis) return null;
  if (choices.dimensions.length + 1 > 4)
    return 'A report groups by at most four fields, columns included.';
  if (choices.dimensions.some((d) => key(d) === key(axis)))
    return 'Columns need a field that is not already a row.';
  const field = add(axis);
  if (!field) return named(axis);
  if (axis.kind === 'direct') {
    if (field.type === 'boolean') return null;
    if (field.type !== 'choice') return COLUMNS_NEED_A_FIXED_SET;
    // Option counts are live: a stored body is never refused for them
    // (rule 10); the reader still bounds the grid.
    const options = [
      ...offer.fields,
      ...offer.links.flatMap((l) => l.fields),
    ].find((f) => key(f.operand) === key(axis))?.options?.length;
    return check === 'authoring' && (options ?? 0) > REPORT_COLUMN_CEILING
      ? COLUMNS_NEED_A_FIXED_SET
      : null;
  }
  if (!field.basis) return named(axis);
  if (axis.kind === 'age') return ageBandProblem(axis.bands);
  return choices.filters.some(
    (f) => f.kind === 'dateRange' && f.fieldId === axis.fieldId,
  )
    ? null
    : MONTH_COLUMNS_NEED_A_RANGE;
}
