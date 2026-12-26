import { MOVE_APPROVAL_REQUIRED } from '../../../packages/canonical-model/src/move-approval.js';
import {
  dayInMonth,
  repeatDayWords as dayWords,
  monthsOn,
  monthWords,
  repeatRefusalWords,
  spokenVersions,
  stopOf,
  undoneMonths,
  type RepeatedJournal,
  type RepeatMonth,
  type RepeatVersion,
} from '../../../packages/canonical-model/src/monthly-books.js';
import type {
  JournalToRepeat,
  MonthMade,
  MonthToMake,
  RepeatingJournal,
  RepeatingJournals,
  RepeatWords,
} from '../../../packages/postgres-provider/src/repeating-journals.js';
import type { CashFlow } from '../../../packages/postgres-provider/src/cash-flow-read.js';
import type {
  OpenBill,
  PaymentRun,
  PaymentRunInput,
} from '../../../packages/postgres-provider/src/payment-run.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { moneyText } from './list-declaration.js';
import { plainRefusalSentence } from './plain-refusals.js';

export type { OpenBill };
export { monthWords };

/**
 * BOOKS-MONTH-1: the parts of a normal month a company added to its books.
 * This file is the forms and their words; the pages are in surface-runtime.ts,
 * the reads and the presses in `postgres-provider`.
 */
export const BOOKS = 'books';
export const BOOKS_STEP = 'booksStep';
export const REPEAT = 'repeat';
export const PAY = 'pay';
export const CASH = 'cash';
/** Drafts one press makes. The next press makes the next ones. */
export const MOST_MONTHS = 25;

export interface BooksLink {
  readonly href: string;
  readonly label: string;
  /** What the page says beside it. */
  readonly note?: string;
}

export interface RepeatingJournalsGateway {
  prepareByRun(
    view: RequestRuntimeView,
    company: string,
    words: {
      readonly repeatId: string;
      readonly version: number;
      readonly byRun: boolean;
    },
  ): Promise<boolean | 'withheld'>;
  beside(view: RequestRuntimeView): Promise<{
    readonly entityId: string;
    readonly createOperationIds: readonly string[];
  } | null>;
  read(
    view: RequestRuntimeView,
    company: string,
  ): Promise<RepeatingJournals | 'withheld'>;
  journal(
    view: RequestRuntimeView,
    company: string,
    recordId: string,
  ): Promise<JournalToRepeat | null>;
  put(
    view: RequestRuntimeView,
    company: string,
    words: RepeatWords,
  ): Promise<number | 'withheld'>;
  make(
    view: RequestRuntimeView,
    company: string,
    wanted: MonthToMake,
  ): Promise<MonthMade | 'withheld'>;
}

export interface CashFlowGateway {
  mayRead(
    view: RequestRuntimeView,
    entityId: string,
    company: string,
  ): Promise<boolean>;
  read(
    view: RequestRuntimeView,
    entityId: string,
    company: string,
    period: { readonly from?: string; readonly through?: string },
  ): Promise<CashFlow | 'narrow' | null>;
}

export interface PaymentRunGateway {
  beside(
    view: RequestRuntimeView,
    entityId: string,
  ): Promise<{
    readonly supplierEntityId: string;
    readonly operationIds: readonly string[];
  } | null>;
  bills(
    view: RequestRuntimeView,
    company: string,
    entityId: string,
  ): Promise<
    | {
        readonly today: string;
        readonly bills: readonly OpenBill[];
        readonly total: number;
      }
    | 'withheld'
  >;
  review(
    view: RequestRuntimeView,
    company: string,
    entityId: string,
    wanted: PaymentRunInput,
  ): Promise<PaymentRun>;
  pay(
    view: RequestRuntimeView,
    company: string,
    entityId: string,
    key: string,
    wanted: PaymentRunInput,
    digest: string,
  ): Promise<PaymentRun>;
}

type Submission = Readonly<Record<string, string>>;
const FOUR = 4;
const units = (amount: string) => {
  const [whole = '0', part = ''] = amount.split('.');
  return BigInt(whole + part.padEnd(FOUR, '0'));
};
/** What a journal moves: the sum of its debit lines, as money. */
export function movedBy(journal: RepeatedJournal): string {
  const total = journal.lines
    .filter((line) => line.side === 'D')
    .reduce((sum, line) => sum + units(line.amount), 0n);
  const digits = String(total).padStart(FOUR + 1, '0');
  const part = digits.slice(-FOUR).replace(/0{1,2}$/u, '');
  return `${journal.currency} ${moneyText(`${digits.slice(0, -FOUR)}.${part}`)}`;
}
export const lineWords = (journal: RepeatedJournal) =>
  journal.lines.map(
    (line) =>
      `${line.account} ${line.side === 'D' ? 'debit' : 'credit'} ${moneyText(line.amount.includes('.') ? line.amount.replace(/\.(\d)$/u, '.$10') : `${line.amount}.00`)}`,
  );

/** What it is called: its memo, or its accounts. */
export function repeatName(repeat: RepeatingJournal): string {
  const journal = [...repeat.versions]
    .reverse()
    .find((v) => v.journal)?.journal;
  return journal?.memo || (journal ? lineWords(journal).join(', ') : 'Journal');
}

/** What is set up, one sentence for each version that still says something, and
 * only for the months it still speaks for: a later one took the others. */
export function setUpWords(versions: readonly RepeatVersion[]): string[] {
  return spokenVersions(versions).map((version) => {
    const through = version.through && monthWords(version.through);
    if (!version.journal)
      return through
        ? `Stopped from ${monthWords(version.from)} to ${through}.`
        : `Stopped from ${monthWords(version.from)} on.`;
    const day =
      version.day > 28
        ? `the ${String(version.day)}th, or the last day of a shorter month`.replace(
            '31th',
            '31st',
          )
        : `day ${String(version.day)}`;
    return `${version.version === 1 ? 'From' : 'Changed from'} ${monthWords(version.from)} to ${through!}, on ${day} of each month: ${movedBy(version.journal)}.`;
  });
}

/** What a change undoes, a heading and one sentence for each month; empty when
 * it undoes nothing that was set up. A person says yes to it once more. */
export function undoneWords(
  versions: readonly RepeatVersion[],
  next: RepeatVersion,
  /** The version whose figures the form showed; 0 when that is not known. */
  opened: number,
): string[] {
  const undone = undoneMonths(versions, next, opened);
  if (!undone.length) return [];
  const words = (one: (typeof undone)[number]['is'], month: string) =>
    one
      ? `${movedBy(one.journal)} on ${dayWords(dayInMonth(month, one.day))}`
      : 'nothing';
  const again = undone.find((u) => u.was === null);
  const stop = again && stopOf(versions, again.month);
  return [
    ...(stop
      ? [
          `It is stopped from ${monthWords(stop.from)} on. This change starts it again.`,
        ]
      : []),
    ...undone.map(({ month, was, is }) => {
      const [before, after] = [words(was, month), words(is, month)];
      return `${monthWords(month)}: ${was ? `${before} as it is set up` : 'stopped as it is set up'}, ${
        before === after && was && is
          ? `the same sum with other words or lines (${[is.journal.memo, ...lineWords(is.journal)].filter(Boolean).join(', ')})`
          : after
      } with this change.`;
    }),
  ];
}

/** The last month a change form opens with: the last one set up, or the month
 * before a stop. None when it is stopped from the first month on. */
export function lastMonthOf(
  versions: readonly RepeatVersion[],
  open: string,
): string {
  const spoken = spokenVersions(versions);
  const stop = spoken.find((v) => !v.journal && v.from >= open)?.from;
  const last = spoken.findLast(
    (v) => v.journal && (stop === undefined || v.from < stop),
  )?.through;
  return last && last >= open ? last.slice(0, 7) : '';
}

/** The journal was set up to repeat already: from this draft, or it made it. One
 * that has ended is named too: a change takes it up again. */
export const repeatsAlready = (
  all: RepeatingJournals,
  draftId: string,
  /** The set-up this very form makes. */
  own?: string,
) =>
  all.repeats.filter(
    (repeat) =>
      repeat.repeatId !== own &&
      (repeat.source === draftId ||
        repeat.months.some((m) => m.draftId === draftId)),
  );

/** Months that lie before the books start, in one sentence for each journal. */
export const beforeWords = (all: RepeatingJournals) =>
  all.repeats.flatMap((repeat) => {
    const months = repeat.months.filter((m) => m.state === 'before');
    if (!months.length) return [];
    const [first, last] = [months[0]!, months.at(-1)!];
    return [
      `${repeatName(repeat)}: ${monthWords(first.month)}${months.length > 1 ? ` to ${monthWords(last.month)} (${String(months.length)} months)` : ''}. ${all.booksStart ? `The books start on ${dayWords(all.booksStart)}` : 'The books have not started yet'}, so no journal is made.`,
    ];
  });

export const dueMonths = (all: RepeatingJournals) =>
  all.repeats
    .flatMap((repeat) =>
      repeat.months
        .filter((m) => m.state === 'due' && m.waits === undefined)
        .map((month) => ({ repeat, month })),
    )
    .sort((a, b) =>
      a.month.day < b.month.day ? -1 : a.month.day > b.month.day ? 1 : 0,
    );

const somebody = (name: string | null) => name ?? 'somebody of this company';
/** JOURNAL-READY-1: whether its drafts are prepared by themselves, and who said
 * so; null while nobody ever did. */
export function byRunWords({ byRun }: RepeatingJournal): string | null {
  if (!byRun || byRun.state === 'off') return null;
  const who = somebody(byRun.by);
  return {
    on: `The daily run prepares its draft on its day, from ${monthWords(byRun.from)} on. A month before that stays for a press. Set up by ${who} on ${dayWords(byRun.since)}. A person marks it ready and posts it.`,
    changed:
      'It is not prepared by itself any more: it was changed since somebody asked for that. Ask for it again below “Change or stop”.',
    right: `It is not prepared by itself any more: ${who}, who asked for it, may not make journal drafts in this company now. Somebody who may has to ask for it again below “Change or stop”.`,
  }[byRun.state];
}
/** What a draft says of itself when the daily run made it, or null. */
export function repeatPreparedWords(
  all: RepeatingJournals,
  draftId: string,
): string | null {
  for (const repeat of all.repeats) {
    const by = repeat.prepared[draftId];
    const month = repeat.months.find((m) => m.draftId === draftId)?.month;
    if (by)
      return `Prepared by the daily run${month ? ` for ${monthWords(month)}` : ''}. Set up by ${somebody(by.by)}. Nothing is posted yet by that.`;
  }
  return null;
}
/** Months whose day has come and that nobody can make as they are set up. */
export const waitingWords = (all: RepeatingJournals) => [
  ...all.repeats.flatMap((repeat) =>
    repeat.months.flatMap((m) =>
      m.waits === undefined
        ? []
        : [
            `${repeatName(repeat)}: ${monthWords(m.month)} waits. ${repeatRefusal(new Error(m.waits), m.month)}`,
          ],
    ),
  ),
  ...all.run.left.flatMap(({ repeatId, month, reason }) => {
    const repeat = all.repeats.find((r) => r.repeatId === repeatId);
    return repeat?.months.some((m) => m.month === month && !m.waits)
      ? [
          `${repeatName(repeat)}: the daily run could not prepare ${monthWords(month)}. ${reason}`,
        ]
      : [];
  }),
];
/** How the daily run stands, for a company that asked for it. */
export function repeatRunWords(all: RepeatingJournals): string[] {
  if (!all.repeats.some((r) => r.byRun?.state === 'on')) return [];
  if (!all.run.runs.length)
    return [
      'No owner has given the daily run their permission yet, so nothing is prepared by itself. Each month stands ready here until then.',
    ];
  return all.run.runs.map(({ holder, stopped, days }) =>
    stopped
      ? `The daily run stands still. ${stopped}`
      : `The daily run works with the permission of ${somebody(holder)}.${days[0] ? ` ${days[0].day}: ${days[0].words}` : ''}`,
  );
}

/** A month whose day the books are closed on: named, never made. */
export const closedWords = (
  repeat: RepeatingJournal,
  month: RepeatMonth,
  closedThrough: string,
) =>
  `${repeatName(repeat)}: ${monthWords(month.month)} is closed. The books are closed through ${dayWords(closedThrough)}, so its journal of ${movedBy(month.journal)}, dated ${dayWords(month.day)}, is not made. It stands ready again if the books are reopened.`;

const MONTH = /^\d{4}-(?:0[1-9]|1[0-2])$/u;
const AMOUNT = /^\d{1,14}(?:\.\d{1,4})?$/u;
export const isMonth = (value: string | undefined): value is string =>
  value !== undefined && MONTH.test(value);

/** The first month a change can speak for: the one after the last made one. */
export function firstOpenMonth(repeat: RepeatingJournal): string {
  const made = repeat.months.filter((m) => m.state === 'made').at(-1);
  const first = repeat.versions.map((v) => v.from).sort()[0]!;
  return made ? monthsOn(made.month, 1) : first;
}

/** What a person typed to set one up or change it; or what is wrong with it. */
export function typedRepeat(
  submission: Submission,
  base: RepeatedJournal,
):
  | {
      readonly from: string;
      readonly until: string;
      readonly day: number;
      readonly journal: RepeatedJournal;
    }
  | { readonly problems: readonly string[] } {
  const { repeatFrom, repeatUntil, repeatDay, repeatMemo } = submission;
  const problems: string[] = [];
  if (!isMonth(repeatFrom)) problems.push('Choose the first month.');
  if (!isMonth(repeatUntil)) problems.push('Choose the last month.');
  if (isMonth(repeatFrom) && isMonth(repeatUntil)) {
    if (repeatUntil < repeatFrom)
      problems.push('The last month is before the first one.');
    else if (`${repeatUntil}-01` >= monthsOn(`${repeatFrom}-01`, 120))
      problems.push('Choose at most 120 months.');
  }
  const day = /^\d{1,2}$/u.test(repeatDay ?? '') ? Number(repeatDay) : 0;
  if (day < 1 || day > 31) problems.push('Type the day of the month, 1 to 31.');
  const memo = (repeatMemo ?? base.memo).trim();
  if (memo.length > 1000) problems.push('The memo is too long.');
  const lines = base.lines.map((line, at) => {
    const amount = (submission[`repeatAmount_${String(at)}`] ?? line.amount)
      .trim()
      .replace(/^0+(?=\d)/u, '');
    if (!AMOUNT.test(amount) || units(amount) === 0n)
      problems.push(
        `Type the amount of line ${String(at + 1)} (${line.account}) as a number above 0, with a point for cents.`,
      );
    // A stored amount has no zeros at its end.
    return {
      ...line,
      amount: amount.includes('.') ? amount.replace(/\.?0+$/u, '') : amount,
    };
  });
  if (!problems.length) {
    const sum = (side: 'D' | 'C') =>
      lines
        .filter((l) => l.side === side)
        .reduce((all, l) => all + units(l.amount), 0n);
    if (sum('D') !== sum('C'))
      problems.push(
        `Debit and credit are not the same: ${movedBy({ ...base, lines })} against ${movedBy({ ...base, lines: lines.map((l) => ({ ...l, side: l.side === 'D' ? 'C' : 'D' })) })}.`,
      );
  }
  return problems.length
    ? { problems }
    : {
        from: `${repeatFrom!}-01`,
        until: `${repeatUntil!}-01`,
        day,
        journal: { ...base, memo, lines },
      };
}

/** Why a journal cannot be repeated at all, or null. */
export function cannotRepeat(found: JournalToRepeat): string | null {
  if (found.opening)
    return 'An opening journal belongs to the day before the books start, so it cannot repeat.';
  if (found.journal.lines.length < 2)
    return 'Give the journal its lines first: at least one debit and one credit.';
  return null;
}

/** The ledger's refusal of a set-up or of one month, in words. */
export const repeatRefusal = (
  error: unknown,
  month?: string,
  changing = false,
): string =>
  repeatRefusalWords(error, month, changing) ??
  plainRefusalSentence(error) ??
  'It was refused. Make the journal on its own form to see why.';

/** What the page says of one month after a press. */
export const madeWords = (name: string, month: string, made: MonthMade) =>
  'error' in made
    ? `${name}, ${monthWords(month)}: not made. ${repeatRefusal(made.error, month)}`
    : made.status === 'made'
      ? `${name}, ${monthWords(month)}: the draft is made. Mark it ready and post it.`
      : `${name}, ${monthWords(month)}: this month was made before. Nothing new was made.`;

export const dayOfMonth = (day: string) => String(Number(day.slice(8, 10)));
export { dayInMonth, dayWords };

// ---- A payment run -----------------------------------------------------------
export const BILL = 'bill_';
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const DAY = /^\d{4}-\d{2}-\d{2}$/u;
export const isDay = (value: string | undefined): value is string =>
  value !== undefined &&
  DAY.test(value) &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString().slice(0, 10) === value;

/** The bills a form names, each with the revision that was read. */
export const tickedBills = (submission: Submission) =>
  Object.entries(submission).flatMap(([name, value]) => {
    const match = new RegExp(`^${BILL}(${UUID})$`, 'u').exec(name);
    return match && /^[1-9]\d{0,8}$/u.test(value)
      ? [{ billId: match[1]!, revision: Number(value) }]
      : [];
  });

/** The day a bill is due by: its due date, else its own date. */
export const dueBy = (bill: OpenBill) => bill.due ?? bill.date;
export const billName = (bill: OpenBill) =>
  bill.number ? `${bill.number}, ${bill.name}` : bill.name;

const cents = (amount: string) => {
  const [whole = '0', part = ''] = amount.split('.');
  return BigInt(whole + part.padEnd(FOUR, '0').slice(0, FOUR));
};
export const money = (currency: string, amount: string) => {
  const [whole = '0', part = ''] = amount.split('.');
  return `${currency} ${moneyText(`${whole}.${part.replace(/0+$/u, '').padEnd(2, '0')}`)}`;
};
/** "CAD 175.00", or one sum for each currency. */
export function sumWords(
  all: readonly { readonly currency: string; readonly amount: string }[],
): string {
  const sums = new Map<string, bigint>();
  for (const { currency, amount } of all)
    sums.set(currency, (sums.get(currency) ?? 0n) + cents(amount));
  return [...sums]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([currency, sum]) => {
      const digits = String(sum).padStart(FOUR + 1, '0');
      return money(
        currency,
        `${digits.slice(0, -FOUR)}.${digits.slice(-FOUR)}`,
      );
    })
    .join(' and ');
}

const AFTER_TODAY =
  'the payment date is after today. Choose today or an earlier day, or pay on that day.';
/** What is wrong with the day a person typed, or null. */
export const payDateProblem = (day: string | undefined, today: string) =>
  !isDay(day)
    ? 'Give the payment date first.'
    : day > today
      ? `Nothing was paid: ${AFTER_TODAY}`
      : null;

/** Why nothing was paid, for a refusal of one payment of the run. */
export function runRefusal(error: unknown): string {
  const said = error instanceof Error ? error.message : '';
  const code = (error as { code?: unknown } | null)?.code;
  const closed = /\bledger\.closedBooks(?:: (\d{4}-\d{2}-\d{2}))?/u.exec(said);
  if (closed)
    return `the books are closed through ${closed[1] ? dayWords(closed[1]) : 'that day'}. Choose a later payment date.`;
  if (/\bledger\.beforeBooksStart/u.test(said))
    return 'the payment date is before the books start.';
  if (/\bledger\.booksNotStarted/u.test(said))
    return 'the books of this company have not started yet.';
  if (/\bopenItemPost\.forwardDate/u.test(said)) return AFTER_TODAY;
  if (code === MOVE_APPROVAL_REQUIRED)
    return 'this payment needs an approval first. Make it on its own form.';
  return (
    plainRefusalSentence(error) ??
    'it was refused. Make this payment on its own form to see why.'
  );
}

// ---- The cash flow statement -------------------------------------------------
const KINDS: readonly (readonly [string, string])[] = [
  ['customers', 'Customers and sales'],
  ['suppliers', 'Suppliers and costs owed'],
  ['costs', 'Costs paid directly'],
  ['tax', 'Sales tax'],
  ['assets', 'Equipment and other fixed assets'],
  ['loans', 'Loans'],
  ['owner', 'Owner'],
  ['otherIncome', 'Other income'],
  ['held', 'Money held and other debts'],
  ['opening', 'Opening balances entered in this period'],
];
const minor = (value: bigint, unit: number) => {
  const digits = String(value < 0n ? -value : value).padStart(unit + 1, '0');
  const whole = unit ? digits.slice(0, -unit) : digits;
  return `${value < 0n ? '-' : ''}${moneyText(unit ? `${whole}.${digits.slice(-unit)}` : whole)}`;
};
const kindName = (kind: string) =>
  KINDS.find(([key]) => key === kind)?.[1] ??
  (kind === 'mixed'
    ? 'Not sorted: one entry for several kinds'
    : `Not sorted: ${kind.replace(/^account /u, '')}`);

export interface CashFlowTable {
  readonly currency: string;
  readonly kinds: readonly (readonly string[])[];
  readonly accounts: readonly (readonly string[])[];
  readonly check: string;
  readonly balanced: boolean;
}
/** One statement for each currency, and the check that ties it to the books:
 * the kinds and the accounts were summed apart from each other. */
export function cashFlowTables(flow: CashFlow): CashFlowTable[] {
  const currencies = [
    ...new Set([...flow.accounts, ...flow.kinds].map((one) => one.currency)),
  ].sort();
  return currencies.map((currency) => {
    const accounts = flow.accounts.filter((a) => a.currency === currency);
    const kinds = flow.kinds.filter((k) => k.currency === currency);
    const unit = (accounts[0] ?? kinds[0])!.minorUnit;
    const sum = (values: readonly string[]) =>
      values.reduce((all, one) => all + BigInt(one), 0n);
    const words = (value: bigint) => minor(value, unit);
    const opening = sum(accounts.map((a) => a.opening));
    const closing = sum(accounts.map((a) => a.closing));
    const came = sum(kinds.map((k) => k.came));
    const went = sum(kinds.map((k) => k.went));
    const place = (kind: string) => {
      const at = KINDS.findIndex(([key]) => key === kind);
      return at < 0 ? KINDS.length : at;
    };
    const balanced = opening + came - went === closing;
    return {
      currency,
      kinds: [
        ...[...kinds]
          .sort((a, b) => place(a.kind) - place(b.kind))
          .map((k) => [
            kindName(k.kind),
            words(BigInt(k.came)),
            words(BigInt(k.went)),
            words(BigInt(k.came) - BigInt(k.went)),
          ]),
        ['Movement', words(came), words(went), words(came - went)],
      ],
      accounts: [
        ...accounts.map((a) => [
          `${a.code} ${a.label}`,
          words(BigInt(a.opening)),
          words(BigInt(a.closing) - BigInt(a.opening)),
          words(BigInt(a.closing)),
        ]),
        ['Together', words(opening), words(closing - opening), words(closing)],
      ],
      check: `${words(opening)} at the start, ${came - went < 0n ? 'less' : 'plus'} ${words(came - went < 0n ? went - came : came - went)} of movement, is ${words(opening + came - went)}. The accounts hold ${words(closing)}${balanced ? ', the same.' : ': the two do not agree. Tell whoever keeps the books.'}`,
      balanced,
    };
  });
}
/** Entries nobody could sort, by their number, and how many are not listed. */
export const mixedWords = (flow: CashFlow) => [
  ...flow.mixed.map(
    (m) =>
      `Journal entry ${m.entry} of ${m.day}: ${m.currency} ${minor(BigInt(m.amount), m.minorUnit)}`,
  ),
  ...(flow.mixedTotal > flow.mixed.length
    ? [
        `These are the first ${String(flow.mixed.length)} of ${String(flow.mixedTotal)}: ${String(flow.mixedTotal - flow.mixed.length)} more ${flow.mixedTotal - flow.mixed.length === 1 ? 'is' : 'are'} counted above and not listed. Choose a shorter period to read them.`,
      ]
    : []),
];
