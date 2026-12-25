/**
 * CUSTOMER-TERMS-1: when an invoice or a bill is due. The declaration on an
 * open item (`dueTerms`), and the rule itself: who is asked, in which order,
 * and which day an answer comes to. No reading and no writing here; the
 * open-item core reads the records when a person issues, and stores the day
 * on the bill, where every list of what is late reads it.
 *
 * One order of asking: the date typed on the draft, else the record the bill
 * is made from, else the record that one belongs to (an order's delivery, a
 * job's section), else what the bill links to, else the customer (or
 * supplier), else the company. Nothing filled in is no answer; 0 is one: due
 * the same day.
 */
import { z } from 'zod';

import { utcWallMs } from './date-time-field.js';

/** A runtime below this rung would issue without a due date, so a release
 * that declares one is refused below it. */
export const DUE_TERMS_OPERATION_READER = 235;
/** Most days that can be agreed. */
export const DUE_DAYS_LIMIT = 3650;
/** Most record types whose own days count before the customer's. */
export const DUE_ORDERS_LIMIT = 16;

/** What one record, or the company, says. */
export type DueSay =
  | { readonly kind: 'days'; readonly days: number }
  /** On the last day of the month after the document date's. */
  | { readonly kind: 'endOfNextMonth' };

/** The two fields one record says it in: a whole number, and a yes/no. */
export interface DueFields {
  /** What the owner calls that record, for the words of the review. */
  readonly name: string;
  readonly entityId: string;
  readonly daysFieldId: string;
  readonly endOfNextMonthFieldId: string;
}

/** A record asked before the customer. With neither key it is what the bill's
 * lines bill; with both of them, never. */
export interface DueOrderFields extends DueFields {
  /** The bill's own link to it. */
  readonly relationId?: string | undefined;
  /** What the lines bill, and the link from there to it, one step up. */
  readonly above?:
    { readonly entityId: string; readonly relationId: string } | undefined;
}

export interface DueTerms {
  readonly company: DueSay;
  readonly counterparty: DueFields;
  readonly orders?: readonly DueOrderFields[] | undefined;
}

export function dueTermsSchema(id: z.ZodType<string>): z.ZodType<DueTerms> {
  const fields = {
    name: z.string().min(1).max(180),
    entityId: id,
    daysFieldId: id,
    endOfNextMonthFieldId: id,
  };
  return z.strictObject({
    company: z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('days'),
        days: z.int().min(0).max(DUE_DAYS_LIMIT),
      }),
      z.strictObject({ kind: z.literal('endOfNextMonth') }),
    ]),
    counterparty: z.strictObject(fields),
    orders: z
      .array(
        z.strictObject({
          ...fields,
          relationId: id.optional(),
          above: z.strictObject({ entityId: id, relationId: id }).optional(),
        }),
      )
      .min(1)
      .max(DUE_ORDERS_LIMIT)
      .optional(),
  });
}

export function declaresDueTerms(definition: unknown): boolean {
  const items = (definition as { openItems?: unknown } | null)?.openItems;
  return (
    Array.isArray(items) &&
    items.some(
      (item) => (item as { dueTerms?: unknown } | null)?.dueTerms !== undefined,
    )
  );
}

/** What one record says: its two fields as they are stored. */
export type DueRead =
  | { readonly status: 'none' }
  | { readonly status: 'said'; readonly answer: DueSay }
  /** Both are filled in, or the number is none that can be agreed. */
  | { readonly status: 'both' | 'range' };

export function readDueAnswer(
  days: string | number | null | undefined,
  endOfNextMonth: boolean | null | undefined,
): DueRead {
  const text = days === null || days === undefined ? '' : String(days).trim();
  if (text === '')
    return endOfNextMonth === true
      ? { status: 'said', answer: { kind: 'endOfNextMonth' } }
      : { status: 'none' };
  if (endOfNextMonth === true) return { status: 'both' };
  const count = /^\d{1,4}$/u.test(text) ? Number(text) : Number.NaN;
  return count <= DUE_DAYS_LIMIT
    ? { status: 'said', answer: { kind: 'days', days: count } }
    : { status: 'range' };
}

/** The day an answer comes to, from a document date (yyyy-mm-dd). */
export function dueDateOf(documentDate: string, answer: DueSay): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(documentDate);
  if (!match) throw new Error('A due date needs a document date.');
  const [year, month, day] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  // Months count from 0; day 0 is the last one of the month before.
  const ms =
    answer.kind === 'days'
      ? utcWallMs(year, month - 1, day + answer.days)
      : utcWallMs(year, month + 1, 0);
  return new Date(ms).toISOString().slice(0, 10);
}

/** Two records that say the same, whatever day it comes to. */
export const dueAnswerKey = (answer: DueSay): string =>
  answer.kind === 'days' ? `days:${String(answer.days)}` : answer.kind;

/** "14 days", "the last day of the next month". */
export const dueAnswerWords = (answer: DueSay): string =>
  answer.kind === 'days'
    ? answer.days === 0
      ? 'the same day'
      : `${String(answer.days)} ${answer.days === 1 ? 'day' : 'days'}`
    : 'the last day of the next month';

/** "after 14 days", "on the last day of the next month". */
export const dueWhenWords = (answer: DueSay): string =>
  answer.kind === 'days' && answer.days > 0
    ? `after ${dueAnswerWords(answer)}`
    : `on ${dueAnswerWords(answer)}`;

/** Who is asked, in the one order, for the form, the approver and the review. */
export function dueOrderWords(terms: DueTerms): string {
  const orders = terms.orders ?? [];
  const named = (of: readonly DueOrderFields[], more: string) =>
    of.length
      ? [`the ${[...new Set(of.map(({ name }) => name))].join(' or ')} ${more}`]
      : [];
  const asked = [
    'the date typed on the draft itself',
    ...named(
      orders.filter((o) => !o.relationId && !o.above),
      'it is made from',
    ),
    ...named(
      orders.filter((o) => o.above),
      'that what it is made from belongs to',
    ),
    ...named(
      orders.filter((o) => o.relationId),
      'it links to',
    ),
    `the ${terms.counterparty.name}`,
  ];
  return `${asked.join(', else ')}, else the company (${dueAnswerWords(terms.company)} for every company here)`;
}

/** The problem of a declaration, in the words of the form; null: it holds. */
export function dueTermsProblem(
  terms: DueTerms,
  item: {
    readonly entityId: string;
    readonly side: 'debit' | 'credit';
    readonly documentDateFieldId?: string | undefined;
    readonly dueDateFieldId?: string | undefined;
    readonly counterpartyRelationId: string;
  },
  of: {
    /** The kind and owner of a live field. */
    readonly field: (
      fieldId: string,
    ) =>
      | { readonly entityId: string; readonly kind: string; required: boolean }
      | undefined;
    /** Something other than a person or this rule fills it in. */
    readonly written: (fieldId: string) => boolean;
    /** The ends of a live to-one link. */
    readonly link: (
      relationId: string,
    ) => { readonly from: string; readonly to: string } | undefined;
    readonly activeEntity: (entityId: string) => boolean;
  },
): { readonly subject: string; readonly message: string } | null {
  const no = (subject: string, message: string) => ({ subject, message });
  if (item.side !== 'debit')
    return no(
      item.entityId,
      'Only an invoice or a bill is due after some days; a credit note or money received has no due date of its own.',
    );
  if (item.documentDateFieldId === undefined)
    return no(
      item.entityId,
      'The days are counted from the document date, and this record type names none.',
    );
  const due = item.dueDateFieldId;
  if (due === undefined || due === item.documentDateFieldId)
    return no(
      item.entityId,
      'The due date is a date field of its own on the invoice or bill.',
    );
  const field = of.field(due);
  if (
    field?.kind !== 'dateFieldType' ||
    field.entityId !== item.entityId ||
    field.required ||
    of.written(due)
  )
    return no(
      due,
      'The due date is an optional date that nothing else fills in: take a calculation or a starting value off it first.',
    );
  const says = (fields: DueFields) => {
    const days = of.field(fields.daysFieldId);
    const end = of.field(fields.endOfNextMonthFieldId);
    return (
      of.activeEntity(fields.entityId) &&
      days?.entityId === fields.entityId &&
      days.kind === 'integerFieldType' &&
      end?.entityId === fields.entityId &&
      end.kind === 'booleanFieldType'
    );
  };
  const party = of.link(item.counterpartyRelationId);
  if (party?.to !== terms.counterparty.entityId || !says(terms.counterparty))
    return no(
      terms.counterparty.daysFieldId,
      'The days are a whole number, and the end of the next month a yes/no, on the record the invoice or bill is for.',
    );
  const seen = new Set<string>();
  for (const order of terms.orders ?? []) {
    const from = order.above?.entityId ?? item.entityId;
    const relationId = order.relationId ?? order.above?.relationId;
    const link = relationId === undefined ? undefined : of.link(relationId);
    // One link up from each billed type: two would leave which one is asked.
    const key = order.above
      ? `above ${order.above.entityId}`
      : (order.relationId ?? order.entityId);
    if (
      !says(order) ||
      order.entityId === item.entityId ||
      order.above?.entityId === item.entityId ||
      (order.above && order.relationId !== undefined) ||
      relationId === item.counterpartyRelationId ||
      seen.has(key) ||
      (relationId !== undefined &&
        (link?.from !== from || link.to !== order.entityId))
    )
      return no(
        order.daysFieldId,
        'Each record asked before the customer is a live record type this one is made from, the one that belongs to by one link, or one this links to; each named once, with a whole number and a yes/no.',
      );
    seen.add(key);
  }
  return null;
}
