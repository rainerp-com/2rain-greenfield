/** WEAR-1: a way of wear, and what each month becomes, in words. */
import type { StepPart } from './step-engines.js';

/** What the register tells of a way (`wear_told`). */
export interface WearTold {
  readonly way: string;
  readonly label: string;
  /** Percent a year. */
  readonly rate: string | null;
  readonly half: boolean;
}
/** A way with its months, from the month `from` on (`wear_of_new`). */
export interface WearOfNew extends WearTold {
  readonly from: string;
  /** With half: the months of the first financial year. */
  readonly halfMonths: number | null;
  /** In the smallest part of the currency. */
  readonly months: readonly string[];
}
export const wearWords = ({ label, rate, half }: WearTold): string =>
  `${label}${rate ? `, ${rate} % a year` : ''}${half ? ', half in the first financial year' : ''}`;

/** The month `by` months after `from`, both as YYYY-MM. */
export const monthAfter = (from: string, by: number): string => {
  const at = Number(from.slice(0, 4)) * 12 + Number(from.slice(5, 7)) - 1 + by;
  return `${String(Math.floor(at / 12)).padStart(4, '0')}-${String((at % 12) + 1).padStart(2, '0')}`;
};

/** Every month in one table, with what is left after it. */
export function wearTable(
  title: string,
  from: string,
  opening: bigint,
  /** What each column says of each month; the last one counts what is left. */
  columns: readonly {
    readonly label: string;
    readonly months: readonly string[];
  }[],
  money: (minor: string) => string,
): StepPart {
  let left = opening;
  const last = columns.at(-1)!.months;
  return {
    kind: 'table',
    title,
    columns: [
      { label: 'Month' },
      ...columns.map(({ label }) => ({ label, figures: true as const })),
      { label: 'Left after it', figures: true },
    ],
    rows: Array.from(
      { length: Math.max(...columns.map(({ months }) => months.length)) },
      (_, at) => {
        left -= BigInt(last[at] ?? '0');
        return [
          monthAfter(from, at),
          ...columns.map(({ months }) =>
            months[at] === undefined ? '' : money(months[at]),
          ),
          money(String(left)),
        ];
      },
    ),
  };
}

/** The months as one line, equal ones that follow each other said once. */
export function monthsInWords(
  { from, months }: Pick<WearOfNew, 'from' | 'months'>,
  money: (minor: string) => string,
): string {
  const groups: { at: number; many: number; amount: string }[] = [];
  for (const [at, amount] of months.entries()) {
    const before = groups.at(-1);
    if (before?.amount === amount) before.many += 1;
    else groups.push({ at, many: 1, amount });
  }
  return groups
    .map(({ at, many, amount }) =>
      many === 1
        ? `${monthAfter(from, at)} ${money(amount)}`
        : `${monthAfter(from, at)} to ${monthAfter(from, at + many - 1)} ${money(amount)} each`,
    )
    .join(', ');
}

/** WEAR-1: why a way cannot be chosen, or an asset not be put in service with
 * the way of its account. */
export const WEAR_REFUSALS: Readonly<Record<string, string>> = Object.freeze({
  wearOf:
    'Choose an account or type the number of one asset: one of the two, not both.',
  wayUnknown: 'Choose how it wears from the list.',
  rateNeeded: 'This way needs a rate. Type the percent a year, for example 30.',
  rateUnasked: 'This way has no rate. Leave the percent empty.',
  rateOutside:
    'The rate is a percent a year above 0 and up to 100, with at most four decimals.',
  halfLife:
    'Half in the first financial year needs a useful life of 12 months or more. Use a longer life, or choose a way without it.',
  halfBooked:
    'Whether the first financial year counts half is said before its first month is booked. Take the booked months back first, the newest first.',
  // The same, where the question was left empty.
  halfUnsaid:
    'This asset counts half in its first financial year, and that stays. Answer Yes at “Half in the first financial year of the company” and read it again: that is enough, no booked month has to be taken back for it.',
  wearSame: 'It wears that way already. There is nothing to change.',
  wearNoChange:
    'Nothing was changed on this asset, so nothing can be taken back.',
});
/** The ones that name a month. */
export function wearRefusal(code: string, detail = ''): string | undefined {
  if (code === 'halfYear')
    return `Its first financial year counts half, and that year is not over in the books. Change it from ${detail} on, or take its booked months back first.`;
  if (code === 'wearBooked')
    return `The month ${detail} is booked by the last change, so it cannot be taken back as it is. Take the booked months back first, or choose a way again: that counts from the first month that is not booked.`;
  return WEAR_REFUSALS[code];
}
