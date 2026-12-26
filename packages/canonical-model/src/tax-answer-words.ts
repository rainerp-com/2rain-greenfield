/**
 * SALES-TAX-T4A: what the company's tax rules answered for each line of a bill,
 * and what a person reads of it. The answers are the database's
 * (`tax_rule_lines`, 0321); nothing here chooses a code.
 */
export interface TaxAnswer {
  readonly lineId: string;
  readonly number: string | null;
  readonly kind: string | null;
  readonly place: string | null;
  /** The code the line is taxed with; null where it has no answer. */
  readonly code: string | null;
  readonly ruleFrom: string | null;
  readonly ruleCode: string | null;
  /** Set where a person chose the code. */
  readonly reason: string | null;
  readonly problem?:
    | 'date'
    | 'kind'
    | 'place'
    | 'places'
    | 'placeUnknown'
    | 'rule'
    | 'changed'
    | 'differs'
    | undefined;
  /** What the problem is about: a place as it is typed, or the other code. */
  readonly named?: string | null | undefined;
}

const OWN = 'or type a tax code on the line and the reason for it';

/** What is wrong with one line, and the way on. */
export function taxProblemWords(answer: TaxAnswer): string {
  const { kind, place, named, ruleCode, ruleFrom } = answer;
  const rule = `the rule for “${kind ?? ''}” in ${place ?? ''} from ${ruleFrom ?? ''} says ${ruleCode ?? ''}`;
  switch (answer.problem) {
    case 'date':
      return 'the invoice has no date, so no tax rule can be looked up. Fill in the date.';
    case 'kind':
      return `it does not say what kind of line it is. Type its kind, ${OWN}.`;
    case 'place':
      return `neither what it was drafted from nor this invoice names a place. Type the place, ${OWN}.`;
    case 'places':
      return `what it was drafted from names more than one place: ${named ?? ''}. Correct them, ${OWN}.`;
    case 'placeUnknown':
      return `“${named ?? ''}” is not a place on the Sales tax page. Correct the place, ${OWN}.`;
    case 'rule':
      return `there is no tax rule for “${kind ?? ''}” in ${place ?? ''}. Ask whoever keeps the Sales tax page to enter one, ${OWN}.`;
    case 'changed':
      return `when it was drafted its tax code was ${named ?? ''}; now ${rule}. Type ${ruleCode ?? ''} on the line to take it, or ${named ?? ''} and the reason to keep it.`;
    case 'differs':
      return `its tax code is ${named ?? ''}, but ${rule}. Type ${ruleCode ?? ''}, or keep ${named ?? ''} and type the reason.`;
    case undefined:
      return '';
  }
}

export const lineWords = (
  name: string | null | undefined,
  number: string | null | undefined,
  /** LOST-UNIT-2: a charge without words of its own is known by its amount. */
  amount?: string | null | undefined,
): string =>
  name
    ? `“${name}”`
    : number
      ? `Line ${number}`
      : amount && /^-?\d+(?:\.\d+)?$/u.test(amount)
        ? `The line of ${amount.replace(/^(-?\d+)(?:\.(\d*?)0*)?$/u, (_, whole: string, cents = '') => `${whole}.${String(cents).padEnd(2, '0')}`)}`
        : 'A line';

/** Null when every line has an answer; else each that has none, by name. */
export function taxAnswerRefusal(
  lines: readonly {
    readonly name: string | null;
    readonly number: string | null;
    readonly amount?: string | null;
    readonly answer: TaxAnswer;
  }[],
): string | null {
  const open = lines.filter((line) => line.answer.problem !== undefined);
  if (!open.length) return null;
  const said = open
    .slice(0, 5)
    .map(
      ({ name, number, amount, answer }) =>
        `${lineWords(name, number, amount)}: ${taxProblemWords(answer)}`,
    );
  const more = open.length - said.length;
  return [
    ...said,
    ...(more
      ? [
          `${String(more)} more ${more === 1 ? 'line has' : 'lines have'} no answer either.`,
        ]
      : []),
    'Nothing was issued.',
  ].join(' ');
}

/** Why a line has its code, in one sentence; null where it has none. */
export function taxReasonWords(
  answer: Pick<
    TaxAnswer,
    'kind' | 'place' | 'ruleFrom' | 'ruleCode' | 'reason'
  >,
): string | null {
  if (answer.reason !== null)
    return `chosen by a person: ${answer.reason}.${answer.ruleCode !== null ? ` The rule says ${answer.ruleCode}.` : ' No rule answers for it.'}`;
  return answer.ruleFrom === null
    ? null
    : `${answer.kind ?? ''}, ${answer.place ?? ''}, rule from ${answer.ruleFrom}`;
}

/** Why each line of one bill has its tax code, as its page shows it. */
export interface TaxReasons {
  /** Issued: as it was stored then. Else as it stands now, still a draft. */
  readonly issued: boolean;
  readonly lines: readonly (Omit<TaxAnswer, 'number'> & {
    readonly number: string | null;
    readonly taxes: readonly {
      readonly name: string;
      readonly rate: string;
      /** On an issued bill: why this line was not charged it (SALES-TAX-T5). */
      readonly notCharged?: string | undefined;
    }[];
    /** Why Issue would refuse the code itself, on a draft. */
    readonly unusable?: 'unknown' | 'retired' | 'noRate' | null | undefined;
  })[];
}

const UNUSABLE = {
  unknown: 'This code is not on the list of tax codes. ',
  retired: 'This code is no longer used, so nothing is issued with it. ',
  noRate:
    'This code has no rate yet on the day of the invoice, so nothing is issued with it. ',
} as const;

/** One row for each line, in the order a person counts them. */
export function taxReasonRows(
  reasons: TaxReasons,
): readonly (readonly [line: string, code: string, why: string])[] {
  const at = (number: string | null) =>
    number?.trim() && Number.isFinite(Number(number))
      ? Number(number)
      : Number.MAX_VALUE;
  return [...reasons.lines]
    .sort((left, right) => at(left.number) - at(right.number))
    .map((line) => {
      const taxes = line.unusable
        ? UNUSABLE[line.unusable]
        : line.taxes.length
          ? `${line.taxes.map((tax) => `${tax.name} ${tax.rate} %${tax.notCharged === undefined ? '' : ` (not charged: ${tax.notCharged})`}`).join(', ')}. `
          : line.code === null
            ? ''
            : 'No tax. ';
      const why =
        line.problem === undefined
          ? (taxReasonWords(line) ?? '')
          : taxProblemWords(line);
      return [
        [line.number && `Line ${line.number}`, line.kind]
          .filter(Boolean)
          .join(', ') || 'A line',
        line.code ?? 'none yet',
        taxes + why.charAt(0).toUpperCase() + why.slice(1),
      ] as const;
    });
}
