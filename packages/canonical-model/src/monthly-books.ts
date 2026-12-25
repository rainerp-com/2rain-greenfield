import { z } from 'zod';

import { active, rows, target } from './record-fact.js';

/**
 * BOOKS-MONTH-1: what a company adds to its own books for a normal month. One
 * entry says which part stands beside which record type; a company without the
 * entry has no such page, and its release keeps every byte it had. Nothing here
 * posts, sends or gives a right.
 *
 * - `repeatingJournal`: a journal that stands ready again each month.
 * - `paymentRun`: several supplier bills paid with one yes, beside a payment type.
 * - `cashFlow`: a cash flow statement, beside the company whose books they are.
 */

/** A lower runtime does not know the key and would show none of the pages. */
export const MONTHLY_BOOKS_OPERATION_READER = 227;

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

const JOURNAL = 'northstar.ledger:capability.general_ledger';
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
    if (active(operation) && posting?.engine === JOURNAL)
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

export interface RepeatMonth {
  readonly month: string;
  readonly day: string;
  readonly version: number;
  readonly journal: RepeatedJournal;
  readonly state: 'due' | 'closed' | 'made';
  readonly draftId?: string;
}

/** Most months one journal is looked at: ten years. */
export const MOST_REPEAT_MONTHS = 120;

/**
 * Every month of a repeating journal whose day has come, oldest first, and the
 * next one after them. A month that has its draft is `made` whatever was changed
 * since; one whose day the books are closed on is `closed` and is never made.
 */
export function repeatMonths(input: {
  readonly versions: readonly RepeatVersion[];
  readonly made: Readonly<Record<string, string>>;
  readonly today: string;
  readonly closedThrough: string | null;
}): { readonly months: readonly RepeatMonth[]; readonly next: string | null } {
  const first = input.versions.map((v) => v.from).sort()[0];
  const months: RepeatMonth[] = [];
  if (first === undefined) return { months, next: null };
  for (let i = 0; i < MOST_REPEAT_MONTHS; i += 1) {
    const month = monthsOn(first, i);
    const version = versionFor(input.versions, month);
    const draftId = input.made[month];
    const speaks =
      version?.journal && version.until !== null && month <= version.until;
    if (!speaks) {
      // Nothing after it speaks either: the journal has ended here.
      if (!input.versions.some((v) => v.from > month)) break;
      continue;
    }
    const day = dayInMonth(month, version.day);
    if (day > input.today) return { months, next: day };
    months.push({
      month,
      day,
      version: version.version,
      journal: version.journal!,
      state:
        draftId !== undefined
          ? 'made'
          : input.closedThrough !== null && day <= input.closedThrough
            ? 'closed'
            : 'due',
      ...(draftId !== undefined && { draftId }),
    });
  }
  return { months, next: null };
}

// ---- A payment run -----------------------------------------------------------

/** Bills of one press, and payments it makes: more go in the next press. */
export const MOST_BILLS = 50;
export const MOST_PAYMENTS = 10;
