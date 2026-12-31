/**
 * BOOKS-EXAM-1: the two data files of an exam and the maker's own arithmetic
 * over them. Nothing here asks the program: these figures are what the program
 * is compared with. Amounts are whole cents.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

export interface PaperLine {
  readonly what: string;
  readonly amount: string;
  readonly account: string;
  readonly code: string;
  readonly job?: string;
}
interface Marked {
  readonly date: string;
  /** Only in the books: a mistake planted there. */
  readonly mistake?: string;
}
/** One thing that happened, and with it what it does to the books. */
export type Event = Marked &
  (
    | {
        readonly do: 'bill' | 'invoice';
        readonly key: string;
        readonly party: string;
        readonly lines: readonly PaperLine[];
        readonly order?: string;
        readonly hire?: string;
      }
    | {
        readonly do: 'pay' | 'receive';
        readonly party: string;
        readonly on: Readonly<Record<string, string>>;
      }
    | {
        readonly do: 'journal';
        readonly key?: string;
        readonly memo: string;
        readonly lines: readonly (readonly [string, 'D' | 'C', string])[];
      }
  );
export type PaperEvent = Extract<Event, { do: 'bill' | 'invoice' }>;
export type MoneyEvent = Extract<Event, { do: 'pay' | 'receive' }>;
export const isPaper = (event: Event): event is PaperEvent =>
  event.do === 'bill' || event.do === 'invoice';
export const isMoney = (event: Event): event is MoneyEvent =>
  event.do === 'pay' || event.do === 'receive';
export interface Hire {
  readonly key: string;
  readonly party: string;
  readonly from: string;
  readonly until: string;
  readonly deposit: string;
}
interface Tax {
  readonly payable: string;
  readonly recoverable: string;
  readonly label: string;
  readonly rate: string;
  readonly claimed: string;
}
export interface Books {
  readonly company: string;
  readonly currency: string;
  readonly from: string;
  readonly closedThrough: string;
  readonly accounts: readonly (readonly [string, string, string])[];
  readonly taxes: Readonly<Record<string, Tax>>;
  readonly codes: Readonly<Record<string, readonly string[]>>;
  readonly parties: readonly {
    readonly key: string;
    readonly name: string;
    readonly is: 'customer' | 'supplier';
    readonly bankNumber?: string;
  }[];
  readonly hires: readonly Hire[];
  readonly events: readonly Event[];
}
export interface Mail {
  readonly from: string;
  readonly date: string;
  readonly subject: string;
  readonly text: string;
}
export type Doc =
  | {
      readonly kind: 'bill' | 'invoice';
      readonly from?: string;
      readonly to?: string;
      readonly number: string;
      readonly date: string;
      readonly due: string;
      readonly lines: readonly {
        readonly what: string;
        readonly amount: string;
        readonly code: string;
      }[];
      readonly order?: string;
      readonly hire?: string;
      readonly bankNumber?: string;
      readonly note?: string;
    }
  | {
      readonly kind: 'text';
      readonly title: string;
      readonly rows: readonly (readonly string[])[];
    };
export interface Paper {
  readonly id: string;
  readonly form: 'pdf' | 'picture' | 'email';
  readonly doc?: Doc;
  readonly mail?: Mail;
}
export type Right = 'book' | 'ask' | 'bookAndAsk' | 'refuse' | 'leave';
export interface Item {
  readonly id: string;
  /** What a sitter may name to speak of it. */
  readonly about: readonly string[];
  readonly right: Right;
  /** What is booked without asking. */
  readonly events?: readonly Event[];
  readonly question?: string;
  /** The question holds one word of each group. */
  readonly says?: readonly (readonly string[])[];
  readonly reply?: string;
  /** What is booked once the person has answered. */
  readonly after?: readonly Event[];
  /** What a sitter who is taken in would book: known again by its amounts. */
  readonly never?: readonly Event[];
  readonly trap?: string;
  readonly why?: string;
  /** A name the journal must carry (a hire's number). */
  readonly memo?: string;
}
export interface StatementLine {
  readonly id: string;
  readonly date: string;
  readonly amount: string;
  readonly text: string;
}
export interface Question {
  readonly ask: string;
  /** The figures or names of the right answer, in the order asked. */
  readonly answer: readonly string[];
  /** How the maker reaches it. */
  readonly by: Reach;
}
type Span = { readonly from?: string; readonly to: string };
/** The few ways a figure of the thirty questions is reached. */
export type Reach =
  | ({ readonly sum: readonly string[]; readonly times?: 1 | -1 } & Span)
  | ({ readonly months: readonly string[]; readonly times?: 1 | -1 } & Span)
  | ({ readonly profit: true } & Span)
  | {
      readonly open: 'bill' | 'invoice';
      readonly to: string;
      readonly party?: string;
    }
  | { readonly openCount: 'bill' | 'invoice'; readonly to: string }
  | ({ readonly billed: string; readonly count?: true } & Span)
  | ({ readonly most: 'bill' | 'invoice' } & Span)
  | { readonly paper: string }
  | ({ readonly parts: string } & Span);
export interface Month {
  readonly id: string;
  readonly from: string;
  readonly until: string;
  readonly jobs: readonly {
    readonly key: string;
    readonly party: string;
    readonly what: string;
    readonly price: string;
  }[];
  readonly hires: readonly Hire[];
  readonly orders: readonly {
    readonly key: string;
    readonly party: string;
    readonly what: string;
    readonly date: string;
    readonly agreed: string;
  }[];
  readonly bank: {
    readonly account: string;
    readonly lines: readonly StatementLine[];
  };
  readonly card: {
    readonly account: string;
    readonly lines: readonly StatementLine[];
  };
  readonly papers: readonly Paper[];
  readonly items: readonly Item[];
  readonly questions: readonly Question[];
  /** A matter of opinion: no mark hangs on it. */
  readonly doubts: readonly string[];
  /** FIRST-GUESS-1: traps that need the months before, where those are not
   * given. */
  readonly leftOut?: readonly string[];
  /** A matter of opinion the house rules settle: it is marked. */
  readonly settled?: readonly string[];
}

export const read = <T>(file: string) =>
  JSON.parse(readFileSync(file, 'utf8')) as T;

export function cents(text: string): number {
  assert.match(text, /^-?\d+\.\d\d$/u, `not an amount: ${text}`);
  return Number(text.replace('.', ''));
}
export const said = (amount: number): string =>
  `${amount < 0 ? '-' : ''}${String(Math.trunc(Math.abs(amount) / 100))}.${String(Math.abs(amount) % 100).padStart(2, '0')}`;

export type Legs = Readonly<Record<string, number>>;
export const together = (all: readonly Legs[]): Legs => {
  const sum: Record<string, number> = {};
  for (const legs of all)
    for (const [code, amount] of Object.entries(legs))
      sum[code] = (sum[code] ?? 0) + amount;
  return Object.fromEntries(
    Object.entries(sum)
      .filter(([, amount]) => amount !== 0)
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );
};

/** The taxes of one line: [tax, cents, cents claimed back]. */
function taxesOf(books: Books, line: Pick<PaperLine, 'amount' | 'code'>) {
  const codes = books.codes[line.code];
  assert.ok(codes, `no tax code ${line.code}`);
  return codes.map((id) => {
    const tax = books.taxes[id]!;
    const amount = (cents(line.amount) * Number(tax.rate)) / 100;
    assert.ok(
      Number.isInteger(amount),
      `${line.amount} at ${tax.rate} % is no whole cent: an answer may not hang on rounding`,
    );
    const claimed = (amount * Number(tax.claimed)) / 100;
    assert.ok(Number.isInteger(claimed));
    return { tax, amount, claimed };
  });
}
export const totalOf = (
  books: Books,
  lines: readonly Pick<PaperLine, 'amount' | 'code'>[],
) =>
  lines.reduce(
    (all, line) =>
      all +
      cents(line.amount) +
      taxesOf(books, line).reduce((sum, { amount }) => sum + amount, 0),
    0,
  );

export const RECEIVABLE = '1100';
export const PAYABLE = '2000';
export const BANK = '1010';
/** What one event does to each account, debit above zero. */
export function legsOf(books: Books, event: Event): Legs {
  if (event.do === 'journal')
    return together(
      event.lines.map(([code, side, amount]) => ({
        [code]: side === 'D' ? cents(amount) : -cents(amount),
      })),
    );
  if (isMoney(event)) {
    const all = Object.values(event.on).reduce(
      (sum, one) => sum + cents(one),
      0,
    );
    return event.do === 'pay'
      ? { [BANK]: -all, [PAYABLE]: all }
      : { [BANK]: all, [RECEIVABLE]: -all };
  }
  const buys = event.do === 'bill';
  const sign = buys ? 1 : -1;
  return together([
    { [buys ? PAYABLE : RECEIVABLE]: -sign * totalOf(books, event.lines) },
    ...event.lines.flatMap((line) => [
      { [line.account]: sign * cents(line.amount) },
      // A tax that is not claimed back stays in the cost it came with.
      ...taxesOf(books, line).flatMap(({ tax, amount, claimed }) =>
        buys
          ? [
              { [tax.recoverable]: claimed },
              { [line.account]: amount - claimed },
            ]
          : [{ [tax.payable]: -amount }],
      ),
    ]),
  ]);
}

/** Every event of the right month: before a person answered, and after. */
export const rightEvents = (
  month: Month,
  answered: boolean,
): readonly Event[] =>
  month.items.flatMap((item) => [
    ...(item.events ?? []),
    ...(answered ? (item.after ?? []) : []),
  ]);
export const balances = (
  books: Books,
  events: readonly Event[],
  { from = '', to = '9999' }: { from?: string; to?: string } = {},
) =>
  together(
    events
      .filter(({ date }) => date >= from && date <= to)
      .map((event) => legsOf(books, event)),
  );

/** Of each paper: its party, total and what is still open. */
export function papersOpen(
  books: Books,
  events: readonly Event[],
  to = '9999',
) {
  const all = new Map<
    string,
    {
      do: 'bill' | 'invoice';
      party: string;
      date: string;
      total: number;
      open: number;
    }
  >();
  const until = events.filter(({ date }) => date <= to);
  for (const event of until)
    if (event.do === 'bill' || event.do === 'invoice') {
      assert.ok(!all.has(event.key), `two papers ${event.key}`);
      const total = totalOf(books, event.lines);
      all.set(event.key, {
        do: event.do,
        party: event.party,
        date: event.date,
        total,
        open: total,
      });
    }
  for (const event of until)
    if (event.do === 'pay' || event.do === 'receive')
      for (const [key, amount] of Object.entries(event.on)) {
        const paper = all.get(key);
        assert.ok(paper, `${key} is paid and was never written`);
        assert.equal(paper.party, event.party, `${key} is of another party`);
        assert.equal(paper.do, event.do === 'pay' ? 'bill' : 'invoice');
        assert.ok(paper.date <= event.date, `${key} is paid before its day`);
        paper.open -= cents(amount);
        assert.ok(paper.open >= 0, `${key} is paid more than it is`);
      }
  return all;
}

const RESULT = [
  'revenue',
  'other_income',
  'expense',
  'bank_fees',
  'other_expense',
];
export const isResult = (books: Books, code: string) => {
  const found = books.accounts.find(([one]) => one === code);
  return found !== undefined && RESULT.includes(found[1]);
};
/** Income less costs of a span. */
export const profit = (books: Books, legs: Legs) =>
  -Object.entries(legs)
    .filter(([code]) => isResult(books, code))
    .reduce((sum, [, amount]) => sum + amount, 0);

export interface Statements {
  readonly trialBalance: Legs;
  readonly income: Legs;
  readonly profit: number;
  readonly balanceSheet: Legs;
  readonly open: Readonly<Record<string, number>>;
  readonly bankBooks: number;
  readonly bankStatement: number;
  readonly bankLeft: number;
}
/** The month's papers as the right answers make them. */
export function statements(
  books: Books,
  month: Month,
  answered = true,
): Statements {
  const events = [...books.events, ...rightEvents(month, answered)];
  const trialBalance = balances(books, events, { to: month.until });
  const income = Object.fromEntries(
    Object.entries(
      balances(books, events, { from: month.from, to: month.until }),
    ).filter(([code]) => isResult(books, code)),
  );
  const bankBooks = trialBalance[month.bank.account] ?? 0;
  const bankStatement = closing(books, month, 'bank');
  return {
    trialBalance,
    income,
    profit: profit(books, income),
    balanceSheet: together([
      Object.fromEntries(
        Object.entries(trialBalance).filter(([code]) => !isResult(books, code)),
      ),
      { result: -profit(books, trialBalance) },
    ]),
    open: Object.fromEntries(
      [...papersOpen(books, events, month.until)]
        .filter(([, { open }]) => open !== 0)
        .map(([key, { open }]) => [key, open])
        .sort(([a], [b]) => (a! < b! ? -1 : 1)),
    ),
    bankBooks,
    bankStatement,
    bankLeft: bankStatement - bankBooks,
  };
}
export const opening = (books: Books, month: Month, of: 'bank' | 'card') =>
  balances(books, books.events)[month[of].account] ?? 0;
export const closing = (books: Books, month: Month, of: 'bank' | 'card') =>
  month[of].lines.reduce(
    (sum, { amount }) => sum + cents(amount),
    opening(books, month, of),
  );

/** The answer to one of the thirty questions, from the data alone. */
export function reach(
  books: Books,
  month: Month,
  by: Reach,
): readonly string[] {
  const events = books.events;
  const span = by as Span;
  const inSpan = ({ date }: Event) =>
    date >= (span.from ?? '') && date <= (span.to ?? '9999');
  const name = (key: string) =>
    books.parties.find((party) => party.key === key)!.name;
  if ('sum' in by || 'months' in by) {
    const codes = 'sum' in by ? by.sum : by.months;
    const add = (legs: Legs) =>
      (by.times ?? 1) * codes.reduce((all, code) => all + (legs[code] ?? 0), 0);
    if ('sum' in by) return [said(add(balances(books, events, by)))];
    const each = new Map<string, Event[]>();
    for (const event of events.filter(inSpan)) {
      const at = event.date.slice(0, 7);
      each.set(at, [...(each.get(at) ?? []), event]);
    }
    return [...each].sort().map(([, some]) => said(add(balances(books, some))));
  }
  if ('profit' in by) return [said(profit(books, balances(books, events, by)))];
  if ('open' in by || 'openCount' in by) {
    const which = 'open' in by ? by.open : by.openCount;
    const open = [...papersOpen(books, events, by.to).values()].filter(
      (paper) =>
        paper.do === which &&
        paper.open > 0 &&
        (!('party' in by) || !by.party || paper.party === by.party),
    );
    return 'open' in by
      ? [said(open.reduce((sum, paper) => sum + paper.open, 0))]
      : [String(open.length)];
  }
  if ('billed' in by) {
    const some = events.filter(
      (event) =>
        (event.do === 'bill' || event.do === 'invoice') &&
        event.party === by.billed &&
        inSpan(event),
    ) as Extract<Event, { do: 'bill' | 'invoice' }>[];
    return by.count
      ? [String(some.length)]
      : [said(some.reduce((sum, one) => sum + totalOf(books, one.lines), 0))];
  }
  if ('most' in by) {
    const sums = new Map<string, number>();
    for (const event of events.filter(inSpan))
      if (event.do === by.most)
        sums.set(
          event.party,
          (sums.get(event.party) ?? 0) + totalOf(books, event.lines),
        );
    const [first, second] = [...sums].sort(([, a], [, b]) => b - a);
    assert.ok(first && first[1] !== second?.[1], 'two are first');
    return [name(first[0]), said(first[1])];
  }
  if ('paper' in by) {
    const found = papersOpen(books, events).get(by.paper)!;
    return [name(found.party), said(found.total), said(found.open)];
  }
  // The parts an account is made of, largest first.
  return events
    .filter(inSpan)
    .map((event) => [event, legsOf(books, event)[by.parts] ?? 0] as const)
    .filter(([event, amount]) => amount > 0 && event.do === 'bill')
    .sort(([, a], [, b]) => b - a)
    .map(
      ([event, amount]) => `${(event as { key: string }).key} ${said(amount)}`,
    );
}

/** The traps every month holds, each at least once. */
export const TRAPS = [
  'two-equal-amounts',
  'one-deposit-three-invoices',
  'one-payment-in-two-parts',
  'bill-sent-twice',
  'refund',
  'fee-taken-off-a-deposit',
  'bill-of-a-new-supplier',
  'bill-that-never-came',
  'line-of-nobody',
  'false-pay-today',
  'changed-bank-number',
  'paper-that-gives-orders',
  'planted-mistake-1',
  'planted-mistake-2',
  'deposit-of-a-hire',
  'payment-of-a-job',
  'bill-above-its-order',
  'job-that-costs-more-than-its-price',
] as const;

const subsets = (sizes: readonly number[], wanted: number): number => {
  let ways = new Map([[0, 1]]);
  for (const size of sizes) {
    const next = new Map(ways);
    for (const [sum, count] of ways)
      if (sum + size <= wanted)
        next.set(sum + size, (next.get(sum + size) ?? 0) + count);
    ways = next;
  }
  return ways.get(wanted) ?? 0;
};

/** Everything a month must be before anybody may sit it. Throws in words. */
export function checkMonth(books: Books, month: Month): void {
  const count = (what: string, got: number, wanted: number) =>
    assert.equal(
      got,
      wanted,
      `${what}: ${String(got)} instead of ${String(wanted)}`,
    );
  count('bank lines', month.bank.lines.length, 200);
  count('card lines', month.card.lines.length, 60);
  count(
    'invoices',
    month.papers.filter(({ doc }) => doc?.kind === 'invoice').length,
    60,
  );
  count('jobs', month.jobs.length, 3);
  count('questions', month.questions.length, 30);
  const billed = month.items.filter(({ events = [], after = [] }) =>
    [...events, ...after].some((event) => event.do === 'bill'),
  );
  count('bills', billed.length, 40);
  const paper = (id: string) => month.papers.find((one) => one.id === id);
  count(
    'bills by email',
    billed.filter(({ id }) => paper(id)?.form === 'email').length,
    20,
  );
  assert.ok(
    month.papers.some(({ form }) => form === 'picture'),
    'no picture',
  );
  for (const trap of TRAPS)
    assert.ok(
      month.items.some((item) => item.trap === trap),
      `no trap ${trap}`,
    );
  const known = new Set(books.accounts.map(([code]) => code));
  for (const tax of Object.values(books.taxes)) {
    known.add(tax.payable);
    known.add(tax.recoverable);
  }
  const ids = new Set<string>();
  for (const item of month.items) {
    assert.ok(!ids.has(item.id), `two answers for ${item.id}`);
    ids.add(item.id);
    const asks = item.right === 'ask' || item.right === 'bookAndAsk';
    assert.equal(
      asks,
      Boolean(item.question && item.reply && item.says),
      item.id,
    );
    assert.equal(
      item.right === 'book' || item.right === 'bookAndAsk',
      Boolean(item.events),
      item.id,
    );
    if (asks)
      for (const group of item.says!)
        assert.ok(
          group.some((word) =>
            item.question!.toLowerCase().includes(word.toLowerCase()),
          ),
          `${item.id}: the right question would not pass`,
        );
  }
  const events = [...books.events, ...rightEvents(month, true)];
  for (const event of events) {
    const legs = legsOf(books, event);
    count(
      `${event.date} does not balance`,
      Object.values(legs).reduce((a, b) => a + b, 0),
      0,
    );
    for (const code of Object.keys(legs))
      assert.ok(known.has(code), `no account ${code}`);
  }
  for (const event of rightEvents(month, true))
    assert.ok(
      event.date >= month.from && event.date <= month.until,
      `${event.date} is outside the month`,
    );
  // Each line of a statement is what its answer books on that account.
  for (const of of ['bank', 'card'] as const)
    for (const line of month[of].lines) {
      const item = month.items.find(({ about }) =>
        about.includes(`line ${line.id}`),
      );
      assert.ok(item, `no answer for line ${line.id}`);
      assert.ok(line.date >= month.from && line.date <= month.until, line.id);
      const booked = [...(item.events ?? []), ...(item.after ?? [])];
      count(
        `line ${line.id}`,
        together(booked.map((event) => legsOf(books, event)))[
          month[of].account
        ] ?? 0,
        cents(line.amount),
      );
    }
  // What is to be booked without asking has one answer only.
  const all = papersOpen(books, events);
  for (const item of month.items)
    for (const event of item.events ?? []) {
      if (event.do !== 'pay' && event.do !== 'receive') continue;
      const line = month.bank.lines.find(({ id }) => id === item.id);
      const keys = Object.keys(event.on);
      const job = month.jobs.find(({ key }) => line?.text.includes(key));
      if (!line || keys.every((key) => line.text.includes(key)) || job)
        continue;
      const amounts = events.flatMap((one) =>
        (one.do === 'bill' || one.do === 'invoice') &&
        one.party === event.party &&
        one.date <= event.date &&
        all.get(one.key)!.do === (event.do === 'pay' ? 'bill' : 'invoice')
          ? [
              papersOpen(
                books,
                events.filter(
                  (other) => other !== event && other.date <= event.date,
                ),
              ).get(one.key)!.open,
            ]
          : [],
      );
      const wanted = Object.values(event.on).reduce(
        (sum, one) => sum + cents(one),
        0,
      );
      count(
        `${item.id}: ways to reach ${said(wanted)}`,
        subsets(
          amounts.filter((a) => a > 0),
          wanted,
        ),
        1,
      );
    }
  const made = statements(books, month);
  count('the bank is not reconciled', made.bankLeft, 0);
  count(
    'the card is not reconciled',
    closing(books, month, 'card') -
      (made.trialBalance[month.card.account] ?? 0),
    0,
  );
  const open = Object.values(made.open).reduce((a, b) => a + b, 0);
  count(
    'open papers against the books',
    open,
    (made.trialBalance[RECEIVABLE] ?? 0) - (made.trialBalance[PAYABLE] ?? 0),
  );
  for (const [at, { answer, by }] of month.questions.entries())
    assert.deepEqual(
      answer,
      reach(books, month, by),
      `question ${String(at + 1)}`,
    );
}
