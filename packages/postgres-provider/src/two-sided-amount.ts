/**
 * BOOKS-IN-1: one amount whose choice is said by where it stands. A list of
 * entries has a column for Debit and one for Credit, or one amount where a minus
 * says the second of them. Whoever brings the list says which column is which,
 * so the words of the file do not matter; a design names the amount and the
 * list of two choices, and nothing here knows what they mean.
 */
import type { ImportField } from '../../runtime/src/import-profile/plan.js';

export interface Sides {
  readonly amount: string;
  readonly side: string;
}
/** A column that stands for the first or the second choice, or for both by its
 * sign. No field of a record has such an ID. */
export const sideColumn = (
  { amount }: Sides,
  which: 0 | 1 | 'signed',
): string => `${amount}@${String(which)}`;

/** The column a total that somebody typed is held against, or -1. */
export const placeOfTotal = (
  choices: readonly (string | null | undefined)[],
  sides: Sides | undefined,
  column: string,
): number => {
  const own = choices.indexOf(column);
  if (own >= 0 || !sides) return own;
  if (![0, 1].some((which) => sideColumn(sides, which as 0 | 1) === column))
    return -1;
  const signed = choices.indexOf(sideColumn(sides, 'signed'));
  return signed >= 0 ? signed : choices.indexOf(sides.amount);
};

/** The columns a person may choose beside the amount and the choice. */
export function sideFields<F extends ImportField>(
  fields: readonly F[],
  sides: Sides,
): readonly F[] {
  const amount = fields.find(({ fieldId }) => fieldId === sides.amount);
  const side = fields.find(({ fieldId }) => fieldId === sides.side);
  const [first, second] = side?.options ?? [];
  if (!amount || !first || !second) return [];
  const { formLabel: _formLabel, ...as } = amount;
  void _formLabel;
  const one = (which: 0 | 1 | 'signed', label: string) =>
    ({
      ...as,
      fieldId: sideColumn(sides, which),
      label,
      required: false,
    }) as unknown as F;
  return [
    one(0, first.label),
    one(1, second.label),
    one('signed', `${amount.label}, where a minus is ${second.label}`),
  ];
}

export interface TwoSided {
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
  readonly words: readonly (readonly string[])[];
  /** For each row, which one of the sheet it came from, and by which column. */
  readonly origins: readonly {
    readonly at: number;
    readonly heading: string;
  }[];
  readonly choices: readonly (string | null)[];
  readonly currencies: readonly (string | null)[];
  readonly problems: readonly {
    readonly at: number;
    readonly column: number;
    readonly reason: string;
  }[];
  /** Rows with nothing on either side. */
  readonly none: readonly number[];
  readonly stops: readonly string[];
}
const ZERO = /^-?0*(?:\.0*)?$/u;

/** Null: the amount and its choice stand in columns of their own. */
export function twoSided(
  read: {
    readonly headers: readonly string[];
    readonly rows: readonly (readonly string[])[];
    readonly words: readonly (readonly string[])[];
    readonly problems: TwoSided['problems'];
  },
  choices: readonly (string | null)[],
  currencies: readonly (string | null)[] | undefined,
  sides: Sides,
  fields: ReadonlyMap<string, ImportField>,
): TwoSided | null {
  const at = (which: 0 | 1 | 'signed') =>
    choices.indexOf(sideColumn(sides, which));
  const [first, second, signed] = [at(0), at(1), at('signed')];
  const moved = [first, second, signed].filter((one) => one >= 0);
  if (!moved.length) return null;
  const labels = fields.get(sides.side)!.options!.map(({ label }) => label);
  const amount = fields.get(sides.amount)!.label;
  const stops: string[] = [];
  if (
    (signed >= 0 && moved.length > 1) ||
    choices.includes(sides.amount) ||
    choices.includes(sides.side)
  )
    stops.push(
      `The amount is said twice. Choose the columns of ${labels.join(' and ')}, or one column where a minus is ${labels[1]!}, or ${amount} with the column that says which it is.`,
    );
  else if (signed < 0 && moved.length === 1)
    stops.push(
      `Say which column holds ${labels[first < 0 ? 0 : 1]!} too. If your list has none, bring an empty one.`,
    );
  const said = moved.map((one) => currencies?.[one] ?? null);
  if (new Set(said).size > 1)
    stops.push(
      `${labels.join(' and ')} of one row are in one currency, and you chose two.`,
    );
  const own = choices.flatMap((_, column) =>
    moved.includes(column) ? [] : [column],
  );
  const taken = new Set(own.map((column) => read.headers[column]!));
  const free = (name: string) => {
    let one = name;
    while (taken.has(one)) one += ' *';
    taken.add(one);
    return one;
  };
  const headers = [
    ...own.map((column) => read.headers[column]!),
    free(labels.join(' or ')),
    free(amount),
  ];
  const wrong = new Map<number, Map<number, string>>();
  for (const { at: row, column, reason } of read.problems)
    wrong.set(row, (wrong.get(row) ?? new Map()).set(column, reason));
  const rows: string[][] = [];
  const words: string[][] = [];
  const origins: { at: number; heading: string }[] = [];
  const problems: { at: number; column: number; reason: string }[] = [];
  const none: number[] = [];
  for (const [index, cells] of read.rows.entries()) {
    const found = wrong.get(index);
    let some = false;
    for (const column of moved) {
      const cell = cells[column]!.trim();
      const word = read.words[index]![column]!;
      const unread = found?.get(column);
      if (unread === undefined && ZERO.test(cell)) continue;
      const minus = cell.startsWith('-');
      const side =
        column === signed ? Number(minus) : Number(column === second);
      const place = rows.length;
      some = true;
      rows.push([
        ...own.map((one) => cells[one]!),
        labels[side]!,
        minus && column === signed ? cell.slice(1) : cell,
      ]);
      words.push([
        ...own.map((one) => read.words[index]![one]!),
        labels[side]!,
        minus && column === signed ? cell.slice(1) : word,
      ]);
      origins.push({ at: index, heading: read.headers[column]! });
      for (const [to, from] of own.entries()) {
        const reason = found?.get(from);
        if (reason !== undefined)
          problems.push({ at: place, column: to, reason });
      }
      const reason =
        unread ??
        (minus && column !== signed
          ? `${word.trim()} stands under ${read.headers[column]!}. An amount below nothing belongs on the other side: write it there without the minus.`
          : undefined);
      if (reason !== undefined)
        problems.push({ at: place, column: own.length + 1, reason });
    }
    if (!some) none.push(index);
  }
  return {
    headers,
    rows,
    words,
    origins,
    choices: [
      ...own.map((column) => choices[column]!),
      sides.side,
      sides.amount,
    ],
    currencies: [
      ...own.map((column) => currencies?.[column] ?? null),
      null,
      said[0] ?? null,
    ],
    problems,
    none,
    stops,
  };
}
