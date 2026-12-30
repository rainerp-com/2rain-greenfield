/**
 * ACCRUE-1: what a company says is expected. One entry of `expectedRules` says
 * what is looked at (what stands in the books by party and account, or the
 * records of ANY type) and what counts as regular. Nothing is stored, sent or
 * posted by it, and a design without an entry keeps every byte it had. The
 * arithmetic is `expected-work.ts`; what is listed, `expected-source.ts`.
 */
import { z } from 'zod';

import { listsOf, statementOf } from './books-sources.js';
import {
  expectedNumbersProblem,
  type ExpectedNumbers,
} from './expected-work.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { active, rows, target, type Json } from './record-fact.js';

/** A lower runtime does not know the key and would show no such list. */
export const EXPECTED_OPERATION_READER = 297;

const count = z.number().int().min(1).max(24);
export const expectedSchemas = (id: z.ZodType<string>) => ({
  expectedRules: z
    .array(
      z.strictObject({
        id,
        label: z.string().trim().min(1).max(60),
        months: count,
        least: count,
        stopAfter: count,
        from: z.string().regex(/^\d{1,14}(\.\d{1,4})?$/u),
        /** Absent: what stands in the books, by party and account. */
        records: z
          .strictObject({
            entityId: id,
            dayFieldId: id,
            partyRelationId: id.optional(),
            amountFieldId: id.optional(),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(32)
    .refine(
      (all) => new Set(all.map((one) => one.id)).size === all.length,
      'expectedRules: one entry for each name',
    )
    .optional(),
});
export type ExpectedRule = NonNullable<
  z.infer<z.ZodObject<ReturnType<typeof expectedSchemas>>>['expectedRules']
>[number];

export const expectedRulesOf = (def: unknown): readonly ExpectedRule[] =>
  rows(def, 'expectedRules') as unknown as readonly ExpectedRule[];
export const declaresExpected = (def: unknown): boolean =>
  expectedRulesOf(def).length > 0;

/** A type whose records are looked at. */
export interface ExpectedPapers {
  readonly entityId: string;
  readonly label: string;
  readonly listQueryId: string;
  readonly dayFieldId: string;
  readonly party?: {
    readonly relationId: string;
    readonly entityId: string;
    readonly listQueryId: string;
  };
  /** A cost, or income; absent for a type that posts to no books. */
  readonly side?: 'cost' | 'income';
  /** Its own credit: it lowers what came and is no paper that came. */
  readonly credit?: true;
  readonly amount?: {
    readonly fieldId: string;
    readonly currency: { readonly code: string } | { readonly fieldId: string };
  };
}
export interface BoundExpected {
  readonly id: string;
  readonly label: string;
  readonly numbers: {
    readonly months: number;
    readonly least: number;
    readonly stopAfter: number;
    readonly from: string;
  };
  readonly papers: readonly ExpectedPapers[];
  /** What stands in the books: the right to it, and to the journals a draft and
   * an entry by hand are. */
  readonly books?: {
    readonly statementQueryId: string;
    readonly journalListIds: readonly string[];
  };
}

const typeOf = (def: unknown, entityId: string) =>
  rows(def, 'entities').find((e) => active(e) && e.entityId === entityId);
/** The list of a type that is read for one company. */
const companyList = (def: unknown, entityId: string) =>
  listsOf(def, [entityId]).find((id) =>
    rows(def, 'queries').some(
      (q) =>
        q.queryId === id &&
        (q.legalEntityScope as Json | undefined)?.cardinality === 'exactlyOne',
    ),
  );
const linkOf = (def: unknown, relationId: string | undefined) => {
  const link = rows(def, 'relations').find(
    (r) => active(r) && r.relationId === relationId,
  );
  const entityId = link && target(link.targetEntity);
  const listQueryId = entityId && listsOf(def, [entityId])[0];
  return entityId && listQueryId
    ? { relationId: relationId!, entityId, listQueryId }
    : undefined;
};
const kindOf = (field: Json | undefined) =>
  String((field?.fieldType as Json | undefined)?.kind ?? '');
const fieldOf = (def: unknown, entityId: string, fieldId: string | undefined) =>
  rows(def, 'fields').find(
    (f) => active(f) && f.fieldId === fieldId && target(f.entity) === entityId,
  );
const DAYS = ['dateFieldType', 'dateTimeFieldType'];
/** An amount of a type, with the currency its own record names. */
const amountOf = (
  def: unknown,
  entityId: string,
  fieldId: string,
): ExpectedPapers['amount'] => {
  const stated = rows(typeOf(def, entityId)?.reportSource, 'amounts').find(
    (one) => one.fieldId === fieldId,
  );
  const currency = stated?.currency as Json | undefined;
  if (!currency || currency.via !== undefined) return undefined;
  return {
    fieldId,
    currency:
      currency.kind === 'fixed'
        ? { code: String(currency.currencyCode) }
        : { fieldId: String(currency.fieldId) },
  };
};

/** The papers of the design that name a party and post to the books. */
export function papersWithParty(def: unknown): readonly ExpectedPapers[] {
  return rows(def, 'openItems').flatMap((item): ExpectedPapers[] => {
    const entityId = String(item.entityId);
    const type = typeOf(def, entityId);
    const listQueryId = companyList(def, entityId);
    const party = linkOf(
      def,
      item.counterpartyRelationId as string | undefined,
    );
    if (!type || !listQueryId || !party || !item.documentDateFieldId) return [];
    const cost = item.direction === 'payable';
    return [
      {
        entityId,
        label: String(type.label),
        listQueryId,
        dayFieldId: String(item.documentDateFieldId),
        party,
        side: cost ? 'cost' : 'income',
        ...(item.side !== (cost ? 'credit' : 'debit') && { credit: true }),
      },
    ];
  });
}
/** The journal's own two lists; empty for a design without one. */
function journalLists(def: unknown): readonly string[] {
  const posting = rows(def, 'operations').find(
    (op) =>
      active(op) &&
      (op.documentPosting as Json | undefined)?.engine === JOURNAL_ENGINE,
  )?.documentPosting as
    { header: { entity: string }; lines: { relation: string } } | undefined;
  const line = rows(def, 'relations').find(
    (r) => r.relationId === posting?.lines.relation,
  );
  return posting && line
    ? listsOf(def, [posting.header.entity, target(line.sourceEntity)])
    : [];
}

/** One rule with everything it goes by, or why it does not hold, in words. */
export function boundExpected(
  def: unknown,
  rule: ExpectedRule,
): BoundExpected | string {
  const numbers = {
    months: rule.months,
    least: rule.least,
    stopAfter: rule.stopAfter,
    from: rule.from,
  };
  const problem = expectedNumbersProblem({ ...numbers, from: 0n });
  if (problem) return problem;
  const common = { id: rule.id, label: rule.label, numbers };
  if (!rule.records) {
    const statementQueryId = statementOf(def);
    const papers = papersWithParty(def);
    const journalListIds = journalLists(def);
    return statementQueryId && papers.length && journalListIds.length === 2
      ? { ...common, papers, books: { statementQueryId, journalListIds } }
      : 'The books can be looked at once the design has an income statement, a journal, and a paper with a day that names its customer or supplier.';
  }
  const { entityId, dayFieldId, partyRelationId, amountFieldId } = rule.records;
  const type = typeOf(def, entityId);
  const listQueryId = companyList(def, entityId);
  if (!type || !listQueryId)
    return 'Choose a record type that belongs to a company and has a list.';
  if (!DAYS.includes(kindOf(fieldOf(def, entityId, dayFieldId))))
    return `Choose the date of “${String(type.label)}” that says when one came.`;
  const link = rows(def, 'relations').find(
    (r) => active(r) && r.relationId === partyRelationId,
  );
  const party = linkOf(def, partyRelationId);
  if (
    partyRelationId !== undefined &&
    (!party || !link || target(link.sourceEntity) !== entityId)
  )
    return `Choose a link of “${String(type.label)}” to a type with a list.`;
  const amount =
    amountFieldId === undefined
      ? undefined
      : amountOf(def, entityId, amountFieldId);
  if (amountFieldId !== undefined && !amount)
    return `Choose an amount of “${String(type.label)}” whose currency stands on the record itself.`;
  return {
    ...common,
    papers: [
      {
        entityId,
        label: String(type.label),
        listQueryId,
        dayFieldId,
        ...(party && { party }),
        ...(amount && { amount }),
      },
    ],
  };
}

/** What does not hold together, in words, or null. */
export function expectedProblem(
  def: unknown,
): { readonly subject: string; readonly message: string } | null {
  const rules = expectedRulesOf(def);
  for (const rule of rules) {
    const bound = boundExpected(def, rule);
    if (typeof bound === 'string') return { subject: rule.id, message: bound };
  }
  // Two would each expect the same bill.
  const ofBooks = rules.filter(({ records }) => !records);
  if (ofBooks[1])
    return {
      subject: ofBooks[1].id,
      message: `“${ofBooks[0]!.label}” looks at the books already. Change that one, or take it off first.`,
    };
  return null;
}
/** The rules as the surface manifest carries them. */
export const bindExpected = (def: unknown): readonly BoundExpected[] =>
  expectedRulesOf(def).flatMap((rule) => {
    const bound = boundExpected(def, rule);
    return typeof bound === 'string' ? [] : [bound];
  });
export const expectedOf = (surfacePayload: unknown): readonly BoundExpected[] =>
  (surfacePayload as { expected?: readonly BoundExpected[] } | null)
    ?.expected ?? [];

/** What a company said of its numbers, over what the design started with. */
export const numbersIn = (
  { months, least, stopAfter, from }: BoundExpected['numbers'],
  minorUnit: number,
): ExpectedNumbers => ({
  months,
  least,
  stopAfter,
  from: minorOf(from, minorUnit),
});
/** An exact decimal in minor units; what is finer than the currency is refused
 * by whoever stored it. */
export function minorOf(amount: string, minorUnit: number): bigint {
  const [, sign = '', whole = '0', part = ''] =
    /^(-?)(\d+)(?:\.(\d+))?$/u.exec(amount) ?? [];
  const units = BigInt(whole + part.slice(0, minorUnit).padEnd(minorUnit, '0'));
  return sign ? -units : units;
}
export function fromMinor(amount: bigint, minorUnit: number): string {
  const digits = String(amount < 0n ? -amount : amount).padStart(
    minorUnit + 1,
    '0',
  );
  const at = digits.length - minorUnit;
  return `${amount < 0n ? '-' : ''}${digits.slice(0, at)}${minorUnit ? `.${digits.slice(at)}` : ''}`;
}
