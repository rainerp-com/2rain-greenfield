import { z } from 'zod';

import { moneyText } from './money-text.js';
import { active, rows, target } from './record-fact.js';

/**
 * BOOKS-MONTH-1: what a company adds to its own books for a normal month. One
 * entry says which part stands beside which record type; a company without the
 * entry has no such page, and its release keeps every byte it had. Nothing here
 * posts, sends or gives a right.
 *
 * - `repeatingJournal`: a journal that stands ready again each month.
 * - `paymentRun`: several supplier bills paid with one yes, beside a payment type.
 * - `cashFlow`: shows nothing any more. BOOKS-REPORT-1 made the statement a report
 *   a company makes itself; a design that has the part keeps its bytes.
 */

/** A lower runtime does not know the key and would show none of the pages. */
export const MONTHLY_BOOKS_OPERATION_READER = 228;

export const MONTHLY_BOOK_PARTS = [
  'repeatingJournal',
  'paymentRun',
  'cashFlow',
] as const;
export const LEDGER_CASH_ROLE = 'northstar.ledger:role.cash' as const;
export type MonthlyBookPart = (typeof MONTHLY_BOOK_PARTS)[number];
export interface MonthlyBookEntry {
  readonly part: MonthlyBookPart;
  readonly entityId: string;
}

export const monthlyBookSchemas = (id: z.ZodType<string>) => ({
  monthlyBooks: z
    .array(z.strictObject({ part: z.enum(MONTHLY_BOOK_PARTS), entityId: id }))
    .min(1)
    .max(64)
    .refine(
      (all) =>
        new Set(all.map((one) => `${one.part} ${one.entityId}`)).size ===
        all.length,
      'monthlyBooks: one entry for each part and record type',
    )
    .optional(),
});

/** In an authored or normalized package, and in a pinned surface payload. */
export const monthlyBooksOf = (def: unknown): readonly MonthlyBookEntry[] =>
  rows(def, 'monthlyBooks') as unknown as readonly MonthlyBookEntry[];
export const declaresMonthlyBooks = (def: unknown): boolean =>
  monthlyBooksOf(def).length > 0;
export const hasMonthlyBook = (
  def: unknown,
  part: MonthlyBookPart,
  entityId: string,
): boolean =>
  monthlyBooksOf(def).some(
    (one) => one.part === part && one.entityId === entityId,
  );

/** The dates of a supplier bill, which the payment run lists it by. */
export interface PayableBillDates {
  readonly entityId: string;
  readonly documentDateFieldId?: string;
  readonly dueDateFieldId?: string;
}
/** What rides the surface manifest: the parts, and what their pages need of the
 * design that no other projection carries. */
export const bindMonthlyBooks = (def: unknown) => ({
  monthlyBooks: monthlyBooksOf(def),
  ...(monthlyBooksOf(def).some((one) => one.part === 'paymentRun') && {
    payableBills: rows(def, 'openItems')
      .filter((item) => item.direction === 'payable' && item.side === 'debit')
      .map((item): PayableBillDates => ({
        entityId: String(item.entityId),
        ...(item.documentDateFieldId !== undefined && {
          documentDateFieldId: String(item.documentDateFieldId),
        }),
        ...(item.dueDateFieldId !== undefined && {
          dueDateFieldId: String(item.dueDateFieldId),
        }),
      })),
  }),
});
export const payableBillsOf = (
  surfacePayload: unknown,
): readonly PayableBillDates[] =>
  rows(surfacePayload, 'payableBills') as unknown as PayableBillDates[];

export interface MonthlyBookHost extends MonthlyBookEntry {
  readonly label: string;
}

export const JOURNAL_ENGINE = 'northstar.ledger:capability.general_ledger';
type Row = Record<string, unknown>;

/** The record types a part can stand beside, from the design itself. */
export function monthlyBookHosts(def: unknown): MonthlyBookHost[] {
  const label = (entityId: string) => {
    const entity = rows(def, 'entities').find((e) => e.entityId === entityId);
    return active(entity) ? String(entity.label) : null;
  };
  const hosts: MonthlyBookHost[] = [];
  const add = (part: MonthlyBookPart, entityId: string) => {
    const name = label(entityId);
    if (
      name !== null &&
      !hosts.some((h) => h.part === part && h.entityId === entityId)
    )
      hosts.push({ part, entityId, label: name });
  };
  for (const operation of rows(def, 'operations')) {
    const posting = operation.documentPosting as Row | undefined;
    if (active(operation) && posting?.engine === JOURNAL_ENGINE)
      add(
        'repeatingJournal',
        String((posting.header as Row | undefined)?.entity),
      );
  }
  for (const entityId of paymentRunTypes(def)) add('paymentRun', entityId);
  for (const query of rows(def, 'queries')) {
    const model = query.readModel as { resultFields?: Row } | undefined;
    if (active(query) && model?.resultFields?.incomeStatement !== undefined)
      add('cashFlow', target(query.sourceEntity));
  }
  return hosts;
}

/** The supplier payments an owner built that a run can fill in whole: money that
 * leaves a cash account, applied to supplier bills. A type with something else
 * that must be filled in is not one of them: nobody would fill it. */
function paymentRunTypes(def: unknown): string[] {
  const applications = rows(def, 'openItemApplications');
  const items = rows(def, 'openItems');
  const link = (relationId: unknown) =>
    target(
      rows(def, 'relations').find((r) => r.relationId === relationId)
        ?.targetEntity,
    );
  return items.flatMap((item) => {
    const entityId = String(item.entityId);
    const rule = rows(def, 'openItemPostings').find(
      (r) => r.openItemEntityId === entityId,
    );
    const pays = applications.some(
      (a) =>
        link(a.sourceRelationId) === entityId &&
        items.some(
          (bill) =>
            bill.entityId === link(a.targetRelationId) &&
            bill.direction === 'payable' &&
            bill.side === 'debit',
        ),
    );
    const filled = new Set<unknown>([
      `${entityId.replace(':entity.', ':field.')}_name`,
      item.currencyFieldId,
      item.documentDateFieldId,
      item.amountFieldId,
      item.counterpartyRelationId,
    ]);
    const own = (key: 'fields' | 'relations', id: string, of: string) =>
      rows(def, key).filter(
        (row) => active(row) && target(row[of]) === entityId && row[id],
      );
    const asks =
      own('fields', 'fieldId', 'entity').some(
        (f) =>
          f.presence === 'required' &&
          !filled.has(f.fieldId) &&
          !String(f.fieldId).includes(':derived_state_field.'),
      ) ||
      own('relations', 'relationId', 'sourceEntity').some(
        (r) => r.required === true && !filled.has(r.relationId),
      );
    return item.direction === 'payable' &&
      item.side === 'credit' &&
      item.amountFieldId &&
      item.documentDateFieldId &&
      (rule?.counterRole as Row | undefined)?.defaultRoleId ===
        LEDGER_CASH_ROLE &&
      own('fields', 'fieldId', 'entity').some(
        (f) => f.fieldId === `${entityId.replace(':entity.', ':field.')}_name`,
      ) &&
      pays &&
      !asks
      ? [entityId]
      : [];
  });
}

/** What does not hold together, in words, or null. */
export function monthlyBooksProblem(
  def: unknown,
): { readonly entityId: string; readonly message: string } | null {
  if (!declaresMonthlyBooks(def)) return null;
  const hosts = monthlyBookHosts(def);
  for (const one of monthlyBooksOf(def))
    if (!hosts.some((h) => h.part === one.part && h.entityId === one.entityId))
      return {
        entityId: one.entityId,
        message: `A part of the monthly books stands beside a record type that cannot carry it (${one.part}).`,
      };
  return null;
}

// ---- A journal that repeats --------------------------------------------------

/** One line as it is written again each month; amounts as a person typed them. */
export interface RepeatedLine {
  readonly account: string;
  readonly side: 'D' | 'C';
  readonly amount: string;
}
export interface RepeatedJournal {
  readonly currency: string;
  readonly memo: string;
  readonly lines: readonly RepeatedLine[];
}
export interface RepeatVersion {
  readonly version: number;
  /** The first month this version speaks for, `YYYY-MM-01`. */
  readonly from: string;
  /** The last month; null for a version that stops the journal. */
  readonly until: string | null;
  /** The day of the month, 1 to 31; a shorter month takes its last day. */
  readonly day: number;
  readonly journal: RepeatedJournal | null;
}

/** The most decimals an amount of a journal has. */
export const REPEAT_DECIMALS = 4;
/** An amount of a journal in ten-thousandths, exact. */
export const repeatUnits = (amount: string): bigint => {
  const [whole = '0', part = ''] = amount.split('.');
  return BigInt(whole + part.padEnd(REPEAT_DECIMALS, '0'));
};
/** What a journal moves: the sum of its debit lines, exact. */
export function repeatDebit(journal: RepeatedJournal): string {
  const total = journal.lines
    .filter((line) => line.side === 'D')
    .reduce((sum, line) => sum + repeatUnits(line.amount), 0n);
  const digits = String(total).padStart(REPEAT_DECIMALS + 1, '0');
  const part = digits.slice(-REPEAT_DECIMALS).replace(/0{1,2}$/u, '');
  return `${digits.slice(0, -REPEAT_DECIMALS)}.${part}`;
}
export const repeatLineWords = (journal: RepeatedJournal): string[] =>
  journal.lines.map(
    (line) =>
      `${line.account} ${line.side === 'D' ? 'debit' : 'credit'} ${moneyText(line.amount.includes('.') ? line.amount.replace(/\.(\d)$/u, '.$10') : `${line.amount}.00`)}`,
  );
/** What it is called: its memo, or its accounts. */
export function repeatNameOf(versions: readonly RepeatVersion[]): string {
  const journal = versions.findLast((v) => v.journal)?.journal;
  return (
    journal?.memo || (journal ? repeatLineWords(journal).join(', ') : 'Journal')
  );
}

export const monthOf = (day: string) => `${day.slice(0, 7)}-01`;
export function monthsOn(month: string, count: number): string {
  const at =
    Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7)) - 1 + count;
  return `${String(Math.floor(at / 12)).padStart(4, '0')}-${String((at % 12) + 1).padStart(2, '0')}-01`;
}
/** The day a month's journal is dated: the 31st is the last day of a shorter month. */
export function dayInMonth(month: string, day: number): string {
  const last = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
  ).getUTCDate();
  return `${month.slice(0, 8)}${String(Math.min(day, last)).padStart(2, '0')}`;
}

/** The version that speaks for a month: the latest one written among those that
 * begin in or before it. Null before the first one. */
export function versionFor(
  versions: readonly RepeatVersion[],
  month: string,
): RepeatVersion | null {
  return versions.reduce<RepeatVersion | null>(
    (found, one) =>
      one.from <= month && (!found || one.version > found.version)
        ? one
        : found,
    null,
  );
}

/** What one version still says: its months before the first month of any version
 * written after it. A version that says nothing any more is not in the list. */
export interface SpokenVersion extends RepeatVersion {
  /** The last month it speaks for; null for a stop that nothing ends. */
  readonly through: string | null;
}
export function spokenVersions(
  versions: readonly RepeatVersion[],
): readonly SpokenVersion[] {
  return versions
    .flatMap((one) => {
      const later = versions
        .filter(
          (v) =>
            v.version > one.version &&
            // A change that ends before a stop leaves the stop as it is.
            !(one.until === null && v.until !== null && v.until < one.from),
        )
        .map((v) => v.from)
        .sort()[0];
      const before = later === undefined ? null : monthsOn(later, -1);
      const through =
        before !== null && (one.until === null || before < one.until)
          ? before
          : one.until;
      return through !== null && through < one.from
        ? []
        : [{ ...one, through }];
    })
    .sort((a, b) => (a.from < b.from ? -1 : 1));
}

export type SpokenMonth = RepeatVersion & { readonly journal: RepeatedJournal };
/** What a journal is in one month: its version, day and lines, or nothing. */
export const spokenIn = (
  versions: readonly RepeatVersion[],
  month: string,
): SpokenMonth | null => {
  const version = versionFor(versions, month);
  return version?.journal && version.until !== null && month <= version.until
    ? { ...version, journal: version.journal }
    : null;
};

/** The stop a month lies behind: the latest version that says anything of it. */
export const stopOf = (versions: readonly RepeatVersion[], month: string) => {
  const says = versionFor(
    versions.filter((v) => v.until === null || month <= v.until),
    month,
  );
  return says?.until === null ? says : null;
};

/** Two journals say the same, whatever order their keys were stored in. */
const sameJournal = (a: RepeatedJournal, b: RepeatedJournal) => {
  const text = ({ currency, memo, lines }: RepeatedJournal) =>
    JSON.stringify([
      currency,
      memo,
      lines.map(({ account, side, amount }) => [account, side, amount]),
    ]);
  return text(a) === text(b);
};

/** One month that a new version takes from what was already set up. */
export interface UndoneMonth {
  readonly month: string;
  /** What stood there; null where it was stopped. */
  readonly was: SpokenMonth | null;
  /** What stands there with the new version; null for nothing. */
  readonly is: SpokenMonth | null;
}
/**
 * The months in which `next` undoes something a person set up: a stop or a
 * change that is not the version `opened` (the one whose figures the form
 * showed), and every month after its last one that had a journal. The latest version speaks for every month from its first one on, so
 * without this list a change of April silently undoes a stop of June.
 */
export function undoneMonths(
  versions: readonly RepeatVersion[],
  next: RepeatVersion,
  opened: number,
): readonly UndoneMonth[] {
  const said = [next, ...versions];
  const last = said
    .map((v) => v.until ?? v.from)
    .sort()
    .at(-1)!;
  const found: UndoneMonth[] = [];
  for (let month = next.from; month <= last; month = monthsOn(month, 1)) {
    const was = spokenIn(versions, month);
    const is = spokenIn(said, month);
    const same =
      was === null
        ? is === null
        : is !== null &&
          was.day === is.day &&
          sameJournal(was.journal, is.journal);
    // A stop counts from its own month on: starting again there undoes it too.
    const stop = was === null ? stopOf(versions, month) : null;
    const later = was
      ? was.version !== opened
      : stop !== null && stop.from >= next.from;
    if (!same && (later || (was !== null && is === null)))
      found.push({ month, was, is });
  }
  return found;
}

/** Why a month whose day has come cannot be made as it was set up, in the
 * database's own name (0363 refuses the same), or null. */
export function repeatTrouble(
  journal: RepeatedJournal,
  inactive: readonly string[],
): string | null {
  const account = journal.lines
    .map((line) => line.account)
    .filter((code) => inactive.includes(code))
    .sort()[0];
  if (account !== undefined) return `ledger.repeatAccount: ${account}`;
  const sum = journal.lines.reduce((all, { side, amount }) => {
    const [whole = '0', part = ''] = amount.split('.');
    const units = BigInt(whole + part.padEnd(4, '0'));
    return side === 'D' ? all + units : all - units;
  }, 0n);
  return sum === 0n ? null : 'ledger.repeatUnbalanced';
}

export interface RepeatMonth {
  readonly month: string;
  readonly day: string;
  readonly version: number;
  readonly journal: RepeatedJournal;
  readonly state: 'due' | 'before' | 'closed' | 'made';
  readonly draftId?: string;
  /** It is due and cannot be made: `repeatTrouble`. */
  readonly waits?: string;
}

/** Most months one journal is looked at: a hundred years. One version speaks for
 * at most ten, and a change can go on from there. */
export const MOST_REPEAT_MONTHS = 1200;

/**
 * Every month of a repeating journal whose day has come, oldest first, and the
 * next one after them. A month that has its draft is `made` whatever was changed
 * since; one whose day the books are closed on is `closed`, and one before the
 * books start (or while they have not started) is `before`: neither is made.
 */
export function repeatMonths(input: {
  readonly versions: readonly RepeatVersion[];
  readonly made: Readonly<Record<string, string>>;
  readonly today: string;
  readonly closedThrough: string | null;
  readonly booksStart: string | null;
  /** Accounts of the company that are not active. */
  readonly inactive?: readonly string[];
}): { readonly months: readonly RepeatMonth[]; readonly next: string | null } {
  const first = input.versions.map((v) => v.from).sort()[0];
  const months: RepeatMonth[] = [];
  if (first === undefined) return { months, next: null };
  for (let i = 0; i < MOST_REPEAT_MONTHS; i += 1) {
    const month = monthsOn(first, i);
    const version = spokenIn(input.versions, month);
    const draftId = input.made[month];
    if (!version) {
      // Nothing after it speaks either: the journal has ended here.
      if (!input.versions.some((v) => v.from > month)) break;
      continue;
    }
    const day = dayInMonth(month, version.day);
    if (day > input.today) return { months, next: day };
    const state =
      draftId !== undefined
        ? 'made'
        : input.booksStart === null || day < input.booksStart
          ? 'before'
          : input.closedThrough !== null && day <= input.closedThrough
            ? 'closed'
            : 'due';
    const waits =
      state === 'due'
        ? repeatTrouble(version.journal, input.inactive ?? [])
        : null;
    months.push({
      month,
      day,
      version: version.version,
      journal: version.journal,
      state,
      ...(draftId !== undefined && { draftId }),
      ...(waits !== null && { waits }),
    });
  }
  return { months, next: null };
}

// ---- What a refusal says ------------------------------------------------------

const MONTHS =
  'January February March April May June July August September October November December'.split(
    ' ',
  );
/** "January 2027". */
export const monthWords = (month: string) =>
  `${MONTHS[Number(month.slice(5, 7)) - 1] ?? month} ${month.slice(0, 4)}`;
export const repeatDayWords = (day: string) =>
  `${String(Number(day.slice(8, 10)))} ${monthWords(day)}`;

/** The ledger's refusal of a set-up or of one month, in words; null for a
 * refusal that is not the ledger's. */
export function repeatRefusalWords(
  error: unknown,
  month?: string,
  changing = false,
): string | null {
  const said = error instanceof Error ? error.message : '';
  const [, name = '', detail = ''] =
    /\bledger\.([A-Za-z]+)(?:: (.+))?$/u.exec(said) ?? [];
  switch (name) {
    case 'repeatChanged':
      return 'Somebody changed it since you looked. Look at it again.';
    case 'repeatTwice':
      return 'This journal is set up to repeat already. While that one runs, another one makes a second draft for each month. Say yes to that below, or change the one that stands.';
    case 'repeatMonthMade':
      return `The draft of ${monthWords(detail)} is made already, and what was made stays. Change that draft itself, and start from the month after it.`;
    case 'repeatBeforeFirst':
      return 'That month is before the journal began to repeat. Set up another one for the earlier months.';
    case 'repeatRunOff':
      return 'Nobody asks any more that it is prepared by itself, or it was changed since.';
    case 'repeatRunEarlier':
      return 'It is asked that it is prepared by itself only from a later month on. A person makes the earlier ones.';
    case 'repeatRunRight':
      return 'Whoever asked that it is prepared by itself may not make journal drafts here any more.';
    case 'repeatNotDue':
      return 'Its day has not come yet.';
    case 'repeatAccount':
      return `There is no active account ${detail} in this company. ${changing || month ? `${month ? 'Make the account active again. ' : ''}A change keeps the accounts: stop this one, and set up a new one from a journal with the right account.` : 'Correct the account on the journal first.'}`;
    case 'repeatAmount':
      return 'An amount has more decimal places than the currency, or is 0.';
    case 'repeatUnbalanced':
      return 'Debit and credit are not the same.';
    case 'unknownCurrency':
      return 'The books do not know this currency.';
    case 'closedBooks':
      return `${month ? `${monthWords(month)} is closed: the` : 'The'} books are closed through ${/^\d{4}-\d{2}-\d{2}$/u.test(detail) ? repeatDayWords(detail) : 'that day'}. Nothing was made for it.`;
    case 'beforeBooksStart':
      return 'That day is before the books of this company start.';
    case 'booksNotStarted':
      return 'The books of this company have not started yet.';
    case 'repeatRunPerson':
      return 'Only a person asks that a draft is prepared by itself.';
    case 'unavailable':
      return 'You may not make a journal draft in this company.';
    default:
      return null;
  }
}

// ---- A payment run -----------------------------------------------------------

/** Bills of one press, and payments it makes: more go in the next press. */
export const MOST_BILLS = 50;
export const MOST_PAYMENTS = 10;
