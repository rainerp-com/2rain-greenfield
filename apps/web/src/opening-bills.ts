import { escapeHtml } from './html.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

/**
 * MOVE-IN-1, "Open bills at the start day": beside the list of an invoice or a
 * bill whose owner added it. A person types or pastes what was still open in
 * the old system, reads every row and the sum, and confirms. This file reads
 * what was typed and holds the forms and their words; the figures of the books
 * and the press are `postgres-provider/src/opening-bills.ts`.
 */
export const OPENING_BILLS = 'openingBills';
export const BILLS_STEP = 'billsStep';
export const BILLS_KEY = 'billsKey';
/** Bills one press brings in: each is a record and an entry of its own. */
export const MOST_BILLS = 50;
const BLANK_ROWS = 5;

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
const COLUMNS = ['who', 'number', 'date', 'due', 'amount'] as const;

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

/**
 * Text as a person sees it: characters nobody sees are gone, and every kind of
 * space (a no-break one of a spreadsheet too), once or in a run, is one space.
 */
export const clean = (text: string) =>
  text
    .normalize('NFC')
    .replace(/[\u200B\u2060\uFEFF]/gu, '')
    .replace(/[\s\u0085]+/gu, ' ')
    .trim();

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
      number: clean(row.number),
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
const foldedNumber = (number: string) => clean(number).toLowerCase();
export const foldedName = foldedNumber;

/** Every row checked: what stops it, by its line, or the bills themselves. */
export function checkedBills(
  typed: TypedBills,
  into: Pick<OpeningBillsInto, 'direction' | 'hasDue'>,
  read: OpeningBillsRead,
  /** The records of a name as this person's own reads show them; null: the
   * list could not be read to its end, so nobody knows. */
  named: ReadonlyMap<string, readonly string[] | null>,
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
    const found = known ?? [];
    if (!row.who) say(`${who} is missing.`);
    else if (known === null)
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

// ---- The forms --------------------------------------------------------------
export interface BillsLinks {
  readonly list: string;
  readonly again: string;
  readonly bill: (recordId: string) => string | null;
}
const heading = (label: string) =>
  `<header class="page-header"><h1>Open bills at the start day</h1><p>${escapeHtml(label)}</p></header>`;
const NO_TAX =
  'Tax inside an open bill is not worked out here: it was reported from the old system, so it does not come onto a tax return of this one.';

/** What was brought in so far, and whether the books say the same. */
export function broughtInPanel(
  read: OpeningBillsRead,
  into: OpeningBillsInto,
  names: ReadonlyMap<string, string>,
  links: BillsLinks,
  /** What the page “Who owes us” or “What we owe” says of that day. */
  agrees: readonly string[],
): string {
  if (!read.bills.length)
    return `<section class="panel" aria-label="Brought in so far"><h2>Brought in so far</h2><p>Nothing yet.</p></section>`;
  const sums = new Map<string, bigint>();
  for (const bill of read.bills)
    sums.set(
      bill.currency,
      (sums.get(bill.currency) ?? 0n) + openingCents(bill.amount)!,
    );
  return `<section class="panel" aria-label="Brought in so far"><h2>Brought in so far</h2><div class="data-table-wrap"><table><thead><tr><th scope="col">${BILLS_WORDS[into.direction].who}</th><th scope="col">Number</th><th scope="col">Date</th><th scope="col">Amount left at the start</th></tr></thead><tbody>${read.bills
    .map((bill) => {
      const href = links.bill(bill.recordId);
      const number = escapeHtml(bill.number);
      return `<tr><td>${escapeHtml(names.get(bill.partyId ?? '') ?? '—')}</td><td>${href ? `<a href="${escapeHtml(href)}">${number}</a>` : number}</td><td>${escapeHtml(bill.date)}</td><td>${escapeHtml(bill.currency)} ${moneyWords(openingCents(bill.amount)!)}</td></tr>`;
    })
    .join('')}</tbody></table></div>${[...sums]
    .map(
      ([currency, cents]) =>
        `<p><strong>${escapeHtml(currency)} ${moneyWords(cents)}</strong> on ${String(read.bills.filter((b) => b.currency === currency).length)} open bills.</p>`,
    )
    .join(
      '',
    )}${agrees.map((line) => `<p>${escapeHtml(line)}</p>`).join('')}<p>A wrong one is taken back with Void on its own page, while nothing is paid on it. Its number is free again then.</p></section>`;
}

const field = (name: string, value: string, label: string, more = '') =>
  `<input name="${name}" value="${escapeHtml(value)}" aria-label="${escapeHtml(label)}" autocomplete="off"${more}>`;
const problemList = (problems: readonly string[]) =>
  problems.length
    ? `<section class="panel" role="alert" aria-label="What to change"><p>Nothing was entered. Change this first:</p><ul>${problems.map((p) => `<li>${escapeHtml(p)}</li>`).join('')}</ul></section>`
    : '';

export function renderBillsForm(
  label: string,
  into: OpeningBillsInto,
  read: OpeningBillsRead,
  links: BillsLinks,
  soFar: string,
  typed: TypedBills | null,
  problems: readonly string[],
): string {
  const { who } = BILLS_WORDS[into.direction];
  if (!read.start || !read.open)
    return `${heading(label)}<section class="panel" role="status"><p>${
      read.start
        ? `Your books start on ${read.start}. Open bills are booked on ${read.day!}, the day before, and that day is not over yet or is closed.`
        : 'The books of this company have not started yet. Set the day they start on the company page first.'
    }</p><p><a href="${escapeHtml(links.list)}">Back to the list</a></p></section>${soFar}`;
  const rows = typed?.rows ?? [];
  const count = Math.min(MOST_BILLS, rows.length) + BLANK_ROWS;
  return `${heading(label)}${problemList(problems)}<form method="post" class="panel" data-opening-bills="read"><input type="hidden" name="${BILLS_STEP}" value="read"><p>Bills that were still open when your books start, on ${read.start}. Enter what is left to pay on each, not its whole amount. Each becomes an ordinary open document: it ages from its own due date, and is paid and credited like any other. It is booked on ${read.day!} against opening balances; no sale, cost or tax is counted again.</p><p role="note">${NO_TAX}</p><div class="form-grid"><label class="field">Currency of these bills ${field('billsCurrency', typed?.currency ?? '', 'Currency of these bills', ' maxlength="3" required')}</label><label class="field">Total in the old system ${field('billsTotal', typed?.total ?? '', 'Total in the old system', ' inputmode="decimal"')}</label></div><p class="hint">With a total, nothing is entered unless the rows add up to it.</p><div class="data-table-wrap"><table><thead><tr>${[who, 'Number', 'Date', 'Due date', 'Amount left'].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${Array.from(
    { length: count },
    (_, at) =>
      `<tr>${COLUMNS.map((name, column) => `<td>${field(`bill_${String(at)}_${name}`, rows[at]?.[name] ?? '', `${[who, 'Number', 'Date', 'Due date', 'Amount left'][column]!}, row ${String(at + 1)}`, name === 'date' || name === 'due' ? ' placeholder="2026-01-31"' : '')}</td>`).join('')}</tr>`,
  ).join(
    '',
  )}</tbody></table></div><label class="field">Or paste rows from a spreadsheet, with these five columns in this order<textarea name="billsPasted" rows="6"></textarea></label><button class="primary-action">Read the bills</button> <a href="${escapeHtml(links.list)}">Back to the list</a></form>${soFar}`;
}

const hidden = (name: string, value: string) =>
  `<input type="hidden" name="${name}" value="${escapeHtml(value)}">`;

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

export function renderBillsReview(
  label: string,
  into: OpeningBillsInto,
  read: OpeningBillsRead,
  typed: TypedBills,
  checked: { readonly cents: bigint; readonly bills: readonly OpeningBill[] },
  key: string,
  grants: readonly string[],
): string {
  const { who, entry } = BILLS_WORDS[into.direction];
  const kept = `${hidden('billsCurrency', typed.currency)}${hidden('billsTotal', typed.total)}${typed.rows
    .map((row, at) =>
      COLUMNS.map((name) =>
        hidden(`bill_${String(at)}_${name}`, row[name]),
      ).join(''),
    )
    .join('')}`;
  const sum = `${typed.currency} ${moneyWords(checked.cents)}`;
  return `${heading(label)}<section class="panel" aria-label="Read before you confirm"><h2>Read before you confirm</h2><div class="data-table-wrap"><table><thead><tr>${[who, 'Number', 'Date', 'Due date', 'Amount left'].map((h) => `<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${typed.rows
    .map(
      (row, at) =>
        `<tr><td>${escapeHtml(row.who)}</td><td>${escapeHtml(row.number)}</td><td>${escapeHtml(row.date)}</td><td>${escapeHtml(row.due || '—')}</td><td>${moneyWords(openingCents(checked.bills[at]!.amount)!)}</td></tr>`,
    )
    .join(
      '',
    )}</tbody></table></div><p><strong>${escapeHtml(sum)}</strong> on ${String(checked.bills.length)} ${checked.bills.length === 1 ? 'bill' : 'bills'}${typed.total ? ', the total of the old system' : ''}.</p><p>${escapeHtml(sum)} ${entry}, against opening balances, on ${read.day!}. Each bill is one entry. No sale, cost or tax is counted.</p><p role="note">${NO_TAX}</p><form method="post" data-opening-bills="enter">${hidden(BILLS_STEP, 'enter')}${hidden(BILLS_KEY, key)}${kept}${grants.map((grant, at) => hidden(`grant_${String(at)}`, grant)).join('')}<button class="primary-action">Confirm: bring in ${String(checked.bills.length)} ${checked.bills.length === 1 ? 'bill' : 'bills'}</button></form><form method="post" data-opening-bills="change">${hidden(BILLS_STEP, 'change')}${kept}<button class="secondary-action">Change</button></form></section>`;
}

export function renderBillsResult(
  label: string,
  typed: TypedBills,
  results: readonly SaidBillResult[],
  links: BillsLinks,
  soFar: string,
): string {
  const entered = results.filter((r) => r.status === 'entered').length;
  const open = results.some((r) => r.status === 'unknown');
  return `${heading(label)}<section class="panel" role="${entered === results.length ? 'status' : 'alert'}" aria-label="What happened"><h2>${
    entered === results.length
      ? `Brought in: ${String(entered)} ${entered === 1 ? 'bill' : 'bills'}`
      : `Brought in: ${String(entered)} of ${String(results.length)}`
  }</h2><ul>${results
    .map((result, at) => {
      const { number, who } = typed.rows[at]!;
      const name = `${escapeHtml(who)}, ${escapeHtml(number)}`;
      if (result.status === 'entered') {
        const href = links.bill(result.recordId);
        return `<li>${href ? `<a href="${escapeHtml(href)}">${name}</a>` : name}: brought in.</li>`;
      }
      return `<li>${name}: ${escapeHtml(
        result.status === 'refused'
          ? `not brought in. ${result.said}`
          : 'whether it was brought in is not known.',
      )}</li>`;
    })
    .join('')}</ul>${
    open
      ? '<p>Look at the table below before you type anything again. A number that is there already is never brought in a second time.</p>'
      : entered < results.length
        ? `<p>The others stand. Enter only the ones that were not brought in again${typed.total ? '. The total you typed was for all of them: leave it empty, or type the total of the rest' : ''}.</p>`
        : ''
  }<p><a href="${escapeHtml(links.again)}">Enter more</a> · <a href="${escapeHtml(links.list)}">Back to the list</a></p></section>${soFar}`;
}
