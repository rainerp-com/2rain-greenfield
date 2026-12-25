/**
 * BUDGET-CHARTS-1: "Paste rows" on the list of a company's budget. This file
 * reads what was copied from a spreadsheet; the page is in the component
 * registry (`budgetPasteBody`), the rights and the saves in the runtime.
 * Nothing is guessed: what can be read two ways is asked or refused by its
 * line, and a person reads every row before anything is stored.
 */
import { createHash } from 'node:crypto';
import { numberStyle } from '@north-star/runtime/file-words';
import {
  equal,
  normalize,
  parseAmount,
  parseStoredNumber,
  toDecimalString,
  type NumberStyle,
} from '../../../packages/runtime/src/import-profile/exact-decimal.js';

export const BUDGET_PASTE_PARAMETER = 'budgetRows';
/** Fits the form a page may send, whatever it is made of. */
export const MOST_PASTED_LETTERS = 20_000;
export const MOST_PASTED_ROWS = 300;

export interface PastedRow {
  readonly line: number;
  readonly account: string;
  /** YYYY-MM */
  readonly month: string;
  readonly amount: string;
}
export interface PastedBudget {
  readonly rows: readonly PastedRow[];
  /** What stands in the way; with one of these nothing is added. */
  readonly problems: readonly string[];
  /** What was left out on purpose, said to the reader. */
  readonly notes: readonly string[];
  /** The numbers can be read two ways: the person says which. */
  readonly askStyle: boolean;
}

const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
export interface BudgetPasteAsk {
  readonly company: string;
}
export function readBudgetPasteAsk(url: URL): BudgetPasteAsk | null {
  const company = url.searchParams.getAll('company');
  return url.searchParams.getAll(BUDGET_PASTE_PARAMETER).length === 1 &&
    company.length === 1 &&
    UUID.test(company[0]!)
    ? { company: company[0]! }
    : null;
}
export const budgetPasteHref = ({ company }: BudgetPasteAsk): string =>
  `/?${new URLSearchParams({ [BUDGET_PASTE_PARAMETER]: 'paste', company }).toString()}`;

/** One press stores a row once, however often it is sent. */
export function pastedRowId(key: string, row: PastedRow): string {
  const hex = createHash('sha256')
    .update(JSON.stringify([key, row.account, row.month]))
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const NAMES = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];
const TWO_WAYS = 'can be read two ways';
/** YYYY-MM; a reason, when it looks like a month and is not certain; null. */
export function monthOf(
  text: string,
): { readonly month: string } | { readonly unsure: string } | null {
  const value = text.trim();
  const at = (year: string, month: number) =>
    month >= 1 && month <= 12
      ? { month: `${year}-${String(month).padStart(2, '0')}` }
      : null;
  const iso = /^(\d{4})-(\d{1,2})(?:-(\d{2}))?$/u.exec(value);
  if (iso) {
    const day = iso[3];
    if (day) {
      const known = new Date(
        `${iso[1]!}-${iso[2]!.padStart(2, '0')}-${day}T00:00:00Z`,
      );
      // An impossible month or day is no month, also where it has no date.
      if (Number.isNaN(known.getTime()) || known.getUTCDate() !== Number(day))
        return null;
    }
    return at(iso[1]!, Number(iso[2]));
  }
  const slash = /^(\d{1,2})\/(\d{4})$/u.exec(value);
  if (slash) return at(slash[2]!, Number(slash[1]));
  const word = /^([a-z]{3,9})\.?[ -](\d{2}|\d{4})$/iu.exec(value);
  if (word) {
    const name = word[1]!.toLowerCase();
    const index = NAMES.findIndex(
      (full) =>
        full === name ||
        full.slice(0, 3) === name ||
        (name === 'sept' && full === 'september'),
    );
    if (index < 0) return null;
    if (word[2]!.length === 2)
      return {
        unsure: `“${value}” ${TWO_WAYS}, as a day or as a year. Write ${NAMES[index]!.replace(/^./u, (c) => c.toUpperCase())} 20${word[2]!} or 20${word[2]!}-${String(index + 1).padStart(2, '0')}`,
      };
    return at(word[2]!, index + 1);
  }
  return /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/u.test(value)
    ? {
        unsure: `“${value}” ${TWO_WAYS}, day or month first. Write it as 2027-04`,
      }
    : null;
}

/** Currencies written with a plain “$”. */
const DOLLARS = new Set(['CAD', 'USD', 'AUD', 'NZD', 'MXN', 'HKD', 'SGD']);
const EMPTY = new Set(['', '-', '–', '—']);
const TOTAL = /^(?:grand |sub)?-?total\b/iu;

/** Reads pasted cells: one row for each account and month, or a column for
 * each month. `style` is what the person said the numbers look like. */
export function readBudgetPaste(
  text: string,
  budget: {
    readonly currencyCode: string;
    readonly scale: number;
    readonly accountLength: number;
  },
  style: NumberStyle | null,
): PastedBudget {
  const problems: string[] = [];
  const notes: string[] = [];
  const none = (problem: string): PastedBudget => ({
    rows: [],
    problems: [problem],
    notes: [],
    askStyle: false,
  });
  if (text.length > MOST_PASTED_LETTERS)
    return none(
      `This is more than one page can take. Paste fewer accounts at a time (at most ${String(MOST_PASTED_ROWS)} amounts).`,
    );
  const split = text.includes('\t') ? '\t' : ';';
  const lines = text
    .replaceAll('\u00a0', ' ')
    .split(/\r\n|\r|\n/u)
    .map((line, index) => ({
      line: index + 1,
      cells: line.split(split).map((cell) => cell.trim()),
    }))
    .filter(({ cells }) => cells.some((cell) => cell !== ''));
  if (!lines.length) return none('Paste the rows first.');
  if (lines.every(({ cells }) => cells.length < 2))
    return none(
      'No columns were found. Copy the cells in the spreadsheet and paste them here, so that the columns stay apart.',
    );

  // Which cells are amounts, before any of them is read.
  const cells: {
    line: number;
    account: string;
    month: string;
    text: string;
  }[] = [];
  const [first, ...others] = lines as [(typeof lines)[number], ...typeof lines];
  // The first column holds account codes; 4000-01 is a code and no month.
  const heads = first.cells.map((cell, column) =>
    column ? monthOf(cell) : null,
  );
  // A first line that names months and holds no amount is a heading.
  const named = heads.filter((head) => head !== null).length;
  const wide =
    named > 1 ||
    (named === 1 &&
      !first.cells.some(
        (cell, column) =>
          column > 0 &&
          heads[column] === null &&
          (parseAmount(cell, 'dot') ?? parseAmount(cell, 'comma')) !== null,
      ));
  if (wide) {
    for (const head of heads)
      if (head && 'unsure' in head) problems.push(`Heading: ${head.unsure}.`);
    const months = heads.flatMap((head, column) =>
      head && 'month' in head ? [{ column, month: head.month }] : [],
    );
    const twice = months.find(
      ({ month }, index) => months.findIndex((m) => m.month === month) < index,
    );
    if (twice) problems.push(`Heading: ${twice.month} stands there twice.`);
    const left = first.cells.flatMap((head, column) =>
      column > 0 && heads[column] === null && head ? [`“${head}”`] : [],
    );
    if (left.length)
      notes.push(
        `Not taken, because the heading is no month: ${left.join(', ')}.`,
      );
    first.cells.forEach((head, column) => {
      const filled = others.find(({ cells: row }) => row[column]);
      if (column > 0 && !head && filled)
        problems.push(
          `Heading: column ${String(column + 1)} has none, and line ${String(filled.line)} has “${filled.cells[column]!}” in it. Give it its month, or leave the column out.`,
        );
    });
    for (const { line, cells: row } of others) {
      const extra = row.findIndex(
        (cell, column) => cell !== '' && column >= first.cells.length,
      );
      if (extra >= 0)
        problems.push(
          `Line ${String(line)}: an amount stands under no heading.`,
        );
      for (const { column, month } of months)
        cells.push({
          line,
          account: row[0] ?? '',
          month,
          text: row[column] ?? '',
        });
    }
  } else {
    const heading =
      monthOf(first.cells[1] ?? '') === null &&
      !/\d/u.test(first.cells[2] ?? '');
    for (const { line, cells: row } of heading ? others : lines) {
      if (row.slice(3).some((cell) => cell !== '') || row.length < 3) {
        problems.push(
          `Line ${String(line)}: three columns are needed: account code, month, amount.`,
        );
        continue;
      }
      const month = monthOf(row[1]!);
      if (!month || 'unsure' in month) {
        problems.push(
          `Line ${String(line)}: ${month ? month.unsure : `“${row[1]!}” is no month. Write it as 2027-04`}.`,
        );
        continue;
      }
      cells.push({
        line,
        account: row[0]!,
        month: month.month,
        text: row[2]!,
      });
    }
  }

  const amounts = cells.filter(
    ({ account, text: cell }) => !EMPTY.has(cell) && !TOTAL.test(account),
  );
  const proven = numberStyle(amounts.map(({ text: cell }) => cell));
  const read = (cell: string, as: NumberStyle) => {
    const parsed = parseAmount(cell, as);
    return (
      parsed && { ...parsed, plain: toDecimalString(normalize(parsed.value)) }
    );
  };
  const askStyle =
    !style &&
    !proven &&
    amounts.some(({ text: cell }) => {
      const [dot, comma] = [read(cell, 'dot'), read(cell, 'comma')];
      return dot?.plain !== comma?.plain;
    });
  const chosen = style ?? proven ?? 'dot';

  const rows: PastedRow[] = [];
  const seen = new Map<string, number>();
  const totals = new Set<number>();
  const bare: string[] = [];
  for (const { line, account, month, text: cell } of cells) {
    const at = `Line ${String(line)}`;
    if (TOTAL.test(account)) {
      totals.add(line);
      continue;
    }
    if (EMPTY.has(cell)) {
      if (!wide) problems.push(`${at}: the amount is empty.`);
      else if (account)
        bare.push(`line ${String(line)} (${account}), ${month}`);
      continue;
    }
    if (!account) {
      problems.push(`${at}: the account code is empty.`);
      continue;
    }
    if (account.length > budget.accountLength) {
      problems.push(`${at}: the account code is too long.`);
      continue;
    }
    const parsed = read(cell, chosen);
    if (!parsed) {
      if (!askStyle)
        problems.push(`${at}: “${cell}” is not read as an amount.`);
      continue;
    }
    if (parsed.currency && parsed.currency !== budget.currencyCode) {
      problems.push(
        `${at}: “${cell}” is in ${parsed.currency}, and the budget is in ${budget.currencyCode}. Nothing is converted.`,
      );
      continue;
    }
    // "$" names no one currency, but it is no sign of the euro.
    if (
      parsed.marked &&
      !parsed.currency &&
      !DOLLARS.has(budget.currencyCode)
    ) {
      problems.push(
        `${at}: “${cell}” has a sign that does not belong to ${budget.currencyCode}. Nothing is converted.`,
      );
      continue;
    }
    if ((parsed.plain.split('.')[1]?.length ?? 0) > budget.scale) {
      if (!askStyle)
        problems.push(
          `${at}: “${cell}” has more than ${String(budget.scale)} decimals. Nothing is rounded.`,
        );
      continue;
    }
    const key = JSON.stringify([account, month]);
    const before = seen.get(key);
    if (before !== undefined) {
      problems.push(
        `${at}: account ${account} has an amount for ${month} already, in line ${String(before)}.`,
      );
      continue;
    }
    seen.set(key, line);
    rows.push({ line, account, month, amount: parsed.plain });
  }
  if (bare.length)
    notes.push(
      `${String(bare.length)} ${bare.length === 1 ? 'cell is' : 'cells are'} empty or “-” and not taken, so there is no budget for: ${bare.slice(0, 10).join('; ')}${bare.length > 10 ? `; and ${String(bare.length - 10)} more` : ''}. Write 0 where nothing is planned.`,
    );
  if (totals.size)
    notes.push(
      `Not taken, because it is a total and no account: line ${[...totals].join(', ')}.`,
    );
  if (rows.length > MOST_PASTED_ROWS)
    problems.push(
      `These are ${String(rows.length)} amounts. Paste at most ${String(MOST_PASTED_ROWS)} at a time.`,
    );
  if (!rows.length && !problems.length && !askStyle)
    problems.push('There is no amount in what was pasted.');
  return { rows: askStyle ? [] : rows, problems, notes, askStyle };
}

/** The same amount, however its zeros are written. */
const sameAmount = (left: string, right: string): boolean => {
  const [a, b] = [parseStoredNumber(left), parseStoredNumber(right)];
  return a !== null && b !== null && equal(a, b);
};

/** What stands stored already for the pasted accounts and months. */
export function budgetedAlready(
  rows: readonly PastedRow[],
  stored: readonly {
    readonly recordId: string;
    readonly account: string;
    readonly day: string;
    readonly amount: string;
  }[],
  key: string,
): {
  /** Stored by this very press before, with this very amount. */
  readonly done: ReadonlySet<string>;
  readonly problems: readonly string[];
} {
  const at = (account: string, month: string) =>
    JSON.stringify([account.trim(), month]);
  const known = new Map<string, (typeof stored)[number][]>();
  for (const row of stored) {
    const place = at(row.account, row.day.slice(0, 7));
    known.set(place, [...(known.get(place) ?? []), row]);
  }
  const done = new Set<string>();
  const problems: string[] = [];
  for (const row of rows) {
    const found = known.get(at(row.account, row.month)) ?? [];
    if (!found.length) continue;
    const id = pastedRowId(key, row);
    if (
      found.some(
        (one) => one.recordId === id && sameAmount(one.amount, row.amount),
      )
    )
      done.add(id);
    else
      problems.push(
        `Line ${String(row.line)}: account ${row.account}, ${row.month}: ${found[0]!.amount} stands already; ${row.amount} was not saved. Change the stored one, or leave this line out.`,
      );
  }
  return { done, problems };
}

/**
 * How many of the pasted rows are in the budget after a press: read back from
 * what is stored; where that is too much to read, what the press itself saved.
 */
export const addedNow = (
  rows: readonly PastedRow[],
  stored:
    { readonly rows: Parameters<typeof budgetedAlready>[1] } | null | 'many',
  key: string,
  saved: number,
): number =>
  stored === null || stored === 'many'
    ? saved
    : budgetedAlready(rows, stored.rows, key).done.size;
