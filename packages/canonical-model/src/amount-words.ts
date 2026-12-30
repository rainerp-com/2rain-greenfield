/**
 * PAY-FILE-1: an amount in words, one more way a paper of a company prints a
 * number of its record: a cheque, a receipt, a contract. It is worked out from
 * the exact decimal text and never from a floating number.
 *
 * Another language is one more entry of `AMOUNT_WORDS`: the form, the check of a
 * paper, the assistant and the printing all read this table alone.
 */
/** An older reader would print the figure. Provisional: renumbered at merge. */
export const AMOUNT_WORDS_SURFACE_READER = 312;

const ONES = [
  '',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
] as const;
const TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
] as const;
const GROUPS = ['', 'thousand', 'million', 'billion', 'trillion'] as const;

function underThousand(value: number): string {
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const tens =
    rest < 20
      ? ONES[rest]!
      : `${TENS[Math.floor(rest / 10)]!}${rest % 10 ? `-${ONES[rest % 10]!}` : ''}`;
  return [hundreds ? `${ONES[hundreds]!} hundred` : '', tens]
    .filter(Boolean)
    .join(' ');
}
function english(whole: string): string {
  const groups: string[] = [];
  let rest = whole;
  for (let at = 0; rest; at += 1) {
    const words = underThousand(Number(rest.slice(-3)));
    if (words) groups.unshift(`${words}${at ? ` ${GROUPS[at]!}` : ''}`);
    rest = rest.slice(0, -3);
  }
  return groups.join(' ') || 'zero';
}

interface Language {
  /** What the form calls it. */
  readonly label: string;
  readonly minus: string;
  /** Between the whole number and the part of one, "and". */
  readonly and: string;
  /** Digits of a whole number, without zeros in front, as words. */
  readonly whole: (digits: string) => string;
}
export const AMOUNT_WORDS = {
  en: { label: 'English', minus: 'minus', and: 'and', whole: english },
} as const satisfies Record<string, Language>;
export type AmountWordsLanguage = keyof typeof AMOUNT_WORDS;
export const AMOUNT_WORDS_LANGUAGES = Object.keys(AMOUNT_WORDS) as [
  AmountWordsLanguage,
  ...AmountWordsLanguage[],
];
/** The digits before the point that every language has words for. */
export const AMOUNT_WORDS_DIGITS = 15;

/** The kinds of field that hold an amount. */
export const isWordable = (fieldKind: string): boolean =>
  fieldKind === 'moneyFieldType' || fieldKind === 'exactDecimalFieldType';

/**
 * "One thousand two hundred thirty-four and 50/100 CAD", or null when it is no
 * exact amount or too long. The part of one is written as it stands, with two
 * digits at least; none of it is rounded away.
 */
export function amountInWords(
  exact: string,
  language: AmountWordsLanguage,
  currency: string | null,
): string | null {
  const found = /^(-?)0*(\d*)(?:\.(\d+))?$/u.exec(exact);
  if (!found || !/\d/u.test(exact) || found[2]!.length > AMOUNT_WORDS_DIGITS)
    return null;
  const { minus, and, whole }: Language = AMOUNT_WORDS[language];
  const part = (found[3] ?? '').replace(/0+$/u, '').padEnd(2, '0');
  const zero = !found[2] && !/[1-9]/u.test(part);
  const words = `${found[1] && !zero ? `${minus} ` : ''}${whole(found[2]!)} ${and} ${part}/1${'0'.repeat(part.length)}`;
  return `${words[0]!.toUpperCase()}${words.slice(1)}${currency ? ` ${currency}` : ''}`;
}

/** The schema of a paper reads this file, so its type is not named here. */
export const printsAmountInWords = (revision: {
  readonly layout: readonly {
    readonly kind: string;
    readonly words?: string | undefined;
  }[];
}): boolean => revision.layout.some(({ words }) => words !== undefined);

/** The part of a printed place that says it is in words: `field@en`. */
export const wordsToken = (words: AmountWordsLanguage | undefined): string =>
  words ? `@${words}` : '';
