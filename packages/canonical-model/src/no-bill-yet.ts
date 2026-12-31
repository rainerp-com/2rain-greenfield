/**
 * ACCRUE-1: what a company says is expected. One entry of `noBillYetRules` says
 * what is looked at (what stands in the books by party and account, or the
 * records of ANY type) and what counts as regular. Nothing is stored, sent or
 * posted by it, and a design without an entry keeps every byte it had. The
 * arithmetic is `no-bill-yet-work.ts`; what is listed, `no-bill-yet-source.ts`.
 */
import { z } from 'zod';

import { listsOf, statementOf } from './books-sources.js';
import { sourcesBeside, type ProvidedSource } from './engine-sources.js';
import {
  noBillYetNumbersProblem,
  type NoBillYetNumbers,
} from './no-bill-yet-work.js';
import { isItemEntity } from './item-costs.js';
import { JOURNAL_ENGINE } from './journal-engine.js';
import { active, rows, target, type Json } from './record-fact.js';

/** This engine in the shared catalogue. */
export const NO_BILL_YET_ENGINE = 'northstar.no_bill_yet';
/** A lower runtime does not know the key and would show no such list. */
export const NO_BILL_YET_OPERATION_READER = 322;

const count = z.number().int().min(1).max(24);
export const noBillYetSchemas = (id: z.ZodType<string>) => ({
  noBillYetRules: z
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
            /** Finished work that waits for a paper which names it. */
            done: z
              .strictObject({
                /** It counts in these stages alone; absent: once it has its
                 * day. */
                stateIds: z.array(id).min(1).max(12).optional(),
                quantityFieldId: id.optional(),
                priceFieldId: id.optional(),
                /** The link of a paper, or of its lines, to the work. */
                billedRelationId: id,
                billedQuantityFieldId: id.optional(),
              })
              .optional(),
          })
          .optional(),
        /** A paper that says of which days it is. */
        period: z
          .strictObject({ entityId: id, fromFieldId: id, toFieldId: id })
          .optional(),
        /** A list of the shared catalogue that says how much there was on a day
         * (hours that people worked), at what one costs on average: the company
         * says that, and up to which day it is paid. */
        counted: z
          .strictObject({
            sourceId: id,
            dayColumnId: id,
            quantityColumnId: id,
            /** Records that say up to which day it is paid, and on which day
             * that went into the books. */
            paid: z
              .strictObject({ entityId: id, dayFieldId: id, onFieldId: id })
              .optional(),
          })
          .optional(),
      }),
    )
    .min(1)
    .max(32)
    .refine(
      (all) => new Set(all.map((one) => one.id)).size === all.length,
      'noBillYetRules: one entry for each name',
    )
    .optional(),
});
export type NoBillYetRule = NonNullable<
  z.infer<z.ZodObject<ReturnType<typeof noBillYetSchemas>>>['noBillYetRules']
>[number];

export const noBillYetRulesOf = (def: unknown): readonly NoBillYetRule[] =>
  rows(def, 'noBillYetRules') as unknown as readonly NoBillYetRule[];
export const declaresNoBillYet = (def: unknown): boolean =>
  noBillYetRulesOf(def).length > 0;

/** A type whose records are looked at. */
export interface NoBillYetPapers {
  readonly entityId: string;
  readonly label: string;
  readonly listQueryId: string;
  readonly dayFieldId: string;
  readonly party?: {
    readonly relationId: string;
    readonly entityId: string;
    readonly listQueryId: string;
    /** The link stands on the record this one is a line of. */
    readonly onParent?: true;
  };
  /** A cost, or income; absent for a type that posts to no books. */
  readonly side?: 'cost' | 'income';
  /** Its own credit: it lowers what came and is no paper that came. */
  readonly credit?: true;
  /** The stages in which it stands in the books, or did once. In any other it
   * waits to be posted. */
  readonly posted?: {
    readonly stageFieldId: string;
    readonly stageIds: readonly string[];
  };
  readonly amount?: NoBillYetAmount;
  /** Its party and its stage stand on the record it is a line of. */
  readonly parent?: {
    readonly relationId: string;
    readonly entityId: string;
    readonly listQueryId: string;
  };
}
interface NoBillYetAmount {
  readonly fieldId: string;
  readonly currency: { readonly code: string } | { readonly fieldId: string };
}
/** Finished work, and the papers that name it. */
export interface NoBillYetDone {
  readonly stateIds?: readonly string[];
  readonly quantityFieldId?: string;
  /** What names goods: the receipt counts those, so such a row is left out. */
  readonly itemRelationIds: readonly string[];
  readonly bill: {
    readonly relationId: string;
    readonly entityId: string;
    readonly listQueryId: string;
    /** The paper itself, where a line of it names the work. */
    readonly parent?: {
      readonly relationId: string;
      readonly entityId: string;
    };
    readonly dayFieldId: string;
    readonly amountFieldId: string;
    readonly quantityFieldId?: string;
    /** The paper's own: it may be of another currency than the work. */
    readonly currencyFieldId: string;
    /** Where the paper stands: booked once, or taken back. */
    readonly stageFieldId: string;
    readonly bookedStageIds: readonly string[];
    readonly voidStageId: string;
    /** Whose it is, by the paper itself: one that names no work may be for it. */
    readonly party: {
      readonly paperQueryId: string;
      readonly relationId: string;
      readonly entityId: string;
      readonly listQueryId: string;
    };
  };
}
export interface BoundNoBillYet {
  readonly id: string;
  readonly label: string;
  readonly numbers: {
    readonly months: number;
    readonly least: number;
    readonly stopAfter: number;
    readonly from: string;
  };
  readonly papers: readonly NoBillYetPapers[];
  readonly done?: NoBillYetDone;
  readonly period?: {
    readonly fromFieldId: string;
    readonly toFieldId: string;
  };
  /** By their IDs alone: what they are called is the engine's of today. */
  readonly counted?: {
    readonly sourceId: string;
    readonly dayColumnId: string;
    readonly quantityColumnId: string;
    /** The records that say up to when it is paid, and since when. */
    readonly paid?: NoBillYetPapers & { readonly onFieldId: string };
  };
  /** Lists beyond those of the papers. */
  readonly alsoListIds?: readonly string[];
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
): NoBillYetPapers['amount'] => {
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
export function papersWithParty(def: unknown): readonly NoBillYetPapers[] {
  return rows(def, 'openItems').flatMap((item): NoBillYetPapers[] => {
    const entityId = String(item.entityId);
    const type = typeOf(def, entityId);
    const listQueryId = companyList(def, entityId);
    const party = linkOf(
      def,
      item.counterpartyRelationId as string | undefined,
    );
    if (!type || !listQueryId || !party || !item.documentDateFieldId) return [];
    const cost = item.direction === 'payable';
    const states = item.states as Json;
    const machine = rows(def, 'stateMachines').find(
      ({ machineId }) => machineId === states.machineId,
    );
    return [
      {
        entityId,
        label: String(type.label),
        listQueryId,
        dayFieldId: String(item.documentDateFieldId),
        party,
        side: cost ? 'cost' : 'income',
        // Of a supplier too a charge is a debit, and what settles it a credit.
        ...(item.side !== 'debit' && { credit: true }),
        posted: {
          stageFieldId: String(
            (machine?.stateField as Json | undefined)?.fieldId,
          ),
          stageIds: ['open', 'partiallySettled', 'settled', 'void'].map(
            (state) => String(states[state]),
          ),
        },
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
export function boundNoBillYet(
  def: unknown,
  rule: NoBillYetRule,
): BoundNoBillYet | string {
  const numbers = {
    months: rule.months,
    least: rule.least,
    stopAfter: rule.stopAfter,
    from: rule.from,
  };
  const problem = noBillYetNumbersProblem({ ...numbers, from: 0n });
  if (problem) return problem;
  const common = { id: rule.id, label: rule.label, numbers };
  if (rule.records && rule.period)
    return 'Look at one thing: records, or a paper that says its days.';
  if (rule.counted && (rule.records ?? rule.period))
    return 'Look at one thing: records, a paper that says its days, or a list.';
  if (rule.counted) return boundCounted(def, rule.counted, common);
  if (rule.period) return boundPeriod(def, rule.period, common);
  if (rule.records?.done) return boundDone(def, rule.records, common);
  if (!rule.records) {
    const statementQueryId = statementOf(def);
    const papers = papersWithParty(def);
    const journalListIds = journalLists(def);
    return statementQueryId && papers.length && journalListIds.length === 2
      ? { ...common, papers, books: { statementQueryId, journalListIds } }
      : 'The books can be looked at once the design has an income statement, a journal, and a paper with a day that names its customer or supplier.';
  }
  const { entityId, dayFieldId, partyRelationId, amountFieldId } = rule.records;
  // Each row says what was drafted for it, and the months are those of the books.
  const journalListIds = journalLists(def);
  if (journalListIds.length !== 2)
    return 'What is expected goes by the months of the books: the design needs a journal first.';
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
    alsoListIds: journalListIds,
  };
}

type Common = Pick<BoundNoBillYet, 'id' | 'label' | 'numbers'>;
/** The columns a list can be added up by: a day, and how much. */
export const countedColumns = ({
  columns,
}: Pick<ProvidedSource, 'columns'>) => ({
  days: columns.filter(
    ({ value, known }) => value.kind === 'date' && known !== 'shown',
  ),
  quantities: columns.filter(
    ({ value, adds, known }) =>
      value.kind === 'quantity' &&
      typeof value.unit === 'string' &&
      adds &&
      known !== 'shown',
  ),
});
function boundCounted(
  def: unknown,
  counted: NonNullable<NoBillYetRule['counted']>,
  common: Common,
): BoundNoBillYet | string {
  const { sourceId, dayColumnId, quantityColumnId, paid } = counted;
  const books = booksOf(def);
  if (typeof books === 'string') return books;
  const source = sourcesBeside(def, NO_BILL_YET_ENGINE).find(
    (one) => one.sourceId === sourceId,
  );
  const { days, quantities } = source
    ? countedColumns(source)
    : { days: [], quantities: [] };
  if (
    !days.some(({ columnId }) => columnId === dayColumnId) ||
    !quantities.some(({ columnId }) => columnId === quantityColumnId)
  )
    return 'Choose a list that says a day and how much, such as the time people clocked.';
  let paidBy: (NoBillYetPapers & { readonly onFieldId: string }) | undefined;
  if (paid) {
    const type = typeOf(def, paid.entityId);
    const listQueryId = type && companyList(def, paid.entityId);
    if (
      !listQueryId ||
      [paid.dayFieldId, paid.onFieldId].some(
        (fieldId) =>
          !DAYS.includes(kindOf(fieldOf(def, paid.entityId, fieldId))),
      )
    )
      return 'Choose a record type of a company, its day up to which it is paid, and its day in the books.';
    paidBy = {
      entityId: paid.entityId,
      label: String(type.label),
      listQueryId,
      dayFieldId: paid.dayFieldId,
      onFieldId: paid.onFieldId,
    };
  }
  return {
    ...common,
    papers: paidBy ? [paidBy] : [],
    counted: {
      sourceId,
      dayColumnId,
      quantityColumnId,
      ...(paidBy && { paid: paidBy }),
    },
    books: books!,
  };
}
/** What the books are asked by, or why they cannot be. */
const booksOf = (def: unknown): BoundNoBillYet['books'] | string => {
  const statementQueryId = statementOf(def);
  const journalListIds = journalLists(def);
  return statementQueryId && journalListIds.length === 2
    ? { statementQueryId, journalListIds }
    : 'The books can be looked at once the design has an income statement and a journal.';
};
function boundPeriod(
  def: unknown,
  { entityId, fromFieldId, toFieldId }: NonNullable<NoBillYetRule['period']>,
  common: Common,
): BoundNoBillYet | string {
  const books = booksOf(def);
  if (typeof books === 'string') return books;
  const paper = papersWithParty(def).find(
    (one) => one.entityId === entityId && one.side === 'cost' && !one.credit,
  );
  if (!paper)
    return 'Choose a paper of a supplier that posts to the books and has a day.';
  for (const fieldId of [fromFieldId, toFieldId])
    if (kindOf(fieldOf(def, entityId, fieldId)) !== 'dateFieldType')
      return `Choose the first and the last day on “${paper.label}”.`;
  return fromFieldId === toFieldId
    ? `Choose two dates of “${paper.label}”, the first day and the last.`
    : {
        ...common,
        papers: [paper],
        period: { fromFieldId, toFieldId },
        books: books!,
      };
}
/** A line, by the record it stands on. */
const parentOf = (def: unknown, entityId: string) => {
  const link = rows(def, 'relations').find(
    (r) =>
      active(r) &&
      r.ownership === 'parentScopedChild' &&
      target(r.sourceEntity) === entityId,
  );
  const parentId = link && target(link.targetEntity);
  const listQueryId = parentId && listsOf(def, [parentId])[0];
  return parentId && listQueryId
    ? { relationId: String(link.relationId), entityId: parentId, listQueryId }
    : undefined;
};
/** The types whose papers move stock, and their lines. */
const stockPapers = (def: unknown) =>
  new Set(
    rows(def, 'operations').flatMap((op) => {
      const posting = op.documentPosting as Json | undefined;
      if (!active(op) || !posting?.effect) return [];
      const header = String((posting.header as Json | undefined)?.entity);
      return [
        header,
        ...rows(def, 'relations').flatMap((r) =>
          r.ownership === 'parentScopedChild' &&
          target(r.targetEntity) === header
            ? [target(r.sourceEntity)]
            : [],
        ),
      ];
    }),
  );
const NUMBERS = ['quantityFieldType', 'exactDecimalFieldType'];
function boundDone(
  def: unknown,
  records: NonNullable<NoBillYetRule['records']>,
  common: Common,
): BoundNoBillYet | string {
  const books = booksOf(def);
  if (typeof books === 'string') return books;
  const { entityId, dayFieldId, partyRelationId, amountFieldId } = records;
  const done = records.done!;
  const type = typeOf(def, entityId);
  const label = String(type?.label);
  const listQueryId = type && companyList(def, entityId);
  if (!type || !listQueryId)
    return 'Choose a record type that belongs to a company and has a list.';
  if (stockPapers(def).has(entityId))
    return `“${label}” moves stock. Goods that came without a bill are in the books already.`;
  const parent = parentOf(def, entityId);
  const at = (fieldId: string | undefined) =>
    fieldOf(def, entityId, fieldId) ??
    (parent && fieldOf(def, parent.entityId, fieldId));
  if (!DAYS.includes(kindOf(at(dayFieldId))))
    return `Choose the date of “${label}” that says when it was finished.`;
  const link = rows(def, 'relations').find(
    (r) => active(r) && r.relationId === partyRelationId,
  );
  const party = linkOf(def, partyRelationId);
  if (
    !party ||
    !link ||
    ![entityId, parent?.entityId].includes(target(link.sourceEntity))
  )
    return `Choose the link of “${label}” to the supplier who did it.`;
  const priced =
    done.quantityFieldId !== undefined && done.priceFieldId !== undefined;
  const moneyId = priced ? done.priceFieldId : amountFieldId;
  const amount =
    moneyId && amountWithin(def, entityId, moneyId, parent?.entityId);
  if (!amount || (priced && amountFieldId !== undefined))
    return `Choose an amount of “${label}”, or a quantity and the price of one, in a currency that its record says.`;
  if (
    priced &&
    !NUMBERS.includes(kindOf(fieldOf(def, entityId, done.quantityFieldId)))
  )
    return `Choose how much of it “${label}” says.`;
  const stages = new Set(
    rows(def, 'stateMachines').flatMap((machine) =>
      active(machine) &&
      [entityId, parent?.entityId].includes(target(machine.entity))
        ? rows(machine, 'states').map((state) => String(state.stateId))
        : [],
    ),
  );
  if (done.stateIds?.some((stateId) => !stages.has(stateId)))
    return `Choose stages of “${label}”.`;
  const bill = billOf(def, entityId, done);
  if (typeof bill === 'string') return bill;
  const paper = papersWithParty(def).find(
    (one) => one.entityId === (bill.parent?.entityId ?? bill.entityId),
  )!;
  return {
    ...common,
    papers: [
      {
        entityId,
        label,
        listQueryId,
        dayFieldId,
        party:
          target(link.sourceEntity) === entityId
            ? party
            : { ...party, onParent: true as const },
        amount,
        ...(parent && { parent }),
      },
    ],
    done: {
      ...(done.stateIds && { stateIds: done.stateIds }),
      ...(priced && { quantityFieldId: done.quantityFieldId! }),
      itemRelationIds: rows(def, 'relations').flatMap((r) =>
        active(r) &&
        target(r.sourceEntity) === entityId &&
        isItemEntity(target(r.targetEntity))
          ? [String(r.relationId)]
          : [],
      ),
      bill,
    },
    alsoListIds: [
      paper.listQueryId,
      bill.listQueryId,
      ...(parent ? [parent.listQueryId] : []),
    ],
    books: books!,
  };
}
/** The amount of a type whose currency stands on it, or on what it is a line of. */
function amountWithin(
  def: unknown,
  entityId: string,
  fieldId: string,
  parentId: string | undefined,
): NoBillYetAmount | undefined {
  const own = amountOf(def, entityId, fieldId);
  if (own) return own;
  const stated = rows(typeOf(def, entityId)?.reportSource, 'amounts').find(
    (one) => one.fieldId === fieldId,
  )?.currency as Json | undefined;
  return parentId !== undefined &&
    stated?.fieldId &&
    fieldOf(def, parentId, String(stated.fieldId))
    ? { fieldId, currency: { fieldId: String(stated.fieldId) } }
    : undefined;
}
/** The papers that name the work: by a link of their own, or of their lines. */
function billOf(
  def: unknown,
  workId: string,
  done: NonNullable<NonNullable<NoBillYetRule['records']>['done']>,
): NoBillYetDone['bill'] | string {
  const wrong =
    'Choose the link by which a supplier’s bill, or a line of one, names this work.';
  const link = rows(def, 'relations').find(
    (r) => active(r) && r.relationId === done.billedRelationId,
  );
  if (!link || target(link.targetEntity) !== workId) return wrong;
  const from = target(link.sourceEntity);
  const item = rows(def, 'openItems').find((one) => {
    const lines = one.lines as { relationId: string } | undefined;
    return (
      one.direction === 'payable' &&
      one.side === 'debit' &&
      one.documentDateFieldId &&
      (one.entityId === from ||
        rows(def, 'relations').some(
          (r) =>
            r.relationId === lines?.relationId &&
            target(r.sourceEntity) === from,
        ))
    );
  });
  const listQueryId = listsOf(def, [from])[0];
  const paperId = item && String(item.entityId);
  const paper = papersWithParty(def).find((one) => one.entityId === paperId);
  if (!item || !listQueryId || !paper?.party) return wrong;
  if (
    done.billedQuantityFieldId !== undefined &&
    !NUMBERS.includes(kindOf(fieldOf(def, from, done.billedQuantityFieldId)))
  )
    return 'Choose how much of the work the bill says.';
  const lines = item.lines as
    { relationId: string; amountFieldId: string } | undefined;
  const states = item.states as Json;
  const machine = rows(def, 'stateMachines').find(
    ({ machineId }) => machineId === states.machineId,
  );
  return {
    relationId: done.billedRelationId,
    entityId: from,
    listQueryId,
    ...(from !== paperId && {
      parent: { relationId: lines!.relationId, entityId: paperId! },
    }),
    dayFieldId: String(item.documentDateFieldId),
    amountFieldId: String(
      from === paperId ? item.subtotalFieldId : lines!.amountFieldId,
    ),
    ...(done.billedQuantityFieldId !== undefined && {
      quantityFieldId: done.billedQuantityFieldId,
    }),
    currencyFieldId: String(item.currencyFieldId),
    stageFieldId: String((machine?.stateField as Json | undefined)?.fieldId),
    bookedStageIds: ['open', 'partiallySettled', 'settled'].map((state) =>
      String(states[state]),
    ),
    voidStageId: String(states.void),
    party: {
      paperQueryId: paper.listQueryId,
      relationId: paper.party.relationId,
      entityId: paper.party.entityId,
      listQueryId: paper.party.listQueryId,
    },
  };
}

/** The links by which a supplier's bill, or a line of one, names a type. */
export const billLinksTo = (def: unknown, entityId: string): readonly Json[] =>
  rows(def, 'relations').filter(
    (r) =>
      active(r) &&
      target(r.targetEntity) === entityId &&
      typeof billOf(def, entityId, {
        billedRelationId: String(r.relationId),
      }) !== 'string',
  );

/** What does not hold together, in words, or null. */
export function noBillYetProblem(
  def: unknown,
): { readonly subject: string; readonly message: string } | null {
  const rules = noBillYetRulesOf(def);
  for (const rule of rules) {
    const bound = boundNoBillYet(def, rule);
    if (typeof bound === 'string') return { subject: rule.id, message: bound };
  }
  // Two would each expect the same bill.
  const ofBooks = rules.filter(
    ({ records, period, counted }) => !records && !period && !counted,
  );
  if (ofBooks[1])
    return {
      subject: ofBooks[1].id,
      message: `“${ofBooks[0]!.label}” looks at the books already. Change that one, or take it off first.`,
    };
  return null;
}
/** The rules as the surface manifest carries them. */
export const bindNoBillYet = (def: unknown): readonly BoundNoBillYet[] =>
  noBillYetRulesOf(def).flatMap((rule) => {
    const bound = boundNoBillYet(def, rule);
    return typeof bound === 'string' ? [] : [bound];
  });
export const noBillYetOf = (
  surfacePayload: unknown,
): readonly BoundNoBillYet[] =>
  (surfacePayload as { noBillYet?: readonly BoundNoBillYet[] } | null)
    ?.noBillYet ?? [];

/** What a company said of its numbers, over what the design started with. */
export const numbersIn = (
  { months, least, stopAfter, from }: BoundNoBillYet['numbers'],
  minorUnit: number,
): NoBillYetNumbers => ({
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
