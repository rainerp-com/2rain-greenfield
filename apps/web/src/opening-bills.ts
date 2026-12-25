import { cleanOldNumber } from '../../../packages/canonical-model/src/open-item.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

/**
 * MOVE-IN-1, "Open bills at the start day": beside the list of an invoice or a
 * bill whose owner added it. A person types or pastes what was still open in
 * the old system, reads every row and the sum, and confirms. This file reads
 * what was typed and checks it; the forms are the SurfaceRuntime's, and the
 * figures of the books and the press `postgres-provider/src/opening-bills.ts`.
 */
export const OPENING_BILLS = 'openingBills';
export const BILLS_STEP = 'billsStep';
export const BILLS_KEY = 'billsKey';
/** Bills one press brings in: each is a record and an entry of its own. */
export const MOST_BILLS = 50;
export const BLANK_ROWS = 5;

export interface OpeningBill {
  readonly partyId: string;
  readonly number: string;
  readonly date: string;
  /** '' when the bill names none. */
  readonly due: string;
  readonly currency: string;
  /** Exact, two decimals. */
  readonly amount: string;
}
export interface OpeningBillsInto {
  readonly entityId: string;
  readonly direction: 'receivable' | 'payable';
  readonly partyEntityId: string;
  readonly hasDue: boolean;
  readonly operationIds: readonly string[];
}
export interface BroughtIn {
  readonly recordId: string;
  readonly number: string;
  readonly partyId: string | null;
  readonly date: string;
  readonly currency: string;
  readonly amount: string;
}
export interface OpeningBillsRead {
  /** The day the books start and the day before it; null: not set yet. */
  readonly start: string | null;
  readonly day: string | null;
  /** Whether that day is over, and not closed for opening amounts. */
  readonly open: boolean;
  readonly bills: readonly BroughtIn[];
}
export type OpeningBillResult =
  | { readonly status: 'entered'; readonly recordId: string }
  | { readonly status: 'refused'; readonly error: unknown };
/** The same for the page: in words, or whether it was entered is not known. */
export type SaidBillResult =
  | { readonly status: 'entered'; readonly recordId: string }
  | { readonly status: 'refused'; readonly said: string }
  | { readonly status: 'unknown' };
export interface OpeningBillsGateway {
  into(
    view: RequestRuntimeView,
    entityId: string,
  ): Promise<OpeningBillsInto | null>;
  read(
    view: RequestRuntimeView,
    company: string,
    entityId: string,
  ): Promise<OpeningBillsRead | 'withheld'>;
  /** The records a form with this key made. */
  made(
    view: RequestRuntimeView,
    key: string,
    bills: number,
  ): Promise<readonly string[]>;
  /** One confirmation for each bill, for the page that shows them. */
  confirmations(
    view: RequestRuntimeView,
    entityId: string,
    key: string,
    bills: readonly OpeningBill[],
  ): Promise<readonly string[]>;
  /** Each bill whole or not at all; the same key and yes add nothing twice. */
  enter(
    view: RequestRuntimeView,
    company: string,
    entityId: string,
    key: string,
    bills: readonly (OpeningBill & { readonly grant: string })[],
  ): Promise<readonly OpeningBillResult[]>;
}

export const BILLS_WORDS = {
  receivable: {
    who: 'Customer',
    owed: 'owed by customers',
    account: 'the receivable account',
    entry: 'comes onto what customers owe',
  },
  payable: {
    who: 'Supplier',
    owed: 'owed to suppliers',
    account: 'the payable account',
    entry: 'comes onto what you owe suppliers',
  },
} as const;

/** One row as somebody typed it. */
export interface TypedBill {
  readonly who: string;
  readonly number: string;
  readonly date: string;
  readonly due: string;
  readonly amount: string;
}
export const COLUMNS = ['who', 'number', 'date', 'due', 'amount'] as const;

/**
 * An amount of money as people write it, in cents, or null. "1,200.00" and
 * "1200" are read; "1.200" and "1.200,00" are not guessed at.
 */
export function openingCents(typed: string): bigint | null {
  const text = typed.trim().replace(/^\$\s?/u, '');
  const match =
    /^(\d{1,15})(?:\.(\d{1,2}))?$/u.exec(text) ??
    /^(\d{1,3}(?:,\d{3}){1,4})(?:\.(\d{1,2}))?$/u.exec(text);
  return match
    ? BigInt(match[1]!.replaceAll(',', '') + (match[2] ?? '').padEnd(2, '0'))
    : null;
}
export const centsText = (cents: bigint): string => {
  const digits = String(cents < 0n ? -cents : cents).padStart(3, '0');
  return `${cents < 0n ? '-' : ''}${digits.slice(0, -2)}.${digits.slice(-2)}`;
};
/** The same for a person: 1,200.00. */
export const moneyWords = (cents: bigint): string =>
  centsText(cents).replace(/\B(?=(?:\d{3})+(?=\.))/gu, ',');

/** A real day as 2026-01-31, or null. Other ways of writing one are refused:
 * 03/04/2026 is two days. */
export function openingDay(typed: string): string | null {
  const text = typed.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(text)) return null;
  const at = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === text
    ? text
    : null;
}

/** Rows copied out of a spreadsheet: cells between tabs. A first row without
 * any digit is the heading and is left out; a bill has a number or a date. */
export function pastedBills(text: string): {
  readonly rows: readonly TypedBill[];
  readonly problems: readonly string[];
} {
  const problems: string[] = [];
  const rows: TypedBill[] = [];
  for (const [index, line] of text.split(/\r\n|\r|\n/u).entries()) {
    if (line.trim() === '') continue;
    const cells = line.split('\t').map((c) => c.trim());
    if (index === 0 && !/\d/u.test(line)) continue;
    if (cells.length !== COLUMNS.length) {
      problems.push(
        `Pasted line ${String(index + 1)} has ${String(cells.length)} ${cells.length === 1 ? 'column' : 'columns'}, not five. Copy these columns, in this order: name, number, date, due date, amount left. Leave a due date nobody knows empty.`,
      );
      continue;
    }
    const [who, number, date, due, amount] = cells as [
      string,
      string,
      string,
      string,
      string,
    ];
    rows.push({ who, number, date, due, amount });
  }
  return { rows, problems };
}

/** The typed rows of the form, blank ones left out, then the pasted ones. Each
 * number is cleaned here, once: this is what is shown, compared and stored. */
export function typedBills(submission: Readonly<Record<string, string>>) {
  const typed: TypedBill[] = [];
  for (let at = 0; at < MOST_BILLS + BLANK_ROWS; at += 1) {
    const row = Object.fromEntries(
      COLUMNS.map((name) => [
        name,
        (submission[`bill_${String(at)}_${name}`] ?? '').trim(),
      ]),
    ) as unknown as TypedBill;
    if (COLUMNS.some((name) => row[name] !== '')) typed.push(row);
  }
  const pasted = pastedBills(submission.billsPasted ?? '');
  return {
    rows: [...typed, ...pasted.rows].map((row) => ({
      ...row,
      number: cleanOldNumber(row.number),
    })),
    problems: pasted.problems,
    currency: (submission.billsCurrency ?? '').trim().toUpperCase(),
    total: (submission.billsTotal ?? '').trim(),
    key: submission[BILLS_KEY] ?? '',
  };
}
export type TypedBills = ReturnType<typeof typedBills>;

/** Numbers and names are compared without upper and lower case. INV-71 and
 * INV71 stay two: nothing else is guessed. */
const foldedNumber = (number: string) => cleanOldNumber(number).toLowerCase();
export const foldedName = foldedNumber;

/** Every row checked: what stops it, by its line, or the bills themselves. */
export function checkedBills(
  typed: TypedBills,
  into: Pick<OpeningBillsInto, 'direction' | 'hasDue'>,
  read: OpeningBillsRead,
  /** The records of a name as this person's own reads show them; or why nobody
   * knows: the names are not for this person, or the list was not read to its
   * end. */
  named: ReadonlyMap<string, readonly string[] | 'withheld' | 'unread'>,
): {
  readonly problems: readonly string[];
  readonly bills: readonly OpeningBill[];
  readonly cents: bigint;
} {
  const problems = [...typed.problems];
  const { who } = BILLS_WORDS[into.direction];
  if (!typed.rows.length && !problems.length)
    problems.push('Type or paste at least one bill.');
  if (typed.rows.length > MOST_BILLS)
    problems.push(
      `These are ${String(typed.rows.length)} bills. Enter at most ${String(MOST_BILLS)} at a time; the page keeps the sum of all of them.`,
    );
  if (!/^[A-Z]{3}$/u.test(typed.currency))
    problems.push(
      'Type the currency of these bills as three letters, for example CAD.',
    );
  const taken = new Set(
    read.bills.map((b) =>
      JSON.stringify([
        into.direction === 'payable' ? b.partyId : null,
        foldedNumber(b.number),
      ]),
    ),
  );
  const bills: OpeningBill[] = [];
  let cents = 0n;
  for (const [index, row] of typed.rows.entries()) {
    const say = (sentence: string) =>
      problems.push(
        `Row ${String(index + 1)}${row.number ? `, ${row.number}` : ''}: ${sentence}`,
      );
    const known = named.get(foldedName(row.who));
    const found = typeof known === 'string' ? [] : (known ?? []);
    if (!row.who) say(`${who} is missing.`);
    else if (known === 'withheld')
      say(
        `you may not see the names of ${who.toLowerCase()}s, so nobody can be found by name. Ask someone who may see them to bring this in.`,
      );
    else if (known === 'unread')
      say(
        `the list was not read to its end, so there may be more than one ${who.toLowerCase()} called “${row.who}”. Try again, or give this one a name fewer others contain.`,
      );
    else if (!found.length)
      say(
        `no ${who.toLowerCase()} is called “${row.who}”. Write the name as it stands on the list, or add it first.`,
      );
    else if (found.length > 1)
      say(
        `more than one ${who.toLowerCase()} is called “${row.who}”. Give one of them another name first.`,
      );
    if (!row.number) say('its number is missing.');
    else if (row.number.length > 120)
      say('its number is longer than 120 characters.');
    const date = openingDay(row.date);
    if (!date)
      say(
        `its date “${row.date}” is not a day. Write it as year-month-day, for example 2026-01-31.`,
      );
    else if (read.start && date >= read.start)
      say(
        `its date is ${date}, and your books start on ${read.start}. Enter it the ordinary way.`,
      );
    const due = row.due === '' ? '' : openingDay(row.due);
    if (due === null)
      say(
        `its due date “${row.due}” is not a day. Write it as year-month-day, or leave it empty.`,
      );
    else if (due !== '' && !into.hasDue)
      say('this kind of document has no due date. Leave it empty.');
    else if (due !== '' && date && due < date)
      say('its due date is before its date.');
    const amount = openingCents(row.amount);
    if (amount === null && /^(?:-|−|\(.*\)$)/u.test(row.amount))
      say(
        `its amount “${row.amount}” is less than nothing. A credit or a payment left over in the old system is not brought in here.`,
      );
    else if (amount === null)
      say(
        `its amount “${row.amount}” cannot be read. Write only the number, for example 1200.00.`,
      );
    else if (amount === 0n) say('nothing is left to pay on it.');
    else cents += amount;
    const partyId = found.length === 1 ? found[0]! : '';
    if (row.number && partyId) {
      const same = JSON.stringify([
        into.direction === 'payable' ? partyId : null,
        foldedNumber(row.number),
      ]);
      if (taken.has(same))
        say(
          'this number is there already, or twice in what you typed. It is not brought in a second time.',
        );
      taken.add(same);
    }
    if (partyId && row.number && date && due !== null && amount)
      bills.push({
        partyId,
        number: row.number,
        date,
        due,
        currency: typed.currency,
        amount: centsText(amount),
      });
  }
  const total = typed.total === '' ? null : openingCents(typed.total);
  if (typed.total !== '' && total === null)
    problems.push(
      `The total of the old system “${typed.total}” cannot be read. Write only the number.`,
    );
  // A sum over rows that could not be read would name a false difference.
  if (total !== null && !problems.length && total !== cents)
    problems.push(
      `The rows add up to ${moneyWords(cents)}, and the total of the old system is ${moneyWords(total)}: ${moneyWords(total > cents ? total - cents : cents - total)} ${total > cents ? 'is missing' : 'is too much'}. Nothing was entered.`,
    );
  return { problems, bills, cents };
}

/** Most bytes a press may send: over 64 KB the server reads an empty form. */
const MOST_BYTES = 60_000;
/** What to say when the names of these rows are too long for one press. */
export function tooLongForOnePress(
  typed: TypedBills,
  grants: readonly string[],
): string | null {
  const sent = new URLSearchParams();
  for (const [at, row] of typed.rows.entries()) {
    for (const name of COLUMNS)
      sent.set(`bill_${String(at)}_${name}`, row[name]);
    sent.set(`grant_${String(at)}`, grants[at] ?? '');
  }
  return sent.toString().length > MOST_BYTES
    ? `These ${String(typed.rows.length)} rows are too long to send at once. Enter about half of them at a time.`
    : null;
}
